import * as THREE from 'three';
import { createCathedralMaterials, createOrnamentTexture } from './textures.js';
import { createRoseWindowTexture } from './glass.js'; // 성경 장면 스테인드글라스 15점 + 장미창
import { SEATS, PEW, pewZ, SEAT_TOP, SEAT_HIP_Z, SEAT_FRONT_Z, SEAT_BACK_Z } from './world.js';
import { createCandleOnStick } from './candleParts.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const CATHEDRAL_BOUNDS = {
  width: 28,
  height: 28,
  naveLength: 56,
  apseCenterZ: -24,
  minX: -28 / 2 + 1.8,
  maxX: 28 / 2 - 1.8,
  minZ: -24 - 12.6, // 제단 쪽 반원까지 걸어갈 수 있게 (shared/protocol.js 의 BOUNDS/APSE 와 동일)
  maxZ: -24 + 56 - 3.0,
};

// 아치형 창 메쉬 (업로드해 주신 고도화 버전: 곡면 세분화 64, UV 보정, 조명·톤매핑 영향 없이 색이 그대로 나옴)
// material 을 넘기면 그 재질로 만들어 문·틀 같은 곳에도 씀
function createArchedStainedGlassMesh(width, totalHeight, texture, material = null) {
  const archRadius = width / 2;
  const rectHeight = totalHeight - archRadius;

  const shape = new THREE.Shape();
  shape.moveTo(-archRadius, -totalHeight / 2);
  shape.lineTo(archRadius, -totalHeight / 2);
  shape.lineTo(archRadius, -totalHeight / 2 + rectHeight);
  shape.absarc(0, -totalHeight / 2 + rectHeight, archRadius, 0, Math.PI, false);
  shape.lineTo(-archRadius, -totalHeight / 2);

  const geo = new THREE.ShapeGeometry(shape, 64); // 아치 곡면 세분화
  const pos = geo.attributes.position;
  const uvs = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const u = THREE.MathUtils.clamp((pos.getX(i) + archRadius) / width, 0, 1);
    const v = THREE.MathUtils.clamp((pos.getY(i) + totalHeight / 2) / totalHeight, 0, 1);
    uvs.setXY(i, u, v);
  }
  uvs.needsUpdate = true;
  geo.computeVertexNormals();

  const mat = material || new THREE.MeshBasicMaterial({
    map: texture, color: 0xffffff, side: THREE.DoubleSide, transparent: false, toneMapped: false,
  });
  return new THREE.Mesh(geo, mat);
}

function createPointedArchPoints(spanHalf, springY, peakY, steps = 20) {
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const sideSign = t < 0.5 ? -1 : 1;
    const u = t < 0.5 ? t * 2 : (1 - t) * 2;
    const x = sideSign * spanHalf * Math.pow(1 - u, 1.15);
    const y = springY + (peakY - springY) * Math.pow(Math.sin(u * Math.PI * 0.5), 0.78);
    pts.push(new THREE.Vector3(x, y, 0));
  }
  return pts;
}

// 같은 재질을 쓰는 '움직이지 않는' 메시를 하나로 합쳐서 그리기 호출(draw call)을 크게 줄임.
// (의자 20줄·기둥·늑골·난간 등 낱개 메시가 수백 개였음 → 재질 수만큼으로). 불꽃·인스턴스 메시·재질이 하나뿐인 창은 그대로 둠.
function mergeStatic(root, keep) {
  root.updateMatrixWorld(true);
  const byMat = new Map();
  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || keep.has(o) || o.matrixWorld.determinant() < 0) return;
    (byMat.get(o.material) || byMat.set(o.material, []).get(o.material)).push(o);
  });
  for (const [material, list] of byMat) {
    if (list.length < 2) continue;
    let geos = list.map((m) => {
      const g = m.geometry.clone();
      g.applyMatrix4(m.matrixWorld);
      Object.keys(g.attributes).forEach((n) => { if (!['position', 'normal', 'uv'].includes(n)) g.deleteAttribute(n); });
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      return g;
    });
    if (geos.some((g) => g.index) && geos.some((g) => !g.index)) geos = geos.map((g) => (g.index ? g.toNonIndexed() : g));
    const merged = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    if (!merged) continue;
    list.forEach((m) => { m.parent.remove(m); m.geometry.dispose(); });
    root.add(new THREE.Mesh(merged, material));
  }
}

