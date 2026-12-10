// 포즈 공용 모듈.
// parts: { upper, headGroup, leftArmPivot, rightArmPivot, leftElbow, rightElbow, leftLegPivot, rightLegPivot, leftKnee, rightKnee, robe, eyes, eyeShines }
//  - upper: 허리에서 숙이는 상체 그룹 (몸통·머리·팔)
//  - robe: 허리 아래 치마자락(수도복). 앉거나 무릎 꿇으면 짧아짐
//  - eyes: 눈 메시 배열 (userData.openY 가 뜬 상태의 세로 크기)
//  - leftKnee/rightKnee: 무릎 관절. 앉으면 종아리가 아래로, 무릎 꿇으면 종아리가 뒤로 눕도록 굽힘
import { STATE } from './shared/protocol.js';
import { SEAT_TOP, HIP_Y, LEG_Y } from './world.js';

export const WALK_RATE = 8.0; // 걸음 주기(rad/s). 이동 속도 4.6 에 맞춘 값

// 손 모아 잡은 기본 자세(피규어처럼 몸 앞에서 두 손을 맞잡음). 아바타 팔 길이(위팔 .21, 아래팔 .21)로 계산한 값
export const FOLD = { shoulderX: -0.303, shoulderZ: 0.048, elbowX: -0.655, elbowZ: 0.858 }; // 팔꿈치는 살짝 벌리고, 두 손은 배 앞 한 점(가운데)에 완전히 포개짐
// 기도 자세(최종 모습): 팔꿈치를 굽혀 두 손이 턱 아래·가슴 앞에서 맞닿고 고개를 숙임
const PRAY = { shoulderX: -0.9, shoulderZ: 0.095, elbowX: -1.474, elbowZ: 0.816, waist: 0, head: 0.5 }; // 팔꿈치는 몸에서 떨어져 있고 두 손이 가운데서 포개짐

// 앉기: 허벅지는 앞으로 수평(엉덩이 관절 -1.5), 무릎을 굽혀 종아리는 아래로(무릎 +1.45).
// 엉덩이 관절(서 있을 때 바닥 위 LEG_Y)이 방석 윗면보다 허벅지 반지름(0.06)만큼 위에 오도록 몸을 내림.
const SIT_HIP = -1.5;
const SIT_KNEE = 1.45;
const SIT_DY = SEAT_TOP + 0.06 - LEG_Y;
// 앉았을 때 치마: 밑단이 방석 윗면 바로 아래에 오도록 짧게, 앞뒤로는 좁게(등받이를 뚫지 않게)
const SIT_SKIRT = (HIP_Y + SIT_DY - (SEAT_TOP - 0.02)) / (HIP_Y - 0.07);
const SIT_SKIRT_Z = 0.7;

// 무릎 꿇기: 허벅지는 곧게 아래로(엉덩이 관절 0), 무릎을 굽혀 종아리는 바닥에 뒤로 눕힘(무릎 +1.55).
// 무릎(바닥 위 0.06)이 바닥에 닿도록 몸을 내림: 무릎 높이 = LEG_Y + dy - 허벅지길이 = HIP_Y / 2 + dy
const KNEEL_KNEE = 1.55;
const KNEEL_DY = 0.06 - HIP_Y / 2;
const KNEEL_SKIRT = (HIP_Y + KNEEL_DY - 0.04) / (HIP_Y - 0.07);

export const createPoseState = () => ({ sit: 0, kneel: 0, pray: 0, greet: 0, bow: 0, closed: 0, fold: 1, t: 0 });
export const resetPose = (ps) => {
  ps.sit = 0; ps.kneel = 0; ps.pray = 0; ps.greet = 0; ps.bow = 0; ps.closed = 0;
};

const ease = (cur, target, dt) => cur + (target - cur) * Math.min(1, dt * 10);

function setEyes(parts, c) {
  if (!parts.eyes) return;
  const f = 1 - 0.88 * c;
  for (const e of parts.eyes) e.scale.y = e.userData.openY * f;
  if (parts.eyeShines) for (const s of parts.eyeShines) s.visible = c < 0.5;
}

