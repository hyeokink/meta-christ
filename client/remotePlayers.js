import { STATE } from './shared/protocol.js';
import { createLiteAvatar, disposeLiteAvatar, setBubble } from './avatarLite.js';
import { createPoseState, updatePose, applyWalk, resetPose, WALK_RATE } from './pose.js';
import { groundY } from './world.js';

// 동작 상태 → [말풍선 문구, 표시 초]. 동작이 끝나도 문구는 정해진 시간 동안 남음 (이동하면 사라짐)
const BUBBLES = { [STATE.GREET]: ['안녕', 2], [STATE.BOW]: ['감사합니다', 2] };

export class RemotePlayers {
  constructor(scene) {
    this.scene = scene;
    this.map = new Map();
    this.blocked = new Set();
    this.visibleCap = 40; // 가까운 N명만 그림 (서버 welcome 값으로 갱신)
    this.hiddenAll = false; // '다른 사람 숨기기'
    this.labelsOn = true;
    this._acc = 0;
    this._now = 0;
    this.focus = null;
    this.onSound = null; // (종류 'step'|'greet'|'thanks', 내게서의 거리, 걸음 번호) — app.js 가 소리를 냄
  }

  clear() {
    for (const p of this.map.values()) this._dispose(p);
    this.map.clear();
  }

  // 아바타(메시·이름표 텍스처)는 '그려질 때만' 만들고, 10초 넘게 안 보이면 다시 해제함.
  // 방에 100명이 있어도 실제로 만들어져 있는 건 가까운 visibleCap 명 정도라 메모리가 크게 줄어듦.
  add(info) {
    if (this.map.has(info.id)) this.remove(info.id);
    const x = info.x || 0;
    const z = info.z || 0;
    const ry = info.ry || 0;
    const p = {
      id: info.id, name: info.name, look: info.look, av: null, hiddenAt: this._now,
      x, z, ry, tx: x, tz: z, tr: ry, st: info.st || 0,
      aoiHidden: false, capHidden: true, pose: createPoseState(),
      cycle: Math.random() * 6, dist: 0, gy: 0, stepIdx: 0,
      prevSt: info.st || 0, bubbleText: '', bubbleUntil: 0, bubbleShown: '',
    };
    this.map.set(p.id, p);
    if (this.focus) this._rank(this.focus); // 가까운 사람이면 바로 나타나게
  }

  _make(p) {
    const av = createLiteAvatar(p.look, p.name);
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

  applySnapshot({ updates, hides }) {
    for (const u of updates) {
      const p = this.map.get(u.id);
      if (!p) continue;
      p.tx = u.x; p.tz = u.z; p.tr = u.ry; p.st = u.st;
      if (p.aoiHidden) { // 다시 범위에 들어옴 → 위치로 바로 이동
        p.aoiHidden = false;
        p.x = u.x; p.z = u.z; p.ry = u.ry;
        this._vis(p);
      }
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
    const k = 1 - Math.exp(-dt * 12);
    for (const p of this.map.values()) {
      if (!p.av || !p.av.group.visible) { // 안 보이는 동안은 계산 생략, 오래 안 보이면 아바타를 해제
        p.x = p.tx; p.z = p.tz; p.ry = p.tr;
        if (p.av && p.hiddenAt && time - p.hiddenAt > 10) this._release(p);
        continue;
      }
      const g = p.av.group;
      const dx = p.tx - p.x;
      const dz = p.tz - p.z;
      const d = Math.hypot(dx, dz);
      if (d > 5) { p.x = p.tx; p.z = p.tz; } else { p.x += dx * k; p.z += dz * k; }
      let da = p.tr - p.ry;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      p.ry += da * k;

      const moving = p.st === STATE.WALK || d > 0.05;

      if (p.st !== p.prevSt) {
        p.prevSt = p.st;
        const b = BUBBLES[p.st];
        if (b) {
          p.bubbleText = b[0]; p.bubbleUntil = time + b[1];
          this.onSound?.(p.st === STATE.GREET ? 'greet' : 'thanks', Math.hypot(p.x - focus.x, p.z - focus.z), 0);
        }
      }
      if (p.st === STATE.WALK) p.bubbleUntil = 0;
      const want = time < p.bubbleUntil ? p.bubbleText : '';
      if (want !== p.bubbleShown) {
        p.bubbleShown = want;
        setBubble(g, want);
        if (p.av.label) p.av.label.visible = !want && this.labelsOn && !p.capHidden && p.dist < 9;
      }
      let y;
      if (moving) {
        p.cycle += dt * WALK_RATE;
        resetPose(p.pose);
        y = applyWalk(p.av.parts, p.cycle);
        const si = Math.floor(p.cycle / Math.PI);
        if (si !== p.stepIdx) {
          p.stepIdx = si;
          this.onSound?.('step', Math.hypot(p.x - focus.x, p.z - focus.z), si);
        }
      } else {
        y = updatePose(p.av.parts, p.pose, p.st, dt); // 서 있을 때는 바닥에 딱 붙어 있게 (둥실거림 없음)
      }
      p.gy += (groundY(p.x, p.z) - p.gy) * Math.min(1, dt * 12); // 단상을 오르내릴 때 부드럽게
      g.position.set(p.x, p.gy + y, p.z);
      g.rotation.y = p.ry;
    }

    this._acc += dt;
    if (this._acc > 0.5) { this._acc = 0; this._rank(focus); }
  }

  // 가까운 visibleCap 명만 표시하고, 이름표는 가까운 사람에게만 보여줌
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
      if (p.av?.label) p.av.label.visible = this.labelsOn && !p.capHidden && p.dist < 9 && !p.bubbleShown;
    });
  }
}
