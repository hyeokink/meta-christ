import * as THREE from 'three';

// =============================================================
// 성당 스테인드글라스 — 창마다 다른 천주교 성화 15점
//  · 납선·유리 조각·고딕 틀·장미창 그리기 도구는 업로드해 주신 고도화 코드를 그대로 바탕으로 썼습니다.
//  · 모든 그림은 가로 1024 × 세로 2048 '설계 좌표'로 그리고, 실제 캔버스는 GLASS_SCALE 배율로 줄여 만듭니다.
//    (15장 × 1024×2048 은 모바일 메모리에 무거워서 기본 0.5 = 512×1024. 선명하게 하려면 1 로.)
//  · 창 번호: 0~4 = 제단 쪽 반원 창 5개, 5~14 = 양옆 벽 창 10개 (cathedral.js 가 순서대로 씀)
// =============================================================

export const GLASS_SCALE = 0.5;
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

// ───────── 배경 분위기 (하늘·산·계단 색) ─────────
const THEMES = {
  day: { sky: ['#174f91', '#267db0', '#5aa8c1', '#b9d6d2', '#f2c66c', '#e78b58'], mount: ['#315b78', '#477b79', '#39704f'], stairs: ['#71918c', '#9bb3a4'], sun: '#f7d66f', rays: true, bg: ['#102e61', '#2c83a8', '#f3c76c'] },
  gold: { sky: ['#8a5a12', '#c58a1e', '#e8b73c', '#f4d36b', '#f9e7a0', '#d79a2e'], mount: ['#8a5a20', '#a8742a', '#c0922f'], stairs: ['#b98a3a', '#d8b25a'], sun: '#fff1b0', rays: true, bg: ['#6a4308', '#c58a1e', '#f9e7a0'] },
  night: { sky: ['#101a44', '#1b2b69', '#26408a', '#3a5aa8', '#142257', '#4c3a8f'], mount: ['#1c2c5a', '#26407a', '#2e4a6a'], stairs: ['#4a5a8a', '#6a7aaa'], sun: '#f3f0d8', rays: false, stars: true, bg: ['#0a1236', '#1d2f75', '#4c5da8'] },
  dawn: { sky: ['#5a2a6a', '#a14b78', '#e07a5f', '#f2a65a', '#f7d08a', '#8c3b6e'], mount: ['#5a2f5a', '#8a4a5a', '#6a5a3a'], stairs: ['#a07a6a', '#c9a58a'], sun: '#ffe29a', rays: true, bg: ['#34285f', '#a14b78', '#f7d08a'] },
  green: { sky: ['#1f5a3a', '#2d7a4a', '#4a9a5a', '#7ab86a', '#3a6a4a', '#a6c874'], mount: ['#2a5a4a', '#3a7a4a', '#5a8a3a'], stairs: ['#6a8a5a', '#9ab07a'], sun: '#fff0a0', rays: true, bg: ['#123a26', '#2d7a4a', '#c9e0a0'] },
  red: { sky: ['#6a1220', '#9a1f2e', '#c0392b', '#d8573f', '#8a2030', '#e07050'], mount: ['#5a1a2a', '#7a2a2a', '#4a2a2a'], stairs: ['#8a4a4a', '#b87a6a'], sun: '#ffd27a', rays: true, bg: ['#3a0a14', '#9a1f2e', '#f0a070'] },
};

function drawStar(ctx, x, y, r, fill = GOLD) {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.42 : r;
    pts.push([x + Math.cos(a) * rr, y + Math.sin(a) * rr]);
  }
  polygon(ctx, pts, fill, LEAD, 3);
}

