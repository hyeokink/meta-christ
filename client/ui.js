import { SCARF_COLORS, HAIR_COLORS, HAIR_STYLES, HATS, GLASSES, TOP_COLORS, BOTTOMS, BACKPACKS, normalizeLook } from './looks.js';
import { STATE, DEFAULT_NAMES } from './shared/protocol.js';
import * as H from './history.js';
import { adventInfo, todayIntention, todayWindowIndex, WINDOW_INFO, kstKey } from './liturgy.js';
import { makePrayerCard, shareCard, downloadCard } from './card.js';
import { downloadPrayerIcs, installApp } from './reminder.js';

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
  let stat = { n: 0, level: 0, pray: 0 };
  let conn = 'idle';
  let levelToasted = false;
  // quiet: 다른 사람의 발소리·동작 소리를 끔 (대화는 없어졌으므로 소리 전용)
  const settings = { hideOthers: false, labels: true, quiet: false, showStreak: false, ...store.get('settings', {}) };
  const randomName = () => DEFAULT_NAMES[Math.floor(Math.random() * DEFAULT_NAMES.length)];
  const cleanName = (raw) =>
    Array.from(String(raw || '').normalize('NFC').replace(/[^\p{L}\p{N} _-]/gu, '').replace(/\s+/g, ' ').trim()).slice(0, 10).join('').trim();
  let prefs = { name: '', ...store.get('prefs', {}) };
  if (!cleanName(prefs.name)) prefs.name = randomName();
  prefs.look = normalizeLook(prefs.look); // 예전에 저장된 [스카프, 머리색] 도 8칸으로 맞춤
  store.set('prefs', prefs);
  let look = [...prefs.look];

  // ── 선택 버튼 도우미: 색 동그라미(swatch) 또는 글자 칩(chip). 이름 창과 '내 모습' 창이 같은 look 값을 같이 씀 ──
  const optionBtns = []; // [칸 번호, 값, 버튼]
  const optionRow = (idx, items, kind) => {
    const row = h('div', { class: kind === 'chip' ? 'chips' : 'swatches' });
    items.forEach((it, j) => {
      const b = kind === 'chip'
        ? h('button', { type: 'button', class: 'chip' }, it[1])
        : h('button', { type: 'button', class: 'swatch', style: `background:${css(it)}`, 'aria-label': `색 ${j + 1}` });
      b.addEventListener('click', () => { look[idx] = j; syncOptions(); cb.onLook?.(look); }); // 바로 미리보기
      optionBtns.push([idx, j, b]);
      row.append(b);
    });
    return row;
  };
  function syncOptions() { optionBtns.forEach(([idx, j, b]) => b.classList.toggle('on', look[idx] === j)); }
  const group = (label, row) => h('div', { class: 'look-group' }, h('div', { class: 'row-label' }, label), row);

  // ── 이름·스카프 창 (내 이름표를 눌렀을 때만 열림) ──
  const nameInput = h('input', { type: 'text', maxlength: 10, placeholder: '이름 (익명으로 써 주세요)', autocomplete: 'off' });
  const diceBtn = h('button', { type: 'button', onclick: () => { nameInput.value = randomName(); } }, '무작위');
  const saveBtn = h('button', { type: 'button', class: 'primary' }, '저장');
  const cancelBtn = h('button', { type: 'button' }, '닫기');
  const profileCard = h('div', { id: 'profile', hidden: true },
    h('div', { class: 'join-card' },
      h('h1', {}, '이름과 모습'),
      h('p', { class: 'sub' }, '이름은 익명으로, 개인정보는 적지 말아 주세요.'),
      h('div', { class: 'compose' }, nameInput, diceBtn),
      group('스카프', optionRow(0, SCARF_COLORS, 'swatch')),
      group('머리색', optionRow(1, HAIR_COLORS, 'swatch')),
      h('div', { class: 'compose' }, saveBtn, cancelBtn),
    ));

  // ── 내 모습 꾸미기 (메뉴에서 열림). 화면 아래 시트라서 위쪽에서 아바타가 바뀌는 걸 보며 고름 ──
  const saveLookBtn = h('button', { type: 'button', class: 'primary' }, '저장');
  const cancelLookBtn = h('button', { type: 'button' }, '닫기');
  const lookDlg = h('div', { id: 'look-dlg', hidden: true },
    h('div', { class: 'look-head' }, h('strong', {}, '내 모습 꾸미기'), h('span', { class: 'hint' }, '고르면 왼쪽에서 바로 보여요.')),
    group('머리 모양', optionRow(2, HAIR_STYLES, 'chip')),
    group('머리색', optionRow(1, HAIR_COLORS, 'swatch')),
    group('모자', optionRow(3, HATS, 'chip')),
    group('안경', optionRow(4, GLASSES, 'chip')),
    group('옷 색', optionRow(5, TOP_COLORS, 'swatch')),
    group('하의', optionRow(6, BOTTOMS, 'chip')),
    group('가방', optionRow(7, BACKPACKS, 'chip')),
    group('스카프·모자 색', optionRow(0, SCARF_COLORS, 'swatch')),
    h('div', { class: 'compose' }, saveLookBtn, cancelLookBtn));

  function revertLook() { look = [...prefs.look]; syncOptions(); cb.onLook?.(look); }
  function openProfile() {
    if (!lookDlg.hidden) closeLook();
    nameInput.value = prefs.name;
    look = [...prefs.look];
    syncOptions();
    profileCard.hidden = false;
  }
  function closeProfile() { profileCard.hidden = true; revertLook(); }
  function openLook() {
    if (!profileCard.hidden) closeProfile();
    look = [...prefs.look];
    syncOptions();
    showLook(true);
  }
  const showLook = (on) => { lookDlg.hidden = !on; cb.onLookPanel?.(on); }; // app.js 가 아바타를 왼쪽 영역 가운데로 옮김
  function closeLook() { showLook(false); revertLook(); }
  const commit = (name) => {
    prefs = { name, look: [...look] };
    store.set('prefs', prefs);
    cb.onProfile?.({ name, look: [...look] });
  };
  saveBtn.addEventListener('click', () => { profileCard.hidden = true; commit(cleanName(nameInput.value) || randomName()); });
  saveLookBtn.addEventListener('click', () => { showLook(false); commit(prefs.name); });
  cancelBtn.addEventListener('click', closeProfile);
  cancelLookBtn.addEventListener('click', closeLook);
  // 창이 아닌 바깥(어두운 배경)을 누르면 저장하지 않고 닫음
  profileCard.addEventListener('pointerdown', (e) => { if (e.target === profileCard) closeProfile(); });
  nameInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') saveBtn.click(); });

  // ── 상태줄 (좌상단 패널 안) ──
  const statusRow = document.getElementById('status-row') || document.body.appendChild(h('div', { id: 'status-row' }));
  const connPill = h('span', { class: 'pill' });
  const massLine = h('span', { class: 'mass-line' });
  const dailyBtn = h('button', { type: 'button', class: 'daily-btn', onclick: () => openDaily() });
  statusRow.append(connPill, massLine, dailyBtn);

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
      reconnecting: '다시 연결하는 중…', open: `● ${stat.n}명 함께${stat.pray > 0 ? ` · 🙏 ${stat.pray}명 기도 중` : ''}`, closed: '지금은 들어갈 수 없어요',
    }[conn];
    connPill.textContent = text;
    connPill.classList.toggle('live', conn === 'open');
    massLine.textContent = fmtMass();
    massLine.classList.toggle('active', !!mass?.active);
    const adv = adventInfo();
    dailyBtn.textContent = adv ? `🕯 ${adv.name}` : '🕯 오늘';
  }
  setInterval(() => { if (!document.hidden) renderStatus(); }, 1000); // 탭이 가려진 동안은 갱신하지 않음

  // ── 오른쪽 아래: 버튼 하나 → 부채꼴로 펼쳐지는 동작 (안녕·감사·기도) ──
  const FAN_R = 96;
  const emoteBtns = {};
  const fanDefs = [[STATE.GREET, '안녕', 98], [STATE.BOW, '감사', 135], [STATE.PRAY, '기도', 172]];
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

  // ── 우측 상단: 네모 4개 메뉴 (성가 + 설정) ──
  const musicBtn = h('button', { type: 'button', class: 'primary', onclick: () => cb.onMusic?.() }, '성가 켜기');
  function toggle(key, label) {
    const box = h('input', { type: 'checkbox' });
    box.checked = !!settings[key];
    box.addEventListener('change', () => { settings[key] = box.checked; store.set('settings', settings); applySettings(); });
    return h('label', { class: 'toggle' }, box, h('span', {}, label));
  }
  function applySettings() { cb.onSettings?.({ ...settings }); if (!historyDlg.hidden) renderHistory(); }
  const menuPanel = h('div', { id: 'menu-panel', hidden: true },
    musicBtn,
    h('button', { type: 'button', onclick: () => { toggleMenu(false); openLook(); } }, '내 모습 꾸미기'),
    h('button', { type: 'button', onclick: () => { toggleMenu(false); openDaily(); } }, '🪟 오늘의 창 · 지향'),
    h('button', { type: 'button', onclick: () => { toggleMenu(false); openHistory(); } }, '🗓 내 기도 기록'),
    h('button', { type: 'button', onclick: () => { toggleMenu(false); openCard(); } }, '🖼 기도 카드 만들기'),
    h('button', { type: 'button', onclick: () => { toggleMenu(false); downloadPrayerIcs(); toast('캘린더에 추가하면 기도 시간 5분 전에 알려 드려요.'); } }, '🔔 기도 시간 알림 (캘린더)'),
    h('button', { type: 'button', onclick: () => { toggleMenu(false); installApp(toast); } }, '📲 홈 화면에 추가'),
    toggle('quiet', '조용한 모드 (다른 사람 발소리·동작 소리 끄기)'),
    toggle('hideOthers', '다른 사람 숨기기'),
    toggle('labels', '이름표 보기'),
    toggle('showStreak', '이어서 기도한 일수 보기 (끄면 숨겨요)'),
    h('p', { class: 'hint' }, '마음이 많이 힘들 땐 자살예방상담전화 109(24시간)에 연락해 보세요. 이 공간은 전문 상담을 대신하지 않아요.'));
  const menuBtn = h('button', { type: 'button', id: 'menu-btn', 'aria-label': '메뉴', 'aria-expanded': 'false' },
    h('span', { class: 'grid4' }, h('i'), h('i'), h('i'), h('i')));
  const toggleMenu = (force) => {
    const open = force !== undefined ? force : menuPanel.hidden;
    menuPanel.hidden = !open;
    menuBtn.classList.toggle('on', open);
    menuBtn.setAttribute('aria-expanded', String(open));
  };
  menuBtn.addEventListener('click', () => toggleMenu());

  document.addEventListener('pointerdown', (e) => {
    if (fan.classList.contains('open') && !fan.contains(e.target)) toggleFan(false);
    if (!menuPanel.hidden && !menuPanel.contains(e.target) && !menuBtn.contains(e.target)) toggleMenu(false);
  });

  // ── 촛대 기도문 창 ──
  const candleText = h('textarea', { rows: 5, maxlength: 200, placeholder: '기도문을 적어 주세요', autocomplete: 'off' });
  const candleTitle = h('h1', {});
  const candleActions = h('div', { class: 'compose' });
  const CANDLE_SUB = '촛불을 누른 다른 분들께 보여요. 이름은 보이지 않아요. 개인정보는 적지 말아 주세요.';
  const candleSub = h('p', { class: 'sub' }, CANDLE_SUB);
  const candleDlg = h('div', { id: 'candle-dlg', hidden: true },
    h('div', { class: 'join-card' },
      candleTitle,
      candleSub,
      candleText, candleActions));
  function openCandle({ mode, slot, text, n = 0 }) {
    candleText.value = text || '';
    candleSub.textContent = mode === 'mine' && n > 0 ? `${CANDLE_SUB} 지금까지 이 기도에 함께한 분이 ${n}명이에요.` : CANDLE_SUB;
    candleActions.replaceChildren();
    const closeBtn = h('button', { type: 'button', onclick: () => (candleDlg.hidden = true) }, '닫기');
    const submit = (label) => h('button', {
      type: 'button', class: 'primary',
      onclick: () => {
        const t = candleText.value.trim();
        if (!t) { toast('기도문을 적어 주세요.'); return; }
        candleDlg.hidden = true;
        cb.onLight?.(slot, t);
      },
    }, label);
    if (mode === 'mine') {
      candleTitle.textContent = '내 촛불';
      candleActions.append(submit('수정하기'),
        h('button', { type: 'button', onclick: () => { candleDlg.hidden = true; cb.onSnuff?.(slot); } }, '촛불 끄기'), closeBtn);
    } else {
      candleTitle.textContent = '촛불을 켜고 기도해요';
      candleActions.append(submit('기도하기'), closeBtn);
    }
    candleDlg.hidden = false;
    setTimeout(() => candleText.focus(), 0);
  }

  // ── 토스트 / 위기 안내 / 접속 불가 ──
  const toasts = h('div', { id: 'toasts' });
  const careBox = h('div', { id: 'care', hidden: true });
  function toast(msg) {
    const t = h('div', { class: 'toast' }, msg);
    toasts.append(t);
    setTimeout(() => t.remove(), 4500);
  }

  // ── 기도 시간 안내창 (큰 창 10초 / 작은 창 5초) ──
  const announce = h('div', { id: 'announce', hidden: true });
  let annTimer = null;
  let annHideTimer = null;
  function hideAnnounce() {
    clearTimeout(annTimer);
    announce.classList.remove('show');
    clearTimeout(annHideTimer);
    annHideTimer = setTimeout(() => { announce.hidden = true; }, 700);
  }
  function showAnnounce({ title, lines = [], size = 'big', ms = 10000 }) {
    clearTimeout(annTimer);
    clearTimeout(annHideTimer);
    announce.className = size;
    announce.replaceChildren(
      h('div', { class: 'ann-title' }, title),
      ...lines.map((t) => h('p', { class: 'ann-line' }, t)),
    );
    announce.hidden = false;
    void announce.offsetWidth; // 나타나는 효과가 다시 시작되도록
    announce.classList.add('show');
    annTimer = setTimeout(hideAnnounce, ms);
  }
  announce.addEventListener('click', hideAnnounce);

  // ── 오늘의 창 · 오늘의 공동 지향 ──
  const dailyDlg = h('div', { id: 'daily-dlg', class: 'overlay', hidden: true });
  function openDaily() {
    const idx = todayWindowIndex();
    const w = WINDOW_INFO[idx];
    const a = adventInfo();
    dailyDlg.replaceChildren(h('div', { class: 'join-card' },
      h('h1', {}, a ? `🕯 ${a.name}` : '오늘의 성당'),
      a ? h('p', { class: 'sub' }, `성탄까지 ${a.daysToChristmas}일. 성당 가운데 걸린 대림초가 ${a.week}개 켜져 있어요.`) : null,
      h('div', { class: 'row-label' }, '오늘의 창'),
      h('h2', { class: 'daily-title' }, w.title),
      h('p', { class: 'daily-ref' }, w.ref),
      h('p', { class: 'daily-text' }, w.text),
      h('p', { class: 'daily-ask' }, `묵상 · ${w.ask}`),
      h('div', { class: 'row-label' }, '오늘의 공동 지향'),
      h('p', { class: 'daily-text' }, todayIntention()),
      h('p', { class: 'hint' }, '저녁 기도 시간에 모두가 같은 마음으로 떠올려요.'),
      h('div', { class: 'compose' },
        h('button', { type: 'button', class: 'primary', onclick: () => { dailyDlg.hidden = true; cb.onGoWindow?.(idx); } }, '창 앞으로 가기'),
        h('button', { type: 'button', onclick: () => { dailyDlg.hidden = true; } }, '닫기'))));
    dailyDlg.hidden = false;
  }
  dailyDlg.addEventListener('pointerdown', (e) => { if (e.target === dailyDlg) dailyDlg.hidden = true; });

  // ── 내 기도 기록 (월 달력 + 이력) ──
  const historyDlg = h('div', { id: 'history-dlg', class: 'overlay', hidden: true });
  let calY = 0;
  let calM = 0;
  let selKey = '';
  function openHistory() {
    const k = kstKey();
    calY = Number(k.slice(0, 4)); calM = Number(k.slice(5, 7)) - 1; selKey = k;
    renderHistory();
    historyDlg.hidden = false;
  }
  function shiftMonth(d) {
    calM += d;
    if (calM < 0) { calM = 11; calY--; }
    if (calM > 11) { calM = 0; calY++; }
    renderHistory();
  }
  const snippet = (s) => { const c = Array.from(s); return c.length > 18 ? `${c.slice(0, 18).join('')}…` : s; };
  function renderHistory() {
    const today = kstKey();
    const tot = H.totals();
    const ms = H.monthStats(calY, calM);
    const first = new Date(Date.UTC(calY, calM, 1)).getUTCDay();
    const days = new Date(Date.UTC(calY, calM + 1, 0)).getUTCDate();
    const cells = [];
    for (let i = 0; i < first; i++) cells.push(h('span', { class: 'cal-blank' }));
    for (let d = 1; d <= days; d++) {
      const key = `${calY}-${pad(calM + 1)}-${pad(d)}`;
      const info = H.dayInfo(key);
      cells.push(h('button', { type: 'button', class: `cal-cell${key === today ? ' today' : ''}${key === selKey ? ' sel' : ''}`, onclick: () => { selKey = key; renderHistory(); } },
        h('span', { class: 'cal-num' }, d),
        h('span', { class: 'cal-dots' }, info.visited ? h('i', { class: 'dot v' }) : null, info.prayed ? h('i', { class: 'dot p' }) : null)));
    }
    const di = H.dayInfo(selKey);
    const parts = [];
    if (di.visited) parts.push('방문');
    if (di.c) parts.push('촛불 기도');
    if (di.p) parts.push('기도 동작으로 기도');
    if (di.m) parts.push('정해진 기도 시간에 함께');
    if (di.a) parts.push(`다른 분의 기도에 함께 ${di.a}번`);
    if (di.amenRecv) parts.push(`나를 위해 함께 기도한 분 ${di.amenRecv}명`);
    const selLabel = `${Number(selKey.slice(5, 7))}월 ${Number(selKey.slice(8, 10))}일`;
    const st = H.streak();
    const streakText = tot.prayDays === 0 ? '오늘 첫 기도를 해 보세요.' : st > 0 ? `${st}일째 이어서 기도하고 있어요.` : '다시 오셨네요. 오늘부터 천천히 이어가요.';
    const candleRows = H.candleList().slice(0, 8).map((c) => h('li', {}, `${c.d.slice(5).replace('-', '/')} · ${snippet(c.text)} · 함께 ${c.n}명`));
    historyDlg.replaceChildren(h('div', { class: 'join-card' },
      h('h1', {}, '내 기도 기록'),
      h('div', { class: 'cal-head' },
        h('button', { type: 'button', 'aria-label': '이전 달', onclick: () => shiftMonth(-1) }, '‹'),
        h('strong', {}, `${calY}년 ${calM + 1}월`),
        h('button', { type: 'button', 'aria-label': '다음 달', onclick: () => shiftMonth(1) }, '›')),
      h('div', { class: 'cal-week' }, ['일', '월', '화', '수', '목', '금', '토'].map((w) => h('span', {}, w))),
      h('div', { class: 'cal-grid' }, cells),
      h('p', { class: 'cal-legend' }, h('i', { class: 'dot v' }), ' 방문   ', h('i', { class: 'dot p' }), ' 기도'),
      h('p', { class: 'cal-sel' }, `${selLabel} · ${parts.length ? parts.join(' · ') : '기록이 없어요.'}`),
      h('div', { class: 'row-label' }, '이번 달'),
      h('p', { class: 'daily-text' }, `방문 ${ms.visit}일 · 기도 ${ms.pray}일`),
      h('div', { class: 'row-label' }, '지금까지'),
      h('p', { class: 'daily-text' }, `방문 ${tot.visitDays}일 · 기도 ${tot.prayDays}일 · 내가 켠 촛불 ${tot.candleCount}번`),
      h('p', { class: 'daily-text' }, `나를 위해 함께 기도해 준 분 ${tot.amenRecv}명 · 내가 다른 분과 함께 기도한 횟수 ${tot.amenGiven}번`),
      settings.showStreak ? h('p', { class: 'hint' }, streakText) : null,
      candleRows.length ? h('div', { class: 'row-label' }, '내 촛불 기도') : null,
      candleRows.length ? h('ul', { class: 'candle-log' }, candleRows) : null,
      h('p', { class: 'hint' }, '이 기록은 이 기기에만 저장돼요. 기기를 바꾸거나 브라우저 데이터를 지우면 사라져요.'),
      h('div', { class: 'compose' }, h('button', { type: 'button', onclick: () => { historyDlg.hidden = true; } }, '닫기'))));
  }
  historyDlg.addEventListener('pointerdown', (e) => { if (e.target === historyDlg) historyDlg.hidden = true; });
  H.subscribe(() => { if (!historyDlg.hidden) renderHistory(); });

  // ── 기도 카드 ──
  const cardDlg = h('div', { id: 'card-dlg', class: 'overlay', hidden: true });
  function openCard() {
    const canvas = makePrayerCard();
    cardDlg.replaceChildren(h('div', { class: 'join-card' },
      h('h1', {}, '기도 카드'),
      h('p', { class: 'sub' }, '친구에게 보내 같이 기도하자고 초대해 보세요.'),
      h('img', { class: 'card-preview', alt: '기도 카드 미리보기', src: canvas.toDataURL('image/png') }),
      h('div', { class: 'compose' },
        h('button', { type: 'button', class: 'primary', onclick: () => shareCard(canvas, toast) }, '공유하기'),
        h('button', { type: 'button', onclick: () => { downloadCard(canvas); toast('이미지를 저장했어요.'); } }, '저장'),
        h('button', { type: 'button', onclick: closeCard }, '닫기'))));
    cardDlg.hidden = false;
  }
  function closeCard() { cardDlg.hidden = true; cardDlg.replaceChildren(); } // 닫으면 큰 미리보기 이미지를 메모리에서 내려놓음
  cardDlg.addEventListener('pointerdown', (e) => { if (e.target === cardDlg) closeCard(); });

  // ── 다른 분의 기도에 '함께 기도해요' (촛불 기도문을 펼쳤을 때만 보임) ──
  const amenBtn = h('button', { type: 'button', id: 'amen-btn', hidden: true, onclick: () => cb.onAmen?.() });
  function showAmen(info) {
    if (!info) { amenBtn.hidden = true; return; }
    amenBtn.hidden = false;
    amenBtn.disabled = !!info.done;
    amenBtn.textContent = `${info.done ? '🙏 함께 기도했어요' : '🙏 함께 기도해요'}${info.n ? ` · ${info.n}명` : ''}`;
  }

  // ── 성가 소리 크기 버튼 (메뉴 버튼 왼쪽): 누를 때마다 중간 → 크게 → 중간 → 끔 → 중간 … ──
  const VOL_SEQ = ['mid', 'high', 'mid', 'off'];
  const VOL_NAME = { mid: '중간', high: '크게', off: '끔' };
  let volIdx = Number(store.get('volIdx', 0)) % VOL_SEQ.length;
  if (!(volIdx >= 0)) volIdx = 0;
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const svgEl = (tag, attrs) => { const e = document.createElementNS(SVG_NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e; };
  function speakerSvg(level) { // 삼각형(스피커) + 물결 무늬. 중간=물결 1개, 크게=물결 2개, 끔=가위표
    const svg = svgEl('svg', { viewBox: '0 0 24 24', width: '24', height: '24', 'aria-hidden': 'true' });
    svg.append(svgEl('path', { d: 'M3 9.5h3.6L12 5v14l-5.4-4.5H3z', fill: 'currentColor' }));
    const line = { fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round' };
    if (level === 'off') {
      svg.append(svgEl('path', { ...line, d: 'M15.5 9.5l5 5M20.5 9.5l-5 5' }));
    } else {
      svg.append(svgEl('path', { ...line, d: 'M15.5 9.2a4 4 0 0 1 0 5.6' }));
      if (level === 'high') svg.append(svgEl('path', { ...line, d: 'M18.4 6.4a8 8 0 0 1 0 11.2' }));
    }
    return svg;
  }
  const volBtn = h('button', { type: 'button', id: 'vol-btn', onclick: () => {
    volIdx = (volIdx + 1) % VOL_SEQ.length;
    store.set('volIdx', volIdx);
    renderVol();
    cb.onVolume?.(VOL_SEQ[volIdx]);
  } });
  function renderVol() {
    const lv = VOL_SEQ[volIdx];
    volBtn.replaceChildren(speakerSvg(lv));
    volBtn.setAttribute('aria-label', `성가 소리 크기: ${VOL_NAME[lv]} (누르면 바뀜)`);
    volBtn.classList.toggle('off', lv === 'off');
  }
  renderVol();

  // ── 뒷문 '나가기' 버튼: 문에 바짝 다가가면 문 위치에(문이 화면 밖이면 화면 아래 가운데에) 나타남 ──
  const exitBtn = h('button', { type: 'button', id: 'exit-btn', hidden: true, onclick: () => cb.onExit?.() }, '나가기');
  let doorKey = '';
  function showDoorExit(pos) {
    if (!pos) { if (!exitBtn.hidden) exitBtn.hidden = true; doorKey = ''; return; }
    const key = pos.docked ? 'dock' : `${Math.round(pos.x)},${Math.round(pos.y)}`;
    if (key === doorKey && !exitBtn.hidden) return;
    doorKey = key;
    exitBtn.hidden = false;
    exitBtn.classList.toggle('docked', !!pos.docked);
    if (pos.docked) { exitBtn.style.left = ''; exitBtn.style.top = ''; } else { exitBtn.style.left = `${pos.x}px`; exitBtn.style.top = `${pos.y}px`; }
  }

  // ── 자리 비움 경고 / 나감 화면 ──
  const idleBox = h('div', { id: 'idle-warn', hidden: true });
  function showIdle(sec) {
    idleBox.hidden = false;
    idleBox.textContent = `곧 자리를 비운 것으로 보고 나가요 (${sec}초). 화면을 누르면 계속 머물 수 있어요.`;
  }
  function hideIdle() { idleBox.hidden = true; }
  const exitScreen = h('div', { id: 'exit-screen', hidden: true });
  function showExitScreen(reason) {
    const idle = reason === 'idle';
    exitScreen.replaceChildren(h('div', { class: 'join-card' },
      h('h1', {}, idle ? '자리를 비워 나왔어요' : '성당에서 나왔어요'),
      h('p', { class: 'sub' }, idle ? '3분 동안 움직임이 없어서 연결을 끊었어요. 언제든 다시 들어올 수 있어요.' : '오늘도 함께해 주셔서 감사합니다. 평안히 지내세요.'),
      h('div', { class: 'compose' }, h('button', { type: 'button', class: 'primary', onclick: () => location.reload() }, '다시 들어가기')),
      h('p', { class: 'hint' }, '이 창은 닫으셔도 돼요.')));
    exitScreen.hidden = false;
    exitBtn.hidden = true; idleBox.hidden = true; amenBtn.hidden = true; fan.hidden = true; menuPanel.hidden = true;
  }

  document.body.append(profileCard, lookDlg, candleDlg, fan, volBtn, menuBtn, menuPanel, toasts, careBox, announce, dailyDlg, historyDlg, cardDlg, amenBtn, exitBtn, idleBox, exitScreen);
  applySettings();
  cb.onVolume?.(VOL_SEQ[volIdx]); // 저장해 둔 소리 크기를 처음에 적용

  return {
    settings,
    showAnnounce,
    showAmen,
    showDoorExit,
    showIdle,
    hideIdle,
    showExitScreen,
    openDaily,
    openHistory,
    openProfile,
    openCandle,
    toast,
    setProfile({ name, look: lk }) { // 서버가 정한 값(이름 필터·대기시간)으로 내 정보를 되돌릴 때
      prefs = { name, look: normalizeLook(lk) };
      look = [...prefs.look];
      store.set('prefs', prefs);
    },
    setMusic(on) {
      musicBtn.textContent = on ? '성가 끄기' : '성가 켜기';
      musicBtn.classList.toggle('on', on);
    },
    onJoined() {
      fan.hidden = false;
      careBox.hidden = true;
      if (!store.get('nameHintShown', false)) {
        store.set('nameHintShown', true);
        toast('머리 위 이름표를 누르면 이름과 스카프를 바꿀 수 있어요.');
      }
    },
    showFull(msg, onRetry) {
      careBox.replaceChildren(h('div', { class: 'care-card' }, h('p', {  }, msg),
        h('button', { type: 'button', class: 'primary', onclick: () => { careBox.hidden = true; onRetry?.(); } }, '다시 시도')));
      careBox.hidden = false;
    },
    setConn(s) { conn = s; renderStatus(); },
    setStat(s) {
      stat = { ...stat, ...s };
      if (stat.level >= 2 && !levelToasted) { levelToasted = true; toast('지금은 접속이 많아 다른 분들의 움직임이 잠시 멈춰 보여요.'); }
      if (stat.level < 2) levelToasted = false;
      renderStatus();
    },
    setMass(m) { mass = m; renderStatus(); },
    setServerTime(t) { timeOffset = t - Date.now(); },
    setEmoteActive(st) { Object.entries(emoteBtns).forEach(([k, b]) => b.classList.toggle('on', Number(k) === st)); },
    showCare(msg) {
      careBox.replaceChildren(h('div', { class: 'care-card' }, h('p', {}, msg), h('button', { type: 'button', class: 'primary', onclick: () => (careBox.hidden = true) }, '확인')));
      careBox.hidden = false;
    },
    initialName: prefs.name,
    initialLook: [...prefs.look],
    openLook,
  };
}
