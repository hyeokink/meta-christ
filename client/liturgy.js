// 날짜로 정해지는 내용(대림 시기, 오늘의 창, 오늘의 공동 지향). 한국 시간 기준이라 같은 날에는 모든 접속자가 같은 내용을 봅니다.
// 성경 본문은 번역본 저작권이 있어 싣지 않고, 장면 설명과 묵상 질문만 직접 썼습니다. 장·절 표기는 찾아 읽을 수 있게 달아 둔 것입니다.
export const KST_MS = 9 * 3600_000;
const DAY_MS = 86400_000;

export const kstKey = (ms = Date.now()) => new Date(ms + KST_MS).toISOString().slice(0, 10); // 'YYYY-MM-DD'
export const kstDayNumber = (ms = Date.now()) => Math.floor((ms + KST_MS) / DAY_MS);
const kstMidnightUtc = (ms) => { const d = new Date(ms + KST_MS); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); };

// 대림 시기: 성탄(12/25) 전 네 번째 주일에서 12/24 까지. 해마다 날짜가 바뀌므로 계산합니다. (2026년은 11/29 시작)
export function adventInfo(ms = Date.now()) {
  const t = kstMidnightUtc(ms);
  const y = new Date(t).getUTCFullYear();
  const eve = Date.UTC(y, 11, 24);
  const fourth = eve - new Date(eve).getUTCDay() * DAY_MS; // 12/24 이전(또는 당일)의 마지막 주일
  const first = fourth - 21 * DAY_MS;
  if (t < first || t > eve) return null;
  const week = Math.min(4, Math.floor((t - first) / (7 * DAY_MS)) + 1);
  return { week, name: `대림 제${week}주`, daysToChristmas: Math.round((Date.UTC(y, 11, 25) - t) / DAY_MS) };
}

// 정해진 기도 시각 (server/mass.js 의 SCHEDULE 과 같게 유지하세요). 캘린더 알림과 기도 카드 문구에 씀.
export const MASS_TIMES = [
  { name: '저녁 기도', hour: 21, minute: 0, days: null },
  { name: '주일 모임', hour: 10, minute: 0, days: [0] },
];

// 오늘의 공동 지향: 저녁 기도 시간에 모두가 같은 마음으로 떠올리는 주제 (날짜로 돌아가며)
const INTENTIONS = [
  '병상에 있는 이들과 그들을 돌보는 이들',
  '일터와 학업으로 지친 이들',
  '가정과 가족, 특히 화해가 필요한 가족',
  '가난하고 소외된 이웃',
  '전쟁과 폭력으로 고통받는 이들과 세상의 평화',
  '외롭고 마음이 힘든 이들',
  '세상을 떠난 이들과 남겨진 유가족',
  '청소년과 어린이들',
  '이 공간을 찾는 모든 이들',
  '우리나라와 이웃 나라들',
];
export const todayIntention = (ms = Date.now()) => INTENTIONS[kstDayNumber(ms) % INTENTIONS.length];

