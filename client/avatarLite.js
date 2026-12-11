import * as THREE from 'three';
import { buildFigure } from './figure.js';

// 다른 사람의 아바타: 내 아바타와 같은 모양(figure.js)을 지오메트리·재질을 공유하는 가벼운 방식으로 그립니다.
// (눈은 얼굴에 합쳐져 있어 기도 때 감기지 않고, 한 명당 메시 20개 안팎)

// 이름표·말풍선 높이: 머리 바로 위 (모자가 없으므로 가깝게)
export const LABEL_Y = 1.66;

export function makeLabel(name) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const x = c.getContext('2d');
  x.font = '600 28px -apple-system, "Noto Sans KR", sans-serif';
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.lineWidth = 6; x.strokeStyle = 'rgba(20,14,10,0.85)';
  x.strokeText(name, 128, 34);
  x.fillStyle = '#fff3d1';
  x.fillText(name, 128, 34);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false }));
  s.scale.set(0.95, 0.238, 1);
  s.position.set(0, LABEL_Y, 0);
  return s;
}

// 말풍선: 인사/감사 때 이름표 자리에 잠깐 뜸. 같은 문구는 재질(텍스처)을 모두가 공유합니다.
const bubbleMats = new Map();
function bubbleMat(text) {
  let m = bubbleMats.get(text);
  if (!m) {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 64;
    const x = c.getContext('2d');
    const [l, t, r, b, rad] = [4, 6, 252, 58, 24];
    x.beginPath();
    x.moveTo(l + rad, t);
    x.arcTo(r, t, r, b, rad); x.arcTo(r, b, l, b, rad); x.arcTo(l, b, l, t, rad); x.arcTo(l, t, r, t, rad);
    x.closePath();
    x.fillStyle = 'rgba(255,243,209,0.97)'; x.fill();
    x.lineWidth = 3; x.strokeStyle = 'rgba(150,104,36,0.9)'; x.stroke();
    x.font = '700 30px -apple-system, "Noto Sans KR", sans-serif';
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillStyle = '#3b281c';
    x.fillText(text, 128, 34);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    m = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false });
    bubbleMats.set(text, m);
  }
  return m;
}

// group 머리 위에 말풍선을 보이거나(text) 숨김(''). 이름표는 호출한 쪽에서 숨겨 줍니다.
export function setBubble(group, text) {
  let b = group.userData.bubble;
  if (!text) { if (b) b.visible = false; return; }
  if (!b) {
    b = new THREE.Sprite(bubbleMat(text));
    b.scale.set(1.15, 0.29, 1);
    b.position.set(0, LABEL_Y, 0);
    b.renderOrder = 2;
    group.add(b);
    group.userData.bubble = b;
  } else if (b.userData.text !== text) {
    b.material = bubbleMat(text);
  }
  b.userData.text = text;
  b.visible = true;
}

export function createLiteAvatar(lookRaw = [], name = '') {
  const { group, parts, details } = buildFigure(lookRaw, { shared: true, full: false });
  const label = name ? makeLabel(name) : null;
  if (label) group.add(label);
  // 멀리 있는 사람은 작은 부품(표정·장식·안경)을 숨겨 그리는 양을 줄임 (remotePlayers.js 가 far 값으로 호출)
  let farNow = null;
  const setFar = (far) => {
    far = !!far;
    if (far === farNow) return;
    farNow = far;
    for (const m of details) m.visible = !far;
  };
  const av = { group, parts, label, setFar };
  // remotePlayers.js 가 부르는 set*/update*/apply*/on* 류 함수가 이 파일에 없어도 오류가 나지 않게 빈 함수로 대신함
  return new Proxy(av, { get: (t, k) => (k in t ? t[k] : (typeof k === 'string' && /^(set|update|apply|on)[A-Z]/.test(k) ? () => {} : undefined)) });
}

// 이름표(캔버스 텍스처)와, 이 아바타 전용으로 복제한 치마 지오메트리는 직접 해제합니다. 공유 지오메트리/재질은 해제하지 않습니다.
export function disposeLiteAvatar(av) {
  if (av.label) { av.label.material.map.dispose(); av.label.material.dispose(); }
  av.group.traverse((o) => { if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose(); });
}
