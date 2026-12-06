// 아바타 '모습(look)' 정의: 수녀·사제·수사 피규어. look 은 작은 정수 배열이라 서버로 보내기 가볍고, 모든 접속자가 같은 뜻으로 읽습니다.
// 자리 수와 가짓수는 shared/protocol.js 의 LOOK_SIZES 와 같아야 합니다: [3, 4, 4, 4, 3, 5, 3, 2]
//   [0] 옷(수녀/사제/수사)  [1] 머리색  [2] 머리 모양  [3] 피부색  [4] 안경  [5] 옷 색  [6] 장신구  [7] 가방
// 기본값(전부 0) = 검은 수도복을 입은 수녀 (참고 이미지의 왼쪽 인물)
import { LOOK_SIZES } from './shared/protocol.js';

export const OUTFITS = [['nun', '수녀'], ['priest', '사제'], ['friar', '수사']];
export const HAIR_COLORS = [0x6b4630, 0x1f1a17, 0x9a6a3a, 0xc9a56b];
export const HAIR_STYLES = [['part', '가르마'], ['short', '짧은 머리'], ['tonsure', '수사 머리'], ['bald', '민머리']];
export const SKIN_COLORS = [0xf6d3bb, 0xe8b896, 0xc68e66, 0x8d5a3b];
export const GLASSES = [['none', '없음'], ['round', '동그란 안경'], ['square', '네모 안경']];
export const ROBE_COLORS = [0x2a2829, 0x20304f, 0x55555c, 0x6a4a30, 0xe9e5da];
export const ACCESSORIES = [['both', '십자가+묵주'], ['cross', '십자가'], ['none', '없음']];
export const BACKPACKS = [['none', '없음'], ['pack', '가방']];

export const DEFAULT_LOOK = LOOK_SIZES.map(() => 0);

// 길이가 모자라거나 범위를 벗어난 값을 안전한 값으로 맞춤
export function normalizeLook(raw) {
  const a = Array.isArray(raw) ? raw : [];
  return LOOK_SIZES.map((max, i) => {
    const n = Number(a[i]);
    return Number.isInteger(n) && n >= 0 && n < max ? n : 0;
  });
}

// createAvatar 에 넘기는 설정. 새 아바타는 look 값만 있으면 됩니다.
export const lookToConfig = (look) => ({ look: normalizeLook(look) });
// 어느 칸이 바뀌어도 아바타를 새로 만듭니다 (지오메트리는 공유라 가볍습니다)
export const structureKey = (look) => normalizeLook(look).join(',');

export function loadSavedLook() {
  try {
    const v = JSON.parse(localStorage.getItem('cathedral:prefs') || 'null');
    return normalizeLook(v?.look);
  } catch { return [...DEFAULT_LOOK]; }
}
