# 가상 성당 (멀티플레이)

```
client/   정적 파일 (three.js 앱)      ← 지금은 서버가 함께 서빙, 나중에 CDN 으로 분리 가능
  shared/protocol.js                   ← 서버·클라이언트 공용 (이진 프로토콜, 경계값)
server/   Node + ws 실시간 서버
```

## 1. 로컬 실행
```bash
cd server && npm install
MASS_DEMO=1 npm start        # http://localhost:10000  (MASS_DEMO=1: 미사 진행 표시를 항상 켬)
npm test                     # 서버 스모크 테스트 22개
```
브라우저 탭 2개를 열어 서로 보이는지 확인하세요.

## 2. 무료 배포 (Render Free + Upstash Free)
1. Upstash 에서 Redis DB 를 만들고 `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` 을 복사합니다.
2. Render → New → Blueprint 로 이 저장소를 연결합니다 (`render.yaml` 사용).
3. 환경변수 두 개를 입력하고 배포합니다. 접속 주소는 `https://<이름>.onrender.com`.

> 처음 접속이 느리면(최대 약 1분) 무료 서버가 잠들어 있던 것입니다. 화면에 안내가 나옵니다.
> Upstash 환경변수를 비우면 메모리 저장소로 동작합니다 (재시작 시 촛불·기도 제목 초기화).

## 3. 무료 한도를 지키는 장치 (이미 들어 있음)
| 위험 | 대응 |
|---|---|
| Render 월 5GB 전송 | 이진 프로토콜 + 움직일 때만 5Hz 스냅숏 + 근처만 전송(AOI 20) + **대역폭 가드**: 사용량 70% → 전송 절반, 90% → 위치 중단("조용한 성당"), 100% → 신규 입장 제한 |
| Upstash 월 50만 명령 | 위치는 Redis 에 넣지 않음. 상태 전체를 JSON 한 덩어리로 5분마다 1회 저장(월 약 8,700회) |
| 0.1 CPU | 전송을 틱 단위로 묶음, 변화 없으면 틱 건너뜀, 연결당 속도 제한 |
| 서버 재시작/잠들기 | 클라이언트 자동 재접속(백오프), 25초 하트비트, SIGTERM 시 저장 |
| 동시 접속 | 기본 100명 상한(`MAX_TOTAL`), IP당 4연결 |

대역폭 사용량은 서버가 센 값입니다. Render 대시보드의 실제 수치와 주기적으로 비교하세요.
(`BANDWIDTH_OVERHEAD`, `BANDWIDTH_BUDGET_GB` 로 보정)

## 4. 접속자가 늘어날 때 (확장 순서)
1. **프론트 분리**: `client/` 를 GitHub Pages / Cloudflare Pages 에 올리고 `client/config.js` 의 `WS_URL` 을 채웁니다. 서버는 `ALLOWED_ORIGINS` 로 허용 도메인을 제한하고 `SERVE_STATIC=0` 으로 끕니다.
2. **Render 유료 인스턴스**(잠들지 않음, CPU 증가) + `TIER=paid`: 틱 10Hz, 방당 80명, 총 400명, 대역폭 가드 해제.
3. **방 여러 개**: 이미 구현됨(`MAX_PER_ROOM`). 가장 찬 방부터 채웁니다.
4. **서버 여러 대**: 방 단위로 서버를 고정(스티키 라우팅)하고, 촛불·기도·집계를 Redis 자료구조로 옮깁니다.
   - `server/bus.js` 의 `RedisBus`(`REDIS_URL` + `npm i ioredis`)가 전역 이벤트 통로입니다. **실제 Redis 에서 검증하지 않은 뼈대**입니다.
   - `server/store.js` 의 `load/save` 인터페이스를 유지한 채 구현을 교체하세요.
5. 그래도 부족하면 위치 동기화를 전용 실시간 서비스로 분리하는 것을 검토합니다.

## 5. 운영 전 꼭 확인
- **명칭/전례**: `server/mass.js` 의 이름·시간·단계는 자유롭게 바꾸세요. 전례문·성경 번역본·성가 음원은 저작권/사용 허락을 확인하고, 사제 없이 운영하면 "미사"보다 "공동 기도"가 오해가 적습니다. 교구·사제와 상의를 권합니다.
- **위기 안내 번호**: `server/config.js` 의 `careMessage`(109, 1577-0199)를 게시 전에 다시 확인하세요.
- **개인정보**: 이름은 익명, 기도 제목은 이름 없이 24시간 뒤 삭제. 방문 통계는 일별 카운트만 저장합니다. 개인정보 처리방침 문구를 사이트에 추가하세요.
- **필터**: `moderation.js` 의 금칙어는 기본 예시입니다. `EXTRA_BANNED=단어1,단어2` 로 추가하세요.
- **무료 한도는 바뀔 수 있습니다.** 배포 전에 Render·Upstash 가격 페이지를 다시 확인하세요.

## 6. 환경변수
`TIER`(free/paid) `PORT` `MAX_TOTAL` `MAX_PER_ROOM` `TICK_HZ` `AOI_RADIUS` `VISIBLE_CAP` `BANDWIDTH_BUDGET_GB` `BANDWIDTH_OVERHEAD`
`UPSTASH_REDIS_REST_URL` `UPSTASH_REDIS_REST_TOKEN` `PERSIST_EVERY_SEC` `REDIS_URL` `ALLOWED_ORIGINS` `SERVE_STATIC` `TRUST_PROXY` `MASS_DEMO` `EXTRA_BANNED`
