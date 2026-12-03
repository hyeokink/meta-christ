import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { config as cfg } from './config.js';
import { createStore } from './store.js';
import { createBus } from './bus.js';
import { getMassState } from './mass.js';
import { sanitizeName, sanitizeLook, cleanText, isCrisis } from './moderation.js';
import { MAX_SPEED, STATE, OP, DEFAULT_NAMES, clampToWorld, decodeMove, encodeSnapshot } from '../client/shared/protocol.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLIENT_DIR = path.resolve(__dirname, '../client');
const DAY = 24 * 3600_000;

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const r2 = (v) => Math.round(v * 100) / 100;
const monthKey = (d = new Date()) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
const dayKey = (d = new Date()) => new Date(d.getTime() + 9 * 3600_000).toISOString().slice(0, 10);

// ───────────────────────── 상태 ─────────────────────────
const store = await createStore(cfg);
const bus = await createBus(cfg);

const world = { candles: [], visits: {}, amen: {} }; // candles: [{ s, uid, text, exp, amen: [uid...] }], amen: { uid: { n, t } } = 내 촛불에 함께 기도한 사람 누적 수
const bw = { month: monthKey(), bytes: 0 };
let worldDirty = false;
let lastSavedBytes = 0;

const players = new Map(); // id → Player
const rooms = [];
const ipCount = new Map();
let online = 0;
let currentLevel = 0; // 0 정상 / 1 전송 절반 / 2 위치 중단(조용한 모드) / 3 신규 입장 제한
let idCursor = 0;
let massSig = '';

function loadWorld(doc) {
  if (!doc) return;
  const now = Date.now();
  // 예전 형식(기도문 없는 촛불)은 버림
  world.candles = (doc.candles || [])
    .filter((c) => c.exp > now && typeof c.text === 'string' && c.s >= 0 && c.s < cfg.candleSlots)
    .map((c) => ({ ...c, amen: Array.isArray(c.amen) ? c.amen.slice(0, 300) : [] }));
  world.visits = doc.visits || {};
  world.amen = doc.amen && typeof doc.amen === 'object' ? doc.amen : {};
  if (doc.bw && doc.bw.month === bw.month) bw.bytes = doc.bw.bytes || 0;
  lastSavedBytes = bw.bytes;
}
loadWorld(await store.load().catch((e) => { console.warn('[store] load 실패:', e.message); return null; }));

async function persist() {
  if (!worldDirty && bw.bytes === lastSavedBytes) return;
  const cutoff = Date.now() - 120 * DAY; // 120일 넘게 소식이 없는 사람의 누적 수는 정리 (저장 크기 관리)
  for (const [k, v] of Object.entries(world.amen)) if (!v || v.t < cutoff) delete world.amen[k];
  const doc = { v: 3, candles: world.candles, visits: world.visits, amen: world.amen, bw };
  try {
    await store.save(doc);
    worldDirty = false;
    lastSavedBytes = bw.bytes;
  } catch (e) {
    console.warn('[store] save 실패:', e.message);
  }
}

// ───────────────────────── 대역폭 가드 ─────────────────────────
function computeLevel() {
  if (!cfg.bandwidthBudgetBytes) return 0;
  const f = (bw.bytes * cfg.bandwidthOverhead) / cfg.bandwidthBudgetBytes;
  return f < 0.7 ? 0 : f < 0.9 ? 1 : f < 1 ? 2 : 3;
}

function send(p, data) {
  const ws = p.ws;
  if (ws.readyState !== 1) return false;
  ws.send(data);
  bw.bytes += (typeof data === 'string' ? Buffer.byteLength(data) : data.byteLength) + 4;
  return true;
}
const sendJSON = (p, obj) => send(p, JSON.stringify(obj));
const notice = (p, msg) => sendJSON(p, { t: 'notice', msg });

function broadcastRoom(room, obj, except = null) {
  const s = JSON.stringify(obj);
  for (const p of room.players.values()) if (p !== except) send(p, s);
}
// 전역 이벤트 → 버스 → 이 서버의 모든 방
const globalBroadcast = (obj) => bus.publish('global', obj);
bus.subscribe('global', (obj) => {
  const s = JSON.stringify(obj);
  for (const p of players.values()) send(p, s);
});

