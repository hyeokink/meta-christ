import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CATHEDRAL_BOUNDS, createCathedral } from './cathedral.js';
import { createAvatar, disposeAvatar } from './avatar.js?v=11';
import { Net } from './net.js';
import { RemotePlayers } from './remotePlayers.js';
import { createCandleStands } from './candles.js';
import { createUI } from './ui.js';
import { makeLabel, setBubble } from './avatarLite.js';
import { SCARF_COLORS, HAIR_COLORS, TOP_COLORS, lookToConfig, structureKey, loadSavedLook, normalizeLook } from './looks.js';
import { BOUNDS, STATE, clampToWorld } from './shared/protocol.js';
import { createPoseState, updatePose, resetPose, applyWalk, WALK_RATE } from './pose.js';
import { collide, groundY, SEATS, candlePos, pewZ, seatRow } from './world.js';
import { createAdvent } from './advent.js';
import * as hist from './history.js';
import { adventInfo, todayIntention, windowSpot } from './liturgy.js';

// 1. 씬, 카메라, 렌더러
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x14100e);
scene.fog = new THREE.Fog(0x14100e, 50, 140);

const isPortrait = window.innerHeight > window.innerWidth;
const camera = new THREE.PerspectiveCamera(isPortrait ? 68 : 56, window.innerWidth / window.innerHeight, 0.1, 280);

// 휴대폰은 화면 픽셀이 매우 촘촘해서 2배로 그리면 그리는 양이 4배가 됨 → 1.5 까지만 (메모리·발열 절약)
const coarsePointer = window.matchMedia?.('(pointer: coarse)').matches;
const MAX_RATIO = Math.min(window.devicePixelRatio, coarsePointer ? 1.5 : 2);
const MIN_RATIO = Math.min(MAX_RATIO, 0.8);
let pixelRatio = MAX_RATIO; // 화면이 느려지면 자동으로 낮췄다가 여유가 생기면 되돌림 (아래 trackPerf)
// 픽셀이 매우 촘촘한 화면(비율 1.75 이상)은 계단 현상이 눈에 잘 안 띄므로 안티앨리어싱을 끔 (GPU 부담이 큼)
const renderer = new THREE.WebGLRenderer({ antialias: MAX_RATIO < 1.75, powerPreference: 'high-performance' });
renderer.setPixelRatio(pixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight);
document.body.appendChild(renderer.domElement);
function setPixelRatio(r) {
  pixelRatio = r;
  renderer.setPixelRatio(r);
  renderer.setSize(window.innerWidth, window.innerHeight);
}

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.enablePan = false;
controls.minDistance = 2.0;
controls.maxDistance = 12.0;
controls.maxPolarAngle = Math.PI * 0.55;
controls.minPolarAngle = Math.PI * 0.10;

// 2. 조명
const ambientLight = new THREE.AmbientLight(0xffedd5, 0.85);
scene.add(ambientLight);
scene.add(new THREE.HemisphereLight(0xffe6c2, 0x2d241e, 0.9));

const apseLight = new THREE.PointLight(0xffdfa8, 40, 68, 1.3);
apseLight.position.set(0, 21, -33);
scene.add(apseLight);

[-20, -4, 12, 26].forEach((zPos) => {
  const pLight = new THREE.PointLight(0xffd799, 22, 48, 1.4);
  pLight.position.set(0, 18, zPos);
  scene.add(pLight);
});

// 3. 성당 및 아바타 생성
const { group: cathedralGroup, flames, cushions } = createCathedral();
scene.add(cathedralGroup);
// 움직이지 않는 성당 모델은 매 프레임 행렬을 다시 계산하지 않음 (불꽃만 계속 갱신)
{
  const live = new Set();
  flames.forEach((f) => f.traverse((o) => live.add(o)));
  cathedralGroup.updateMatrixWorld(true);
  cathedralGroup.traverse((o) => { if (!live.has(o)) o.matrixAutoUpdate = false; });
}

// 대림 화환: 대림 시기에만 보이고, 주일마다 초가 하나씩 켜짐 (날짜는 liturgy.js)
let advent = { update() {}, refresh() {} }; // 화환을 못 만들어도 성당은 열리도록 (선택 장식)
try { advent = createAdvent(scene); } catch (e) { console.warn('[advent] 화환을 만들지 못했어요:', e); }
setInterval(() => advent.refresh(), 60_000);

// 내 아바타: 저장된 '모습(look)'으로 만듦. 모습이 바뀌면 rebuildAvatar 로 새로 만들고 이전 것은 해제함
let myLook = loadSavedLook();
let avatarObj = createAvatar(lookToConfig(myLook));
let kidAvatar = avatarObj.group;
let parts = avatarObj.parts;
let materials = avatarObj.materials;
let headGroup = parts.headGroup;
let builtLookKey = structureKey(myLook);

const startAvatarPos = new THREE.Vector3(0, 0, 16);
const AVATAR_PIVOT_Y = 1.05;
kidAvatar.position.copy(startAvatarPos);
scene.add(kidAvatar);

// 내 머리 위 이름표 (누르면 이름·스카프 창이 열림)
let selfLabel = null;
let bubbleText = '';
let bubbleUntil = 0; // 말풍선을 보이는 시각(ms)
let bubbleShown = '';
const SELF_LABEL_Y = 1.78;
function setSelfLabel(name) {
  if (selfLabel) {
    kidAvatar.remove(selfLabel);
    selfLabel.material.map.dispose();
    selfLabel.material.dispose();
  }
  selfLabel = makeLabel(name);
  selfLabel.visible = !bubbleShown;
  kidAvatar.add(selfLabel);
}

let prevAvatarPos = kidAvatar.position.clone();
let gy = 0; // 지금 서 있는 바닥 높이 (단상을 오르내릴 때 부드럽게 변함)
let prevGy = 0;
camera.position.set(kidAvatar.position.x, 2.2, kidAvatar.position.z + 4.2);
controls.target.set(kidAvatar.position.x, AVATAR_PIVOT_Y, kidAvatar.position.z);
controls.update();

window.resetAvatarPos = function () {
  cancelAuto();
  seat = null;
  emote = 0;
  kidAvatar.position.copy(startAvatarPos);
  tapTarget = null;
  camera.position.y -= gy;
  gy = 0;
  prevGy = 0;
  const deltaX = kidAvatar.position.x - prevAvatarPos.x;
  const deltaZ = kidAvatar.position.z - prevAvatarPos.z;
  camera.position.x += deltaX;
  camera.position.z += deltaZ;
  controls.target.x += deltaX;
  controls.target.z += deltaZ;
  controls.target.y = AVATAR_PIVOT_Y;
  prevAvatarPos.copy(kidAvatar.position);
  controls.update();
};

