import { STATE, MAX_SPEED } from './shared/protocol.js';
import { createLiteAvatar, disposeLiteAvatar, setBubble } from './avatarLite.js';
import { createPoseState, updatePose, applyWalk, resetPose, WALK_RATE } from './pose.js';
import { groundY } from './world.js';

// 동작 상태 → [말풍선 문구, 표시 초]. 동작이 끝나도 문구는 정해진 시간 동안 남음 (이동하면 사라짐)
const BUBBLES = { [STATE.GREET]: ['안녕', 2], [STATE.BOW]: ['감사합니다', 2] };

// ── 다른 사람의 움직임을 부드럽게 ──
// 서버는 초당 몇 번(5~10번)만 위치를 알려 줍니다. 받은 위치로 곧바로 달려가면 '뚝뚝 끊기다 미끄러지는' 느낌이 나므로,
// 받은 위치를 시간표(버퍼)에 쌓아 두고 조금 '과거'(보통 0.15~0.3초 전)의 모습을 두 점 사이를 이어 그립니다.
// 패킷이 몰려서 도착해도 흔들리지 않도록, 서버가 위치마다 붙여 준 시각(age)과 서버 시계로 '그 위치가 실제로 있었던 때'를 복원합니다.
// 지연은 서버 전송 간격(ival)과 네트워크 흔들림(jit)을 재서 자동으로 맞춥니다 (서버가 전송을 줄이면 지연도 같이 늘어남).
const BUF_MAX = 14;
const FAR_IN = 17; // 이 거리(m)보다 멀면 합친 정지 모습으로 바꿔 그림 (가까워지면 FAR_OUT 에서 되돌림)
const FAR_OUT = 14;
const nowSec = () => performance.now() / 1000;

function pushSample(p, t, x, z, ry, st) {
  const b = p.buf;
  const last = b[b.length - 1];
  if (last) {
    if (Math.hypot(x - last.x, z - last.z) > 5) b.length = 0; // 순간이동·다시 들어옴: 이어 그리지 않고 바로 그 자리로
    else if (t <= last.t) t = last.t + 0.001; // 시간은 거꾸로 가지 않게
  }
  b.push({ t, x, z, ry, st });
  if (b.length > BUF_MAX) b.shift();
}

const _out = { x: 0, z: 0, ry: 0, st: 0 };
// 시각 rt 의 모습을 버퍼에서 구함. 아직 오지 않은 미래라면 마지막 속도로 아주 잠깐만(0.06초) 이어 감
function sampleAt(p, rt) {
  const b = p.buf;
  const n = b.length;
  if (n === 0) return null;
  const first = b[0];
  if (n === 1 || rt <= first.t) { _out.x = first.x; _out.z = first.z; _out.ry = first.ry; _out.st = first.st; return _out; }
  const last = b[n - 1];
  if (rt >= last.t) {
    _out.x = last.x; _out.z = last.z; _out.ry = last.ry; _out.st = last.st;
    if (last.st === STATE.WALK) {
      const prev = b[n - 2];
      const dt = last.t - prev.t;
      if (dt > 0.01) { const k = Math.min(rt - last.t, 0.06) / dt; _out.x += (last.x - prev.x) * k; _out.z += (last.z - prev.z) * k; }
    }
    return _out;
  }
  let i = n - 1;
  while (i > 1 && b[i - 1].t > rt) i--;
  const a = b[i - 1];
  const c = b[i];
  const f = (rt - a.t) / Math.max(1e-4, c.t - a.t);
  _out.x = a.x + (c.x - a.x) * f;
  _out.z = a.z + (c.z - a.z) * f;
  _out.ry = a.ry + Math.atan2(Math.sin(c.ry - a.ry), Math.cos(c.ry - a.ry)) * f;
  _out.st = a.st;
  return _out;
}

