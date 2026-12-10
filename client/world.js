// 성당 안의 '단단한 것'과 높이 정의. cathedral.js(모델), candles.js, app.js(이동), remotePlayers.js 가 함께 씁니다.
// 모델 위치를 바꾸면 여기 값도 같이 맞춰 주세요.

export const ALTAR_Z = -27.5;

// ── 단상: 반원(apse) 바닥이 신자석보다 0.4 높은 '첫 단상', 그 위에 계단 2단 ──
const APSE_Z = -24;
const APSE_R = 14;
const APSE_H = 0.4;
const STEPS = [
  { x0: -5.0, x1: 5.0, z0: ALTAR_Z - 2.8, z1: ALTAR_Z + 2.8, h: 0.7 },
  { x0: -3.9, x1: 3.9, z0: ALTAR_Z - 0.3 - 2.0, z1: ALTAR_Z - 0.3 + 2.0, h: 1.05 },
];
export function groundY(x, z) {
  let h = 0;
  if (z < APSE_Z && x * x + (z - APSE_Z) * (z - APSE_Z) <= APSE_R * APSE_R) h = APSE_H;
  for (const s of STEPS) if (x >= s.x0 && x <= s.x1 && z >= s.z0 && z <= s.z1) h = s.h;
  return h;
}

// ── 의자(장궤틀 포함 신자석): 한 줄에 방석 4개. 아바타(키 약 1.5)에 맞춘 낮은 의자 ──
// ── 아바타 몸 비율: (머리 꼭대기 ~ 허리) : (허리 ~ 발바닥) = 5 : 5. 키(머리 꼭대기)는 약 1.52, 어깨 1.02 (figure.js / pose.js 가 같은 값을 씀)
export const HIP_Y = 0.76; // 허리 = 치마가 시작되는 높이 = 키의 절반
export const LEG_Y = HIP_Y - 0.1; // 다리 관절(엉덩이) 높이: 허리보다 조금 아래
export const KNEE_Y = HIP_Y / 2; // 무릎 높이 → 허리~무릎 = 무릎~발바닥 (둘 다 0.38)
export const THIGH_LEN = LEG_Y - KNEE_Y; // 다리 관절 ~ 무릎 (0.28)
export const SHIN_LEN = KNEE_Y; // 무릎 ~ 발바닥 (0.38)
// SEAT_TOP: 방석 윗면 높이. 앉으면 허벅지가 방석에 얹히고 종아리는 아래로 내려와 발바닥이 바닥에서 약 7cm 뜸
export const SEAT_TOP = SHIN_LEN + 0.01;
// 앉는 자리(의자 줄 중심 z=0 기준): 엉덩이(몸 중심)가 앉는 곳, 앉는 판의 앞 끝(무릎 뒤에 닿음), 등받이 앞면(등에서 살짝 떨어짐)
export const SEAT_HIP_Z = 0.15;
export const SEAT_FRONT_Z = SEAT_HIP_Z - THIGH_LEN + 0.06;
export const SEAT_BACK_Z = SEAT_HIP_Z + 0.16;
export const PEW = { rows: 10, z0: 24, dz: 4.4, xs: [-6.3, 6.3], halfW: 2.9 };
export const SEAT_DX = [-2.1, -0.7, 0.7, 2.1];
export const pewZ = (row) => PEW.z0 - row * PEW.dz;
export const seatRow = (id) => Math.floor(id / (PEW.xs.length * SEAT_DX.length));

// 좌석: (x,z)=방석 위치, (ax,az)=의자 앞 통로의 접근 지점. 앉으면 제단(-z) 쪽을 봄
export const SEATS = [];
for (let row = 0; row < PEW.rows; row++) {
  PEW.xs.forEach((xr) => {
    SEAT_DX.forEach((dx) => {
      SEATS.push({ id: SEATS.length, x: xr + dx, z: pewZ(row) + SEAT_HIP_Z, ax: xr + dx, az: pewZ(row) - 1.3 });
    });
  });
}

// ── 촛대 40개: 첫 단상 위, 둥근 벽을 따라 반원으로 2줄(줄마다 20개). 뒷줄이 벽에 가깝고 조금 더 높음 ──
export const SLOTS = 40;
const CANDLE_ROWS = [{ r: 10.2, y: APSE_H }, { r: 11.5, y: APSE_H + 0.25 }];
export function candlePos(i) {
  const row = i & 1; // 0 = 앞줄, 1 = 뒷줄
  const k = i >> 1;
  const phi = Math.PI * (1.1 + 0.8 * (k / 19));
  const { r, y } = CANDLE_ROWS[row];
  return { x: r * Math.cos(phi), y, z: APSE_Z + r * Math.sin(phi), row };
}

// ── 충돌체 ──
const RECTS = [
  { x0: -1.8, x1: 1.8, z0: ALTAR_Z - 0.25, z1: ALTAR_Z + 1.25 }, // 제단 본체 (아바타 키에 맞춰 줄임)
];
for (let row = 0; row < PEW.rows; row++) {
  PEW.xs.forEach((xr) => {
    RECTS.push({ x0: xr - PEW.halfW, x1: xr + PEW.halfW, z0: pewZ(row) - 0.4, z1: pewZ(row) + 0.7 });
  });
}
const CIRCLES = [
  { x: -2.4, z: ALTAR_Z + 0.2, r: 0.3 }, { x: 2.4, z: ALTAR_Z + 0.2, r: 0.3 },     // 제단 옆 촛대 (제단 위의 작은 초는 충돌 없음)
  { x: -12.4, z: 22.4, r: 0.55 }, { x: 12.4, z: 22.4, r: 0.55 },                     // 성가대석 기둥
];
for (let i = 0; i < SLOTS; i++) { const p = candlePos(i); CIRCLES.push({ x: p.x, z: p.z, r: 0.22 }); }

// pos({x,z})를 장애물 밖으로 밀어냄(벽을 따라 미끄러짐). r = 아바타 반지름
export function collide(pos, r = 0.3) {
  for (let it = 0; it < 3; it++) {
    for (const q of RECTS) {
      const cx = Math.min(q.x1, Math.max(q.x0, pos.x));
      const cz = Math.min(q.z1, Math.max(q.z0, pos.z));
      const dx = pos.x - cx;
      const dz = pos.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (d2 > 1e-8) {
        const d = Math.sqrt(d2);
        const k = (r - d) / d;
        pos.x += dx * k;
        pos.z += dz * k;
      } else { // 중심이 상자 안: 가장 가까운 면으로 빼냄
        const m = [pos.x - q.x0, q.x1 - pos.x, pos.z - q.z0, q.z1 - pos.z];
        const i = m.indexOf(Math.min(...m));
        if (i === 0) pos.x = q.x0 - r; else if (i === 1) pos.x = q.x1 + r;
        else if (i === 2) pos.z = q.z0 - r; else pos.z = q.z1 + r;
      }
    }
    for (const c of CIRCLES) {
      const dx = pos.x - c.x;
      const dz = pos.z - c.z;
      const d = Math.hypot(dx, dz);
      const m = r + c.r;
      if (d >= m) continue;
      if (d < 1e-6) pos.x += m;
      else { pos.x = c.x + (dx / d) * m; pos.z = c.z + (dz / d) * m; }
    }
  }
}
