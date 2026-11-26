// 포즈 공용 모듈. parts 는 { headGroup, leftArmPivot, rightArmPivot, leftLegPivot, rightLegPivot }.
import { STATE } from './shared/protocol.js';

export const createPoseState = () => ({ sit: 0, kneel: 0, pray: 0 });
export const resetPose = (ps) => { ps.sit = 0; ps.kneel = 0; ps.pray = 0; };

const ease = (cur, target, dt) => cur + (target - cur) * Math.min(1, dt * 10);

// 정지 상태에서 호출. 반환값은 몸 전체의 높이 보정(y).
export function updatePose(parts, ps, st, dt) {
  const k = Math.min(1, dt * 8);
  ps.sit += ((st === STATE.SIT ? 1 : 0) - ps.sit) * k;
  ps.kneel += ((st === STATE.KNEEL ? 1 : 0) - ps.kneel) * k;
  ps.pray += ((st === STATE.PRAY ? 1 : 0) - ps.pray) * k;

  const legs = ps.sit * -1.3 + ps.kneel * 1.2;
  const arms = ps.sit * -0.55 + ps.kneel * -0.2 + ps.pray * -1.15;
  const armZ = ps.pray * 0.35; // 두 손을 가운데로 모으기
  const head = ps.pray * 0.3 + ps.kneel * 0.15; // 고개 숙이기

  parts.leftLegPivot.rotation.x = ease(parts.leftLegPivot.rotation.x, legs, dt);
  parts.rightLegPivot.rotation.x = ease(parts.rightLegPivot.rotation.x, legs, dt);
  parts.leftArmPivot.rotation.x = ease(parts.leftArmPivot.rotation.x, arms, dt);
  parts.rightArmPivot.rotation.x = ease(parts.rightArmPivot.rotation.x, arms, dt);
  parts.leftArmPivot.rotation.z = ease(parts.leftArmPivot.rotation.z, armZ, dt);
  parts.rightArmPivot.rotation.z = ease(parts.rightArmPivot.rotation.z, -armZ, dt);
  parts.headGroup.rotation.x = ease(parts.headGroup.rotation.x, head, dt);

  return ps.sit * 0.06 + ps.kneel * -0.26;
}

// 걷는 중 호출. 반환값은 몸의 위아래 흔들림(y).
export function applyWalk(parts, cycle) {
  const swing = Math.sin(cycle) * 0.72;
  parts.leftLegPivot.rotation.x = swing;
  parts.rightLegPivot.rotation.x = -swing;
  parts.leftArmPivot.rotation.x = -swing * 0.85;
  parts.rightArmPivot.rotation.x = swing * 0.85;
  parts.leftArmPivot.rotation.z *= 0.7;
  parts.rightArmPivot.rotation.z *= 0.7;
  parts.headGroup.rotation.x *= 0.7;
  return Math.abs(Math.sin(cycle)) * 0.09;
}
