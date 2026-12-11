import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { normalizeLook, OUTFITS, HAIR_COLORS, HAIR_STYLES, SKIN_COLORS, ROBE_COLORS, ACCESSORIES, GLASSES } from './looks.js';
import { FOLD } from './pose.js';
import { fabricMat, scaleUV } from './fabric.js';
import { HIP_Y, LEG_Y, THIGH_LEN, SHIN_LEN } from './world.js';
import { createSkirtRig } from './skirt.js';

// 수녀·사제·수사 피규어 아바타. 내 아바타(avatar.js)와 다른 사람(avatarLite.js)이 같은 모양을 씁니다.
//  · 지오메트리는 전부 캐시해서 공유 (userData.shared) → 여러 명이어도 가볍고, 해제(dispose)할 때 건드리지 않음
//  · shared=true 면 재질도 색별로 공유(다른 사람용), false 면 이 아바타 전용 재질(내 아바타용)
//  · full=true 면 눈을 따로 만들어 기도할 때 감을 수 있게 함 (다른 사람은 눈이 얼굴에 합쳐져 있음)
// 좌표: 바닥 y=0, 앞쪽 +z. 키 약 1.5. 허리(HIP) 0.76, 어깨 1.02, 머리 중심 1.30.

export const HIP = HIP_Y; // 허리 높이 = 키(머리 꼭대기 약 1.52)의 절반 → 상체(머리~허리) : 하체(허리~발) = 5 : 5
export { LEG_Y }; // 다리 관절(엉덩이) 높이 (world.js)
const THIGH = THIGH_LEN; // 다리 관절(엉덩이) → 무릎 (0.28)
const SHOULDER_Y = 1.02;
const HEAD_Y = 1.3;
const A = 0.2, B = 0.215, C = 0.205; // 머리 반지름 (가로·세로·앞뒤)
const ARM_X = 0.17, UP = 0.21, FORE = 0.21;
const DEPTH = 0.88; // 몸통 앞뒤를 가로보다 납작하게
const PI = Math.PI;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// ───────── 캐시 ─────────
const GC = new Map();
const MC = new Map();
function cached(key, make) {
  let g = GC.get(key);
  if (!g) { g = make(); g.userData.shared = true; GC.set(key, g); }
  return g;
}

// ───────── 도우미 ─────────
const sph = (rx, ry, rz, seg = 12) => new THREE.SphereGeometry(1, seg, Math.max(5, Math.round(seg * 0.7))).scale(rx, ry, rz);
const lathe = (pts, seg = 28, ps = 0, pl = PI * 2) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg, ps, pl);
function paint(g, hex) {
  const c = new THREE.Color(hex);
  const n = g.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
// 두께가 있는 천: 겉면(양면 재질) + 가장자리 단면(겉면에서 inner 만큼 안쪽까지). outer/inner(u,v) → Vector3
const clamp01 = (x) => Math.min(1, Math.max(0, x));
function cloth({ nu, nv, outer, inner, rim = {} }) {
  const pos = []; const uv = []; const idx = [];
  const push = (p, a, b) => { pos.push(p.x, p.y, p.z); uv.push(a, b); };
  const base0 = 0;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) push(outer(i / nu, j / nv), i / nu, j / nv);
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = base0 + j * (nu + 1) + i; const c = a + nu + 1; idx.push(a, c, a + 1, a + 1, c, c + 1); }
  const strip = (fa, fb, n) => {
    const b = pos.length / 3;
    for (let k = 0; k <= n; k++) { const t = k / n; push(fa(t), t, 0); push(fb(t), t, 1); }
    for (let k = 0; k < n; k++) { const a = b + k * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  };
  if (rim.bottom) strip((t) => outer(t, 1), (t) => inner(t, 1), nu);
  if (rim.top) strip((t) => outer(t, 0), (t) => inner(t, 0), nu);
  if (rim.sides) { strip((t) => outer(0, t), (t) => inner(0, t), nv); strip((t) => outer(1, t), (t) => inner(1, t), nv); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
const profileFn = (pts) => { const c = new THREE.SplineCurve(pts.map(([r, y]) => new THREE.Vector2(r, y))); return (v) => c.getPoint(v); };

// 원통형 지오메트리에 세로 주름(물결)을 만듦: folds 개의 주름, ampFn(y) 는 높이별 깊이(비율)
function ripple(g, folds, ampFn) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i); const z = p.getZ(i);
    if (Math.hypot(x, z) < 1e-5) continue;
    const k = 1 + ampFn(p.getY(i)) * Math.sin(Math.atan2(x, z) * folds);
    p.setX(i, x * k); p.setZ(i, z * k);
  }
  g.computeVertexNormals();
  return g;
}
function rAt(pts, y) { // [반지름, y] 목록(y 오름차순)에서 y 높이의 반지름
  if (y <= pts[0][1]) return pts[0][0];
  for (let i = 1; i < pts.length; i++) {
    if (y <= pts[i][1]) { const [r0, y0] = pts[i - 1]; const [r1, y1] = pts[i]; return r0 + ((r1 - r0) * (y - y0)) / (y1 - y0); }
  }
  return pts[pts.length - 1][0];
}

