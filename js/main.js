import * as THREE from 'three';
import { MODELS } from './models.js';
import { GestureEngine, permissionMessage } from './gestures.js';
import { VoiceEngine } from './voice.js';

const $ = id => document.getElementById(id);
const LAUNCHER = [
  ['Gmail', 'https://mail.google.com'], ['YouTube', 'https://www.youtube.com'],
  ['WhatsApp', 'https://web.whatsapp.com'], ['SoulSync', 'https://soul-sync-ai-ten.vercel.app'],
  ['Quorum', 'https://quorum-frontend-sand.vercel.app'], ['GitHub', 'https://github.com/TheKanishkDev'],
  ['LinkedIn', 'https://www.linkedin.com/in/kanishkagupta1609/'], ['Google', 'https://www.google.com'],
];

/* ---------- renderer (smoothness: capped DPR + adaptive quality) ---------- */
const renderer = new THREE.WebGLRenderer({ canvas: $('scene'), antialias: true, alpha: false });
renderer.setClearColor(0x02070d);
let pixelRatio = Math.min(devicePixelRatio || 1, 1.5);
renderer.setPixelRatio(pixelRatio);
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x02070d, 0.045);
const camera = new THREE.PerspectiveCamera(48, 1, 0.1, 100);
camera.position.set(0, 0.15, 7.4);

function resize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

/* ---------- model state ---------- */
let current = null, currentIndex = 0, exploded = false, explodeT = 0;
const view = { rotY: 0, rotX: 0.08, scale: 1, targetScale: 1, velY: 0.12 };
const tabsEl = $('model-tabs');

MODELS.forEach((m, i) => {
  const b = document.createElement('button');
  b.type = 'button'; b.textContent = m.tab; b.dataset.index = i;
  b.addEventListener('click', () => selectModel(i, true));
  tabsEl.appendChild(b);
});
LAUNCHER.forEach(([label, url]) => {
  const b = document.createElement('button');
  b.type = 'button'; b.textContent = label;
  b.addEventListener('click', () => openApp(label, url));
  $('launcher-grid').appendChild(b);
});

function selectModel(i, announce = false) {
  currentIndex = (i + MODELS.length) % MODELS.length;
  if (current) { scene.remove(current.group); dispose(current.group); }
  current = MODELS[currentIndex].build();
  scene.add(current.group);
  exploded = false; explodeT = 0;
  $('btn-explode').classList.toggle('active', false);
  $('btn-explode').style.opacity = current.explode ? 1 : 0.45;
  const m = MODELS[currentIndex];
  $('model-name').textContent = m.name;
  $('model-sub').textContent = m.sub;
  $('model-facts').innerHTML = m.facts.map(f => `<li>${f}</li>`).join('');
  [...tabsEl.children].forEach((b, k) => b.classList.toggle('active', k === currentIndex));
  if (announce) voice.speak(`${m.name.toLowerCase()} hologram, sir.`);
}
function dispose(obj) {
  obj.traverse(o => { o.geometry?.dispose(); o.material?.dispose?.(); });
}
function openApp(label, url) {
  voice.speak(`Opening ${label}, sir.`);
  window.open(url, '_blank', 'noopener');
}

