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
// SEAT_TOP: 방석 윗면 높이. 앉으면 허벅지가 방석에 얹히고 종아리는 아래로 내려와 발이 바닥에 살짝 안 닿음 (pose.js 가 같은 값을 씀)
export const SEAT_TOP = 0.26;
export const PEW = { rows: 10, z0: 24, dz: 4.4, xs: [-6.3, 6.3], halfW: 2.9 };
export const SEAT_DX = [-2.1, -0.7, 0.7, 2.1];
export const pewZ = (row) => PEW.z0 - row * PEW.dz;
export const seatRow = (id) => Math.floor(id / (PEW.xs.length * SEAT_DX.length));

// 좌석: (x,z)=방석 위치, (ax,az)=의자 앞 통로의 접근 지점. 앉으면 제단(-z) 쪽을 봄
export const SEATS = [];
for (let row = 0; row < PEW.rows; row++) {
  PEW.xs.forEach((xr) => {
    SEAT_DX.forEach((dx) => {
      SEATS.push({ id: SEATS.length, x: xr + dx, z: pewZ(row) + 0.15, ax: xr + dx, az: pewZ(row) - 1.3 });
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
  { x0: -2.65, x1: 2.65, z0: ALTAR_Z - 0.65, z1: ALTAR_Z + 1.65 }, // 제단 본체
];
for (let row = 0; row < PEW.rows; row++) {
  PEW.xs.forEach((xr) => {
    RECTS.push({ x0: xr - PEW.halfW, x1: xr + PEW.halfW, z0: pewZ(row) - 0.4, z1: pewZ(row) + 0.66 });
  });
}
const CIRCLES = [
  { x: -2.8, z: ALTAR_Z + 0.2, r: 0.4 }, { x: 2.8, z: ALTAR_Z + 0.2, r: 0.4 },     // 제단 큰 촛대
  { x: -1.75, z: ALTAR_Z + 0.85, r: 0.3 }, { x: 1.75, z: ALTAR_Z + 0.85, r: 0.3 },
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
