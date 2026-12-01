import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createRealisticFlame } from './candleParts.js';
import { makeLabel } from './avatarLite.js';
import { adventInfo } from './liturgy.js';

// 대림 화환: 성당 가운데 통로 위에 매달린 초록 화환과 대림초 4개 (보라 3 · 분홍 1).
// 대림 시기가 아니면 보이지 않고, 주일이 지날 때마다 초가 하나씩 더 켜집니다. (날짜는 liturgy.js 의 adventInfo)
export function createAdvent(scene) {
  const group = new THREE.Group();
  group.position.set(0, 7.2, -10);
  const R = 1.35;
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

  // 고리와 잎: 작은 타원체를 고리 둘레에 촘촘히 붙여 한 덩어리로 합침
  const ring = new THREE.TorusGeometry(R, 0.2, 8, 36);
  ring.rotateX(Math.PI / 2);
  group.add(new THREE.Mesh(ring, new THREE.MeshStandardMaterial({ color: 0x214d2c, roughness: 0.95 })));
  const leafSets = [[], []];
  for (let i = 0; i < 110; i++) {
    const a = rnd() * Math.PI * 2;
    const g = new THREE.SphereGeometry(1, 6, 5);
    g.scale(0.07 + rnd() * 0.04, 0.045 + rnd() * 0.03, 0.2 + rnd() * 0.12);
    g.rotateY(-a + (rnd() - 0.5) * 1.3);
    g.rotateZ((rnd() - 0.5) * 0.8);
    g.translate(Math.cos(a) * R + (rnd() - 0.5) * 0.18, (rnd() - 0.3) * 0.28, Math.sin(a) * R + (rnd() - 0.5) * 0.18);
    leafSets[i % 2].push(g);
  }
  [0x2f7a3e, 0x3f9650].forEach((c, k) => group.add(new THREE.Mesh(mergeGeometries(leafSets[k], false), new THREE.MeshStandardMaterial({ color: c, roughness: 0.85 }))));
  const berries = [];
  for (let i = 0; i < 16; i++) {
    const a = rnd() * Math.PI * 2;
    const b = new THREE.SphereGeometry(0.055, 8, 6);
    b.translate(Math.cos(a) * (R + (rnd() - 0.5) * 0.25), 0.18 + rnd() * 0.08, Math.sin(a) * (R + (rnd() - 0.5) * 0.25));
    berries.push(b);
  }
  group.add(new THREE.Mesh(mergeGeometries(berries, false), new THREE.MeshStandardMaterial({ color: 0xb3202f, roughness: 0.4 })));

  // 초 4개: 순서대로 1~4주. 3주(기쁨의 주일)만 분홍색
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xc79a3a, metalness: 0.55, roughness: 0.3 });
  const cupGeo = new THREE.CylinderGeometry(0.17, 0.12, 0.12, 14);
  const waxGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.9, 16);
  const flames = [];
  const waxes = [];
  for (let i = 0; i < 4; i++) {
    const a = i * (Math.PI / 2) + Math.PI / 4;
    const x = Math.cos(a) * R;
    const z = Math.sin(a) * R;
    const cup = new THREE.Mesh(cupGeo, goldMat);
    cup.position.set(x, 0.2, z);
    group.add(cup);
    const wax = new THREE.Mesh(waxGeo, new THREE.MeshStandardMaterial({ color: i === 2 ? 0xe58fb3 : 0x6b3fa0, roughness: 0.5, emissive: 0x000000 }));
    wax.position.set(x, 0.72, z);
    group.add(wax);
    waxes.push(wax);
    const flame = createRealisticFlame(1.0, i * 1.9);
    flame.position.set(x, 1.2, z);
    flame.visible = false;
    group.add(flame);
    flames.push(flame);
  }

  // 매달린 사슬: 고리 네 곳 → 한 점 → 천장 쪽으로
  const chainMat = new THREE.MeshStandardMaterial({ color: 0x5a4a2a, metalness: 0.5, roughness: 0.5 });
  const up = new THREE.Vector3(0, 1, 0);
  const rod = (from, to) => {
    const dir = to.clone().sub(from);
    const len = dir.length();
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, len, 5), chainMat);
    m.position.copy(from).addScaledVector(dir, 0.5);
    m.quaternion.setFromUnitVectors(up, dir.normalize());
    group.add(m);
  };
  const apex = new THREE.Vector3(0, 4, 0);
  for (let i = 0; i < 4; i++) {
    const a = i * (Math.PI / 2);
    rod(new THREE.Vector3(Math.cos(a) * R, 0, Math.sin(a) * R), apex);
  }
  rod(apex, new THREE.Vector3(0, 26, 0)); // 둥근 천장 가까이까지

  const light = new THREE.PointLight(0xffc880, 0, 16, 1.5); // 켜진 초가 많을수록 주변이 따뜻해짐
  light.position.set(0, 0.8, 0);
  group.add(light);

  let label = null;
  let curWeek = -1;
  group.visible = false;
  scene.add(group);

  // 날짜가 바뀌거나 접속했을 때 호출 (1분마다)
  function refresh(ms = Date.now()) {
    const info = adventInfo(ms);
    const week = info ? info.week : 0;
    if (week === curWeek) return;
    curWeek = week;
    group.visible = week > 0;
    flames.forEach((f, i) => { f.visible = i < week; });
    waxes.forEach((w, i) => { w.material.emissive.setHex(i < week ? 0x4a2a10 : 0x000000); w.material.emissiveIntensity = i < week ? 0.5 : 0; });
    light.intensity = week * 5;
    if (label) { group.remove(label); label.material.map.dispose(); label.material.dispose(); label = null; }
    if (week > 0) {
      label = makeLabel(info.name);
      label.scale.set(3.2, 0.8, 1);
      label.position.set(0, -1.1, 0);
      group.add(label);
    }
  }

  function update(t) {
    if (!group.visible) return;
    flames.forEach((f, i) => {
      if (!f.visible) return;
      f.scale.y = 1 + Math.sin(t * 9 + i * 1.7) * 0.14;
      f.scale.x = 1 + Math.cos(t * 7 + i) * 0.08;
    });
    group.rotation.y = Math.sin(t * 0.15) * 0.08;
  }

  refresh();
  return { group, refresh, update, get week() { return curWeek; } };
}
