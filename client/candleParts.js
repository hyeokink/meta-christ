import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// 실제 같은 촛불·초·촛대를 만드는 부품 모음. (의존하는 다른 파일 없음)
//  · createRealisticFlame(scale)  : 불꽃(바깥 불꽃 + 흰 심지빛 + 푸른 밑부분 + 번짐). 스스로 일렁입니다.
//  · createWaxCandle(height, r)   : 녹아내린 밀랍 초 (윗면 움푹, 촛농 흘러내림, 심지)
//  · createCandlestick(mat)       : 황동 촛대 (둥근 받침·마디·촛농받이·초 꽂는 통)
//  · createCandleOnStick(opts)    : 위 셋을 합친 한 세트
// 불꽃 메시는 onBeforeRender 로 시간을 갱신하므로 따로 update 를 부르지 않아도 움직입니다.

const flameTime = { value: 0 };

const VERT = /* glsl */ `
  uniform float uTime;
  uniform float uPhase;
  uniform float uSway;
  varying vec2 vUv;
  varying vec3 vN;
  varying vec3 vV;
  void main() {
    vUv = uv;
    vec3 p = position;
    float h = uv.y;                       // 0 아래 → 1 끝
    float t = uTime * 6.0 + uPhase;
    float flick = sin(t) * 0.55 + sin(t * 2.3 + 1.7) * 0.3 + sin(t * 4.1 + 0.4) * 0.15;
    p.x += (flick * 0.20 + sin(t * 1.3 + p.y * 3.0) * 0.06) * h * h * uSway;
    p.z += (cos(t * 0.9 + 1.0) * 0.12) * h * h * uSway;
    p.y *= 1.0 + flick * 0.07 * h;        // 높이가 살짝 숨쉬듯
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vN = normalize(normalMatrix * normal);
    vV = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;

const FRAG = /* glsl */ `
  uniform vec3 uBottom;
  uniform vec3 uMid;
  uniform vec3 uTop;
  uniform float uAlpha;
  varying vec2 vUv;
  varying vec3 vN;
  varying vec3 vV;
  void main() {
    float h = vUv.y;
    float rim = clamp(abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0);
    vec3 col = mix(uBottom, uMid, smoothstep(0.0, 0.32, h));
    col = mix(col, uTop, smoothstep(0.35, 0.95, h));
    float a = pow(rim, 1.3) * smoothstep(0.0, 0.07, h) * (1.0 - smoothstep(0.62, 1.0, h));
    a = max(a, 0.0) * uAlpha;
    gl_FragColor = vec4(col * (0.55 + 0.75 * rim), a);
  }