// 4. 사운드 (발소리 · 동작 소리 · 파이프 오르간 성가)
let audioCtx = null;
let sfxBus = null; // 효과음 공용 출구: 음량 보정 + 갑자기 커지는 소리 방지
let audioPrimed = false;
function ensureAudioCtx() {
  if (!audioCtx) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    audioCtx = new AudioCtx();
    audioCtx.onstatechange = () => console.log('[audio] state:', audioCtx.state);
    const comp = audioCtx.createDynamicsCompressor();
    const gain = audioCtx.createGain();
    gain.gain.value = 1.8;
    gain.connect(comp);
    comp.connect(audioCtx.destination);
    sfxBus = gain;
  }
  if (audioCtx.state !== 'running' && !document.hidden) audioCtx.resume().catch(() => {}); // suspended 뿐 아니라 interrupted(iOS) 도 다시 깨움 (탭이 가려진 동안은 깨우지 않음)
}
// 브라우저는 '사용자 입력' 안에서만 소리를 허용함. 입력이 있을 때마다 켜져 있는지 확인하고, 안 켜졌으면 다시 깨움.
function unlockAudio() {
  ensureAudioCtx();
  if (!audioCtx) return;
  if (audioCtx.state !== 'running' || !audioPrimed) {
    try {
      if (navigator.audioSession) navigator.audioSession.type = 'playback'; // iOS: 무음 스위치가 켜져 있어도 재생
      const s = audioCtx.createBufferSource(); // 무음 한 샘플을 흘려 보내 잠금을 풂 (Safari)
      s.buffer = audioCtx.createBuffer(1, 1, 22050);
      s.connect(audioCtx.destination);
      s.start(0);
      audioPrimed = true;
    } catch (e) { /* 무시 */ }
  }
}
['pointerdown', 'pointerup', 'touchstart', 'touchend', 'mousedown', 'click', 'keydown'].forEach((ev) => window.addEventListener(ev, unlockAudio, { passive: true }));
// 탭이 가려지면(다른 탭·다른 앱·화면 끔) 소리를 멈추고, 돌아오면 이어서 재생
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (audioCtx && audioCtx.state === 'running') audioCtx.suspend().catch(() => {}); return; }
  if (audioCtx && audioCtx.state !== 'running') audioCtx.resume().catch(() => {});
  noteActivity();
});

// 짧은 톤 하나: f0 → f1 로 미끄러지며 attack 후 감쇠
function tone({ f0, f1 = f0, at = 0, dur = 0.1, vol = 0.05, type = 'sine' }) {
  if (document.hidden) return; // 탭이 가려진 동안은 소리를 내지 않음
  try {
    ensureAudioCtx();
    const t0 = audioCtx.currentTime + at;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t0);
    if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(f1, t0 + dur * 0.5);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + Math.min(0.012, dur * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(sfxBus || audioCtx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  } catch (e) {}
}
// 걸을 때 나는 작은 '뽁' 소리. vol: 1 = 내 발소리, 작을수록 멀리 있는 사람
function playPopFootstep(stepIndex, vol = 1) {
  const base = stepIndex % 2 === 0 ? 400 : 450;
  tone({ f0: base, f1: base * 2.1, dur: 0.085, vol: 0.055 * vol });
}
function playGreetSound(vol = 1) { // 안녕: 밝게 올라가는 두 음
  tone({ f0: 587, f1: 660, at: 0, dur: 0.14, vol: 0.06 * vol });
  tone({ f0: 784, f1: 880, at: 0.12, dur: 0.22, vol: 0.06 * vol });
}
function playThanksSound(vol = 1) { // 감사: 부드럽게 내려가는 두 음
  tone({ f0: 659, at: 0, dur: 0.3, vol: 0.055 * vol, type: 'triangle' });
  tone({ f0: 523, at: 0.16, dur: 0.5, vol: 0.055 * vol, type: 'triangle' });
}

// 낮고 긴 종소리: 서로 어긋난 배음 여러 개가 각자 다른 속도로 잦아듦. strikes 번, gap 초 간격으로 울림
function playBell(strikes = 1, gap = 3.4) {
  if (document.hidden) return;
  try {
    ensureAudioCtx();
    if (!audioCtx) return;
    const base = 110; // 낮은 소리
    const partials = [[0.5, 1.0, 9], [1, 0.9, 8], [1.19, 0.5, 6], [1.5, 0.3, 5], [2, 0.4, 4], [2.74, 0.2, 3], [3.0, 0.12, 2.4], [4.07, 0.08, 1.6]]; // [배수, 세기, 잦아드는 초]
    for (let k = 0; k < strikes; k++) {
      const t0 = audioCtx.currentTime + 0.05 + k * gap;
      partials.forEach(([ratio, amp, decay]) => {
        const osc = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.value = base * ratio;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(0.09 * amp, t0 + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + decay);
        osc.connect(g);
        g.connect(sfxBus || audioCtx.destination);
        osc.start(t0);
        osc.stop(t0 + decay + 0.1);
      });
    }
  } catch (e) { /* 무시 */ }
}

// ── 파이프 오르간 성가: 배음이 많은 파형 + 페달 저음 + 잔향(리버브) ──
const CHORD_SEC = 4;
const HYMN = [
  { bass: 65.41, chord: [261.63, 329.63, 392.0, 523.25], mel: [659.25, 783.99, 659.25, 523.25] }, // C
  { bass: 55.0, chord: [261.63, 329.63, 440.0, 523.25], mel: [659.25, 880.0, 659.25, 523.25] }, // Am
  { bass: 87.31, chord: [261.63, 349.23, 440.0, 523.25], mel: [698.46, 880.0, 698.46, 523.25] }, // F
  { bass: 98.0, chord: [246.94, 293.66, 392.0, 493.88], mel: [587.33, 783.99, 587.33, 493.88] }, // G
  { bass: 65.41, chord: [261.63, 329.63, 392.0, 523.25], mel: [659.25, 783.99, 659.25, 523.25] }, // C
  { bass: 87.31, chord: [261.63, 349.23, 440.0, 523.25], mel: [698.46, 880.0, 698.46, 523.25] }, // F
  { bass: 98.0, chord: [246.94, 293.66, 392.0, 493.88], mel: [587.33, 783.99, 587.33, 493.88] }, // G
  { bass: 65.41, chord: [261.63, 329.63, 392.0, 523.25], mel: [523.25, 659.25, 523.25, 392.0] }, // C
];
// 성가 소리 크기 (오른쪽 위 소리 버튼): 중간 / 크게 / 끔
const MUSIC_LEVELS = { mid: 0.7, high: 1.25, off: 0 };
let musicLevel = MUSIC_LEVELS.mid;
let musicOn = false;
let musicBus = null;
let musicTimer = null;
let hymnNext = 0;
let organWave = null;

function makeImpulse(ctx, sec = 3.6, decay = 2.4) {
  const len = Math.floor(ctx.sampleRate * sec);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
  }
  return buf;
}
function organNote(bus, freq, t0, dur, vol) {
  const osc = audioCtx.createOscillator();
  const g = audioCtx.createGain();
  osc.setPeriodicWave(organWave);
  osc.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(vol, t0 + 0.14);
  g.gain.setValueAtTime(vol, t0 + Math.max(0.15, dur - 0.1));
  g.gain.linearRampToValueAtTime(0.0001, t0 + dur + 0.45);
  osc.connect(g);
  g.connect(bus.input);
  osc.start(t0);
  osc.stop(t0 + dur + 0.5);
}
function scheduleHymn() {
  if (!musicOn || !musicBus) return;
  if (hymnNext < audioCtx.currentTime) hymnNext = audioCtx.currentTime + 0.2;
  const bus = musicBus;
  HYMN.forEach((c, i) => {
    const t = hymnNext + i * CHORD_SEC;
    organNote(bus, c.bass, t, CHORD_SEC, 0.2);
    c.chord.forEach((f) => organNote(bus, f, t, CHORD_SEC, 0.075));
    c.mel.forEach((f, k) => organNote(bus, f, t + k, 0.95, 0.06));
  });
  hymnNext += HYMN.length * CHORD_SEC;
  musicTimer = setTimeout(scheduleHymn, Math.max(1000, (hymnNext - audioCtx.currentTime - 4) * 1000));
}
function startMusic() {
  ensureAudioCtx();
  if (!organWave) {
    const imag = new Float32Array([0, 1, 0.55, 0.4, 0.3, 0.22, 0.16, 0.11, 0.08]);
    organWave = audioCtx.createPeriodicWave(new Float32Array(imag.length), imag);
  }
  const master = audioCtx.createGain();
  master.gain.setValueAtTime(0.0001, audioCtx.currentTime);
  master.gain.linearRampToValueAtTime(musicLevel, audioCtx.currentTime + 1.5);
  const lp = audioCtx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 3000;
  const dry = audioCtx.createGain();
  dry.gain.value = 0.6;
  const conv = audioCtx.createConvolver();
  conv.buffer = makeImpulse(audioCtx);
  const wet = audioCtx.createGain();
  wet.gain.value = 0.8;
  lp.connect(dry); dry.connect(master);
  lp.connect(conv); conv.connect(wet); wet.connect(master);
  const comp = audioCtx.createDynamicsCompressor(); // 크게 해도 소리가 깨지지 않게
  master.connect(comp); comp.connect(audioCtx.destination);
  musicBus = { master, input: lp, comp };
  musicOn = true;
  hymnNext = 0;
  scheduleHymn();
}
function stopMusic() {
  musicOn = false;
  clearTimeout(musicTimer);
  const bus = musicBus;
  musicBus = null;
  if (bus) {
    const t = audioCtx.currentTime;
    bus.master.gain.cancelScheduledValues(t);
    bus.master.gain.setValueAtTime(bus.master.gain.value, t);
    bus.master.gain.linearRampToValueAtTime(0.0001, t + 0.6);
    setTimeout(() => { try { bus.master.disconnect(); bus.comp?.disconnect(); } catch (e) {} }, 1200);
  }
}
function setMusicLevel(level) {
  musicLevel = level;
  if (!musicBus || !audioCtx) return;
  const t = audioCtx.currentTime;
  const g = musicBus.master.gain;
  g.cancelScheduledValues(t);
  g.setValueAtTime(g.value, t);
  g.linearRampToValueAtTime(level, t + 0.25);
}
function toggleMusic() {
  if (musicOn) stopMusic(); else startMusic();
  ui.setMusic(musicOn);
  if (musicOn && musicLevel === 0) ui.toast('성가 소리가 꺼져 있어요. 오른쪽 위 소리 버튼으로 켜 주세요.');
  if (musicOn) setTimeout(() => { if (audioCtx && audioCtx.state !== 'running') ui.toast('브라우저가 소리를 막고 있어요. 이 사이트의 소리 허용, 기기 음량, 무음 모드를 확인해 주세요.'); }, 900);
}