// 같은 내용을 여러 명에게 보낼 때: 한 번 만든 패킷을 그대로 보냄 (사람마다 새로 만들지 않음). 느린 연결이면 false
function sendBuf(r, buf) {
  if (r.ws.readyState !== 1) return true;
  if (r.ws.bufferedAmount > 65536) return false;
  r.ws.send(buf);
  bw.bytes += buf.byteLength + 4;
  return true;
}

function sendSnap(r, ups, hides) {
  if (r.ws.readyState !== 1) return true;
  if (r.ws.bufferedAmount > 65536) return false; // 느린 연결은 위치 패킷을 건너뜀
  const buf = encodeSnapshot(ups, hides);
  r.ws.send(buf);
  bw.bytes += buf.byteLength + 4;
  return true;
}

// ───────────────────────── 방 / 플레이어 ─────────────────────────
class Player {
  constructor(ws, ip) {
    this.ws = ws; this.ip = ip; this.id = 0; this.joined = false;
    this.name = ''; this.look = [0, 0];
    this.x = 0; this.z = 16; this.ry = Math.PI; this.st = STATE.IDLE;
    this.lastMoveAt = Date.now(); this.dirty = false; this.moved = false; this.rescan = false;
    this.interest = new Set(); this.room = null; this.alive = true;
    this.tokens = 40; this.tokAt = Date.now(); this.strikes = 0;
    this.lastCandleAt = 0; this.lastProfileAt = 0; this.lastAmenAt = 0; this.uid = '';
  }
}

const pub = (q) => ({ id: q.id, name: q.name, look: q.look, x: r2(q.x), z: r2(q.z), ry: r2(q.ry), st: q.st });
const R2 = () => (cfg.aoiRadius > 0 ? cfg.aoiRadius ** 2 : Infinity);

class Room {
  constructor(id) { this.id = id; this.players = new Map(); }

  tick(positionsOff) {
    const list = [...this.players.values()];
    if (positionsOff) {
      for (const p of list) { p.dirty = false; p.moved = false; }
      return;
    }
    const movers = list.filter((p) => p.dirty);
    if (!movers.length && !list.some((p) => p.rescan)) return;
    const range2 = R2();

    if (range2 === Infinity) { // 멀리 있는 사람도 모두 보이게(AOI 끔): 모두에게 같은 패킷이라 한 번만 인코딩해 같은 버퍼를 보냄
      const shared = movers.length ? encodeSnapshot(movers, []) : null; // 자기 자신의 항목이 들어 있어도 클라이언트가 무시함
      let full = null;
      for (const r of list) {
        if (r.rescan) { // 예전에 전송이 밀려서 놓친 사람: 모든 사람의 현재 위치를 다시 보냄
          full ||= encodeSnapshot(list, []);
          if (sendBuf(r, full)) r.rescan = false;
        } else if (shared && !sendBuf(r, shared)) r.rescan = true;
      }
      for (const p of list) { p.dirty = false; p.moved = false; }
      return;
    }

    for (const r of list) {
      const ups = [];
      const hides = [];
      if (range2 === Infinity) {
        for (const m of movers) if (m !== r) ups.push(m);
      } else {
        const scan = r.moved || r.rescan ? list : movers;
        for (const q of scan) {
          if (q === r) continue;
          const dx = q.x - r.x;
          const dz = q.z - r.z;
          const inNow = dx * dx + dz * dz <= range2;
          const was = r.interest.has(q.id);
          if (inNow) {
            if (!was || q.dirty) ups.push(q);
            r.interest.add(q.id);
          } else if (was) {
            hides.push(q.id);
            r.interest.delete(q.id);
          }
        }
      }
      r.rescan = false;
      if ((ups.length || hides.length) && !sendSnap(r, ups, hides)) {
        // 전송을 건너뛰었다면 다음 틱에 전체 재평가해서 다시 보내기
        for (const u of ups) r.interest.delete(u.id);
        for (const h of hides) r.interest.add(h);
        r.rescan = true;
      }
    }
    for (const p of list) { p.dirty = false; p.moved = false; }
  }
}

