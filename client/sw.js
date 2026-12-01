// 홈 화면에 추가(설치)를 가능하게 하는 최소한의 서비스 워커.
// 일부러 아무것도 저장(캐시)하지 않습니다: 배포할 때마다 새 코드를 바로 받고, 오래된 화면이 남는 문제를 막기 위해서입니다.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request));
});