export class RemotePlayers {
  constructor(scene) {
    this.scene = scene;
    this.map = new Map();
    this.blocked = new Set();
    this.visibleCap = 60; // 가까운 N명만 그림 (서버 welcome 값으로 갱신, 화면이 느려지면 app.js 가 줄임)
    this.hiddenAll = false; // '다른 사람 숨기기'
    this.labelsOn = true;
    this._acc = 0;
    this._now = 0;
    this.focus = null;
    this.ival = 0.15; // 서버가 위치를 보내는 간격(초)의 평균
    this.jit = 0.02; // 네트워크 도착 시각의 흔들림(초)의 평균
    this._srv = null; // 서버 시각(ms, 65536 에서 한 바퀴 도는 값을 이어 붙인 것)
    this._off = null; // (이 기기 시각) - (서버 시각): 가장 빨리 도착한 패킷 기준
    this._lastArr = 0;
    this._dly = null; // 지금 쓰는 지연(초)
    this.onSound = null; // (종류 'step'|'greet'|'thanks', 내게서의 거리, 걸음 번호) — app.js 가 소리를 냄
  }

  clear() {
    for (const p of this.map.values()) this._dispose(p);
    this.map.clear();
  }

  // 아바타(메시·이름표 텍스처)는 '그려질 때만' 만들고, 10초 넘게 안 보이면 다시 해제함.
  add(info) {
    if (this.map.has(info.id)) this.remove(info.id);
    const x = info.x || 0;
    const z = info.z || 0;
    const ry = info.ry || 0;
    const p = {
      id: info.id, name: info.name, look: info.look, av: null, hiddenAt: this._now,
      x, z, ry, tx: x, tz: z, tr: ry, st: info.st || 0, // t* = 서버가 알려 준 가장 최근 값
      buf: [], speed: 0, far: false,
      aoiHidden: false, capHidden: true, pose: createPoseState(),
      cycle: Math.random() * 6, dist: 0, gy: 0, stepIdx: 0,
      prevSt: info.st || 0, bubbleText: '', bubbleUntil: 0, bubbleShown: '',
    };
    pushSample(p, nowSec(), x, z, ry, p.st);
    this.map.set(p.id, p);
    if (this.focus) this._rank(this.focus); // 가까운 사람이면 바로 나타나게
  }

  _make(p) {
    const av = createLiteAvatar(p.look, p.name);
    p.far = p.dist > FAR_IN;
    av.setFar(p.far);
    av.group.position.set(p.x, p.gy, p.z);
    av.group.rotation.y = p.ry;
    this.scene.add(av.group);
    p.av = av;
    p.bubbleShown = '';
  }

  _release(p) {
    if (!p.av) return;
    this.scene.remove(p.av.group);
    disposeLiteAvatar(p.av);
    p.av = null;
  }

  // 이름·스카프·머리색이 바뀌면 아바타만 새로 만들고 위치/표시 상태는 그대로 둠
  updateProfile(info) {
    const p = this.map.get(info.id);
    if (!p) { this.add(info); return; }
    p.name = info.name;
    p.look = info.look;
    if (p.av) { // 지금 그려지고 있으면 위치는 그대로 두고 몸만 다시 만듦
      const vis = p.av.group.visible;
      this._release(p);
      this._make(p);
      p.av.group.visible = vis;
    }
  }

  remove(id) {
    const p = this.map.get(id);
    if (!p) return;
    this._dispose(p);
    this.map.delete(id);
  }

  _dispose(p) { this._release(p); }

  // 서버 시각(ts) → 이 기기 시계 기준의 시각으로 바꿀 준비. 반환값: 서버 시각(ms) 또는 null(옛 서버)
  _syncClock(ts, arr) {
    if (ts == null) {
      if (this._lastArr) { const gap = arr - this._lastArr; if (gap > 0.012 && gap < 0.7) this.ival += (gap - this.ival) * 0.2; }
      this._lastArr = arr;
      return null;
    }
    let srv = ts;
    if (this._srv != null) { // 65536ms 마다 한 바퀴 도는 값을 이어 붙임
      let d = ts - (this._srv & 0xffff);
      if (d < -32768) d += 65536; else if (d > 32768) d -= 65536;
      srv = this._srv + d;
      const gap = (srv - this._srv) / 1000;
      if (gap > 0.012 && gap < 0.7) this.ival += (gap - this.ival) * 0.2;
    }
    this._srv = srv;
    const delta = arr - srv / 1000;
    if (this._off == null) this._off = delta;
    else {
      // 가장 빨리 도착한 쪽(네트워크가 한가할 때)에 맞추되, 갑자기 뛰지 않게 조금씩 움직임 (그래야 그리는 시각이 거꾸로 가지 않음)
      const e = delta - this._off;
      this._off += e * (e < 0 ? 0.15 : 0.004);
      this.jit += (Math.max(0, delta - this._off) - this.jit) * 0.1;
    }
    return srv;
  }