function pickRoom() {
  let best = null;
  for (const r of rooms) {
    if (r.players.size < cfg.maxPerRoom && (!best || r.players.size > best.players.size)) best = r; // 가장 찬 방부터
  }
  if (!best) {
    if (rooms.length * cfg.maxPerRoom >= cfg.maxTotal) return null;
    best = new Room(rooms.length + 1);
    rooms.push(best);
  }
  return best;
}

function allocId() {
  for (let i = 0; i < 65535; i++) {
    idCursor = (idCursor % 65535) + 1;
    if (!players.has(idCursor)) return idCursor;
  }
  return 0;
}

// 지금 기도 동작(서서/앉아서) 중인 사람 수: 성당의 조명과 '함께 기도 중' 표시에 쓰임
const praying = () => {
  let n = 0;
  for (const q of players.values()) if (q.st === STATE.PRAY || q.st === STATE.SIT_PRAY) n++;
  return n;
};
let lastPray = 0;
const ipAmen = new Map(); // ip → { t, n }: 같은 곳에서 한 시간에 40번까지만 '함께 기도'

let statTimer = null;
function scheduleStat() {
  if (statTimer) return;
  statTimer = setTimeout(() => {
    statTimer = null;
    globalBroadcast({ t: 'stat', n: online, level: currentLevel, pray: praying() });
  }, 1500);
}

function leave(p) {
  if (!p.joined) return;
  p.joined = false;
  const room = p.room;
  room.players.delete(p.id);
  players.delete(p.id);
  online--;
  for (const q of room.players.values()) q.interest.delete(p.id);
  broadcastRoom(room, { t: 'left', id: p.id });
  scheduleStat();
}

// ───────────────────────── 메시지 처리 ─────────────────────────
function rateOk(p) {
  const now = Date.now();
  p.tokens = Math.min(40, p.tokens + ((now - p.tokAt) / 1000) * 25);
  p.tokAt = now;
  if (p.tokens < 1) {
    if (++p.strikes > 200) p.ws.close(1008, 'rate');
    return false;
  }
  p.tokens -= 1;
  return true;
}

function onJoin(p, m) {
  if (p.joined) return;
  const room = currentLevel < 3 && online < cfg.maxTotal ? pickRoom() : null;
  const id = room ? allocId() : 0;
  if (!room || !id) {
    sendJSON(p, { t: 'full', reason: currentLevel >= 3 ? 'budget' : 'capacity' });
    p.ws.close(4002, 'full');
    return;
  }
  p.id = id;
  p.name = sanitizeName(m.name) || DEFAULT_NAMES[id % DEFAULT_NAMES.length];
  p.look = sanitizeLook(m.look);
  p.uid = typeof m.uid === 'string' && /^[a-z0-9]{8,32}$/.test(m.uid) ? m.uid : `c${id}`;
  const start = clampToWorld({ x: Number.isFinite(m.x) ? m.x : 0, z: Number.isFinite(m.z) ? m.z : 16 });
  p.x = start.x;
  p.z = start.z;
  p.joined = true;
  p.room = room;
  p.lastMoveAt = Date.now();
  room.players.set(id, p);
  players.set(id, p);
  online++;

  const day = dayKey();
  world.visits[day] = (world.visits[day] || 0) + 1;
  for (const k of Object.keys(world.visits).sort().slice(0, -14)) delete world.visits[k];
  worldDirty = true;

  const range2 = R2();
  const roster = [];
  const outside = [];
  for (const q of room.players.values()) {
    if (q === p) continue;
    roster.push(pub(q));
    const dx = q.x - p.x;
    const dz = q.z - p.z;
    const inR = dx * dx + dz * dz <= range2;
    sendJSON(q, { t: 'joined', p: pub(p) });
    if (inR) { p.interest.add(q.id); q.interest.add(p.id); } else { outside.push(q.id); sendSnap(q, [], [p.id]); }
  }

  sendJSON(p, {
    t: 'welcome', id, name: p.name, look: p.look, room: room.id, players: roster,
    candles: world.candles.map((c) => ({ s: c.s, text: c.text, n: c.amen.length })),
    amened: world.candles.filter((c) => c.amen.includes(p.uid)).map((c) => c.s),
    amenTotal: world.amen[p.uid]?.n || 0,
    mine: world.candles.find((c) => c.uid === p.uid)?.s ?? -1,
    mass: getMassState(Date.now(), cfg.massDemo),
    stat: { n: online, level: currentLevel, pray: praying() },
    serverTime: Date.now(), tier: cfg.tier,
    cfg: { tickHz: cfg.tickHz, visibleCap: cfg.visibleCap, prayerMax: cfg.prayerMax, candleSlots: cfg.candleSlots },
  });
  if (outside.length) sendSnap(p, [], outside);
  scheduleStat();
}

