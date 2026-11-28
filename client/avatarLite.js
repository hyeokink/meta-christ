import * as THREE from 'three';
import { SCARF_COLORS, HAIR_COLORS, TOP_COLORS, normalizeLook } from './looks.js';

// 전체 아바타(avatar.js)는 메시가 48개·삼각형 2만 6천 개라 여러 명이면 모바일이 버티기 어렵습니다.
// 원격 플레이어는 지오메트리/재질을 공유하는 가벼운 버전으로 그립니다 (기본 16개, 액세서리를 하면 몇 개 더).
export { SCARF_COLORS, HAIR_COLORS };

let G = null;
const matCache = new Map();
const mat = (c) => {
  let m = matCache.get(c);
  if (!m) { m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.65 }); matCache.set(c, m); }
  return m;
};
const skinMat = () => mat(0xffd9be);
const shoeMat = () => mat(0x3b281c);
// avatar.js(avatar 3)의 비율에 맞춘 값
const HIP = 0.481; // 허리 높이
const LEG_Y = 0.396; // 다리 피벗 높이
let eyeMatSingleton = null;
const eyeMat = () => (eyeMatSingleton ||= new THREE.MeshBasicMaterial({ color: 0x3a2318 }));

function geos() {
  if (G) return G;
  G = {
    torso: new THREE.CylinderGeometry(0.19, 0.205, 0.34, 12),
    scarf: new THREE.TorusGeometry(0.15, 0.04, 8, 16),
    head: new THREE.SphereGeometry(1, 16, 12),
    hair: new THREE.SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
    eye: new THREE.SphereGeometry(0.045, 8, 8),
    leg: new THREE.CylinderGeometry(0.063, 0.058, 0.32, 8),
    shoe: new THREE.SphereGeometry(0.075, 8, 8),
    ear: new THREE.SphereGeometry(0.05, 8, 8),
    sleeve: new THREE.CylinderGeometry(0.06, 0.061, 0.14, 8),
    hand: new THREE.SphereGeometry(0.068, 8, 8),
    // 액세서리·머리 모양 (모두 공유)
    tail: new THREE.ConeGeometry(0.075, 0.3, 8),
    spike: new THREE.ConeGeometry(0.06, 0.15, 6),
    hatCap: new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.46),
    visor: new THREE.BoxGeometry(0.22, 0.02, 0.16),
    ball: new THREE.SphereGeometry(1, 8, 8),
    glassRing: new THREE.TorusGeometry(0.062, 0.009, 6, 14),
    glassBridge: new THREE.BoxGeometry(0.07, 0.01, 0.01),
    pack: new THREE.BoxGeometry(0.27, 0.27, 0.1),
    skirt: new THREE.CylinderGeometry(0.2, 0.3, 0.27, 14, 1, true),
  };
  return G;
}