  applySnapshot({ updates, hides, ts }) {
    const arr = nowSec();
    const srv = this._syncClock(ts, arr);
    for (const u of updates) {
      const p = this.map.get(u.id);
      if (!p) continue; // 내 자신의 항목 등은 무시
      p.tx = u.x; p.tz = u.z; p.tr = u.ry; p.st = u.st;
      if (p.aoiHidden) { // 다시 범위에 들어옴 → 위치로 바로 이동
        p.aoiHidden = false;
        p.buf.length = 0;
        p.x = u.x; p.z = u.z; p.ry = u.ry;
        this._vis(p);
      }
      const t = srv != null ? (srv - (u.age || 0)) / 1000 + this._off : arr; // 그 위치가 서버에 도착했던 때
      pushSample(p, t, u.x, u.z, u.ry, u.st);
    }
    for (const id of hides) {
      const p = this.map.get(id);
      if (p) { p.aoiHidden = true; this._vis(p); }
    }
  }

  setBlocked(id, on) {
    if (on) this.blocked.add(id); else this.blocked.delete(id);
    const p = this.map.get(id);
    if (p) this._vis(p);
  }

  setHiddenAll(on) {
    this.hiddenAll = on;
    for (const p of this.map.values()) this._vis(p);
  }

  setLabels(on) { this.labelsOn = on; }

  _vis(p) {
    const want = !this.hiddenAll && !p.aoiHidden && !p.capHidden && !this.blocked.has(p.id);
    if (want && !p.av) this._make(p);
    if (p.av) p.av.group.visible = want;
    p.hiddenAt = want ? 0 : (p.hiddenAt || this._now);
  }

  // 이 좌석(방석)에 누군가 앉아 있는지 (앉은 채 기도 중인 사람 포함)
  isSeatTaken(x, z) {
    for (const p of this.map.values()) if ((p.st === STATE.SIT || p.st === STATE.SIT_PRAY) && Math.hypot(p.tx - x, p.tz - z) < 0.6) return true;
    return false;
  }

  list() {
    return [...this.map.values()].map((p) => ({ id: p.id, name: p.name, blocked: this.blocked.has(p.id) }));
  }

