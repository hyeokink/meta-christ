// 저장소 어댑터. 상태 전체를 JSON 한 덩어리로 저장해서 Upstash 명령 수를 아낍니다.
//   부팅 시 GET 1회 + (변경이 있을 때만) 5분마다 SET 1회  →  월 약 8,700회 이하 (무료 50만 회 중)
// 위치 좌표는 절대 여기에 넣지 마세요. (5Hz × 접속자 수만큼 명령이 나가서 무료 한도가 바로 끝납니다.)
//
// 서버를 여러 대로 늘릴 때는 이 인터페이스(load/save)를 유지한 채
// 촛불·기도·집계를 Redis 자료구조(SET/ZSET/HASH)로 바꾸면 됩니다. README 의 '확장' 항목 참고.
const KEY = 'cathedral:state:v1';

class MemoryStore {
  constructor() { this.name = 'memory'; this.doc = null; }
  async load() { return this.doc; }
  async save(doc) { this.doc = JSON.parse(JSON.stringify(doc)); }
}

class UpstashStore {
  constructor(redis) { this.name = 'upstash'; this.redis = redis; }
  async load() { return (await this.redis.get(KEY)) || null; } // SDK 가 JSON 을 자동 파싱
  async save(doc) { await this.redis.set(KEY, doc); }
}

export async function createStore(cfg) {
  if (cfg.upstash.url && cfg.upstash.token) {
    try {
      const { Redis } = await import('@upstash/redis');
      return new UpstashStore(new Redis({ url: cfg.upstash.url, token: cfg.upstash.token }));
    } catch (e) {
      console.warn('[store] @upstash/redis 로드 실패 → 메모리 저장소 사용:', e.message);
    }
  } else {
    console.warn('[store] UPSTASH 환경변수가 없어 메모리 저장소를 씁니다 (재시작 시 초기화).');
  }
  return new MemoryStore();
}
