import * as THREE from 'three';

// =============================================================
// 성당 스테인드글라스 — 성경 장면 15점 + 장미창 1점 (구약 → 예수의 생애 → 성령·성인 → 장미창)
//  · 납선·유리 조각·고딕 틀 그리기 도구는 기존 코드를 그대로 바탕으로 썼습니다.
//  · 모든 그림은 가로 1024 × 세로 2048 '설계 좌표'로 그리고, 실제 캔버스는 GLASS_SCALE 배율로 줄여 만듭니다.
//    (15장 × 1024×2048 은 모바일 메모리에 무거워서 기본 0.5 = 512×1024. 선명하게 하려면 1 로.)
//  · 창 번호: 0~4 = 제단 쪽 반원 창 5개(왼쪽→오른쪽), 5~14 = 양옆 벽 창 10개 (cathedral.js 가 순서대로 씀)
//  · 장미창은 createRoseWindowTexture() 로 따로 만듭니다 (뒷벽 위)
// =============================================================

export const GLASS_SCALE = 0.5;

// ── AI 이미지로 교체 ──
// client/glass/ 폴더에 w00.webp ~ w14.webp (창) 와 rose.webp (장미창) 를 넣으면 자동으로 그 그림을 씁니다.
// 파일이 없으면 코드로 그린 그림이 그대로 남습니다. 끄려면 GLASS_IMAGE_DIR 을 '' 로.
export const GLASS_IMAGE_DIR = './glass/';
export const GLASS_IMAGE_EXT = 'webp'; // 'png' 도 가능
function swapInImage(tex, name) {
  if (!GLASS_IMAGE_DIR || typeof Image === 'undefined') return;
  const img = new Image();
  img.onload = () => {
    const old = tex.image;
    tex.image = img;
    tex.dispose(); // 크기가 달라도 다시 올리도록 GPU 텍스처를 새로 만듦
    tex.needsUpdate = true;
    if (old && old.getContext) { old.width = old.height = 0; } // 코드로 그린 캔버스 메모리 반환
  };
  img.onerror = () => {}; // 파일이 없으면 그냥 유지
  img.src = `${GLASS_IMAGE_DIR}${name}.${GLASS_IMAGE_EXT}`;
}
const W = 1024;
const H = 2048;
const LEAD = '#262232';
const GOLD = '#e9c56e';

// ───────── 그리기 도구 (업로드 코드) ─────────
function seeded(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function polygon(ctx, points, fill, stroke = null, lineWidth = 1) {
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth; ctx.stroke(); }
}

function drawLeadPath(ctx, draw, width = 5) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(28,24,35,0.96)';
  ctx.lineWidth = width + 2.5;
  ctx.beginPath(); draw(); ctx.stroke();
  ctx.strokeStyle = 'rgba(202,190,166,0.72)';
  ctx.lineWidth = Math.max(1, width * 0.34);
  ctx.beginPath(); draw(); ctx.stroke();
  ctx.restore();
}

function drawGlassPiece(ctx, points, color, shade = 0) {
  ctx.save();
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const grad = ctx.createLinearGradient(minX, minY, maxX, maxY);
  grad.addColorStop(0, shade >= 0 ? 'rgba(255,255,255,0.34)' : 'rgba(0,0,0,0.16)');
  grad.addColorStop(0.48, color);
  grad.addColorStop(1, shade >= 0 ? 'rgba(0,0,0,0.17)' : 'rgba(255,255,255,0.18)');
  polygon(ctx, points, grad, 'rgba(30,25,36,0.92)', 4);
  ctx.globalAlpha = 0.24; // 손으로 분 유리의 결
  ctx.strokeStyle = shade >= 0 ? '#fff4d6' : '#1b244b';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(minX + (maxX - minX) * 0.22, minY + 4);
  ctx.quadraticCurveTo((minX + maxX) / 2, (minY + maxY) / 2, maxX - 5, maxY - 4);
  ctx.stroke();
  ctx.restore();
}

function drawRosette(ctx, cx, cy, radius, variant, rand) {
  const colors = ['#e9b84d', '#d74b39', '#2769b5', '#35a6a0', '#f4df9b', '#7a4e9b'];
  ctx.save();
  ctx.translate(cx, cy);
  [radius, radius * 0.91, radius * 0.72, radius * 0.22].forEach((r, i) => {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.strokeStyle = i === 0 ? '#171923' : '#c5a66a';
    ctx.lineWidth = i === 0 ? 13 : 5;
    ctx.stroke();
  });
  const petals = 12;
  for (let i = 0; i < petals; i++) {
    const a = (i / petals) * Math.PI * 2 + variant * 0.07;
    ctx.save();
    ctx.rotate(a);
    drawGlassPiece(ctx, [
      [-radius * 0.17, -radius * 0.25], [-radius * 0.12, -radius * 0.69], [0, -radius * 0.82],
      [radius * 0.12, -radius * 0.69], [radius * 0.17, -radius * 0.25], [0, -radius * 0.13],
    ], colors[(i + variant) % colors.length], rand() - 0.5);
    ctx.restore();
  }
  for (let i = 0; i < 24; i++) {
    const a = (i * Math.PI * 2) / 24;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * radius * 0.2, Math.sin(a) * radius * 0.2);
    ctx.lineTo(Math.cos(a) * radius * 0.88, Math.sin(a) * radius * 0.88);
    ctx.strokeStyle = '#282431';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(Math.cos(a) * radius * 0.79, Math.sin(a) * radius * 0.79, radius * 0.035, 0, Math.PI * 2);
    ctx.fillStyle = colors[(i + 2) % colors.length];
    ctx.fill();
    ctx.strokeStyle = '#211e2b';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.2, 0, Math.PI * 2);
  ctx.fillStyle = '#25223a';
  ctx.fill();
  ctx.strokeStyle = '#d7b86e';
  ctx.lineWidth = 4;
  ctx.stroke();
  // 장미창 한가운데에 십자가
  ctx.fillStyle = GOLD;
  ctx.fillRect(-5, -26, 10, 52);
  ctx.fillRect(-18, -12, 36, 9);
  ctx.restore();
}

function drawGothicFrame(ctx) {
  ctx.save();
  ctx.lineJoin = 'round';
  const archPath = (inset = 0) => {
    ctx.beginPath();
    ctx.moveTo(inset, H);
    ctx.lineTo(inset, 450);
    ctx.quadraticCurveTo(inset, 210, W / 2, 92 + inset);
    ctx.quadraticCurveTo(W - inset, 210, W - inset, 450);
    ctx.lineTo(W - inset, H);
  };
  archPath(22); ctx.strokeStyle = '#171923'; ctx.lineWidth = 26; ctx.stroke();
  archPath(48); ctx.strokeStyle = '#c3a66b'; ctx.lineWidth = 7; ctx.stroke();
  archPath(65); ctx.strokeStyle = '#292433'; ctx.lineWidth = 5; ctx.stroke();
  [W * 0.25, W * 0.5, W * 0.75].forEach((x) => { // 세로 살대
    ctx.beginPath(); ctx.moveTo(x, 390); ctx.lineTo(x, H - 20);
    ctx.strokeStyle = '#211f2b'; ctx.lineWidth = 13; ctx.stroke();
    ctx.strokeStyle = 'rgba(220,194,135,.8)'; ctx.lineWidth = 3; ctx.stroke();
  });
  for (let y = 480; y < H; y += 170) { // 가로 살대
    ctx.beginPath(); ctx.moveTo(45, y); ctx.lineTo(W - 45, y);
    ctx.strokeStyle = '#201e2a'; ctx.lineWidth = 9; ctx.stroke();
    ctx.strokeStyle = 'rgba(230,205,147,.75)'; ctx.lineWidth = 2; ctx.stroke();
    for (let x = 70; x < W - 50; x += 72) {
      ctx.beginPath();
      ctx.moveTo(x, y - 10); ctx.lineTo(x + 9, y); ctx.lineTo(x, y + 10); ctx.lineTo(x - 9, y);
      ctx.closePath();
      ctx.fillStyle = '#d5b56b';
      ctx.fill();
    }
  }
  for (let side = 0; side < 2; side++) { // 옆 장식
    const x = side ? W - 78 : 78;
    for (let y = 470; y < H - 80; y += 145) {
      ctx.beginPath();
      ctx.moveTo(x, y - 38);
      ctx.quadraticCurveTo(x + 36, y - 10, x, y + 38);
      ctx.quadraticCurveTo(x - 36, y - 10, x, y - 38);
      ctx.strokeStyle = '#282431'; ctx.lineWidth = 6; ctx.stroke();
      ctx.beginPath(); ctx.arc(x, y, 12, 0, Math.PI * 2);
      ctx.fillStyle = '#d8b65e'; ctx.fill(); ctx.stroke();
    }
  }
  ctx.restore();
}

function drawLeadNetwork(ctx, variant, rand) {
  ctx.save();
  ctx.lineCap = 'round';
  for (let y = 300; y < H - 40; y += 82) {
    ctx.beginPath(); ctx.moveTo(48, y);
    for (let x = 48; x <= W - 48; x += 46) ctx.lineTo(x, y + (rand() - 0.5) * 18);
    ctx.strokeStyle = 'rgba(25,22,34,.88)'; ctx.lineWidth = 3.2; ctx.stroke();
  }
  for (let x = 55; x < W - 45; x += 58) {
    ctx.beginPath(); ctx.moveTo(x, 320);
    for (let y = 360; y < H - 35; y += 65) ctx.lineTo(x + (rand() - 0.5) * 18, y);
    ctx.strokeStyle = 'rgba(25,22,34,.82)'; ctx.lineWidth = 2.8; ctx.stroke();
  }
  for (let y = 390; y < H - 80; y += 164) {
    for (let x = 72; x < W - 60; x += 116) {
      ctx.beginPath(); ctx.arc(x + (variant % 3) * 4, y, 5, 0, Math.PI * 2);
      ctx.fillStyle = GOLD; ctx.fill();
      ctx.strokeStyle = '#282431'; ctx.lineWidth = 2; ctx.stroke();
    }
  }
  ctx.restore();
}


function drawStar(ctx, x, y, r, fill = GOLD) {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.42 : r;
    pts.push([x + Math.cos(a) * rr, y + Math.sin(a) * rr]);
  }
  polygon(ctx, pts, fill, LEAD, 3);
}


