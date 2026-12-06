import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fabricMat, scaleUV } from './fabric.js';
import { taperedTube, spikyHairSet, brimGeometry, bowGeometries } from './hairParts.js';
import { SCARF_COLORS, HAIR_COLORS, TOP_COLORS, HAIR_STYLES, HATS, GLASSES, BOTTOMS, normalizeLook } from './looks.js';
import {
  DEFAULT_CONFIG as C, evalLoftedPoint, createLoftedPatchGeometry, createThickLoftedPatchGeometry,
  createThickFrontBangGeometry, createShirtGeometry, createSkirtGeometry, createRoundedSleeveGeometry,
} from './avatar.js?v=11';

// 다른 사람(원격 플레이어)용 가벼운 아바타.
// 내 아바타(avatar.js)와 같은 치수·같은 도형 함수를 쓰되 면 수를 줄이고, 모두가 똑같은 부분(얼굴·몸·팔다리)은 지오메트리를 하나만 만들어 모두가 공유합니다.
//  · 가까이(near): 머리·팔꿈치·다리가 움직이는 관절 아바타 (약 20개 메시)
//  · 멀리(far)   : 같은 모양을 재질별로 합친 정지 자세 (약 8개 메시) → 멀리 있는 사람이 많아도 그리는 양이 적음
// 지오메트리는 '구조'(머리 모양·모자·안경·하의·가방)별로 한 번만 만들어 캐시하고, 색은 재질로 입힙니다.
export { SCARF_COLORS, HAIR_COLORS };

const PI = Math.PI;
const TAU = Math.PI * 2;
const col = (h) => new THREE.Color(h);
const SKIN = col(C.skinColor); const NOSE = col(C.noseColor); const CHEEK = col(C.cheekColor);
const DARK = col(C.eyeColor); const MOUTH = col(C.mouthColor); const WHITE = col('#ffffff');
const SHOE = col(C.shoeColor); const SOLE = col('#f8fafc'); const METAL = col('#1e293b');

// ── 내 아바타와 같은 치수 ──
const HP = { w: C.headWidth * C.headScale, h: C.headHeight * C.headScale, d: C.headDepth * C.headScale, roundness: C.headRoundness, topS: C.headTopWidth, upMidS: C.headUpperMidWidth, midS: C.headMidWidth, lowMidS: C.headLowerMidWidth, botS: C.headBotWidth };
const TP = { w: C.torsoWidth, h: C.torsoHeight, d: C.torsoDepth, roundness: C.torsoRoundness, topS: C.torsoTopWidth, upMidS: C.torsoUpperMidWidth, midS: C.torsoMidWidth, lowMidS: C.torsoLowerMidWidth, botS: C.torsoBotWidth };
const PP = { w: C.pelvisWidth, h: C.pelvisHeight, d: C.pelvisDepth, roundness: C.pelvisRoundness, topS: C.pelvisTopWidth, upMidS: (C.pelvisTopWidth + C.pelvisMidWidth) * 0.5, midS: C.pelvisMidWidth, lowMidS: (C.pelvisMidWidth + C.pelvisBotWidth) * 0.5, botS: C.pelvisBotWidth };
const LEG_TOP_Y = C.legLength + 0.05 + 0.0265;
const PELVIS_Y = LEG_TOP_Y + C.pelvisLegGap + C.pelvisHeight * 0.5;
const HIP = PELVIS_Y + C.pelvisHeight * 0.5 + C.torsoPelvisGap;
const HEAD_Y = TP.h + HP.h * 0.48 + 0.015; // 상체(upper) 기준 머리 중심 높이
const ARM_X = TP.w * 0.5 * C.torsoTopWidth + C.armThickness * 0.2 + C.armThickness * 0.3;
const ARM_Y = TP.h - 0.06;
export const NECK_Y = TP.h - 0.01;
const hp = (th, ph, off = 0) => evalLoftedPoint(th, ph, HP, off);

