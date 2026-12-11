import { HIP_Y, LEG_Y, THIGH_LEN, SEAT_HIP_Z, SEAT_FRONT_Z, SEAT_BACK_Z } from './world.js';

// 치마(수도복 자락)가 다리를 따라 움직이게 하는 장치.
// 치마를 '다리(허벅지 → 무릎 → 종아리)를 따라 감기는 천'으로 보고, 매 프레임 꼭짓점을 다시 계산합니다.
//  · 서 있을 때: 다리가 곧으니 치마 모양이 그대로
//  · 걸을 때: 왼쪽 천은 왼다리를, 오른쪽 천은 오른다리를 따라가서 치마가 앞뒤로 같이 벌어짐
//  · 앉을 때: 허벅지를 덮고 무릎 아래로 흘러내림. 방석·등받이 안으로 파고들지 않게 눌러 줌
//  · 무릎 꿇을 때: 치마 끝이 바닥에 펼쳐짐
// 좌표는 치마 그룹(robeG) 기준: 원점 = 허리, y 위쪽, z 앞쪽. 지오메트리는 아바타마다 따로 복제해서 넘겨 주세요.
const PX = 0.075; // 다리 좌우 간격 (figure.js makeLeg 의 x)
const PY = LEG_Y - HIP_Y; // 다리 관절 높이 (허리 기준, 음수)
const TH = THIGH_LEN;
const ZB = SEAT_HIP_Z - SEAT_BACK_Z + 0.02; // 앉았을 때 등받이 앞면 (뒤로 더 못 감)
const ZF = SEAT_HIP_Z - SEAT_FRONT_Z + 0.02; // 앉는 판 앞 끝 (이보다 뒤쪽 천은 방석 위로)
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function side(hip, knee) {
  const t2 = hip + knee;
  return { t1: hip, t2, c1: Math.cos(hip), s1: Math.sin(hip), c2: Math.cos(t2), s2: Math.sin(t2), flat: Math.min(1, Math.max(0, -hip / 1.5)) };
}
// 깊이 d(다리 관절 아래로 내려간 거리), 앞뒤 오프셋 z 인 천 조각이 굽은 다리를 따라가면 어디에 오는가
const out = { y: 0, z: 0, th: 0 };
function mapSide(S, d, z) {
  const d1 = d < TH ? d : TH;
  const d2 = d > TH ? d - TH : 0;
  const cy = PY - d1 * S.c1 - d2 * S.c2;
  const cz = -d1 * S.s1 - d2 * S.s2;
  const th = S.t1 + (S.t2 - S.t1) * sstep(TH - 0.07, TH + 0.07, d); // 무릎 근처에서 천의 방향을 부드럽게 바꿈
  const s = Math.sin(th);
  const c = Math.cos(th);
  // 허벅지가 앞으로 올라가면 앞쪽 천은 납작하게 눌리되, 다리 굵기(허벅지 0.06) + 여유보다 얇아지면 다리·무릎이 천을 뚫고 나옴 → 최소 간격(0.08)을 지킴. (다리 반지름은 figure.js 에서 0.05)
  // 무릎이 굽은 곳(d ≈ TH)은 무릎뼈가 튀어나오므로 천을 조금 더 띄움
  let lz = z;
  if (z > 0) {
    const bend = Math.min(1, Math.abs(S.t2 - S.t1) / 1.4);
    const kd = (d - TH) / 0.09;
    lz = Math.max(z * (1 - 0.55 * S.flat), Math.min(z, 0.08 * S.flat)) + 0.02 * bend * Math.exp(-kd * kd);
  }
  out.y = cy - lz * s;
  out.z = cz + lz * c;
  out.th = th;
}

export function createSkirtRig(geos) {
  const items = geos.map((g) => {
    const pos = g.attributes.position;
    const nor = g.attributes.normal || null;
    const n = pos.count;
    const base = new Float32Array(pos.array);
    const baseN = nor ? new Float32Array(nor.array) : null;
    const w = new Float32Array(n); // 다리를 따라가는 정도: 다리 관절 6cm 위에서 시작해 2cm 아래에서 완전히 따라감 (천이 서서히 따라가면 중간 천이 허벅지를 가로지름)
    const wl = new Float32Array(n); // 왼다리를 따라가는 비율 (왼쪽 천은 1, 오른쪽 천은 0, 가운데는 반반)
    const d = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = base[i * 3];
      const y = base[i * 3 + 1];
      d[i] = PY - y;
      w[i] = sstep(-0.06, 0.02, d[i]);
      wl[i] = 0.5 - 0.5 * Math.max(-1, Math.min(1, x / 0.12));
    }
    return { pos, nor, base, baseN, w, wl, d, n };
  });
  let last = null;
  const oL = { y: 0, z: 0, th: 0 };

  // a: { hipL, hipR, kneeL, kneeR, sit, seatY, kneel, floorY }  (seatY/floorY: 치마 좌표계에서 방석 윗면/바닥 높이)
  function update(a) {
    const key = [a.hipL, a.hipR, a.kneeL, a.kneeR, a.sit, a.seatY, a.kneel, a.floorY];
    if (last && key.every((v, i) => Math.abs(v - last[i]) < 1e-4)) return; // 자세가 그대로면 다시 계산하지 않음
    last = key;
    const L = side(a.hipL, a.kneeL);
    const R = side(a.hipR, a.kneeR);
    for (const it of items) {
      const { pos, nor, base, baseN, w, wl, d, n } = it;
      const P = pos.array;
      const N = nor ? nor.array : null;
      for (let i = 0; i < n; i++) {
        const k = i * 3;
        const y0 = base[k + 1];
        const z0 = base[k + 2];
        let Y = y0;
        let Z = z0;
        let phi = 0;
        if (w[i] > 0) {
          mapSide(L, d[i], z0); oL.y = out.y; oL.z = out.z; oL.th = out.th;
          mapSide(R, d[i], z0);
          const a1 = wl[i];
          const a2 = 1 - a1;
          Y = y0 + w[i] * (a1 * oL.y + a2 * out.y - y0);
          Z = z0 + w[i] * (a1 * oL.z + a2 * out.z - z0);
          phi = w[i] * (a1 * oL.th + a2 * out.th);
        }
        if (a.sit > 0.001) {
          if (Z < ZB) Z += (ZB - Z) * a.sit; // 등받이를 뚫지 않게
          if (Y < a.seatY) Y += (a.seatY - Y) * a.sit * (1 - sstep(ZF, ZF + 0.06, Z)); // 방석 안으로 파고들지 않게
        }
        if (a.kneel > 0.001 && Y < a.floorY) Y += (a.floorY - Y) * a.kneel; // 바닥 밑으로 내려가지 않게
        P[k] = base[k];
        P[k + 1] = Y;
        P[k + 2] = Z;
        if (N) {
          const c = Math.cos(phi);
          const s = Math.sin(phi);
          const ny = baseN[k + 1];
          const nz = baseN[k + 2];
          N[k] = baseN[k];
          N[k + 1] = ny * c - nz * s;
          N[k + 2] = ny * s + nz * c;
        }
      }
      pos.needsUpdate = true;
      if (nor) nor.needsUpdate = true;
    }
  }
  return { update };
}