// ───────── 몸 모양 (반지름, 절대 높이) ─────────
const T = { // 윗몸(허리~목)
  nun: [[0.155, HIP], [0.158, 0.86], [0.17, 0.97], [0.166, 1.02], [0.12, 1.05], [0.072, 1.078]],
  priest: [[0.152, HIP], [0.158, 0.86], [0.17, 0.97], [0.166, 1.02], [0.115, 1.05], [0.066, 1.074]],
};
T.friar = T.priest.map(([r, y]) => [r * 1.04, y]);
const S0 = { // 치마자락 기본 모양(바닥~허리 조금 위). 수녀는 퍼지는 치마, 사제는 곧은 수단
  nun: [[0.292, 0.05], [0.288, 0.1], [0.272, 0.22], [0.236, 0.36], [0.196, 0.48], [0.166, 0.57], [0.152, 0.62], [0.146, 0.66]],
  priest: [[0.215, 0.09], [0.213, 0.15], [0.203, 0.3], [0.184, 0.45], [0.163, 0.55], [0.152, 0.62], [0.146, 0.66]],
  friar: [[0.235, 0.07], [0.232, 0.13], [0.218, 0.28], [0.195, 0.44], [0.168, 0.56], [0.153, 0.62], [0.146, 0.66]],
};
// 허리가 올라간 만큼 치마를 위아래로 늘여서 밑단은 그대로, 윗단은 허리 조금 위(HIP + 0.06)에 오게 함
const stretchS = (pts) => {
  const h = pts[0][1];
  const k = (HIP + 0.06 - h) / (pts[pts.length - 1][1] - h);
  return pts.map(([r, y]) => [r, h + (y - h) * k]);
};
const S = { nun: stretchS(S0.nun), priest: stretchS(S0.priest), friar: stretchS(S0.friar) };
const bodyR = (o, y) => (y >= HIP ? rAt(T[o], y) : rAt(S[o], y));

// ───────── 머리 표면 위의 점 (머리 중심 기준) ─────────
function onHead(x, y, off = 0) {
  const z = C * Math.sqrt(Math.max(1e-4, 1 - (x / A) ** 2 - (y / B) ** 2));
  const n = V(x / (A * A), y / (B * B), z / (C * C)).normalize();
  return { p: V(x, y, z).addScaledVector(n, off), n };
}
// 지오메트리를 머리 표면에 붙임 (표면 방향으로 돌리고, 그 자리에서 rz 만큼 돎)
function atHead(g, x, y, off = 0, rz = 0) {
  const { p, n } = onHead(x, y, off);
  const q = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), n);
  q.multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), rz));
  g.applyMatrix4(new THREE.Matrix4().compose(p, q, V(1, 1, 1)));
  return g;
}

// ───────── 지오메트리 ─────────
const headGeo = (ears) => cached(`head:${ears}`, () => {
  const list = [new THREE.SphereGeometry(1, 32, 22).scale(A, B, C), new THREE.CylinderGeometry(0.058, 0.062, 0.12, 12).translate(0, -0.24, 0)];
  list.push(atHead(sph(0.017, 0.014, 0.014, 8), 0, -0.07, 0.004)); // 코
  if (ears) [-1, 1].forEach((s) => list.push(sph(0.022, 0.048, 0.036, 8).translate(s * (A - 0.002), -0.03, 0)));
  return mergeGeometries(list, false);
});

