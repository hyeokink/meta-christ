import { createWindowCanvas } from './glass.js';
import { WINDOW_INFO, todayWindowIndex, todayIntention, adventInfo, kstKey, MASS_TIMES } from './liturgy.js';

// 기도 카드: 오늘의 스테인드글라스 + 초대 문구를 1080×1350 이미지로 만들어 공유/저장합니다.
const W = 1080;
const H = 1350;
const GOLD = '#ffe9b8';

function wrap(ctx, text, maxW) {
  const lines = [];
  let cur = '';
  for (const ch of Array.from(text)) {
    if (ctx.measureText(cur + ch).width > maxW && cur) { lines.push(cur); cur = ch === ' ' ? '' : ch; } else cur += ch;
  }
  if (cur) lines.push(cur);
  return lines;
}

export function siteUrl() {
  return location.origin + location.pathname.replace(/index\.html$/, '');
}

export function makePrayerCard(ms = Date.now()) {
  const idx = todayWindowIndex(ms);
  const info = WINDOW_INFO[idx];
  const adv = adventInfo(ms);
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const FONT = '"Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';

  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#2c1b44'); bg.addColorStop(1, '#14100e');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(330, 680, 40, 330, 680, 620);
  glow.addColorStop(0, 'rgba(255,214,140,0.38)'); glow.addColorStop(1, 'rgba(255,214,140,0)');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);

  const [, mo, da] = kstKey(ms).split('-').map(Number);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#d9ccb4'; ctx.font = `600 32px ${FONT}`;
  ctx.fillText(`${adv ? `${adv.name} · ` : ''}${mo}월 ${da}일`, W / 2, 84);

  // 오늘의 창 (코드로 그린 그림. 1:2 비율)
  const win = createWindowCanvas(idx, 0.5);
  const wx = 70; const wy = 150; const ww = 520; const wh = 1040;
  ctx.shadowColor = 'rgba(255,214,140,0.45)'; ctx.shadowBlur = 40;
  ctx.drawImage(win, wx, wy, ww, wh);
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(255,224,138,0.7)'; ctx.lineWidth = 4; ctx.strokeRect(wx, wy, ww, wh);

  // 오른쪽 글
  const x0 = 640; const maxW = 380;
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  let y = 250;
  const block = (text, size, color, weight = 600, gap = 1.45) => {
    ctx.font = `${weight} ${size}px ${FONT}`; ctx.fillStyle = color;
    for (const ln of wrap(ctx, text, maxW)) { ctx.fillText(ln, x0, y); y += size * gap; }
  };
  block('함께 기도해요', 54, GOLD, 700, 1.3);
  y += 14;
  const m = MASS_TIMES[0];
  block(`오늘 ${m.hour > 12 ? '밤' : '낮'} ${m.hour > 12 ? m.hour - 12 : m.hour}시,`, 36, '#fff3d1');
  block('메타 성당에서', 36, '#fff3d1');
  block('같이 앉아 기도해요.', 36, '#fff3d1');
  y += 36;
  ctx.fillStyle = 'rgba(255,224,138,0.5)'; ctx.fillRect(x0, y - 20, 90, 3);
  y += 30;
  block('오늘의 창', 24, '#cdbf9f', 600);
  block(info.title, 36, '#ffffff', 700, 1.35);
  y += 26;
  block('오늘의 지향', 24, '#cdbf9f', 600);
  block(todayIntention(ms), 30, '#fff3d1', 500, 1.5);

  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#d9ccb4'; ctx.font = `600 30px ${FONT}`;
  ctx.fillText(location.host || '메타 성당', W / 2, 1275);
  return c;
}

const toBlob = (canvas) => new Promise((r) => canvas.toBlob(r, 'image/png'));

export async function downloadCard(canvas) {
  const blob = await toBlob(canvas);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'cathedral-prayer-card.png';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

// 공유 시트(휴대폰) → 안 되면 이미지를 저장
export async function shareCard(canvas, toast) {
  const url = siteUrl();
  const text = `오늘 밤 9시, 메타 성당에서 함께 기도해요 🙏 ${url}`;
  try {
    const file = new File([await toBlob(canvas)], 'cathedral-prayer-card.png', { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: '메타 성당', text }); return; }
    if (navigator.share) { await navigator.share({ title: '메타 성당', text, url }); return; }
  } catch (e) {
    if (e && e.name === 'AbortError') return; // 사용자가 공유 창을 닫음
  }
  await downloadCard(canvas);
  toast?.('이미지를 저장했어요. 링크와 함께 보내 주세요.');
}