/* ---------- clock ---------- */
function tickClock() {
  const now = new Date();
  $('clock').textContent = now.toLocaleTimeString('en-IN',
    { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true });
  $('date').textContent = now.toLocaleDateString('en-IN',
    { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).toUpperCase();
}
tickClock(); setInterval(tickClock, 1000);

/* ---------- banners ---------- */
function banner(text, retryLabel, onRetry, warn = false) {
  const el = document.createElement('div');
  el.className = 'banner' + (warn ? ' warn' : '');
  el.innerHTML = `<span></span><button type="button"></button>`;
  el.querySelector('span').textContent = text;
  const btn = el.querySelector('button');
  btn.textContent = retryLabel;
  btn.addEventListener('click', () => { el.remove(); onRetry(); });
  $('banners').appendChild(el);
  return el;
}
const clearBanners = () => { $('banners').innerHTML = ''; };

/* ---------- voice ---------- */
const voice = new VoiceEngine({
  onTranscript: (text, final) => {
    if (text) $('transcript').textContent = `“${text}”`;
    if (final) setTimeout(() => {
      $('transcript').textContent = 'Say “Jarvis, show the globe”…';
    }, 4000);
  },
  onCommand: handleCommand,
  onState: state => {
    const map = { listening: ['LISTENING', 'ok'], restarting: ['RESTARTING', ''],
      blocked: ['DENIED', 'bad'], unsupported: ['UNSUPPORTED', 'bad'], off: ['OFF', ''] };
    const [label, cls] = map[state] || [state.toUpperCase(), ''];
    const el = $('sys-voice'); el.textContent = label; el.className = cls;
    $('sys-mic').textContent = state === 'listening' ? 'LIVE' : 'OFF';
    $('listening-chip').textContent =
      state === 'listening' ? '● LISTENING' : `● ${label}`;
    $('btn-voice').classList.toggle('active', state === 'listening');
    if (state === 'blocked')
      banner(permissionMessage({ name: 'NotAllowedError' }, 'Microphone'),
        'RETRY VOICE', startVoice);
    if (state === 'unsupported')
      banner('Voice recognition needs Chrome on this PC, sir. Gestures and mouse still work.',
        'DISMISS', () => {}, true);
  },
});

function handleCommand(raw) {
  const cmd = raw.replace(/^jarvis[, ]*/, '');
  for (let i = 0; i < MODELS.length; i++)
    if (MODELS[i].voice.some(v => cmd.includes(v))) return selectModel(i, true);
  for (const [label, url] of LAUNCHER)
    if (cmd.includes('open ' + label.toLowerCase())) return openApp(label, url);
  if (/next|swipe right/.test(cmd)) return selectModel(currentIndex + 1, true);
  if (/previous|back|swipe left/.test(cmd)) return selectModel(currentIndex - 1, true);
  if (/explode|assemble/.test(cmd)) return toggleExplode(true);
  if (/full ?screen/.test(cmd)) return toggleFullscreen();
  if (/reset/.test(cmd)) return resetView(true);
  if (/time/.test(cmd))
    return voice.speak(`It is ${new Date().toLocaleTimeString('en-IN',
      { hour: 'numeric', minute: '2-digit', hour12: true })}, sir.`);
  if (/date|day/.test(cmd))
    return voice.speak(`Today is ${new Date().toLocaleDateString('en-IN',
      { weekday: 'long', day: 'numeric', month: 'long' })}, sir.`);
  if (/stop listening|voice off/.test(cmd)) { voice.stop(); return; }
  if (/hello|hi jarvis|wake up/.test(cmd))
    return voice.speak('Good evening, sir. All systems at your command.');
  if (/help|what can you do/.test(cmd)) { $('help').showModal(); return; }
}

async function startVoice() {
  $('voice-bar').hidden = false;
  try {
    await voice.requestMic();
    voice.start();
  } catch (err) {
    $('sys-voice').textContent = 'DENIED'; $('sys-voice').className = 'bad';
    banner(permissionMessage(err, 'Microphone'), 'RETRY VOICE', startVoice);
  }
}

/* ---------- gestures ---------- */
const cursorEl = $('cursor');
const cursor = { x: innerWidth / 2, y: innerHeight / 2, tx: innerWidth / 2, ty: innerHeight / 2 };
let pinchDown = false, lastPinchAt = 0, dwellEl = null, dwellSince = 0,
    lastSwipeAt = 0, prevPalmX = null, prevTwoHand = null, compressing = false;

const gestures = new GestureEngine($('camera'), $('landmarks'), {
  onHands: hands => {
    if (!hands.length) {
      cursorEl.hidden = true;
      $('sys-gesture').textContent = '—';
      prevPalmX = prevTwoHand = null;
      return;
    }
    const h = hands[0];
    cursor.tx = h.cursor.x * innerWidth;
    cursor.ty = h.cursor.y * innerHeight;
    cursorEl.hidden = false;
    compressing = h.fist;
    $('sys-gesture').textContent =
      h.fist ? 'FIST · COMPRESS' : h.pinch ? 'PINCH' : hands.length > 1 ? 'TWO HANDS · ZOOM' : 'POINT';

    // pinch click (edge-triggered, cooldown so one pinch = one click)
    const now = performance.now();
    if (h.pinch && !pinchDown && now - lastPinchAt > 450) {
      lastPinchAt = now;
      const el = document.elementFromPoint(cursor.x, cursor.y)?.closest('button');
      if (el) el.click();
    }
    // pinch-drag rotates
    if (h.pinch && pinchDown) {
      view.rotY += (cursor.tx - cursor.x) * 0.004;
      view.rotX = THREE.MathUtils.clamp(view.rotX + (cursor.ty - cursor.y) * 0.003, -0.9, 0.9);
    }
    pinchDown = h.pinch;

    // dwell select
    const hover = document.elementFromPoint(cursor.x, cursor.y)?.closest('button');
    if (hover && !h.pinch) {
      if (hover !== dwellEl) { dwellEl = hover; dwellSince = now; }
      const p = Math.min(1, (now - dwellSince) / 900);
      cursorEl.style.setProperty('--dwell', p);
      if (p >= 1) { hover.click(); dwellEl = null; dwellSince = now + 800; }
    } else { dwellEl = null; cursorEl.style.setProperty('--dwell', 0); }

    // swipe switches model
    if (prevPalmX !== null && !h.pinch && now - lastSwipeAt > 900) {
      const dx = h.palm.x - prevPalmX;
      if (Math.abs(dx) > 0.16) {
        lastSwipeAt = now;
        selectModel(currentIndex + (dx > 0 ? 1 : -1), true);
      }
    }
    prevPalmX = h.palm.x;

    // two-hand zoom
    if (hands.length > 1) {
      const d = Math.hypot(hands[0].palm.x - hands[1].palm.x,
                           hands[0].palm.y - hands[1].palm.y);
      if (prevTwoHand) view.targetScale =
        THREE.MathUtils.clamp(view.targetScale * (d / prevTwoHand), 0.45, 2.2);
      prevTwoHand = d;
    } else prevTwoHand = null;
  },
  onError: () => {},
});

let gesturesOn = false;
async function startGestures() {
  try {
    await gestures.start();
    gesturesOn = true;
    $('camera-box').hidden = false;
    $('sys-camera').textContent = 'TRACKING'; $('sys-camera').className = 'ok';
    $('btn-gestures').classList.add('active');
  } catch (err) {
    gesturesOn = false;
    $('camera-box').hidden = false;   // preview stays visible even if tracking fails
    $('sys-camera').textContent = 'DENIED'; $('sys-camera').className = 'bad';
    banner(permissionMessage(err, 'Camera'), 'RETRY CAMERA', startGestures, true);
  }
}
function stopGestures() {
  gestures.stop(); gesturesOn = false;
  $('camera-box').hidden = true; cursorEl.hidden = true;
  $('sys-camera').textContent = 'OFF'; $('sys-camera').className = '';
  $('btn-gestures').classList.remove('active');
}

/* ---------- toolbar / mouse fallback ---------- */
function toggleExplode(announce = false) {
  if (!current?.explode) {
    if (announce) voice.speak('Exploded view is available on the iron suit, sir.');
    return;
  }
  exploded = !exploded;
  $('btn-explode').classList.toggle('active', exploded);
  if (announce) voice.speak(exploded ? 'Exploding the suit, sir.' : 'Assembling, sir.');
}
function resetView(announce = false) {
  view.rotY = 0; view.rotX = 0.08; view.targetScale = 1;
  if (announce) voice.speak('View reset, sir.');
}
function toggleFullscreen() {
  document.fullscreenElement ? document.exitFullscreen()
    : document.documentElement.requestFullscreen?.();
}
$('btn-explode').addEventListener('click', () => toggleExplode());
$('btn-reset').addEventListener('click', () => resetView());
$('btn-fullscreen').addEventListener('click', toggleFullscreen);
$('btn-help').addEventListener('click', () => $('help').showModal());
$('btn-help-close').addEventListener('click', () => $('help').close());
$('btn-gestures').addEventListener('click', () =>
  gesturesOn ? stopGestures() : startGestures());
$('btn-voice').addEventListener('click', () =>
  voice.wantListening ? voice.stop() : startVoice());

let dragging = false, lastMouse = null;
addEventListener('pointerdown', e => {
  if (e.target.closest('button,dialog,#initialize')) return;
  dragging = true; lastMouse = [e.clientX, e.clientY];
});
addEventListener('pointermove', e => {
  if (!dragging) return;
  view.rotY += (e.clientX - lastMouse[0]) * 0.005;
  view.rotX = THREE.MathUtils.clamp(view.rotX + (e.clientY - lastMouse[1]) * 0.004, -0.9, 0.9);
  lastMouse = [e.clientX, e.clientY];
});
addEventListener('pointerup', () => { dragging = false; });
addEventListener('wheel', e => {
  view.targetScale = THREE.MathUtils.clamp(
    view.targetScale * (e.deltaY < 0 ? 1.08 : 0.93), 0.45, 2.2);
}, { passive: true });
addEventListener('keydown', e => {
  if (e.key === 'ArrowRight') selectModel(currentIndex + 1, true);
  if (e.key === 'ArrowLeft') selectModel(currentIndex - 1, true);
  if (e.key.toLowerCase() === 'e') toggleExplode();
  if (e.key.toLowerCase() === 'f') toggleFullscreen();
});

/* ---------- initialize ---------- */
$('btn-initialize').addEventListener('click', async () => {
  clearBanners();
  $('initialize').hidden = true;
  // Camera + mic permission first, riding this tap, then engines start.
  await Promise.allSettled([startGestures(), startVoice()]);
  voice.speak('Good evening, sir. Hologram gesture interface online.');
});
$('btn-mouse-only').addEventListener('click', () => {
  $('initialize').hidden = true;
  voice.speak('Mouse control active, sir. Gestures and voice are one tap away in the toolbar.');
});

/* ---------- render loop: interpolation + adaptive quality ---------- */
const startModel = MODELS.findIndex(m =>
  m.id === new URLSearchParams(location.search).get('model'));
selectModel(startModel >= 0 ? startModel : 0);
if (new URLSearchParams(location.search).has('mouse')) $('initialize').hidden = true;
let lastT = performance.now(), fpsFrames = 0, fpsSince = lastT, lowFpsStreak = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;

  fpsFrames++;
  if (now - fpsSince >= 500) {
    const fps = Math.round(fpsFrames * 1000 / (now - fpsSince));
    $('fps').textContent = fps;
    fpsFrames = 0; fpsSince = now;
    if (fps < 45 && pixelRatio > 1) {          // adaptive: protect smoothness
      if (++lowFpsStreak >= 2) {
        pixelRatio = Math.max(1, pixelRatio - 0.25);
        renderer.setPixelRatio(pixelRatio); resize(); lowFpsStreak = 0;
      }
    } else lowFpsStreak = 0;
  }

  if (!dragging && !pinchDown) view.rotY += view.velY * dt;
  view.scale += ((compressing ? 0.55 : view.targetScale) - view.scale) * Math.min(1, dt * 7);
  explodeT += ((exploded ? 1 : 0) - explodeT) * Math.min(1, dt * 4);

  if (current) {
    current.group.rotation.set(view.rotX, view.rotY, 0);
    current.group.scale.setScalar(view.scale * (currentIndex === 2 ? 0.82 : 1));
    current.group.position.y = Math.sin(now * 0.0009) * 0.07;
    for (const s of current.spin) {
      if (s.curve) s.o.position.copy(
        s.curve.getPoint((now * 0.0001 * s.speed * 10 + s.offset) % 1));
      else s.o.rotation[s.axis] += s.speed * dt;
    }
    if (current.explode)
      for (const p of current.explode)
        p.position.copy(p.userData.home)
          .addScaledVector(p.userData.dir, explodeT * 0.55);
  }
  $('stat-rot').textContent = `${Math.round(THREE.MathUtils.radToDeg(view.rotY) % 360)}°`;
  $('stat-scale').textContent = `${Math.round(view.scale * 100)}%`;

  cursor.x += (cursor.tx - cursor.x) * Math.min(1, dt * 18);
  cursor.y += (cursor.ty - cursor.y) * Math.min(1, dt * 18);
  cursorEl.style.transform = `translate(${cursor.x}px,${cursor.y}px)`;

  renderer.render(scene, camera);
}
requestAnimationFrame(frame);
