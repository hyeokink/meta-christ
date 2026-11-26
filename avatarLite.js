import * as THREE from 'three';

// 원래 아바타(avatar.js)는 메시가 약 60개라 여러 명이면 모바일이 버티기 어렵습니다.
// 원격 플레이어는 지오메트리/재질을 공유하는 12개짜리 경량 버전으로 그립니다.
export const SCARF_COLORS = [0xf8fafc, 0xfca5a5, 0x93c5fd, 0x86efac, 0xfde68a, 0xc4b5fd];
export const HAIR_COLORS = [0x3b2820, 0x1f1a17, 0x7a4b2a, 0xc9a56b];

let G = null;
const matCache = new Map();
const mat = (c) => {
  let m = matCache.get(c);
  if (!m) { m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.65 }); matCache.set(c, m); }
  return m;
};
const skinMat = () => mat(0xffd9be);
const clothMat = () => mat(0x1e1d20);
let eyeMatSingleton = null;
const eyeMat = () => (eyeMatSingleton ||= new THREE.MeshBasicMaterial({ color: 0x3a2318 }));

function geos() {
  if (G) return G;
  G = {
    torso: new THREE.CylinderGeometry(0.19, 0.21, 0.38, 12),
    scarf: new THREE.TorusGeometry(0.175, 0.052, 8, 16),
    head: new THREE.SphereGeometry(1, 16, 12),
    hair: new THREE.SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
    eye: new THREE.SphereGeometry(0.045, 8, 8),
    leg: new THREE.CylinderGeometry(0.066, 0.06, 0.27, 8),
    sleeve: new THREE.CylinderGeometry(0.06, 0.062, 0.25, 8),
    hand: new THREE.SphereGeometry(0.068, 8, 8),
  };
  return G;
}

function makeLabel(name) {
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
  s.scale.set(1.3, 0.325, 1);
  s.position.set(0, 1.78, 0);
  return s;
}

export function createLiteAvatar(look = [0, 0], name = '') {
  const g = geos();
  const group = new THREE.Group();
  const add = (geo, m, px, py, pz, parent = group) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(px, py, pz);
    parent.add(mesh);
    return mesh;
  };

  const torso = add(g.torso, clothMat(), 0, 0.62, 0);
  torso.scale.set(1.04, 1, 0.88);
  const scarf = add(g.scarf, mat(SCARF_COLORS[look[0]] ?? SCARF_COLORS[0]), 0, 0.82, 0.01);
  scarf.rotation.x = Math.PI / 2;

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.17, 0.01);
  group.add(headGroup);
  add(g.head, skinMat(), 0, 0, 0, headGroup).scale.set(0.33, 0.39, 0.35);
  const hair = add(g.hair, mat(HAIR_COLORS[look[1]] ?? HAIR_COLORS[0]), 0, 0.005, -0.01, headGroup);
  hair.scale.set(0.345, 0.405, 0.365);
  hair.rotation.x = -0.35;
  const eyeL = add(g.eye, eyeMat(), -0.116, -0.042, 0.327, headGroup);
  const eyeR = add(g.eye, eyeMat(), 0.116, -0.042, 0.327, headGroup);
  eyeL.scale.set(0.92, 1.22, 0.42);
  eyeR.scale.set(0.92, 1.22, 0.42);

  const makeLeg = (x) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.41, 0);
    add(g.leg, clothMat(), 0, -0.13, 0, pivot);
    group.add(pivot);
    return pivot;
  };
  const makeArm = (x, tilt) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.74, 0);
    add(g.sleeve, clothMat(), 0, -0.11, 0, pivot).rotation.z = tilt;
    add(g.hand, skinMat(), x < 0 ? -0.035 : 0.035, -0.26, 0, pivot);
    group.add(pivot);
    return pivot;
  };

  const parts = {
    headGroup,
    leftArmPivot: makeArm(-0.22, 0.16),
    rightArmPivot: makeArm(0.22, -0.16),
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
