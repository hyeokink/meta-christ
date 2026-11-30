import * as THREE from 'three';

// 옷감 질감: 니트·데님·울·저지·골지를 코드로 그려서(캔버스) 색상 위에 입힙니다.
//  · albedo(밝은 무늬)  : 색 × 무늬 → 실이 보이는 음영
//  · height(높낮이)     : bumpMap → 빛을 받으면 실밥·이랑이 입체로 보임
// 한 무늬 타일이 아바타 위에서 약 0.32 길이를 덮도록 UV 를 맞추세요 (scaleUV).
// 종류: knit · jersey · denim · wool · rib · hair(머리카락 결) · weave(가방 천)
export const FABRIC_TILE = 0.32;

const cache = new Map();
function seeded(seed) { let s = seed >>> 0 || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

function draw(kind) {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const x = c.getContext('2d');
  const rnd = seeded(kind.length * 7919 + kind.charCodeAt(0));
  const speckle = (n, a) => { for (let i = 0; i < n; i++) { x.fillStyle = rnd() < 0.5 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`; x.fillRect(rnd() * S, rnd() * S, 1, 1); } };

  if (kind === 'knit' || kind === 'jersey') { // 코(V자 뜨개) 무늬. knit = 굵은 스웨터, jersey = 촘촘한 티셔츠·레깅스
    const n = kind === 'knit' ? 12 : 22;
    const w = S / n;
    x.fillStyle = '#5a5a5a'; x.fillRect(0, 0, S, S);
    for (let r = 0; r < n; r++) for (let q = 0; q < n; q++) {
      const px = q * w + ((r % 2) ? w * 0.0 : 0); const py = r * w;
      const jit = (rnd() - 0.5) * 18;
      [[-1, 0.27], [1, 0.73]].forEach(([dir, fx]) => {
        x.save(); x.translate(px + w * fx, py + w * 0.52); x.rotate(dir * -0.42);
        const g = x.createLinearGradient(0, -w * 0.55, 0, w * 0.55);
        g.addColorStop(0, `rgb(${235 + jit},${235 + jit},${235 + jit})`); g.addColorStop(1, `rgb(${120 + jit},${120 + jit},${120 + jit})`);
        x.fillStyle = g; x.beginPath(); x.ellipse(0, 0, w * 0.26, w * 0.58, 0, 0, Math.PI * 2); x.fill();
        x.restore();
      });
    }
    speckle(500, 0.05);
  } else if (kind === 'denim') { // 능직(대각선) 청바지 천
    x.fillStyle = '#9a9a9a'; x.fillRect(0, 0, S, S);
    for (let i = -S; i < S * 2; i += 4) {
      x.strokeStyle = (i / 4) % 2 ? 'rgba(235,235,235,0.9)' : 'rgba(95,95,95,0.9)';
      x.lineWidth = 2; x.beginPath(); x.moveTo(i, 0); x.lineTo(i + S, S); x.stroke();
    }
    for (let i = 0; i < 90; i++) { x.fillStyle = `rgba(255,255,255,${0.04 + rnd() * 0.08})`; x.fillRect(rnd() * S, rnd() * S, 1, 6 + rnd() * 18); } // 세로 실결
    speckle(900, 0.1);
  } else if (kind === 'wool') { // 치마: 헤링본(생선뼈) 울 천
    x.fillStyle = '#8c8c8c'; x.fillRect(0, 0, S, S);
    const cell = 16;
    for (let r = 0; r < S / cell; r++) for (let q = 0; q < S / cell; q++) {
      for (let k = 0; k < 4; k++) {
        const ox = q * cell + k * (cell / 4); const dir = (q + r) % 2 ? 1 : -1;
        x.strokeStyle = k % 2 ? 'rgba(240,240,240,0.9)' : 'rgba(110,110,110,0.9)'; x.lineWidth = 2;
        x.beginPath(); x.moveTo(ox, r * cell); x.lineTo(ox + dir * cell / 4, r * cell + cell); x.stroke();
      }
    }
    speckle(1400, 0.1);
  } else if (kind === 'rib') { // 비니 골지 (세로 이랑)
    for (let i = 0; i < 16; i++) {
      const g = x.createLinearGradient(i * 8, 0, i * 8 + 8, 0);
      g.addColorStop(0, '#6a6a6a'); g.addColorStop(0.5, '#f0f0f0'); g.addColorStop(1, '#6a6a6a');
      x.fillStyle = g; x.fillRect(i * 8, 0, 8, S);
    }
    for (let i = 0; i < 400; i++) { x.fillStyle = `rgba(0,0,0,${rnd() * 0.12})`; x.fillRect(rnd() * S, rnd() * S, 1, 4); }
  } else if (kind === 'hair') { // 머리카락: 위에서 아래로 흐르는 가닥 + 결을 따라 번지는 빛 줄기 (좌우·상하로 이어 붙여도 티 나지 않음)
    x.fillStyle = '#8c8c8c'; x.fillRect(0, 0, S, S);
    for (let i = 0; i < 26; i++) {
      const px = rnd() * S; const sway = (rnd() - 0.5) * 16; const lw = 1.2 + rnd() * 2.6;
      const light = rnd() < 0.5;
      x.strokeStyle = light ? `rgba(255,255,255,${0.3 + rnd() * 0.45})` : `rgba(0,0,0,${0.25 + rnd() * 0.4})`;
      x.lineWidth = lw;
      for (const ox of [-S, 0, S]) {
        x.beginPath(); x.moveTo(px + ox, 0);
        x.bezierCurveTo(px + ox + sway, S * 0.33, px + ox - sway, S * 0.66, px + ox, S);
        x.stroke();
      }
    }
    for (let i = 0; i < 4; i++) { // 넓은 빛 줄기
      const bx = 10 + rnd() * (S - 20);
      const g = x.createLinearGradient(bx - 9, 0, bx + 9, 0);
      g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,255,255,0.26)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g; x.fillRect(bx - 9, 0, 18, S);
    }
  } else if (kind === 'weave') { // 가방 천: 촘촘한 격자 + 굵은 보강선(립스톱)
    x.fillStyle = '#9a9a9a'; x.fillRect(0, 0, S, S);
    for (let q = 0; q < S; q += 4) {
      x.fillStyle = 'rgba(240,240,240,0.55)'; x.fillRect(q, 0, 1.6, S);
      x.fillStyle = 'rgba(60,60,60,0.45)'; x.fillRect(0, q, S, 1.6);
    }
    for (let q = 0; q < S; q += 32) {
      x.fillStyle = 'rgba(255,255,255,0.85)'; x.fillRect(q, 0, 2.4, S); x.fillRect(0, q, S, 2.4);
    }
    speckle(700, 0.08);
  }
  return c;
}

function textures(kind) {
  if (cache.has(kind)) return cache.get(kind);
  const height = draw(kind);
  const albedo = document.createElement('canvas');
  albedo.width = albedo.height = height.width;
  const a = albedo.getContext('2d');
  a.drawImage(height, 0, 0);
  a.fillStyle = kind === 'hair' ? 'rgba(255,255,255,0.4)' : 'rgba(255,255,255,0.68)'; // 무늬를 밝게 눌러 색이 너무 어두워지지 않게 (머리카락은 결이 더 잘 보이게 덜 누름)
  a.fillRect(0, 0, albedo.width, albedo.height);
  const mk = (cv, srgb) => {
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    t.userData.shared = true; // 여러 아바타가 같이 쓰는 무늬 — 아바타를 해제할 때 같이 지우지 않음
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const r = { map: mk(albedo, true), bump: mk(height, false) };
  cache.set(kind, r);
  return r;
}

// 색 + 옷감 질감이 입혀진 재질. kind: 'knit' | 'jersey' | 'denim' | 'wool' | 'rib' | 'hair' | 'weave'
export function fabricMat(color, kind, extra = {}) {
  const t = textures(kind);
  const glossy = kind === 'hair'; // 머리카락은 살짝 윤기가 돌게
  return new THREE.MeshStandardMaterial({
    color, map: t.map, bumpMap: t.bump,
    bumpScale: kind === 'denim' || kind === 'wool' ? 1.6 : glossy ? 1.2 : 2.0,
    roughness: glossy ? 0.48 : 0.92, metalness: 0, ...extra,
  });
}

// 지오메트리의 UV 를 곱해서 무늬 크기를 맞춤 (kx: 둘레 방향 반복 수, ky: 길이 방향 반복 수)
export function scaleUV(geo, kx, ky) {
  const uv = geo.attributes.uv;
  if (!uv) return geo;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * kx, uv.getY(i) * ky);
  uv.needsUpdate = true;
  return geo;
}
