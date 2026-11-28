// 포즈 공용 모듈.
// parts: { upper, headGroup, leftArmPivot, rightArmPivot, leftLegPivot, rightLegPivot, eyes, eyeShines }
//  - upper: 허리에서 숙이는 상체 그룹 (몸통·머리·팔이 들어 있음)
//  - eyes: 눈 메시 배열 (userData.openY 가 뜬 상태의 세로 크기)
import { STATE } from './shared/protocol.js';

const ARM_X = 0.22; // 어깨 피벗의 기본 x (avatar.js / avatarLite.js 와 같은 값)

export const WALK_RATE = 8.0; // 걸음 주기(rad/s). 이동 속도 4.6 에 맞춘 값

export const createPoseState = () => ({ sit: 0, kneel: 0, pray: 0, greet: 0, bow: 0, closed: 0, azl: 0, azr: 0, t: 0 });
export const resetPose = (ps) => {
  ps.sit = 0; ps.kneel = 0; ps.pray = 0; ps.greet = 0; ps.bow = 0; ps.closed = 0; ps.azl = 0; ps.azr = 0;
};

const ease = (cur, target, dt) => cur + (target - cur) * Math.min(1, dt * 10);

// 눈 감기: c = 0(뜸) ~ 1(감음)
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

  const hands = ps.pray; // 두 손 모으기 (기도)
  const legs = ps.sit * -1.4 + ps.kneel * 1.2;
  // 감사(BOW)는 팔을 상체에 붙인 채(팔 회전 없음) 허리만 숙임 → 손이 몸통 옆에 붙어 있음
  const armsX = ps.sit * -0.55 + ps.kneel * -0.2 + hands * -0.6;
  const waist = ps.bow * 0.95 + ps.pray * 0.1; // 허리 숙임
  const head = ps.pray * 0.4 + ps.bow * 0.12 + ps.kneel * 0.15; // 고개 숙임
  // 안녕(GREET): 아바타 기준 오른손(x<0 쪽 팔)을 들어 흔들고, 몸통은 반대쪽(왼쪽)으로 살짝 기울임
  const sideIn = ps.bow * 0.14; // 팔을 몸통 쪽으로 살짝 모음
  ps.azl = ease(ps.azl, hands * 0.3 + sideIn - ps.greet * 2.3, dt);
  ps.azr = ease(ps.azr, -(hands * 0.3 + sideIn), dt);
  const wave = Math.sin(ps.t * 11) * 0.35 * ps.greet;

  parts.leftLegPivot.rotation.x = ease(parts.leftLegPivot.rotation.x, legs, dt);
  parts.rightLegPivot.rotation.x = ease(parts.rightLegPivot.rotation.x, legs, dt);
  parts.leftArmPivot.rotation.x = ease(parts.leftArmPivot.rotation.x, armsX + ps.greet * 0.3, dt);
  parts.rightArmPivot.rotation.x = ease(parts.rightArmPivot.rotation.x, armsX, dt);
  parts.leftArmPivot.rotation.z = ps.azl + wave;
  parts.rightArmPivot.rotation.z = ps.azr;
  // 기도: 위팔은 몸 옆에 붙이고(팔꿈치가 들리지 않음) 팔꿈치를 구부려 손이 가슴 앞에서 만남
  parts.leftArmPivot.position.z = ease(parts.leftArmPivot.position.z, hands * 0.075, dt);
  parts.rightArmPivot.position.z = ease(parts.rightArmPivot.position.z, hands * 0.075, dt);
  if (parts.leftElbow) {
    parts.leftElbow.rotation.x = ease(parts.leftElbow.rotation.x, hands * -0.8, dt);
    parts.rightElbow.rotation.x = ease(parts.rightElbow.rotation.x, hands * -0.8, dt);
    parts.leftElbow.rotation.z = ease(parts.leftElbow.rotation.z, hands * 0.9, dt);
    parts.rightElbow.rotation.z = ease(parts.rightElbow.rotation.z, -hands * 0.9, dt);
  }
  parts.headGroup.rotation.x = ease(parts.headGroup.rotation.x, head, dt);
  parts.upper.rotation.x = ease(parts.upper.rotation.x, waist, dt);
  parts.upper.rotation.z = ease(parts.upper.rotation.z, -0.13 * ps.greet, dt);
  setEyes(parts, ps.closed);

  return ps.sit * 0.37 + ps.kneel * -0.26; // 앉으면 방석 위로 올라감 (다리가 방석에 묻히지 않게)
}

// 걷는 중 호출. 반환값은 몸 높이 보정(y, 0 이하).
// 다리를 벌릴수록 엉덩이가 낮아지므로 그만큼 내려서 발이 바닥에서 뜨지 않게 합니다.
// (0.13 은 신발 모양까지 감안해 발바닥이 바닥에 맞도록 실측해 정한 값)
const WALK_DROP = 0.13;
export function applyWalk(parts, cycle) {
  const swing = Math.sin(cycle) * 0.72;
  parts.leftLegPivot.rotation.x = swing;
  parts.rightLegPivot.rotation.x = -swing;
  parts.leftArmPivot.rotation.x = -swing * 0.85;
  parts.rightArmPivot.rotation.x = swing * 0.85;
  parts.leftArmPivot.rotation.z *= 0.7;
  parts.rightArmPivot.rotation.z *= 0.7;
  parts.leftArmPivot.position.x += (-ARM_X - parts.leftArmPivot.position.x) * 0.3;
  parts.rightArmPivot.position.x += (ARM_X - parts.rightArmPivot.position.x) * 0.3;
  parts.leftArmPivot.position.z *= 0.7;
  parts.rightArmPivot.position.z *= 0.7;
  if (parts.leftElbow) {
    parts.leftElbow.rotation.x *= 0.7; parts.rightElbow.rotation.x *= 0.7;
    parts.leftElbow.rotation.z *= 0.7; parts.rightElbow.rotation.z *= 0.7;
  }
  parts.headGroup.rotation.x *= 0.7;
  parts.upper.rotation.x *= 0.7;
  parts.upper.rotation.z *= 0.7;
  setEyes(parts, 0);
  return -(1 - Math.cos(swing)) * WALK_DROP;
}
