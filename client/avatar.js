import { buildFigure } from './figure.js';

// 내 아바타: 수녀·사제·수사 피규어 (모양은 figure.js). overrides.look = 모습 배열(looks.js 참고).
// 재질은 이 아바타 전용(색 바꾸기 안전), 지오메트리는 공유 캐시.
export function createAvatar(overrides = {}) {
  return buildFigure(overrides.look, { shared: false, full: true });
}

// 아바타를 다시 만들 때 이전 것의 GPU 메모리를 돌려줌. 공유 지오메트리·재질(userData.shared)은 건드리지 않음.
export function disposeAvatar(av) {
  const mats = new Set();
  av.group.traverse((o) => {
    if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
    if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => mats.add(m));
  });
  mats.forEach((m) => {
    if (m.userData.shared) return;
    if (m.map && !m.map.userData.shared) m.map.dispose();
    m.dispose();
  });
}