// ── 지오메트리 도우미 ──
const _v = new THREE.Vector3(); const _q = new THREE.Quaternion(); const _s = new THREE.Vector3(); const _m = new THREE.Matrix4(); const _o = new THREE.Object3D();
// geo 를 복제해 위치(p)·회전(q)·크기(s)를 구워 넣음. color 를 주면 꼭짓점 색으로, uv:false(기본)면 무늬 좌표는 버림
function place(geo, { p, q, s, color, uv = false } = {}) {
  const g = geo.clone();
  if (p) { if (p.isVector3) _v.copy(p); else _v.set(p[0], p[1], p[2]); } else _v.set(0, 0, 0);
  if (q) _q.copy(q); else _q.identity();
  if (s) _s.set(s[0], s[1], s[2]); else _s.set(1, 1, 1);
  g.applyMatrix4(_m.compose(_v, _q, _s));
  if (color) {
    const n = g.attributes.position.count; const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { arr[i * 3] = color.r; arr[i * 3 + 1] = color.g; arr[i * 3 + 2] = color.b; }
    g.setAttribute('color', new THREE.Float32BufferAttribute(arr, 3));
  }
  if (!uv && g.attributes.uv) g.deleteAttribute('uv');
  return g;
}
function ensureUV(g) {
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  return g;
}
const merge = (list) => {
  let l = list.filter(Boolean);
  if (!l.length) return null;
  if (l.some((g) => g.index) && l.some((g) => !g.index)) l = l.map((g) => (g.index ? g.toNonIndexed() : g)); // 20면체(방울)처럼 인덱스가 없는 도형이 섞여 있을 때
  const r = mergeGeometries(l, false);
  if (!r) console.warn('[avatarLite] 지오메트리를 합치지 못했어요:', l.map((g) => Object.keys(g.attributes).join('+')));
  return r;
};
// 점 pt 에서 머리 바깥쪽을 바라보는 방향 (내 아바타의 눈·입 배치와 같은 방식)
function frame(pt, { flip = true, tilt = 0 } = {}) {
  _o.position.copy(pt); _o.rotation.set(0, 0, 0); _o.quaternion.identity();
  _o.lookAt(0, pt.y, 0);
  if (flip) _o.rotateY(PI);
  if (tilt) _o.rotateZ(tilt);
  return _o.quaternion.clone();
}
function barGeo(len, r) { // 눈썹: 양 끝이 둥근 막대
  const cyl = new THREE.CylinderGeometry(r, r, len, 6); cyl.rotateZ(PI / 2);
  const a = new THREE.SphereGeometry(r, 5, 4); a.translate(-len / 2, 0, 0);
  const b = new THREE.SphereGeometry(r, 5, 4); b.translate(len / 2, 0, 0);
  return merge([cyl, a, b]);
}

// ───────── 얼굴 (모두 같음 → 한 번만 만들어 공유) ─────────
let FACE = null;
function face() {
  if (FACE) return FACE;
  const skin = []; const basic = []; const eyes = [];
  skin.push(place(createLoftedPatchGeometry(0, TAU, 0, PI, HP, 0, 24, 16), { color: SKIN })); // 머리
  [-1, 1].forEach((side) => { // 귀
    const ep = hp(side * PI * 0.5, PI * 0.52, 0.005);
    skin.push(place(new THREE.SphereGeometry(0.06 * C.earSize, 8, 6), { p: [ep.x + side * C.earXOffset, C.earY, ep.z], s: [0.55, 1.15, 0.85], color: SKIN }));
  });
  const np = hp(0, PI * C.noseY, C.noseZ); // 코
  skin.push(place(new THREE.SphereGeometry(0.032 * C.noseSize, 8, 6), { p: np, s: [C.noseScaleX, C.noseScaleY, 0.85], color: NOSE }));
  [-C.eyeSpacing, C.eyeSpacing].forEach((th) => {
    const side = th < 0 ? -1 : 1;
    const bp = hp(th, PI * (C.eyeY - 0.075), 0.008); // 눈썹
    basic.push(place(barGeo(0.056 * C.eyeSize, 0.0085 * C.browThickness), { p: bp, q: frame(bp, { tilt: side * C.browTilt }), color: DARK }));
    const cp = hp(th + side * 0.22, PI * (C.eyeY + 0.075), 0.004); // 뺨
    basic.push(place(new THREE.SphereGeometry(0.038 * C.cheekSize, 6, 4), { p: cp, q: frame(cp, { flip: false }), s: [1.25, 0.68, 0.28], color: CHEEK }));
    const es = C.eyeSize; // 눈: 반짝이가 달린 검은 타원 (원점 중심 → 메시를 눈 위치에 놓고 세로로 줄이면 감김)
    const ep = hp(th, PI * C.eyeY, 0.006);
    const eg = merge([
      place(new THREE.SphereGeometry(0.045 * es, 8, 6), { s: [C.eyeScaleX, C.eyeScaleY, 0.38], color: DARK }),
      place(new THREE.SphereGeometry(0.014 * es, 6, 5), { p: [side * 0.012 * es, 0.015 * es, 0.014], color: WHITE }),
      place(new THREE.SphereGeometry(0.008 * es, 5, 4), { p: [-side * 0.012 * es, -0.012 * es, 0.014], color: WHITE }),
    ]);
    eyes.push({ geo: eg, pos: ep, q: frame(ep, { tilt: side * C.eyeTilt }) });
  });
  const mp = hp(0, PI * C.mouthY, 0.008); // 입: 웃는 곡선 + 양 끝
  const mr = 0.048 * C.mouthSize; const mt = 0.011 * C.mouthSize;
  const smile = new THREE.TorusGeometry(mr, mt, 6, 12, PI); smile.rotateZ(PI);
  const capL = new THREE.SphereGeometry(mt, 5, 4); capL.translate(-mr, 0, 0);
  const capR = new THREE.SphereGeometry(mt, 5, 4); capR.translate(mr, 0, 0);
  basic.push(place(merge([smile, capL, capR]), { p: mp, q: frame(mp), color: MOUTH }));
  FACE = { head: merge(skin), basic: merge(basic), eyes };
  return FACE;
}

