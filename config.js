// 서버 설정. TIER=free(기본) | paid 로 프로필을 고르고, 개별 값은 환경변수로 덮어씁니다.
// 접속자가 늘면 Render 요금제를 올리고 TIER=paid 로 바꾸면 한도가 함께 올라갑니다.
const env = process.env;
const num = (k, d) => {
  const v = env[k];
  return v !== undefined && v !== '' && !Number.isNaN(Number(v)) ? Number(v) : d;
};

const tier = env.TIER === 'paid' ? 'paid' : 'free';

const PROFILES = {
  // Render Free(0.1 CPU, 512MB, 월 5GB 전송)에 맞춘 보수적 값
  free: { maxTotal: 100, maxPerRoom: 100, tickHz: 5, aoiRadius: 20, visibleCap: 40, bandwidthBudgetGB: 4.5 },
  // Render Starter 이상 + 방 여러 개
  paid: { maxTotal: 400, maxPerRoom: 80, tickHz: 10, aoiRadius: 0, visibleCap: 60, bandwidthBudgetGB: 0 },
};
const P = PROFILES[tier];

export const config = {
  tier,
  port: num('PORT', 10000),

  // 접속·방
  maxTotal: num('MAX_TOTAL', P.maxTotal),
  maxPerRoom: num('MAX_PER_ROOM', P.maxPerRoom),
  maxConnPerIp: num('MAX_CONN_PER_IP', 4),

  // 위치 동기화
  tickHz: num('TICK_HZ', P.tickHz),
  aoiRadius: num('AOI_RADIUS', P.aoiRadius), // 0 = 끔(모두에게 전송)
  visibleCap: num('VISIBLE_CAP', P.visibleCap), // 클라이언트가 한 번에 그리는 최대 아바타 수

  // 대역폭 가드 (0 = 끔). 이 값은 Render 포함량(5GB)보다 낮게 잡아 여유를 둡니다.
  bandwidthBudgetBytes: num('BANDWIDTH_BUDGET_GB', P.bandwidthBudgetGB) * 1e9,
  bandwidthOverhead: num('BANDWIDTH_OVERHEAD', 1.5), // TLS/TCP 헤더 보정 계수

  // 상호작용 제한
  chatMax: 80,
  prayerMax: 100,
  chatCooldownMs: 1500,
  prayerCooldownMs: 30_000,
  candleCooldownMs: 10 * 60_000,
  candleTtlMs: 24 * 3600_000,
  candleSlots: 120,
  prayerTtlMs: 24 * 3600_000,
  prayerKeep: 50,
  reportMuteThreshold: 3,
  muteMs: 10 * 60_000,

  // 저장 (Upstash 명령 수 절약: 5분마다 JSON 한 덩어리만 저장)
  persistEveryMs: num('PERSIST_EVERY_SEC', 300) * 1000,
  upstash: {
    url: env.UPSTASH_REDIS_REST_URL || '',
    token: env.UPSTASH_REDIS_REST_TOKEN || '',
  },

  // 서버 여러 대로 늘릴 때만 사용 (ioredis 설치 필요)
  redisUrl: env.REDIS_URL || '',

  // 배포
  serveStatic: env.SERVE_STATIC !== '0',
  allowedOrigins: (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean),
  trustProxy: env.TRUST_PROXY !== '0', // Render 뒤에서는 X-Forwarded-For 를 사용

  massDemo: env.MASS_DEMO === '1', // 개발용: 항상 미사 진행 중으로 표시

  // 위기 안내 문구 (게시 전에 번호가 최신인지 확인하세요)
  careMessage:
    '이 글은 다른 분들께 공개하지 않았어요. 지금 많이 힘드시다면 혼자 견디지 마세요. ' +
    '자살예방상담전화 109(24시간) 또는 정신건강위기상담전화 1577-0199로 연락해 보세요. ' +
    '곁에 있는 사람에게도 마음을 이야기해 보세요.',
};
