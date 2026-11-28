import { LOOK_SIZES } from '../client/shared/protocol.js';

// 닉네임/채팅/기도 제목 정리와 간단한 필터.
// 완벽한 필터는 불가능하므로 신고·차단·임시 뮤트(server.js)와 함께 사용합니다.
const extra = (process.env.EXTRA_BANNED || '').split(',').map((s) => s.trim()).filter(Boolean);
const BANNED = [/시발|씨발|ㅅㅂ|ㅆㅂ|병신|ㅂㅅ|지랄|개새끼|좆|염병/i, ...extra.map((w) => new RegExp(escapeRe(w), 'i'))];
const URL_RE = /(https?:\/\/|www\.|[a-z0-9-]+\.(com|net|kr|io|me|co|link)\b)/i;
const CRISIS_RE = /자살|자해|죽고\s*싶|죽어\s*버리|목숨을?\s*끊|살기\s*싫|사라지고\s*싶/;

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const clip = (s, max) => Array.from(s).slice(0, max).join('');

export function isBanned(text) {
  return BANNED.some((re) => re.test(text));
}

export function isCrisis(text) {
  return typeof text === 'string' && CRISIS_RE.test(text);
}

export function sanitizeName(raw) {
  if (typeof raw !== 'string') return '';
  let s = raw.normalize('NFC').replace(/[^\p{L}\p{N} _-]/gu, '').replace(/\s+/g, ' ').trim();
  s = clip(s, 10).trim();
  return isBanned(s) ? '' : s;
}

export function sanitizeLook(raw) {
  const a = Array.isArray(raw) ? raw : [];
  const int = (v, max) => {
    const n = Number(v);
    return Number.isInteger(n) && n >= 0 && n < max ? n : 0;
  };
  return LOOK_SIZES.map((max, i) => int(a[i], max)); // [스카프색, 머리색, 머리모양, 모자, 안경, 옷색, 하의, 가방]
}

// 반환: { ok:true, text } | { ok:false, reason: 'empty'|'link'|'filtered' }
export function cleanText(raw, max) {
  if (typeof raw !== 'string') return { ok: false, reason: 'empty' };
  const text = clip(raw.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim(), max);
  if (!text) return { ok: false, reason: 'empty' };
  if (URL_RE.test(text)) return { ok: false, reason: 'link' };
  if (isBanned(text)) return { ok: false, reason: 'filtered' };
  return { ok: true, text };
}