`;

let flameGeo = null;
function teardrop() {
  if (flameGeo) return flameGeo;
  const pts = [];
  const N = 22;
  for (let i = 0; i <= N; i++) {
    const y = i / N;                                        // 0..1
    const r = Math.sin(Math.pow(y, 0.62) * Math.PI) * Math.pow(1 - y, 0.35) * 0.5; // 아래는 둥글고 위는 뾰족
    pts.push(new THREE.Vector2(Math.max(r, 0.0001), y));
  }
  flameGeo = new THREE.LatheGeometry(pts, 14);
  return flameGeo;
}

function flameMat(bottom, mid, top, alpha, phase, sway) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: flameTime, uPhase: { value: phase }, uSway: { value: sway },
      uBottom: { value: new THREE.Color(bottom) }, uMid: { value: new THREE.Color(mid) }, uTop: { value: new THREE.Color(top) },
      uAlpha: { value: alpha },
    },
    vertexShader: VERT, fragmentShader: FRAG,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  });
}

let glowTex = null;
function glowTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 2, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,214,140,0.9)');
  g.addColorStop(0.25, 'rgba(255,160,60,0.38)');
  g.addColorStop(0.6, 'rgba(255,110,30,0.10)');
  g.addColorStop(1, 'rgba(255,90,20,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  glowTex = new THREE.CanvasTexture(c);
  glowTex.colorSpace = THREE.SRGBColorSpace;
  return glowTex;
}

// 불꽃: 아래 중심이 (0,0,0). 반환값은 Group (안에 바깥 불꽃·속 불꽃·번짐이 들어 있음).
export function createRealisticFlame(scale = 1, phase = Math.random() * 6.28) {
  const h = 0.30 * scale;
  const w = 0.13 * scale;
  const outer = new THREE.Mesh(teardrop(), flameMat(0x2a4cff, 0xffa31a, 0xff4a0a, 0.95, phase, 1));
  outer.scale.set(w, h, w);
  outer.renderOrder = 3;
  const core = new THREE.Mesh(teardrop(), flameMat(0xffffff, 0xfff3c0, 0xffd27a, 0.95, phase, 0.7));
  core.scale.set(0.55, 0.62, 0.55);
  core.position.y = 0.03;
  core.renderOrder = 4;
  outer.add(core);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false,
  }));
  glow.scale.set((0.75 * scale) / w, (0.75 * scale) / h, 1);
  glow.position.set(0, 0.42, 0);
  glow.renderOrder = 2;
  outer.add(glow);
  outer.onBeforeRender = () => { flameTime.value = performance.now() / 1000; };
  // app.js 가 flames 의 scale 을 매 프레임 건드리므로(미세한 일렁임) 껍질 그룹으로 감싸서 내보냄
  const root = new THREE.Group();
  root.add(outer);
  root.userData.isFlame = true;
  return root;
}

function lathe(points, seg = 28) {
  return new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), seg);
}

function paint(geo, c) {
  const n = geo.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(a, 3));
  return geo;
}

// 녹은 밀랍 초 한 덩어리 지오메트리(몸통 + 촛농 + 심지, 정점 색 포함). 여러 촛대가 하나를 같이 쓸 수 있음.
export function waxCandleGeometry(H = 0.85, r = 0.1, seg = 28) {
  const parts = [];
  const prof = [
    [0, 0], [r, 0], [r * 1.02, H * 0.5], [r, H * 0.92], [r * 0.96, H * 0.985],   // 옆면
    [r * 0.74, H * 0.965], [r * 0.5, H * 0.93], [r * 0.2, H * 0.915], [0, H * 0.915], // 녹아서 움푹 들어간 윗면
  ];
  const body = lathe(prof, seg);
  const pos = body.attributes.position;
  const top = new THREE.Color(0xffe2a0); const base = new THREE.Color(0xf2e6c8);
  const cols = [];
  for (let i = 0; i < pos.count; i++) {
    const t = THREE.MathUtils.clamp(pos.getY(i) / H, 0, 1);
    const c = base.clone().lerp(top, Math.pow(t, 3)); // 위쪽이 따뜻하게 비치는 느낌
    cols.push(c.r, c.g, c.b);
  }
  body.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  parts.push(body);
  const cream = new THREE.Color(0xf6ecd2);
  [[0.3, 0.30], [1.7, 0.18], [3.3, 0.24], [4.6, 0.12]].forEach(([a, len]) => {
    const L = H * len;
    const d = new THREE.CylinderGeometry(r * 0.1, r * 0.075, L, 6);
    d.translate(Math.cos(a) * r * 1.02, H * 0.93 - L / 2, Math.sin(a) * r * 1.02);
    parts.push(paint(d, cream));
    const b = new THREE.SphereGeometry(r * 0.13, 8, 6);
    b.scale(1, 1.25, 1);
    b.translate(Math.cos(a) * r * 1.03, H * 0.93 - L, Math.sin(a) * r * 1.03);
    parts.push(paint(b, cream));
  });
  const wick = new THREE.CylinderGeometry(0.0055, 0.007, 0.07 * (H / 0.85 + 0.3), 6);
  wick.rotateZ(0.12);
  wick.translate(0, H * 0.915 + 0.03, 0);
  parts.push(paint(wick, new THREE.Color(0x1a1410)));
  return mergeGeometries(parts, false);
}

export function waxTopY(H) { return H * 0.915 + 0.055; } // 불꽃이 시작될 높이

export function waxMaterial(lit) {
  return new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.38, metalness: 0,
    emissive: new THREE.Color(lit ? 0x5a3512 : 0x000000), emissiveIntensity: lit ? 0.5 : 0,
  });
}

// 녹은 밀랍 초. 바닥 중심 (0,0,0), 높이 height, 반지름 r.
export function createWaxCandle(height = 0.85, r = 0.1, { lit = true } = {}) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(waxCandleGeometry(height, r), waxMaterial(lit)));
  g.userData.topY = waxTopY(height);
  return g;
}

// 황동 촛대. 바닥 (0,0,0), 높이 약 1.5. 초는 윗면 y=1.42 에 꽂힘.
// stemExtra: 기둥을 그만큼 더 길게 늘림 (키 큰 촛대용)
export function createCandlestick(material = null, stemExtra = 0, seg = 36) {
  const mat = material || new THREE.MeshStandardMaterial({ color: 0xc79a3a, metalness: 0.55, roughness: 0.3 });
  const prof0 = [
    [0, 0], [0.36, 0], [0.36, 0.025], [0.33, 0.05], [0.30, 0.09], [0.25, 0.12], [0.17, 0.17], [0.12, 0.23],       // 둥근 받침
    [0.085, 0.31], [0.08, 0.40],                                                                                    // 목
    [0.13, 0.45], [0.16, 0.50], [0.145, 0.56], [0.095, 0.61],                                                       // 아래 둥근 마디
    [0.075, 0.68], [0.075, 0.82],                                                                                   // 기둥
    [0.12, 0.86], [0.125, 0.90], [0.095, 0.94],                                                                     // 고리
    [0.085, 1.00], [0.115, 1.10], [0.125, 1.18], [0.10, 1.25],                                                      // 꽃병 모양
    [0.15, 1.29], [0.27, 1.32], [0.30, 1.34], [0.27, 1.355], [0.14, 1.34],                                          // 촛농받이 접시
    [0.125, 1.36], [0.125, 1.43], [0.115, 1.44], [0.0, 1.44],                                                       // 초 꽂는 통
  ];
  const prof = prof0.map(([r, y]) => [r, y > 0.82 ? y + stemExtra : y]);
  const g = new THREE.Group();
  g.add(new THREE.Mesh(lathe(prof, seg), mat));
  return g;
}

// 촛대 + 초 + 불꽃 한 세트. 반환: { group, flame }  (flame 은 켜져 있을 때만)
export function createCandleOnStick({ scale = 1, lit = true, waxHeight = 0.8, waxR = 0.1, stickMat = null, stemExtra = 0 } = {}) {
  const group = new THREE.Group();
  group.add(createCandlestick(stickMat, stemExtra));
  const wax = createWaxCandle(waxHeight, waxR, { lit });
  wax.position.y = 1.43 + stemExtra;
  group.add(wax);
  let flame = null;
  if (lit) {
    flame = createRealisticFlame(1);
    flame.position.y = 1.43 + stemExtra + wax.userData.topY;
    group.add(flame);
  }
  group.scale.setScalar(scale);
  return { group, flame, wax };
}

// 촛불을 켜고 끌 때 쓰는 도우미 (이미 만든 초에 불꽃만 붙이거나 뗌)
export function lightCandle(candleGroup, wax, on) {
  const old = candleGroup.getObjectByName('flame');
  if (!on) { if (old) { candleGroup.remove(old); disposeFlame(old); } return null; }
  if (old) return old;
  const f = createRealisticFlame(1);
  f.name = 'flame';
  f.position.y = wax.position.y + wax.userData.topY;
  candleGroup.add(f);
  return f;
}

export function disposeFlame(f) {
  f.traverse((o) => { if (o.material) { if (o.material.map && o.material.map !== glowTex) o.material.map.dispose(); o.material.dispose(); } });
}