// ───────── 머리카락·모자·안경 (구조별 캐시) ─────────
const hairCache = new Map();
function hairGeos(style, capHat) {
  const key = `${style}|${capHat}`;
  if (hairCache.has(key)) return hairCache.get(key);
  let out = { hair: null, tie: null };
  if (style !== 'bald') {
    const off = 0.004; const th = C.hairThickness; const list = [];
    list.push(scaleUV(createThickLoftedPatchGeometry(0, TAU, 0, PI * 0.35, HP, off, th, 18, 6, true), 3, 1));
    const backSpan = style === 'bob' || style === 'long' ? 0.52 + C.hairLength * 0.35 : 0.36 + C.hairLength * 0.25;
    list.push(scaleUV(createThickLoftedPatchGeometry(PI, PI * 1.18, PI * 0.18, PI * backSpan, HP, off + 0.002, th, 14, 8, true), 2, 1));
    [-1, 1].forEach((side) => {
      const len = style === 'long' ? 0.55 : style === 'bob' ? 0.45 : 0.30;
      list.push(createThickLoftedPatchGeometry(side * PI * 0.52, PI * 0.40, PI * 0.26, PI * len, HP, off + 0.002, th, 9, 6, true));
    });
    let tie = null;
    if (style === 'ponytail') {
      const P0 = hp(PI, PI * 0.30, 0.03); const k = 0.85 + C.hairLength * 0.5;
      const pts = [[0, 0, 0], [0, 0.035, -0.075], [0, -0.03, -0.15], [0, -0.15 * k, -0.185], [0.01, -0.27 * k, -0.15], [0.02, -0.33 * k, -0.12]].map(([x, y, z]) => new THREE.Vector3(P0.x + x, P0.y + y, P0.z + z));
      list.push(scaleUV(taperedTube(pts, (t) => 0.04 + 0.058 * Math.sin(PI * Math.min(1, t * 1.12)), 8, 16), 2, 1));
      list.push(place(new THREE.SphereGeometry(0.065, 8, 6), { p: [P0.x, P0.y + 0.012, P0.z - 0.018], s: [1, 1, 0.9], uv: true }));
      tie = place(new THREE.TorusGeometry(0.052, 0.017, 6, 12), { p: [P0.x, P0.y + 0.012, P0.z - 0.055], q: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0.35, -0.75).normalize()), uv: true });
    } else if (style === 'spiky' && !capHat) {
      list.push(spikyHairSet(hp, mergeGeometries));
    }
    if (style !== 'spiky') list.push(scaleUV(createThickFrontBangGeometry(HP, off + 0.003, th, C.bangStyle, C.bangLength, C.bangSlits, C.bangGap, C.bangAsym, 0.4, true), 1.5, 1));
    out = { hair: merge(list.map(ensureUV)), tie };
  }
  hairCache.set(key, out);
  return out;
}