// 5. 이동 입력 (패드 + 키보드 + 바닥 탭 + 커서)
const dpadWrap = document.getElementById('dpad-wrap');
const dpadKnob = document.getElementById('dpad-knob');
const padVec = new THREE.Vector2(0, 0);
let activePadPointerId = null;
const maxKnobRadius = 42;

function clampToCathedral(vec) { return clampToWorld(vec); } // 신자석 + 제단 쪽 반원 안으로

function updatePadFromClient(clientX, clientY) {
  const rect = dpadWrap.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  let dx = clientX - cx;
  let dy = clientY - cy;
  const dist = Math.hypot(dx, dy);
  if (dist > maxKnobRadius) {
    dx = (dx / dist) * maxKnobRadius;
    dy = (dy / dist) * maxKnobRadius;
  }
  dpadKnob.style.transform = `translate(${dx}px, ${dy}px)`;
  if (dist > 8) {
    const angle = Math.atan2(dy, dx);
    const snapped = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
    padVec.set(Math.cos(snapped), Math.sin(snapped));
  } else {
    padVec.set(0, 0);
  }
}

function resetPad() {
  activePadPointerId = null;
  padVec.set(0, 0);
  dpadKnob.style.transform = 'translate(0px, 0px)';
}

dpadWrap.addEventListener('pointerdown', (e) => {
  e.stopPropagation();
  ensureAudioCtx();
  activePadPointerId = e.pointerId;
  dpadWrap.setPointerCapture(e.pointerId);
  tapTarget = null;
  updatePadFromClient(e.clientX, e.clientY);
});
dpadWrap.addEventListener('pointermove', (e) => {
  if (e.pointerId === activePadPointerId) {
    e.stopPropagation();
    updatePadFromClient(e.clientX, e.clientY);
  }
});
dpadWrap.addEventListener('pointerup', (e) => {
  if (e.pointerId === activePadPointerId) {
    e.stopPropagation();
    resetPad();
  }
});
dpadWrap.addEventListener('pointercancel', resetPad);

const keysPressed = { ArrowUp: false, ArrowDown: false, ArrowLeft: false, ArrowRight: false };
const isTyping = (e) => e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName);

window.addEventListener('keydown', (e) => {
  if (isTyping(e)) return;
  if (e.key in keysPressed) {
    e.preventDefault();
    ensureAudioCtx();
    keysPressed[e.key] = true;
    tapTarget = null;
  }
});
window.addEventListener('keyup', (e) => {
  if (isTyping(e)) return;
  if (e.key in keysPressed) keysPressed[e.key] = false;
});

const raycaster = new THREE.Raycaster();
const pointerNdc = new THREE.Vector2();
const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
let tapTarget = null;
let cursorFollowEnabled = false;
let cursorGroundTarget = null;

window.toggleCursorMove = function () {
  cursorFollowEnabled = !cursorFollowEnabled;
  const btn = document.getElementById('cursor-btn');
  if (btn) btn.textContent = cursorFollowEnabled ? '커서 따라가기: 켬' : '커서 따라가기: 끔';
  if (!cursorFollowEnabled) cursorGroundTarget = null;
};

