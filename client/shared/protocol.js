// 서버·클라이언트 공용 모듈. 의존성 없음 (브라우저/Node 모두에서 import 가능).
// 위치 데이터는 JSON 대신 이진 포맷을 써서 대역폭(Render 무료 5GB/월)을 아낍니다.

// cathedral.js 의 CATHEDRAL_BOUNDS 와 같은 값이어야 합니다 (app.js 에서 불일치 시 경고).
// 신자석(직사각형) + 제단 쪽 반원(apse). BOUNDS 는 둘을 합친 바깥 상자, 실제 이동 가능 범위는 clampToWorld 로 계산.
// cathedral.js 의 CATHEDRAL_BOUNDS 와 같은 값이어야 합니다 (app.js 에서 불일치 시 경고).
export const APSE = { cx: 0, cz: -24, r: 12.6 };
export const BOUNDS = { minX: -12.2, maxX: 12.2, minZ: APSE.cz - APSE.r, maxZ: 29 };
export function clampToWorld(v) { // v: { x, z } 를 직접 고쳐서 돌려줌
  v.x = Math.min(BOUNDS.maxX, Math.max(BOUNDS.minX, v.x));
  v.z = Math.min(BOUNDS.maxZ, Math.max(BOUNDS.minZ, v.z));
  if (v.z < APSE.cz) {
    const dx = v.x - APSE.cx;
    const dz = v.z - APSE.cz;
    const d = Math.hypot(dx, dz);
    if (d > APSE.r) { v.x = APSE.cx + (dx / d) * APSE.r; v.z = APSE.cz + (dz / d) * APSE.r; }
  }
  return v;
}
export const MAX_SPEED = 4.6;

// GREET(인사)·BOW(감사)는 보내는 쪽이 잠깐 유지했다가 IDLE 로 돌아옵니다. PRAY 는 움직일 때까지 유지.
// SIT_PRAY: 의자에 앉은 채로 하는 기도 (앉은 상태이므로 걷기 전까지 유지)
export const STATE = { IDLE: 0, WALK: 1, SIT: 2, KNEEL: 3, PRAY: 4, GREET: 5, BOW: 6, SIT_PRAY: 7 };

// 아바타 모습(look): 작은 정수 배열. 각 칸이 가질 수 있는 값의 개수. 뜻은 client/looks.js 에서 붙임.
//  [스카프색, 머리색, 머리모양, 모자, 안경, 옷색, 하의, 가방]
export const LOOK_SIZES = [6, 4, 6, 4, 3, 6, 3, 2];

// 처음 입장할 때 무작위로 붙는 이름 (본인이 이름표를 눌러 바꿀 수 있음, 최대 10자)
export const DEFAULT_NAMES = [
  '조용한 신자', '신실한 신자', '신자', '평온한 신자', '따뜻한 신자',
  '겸손한 신자', '감사하는 신자', '기도하는 신자', '고요한 순례자', '길 위의 순례자',
];
// SNAP: 옛 형식(8바이트/명). SNAP2: 위치마다 '서버가 받은 지 몇 ms 됐는지(age)'와 서버 시각을 함께 보내서, 받는 쪽이 도착이 몰려도 정확한 간격으로 부드럽게 이어 그릴 수 있음
export const OP = { MOVE: 1, SNAP: 2, SNAP2: 3 };

const Q = 100; // 좌표 0.01 단위 (Int16)
const TAU = Math.PI * 2;

export const angleToByte = (a) => Math.round((((a % TAU) + TAU) % TAU) / TAU * 256) & 255;
export const byteToAngle = (b) => (b / 256) * TAU;

// 클라이언트 → 서버: 7바이트
export function encodeMove(x, z, ry, st) {
  const b = new ArrayBuffer(7);
  const v = new DataView(b);
  v.setUint8(0, OP.MOVE);
  v.setInt16(1, Math.round(x * Q));
  v.setInt16(3, Math.round(z * Q));
  v.setUint8(5, angleToByte(ry));
  v.setUint8(6, st);
  return b;
}

export function decodeMove(v) {
  return {
    x: v.getInt16(1) / Q,
    z: v.getInt16(3) / Q,
    ry: byteToAngle(v.getUint8(5)),
    st: v.getUint8(6),
  };
}

// 서버 → 클라이언트 (SNAP2): 헤더 5바이트 + 갱신 9바이트/명(id, x, z, 각도, 상태, age) + 숨김 2바이트/명 + 서버 시각 2바이트(ms, 65536 에서 한 바퀴)
// age: 그 위치를 서버가 받은 뒤 이 패킷을 보내기까지 걸린 ms (0~255). updates 항목에 lastMoveAt(ms)이 있으면 계산해 넣음
export function encodeSnapshot(updates, hides, now = Date.now()) {
  const b = new ArrayBuffer(5 + updates.length * 9 + hides.length * 2 + 2);
  const v = new DataView(b);
  v.setUint8(0, OP.SNAP2);
  v.setUint16(1, updates.length);
  v.setUint16(3, hides.length);
  let o = 5;
  for (const u of updates) {
    v.setUint16(o, u.id);
    v.setInt16(o + 2, Math.round(u.x * Q));
    v.setInt16(o + 4, Math.round(u.z * Q));
    v.setUint8(o + 6, angleToByte(u.ry));
    v.setUint8(o + 7, u.st);
    v.setUint8(o + 8, u.lastMoveAt ? Math.min(255, Math.max(0, now - u.lastMoveAt)) : 0);
    o += 9;
  }
  for (const id of hides) {
    v.setUint16(o, id);
    o += 2;
  }
  v.setUint16(o, now & 0xffff);
  return b;
}

// 옛 형식(SNAP)과 새 형식(SNAP2) 모두 읽음. 옛 형식이면 age=0, ts=null
export function decodeSnapshot(buf) {
  const v = new DataView(buf);
  const op = v.getUint8(0);
  if (op !== OP.SNAP && op !== OP.SNAP2) return { updates: [], hides: [], ts: null };
  const w = op === OP.SNAP2 ? 9 : 8;
  const nu = v.getUint16(1);
  const nh = v.getUint16(3);
  const updates = [];
  const hides = [];
  let o = 5;
  for (let i = 0; i < nu; i++) {
    updates.push({
      id: v.getUint16(o),
      x: v.getInt16(o + 2) / Q,
      z: v.getInt16(o + 4) / Q,
      ry: byteToAngle(v.getUint8(o + 6)),
      st: v.getUint8(o + 7),
      age: op === OP.SNAP2 ? v.getUint8(o + 8) : 0,
    });
    o += w;
  }
  for (let i = 0; i < nh; i++) {
    hides.push(v.getUint16(o));
    o += 2;
  }
  const ts = op === OP.SNAP2 && o + 2 <= buf.byteLength ? v.getUint16(o) : null;
  return { updates, hides, ts };
}