// ───────── 상징 그림 (모양 도우미) ─────────
function circ(ctx, x, y, r, fill, stroke = LEAD, lw = 4) {
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
}
function ell(ctx, x, y, rx, ry, rot, fill, stroke = LEAD, lw = 4) {
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
}
function burst(ctx, x, y, r0, r1, n, color, lw = 8) {
  ctx.save();
  ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const a = (i * Math.PI * 2) / n;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * r0, y + Math.sin(a) * r0);
    ctx.lineTo(x + Math.cos(a) * r1, y + Math.sin(a) * r1);
    ctx.stroke();
  }
  ctx.restore();
}
function cross(ctx, x, y, w, h, fill = '#c89a52') {
  polygon(ctx, [[x - w / 2, y - h / 2], [x + w / 2, y - h / 2], [x + w / 2, y + h / 2], [x - w / 2, y + h / 2]], fill, LEAD, 4);
  polygon(ctx, [[x - h * 0.3, y - h * 0.3], [x + h * 0.3, y - h * 0.3], [x + h * 0.3, y - h * 0.3 + w], [x - h * 0.3, y - h * 0.3 + w]], fill, LEAD, 4);
}
function lily(ctx, x, y, h) {
  ctx.strokeStyle = '#2f7a44'; ctx.lineWidth = 9; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 12, y - h / 2, x, y - h); ctx.stroke();
  ell(ctx, x - 26, y - h * 0.3, 10, 34, -0.6, '#3f9a58');
  ell(ctx, x + 28, y - h * 0.4, 10, 30, 0.6, '#3f9a58');
  ctx.save();
  ctx.translate(x, y - h);
  for (let i = 0; i < 6; i++) {
    ctx.save(); ctx.rotate((i * Math.PI) / 3);
    ell(ctx, 0, -26, 12, 30, 0, '#fbf7ec');
    ctx.restore();
  }
  circ(ctx, 0, 0, 7, '#e8b83a', LEAD, 2);
  ctx.restore();
}
function key(ctx, x, y, ang, col) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
  ctx.strokeStyle = LEAD; ctx.lineWidth = 15; ctx.beginPath(); ctx.arc(0, -125, 26, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = col; ctx.lineWidth = 9; ctx.beginPath(); ctx.arc(0, -125, 26, 0, Math.PI * 2); ctx.stroke();
  polygon(ctx, [[-6, -100], [6, -100], [6, 75], [-6, 75]], col, LEAD, 3);
  polygon(ctx, [[6, 40], [34, 40], [34, 54], [6, 54]], col, LEAD, 3);
  polygon(ctx, [[6, 62], [26, 62], [26, 75], [6, 75]], col, LEAD, 3);
  ctx.restore();
}
function sword(ctx, x, y) {
  polygon(ctx, [[x - 12, y - 30], [x + 12, y - 30], [x + 9, y - 380], [x, y - 425], [x - 9, y - 380]], '#d6dde8', LEAD, 4);
  polygon(ctx, [[x - 46, y - 34], [x + 46, y - 34], [x + 46, y - 20], [x - 46, y - 20]], '#d9b85f', LEAD, 4);
  polygon(ctx, [[x - 7, y - 20], [x + 7, y - 20], [x + 7, y + 44], [x - 7, y + 44]], '#6a3f2a', LEAD, 3);
  circ(ctx, x, y + 52, 11, '#d9b85f');
}
function book(ctx, x, y, w, h, col) {
  polygon(ctx, [[x - w / 2, y - h / 2], [x + w / 2, y - h / 2], [x + w / 2, y + h / 2], [x - w / 2, y + h / 2]], col, LEAD, 5);
  polygon(ctx, [[x - w / 2 + 14, y - h / 2 + 10], [x + w / 2 - 6, y - h / 2 + 10], [x + w / 2 - 6, y + h / 2 - 10], [x - w / 2 + 14, y + h / 2 - 10]], '#f6edd2', LEAD, 2);
  ctx.fillStyle = GOLD;
  ctx.fillRect(x - 3, y - h * 0.25, 6, h * 0.5);
  ctx.fillRect(x - h * 0.13, y - h * 0.12, h * 0.26, 6);
}
function shield(ctx, x, y, s, col) {
  polygon(ctx, [[x - 50 * s, y - 60 * s], [x + 50 * s, y - 60 * s], [x + 50 * s, y + 10 * s], [x, y + 70 * s], [x - 50 * s, y + 10 * s]], col, LEAD, 5);
  ctx.fillStyle = '#f6f0e0';
  ctx.fillRect(x - 6 * s, y - 48 * s, 12 * s, 90 * s);
  ctx.fillRect(x - 30 * s, y - 20 * s, 60 * s, 12 * s);
}
function dove(ctx, x, y, s) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  burst(ctx, 0, 0, 70, 130, 16, 'rgba(255,240,170,0.75)', 6);
  polygon(ctx, [[-10, -8], [-90, -90], [-30, -105], [20, -30]], '#fbf8f0', LEAD, 4);
  polygon(ctx, [[10, -8], [95, -85], [40, -108], [-15, -30]], '#eef2f8', LEAD, 4);
  ell(ctx, 0, 5, 52, 30, -0.15, '#fffdf6');
  polygon(ctx, [[-45, 15], [-110, 40], [-95, 62], [-30, 35]], '#eef2f8', LEAD, 4);
  circ(ctx, 52, -18, 20, '#fffdf6');
  polygon(ctx, [[68, -20], [92, -14], [68, -8]], '#e8962e', LEAD, 3);
  circ(ctx, 56, -24, 4, '#222', null);
  ctx.restore();
}
function lamb(ctx, x, y, s) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  [[-70, 0], [-30, -20], [20, -20], [65, 0], [-45, 25], [10, 28], [50, 24]].forEach(([cx, cy]) => circ(ctx, cx, cy, 30, '#f7f3ea', LEAD, 3));
  [[-60, 55], [-20, 55], [30, 55], [66, 55]].forEach(([cx, cy]) => polygon(ctx, [[cx - 8, cy - 5], [cx + 8, cy - 5], [cx + 7, cy + 45], [cx - 7, cy + 45]], '#4a3c3a', LEAD, 3));
  ell(ctx, 100, -22, 28, 24, 0.2, '#efe6d6');
  ell(ctx, 82, -42, 9, 20, -0.5, '#efe6d6');
  circ(ctx, 106, -28, 4, '#222', null);
  ctx.restore();
}
function chalice(ctx, x, y, s) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  burst(ctx, 0, -140, 70, 150, 20, 'rgba(255,238,160,0.8)', 7);
  circ(ctx, 0, -140, 56, '#fffaf0', LEAD, 5);
  ctx.fillStyle = '#c0392b';
  ctx.fillRect(-5, -176, 10, 72); ctx.fillRect(-30, -150, 60, 10); // 성체 위의 십자
  polygon(ctx, [[-66, -70], [66, -70], [50, 0], [14, 24], [-14, 24], [-50, 0]], '#e0b73c', LEAD, 5);
  polygon(ctx, [[-66, -70], [66, -70], [62, -50], [-62, -50]], '#b8222f', LEAD, 4);
  polygon(ctx, [[-11, 24], [11, 24], [9, 96], [-9, 96]], '#d9b85f', LEAD, 4);
  ell(ctx, 0, 52, 24, 12, 0, '#e8c868');
  ell(ctx, 0, 106, 60, 15, 0, '#d9b85f');
  ctx.restore();
}
function wheat(ctx, x, y, h) {
  ctx.strokeStyle = '#b08a2e'; ctx.lineWidth = 7; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 14, y - h / 2, x, y - h); ctx.stroke();
  for (let i = 0; i < 7; i++) {
    ell(ctx, x - 14, y - h + i * 22 + 8, 8, 18, -0.5, '#e8c24a', LEAD, 2.5);
    ell(ctx, x + 14, y - h + i * 22 + 18, 8, 18, 0.5, '#e8c24a', LEAD, 2.5);
  }
}
function grapes(ctx, x, y, s) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ell(ctx, -45, -52, 34, 24, -0.5, '#3f9a58');
  const rows = [[0, 3], [1, 3], [2, 2], [3, 1]];
  rows.forEach(([r, n]) => { for (let i = 0; i < n; i++) circ(ctx, (i - (n - 1) / 2) * 34, r * 30, 17, '#6a2a8a', LEAD, 3); });
  ctx.restore();
}
function rose(ctx, x, y, r, col = '#d83a4a') {
  ell(ctx, x - r * 1.1, y + r * 0.9, r * 0.8, r * 0.35, -0.5, '#3f9a58', LEAD, 3);
  circ(ctx, x, y, r, col, LEAD, 3);
  ctx.strokeStyle = 'rgba(80,10,20,0.6)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(x, y, r * 0.62, 0.3, 4.8); ctx.stroke();
  ctx.beginPath(); ctx.arc(x, y, r * 0.3, 1, 5.5); ctx.stroke();
}
function bird(ctx, x, y, s, flip) {
  ctx.save(); ctx.translate(x, y); ctx.scale(flip ? -s : s, s);
  polygon(ctx, [[-28, 6], [-70, 28], [-62, 40], [-22, 22]], '#6a4a2e', LEAD, 3);
  ell(ctx, 0, 0, 34, 22, 0, '#9a7448');
  ell(ctx, -4, 4, 20, 12, 0.3, '#7a5a38');
  circ(ctx, 30, -14, 15, '#9a7448');
  polygon(ctx, [[42, -16], [60, -10], [42, -6]], '#e8962e', LEAD, 2);
  circ(ctx, 34, -18, 3, '#222', null);
  ctx.restore();
}
function palm(ctx, x, y, len) {
  ctx.strokeStyle = '#2f7a44'; ctx.lineWidth = 9; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 18, y - len / 2, x + 4, y - len); ctx.stroke();
  for (let i = 0; i < 6; i++) {
    const yy = y - len * 0.3 - i * (len * 0.12);
    ell(ctx, x - 36, yy, 11, 40, -1.1, '#3f9a58', LEAD, 2.5);
    ell(ctx, x + 42, yy - 8, 11, 40, 1.1, '#3f9a58', LEAD, 2.5);
  }
}
function martyrCrown(ctx, x, y, s) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  polygon(ctx, [[-70, 30], [-70, -20], [-36, 6], [0, -40], [36, 6], [70, -20], [70, 30]], '#e8c24a', LEAD, 5);
  circ(ctx, 0, -42, 9, '#c0392b', LEAD, 3);
  circ(ctx, -70, -22, 8, '#c0392b', LEAD, 3);
  circ(ctx, 70, -22, 8, '#c0392b', LEAD, 3);
  ctx.fillStyle = '#c0392b';
  ctx.fillRect(-56, 8, 112, 12);
  ctx.restore();
}
function sacredHeart(ctx, x, y, s) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  burst(ctx, 0, 0, 70, 150, 24, 'rgba(255,236,150,0.85)', 6);
  ctx.beginPath();
  ctx.moveTo(0, 46);
  ctx.bezierCurveTo(-80, -6, -56, -78, 0, -38);
  ctx.bezierCurveTo(56, -78, 80, -6, 0, 46);
  ctx.fillStyle = '#c8283a'; ctx.fill();
  ctx.strokeStyle = LEAD; ctx.lineWidth = 5; ctx.stroke();
  polygon(ctx, [[-14, -46], [0, -100], [14, -46]], '#f09a30', LEAD, 4); // 불꽃
  polygon(ctx, [[-34, -40], [-24, -80], [-8, -44]], '#f2c24a', LEAD, 3);
  polygon(ctx, [[34, -40], [24, -80], [8, -44]], '#f2c24a', LEAD, 3);
  ctx.strokeStyle = '#3f9a58'; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.ellipse(0, 4, 56, 38, 0, 0.1, Math.PI - 0.1); ctx.stroke();
  ctx.restore();
}
function shell(ctx, x, y, s) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.beginPath(); ctx.moveTo(0, 60);
  ctx.arc(0, 60, 130, Math.PI + 0.35, -0.35);
  ctx.closePath();
  ctx.fillStyle = '#f3e6c8'; ctx.fill(); ctx.strokeStyle = LEAD; ctx.lineWidth = 5; ctx.stroke();
  for (let i = 0; i < 7; i++) {
    const a = Math.PI + 0.55 + i * ((Math.PI - 1.1) / 6);
    ctx.beginPath(); ctx.moveTo(0, 60); ctx.lineTo(Math.cos(a) * 126, 60 + Math.sin(a) * 126);
    ctx.strokeStyle = 'rgba(120,90,50,0.8)'; ctx.lineWidth = 4; ctx.stroke();
  }
  [[-40, 100], [0, 118], [40, 100]].forEach(([dx, dy]) => ell(ctx, dx, dy, 9, 15, 0, '#7ab8e8', LEAD, 3));
  ctx.restore();
}
function scales(ctx, x, y, s) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.strokeStyle = '#d9b85f'; ctx.lineWidth = 9; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(0, -80); ctx.lineTo(0, 90); ctx.moveTo(-110, -60); ctx.lineTo(110, -60); ctx.stroke();
  [-110, 110].forEach((px) => {
    ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(px, -60); ctx.lineTo(px - 40, 10); ctx.moveTo(px, -60); ctx.lineTo(px + 40, 10); ctx.stroke();
    ctx.beginPath(); ctx.arc(px, 10, 42, 0, Math.PI); ctx.fillStyle = '#e8c24a'; ctx.fill(); ctx.strokeStyle = LEAD; ctx.lineWidth = 4; ctx.stroke();
  });
  ell(ctx, 0, 96, 50, 12, 0, '#d9b85f');
  ctx.restore();
}
function text(ctx, str, x, y, size, color = '#f7e9c0', stroke = LEAD) {
  ctx.save();
  ctx.font = `700 ${size}px "Noto Sans KR", "Malgun Gothic", sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineWidth = 8; ctx.strokeStyle = stroke; ctx.lineJoin = 'round';
  ctx.strokeText(str, x, y);
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
  ctx.restore();
}
function banner(ctx, title) {
  const y = 1880;
  polygon(ctx, [[150, y - 50], [874, y - 50], [900, y], [874, y + 50], [150, y + 50], [124, y]], '#7a1f2e', LEAD, 6);
  polygon(ctx, [[170, y - 36], [854, y - 36], [854, y + 36], [170, y + 36]], '#a3283a', 'rgba(233,197,110,0.9)', 3);
  let size = 54; // 제목이 길면 띠 안에 들어오도록 글자 크기를 줄임
  ctx.save();
  while (size > 30) {
    ctx.font = `700 ${size}px "Noto Sans KR", "Malgun Gothic", sans-serif`;
    if (ctx.measureText(title).width <= 640) break;
    size -= 2;
  }
  ctx.restore();
  text(ctx, title, W / 2, y + 2, size);
}

// ───────── 인물 (업로드한 drawPerson 을 성인별로 바꿀 수 있게 일반화) ─────────
function drawHalo(ctx, kind) {
  const haloY = -520;
  const glow = ctx.createRadialGradient(0, haloY, 20, 0, haloY, 118);
  glow.addColorStop(0, 'rgba(255,244,181,0.45)');
  glow.addColorStop(1, 'rgba(255,220,120,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(0, haloY, 118, 0, Math.PI * 2); ctx.fill();
  if (kind === 'flame') {
    polygon(ctx, [[-44, -596], [-6, -700], [0, -790], [18, -700], [44, -596], [0, -626]], '#f09a30', LEAD, 5);
    polygon(ctx, [[-20, -606], [0, -700], [20, -606]], '#f9e27a', LEAD, 3);
    return;
  }
  ctx.beginPath(); ctx.arc(0, haloY, 78, 0, Math.PI * 2);
  ctx.strokeStyle = '#e9bd58'; ctx.lineWidth = 13; ctx.stroke();
  ctx.beginPath(); ctx.arc(0, haloY, 91, 0, Math.PI * 2);
  ctx.strokeStyle = '#302536'; ctx.lineWidth = 5; ctx.stroke();
  if (kind === 'cross') { // 그리스도의 십자 후광
    ctx.fillStyle = '#c0392b';
    ctx.fillRect(-9, haloY - 84, 18, 40); ctx.fillRect(-9, haloY + 44, 18, 40);
    ctx.fillRect(-84, haloY - 9, 40, 18); ctx.fillRect(44, haloY - 9, 40, 18);
  }
  if (kind === 'stars') { // 성모의 별관
    for (let i = 0; i < 12; i++) { const a = (i * Math.PI) / 6 - Math.PI / 2; drawStar(ctx, Math.cos(a) * 112, haloY + Math.sin(a) * 112, 15); }
  }
}

function drawFigure(ctx, cx, baseY, sc, o) {
  ctx.save();
  ctx.translate(cx, baseY);
  ctx.scale(sc, sc);

  if (o.wings) { // 날개 (몸 뒤). o.ws 로 폭을 줄일 수 있음
    ctx.save(); ctx.scale(o.ws || 1, 1);
    [-1, 1].forEach((sd) => {
      polygon(ctx, [[sd * 50, -430], [sd * 230, -700], [sd * 330, -560], [sd * 330, -300], [sd * 250, -120], [sd * 90, -240]], o.wings, LEAD, 6);
      for (let i = 0; i < 5; i++) {
        ctx.beginPath(); ctx.moveTo(sd * 110, -400 + i * 40); ctx.lineTo(sd * (300 - i * 6), -560 + i * 70);
        ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 6; ctx.stroke();
      }
    });
    ctx.restore();
  }
  drawHalo(ctx, o.halo || 'plain');

  ctx.fillStyle = '#e9b98e';
  ctx.fillRect(-24, -475, 48, 62); // 목

  // 겉옷 (업로드 코드의 로브)
  const dark = o.dark || '#252d50';
  const robeGrad = ctx.createLinearGradient(-100, -450, 100, 0);
  robeGrad.addColorStop(0, o.light);
  robeGrad.addColorStop(0.34, o.robe);
  robeGrad.addColorStop(1, dark);
  ctx.fillStyle = robeGrad;
  ctx.beginPath();
  ctx.moveTo(-35, -450);
  ctx.quadraticCurveTo(-120, -430, -126, -330);
  ctx.lineTo(-165, -15);
  ctx.quadraticCurveTo(0, 28, 165, -15);
  ctx.lineTo(126, -330);
  ctx.quadraticCurveTo(110, -430, 35, -450);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#292432'; ctx.lineWidth = 8; ctx.stroke();
  if (o.inner) polygon(ctx, [[-30, -440], [30, -440], [62, -20], [-62, -20]], o.inner, '#302638', 4); // 속옷/흰 옷
  polygon(ctx, [[-36, -430], [-8, -408], [-35, -30], [-104, -18], [-72, -325]], 'rgba(255,222,154,0.2)', '#302638', 4);
  polygon(ctx, [[35, -430], [8, -408], [42, -28], [108, -18], [72, -325]], 'rgba(8,20,48,0.26)', '#302638', 4);
  for (let i = 0; i < 9; i++) { // 옷 주름
    const x = -92 + i * 23;
    ctx.beginPath();
    ctx.moveTo(x, -395 + Math.abs(i - 4) * 5);
    ctx.quadraticCurveTo(x - 18, -220, x + (i % 2 ? 12 : -8), -28);
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(255,230,166,0.55)' : 'rgba(22,24,49,0.4)';
    ctx.lineWidth = i % 3 === 0 ? 7 : 5;
    ctx.stroke();
  }
  ctx.strokeStyle = '#e9c66d'; ctx.lineWidth = 7; // 단 장식
  ctx.beginPath(); ctx.moveTo(-145, -42); ctx.quadraticCurveTo(0, -12, 145, -42); ctx.stroke();
  for (let i = -5; i <= 5; i++) circ(ctx, i * 23, -42, 5, '#f7df9b', null);
  if (o.rope) { // 프란치스코의 띠
    ctx.strokeStyle = '#f2ead8'; ctx.lineWidth = 11;
    ctx.beginPath(); ctx.moveTo(-112, -250); ctx.quadraticCurveTo(0, -215, 112, -250); ctx.stroke();
    ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(20, -232); ctx.lineTo(10, -100); ctx.moveTo(40, -230); ctx.lineTo(42, -110); ctx.stroke();
  }
  if (o.collar) polygon(ctx, [[-30, -452], [0, -418], [30, -452], [16, -462], [-16, -462]], '#f6f0e0', LEAD, 3);

  // 팔과 손
  const hd = o.hands || { l: [-8, -268], r: [10, -268] };
  [[-92, -370, hd.l], [92, -370, hd.r]].forEach(([sx, sy, h]) => {
    ctx.strokeStyle = o.robe; ctx.lineWidth = 42; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.quadraticCurveTo((sx + h[0]) / 2 + (sx < 0 ? -22 : 22), Math.max(sy, h[1]) + 12, h[0], h[1]); ctx.stroke();
    ctx.strokeStyle = LEAD; ctx.lineWidth = 3;
  });
  if (Math.abs(hd.l[0] - hd.r[0]) < 40) {
    ell(ctx, (hd.l[0] + hd.r[0]) / 2, hd.l[1] + 4, 26, 35, -0.2, '#e8b58c', '#573d39', 4);
  } else {
    circ(ctx, hd.l[0], hd.l[1], 27, '#e8b58c', '#573d39', 4);
    circ(ctx, hd.r[0], hd.r[1], 27, '#e8b58c', '#573d39', 4);
  }

  o.mid?.(ctx, o); // 어깨 위 물건(양 등) — 얼굴보다 먼저 그림
  // 얼굴과 머리
  const face = ctx.createRadialGradient(-20, -560, 8, 0, -540, 78);
  face.addColorStop(0, o.skinLight || '#ffe2b9');
  face.addColorStop(1, o.skin || '#bd805d');
  ctx.fillStyle = face;
  ctx.beginPath(); ctx.ellipse(0, -535, 61, 78, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#392b31'; ctx.lineWidth = 5; ctx.stroke();
  if (o.beard) polygon(ctx, [[-58, -535], [-50, -440], [-16, -408], [0, -402], [16, -408], [50, -440], [58, -535], [32, -495], [0, -488], [-32, -495]], o.beard, '#2a222b', 5);
  if (o.veil) { // 베일
    ctx.fillStyle = o.veil;
    ctx.beginPath();
    ctx.moveTo(-70, -560); ctx.quadraticCurveTo(-82, -650, 0, -650); ctx.quadraticCurveTo(82, -650, 70, -560);
    ctx.lineTo(118, -380); ctx.lineTo(60, -410); ctx.lineTo(55, -540); ctx.quadraticCurveTo(0, -590, -55, -540);
    ctx.lineTo(-60, -410); ctx.lineTo(-118, -380); ctx.closePath();
    ctx.fill(); ctx.strokeStyle = '#2a222b'; ctx.lineWidth = 5; ctx.stroke();
  } else if (!o.bald) {
    ctx.fillStyle = o.hair || '#4a302a';
    ctx.beginPath();
    ctx.moveTo(-62, -557);
    ctx.quadraticCurveTo(-70, -635, 0, -625);
    ctx.quadraticCurveTo(70, -635, 63, -552);
    ctx.quadraticCurveTo(40, -585, 0, -580);
    ctx.quadraticCurveTo(-36, -580, -62, -557);
    ctx.fill(); ctx.strokeStyle = '#2a222b'; ctx.lineWidth = 5; ctx.stroke();
    if (o.longHair) polygon(ctx, [[-62, -557], [-84, -440], [-56, -430], [-52, -520]], o.hair, '#2a222b', 4), polygon(ctx, [[62, -557], [84, -440], [56, -430], [52, -520]], o.hair, '#2a222b', 4);
  } else { // 대머리: 옆머리만
    polygon(ctx, [[-62, -540], [-58, -590], [-46, -600], [-52, -540]], o.hair || '#6a5a52', '#2a222b', 4);
    polygon(ctx, [[62, -540], [58, -590], [46, -600], [52, -540]], o.hair || '#6a5a52', '#2a222b', 4);
  }
  ctx.strokeStyle = '#583b36'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-25, -532); ctx.quadraticCurveTo(-15, -540, -7, -532);
  ctx.moveTo(8, -532); ctx.quadraticCurveTo(18, -540, 27, -532);
  ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, -520); ctx.lineTo(-5, -500); ctx.lineTo(5, -497); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-12, -478); ctx.quadraticCurveTo(0, -470, 13, -478); ctx.stroke();

  o.attr?.(ctx, o); // 들고 있는 물건
  ctx.restore();
}


const R = (x, y) => [x, y];

// ───────── 새 장면용 도우미 ─────────
function skyPieces(ctx, rand, palette, variant = 0, y0 = 300, y1 = 1850) {
  const rowH = 118;
  const rows = Math.ceil((y1 - y0) / rowH);
  for (let row = 0; row < rows; row++) {
    const ya = y0 + row * rowH;
    for (let col = 0; col < 5; col++) {
      const x0 = col * (W / 5);
      const x1 = (col + 1) * (W / 5);
      const drift = (rand() - 0.5) * 42;
      drawGlassPiece(ctx, [[x0, ya], [x1, ya + drift], [x1, ya + rowH], [x0, ya + rowH - drift]],
        palette[(row + col + variant) % palette.length], rand() - 0.5);
    }
  }
}

function glow(ctx, x, y, r, c0 = 'rgba(255,246,190,0.6)') {
  const g = ctx.createRadialGradient(x, y, 4, x, y, r);
  g.addColorStop(0, c0);
  g.addColorStop(1, 'rgba(255,232,150,0)');
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

function beam(ctx, pts, c0, c1) {
  const ys = pts.map((p) => p[1]);
  const g = ctx.createLinearGradient(0, Math.min(...ys), 0, Math.max(...ys));
  g.addColorStop(0, c0);
  g.addColorStop(1, c1);
  polygon(ctx, pts, g);
}

function rayFan(ctx, x, y, a0, a1, n, len, color) {
  const w = ((a1 - a0) / (n - 1)) * 0.28;
  for (let i = 0; i < n; i++) {
    const a = a0 + ((a1 - a0) * i) / (n - 1);
    polygon(ctx, [[x, y], [x + Math.cos(a - w) * len, y + Math.sin(a - w) * len], [x + Math.cos(a + w) * len, y + Math.sin(a + w) * len]], color);
  }
}

function cloud(ctx, x, y, s, color = '#f4f1ea') {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  [[-62, 12, 36], [-22, -10, 46], [30, -6, 44], [68, 12, 34], [0, 22, 40]].forEach(([cx, cy, r]) => circ(ctx, cx, cy, r, color, LEAD, 3));
  ctx.restore();
}

function hill(ctx, pts, color, shade = 0) {
  drawGlassPiece(ctx, pts, color, shade);
}

function wavyBand(ctx, y0, amp, color, phase = 0, bottom = 1850) {
  ctx.beginPath();
  ctx.moveTo(60, bottom);
  ctx.lineTo(60, y0);
  for (let x = 60; x <= 964; x += 20) ctx.lineTo(x, y0 + Math.sin(x * 0.03 + phase) * amp);
  ctx.lineTo(964, bottom);
  ctx.closePath();
  ctx.fillStyle = color; ctx.fill();
  ctx.strokeStyle = LEAD; ctx.lineWidth = 4; ctx.stroke();
}

function swirl(ctx, cx, cy, turns, dir, color) {
  ctx.save(); ctx.lineCap = 'round';
  [[17, LEAD], [9, color]].forEach(([w, c]) => {
    ctx.beginPath();
    for (let t = 0; t <= turns * Math.PI * 2; t += 0.1) {
      const r = 10 + t * 9;
      const px = cx + Math.cos(dir * t) * r;
      const py = cy + Math.sin(dir * t) * r;
      if (t === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.strokeStyle = c; ctx.lineWidth = w; ctx.stroke();
  });
  ctx.restore();
}

// 작은 인물 (군중·천사·사도용). 반환값은 머리 위치.
function person(ctx, x, y, s, o = {}) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  const robe = o.robe || '#2c6aa8';
  const skin = o.skin || '#e8b58c';
  if (o.wings) [-1, 1].forEach((sd) => polygon(ctx, [[sd * 20, -190], [sd * 130, -310], [sd * 165, -190], [sd * 105, -80]], o.wings, LEAD, 4));
  polygon(ctx, [[-48, 0], [48, 0], [30, -205], [-30, -205]], robe, LEAD, 5);
  polygon(ctx, [[-9, -205], [9, -205], [14, 0], [-14, 0]], o.light || 'rgba(255,240,200,0.3)', null);
  const arm = (x0, y0, x1, y1) => {
    ctx.lineCap = 'round'; ctx.strokeStyle = robe; ctx.lineWidth = 26;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    circ(ctx, x1, y1, 15, skin, '#573d39', 3);
  };
  const a = o.arms || 'down';
  if (a === 'up') { arm(-28, -190, -78, -300); arm(28, -190, 78, -300); }
  else if (a === 'open') { arm(-28, -190, -85, -140); arm(28, -190, 85, -140); }
  else if (a === 'pray') { arm(-28, -190, -6, -150); arm(28, -190, 6, -150); }
  else { arm(-28, -190, -44, -100); arm(28, -190, 44, -100); }
  if (o.halo !== false) circ(ctx, 0, -245, 52, null, '#e9bd58', 8);
  if (o.veil) {
    polygon(ctx, [[-44, -250], [-38, -292], [0, -302], [38, -292], [44, -250], [58, -170], [-58, -170]], o.veil, LEAD, 3);
    circ(ctx, 0, -246, 27, skin, '#573d39', 3);
  } else {
    circ(ctx, 0, -245, 34, skin, '#573d39', 4);
    ctx.fillStyle = o.hair || '#4a302a';
    ctx.beginPath(); ctx.arc(0, -250, 36, Math.PI * 1.02, Math.PI * 1.98); ctx.fill();
    if (o.beard) polygon(ctx, [[-30, -240], [-24, -200], [0, -188], [24, -200], [30, -240], [14, -226], [-14, -226]], o.beard, LEAD, 2);
  }
  circ(ctx, -11, -246, 3.5, '#3a2318', null);
  circ(ctx, 11, -246, 3.5, '#3a2318', null);
  ctx.restore();
  return { hx: x, hy: y - 245 * s, hr: 34 * s };
}

// 가슴 위까지만 보이는 인물 (최후의 만찬)
function bust(ctx, x, y, s, o = {}) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  polygon(ctx, [[-52, 0], [-48, -38], [-26, -64], [26, -64], [48, -38], [52, 0]], o.robe || '#2c6aa8', LEAD, 5);
  polygon(ctx, [[-10, -64], [0, -40], [10, -64]], 'rgba(255,240,200,0.55)', null);
  circ(ctx, 0, -96, 43, null, '#e9bd58', 7);
  circ(ctx, 0, -96, 30, '#e8b58c', '#573d39', 4);
  ctx.fillStyle = o.hair || '#4a302a';
  ctx.beginPath(); ctx.arc(0, -101, 31, Math.PI * 1.02, Math.PI * 1.98); ctx.fill();
  if (o.beard) polygon(ctx, [[-24, -92], [-18, -64], [0, -58], [18, -64], [24, -92], [10, -80], [-10, -80]], o.beard, LEAD, 2);
  circ(ctx, -10, -96, 3, '#3a2318', null);
  circ(ctx, 10, -96, 3, '#3a2318', null);
  ctx.restore();
}

function crown(ctx, x, y, s) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  burst(ctx, 0, 0, 60, 120, 18, 'rgba(255,240,170,0.75)', 5);
  polygon(ctx, [[-70, 26], [-70, -24], [-36, 2], [0, -44], [36, 2], [70, -24], [70, 26]], '#e8c24a', LEAD, 5);
  [[0, -46], [-70, -26], [70, -26]].forEach(([cx, cy]) => circ(ctx, cx, cy, 9, '#c0392b', LEAD, 3));
  ctx.fillStyle = '#3f6fd0'; ctx.fillRect(-56, 6, 112, 12);
  ctx.restore();
}

function tablet(ctx, x, y, w, h, rot) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
  ctx.beginPath();
  ctx.moveTo(-w / 2, h / 2); ctx.lineTo(-w / 2, -h / 2 + w / 2);
  ctx.arc(0, -h / 2 + w / 2, w / 2, Math.PI, 0);
  ctx.lineTo(w / 2, h / 2); ctx.closePath();
  ctx.fillStyle = '#ded6c2'; ctx.fill();
  ctx.strokeStyle = LEAD; ctx.lineWidth = 5; ctx.stroke();
  ctx.fillStyle = '#6a5a40';
  for (let i = 0; i < 5; i++) ctx.fillRect(-w / 2 + 14, -h / 2 + w / 2 + i * (h - w / 2 - 20) / 5, w - 28, 6);
  ctx.restore();
}

function guard(ctx, x, y, s, rot) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s, s);
  polygon(ctx, [[-48, 0], [48, 0], [30, -205], [-30, -205]], '#8a1f2e', LEAD, 5);
  polygon(ctx, [[-34, -150], [34, -150], [30, -120], [-30, -120]], '#c9ccd4', LEAD, 4);
  circ(ctx, 0, -245, 34, '#e8b58c', '#573d39', 4);
  ctx.beginPath(); ctx.arc(0, -250, 40, Math.PI, Math.PI * 2); ctx.closePath();
  ctx.fillStyle = '#c9ccd4'; ctx.fill(); ctx.strokeStyle = LEAD; ctx.lineWidth = 5; ctx.stroke();
  polygon(ctx, [[-8, -288], [8, -288], [14, -325], [-14, -325]], '#c0392b', LEAD, 3);
  ctx.strokeStyle = '#8a6a3a'; ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(70, 40); ctx.lineTo(70, -330); ctx.stroke();
  polygon(ctx, [[70, -330], [60, -360], [70, -400], [80, -360]], '#d6dde8', LEAD, 3);
  ctx.restore();
}

function olive(ctx, x, y, h, flip = 1) {
  ctx.save(); ctx.translate(x, y); ctx.scale(flip, 1);
  polygon(ctx, [[-34, 0], [34, 0], [18, -h * 0.45], [40, -h * 0.8], [10, -h], [-8, -h * 0.7], [-22, -h * 0.5]], '#4a3426', LEAD, 4);
  [[-60, -h, 70], [30, -h - 20, 80], [90, -h + 40, 62], [-110, -h + 60, 60], [10, -h + 70, 70]].forEach(([cx, cy, r]) => circ(ctx, cx, cy, r, '#6f8c6a', LEAD, 3));
  [[-30, -h - 10, 34], [60, -h + 10, 30]].forEach(([cx, cy, r]) => circ(ctx, cx, cy, r, '#8aa883', null));
  ctx.restore();
}

// ═══════════════ 장면 ═══════════════

// ── 제단 쪽 반원 창 5점 (왼쪽 → 오른쪽) ──
function sceneNativity(ctx) {
  hill(ctx, [[60, 1850], [60, 1380], [260, 1300], [512, 1400], [764, 1290], [964, 1380], [964, 1850]], '#2f7a52');
  glow(ctx, 512, 650, 360, 'rgba(255,240,170,0.55)');
  burst(ctx, 512, 650, 90, 240, 28, 'rgba(255,236,150,0.8)', 8);
  drawStar(ctx, 512, 650, 125, '#f7d66f');
  circ(ctx, 512, 650, 26, '#fff4c0', '#8d5a35', 4);
  beam(ctx, [[480, 760], [544, 760], [660, 1560], [364, 1560]], 'rgba(255,236,150,0.5)', 'rgba(255,236,150,0.05)');
  // 들판의 목동과 양
  person(ctx, 128, 1440, 0.4, { robe: '#8a5a2b', arms: 'up', halo: false });
  person(ctx, 896, 1430, 0.4, { robe: '#2f7a52', arms: 'up', halo: false, hair: '#7a5a3a' });
  lamb(ctx, 130, 1500, 0.28); lamb(ctx, 892, 1490, 0.28);
  // 마구간
  polygon(ctx, [[190, 1010], [834, 1010], [834, 1710], [190, 1710]], '#3a2418', LEAD, 6);
  glow(ctx, 512, 1500, 330, 'rgba(255,200,110,0.45)');
  polygon(ctx, [[150, 1710], [874, 1710], [904, 1850], [120, 1850]], '#c89a3a', LEAD, 5);
  for (let i = 0; i < 12; i++) { ctx.strokeStyle = 'rgba(120,80,20,0.7)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(160 + i * 62, 1730); ctx.lineTo(176 + i * 62, 1830); ctx.stroke(); }
  [[190, 1010, 40, 700], [794, 1010, 40, 700]].forEach(([x, y, w, h]) => polygon(ctx, [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], '#7a4a24', LEAD, 5));
  polygon(ctx, [[120, 1030], [512, 820], [904, 1030]], '#c89a3a', LEAD, 6);
  polygon(ctx, [[120, 1030], [512, 820], [904, 1030], [860, 1060], [512, 880], [164, 1060]], '#7a4a24', LEAD, 6);
  for (let i = 0; i < 7; i++) { ctx.strokeStyle = 'rgba(120,80,20,0.8)'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(512 - 360 + i * 120, 1010); ctx.lineTo(512 - 300 + i * 100, 880 + Math.abs(i - 3) * 20); ctx.stroke(); }
  // 성모와 요셉
  drawFigure(ctx, 270, 1710, 0.8, { robe: '#2455a3', light: '#7fb0e8', veil: '#f4f0e6', inner: '#f7f2e8', dark: '#16275a', hands: { l: R(-26, -310), r: R(26, -310) } });
  drawFigure(ctx, 754, 1710, 0.8, { robe: '#8a5a2b', light: '#d8a860', hair: '#5a3a2a', beard: '#5a3a2a', dark: '#3a2410', hands: { l: R(-90, -300), r: R(112, -300) },
    attr: (c) => { c.strokeStyle = '#8a6a3a'; c.lineWidth = 10; c.beginPath(); c.moveTo(130, 30); c.lineTo(130, -540); c.stroke(); } });
  // 구유와 아기 예수
  glow(ctx, 512, 1560, 190, 'rgba(255,244,180,0.85)');
  polygon(ctx, [[380, 1560], [644, 1560], [612, 1690], [412, 1690]], '#8a5a2b', LEAD, 5);
  ell(ctx, 512, 1560, 132, 24, 0, '#e8c24a', LEAD, 4);
  ell(ctx, 520, 1548, 70, 28, 0, '#f6f1e4', LEAD, 4);
  circ(ctx, 454, 1540, 28, '#f0c9a0', '#573d39', 4);
  circ(ctx, 454, 1540, 44, null, '#e9bd58', 6);
  circ(ctx, 446, 1538, 3, '#3a2318', null);
  burst(ctx, 454, 1540, 52, 90, 16, 'rgba(255,236,150,0.8)', 4);
}

function sceneLastSupper(ctx, rand) {
  glow(ctx, 512, 1180, 480, 'rgba(255,230,150,0.55)');
  burst(ctx, 512, 1180, 110, 460, 30, 'rgba(255,236,150,0.45)', 9);
  // 뒤의 아치 회랑
  polygon(ctx, [[70, 640], [954, 640], [954, 1290], [70, 1290]], '#6a1a28', LEAD, 6);
  [215, 512, 809].forEach((cx, i) => {
    const wd = i === 1 ? 150 : 125;
    ctx.beginPath(); ctx.moveTo(cx - wd, 1290); ctx.lineTo(cx - wd, 880); ctx.arc(cx, 880, wd, Math.PI, 0); ctx.lineTo(cx + wd, 1290); ctx.closePath();
    ctx.fillStyle = i === 1 ? '#2a4a9a' : '#1d3f8a'; ctx.fill(); ctx.strokeStyle = GOLD; ctx.lineWidth = 8; ctx.stroke();
    ctx.strokeStyle = LEAD; ctx.lineWidth = 4; ctx.stroke();
  });
  for (let i = 0; i < 4; i++) { const cx = 70 + [0, 1, 2, 3][i] * 295 + (i === 3 ? 0 : 0); polygon(ctx, [[cx - 14, 640], [cx + 14, 640], [cx + 14, 1290], [cx - 14, 1290]], '#b88a3a', LEAD, 4); }
  for (let i = 0; i < 9; i++) drawStar(ctx, 150 + i * 90, 700 + (i % 2) * 36, 11);
  // 열두 사도와 예수
  const robes = ['#2c6aa8', '#b82f3a', '#2f7a52', '#7a2a8a', '#d98a2b', '#2a8a8a', '#8a5a2b', '#5a6a8a', '#c0392b', '#3f9a58', '#4a4aa8', '#a8743a'];
  const hairs = ['#d9d5cd', '#4a302a', '#2a1f1a', '#7a5a3a'];
  const order = [0, 1, 2, 3, 4, 5, -1, 6, 7, 8, 9, 10, 11];
  order.forEach((k, i) => {
    const x = 512 + (i - 6) * 66;
    if (k < 0) return;
    bust(ctx, x, 1296, 0.78, { robe: robes[k], hair: hairs[k % 4], beard: k % 3 === 0 ? hairs[k % 4] : null });
  });
  bust(ctx, 512, 1296, 1.12, { robe: '#b82f3a', hair: '#5a3a28', beard: '#5a3a28' });
  circ(ctx, 512, 1296 - 96 * 1.12, 62, null, '#c0392b', 5); // 예수의 후광(십자 후광 느낌)
  // 식탁
  polygon(ctx, [[60, 1296], [964, 1296], [940, 1350], [84, 1350]], '#f1e8d0', LEAD, 5);
  polygon(ctx, [[84, 1350], [940, 1350], [912, 1580], [112, 1580]], '#e6dabc', LEAD, 5);
  for (let i = 0; i < 14; i++) { ctx.strokeStyle = 'rgba(150,120,70,0.5)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(110 + i * 62, 1352); ctx.quadraticCurveTo(116 + i * 62, 1470, 120 + i * 58, 1578); ctx.stroke(); }
  ctx.strokeStyle = GOLD; ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(112, 1580); ctx.lineTo(912, 1580); ctx.stroke();
  // 빵과 포도주 잔
  ell(ctx, 440, 1322, 46, 14, 0, '#d6a45a'); ell(ctx, 440, 1314, 38, 20, 0, '#e8c07a');
  ell(ctx, 596, 1330, 36, 8, 0, '#d9b85f');
  polygon(ctx, [[570, 1250], [622, 1250], [610, 1296], [582, 1296]], '#e0b73c', LEAD, 4);
  polygon(ctx, [[570, 1250], [622, 1250], [618, 1268], [574, 1268]], '#b8222f', LEAD, 3);
  polygon(ctx, [[592, 1296], [600, 1296], [600, 1324], [592, 1324]], '#d9b85f', LEAD, 3);
  [[300, 1326], [730, 1326]].forEach(([x, y]) => { ell(ctx, x, y, 40, 10, 0, '#e9e1d2'); circ(ctx, x, y - 8, 8, '#b8222f', LEAD, 2); });
  // 바닥 타일
  for (let r = 0; r < 4; r++) for (let c = 0; c < 8; c++) {
    const y = 1600 + r * 62; const x = 60 + c * 113 - (r % 2) * 56;
    drawGlassPiece(ctx, [[x, y], [x + 113, y], [x + 113, y + 62], [x, y + 62]], (r + c) % 2 ? '#8a5a2b' : '#d9b85f', rand() - 0.5);
  }
}

function sceneCrucifixion(ctx, rand) {
  glow(ctx, 512, 760, 360, 'rgba(255,170,100,0.35)');
  [[220, 640, 150, 50, '#3a1a5a'], [800, 600, 160, 52, '#2a1450'], [512, 560, 190, 44, '#5a1020'], [150, 820, 130, 40, '#5a1020'], [880, 820, 130, 42, '#3a1a5a']]
    .forEach(([x, y, rx, ry, c]) => ell(ctx, x, y, rx, ry, 0, c, LEAD, 4));
  circ(ctx, 800, 700, 44, '#8a3a3a', '#d9b85f', 5); // 어두워진 해
  ctx.beginPath(); ctx.arc(230, 720, 38, -Math.PI / 2, Math.PI / 2, true); ctx.quadraticCurveTo(212, 720, 230, 682); ctx.fillStyle = '#c8b6a0'; ctx.fill(); ctx.strokeStyle = LEAD; ctx.lineWidth = 4; ctx.stroke();
  // 갈바리아 언덕
  hill(ctx, [[60, 1850], [60, 1700], [300, 1590], [512, 1540], [724, 1590], [964, 1700], [964, 1850]], '#5a3a28');
  hill(ctx, [[300, 1590], [512, 1540], [724, 1590], [680, 1700], [340, 1700]], '#7a4e34', 1);
  // 십자가
  polygon(ctx, [[490, 570], [534, 570], [534, 1550], [490, 1550]], '#6a4426', LEAD, 6);
  polygon(ctx, [[240, 690], [784, 690], [784, 740], [240, 740]], '#6a4426', LEAD, 6);
  for (let i = 0; i < 6; i++) { ctx.strokeStyle = 'rgba(30,14,6,0.45)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(500 + i * 7, 600); ctx.lineTo(500 + i * 7, 1520); ctx.stroke(); }
  polygon(ctx, [[462, 560], [562, 560], [562, 598], [462, 598]], '#f1e8d0', LEAD, 4);
  text(ctx, 'INRI', 512, 580, 24, '#5a1020', '#f1e8d0');
  // 그리스도
  burst(ctx, 512, 676, 70, 130, 20, 'rgba(255,240,170,0.7)', 5);
  circ(ctx, 512, 676, 64, '#1d1740', '#e9bd58', 8);
  ctx.fillStyle = '#c0392b'; ctx.fillRect(504, 616, 16, 30); ctx.fillRect(504, 706, 16, 30); ctx.fillRect(452, 668, 30, 16); ctx.fillRect(542, 668, 30, 16);
  polygon(ctx, [[478, 735], [546, 735], [536, 985], [488, 985]], '#e0a97f', '#573d39', 4);
  ctx.lineCap = 'round'; ctx.strokeStyle = '#573d39'; ctx.lineWidth = 36; ctx.beginPath(); ctx.moveTo(488, 748); ctx.lineTo(262, 722); ctx.moveTo(536, 748); ctx.lineTo(762, 722); ctx.stroke();
  ctx.strokeStyle = '#e0a97f'; ctx.lineWidth = 30; ctx.beginPath(); ctx.moveTo(488, 748); ctx.lineTo(262, 722); ctx.moveTo(536, 748); ctx.lineTo(762, 722); ctx.stroke();
  circ(ctx, 252, 720, 16, '#e0a97f', '#573d39', 3); circ(ctx, 772, 720, 16, '#e0a97f', '#573d39', 3);
  circ(ctx, 262, 722, 6, '#b8222f', null); circ(ctx, 762, 722, 6, '#b8222f', null);
  circ(ctx, 512, 676, 38, '#e0a97f', '#573d39', 4);
  ctx.strokeStyle = '#2f7a44'; ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(512, 652, 40, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
  ctx.fillStyle = '#4a302a'; ctx.beginPath(); ctx.arc(512, 672, 40, Math.PI * 1.05, Math.PI * 1.95); ctx.fill();
  ctx.strokeStyle = '#583b36'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(494, 678); ctx.lineTo(506, 682); ctx.moveTo(530, 678); ctx.lineTo(518, 682); ctx.stroke();
  polygon(ctx, [[484, 965], [540, 965], [560, 1070], [512, 1100], [466, 1070]], '#f1ece0', LEAD, 4);
  polygon(ctx, [[490, 1075], [512, 1100], [534, 1075], [530, 1340], [496, 1340]], '#e0a97f', '#573d39', 4);
  ell(ctx, 512, 1350, 34, 16, 0, '#e0a97f', '#573d39', 4); circ(ctx, 512, 1350, 5, '#b8222f', null);
  [[540, 790], [524, 850]].forEach(([x, y]) => ell(ctx, x, y, 4, 9, 0, '#b8222f', null));
  // 성모 마리아와 사도 요한
  drawFigure(ctx, 250, 1640, 0.78, { robe: '#2455a3', light: '#7fb0e8', veil: '#f4f0e6', inner: '#f7f2e8', dark: '#16275a', hands: { l: R(-26, -310), r: R(26, -310) } });
  drawFigure(ctx, 774, 1640, 0.78, { robe: '#b82f3a', light: '#f0b06a', hair: '#7a5a3a', dark: '#5a1020', hands: { l: R(-110, -300), r: R(110, -300) } });
  for (let i = 0; i < 8; i++) drawStar(ctx, 100 + rand() * 820, 540 + rand() * 120, 6 + rand() * 6, '#b9a8d8');
}

function sceneResurrection(ctx, rand) {
  glow(ctx, 512, 1000, 560, 'rgba(255,250,210,0.9)');
  burst(ctx, 512, 1000, 120, 640, 40, 'rgba(255,255,255,0.55)', 10);
  burst(ctx, 512, 1000, 200, 640, 20, 'rgba(255,214,110,0.55)', 14);
  // 무덤: 바위와 동굴
  hill(ctx, [[60, 1850], [60, 1560], [260, 1400], [764, 1400], [964, 1560], [964, 1850]], '#7a6050', -1);
  hill(ctx, [[260, 1400], [764, 1400], [700, 1470], [330, 1470]], '#9a806a', -1);
  ctx.beginPath(); ctx.moveTo(212, 1860); ctx.lineTo(212, 1760); ctx.arc(512, 1760, 300, Math.PI, Math.PI * 2); ctx.lineTo(812, 1860); ctx.closePath();
  ctx.fillStyle = '#2a1f26'; ctx.fill(); ctx.strokeStyle = LEAD; ctx.lineWidth = 8; ctx.stroke();
  circ(ctx, 880, 1700, 92, '#a89886', LEAD, 6); circ(ctx, 880, 1700, 62, null, 'rgba(60,40,30,0.5)', 4); // 굴려 놓은 돌
  // 천사
  person(ctx, 170, 930, 0.5, { robe: '#f4f1ea', wings: '#ffffff', arms: 'up', light: '#fff' });
  person(ctx, 854, 930, 0.5, { robe: '#f4f1ea', wings: '#ffffff', arms: 'up', light: '#fff' });
  // 부활하신 예수
  drawFigure(ctx, 512, 1700, 1.12, { robe: '#f6f1e6', light: '#ffffff', dark: '#c9b89a', hair: '#5a3a28', beard: '#5a3a28', longHair: true, halo: 'cross', hands: { l: R(-112, -390), r: R(118, -330) },
    attr: (c) => {
      c.strokeStyle = '#8a6a3a'; c.lineWidth = 11; c.beginPath(); c.moveTo(118, 40); c.lineTo(118, -740); c.stroke();
      polygon(c, [[118, -740], [330, -706], [330, -566], [118, -600]], '#fbf8f0', LEAD, 5);
      c.fillStyle = '#c0392b'; c.fillRect(216, -690, 18, 110); c.fillRect(184, -646, 82, 18);
    } });
  // 놀란 로마 병사들
  guard(ctx, 230, 1760, 0.62, -1.3);
  guard(ctx, 790, 1770, 0.62, 1.3);
}

function scenePentecost(ctx) {
  glow(ctx, 512, 640, 420, 'rgba(255,170,90,0.6)');
  rayFan(ctx, 512, 600, 0.12 * Math.PI, 0.88 * Math.PI, 17, 1300, 'rgba(255,140,60,0.26)');
  dove(ctx, 512, 660, 1.5);
  // 사도 열두 명 (뒤 6명 / 앞 6명) + 가운데 성모
  const robes = ['#2c6aa8', '#b82f3a', '#2f7a52', '#7a2a8a', '#d98a2b', '#2a8a8a', '#8a5a2b', '#5a6a8a', '#c0392b', '#3f9a58', '#4a4aa8', '#a8743a'];
  const hair = ['#d9d5cd', '#4a302a', '#2a1f1a', '#7a5a3a'];
  const heads = [];
  [120, 262, 404, 620, 762, 904].forEach((x, i) => heads.push(person(ctx, x, 1290, 0.62, { robe: robes[i], hair: hair[i % 4], beard: i % 2 ? null : hair[i % 4], arms: 'up' })));
  [140, 284, 428, 596, 740, 884].forEach((x, i) => heads.push(person(ctx, x, 1600, 0.82, { robe: robes[i + 6], hair: hair[(i + 1) % 4], beard: i % 2 ? hair[i % 4] : null, arms: 'open' })));
  heads.push(drawFigureHead(ctx, 512, 1760, 0.9));
  // 머리 위의 불꽃 혀
  heads.forEach((h) => {
    ctx.strokeStyle = 'rgba(255,170,60,0.55)'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(512, 760); ctx.quadraticCurveTo((512 + h.hx) / 2, h.hy - 260, h.hx, h.hy - h.hr * 2.1); ctx.stroke();
    const fy = h.hy - h.hr * 2.5; const r = h.hr * 0.55;
    polygon(ctx, [[h.hx - r, fy + r * 1.4], [h.hx - r * 0.3, fy - r * 0.2], [h.hx, fy - r * 2.2], [h.hx + r * 0.4, fy - r * 0.2], [h.hx + r, fy + r * 1.4], [h.hx, fy + r * 0.8]], '#f09a30', LEAD, 3);
    polygon(ctx, [[h.hx - r * 0.5, fy + r], [h.hx, fy - r * 1.3], [h.hx + r * 0.5, fy + r]], '#f9e27a', null);
  });
}
function drawFigureHead(ctx, x, y, s) { // 성모 마리아 (오른쪽 큰 그림을 쓰지 않고 가볍게)
  drawFigure(ctx, x, y, s, { robe: '#2455a3', light: '#7fb0e8', veil: '#f4f0e6', inner: '#f7f2e8', halo: 'stars', dark: '#16275a', hands: { l: R(-26, -310), r: R(26, -310) } });
  return { hx: x, hy: y - 535 * s, hr: 61 * s };
}

// ── 양옆 벽 창 10점 (앞 칸 → 뒤 칸, 왼쪽 / 오른쪽 번갈아) ──
function sceneCreation(ctx, rand) {
  rayFan(ctx, 512, 440, 0.12 * Math.PI, 0.88 * Math.PI, 15, 1500, 'rgba(255,214,110,0.3)');
  for (let i = 0; i < 28; i++) {
    const x = 110 + rand() * 800; const y = 560 + rand() * 600;
    if (Math.abs(x - 512) < 100 && y < 940) continue;
    drawStar(ctx, x, y, 9 + rand() * 10);
  }
  ctx.beginPath(); ctx.arc(800, 680, 64, -Math.PI / 2, Math.PI / 2, true); ctx.quadraticCurveTo(762, 680, 800, 616);
  ctx.fillStyle = '#f7e9a8'; ctx.fill(); ctx.strokeStyle = LEAD; ctx.lineWidth = 5; ctx.stroke(); // 초승달
  swirl(ctx, 250, 1050, 3.3, 1, '#f2c24a');
  swirl(ctx, 790, 1330, 3.3, -1, '#f2c24a');
  glow(ctx, 512, 1200, 340);
  burst(ctx, 512, 1200, 112, 200, 24, 'rgba(255,236,150,0.8)', 7);
  circ(ctx, 512, 1200, 96, '#fff6c0', '#e9bd58', 8);
  circ(ctx, 512, 1200, 58, '#ffffff', null);
  circ(ctx, 250, 1580, 74, '#2a78c8', LEAD, 5);
  polygon(ctx, [[210, 1560], [250, 1530], [286, 1566], [262, 1604], [222, 1596]], '#3f9a58', null);
  ell(ctx, 250, 1580, 120, 22, -0.35, null, '#d9b85f', 6);
  circ(ctx, 800, 1650, 52, '#c0392b', LEAD, 5); ell(ctx, 800, 1650, 84, 14, 0.3, null, '#f2c24a', 5);
  circ(ctx, 700, 1500, 22, '#f2c24a', LEAD, 4);
  // 하늘에서 뻗은 하느님의 손
  ctx.save(); ctx.translate(512, 770); ctx.scale(1.55, 1.55); ctx.translate(-512, -770);
  polygon(ctx, [[478, 520], [546, 520], [562, 770], [462, 770]], '#fbf4dc', LEAD, 5);
  polygon(ctx, [[462, 740], [562, 740], [566, 782], [458, 782]], '#e9bd58', LEAD, 4);
  ell(ctx, 512, 818, 42, 46, 0, '#e8b58c', '#573d39', 4);
  [-2, -1, 0, 1, 2].forEach((k) => ell(ctx, 512 + k * 21, 868 + Math.abs(k) * 8 - (k === 0 ? 14 : 0), 9.5, k === 0 ? 46 : 34, k * 0.1, '#e8b58c', '#573d39', 3));
  ell(ctx, 466, 826, 10, 30, 0.7, '#e8b58c', '#573d39', 3);
  ctx.restore();
  cloud(ctx, 512, 560, 1.7, '#f4efe2');
}

function sceneAnnunciation(ctx, rand) {
  glow(ctx, 640, 640, 360, 'rgba(255,244,190,0.75)');
  beam(ctx, [[600, 700], [680, 700], [860, 1300], [640, 1300]], 'rgba(255,236,150,0.7)', 'rgba(255,236,150,0.08)');
  burst(ctx, 640, 640, 90, 200, 24, 'rgba(255,236,150,0.8)', 7);
  dove(ctx, 640, 650, 1.1);
  for (let i = 0; i < 8; i++) cloud(ctx, 100 + rand() * 820, 560 + rand() * 160, 0.55 + rand() * 0.4, 'rgba(255,255,255,0.8)');
  // 바닥 타일
  for (let r = 0; r < 3; r++) for (let c = 0; c < 8; c++) {
    const y = 1760 + r * 36; const x = 60 + c * 113 - (r % 2) * 56;
    drawGlassPiece(ctx, [[x, y], [x + 113, y], [x + 113, y + 36], [x, y + 36]], (r + c) % 2 ? '#b99a6a' : '#e6d8b4', rand() - 0.5);
  }
  drawFigure(ctx, 290, 1790, 1.3, { robe: '#f1ece0', light: '#ffffff', wings: '#dfe9ff', ws: 0.62, dark: '#9a9ab0', hair: '#c9a24a', hands: { l: R(-100, -250), r: R(112, -320) },
    attr: (c) => { lily(c, 112, -40, 600); } });
  drawFigure(ctx, 736, 1790, 1.3, { robe: '#2455a3', light: '#7fb0e8', veil: '#f4f0e6', inner: '#f7f2e8', dark: '#16275a', hands: { l: R(-30, -300), r: R(30, -300) } });
}

function sceneNoah(ctx, rand) {
  const cols = ['#d63a3a', '#f08a30', '#f2d03a', '#46a84c', '#3a8fd0', '#3f4fb0', '#8a4cb0'];
  glow(ctx, 512, 900, 360, 'rgba(255,248,200,0.5)');
  cols.forEach((c, i) => {
    const r = 380 - i * 28;
    ctx.lineCap = 'butt';
    ctx.beginPath(); ctx.arc(512, 1000, r, Math.PI, Math.PI * 2); ctx.strokeStyle = LEAD; ctx.lineWidth = 36; ctx.stroke();
    ctx.beginPath(); ctx.arc(512, 1000, r, Math.PI, Math.PI * 2); ctx.strokeStyle = c; ctx.lineWidth = 27; ctx.stroke();
  });
  for (let i = 0; i < 5; i++) cloud(ctx, i % 2 ? 130 : 890, 640 + i * 80, 0.6, '#ffffff');
  // 올리브 가지를 문 비둘기
  dove(ctx, 512, 905, 0.95);
  ctx.strokeStyle = '#3f7a44'; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(512 + 92 * 0.95, 905 - 14 * 0.95); ctx.quadraticCurveTo(630, 880, 660, 905); ctx.stroke();
  [[600, 884, 0.6], [630, 886, -0.5], [650, 902, 0.4]].forEach(([x, y, r]) => ell(ctx, x, y, 14, 7, r, '#6fa84a', LEAD, 2));
  wavyBand(ctx, 990, 14, '#6fd6d0', 0.5);
  wavyBand(ctx, 1150, 16, '#2bbdb8', 1.5);
  // 방주
  polygon(ctx, [[220, 1260], [804, 1260], [750, 1400], [290, 1400]], '#8a5a2b', LEAD, 6);
  for (let i = 1; i < 4; i++) { ctx.strokeStyle = 'rgba(40,20,8,0.6)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(228 + i * 6, 1260 + i * 35); ctx.lineTo(796 - i * 6, 1260 + i * 35); ctx.stroke(); }
  polygon(ctx, [[340, 1120], [684, 1120], [684, 1260], [340, 1260]], '#a8743a', LEAD, 6);
  polygon(ctx, [[310, 1120], [512, 1010], [714, 1120]], '#7a3a22', LEAD, 6);
  [420, 512, 604].forEach((x) => circ(ctx, x, 1190, 36, '#2a1a14', LEAD, 4));
  ell(ctx, 420, 1190, 18, 28, 0, '#e8c24a', LEAD, 3); circ(ctx, 420, 1180, 3, '#8a5a1a', null); circ(ctx, 421, 1198, 3, '#8a5a1a', null);
  circ(ctx, 512, 1190, 30, '#d9822b', LEAD, 3); circ(ctx, 512, 1194, 19, '#f0b860', LEAD, 2);
  circ(ctx, 604, 1190, 28, '#f7f3ea', LEAD, 3); ell(ctx, 604, 1196, 12, 15, 0, '#4a3c3a', LEAD, 2);
  [[330, 1330], [700, 1330]].forEach(([x, y]) => { circ(ctx, x, y, 16, '#f6f1e4', LEAD, 3); });
  wavyBand(ctx, 1340, 18, '#1b9aa8', 2.4);
  wavyBand(ctx, 1450, 20, '#2bbdb8', 3.2);
  wavyBand(ctx, 1570, 22, '#1b8fa5', 4.1);
  wavyBand(ctx, 1690, 22, '#3fd0c6', 5.0);
  wavyBand(ctx, 1790, 20, '#1b9aa8', 5.9);
}

function sceneBaptism(ctx, rand) {
  glow(ctx, 650, 700, 400, 'rgba(255,250,210,0.85)');
  beam(ctx, [[600, 540], [700, 540], [800, 1000], [500, 1000]], 'rgba(255,244,190,0.7)', 'rgba(255,244,190,0.05)');
  rayFan(ctx, 650, 640, 0.25 * Math.PI, 0.75 * Math.PI, 11, 700, 'rgba(255,240,170,0.35)');
  cloud(ctx, 220, 600, 1.5); cloud(ctx, 860, 580, 1.4); cloud(ctx, 120, 720, 1.0); cloud(ctx, 920, 700, 1.0); // 열린 하늘
  dove(ctx, 650, 700, 1.0);
  // 푸른 강과 언덕
  hill(ctx, [[60, 1850], [60, 900], [440, 900], [140, 1850]], '#3f9a58');
  hill(ctx, [[964, 1850], [964, 900], [600, 900], [900, 1850]], '#2f7a44', 1);
  polygon(ctx, [[440, 900], [600, 900], [900, 1850], [140, 1850]], '#2c83d0', LEAD, 6);
  for (let i = 0; i < 8; i++) { ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(500 - i * 8, 960 + i * 50); ctx.quadraticCurveTo(520, 980 + i * 50, 560 + i * 8, 960 + i * 50); ctx.stroke(); }
  [[120, 1200], [180, 1450], [880, 1250], [820, 1500]].forEach(([x, y]) => { ctx.strokeStyle = '#2f7a44'; ctx.lineWidth = 8; for (let k = -2; k <= 2; k++) { ctx.beginPath(); ctx.moveTo(x + k * 14, y + 60); ctx.lineTo(x + k * 24, y - 60 - Math.abs(k) * 10); ctx.stroke(); } });
  // 요한과 예수 (허리까지 물에 잠김)
  drawFigure(ctx, 390, 1560, 0.9, { robe: '#a8743a', light: '#e8c07a', hair: '#6a4a2a', beard: '#6a4a2a', longHair: true, dark: '#4a2e12', hands: { l: R(-100, -300), r: R(250, -560) } });
  drawFigure(ctx, 660, 1560, 0.9, { robe: '#f6f1e6', light: '#ffffff', dark: '#c9b89a', hair: '#5a3a28', beard: '#5a3a28', longHair: true, halo: 'cross', hands: { l: R(-30, -300), r: R(30, -300) } });
  shell(ctx, 612, 1040, 0.22);
  ctx.strokeStyle = '#7ab8e8'; ctx.lineWidth = 6; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(620, 1056); ctx.quadraticCurveTo(650, 1070, 662, 1086); ctx.stroke();
  ell(ctx, 662, 1098, 7, 11, 0, '#7ab8e8', LEAD, 2);
  polygon(ctx, [[300, 1420], [900, 1420], [1000, 1860], [120, 1860]], 'rgba(44,131,208,0.84)');
  for (let i = 0; i < 6; i++) { ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(310 + i * 10, 1440 + i * 46); ctx.quadraticCurveTo(540, 1420 + i * 46, 880, 1440 + i * 46); ctx.stroke(); }
}

function sceneMoses(ctx, rand) {
  rayFan(ctx, 512, 520, 0.2 * Math.PI, 0.8 * Math.PI, 13, 1400, 'rgba(255,190,70,0.45)');
  [[170, 600, 2.0, '#4a4660'], [850, 610, 2.0, '#4a4660'], [512, 520, 2.6, '#3c3856'], [90, 740, 1.2, '#5a5470'], [940, 740, 1.2, '#5a5470']].forEach(([x, y, s, c]) => cloud(ctx, x, y, s, c));
  hill(ctx, [[60, 1850], [360, 1090], [430, 1040], [594, 1040], [664, 1090], [964, 1850]], '#6a4a35');
  hill(ctx, [[430, 1040], [594, 1040], [664, 1090], [512, 1300]], '#8a6246', 1);
  hill(ctx, [[360, 1090], [430, 1040], [512, 1300]], '#4a3224', -1);
  drawFigure(ctx, 512, 1045, 0.78, { robe: '#2c6aa8', light: '#e8c26a', hair: '#e6e2da', beard: '#ece8e0', dark: '#16275a', hands: { l: R(-104, -300), r: R(104, -300) },
    attr: (c) => { tablet(c, -58, -290, 100, 150, -0.08); tablet(c, 58, -290, 100, 150, 0.08); } });
  // 불타는 떨기나무
  [[512, 1650, 90], [440, 1690, 70], [590, 1690, 72], [380, 1740, 56], [650, 1745, 56]].forEach(([x, y, r]) => circ(ctx, x, y, r, '#2f7a44', LEAD, 4));
  [[512, 1480, 70, 190, '#e8421c'], [440, 1520, 50, 140, '#f08a20'], [590, 1520, 52, 150, '#f08a20'], [380, 1590, 36, 100, '#f7d03a'], [650, 1590, 36, 100, '#f7d03a']].forEach(([x, y, w, h, c]) => {
    polygon(ctx, [[x - w, y + h * 0.5], [x - w * 0.4, y], [x, y - h * 0.6], [x + w * 0.5, y], [x + w, y + h * 0.5], [x, y + h * 0.35]], c, LEAD, 4);
    polygon(ctx, [[x - w * 0.4, y + h * 0.4], [x, y - h * 0.2], [x + w * 0.4, y + h * 0.4]], '#f9e27a', null);
  });
  glow(ctx, 512, 1580, 260, 'rgba(255,160,60,0.5)');
}

function sceneLoaves(ctx, rand) {
  glow(ctx, 512, 1000, 400, 'rgba(255,240,170,0.6)');
  hill(ctx, [[60, 1850], [60, 1300], [300, 1230], [512, 1290], [740, 1220], [964, 1300], [964, 1850]], '#3f9a58');
  hill(ctx, [[60, 1850], [60, 1520], [330, 1450], [700, 1470], [964, 1540], [964, 1850]], '#2f7a44', 1);
  // 예수와 바구니
  drawFigure(ctx, 512, 1380, 1.1, { robe: '#b82f3a', light: '#f0b06a', inner: '#f8efe0', hair: '#5a3a28', beard: '#5a3a28', longHair: true, halo: 'cross', dark: '#5a1020', hands: { l: R(-100, -230), r: R(100, -230) },
    attr: (c) => {
      polygon(c, [[-120, -240], [120, -240], [92, -110], [-92, -110]], '#b88a4a', LEAD, 5);
      for (let i = 0; i < 6; i++) { c.strokeStyle = 'rgba(70,40,10,0.55)'; c.lineWidth = 4; c.beginPath(); c.moveTo(-110 + i * 18, -236); c.lineTo(-86 + i * 15, -114); c.stroke(); }
      [[-76, -262], [-26, -272], [26, -272], [76, -262], [0, -300]].forEach(([x, y]) => { ell(c, x, y, 36, 24, 0, '#d6a45a', LEAD, 4); c.strokeStyle = 'rgba(120,70,20,0.7)'; c.lineWidth = 3; c.beginPath(); c.moveTo(x - 14, y - 8); c.lineTo(x + 14, y + 4); c.stroke(); });
      [[-130, -190, -0.4], [130, -190, 0.4]].forEach(([x, y, r]) => { ell(c, x, y, 42, 14, r, '#9db8d0', LEAD, 3); polygon(c, [[x + (x > 0 ? 40 : -40), y - 8], [x + (x > 0 ? 62 : -62), y - 24], [x + (x > 0 ? 62 : -62), y + 8]], '#9db8d0', LEAD, 3); });
    } });
  // 앉아 있는 군중
  const robes = ['#2c6aa8', '#7a2a8a', '#d98a2b', '#2f7a52', '#8a5a2b', '#5a6a8a', '#c0392b', '#2a8a8a'];
  [[1560, 0.5], [1670, 0.58], [1790, 0.66]].forEach(([y, s], row) => {
    const n = 6 - row + (row === 2 ? 1 : 0);
    for (let i = 0; i < n; i++) {
      const x = 130 + (i + (row % 2) * 0.4) * ((820) / (n - 0.6));
      person(ctx, x, y, s, { robe: robes[(i * 3 + row) % 8], hair: ['#2a1f1a', '#4a302a', '#7a5a3a', '#d9d5cd'][(i + row) % 4], arms: 'down', halo: false });
    }
  });
  for (let i = 0; i < 26; i++) circ(ctx, 80 + rand() * 860, 1330 + rand() * 120, 6, ['#f7d66f', '#e0556a', '#ffffff'][i % 3], LEAD, 2);
}

function sceneGethsemane(ctx, rand) {
  glow(ctx, 700, 840, 300, 'rgba(255,236,150,0.5)');
  for (let i = 0; i < 30; i++) drawStar(ctx, 100 + rand() * 820, 540 + rand() * 520, 7 + rand() * 9);
  olive(ctx, 150, 1840, 520, 1); olive(ctx, 880, 1840, 460, -1);
  hill(ctx, [[60, 1850], [60, 1700], [400, 1640], [700, 1650], [964, 1700], [964, 1850]], '#3a4a3a');
  // 천사와 황금 잔
  beam(ctx, [[660, 900], [740, 900], [620, 1330], [420, 1330]], 'rgba(255,236,150,0.55)', 'rgba(255,236,150,0.05)');
  drawFigure(ctx, 700, 1010, 0.72, { robe: '#f1ece0', light: '#ffffff', wings: '#dfe9ff', ws: 0.7, dark: '#9a9ab0', hair: '#c9a24a', hands: { l: R(-100, -300), r: R(-120, -240) },
    attr: (c) => { c.save(); c.translate(-130, -240); c.scale(0.9, 0.9); polygon(c, [[-40, -40], [40, -40], [30, 14], [10, 34], [-10, 34], [-30, 14]], '#e0b73c', LEAD, 5); polygon(c, [[-9, 34], [9, 34], [8, 80], [-8, 80]], '#d9b85f', LEAD, 4); ell(c, 0, 86, 34, 10, 0, '#d9b85f'); burst(c, 0, -10, 50, 90, 14, 'rgba(255,236,150,0.8)', 5); c.restore(); } });
  // 바위와 기도하는 예수
  polygon(ctx, [[520, 1640], [560, 1480], [680, 1420], [820, 1470], [860, 1640]], '#7a7a86', LEAD, 6);
  polygon(ctx, [[560, 1480], [680, 1420], [700, 1520], [600, 1560]], '#9a9aa6', LEAD, 4);
  ctx.save(); ctx.translate(430, 1650); ctx.scale(1.5, 1.5);
  polygon(ctx, [[-95, 0], [75, 0], [70, -90], [42, -250], [-35, -250], [-70, -110]], '#b82f3a', LEAD, 4);
  polygon(ctx, [[-10, -250], [20, -250], [30, -10], [-20, -10]], 'rgba(255,230,190,0.4)', null);
  ctx.lineCap = 'round'; ctx.strokeStyle = '#b82f3a'; ctx.lineWidth = 28; ctx.beginPath(); ctx.moveTo(30, -225); ctx.lineTo(112, -165); ctx.stroke();
  circ(ctx, 118, -160, 15, '#e8b58c', '#573d39', 3);
  circ(ctx, 14, -292, 54, null, '#e9bd58', 7);
  circ(ctx, 14, -292, 36, '#e8b58c', '#573d39', 4);
  ctx.fillStyle = '#5a3a28'; ctx.beginPath(); ctx.arc(10, -296, 38, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
  polygon(ctx, [[-28, -296], [-40, -240], [-24, -232], [-16, -280]], '#5a3a28', LEAD, 2);
  circ(ctx, 28, -292, 3, '#3a2318', null);
  ctx.restore();
}

function sceneAssumption(ctx, rand) {
  glow(ctx, 512, 1100, 520, 'rgba(255,248,210,0.9)');
  burst(ctx, 512, 1100, 150, 600, 36, 'rgba(255,255,255,0.5)', 10);
  for (let i = 0; i < 18; i++) drawStar(ctx, 100 + rand() * 820, 560 + rand() * 420, 7 + rand() * 8);
  // 위: 그리스도 / 아래: 마리아
  drawFigure(ctx, 512, 1000, 0.6, { robe: '#b82f3a', light: '#f0b06a', inner: '#f8efe0', hair: '#5a3a28', beard: '#5a3a28', longHair: true, halo: 'cross', dark: '#5a1020', hands: { l: R(-70, -70), r: R(70, -70) } });
  crown(ctx, 512, 1036, 0.5);
  drawFigure(ctx, 512, 1730, 1.0, { robe: '#2455a3', light: '#7fb0e8', veil: '#f4f0e6', inner: '#f7f2e8', halo: 'stars', dark: '#16275a', hands: { l: R(-122, -330), r: R(122, -330) } });
  // 천사 합창대
  [[160, 1250], [864, 1250], [190, 1530], [834, 1530], [140, 960], [884, 960]].forEach(([x, y], i) => person(ctx, x, y, 0.5, { robe: i % 2 ? '#f4f1ea' : '#cfe0ff', wings: '#ffffff', arms: i % 3 ? 'up' : 'open', light: '#fff' }));
  [[300, 1200], [724, 1200], [300, 1500], [724, 1500]].forEach(([x, y]) => { circ(ctx, x, y, 22, '#f0c9a0', '#573d39', 3); polygon(ctx, [[x - 20, y + 6], [x - 70, y - 20], [x - 60, y + 24]], '#ffffff', LEAD, 3); polygon(ctx, [[x + 20, y + 6], [x + 70, y - 20], [x + 60, y + 24]], '#ffffff', LEAD, 3); });
  [[140, 1700, 1.6], [400, 1780, 1.9], [680, 1780, 1.9], [880, 1710, 1.6], [512, 1810, 2.2]].forEach(([x, y, s]) => cloud(ctx, x, y, s));
}

function sceneKim(ctx, rand) {
  glow(ctx, 512, 1000, 480, 'rgba(255,246,200,0.8)');
  burst(ctx, 512, 1000, 160, 520, 30, 'rgba(255,236,150,0.4)', 9);
  hill(ctx, [[60, 1850], [60, 1640], [260, 1560], [470, 1680], [700, 1560], [964, 1650], [964, 1850]], '#4a7a6a');
  hill(ctx, [[60, 1850], [60, 1740], [320, 1700], [640, 1750], [964, 1720], [964, 1850]], '#2f5f4a', 1);
  // 전통 창살·완자 무늬 띠
  [[96, 150], [874, 928]].forEach(([x0, x1]) => {
    polygon(ctx, [[x0, 600], [x1, 600], [x1, 1800], [x0, 1800]], 'rgba(120,40,40,0.35)', LEAD, 5);
    for (let y = 620; y < 1780; y += 40) {
      ctx.strokeStyle = 'rgba(233,197,110,0.85)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke();
      const mx = (x0 + x1) / 2;
      polygon(ctx, [[mx, y + 6], [mx + 12, y + 20], [mx, y + 34], [mx - 12, y + 20]], '#d8b65e', LEAD, 2);
    }
    ctx.beginPath(); ctx.moveTo((x0 + x1) / 2, 600); ctx.lineTo((x0 + x1) / 2, 1800); ctx.strokeStyle = 'rgba(233,197,110,0.85)'; ctx.lineWidth = 3; ctx.stroke();
  });
  ctx.save(); ctx.translate(512, 1790); ctx.scale(1.6, 1.6);
  // 후광
  burst(ctx, 0, -570, 90, 150, 28, 'rgba(255,236,150,0.8)', 6);
  circ(ctx, 0, -570, 96, null, '#e9bd58', 12); circ(ctx, 0, -570, 112, null, '#302536', 5);
  // 흰 도포
  const g = ctx.createLinearGradient(-130, -450, 130, 0);
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.5, '#efe9dc'); g.addColorStop(1, '#bdb6a8');
  ctx.fillStyle = g; ctx.beginPath();
  ctx.moveTo(-50, -450); ctx.quadraticCurveTo(-110, -430, -118, -330); ctx.lineTo(-150, -6); ctx.quadraticCurveTo(0, 22, 150, -6); ctx.lineTo(118, -330); ctx.quadraticCurveTo(110, -430, 50, -450); ctx.closePath();
  ctx.fill(); ctx.strokeStyle = '#292432'; ctx.lineWidth = 7; ctx.stroke();
  for (let i = 0; i < 8; i++) { const x = -105 + i * 30; ctx.strokeStyle = 'rgba(90,80,70,0.32)'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(x, -330); ctx.quadraticCurveTo(x - 10, -170, x + (i % 2 ? 10 : -8), -14); ctx.stroke(); }
  // 깃(옷깃)과 고름·허리띠
  ctx.strokeStyle = '#1f2f5a'; ctx.lineWidth = 12; ctx.beginPath(); ctx.moveTo(-36, -452); ctx.lineTo(10, -330); ctx.moveTo(36, -452); ctx.lineTo(-6, -330); ctx.stroke();
  ctx.strokeStyle = '#1f2f5a'; ctx.lineWidth = 14; ctx.beginPath(); ctx.moveTo(-118, -270); ctx.lineTo(118, -270); ctx.stroke();
  ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(10, -330); ctx.lineTo(-30, -250); ctx.moveTo(-6, -330); ctx.lineTo(40, -240); ctx.stroke();
  // 큰 소매와 손
  polygon(ctx, [[-100, -400], [-190, -330], [-215, -190], [-120, -205], [-92, -300]], '#f6f1e6', '#292432', 6);
  polygon(ctx, [[100, -400], [190, -330], [215, -190], [120, -205], [92, -300]], '#f6f1e6', '#292432', 6);
  // 붉은 순교자 영대
  [-1, 1].forEach((sd) => {
    polygon(ctx, [[sd * 26, -452], [sd * 62, -440], [sd * 66, -20], [sd * 30, -20]], '#c0392b', '#2a1a1a', 5);
    for (let k = 0; k < 4; k++) { ctx.fillStyle = GOLD; ctx.fillRect(sd * 46 - 3, -400 + k * 90, 6, 26); ctx.fillRect(sd * 46 - 11, -388 + k * 90, 22, 6); }
    ctx.fillStyle = GOLD; for (let k = 0; k < 6; k++) ctx.fillRect(sd * 30 + (sd > 0 ? 0 : -4) + k * sd * 6, -20, 3, 14);
  });
  // 십자가(오른손)와 야자나무 가지(왼손)
  ctx.strokeStyle = '#8a6a3a'; ctx.lineWidth = 12; ctx.beginPath(); ctx.moveTo(176, -120); ctx.lineTo(176, -520); ctx.stroke();
  cross(ctx, 176, -470, 30, 130, '#d9b85f');
  circ(ctx, 176, -130, 17, '#e8b58c', '#573d39', 3);
  palm(ctx, -170, -150, 460);
  circ(ctx, -170, -150, 17, '#e8b58c', '#573d39', 3);
  // 얼굴
  const f = ctx.createRadialGradient(-20, -560, 8, 0, -540, 78);
  f.addColorStop(0, '#ffe2b9'); f.addColorStop(1, '#d09a76');
  ctx.fillStyle = f; ctx.beginPath(); ctx.ellipse(0, -535, 58, 72, 0, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = '#392b31'; ctx.lineWidth = 5; ctx.stroke();
  ctx.fillStyle = '#1f1a1a'; ctx.beginPath(); ctx.moveTo(-60, -545); ctx.quadraticCurveTo(-64, -600, 0, -602); ctx.quadraticCurveTo(64, -600, 60, -545); ctx.quadraticCurveTo(30, -575, 0, -572); ctx.quadraticCurveTo(-30, -575, -60, -545); ctx.fill();
  ctx.strokeStyle = '#583b36'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-25, -532); ctx.quadraticCurveTo(-15, -540, -7, -532); ctx.moveTo(8, -532); ctx.quadraticCurveTo(18, -540, 27, -532); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, -520); ctx.lineTo(-5, -500); ctx.lineTo(5, -497); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-12, -478); ctx.quadraticCurveTo(0, -470, 13, -478); ctx.stroke();
  // 갓 (검은 차양 + 원통형 모자)
  ell(ctx, 0, -592, 124, 28, 0, 'rgba(25,22,30,0.88)', LEAD, 5);
  polygon(ctx, [[-50, -592], [50, -592], [44, -700], [-44, -700]], 'rgba(30,26,36,0.92)', LEAD, 5);
  ell(ctx, 0, -700, 44, 12, 0, '#3a3440', LEAD, 4);
  ctx.strokeStyle = '#c0392b'; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(-50, -600); ctx.quadraticCurveTo(-60, -520, -50, -470); ctx.moveTo(50, -600); ctx.quadraticCurveTo(60, -520, 50, -470); ctx.stroke();
  ctx.restore();
}

function sceneShepherd(ctx, rand) {
  glow(ctx, 512, 900, 460, 'rgba(255,230,150,0.7)');
  circ(ctx, 512, 880, 130, '#ffe9a0', '#e8a030', 6);
  burst(ctx, 512, 880, 150, 330, 28, 'rgba(255,214,110,0.55)', 8);
  hill(ctx, [[60, 1850], [60, 1440], [330, 1360], [700, 1380], [964, 1450], [964, 1850]], '#5fae5a');
  hill(ctx, [[60, 1850], [60, 1600], [400, 1520], [964, 1600], [964, 1850]], '#3f9a58', 1);
  // 어깨에 어린 양을 멘 선한 목자
  drawFigure(ctx, 512, 1560, 1.3, { robe: '#2f7a52', light: '#e8d58a', hair: '#5a3a22', beard: '#5a3a22', longHair: true, halo: 'cross', dark: '#0f3a24', hands: { l: R(-118, -318), r: R(112, -330) },
    mid: (c) => {
      ell(c, 0, -442, 142, 40, 0, '#f7f3ea', LEAD, 5);
      circ(c, -64, -470, 28, '#f7f3ea', LEAD, 3); circ(c, 54, -476, 30, '#f7f3ea', LEAD, 3); circ(c, -10, -482, 32, '#f7f3ea', LEAD, 3);
      ell(c, -150, -420, 26, 22, 0.3, '#efe6d6', LEAD, 4); ell(c, -166, -444, 8, 18, -0.5, '#efe6d6', LEAD, 3); circ(c, -156, -424, 4, '#222', null);
      c.lineCap = 'round'; c.strokeStyle = '#4a3c3a'; c.lineWidth = 12;
      c.beginPath(); c.moveTo(-108, -430); c.lineTo(-118, -318); c.moveTo(106, -430); c.lineTo(112, -330); c.stroke();
      circ(c, -118, -318, 24, '#e8b58c', '#573d39', 4); circ(c, 112, -330, 24, '#e8b58c', '#573d39', 4);
    },
    attr: (c) => { c.strokeStyle = '#8a6a3a'; c.lineWidth = 11; c.beginPath(); c.moveTo(160, 30); c.lineTo(160, -620); c.arc(110, -620, 50, 0, Math.PI, true); c.stroke(); } });
  // 양 떼와 들꽃
  [[170, 1640, 0.34], [330, 1720, 0.4], [700, 1730, 0.4], [850, 1650, 0.34], [250, 1800, 0.42], [790, 1810, 0.42]].forEach(([x, y, s]) => lamb(ctx, x, y, s));
  for (let i = 0; i < 44; i++) circ(ctx, 80 + rand() * 860, 1420 + rand() * 400, 6, ['#f7d66f', '#e0556a', '#ffffff', '#c4b5fd'][i % 4], LEAD, 2);
}

// ═══════════════ 장미창 (성령과 천상의 장미창) ═══════════════
function sector(ctx, r0, r1, a0, a1) {
  ctx.beginPath();
  ctx.arc(0, 0, r1, a0, a1);
  ctx.arc(0, 0, r0, a1, a0, true);
  ctx.closePath();
}

export function createRoseWindowCanvas(size = 1024) {
  const canvas = document.createElement('canvas');
  canvas.width = size; canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.save();
  ctx.translate(size / 2, size / 2);
  ctx.scale(size / 1024, size / 1024);
  const rand = seeded(0x7a11);
  const RUBY = '#b3202f'; const COBALT = '#1f4fa3'; const EMERALD = '#1f8a4c'; const AMBER = '#e8a928'; const CREAM = '#f4ecd0';
  ctx.fillStyle = '#171923'; ctx.fillRect(-512, -512, 1024, 1024);

  // 1) 바깥 고리: 루비·코발트 유리 24조각
  for (let i = 0; i < 24; i++) {
    const a0 = (i / 24) * Math.PI * 2; const a1 = ((i + 1) / 24) * Math.PI * 2;
    sector(ctx, 430, 504, a0, a1);
    ctx.fillStyle = i % 2 ? COBALT : RUBY; ctx.fill(); ctx.strokeStyle = LEAD; ctx.lineWidth = 6; ctx.stroke();
    const am = (a0 + a1) / 2;
    circ(ctx, Math.cos(am) * 468, Math.sin(am) * 468, 12, i % 2 ? AMBER : CREAM, LEAD, 3);
  }
  // 2) 천사의 날개 고리: 깃털 부채 12개
  ctx.fillStyle = '#3a1a4a'; sector(ctx, 318, 430, 0, Math.PI * 2); ctx.fill();
  for (let i = 0; i < 12; i++) {
    ctx.save(); ctx.rotate((i / 12) * Math.PI * 2);
    const cols = [CREAM, AMBER, '#6aa8e8', AMBER, CREAM];
    for (let k = -2; k <= 2; k++) {
      ctx.save(); ctx.rotate(k * 0.115);
      ctx.beginPath(); ctx.moveTo(0, -330); ctx.quadraticCurveTo(-28, -380, -14, -418); ctx.quadraticCurveTo(0, -430, 14, -418); ctx.quadraticCurveTo(28, -380, 0, -330); ctx.closePath();
      ctx.fillStyle = cols[k + 2]; ctx.fill(); ctx.strokeStyle = LEAD; ctx.lineWidth = 5; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, -340); ctx.lineTo(0, -412); ctx.strokeStyle = 'rgba(80,60,30,0.5)'; ctx.lineWidth = 2; ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }
  // 3) 꽃 고리: 에메랄드·루비 꽃잎
  ctx.fillStyle = '#16355a'; sector(ctx, 210, 322, 0, Math.PI * 2); ctx.fill();
  for (let i = 0; i < 12; i++) {
    ctx.save(); ctx.rotate((i / 12) * Math.PI * 2);
    drawGlassPiece(ctx, [[-34, -222], [-46, -270], [-22, -312], [0, -318], [22, -312], [46, -270], [34, -222], [0, -234]], i % 2 ? EMERALD : RUBY, rand() - 0.5);
    circ(ctx, 0, -272, 11, AMBER, LEAD, 3);
    ctx.restore();
    ctx.save(); ctx.rotate(((i + 0.5) / 12) * Math.PI * 2);
    drawGlassPiece(ctx, [[-16, -230], [0, -262], [16, -230], [0, -216]], COBALT, 0);
    ctx.restore();
  }
  // 4) 성스러운 기하학: 두 개의 삼각형(별)
  ctx.fillStyle = '#1d3f8a'; ctx.beginPath(); ctx.arc(0, 0, 214, 0, Math.PI * 2); ctx.fill();
  [0, Math.PI].forEach((rot, k) => {
    const pts = [0, 1, 2].map((j) => { const a = rot - Math.PI / 2 + (j * Math.PI * 2) / 3; return [Math.cos(a) * 200, Math.sin(a) * 200]; });
    drawGlassPiece(ctx, pts, k ? '#8a2a5a' : '#2a68b5', k ? -0.5 : 0.5);
  });
  ctx.strokeStyle = GOLD; ctx.lineWidth = 6;
  [0, Math.PI].forEach((rot) => { ctx.beginPath(); for (let j = 0; j <= 3; j++) { const a = rot - Math.PI / 2 + (j * Math.PI * 2) / 3; const px = Math.cos(a) * 200, py = Math.sin(a) * 200; if (j === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py); } ctx.stroke(); });
  // 5) 중앙: 흰 비둘기(성령)와 후광
  ctx.fillStyle = '#25223a'; ctx.beginPath(); ctx.arc(0, 0, 150, 0, Math.PI * 2); ctx.fill();
  glow(ctx, 0, 0, 160, 'rgba(255,252,220,0.95)');
  burst(ctx, 0, 0, 100, 148, 32, 'rgba(255,224,130,0.85)', 6);
  dove(ctx, 0, 6, 1.25);
  circ(ctx, 0, 0, 150, null, '#d7b86e', 7);
  // 6) 납선(리드) 뼈대
  ctx.strokeStyle = 'rgba(25,22,34,0.95)';
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(Math.cos(a) * 150, Math.sin(a) * 150); ctx.lineTo(Math.cos(a) * 504, Math.sin(a) * 504); ctx.stroke();
  }
  [150, 214, 322, 430].forEach((r) => { ctx.lineWidth = 9; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke(); });
  ctx.lineWidth = 16; ctx.beginPath(); ctx.arc(0, 0, 504, 0, Math.PI * 2); ctx.stroke();
  // 7) 쏟아지는 햇빛
  ctx.globalCompositeOperation = 'screen';
  for (let i = 0; i < 200; i++) {
    const a = rand() * Math.PI * 2; const r = Math.sqrt(rand()) * 500;
    ctx.fillStyle = `rgba(255,244,205,${0.08 + rand() * 0.2})`;
    ctx.beginPath(); ctx.arc(Math.cos(a) * r, Math.sin(a) * r, 1 + rand() * 2.4, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.restore();
  return canvas;
}

export function createRoseWindowTexture(size = 1024) {
  const tex = new THREE.CanvasTexture(createRoseWindowCanvas(size));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  swapInImage(tex, 'rose');
  return tex;
}

// ═══════════════ 창 목록 ═══════════════
// 창 번호: 0~4 = 제단 쪽 반원 창(왼쪽 → 오른쪽), 5~14 = 양옆 벽 창 (앞 칸부터 왼쪽/오른쪽 번갈아)
const WINDOWS = [
  { title: '예수 탄생', pal: ['#14245a', '#1f3a8a', '#2c4fa0', '#3a5aa8', '#d9a63a'], draw: sceneNativity },
  { title: '최후의 만찬', pal: ['#7a1f2e', '#a3283a', '#1d3f8a', '#d9b85f'], draw: sceneLastSupper },
  { title: '십자가형', pal: ['#5a1020', '#8a1f2e', '#3a1a5a', '#1a1040', '#c0392b'], draw: sceneCrucifixion },
  { title: '예수 부활', pal: ['#fff1b0', '#ffe08a', '#fff8d0', '#f9c74f', '#ffffff'], draw: sceneResurrection },
  { title: '성령 강림', pal: ['#7a1220', '#b8222f', '#d8573f', '#f09a30', '#2c4fa0'], draw: scenePentecost },
  { title: '천지창조', pal: ['#101a44', '#1b2b69', '#26408a', '#142257', '#4c3a8f'], draw: sceneCreation },
  { title: '수태고지', pal: ['#2f5fb0', '#4a7cd0', '#7fa4e8', '#fde9b0', '#3a6ab8'], draw: sceneAnnunciation },
  { title: '노아의 방주와 무지개', pal: ['#8fd0f0', '#b9e2f5', '#e8f4d0', '#fde7a0'], draw: sceneNoah },
  { title: '예수님의 세례', pal: ['#bfe3f5', '#e8f6ff', '#fff3c4', '#9fd0e8'], draw: sceneBaptism },
  { title: '모세와 십계명', pal: ['#2a2a4a', '#3a3a62', '#52406a', '#6a4a50', '#8a5a40'], draw: sceneMoses },
  { title: '오병이어의 기적', pal: ['#8fd0f0', '#b9e2f5', '#fde7a0', '#f4d36b'], draw: sceneLoaves },
  { title: '겟세마네의 기도', pal: ['#0a1236', '#14245a', '#1d2f75', '#2a1a5a', '#142257'], draw: sceneGethsemane },
  { title: '성모 승천과 대관', pal: ['#2c4fa0', '#6a8ad8', '#9db8f0', '#ffffff', '#f4e4a0'], draw: sceneAssumption },
  { title: '순교자 김대건 안드레아', pal: ['#bfd8e8', '#e8dcc0', '#f4ede0', '#a9c4d8'], draw: sceneKim },
  { title: '선한 목자', pal: ['#f9c74f', '#f8961e', '#f3722c', '#fde68a', '#f4a259'], draw: sceneShepherd },
];
export const WINDOW_COUNT = WINDOWS.length; // 15 (장미창은 따로)
export const WINDOW_TITLES = WINDOWS.map((w) => w.title);

// ───────── 창 하나 그리기 ─────────
export function createWindowCanvas(index, scale = GLASS_SCALE) {
  const spec = WINDOWS[index % WINDOWS.length];
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(W * scale);
  canvas.height = Math.round(H * scale);
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  const rand = seeded(0x51a7 + index * 7919);
  const variant = index;
  const pal = spec.pal;

  ctx.fillStyle = '#171b2b';
  ctx.fillRect(0, 0, W, H);
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, pal[0]); bg.addColorStop(0.56, pal[2 % pal.length]); bg.addColorStop(1, pal[pal.length - 1]);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  drawRosette(ctx, W / 2, 245, 190, variant, rand);

  // 고딕 차양과 보석 조각
  ctx.beginPath();
  ctx.moveTo(90, 430); ctx.quadraticCurveTo(W / 2, 260, W - 90, 430);
  ctx.lineTo(W - 135, 510); ctx.quadraticCurveTo(W / 2, 370, 135, 510);
  ctx.closePath();
  const canopy = ctx.createLinearGradient(0, 300, 0, 520);
  canopy.addColorStop(0, '#e9c56e'); canopy.addColorStop(0.5, '#3b6f9b'); canopy.addColorStop(1, '#b9483e');
  ctx.fillStyle = canopy; ctx.fill();
  ctx.strokeStyle = '#211f2c'; ctx.lineWidth = 9; ctx.stroke();
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 9; col++) {
      const x = 100 + (col * (W - 200)) / 8;
      const y = 400 + row * 38;
      const r = 16 + rand() * 5;
      polygon(ctx, [[x, y - r], [x + r, y], [x, y + r], [x - r, y]],
        ['#e8bd56', '#b9443e', '#2c80ad', '#4c9d91'][Math.floor(rand() * 4)], '#252231', 4);
    }
  }

  skyPieces(ctx, rand, pal, variant, 520, 1860); // 장면 바탕 유리 조각 (차양 아래부터)
  spec.draw(ctx, rand);
  banner(ctx, spec.title);

  // 양옆 색유리 띠
  const border = ['#d9ad4f', '#b7473e', '#286fa5', '#41958d', '#e7dca8'];
  for (let side = 0; side < 2; side++) {
    const x = side ? W - 34 : 34;
    for (let y = 430; y < H - 30; y += 48) {
      drawGlassPiece(ctx, [[x - 16, y], [x + 16, y + 8], [x + 16, y + 43], [x - 16, y + 35]], border[Math.floor(rand() * border.length)], rand() - 0.5);
    }
  }
  drawLeadNetwork(ctx, variant, rand);
  drawGothicFrame(ctx);

  ctx.save(); // 유리의 반짝임
  ctx.globalCompositeOperation = 'screen';
  for (let i = 0; i < 170; i++) {
    ctx.fillStyle = `rgba(255,244,205,${0.08 + rand() * 0.18})`;
    ctx.beginPath(); ctx.arc(55 + rand() * (W - 110), 330 + rand() * (H - 370), 1 + rand() * 2.2, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
  return canvas;
}

export function createWindowTexture(index, scale = GLASS_SCALE) {
  const tex = new THREE.CanvasTexture(createWindowCanvas(index, scale));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4; // 8 은 휴대폰에서 비싸고 눈에 띄는 차이가 거의 없음
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  swapInImage(tex, `w${String(index).padStart(2, '0')}`);
  return tex;
}

// 외부 PNG/WebP 로 바꿔 끼우고 싶을 때 (AI 로 만든 그림 파일 등)
export function loadStainedGlassTexture(url, options = {}) {
  const loader = options.loader || new THREE.TextureLoader();
  return new Promise((resolve, reject) => {
    loader.load(url, (texture) => {
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
      texture.anisotropy = options.anisotropy ?? 8;
      texture.generateMipmaps = true;
      texture.minFilter = THREE.LinearMipmapLinearFilter;
      texture.magFilter = THREE.LinearFilter;
      resolve(texture);
    }, undefined, (error) => reject(new Error(`Failed to load stained-glass texture "${url}": ${error?.message || error}`)));
  });
}