function setRayFromClient(clientX, clientY) {
  pointerNdc.x = (clientX / window.innerWidth) * 2 - 1;
  pointerNdc.y = -(clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(pointerNdc, camera);
}
function intersectFloor(clientX, clientY) {
  setRayFromClient(clientX, clientY);
  const hitPoint = new THREE.Vector3();
  if (raycaster.ray.intersectPlane(floorPlane, hitPoint)) {
    clampToCathedral(hitPoint);
    hitPoint.y = 0;
    return hitPoint;
  }
  return null;
}

// 이름표는 손가락으로 누르기 작으므로, 화면에 투영한 위치 주변을 넉넉하게 눌림 영역으로 씀
const labelWorld = new THREE.Vector3();
// 이름표 판정: 글자가 차지하는 영역에서 LABEL_HIT_INSET 만큼 '안쪽'을 눌러야 열림 (글자 바깥 빈 곳을 눌러도 열리던 것을 고침)
const LABEL_HIT_INSET = 5; // 글자 가장자리에서 안쪽으로 들어와야 하는 거리 (이름표 그림 픽셀). 클수록 정확히 눌러야 함
const LABEL_PX = 0.95 / 256; // 이름표 그림 1픽셀의 월드 길이
function hitSelfLabel(clientX, clientY, slack = 0) {
  if (!selfLabel || !selfLabel.visible) return false;
  selfLabel.getWorldPosition(labelWorld);
  const dist = camera.position.distanceTo(labelWorld);
  labelWorld.project(camera);
  if (labelWorld.z > 1) return false;
  const sx = (labelWorld.x * 0.5 + 0.5) * window.innerWidth;
  const sy = (-labelWorld.y * 0.5 + 0.5) * window.innerHeight;
  const ppu = window.innerHeight / (2 * dist * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
  const pxScale = LABEL_PX * ppu; // 그림 1픽셀이 화면에서 차지하는 크기
  const tw = selfLabel.userData.textW || 100; // 글자 가로 폭(그림 픽셀)
  const halfW = Math.max(10, (tw / 2 - LABEL_HIT_INSET) * pxScale) + slack; // 글자 폭의 절반 - 안쪽 여유 (화면에서 너무 작아지면 최소 10px)
  const halfH = Math.max(6, (11 - LABEL_HIT_INSET * 0.6) * pxScale) + slack; // 글자 높이의 절반 - 안쪽 여유 (화면에서 너무 작아지면 최소 6px)
  const cy = sy + 2 * pxScale; // 글자는 이름표 그림 가운데보다 2픽셀 아래에 그려져 있음
  return Math.abs(clientX - sx) <= halfW && Math.abs(clientY - cy) <= halfH;
}

// 촛대(기도) 또는 방석(앉기)을 눌렀는지
function pickTarget(clientX, clientY) {
  setRayFromClient(clientX, clientY);
  const hits = raycaster.intersectObjects([...candles.hitMeshes, cushions.mesh], false);
  if (!hits.length) return null;
  const h0 = hits[0];
  if (h0.object === cushions.mesh) return { type: 'seat', id: h0.instanceId };
  return { type: 'candle', slot: h0.object.userData.slot };
}

let pointerDownPos = { x: 0, y: 0 };
renderer.domElement.addEventListener('pointerdown', (e) => {
  pointerDownPos = { x: e.clientX, y: e.clientY };
});
renderer.domElement.addEventListener('pointerup', (e) => {
  const moveDist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
  if (moveDist < 10) {
    ensureAudioCtx();
    if (hitSelfLabel(e.clientX, e.clientY, e.pointerType === 'touch' ? 4 : 0)) { ui.openProfile(); return; } // 손가락은 조금 더 넉넉하게
    const picked = pickTarget(e.clientX, e.clientY);
    if (picked) {
      if (picked.type === 'seat') onSeatTap(picked.id); else onCandleTap(picked.slot);
      return;
    }
    const hit = intersectFloor(e.clientX, e.clientY);
    if (hit) { tapTarget = hit; pendingCandle = -1; }
  }
});
renderer.domElement.addEventListener('pointermove', (e) => {
  if (cursorFollowEnabled && e.pointerType === 'mouse') {
    cursorGroundTarget = intersectFloor(e.clientX, e.clientY);
  }
});

// 5-1. 자동 이동 (방석으로 가서 앉기 / 일어나 통로로 나오기)
let seat = null; // 앉아 있는 좌석
let autoPath = null; // [{x,z,free}] free=true 면 의자 같은 장애물을 통과(앉고 일어나는 마지막 걸음)
let autoDone = null;
let autoStuck = 0;
function startAuto(path, done) {
  autoPath = path;
  autoDone = done || null;
  autoStuck = 0;
  tapTarget = null;
}
function cancelAuto() { autoPath = null; autoDone = null; autoStuck = 0; }

// 현재 위치(fx,fz)에서 좌석 s 까지의 경로. 이미 그 줄 앞 통로에 있으면 돌아가지 않고 옆으로 미끄러져 바로 앉음
function buildSeatPath(s, fx, fz) {
  const zc = pewZ(seatRow(s.id));
  const p = [];
  const inCorridor = fz > zc - 3.4 && fz < zc - 0.5; // 앞줄 의자 뒤 ~ 이 줄 의자 앞
  if (!inCorridor) { // 먼저 이 줄 앞 통로로 이동
    if (Math.abs(fx) <= 3.4) p.push({ x: fx, z: s.az, free: false }); // 가운데 통로를 따라
    else if (Math.abs(fx) > 11.4) p.push({ x: fx, z: s.az, free: false }); // 옆 통로를 따라
    else { p.push({ x: 0, z: fz, free: false }); p.push({ x: 0, z: s.az, free: false }); }
  }
  if (inCorridor && fz > zc - 2.0) { // 이미 의자 바로 앞: 방석 앞까지 옆으로만 이동
    if (Math.abs(fx - s.x) > 0.2) p.push({ x: s.x, z: fz, free: false });
  } else {
    p.push({ x: s.ax, z: s.az, free: false });
  }
  p.push({ x: s.x, z: s.z, free: true }); // 방석 위로
  return p;
}
function onSeatTap(id) {
  const s = SEATS[id];
  if (seat && seat.id === id) return;
  if (remote.isSeatTaken(s.x, s.z)) { ui.toast('이미 앉아 있는 자리예요.'); return; }
  cancelAuto();
  tapTarget = null;
  pendingCandle = -1;
  let fx = kidAvatar.position.x;
  let fz = kidAvatar.position.z;
  const path = [];
  if (seat) { path.push({ x: seat.ax, z: seat.az, free: true }); fx = seat.ax; fz = seat.az; seat = null; }
  path.push(...buildSeatPath(s, fx, fz));
  if (emote) { emote = 0; ui.setEmoteActive(0); }
  startAuto(path, () => { seat = s; emote = STATE.SIT; });
}
function standUp(then) {
  const s = seat;
  if (!s) { then?.(); return; }
  seat = null;
  emote = 0;
  ui.setEmoteActive(0);
  startAuto([{ x: s.ax, z: s.az, free: true }], then);
}

// 5-2. 멀티플레이 (네트워크 · 원격 플레이어 · 촛대 · UI)
if (['minX', 'maxX', 'minZ', 'maxZ'].some((k) => Math.abs(CATHEDRAL_BOUNDS[k] - BOUNDS[k]) > 1e-6)) {
  console.warn('[cathedral] shared/protocol.js 의 BOUNDS 와 cathedral.js 의 CATHEDRAL_BOUNDS 가 다릅니다. 맞춰 주세요.');
}

const net = new Net();
const remote = new RemotePlayers(scene);
const candles = createCandleStands(scene);
const poseState = createPoseState();
let prayCount = 0; // 지금 기도 동작 중인 사람 수 (서버가 알려 줌). 많을수록 제단 쪽 조명이 따뜻하고 밝아짐
const amenN = new Map(); // 촛대 번호 → 함께 기도한 사람 수
const amened = new Set(); // 내가 이미 함께 기도한 촛대
let amenDirty = true;
let amenShownSlot = -2;
let prayHold = 0; // 기도 동작을 유지한 시간(초). 10초가 넘으면 오늘 기도한 날로 기록
let prayMarked = false;
let massSec = 0; // 정해진 기도 시간에 함께 있은 시간(초). 60초가 넘으면 기록
let massMarked = false;
let pendingLook = null; // '창 앞으로 가기' 도착 후 창 쪽으로 몸과 카메라를 돌림
let pendingLookAt = 0;
const _warmA = new THREE.Color(0xffdfa8);
const _warmB = new THREE.Color(0xffb866);
const _warmT = new THREE.Color();
let emote = 0;
let joined = false;
let selfId = 0;
let myName = '';
let mySlot = -1; // 내가 켠 촛불 번호 (없으면 -1). 한 사람당 하나
let emoteEnd = 0; // 안녕·감사는 이 시각(ms)까지만 유지
let sendHz = 5;
let sendAcc = 0;
let lastSent = { x: 1e9, z: 1e9, ry: 1e9, st: -1 };

// 사람마다 고유 번호를 기기에 저장해 두면, 다시 접속해도 내 촛불을 수정/끌 수 있음
const uid = (() => {
  try {
    let v = localStorage.getItem('cathedral:uid');
    if (!v) { v = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join(''); localStorage.setItem('cathedral:uid', v); }
    return v;
  } catch { return ''; }
})();

// 머리 모양·모자·안경·하의·가방이 바뀌면 아바타를 새로 만들고, 색만 바뀌면 재질 색만 바꿈
function rebuildAvatar(L) {
  const old = avatarObj;
  const av = createAvatar(lookToConfig(L));
  av.group.position.copy(old.group.position);
  av.group.rotation.copy(old.group.rotation);
  scene.add(av.group);
  scene.remove(old.group);
  disposeAvatar(old); // 이전 몸의 지오메트리·재질·이름표 텍스처를 GPU 에서 해제 (안 하면 바꿀 때마다 메모리가 쌓임)
  avatarObj = av;
  kidAvatar = av.group;
  parts = av.parts;
  materials = av.materials;
  headGroup = parts.headGroup;
  builtLookKey = structureKey(L);
  bubbleShown = '';
  selfLabel = null;
  setSelfLabel(myName);
}
function applyLook(look) {
  const L = normalizeLook(look);
  if (structureKey(L) !== builtLookKey) rebuildAvatar(L);
  materials.scarf.color.setHex(SCARF_COLORS[L[0]]);
  materials.hat.color.setHex(SCARF_COLORS[L[0]]);
  materials.hair.color.setHex(HAIR_COLORS[L[1]]);
  const top = TOP_COLORS[L[5]];
  materials.top.color.setHex(top);
  materials.bottom.color.setHex(top);
  materials.pelvis.color.setHex(top);
}

function doEmote(st) {
  tapTarget = null;
  cursorGroundTarget = null;
  if (st === STATE.PRAY && seat) { // 앉아 있으면 일어나지 않고 앉은 채로 기도 (다시 누르면 앉은 자세로 돌아옴)
    emote = emote === STATE.SIT_PRAY ? STATE.SIT : STATE.SIT_PRAY;
    emoteEnd = 0;
    bubbleUntil = 0;
  } else if (st === STATE.PRAY && emote === STATE.PRAY) emote = 0; // 기도는 다시 누르면 풂
  else {
    emote = st;
    // 안녕: 2초간 손 흔들기 / 감사: 숙였다가 바로 일어남 / 둘 다 이름표 자리에 말풍선을 2초 보임
    const now = performance.now();
    emoteEnd = st === STATE.GREET ? now + 2000 : st === STATE.BOW ? now + 800 : 0;
    if (st === STATE.GREET) { bubbleText = '안녕'; bubbleUntil = now + 2000; playGreetSound(); }
    else if (st === STATE.BOW) { bubbleText = '감사합니다'; bubbleUntil = now + 2000; playThanksSound(); }
    else bubbleUntil = 0;
  }
  ui.setEmoteActive(emote === STATE.SIT_PRAY ? STATE.PRAY : emote);
}

// 초를 누르려면 가까이 있어야 함. 멀리서 누르면 촛대 앞까지 걸어간 뒤 열림
const REACH = 2.8;
let pendingCandle = -1;
function candleDist(slot) {
  const p = candlePos(slot);
  return Math.hypot(kidAvatar.position.x - p.x, kidAvatar.position.z - p.z);
}
function onCandleTap(slot) {
  const d = candleDist(slot);
  if (d > REACH) {
    const p = candlePos(slot);
    const k = 1.7 / d;
    const goal = clampToCathedral(new THREE.Vector3(p.x + (kidAvatar.position.x - p.x) * k, 0, p.z + (kidAvatar.position.z - p.z) * k));
    tapTarget = goal;
    pendingCandle = slot;
    ui.toast('촛대 앞으로 걸어가요.');
    return;
  }
  if (!candles.isLit(slot)) {
    if (mySlot >= 0) { ui.toast('촛불은 한 개만 켤 수 있어요.'); return; }
    ui.openCandle({ mode: 'new', slot, text: '' });
  } else if (slot === mySlot) {
    ui.openCandle({ mode: 'mine', slot, text: candles.textOf(slot), n: amenN.get(slot) || 0 });
  } else {
    candles.expand(candles.expandedSlot === slot ? -1 : slot); // 다른 사람의 기도문 펼치기/접기
  }
}

// 내 모습 꾸미기 패널이 열리면 오른쪽 패널 폭만큼 화면을 왼쪽으로 밀어서, 아바타가 남은 영역 한가운데에 보이게 함
let lookPanelW = 0;
function applyViewOffset() {
  if (lookPanelW > 0) camera.setViewOffset(window.innerWidth, window.innerHeight, lookPanelW / 2, 0, window.innerWidth, window.innerHeight);
  else camera.clearViewOffset();
}

const ui = createUI({
  onLook: applyLook,
  onLookPanel: (open) => { lookPanelW = open ? Math.min(172, window.innerWidth * 0.44) : 0; applyViewOffset(); },
  onProfile: ({ name, look }) => {
    myName = name;
    myLook = look;
    applyLook(look);
    setSelfLabel(name);
    net.sendJSON({ t: 'profile', name, look });
  },
  onEmote: (st) => {
    cancelAuto();
    if (seat && st !== STATE.PRAY) standUp(() => doEmote(st)); else doEmote(st); // 기도만 앉은 채로 함
  },
  onLight: (slot, text) => net.sendJSON({ t: 'light', s: slot, text }),
  onSnuff: (slot) => net.sendJSON({ t: 'snuff', s: slot }),
  onMusic: () => toggleMusic(),
  onVolume: (k) => setMusicLevel(MUSIC_LEVELS[k] ?? MUSIC_LEVELS.mid),
  onExit: () => leaveCathedral('exit'),
  onAmen: () => { // 펼쳐 둔 다른 분의 촛불 기도에 '함께 기도해요'
    const s = candles.expandedSlot;
    if (s < 0 || s === mySlot || !candles.isLit(s)) return;
    net.sendJSON({ t: 'amen', s });
  },
  onGoWindow: (i) => { // 오늘의 창 앞으로 걸어가서 창 쪽을 바라봄
    const sp = windowSpot(i);
    cancelAuto();
    const go = () => {
      tapTarget = clampToCathedral(new THREE.Vector3(sp.x, 0, sp.z));
      pendingCandle = -1;
      pendingLook = { lx: sp.lx, lz: sp.lz };
      pendingLookAt = performance.now();
    };
    if (seat) standUp(go); else go();
  },
  onSettings: (s) => { remote.setHiddenAll(s.hideOthers); remote.setLabels(s.labels); },
});
myName = ui.initialName;
myLook = [...ui.initialLook];
applyLook(myLook);
setSelfLabel(myName);

// 기도 시작/끝 안내. announce=false 면 소리·안내 없이 상태만 기억 (기도 도중에 들어온 경우)
let massKey = null;
let massName = '';
function handleMass(m, announce) {
  const key = m && m.active ? `${m.id}:${m.startsAt}` : null;
  if (announce) {
    if (key && key !== massKey) { // 기도 시작
      playBell(3);
      ui.showAnnounce({
        size: 'big', ms: 10000,
        title: `🔔 ${m.name} 시간입니다`,
        lines: ['잠시 하던 일을 멈추고,', '모두 자리에 앉아 또는 선 자리에서', '함께 기도합시다.', `오늘의 지향 · ${todayIntention()}`],
      });
    } else if (!key && massKey) { // 기도 끝
      playBell(2);
      ui.showAnnounce({
        size: 'small', ms: 5000,
        title: `${massName}을(를) 마칩니다`,
        lines: ['함께해 주셔서 감사합니다. 평안히 머무르세요.'],
      });
    }
  }
  if (key !== massKey) { massSec = 0; massMarked = false; }
  massKey = key;
  if (key) massName = m.name;
}

// 입장 창 없이 바로 접속 (이름은 처음엔 무작위, 이후엔 이름표를 눌러 변경)
const startConnect = () =>
  net.connect(() => ({ name: myName, look: myLook, uid, x: kidAvatar.position.x, z: kidAvatar.position.z }));

// 다른 사람의 발소리·동작 소리: 가까울수록 크게, 조용한 모드에서는 끔
let lastRemoteStepAt = 0;
remote.onSound = (kind, dist, idx) => {
  if (ui.settings.quiet || dist > 14) return;
  const vol = Math.pow(1 - dist / 14, 1.5) * 0.7;
  if (vol < 0.03) return;
  if (kind === 'step') {
    const now = performance.now();
    if (now - lastRemoteStepAt < 70) return; // 여럿이 동시에 걸어도 소리가 뭉개지지 않게
    lastRemoteStepAt = now;
    playPopFootstep(idx, vol);
  } else if (kind === 'greet') playGreetSound(vol);
  else playThanksSound(vol);
};

net.on('status', (s) => ui.setConn(s));
net.on('welcome', (m) => {
  joined = true;
  selfId = m.id;
  sendHz = m.cfg.tickHz;
  remote.visibleCap = m.cfg.visibleCap;
  remoteCapMax = m.cfg.visibleCap;
  remote.clear();
  m.players.forEach((p) => remote.add(p));
  candles.setAll(m.candles);
  amenN.clear(); amened.clear();
  m.candles.forEach((c) => amenN.set(c.s, c.n || 0));
  (m.amened || []).forEach((s) => amened.add(s));
  amenDirty = true;
  prayCount = m.stat?.pray || 0;
  mySlot = Number.isInteger(m.mine) ? m.mine : -1;
  handleMass(m.mass, false); // 기도 도중에 들어와도 종소리·안내는 없음
  ui.setMass(m.mass);
  ui.setStat(m.stat);
  ui.setServerTime(m.serverTime);
  ui.onJoined();
  hist.markVisit();
  hist.setAmenTotal(m.amenTotal || 0);
  const adv = adventInfo();
  if (adv && hist.once('advent')) ui.toast(`${adv.name}이에요. 성당 가운데 대림초 ${adv.week}개가 켜져 있어요.`);
  lastSent = { x: 1e9, z: 1e9, ry: 1e9, st: -1 }; // 재접속 후에도 현재 위치를 다시 알림
});
net.on('disconnected', () => { joined = false; });
net.on('joined', (m) => remote.add(m.p));
net.on('profile', (m) => {
  if (m.p.id === selfId) { // 서버가 확정한 값이 기준 (이름 필터·대기시간에 걸리면 되돌아옴)
    if (m.p.name !== myName) { myName = m.p.name; setSelfLabel(myName); }
    if (m.p.look.join() !== myLook.join()) { myLook = normalizeLook(m.p.look); applyLook(myLook); }
    ui.setProfile({ name: myName, look: myLook });
  } else {
    remote.updateProfile(m.p);
  }
});
net.on('left', (m) => remote.remove(m.id));
net.on('snap', (s) => remote.applySnapshot(s));
net.on('candle', (m) => { candles.set(m.s, m.text); amenN.set(m.s, m.n || 0); if (!m.n) amened.delete(m.s); amenDirty = true; });
net.on('candleOff', (m) => { candles.set(m.s, null); if (m.s === mySlot) mySlot = -1; amenN.delete(m.s); amened.delete(m.s); amenDirty = true; });
net.on('mine', (m) => {
  mySlot = m.s;
  if (m.s >= 0) { hist.recordCandle(m.s, candles.textOf(m.s)); hist.markPrayer('c'); } // 촛불을 켜거나 고친 날은 기도한 날
});
net.on('amen', (m) => { amenN.set(m.s, m.n); amenDirty = true; });
net.on('amenOk', (m) => { // 내가 누른 '함께 기도해요'가 받아들여짐
  amened.add(m.s); amenDirty = true;
  if (!m.again) { hist.markPrayer('a'); ui.toast('함께 기도했어요 🙏'); }
});
net.on('amenNote', (m) => { // 누군가 내 촛불 기도에 함께함
  hist.setCandleAmen(m.s, m.n);
  hist.setAmenTotal(m.total);
  ui.toast(`누군가 내 기도에 함께했어요 🙏 (지금까지 ${m.n}명)`);
});
net.on('mass', (m) => { handleMass(m.m, true); ui.setMass(m.m); });
net.on('stat', (m) => { prayCount = m.pray || 0; ui.setStat({ n: m.n, level: m.level, pray: prayCount }); });
net.on('notice', (m) => ui.toast(m.msg));
net.on('care', (m) => ui.showCare(m.msg));
net.on('full', (m) => {
  ui.showFull(m.reason === 'budget'
    ? '이번 달 방문이 많아 잠시 문을 닫았어요. 다음 달에 다시 만나요.'
    : '성당이 가득 찼어요. 잠시 뒤에 다시 와 주세요.', startConnect);
});
// ── 나가기: 연결을 끊고(서버는 곧바로 자리를 비움) 소리·화면 계산을 멈춘 뒤 '나왔어요' 화면을 보임 ──
// 설치한 앱이나 스스로 연 창이면 창도 닫히고, 일반 탭은 브라우저 규칙상 스크립트로 못 닫아서 화면 안내로 대신함
let exited = false;
function leaveCathedral(reason) {
  if (exited) return;
  exited = true;
  joined = false;
  try { stopMusic(); } catch (e) { /* 무시 */ }
  try { net.leave(); } catch (e) { /* 무시 */ }
  try { audioCtx?.close(); } catch (e) { /* 무시 */ }
  ui.showDoorExit(null);
  ui.showExitScreen(reason);
  setTimeout(() => { try { window.close(); } catch (e) { /* 무시 */ } }, 300);
}

// ── 자리 비움: 3분 동안 아무 입력(터치·클릭·마우스 이동·키·패드)도 없으면 자동으로 나감. 끝나기 30초 전부터 경고 ──
const IDLE_MS = 3 * 60_000;
const IDLE_WARN_MS = 30_000;
let lastActive = Date.now();
let idleWarnShown = false;
function noteActivity() {
  lastActive = Date.now();
  if (idleWarnShown) { idleWarnShown = false; ui.hideIdle(); }
}
['pointerdown', 'pointermove', 'keydown', 'touchstart', 'wheel'].forEach((ev) => window.addEventListener(ev, noteActivity, { passive: true, capture: true })); // capture: 이동 패드처럼 이벤트를 막는 곳에서도 감지
setInterval(() => {
  if (exited) return;
  if (!joined) { lastActive = Date.now(); return; } // 접속 전·재접속 중에는 세지 않음
  const idle = Date.now() - lastActive;
  if (idle >= IDLE_MS) { leaveCathedral('idle'); return; }
  if (idle >= IDLE_MS - IDLE_WARN_MS && !document.hidden) { idleWarnShown = true; ui.showIdle(Math.ceil((IDLE_MS - idle) / 1000)); }
}, 1000);

// ── 뒷문: 문에 바짝 다가가면 '나가기' 버튼이 문 위치에 나타남 ──
const DOOR_Z = 31.9; // 뒷문 위치 (cathedral.js 의 문)
const DOOR_NEAR_Z = 27.6; // 걸어갈 수 있는 맨 끝(z=29)에서 1.4m 안쪽부터 '바짝 붙었다'고 봄
const DOOR_HALF_W = 3.6; // 문 폭(4.6m)보다 조금 넓게
const _doorV = new THREE.Vector3();
function updateDoorExit() {
  const p = kidAvatar.position;
  if (p.z < DOOR_NEAR_Z || Math.abs(p.x) > DOOR_HALF_W) { ui.showDoorExit(null); return; }
  _doorV.set(0, 2.1, DOOR_Z).project(camera);
  const onScreen = _doorV.z < 1 && Math.abs(_doorV.x) < 0.92 && Math.abs(_doorV.y) < 0.92;
  ui.showDoorExit(onScreen ? { x: (_doorV.x * 0.5 + 0.5) * window.innerWidth, y: (-_doorV.y * 0.5 + 0.5) * window.innerHeight } : { docked: true }); // 문이 화면 밖이면 화면 아래 가운데에
}

startConnect();
window.__booted = true; // index.html 의 진단 화면용: 여기까지 왔으면 시작에 성공한 것

// 움직임이 있을 때만, 서버가 알려 준 주기(tickHz)로 위치를 보냄
function netTick(dt, isMoving) {
  if (!joined) return;
  sendAcc += dt;
  if (sendAcc < 1 / sendHz) return;
  const st = isMoving ? STATE.WALK : emote;
  const p = kidAvatar.position;
  const ry = kidAvatar.rotation.y;
  const dr = Math.atan2(Math.sin(ry - lastSent.ry), Math.cos(ry - lastSent.ry));
  if (Math.hypot(p.x - lastSent.x, p.z - lastSent.z) > 0.02 || Math.abs(dr) > 0.04 || st !== lastSent.st) {
    net.sendMove(p.x, p.z, ry, st);
    lastSent = { x: p.x, z: p.z, ry, st };
    sendAcc = 0;
  }
}

// 6. 애니메이션 루프
// 매 프레임 new 를 하면 휴대폰에서 가비지 컬렉션 때문에 끊기므로 임시 벡터를 재사용
const _moveDir = new THREE.Vector3();
const _camForward = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _tmpA = new THREE.Vector3();
const _tmpB = new THREE.Vector3();
const clock = new THREE.Clock();
const moveSpeed = 4.6; // shared/protocol.js 의 MAX_SPEED 와 같은 값
let walkCycle = 0;
let lastStepCount = 0;

// ── 화면이 느려지면 자동으로 가볍게 (그래픽 영향이 적은 순서: 해상도 → 멀리 있는 사람 수) / 여유가 생기면 천천히 되돌림 ──
let remoteCapMax = 60;
let perfAcc = 0;
let perfFrames = 0;
let perfGood = 0;
let lastDropAt = 0;
function trackPerf(rawDt) {
  if (document.hidden || rawDt > 0.5) { perfAcc = 0; perfFrames = 0; return; } // 탭을 돌아왔을 때 등은 무시
  perfAcc += rawDt; perfFrames++;
  if (perfAcc < 2) return;
  const fps = perfFrames / perfAcc;
  perfAcc = 0; perfFrames = 0;
  const now = performance.now();
  if (fps < 40) {
    perfGood = 0; lastDropAt = now;
    if (pixelRatio > MIN_RATIO + 0.01) setPixelRatio(Math.max(MIN_RATIO, pixelRatio - 0.25));
    else if (remote.visibleCap > 16) remote.visibleCap = Math.max(16, remote.visibleCap - 8);
  } else if (fps > 54 && now - lastDropAt > 45000) { // 낮춘 뒤 45초는 그대로 둬서 해상도가 오락가락하지 않게
    if (++perfGood >= 4) {
      perfGood = 0;
      if (remote.visibleCap < remoteCapMax) remote.visibleCap = Math.min(remoteCapMax, remote.visibleCap + 8);
      else if (pixelRatio < MAX_RATIO - 0.01) setPixelRatio(Math.min(MAX_RATIO, pixelRatio + 0.25));
    }
  } else perfGood = 0;
}

// 화면 주사율이 높아도(120/144Hz) 초당 60번까지만 계산·그림: 부하가 절반 이하로 줄고 눈에는 차이가 거의 없음
const FRAME_MS = 1000 / 60;
let nextFrameTs = 0;

function animate(ts = performance.now()) {
  if (exited) return; // 나갔으면 다음 프레임을 요청하지 않아 화면 계산이 완전히 멈춤
  requestAnimationFrame(animate);
  if (document.hidden) return; // 탭이 가려졌으면 계산·그리기를 건너뜀 (브라우저도 보통 멈추지만, 멈추지 않는 경우까지 막음)
  if (ts < nextFrameTs - 1) return;
  nextFrameTs = Math.max(nextFrameTs + FRAME_MS, ts - 8);
  const rawDt = clock.getDelta();
  trackPerf(rawDt);
  const dt = Math.min(rawDt, 0.05);
  const t = clock.getElapsedTime();

  advent.update(t);
  // 함께 기도하는 사람이 많을수록(최대 12명) 제단 쪽 조명이 따뜻하고 밝아짐
  const warm = Math.min(prayCount, 12);
  const kw = Math.min(1, dt * 0.8);
  apseLight.intensity += (40 + warm * 3 - apseLight.intensity) * kw;
  ambientLight.intensity += (0.85 + warm * 0.012 - ambientLight.intensity) * kw;
  apseLight.color.lerp(_warmT.copy(_warmA).lerp(_warmB, warm / 12), kw);

  flames.forEach((f, idx) => {
    f.scale.y = 1 + Math.sin(t * 9 + idx * 2) * 0.15;
    f.scale.x = 1 + Math.cos(t * 7 + idx) * 0.08;
  });

  const moveDir = _moveDir.set(0, 0, 0);

  let keyX = 0;
  let keyY = 0;
  if (keysPressed.ArrowLeft) keyX -= 1;
  if (keysPressed.ArrowRight) keyX += 1;
  if (keysPressed.ArrowUp) keyY -= 1;
  if (keysPressed.ArrowDown) keyY += 1;

  const camForward = _camForward;
  camera.getWorldDirection(camForward);
  camForward.y = 0;
  if (camForward.lengthSq() > 0.0001) camForward.normalize();
  const camRight = _camRight.crossVectors(camForward, _up).normalize();

  if (keyX !== 0 || keyY !== 0) {
    const kLen = Math.hypot(keyX, keyY);
    moveDir.addScaledVector(camRight, keyX / kLen);
    moveDir.addScaledVector(camForward, -(keyY / kLen));
  } else if (padVec.lengthSq() > 0.01) {
    moveDir.addScaledVector(camRight, padVec.x);
    moveDir.addScaledVector(camForward, -padVec.y);
    tapTarget = null;
  } else if (tapTarget) {
    const toTarget = _tmpA.copy(tapTarget).sub(kidAvatar.position);
    toTarget.y = 0;
    if (toTarget.length() > 0.3) {
      moveDir.copy(toTarget.normalize());
    } else {
      tapTarget = null;
    }
  } else if (cursorFollowEnabled && cursorGroundTarget) {
    const toCursor = _tmpA.copy(cursorGroundTarget).sub(kidAvatar.position);
    toCursor.y = 0;
    if (toCursor.length() > 0.5) {
      moveDir.copy(toCursor.normalize());
    }
  }

  // 자동 이동(앉으러 가기/일어나기). 입력이 들어오면 취소, 단 앉고 일어나는 마지막 걸음은 끝까지 감
  let freeMove = false;
  if (autoPath) {
    const wp = autoPath[0];
    if (!wp.free && moveDir.lengthSq() > 0.0001) {
      cancelAuto();
    } else {
      freeMove = wp.free;
      const to = _tmpB.set(wp.x - kidAvatar.position.x, 0, wp.z - kidAvatar.position.z);
      const d = to.length();
      if (d < 0.1) {
        autoPath.shift();
        moveDir.set(0, 0, 0);
        if (!autoPath.length) {
          const fn = autoDone;
          cancelAuto();
          fn?.();
        }
      } else {
        moveDir.copy(to.normalize());
        autoStuck += dt;
        if (autoStuck > 6) { cancelAuto(); ui.toast('그 자리로 갈 수 없어요.'); moveDir.set(0, 0, 0); }
      }
    }
  } else if (seat && moveDir.lengthSq() > 0.0001) {
    standUp(); // 앉아 있다가 움직이려 하면 먼저 일어나 통로로 나옴 (탭 목표/키 입력은 그대로 이어짐)
    moveDir.set(0, 0, 0);
  }

  const isMoving = moveDir.lengthSq() > 0.0001;

  if (pendingCandle >= 0) { // 촛대 앞으로 가는 중
    if (keysPressed.ArrowUp || keysPressed.ArrowDown || keysPressed.ArrowLeft || keysPressed.ArrowRight || padVec.lengthSq() > 0.01) pendingCandle = -1;
    else if (candleDist(pendingCandle) <= REACH) { const s = pendingCandle; pendingCandle = -1; tapTarget = null; onCandleTap(s); }
    else if (!tapTarget && !isMoving) pendingCandle = -1; // 막혀서 더 못 가면 포기
  }

  if (isMoving) {
    moveDir.normalize();
    kidAvatar.position.addScaledVector(moveDir, moveSpeed * dt);
    if (!freeMove) collide(kidAvatar.position, 0.3); // 의자·제단·촛대 등을 통과하지 않음
    clampToCathedral(kidAvatar.position);

    kidAvatar.rotation.y = Math.atan2(moveDir.x, moveDir.z);

    if (emote) { emote = 0; ui.setEmoteActive(0); }
    bubbleUntil = 0;
    if (candles.expandedSlot >= 0) candles.expand(-1); // 이동하면 펼친 기도문이 다시 접힘
    resetPose(poseState);
    walkCycle += dt * WALK_RATE;
    gy += (groundY(kidAvatar.position.x, kidAvatar.position.z) - gy) * Math.min(1, dt * 12);
    kidAvatar.position.y = gy + applyWalk(parts, walkCycle);
    headGroup.rotation.z = Math.sin(walkCycle) * 0.06;

    const currentStep = Math.floor(walkCycle / Math.PI);
    if (currentStep > lastStepCount) {
      lastStepCount = currentStep;
      playPopFootstep(currentStep);
    }
  } else {
    if ((emote === STATE.GREET || emote === STATE.BOW) && performance.now() > emoteEnd) {
      emote = 0;
      ui.setEmoteActive(0);
    }
    if (seat) { // 앉은 뒤 제단 쪽으로 몸을 돌림
      const da = Math.atan2(Math.sin(Math.PI - kidAvatar.rotation.y), Math.cos(Math.PI - kidAvatar.rotation.y));
      kidAvatar.rotation.y += da * Math.min(1, dt * 10);
    }
    gy += (groundY(kidAvatar.position.x, kidAvatar.position.z) - gy) * Math.min(1, dt * 12);
    const yOff = updatePose(parts, poseState, emote, dt);
    headGroup.rotation.z *= 0.82;
    kidAvatar.position.y = gy + yOff; // 서 있을 때는 바닥에 딱 붙어 있음 (둥실거림 없음)
  }

  const wantBubble = performance.now() < bubbleUntil ? bubbleText : '';
  if (wantBubble !== bubbleShown) {
    bubbleShown = wantBubble;
    setBubble(kidAvatar, wantBubble);
    if (selfLabel) selfLabel.visible = !wantBubble; // 말풍선이 이름표를 가림
  }
  const selfBubble = kidAvatar.userData.bubble;
  if (selfBubble) selfBubble.position.y = SELF_LABEL_Y - kidAvatar.position.y;
  if (selfLabel) selfLabel.position.y = SELF_LABEL_Y - kidAvatar.position.y; // 이름표는 몸 높이 변화와 무관하게 고정

  // 기도 기록: 기도 동작 10초 이상 / 정해진 기도 시간에 1분 이상 함께 / 펼친 촛불 기도문에 '함께 기도해요' 버튼
  if (emote === STATE.PRAY || emote === STATE.SIT_PRAY) {
    prayHold += dt;
    if (prayHold >= 10 && !prayMarked) { prayMarked = true; hist.markPrayer('p'); }
  } else { prayHold = 0; prayMarked = false; }
  if (joined && massKey) {
    massSec += dt;
    if (massSec >= 60 && !massMarked) { massMarked = true; hist.markPrayer('m'); }
  }
  const exS = candles.expandedSlot;
  const amenSlot = exS >= 0 && exS !== mySlot && candles.isLit(exS) ? exS : -1;
  if (amenSlot !== amenShownSlot || amenDirty) {
    amenShownSlot = amenSlot; amenDirty = false;
    ui.showAmen(amenSlot >= 0 ? { n: amenN.get(amenSlot) || 0, done: amened.has(amenSlot) } : null);
  }

  netTick(dt, isMoving);
  updateDoorExit();

  const frameDeltaX = kidAvatar.position.x - prevAvatarPos.x;
  const frameDeltaZ = kidAvatar.position.z - prevAvatarPos.z;
  camera.position.x += frameDeltaX;
  camera.position.z += frameDeltaZ;
  camera.position.y += gy - prevGy; // 단상을 오를 때만 카메라도 함께 올라감
  prevGy = gy;
  controls.target.x += frameDeltaX;
  controls.target.z += frameDeltaZ;
  controls.target.y = AVATAR_PIVOT_Y + gy; // 걸을 때 몸이 오르내려도 카메라는 흔들리지 않게 고정
  prevAvatarPos.copy(kidAvatar.position);

  if (pendingLook) { // 창 앞에 도착하면 창 쪽으로 몸과 카메라를 돌림 (위쪽은 화면을 드래그해서 올려다보세요)
    if (performance.now() - pendingLookAt > 25000) pendingLook = null;
    else if (!tapTarget && !isMoving && !autoPath) {
      const len = Math.hypot(pendingLook.lx, pendingLook.lz) || 1;
      const dx = pendingLook.lx / len;
      const dz = pendingLook.lz / len;
      kidAvatar.rotation.y = Math.atan2(dx, dz);
      camera.position.set(kidAvatar.position.x - dx * 4.6, gy + 2.0, kidAvatar.position.z - dz * 4.6);
      pendingLook = null;
    }
  }

  controls.update();

  if (camera.position.y < 0.45) {
    camera.position.y = 0.45;
  }

  remote.update(dt, t, kidAvatar.position);
  candles.update(t, camera.position);

  renderer.render(scene, camera);
}
animate();

window.addEventListener('resize', () => {
  const portrait = window.innerHeight > window.innerWidth;
  camera.fov = portrait ? 68 : 56;
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  if (lookPanelW > 0) { lookPanelW = Math.min(172, window.innerWidth * 0.44); applyViewOffset(); }
});