// 스테인드글라스 15점 해설 (glass.js 의 창 번호 순서와 같음)
export const WINDOW_INFO = [
  { title: '예수 탄생', ref: '루카 2,8-16', text: '베들레헴의 마구간에서 아기 예수님이 태어나시고, 들판의 목동들이 별빛을 따라 가장 먼저 찾아옵니다.', ask: '오늘 내 마음에 아기 예수님이 쉬실 자리가 있나요?' },
  { title: '최후의 만찬', ref: '마태 26,26-29', text: '십자가를 지시기 전날 저녁, 예수님이 제자들과 빵과 포도주를 나누십니다. 미사의 뿌리가 된 식탁입니다.', ask: '오늘 내가 누군가와 나눌 수 있는 작은 것은 무엇일까요?' },
  { title: '십자가형', ref: '요한 19,25-27', text: '갈바리아 언덕에서 십자가에 달리신 예수님 곁을 어머니 마리아와 사도 요한이 끝까지 지킵니다.', ask: '지금 곁에서 말없이 함께 있어 주고 싶은 사람은 누구인가요?' },
  { title: '예수 부활', ref: '마태 28,1-8', text: '안식일이 지난 새벽, 무덤은 비어 있고 천사가 부활을 알립니다. 두려움은 기쁨으로 바뀝니다.', ask: '오늘 내 안에서 다시 일어서야 할 것은 무엇인가요?' },
  { title: '성령 강림', ref: '사도 2,1-4', text: '마리아와 제자들이 함께 모여 기도할 때 불꽃 모양으로 성령이 내려와, 숨어 있던 이들이 담대해집니다.', ask: '지금 나에게 가장 필요한 용기는 무엇인가요?' },
  { title: '천지창조', ref: '창세 1장', text: '빛에서 시작해 하늘과 땅, 해와 달, 생명이 차례로 지어지고, 하느님은 지으신 모든 것이 좋다고 하십니다.', ask: '오늘 내 곁에서 발견한 좋은 것 하나는 무엇인가요?' },
  { title: '수태고지', ref: '루카 1,26-38', text: '천사 가브리엘이 마리아에게 구세주의 어머니가 되리라는 소식을 전합니다. 마리아는 놀라면서도 믿음으로 받아들입니다.', ask: '지금 내가 받아들여야 하는 "예"가 있나요?' },
  { title: '노아의 방주와 무지개', ref: '창세 8-9장', text: '홍수가 끝나자 비둘기가 올리브 가지를 물고 돌아오고, 하느님은 무지개를 약속의 표징으로 두십니다.', ask: '폭풍 뒤에 내가 붙잡고 싶은 약속은 무엇인가요?' },
  { title: '예수님의 세례', ref: '마르 1,9-11', text: '요르단 강에서 세례를 받으실 때 하늘이 열리고 성령이 비둘기처럼 내려오며, 사랑받는 아들이라는 소리가 들립니다.', ask: '나는 누구에게 사랑받는 존재인가요?' },
  { title: '모세와 십계명', ref: '탈출 3,1-6 · 20장', text: '불에 타면서도 타지 않는 떨기나무 앞에서 모세가 부르심을 받고, 훗날 시나이 산에서 두 돌판을 받습니다.', ask: '지금 나를 부르는 목소리가 있다면 무엇일까요?' },
  { title: '오병이어의 기적', ref: '요한 6,1-15', text: '한 소년이 내놓은 빵 다섯 개와 물고기 두 마리를 예수님이 나누시자 수천 명이 배불리 먹고도 남습니다.', ask: '내가 작다고 여겨 감추고 있는 것을 나눈다면 어떻게 될까요?' },
  { title: '겟세마네의 기도', ref: '루카 22,39-46', text: '잡히시기 전날 밤, 올리브 동산에서 괴로워하며 기도하시는 예수님께 천사가 나타나 힘을 줍니다.', ask: '두려운 일 앞에서 나는 누구에게 기대나요?' },
  { title: '성모 승천과 대관', ref: '교회 전승 · 1950년 교의', text: '마리아가 생을 마친 뒤 영혼과 육신이 함께 하늘로 올림을 받았다는 교회의 믿음을 그린 장면으로, 별의 관을 쓰고 천사들의 노래를 받습니다.', ask: '마리아의 어떤 모습을 닮고 싶나요?' },
  { title: '순교자 김대건 안드레아', ref: '1821-1846 · 1984년 시성', text: '한국 최초의 사제로, 1846년 스물다섯 살에 새남터에서 순교했습니다. 흰 도포와 갓, 붉은 영대를 한 모습으로 그려져 있습니다.', ask: '내가 지키고 싶은 믿음은 무엇인가요?' },
  { title: '선한 목자', ref: '요한 10,11-16 · 루카 15,4-7', text: '잃은 양 한 마리를 찾아 어깨에 메고 돌아오는 목자는, 한 사람도 놓치지 않으시는 하느님의 사랑을 보여 줍니다.', ask: '오늘 내가 찾아가 주고 싶은 사람, 또는 찾아와 주길 바라는 곳은 어디인가요?' },
];
export const todayWindowIndex = (ms = Date.now()) => kstDayNumber(ms) % WINDOW_INFO.length;

// 창 앞에 서는 자리와 바라볼 방향. cathedral.js 의 창 배치와 같음:
//  0~4 제단 쪽 반원 창(왼쪽→오른쪽), 5~14 양옆 벽 창(앞 칸부터 왼쪽/오른쪽 번갈아, 칸 중심 z = -18, -10, -2, 6, 14)
const APSE_ANGLES = [1.18, 1.34, 1.50, 1.66, 1.82].map((a) => a * Math.PI);
export function windowSpot(i) {
  if (i < 5) {
    const a = APSE_ANGLES[i];
    const wx = Math.cos(a) * 13.65;
    const wz = -24 + Math.sin(a) * 13.65;
    const x = Math.cos(a) * 9;
    const z = -20.5; // 제단 앞
    return { x, z, lx: wx - x, lz: wz - z };
  }
  const k = i - 5;
  const side = k % 2; // 0 왼쪽 벽, 1 오른쪽 벽
  const z = -18 + 8 * Math.floor(k / 2);
  const x = side === 0 ? -2.5 : 2.5; // 가운데 통로에서 벽을 바라봄
  return { x, z, lx: (side === 0 ? -14 : 14) - x, lz: 0 };
}
