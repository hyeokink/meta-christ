// 포즈 공용 모듈.
// parts: { upper, headGroup, leftArmPivot, rightArmPivot, leftElbow, rightElbow, leftLegPivot, rightLegPivot, robe, eyes, eyeShines }
//  - upper: 허리에서 숙이는 상체 그룹 (몸통·머리·팔)
//  - robe: 허리 아래 치마자락(수도복). 앉거나 무릎 꿇으면 짧아짐
//  - eyes: 눈 메시 배열 (userData.openY 가 뜬 상태의 세로 크기)
import { STATE } from './shared/protocol.js';

export const WALK_RATE = 8.0; // 걸음 주기(rad/s). 이동 속도 4.6 에 맞춘 값

// 손 모아 잡은 기본 자세(피규어처럼 몸 앞에서 두 손을 맞잡음). 아바타 팔 길이(위팔 .21, 아래팔 .21)로 계산한 값
export const FOLD = { shoulderX: -0.826, shoulderZ: -0.221, elbowX: -0.225, elbowZ: 1.34 }; // 팔꿈치는 벌리고, 두 손은 몸 가운데(x=0)에서 정확히 겹침 // 팔꿈치는 바깥으로 벌리고 손만 가운데서 만남
// 기도 자세(최종 모습): 팔꿈치를 굽혀 두 손이 턱 아래·가슴 앞에서 맞닿고 고개를 숙임
const PRAY = { shoulderX: -0.671, shoulderZ: 0.095, elbowX: -1.698, elbowZ: 0.691, waist: 0, head: 0.5 }; // 팔꿈치는 몸에서 떨어져 있고 두 손이 가운데서 맞닿음 // 팔꿈치는 몸에서 떨어져 있고 손만 모음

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
  to('sit', st === STATE.SIT);
  to('kneel', st === STATE.KNEEL);
  to('pray', st === STATE.PRAY);
  to('greet', st === STATE.GREET);
  to('bow', st === STATE.BOW);
  to('closed', st === STATE.PRAY);
  to('fold', st === STATE.IDLE || st === STATE.SIT || st === STATE.KNEEL || st === STATE.BOW);

  const f = ps.fold;
  const hands = ps.pray;
  const legs = ps.sit * -1.4 + ps.kneel * 1.2;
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
    const target = 1 - 0.71 * ps.sit - 0.44 * ps.kneel;
    parts.robe.scale.y = ease(parts.robe.scale.y, target, dt);
    parts.robe.rotation.x = ease(parts.robe.rotation.x, 0, dt);
  }
  setEyes(parts, ps.closed);

  return ps.sit * 0.22 + ps.kneel * -0.26; // 앉으면 방석 위로 올라감
}

// 걷는 중 호출. 반환값은 몸 높이 보정(y, 0 이하). 다리를 벌릴수록 엉덩이가 낮아지므로 그만큼 내림.
const WALK_DROP = 0.08;
export function applyWalk(parts, cycle) {
  const swing = Math.sin(cycle) * 0.72;
  parts.leftLegPivot.rotation.x = swing;
  parts.rightLegPivot.rotation.x = -swing;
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
    parts.robe.rotation.x = Math.sin(cycle) * 0.04;
  }
  setEyes(parts, 0);
  return -(1 - Math.cos(swing)) * WALK_DROP;
}
