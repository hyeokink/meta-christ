// 미사/기도 시각표. 모든 접속자가 서버 시계 기준으로 같은 단계를 봅니다.
// 이름·시간·단계는 자유롭게 수정하세요. (전례 본문은 저작권이 있으니 여기에 넣지 않고 단계 이름만 둡니다.)
const KST = 9 * 3600_000;

const PHASES = [
  { key: 'enter', name: '입당', min: 3 },
  { key: 'word', name: '말씀', min: 10 },
  { key: 'silence', name: '침묵 기도', min: 5 },
  { key: 'prayer', name: '함께 드리는 기도', min: 7 },
  { key: 'sending', name: '파견', min: 5 },
];

export const SCHEDULE = [
  { id: 'evening', name: '저녁 기도', hour: 21, minute: 0, days: null, phases: PHASES },
  { id: 'sunday', name: '주일 모임', hour: 10, minute: 0, days: [0], phases: PHASES },
];

const DEMO_PHASES = PHASES.map((p) => ({ ...p, min: 1 / 3 })); // 단계당 20초

function activeShape(s, start, now) {
  let acc = start;
  const total = s.phases.reduce((a, p) => a + p.min * 60_000, 0);
  for (let i = 0; i < s.phases.length; i++) {
    const end = acc + s.phases[i].min * 60_000;
    if (now < end) {
      return {
        active: true, id: s.id, name: s.name,
        phaseIdx: i, phaseCount: s.phases.length,
        phaseKey: s.phases[i].key, phaseName: s.phases[i].name,
        startsAt: start, phaseEndsAt: end, endsAt: start + total,
      };
    }
    acc = end;
  }
  return null;
}

export function getMassState(now = Date.now(), demo = false) {
  if (demo) {
    const s = { id: 'demo', name: '시험 기도', phases: DEMO_PHASES };
    const total = DEMO_PHASES.reduce((a, p) => a + p.min * 60_000, 0);
    const start = now - (now % total);
    return activeShape(s, start, now);
  }

  const k = new Date(now + KST);
  const y = k.getUTCFullYear();
  const m = k.getUTCMonth();
  const d = k.getUTCDate();
  let next = null;

  for (let off = -1; off <= 7; off++) {
    const dow = new Date(Date.UTC(y, m, d + off)).getUTCDay();
    for (const s of SCHEDULE) {
      if (s.days && !s.days.includes(dow)) continue;
      const start = Date.UTC(y, m, d + off, s.hour, s.minute) - KST;
      const total = s.phases.reduce((a, p) => a + p.min * 60_000, 0);
      if (now >= start && now < start + total) return activeShape(s, start, now);
      if (start > now && (!next || start < next.startsAt)) next = { id: s.id, name: s.name, startsAt: start };
    }
  }
  return { active: false, next };
}
