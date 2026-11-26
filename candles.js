import * as THREE from 'three';

// 양쪽 벽 안쪽의 낮은 선반에 봉헌 촛불을 켭니다. 슬롯 번호는 서버가 정하고,
// 슬롯 → 위치 계산은 이 파일만 알면 됩니다. (서버 candleSlots 와 SLOTS 를 맞출 것)
export const SLOTS = 120;
const SHELF_X = 12.0;
const Z0 = -6;
const STEP = 0.5;
const SHELF_H = 0.9;

export function slotPosition(i) {
  const side = i % 2 === 0 ? -1 : 1;
  const idx = i >> 1;
  return { x: side * SHELF_X, y: SHELF_H, z: Z0 + idx * STEP };
}

export function createCandleShelves(scene, woodMat) {
  const group = new THREE.Group();
  const zLen = (SLOTS / 2) * STEP + 0.6;
  const zMid = Z0 + zLen / 2 - 0.3;
  [-1, 1].forEach((side) => {
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.55, SHELF_H, zLen), woodMat);
    shelf.position.set(side * SHELF_X, SHELF_H / 2, zMid);
    group.add(shelf);
  });

  const wax = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.06, 0.06, 0.2, 8),
    new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.5 }),
    SLOTS
  );
  const flame = new THREE.InstancedMesh(
    new THREE.ConeGeometry(0.05, 0.16, 8),
    new THREE.MeshBasicMaterial({ color: 0xffb703 }),
    SLOTS
  );
  const lit = new Array(SLOTS).fill(false);
  const m = new THREE.Matrix4();
  const hide = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < SLOTS; i++) { wax.setMatrixAt(i, hide); flame.setMatrixAt(i, hide); }
  wax.frustumCulled = false;
  flame.frustumCulled = false;
  group.add(wax, flame);
  scene.add(group);

  function set(i, on) {
    if (i < 0 || i >= SLOTS) return;
    lit[i] = on;
    if (on) {
      const p = slotPosition(i);
      wax.setMatrixAt(i, m.makeTranslation(p.x, p.y + 0.1, p.z));
    } else {
      wax.setMatrixAt(i, hide);
      flame.setMatrixAt(i, hide);
    }
    wax.instanceMatrix.needsUpdate = true;
    flame.instanceMatrix.needsUpdate = true;
  }

  function setAll(slots) {
    for (let i = 0; i < SLOTS; i++) if (lit[i]) set(i, false);
    slots.forEach((s) => set(s, true));
  }

  function update(t) { // 불꽃 일렁임
    let any = false;
    for (let i = 0; i < SLOTS; i++) {
      if (!lit[i]) continue;
      const p = slotPosition(i);
      const f = 1 + Math.sin(t * 9 + i * 1.7) * 0.18;
      m.makeScale(1, f, 1).setPosition(p.x, p.y + 0.28, p.z);
      flame.setMatrixAt(i, m);
      any = true;
    }
    if (any) flame.instanceMatrix.needsUpdate = true;
  }

  return { set, setAll, update, count: () => lit.filter(Boolean).length };
}