export function createCathedral() {
  const group = new THREE.Group();
  const flames = [];

  // scenicTextures: textures.js 가 glass.js 로 만들어 줌. 0~4 제단 쪽 반원(탄생·최후의 만찬·십자가형·부활·성령 강림), 5~14 양옆 벽
  const { darkStoneTex, floorTex, scenicTextures, wallMat, archStoneMat, woodMat, darkWoodMat, goldMat } =
    createCathedralMaterials();

  const W = CATHEDRAL_BOUNDS.width;
  const H = CATHEDRAL_BOUNDS.height;
  const naveLength = CATHEDRAL_BOUNDS.naveLength;
  const apseRadius = W / 2;
  const apseCenterZ = CATHEDRAL_BOUNDS.apseCenterZ;

  const floorRect = new THREE.Mesh(
    new THREE.BoxGeometry(W, 0.8, naveLength),
    new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.35 })
  );
  floorRect.position.set(0, -0.4, apseCenterZ + naveLength / 2);
  group.add(floorRect);

  const apseFloorShape = new THREE.Shape();
  apseFloorShape.absarc(0, 0, apseRadius, Math.PI, Math.PI * 2, false);
  const apseFloorGeo = new THREE.ExtrudeGeometry(apseFloorShape, {
    depth: 0.8,
    bevelEnabled: false,
    curveSegments: 36,
  });
  apseFloorGeo.rotateX(Math.PI / 2);
  const apseFloor = new THREE.Mesh(
    apseFloorGeo,
    new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.35 })
  );
  apseFloor.position.set(0, 0.4, apseCenterZ);
  group.add(apseFloor);

  const leftWall = new THREE.Mesh(new THREE.BoxGeometry(1.0, H, naveLength), wallMat);
  leftWall.position.set(-W / 2 - 0.5, H / 2, apseCenterZ + naveLength / 2);
  group.add(leftWall);

  const rightWall = new THREE.Mesh(new THREE.BoxGeometry(1.0, H, naveLength), wallMat);
  rightWall.position.set(W / 2 + 0.5, H / 2, apseCenterZ + naveLength / 2);
  group.add(rightWall);

  const apseSegs = 32;
  const outerApseR = apseRadius + 0.45;
  for (let s = 0; s < apseSegs; s++) {
    const a1 = Math.PI + (s / apseSegs) * Math.PI;
    const a2 = Math.PI + ((s + 1) / apseSegs) * Math.PI;
    const x1 = Math.cos(a1) * outerApseR;
    const z1 = apseCenterZ + Math.sin(a1) * outerApseR;
    const x2 = Math.cos(a2) * outerApseR;
    const z2 = apseCenterZ + Math.sin(a2) * outerApseR;

    const segLen = Math.hypot(x2 - x1, z2 - z1) + 0.22;
    const segWall = new THREE.Mesh(new THREE.BoxGeometry(segLen, H, 0.9), wallMat);
    segWall.position.set((x1 + x2) / 2, H / 2, (z1 + z2) / 2);
    segWall.rotation.y = -Math.atan2(z2 - z1, x2 - x1);
    group.add(segWall);
  }

  const apseWindowAngles = [
    Math.PI * 1.18,
    Math.PI * 1.34,
    Math.PI * 1.50,
    Math.PI * 1.66,
    Math.PI * 1.82,
  ];

  apseWindowAngles.forEach((ang, idx) => {
    const innerR = apseRadius - 0.35;
    const wx = Math.cos(ang) * innerR;
    const wz = apseCenterZ + Math.sin(ang) * innerR;

    const winGroup = new THREE.Group();
    const winW = 5.2; // 창 그림이 가로:세로 = 1:2 로 그려져 있어서 같은 비율로 맞춤
    const winH = 10.4;

    const backFrame = createArchedStainedGlassMesh(winW + 0.45, winH + 0.45, darkStoneTex);
    backFrame.position.z = -0.06;
    winGroup.add(backFrame);

    const glassMesh = createArchedStainedGlassMesh(winW, winH, scenicTextures[idx]); // 창 0~4: 탄생·최후의 만찬·십자가형·부활·성령 강림
    glassMesh.position.z = 0.04;
    winGroup.add(glassMesh);

    const archRadius = winW / 2;
    const rectH = winH - archRadius;
    const topArchRim = new THREE.Mesh(new THREE.TorusGeometry(archRadius, 0.08, 8, 24, Math.PI), goldMat);
    topArchRim.position.set(0, -winH / 2 + rectH, 0.08);
    winGroup.add(topArchRim);

    winGroup.position.set(wx, 11.8, wz);
    winGroup.lookAt(0, 11.8, apseCenterZ);
    group.add(winGroup);
  });

  const archPeakY = H + 7.5;
  const archSpringY = 16.2;
  const archCurve = new THREE.CatmullRomCurve3(
    createPointedArchPoints(W / 2, archSpringY, archPeakY, 24)
  );
  const vaultGeo = new THREE.TubeGeometry(archCurve, 32, 0.52, 10, false);

  const baySpan = 8.0;
  const bayTotal = 7;

  for (let b = 0; b < bayTotal; b++) {
    const zBay = apseCenterZ + 2 + b * baySpan;

    const rib = new THREE.Mesh(vaultGeo, archStoneMat);
    rib.position.set(0, 0, zBay);
    group.add(rib);

    const ribGold = new THREE.Mesh(new THREE.TubeGeometry(archCurve, 28, 0.08, 8, false), goldMat);
    ribGold.position.set(0, -0.32, zBay);
    group.add(ribGold);

    const curvePts = archCurve.getPoints(16);
    for (let k = 0; k < curvePts.length - 1; k++) {
      const pA = curvePts[k];
      const pB = curvePts[k + 1];
      const dx = pB.x - pA.x;
      const dy = pB.y - pA.y;
      const segW = Math.hypot(dx, dy) + 0.15;
      const panel = new THREE.Mesh(new THREE.BoxGeometry(segW, 0.35, baySpan + 0.1), archStoneMat);
      panel.position.set((pA.x + pB.x) / 2, (pA.y + pB.y) / 2 + 0.45, zBay + baySpan / 2);
      panel.rotation.z = Math.atan2(dy, dx);
      group.add(panel);
    }

    [-W / 2 + 0.5, W / 2 - 0.5].forEach((xCol, sideIdx) => {
      const dir = sideIdx === 0 ? 1 : -1;
      const col = new THREE.Mesh(new THREE.BoxGeometry(1.1, archSpringY + 1, 1.1), archStoneMat);
      col.position.set(xCol, (archSpringY + 1) / 2, zBay);
      group.add(col);

      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.55, 1.5), goldMat);
      cap.position.set(xCol, archSpringY - 0.2, zBay);
      group.add(cap);

      const sconceArm = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.14, 0.14), goldMat);
      sconceArm.position.set(xCol + dir * 0.68, 11.2, zBay);
      group.add(sconceArm);

      const globe = new THREE.Mesh(
        new THREE.SphereGeometry(0.2, 12, 12),
        new THREE.MeshBasicMaterial({ color: 0xfff3c4 })
      );
      globe.position.set(xCol + dir * 1.1, 11.45, zBay);
      group.add(globe);
    });

    if (b < bayTotal - 2) { // 마지막 칸(성가대석과 겹침)은 창을 달지 않음
      const zBayCenter = zBay + baySpan / 2;
      const clearSpanW = baySpan - 1.25;
      const archRadius = clearSpanW / 2;
      const archSpringWallY = 12.6;
      const windowBottomY = 3.2;
      const totalWinH = archSpringWallY + archRadius - windowBottomY;
      const windowCenterY = windowBottomY + totalWinH / 2;

      [-W / 2 + 0.06, W / 2 - 0.06].forEach((xWall, sideIdx) => {
        const dir = sideIdx === 0 ? 1 : -1;
        const texIdx = 5 + b * 2 + sideIdx; // 창 5~14: 천지창조·수태고지·노아·세례·모세·오병이어·겟세마네·승천·김대건·선한 목자

        const bayWinGroup = new THREE.Group();

        const frameMesh = createArchedStainedGlassMesh(clearSpanW + 0.18, totalWinH + 0.18, darkStoneTex);
        frameMesh.position.z = 0.0;
        bayWinGroup.add(frameMesh);

        const glassMesh = createArchedStainedGlassMesh(clearSpanW - 0.12, totalWinH - 0.12, scenicTextures[texIdx]);
        glassMesh.position.z = 0.03;
        bayWinGroup.add(glassMesh);

        const archRim = new THREE.Mesh(new THREE.TorusGeometry(archRadius - 0.06, 0.07, 8, 24, Math.PI), goldMat);
        archRim.position.set(0, -totalWinH / 2 + (totalWinH - archRadius), 0.05);
        bayWinGroup.add(archRim);

        bayWinGroup.position.set(xWall + dir * 0.04, windowCenterY, zBayCenter);
        bayWinGroup.rotation.y = sideIdx === 0 ? Math.PI / 2 : -Math.PI / 2;
        group.add(bayWinGroup);
      });
    }
  }

  for (let r = 0; r < 5; r++) {
    const angle = Math.PI + ((r + 1) / 6) * Math.PI;
    const xStart = Math.cos(angle) * (apseRadius - 0.3);
    const zStart = apseCenterZ + Math.sin(angle) * (apseRadius - 0.3);
    const domeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, archPeakY, apseCenterZ + 2),
      new THREE.Vector3(
        xStart * 0.55,
        (archPeakY + 20.6) * 0.52,
        apseCenterZ + Math.sin(angle) * (apseRadius - 0.3) * 0.55
      ),
      new THREE.Vector3(xStart, 20.6, zStart),
    ]);
    const domeRib = new THREE.Mesh(new THREE.TubeGeometry(domeCurve, 16, 0.25, 8, false), archStoneMat);
    group.add(domeRib);
  }

  const altarZ = apseCenterZ - 3.5;

  const step1 = new THREE.Mesh(new THREE.BoxGeometry(12.5, 0.35, 7.5), archStoneMat);
  step1.position.set(0, 0.175, altarZ + 0.4);
  group.add(step1);

  const step2 = new THREE.Mesh(new THREE.BoxGeometry(10.0, 0.35, 5.6), wallMat);
  step2.position.set(0, 0.525, altarZ);
  group.add(step2);

  const step3 = new THREE.Mesh(new THREE.BoxGeometry(7.8, 0.35, 4.0), archStoneMat);
  step3.position.set(0, 0.875, altarZ - 0.3);
  group.add(step3);

  const altarBaseY = 1.05;

  // 제단: 아바타(키 약 1.5)의 허리~가슴 높이. 윗면이 단상 바닥에서 0.9
  const altarTopY = altarBaseY + 0.9;

  const altarBody = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.8, 1.3), woodMat);
  altarBody.position.set(0, altarBaseY + 0.4, altarZ + 0.5);
  group.add(altarBody);

  const altarTopSlab = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.12, 1.5), darkWoodMat);
  altarTopSlab.position.set(0, altarTopY - 0.06, altarZ + 0.5);
  group.add(altarTopSlab);

  const altarCloth = new THREE.Mesh(
    new THREE.BoxGeometry(3.48, 0.26, 1.38),
    new THREE.MeshStandardMaterial({ color: 0xf5f5f4, roughness: 0.72 })
  );
  altarCloth.position.set(0, altarBaseY + 0.7, altarZ + 0.5);
  group.add(altarCloth);

  const bibleCover = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.06, 0.32), darkWoodMat);
  bibleCover.position.set(-0.6, altarTopY + 0.03, altarZ + 0.6);
  bibleCover.rotation.y = 0.25;
  group.add(bibleCover);

  const biblePages = new THREE.Mesh(
    new THREE.BoxGeometry(0.4, 0.04, 0.28),
    new THREE.MeshStandardMaterial({ color: 0xfef9c3, roughness: 0.8 })
  );
  biblePages.position.set(-0.6, altarTopY + 0.08, altarZ + 0.6);
  biblePages.rotation.y = 0.25;
  group.add(biblePages);

  const chaliceCup = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.05, 0.14, 16), goldMat);
  chaliceCup.position.set(0.6, altarTopY + 0.2, altarZ + 0.55);
  group.add(chaliceCup);

  const chaliceStem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.09, 0.15, 14), goldMat);
  chaliceStem.position.set(0.6, altarTopY + 0.075, altarZ + 0.55);
  group.add(chaliceStem);

  const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.34, 7.6, 0.34), goldMat);
  crossV.position.set(0, 11.5, altarZ - 1.2); // 바닥과 천장의 가운데쯤
  group.add(crossV);

  const crossH = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.34, 0.34), goldMat);
  crossH.position.set(0, 13.0, altarZ - 1.2);
  group.add(crossH);

  const crossHalo = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.08, 10, 24), goldMat);
  crossHalo.position.set(0, 13.0, altarZ - 1.35);
  group.add(crossHalo);

  // 제단 촛대: 황동 촛대 + 녹은 밀랍 초 + 일렁이는 실제 불꽃 (candleParts.js)
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xc79a3a, metalness: 0.55, roughness: 0.3 });
  function addDetailCandle(x, z, scale = 1, y = altarBaseY) {
    const { group: set, flame } = createCandleOnStick({ scale, lit: true, waxHeight: 0.8, waxR: 0.1, stickMat: brassMat });
    set.position.set(x, y, z);
    group.add(set);
    flames.push(flame);
  }

  addDetailCandle(-2.4, altarZ + 0.2, 0.5); // 제단 옆 바닥의 큰 촛대 (높이 약 1.1)
  addDetailCandle(2.4, altarZ + 0.2, 0.5);
  addDetailCandle(-1.3, altarZ + 0.5, 0.25, altarTopY); // 제단 위의 작은 초
  addDetailCandle(1.3, altarZ + 0.5, 0.25, altarTopY);

  // ───────── 신자석 의자: 모서리를 모두 둥글게 깎은 묵직한 나무 의자 ─────────
  // 방석 윗면 = SEAT_TOP(world.js). 앉는 판은 '무릎 뒤 ~ 엉덩이 ~ 등받이 앞면'까지: 앞 끝(SEAT_FRONT_Z)에서 무릎 뒤가 닿고,
  // 등받이 앞면(SEAT_BACK_Z)은 등과 살짝 떨어져 있음. 한 줄의 모양을 한 번만 만들고 20줄은 인스턴스로 찍어 가볍게 그림.
  const pewW = PEW.halfW * 2;
  const plankTop = SEAT_TOP - 0.06; // 방석 두께 0.06
  const baseH = SEAT_TOP - 0.18; // 밑 받침 높이 = 앉는 판 아랫면
  const plankD = SEAT_BACK_Z - SEAT_FRONT_Z; // 앉는 판 깊이 (앞 끝 ~ 등받이 앞면)
  const plankZ = (SEAT_FRONT_Z + SEAT_BACK_Z) / 2;
  const rbox = (w, h, d, r) => new RoundedBoxGeometry(w, h, d, 3, r);
  const woodParts = [];
  const darkParts = [];
  const put = (list, g, x, y, z) => { g.translate(x, y, z); list.push(g); };

  put(woodParts, rbox(pewW - 0.3, baseH, plankD - 0.08, 0.06), 0, baseH / 2, plankZ + 0.04); // 묵직한 밑 받침
  put(woodParts, rbox(pewW, 0.12, plankD, 0.05), 0, plankTop - 0.06, plankZ); // 앉는 판
  const backG = rbox(pewW, 0.32, 0.1, 0.045); // 등받이 (살짝 뒤로 기울임)
  backG.rotateX(-0.08);
  put(darkParts, backG, 0, SEAT_TOP + 0.07, SEAT_BACK_Z + 0.05);
  const railG = new THREE.CapsuleGeometry(0.05, pewW, 4, 10); // 등받이 위의 둥근 손잡이 봉
  railG.rotateZ(Math.PI / 2);
  put(woodParts, railG, 0, SEAT_TOP + 0.25, SEAT_BACK_Z + 0.05);
  put(woodParts, rbox(pewW - 0.4, 0.14, 0.24, 0.05), 0, 0.07, SEAT_BACK_Z + 0.26); // 장궤틀(뒷줄 사람의 무릎 받침)
  const endH = SEAT_TOP + 0.27;
  [-1, 1].forEach((sd) => { // 양쪽 끝 판 + 둥근 팔걸이
    put(darkParts, rbox(0.14, endH, 0.6, 0.05), sd * (pewW / 2 + 0.07), endH / 2, plankZ);
    const cap = new THREE.CapsuleGeometry(0.075, 0.46, 4, 10);
    cap.rotateX(Math.PI / 2);
    put(darkParts, cap, sd * (pewW / 2 + 0.07), endH, plankZ);
  });

  const pewCount = PEW.rows * PEW.xs.length;
  const pewM = new THREE.Matrix4();
  [[woodParts, woodMat], [darkParts, darkWoodMat]].forEach(([parts, mat]) => {
    const flat = parts.map((g) => (g.index ? g.toNonIndexed() : g)); // 둥근 상자는 인덱스가 없어서 모두 맞춤
    const geo = mergeGeometries(flat, false);
    parts.forEach((g) => g.dispose());
    flat.forEach((g) => g.dispose());
    const inst = new THREE.InstancedMesh(geo, mat, pewCount);
    let n = 0;
    for (let row = 0; row < PEW.rows; row++) {
      PEW.xs.forEach((xRow) => { pewM.makeTranslation(xRow, 0, pewZ(row)); inst.setMatrixAt(n++, pewM); });
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.frustumCulled = false;
    group.add(inst);
  });

  // ───────── 방석 (의자마다 4개, 눌러서 앉기) ─────────
  const cushionMesh = new THREE.InstancedMesh(
    new RoundedBoxGeometry(1.1, 0.06, plankD - 0.04, 2, 0.028),
    new THREE.MeshStandardMaterial({ color: 0x8b1e2b, roughness: 0.8 }),
    SEATS.length
  );
  const cm = new THREE.Matrix4();
  SEATS.forEach((s, i) => { cm.makeTranslation(s.x, SEAT_TOP - 0.03, s.z - SEAT_HIP_Z + plankZ); cushionMesh.setMatrixAt(i, cm); });
  cushionMesh.instanceMatrix.needsUpdate = true;
  group.add(cushionMesh);

  // ───────── 뒷벽 + 큰 문 + 장미창 + 무늬 ─────────
  const ornTex = createOrnamentTexture();
  const ornMat = new THREE.MeshStandardMaterial({ map: ornTex, roughness: 0.85 });
  const backZ = apseCenterZ + naveLength + 0.5;
  const innerZ = backZ - 0.5 - 0.02;

  const backWall = new THREE.Mesh(new THREE.BoxGeometry(W + 2, 37, 1.0), wallMat);
  backWall.position.set(0, 18.5, backZ);
  group.add(backWall);

  // 무늬 판: 뒷벽 아랫부분(문 주변) 전체, 옆벽 아랫부분(징두리)
  const addOrn = (w, h, repeatU, repeatV, setup) => {
    const m = ornMat.clone();
    m.map = ornTex.clone();
    m.map.needsUpdate = true;
    m.map.repeat.set(repeatU, repeatV);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
    setup(mesh);
    group.add(mesh);
  };
  addOrn(W, 16, W / 2.4, 16 / 2.4, (m) => { m.position.set(0, 8, innerZ); m.rotation.y = Math.PI; });
  [-1, 1].forEach((side) => {
    addOrn(naveLength, 3.0, naveLength / 2.4, 3.0 / 2.4, (m) => {
      m.position.set(side * (W / 2 - 0.03), 1.5, apseCenterZ + naveLength / 2);
      m.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
    });
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.14, naveLength), goldMat);
    rail.position.set(side * (W / 2 - 0.06), 3.06, apseCenterZ + naveLength / 2);
    group.add(rail);
  });
  const backRail = new THREE.Mesh(new THREE.BoxGeometry(W, 0.14, 0.1), goldMat);
  backRail.position.set(0, 16.05, innerZ - 0.04);
  group.add(backRail);

  // 큰 문 (안쪽에서 보면 -z 방향을 향하도록 π 회전)
  // 성가대석 보(바닥에서 7.4m) 아래에 문 전체가 들어오도록 높이를 맞춤 (문틀 윗면 약 7.0m)
  const dw = 4.6;
  const dh = 6.4;
  const door = new THREE.Group();
  door.position.set(0, 0, innerZ - 0.04);
  door.rotation.y = Math.PI;
  group.add(door);
  // 네모난 문: 돌 문틀(좌우 기둥 + 위 가로대) + 두 짝 나무문
  const frameT = 0.5;
  const doorFrameL = new THREE.Mesh(new THREE.BoxGeometry(frameT, dh + frameT, 0.16), archStoneMat);
  doorFrameL.position.set(-(dw + frameT) / 2, (dh + frameT) / 2, 0);
  door.add(doorFrameL);
  const doorFrameR = doorFrameL.clone();
  doorFrameR.position.x = (dw + frameT) / 2;
  door.add(doorFrameR);
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(dw + frameT * 2, frameT, 0.2), archStoneMat);
  lintel.position.set(0, dh + frameT / 2, 0.02);
  door.add(lintel);
  const lintelTrim = new THREE.Mesh(new THREE.BoxGeometry(dw + frameT * 2 + 0.1, 0.1, 0.24), goldMat);
  lintelTrim.position.set(0, dh + frameT + 0.02, 0.02);
  door.add(lintelTrim);
  const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(dw, dh, 0.1), darkWoodMat);
  doorPanel.position.set(0, dh / 2, 0.04);
  door.add(doorPanel);
  const seam = new THREE.Mesh(new THREE.BoxGeometry(0.08, dh, 0.06), woodMat);
  seam.position.set(0, dh / 2, 0.09);
  door.add(seam);
  [-1.7, -1.1, -0.55, 0.55, 1.1, 1.7].forEach((gx) => {
    const groove = new THREE.Mesh(new THREE.BoxGeometry(0.03, dh - 0.4, 0.03), woodMat);
    groove.position.set(gx, dh / 2, 0.08);
    door.add(groove);
  });
  [1.1, 3.2, 5.3].forEach((by) => {
    const band = new THREE.Mesh(new THREE.BoxGeometry(dw - 0.3, 0.16, 0.06), goldMat);
    band.position.set(0, by, 0.1);
    door.add(band);
  });
  [-0.5, 0.5].forEach((hx) => {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.04, 10, 22), goldMat);
    ring.position.set(hx, 3.0, 0.14);
    door.add(ring);
  });

  // 장미창
  const rose = new THREE.Mesh(new THREE.CircleGeometry(2.9, 48), new THREE.MeshBasicMaterial({ map: createRoseWindowTexture() }));
  rose.position.set(0, 22.5, innerZ - 0.05);
  rose.rotation.y = Math.PI;
  group.add(rose);
  const roseRing = new THREE.Mesh(new THREE.TorusGeometry(2.9, 0.14, 10, 40), goldMat);
  roseRing.position.set(0, 22.5, innerZ - 0.08);
  group.add(roseRing);

  // ───────── 성가대석 (뒤쪽 2층, 문 위) ─────────
  const loftY = 8.4;
  const loftZ0 = 22.0;
  const loftZ1 = 32.0;
  const loftW = W - 0.2;
  const slab = new THREE.Mesh(new THREE.BoxGeometry(loftW, 0.5, loftZ1 - loftZ0), darkWoodMat);
  slab.position.set(0, loftY, (loftZ0 + loftZ1) / 2);
  group.add(slab);
  const beam = new THREE.Mesh(new THREE.BoxGeometry(loftW, 0.8, 0.6), archStoneMat);
  beam.position.set(0, loftY - 0.6, loftZ0 + 0.1);
  group.add(beam);
  [-12.4, 12.4].forEach((cx) => {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, loftY, 16), archStoneMat);
    col.position.set(cx, loftY / 2, 22.4);
    group.add(col);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.5, 0.3, 16), goldMat);
    cap.position.set(cx, loftY - 0.15, 22.4);
    group.add(cap);
  });
  const topRail = new THREE.Mesh(new THREE.BoxGeometry(loftW, 0.14, 0.22), goldMat);
  topRail.position.set(0, loftY + 0.25 + 1.1, loftZ0 + 0.2);
  group.add(topRail);
  const balusters = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 1.05, 0.1), woodMat, 66);
  for (let i = 0; i < 66; i++) {
    cm.makeTranslation(-loftW / 2 + 0.2 + i * ((loftW - 0.4) / 65), loftY + 0.25 + 0.55, loftZ0 + 0.2);
    balusters.setMatrixAt(i, cm);
  }
  group.add(balusters);

  // 파이프 오르간: 뒷벽 앞에 세 묶음
  const organCase = new THREE.Mesh(new THREE.BoxGeometry(22, 1.8, 1.2), darkWoodMat);
  organCase.position.set(0, loftY + 0.25 + 0.9, 31.2);
  group.add(organCase);
  const pipeMat = new THREE.MeshStandardMaterial({ color: 0xd9c98e, metalness: 0.85, roughness: 0.3 });
  const pipeX = [];
  for (let i = 0; i < 9; i++) pipeX.push(-9.6 + i * 0.5); // 왼쪽 묶음
  for (let i = 0; i < 11; i++) pipeX.push(-2.75 + i * 0.55); // 가운데 묶음(가장 큼)
  for (let i = 0; i < 9; i++) pipeX.push(5.6 + i * 0.5); // 오른쪽 묶음
  pipeX.forEach((px, i) => {
    const mid = i >= 9 && i < 20;
    const k = mid ? (i - 9) / 10 : i < 9 ? i / 8 : (i - 20) / 8;
    const h = mid ? 4.2 + Math.sin(k * Math.PI) * 3.0 : 3.0 + Math.sin(k * Math.PI) * 2.0;
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, h, 12), pipeMat);
    pipe.position.set(px, loftY + 0.25 + 1.8 + h / 2, 31.55);
    group.add(pipe);
  });
  // 성가대 의자 두 줄
  [25.6, 27.6].forEach((bz) => {
    const bench = new THREE.Mesh(new THREE.BoxGeometry(14, 0.12, 0.55), woodMat);
    bench.position.set(0, loftY + 0.25 + 0.5, bz);
    group.add(bench);
    const bback = new THREE.Mesh(new THREE.BoxGeometry(14, 0.6, 0.1), darkWoodMat);
    bback.position.set(0, loftY + 0.25 + 0.9, bz + 0.3);
    group.add(bback);
    [-6.5, 0, 6.5].forEach((lx) => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.5, 0.5), darkWoodMat);
      leg.position.set(lx, loftY + 0.25 + 0.25, bz);
      group.add(leg);
    });
  });

  const keepAnim = new Set();
  flames.forEach((f) => f.traverse((o) => keepAnim.add(o))); // 불꽃(속 불꽃·번짐 포함)은 합치지 않고 그대로 둠
  mergeStatic(group, keepAnim);

  return { group, flames, cushions: { mesh: cushionMesh, seats: SEATS } };
}
