// 아바타 '모습(look)' 정의. look 은 작은 정수 배열이라 서버로 보내기 가볍고, 모든 접속자가 같은 뜻으로 읽습니다.
// 자리 수와 각 자리의 가짓수는 shared/protocol.js 의 LOOK_SIZES 와 같아야 합니다.
//   [0] 스카프(목둘레) 색  [1] 머리 색  [2] 머리 모양  [3] 모자  [4] 안경  [5] 옷 색  [6] 하의  [7] 가방
import { LOOK_SIZES } from './shared/protocol.js';

export const SCARF_COLORS = [0xf8fafc, 0xfca5a5, 0x93c5fd, 0x86efac, 0xfde68a, 0xc4b5fd];
export const HAIR_COLORS = [0x3b2820, 0x1f1a17, 0x7a4b2a, 0xc9a56b];
export const HAIR_STYLES = [['long', '긴 머리'], ['bob', '단발'], ['short', '짧은 머리'], ['ponytail', '묶은 머리'], ['spiky', '뾰족 머리'], ['bald', '민머리']];
export const HATS = [['none', '없음'], ['cap', '야구모자'], ['beanie', '비니'], ['ribbon', '리본']];
export const GLASSES = [['none', '없음'], ['round', '동그란 안경'], ['square', '네모 안경']];
export const TOP_COLORS = [0x1e1d20, 0x1e3a5f, 0x6b2737, 0x2f5d3a, 0x6b6b72, 0x7a5230];
export const BOTTOMS = [['pants', '바지'], ['skirt', '치마'], ['skirt_leggings', '치마+레깅스']];
export const BACKPACKS = [['none', '없음'], ['pack', '가방']];

export const DEFAULT_LOOK = LOOK_SIZES.map(() => 0);

// 길이가 모자라거나 범위를 벗어난 값을 안전한 값으로 맞춤 (예전에 저장된 [스카프, 머리색] 2칸짜리도 읽힘)
export function normalizeLook(raw) {
  const a = Array.isArray(raw) ? raw : [];
  return LOOK_SIZES.map((max, i) => {
    const n = Number(a[i]);
    return Number.isInteger(n) && n >= 0 && n < max ? n : 0;
  });
}

const css = (n) => `#${n.toString(16).padStart(6, '0')}`;

// 전체 아바타(avatar.js)를 만들 때 넘기는 설정. 나머지는 avatar.js 의 DEFAULT_CONFIG 를 그대로 씁니다.
export function lookToConfig(look) {
  const L = normalizeLook(look);
  const top = css(TOP_COLORS[L[5]]);
  const scarf = css(SCARF_COLORS[L[0]]);
  return {
    collarColor: scarf,
    hairColor: css(HAIR_COLORS[L[1]]),
    hairStyle: HAIR_STYLES[L[2]][0],
    hat: HATS[L[3]][0],
    hatColor: scarf,
    glasses: GLASSES[L[4]][0],
    topColor: top, bottomColor: top, pelvisColor: top,
    bottomType: BOTTOMS[L[6]][0],
    backpack: L[7] === 1,
  };
}

// 구조가 바뀌어 아바타를 새로 만들어야 하는 칸 (색만 바뀌면 재질 색만 바꿈)
export const structureKey = (look) => { const L = normalizeLook(look); return [L[2], L[3], L[4], L[6], L[7]].join(','); };

// 접속하자마자 저장된 모습을 알아야 해서(아바타를 먼저 만듦) 저장소에서 직접 읽음
export function loadSavedLook() {
  try {
    const v = JSON.parse(localStorage.getItem('cathedral:prefs') || 'null');
    return normalizeLook(v?.look);
  } catch { return [...DEFAULT_LOOK]; }
}
