import * as THREE from 'three';

// 머리카락·모자 모양을 만드는 공용 지오메트리 도우미 (전체 아바타 avatar.js 와 가벼운 아바타 avatarLite.js 가 같이 씀)

// 끝으로 갈수록 가늘어지는 관. points: 지나갈 점들, radiusFn(t): 0~1 위치의 반지름 → 묶은 머리 꼬리에 사용
// UV: u = 둘레(0~1), v = 길이(0~1). 이음선에서 무늬가 늘어나지 않도록 둘레 첫 점을 한 번 더 둠
export function taperedTube(points, radiusFn, radial = 10, tubular = 24) {
  const curve = new THREE.CatmullRomCurve3(points);
  const frames = curve.computeFrenetFrames(tubular, false);
  const pos = [];
  const uvs = [];
  const idx = [];
  const stride = radial + 1;
  for (let i = 0; i <= tubular; i++) {
    const t = i / tubular;
    const P = curve.getPointAt(t);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    const r = radiusFn(t);
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      const c = Math.cos(a); const s = Math.sin(a);
      pos.push(P.x + r * (c * N.x + s * B.x), P.y + r * (c * N.y + s * B.y), P.z + r * (c * N.z + s * B.z));
      uvs.push(j / radial, 1 - t);
    }
  }
  for (let i = 0; i < tubular; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * stride + j; const b = a + 1;
      const c = (i + 1) * stride + j; const d = c + 1;
      idx.push(a, b, c, b, d, c); // 바깥쪽이 앞면이 되는 순서
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

// 꼭짓점이 살짝 휘어진 뾰족 머리 한 가닥. 바닥 중심이 원점, 위(+y)로 뻗음
export function spikeGeometry(rad = 0.06, len = 0.17, bend = 0.35) {
  const g = new THREE.ConeGeometry(rad, len, 7, 4);
  g.translate(0, len / 2, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) / len;
    p.setX(i, p.getX(i) + bend * len * t * t);
    p.setZ(i, p.getZ(i) * 0.7);
  }
  g.computeVertexNormals();
  return g;
}

const UP = new THREE.Vector3(0, 1, 0);

// 머리 표면(pointFn(theta, phi, offset))의 한 점에 뾰족 머리 한 가닥을 놓은 지오메트리 (머리 좌표계에 구워 넣음)
// up: 위로 뻗는 정도(0~1), sweep: 앞(+)/뒤(-)로 휘는 정도
export function placedSpike(pointFn, theta, phi, { rad = 0.06, len = 0.17, up = 0.5, sweep = 0, bend = 0.35 } = {}) {
  const base = pointFn(theta, phi, 0.004);
  const out = pointFn(theta, phi, 0.05).sub(base).normalize();
  const dir = out.clone().multiplyScalar(1 - up).add(UP.clone().multiplyScalar(up));
  dir.add(new THREE.Vector3(Math.sin(theta), 0, Math.cos(theta)).multiplyScalar(sweep)).normalize();
  const g = spikeGeometry(rad, len, bend);
  const q = new THREE.Quaternion().setFromUnitVectors(UP, dir);
  const m = new THREE.Matrix4().compose(base, q, new THREE.Vector3(1, 1, 1));
  g.applyMatrix4(m);
  return g;
}

// 뾰족 머리 전체(왕관처럼 둥글게 + 앞머리 + 정수리). 한 덩어리 지오메트리로 합쳐서 돌려줌
export function spikyHairSet(pointFn, mergeGeometries) {
  const list = [];
  const P = Math.PI;
  list.push(placedSpike(pointFn, 0, 0.03 * P, { len: 0.2, rad: 0.062, up: 0.95 }));
  for (let k = 0; k < 6; k++) list.push(placedSpike(pointFn, (k / 6) * P * 2 + 0.3, 0.15 * P, { len: 0.17, up: 0.62, sweep: 0.12 }));
  [-2.6, -1.9, -1.2, -0.65, 0.65, 1.2, 1.9, 2.6, P].forEach((th) => list.push(placedSpike(pointFn, th, 0.27 * P, { len: 0.15, up: 0.3, sweep: -0.1, rad: 0.056 })));
  [-0.5, -0.17, 0.17, 0.5].forEach((th) => list.push(placedSpike(pointFn, th, 0.2 * P, { len: 0.125, up: 0.35, sweep: 0.8, rad: 0.05 })));
  return mergeGeometries(list, false);
}

// 야구모자 챙: 머리의 모자 테두리에서 앞으로 뻗고 끝이 아래로 살짝 휘는 얇은 판(양면)
export function brimGeometry(pointFn, { span = 1.2, length = 0.16, phi = 0.405 * Math.PI, off = 0.034, cols = 28 } = {}) {
  const pos = [];
  const idx = [];
  for (let i = 0; i <= cols; i++) {
    const th = -span + (2 * span * i) / cols;
    const P = pointFn(th, phi, off);
    const n = new THREE.Vector3(Math.sin(th), 0, Math.cos(th));
    const L = length * Math.pow(Math.max(0.02, Math.cos((th / span) * (Math.PI / 2) * 0.93)), 0.7);
    for (let k = 0; k < 3; k++) {
      const f = k / 2;
      pos.push(P.x + n.x * L * f, P.y - 0.045 * f * f * (L / length) + 0.004, P.z + n.z * L * f);
    }
  }
  for (let i = 0; i < cols; i++) {
    for (let k = 0; k < 2; k++) {
      const a = i * 3 + k; const b = (i + 1) * 3 + k;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// 리본(나비 매듭): 두 고리 + 매듭 + 두 갈래 끝. +z 방향이 바깥을 향하는 작은 그룹용 지오메트리
export function bowGeometries(mergeGeometries) {
  const parts = [];
  const loop = (sx) => {
    const g = new THREE.SphereGeometry(1, 14, 10);
    g.scale(0.075, 0.048, 0.022);
    g.translate(0, 0, 0);
    g.applyMatrix4(new THREE.Matrix4().makeRotationZ(sx * 0.28));
    g.translate(sx * 0.072, sx * 0.008, 0);
    return g;
  };
  parts.push(loop(-1), loop(1));
  const knot = new THREE.SphereGeometry(0.032, 12, 10);
  knot.scale(1, 1.1, 0.8);
  parts.push(knot);
  [-1, 1].forEach((sx) => {
    const t = new THREE.BoxGeometry(0.034, 0.12, 0.012);
    t.translate(0, -0.06, 0);
    t.applyMatrix4(new THREE.Matrix4().makeRotationZ(sx * 0.32));
    t.translate(sx * 0.012, -0.018, -0.004);
    parts.push(t);
  });
  return mergeGeometries(parts, false);
}
