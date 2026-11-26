import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CATHEDRAL_BOUNDS, createCathedral } from './cathedral.js';
import { createAvatar } from './avatar.js?v=7';
import { Net } from './net.js';
import { RemotePlayers } from './remotePlayers.js';
import { createCandleShelves } from './candles.js';
import { createUI } from './ui.js';
import { SCARF_COLORS, HAIR_COLORS, makeLabel, setBubble } from './avatarLite.js';
import { BOUNDS, STATE } from './shared/protocol.js';
import { createPoseState, updatePose, resetPose, applyWalk } from './pose.js';

// 1. 씬, 카메라, 렌더러
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x14100e);
scene.fog = new THREE.Fog(0x14100e, 50, 140);

const isPortrait = window.innerHeight > window.innerWidth;
const camera = new THREE.PerspectiveCamera(
  isPortrait ? 68 : 56,
  window.innerWidth / window.innerHeight,
  0.1,
  280
);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
document.body.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.enablePan = false;
controls.minDistance = 2.0;
controls.maxDistance = 12.0;
controls.maxPolarAngle = Math.PI * 0.55;
controls.minPolarAngle = Math.PI * 0.10;

// 2. 조명
scene.add(new THREE.AmbientLight(0xffedd5, 0.85));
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
const { group: cathedralGroup, flames } = createCathedral();
scene.add(cathedralGroup);

const { group: kidAvatar, parts, materials } = createAvatar();
const { headGroup, leftArmPivot, rightArmPivot, leftLegPivot, rightLegPivot } = parts;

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
camera.position.set(kidAvatar.position.x, 2.2, kidAvatar.position.z + 4.2);
controls.target.set(kidAvatar.position.x, AVATAR_PIVOT_Y, kidAvatar.position.z);
controls.update();

window.resetAvatarPos = function () {
  kidAvatar.position.copy(startAvatarPos);
  tapTarget = null;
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

// 4. 사운드 (발소리 + 성가)
let audioCtx = null;
function ensureAudioCtx() {
  if (!audioCtx) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    audioCtx = new AudioCtx();
  }
  if (audioCtx.state === 'suspended') audioCtx.resume();
}

// 걸을 때 나는 작은 '뽁' 소리 (물방울 터지듯 짧게 올라가는 음). 발마다 음높이를 살짝 달리함
function playPopFootstep(stepIndex) {
  try {
    ensureAudioCtx();
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';
    const baseFreq = stepIndex % 2 === 0 ? 400 : 450;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 2.1, now + 0.04);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.055, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);

    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.09);
  } catch (e) {}
}
// 어떤 첫 터치/키 입력에서도 소리가 풀리도록 (모바일 브라우저는 사용자 입력 뒤에만 소리를 허용)
['pointerdown', 'touchend', 'keydown'].forEach((ev) =>
  window.addEventListener(ev, ensureAudioCtx, { passive: true }));

let isPlaying = false;
let loopTimer = null;

function playChordSequence() {
  if (!isPlaying || !audioCtx) return;
  const chords = [
    [261.63, 329.63, 392.00],
    [220.00, 261.63, 329.63],
    [174.61, 220.00, 261.63],
    [196.00, 246.94, 293.66],
  ];
  const now = audioCtx.currentTime;
  chords.forEach((chord, cIdx) => {
    const start = now + cIdx * 3.2;
    chord.forEach((freq) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.035, start + 0.8);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 3.1);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(start);
      osc.stop(start + 3.2);
    });
  });
  loopTimer = setTimeout(playChordSequence, 12800);
}

window.toggleAudio = function () {
  const btn = document.getElementById('music-btn');
  if (!isPlaying) {
    ensureAudioCtx();
    isPlaying = true;
    btn.textContent = '성가 끄기';
    playChordSequence();
  } else {
    isPlaying = false;
    clearTimeout(loopTimer);
    btn.textContent = '성가 켜기';
  }
};

// 5. 이동 입력 (패드 + 키보드 + 바닥 탭 + 커서)
const dpadWrap = document.getElementById('dpad-wrap');
const dpadKnob = document.getElementById('dpad-knob');
const padVec = new THREE.Vector2(0, 0);
let activePadPointerId = null;
const maxKnobRadius = 42;