export function makeLabel(name) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const x = c.getContext('2d');
  x.font = '600 28px -apple-system, "Noto Sans KR", sans-serif';
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.lineWidth = 6; x.strokeStyle = 'rgba(20,14,10,0.85)';
  x.strokeText(name, 128, 34);
  x.fillStyle = '#fff3d1';
  x.fillText(name, 128, 34);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false }));
  s.scale.set(0.95, 0.238, 1);
  s.position.set(0, 1.78, 0);
  return s;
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
    b.position.set(0, 1.78, 0);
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
  const g = geos();
  const look = normalizeLook(lookRaw);
  const group = new THREE.Group();
  const add = (geo, m, px, py, pz, parent = group) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(px, py, pz);
    parent.add(mesh);
    return mesh;
  };
  const cloth = mat(TOP_COLORS[look[5]]);
  const scarfCol = SCARF_COLORS[look[0]];
  const hairMat = mat(HAIR_COLORS[look[1]]);
  const skirt = look[6] >= 1;

  const upper = new THREE.Group(); // 허리에서 숙일 수 있는 상체
  upper.position.set(0, HIP, 0);
  group.add(upper);

  const torso = add(g.torso, cloth, 0, 0.17, 0, upper);
  torso.scale.set(1.04, 1, 0.88);
  const scarf = add(g.scarf, mat(scarfCol), 0, 0.35, 0.01, upper);
  scarf.rotation.x = Math.PI / 2;
  if (look[7] === 1) add(g.pack, mat(0x1d4ed8), 0, 0.2, -0.2, upper); // 가방

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.211 - HIP, 0.01);
  upper.add(headGroup);
  add(g.head, skinMat(), 0, 0, 0, headGroup).scale.set(0.33, 0.39, 0.35);

  // 머리 모양
  const style = look[2]; // 0 긴 머리 · 1 단발 · 2 짧은 머리 · 3 묶은 머리 · 4 뾰족 머리 · 5 민머리
  if (style !== 5) {
    const HAIR = [[0.355, 0.46, 0.38, -0.5], [0.35, 0.43, 0.37, -0.36], [0.345, 0.405, 0.365, -0.14], [0.345, 0.405, 0.365, -0.14], [0.345, 0.405, 0.365, -0.14]][style];
    const hair = add(g.hair, hairMat, 0, 0.005, -0.01, headGroup);
    hair.scale.set(HAIR[0], HAIR[1], HAIR[2]);
    hair.rotation.x = HAIR[3];
    if (style === 3) { const tail = add(g.tail, hairMat, 0, -0.04, -0.36, headGroup); tail.rotation.x = -2.7; }
    if (style === 4) [[-0.14, 0.36, 0.02, 0.35], [0.14, 0.36, 0.02, -0.35], [0, 0.4, 0.06, 0]].forEach(([sx, sy, sz, rz]) => { add(g.spike, hairMat, sx, sy, sz, headGroup).rotation.z = rz; });
  }
  const eyeL = add(g.eye, eyeMat(), -0.116, -0.042, 0.327, headGroup);
  const eyeR = add(g.eye, eyeMat(), 0.116, -0.042, 0.327, headGroup);
  eyeL.scale.set(0.92, 1.22, 0.42);
  eyeR.scale.set(0.92, 1.22, 0.42);
  eyeL.userData.openY = eyeR.userData.openY = 1.22;
  add(g.ear, skinMat(), -0.336, -0.035, 0, headGroup).scale.set(0.4, 1.1, 0.8);
  add(g.ear, skinMat(), 0.336, -0.035, 0, headGroup).scale.set(0.4, 1.1, 0.8);

  // 액세서리: 안경, 모자
  if (look[4] > 0) {
    const gm = mat(0x1e293b);
    [-0.116, 0.116].forEach((gx) => add(g.glassRing, gm, gx, -0.042, 0.35, headGroup));
    add(g.glassBridge, gm, 0, -0.03, 0.352, headGroup);
  }
  const hatMat = mat(scarfCol);
  if (look[3] === 1) { // 야구모자
    add(g.hatCap, hatMat, 0, 0.02, 0, headGroup).scale.set(0.36, 0.42, 0.38);
    add(g.visor, hatMat, 0, 0.11, 0.37, headGroup);
  } else if (look[3] === 2) { // 비니
    add(g.hatCap, hatMat, 0, 0.0, 0, headGroup).scale.set(0.37, 0.44, 0.39);
    add(g.ball, hatMat, 0, 0.44, 0, headGroup).scale.setScalar(0.06);
  } else if (look[3] === 3) { // 리본
    [-0.07, 0.07].forEach((bx) => add(g.ball, hatMat, bx, 0.4, 0.05, headGroup).scale.set(0.06, 0.04, 0.03));
    add(g.ball, hatMat, 0, 0.4, 0.05, headGroup).scale.setScalar(0.03);
  }

  const legMat = look[6] === 1 ? skinMat() : look[6] === 2 ? mat(0x1e293b) : cloth;
  const makeLeg = (x) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, LEG_Y, 0);
    add(g.leg, legMat, 0, -0.16, 0, pivot);
    add(g.shoe, shoeMat(), 0, -0.335, 0.03, pivot).scale.set(0.95, 0.8, 1.35);
    group.add(pivot);
    return pivot;
  };
  if (skirt) add(g.skirt, cloth, 0, HIP - 0.1, 0, group).scale.set(1, 1, 0.88);
  const makeArm = (x) => { // 어깨 → 위팔 → 팔꿈치 → 아래팔 + 손
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.28, 0);
    add(g.sleeve, cloth, 0, -0.06, 0, pivot);
    const elbow = new THREE.Group();
    elbow.position.set(0, -0.125, 0);
    pivot.add(elbow);
    add(g.sleeve, cloth, 0, -0.06, 0, elbow);
    add(g.hand, skinMat(), 0, -0.155, 0, elbow);
    upper.add(pivot);
    return { pivot, elbow };
  };
  const armL = makeArm(-0.2155);
  const armR = makeArm(0.2155);

  const parts = {
    upper,
    headGroup,
    eyes: [eyeL, eyeR],
    eyeShines: [],
    leftArmPivot: armL.pivot,
    rightArmPivot: armR.pivot,
    leftElbow: armL.elbow,
    rightElbow: armR.elbow,
    leftLegPivot: makeLeg(-0.095),
    rightLegPivot: makeLeg(0.095),
  };

  const label = name ? makeLabel(name) : null;
  if (label) group.add(label);
  return { group, parts, label };
}

// 라벨(캔버스 텍스처)만 개별 자원이라 직접 해제합니다. 지오메트리/재질은 공유라 해제하지 않습니다.
export function disposeLiteAvatar(av) {
  if (av.label) { av.label.material.map.dispose(); av.label.material.dispose(); }
}
