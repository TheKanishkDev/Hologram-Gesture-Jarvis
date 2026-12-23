import * as THREE from 'three';
import { MODELS } from './models.js';
import { GestureEngine, permissionMessage } from './gestures.js';
import { VoiceEngine } from './voice.js';

const $ = id => document.getElementById(id);
/* Floating app cards (NEXUS ring). x/y = centre % of viewport. */
const APPS = [
  { id:'chrome', name:'Chrome', icon:'◎', accent:'#ffd166', x:50,   y:18, depth:.55,
    status:'Google · web', url:'https://www.google.com', voice:['chrome','google','browser','crome','chrom'],
    desc:'The web, sir — search, browse and open anything in Chrome.' },
  { id:'mail', name:'Mail', icon:'✉', accent:'#ff7a6b', x:30.7, y:23.5, depth:.85,
    status:'Gmail · inbox', url:'https://mail.google.com', voice:['mail','gmail','email','inbox','mails','mirror','male'],
    desc:'Your Gmail inbox, sir — recruiter updates, interview mail and everything important.' },
  { id:'youtube', name:'YouTube', icon:'▶', accent:'#ff5a5a', x:69.3, y:23.5, depth:.85,
    status:'Videos · channel', url:'https://www.youtube.com', voice:['youtube','you tube','u tube','youtub'],
    desc:'YouTube, sir — your channel, demos and everything you watch.' },
  { id:'whatsapp', name:'WhatsApp', icon:'☎', accent:'#2ee6c8', x:24.6, y:41.6, depth:1,
    status:'Chats · web', url:'https://web.whatsapp.com', voice:['whatsapp','whats app','whats up'],
    desc:'WhatsApp Web, sir — your chats on the big screen.' },
  { id:'soulsync', name:'SoulSync', icon:'♥', accent:'#ff8fc7', x:75.4, y:41.6, depth:1,
    status:'Live · AI platform', url:'https://soul-sync-ai-ten.vercel.app', voice:['soulsync','soul sync','soul sink','sole sync'],
    desc:'SoulSync, sir — your live AI matrimonial platform.' },
  { id:'quorum', name:'Quorum', icon:'⬡', accent:'#9d7bff', x:26.6, y:62.5, depth:.9,
    status:'Live · Raft lab', url:'https://quorum-frontend-sand.vercel.app', voice:['quorum','forum','quorum lab'],
    desc:'Quorum, sir — five nodes, one replicated log. Your distributed consensus lab.' },
  { id:'github', name:'GitHub', icon:'⌘', accent:'#dff6ff', x:73.4, y:62.5, depth:.9,
    status:'Code · repos', url:'https://github.com/TheKanishkDev', voice:['github','git hub','get hub','git'],
    desc:'GitHub, sir — your repositories and code.' },
  { id:'linkedin', name:'LinkedIn', icon:'in', accent:'#38e1ff', x:40.8, y:76, depth:.7,
    status:'Profile · network', url:'https://www.linkedin.com/in/kanishkagupta1609/', voice:['linkedin','linked in','link din','linked'],
    desc:'LinkedIn, sir — your profile and professional network.' },
  { id:'spotify', name:'Spotify', icon:'♫', accent:'#7dff8a', x:59.2, y:76, depth:.7,
    status:'Music · playlists', url:'https://open.spotify.com', voice:['spotify','music','spotty fy','spot if i'],
    desc:'Spotify, sir — your music and playlists.' },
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
/* ---------- floating app cards ---------- */
let focusedCard = 1, expandedCard = null;   // Mail focused by default
const cardEls = APPS.map((app, i) => {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'app-card'; b.dataset.index = i;
  b.style.left = app.x + '%'; b.style.top = app.y + '%';
  b.style.setProperty('--accent', app.accent);
  b.style.setProperty('--depth', app.depth);
  b.style.setProperty('--tilt-y', `${(app.x - 50) * -0.28}deg`);
  b.style.setProperty('--tilt-x', `${(app.y - 47) * 0.16}deg`);
  b.innerHTML = `<span class="card-inner" style="animation-delay:${i * 70}ms,${i * 370}ms">
    <span class="card-icon">${app.icon}</span>
    <span class="card-name">${app.name.toUpperCase()}</span>
    <span class="card-status">${app.status}</span></span>`;
  b.addEventListener('mouseenter', () => focusCard(i));
  b.addEventListener('focus', () => focusCard(i));
  b.addEventListener('click', () => expandCard(i, true));   // mouse / Enter fallback
  $('card-ring').appendChild(b);
  return b;
});
function focusCard(i) {
  focusedCard = i;
  cardEls.forEach((el, k) => el.classList.toggle('focused', k === i));
}
function expandCard(i, announce = false) {
  focusCard(i);
  expandedCard = i;
  const app = APPS[i], box = $('card-expanded');
  box.style.setProperty('--accent', app.accent);
  $('expanded-icon').textContent = app.icon;
  $('expanded-name').textContent = app.name.toUpperCase();
  $('expanded-status').textContent = app.status.toUpperCase();
  $('expanded-desc').textContent = app.desc;
  $('btn-open-app').textContent = `OPEN ${app.name.toUpperCase()} ↗`;
  box.hidden = false; box.classList.remove('closing');
  $('btn-open-app').classList.remove('attention');
  document.body.classList.add('card-open');
  if (announce) voice.speak(`${app.name}, sir. Say open app, or tap Open ${app.name}.`);
}
function closeCard(announce = false) {
  if (expandedCard === null) return;
  const box = $('card-expanded');
  box.classList.add('closing');
  setTimeout(() => { box.hidden = true; box.classList.remove('closing'); }, 290);
  expandedCard = null;
  document.body.classList.remove('card-open');
  if (announce) voice.speak('Card closed, sir.');
}
focusCard(focusedCard);
$('btn-open-app').addEventListener('click', () => {
  if (expandedCard !== null) openApp(APPS[expandedCard].name, APPS[expandedCard].url);
});
$('btn-close-card').addEventListener('click', () => closeCard());
$('card-expanded').addEventListener('click', e => {
  if (e.target === $('card-expanded')) closeCard();
});
/* gentle parallax — transform only */
addEventListener('pointermove', e => {
  const ring = $('card-ring');
  ring.style.setProperty('--px', (e.clientX / innerWidth - .5).toFixed(3));
  ring.style.setProperty('--py', (e.clientY / innerHeight - .5).toFixed(3));
});

/* HUMAN CONVERSATION MODE: clean stage, only the avatar (video transform). */
let cleanMode = false, cleanBoost = 1;
function enterClean() {
  cleanMode = true;
  document.body.classList.add('human-clean');
  $('clean-hint').hidden = false;
  $('transcript').textContent = 'I am listening, sir…';
}
function exitClean(announce = false) {
  if (!cleanMode) return;
  cleanMode = false;
  document.body.classList.remove('human-clean');
  $('clean-hint').hidden = true;
  if (announce) voice.speak('Everything is back, sir.');
}
function selectModel(i, announce = false) {
  currentIndex = (i + MODELS.length) % MODELS.length;
  if (MODELS[currentIndex].id === 'human') enterClean(); else exitClean();
  if (current) { scene.remove(current.group); dispose(current.group); }
  current = MODELS[currentIndex].build();
  current.baseScale = current.group.scale.x || 1;
  current.baseY = current.group.position.y || 0;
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
  const win = window.open(url, '_blank', 'noopener');
  if (win) { voice.speak(`Opening ${label}, sir.`); return true; }
  /* Chrome blocks tabs opened without a click (voice counts as no click).
     The expanded card stays up with a big pulsing OPEN button to pinch. */
  $('btn-open-app').classList.add('attention');
  voice.speak(`Popup blocked, sir. Pinch the open button, or say open app again.`);
  return false;
}
function openCardAndApp(i) {
  expandCard(i);                                   // visibly full screen first
  openApp(APPS[i].name, APPS[i].url);              // then the real app tab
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
  if (cleanMode && /show (the )?cards|show everything|bring.*back|exit|go back|^back$|normal mode|hud/.test(cmd))
    return exitClean(true);
  for (let i = 0; i < APPS.length; i++)
    if (APPS[i].voice.some(v => cmd.includes('open ' + v) ||
        cmd.includes('launch ' + v) || cmd === v)) { exitClean(); return openCardAndApp(i); }
  for (let i = 0; i < MODELS.length; i++)
    if (MODELS[i].voice.some(v => cmd.includes(v))) return selectModel(i, true);
  if (/^(close|back|dismiss|band karo)/.test(cmd) && expandedCard !== null)
    return closeCard(true);
  if (cleanMode && /^(close|dismiss|band karo)/.test(cmd)) return exitClean(true);
  if (/open (the )?app|launch it/.test(cmd) && expandedCard !== null)
    return openApp(APPS[expandedCard].name, APPS[expandedCard].url);
  for (let i = 0; i < APPS.length; i++)
    if (APPS[i].voice.some(v => cmd.includes('show ' + v) ||
        new RegExp(`\\b${v}\\b.*\\b(open|kholo)\\b`).test(cmd)))
      { exitClean(); return openCardAndApp(i); }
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
const trail = [0, 1, 2].map(i => {
  const el = document.createElement('div');
  el.className = 'trail-dot'; el.hidden = true;
  el.style.opacity = String(0.5 - i * 0.14);
  el.style.width = el.style.height = `${18 - i * 4}px`;
  document.body.appendChild(el);
  return { el, x: innerWidth / 2, y: innerHeight / 2 };
});
const cursor = { x: innerWidth / 2, y: innerHeight / 2, tx: innerWidth / 2, ty: innerHeight / 2 };
let pinchDown = false, lastPinchAt = 0, dwellEl = null, dwellSince = 0,
    hoverCandidate = -1, hoverSince = 0, prevCursorPx = null, rotVel = { x: 0, y: 0 },
    zoomDistSmooth = null,
    lastSwipeAt = 0, prevPalmX = null, prevTwoHand = null, compressing = false,
    fistSince = 0, fistArmedAt = 0, lastFistTriggerAt = 0,
    grabbingModel = false, grabT = 0, palmTrail = [];

const gestures = new GestureEngine($('camera'), $('landmarks'), {
  onHands: hands => {
    if (!hands.length) {
      cursorEl.hidden = true;
      document.querySelectorAll('.trail-dot').forEach(d => d.hidden = true);
      const chip0 = $('gesture-chip');
      chip0.hidden = false;
      chip0.textContent = 'SHOW YOUR HAND TO THE CAMERA, SIR';
      $('sys-gesture').textContent = 'NO HAND';
      $('camera-caption').textContent = 'HAND TRACKING · NO HAND SEEN';
      prevPalmX = prevTwoHand = null; prevCursorPx = null; zoomDistSmooth = null;
      hoverCandidate = -1;
      cardEls.forEach(el => { el.classList.remove('hover'); el.style.setProperty('--dwell', 0); });
      fistSince = 0;
      return;
    }
    const h = hands[0];
    cursor.tx = h.cursor.x * innerWidth;
    cursor.ty = h.cursor.y * innerHeight;
    cursorEl.hidden = false;
    trail.forEach(d => d.el.hidden = false);
    compressing = h.fist && expandedCard === null;
    const now = performance.now();

    /* Fist close → open hand: expand / close the focused card (once). */
    if (h.fist) {
      if (!fistSince) fistSince = now;
      if (now - fistSince >= 250 && !fistArmedAt) fistArmedAt = now;
    } else if (!cleanMode && h.openHand && fistArmedAt && now - fistArmedAt < 3000 &&
               now - lastFistTriggerAt > 1200) {
      lastFistTriggerAt = now; fistArmedAt = 0; fistSince = 0;
      expandedCard === null ? expandCard(focusedCard, true) : closeCard(true);
    } else if (!h.fist && fistArmedAt && now - fistArmedAt >= 3000) {
      fistArmedAt = 0; fistSince = 0;               // stale arm expires
    } else if (!h.fist && !fistArmedAt) fistSince = 0;

    const chip = $('gesture-chip');
    chip.hidden = false;

    /* Fingertip hover focuses a card — sticky: a new card must be hovered
       deliberately (~220ms) before focus switches, so it never flickers
       between neighbouring cards. Dwell bar on the card shows progress. */
    const hoverCard = cleanMode ? null
      : document.elementFromPoint(cursor.tx, cursor.ty)?.closest('.app-card');
    cardEls.forEach(el => {
      el.classList.toggle('hover', el === hoverCard);
      if (el !== hoverCard) el.style.setProperty('--dwell', 0);
    });
    if (hoverCard && expandedCard === null && !h.fist) {
      const idx = +hoverCard.dataset.index;
      if (idx === focusedCard) {
        hoverCandidate = -1;
        hoverCard.style.setProperty('--dwell', 1);
      } else {
        if (hoverCandidate !== idx) { hoverCandidate = idx; hoverSince = now; }
        const p = Math.min(1, (now - hoverSince) / 220);
        hoverCard.style.setProperty('--dwell', p);
        if (p >= 1) { focusCard(idx); hoverCandidate = -1; }
      }
    } else hoverCandidate = -1;

    const focusedName = APPS[focusedCard].name;
    const gestureLabel =
      hands.length > 1 && h.pinch ? 'TWO-HAND PINCH · PULL APART / PUSH TOGETHER TO ZOOM'
      : h.fist && fistArmedAt ? (expandedCard === null
          ? `FIST DETECTED — NOW OPEN YOUR HAND TO EXPAND ${focusedName.toUpperCase()}`
          : 'FIST DETECTED — NOW OPEN YOUR HAND TO CLOSE')
      : h.fist ? 'FIST · HOLD A MOMENT…'
      : h.pinch ? `PINCH · HOLDING ${MODELS[currentIndex].name} — DRAG TO ROTATE, RELEASE TO SETTLE`
      : h.openHand ? (expandedCard === null
          ? `OPEN HAND · ${focusedName.toUpperCase()} FOCUSED — FIST, THEN OPEN, TO EXPAND`
          : 'OPEN HAND · FIST OR SWIPE TO CLOSE')
      : hoverCard ? `POINT · ${APPS[+hoverCard.dataset.index].name.toUpperCase()} — FIST, THEN OPEN HAND, TO EXPAND`
      : 'POINT · MOVE YOUR FINGER OVER A CARD';
    $('sys-gesture').textContent = gestureLabel;
    chip.textContent = gestureLabel;
    $('camera-caption').textContent =
      `HAND TRACKING · ${h.gesture === 'openHand' ? 'OPEN HAND' : h.gesture.toUpperCase()}`;

    // pinch: focus a card, click other buttons (edge-triggered, cooldown)
    if (!cleanMode && h.pinch && !pinchDown && now - lastPinchAt > 450) {
      lastPinchAt = now;
      const el = document.elementFromPoint(cursor.tx, cursor.ty)?.closest('button');
      if (el?.classList.contains('app-card')) focusCard(+el.dataset.index);
      else if (el) el.click();
    }
    // pinch-drag rotates: smoothed velocity of the filtered cursor, with a
    // deadzone so a still pinch holds the hologram perfectly steady.
    if (h.pinch && pinchDown && hands.length === 1 && prevCursorPx) {
      const dx = cursor.tx - prevCursorPx.x, dy = cursor.ty - prevCursorPx.y;
      rotVel.x += ((Math.abs(dx) < 0.7 ? 0 : dx) - rotVel.x) * 0.45;
      rotVel.y += ((Math.abs(dy) < 0.7 ? 0 : dy) - rotVel.y) * 0.45;
      view.rotY += rotVel.x * 0.0038;
      view.rotX = THREE.MathUtils.clamp(view.rotX + rotVel.y * 0.003, -0.9, 0.9);
    } else rotVel.x = rotVel.y = 0;
    prevCursorPx = { x: cursor.tx, y: cursor.ty };
    pinchDown = h.pinch;

    // dwell select (cards: focus only; other buttons: click)
    const hover = cleanMode ? null
      : document.elementFromPoint(cursor.tx, cursor.ty)?.closest('button');
    if (hover && !h.pinch && !hover.classList.contains('app-card')) {
      if (hover !== dwellEl) { dwellEl = hover; dwellSince = now; }
      const p = Math.min(1, (now - dwellSince) / 900);
      cursorEl.style.setProperty('--dwell', p);
      if (p >= 1) { hover.click(); dwellEl = null; dwellSince = now + 800; }
    } else { dwellEl = null; cursorEl.style.setProperty('--dwell', 0); }

    /* Pinch grabs the central hologram itself: particles open/expand while
       held, pinch-drag rotates, release lets it settle back. */
    grabbingModel = h.pinch && expandedCard === null && !hover;
    cursorEl.classList.toggle('grabbing', grabbingModel);

    // swipe switches model (or closes an expanded card)
    palmTrail.push({ x: h.palm.x, t: now });
    while (palmTrail.length && now - palmTrail[0].t > 320) palmTrail.shift();
    if (!cleanMode && !h.pinch && !h.fist && now - lastSwipeAt > 900 && palmTrail.length > 2) {
      const dx = h.palm.x - palmTrail[0].x;
      if (Math.abs(dx) > 0.17) {
        lastSwipeAt = now; palmTrail = [];
        if (expandedCard !== null) closeCard(true);
        else selectModel(currentIndex + (dx > 0 ? 1 : -1), true);
      }
    }
    prevPalmX = h.palm.x;

    // two-hand zoom (pinch with both hands and pull apart / push together)
    if (hands.length > 1) {
      const dRaw = Math.hypot(hands[0].palm.x - hands[1].palm.x,
                              hands[0].palm.y - hands[1].palm.y);
      zoomDistSmooth = zoomDistSmooth === null ? dRaw
        : zoomDistSmooth + (dRaw - zoomDistSmooth) * 0.35;
      if (prevTwoHand) {
        const ratio = zoomDistSmooth / prevTwoHand;
        if (Math.abs(ratio - 1) > 0.004)          // deadzone: steady hands, steady zoom
          view.targetScale = THREE.MathUtils.clamp(
            view.targetScale * THREE.MathUtils.clamp(ratio, 0.94, 1.06), 0.45, 2.2);
      }
      prevTwoHand = zoomDistSmooth;
      if (hands[0].pinch && hands[1].pinch) grabbingModel = true;
    } else { prevTwoHand = null; zoomDistSmooth = null; }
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
$('guide-toggle').addEventListener('click', () => {
  const g = $('gesture-guide');
  g.classList.toggle('collapsed');
  $('guide-toggle').textContent = g.classList.contains('collapsed') ? '+' : '—';
});
$('camera-box').addEventListener('click', () =>
  $('camera-box').classList.toggle('mini'));
$('btn-help-close').addEventListener('click', () => $('help').close());
$('btn-gestures').addEventListener('click', () =>
  gesturesOn ? stopGestures() : startGestures());
$('btn-voice').addEventListener('click', () =>
  voice.wantListening ? voice.stop() : startVoice());

let dragging = false, lastMouse = null;
addEventListener('pointerdown', e => {
  if (e.target.closest('button,dialog,#initialize,#card-expanded')) return;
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
  if (e.key === 'Escape') expandedCard !== null ? closeCard() : exitClean(true);
  if (e.key === 'ArrowDown') { focusCard((focusedCard + 1) % APPS.length); cardEls[focusedCard].focus(); }
  if (e.key === 'ArrowUp') { focusCard((focusedCard + APPS.length - 1) % APPS.length); cardEls[focusedCard].focus(); }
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
const params = new URLSearchParams(location.search);
if (params.has('mouse')) $('initialize').hidden = true;
const startCard = APPS.findIndex(a => a.id === params.get('card'));
if (startCard >= 0) focusCard(startCard);
if (params.has('expanded')) expandCard(startCard >= 0 ? startCard : focusedCard);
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

  cleanBoost += ((cleanMode ? 1.38 : 1) - cleanBoost) * Math.min(1, dt * 3.2);
  if (cleanMode && !dragging && !pinchDown) {
    const face = Math.round(view.rotY / (Math.PI * 2)) * Math.PI * 2;
    view.rotY += (face - view.rotY) * Math.min(1, dt * 2.2);  // avatar faces sir
    view.rotX += (0.02 - view.rotX) * Math.min(1, dt * 2.2);
  } else if (!dragging && !pinchDown) view.rotY += view.velY * dt;
  view.scale += ((compressing ? 0.55 : view.targetScale) - view.scale) * Math.min(1, dt * 7);
  grabT += ((grabbingModel ? 1 : 0) - grabT) * Math.min(1, dt * 6);
  explodeT += ((exploded ? 1 : grabT * 0.65) - explodeT) * Math.min(1, dt * 4);

  if (current) {
    current.group.rotation.set(view.rotX, view.rotY, 0);
    /* Pinch-hold opens the hologram up: particles expand toward sir. */
    current.group.scale.setScalar(
      view.scale * cleanBoost * (1 + grabT * 0.38) * (current.baseScale || 1));
    /* Human avatar breathes and pulses while Jarvis speaks. */
    current.update?.(now / 1000, dt,
      voice.speaking || Boolean(window.speechSynthesis?.speaking));
    current.group.position.y = (current.baseY || 0) + Math.sin(now * 0.0009) * 0.07;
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

  cursor.x += (cursor.tx - cursor.x) * Math.min(1, dt * 16);
  cursor.y += (cursor.ty - cursor.y) * Math.min(1, dt * 16);
  cursorEl.style.transform = `translate(${cursor.x}px,${cursor.y}px)`;
  trail.forEach((dot, i) => {
    const k = Math.min(1, dt * (11 - i * 3));
    dot.x += (cursor.x - dot.x) * k; dot.y += (cursor.y - dot.y) * k;
    dot.el.style.transform = `translate(${dot.x}px,${dot.y}px)`;
  });

  renderer.render(scene, camera);
}
requestAnimationFrame(frame);