const hatCache = new Map();
function hatGeo(hat) {
  if (hat === 'none') return null;
  if (hatCache.has(hat)) return hatCache.get(hat);
  const list = [];
  if (hat === 'cap') {
    list.push(scaleUV(createLoftedPatchGeometry(0, TAU, 0, PI * 0.405, HP, 0.032, 20, 8), 3, 2));
    list.push(ensureUV(brimGeometry(hp, { cols: 16 })));
    list.push(place(new THREE.SphereGeometry(0.024, 8, 6), { p: hp(0, 0, 0.034), s: [1, 0.8, 1], uv: true }));
  } else if (hat === 'beanie') {
    list.push(scaleUV(createLoftedPatchGeometry(0, TAU, 0, PI * 0.47, HP, 0.04, 20, 8), 2.5, 1));
    list.push(scaleUV(createThickLoftedPatchGeometry(0, TAU, PI * 0.35, PI * 0.15, HP, 0.036, 0.034, 24, 4), 2.5, 0.3));
    list.push(place(new THREE.IcosahedronGeometry(0.072, 1), { p: [0, HP.h * 0.5 + 0.1, 0], uv: true }));
  } else if (hat === 'ribbon') {
    const P = hp(0.85, PI * 0.27, 0.034);
    _o.position.copy(P); _o.rotation.set(0, 0, 0); _o.quaternion.identity(); _o.lookAt(P.x * 2, P.y * 2, P.z * 2);
    list.push(place(bowGeometries(mergeGeometries), { p: P, q: _o.quaternion.clone(), s: [1.15, 1.15, 1.15], uv: true }));
    const bandPts = [];
    for (let q = 0; q <= 12; q++) bandPts.push(hp(0.85 - (q / 12) * 1.7, PI * (0.27 + Math.sin((q / 12) * PI) * -0.17), 0.03));
    list.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(bandPts), 16, 0.01, 4));
  }
  const g = merge(list.map(ensureUV));
  hatCache.set(hat, g);
  return g;
}

const glassCache = new Map();
function glassGeo(kind) {
  if (kind === 'none') return null;
  if (glassCache.has(kind)) return glassCache.get(kind);
  const list = [];
  [-C.eyeSpacing, C.eyeSpacing].forEach((th) => {
    const gp = hp(th, PI * C.eyeY, 0.03);
    const ring = kind === 'round' ? new THREE.TorusGeometry(0.062 * C.eyeSize, 0.008, 6, 14) : new THREE.TorusGeometry(0.062 * C.eyeSize, 0.008, 4, 4);
    list.push(place(ring, { p: gp, q: frame(gp, { flip: false }), color: METAL }));
  });
  list.push(place(new THREE.BoxGeometry(0.07, 0.01, 0.01), { p: hp(0, PI * C.eyeY, 0.032), color: METAL }));
  const g = merge(list);
  glassCache.set(kind, g);
  return g;
}

