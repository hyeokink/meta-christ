import { kstKey } from './liturgy.js';

// 내 방문·기도 이력. 이 기기(브라우저)에만 저장되고 서버에는 올라가지 않습니다 (개인정보를 모으지 않기 위해).
// 그래서 기기를 바꾸거나 브라우저 데이터를 지우면 이력도 사라집니다. 날짜는 모두 한국 시간.
//  visits   { 'YYYY-MM-DD': true }                      그날 방문
//  prayers  { 'YYYY-MM-DD': { c, p, a, m } }            c 촛불 기도 · p 기도 동작 10초 이상 · a 다른 분 기도에 함께한 횟수 · m 정해진 기도 시간에 1분 이상 함께
//  candles  [{ d, slot, text, n }]                      내가 켠 촛불 기록 (n = 함께 기도해 준 사람 수)
//  amenSeen 서버가 알려 준 '나를 위해 함께 기도한 사람' 누적 수,  amenByDay: 날짜별로 알게 된 수
const KEY = 'cathedral:history:v1';
const blank = () => ({ visits: {}, prayers: {}, candles: [], amenGiven: 0, amenSeen: 0, amenByDay: {}, once: {} });

function load() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null');
    return v && typeof v === 'object' ? { ...blank(), ...v } : blank();
  } catch { return blank(); }
}
let data = load();
const subs = new Set();

function trim(obj, keep = 400) { // 오래된 날짜 정리 (키가 날짜 문자열이라 정렬하면 오래된 순)
  const keys = Object.keys(obj).sort();
  for (const k of keys.slice(0, Math.max(0, keys.length - keep))) delete obj[k];
}
function save() {
  trim(data.visits); trim(data.prayers); trim(data.amenByDay);
  if (data.candles.length > 100) data.candles = data.candles.slice(-100);
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* 무시 */ }
  subs.forEach((f) => { try { f(); } catch { /* 무시 */ } });
}

export function subscribe(fn) { subs.add(fn); return () => subs.delete(fn); }

export function markVisit() {
  const k = kstKey();
  if (data.visits[k]) return;
  data.visits[k] = true;
  save();
}

// kind: 'c' 촛불 · 'p' 기도 동작 · 'm' 기도 시간 · 'a' 함께 기도(n 번)
export function markPrayer(kind, n = 1) {
  const k = kstKey();
  const p = (data.prayers[k] ||= { c: 0, p: 0, a: 0, m: 0 });
  if (kind === 'a') { p.a += n; data.amenGiven += n; } else p[kind] = 1;
  data.visits[k] = true; // 기도한 날은 방문한 날이기도 함
  save();
}

export function recordCandle(slot, text) {
  const k = kstKey();
  const last = data.candles[data.candles.length - 1];
  if (last && last.slot === slot && last.d === k) last.text = text; // 같은 날 같은 촛불의 기도문 수정
  else data.candles.push({ d: k, slot, text, n: 0 });
  save();
}

// 내 촛불에 함께 기도한 사람 수가 늘었을 때
export function setCandleAmen(slot, n) {
  for (let i = data.candles.length - 1; i >= 0; i--) {
    if (data.candles[i].slot === slot) { if (n > data.candles[i].n) { data.candles[i].n = n; save(); } return; }
  }
}

// 서버가 알려 준 누적 수(total). 늘어난 만큼을 '오늘 알게 된 함께 기도'로 기록
export function setAmenTotal(total) {
  total = Number(total) || 0;
  if (total > data.amenSeen) {
    const k = kstKey();
    data.amenByDay[k] = (data.amenByDay[k] || 0) + (total - data.amenSeen);
  }
  if (total !== data.amenSeen) { data.amenSeen = total; save(); }
}

// 하루에 한 번만 보여 줄 안내용 (예: 대림 시기 안내 토스트). 처음이면 true
export function once(name) {
  const k = kstKey();
  if (data.once[name] === k) return false;
  data.once[name] = k;
  save();
  return true;
}

const prayedOf = (p) => !!p && (p.c || p.p || p.a > 0 || p.m);

export function dayInfo(key) {
  const p = data.prayers[key];
  return {
    visited: !!data.visits[key] || prayedOf(p),
    prayed: prayedOf(p),
    c: p ? p.c : 0, p: p ? p.p : 0, a: p ? p.a : 0, m: p ? p.m : 0,
    amenRecv: data.amenByDay[key] || 0,
  };
}

export function monthStats(y, m0) {
  const days = new Date(Date.UTC(y, m0 + 1, 0)).getUTCDate();
  let visit = 0; let pray = 0;
  for (let d = 1; d <= days; d++) {
    const i = dayInfo(`${y}-${String(m0 + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
    if (i.visited) visit++;
    if (i.prayed) pray++;
  }
  return { visit, pray };
}

export function totals() {
  return {
    visitDays: Object.keys(data.visits).length,
    prayDays: Object.values(data.prayers).filter(prayedOf).length,
    amenRecv: data.amenSeen,
    amenGiven: data.amenGiven,
    candleCount: data.candles.length,
  };
}

// 이어서 기도한 날 수: 오늘(또는 어제)까지 하루도 빠짐없이 기도한 날이 며칠인지. 끊기면 0 (누적 기도일은 그대로)
export function streak() {
  const day = 86400_000;
  let t = Date.now();
  if (!prayedOf(data.prayers[kstKey(t)])) t -= day; // 오늘 아직 안 했으면 어제부터 셈
  let n = 0;
  while (prayedOf(data.prayers[kstKey(t)])) { n++; t -= day; }
  return n;
}

export const candleList = () => [...data.candles].reverse();
