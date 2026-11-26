// 전역 이벤트(촛불, 기도 제목, 미사 단계 등)를 모든 방·모든 서버에 전달하는 통로.
// 지금(무료, 인스턴스 1개)은 LocalBus 로 충분합니다.
// 서버를 여러 대로 늘리면 REDIS_URL 을 설정하고 `npm i ioredis` 하면 RedisBus 가 켜집니다.
// ※ RedisBus 는 아직 실제 Redis/Upstash 에서 검증하지 않은 뼈대입니다. 확장 전에 꼭 테스트하세요.
// ※ Upstash 에서 pub/sub 메시지가 명령 수로 어떻게 집계되는지도 확장 전에 확인이 필요합니다.
import { randomUUID } from 'node:crypto';

class LocalBus {
  constructor() { this.name = 'local'; this.handlers = new Map(); }
  subscribe(channel, fn) {
    if (!this.handlers.has(channel)) this.handlers.set(channel, new Set());
    this.handlers.get(channel).add(fn);
  }
  async publish(channel, msg) {
    for (const fn of this.handlers.get(channel) || []) fn(msg);
  }
}

class RedisBus {
  constructor(Redis, url) {
    this.name = 'redis';
    this.id = randomUUID();
    this.pub = new Redis(url);
    this.sub = new Redis(url);
    this.handlers = new Map();
    this.sub.on('message', (channel, raw) => {
      try {
        const { msg } = JSON.parse(raw);
        for (const fn of this.handlers.get(channel) || []) fn(msg);
      } catch { /* 무시 */ }
    });
  }
  subscribe(channel, fn) {
    if (!this.handlers.has(channel)) {
      this.handlers.set(channel, new Set());
      this.sub.subscribe(channel);
    }
    this.handlers.get(channel).add(fn);
  }
  async publish(channel, msg) {
    // 자기 자신에게도 구독을 통해 돌아오므로 로컬 핸들러를 따로 호출하지 않습니다.
    await this.pub.publish(channel, JSON.stringify({ from: this.id, msg }));
  }
}

export async function createBus(cfg) {
  if (cfg.redisUrl) {
    try {
      const mod = await import('ioredis');
      return new RedisBus(mod.default || mod.Redis, cfg.redisUrl);
    } catch (e) {
      console.warn('[bus] ioredis 로드 실패 → LocalBus 사용:', e.message);
    }
  }
  return new LocalBus();
}
