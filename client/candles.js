import * as THREE from 'three';
import { SLOTS, candlePos } from './world.js';
export { SLOTS };

// 단상 좌우의 촛대 40개. 슬롯 번호는 서버가 정하고(서버 candleSlots = SLOTS), 위치는 world.js 의 candlePos.
// 불이 켜진 초 위에는 기도문 첫 문장 + '…' 이 뜨고, 다른 사람이 누르면 전체가 펼쳐집니다.

const FONT = '600 30px -apple-system, "Noto Sans KR", sans-serif';
const PX = 1 / 200; // 캔버스 1px = 월드 단위

function firstSentence(text) {
  const m = text.trim().match(/^[^.!?。！？\n]+[.!?。！？]?/);
  let s = (m ? m[0] : text).trim().replace(/[.!?。！？]$/, '');
  const chars = Array.from(s);
  if (chars.length > 12) s = chars.slice(0, 12).join('');
  return s + '…';
}

function wrapLines(ctx, text, maxW) {
  const lines = [];
  let cur = '';
  for (const ch of Array.from(text)) {
    if (ch === '\n') { lines.push(cur); cur = ''; continue; }
    if (ctx.measureText(cur + ch).width > maxW) { lines.push(cur); cur = ch; } else cur += ch;
  }
  if (cur) lines.push(cur);
  return lines.slice(0, 9);
}

function roundRect(x, l, t, r, b, rad) {
  x.beginPath();
  x.moveTo(l + rad, t);
  x.arcTo(r, t, r, b, rad); x.arcTo(r, b, l, b, rad); x.arcTo(l, b, l, t, rad); x.arcTo(l, t, r, t, rad);
  x.closePath();
}

export function createCandleStands(scene) {
  const group = new THREE.Group();
  const gold = new THREE.MeshStandardMaterial({ color: 0xdcb13c, metalness: 0.7, roughness: 0.3 });
  const waxMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.5 });
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xffb703 });
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const geo = {
    base: new THREE.CylinderGeometry(0.17, 0.2, 0.06, 14),
    shaft: new THREE.CylinderGeometry(0.035, 0.06, 0.9, 10),
    cup: new THREE.CylinderGeometry(0.1, 0.05, 0.08, 12),
    wax: new THREE.CylinderGeometry(0.055, 0.055, 0.28, 10),
    flame: new THREE.ConeGeometry(0.045, 0.15, 8),
    hit: new THREE.CylinderGeometry(0.32, 0.32, 1.9, 8),
  };

  const slots = [];
  const hitMeshes = [];
  for (let i = 0; i < SLOTS; i++) {
    const p = candlePos(i);
    const g = new THREE.Group();
    g.position.set(p.x, 0, p.z);
    const add = (geometry, mat, y) => { const m = new THREE.Mesh(geometry, mat); m.position.y = y; g.add(m); return m; };
    add(geo.base, gold, 0.03);
    add(geo.shaft, gold, 0.51);
    add(geo.cup, gold, 0.98);
    add(geo.wax, waxMat, 1.16);
    const flame = add(geo.flame, flameMat, 1.38);
    flame.visible = false;
    const hit = add(geo.hit, hitMat, 0.95);
    hit.userData.slot = i;
    hitMeshes.push(hit);
    group.add(g);
    const k = i >> 1;
    slots.push({ g, flame, text: '', lit: false, label: null, expanded: false, lift: (k % 2) * 0.5 + ((k >> 1) % 2) * 0.28 });
  }
  scene.add(group);
  let expandedSlot = -1;

  function renderLabel(s) {
    if (!s.lit) {
      if (s.label) { s.label.visible = false; }
      return;
    }
    const cvs = document.createElement('canvas');
    const ctx = cvs.getContext('2d');
    ctx.font = FONT;
    let lines;
    let w;
    let h;
    if (s.expanded) {
      w = 640;
      lines = wrapLines(ctx, s.text, w - 56);
      h = lines.length * 44 + 44;
    } else {
      lines = [firstSentence(s.text)];
      w = Math.ceil(ctx.measureText(lines[0]).width) + 44;
      h = 64;
    }
    cvs.width = w;
    cvs.height = h;
    ctx.font = FONT;
    roundRect(ctx, 3, 3, w - 3, h - 3, 18);
    ctx.fillStyle = s.expanded ? 'rgba(24,19,16,0.9)' : 'rgba(24,19,16,0.72)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255,224,138,0.7)';
    ctx.stroke();
    ctx.fillStyle = '#fff3d1';
    ctx.textBaseline = 'middle';
    ctx.textAlign = s.expanded ? 'left' : 'center';
    lines.forEach((ln, i) => ctx.fillText(ln, s.expanded ? 28 : w / 2, s.expanded ? 22 + 22 + i * 44 : h / 2 + 1));
    const tex = new THREE.CanvasTexture(cvs);
    tex.colorSpace = THREE.SRGBColorSpace;
    if (!s.label) {
      s.label = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, fog: false }));
      s.label.center.set(0.5, 0);
      s.g.add(s.label);
    } else if (s.label.material.map) {
      s.label.material.map.dispose();
    }
    s.label.material.map = tex;
    s.label.material.depthTest = !s.expanded; // 펼친 글은 다른 물체에 가리지 않게
    s.label.material.needsUpdate = true;
    s.label.renderOrder = s.expanded ? 6 : 3;
    s.label.scale.set(w * PX, h * PX, 1);
    s.label.position.set(0, 1.62 + s.lift, 0);
    s.label.visible = true;
  }

  function set(i, text) {
    const s = slots[i];
    if (!s) return;
    s.lit = typeof text === 'string';
    s.text = s.lit ? text : '';
    s.flame.visible = s.lit;
    if (!s.lit && s.expanded) { s.expanded = false; if (expandedSlot === i) expandedSlot = -1; }
    renderLabel(s);
  }

  function setAll(list) {
    for (let i = 0; i < SLOTS; i++) if (slots[i].lit) set(i, null);
    list.forEach((c) => set(c.s, c.text));
  }

  // i 번 초의 기도문을 펼침. -1 이면 모두 접음
  function expand(i) {
    if (expandedSlot === i) return;
    if (expandedSlot >= 0) { const o = slots[expandedSlot]; o.expanded = false; renderLabel(o); }
    expandedSlot = -1;
    if (i >= 0 && slots[i]?.lit) { slots[i].expanded = true; expandedSlot = i; renderLabel(slots[i]); }
  }

  function update(t, focus) {
    for (let i = 0; i < SLOTS; i++) {
      const s = slots[i];
      if (!s.lit) continue;
      s.flame.scale.y = 1 + Math.sin(t * 9 + i * 1.7) * 0.18;
      s.flame.scale.x = 1 + Math.cos(t * 7 + i) * 0.1;
      if (s.label && !s.expanded && focus) { // 접힌 문구는 가까이 있을 때만
        const p = s.g.position;
        s.label.visible = Math.hypot(p.x - focus.x, p.z - focus.z) < 11;
      }
    }
  }

  return {
    set, setAll, expand, update, hitMeshes,
    isLit: (i) => !!slots[i]?.lit,
    textOf: (i) => slots[i]?.text || '',
    get expandedSlot() { return expandedSlot; },
    count: () => slots.filter((s) => s.lit).length,
  };
}