  update(dt, time, focus) {
    this._now = time;
    this.focus = focus;
    const wall = nowSec();
    // 얼마나 과거를 그릴지(지연). 목표값이 흔들려도 천천히만 바꿔서 화면의 시간이 뒤로 튀지 않게 함
    const target = Math.min(0.5, Math.max(0.1, this.ival * 1.4 + this.jit * 1.5 + 0.03));
    if (this._dly == null) this._dly = target;
    else { const m = dt * 0.1; this._dly += Math.max(-m, Math.min(m, target - this._dly)); }
    for (const p of this.map.values()) {
      if (!p.av || !p.av.group.visible) { // 안 보이는 동안은 계산 생략, 오래 안 보이면 아바타를 해제
        p.x = p.tx; p.z = p.tz; p.ry = p.tr;
        if (p.buf.length > 1) p.buf.splice(0, p.buf.length - 1);
        if (p.av && p.hiddenAt && time - p.hiddenAt > 10) this._release(p);
        continue;
      }
      const g = p.av.group;

      // 조금 과거의 모습을 두 점 사이에서 이어 구함
      const s = sampleAt(p, wall - this._dly);
      if (s) {
        // 한 프레임에 걷는 속도의 1.6배보다 더 크게는 움직이지 않음: 패킷이 늦거나 몰려와도 화면에서 '순간이동'처럼 튀지 않고 따라잡음
        const dx = s.x - p.x;
        const dz = s.z - p.z;
        const d = Math.hypot(dx, dz);
        const lim = MAX_SPEED * 1.6 * dt + 0.002;
        const ox = p.x;
        const oz = p.z;
        if (d > 5 || d <= lim) { p.x = s.x; p.z = s.z; } else { p.x += (dx / d) * lim; p.z += (dz / d) * lim; }
        p.ry = s.ry;
        const mv = Math.hypot(p.x - ox, p.z - oz);
        p.speed += ((dt > 0 ? mv / dt : 0) - p.speed) * Math.min(1, dt * 10); // 실제로 움직이는 속도 (걸음 속도·모습에 씀)
      }
      const st = s ? s.st : p.st;
      const moving = p.speed > 0.3;

      if (st !== p.prevSt) {
        p.prevSt = st;
        const b = BUBBLES[st];
        if (b) {
          p.bubbleText = b[0]; p.bubbleUntil = time + b[1];
          this.onSound?.(st === STATE.GREET ? 'greet' : 'thanks', Math.hypot(p.x - focus.x, p.z - focus.z), 0);
        }
      }
      if (moving) p.bubbleUntil = 0;
      const want = time < p.bubbleUntil ? p.bubbleText : '';
      if (want !== p.bubbleShown) {
        p.bubbleShown = want;
        setBubble(g, want);
        if (p.av.label) p.av.label.visible = !want && this.labelsOn && !p.capHidden && p.dist < 9;
      }

      let y = 0;
      if (moving) {
        // 걸음 속도에 맞춰 발을 구름 (걸음이 땅을 미끄러지지 않게)
        p.cycle += dt * WALK_RATE * Math.min(1.3, Math.max(0.5, p.speed / 4.6));
        if (!p.far) {
          resetPose(p.pose);
          y = applyWalk(p.av.parts, p.cycle);
        } else {
          y = -Math.abs(Math.sin(p.cycle)) * 0.03 + 0.015; // 멀리서는 팔다리 대신 가볍게 오르내림만
        }
        const si = Math.floor(p.cycle / Math.PI);
        if (si !== p.stepIdx) {
          p.stepIdx = si;
          this.onSound?.('step', Math.hypot(p.x - focus.x, p.z - focus.z), si);
        }
      } else if (!p.far || st === STATE.SIT) { // 앉은 사람은 멀리서도 다리를 굽힌 자세로 그림 (펴진 다리가 의자를 뚫지 않게)
        y = updatePose(p.av.parts, p.pose, st === STATE.WALK ? STATE.IDLE : st, dt); // 서 있을 때는 바닥에 딱 붙어 있게
      } else {
        y = st === STATE.KNEEL ? -0.26 : 0; // 멀리서는 무릎 꿇은 높이만 반영
      }
      p.gy += (groundY(p.x, p.z) - p.gy) * Math.min(1, dt * 12); // 단상을 오르내릴 때 부드럽게
      g.position.set(p.x, p.gy + y, p.z);
      g.rotation.y = p.ry;
    }

    this._acc += dt;
    if (this._acc > 0.5) { this._acc = 0; this._rank(focus); }
  }

  // 가까운 visibleCap 명만 표시하고, 이름표는 가까운 사람에게만 보여줌. 먼 사람은 합친 정지 모습으로 그림(LOD)
  _rank(focus) {
    const arr = [];
    for (const p of this.map.values()) {
      if (this.hiddenAll || p.aoiHidden || this.blocked.has(p.id)) continue;
      p.dist = Math.hypot(p.x - focus.x, p.z - focus.z);
      arr.push(p);
    }
    arr.sort((a, b) => a.dist - b.dist);
    arr.forEach((p, i) => {
      p.capHidden = i >= this.visibleCap;
      this._vis(p);
      if (p.av) { // 가까워지면 관절 모습, 멀어지면 합친 모습 (경계에서 깜빡이지 않게 두 문턱을 둠)
        const far = p.far ? p.dist > FAR_OUT : p.dist > FAR_IN;
        if (far !== p.far) { p.far = far; p.av.setFar(far); if (!far) resetPose(p.pose); }
        if (p.av.label) p.av.label.visible = this.labelsOn && !p.capHidden && p.dist < 9 && !p.bubbleShown;
      }
    });
  }
}