// ───────── 몸 (하의·가방에 따라 달라짐) ─────────
const bodyCache = new Map();
function bodyGeos(bottom, pack) {
  const key = `${bottom}|${pack}`;
  if (bodyCache.has(key)) return bodyCache.get(key);
  const R = TP.w * 0.26 * C.torsoTopWidth * C.scarfSize;
  const ring = new THREE.TorusGeometry(R, 0.022 * C.scarfSize, 6, 14); ring.rotateX(PI / 2);
  const B = {
    torso: place(createLoftedPatchGeometry(0, TAU, 0, PI, TP, 0, 16, 10), { p: [0, TP.h * 0.5, 0], color: SKIN }),
    shirt: place(scaleUV(createShirtGeometry(TP, C.topWidth, C.topLength, 16, 8), 3.7, 1.1), { p: [0, TP.h * 0.5, 0], uv: true }),
    scarf: place(ring, { p: [0, TP.h, 0.01], uv: true }),
    pelvis: place(scaleUV(createLoftedPatchGeometry(0, TAU, 0, PI, PP, 0, 16, 8), 3.5, 0.6), { p: [0, PELVIS_Y, 0], uv: true }),
    skirt: bottom === 'pants' ? null : place(scaleUV(createSkirtGeometry(C.skirtLength, C.skirtTopWidth, C.skirtMidWidth, C.skirtBotWidth, C.skirtPleats, C.torsoRoundness, 0.86, 18, 6), 5, 0.9), { p: [0, 0.04, 0], uv: true }),
    pack: null, packTrim: null, packPlain: null,
  };
  if (pack) { // 가방: 몸통 + 덮개·앞주머니(어두운 색) + 지퍼·손잡이·어깨끈
    const z = -(TP.d * 0.5 * C.torsoMidWidth + 0.055); const w = TP.w * 0.72; const h = TP.h * 0.72; const y = TP.h * 0.5 + 0.01;
    B.pack = place(new THREE.BoxGeometry(w, h, 0.12), { p: [0, y, z], uv: true });
    B.packTrim = merge([
      place(new THREE.BoxGeometry(w * 1.02, h * 0.24, 0.14), { p: [0, y + h * 0.5 - h * 0.12, z - 0.004], uv: true }),
      place(new THREE.BoxGeometry(w * 0.68, h * 0.38, 0.05), { p: [0, y - h * 0.16, z - 0.085], uv: true }),
    ]);
    const plain = [
      place(new THREE.BoxGeometry(w * 0.68, 0.012, 0.012), { p: [0, y - h * 0.16 + h * 0.19, z - 0.114], color: METAL }),
      place(new THREE.TorusGeometry(0.036, 0.008, 5, 8, PI), { p: [0, y + h * 0.5 + 0.006, z - 0.004], color: METAL }),
    ];
    [-1, 1].forEach((side) => {
      const strap = new THREE.TorusGeometry(TP.d * 0.54, 0.014, 6, 12, PI * 1.1); strap.rotateY(PI / 2);
      plain.push(place(strap, { p: [side * TP.w * 0.34, TP.h * 0.5 + 0.04, 0], color: METAL }));
    });
    B.packPlain = merge(plain);
  }
  bodyCache.set(key, B);
  return B;
}

let ARMS = null;
function armGeos() {
  if (ARMS) return ARMS;
  const half = C.armLength * 0.5; const sleeveLen = C.armLength * C.sleeveLength; const sleeveR = C.armThickness * C.sleeveWidth;
  const upperSleeve = Math.min(sleeveLen, half); const foreSleeve = Math.max(0, sleeveLen - half); const foreBare = (C.armLength - half) - foreSleeve;
  const cloth = [place(new THREE.SphereGeometry(C.armThickness * C.sleeveWidth, 8, 6), { uv: true })]; // 팔꿈치 관절
  if (foreSleeve > 0.01) cloth.push(place(scaleUV(new THREE.CylinderGeometry(sleeveR, sleeveR, foreSleeve, 10), 1.2, 0.5), { p: [0, -foreSleeve * 0.5, 0], uv: true }));
  const plain = [];
  if (foreBare > 0.01) plain.push(place(new THREE.CylinderGeometry(C.armThickness * 0.9, C.armThickness * 0.85, foreBare + 0.02, 8), { p: [0, -foreSleeve - foreBare * 0.5, 0], color: SKIN }));
  plain.push(place(new THREE.SphereGeometry(C.handSize, 8, 6), { p: [0, -(C.armLength - half) - C.handSize * 0.45, 0], color: SKIN })); // 손
  ARMS = { half, sleeve: upperSleeve > 0.02 ? scaleUV(createRoundedSleeveGeometry(sleeveR * 0.94, sleeveR, upperSleeve, 10), 1.2, 0.8) : null, elbowCloth: merge(cloth), elbowPlain: merge(plain) };
  return ARMS;
}