function drawLandscape(ctx, variant, rand, theme) {
  // 하늘 유리 조각
  for (let row = 0; row < 7; row++) {
    const y0 = 300 + row * 118;
    for (let col = 0; col < 5; col++) {
      const x0 = col * (W / 5);
      const x1 = (col + 1) * (W / 5);
      const drift = (rand() - 0.5) * 42;
      drawGlassPiece(ctx, [[x0, y0], [x1, y0 + drift], [x1, y0 + 118], [x0, y0 + 118 - drift]],
        theme.sky[(row + col + variant) % theme.sky.length], rand() - 0.5);
    }
  }
  // 빛(해/달)
  const sx = variant % 2 ? W * 0.28 : W * 0.72;
  const sy = 600;
  const glow = ctx.createRadialGradient(sx, sy, 12, sx, sy, 250);
  glow.addColorStop(0, 'rgba(255,246,190,0.52)');
  glow.addColorStop(1, 'rgba(255,232,150,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(sx - 250, sy - 250, 500, 500);
  if (theme.rays) {
    for (let i = 0; i < 13; i++) {
      const a = (i * Math.PI * 2) / 13;
      ctx.beginPath();
      ctx.moveTo(sx + Math.cos(a) * 35, sy + Math.sin(a) * 35);
      ctx.lineTo(sx + Math.cos(a) * 225, sy + Math.sin(a) * 225);
      ctx.strokeStyle = 'rgba(255,239,171,0.35)';
      ctx.lineWidth = 8;
      ctx.stroke();
    }
  }
  ctx.beginPath(); ctx.arc(sx, sy, 48, 0, Math.PI * 2);
  ctx.fillStyle = theme.sun; ctx.fill();
  ctx.strokeStyle = '#8d5a35'; ctx.lineWidth = 7; ctx.stroke();
  if (theme.stars) for (let i = 0; i < 9; i++) drawStar(ctx, 140 + rand() * 740, 330 + rand() * 520, 14 + rand() * 12);
  // 산
  [980, 1080, 1190].forEach((y, idx) => {
    const pts = [[0, y + 110], [0, y + 30]];
    for (let x = 0; x <= W; x += W / 6) pts.push([x, y + (rand() - 0.5) * 115 + idx * 18]);
    pts.push([W, y + 140], [0, y + 140]);
    drawGlassPiece(ctx, pts, theme.mount[idx], rand() - 0.5);
  });
  // 바닥 계단
  for (let i = 0; i < 8; i++) {
    const y = 1350 + i * 65;
    const inset = i * 24;
    drawGlassPiece(ctx, [[inset, y], [W - inset, y], [W - inset - 8, y + 62], [inset + 8, y + 62]],
      theme.stairs[i % 2], rand() - 0.5);
    drawLeadPath(ctx, () => { ctx.moveTo(inset, y); ctx.lineTo(W - inset, y); }, 4);
  }
  // 옆 꽃 장식
  for (let side = 0; side < 2; side++) {
    const x = side ? W - 92 : 92;
    for (let j = 0; j < 5; j++) {
      ctx.save();
      ctx.translate(x, 450 + j * 220);
      ctx.rotate((side ? 1 : -1) * 0.24);
      for (let k = 0; k < 5; k++) {
        ctx.save();
        ctx.rotate((k * Math.PI * 2) / 5);
        ctx.beginPath(); ctx.ellipse(0, -27, 13, 30, 0, 0, Math.PI * 2);
        ctx.fillStyle = ['#e7c45e', '#cf5b43', '#4b9aa3'][k % 3]; ctx.fill();
        ctx.strokeStyle = '#282431'; ctx.lineWidth = 3; ctx.stroke();
        ctx.restore();
      }
      ctx.beginPath(); ctx.arc(0, 0, 11, 0, Math.PI * 2);
      ctx.fillStyle = '#f5e3a0'; ctx.fill();
      ctx.strokeStyle = '#282431'; ctx.lineWidth = 3; ctx.stroke();
      ctx.restore();
    }
  }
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
  text(ctx, title, W / 2, y + 2, 54);
}

// ───────── 상징(emblem): 머리 위 빈 하늘에 놓는 큰 그림 ─────────
const EMBLEMS = {
  invertedCross: (ctx, x, y) => { burst(ctx, x, y, 90, 170, 18, 'rgba(255,240,170,0.6)', 7); ctx.save(); ctx.translate(x, y); ctx.rotate(Math.PI); cross(ctx, 0, 0, 34, 190, '#d9b85f'); ctx.restore(); },
  monogramM: (ctx, x, y) => { circ(ctx, x, y, 92, '#1d3f8a', GOLD, 8); for (let i = 0; i < 12; i++) { const a = (i * Math.PI) / 6; drawStar(ctx, x + Math.cos(a) * 128, y + Math.sin(a) * 128, 17); } text(ctx, 'M', x, y + 6, 120, '#f7e9c0'); },
  monogramIHS: (ctx, x, y) => { burst(ctx, x, y, 100, 175, 24, 'rgba(255,236,150,0.8)', 7); circ(ctx, x, y, 95, '#b8222f', GOLD, 8); text(ctx, 'IHS', x, y + 14, 78, '#f7e9c0'); ctx.fillStyle = GOLD; ctx.fillRect(x - 6, y - 82, 12, 40); ctx.fillRect(x - 20, y - 70, 40, 10); },
  square: (ctx, x, y) => { polygon(ctx, [[x - 80, y - 90], [x - 40, y - 90], [x - 40, y + 30], [x + 80, y + 30], [x + 80, y + 70], [x - 80, y + 70]], '#d9b85f', LEAD, 6); for (let i = 0; i < 5; i++) { ctx.fillStyle = LEAD; ctx.fillRect(x - 60 + i * 28, y + 56, 4, 14); } },
  chiRho: (ctx, x, y) => { circ(ctx, x, y, 100, '#26407a', GOLD, 8); ctx.strokeStyle = GOLD; ctx.lineWidth = 12; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x - 62, y - 62); ctx.lineTo(x + 62, y + 62); ctx.moveTo(x + 62, y - 62); ctx.lineTo(x - 62, y + 62); ctx.moveTo(x, y - 78); ctx.lineTo(x, y + 78); ctx.stroke(); ctx.beginPath(); ctx.arc(x + 26, y - 40, 28, -Math.PI / 2, Math.PI / 2); ctx.stroke(); },
  scales: (ctx, x, y) => scales(ctx, x, y, 1.15),
  star8: (ctx, x, y) => { burst(ctx, x, y, 40, 160, 16, 'rgba(255,240,170,0.7)', 8); for (let i = 0; i < 8; i++) { ctx.save(); ctx.translate(x, y); ctx.rotate((i * Math.PI) / 4); polygon(ctx, [[0, -130], [24, -24], [0, -34], [-24, -24]], i % 2 ? '#f7e9c0' : '#e8c24a', LEAD, 4); ctx.restore(); } circ(ctx, x, y, 22, '#fff4c0'); },
  shell: (ctx, x, y) => shell(ctx, x, y - 20, 1.1),
  grapes: (ctx, x, y) => { grapes(ctx, x - 70, y, 1.6); wheat(ctx, x + 100, y + 90, 200); },
  dove: (ctx, x, y) => dove(ctx, x, y, 1.9),
  tau: (ctx, x, y) => { burst(ctx, x, y, 90, 165, 18, 'rgba(255,240,170,0.6)', 7); polygon(ctx, [[x - 90, y - 90], [x + 90, y - 90], [x + 90, y - 50], [x + 30, y - 50], [x + 30, y + 100], [x - 30, y + 100], [x - 30, y - 50], [x - 90, y - 50]], '#d9b85f', LEAD, 6); },
  roses: (ctx, x, y) => { [[-110, 20, 38], [-45, -40, 46], [40, -20, 42], [108, 30, 36], [0, 60, 34]].forEach(([dx, dy, r], i) => rose(ctx, x + dx, y + dy, r, i % 2 ? '#e0556a' : '#d83a4a')); },
  martyrCrown: (ctx, x, y) => { burst(ctx, x, y, 90, 165, 18, 'rgba(255,240,170,0.6)', 7); martyrCrown(ctx, x, y, 1.7); },
  palms: (ctx, x, y) => { palm(ctx, x - 80, y + 120, 200); palm(ctx, x + 80, y + 120, 200); martyrCrown(ctx, x, y - 10, 1.2); },
};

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

  if (o.wings) { // 날개 (몸 뒤)
    [-1, 1].forEach((sd) => {
      polygon(ctx, [[sd * 50, -430], [sd * 230, -700], [sd * 330, -560], [sd * 330, -300], [sd * 250, -120], [sd * 90, -240]], o.wings, LEAD, 6);
      for (let i = 0; i < 5; i++) {
        ctx.beginPath(); ctx.moveTo(sd * 110, -400 + i * 40); ctx.lineTo(sd * (300 - i * 6), -560 + i * 70);
        ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 6; ctx.stroke();
      }
    });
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

// ───────── 15점의 창 ─────────
const R = (x, y) => [x, y];
const WINDOWS = [
  // ── 0~4: 제단 쪽 반원 창 ──
  { title: '성 베드로', theme: 'day', emblem: 'invertedCross',
    figs: [{ x: 0.5, y: 1990, s: 1.8, o: { robe: '#2c6aa8', light: '#e8c26a', hair: '#d9d5cd', beard: '#e6e2da', hands: { l: R(-90, -300), r: R(112, -330) },
      attr: (c, o) => { key(c, 112, -330, 0.12, '#f1cd5a'); key(c, 134, -325, -0.2, '#d8dde6'); } } }] },
  { title: '성모 마리아', theme: 'night', emblem: 'monogramM',
    figs: [{ x: 0.5, y: 1990, s: 1.8, o: { robe: '#2455a3', light: '#7fb0e8', veil: '#f4f0e6', inner: '#f7f2e8', halo: 'stars', dark: '#16275a',
      attr: (c) => { lily(c, -128, -150, 300); } } }] },
  { title: '예수 성심', theme: 'gold', emblem: 'monogramIHS',
    figs: [{ x: 0.5, y: 1990, s: 1.8, o: { robe: '#b82f3a', light: '#f0b06a', inner: '#f8efe0', hair: '#5a3a28', beard: '#5a3a28', longHair: true, halo: 'cross', dark: '#5a1020', hands: { l: R(-128, -300), r: R(128, -300) },
      attr: (c) => { sacredHeart(c, 0, -300, 0.7); } } }] },
  { title: '성 요셉', theme: 'dawn', emblem: 'square',
    figs: [{ x: 0.5, y: 1990, s: 1.8, o: { robe: '#8a5a2b', light: '#d8a860', hair: '#5a3a2a', beard: '#5a3a2a', dark: '#3a2410', hands: { l: R(-90, -300), r: R(112, -300) },
      attr: (c) => { lily(c, 112, -40, 620); } } }] },
  { title: '성 바오로', theme: 'red', emblem: 'chiRho',
    figs: [{ x: 0.5, y: 1990, s: 1.8, o: { robe: '#7a2a8a', light: '#e0a34c', bald: true, hair: '#5a4a46', beard: '#3a2a2a', dark: '#2a1040', hands: { l: R(-112, -250), r: R(112, -300) },
      attr: (c) => { book(c, -112, -255, 110, 140, '#8a2a2a'); sword(c, 112, -300); } } }] },
  // ── 5~14: 양옆 벽 창 ──
  { title: '대천사 미카엘', theme: 'dawn', emblem: 'scales',
    figs: [{ x: 0.5, y: 1990, s: 1.8, o: { robe: '#5a6a8a', light: '#e4e8f0', wings: '#c0392b', dark: '#2a3248', hands: { l: R(-112, -300), r: R(118, -330) },
      attr: (c) => { shield(c, -112, -300, 1.2, '#2c4fa0'); sword(c, 118, -330); } } }] },
  { title: '대천사 가브리엘', theme: 'night', emblem: 'star8',
    figs: [{ x: 0.5, y: 1990, s: 1.8, o: { robe: '#f1ece0', light: '#ffffff', wings: '#9db8e8', dark: '#9a9ab0', hair: '#c9a24a', hands: { l: R(-112, -300), r: R(112, -330) },
      attr: (c) => { lily(c, -112, -120, 330); polygon(c, [[48, -430], [180, -430], [180, -372], [48, -372]], '#f6edd2', LEAD, 4); text(c, 'Ave', 114, -401, 40, '#5a3a1a', '#f6edd2'); } } }] },
  { title: '세례자 요한', theme: 'dawn', emblem: 'shell',
    figs: [{ x: 0.5, y: 1990, s: 1.8, o: { robe: '#a8743a', light: '#e8c07a', hair: '#6a4a2a', beard: '#6a4a2a', longHair: true, dark: '#4a2e12', hands: { l: R(-100, -300), r: R(120, -330) },
      attr: (c) => { c.strokeStyle = '#8a6a3a'; c.lineWidth = 10; c.beginPath(); c.moveTo(120, 20); c.lineTo(120, -620); c.stroke(); cross(c, 120, -600, 22, 110, '#8a6a3a'); lamb(c, -175, -170, 0.85); } } }] },
  { title: '선한 목자', theme: 'green', emblem: 'grapes',
    figs: [{ x: 0.5, y: 1990, s: 1.8, o: { robe: '#2f7a52', light: '#e8d58a', hair: '#5a3a22', halo: 'cross', dark: '#0f3a24', hands: { l: R(-40, -300), r: R(120, -330) },
      attr: (c) => { lamb(c, 0, -330, 0.72); c.strokeStyle = '#8a6a3a'; c.lineWidth = 10; c.beginPath(); c.moveTo(120, 20); c.lineTo(120, -560); c.arc(80, -560, 40, 0, Math.PI, true); c.stroke(); } } }] },
  { title: '성령 강림', theme: 'red', emblem: 'dove',
    figs: [{ x: 0.22, y: 1990, s: 1.1, o: { robe: '#2c6aa8', light: '#e8c26a', hair: '#5a3a2a', halo: 'flame' } },
           { x: 0.5, y: 1990, s: 1.1, o: { robe: '#b82f3a', light: '#f0b06a', hair: '#3a2a22', beard: '#3a2a22', halo: 'flame' } },
           { x: 0.78, y: 1990, s: 1.1, o: { robe: '#2f7a52', light: '#e8d58a', hair: '#7a5a3a', halo: 'flame' } }] },
  { title: '성체성사', theme: 'gold', scene: (c) => {
      chalice(c, W / 2, 1300, 3.0);
      wheat(c, 190, 1850, 700); wheat(c, 250, 1850, 620); wheat(c, W - 190, 1850, 700); wheat(c, W - 250, 1850, 620);
      grapes(c, 170, 1500, 1.5); grapes(c, W - 170, 1500, 1.5);
      cross(c, W / 2, 640, 40, 220, '#d9b85f');
    } },
  { title: '성 프란치스코', theme: 'green', emblem: 'tau',
    figs: [{ x: 0.5, y: 1990, s: 1.8, o: { robe: '#7a5230', light: '#c89a62', hair: '#4a3222', beard: '#4a3222', rope: true, dark: '#3a2210', hands: { l: R(-130, -330), r: R(130, -330) },
      attr: (c) => { bird(c, -130, -372, 1.1, false); bird(c, 130, -372, 1.1, true); bird(c, -190, -210, 0.8, false); bird(c, 195, -200, 0.8, true); } } }] },
  { title: '성녀 소화 데레사', theme: 'dawn', emblem: 'roses',
    figs: [{ x: 0.5, y: 1990, s: 1.8, o: { robe: '#5b4033', light: '#cfa77a', veil: '#f4f0e6', inner: '#d8c6a8', dark: '#2a1a12', hands: { l: R(-24, -330), r: R(24, -330) },
      attr: (c) => { cross(c, 0, -400, 26, 120, '#6a4a2e'); rose(c, -70, -250, 30); rose(c, 72, -240, 28, '#e0556a'); rose(c, -150, -110, 24); rose(c, 160, -120, 26, '#e0556a'); } } }] },
  { title: '성 김대건 안드레아', theme: 'day', emblem: 'martyrCrown',
    figs: [{ x: 0.5, y: 1990, s: 1.8, o: { robe: '#2a2832', light: '#6a6a7a', collar: true, hair: '#1f1a1a', dark: '#0f0e14', hands: { l: R(-110, -300), r: R(112, -340) },
      attr: (c) => { palm(c, -112, -270, 520); cross(c, 112, -420, 24, 130, '#d9b85f'); } } }] },
  { title: '한국 순교 성인', theme: 'red', emblem: 'palms',
    figs: [{ x: 0.22, y: 1990, s: 1.1, o: { robe: '#b82f3a', light: '#f0b06a', hair: '#1f1a1a', dark: '#5a1020', hands: { l: R(-100, -300), r: R(110, -300) }, attr: (c) => palm(c, 110, -270, 480) } },
           { x: 0.5, y: 1990, s: 1.1, o: { robe: '#9a1f2e', light: '#e8a070', hair: '#1f1a1a', beard: '#2a2222', dark: '#4a0e18', hands: { l: R(-100, -300), r: R(110, -300) }, attr: (c) => palm(c, -100, -270, 480) } },
           { x: 0.78, y: 1990, s: 1.1, o: { robe: '#c0392b', light: '#f4b878', hair: '#2a2020', dark: '#5a1020', hands: { l: R(-100, -300), r: R(110, -300) }, attr: (c) => palm(c, 110, -270, 480) } }] },
];
export const WINDOW_COUNT = WINDOWS.length; // 15

// ───────── 창 하나 그리기 ─────────
export function createWindowCanvas(index, scale = GLASS_SCALE) {
  const spec = WINDOWS[index % WINDOWS.length];
  const theme = THEMES[spec.theme];
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(W * scale);
  canvas.height = Math.round(H * scale);
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  const rand = seeded(0x51a7 + index * 7919);
  const variant = index;

  ctx.fillStyle = '#171b2b';
  ctx.fillRect(0, 0, W, H);
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, theme.bg[0]); bg.addColorStop(0.56, theme.bg[1]); bg.addColorStop(1, theme.bg[2]);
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

  drawLandscape(ctx, variant, rand, theme);

  if (spec.emblem) EMBLEMS[spec.emblem](ctx, W / 2, 650);
  if (spec.scene) spec.scene(ctx);
  (spec.figs || []).forEach((f) => drawFigure(ctx, W * f.x, f.y, f.s, f.o));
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
  return tex;
}

// 외부 PNG/WebP 로 바꿔 끼우고 싶을 때 (업로드 코드 그대로)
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