// 정지 상태에서 호출. 반환값은 몸 전체의 높이 보정(y).
export function updatePose(parts, ps, st, dt) {
  ps.t += dt;
  const k = Math.min(1, dt * 8);
  const to = (key, on) => { ps[key] += ((on ? 1 : 0) - ps[key]) * k; };
  const praying = st === STATE.PRAY || st === STATE.KNEEL_PRAY; // 서서 / 무릎 꿇고 기도
  to('sit', st === STATE.SIT);
  to('kneel', st === STATE.KNEEL || st === STATE.KNEEL_PRAY);
  to('pray', praying);
  to('greet', st === STATE.GREET);
  to('bow', st === STATE.BOW);
  to('closed', praying);
  to('fold', st === STATE.IDLE || st === STATE.SIT || st === STATE.KNEEL || st === STATE.BOW);

  const f = ps.fold;
  const hands = ps.pray;
  const legs = ps.sit * SIT_HIP;
  const knee = ps.sit * SIT_KNEE + ps.kneel * KNEEL_KNEE;
  const armsX = f * FOLD.shoulderX + hands * PRAY.shoulderX;
  const waist = ps.bow * 0.95 + ps.pray * PRAY.waist;
  const head = ps.pray * PRAY.head + ps.bow * 0.12 + ps.kneel * 0.15;
  const inZ = f * FOLD.shoulderZ + hands * PRAY.shoulderZ; // 팔을 몸 안쪽으로 모으는 정도
  const elZ = f * FOLD.elbowZ + hands * PRAY.elbowZ;
  const elX = f * FOLD.elbowX + hands * PRAY.elbowX;
  // 안녕(GREET): 아바타 기준 오른손(x<0 쪽 팔)을 들어 흔들고, 몸통은 반대쪽으로 살짝 기울임
  const wave = Math.sin(ps.t * 11) * 0.35 * ps.greet;

  parts.leftLegPivot.rotation.x = ease(parts.leftLegPivot.rotation.x, legs, dt);
  parts.rightLegPivot.rotation.x = ease(parts.rightLegPivot.rotation.x, legs, dt);
  if (parts.leftKnee) {
    parts.leftKnee.rotation.x = ease(parts.leftKnee.rotation.x, knee, dt);
    parts.rightKnee.rotation.x = ease(parts.rightKnee.rotation.x, knee, dt);
  }
  parts.leftArmPivot.rotation.x = ease(parts.leftArmPivot.rotation.x, armsX + ps.greet * 0.3, dt);
  parts.rightArmPivot.rotation.x = ease(parts.rightArmPivot.rotation.x, armsX, dt);
  parts.leftArmPivot.rotation.z = ease(parts.leftArmPivot.rotation.z, inZ - ps.greet * 2.3 + wave, dt);
  parts.rightArmPivot.rotation.z = ease(parts.rightArmPivot.rotation.z, -inZ, dt);
  parts.leftArmPivot.position.z = ease(parts.leftArmPivot.position.z, 0, dt);
  parts.rightArmPivot.position.z = ease(parts.rightArmPivot.position.z, 0, dt);
  if (parts.leftElbow) {
    parts.leftElbow.rotation.x = ease(parts.leftElbow.rotation.x, elX, dt);
    parts.rightElbow.rotation.x = ease(parts.rightElbow.rotation.x, elX, dt);
    parts.leftElbow.rotation.z = ease(parts.leftElbow.rotation.z, elZ, dt);
    parts.rightElbow.rotation.z = ease(parts.rightElbow.rotation.z, -elZ, dt);
  }
  parts.headGroup.rotation.x = ease(parts.headGroup.rotation.x, head, dt);
  parts.upper.rotation.x = ease(parts.upper.rotation.x, waist, dt);
  parts.upper.rotation.z = ease(parts.upper.rotation.z, -0.13 * ps.greet, dt);
  if (parts.robe) { // 치마자락: 앉으면 방석 높이까지, 무릎 꿇으면 바닥까지 짧아짐
    const target = 1 - (1 - SIT_SKIRT) * ps.sit - (1 - KNEEL_SKIRT) * ps.kneel;
    parts.robe.scale.y = ease(parts.robe.scale.y, target, dt);
    parts.robe.scale.z = ease(parts.robe.scale.z, 1 - (1 - SIT_SKIRT_Z) * ps.sit, dt);
    parts.robe.rotation.x = ease(parts.robe.rotation.x, 0, dt);
  }
  setEyes(parts, ps.closed);

  return ps.sit * SIT_DY + ps.kneel * KNEEL_DY; // 앉으면 엉덩이가 방석 위에, 무릎 꿇으면 무릎이 바닥에 닿는 높이
}

// 걷는 중 호출. 반환값은 몸 높이 보정(y, 0 이하). 다리를 벌릴수록 엉덩이가 낮아지므로 그만큼 내림.
const WALK_DROP = 0.1;
export function applyWalk(parts, cycle) {
  const swing = Math.sin(cycle) * 0.72;
  parts.leftLegPivot.rotation.x = swing;
  parts.rightLegPivot.rotation.x = -swing;
  if (parts.leftKnee) { // 뒤로 젖혀지는 다리는 무릎을 살짝 굽힘
    parts.leftKnee.rotation.x = Math.max(0, swing) * 0.9;
    parts.rightKnee.rotation.x = Math.max(0, -swing) * 0.9;
  }
  parts.leftArmPivot.rotation.x = -swing * 0.85;
  parts.rightArmPivot.rotation.x = swing * 0.85;
  parts.leftArmPivot.rotation.z *= 0.7;
  parts.rightArmPivot.rotation.z *= 0.7;
  parts.leftArmPivot.position.z *= 0.7;
  parts.rightArmPivot.position.z *= 0.7;
  if (parts.leftElbow) {
    parts.leftElbow.rotation.x *= 0.7; parts.rightElbow.rotation.x *= 0.7;
    parts.leftElbow.rotation.z *= 0.7; parts.rightElbow.rotation.z *= 0.7;
  }
  parts.headGroup.rotation.x *= 0.7;
  parts.upper.rotation.x *= 0.7;
  parts.upper.rotation.z *= 0.7;
  if (parts.robe) { // 걸을 때 치마자락이 살짝 출렁
    parts.robe.scale.y += (1 - parts.robe.scale.y) * 0.3;
    parts.robe.scale.z += (1 - parts.robe.scale.z) * 0.3;
    parts.robe.rotation.x = Math.sin(cycle) * 0.04;
  }
  setEyes(parts, 0);
  return -(1 - Math.cos(swing)) * WALK_DROP;
}