const legCache = new Map();
function legGeos(bottom) {
  if (legCache.has(bottom)) return legCache.get(bottom);
  const isPants = bottom === 'pants'; const isLeg = bottom === 'skirt_leggings';
  const ratio = isPants ? C.pantLength : isLeg ? 0.92 : 0;
  let cover = null; const plain = [];
  if (ratio > 0.02) {
    const pLen = C.legLength * ratio; const topR = C.legThickness * (isPants ? C.pantTopWidth : 1.02); const botR = C.legThickness * (isPants ? C.pantBotWidth : 0.95);
    cover = place(scaleUV(new THREE.CylinderGeometry(topR, botR, pLen, 10), 1.25, 1), { p: [0, -pLen * 0.5, 0], uv: true });
  }
  const bareLen = C.legLength * (1 - ratio);
  if (bareLen > 0.01) plain.push(place(new THREE.CylinderGeometry(C.legThickness * 0.88, C.legThickness * 0.82, bareLen + 0.02, 8), { p: [0, -C.legLength * ratio - bareLen * 0.5, 0], color: SKIN }));
  const fy = -C.legLength - C.footSize * 0.3; const fz = 0.025; // 운동화
  plain.push(place(new THREE.SphereGeometry(C.footSize, 8, 6), { p: [0, fy, fz], s: [0.95, 0.72, 1.38], color: SHOE }));
  plain.push(place(new THREE.CylinderGeometry(C.footSize * 0.95, C.footSize * 0.98, 0.022, 10), { p: [0, fy - C.footSize * 0.45, fz], s: [0.96, 1, 1.38], color: SOLE }));
  const r = { cover, plain: merge(plain) };
  legCache.set(bottom, r);
  return r;
}

// ───────── 재질 (색별로 하나씩 공유) ─────────
const matCache = new Map();
const mat = (c) => { let m = matCache.get(c); if (!m) { m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.65 }); matCache.set(c, m); } return m; };
const fabCache = new Map();
const fab = (c, kind, ds = false) => { const key = `${kind}:${c}:${ds ? 1 : 0}`; let m = fabCache.get(key); if (!m) { m = fabricMat(c, kind, ds ? { side: THREE.DoubleSide } : {}); fabCache.set(key, m); } return m; };
const dsCache = new Map();
const dsMat = (c) => { let m = dsCache.get(c); if (!m) { m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.38, side: THREE.DoubleSide }); dsCache.set(c, m); } return m; };
let _plain = null; let _basic = null;
const plainMat = () => (_plain ||= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62 }));
const basicMat = () => (_basic ||= new THREE.MeshBasicMaterial({ vertexColors: true }));

function matsFor(look, st) {
  const topCol = TOP_COLORS[look[5]]; const scarfCol = SCARF_COLORS[look[0]];
  const bottom = st.bottom === 'pants' ? fab(topCol, 'denim', true) : fab(topCol, 'wool', true); // 바지: 데님 / 치마: 울
  return {
    plain: plainMat(), basic: basicMat(),
    cloth: fab(topCol, 'knit', true),
    bottom,
    leg: st.bottom === 'skirt_leggings' ? fab(0x1e293b, 'jersey', true) : bottom,
    scarf: mat(scarfCol),
    hair: fab(HAIR_COLORS[look[1]], 'hair', true),
    hat: st.hat === 'cap' ? fab(scarfCol, 'denim', true) : st.hat === 'beanie' ? fab(scarfCol, 'rib', true) : dsMat(scarfCol),
    pack: fab(0x1d4ed8, 'weave'), packTrim: fab(0x153a9e, 'weave'),
  };
}

function structureOf(look) {
  const style = HAIR_STYLES[look[2]][0]; const hat = HATS[look[3]][0]; const glasses = GLASSES[look[4]][0]; const bottom = BOTTOMS[look[6]][0]; const pack = look[7] === 1;
  return { style, hat, glasses, bottom, pack, capHat: hat === 'cap' || hat === 'beanie', key: `${style}|${hat}|${glasses}|${bottom}|${pack}` };
}

