import { encodeMove, decodeSnapshot } from './shared/protocol.js';
import { WS_URL } from './config.js';

// 웹소켓 연결 + 자동 재접속(지수 백오프). 무료 서버는 잠들거나 재시작될 수 있으므로 필수입니다.
export class Net {
  constructor() {
    this.ws = null;
    this.handlers = {};
    this.getJoin = null;
    this.tries = 0;
    this.closedByUs = false;
    this.hb = null;
    this.state = 'idle';
  }

  on(type, fn) { (this.handlers[type] ||= []).push(fn); return this; }
  emit(type, ...args) { (this.handlers[type] || []).forEach((fn) => fn(...args)); }

  setState(s) {
    this.state = s;
    this.emit('status', s);
  }

  url() {
    if (WS_URL) return WS_URL;
    return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
  }

  // getJoin: 접속할 때마다 호출되어 { name, look, x, z } 를 돌려주는 함수
  connect(getJoin) {
    this.getJoin = getJoin;
    this.closedByUs = false;
    this.open();
  }

  open() {
    this.setState(this.tries ? 'reconnecting' : 'connecting');
    let ws;
    try { ws = new WebSocket(this.url()); } catch { this.retry(); return; }
    ws.binaryType = 'arraybuffer';
    this.ws = ws;

    ws.onopen = () => {
      this.tries = 0;
      this.setState('open');
      ws.send(JSON.stringify({ t: 'join', ...this.getJoin() }));
      clearInterval(this.hb);
      this.hb = setInterval(() => this.sendJSON({ t: 'hb' }), 25000); // 유휴 상태에서도 연결 유지
    };
    ws.onmessage = (e) => {
      if (typeof e.data === 'string') {
        let m;
        try { m = JSON.parse(e.data); } catch { return; }
        if (m.t === 'full') this.closedByUs = true; // 정원/예산 초과 → 재접속하지 않음
        this.emit(m.t, m);
      } else {
        this.emit('snap', decodeSnapshot(e.data));
      }
    };
    ws.onclose = () => {
      clearInterval(this.hb);
      this.emit('disconnected');
      if (this.closedByUs) { this.setState('closed'); return; }
      this.retry();
    };
    ws.onerror = () => {};
  }

  retry() {
    this.tries++;
    const delay = Math.min(15000, 1000 * 2 ** Math.min(this.tries, 4)) + Math.random() * 500;
    this.setState('reconnecting');
    setTimeout(() => { if (!this.closedByUs) this.open(); }, delay);
  }

  // 성당에서 나감: 다시 접속하지 않고 연결을 끊음 (서버는 곧바로 자리를 비움)
  leave() {
    this.closedByUs = true;
    clearInterval(this.hb);
    try { this.ws?.close(1000, 'leave'); } catch { /* 무시 */ }
    this.setState('closed');
  }

  sendMove(x, z, ry, st) {
    if (this.ws && this.ws.readyState === 1) this.ws.send(encodeMove(x, z, ry, st));
  }

  sendJSON(obj) {
    if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(obj));
  }
}
