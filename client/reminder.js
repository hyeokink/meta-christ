import { MASS_TIMES, KST_MS } from './liturgy.js';
import { siteUrl } from './card.js';

// 기도 시간 알림: 캘린더(.ics)에 매일 저녁 기도와 주일 모임을 반복 일정으로 넣고, 5분 전에 알림이 오게 합니다.
// 웹 푸시와 달리 앱을 열어 두지 않아도 휴대폰 캘린더가 알려 주므로 가장 확실합니다.
const pad = (n) => String(n).padStart(2, '0');
const utcStamp = (ms) => { const d = new Date(ms); return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00Z`; };
const esc = (s) => s.replace(/[\\;,]/g, (m) => `\\${m}`).replace(/\n/g, '\\n');

export function buildPrayerIcs(now = Date.now()) {
  const url = siteUrl();
  const kst = new Date(now + KST_MS);
  const todayKst = Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate());
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Virtual Cathedral//KO', 'CALSCALE:GREGORIAN'];
  MASS_TIMES.forEach((m, i) => {
    // 가장 가까운 해당 요일의 시작 시각 (한국 시간 → UTC)
    let day = todayKst;
    if (m.days) while (!m.days.includes(new Date(day).getUTCDay())) day += 86400_000;
    const start = day + (m.hour * 60 + m.minute) * 60_000 - KST_MS;
    const end = start + 30 * 60_000;
    lines.push(
      'BEGIN:VEVENT',
      `UID:cathedral-${i}@virtual-cathedral`,
      `DTSTAMP:${utcStamp(now)}`,
      `DTSTART:${utcStamp(start)}`,
      `DTEND:${utcStamp(end)}`,
      m.days ? 'RRULE:FREQ=WEEKLY;BYDAY=SU' : 'RRULE:FREQ=DAILY',
      `SUMMARY:${esc(`가상 성당 ${m.name}`)}`,
      `DESCRIPTION:${esc(`같은 시각에 함께 앉아 기도해요.\n${url}`)}`,
      `URL:${url}`,
      'BEGIN:VALARM', 'TRIGGER:-PT5M', 'ACTION:DISPLAY', `DESCRIPTION:${esc(`곧 ${m.name} 시간이에요`)}`, 'END:VALARM',
      'END:VEVENT',
    );
  });
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

export function downloadPrayerIcs() {
  const blob = new Blob([buildPrayerIcs()], { type: 'text/calendar;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'cathedral-prayer.ics';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

// 홈 화면에 추가: 안드로이드·PC 는 설치 창을 띄우고, 아이폰은 방법을 안내
let deferred = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; });
const standalone = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;

export async function installApp(toast) {
  if (standalone()) { toast('이미 홈 화면에서 열고 있어요.'); return; }
  if (deferred) {
    deferred.prompt();
    try { await deferred.userChoice; } catch { /* 무시 */ }
    deferred = null;
    return;
  }
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  toast(ios ? 'Safari 아래 공유 버튼 → "홈 화면에 추가"를 눌러 주세요.' : '브라우저 메뉴(⋮) → "홈 화면에 추가" 또는 "앱 설치"를 눌러 주세요.');
}