// 관절이 있는 가까운 모습. 메시마다 userData.slot 을 달아 두면 멀리 보일 때 같은 slot 끼리 합칠 수 있음
function buildNear(st, mats) {
  const root = new THREE.Group();
  const F = face(); const B = bodyGeos(st.bottom, st.pack); const A = armGeos(); const L = legGeos(st.bottom);
  const add = (parent, geo, slot, x = 0, y = 0, z = 0) => {
    if (!geo) return null;
    const m = new THREE.Mesh(geo, mats[slot]);
    m.userData.slot = slot; m.position.set(x, y, z);
    parent.add(m);
    return m;
  };
  add(root, B.pelvis, 'bottom');
  const makeLeg = (x) => {
    const g = new THREE.Group(); g.position.set(x, LEG_TOP_Y, 0); root.add(g);
    add(g, L.cover, 'leg'); add(g, L.plain, 'plain');
    return g;
  };
  const leftLeg = makeLeg(-C.legSpacing); const rightLeg = makeLeg(C.legSpacing);

  const upper = new THREE.Group(); upper.position.set(0, HIP, 0); root.add(upper);
  add(upper, B.torso, 'plain'); add(upper, B.shirt, 'cloth'); add(upper, B.scarf, 'scarf'); add(upper, B.skirt, 'bottom');
  add(upper, B.pack, 'pack'); add(upper, B.packTrim, 'packTrim'); add(upper, B.packPlain, 'plain');

  const headGroup = new THREE.Group(); headGroup.position.set(0, HEAD_Y, 0.01); upper.add(headGroup);
  add(headGroup, F.head, 'plain'); add(headGroup, F.basic, 'basic');
  const eyes = F.eyes.map((e) => { const m = add(headGroup, e.geo, 'basic', e.pos.x, e.pos.y, e.pos.z); m.quaternion.copy(e.q); m.userData.openY = 1; return m; });
  const H = hairGeos(st.style, st.capHat);
  add(headGroup, H.hair, 'hair'); add(headGroup, H.tie, 'hat'); add(headGroup, hatGeo(st.hat), 'hat'); add(headGroup, glassGeo(st.glasses), 'plain');

  const makeArm = (side) => {
    const pivot = new THREE.Group(); pivot.position.set(side * ARM_X, ARM_Y, 0); upper.add(pivot);
    add(pivot, A.sleeve, 'cloth');
    const elbow = new THREE.Group(); elbow.position.set(0, -A.half, 0); pivot.add(elbow);
    add(elbow, A.elbowCloth, 'cloth'); add(elbow, A.elbowPlain, 'plain');
    return { pivot, elbow };
  };
  const armL = makeArm(-1); const armR = makeArm(1);
  const parts = {
    upper, headGroup, headBase: headGroup.position.clone(), neckY: NECK_Y,
    eyes, eyeShines: [],
    leftArmPivot: armL.pivot, rightArmPivot: armR.pivot, leftElbow: armL.elbow, rightElbow: armR.elbow,
    leftLegPivot: leftLeg, rightLegPivot: rightLeg,
  };
  return { root, parts };
}

// 멀리 보일 때: 정지 자세를 slot(재질) 별로 합친 지오메트리. 구조마다 한 번만 만들어 공유
const staticCache = new Map();
function staticGeos(st) {
  let r = staticCache.get(st.key);
  if (r) return r;
  const { root } = buildNear(st, {});
  root.updateMatrixWorld(true);
  const by = {};
  root.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry.clone(); g.applyMatrix4(o.matrixWorld);
    (by[o.userData.slot] ||= []).push(g);
  });
  r = {};
  for (const [slot, list] of Object.entries(by)) { r[slot] = merge(list); list.forEach((g) => g.dispose()); }
  staticCache.set(st.key, r);
  return r;
}

// 이름표: 글자 크기에 맞춘 '모서리가 둥근 반투명 상자'. 상자 크기(캔버스 픽셀)는 userData.boxW/boxH 에 담아 둠 (이름표를 눌렀는지 판단할 때 씀)
const LABEL_K = 0.95 / 256; // 이름표 그림 1픽셀의 월드 길이
export function makeLabel(name) {
  const FONT = (px) => `600 ${px}px -apple-system, "Noto Sans KR", sans-serif`;
  const H = 56; const PADX = 20;
  const probe = document.createElement('canvas').getContext('2d');
  let size = 28;
  probe.font = FONT(size);
  let tw = probe.measureText(name).width;
  while (tw > 280 && size > 16) { size -= 2; probe.font = FONT(size); tw = probe.measureText(name).width; } // 아주 긴 이름은 글자를 조금 줄임
  const W = Math.round(Math.min(320, Math.max(88, tw + PADX * 2)));
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d');
  const [l0, t0, r0, b0, rad] = [2, 2, W - 2, H - 2, 14];
  x.beginPath();
  x.moveTo(l0 + rad, t0);
  x.arcTo(r0, t0, r0, b0, rad); x.arcTo(r0, b0, l0, b0, rad); x.arcTo(l0, b0, l0, t0, rad); x.arcTo(l0, t0, r0, t0, rad);
  x.closePath();
  x.fillStyle = 'rgba(24,19,16,0.55)'; x.fill(); // 반투명
  x.lineWidth = 2; x.strokeStyle = 'rgba(255,224,178,0.4)'; x.stroke();
  x.font = FONT(size);
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillStyle = '#fff3d1';
  x.fillText(name, W / 2, H / 2 + 1);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false }));
  s.scale.set(W * LABEL_K, H * LABEL_K, 1);
  s.position.set(0, 1.78, 0);
  s.userData.boxW = W; s.userData.boxH = H;
  return s;
}