const EYE = 0x241d1b; const BROW = 0x4a3426; const MOUTH = 0xb5655a;
const eyeGeo = () => cached('eye', () => sph(0.0165, 0.022, 0.012, 10));
// 눈썹·입(·눈): 한 덩어리 (정점 색)
const marksGeo = (withEyes) => cached(`marks:${withEyes}`, () => {
  const list = [];
  const put = (g, x, y, off, rz, hex) => { atHead(g, x, y, off, rz); list.push(paint(g, hex)); };
  [-1, 1].forEach((s) => {
    put(sph(0.028, 0.0055, 0.006, 8), s * 0.082, 0.012, 0.002, -s * 0.12, BROW);
    if (withEyes) {
      put(eyeGeo().clone(), s * 0.08, -0.035, 0, 0, EYE);
      put(sph(0.0065, 0.0065, 0.004, 6), s * 0.08 + 0.006, -0.025, 0.009, 0, 0xffffff);
    }
  });
  const smile = new THREE.TorusGeometry(0.044, 0.0045, 6, 14, 2.0).rotateZ(-PI / 2 - 1.0);
  put(smile, 0, -0.084, 0.002, 0, MOUTH);
  return mergeGeometries(list, false);
});
const cheekGeo = () => cached('cheeks', () => {
  const list = [-1, 1].map((s) => atHead(new THREE.CircleGeometry(0.03, 12).scale(1.25, 0.7, 1), s * 0.125, -0.075, 0.003));
  return mergeGeometries(list, false);
});