function onMove(p, v) {
  let { x, z, ry, st } = decodeMove(v);
  if (st > STATE.SIT_PRAY) return; // 0~7 (앉은 채 기도 포함)만 허용
  const now = Date.now();
  const dt = clamp((now - p.lastMoveAt) / 1000, 0.02, 1.5);
  p.lastMoveAt = now;
  ({ x, z } = clampToWorld({ x, z }));
  let dx = x - p.x;
  let dz = z - p.z;
  const d = Math.hypot(dx, dz);
  const maxD = MAX_SPEED * 1.6 * dt + 0.3; // 속도 위조 방지
  if (d > maxD) {
    const k = maxD / d;
    dx *= k; dz *= k;
    x = p.x + dx; z = p.z + dz;
  }
  const moved = Math.abs(dx) > 0.01 || Math.abs(dz) > 0.01;
  if (moved && st >= STATE.SIT) st = STATE.WALK;
  const dr = Math.atan2(Math.sin(ry - p.ry), Math.cos(ry - p.ry));
  if (moved || st !== p.st || Math.abs(dr) > 0.03) {
    p.x = x; p.z = z; p.ry = ry; p.st = st;
    p.dirty = true;
    if (moved) p.moved = true;
  }
}

// 이름표/스카프·머리색 변경. 결과는 본인 포함 같은 방 모두에게 알려서 서버 값이 기준이 되게 합니다.
function onProfile(p, m) {
  const now = Date.now();
  if (now - p.lastProfileAt < 3000) {
    notice(p, '잠시 뒤에 다시 바꿀 수 있어요.');
    return sendJSON(p, { t: 'profile', p: pub(p) }); // 본인 화면을 서버 값으로 되돌림
  }
  const name = sanitizeName(m.name);
  if (!name) {
    notice(p, '사용할 수 없는 이름이에요.');
    return sendJSON(p, { t: 'profile', p: pub(p) });
  }
  p.lastProfileAt = now;
  p.name = name;
  p.look = sanitizeLook(m.look);
  broadcastRoom(p.room, { t: 'profile', p: pub(p) });
}

function care(p) { sendJSON(p, { t: 'care', msg: cfg.careMessage }); }

// 촛대 한 개에 불을 붙이며 기도문을 남김. 한 사람(uid)당 한 개. 내 초면 기도문 수정.
function sendMine(uid, slot) {
  for (const q of players.values()) if (q.uid === uid) sendJSON(q, { t: 'mine', s: slot });
}

function onLight(p, m) {
  const now = Date.now();
  const s = Number(m.s);
  if (!Number.isInteger(s) || s < 0 || s >= cfg.candleSlots) return;
  if (isCrisis(m.text)) return care(p); // 공개하지 않고 본인에게만 안내
  if (now - p.lastCandleAt < cfg.candleCooldownMs) return;
  const r = cleanText(m.text, cfg.prayerMax);
  if (!r.ok) {
    if (r.reason === 'link') notice(p, '링크는 남길 수 없어요.');
    else if (r.reason === 'filtered') notice(p, '이 표현은 남길 수 없어요.');
    else notice(p, '기도문을 적어 주세요.');
    return;
  }
  const mine = world.candles.find((c) => c.uid === p.uid);
  const at = world.candles.find((c) => c.s === s);
  if (at && at.uid !== p.uid) return notice(p, '이미 다른 분이 켠 초예요.');
  if (mine && mine.s !== s) return notice(p, '촛불은 한 개만 켤 수 있어요.');
  p.lastCandleAt = now;
  if (at) { at.text = r.text; at.exp = now + cfg.candleTtlMs; }
  else world.candles.push({ s, uid: p.uid, text: r.text, exp: now + cfg.candleTtlMs, amen: [] });
  worldDirty = true;
  globalBroadcast({ t: 'candle', s, text: r.text, n: world.candles.find((c) => c.s === s)?.amen.length || 0 });
  sendMine(p.uid, s);
  notice(p, at ? '기도문을 고쳤어요.' : '촛불을 켰어요.');
}

