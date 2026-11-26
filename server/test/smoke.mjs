// 서버를 실제로 띄워 가짜 클라이언트 여러 명으로 핵심 동작을 검사합니다.  실행: npm test
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import WebSocket from 'ws';
import { encodeMove, decodeSnapshot, STATE } from '../../client/shared/protocol.js';

const PORT = 10555;
const dir = path.dirname(fileURLToPath(import.meta.url));
const child = spawn('node', [path.join(dir, '../server.js')], {
  env: { ...process.env, PORT: String(PORT), MASS_DEMO: '1', MAX_TOTAL: '3', TICK_HZ: '20', AOI_RADIUS: '20' },
  stdio: ['ignore', 'pipe', 'inherit'],
});
let ready;
const up = new Promise((r) => (ready = r));
child.stdout.on('data', (d) => { if (String(d).includes('[cathedral]')) ready(); });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (name, ok, extra = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  ' + extra}`);
  if (!ok) fails++;
};

function client(name, x, z) {
  const c = { name, json: [], snaps: [], ws: new WebSocket(`ws://127.0.0.1:${PORT}/ws`) };
  c.ws.binaryType = 'arraybuffer';
  c.ws.on('message', (d, bin) => {
    if (bin) c.snaps.push(decodeSnapshot(d));
    else { const m = JSON.parse(d.toString()); c.json.push(m); if (m.t === 'welcome') c.id = m.id; }
  });
  c.open = new Promise((r) => c.ws.on('open', () => { c.ws.send(JSON.stringify({ t: 'join', name, look: [1, 2], x, z })); r(); }));
  c.send = (o) => c.ws.send(JSON.stringify(o));
  c.move = (px, pz, st = STATE.WALK) => c.ws.send(encodeMove(px, pz, 0, st));
  c.has = (t) => c.json.find((m) => m.t === t);
  return c;
}

await up;
try {
  const health = await (await fetch(`http://127.0.0.1:${PORT}/healthz`)).json();
  check('healthz 응답', health.ok === true);

  const A = client('가나', 0, 16);
  await A.open; await sleep(150);
  check('A 입장(welcome)', !!A.has('welcome') && A.has('welcome').mass?.active === true);

  const B = client('다라', 2, 14);
  await B.open; await sleep(150);
  check('B 입장 → A 가 joined 수신', A.json.some((m) => m.t === 'joined' && m.p.name === '다라'));

  const C = client('마바', 0, -20); // A 와 36 떨어져 AOI(20) 밖
  await C.open; await sleep(250);
  check('먼 C 는 A 에게 숨김 처리', A.snaps.some((s) => s.hides.includes(C.id)));

  A.move(1, 15.5); await sleep(150);
  check('가까운 B 가 A 의 이동 수신', B.snaps.some((s) => s.updates.some((u) => u.id === A.id && Math.abs(u.x - 1) < 0.02)));
  check('먼 C 는 A 의 이동을 받지 않음', !C.snaps.some((s) => s.updates.some((u) => u.id === A.id)));

  A.move(1, 15.5, STATE.GREET); await sleep(150);
  check('인사 동작 상태가 가까운 사람에게 전달', B.snaps.some((s) => s.updates.some((u) => u.id === A.id && u.st === STATE.GREET)));

  A.move(-10, -25); await sleep(150); // 순간이동 시도 → 속도 제한으로 잘려야 함
  const tele = B.snaps.flatMap((s) => s.updates).filter((u) => u.id === A.id).pop();
  check('순간이동은 속도 제한으로 차단', tele && tele.z > 10, JSON.stringify(tele));

  const D = client('사아', 0, 0);
  await D.open; await sleep(200);
  check('정원 초과(MAX_TOTAL=3) 시 full', !!D.has('full'));

  A.send({ t: 'chat', text: '안녕하세요' }); await sleep(100);
  check('채팅이 같은 방에 전달', B.json.some((m) => m.t === 'chat' && m.text === '안녕하세요'));

  await sleep(1600);
  A.send({ t: 'chat', text: 'www.spam.com 놀러오세요' }); await sleep(100);
  check('링크 채팅 차단', !B.json.some((m) => m.t === 'chat' && m.text.includes('spam')) && !!A.has('notice'));

  await sleep(1600);
  A.send({ t: 'chat', text: '죽고 싶어요' }); await sleep(100);
  check('위기 문구는 공개하지 않고 본인에게 안내', !B.json.some((m) => m.t === 'chat' && m.text.includes('죽고')) && !!A.has('care'));

  A.send({ t: 'candle' }); await sleep(150);
  check('촛불이 모든 접속자에게 전달', B.json.some((m) => m.t === 'candle') && C.json.some((m) => m.t === 'candle'));
  const nBefore = A.json.filter((m) => m.t === 'notice').length;
  A.send({ t: 'candle' }); await sleep(100);
  check('촛불 재사용 대기시간', A.json.filter((m) => m.t === 'notice').length > nBefore && B.json.filter((m) => m.t === 'candle').length === 1);

  A.send({ t: 'prayer', text: '모두 평안하기를' }); await sleep(100);
  check('기도 제목 전역 전달(익명)', B.json.some((m) => m.t === 'prayer' && m.p.text === '모두 평안하기를' && !m.p.n));

  A.send({ t: 'profile', name: '새 이름', look: [2, 1] }); await sleep(100);
  check('이름·스카프 변경이 같은 방에 전달', B.json.some((m) => m.t === 'profile' && m.p.name === '새 이름' && m.p.look[0] === 2));

  for (const x of [B, C]) x.send({ t: 'report', id: A.id });
  await sleep(100);
  check('신고 접수 알림', !!B.has('notice'));

  C.ws.close(); await sleep(200);
  check('퇴장 시 left 전달', A.json.some((m) => m.t === 'left' && m.id === C.id));

  const bytesOk = await new Promise((r) => { const w = new WebSocket(`ws://127.0.0.1:${PORT}/ws`); w.on('open', () => { w.send(Buffer.alloc(2000)); }); w.on('close', () => r(true)); w.on('error', () => r(true)); });
  check('과대 메시지 연결 종료', bytesOk);
} catch (e) {
  console.error('테스트 중 오류', e); fails++;
}
child.kill('SIGTERM');
await sleep(700);
console.log(fails ? `\n${fails}건 실패` : '\n모두 통과');
process.exit(fails ? 1 : 0);