// 이마 위 앞머리: 큰 덩어리(왼쪽, 약간 짧게)와 작은 덩어리(오른쪽 어깨)가 이어진 '산 모양' 한 덩어리. 가장자리는 머리 덮개에 매끈하게 이어짐
function fringeGeo() {
  const nx = 28; const ny = 10;
  const hx = (x) => 0.04 * Math.exp(-(((x + 0.03) / 0.05) ** 2)) + 0.026 * Math.exp(-(((x - 0.085) / 0.035) ** 2));
  const sm = (a, b, t) => { const k = clamp01((t - a) / (b - a)); return k * k * (3 - 2 * k); };
  const pos = []; const uv = []; const idx = [];
  for (let j = 0; j <= ny; j++) {
    const t = j / ny;
    for (let i = 0; i <= nx; i++) {
      const x = -0.15 + (0.31 * i) / nx;
      const yLow = 0.112 - (0.035 * hx(x)) / 0.04; // 덩어리가 클수록 이마 쪽으로 더 내려옴
      const yTop = Math.max(yLow + 0.01, Math.min(0.21, B * Math.sqrt(Math.max(0, 1 - (x / A) ** 2)) * 0.93)); // 머리 곡면 밖으로 삐져나오지 않게
      const y = yLow + (yTop - yLow) * t;
      const h = hx(x) * sm(0, 0.25, t) * (1 - sm(0.55, 1, t));
      const { p } = onHead(x, y, 0.0105 + h);
      pos.push(p.x, p.y, p.z); uv.push(i / nx, t);
    }
  }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i; const c = a + nx + 1; idx.push(a, c, a + 1, a + 1, c, c + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
const hairGeo = (style) => cached(`hair:${style}`, () => {
  const shell = (k, t0, tl, p0 = 0, pl = PI * 2) => new THREE.SphereGeometry(1, 28, 14, p0, pl, t0, tl).scale(A * k, B * k, C * k);
  const cut = PI / 2 + 1.15; const cutLen = PI * 2 - 2.3; // 앞쪽(얼굴)을 비운 둘레
  const list = [];
  if (style === 'part') { // 이미지의 사제 머리: 정수리 덮개 + 옆·뒷머리 + 앞으로 쓸어 올린 가르마 머리
    list.push(shell(1.045, 0, 1.05), shell(1.045, 1.05, 0.56, cut, cutLen));
    list.push(fringeGeo());
  } else if (style === 'short') list.push(shell(1.04, 0, 1.12), shell(1.04, 1.12, 0.5, cut, cutLen));
  else if (style === 'tonsure') list.push(shell(1.045, 0.85, 0.78, cut, cutLen)); // 정수리는 비고 둘레만
  return mergeGeometries(list, false);
});

// 수녀 베일: 정수리에서 어깨까지 이어지는 '한 장의 천'. 머리를 덮은 뒤 얼굴 양옆으로 곧바로 어깨 위로 흘러내림.
// 얼굴 쪽은 이마 위에서 둥글게 파인 아치 모양으로 열려 있음. 머리 부분(머리와 함께 움직임)과 어깨 부분(상체에 붙음)으로 나눠 만듦.
const VEIL_K = 1.09; const VEIL_T = 0.012;
let veilProf = null;
const veilProfile = () => {
  if (veilProf) return veilProf;
  const pts = [0, 0.25, 0.5, 0.8, 1.1, 1.4, 1.7, 2.01].map((ph) => [A * VEIL_K * Math.sin(ph), HEAD_Y + B * VEIL_K * Math.cos(ph)]);
  pts.push([0.21, 1.12], [0.232, 1.03], [0.25, 0.95], [0.255, 0.89]);
  return (veilProf = profileFn(pts));
};
const veilOpen = (y) => { // 높이 y 에서 앞쪽으로 열린 반각(rad)
  const d = 1.43 - y;
  if (d <= 0) return 0;
  const t = Math.min(1, d / 0.07);
  const w = 0.78 * Math.sqrt(1 - (1 - t) * (1 - t));
  return y < 1.1 ? w + (1.1 - y) * 0.9 : w;
};
const veilGeo = () => cached('veil', () => {
  const prof = veilProfile();
  const pt = (inset) => (u, vv) => {
    const p = prof(vv);
    const w = veilOpen(p.y);
    const ph = w + u * (PI * 2 - 2 * w);
    const amp = p.y < 1.2 ? 0.014 * clamp01((1.2 - p.y) / 0.25) : 0; // 어깨 쪽으로 갈수록 깊어지는 주름
    const r = Math.max(0.005, p.x - inset) * (1 + amp * Math.sin(ph * 9));
    const zs = p.y >= 1.2 ? C / A : C / A + (0.88 - C / A) * clamp01((1.2 - p.y) / 0.15);
    return V(r * Math.sin(ph), p.y - HEAD_Y, r * Math.cos(ph) * zs);
  };
  return scaleUV(cloth({ nu: 30, nv: 34, outer: pt(0), inner: pt(VEIL_T), rim: { sides: true, bottom: true } }), 3, 1.2);
});
const veilHeadGeo = () => veilGeo(); // 머리·어깨까지 한 장 (머리와 함께 목을 축으로 움직임)
const coifGeo = () => cached('coif', () => // 이마의 흰 띠
  new THREE.SphereGeometry(1, 24, 6, PI / 2 - 0.74, 1.48, 0.98, 0.27).scale(A * 1.045, B * 1.045, C * 1.045));
const bibGeo = () => cached('bib', () => // 가슴의 흰 가리개
  lathe([0.9, 0.94, 0.98, 1.02, 1.05, 1.075].map((y) => [rAt(T.nun, y) + 0.008, y]), 20, -1.0, 2.0).translate(0, -HIP, 0).scale(1, 1, DEPTH)); // 앞쪽만 (뒤에서 흰 선이 비치지 않게)

const torsoGeo = (o) => cached(`torso:${o}`, () => scaleUV(lathe(T[o], 28).translate(0, -HIP, 0).scale(1, 1, DEPTH), 3.5, 1.4));
// 치마자락: 허리에서 아래로 갈수록 깊어지는 세로 주름 + 밑단 두께
const SKIRT_RIP = { nun: [16, 0.05], priest: [12, 0.022], friar: [14, 0.04] };
const skirtGeo = (o) => cached(`skirt:${o}`, () => {
  const [folds, base] = SKIRT_RIP[o]; const hem = S[o][0][1];
  const prof = profileFn(S[o]);
  const at = (inset) => (u, v) => {
    const p = prof(v); const th = u * PI * 2;
    const r = (p.x - inset) * (1 + base * Math.pow(clamp01((HIP - p.y) / (HIP - hem)), 1.1) * Math.sin(th * folds));
    return V(r * Math.sin(th), p.y - HIP, r * Math.cos(th) * DEPTH);
  };
  return scaleUV(cloth({ nu: 48, nv: 10, outer: at(0), inner: at(0.012), rim: { bottom: true } }), 5, 2);
});
const armUpGeo = () => cached('armU', () => mergeGeometries([
  scaleUV(sph(0.05, 0.052, 0.05, 10), 1, 1),
  scaleUV(new THREE.CylinderGeometry(0.05, 0.058, UP, 12).translate(0, -UP / 2, 0), 1.2, 0.8),
], false));
// 아래팔: 손목으로 갈수록 넓게 퍼져 흘러내리는 소매 (수녀·수사는 넓고, 사제는 좁게)
const SLEEVE = { nun: [0.076, 8, 0.01], friar: [0.08, 8, 0.01], priest: [0.058, 6, 0.004] };
const armForeGeo = (o) => cached(`armF:${o}`, () => {
  const [rc, folds, amp] = SLEEVE[o]; const Lg = FORE - 0.04; // 소매가 손목 위에서 끝나 손목이 짧게 보임
  const at = (inset) => (u, v) => {
    const th = u * PI * 2;
    const r = (0.052 + (rc - 0.052) * Math.pow(v, 1.6) - inset) * (1 + amp * v * Math.sin(th * folds));
    return V(r * Math.sin(th), -Lg * v, r * Math.cos(th));
  };
  const sleeve = scaleUV(cloth({ nu: 24, nv: 8, outer: at(0), inner: at(0.008), rim: { bottom: true } }), 2.5, 1);
  return mergeGeometries([scaleUV(sph(0.052, 0.052, 0.052, 10), 1, 1), sleeve], false);
});
// 손: 둥근 장갑 모양 한 덩어리. 소매 끝에서 바로 나와(손목이 거의 안 보임) 두 손이 같은 자리에서 포개지면 한 손처럼 보임
const handGeo = () => cached('hand', () => sph(0.05, 0.056, 0.046, 12).translate(0, -FORE + 0.005, 0));
// 다리: 허벅지(엉덩이 관절에서 아래로) + 무릎 관절 + 종아리·신발. 앉으면 무릎이 굽혀짐
const SHIN = SHIN_LEN; // 무릎 → 발바닥 (0.38). 허리 → 무릎도 0.38 이라 둘이 같음
const thighGeo = () => cached('thigh', () => new THREE.CylinderGeometry(0.062, 0.06, THIGH, 8).translate(0, -THIGH / 2, 0));
const shinGeo = () => cached('shin', () => mergeGeometries([
  sph(0.06, 0.06, 0.06, 8), // 무릎 관절(이음매가 벌어져 보이지 않게)
  new THREE.CylinderGeometry(0.06, 0.056, SHIN - 0.04, 8).translate(0, -(SHIN - 0.04) / 2, 0),
], false));
const shoeGeo = () => cached('shoe', () => sph(0.056, 0.042, 0.1, 10).translate(0, -SHIN + 0.04, 0.05));
const packGeo = () => cached('pack', () => new THREE.BoxGeometry(0.2, 0.26, 0.1).translate(0, 0.86 - HIP, -0.19));
const ringGeo = (sq) => cached(`ring:${sq}`, () => (sq ? new THREE.TorusGeometry(0.05, 0.006, 4, 4).rotateZ(PI / 4) : new THREE.TorusGeometry(0.05, 0.006, 6, 18)));
const bridgeGeo = () => cached('bridge', () => new THREE.BoxGeometry(0.05, 0.008, 0.008));

// 장식(십자가 목걸이·묵주·단추·허리끈·두건): 정점 색을 가진 한 덩어리. part: 'up'(윗몸, 상체에 붙음) | 'low'(치마자락에 붙음)
function trimGeo(part, o, robeIdx, acc) {
  return cached(`trim:${part}:${o}:${robeIdx}:${acc}`, () => {
    const list = [];
    const robe = new THREE.Color(ROBE_COLORS[robeIdx]);
    const lum = robe.r * 0.3 + robe.g * 0.59 + robe.b * 0.11;
    const btn = lum > 0.5 ? robe.clone().multiplyScalar(0.6) : robe.clone().addScalar(0.1);
    const zf = (y, e = 0.004) => bodyR(o, y) * DEPTH + e;
    const add = (g, hex) => list.push(paint(g, hex));
    const GOLD = 0x9a7f5e;
    const crossAt = (x, y, z, s = 1) => {
      add(new THREE.BoxGeometry(0.012 * s, 0.05 * s, 0.009).translate(x, y, z), GOLD);
      add(new THREE.BoxGeometry(0.034 * s, 0.012 * s, 0.009).translate(x, y + 0.012 * s, z), GOLD);
    };
    if (o === 'priest') { // 앞 단추 줄
      for (let y = 0.17; y < 1.0; y += 0.075) {
        if ((y >= HIP) !== (part === 'up')) continue;
        add(sph(0.0085, 0.0085, 0.006, 6).translate(0, y, zf(y, y >= HIP ? 0.003 : 0.007)), btn.getHex());
      }
    }
    if (part === 'low' && acc === 'both' && o !== 'priest') { // 허리 옆에 걸려 치마를 따라 늘어진 묵주 (어떤 자세에서도 몸에 붙어 있음)
      const th = 1.15;
      const at = (y, e) => { const r = rAt(S[o], y) + e; return [r * Math.sin(th), y, r * Math.cos(th) * DEPTH]; };
      for (let i = 0; i <= 11; i++) {
        const [x, y, z] = at(HIP + 0.04 - (i / 11) * 0.34, 0.016);
        add(sph(0.0105, 0.0105, 0.0105, 6).translate(x, y, z), 0x5a3a28);
      }
      const [cx, cy, cz] = at(HIP - 0.345, 0.016);
      add(new THREE.BoxGeometry(0.012, 0.05, 0.009).rotateY(th).translate(cx, cy, cz), GOLD);
      add(new THREE.BoxGeometry(0.034, 0.012, 0.009).rotateY(th).translate(cx, cy + 0.012, cz), GOLD);
    }
    if (part === 'up') {
      if (o === 'priest') add(new THREE.BoxGeometry(0.034, 0.024, 0.01).translate(0, 1.062, zf(1.062, 0.004)), 0xf8f6f0); // 로만 칼라 흰 부분
      if (acc !== 'none') { // 십자가 목걸이
        const pts = [[-0.07, 1.07], [-0.062, 1.02], [-0.04, 0.965], [0, 0.925], [0.04, 0.965], [0.062, 1.02], [0.07, 1.07]].map(([x, y]) => {
          const r = bodyR(o, y) + (o === 'nun' && y >= 0.9 ? 0.008 : 0);
          return V(x, y, r * DEPTH * Math.sqrt(Math.max(0.15, 1 - (x / r) ** 2)) + 0.006);
        });
        add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.003, 4), 0x6e5a48);
        crossAt(0, 0.9, pts[3].z + 0.004);
      }
      if (o === 'friar') {
        add(new THREE.TorusGeometry(bodyR(o, HIP + 0.08) + 0.004, 0.011, 6, 28).rotateX(PI / 2).scale(1, 1, DEPTH).translate(0, HIP + 0.08, 0), 0xe8dcc0); // 허리 밧줄
        [0.04, 0.068].forEach((x, i) => add(new THREE.CylinderGeometry(0.008, 0.008, 0.2 - i * 0.03, 6).translate(x, HIP - 0.02, zf(HIP + 0.04, 0.012)), 0xe8dcc0));
        add(sph(0.14, 0.085, 0.09, 10).translate(0, 1.035, -0.12), robe.clone().multiplyScalar(0.85).getHex()); // 등 뒤 두건
      }
    }
    if (!list.length) return new THREE.BufferGeometry(); // 빈 장식
    return mergeGeometries(list, false).translate(0, -HIP, 0);
  });
}