function onSnuff(p, m) {
  const i = world.candles.findIndex((c) => c.s === Number(m.s) && c.uid === p.uid);
  if (i < 0) return;
  const [c] = world.candles.splice(i, 1);
  worldDirty = true;
  globalBroadcast({ t: 'candleOff', s: c.s });
  sendMine(p.uid, -1);
  notice(p, '촛불을 껐어요.');
}

// 다른 분의 촛불 기도에 '함께 기도해요'. 사람(uid)마다 촛불 하나에 한 번. 촛불 주인에게는 몇 명이 함께했는지 알려 줌
function onAmen(p, m) {
  const now = Date.now();
  const s = Number(m.s);
  if (!Number.isInteger(s) || s < 0 || s >= cfg.candleSlots) return;
  if (now - p.lastAmenAt < 700) return; // 연타 방지
  const c = world.candles.find((q) => q.s === s);
  if (!c) return notice(p, '이미 꺼진 촛불이에요.');
  if (c.uid === p.uid) return notice(p, '내 촛불이에요.');
  if (c.amen.includes(p.uid) || c.amen.length >= 300) return sendJSON(p, { t: 'amenOk', s, again: true });
  const rec = ipAmen.get(p.ip);
  if (!rec || now - rec.t > 3600_000) ipAmen.set(p.ip, { t: now, n: 1 });
  else if (++rec.n > 40) return notice(p, '잠시 뒤에 다시 함께 기도해 주세요.');
  p.lastAmenAt = now;
  c.amen.push(p.uid);
  const tot = world.amen[c.uid] || (world.amen[c.uid] = { n: 0, t: now });
  tot.n++; tot.t = now;
  worldDirty = true;
  globalBroadcast({ t: 'amen', s, n: c.amen.length });
  sendJSON(p, { t: 'amenOk', s });
  for (const q of players.values()) if (q.uid === c.uid) sendJSON(q, { t: 'amenNote', s, n: c.amen.length, total: tot.n });
}

function handleMessage(p, data, isBinary) {
  if (!rateOk(p)) return;
  const buf = Array.isArray(data) ? Buffer.concat(data) : Buffer.from(data);
  if (isBinary) {
    if (p.joined && buf.length === 7 && buf[0] === OP.MOVE) onMove(p, new DataView(buf.buffer, buf.byteOffset, buf.byteLength));
    return;
  }
  let m;
  try { m = JSON.parse(buf.toString()); } catch { return; }
  if (!m || typeof m.t !== 'string') return;
  if (m.t === 'join') return onJoin(p, m);
  if (!p.joined) return;
  switch (m.t) {
    case 'light': return onLight(p, m);
    case 'snuff': return onSnuff(p, m);
    case 'amen': return onAmen(p, m);
    case 'profile': return onProfile(p, m);
    default: // 'hb' 등은 무시 (연결 유지용)
  }
}

// ───────────────────────── HTTP / WebSocket ─────────────────────────
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.webp': 'image/webp', '.webmanifest': 'application/manifest+json',
};

function serveStatic(req, res) {
  let url;
  try { url = decodeURIComponent((req.url || '/').split('?')[0]); } catch { res.writeHead(400); return res.end(); }
  if (url === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: true, online, level: currentLevel, tier: cfg.tier }));
  }
  if (!cfg.serveStatic) { res.writeHead(404); return res.end(); }
  if (url.endsWith('/')) url += 'index.html';
  const file = path.normalize(path.join(CLIENT_DIR, url));
  if (!file.startsWith(CLIENT_DIR + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'public, max-age=300',
    });
    res.end(buf);
  });
}

const server = http.createServer(serveStatic);
const wss = new WebSocketServer({ noServer: true, maxPayload: 1024, perMessageDeflate: false });

function clientIp(req) {
  if (cfg.trustProxy) {
    const xf = req.headers['x-forwarded-for'];
    if (xf) return String(xf).split(',')[0].trim();
  }
  return req.socket.remoteAddress || '?';
}

