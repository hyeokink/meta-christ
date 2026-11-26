import { SCARF_COLORS, HAIR_COLORS } from './avatarLite.js';
import { STATE, DEFAULT_NAMES } from './shared/protocol.js';

// 사용자 입력은 항상 텍스트 노드로만 넣습니다 (innerHTML 금지 → XSS 방지).
const h = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) {
    if (c == null || c === false) continue;
    e.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return e;
};

const css = (n) => `#${n.toString(16).padStart(6, '0')}`;
const KST_FMT = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false });
const pad = (n) => String(n).padStart(2, '0');

const store = {
  get(k, d) { try { const v = localStorage.getItem('cathedral:' + k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('cathedral:' + k, JSON.stringify(v)); } catch { /* 무시 */ } },
};

export function createUI(cb) {
  let mass = null;
  let timeOffset = 0;
  let stat = { n: 0, level: 0 };
  let conn = 'idle';
  let levelToasted = false;
  const settings = { hideOthers: false, labels: true, quiet: false, ...store.get('settings', {}) };
  const randomName = () => DEFAULT_NAMES[Math.floor(Math.random() * DEFAULT_NAMES.length)];
  const cleanName = (raw) =>
    Array.from(String(raw || '').normalize('NFC').replace(/[^\p{L}\p{N} _-]/gu, '').replace(/\s+/g, ' ').trim()).slice(0, 10).join('').trim();
  let prefs = { name: '', look: [0, 0], ...store.get('prefs', {}) };
  if (!cleanName(prefs.name)) prefs.name = randomName(); // 처음 들어오면 무작위 이름 (입장 창 없음)
  store.set('prefs', prefs);
  let look = [...prefs.look];

  // ── 이름·스카프 창 (내 이름표를 눌렀을 때만 열림) ──
  const nameInput = h('input', { type: 'text', maxlength: 10, placeholder: '이름 (익명으로 써 주세요)', autocomplete: 'off' });
  const swatchRows = [];
  const swatchRow = (colors, idx) => {
    const row = h('div', { class: 'swatches' });
    colors.forEach((c, i) => {
      const b = h('button', { type: 'button', class: 'swatch', style: `background:${css(c)}`, 'aria-label': `색 ${i + 1}` });
      b.addEventListener('click', () => {
        look[idx] = i;
        syncSwatches();
        cb.onLook?.(look); // 저장 전에도 바로 미리보기
      });
      row.append(b);
    });
    swatchRows[idx] = row;
    return row;
  };
  function syncSwatches() {
    swatchRows.forEach((row, idx) => [...row.children].forEach((x, j) => x.classList.toggle('on', look[idx] === j)));
  }
  const diceBtn = h('button', { type: 'button', onclick: () => { nameInput.value = randomName(); } }, '무작위');
  const saveBtn = h('button', { type: 'button', class: 'primary' }, '저장');
  const cancelBtn = h('button', { type: 'button' }, '닫기');
  const profileCard = h('div', { id: 'profile', hidden: true },
    h('div', { class: 'join-card' },
      h('h1', {}, '이름과 모습'),
      h('p', { class: 'sub' }, '이름은 익명으로, 개인정보는 적지 말아 주세요.'),
      h('div', { class: 'compose' }, nameInput, diceBtn),
      h('div', { class: 'row-label' }, '스카프'), swatchRow(SCARF_COLORS, 0),
      h('div', { class: 'row-label' }, '머리색'), swatchRow(HAIR_COLORS, 1),
      h('div', { class: 'compose' }, saveBtn, cancelBtn),
    ));
  function openProfile() {
    nameInput.value = prefs.name;
    look = [...prefs.look];
    syncSwatches();
    profileCard.hidden = false;
  }
  function closeProfile() {
    profileCard.hidden = true;
    look = [...prefs.look];
    cb.onLook?.(look); // 저장하지 않았다면 원래 색으로 되돌림
  }
  saveBtn.addEventListener('click', () => {
    const name = cleanName(nameInput.value) || randomName();
    prefs = { name, look: [...look] };
    store.set('prefs', prefs);
    profileCard.hidden = true;
    cb.onProfile?.({ name, look: [...look] });
  });
  cancelBtn.addEventListener('click', closeProfile);
  nameInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') saveBtn.click(); });

  // ── 상태줄 (기존 HUD 패널 안) ──
  const statusRow = document.getElementById('status-row') || document.body.appendChild(h('div', { id: 'status-row' }));
  const connPill = h('span', { class: 'pill' });
  const massLine = h('span', { class: 'mass-line' });
  statusRow.append(connPill, massLine);

  function fmtMass() {
    if (!mass) return '';
    const now = Date.now() + timeOffset;
    if (mass.active) {
      const left = Math.max(0, Math.round((mass.phaseEndsAt - now) / 1000));
      return `${mass.name} · ${mass.phaseName} (${Math.floor(left / 60)}:${pad(left % 60)})`;
    }
    if (mass.next) return `다음 ${mass.next.name} ${KST_FMT.format(new Date(mass.next.startsAt))}`;
    return '';
  }
  function renderStatus() {
    const text = {
      idle: '', connecting: '성당 문을 여는 중… (처음에는 최대 1분 걸려요)',
      reconnecting: '다시 연결하는 중…', open: `● ${stat.n}명 함께`, closed: '지금은 들어갈 수 없어요',
    }[conn];
    connPill.textContent = text;
    connPill.classList.toggle('live', conn === 'open');
    massLine.textContent = fmtMass();
    massLine.classList.toggle('active', !!mass?.active);
  }
  setInterval(renderStatus, 1000);

  // ── 오른쪽 아래: 버튼 하나 → 부채꼴로 펼쳐지는 동작 (인사·감사·기도) ──
  const FAN_R = 96;
  const emoteBtns = {};
  const fanDefs = [[STATE.GREET, '인사', 98], [STATE.BOW, '감사', 135], [STATE.PRAY, '기도', 172]];
  const fanItems = fanDefs.map(([st, label, deg], i) => {
    const rad = (deg * Math.PI) / 180;
    const dx = Math.round(Math.cos(rad) * FAN_R);
    const dy = Math.round(-Math.sin(rad) * FAN_R);
    const b = h('button', { type: 'button', class: 'fan-item', style: `--dx:${dx}px;--dy:${dy}px;--i:${i}`, tabindex: '-1' }, label);
    b.addEventListener('click', () => { cb.onEmote(st); toggleFan(false); });
    emoteBtns[st] = b;
    return b;
  });
  const fanMain = h('button', { type: 'button', class: 'fan-main', 'aria-label': '동작 메뉴', 'aria-expanded': 'false' }, '🙏');
  const fan = h('div', { id: 'fan', hidden: true }, ...fanItems, fanMain);
  function toggleFan(force) {
    const open = force !== undefined ? force : !fan.classList.contains('open');
    fan.classList.toggle('open', open);
    fanMain.textContent = open ? '✕' : '🙏';
    fanMain.setAttribute('aria-expanded', String(open));
    fanItems.forEach((b) => (b.tabIndex = open ? 0 : -1));
  }
  fanMain.addEventListener('click', () => toggleFan());
  document.addEventListener('pointerdown', (e) => {
    if (fan.classList.contains('open') && !fan.contains(e.target)) toggleFan(false);
  });

  // 촛불·대화/기도는 위쪽 패널로 옮김
  const candleBtn = h('button', { type: 'button', hidden: true, onclick: () => cb.onCandle() }, '촛불');
  const drawerBtn = h('button', { type: 'button', hidden: true, onclick: () => toggleDrawer() }, '대화·기도');
  (document.querySelector('.controls-row') || document.body).append(candleBtn, drawerBtn);

  // ── 서랍 ──
  const chatLog = h('div', { class: 'log' });
  const chatInput = h('input', { type: 'text', maxlength: 80, placeholder: '짧은 인사를 남겨요', autocomplete: 'off' });
  const prayerList = h('div', { class: 'log' });
  const prayerInput = h('input', { type: 'text', maxlength: 100, placeholder: '기도 제목을 익명으로 남겨요', autocomplete: 'off' });
  const peopleList = h('div', { class: 'log' });
  const panes = {
    chat: h('div', { class: 'pane' }, chatLog, h('div', { class: 'compose' }, chatInput, h('button', { type: 'button', onclick: sendChat }, '보내기'))),
    prayer: h('div', { class: 'pane' }, prayerList, h('div', { class: 'compose' }, prayerInput, h('button', { type: 'button', onclick: sendPrayer }, '남기기')),
      h('p', { class: 'hint' }, '기도 제목은 이름 없이 올라가고 24시간 뒤 사라져요.')),
    people: h('div', { class: 'pane' }, peopleList),
    settings: h('div', { class: 'pane' },
      toggle('quiet', '조용한 모드 (대화 숨기기)'),
      toggle('hideOthers', '다른 사람 숨기기'),
      toggle('labels', '이름표 보기'),
      h('p', { class: 'hint' }, '마음이 많이 힘들 땐 자살예방상담전화 109(24시간)에 연락해 보세요. 이 공간은 전문 상담을 대신하지 않아요.')),
  };
  const tabNames = { chat: '대화', prayer: '기도', people: '사람', settings: '설정' };
  const tabs = h('div', { class: 'tabs' });
  Object.entries(tabNames).forEach(([k, label]) => tabs.append(h('button', { type: 'button', 'data-tab': k, onclick: () => showTab(k) }, label)));
  const drawer = h('div', { id: 'drawer', hidden: true }, tabs, ...Object.values(panes));

  function toggle(key, label) {
    const box = h('input', { type: 'checkbox' });
    box.checked = !!settings[key];
    box.addEventListener('change', () => { settings[key] = box.checked; store.set('settings', settings); applySettings(); });
    return h('label', { class: 'toggle' }, box, h('span', {}, label));
  }
  function applySettings() {
    chatFloat.hidden = settings.quiet;
    cb.onSettings?.({ ...settings });
  }
  function showTab(k) {
    Object.entries(panes).forEach(([n, el]) => (el.hidden = n !== k));
    [...tabs.children].forEach((b) => b.classList.toggle('on', b.dataset.tab === k));
    if (k === 'people') renderPeople();
  }
  function toggleDrawer(force) {
    drawer.hidden = force !== undefined ? !force : !drawer.hidden;
    drawerBtn.classList.toggle('on', !drawer.hidden);
    if (!drawer.hidden) showTab(tabs.querySelector('.on')?.dataset.tab || 'chat');
  }
  function sendChat() { const t = chatInput.value.trim(); if (t) { cb.onChat(t); chatInput.value = ''; } }
  function sendPrayer() { const t = prayerInput.value.trim(); if (t) { cb.onPrayer(t); prayerInput.value = ''; } }
  chatInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') sendChat(); });
  prayerInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') sendPrayer(); });

  // ── 채팅 오버레이 / 토스트 / 위기 안내 ──
  const chatFloat = h('div', { id: 'chat-float' });
  const toasts = h('div', { id: 'toasts' });
  const careBox = h('div', { id: 'care', hidden: true });

  function addLine(container, el, max) {
    container.append(el);
    while (container.children.length > max) container.firstChild.remove();
    container.scrollTop = container.scrollHeight;
  }

  let peopleCache = [];
  function renderPeople() {
    peopleList.replaceChildren();
    if (!peopleCache.length) peopleList.append(h('p', { class: 'hint' }, '지금은 나 혼자예요.'));
    peopleCache.forEach((p) => {
      peopleList.append(h('div', { class: 'person' },
        h('span', {}, p.name + (p.blocked ? ' (차단됨)' : '')),
        h('span', { class: 'person-actions' },
          h('button', { type: 'button', onclick: () => { cb.onBlock(p.id, !p.blocked); } }, p.blocked ? '해제' : '차단'),
          h('button', { type: 'button', onclick: () => { cb.onReport(p.id); } }, '신고'))));
    });
  }

  document.body.append(profileCard, fan, drawer, chatFloat, toasts, careBox);
  showTab('chat');
  applySettings();

  return {
    settings,
    openProfile,
    // 서버가 정한 값(이름 필터·대기시간)으로 내 정보를 되돌릴 때
    setProfile({ name, look: lk }) {
      prefs = { name, look: [...lk] };
      look = [...lk];
      store.set('prefs', prefs);
    },
    onJoined() {
      fan.hidden = false;
      candleBtn.hidden = false;
      drawerBtn.hidden = false;
      careBox.hidden = true;
      if (!store.get('nameHintShown', false)) {
        store.set('nameHintShown', true);
        this.toast('머리 위 이름표를 누르면 이름과 스카프를 바꿀 수 있어요.');
      }
    },
    showFull(msg, onRetry) {
      careBox.replaceChildren(h('div', { class: 'care-card' }, h('p', {}, msg),
        h('button', { type: 'button', class: 'primary', onclick: () => { careBox.hidden = true; onRetry?.(); } }, '다시 시도')));
      careBox.hidden = false;
    },
    setConn(s) {
      conn = s;
      renderStatus();
    },
    setStat(s) {
      stat = { ...stat, ...s };
      if (stat.level >= 2 && !levelToasted) { levelToasted = true; this.toast('지금은 접속이 많아 다른 분들의 움직임이 잠시 멈춰 보여요.'); }
      if (stat.level < 2) levelToasted = false;
      renderStatus();
    },
    setMass(m) { mass = m; renderStatus(); },
    setServerTime(t) { timeOffset = t - Date.now(); },
    setEmoteActive(st) { Object.entries(emoteBtns).forEach(([k, b]) => b.classList.toggle('on', Number(k) === st)); },
    setRoster(list) { peopleCache = list; if (!panes.people.hidden && !drawer.hidden) renderPeople(); },
    addChat(name, text, mine) {
      const line = () => h('div', { class: 'line' + (mine ? ' mine' : '') }, h('b', {}, name), ' ', text);
      addLine(chatLog, line(), 100);
      if (!settings.quiet) {
        const f = line();
        addLine(chatFloat, f, 4);
        setTimeout(() => f.remove(), 12000);
      }
    },
    setPrayers(list) { prayerList.replaceChildren(); list.forEach((p) => this.addPrayer(p)); },
    addPrayer(p) { addLine(prayerList, h('div', { class: 'line' }, p.text), 60); },
    toast(msg) {
      const t = h('div', { class: 'toast' }, msg);
      toasts.append(t);
      setTimeout(() => t.remove(), 4500);
    },
    showCare(msg) {
      careBox.replaceChildren(h('div', { class: 'care-card' }, h('p', {}, msg), h('button', { type: 'button', class: 'primary', onclick: () => (careBox.hidden = true) }, '확인')));
      careBox.hidden = false;
    },
    initialName: prefs.name,
    initialLook: [...prefs.look],
  };
}