// ───────── 조립 ─────────
export function buildFigure(lookRaw, { shared = true, full = false } = {}) {
  const L = normalizeLook(lookRaw);
  const o = OUTFITS[L[0]][0];
  const nun = o === 'nun';
  const hairStyle = HAIR_STYLES[L[2]][0];
  const acc = ACCESSORIES[L[6]][0];
  const glasses = GLASSES[L[4]][0];

  const store = shared ? MC : new Map();
  const mk = (key, make) => {
    let m = store.get(key);
    if (!m) { m = make(); if (shared) m.userData.shared = true; store.set(key, m); }
    return m;
  };
  const std = (color, rough = 0.7, extra = {}) =>
    mk(`s:${color}:${rough}:${extra.side || 0}:${extra.metalness || 0}`, () => new THREE.MeshStandardMaterial({ color, roughness: rough, ...extra }));
  const DS = { side: THREE.DoubleSide };
  const skin = std(SKIN_COLORS[L[3]], 0.6);
  const robeColor = ROBE_COLORS[L[5]]; // 수도복·베일: 모직 질감 + 옷감 특유의 부드러운 빛번짐(sheen). DOM 이 없는 테스트 환경에서는 민무늬
  const robe = mk(`fab:${robeColor}`, () => {
    const col = new THREE.Color(robeColor);
    const opt = { color: robeColor, roughness: 0.58, sheen: 1, sheenRoughness: 0.4, sheenColor: col.clone().lerp(new THREE.Color(0xffffff), 0.4), side: THREE.DoubleSide };
    if (typeof document === 'undefined') return new THREE.MeshPhysicalMaterial(opt);
    const base = fabricMat(robeColor, 'wool');
    const m = new THREE.MeshPhysicalMaterial({ ...opt, map: base.map, bumpMap: base.bumpMap, bumpScale: base.bumpScale });
    base.dispose();
    return m;
  });
  const hair = std(HAIR_COLORS[L[1]], 0.5, DS);
  const white = std(0xf6f3ec, 0.75, DS);
  const shoe = std(0x1a1818, 0.35);
  const trim = mk('trim', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }));
  const marks = mk('marks', () => new THREE.MeshBasicMaterial({ vertexColors: true }));
  const cheek = mk('cheek', () => new THREE.MeshBasicMaterial({ color: 0xf27f84, transparent: true, opacity: 0.32, depthWrite: false }));
  const eyeMat = mk('eye', () => new THREE.MeshBasicMaterial({ color: EYE }));
  const shineMat = mk('shine', () => new THREE.MeshBasicMaterial({ color: 0xffffff }));

  const add = (parent, geo, mat, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };
  const addTrim = (parent, part) => {
    const g = trimGeo(part, o, L[5], acc);
    if (g.attributes.position) details.push(add(parent, g, trim));
  };

  const group = new THREE.Group();
  const details = []; // 멀리서는 숨겨도 되는 작은 부품 (얼굴 표정·장식·안경)

  // 치마자락 (허리 기준 그룹: 앉으면 짧아짐)
  const robeG = new THREE.Group();
  robeG.position.set(0, HIP, 0);
  group.add(robeG);
  // 치마와 치마에 붙은 장식(단추·묵주)은 다리를 따라 움직이므로 아바타마다 복제해서 씀 (skirt.js)
  const skirtOwn = skirtGeo(o).clone();
  skirtOwn.userData = {};
  const skirtMesh = add(robeG, skirtOwn, robe);
  skirtMesh.frustumCulled = false; // 앉거나 걸을 때 모양이 원래 범위를 벗어남
  const rigGeos = [skirtOwn];
  const lowTrim = trimGeo('low', o, L[5], acc);
  if (lowTrim.attributes.position) {
    const own = lowTrim.clone();
    own.userData = {};
    const m = add(robeG, own, trim);
    m.frustumCulled = false;
    details.push(m);
    rigGeos.push(own);
  }
  const rig = createSkirtRig(rigGeos);

  // 다리: 수도복 속에 가려지고, 걸을 때 신발만 치마 밑으로 나옴. 엉덩이 관절(pivot) → 허벅지 / 무릎(knee) → 종아리·신발
  const makeLeg = (x) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, LEG_Y, 0);
    add(pivot, thighGeo(), robe);
    const knee = new THREE.Group();
    knee.position.set(0, -THIGH, 0);
    add(knee, shinGeo(), robe);
    add(knee, shoeGeo(), shoe);
    pivot.add(knee);
    group.add(pivot);
    return { pivot, knee };
  };
  const legL = makeLeg(-0.075);
  const legR = makeLeg(0.075);
  const leftLegPivot = legL.pivot;
  const rightLegPivot = legR.pivot;

  // 상체
  const upper = new THREE.Group();
  upper.position.set(0, HIP, 0);
  group.add(upper);
  add(upper, torsoGeo(o), robe);
  addTrim(upper, 'up');
  if (nun) add(upper, bibGeo(), white);
  if (L[7] === 1) add(upper, packGeo(), std(0x3a4a6a, 0.7));

  // 머리
  // 머리는 '목 밑동'을 축으로 숙여짐 (머리 중심이 아니라). headGroup = 목 축, headIn = 머리 중심 기준 좌표계
  const NECK_Y = 1.07;
  const headGroup = new THREE.Group();
  headGroup.position.set(0, NECK_Y - HIP, 0);
  upper.add(headGroup);
  const headIn = new THREE.Group();
  headIn.position.set(0, HEAD_Y - NECK_Y, 0);
  headGroup.add(headIn);
  add(headIn, headGeo(!nun), skin);
  details.push(add(headIn, marksGeo(!full), marks), add(headIn, cheekGeo(), cheek));
  const eyes = []; const eyeShines = [];
  if (full) {
    [-1, 1].forEach((s) => {
      const e = new THREE.Mesh(eyeGeo(), eyeMat);
      const { p, n } = onHead(s * 0.08, -0.035, 0);
      e.position.copy(p); e.quaternion.setFromUnitVectors(V(0, 0, 1), n);
      headIn.add(e); e.userData.openY = 1; eyes.push(e);
      const sh = new THREE.Mesh(cached('shine', () => sph(0.0065, 0.0065, 0.004, 6)), shineMat);
      const q = onHead(s * 0.08 + 0.006, -0.025, 0.009);
      sh.position.copy(q.p); sh.quaternion.setFromUnitVectors(V(0, 0, 1), q.n);
      headIn.add(sh); eyeShines.push(sh);
    });
  }
  if (nun) { add(headIn, veilHeadGeo(), robe); add(headIn, coifGeo(), white); }
  else if (hairStyle !== 'bald') add(headIn, hairGeo(hairStyle), hair);
  if (glasses !== 'none') {
    const gm = std(0x1e293b, 0.35, { metalness: 0.4 });
    [-1, 1].forEach((s) => {
      const r = new THREE.Mesh(ringGeo(glasses === 'square'), gm);
      const { p, n } = onHead(s * 0.08, -0.035, 0.022);
      r.position.copy(p); r.quaternion.setFromUnitVectors(V(0, 0, 1), n);
      headIn.add(r); details.push(r);
    });
    const b = onHead(0, -0.03, 0.026).p;
    details.push(add(headIn, bridgeGeo(), gm, b.x, b.y, b.z));
  }

  // 팔: 어깨 → 위팔 → 팔꿈치 → 아래팔 + 손. 처음부터 손을 모은 자세로 만들어 둠
  const makeArm = (side) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * ARM_X, SHOULDER_Y - HIP, 0);
    pivot.rotation.set(FOLD.shoulderX, 0, -side * FOLD.shoulderZ);
    add(pivot, armUpGeo(), robe);
    const elbow = new THREE.Group();
    elbow.position.set(0, -UP, 0);
    elbow.rotation.set(FOLD.elbowX, 0, -side * FOLD.elbowZ);
    add(elbow, armForeGeo(o), robe);
    add(elbow, handGeo(), skin);
    pivot.add(elbow);
    upper.add(pivot);
    return { pivot, elbow };
  };
  const armL = makeArm(-1);
  const armR = makeArm(1);

  return {
    group,
    parts: {
      upper, headGroup, robe: robeG,
      leftArmPivot: armL.pivot, rightArmPivot: armR.pivot, leftElbow: armL.elbow, rightElbow: armR.elbow,
      leftLegPivot, rightLegPivot, leftKnee: legL.knee, rightKnee: legR.knee, rig, eyes, eyeShines,
    },
    materials: { skin, robe, hair },
    details,
  };
}