server.on('upgrade', (req, socket, head) => {
  const reject = (code) => { socket.write(`HTTP/1.1 ${code}\r\nConnection: close\r\n\r\n`); socket.destroy(); };
  if ((req.url || '').split('?')[0] !== '/ws') return reject('404 Not Found');
  const origin = req.headers.origin;
  if (cfg.allowedOrigins.length && !cfg.allowedOrigins.includes(origin)) return reject('403 Forbidden');
  const ip = clientIp(req);
  if ((ipCount.get(ip) || 0) >= cfg.maxConnPerIp) return reject('429 Too Many Requests');
  ipCount.set(ip, (ipCount.get(ip) || 0) + 1);
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req, ip));
});

wss.on('connection', (ws, req, ip) => {
  const p = new Player(ws, ip);
  const joinTimer = setTimeout(() => { if (!p.joined) ws.close(4001, 'join timeout'); }, 10_000);
  ws.on('pong', () => { p.alive = true; });
  ws.on('message', (data, isBinary) => handleMessage(p, data, isBinary));
  ws.on('close', () => {
    clearTimeout(joinTimer);
    leave(p);
    const n = (ipCount.get(ip) || 1) - 1;
    if (n <= 0) ipCount.delete(ip); else ipCount.set(ip, n);
  });
  ws.on('error', () => {});
});

// ───────────────────────── 주기 작업 ─────────────────────────
function tickLoop() {
  const hz = currentLevel === 0 ? cfg.tickHz : Math.max(1, cfg.tickHz / 2);
  for (const r of rooms) r.tick(currentLevel >= 2);
  setTimeout(tickLoop, 1000 / hz);
}
tickLoop();

setInterval(() => { // 1초: 대역폭 단계, 월 초기화, 미사 단계
  if (monthKey() !== bw.month) { bw.month = monthKey(); bw.bytes = 0; lastSavedBytes = 0; }
  const lv = computeLevel();
  if (lv !== currentLevel) {
    console.log(`[bandwidth] level ${currentLevel} → ${lv} (${(bw.bytes / 1e9).toFixed(2)}GB 전송)`);
    currentLevel = lv;
    globalBroadcast({ t: 'stat', n: online, level: currentLevel, pray: praying() });
  }
  const pr = praying();
  if (pr !== lastPray) { lastPray = pr; globalBroadcast({ t: 'stat', n: online, level: currentLevel, pray: pr }); }
  const ms = getMassState(Date.now(), cfg.massDemo);
  const sig = ms.active ? `${ms.id}:${ms.phaseKey}:${ms.startsAt}` : 'idle';
  if (sig !== massSig) { massSig = sig; globalBroadcast({ t: 'mass', m: ms }); }
}, 1000);

setInterval(() => { // 1분: 만료된 촛불 정리
  const now = Date.now();
  for (const [ip, r] of ipAmen) if (now - r.t > 3600_000) ipAmen.delete(ip);
  const gone = world.candles.filter((c) => c.exp <= now);
  if (gone.length) {
    world.candles = world.candles.filter((c) => c.exp > now);
    worldDirty = true;
    for (const c of gone) globalBroadcast({ t: 'candleOff', s: c.s });
  }
}, 60_000);

setInterval(() => { // 30초: 죽은 연결 정리 (+ 서버가 잠들지 않도록 트래픽 유지)
  for (const p of players.values()) {
    if (!p.alive) { p.ws.terminate(); continue; }
    p.alive = false;
    try { p.ws.ping(); } catch { /* 무시 */ }
  }
}, 30_000);

setInterval(persist, cfg.persistEveryMs);

async function shutdown() {
  console.log('[shutdown] 저장 후 종료');
  for (const p of players.values()) { sendJSON(p, { t: 'bye', reason: 'restart' }); p.ws.close(1001, 'restart'); }
  await persist();
  setTimeout(() => process.exit(0), 500);
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

server.listen(cfg.port, () => {
  console.log(`[cathedral] tier=${cfg.tier} port=${cfg.port} store=${store.name} bus=${bus.name} ` +
    `maxTotal=${cfg.maxTotal} tickHz=${cfg.tickHz} aoi=${cfg.aoiRadius} bw=${(bw.bytes / 1e9).toFixed(2)}GB`);
});
