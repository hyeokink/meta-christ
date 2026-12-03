// 서버 설정. TIER=free(기본) | paid 로 프로필을 고르고, 개별 값은 환경변수로 덮어씁니다.
// 접속자가 늘면 Render 요금제를 올리고 TIER=paid 로 바꾸면 한도가 함께 올라갑니다.
const env = process.env;
const num = (k, d) => {
  const v = env[k];
  return v !== undefined && v !== '' && !Number.isNaN(Number(v)) ? Number(v) : d;
};

const tier = env.TIER === 'paid' ? 'paid' : 'free';

const PROFILES = {
  // Render Free(0.1 CPU, 512MB, 월 5GB 전송)에 맞춘 보수적 값.
  //  · aoiRadius 0: 거리와 상관없이 모든 접속자의 움직임을 보냄 (멀리 있는 사람도 보임). 모두에게 같은 패킷을 한 번만 만들어 보내므로 CPU 부담은 거의 없고,
  //    전송량은 '움직이는 사람 수 × 받는 사람 수'에 비례하지만 대부분은 앉아 있어서 작음. 부족해지면 아래 대역폭 가드가 자동으로 줄임.
  //  · tickHz 8: 초당 8번 위치 전송 (예전 5번). 받는 쪽이 보간해서 그리므로 8번이면 충분히 부드러움
  //  · visibleCap: 한 화면에 그리는 다른 사람 수 (멀리 있는 사람은 합친 정지 모습으로 그려서 가벼움)
  free: { maxTotal: 100, maxPerRoom: 100, tickHz: 8, aoiRadius: 0, visibleCap: 60, bandwidthBudgetGB: 4.5 },
  // Render Starter 이상 + 방 여러 개
  paid: { maxTotal: 400, maxPerRoom: 80, tickHz: 10, aoiRadius: 0, visibleCap: 100, bandwidthBudgetGB: 0 },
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
  prayerMax: 200, // 촛불 기도문 최대 글자 수
  candleCooldownMs: 1500, // 촛불 켜기/수정 연타 방지 (꺼진 뒤 바로 다시 켤 수 있음)
  candleTtlMs: 24 * 3600_000, // 켠 촛불은 24시간 뒤 자동으로 꺼짐
  candleSlots: 40, // 촛대 수 (client/world.js 의 SLOTS 와 같아야 함)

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