function clampToCathedral(vec) {
  vec.x = THREE.MathUtils.clamp(vec.x, CATHEDRAL_BOUNDS.minX, CATHEDRAL_BOUNDS.maxX);
  vec.z = THREE.MathUtils.clamp(vec.z, CATHEDRAL_BOUNDS.minZ, CATHEDRAL_BOUNDS.maxZ);
}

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

const keysPressed = {
  ArrowUp: false,
  ArrowDown: false,
  ArrowLeft: false,
  ArrowRight: false,
};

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
  if (e.key in keysPressed) {
    keysPressed[e.key] = false;
  }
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
  btn.textContent = cursorFollowEnabled ? '커서 따라가기: 켬' : '커서 따라가기: 끔';
  if (!cursorFollowEnabled) cursorGroundTarget = null;
};

function intersectFloor(clientX, clientY) {
  pointerNdc.x = (clientX / window.innerWidth) * 2 - 1;
  pointerNdc.y = -(clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(pointerNdc, camera);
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
function hitSelfLabel(clientX, clientY) {
  if (!selfLabel) return false;
  selfLabel.getWorldPosition(labelWorld);
  const dist = camera.position.distanceTo(labelWorld);
  labelWorld.project(camera);
  if (labelWorld.z > 1) return false;
  const sx = (labelWorld.x * 0.5 + 0.5) * window.innerWidth;
  const sy = (-labelWorld.y * 0.5 + 0.5) * window.innerHeight;
  const ppu = window.innerHeight / (2 * dist * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
  const halfW = Math.max(0.65 * ppu, 50) + 8;
  const halfH = Math.max(0.2 * ppu, 22) + 8;
  return Math.abs(clientX - sx) <= halfW && Math.abs(clientY - sy) <= halfH;
}

let pointerDownPos = { x: 0, y: 0 };
renderer.domElement.addEventListener('pointerdown', (e) => {
  pointerDownPos = { x: e.clientX, y: e.clientY };
});
renderer.domElement.addEventListener('pointerup', (e) => {
  const moveDist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
  if (moveDist < 10) {
    ensureAudioCtx();
    if (hitSelfLabel(e.clientX, e.clientY)) { ui.openProfile(); return; }
    const hit = intersectFloor(e.clientX, e.clientY);
    if (hit) tapTarget = hit;
  }
});
renderer.domElement.addEventListener('pointermove', (e) => {
  if (cursorFollowEnabled && e.pointerType === 'mouse') {
    cursorGroundTarget = intersectFloor(e.clientX, e.clientY);
  }
});

// 5-2. 멀티플레이 (네트워크 · 원격 플레이어 · 촛불 · UI)
if (CATHEDRAL_BOUNDS.minX !== BOUNDS.minX || CATHEDRAL_BOUNDS.maxX !== BOUNDS.maxX ||
    CATHEDRAL_BOUNDS.minZ !== BOUNDS.minZ || CATHEDRAL_BOUNDS.maxZ !== BOUNDS.maxZ) {
  console.warn('[cathedral] shared/protocol.js 의 BOUNDS 와 cathedral.js 의 CATHEDRAL_BOUNDS 가 다릅니다. 맞춰 주세요.');
}

const net = new Net();
const remote = new RemotePlayers(scene);
const candles = createCandleShelves(scene, new THREE.MeshStandardMaterial({ color: 0x4a2c18, roughness: 0.6 }));
const poseState = createPoseState();
let emote = 0;
let joined = false;
let selfId = 0;
let myLook = [0, 0];
let myName = '';
let emoteEnd = 0; // 인사·감사는 이 시각(ms)까지만 유지
let sendHz = 5;
let sendAcc = 0;
let lastSent = { x: 1e9, z: 1e9, ry: 1e9, st: -1 };

function applyLook(look) {
  materials.scarf.color.setHex(SCARF_COLORS[look[0]] ?? SCARF_COLORS[0]);
  materials.hair.color.setHex(HAIR_COLORS[look[1]] ?? HAIR_COLORS[0]);
}

const ui = createUI({
  onLook: applyLook,
  onProfile: ({ name, look }) => {
    myName = name;
    myLook = look;
    applyLook(look);
    setSelfLabel(name);
    net.sendJSON({ t: 'profile', name, look });
  },
  onEmote: (st) => {
    tapTarget = null;
    cursorGroundTarget = null;
    if (st === STATE.PRAY && emote === STATE.PRAY) emote = 0; // 기도는 다시 누르면 풂
    else {
      emote = st;
      // 인사·감사는 잠깐 하고 돌아옴, 기도는 움직이거나 다른 동작을 할 때까지 유지
      // 안녕: 2초간 손 흔들기 / 감사: 숙였다가 바로 일어남 / 둘 다 이름표 자리에 말풍선을 2초 보임
      const now = performance.now();
      emoteEnd = st === STATE.GREET ? now + 2000 : st === STATE.BOW ? now + 800 : 0;
      if (st === STATE.GREET) { bubbleText = '안녕'; bubbleUntil = now + 2000; }
      else if (st === STATE.BOW) { bubbleText = '감사합니다'; bubbleUntil = now + 2000; }
      else bubbleUntil = 0;
    }
    ui.setEmoteActive(emote);
  },
  onChat: (text) => net.sendJSON({ t: 'chat', text }),
  onPrayer: (text) => net.sendJSON({ t: 'prayer', text }),
  onCandle: () => net.sendJSON({ t: 'candle' }),
  onReport: (id) => net.sendJSON({ t: 'report', id }),
  onBlock: (id, on) => { remote.setBlocked(id, on); ui.setRoster(remote.list()); },
  onSettings: (s) => { remote.setHiddenAll(s.hideOthers); remote.setLabels(s.labels); },
});
myName = ui.initialName;
myLook = [...ui.initialLook];
applyLook(myLook);
setSelfLabel(myName);

// 입장 창 없이 바로 접속 (이름은 처음엔 무작위, 이후엔 이름표를 눌러 변경)
const startConnect = () =>
  net.connect(() => ({ name: myName, look: myLook, x: kidAvatar.position.x, z: kidAvatar.position.z }));

net.on('status', (s) => ui.setConn(s));
net.on('welcome', (m) => {
  joined = true;
  selfId = m.id;
  sendHz = m.cfg.tickHz;
  remote.visibleCap = m.cfg.visibleCap;
  remote.clear();
  m.players.forEach((p) => remote.add(p));
  candles.setAll(m.candles.map((c) => c.s));
  ui.setPrayers(m.prayers);
  ui.setMass(m.mass);
  ui.setStat(m.stat);
  ui.setServerTime(m.serverTime);
  ui.setRoster(remote.list());
  ui.onJoined();
  lastSent = { x: 1e9, z: 1e9, ry: 1e9, st: -1 }; // 재접속 후에도 현재 위치를 다시 알림
});
net.on('disconnected', () => { joined = false; });
net.on('joined', (m) => { remote.add(m.p); ui.setRoster(remote.list()); });
net.on('profile', (m) => {
  if (m.p.id === selfId) { // 서버가 확정한 값이 기준 (이름 필터·대기시간에 걸리면 되돌아옴)
    if (m.p.name !== myName) { myName = m.p.name; setSelfLabel(myName); }
    if (m.p.look[0] !== myLook[0] || m.p.look[1] !== myLook[1]) { myLook = m.p.look; applyLook(myLook); }
    ui.setProfile({ name: myName, look: myLook });
  } else {
    remote.updateProfile(m.p);
    ui.setRoster(remote.list());
  }
});
net.on('left', (m) => { remote.remove(m.id); ui.setRoster(remote.list()); });
net.on('snap', (s) => remote.applySnapshot(s));
net.on('chat', (m) => { if (!remote.blocked.has(m.id)) ui.addChat(m.n, m.text, m.id === selfId); });
net.on('candle', (m) => candles.set(m.s, true));
net.on('candleOff', (m) => candles.set(m.s, false));
net.on('prayer', (m) => ui.addPrayer(m.p));
net.on('mass', (m) => ui.setMass(m.m));
net.on('stat', (m) => ui.setStat({ n: m.n, level: m.level }));
net.on('notice', (m) => ui.toast(m.msg));
net.on('care', (m) => ui.showCare(m.msg));
net.on('muted', () => ui.toast('여러 분의 신고로 잠시 대화가 제한되었어요.'));
net.on('full', (m) => {
  ui.showFull(m.reason === 'budget'
    ? '이번 달 방문이 많아 잠시 문을 닫았어요. 다음 달에 다시 만나요.'
    : '성당이 가득 찼어요. 잠시 뒤에 다시 와 주세요.', startConnect);
});
startConnect();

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
const clock = new THREE.Clock();
const moveSpeed = 7.8;
let walkCycle = 0;
let lastStepCount = 0;

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.getElapsedTime();

  flames.forEach((f, idx) => {
    f.scale.y = 1 + Math.sin(t * 9 + idx * 2) * 0.15;
    f.scale.x = 1 + Math.cos(t * 7 + idx) * 0.08;
  });

  const moveDir = new THREE.Vector3(0, 0, 0);

  let keyX = 0;
  let keyY = 0;
  if (keysPressed.ArrowLeft) keyX -= 1;
  if (keysPressed.ArrowRight) keyX += 1;
  if (keysPressed.ArrowUp) keyY -= 1;
  if (keysPressed.ArrowDown) keyY += 1;

  const camForward = new THREE.Vector3();
  camera.getWorldDirection(camForward);
  camForward.y = 0;
  if (camForward.lengthSq() > 0.0001) camForward.normalize();
  const camRight = new THREE.Vector3().crossVectors(camForward, new THREE.Vector3(0, 1, 0)).normalize();

  if (keyX !== 0 || keyY !== 0) {
    const kLen = Math.hypot(keyX, keyY);
    moveDir.addScaledVector(camRight, keyX / kLen);
    moveDir.addScaledVector(camForward, -(keyY / kLen));
  } else if (padVec.lengthSq() > 0.01) {
    moveDir.addScaledVector(camRight, padVec.x);
    moveDir.addScaledVector(camForward, -padVec.y);
    tapTarget = null;
  } else if (tapTarget) {
    const toTarget = tapTarget.clone().sub(kidAvatar.position);
    toTarget.y = 0;
    if (toTarget.length() > 0.3) {
      moveDir.copy(toTarget.normalize());
    } else {
      tapTarget = null;
    }
  } else if (cursorFollowEnabled && cursorGroundTarget) {
    const toCursor = cursorGroundTarget.clone().sub(kidAvatar.position);
    toCursor.y = 0;
    if (toCursor.length() > 0.5) {
      moveDir.copy(toCursor.normalize());
    }
  }

  const isMoving = moveDir.lengthSq() > 0.0001;

  if (isMoving) {
    moveDir.normalize();
    kidAvatar.position.addScaledVector(moveDir, moveSpeed * dt);
    clampToCathedral(kidAvatar.position);

    kidAvatar.rotation.y = Math.atan2(moveDir.x, moveDir.z);

    if (emote) { emote = 0; ui.setEmoteActive(0); }
    bubbleUntil = 0;
    resetPose(poseState);
    walkCycle += dt * 13.5;
    kidAvatar.position.y = applyWalk(parts, walkCycle);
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
    const yOff = updatePose(parts, poseState, emote, dt);
    headGroup.rotation.z *= 0.82;
    kidAvatar.position.y = yOff; // 서 있을 때는 바닥에 딱 붙어 있음 (둥실거림 없음)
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

  netTick(dt, isMoving);

  const frameDeltaX = kidAvatar.position.x - prevAvatarPos.x;
  const frameDeltaZ = kidAvatar.position.z - prevAvatarPos.z;
  camera.position.x += frameDeltaX;
  camera.position.z += frameDeltaZ;
  controls.target.x += frameDeltaX;
  controls.target.z += frameDeltaZ;
  controls.target.y = AVATAR_PIVOT_Y; // 걸을 때 몸이 오르내려도 카메라는 흔들리지 않게 고정
  prevAvatarPos.copy(kidAvatar.position);

  controls.update();

  if (camera.position.y < 0.45) {
    camera.position.y = 0.45;
  }

  remote.update(dt, t, kidAvatar.position);
  candles.update(t);

  renderer.render(scene, camera);
}
animate();

window.addEventListener('resize', () => {
  const portrait = window.innerHeight > window.innerWidth;
  camera.fov = portrait ? 68 : 56;
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