// 이름표(와 말풍선)가 놓일 높이. 머리 위에 솟은 것(비니의 방울, 뾰족 머리, 야구모자 단추)에 가리지 않도록 그만큼 올림
export function labelYFor(lookRaw) {
  const st = structureOf(normalizeLook(lookRaw));
  if (st.hat === 'beanie' || (st.style === 'spiky' && !st.capHat)) return 1.96;
  if (st.hat === 'cap') return 1.84;
  return 1.78;
}

// 말풍선: 인사/감사 때 이름표 자리에 잠깐 뜸. 같은 문구는 재질(텍스처)을 모두가 공유합니다.
const bubbleMats = new Map();
function bubbleMat(text) {
  let m = bubbleMats.get(text);
  if (!m) {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 64;
    const x = c.getContext('2d');
    const [l, t, r, b, rad] = [4, 6, 252, 58, 24];
    x.beginPath();
    x.moveTo(l + rad, t);
    x.arcTo(r, t, r, b, rad); x.arcTo(r, b, l, b, rad); x.arcTo(l, b, l, t, rad); x.arcTo(l, t, r, t, rad);
    x.closePath();
    x.fillStyle = 'rgba(255,243,209,0.97)'; x.fill();
    x.lineWidth = 3; x.strokeStyle = 'rgba(150,104,36,0.9)'; x.stroke();
    x.font = '700 30px -apple-system, "Noto Sans KR", sans-serif';
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillStyle = '#3b281c';
    x.fillText(text, 128, 34);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    m = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false });
    bubbleMats.set(text, m);
  }
  return m;
}

// group 머리 위에 말풍선을 보이거나(text) 숨김(''). 이름표는 호출한 쪽에서 숨겨 줍니다.
export function setBubble(group, text) {
  let b = group.userData.bubble;
  if (!text) { if (b) b.visible = false; return; }
  if (!b) {
    b = new THREE.Sprite(bubbleMat(text));
    b.scale.set(1.15, 0.29, 1);
    b.position.set(0, group.userData.labelY || 1.78, 0);
    b.renderOrder = 2;
    group.add(b);
    group.userData.bubble = b;
  } else if (b.userData.text !== text) {
    b.material = bubbleMat(text);
  }
  b.userData.text = text;
  b.visible = true;
}

export function createLiteAvatar(lookRaw = [], name = '') {
  const look = normalizeLook(lookRaw);
  const st = structureOf(look);
  const mats = matsFor(look, st);
  const group = new THREE.Group();
  const near = buildNear(st, mats);
  group.add(near.root);

  let farRoot = null;
  let isFar = false;
  function setFar(on) { // 멀리 있으면 합친 정지 모습으로 바꿔 그리는 양을 줄임
    if (on === isFar) return;
    isFar = on;
    if (on && !farRoot) {
      farRoot = new THREE.Group();
      const geos = staticGeos(st);
      for (const [slot, geo] of Object.entries(geos)) {
        if (!geo) continue;
        const m = new THREE.Mesh(geo, mats[slot]);
        m.matrixAutoUpdate = false;
        farRoot.add(m);
      }
      group.add(farRoot);
    }
    near.root.visible = !on;
    if (farRoot) farRoot.visible = on;
  }

  const labelY = labelYFor(look);
  group.userData.labelY = labelY;
  const label = name ? makeLabel(name) : null;
  if (label) { label.position.y = labelY; group.add(label); }
  return { group, parts: near.parts, label, setFar, get far() { return isFar; } };
}

// 라벨(캔버스 텍스처)만 개별 자원이라 직접 해제합니다. 지오메트리/재질은 공유라 해제하지 않습니다.
export function disposeLiteAvatar(av) {
  if (av.label) { av.label.material.map.dispose(); av.label.material.dispose(); }
}
