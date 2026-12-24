import * as THREE from 'three';
import { MODELS } from './models.js';
import { GestureEngine, permissionMessage, SwipeDetector } from './gestures.js';
import { VoiceEngine } from './voice.js';
import { converse, extractIntent, localReply } from './brain.js';
import { analyzeIntent } from './intent.js';
import { ModeLock } from './mode-lock.js';
import { ExpandGesture } from './expand-gesture.js';
import { AppWindowManager } from './app-window.js';
import { suitUpPose, suitUpLevels, SUIT_UP_DURATION } from './suit-up.js';
import { MUSIC_PLAYLIST, SPOTIFY_API_SRC, formatTrackTime,
         musicStateLabel, musicCommandRoute } from './music.js';
import { formatCountdown, describeDuration, loadNotes, saveNotes,
         addNote, HEALTH_TARGETS, classifyHealth, healthSummary }
  from './utilities.js';

const $ = id => document.getElementById(id);
/* Floating app cards (NEXUS ring). x/y = centre % of viewport. */
const APPS = [
  { id:'chrome', name:'Chrome', icon:'◎', accent:'#d9a441', x:50,   y:17, depth:.55,
    status:'Google · web', url:'https://www.google.com', voice:['chrome','google','browser','crome','chrom'],
    desc:'The web, sir — search, browse and open anything in Chrome.' },
  { id:'mail', name:'Mail', icon:'✉', accent:'#9fd8e8', x:29,   y:22, depth:.85,
    status:'Gmail · inbox', url:'https://mail.google.com', voice:['mail','gmail','email','inbox','mails'],
    desc:'Your Gmail inbox, sir — recruiter updates, interview mail and everything important.' },
  { id:'youtube', name:'YouTube', icon:'▶', accent:'#c96a4a', x:71,   y:22, depth:.85,
    status:'Videos · channel', url:'https://www.youtube.com', voice:['youtube','you tube','u tube','youtub'],
    desc:'YouTube, sir — your channel, demos and everything you watch.' },
  { id:'whatsapp', name:'WhatsApp', icon:'☎', accent:'#6fc3d8', x:21.5, y:41, depth:1,
    status:'Chats · web', url:'https://web.whatsapp.com', voice:['whatsapp','whats app'],
    desc:'WhatsApp Web, sir — your chats on the big screen.' },
  { id:'soulsync', name:'SoulSync', icon:'♥', accent:'#9fd8e8', x:78.5, y:41, depth:1,
    status:'Live · AI platform', url:'https://soul-sync-ai-ten.vercel.app', voice:['soulsync','soul sync','soul sink','sole sync'],
    desc:'SoulSync, sir — your live AI matrimonial platform.' },
  { id:'quorum', name:'Quorum', icon:'⬡', accent:'#d9a441', x:23.5, y:61, depth:.9,
    status:'Live · Raft lab', url:'https://quorum-frontend-sand.vercel.app', voice:['quorum','forum','quorum lab'],
    desc:'Quorum, sir — five nodes, one replicated log. Your distributed consensus lab.' },
  { id:'github', name:'GitHub', icon:'⌘', accent:'#c8d6de', x:76.5, y:61, depth:.9,
    status:'Code · repos', url:'https://github.com/TheKanishkDev', voice:['github','git hub','get hub'],
    desc:'GitHub, sir — your repositories and code.' },
  { id:'linkedin', name:'LinkedIn', icon:'in', accent:'#6fc3d8', x:41,   y:78, depth:.7,
    status:'Profile · network', url:'https://www.linkedin.com/in/kanishkagupta1609/', voice:['linkedin','linked in','link din'],
    desc:'LinkedIn, sir — your profile and professional network.' },
  { id:'spotify', name:'Spotify', icon:'♫', accent:'#7fb069', x:59,   y:78, depth:.7,
    status:'Music · playlists', url:'https://open.spotify.com', voice:['spotify','spotty fy','spot if i'],
    desc:'Spotify, sir — your music and playlists.' },
];

/* ---------- renderer (smoothness: capped DPR + adaptive quality) ---------- */
const renderer = new THREE.WebGLRenderer({ canvas: $('scene'), antialias: true,
  alpha: false, powerPreference: 'high-performance', stencil: false });
renderer.setClearColor(0x04070b);
/* DPR 1.5 at 1080p = 2880x1620 of transparent wireframe overdraw —
   the single biggest fill cost. 1.25 looks the same on a hologram
   and renders ~30% fewer pixels; adaptive tiers below go lower
   only if the frame rate actually needs it, and recover after. */
const DPR_TIERS = [Math.min(devicePixelRatio || 1, 1.25), 1, 0.85, 0.7];
let dprTier = 0, pixelRatio = DPR_TIERS[0];
renderer.setPixelRatio(pixelRatio);
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x04070b, 0.045);
const camera = new THREE.PerspectiveCamera(48, 1, 0.1, 100);
camera.position.set(0, 0.15, 7.4);

function resize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', () => { resize(); if (expandMode) layoutCards(); }); resize();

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
let expandMode = false;   // latched expanded-globe mode (sir's rule)
const expandGesture = new ExpandGesture();  // both hands apart/together sizing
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
  b.addEventListener('click', e => {                        // mouse / Enter fallback
    if (cardPhys[i].moved) { cardPhys[i].moved = false; return; }
    if (expandMode) openApp(APPS[i].name, APPS[i].url);   // inside globe: direct app
    else expandCard(i, true);
  });
  b.addEventListener('pointerdown', e => {                  // mouse grab-carry too
    const c = cardPhys[i], r = b.getBoundingClientRect();
    c.held = true; c.moved = false; c.vx = c.vy = 0;
    c.grabDX = e.clientX - (r.left + r.width / 2);
    c.grabDY = e.clientY - (r.top + r.height / 2);
    c.tx = c.x; c.ty = c.y; focusCard(i);
    b.classList.add('dragging'); b.setPointerCapture(e.pointerId);
  });
  b.addEventListener('pointermove', e => {
    const c = cardPhys[i]; if (!c.held) return;
    const home = cardHome(i);
    c.tx = e.clientX - c.grabDX - home.x;
    c.ty = e.clientY - c.grabDY - home.y;
    if (Math.hypot(c.tx - c.x, c.ty - c.y) > 6) c.moved = true;
  });
  const releaseMouse = () => {
    const c = cardPhys[i]; c.held = false; b.classList.remove('dragging');
  };
  b.addEventListener('pointerup', releaseMouse);
  b.addEventListener('pointercancel', releaseMouse);
  $('card-ring').appendChild(b);
  return b;
});
/* Card physics (Hand-Space pattern): pinch-grab a card, carry it through
   the air, release — it flies with inertia, bounces off screen edges and
   settles where dropped. Spring-follow while held = smooth, no jitter. */
const cardPhys = APPS.map(() => ({ x:0, y:0, vx:0, vy:0, tx:0, ty:0,
  held:false, moved:false, grabDX:0, grabDY:0 }));
/* Expanded mode: cards live INSIDE the globe — 3x3 orbit grid around centre. */
const expandPos = i => {
  const m = Math.min(innerWidth, innerHeight);
  return { x: innerWidth / 2 + (i % 3 - 1) * m * 0.255,
           y: innerHeight * 0.47 + (Math.floor(i / 3) - 1) * m * 0.235 };
};
const cardHome = i => expandMode ? expandPos(i)
  : { x: APPS[i].x / 100 * innerWidth, y: APPS[i].y / 100 * innerHeight };
function layoutCards() {
  cardEls.forEach((el, i) => {
    const home = cardHome(i);
    el.style.left = home.x / innerWidth * 100 + '%';
    el.style.top = home.y / innerHeight * 100 + '%';
    const c = cardPhys[i];
    c.x = c.y = c.vx = c.vy = c.tx = c.ty = 0; c.held = false;
    el.classList.remove('dragging');
  });
  dragCard = -1;
}
let dragCard = -1, dragStartAt = 0, dragMovedPx = 0;
function stepCards(dt) {
  cardPhys.forEach((c, i) => {
    if (c.held) {
      const px = c.x, py = c.y, k = Math.min(1, dt * 18);
      c.x += (c.tx - c.x) * k; c.y += (c.ty - c.y) * k;
      if (dt > 0) { c.vx = (c.x - px) / dt; c.vy = (c.y - py) / dt; }
    } else if (Math.abs(c.vx) > 4 || Math.abs(c.vy) > 4) {
      c.x += c.vx * dt; c.y += c.vy * dt;
      const fr = Math.pow(0.12, dt);            // air friction
      c.vx *= fr; c.vy *= fr;
      const home = cardHome(i), m = 90;
      if (home.x + c.x < m) { c.x = m - home.x; c.vx = Math.abs(c.vx) * 0.55; }
      if (home.x + c.x > innerWidth - m) { c.x = innerWidth - m - home.x; c.vx = -Math.abs(c.vx) * 0.55; }
      if (home.y + c.y < 110) { c.y = 110 - home.y; c.vy = Math.abs(c.vy) * 0.55; }
      if (home.y + c.y > innerHeight - 150) { c.y = innerHeight - 150 - home.y; c.vy = -Math.abs(c.vy) * 0.55; }
    }
    /* Write only on real movement: 9 cards x 2 var writes every frame
       forced style recalc across the ring even when nothing moved. */
    const dx = c.x.toFixed(1), dy = c.y.toFixed(1);
    if (c._dx !== dx) { c._dx = dx; cardEls[i].style.setProperty('--dx', dx + 'px'); }
    if (c._dy !== dy) { c._dy = dy; cardEls[i].style.setProperty('--dy', dy + 'px'); }
    const z = c.held ? 9 : '';
    if (c._z !== z) { c._z = z; cardEls[i].style.zIndex = z; }
  });
}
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
let cleanMode = false, cleanBoost = 1, weatherOpen = false, modelEnter = 1,
    formTarget = 1, dissolving = false;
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
/* EXPAND MODE (sir's rules): both hands apart expands, together shrinks,
   cumulative across passes. Past the threshold everything else sweeps
   away, cards come INSIDE the globe, and it STAYS expanded when the
   hands leave. Shrinking below the threshold, voice "shrink/back",
   swipe, or Esc exits and restores the HUD. */
function enterExpand(announce = false, snap = true) {
  if (expandMode) return;
  expandMode = true;
  if (expandedCard !== null) closeCard();
  if (weatherOpen) closeWeather();
  exitClean();
  document.body.classList.add('model-expanded');
  $('expand-hint').hidden = false;
  // Voice/wheel entry snaps large; gesture entry keeps the size the
  // ratchet has reached so far and keeps growing from there.
  if (snap) view.targetScale = Math.max(view.targetScale, 2.05);
  expandGesture.syncScale(view.targetScale);
  layoutCards();
  if (announce) voice.speak('Expanded, sir. Your apps are inside the hologram.');
}
function exitExpand(announce = false, preserveScale = false) {
  if (!expandMode) return;
  expandMode = false;
  document.body.classList.remove('model-expanded', 'expand-tracking');
  $('expand-hint').hidden = true;
  // Gesture/wheel shrink-out keeps the size reached (no snap); explicit
  // voice/swipe/Esc exit returns to normal size.
  if (!preserveScale) view.targetScale = 1;
  expandGesture.reset(view.targetScale);
  modeLock.release('expand');
  layoutCards();
  if (MODELS[currentIndex].id === 'human') enterClean();
  if (announce) voice.speak('Back to normal, sir.');
}
/* SUIT-UP state (sequence math in suit-up.js). Declared before
   selectModel so switching models always cancels a running sequence. */
const suitUp = { active: false, elapsed: 0, spoken: false, freeze: null };
function selectModel(i, announce = false) {
  suitUp.active = false; suitUp.freeze = null;
  const next = (i + MODELS.length) % MODELS.length;
  /* Leaving human: particles dissolve first (~0.9s), then the next
     hologram sweeps in. Entering human forms from scattered particles. */
  if (current && MODELS[currentIndex].id === 'human' &&
      MODELS[next].id !== 'human' && !dissolving) {
    dissolving = true; formTarget = 0;
    if (weatherOpen) closeWeather();
    setTimeout(() => { dissolving = false; formTarget = 1; selectModel(next, announce); }, 920);
    return;
  }
  if (expandMode) exitExpand();
  currentIndex = next;
  formTarget = 1;
  if (MODELS[currentIndex].id === 'human') enterClean(); else exitClean();
  if (current) { scene.remove(current.group); dispose(current.group); }
  current = MODELS[currentIndex].build();
  modelEnter = 0;                       // cinematic sweep-in transition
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
/* Proper app opening — ANOTHER tab, Jarvis page stays open (sir's rule).
   No primed app window (sir removed it): apps open directly via
   window.open into their own new tab. Gesture/voice opens rely on
   popups being allowed for this site once; if Chrome blocks, Jarvis
   says so honestly with allow-popups guidance + pulsing OPEN.
   NEVER same-tab navigation. */
const appWindow = new AppWindowManager();
let openingApp = false, popupGuidanceShown = false;
function showPopupGuidance() {
  if (popupGuidanceShown) return;
  popupGuidanceShown = true;
  banner('Sir, one-time setup so every app opens: click the popup-blocked ' +
    'icon at the right end of Chrome’s address bar, choose “Always allow ' +
    'popups and redirects from hologram-gesture-jarvis.vercel.app”, then ' +
    'Done. After that Mail, WhatsApp, YouTube — all open in their own ' +
    'tabs, Jarvis stays here.',
    'GOT IT', () => {}, true);
}
function openApp(label, url) {
  if (openingApp) return true;
  openingApp = true;
  const app = APPS.find(a => a.url === url);
  const veil = document.createElement('div');
  veil.id = 'app-transition';
  veil.style.setProperty('--accent', app?.accent || '#ff8a3c');
  veil.innerHTML = `<div class="at-icon">${app?.icon || '◎'}</div>
    <div class="at-name">${label.toUpperCase()}</div>
    <div class="at-sub">OPENING IN APP TAB · JARVIS STAYS HERE</div>
    <div class="at-bar"><span></span></div>`;
  document.body.appendChild(veil);
  requestAnimationFrame(() => veil.classList.add('in'));
  setTimeout(() => {
    const result = appWindow.open(url, app?.id || label);
    veil.classList.remove('in');
    setTimeout(() => veil.remove(), 420);
    openingApp = false;
    if (result.ok) {
      voice.speak(`Opening ${label} in a new tab, sir. Jarvis stays here.`);
    } else {
      // Honest failure, never silent: card + pulsing OPEN (real click works).
      const i = APPS.findIndex(a => a.url === url);
      if (i >= 0) { expandCard(i); $('btn-open-app').classList.add('attention'); }
      voice.speak(`Sir, Chrome blocked the ${label} tab. Allow popups for ` +
        `this site once, then tap Open ${label}.`);
      showPopupGuidance();
    }
  }, 560);
  return true;
}
function openCardAndApp(i) {
  focusCard(i);
  openApp(APPS[i].name, APPS[i].url);              // new app tab, Jarvis stays
}

/* ---------- weather, presented from the avatar's hand ---------- */
const WX_CODES = { 0:['☀','Clear sky'],1:['◐','Mostly clear'],2:['⛅','Partly cloudy'],
  3:['☁','Overcast'],45:['≋','Fog'],48:['≋','Fog'],51:['☂','Light drizzle'],
  53:['☂','Drizzle'],55:['☂','Drizzle'],56:['☂','Freezing drizzle'],57:['☂','Freezing drizzle'],
  61:['☂','Light rain'],63:['☂','Rain'],65:['☂','Heavy rain'],66:['☂','Freezing rain'],
  67:['☂','Freezing rain'],71:['❄','Light snow'],73:['❄','Snow'],75:['❄','Heavy snow'],
  77:['❄','Snow grains'],80:['☂','Light showers'],81:['☂','Showers'],82:['☂','Violent showers'],
  85:['❄','Snow showers'],86:['❄','Snow showers'],95:['⚡','Thunderstorm'],
  96:['⚡','Thunderstorm with hail'],99:['⚡','Thunderstorm with hail'] };
const wxInfo = code => WX_CODES[code] || ['◐', 'Unknown conditions'];

function closeWeather(announce = false) {
  if (!weatherOpen) return;
  weatherOpen = false;
  const card = $('weather-card');
  card.classList.add('closing');
  setTimeout(() => { card.hidden = true; card.classList.remove('closing'); }, 440);
  if (announce) voice.speak('Weather dismissed, sir.');
}
$('weather-close').addEventListener('click', () => closeWeather());

async function showWeather() {
  if (expandMode) exitExpand();
  // The human presents it: switch to Human (clean stage) from anywhere.
  const humanIdx = MODELS.findIndex(m => m.id === 'human');
  if (currentIndex !== humanIdx) selectModel(humanIdx);
  else enterClean();
  if (expandedCard !== null) closeCard();
  weatherOpen = true;
  const card = $('weather-card');
  card.hidden = false; card.classList.remove('closing');
  card.style.animation = 'none'; void card.offsetWidth; card.style.animation = '';
  $('weather-city').textContent = 'WEATHER';
  $('weather-cond').textContent = 'Fetching live weather…';
  $('weather-note').textContent = 'Live · Open-Meteo';
  voice.speak('Of course, sir. One moment.');

  let lat = 28.6139, lon = 77.2090, place = 'New Delhi',
      note = 'Live · Open-Meteo · New Delhi (default — location not shared)';
  try {
    const pos = await new Promise((res, rej) =>
      navigator.geolocation?.getCurrentPosition(res, rej,
        { timeout: 4000, maximumAge: 600000 }) ?? rej(new Error('no geo')));
    lat = pos.coords.latitude; lon = pos.coords.longitude;
    place = 'Your location'; note = 'Live · Open-Meteo · your location';
    try {
      const r = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=en`);
      const j = await r.json();
      if (j.city || j.locality) place = j.city || j.locality;
    } catch { /* keep "Your location" */ }
  } catch { /* honest fallback above */ }

  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
      '&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m' +
      '&hourly=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min' +
      '&timezone=auto&forecast_days=2';
    const r = await fetch(url);
    if (!r.ok) throw new Error(`weather ${r.status}`);
    const d = await r.json(), c = d.current;
    const [icon, cond] = wxInfo(c.weather_code);
    $('weather-city').textContent = place.toUpperCase();
    $('weather-icon').textContent = icon;
    $('weather-temp').textContent = `${Math.round(c.temperature_2m)}°`;
    $('weather-cond').textContent = cond;
    $('weather-feels').textContent = `${Math.round(c.apparent_temperature)}°`;
    $('weather-hilo').textContent =
      `${Math.round(d.daily.temperature_2m_max[0])}° / ${Math.round(d.daily.temperature_2m_min[0])}°`;
    $('weather-humidity').textContent = `${Math.round(c.relative_humidity_2m)}%`;
    $('weather-wind').textContent = `${Math.round(c.wind_speed_10m)}`;
    const nowH = new Date(c.time).getHours();
    $('weather-hourly').innerHTML = [1, 2, 3, 4, 5, 6].map(k => {
      const idx = nowH + k;
      return `<div><span>${String(idx % 24).padStart(2, '0')}:00</span>` +
        `<b>${Math.round(d.hourly.temperature_2m[idx])}°</b></div>`;
    }).join('');
    $('weather-note').textContent = note;
    if (weatherOpen) voice.speak(
      `In ${place}, sir, it is ${Math.round(c.temperature_2m)} degrees with ${cond.toLowerCase()}. ` +
      `Feels like ${Math.round(c.apparent_temperature)}, humidity ${Math.round(c.relative_humidity_2m)} percent.`);
  } catch {
    $('weather-cond').textContent = 'Could not reach the weather service';
    $('weather-note').textContent = 'Check the connection, then say “show me the weather” again.';
    if (weatherOpen) voice.speak('I could not reach the weather service, sir. Please check the connection.');
  }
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
  onWake: ({ ack }) => {
    lastInteractionAt = Date.now();
    document.body.classList.add('voice-awake');
    if (ack) { const line = ACK_LINES[ackIndex++ % ACK_LINES.length];
      $('transcript').textContent = line;
      voice.speak(line, { force: true }); }
  },
  onPhase: phase => {
    document.body.dataset.voicePhase = phase;
    const chip = $('listening-chip');
    chip.textContent = { awake:'◉ LISTENING — GO AHEAD', thinking:'◎ THINKING',
      speaking:'◉ JARVIS', listening:'● LISTENING' }[phase] || '● LISTENING';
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

/* LISTEN → ANALYZE → ACT: intent.js decides what sir clearly meant.
   Ambiguous hearing asks sir first; fragments/background do nothing.
   The human avatar appears ONLY on an explicit "switch to human". */
let pendingIntent = null, pendingAt = 0;
const ACK_LINES = ["Yes sir, I'm listening. Go ahead.",
  'At your service, sir. Go ahead.', "Yes sir? I'm all ears.",
  'Listening, sir. What do you need?'];
let ackIndex = 0;
const chatHistory = [];
const recentReplies = [];
let lastInteractionAt = 0;  // active-conversation window for follow-ups
function showIntentChip(intent) {
  const chip = $('intent-chip'); if (!chip) return;
  const label = intent.confirmLabel ||
    (intent.kind === 'open-app' ? `open ${APPS[intent.target]?.name}` :
     intent.kind === 'model' ? `show ${MODELS[intent.target]?.name}` :
     intent.kind.replace(/-/g, ' '));
  chip.textContent = '→ ' + String(label).toUpperCase();
  chip.hidden = false;
  clearTimeout(showIntentChip._t);
  showIntentChip._t = setTimeout(() => { chip.hidden = true; }, 4200);
}
function executeIntent(intent, raw) {
  if (!['converse','converse-maybe','ignore'].includes(intent.kind))
    showIntentChip(intent);
  switch (intent.kind) {
    case 'back':
      if (statusVisible) return hideStatus(true);
      if (notesVisible) return hideNotes(true);
      if (expandMode) return exitExpand(true);
      if (cleanMode) return exitClean(true);
      if (expandedCard !== null) return closeCard(true);
      if (music.visible) return hideMusic(true);
      return;
    case 'expand': return enterExpand(true);
    case 'close-weather': return closeWeather(true);
    case 'weather': return showWeather();
    case 'close':
      if (statusVisible) return hideStatus(true);
      if (notesVisible) return hideNotes(true);
      if (weatherOpen) return closeWeather(true);
      if (expandedCard !== null) return closeCard(true);
      if (music.visible) return hideMusic(true);
      if (cleanMode) return exitClean(true);
      return;
    case 'open-expanded':
      if (expandedCard !== null)
        return openApp(APPS[expandedCard].name, APPS[expandedCard].url);
      return;
    case 'open-app': exitClean(); return openCardAndApp(intent.target);
    case 'model': return selectModel(intent.target, true);
    case 'next': return selectModel(currentIndex + 1, true);
    case 'previous': return selectModel(currentIndex - 1, true);
    case 'explode': return toggleExplode(true);
    case 'suit-up': return startSuitUp();
    case 'explode-suit': return explodeSuit();
    case 'assemble-suit': return assembleSuit();
    case 'music-play': return playMusic();
    case 'music-pause': return pauseMusic();
    case 'music-show': showMusic(); return voice.speak(
      `Your ${MUSIC_PLAYLIST.name} playlist, sir. Say play music.`);
    case 'music-hide': return hideMusic(true);
    case 'music-next': return nextSong();
    case 'timer-set': return startTimer(intent.seconds, intent.label);
    case 'timer-cancel': return cancelTimer(true);
    case 'timer-pause': return toggleTimerPause(true);
    case 'timer-ask': return voice.speak(
      'For how long, sir? Say, set timer five minutes.');
    case 'note-add': return addVoiceNote(intent.text);
    case 'notes-show': return showNotes(true);
    case 'notes-hide': return hideNotes(true);
    case 'notes-clear': return clearNotes(true);
    case 'status-show': return showStatus(true);
    case 'status-hide': return hideStatus(true);
    case 'fullscreen': return toggleFullscreen();
    case 'reset': return resetView(true);
    case 'time': return voice.speak(`It is ${new Date().toLocaleTimeString('en-IN',
      { hour: 'numeric', minute: '2-digit', hour12: true })}, sir.`);
    case 'date': return voice.speak(`Today is ${new Date().toLocaleDateString('en-IN',
      { weekday: 'long', day: 'numeric', month: 'long' })}, sir.`);
    case 'stop-listening': return voice.stop();
    case 'wake':
      lastInteractionAt = Date.now();
      if (Date.now() - voice.wakeAckedAt > 3000)
        voice.speak(ACK_LINES[ackIndex++ % ACK_LINES.length], { force: true });
      return;
    case 'greet': return voice.speak('At your command, sir.');
    case 'help': return $('help').showModal();
    case 'converse': return talkToJarvis(raw);
    case 'converse-maybe':
      // Unaddressed speech is room background UNLESS sir is already in
      // conversation with Jarvis (follow-up window) or in clean human
      // mode. No random reactions to the room/TV/other people.
      if (cleanMode || voice.awake || Date.now() - lastInteractionAt < 120000)
        return talkToJarvis(raw);
      return;
    default: return;   // ignore: fragments and noise never act
  }
}
async function handleCommand(raw, meta = {}) {
  let intent = analyzeIntent(raw,
    { apps: APPS, models: MODELS, confidence: meta.confidence ?? 1 });
  /* Free-form layer: no clear local action but sir clearly asked for
     something (addressed / directed question / active conversation)
     → AI maps his natural words to an allowed action. Local semantic
     matching above stays instant for clear commands. */
  const inConversation = cleanMode || voice.awake || Date.now() - lastInteractionAt < 120000;
  if ((intent.kind === 'converse' ||
       (intent.kind === 'converse-maybe' && inConversation)) &&
      String(raw).trim().split(/\s+/).length >= 3) {
    $('transcript').textContent = `“${raw}”`;
    voice.onPhase?.('thinking');
    const ai = await extractIntent(raw,
      { apps: APPS, models: MODELS, history: chatHistory });
    if (ai && ai.kind !== 'converse') {
      intent = ai;
    } else if (!ai) { // API slow/down: answer NOW locally, never double-wait
      lastInteractionAt = Date.now();
      const reply = localReply(raw);
      chatHistory.push(`Sir: ${raw}`, `Jarvis: ${reply}`);
      $('transcript').textContent = reply;
      return voice.speak(reply);
    } else if (ai?.reply) {
      lastInteractionAt = Date.now();
      chatHistory.push(`Sir: ${raw}`, `Jarvis: ${ai.reply}`);
      if (chatHistory.length > 12) chatHistory.splice(0, chatHistory.length - 12);
      recentReplies.push(ai.reply);
      if (recentReplies.length > 4) recentReplies.shift();
      $('transcript').textContent = ai.reply;
      return voice.speak(ai.reply);
    }
  }
  if (intent.kind === 'confirm-yes' && pendingIntent &&
      Date.now() - pendingAt < 15000) {
    const go = pendingIntent; pendingIntent = null;
    return executeIntent(go, raw);
  }
  if (intent.kind === 'confirm-no') {
    pendingIntent = null;
    return voice.speak('Understood, sir. Nothing done.');
  }
  if (intent.kind === 'ambiguous') {
    if (intent.pending && intent.confirmLabel) {
      pendingIntent = intent.pending; pendingAt = Date.now();
      $('transcript').textContent =
        `Heard: “${raw}” — say YES to ${intent.confirmLabel}, or NO.`;
      return voice.speak(
        `Sir, I heard "${raw}". Did you mean ${intent.confirmLabel}? Say yes or no.`);
    }
    return voice.speak('Sir, I did not catch that clearly. Please say it again.');
  }
  pendingIntent = null;
  if (intent.kind !== 'ignore') lastInteractionAt = Date.now();
  executeIntent(intent, raw);
}

let thinking = false, queuedTalk = null;
async function talkToJarvis(text) {
  if (thinking) { queuedTalk = text; return; } // never drop sir's words
  thinking = true;
  voice.onPhase?.('thinking');
  $('transcript').textContent = 'Jarvis is thinking…';
  try {
    const reply = await converse(text, chatHistory, recentReplies);
    chatHistory.push(`Sir: ${text}`, `Jarvis: ${reply}`);
    if (chatHistory.length > 12) chatHistory.splice(0, chatHistory.length - 12);
    recentReplies.push(reply);
    if (recentReplies.length > 4) recentReplies.shift();
    lastInteractionAt = Date.now();
    $('transcript').textContent = reply;
    voice.speak(reply);
  } finally { thinking = false;
    if (queuedTalk) { const q = queuedTalk; queuedTalk = null; talkToJarvis(q); } }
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
let lastHandSeenAt = 0, lastHoverCardEl = null; const nowMs = () => performance.now();
let pinchDown = false, lastPinchAt = 0, dwellEl = null, dwellSince = 0,
    hoverCandidate = -1, hoverSince = 0, prevCursorPx = null, rotVel = { x: 0, y: 0 },
    zoomDistSmooth = null,
    prevTwoHand = null, compressing = false,
    fistSince = 0, fistArmedAt = 0, lastFistTriggerAt = 0, expandSuppressUntil = 0,
    openConfirmSince = 0, pinchBtn = null, pinchBtnSince = 0,
    grabbingModel = false, grabT = 0;
const swipeDetector = new SwipeDetector();   // any-shape swipe + return guard

const modeLock = new ModeLock();   // ONE tracking at a time (sir's rule)
const gestures = new GestureEngine($('camera'), $('landmarks'), {
  onHands: (hands, stats) => {
    if (!hands.length) {
      // Hold last cursor ~300ms through dropped frames (no flicker);
      // actions below still stop immediately.
      if (!lastHandSeenAt || nowMs() - lastHandSeenAt > 300) cursorEl.hidden = true;
      document.querySelectorAll('.trail-dot').forEach(d => d.hidden = true);
      const chip0 = $('gesture-chip');
      chip0.hidden = !expandMode;
      chip0.textContent = 'EXPANDED';
      $('sys-gesture').textContent = expandMode ? 'EXPANDED (LATCHED)' : 'NO HAND';
      $('camera-caption').textContent = 'HAND TRACKING · NO HAND SEEN';
      prevTwoHand = null; prevCursorPx = null; zoomDistSmooth = null;
      swipeDetector.reset();
      // Hand removal holds the size exactly: pass ends, nothing resets.
      if (expandGesture.state !== 'idle') {
        expandGesture.update({ twoHands: false, now: performance.now(),
          scale: view.targetScale });
        expandSuppressUntil = performance.now() + 900;
      }
      document.body.classList.remove('expand-tracking');
      hoverCandidate = -1;
      cardEls.forEach(el => { el.classList.remove('hover'); el.style.setProperty('--dwell', 0); });
      fistSince = 0; modeLock.mode = null;
      if (dragCard >= 0) { cardPhys[dragCard].held = false;
        cardEls[dragCard].classList.remove('dragging'); dragCard = -1; }
      return;
    }
    const h = hands[0]; lastHandSeenAt = performance.now();
    cursor.tx = h.cursor.x * innerWidth;
    cursor.ty = h.cursor.y * innerHeight;
    cursorEl.hidden = false;
    trail.forEach(d => d.el.hidden = false);
    compressing = false;   // fist = freeze, nothing moves (sir's rule)
    const now = performance.now();
    /* SIR'S TWO-HAND SIZING: both hands visible + apart = expand,
       together = shrink. No fist, no finger pose. Candidate movement
       must confirm before tracking locks; size reached holds between
       passes, so the next apart pass grows further from there. */
    const twoHands = hands.length > 1;
    const palmDist = twoHands
      ? Math.hypot(hands[0].palm.x - hands[1].palm.x,
                   hands[0].palm.y - hands[1].palm.y) : null;
    if (twoHands) { fistArmedAt = 0; fistSince = 0; }  // never an app-open arm
    /* Candidate must reset the moment fewer than two hands are seen
       (or another mode owns tracking): a stale candidate anchor from
       before the hands left the camera made their return — closer
       together — read as a deliberate shrink (sir's bug). */
    if (!twoHands && expandGesture.state !== 'idle' && !expandGesture.active)
      expandGesture.update({ twoHands: false, now, scale: view.targetScale });
    if ((twoHands || expandGesture.active) &&
        (!modeLock.mode || modeLock.mode === 'expand' ||
         modeLock.mode === 'fist')) {
      const r = expandGesture.update({ twoHands, dist: palmDist,
        scale: view.targetScale, now });
      if (r.event === 'tracking-start') modeLock.acquire('expand');
      if (expandGesture.active) {
        view.targetScale = r.scale;
        if (!expandMode && view.targetScale >= 1.55) enterExpand(true, false);
        else if (expandMode && view.targetScale <= 1.28) {
          exitExpand(true, true);   // shrunk out: HUD back, size kept
          expandSuppressUntil = now + 900;
        }
      }
      if (r.event === 'pass-end') {
        modeLock.release('expand');
        expandSuppressUntil = now + 900;  // hands settling != app/swipe
      }
    }
    const expandActive = expandGesture.active;
    document.body.classList.toggle('expand-tracking', expandActive);
    if (expandMode) $('expand-hint').textContent =
      expandActive
        ? (expandGesture.direction < 0
          ? 'SHRINKING - BRING HANDS TOGETHER TO SHRINK - APART TO EXPAND AGAIN'
          : 'EXPANDING - PULL HANDS APART TO GROW - TOGETHER TO SHRINK - SIZE STAYS WHEN YOU STOP')
        : 'EXPANDED - APPS INSIDE THE HOLOGRAM - PINCH A CARD TO OPEN IT - BOTH HANDS APART TO EXPAND MORE, TOGETHER TO SHRINK';

    /* Fist (freeze) → open hand: the PROPER APP opens directly (sir's
       rule) — no popup card first, proper app opens with smooth transition.
       Suppressed during/after an expand pass so opening both hands
       never launches an app by accident. */
    if (h.fist && !twoHands && !expandActive && modeLock.acquire('fist')) {
      if (!fistSince) fistSince = now;
      if (now - fistSince >= 450 && !fistArmedAt) fistArmedAt = now;
      openConfirmSince = 0;
    } else if (!cleanMode && h.openHand && fistArmedAt && !twoHands && !expandActive &&
               now > expandSuppressUntil &&
               now - fistArmedAt < 3000 && now - lastFistTriggerAt > 1500) {
      // Open hand must be HELD briefly — a passing open hand never fires.
      if (!openConfirmSince) openConfirmSince = now;
      else if (now - openConfirmSince >= 150) {
        lastFistTriggerAt = now; fistArmedAt = 0; fistSince = 0;
        openConfirmSince = 0; modeLock.release('fist');
        if (expandedCard !== null) closeCard(true);
        else openApp(APPS[focusedCard].name, APPS[focusedCard].url);
      }
    } else if (!h.fist && fistArmedAt && now - fistArmedAt >= 3000) {
      fistArmedAt = 0; fistSince = 0; modeLock.release('fist'); // stale arm
    } else if (!h.fist && !fistArmedAt) { fistSince = 0; modeLock.release('fist'); }

    const chip = $('gesture-chip');
    chip.hidden = false;

    /* Fingertip hover focuses a card — sticky: a new card must be hovered
       deliberately (~220ms) before focus switches, so it never flickers
       between neighbouring cards. Dwell bar on the card shows progress. */
    /* ONE hit-test per hand result, reused below. elementFromPoint
       forces layout; it was running 3x per result (hover/pinch/button). */
    const hitEl = document.elementFromPoint(cursor.tx, cursor.ty);
    const hoverCard = cleanMode || twoHands || h.frozen || !modeLock.allows('hover-focus') ? null   // fist forming: focus frozen too
      : hitEl?.closest('.app-card');
    if (hoverCard !== lastHoverCardEl) {
      lastHoverCardEl?.classList.remove('hover');
      lastHoverCardEl?.style.setProperty('--dwell', 0);
      hoverCard?.classList.add('hover');
      lastHoverCardEl = hoverCard;
    }
    if (hoverCard && expandedCard === null && !h.fist) {
      const idx = +hoverCard.dataset.index;
      if (idx === focusedCard) {
        hoverCandidate = -1;
        hoverCard.style.setProperty('--dwell', 1);
      } else {
        if (hoverCandidate !== idx) { hoverCandidate = idx; hoverSince = now; }
        const p = Math.min(1, (now - hoverSince) / 320);
        hoverCard.style.setProperty('--dwell', p);
        if (p >= 1) { focusCard(idx); hoverCandidate = -1; }
      }
    } else hoverCandidate = -1;

    const focusedName = APPS[focusedCard].name;
    const gestureLabel =
      expandActive ? `${expandGesture.direction < 0 ? 'SHRINKING' : 'EXPANDING'} ${Math.round(view.targetScale * 100)}%`
      : twoHands ? 'BOTH HANDS · APART / TOGETHER'
      : h.fist && fistArmedAt ? `FIST · OPEN HAND = OPEN ${focusedName.toUpperCase()}`
      : openConfirmSince ? `OPENING ${focusedName.toUpperCase()}…`
      : h.fist ? 'FIST · FROZEN'
      : dragCard >= 0 ? `CARRYING ${APPS[dragCard].name.toUpperCase()}`
      : h.pointing ? 'POINT'
      : h.pinch ? 'PINCH · ROTATE'
      : h.openHand ? 'SWIPE · ANY SHAPE'
      : hoverCard ? `POINT · ${APPS[+hoverCard.dataset.index].name.toUpperCase()}`
      : 'POINT';
    if (chip.textContent !== gestureLabel) {
      chip.textContent = gestureLabel;
      $('sys-gesture').textContent = gestureLabel;
    }
    const caption = `HAND TRACKING · ${h.gesture === 'openHand' ? 'OPEN HAND' : h.gesture.toUpperCase()}` +
      (stats?.fps ? ` · ${Math.round(stats.fps)} FPS` : '');
    if ($('camera-caption').textContent !== caption)
      $('camera-caption').textContent = caption;

    /* Pinch-grab-carry (proven Jarvis pattern): pinch ON a card grabs it,
       hand carries it through the air, release drops/throws it with
       inertia. Quick pinch (short, still) expands the card. Pinch on
       other buttons clicks; pinch on empty space grabs the hologram. */
    if (cleanMode && h.pinch && !pinchDown && !twoHands) modeLock.acquire('pinch-model');
    if (!cleanMode && h.pinch && !pinchDown && !twoHands && now - lastPinchAt > 250 && modeLock.allows('pinch-grab')) {
      lastPinchAt = now;
      const el = hitEl?.closest('button');
      if (el?.classList.contains('app-card') && expandedCard === null) {
        dragCard = +el.dataset.index; dragStartAt = now; dragMovedPx = 0;
        const c = cardPhys[dragCard], r = el.getBoundingClientRect();
        c.held = true; c.vx = c.vy = 0;
        c.grabDX = cursor.tx - (r.left + r.width / 2);
        c.grabDY = cursor.ty - (r.top + r.height / 2);
        c.tx = c.x; c.ty = c.y;
        focusCard(dragCard); el.classList.add('dragging');
        modeLock.acquire('pinch-carry');   // ONLY this card tracks now
      } else if (el && !el.classList.contains('app-card')) {
        pinchBtn = el; pinchBtnSince = now;   // must hold pinch to confirm
        modeLock.acquire('pinch-model');
      } else modeLock.acquire('pinch-model');  // pinch on hologram/empty
    }
    if (dragCard >= 0) {
      const c = cardPhys[dragCard], home = cardHome(dragCard);
      if (h.pinch) {
        const nx = cursor.tx - c.grabDX - home.x, ny = cursor.ty - c.grabDY - home.y;
        dragMovedPx = Math.max(dragMovedPx, Math.hypot(nx - c.tx, ny - c.ty));
        c.tx = nx; c.ty = ny;
      } else {
        c.held = false; cardEls[dragCard].classList.remove('dragging');
        if (now - dragStartAt >= 150 && now - dragStartAt < 450 && dragMovedPx < 14)
          expandMode ? openApp(APPS[dragCard].name, APPS[dragCard].url)
                     : expandCard(dragCard, true);
        dragCard = -1; lastPinchAt = now; modeLock.release('pinch-carry');
      }
    }
    // pinch-drag rotates: smoothed velocity of the filtered cursor, with a
    // deadzone so a still pinch holds the hologram perfectly steady.
    if (h.pinch && pinchDown && modeLock.allows('rotate-model') && hands.length === 1 && prevCursorPx) {
      const dx = cursor.tx - prevCursorPx.x, dy = cursor.ty - prevCursorPx.y;
      rotVel.x += ((Math.abs(dx) < 0.7 ? 0 : dx) - rotVel.x) * 0.45;
      rotVel.y += ((Math.abs(dy) < 0.7 ? 0 : dy) - rotVel.y) * 0.45;
      view.rotY += rotVel.x * 0.0038;
      view.rotX = THREE.MathUtils.clamp(view.rotX + rotVel.y * 0.003, -0.9, 0.9);
    } else rotVel.x = rotVel.y = 0;
    if (pinchBtn) {
      if (!h.pinch) pinchBtn = null;
      else if (now - pinchBtnSince >= 220) { pinchBtn.click(); pinchBtn = null; }
    }
    prevCursorPx = { x: cursor.tx, y: cursor.ty };
    if (!h.pinch) modeLock.release('pinch-model');
    pinchDown = h.pinch;

    /* No dwell-click: a resting fingertip never clicks anything (that is
       how the HUMAN tab used to trigger by itself). Pinch confirms. */
    const hover = cleanMode ? null : hitEl?.closest('button');
    cursorEl.style.setProperty('--dwell', 0);

    /* Pinch grabs the central hologram itself: particles open/expand while
       held, pinch-drag rotates, release lets it settle back. */
    grabbingModel = (h.pinch && modeLock.mode === 'pinch-model' && expandedCard === null && !hover)
      || expandActive;
    cursorEl.classList.toggle('grabbing', grabbingModel);

    /* ANY-SHAPE swipe in the air switches hologram models (all six,
       including Human — swiping in goes clean, swiping away restores HUD).
       Sir: haath kisi bhi shape mein swipe ho toh swipe hona chahiye —
       open, half, fist, pointing, back of hand. Pose no longer gates;
       raw palm-centroid velocity + travel + direction decide, with a
       return-stroke guard so bringing the hand back never flips the
       model back. Conflict rule: expanded card / weather open → swipe
       closes that instead. Exclusive tracking preserved: pinch (grab /
       carry / rotate), two-hand expand and any mode lock block swipe —
       the one exception is fist-freeze, where a FAST fist movement is
       a swipe (velocity decides) and cancels the fist arm, while a
       fist held still still freezes/arms exactly as before. */
    const swipeBlocked = hands.length !== 1 || expandActive || h.pinch ||
      dragCard >= 0 || now <= expandSuppressUntil ||
      (modeLock.mode !== null && modeLock.mode !== 'fist');
    const swipeDir = swipeDetector.push(h.palmRaw || h.palm, now,
      swipeBlocked, h.pointing);
    if (swipeDir !== 0) {
      fistArmedAt = 0; fistSince = 0; openConfirmSince = 0;
      modeLock.release('fist');
      if (expandMode) exitExpand(true);
      else if (weatherOpen) closeWeather(true);
      else if (expandedCard !== null) closeCard(true);
      else selectModel(currentIndex + swipeDir, true);
    }

    /* Expand/shrink sizing is owned by ExpandGesture above (both hands
       apart/together). No other two-hand zoom: one tracking only. */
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
function toggleExplode(announce = false, force = null) {
  if (!current?.explode) {
    if (announce) voice.speak('Exploded view is available on the iron suit, sir.');
    return;
  }
  exploded = force === null ? !exploded : force;
  $('btn-explode').classList.toggle('active', exploded);
  if (announce) voice.speak(exploded ? 'Exploding the suit, sir.' : 'Assembling, sir.');
}
/* SUIT UP (sir approved): armour flies in from the edges and assembles
   piece by piece onto the silhouette, reactor ignites, eyes light,
   HUD rings sweep in, Jarvis speaks ONCE at the end. Trigger: voice
   "suit up", SUIT UP button click, or pinch-hold on that button. */
function startSuitUp() {
  if (expandMode) exitExpand();
  if (expandedCard !== null) closeCard();
  if (weatherOpen) closeWeather();
  const suitIdx = MODELS.findIndex(m => m.id === 'suit');
  if (currentIndex !== suitIdx) selectModel(suitIdx);
  if (MODELS[currentIndex].id !== 'suit') {
    // Leaving human dissolves first; run suit-up once the suit exists.
    setTimeout(startSuitUp, 1000);
    return;
  }
  exploded = false; explodeT = 0;
  $('btn-explode').classList.toggle('active', false);
  modelEnter = 1;                       // no sweep-in spin over the sequence
  view.rotY = Math.round(view.rotY / (Math.PI * 2)) * Math.PI * 2;
  view.rotX = 0.08; view.targetScale = 1;
  expandGesture.reset(1);
  suitUp.active = true; suitUp.elapsed = 0;
  suitUp.spoken = false; suitUp.freeze = null;
  $('btn-suit-up').classList.add('active');
}
function explodeSuit() {
  const suitIdx = MODELS.findIndex(m => m.id === 'suit');
  if (currentIndex !== suitIdx) {
    selectModel(suitIdx);
    if (MODELS[currentIndex].id !== 'suit') { setTimeout(explodeSuit, 1000); return; }
  }
  exitClean();
  toggleExplode(true, true);
}
function assembleSuit() {
  if (!current?.explode) { voice.speak('The suit is already assembled, sir.'); return; }
  toggleExplode(true, false);
}
/* MUSIC CONTROL — sir's "Aujla Song" playlist, Spotify Embed IFrame
   API (free). Play/pause/toggle + real playback state from the embed;
   NO next-track exists in that API, so next opens Spotify's own tab.
   Logged-out embeds serve 30s previews (stated on the card + guide). */
const music = { controller: null, loading: false, ready: false,
  visible: false, pendingPlay: false, verifyTimer: null,
  state: { ready: false, isPaused: true, isBuffering: false,
           position: 0, duration: 0, playingURI: '' } };
function renderMusicState() {
  const s = music.state;
  $('music-state').textContent = musicStateLabel(s);
  const playing = s.isPaused === false;
  $('music-toggle').textContent = playing ? '❚❚ PAUSE' : '▶ PLAY';
  $('btn-music').classList.toggle('active', music.visible || playing);
  const pct = s.duration > 0 ? Math.min(100, s.position / s.duration * 100) : 0;
  $('music-bar').style.width = pct.toFixed(1) + '%';
  const time = `${formatTrackTime(s.position)} / ${formatTrackTime(s.duration)}`;
  if ($('music-time').textContent !== time) $('music-time').textContent = time;
}
function ensureMusicPlayer() {
  if (music.controller || music.loading) return;
  music.loading = true;
  const slot = document.createElement('div');
  $('music-embed').replaceChildren(slot);
  window.onSpotifyIframeApiReady = api => {
    api.createController(slot,
      { uri: MUSIC_PLAYLIST.uri, width: '100%', height: 152 },
      controller => {
        music.controller = controller;
        controller.addListener('ready', () => {
          music.ready = true; music.state.ready = true;
          renderMusicState();
          if (music.pendingPlay) { music.pendingPlay = false; attemptMusicPlay(); }
        });
        controller.addListener('playback_update', e => {
          Object.assign(music.state, e.data || {});
          renderMusicState();
        });
      });
  };
  const script = document.createElement('script');
  script.src = SPOTIFY_API_SRC;
  script.async = true;
  script.onerror = () => {
    music.loading = false;
    $('music-state').textContent = 'PLAYER FAILED TO LOAD';
    $('music-note').textContent =
      'Sir, the Spotify player could not load. Check the connection, or ' +
      'say “next song” and I will open Spotify in its own tab.';
  };
  document.head.appendChild(script);
}
function showMusic() {
  music.visible = true;
  const card = $('music-card');
  card.hidden = false; card.classList.remove('closing');
  ensureMusicPlayer();
  renderMusicState();
}
function hideMusic(announce = false) {
  if (!music.visible) return;
  music.visible = false;
  const card = $('music-card');
  card.classList.add('closing');
  setTimeout(() => { if (!music.visible) card.hidden = true; }, 400);
  renderMusicState();
  if (announce) voice.speak('Music player hidden, sir. Playback continues.');
}
function attemptMusicPlay() {
  if (!music.controller || !music.ready) { music.pendingPlay = true; return; }
  try { music.controller.play(); } catch { /* verified below */ }
  clearTimeout(music.verifyTimer);
  /* Honest check: voice is not a user click, and Spotify may refuse
     autoplay. Only claim playing when the embed says so. */
  music.verifyTimer = setTimeout(() => {
    if (music.state.isPaused === false || music.state.isBuffering) {
      $('music-toggle').classList.remove('attention');
      voice.speak(`Playing your ${MUSIC_PLAYLIST.name} playlist, sir.`);
    } else {
      $('music-toggle').classList.add('attention');
      voice.speak('Sir, Spotify needs one tap to start. ' +
        'Pinch-hold the Play button, or click it.');
    }
  }, 1800);
}
function playMusic() {
  showMusic();
  $('music-toggle').classList.remove('attention');
  attemptMusicPlay();
}
function pauseMusic(announce = true) {
  clearTimeout(music.verifyTimer);
  if (music.controller && music.state.isPaused === false) {
    try { music.controller.pause(); } catch { /* state event confirms */ }
    if (announce) voice.speak('Music paused, sir.');
  } else if (announce) voice.speak('Nothing is playing, sir.');
}
function toggleMusic() {
  showMusic();
  if (!music.controller || !music.ready) { attemptMusicPlay(); return; }
  $('music-toggle').classList.remove('attention');
  if (music.state.isPaused === false) pauseMusic(false);
  else attemptMusicPlay();
}
function nextSong() {
  // No nextTrack in the Embed API — honest route: Spotify's own tab.
  $('transcript').textContent =
    'Next song: opening Spotify in its own tab (embed has no next control).';
  openApp('Spotify', MUSIC_PLAYLIST.url);
}

/* ---------- useful utilities: timer, notes, live status ---------- */
function updateUtilLayout() {
  document.body.classList.toggle('util-open',
    !$('timer-card').hidden || !$('notes-stack').hidden);
  document.body.classList.toggle('status-open', !$('status-card').hidden);
}
const timer = { active: false, paused: false, endsAt: 0, total: 0,
                remaining: 0, label: null, tick: null };
function renderTimer() {
  const left = timer.paused ? timer.remaining
    : Math.max(0, (timer.endsAt - Date.now()) / 1000);
  $('timer-time').textContent = formatCountdown(left);
  $('timer-label').textContent = timer.label
    ? timer.label.toUpperCase() : 'TIMER';
  const frac = timer.total ? Math.min(1, left / timer.total) : 0;
  const C = 2 * Math.PI * 52;
  const ring = $('timer-progress');
  ring.style.strokeDasharray = String(C);
  ring.style.strokeDashoffset = String(C * (1 - frac));
  $('timer-pause').textContent = timer.paused ? 'RESUME' : 'PAUSE';
  $('btn-timer').classList.toggle('active', timer.active);
}
function timerAlarm() {
  timer.active = false; clearInterval(timer.tick);
  $('timer-card').classList.add('ringing');
  $('timer-time').textContent = '0:00';
  try {  // gentle two-tone chime; voice line below is the real alarm
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [880, 1174].forEach((f, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = f; o.type = 'sine';
      g.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.35);
      g.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + i * 0.35 + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.35 + 0.32);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + i * 0.35); o.stop(ctx.currentTime + i * 0.35 + 0.35);
    });
  } catch { /* chime optional */ }
  voice.speak(timer.label
    ? `Sir, time is up. Reminder: ${timer.label}.`
    : 'Sir, your timer is done.');
  $('btn-timer').classList.remove('active');
}
function startTimer(seconds, label = null, announce = true) {
  clearInterval(timer.tick);
  timer.active = true; timer.paused = false;
  timer.total = seconds; timer.remaining = seconds;
  timer.endsAt = Date.now() + seconds * 1000;
  timer.label = label;
  const card = $('timer-card');
  card.hidden = false; card.classList.remove('ringing'); updateUtilLayout();
  renderTimer();
  timer.tick = setInterval(() => {
    if (timer.paused) return;
    if (Date.now() >= timer.endsAt) timerAlarm();
    else renderTimer();
  }, 200);
  if (announce) voice.speak(label
    ? `Reminder set, sir. In ${describeDuration(seconds)}: ${label}.`
    : `Timer set for ${describeDuration(seconds)}, sir.`);
}
function cancelTimer(announce = false) {
  if (!timer.active && $('timer-card').hidden) {
    if (announce) voice.speak('No timer is running, sir.');
    return;
  }
  timer.active = false; clearInterval(timer.tick);
  $('timer-card').hidden = true; updateUtilLayout();
  $('timer-card').classList.remove('ringing');
  $('btn-timer').classList.remove('active');
  if (announce) voice.speak('Timer cancelled, sir.');
}
function toggleTimerPause(announce = false) {
  if (!timer.active) { if (announce) voice.speak('No timer is running.'); return; }
  if (timer.paused) {
    timer.paused = false;
    timer.endsAt = Date.now() + timer.remaining * 1000;
    if (announce) voice.speak('Timer resumed.');
  } else {
    timer.paused = true;
    timer.remaining = Math.max(0, (timer.endsAt - Date.now()) / 1000);
    if (announce) voice.speak('Timer paused.');
  }
  renderTimer();
}
$('timer-pause').addEventListener('click', () => {
  if (!timer.active) return;
  if (timer.paused) {
    timer.paused = false;
    timer.endsAt = Date.now() + timer.remaining * 1000;
  } else {
    timer.paused = true;
    timer.remaining = Math.max(0, (timer.endsAt - Date.now()) / 1000);
  }
  renderTimer();
});
$('timer-cancel').addEventListener('click', () => cancelTimer());
$('btn-timer').addEventListener('click', () => {
  if ($('timer-card').hidden) startTimer(300, null, false);
  else cancelTimer();
});

let notes = loadNotes(localStorage);
let notesVisible = false;
function renderNotes() {
  const list = $('notes-list');
  list.innerHTML = '';
  if (!notes.length) {
    list.innerHTML = '<p class="note-empty">No notes yet, sir. ' +
      'Say “note this …” and I will keep it here.</p>';
    return;
  }
  notes.slice(0, 5).forEach(note => {
    const el = document.createElement('article');
    el.className = 'note-card';
    const when = new Date(note.at).toLocaleTimeString('en-IN',
      { hour: 'numeric', minute: '2-digit', hour12: true });
    el.innerHTML = '<p></p><div class="note-meta"><span></span>' +
      '<button type="button" aria-label="Remove note">✕</button></div>';
    el.querySelector('p').textContent = note.text;
    el.querySelector('.note-meta span').textContent = when;
    el.querySelector('button').addEventListener('click', () => {
      notes = saveNotes(localStorage, notes.filter(n => n.id !== note.id));
      renderNotes();
    });
    list.appendChild(el);
  });
  if (notes.length > 5) {
    const more = document.createElement('p');
    more.className = 'note-empty';
    more.textContent = `+ ${notes.length - 5} older note(s) saved`;
    list.appendChild(more);
  }
}
function showNotes(announce = false) {
  notesVisible = true;
  $('notes-stack').hidden = false; updateUtilLayout();
  $('btn-notes').classList.add('active');
  renderNotes();
  if (announce) voice.speak(notes.length
    ? `Your notes, sir. ${notes.length} saved. Latest: ${notes[0].text}`
    : 'No notes yet, sir. Say note this, and I will save it.');
}
function hideNotes(announce = false) {
  notesVisible = false;
  $('notes-stack').hidden = true; updateUtilLayout();
  $('btn-notes').classList.remove('active');
  if (announce) voice.speak('Notes hidden, sir. They stay saved.');
}
function addVoiceNote(text) {
  notes = saveNotes(localStorage, addNote(notes, text));
  showNotes();
  voice.speak('Noted, sir.');
}
function clearNotes(announce = false) {
  notes = saveNotes(localStorage, []);
  renderNotes();
  if (announce) voice.speak('All notes cleared, sir.');
}
$('notes-close').addEventListener('click', () => hideNotes());
$('notes-clear').addEventListener('click', () => clearNotes());
$('btn-notes').addEventListener('click', () =>
  notesVisible ? hideNotes() : showNotes());

let statusVisible = false, statusTimer = null, statusChecking = false;
async function checkHealth(target) {
  const started = performance.now();
  const ctrl = new AbortController();
  const timeout = setTimeout(() => ctrl.abort(), 9000);
  try {
    const r = await fetch(target.url,
      { signal: ctrl.signal, cache: 'no-store' });
    return { ...target, ...classifyHealth({ ok: r.ok, status: r.status }),
             latencyMs: performance.now() - started };
  } catch {
    try {  // CORS may hide a healthy reply; opaque = reachable, unverified
      await fetch(target.url, { mode: 'no-cors', cache: 'no-store' });
      return { ...target, ...classifyHealth({ opaque: true }),
               latencyMs: performance.now() - started };
    } catch {
      return { ...target, ...classifyHealth({ error: true }), latencyMs: null };
    }
  } finally { clearTimeout(timeout); }
}
async function refreshStatus(announce = false) {
  if (statusChecking) return;
  statusChecking = true;
  const rows = $('status-rows');
  rows.innerHTML = HEALTH_TARGETS.map(t =>
    `<div class="status-row"><span class="status-dot checking"></span>` +
    `<strong>${t.name}</strong><span class="status-state">CHECKING…</span></div>`
  ).join('');
  const results = await Promise.all(HEALTH_TARGETS.map(checkHealth));
  rows.innerHTML = results.map(r =>
    `<div class="status-row"><span class="status-dot ${r.state}"></span>` +
    `<strong>${r.name}</strong><span class="status-state">${r.label}` +
    `${r.latencyMs != null ? ' · ' + Math.round(r.latencyMs) + 'ms' : ''}` +
    `</span></div>`).join('');
  $('status-note').textContent = 'Checked ' + new Date().toLocaleTimeString(
    'en-IN', { hour: 'numeric', minute: '2-digit', second: '2-digit',
               hour12: true }) + ' · refreshes every 30s while open';
  statusChecking = false;
  if (announce && statusVisible) voice.speak(healthSummary(results));
  return results;
}
function showStatus(announce = false) {
  statusVisible = true;
  $('status-card').hidden = false; updateUtilLayout();
  $('btn-status').classList.add('active');
  refreshStatus(announce);
  clearInterval(statusTimer);
  statusTimer = setInterval(() => refreshStatus(false), 30000);
}
function hideStatus(announce = false) {
  statusVisible = false;
  $('status-card').hidden = true; updateUtilLayout();
  $('btn-status').classList.remove('active');
  clearInterval(statusTimer);
  if (announce) voice.speak('Status hidden, sir.');
}
$('status-close').addEventListener('click', () => hideStatus());
$('status-refresh').addEventListener('click', () => refreshStatus(true));
$('btn-status').addEventListener('click', () =>
  statusVisible ? hideStatus() : showStatus(true));

function resetView(announce = false) {
  if (expandMode) exitExpand();
  view.rotY = 0; view.rotX = 0.08; view.targetScale = 1;
  expandGesture.reset(1);
  cardPhys.forEach(c => { c.x = c.y = c.vx = c.vy = c.tx = c.ty = 0; c.held = false; });
  if (announce) voice.speak('View reset, sir.');
}
function toggleFullscreen() {
  document.fullscreenElement ? document.exitFullscreen()
    : document.documentElement.requestFullscreen?.();
}
$('btn-explode').addEventListener('click', () => toggleExplode());
/* Hand-only dock: every feature reachable by point + pinch-hold. */
$('btn-prev').addEventListener('click', () => selectModel(currentIndex - 1, true));
$('btn-next').addEventListener('click', () => selectModel(currentIndex + 1, true));
$('btn-weather').addEventListener('click', () =>
  weatherOpen ? closeWeather(true) : showWeather());
$('btn-human').addEventListener('click', () => {
  const humanIdx = MODELS.findIndex(m => m.id === 'human');
  selectModel(MODELS[currentIndex].id === 'human' ? 0 : humanIdx, true);
});
$('btn-back').addEventListener('click', () => executeIntent({ kind: 'back' }, 'back'));
document.querySelectorAll('#timer-chips button').forEach(b =>
  b.addEventListener('click', () =>
    startTimer(parseInt(b.dataset.min) * 60, null, false)));
/* Hand keyboard: write a note by pinch-holding letters. */
let handDraft = '';
const handKeys = $('hand-keys');
'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'.split('').forEach(ch => {
  const b = document.createElement('button');
  b.type = 'button'; b.textContent = ch;
  b.addEventListener('click', () => {
    handDraft = (handDraft + ch).slice(0, 120);
    $('hand-draft').textContent = handDraft || '…';
  });
  handKeys.appendChild(b);
});
$('notes-hand').addEventListener('click', () => {
  const kb = $('hand-keyboard');
  kb.hidden = !kb.hidden;
});
$('hand-space').addEventListener('click', () => {
  handDraft = (handDraft + ' ').slice(0, 120);
  $('hand-draft').textContent = handDraft || '…';
});
$('hand-back').addEventListener('click', () => {
  handDraft = handDraft.slice(0, -1);
  $('hand-draft').textContent = handDraft || '…';
});
$('hand-save').addEventListener('click', () => {
  if (!handDraft.trim()) return;
  notes = saveNotes(localStorage, addNote(notes, handDraft.trim()));
  handDraft = ''; $('hand-draft').textContent = '…';
  $('hand-keyboard').hidden = true;
  renderNotes();
});
$('btn-suit-up').addEventListener('click', () => startSuitUp());
$('btn-music').addEventListener('click', () =>
  music.visible ? hideMusic() : showMusic());
$('music-toggle').addEventListener('click', () => toggleMusic());
$('music-next').addEventListener('click', () => nextSong());
$('music-close').addEventListener('click', () => hideMusic());
$('btn-reset').addEventListener('click', () => resetView());
$('btn-fullscreen').addEventListener('click', toggleFullscreen);
$('btn-help').addEventListener('click', () => $('help').showModal());
$('guide-toggle').addEventListener('click', () => {
  const g = $('gesture-guide');
  g.classList.toggle('collapsed');
  $('guide-toggle').textContent = g.classList.contains('collapsed') ? '+' : '—';
});
$('btn-more').addEventListener('click', () => {
  const m = $('dock-menu'); m.hidden = !m.hidden;
  $('btn-more').classList.toggle('active', !m.hidden);
});
$('btn-guide').addEventListener('click', () => {
  const g = $('gesture-guide'); g.hidden = !g.hidden;
  $('btn-guide').classList.toggle('active', !g.hidden);
});
$('btn-info').addEventListener('click', () => {
  const open = $('systems').hidden;
  $('systems').hidden = !open; $('model-info').hidden = !open;
  $('btn-info').classList.toggle('active', open);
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
    view.targetScale * (e.deltaY < 0 ? 1.08 : 0.93), 0.45, 1e12);
  expandGesture.syncScale(view.targetScale);
  if (!expandMode && view.targetScale >= 1.55) enterExpand();
  else if (expandMode && view.targetScale <= 1.28) exitExpand(false, true);
}, { passive: true });
addEventListener('keydown', e => {
  if (e.key === 'Escape')
    expandMode ? exitExpand(true)
    : weatherOpen ? closeWeather() : expandedCard !== null ? closeCard() : exitClean(true);
  if (e.key === 'ArrowDown') { focusCard((focusedCard + 1) % APPS.length); cardEls[focusedCard].focus(); }
  if (e.key === 'ArrowUp') { focusCard((focusedCard + APPS.length - 1) % APPS.length); cardEls[focusedCard].focus(); }
  if (e.key === 'ArrowRight') selectModel(currentIndex + 1, true);
  if (e.key === 'ArrowLeft') selectModel(currentIndex - 1, true);
  if (e.key.toLowerCase() === 'e') toggleExplode();
  if (e.key.toLowerCase() === 's') startSuitUp();
  if (e.key.toLowerCase() === 'm') music.visible ? hideMusic() : showMusic();
  if (e.key.toLowerCase() === 'f') toggleFullscreen();
});

/* ---------- initialize ---------- */
/* ONE greeting, once, then silence until sir speaks. */
let greeted = false;
function greetOnce() {
  if (greeted) return;
  greeted = true;
  voice.speak('Welcome back, sir. All systems are online.');
}
$('btn-initialize').addEventListener('click', async () => {
  clearBanners();
  $('initialize').hidden = true;
  // Camera + mic permission first, riding this tap, then engines start.
  await Promise.allSettled([startGestures(), startVoice()]);
  greetOnce();
});
$('btn-mouse-only').addEventListener('click', () => {
  $('initialize').hidden = true;
  greetOnce();
});

/* ---------- render loop: interpolation + adaptive quality ---------- */
/* Default on open/initialize: normal HUD, arc reactor + cards. The human
   avatar NEVER auto-appears — only "switch to human" or the HUMAN tab. */
selectModel(0);
const params = new URLSearchParams(location.search);
if (params.has('mouse')) $('initialize').hidden = true;
const startCard = APPS.findIndex(a => a.id === params.get('card'));
if (startCard >= 0) focusCard(startCard);
if (params.has('expanded')) expandCard(startCard >= 0 ? startCard : focusedCard);
const forceSpeak = params.has('speak');       // audit: mouth-open frames
if (params.has('expand')) enterExpand();   // audit: latched expanded globe, cards inside
if (params.has('tracking')) {              // audit: two-hand sizing state
  enterExpand(); document.body.classList.add('expand-tracking');
  const chip = $('gesture-chip'); chip.hidden = false;
  chip.textContent = 'EXPANDING 205% — HANDS APART EXPANDS · TOGETHER SHRINKS · SIZE STAYS';
  $('expand-hint').textContent = 'EXPANDING - PULL HANDS APART TO GROW - TOGETHER TO SHRINK - SIZE STAYS WHEN YOU STOP';
}
if (params.has('dragdemo')) { const c = cardPhys[1]; c.x = 260; c.y = 120; c.vx = 500; c.vy = -260; focusCard(1); }     // audit: weather beside avatar
if (params.has('suit')) selectModel(MODELS.findIndex(m => m.id === 'suit'));
if (params.has('suitup')) {          // audit: freeze suit-up at ?suitup=<sec>
  startSuitUp();
  suitUp.freeze = Math.min(SUIT_UP_DURATION,
    Math.max(0, parseFloat(params.get('suitup')) || 0));
  suitUp.elapsed = suitUp.freeze;
}
if (params.has('music')) showMusic();   // audit: music card (no autoplay)
if (params.has('timer')) startTimer(Math.max(5, parseInt(params.get('timer')) || 300), params.get('label'), false);
if (params.has('notes')) { if (params.get('notes')) notes = saveNotes(localStorage, addNote(notes, params.get('notes'))); showNotes(); }
if (params.has('status')) showStatus();
if (params.has('settled') && current?.update) // audit: skip formation
  for (let i = 0; i < 220; i++)
    current.update(i * 0.05, 0.05, forceSpeak, weatherOpen, 1);
let lastT = performance.now(), fpsFrames = 0, fpsSince = lastT,
    lowFpsStreak = 0, highFpsStreak = 0, tierCooldownUntil = 0;
function applyDprTier() {
  pixelRatio = DPR_TIERS[dprTier];
  renderer.setPixelRatio(pixelRatio); resize();
  /* Lowest tiers also pause decorative CSS animation (card float,
     trail dots) — gestures/models/cards all keep working. */
  document.body.classList.toggle('perf-low', dprTier >= 2);
  tierCooldownUntil = performance.now() + 2500;
}
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;

  fpsFrames++;
  if (now - fpsSince >= 500) {
    const fps = Math.round(fpsFrames * 1000 / (now - fpsSince));
    $('fps').textContent = fps;
    fpsFrames = 0; fpsSince = now;
    /* Adaptive quality with hysteresis: step DOWN fast when lagging
       (<50fps twice), step back UP only after sustained 58+ so the
       resolution never oscillates. Cooldown after every change. */
    if (now > tierCooldownUntil) {
      if (fps < 50 && dprTier < DPR_TIERS.length - 1) {
        if (++lowFpsStreak >= 2) { dprTier++; applyDprTier(); lowFpsStreak = 0; }
        highFpsStreak = 0;
      } else if (fps >= 58 && dprTier > 0) {
        if (++highFpsStreak >= 6) { dprTier--; applyDprTier(); highFpsStreak = 0; }
        lowFpsStreak = 0;
      } else { lowFpsStreak = 0; highFpsStreak = 0; }
    }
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
    modelEnter = Math.min(1, modelEnter + dt * 1.7);
    const enterEase = 1 - Math.pow(1 - modelEnter, 3);
    /* Expand has no practical limit (sir's rule): gesture scale grows
       pass after pass. Rendering soft-compresses past 2.6x — visual size
       keeps growing with every pass but asymptotes before the model can
       engulf the camera/clip, and the cards-inside grid stays readable.
       The % readout still shows the true gesture scale. */
    const visualScale = view.scale <= 2.6 ? view.scale
      : 2.6 + 1.9 * (1 - Math.exp(-(view.scale - 2.6) / 6));
    current.group.scale.setScalar(
      visualScale * cleanBoost * (1 + grabT * 0.38) * (current.baseScale || 1) *
      (0.72 + 0.28 * enterEase));
    current.group.rotation.y += (1 - enterEase) * 0.9;   // sweep-in spin
    /* Human avatar breathes, mouth moves while Jarvis speaks, and the
       presenting arm stays raised while the weather card is out. */
    current.update?.(now / 1000, dt,
      forceSpeak || voice.speaking || Boolean(window.speechSynthesis?.speaking),
      weatherOpen, formTarget);
    current.group.position.y = (current.baseY || 0) + Math.sin(now * 0.0009) * 0.07;
    const targetX = weatherOpen ? -0.85 : 0;      // make room for the card
    current.group.position.x += (targetX - current.group.position.x) * Math.min(1, dt * 2.6);
    for (const s of current.spin) {
      if (s.curve) s.curve.getPoint(
        (now * 0.0001 * s.speed * 10 + s.offset) % 1, s.o.position);
      else s.o.rotation[s.axis] += s.speed * dt;
    }
    if (current.explode && suitUp.active) {
      /* SUIT-UP: parts fly in from the edges, lock onto the silhouette
         one by one; reactor ignites, eyes light, HUD rings sweep in. */
      if (suitUp.freeze === null) suitUp.elapsed += dt;
      const elapsed = suitUp.freeze ?? suitUp.elapsed;
      current.explode.forEach((p, i) => {
        const pose = suitUpPose(elapsed, i);
        p.position.set(p.userData.home.x + pose.offset[0],
          p.userData.home.y + pose.offset[1],
          p.userData.home.z + pose.offset[2]);
        p.rotation.set(...pose.rotation);
      });
      const levels = suitUpLevels(elapsed);
      current.fx?.setLevels(levels);
      if (levels.done && suitUp.freeze === null) {
        suitUp.active = false;
        current.explode.forEach(p => {
          p.position.copy(p.userData.home); p.rotation.set(0, 0, 0);
        });
        current.fx?.setLevels({ reactor: 1, eyes: 1, silhouette: 0, hud: 0.22 });
        $('btn-suit-up').classList.remove('active');
        if (!suitUp.spoken) {           // speaks ONCE, at the end
          suitUp.spoken = true;
          voice.speak('Suit assembled, sir.');
        }
      }
    } else if (current.explode)
      for (const p of current.explode) {
        p.position.copy(p.userData.home)
          .addScaledVector(p.userData.dir, explodeT * 0.55);
        p.rotation.x *= 1 - Math.min(1, dt * 8);
        p.rotation.y *= 1 - Math.min(1, dt * 8);
        p.rotation.z *= 1 - Math.min(1, dt * 8);
      }
  }
  const rotTxt = `${Math.round(THREE.MathUtils.radToDeg(view.rotY) % 360)}°`;
  if ($('stat-rot').textContent !== rotTxt) $('stat-rot').textContent = rotTxt;
  const scaleTxt = `${Math.round(view.scale * 100)}%`;
  if ($('stat-scale').textContent !== scaleTxt) $('stat-scale').textContent = scaleTxt;

  stepCards(dt);
  cursor.x += (cursor.tx - cursor.x) * Math.min(1, dt * 26);
  cursor.y += (cursor.ty - cursor.y) * Math.min(1, dt * 26);
  if (!cursorEl.hidden) {
    cursorEl.style.transform = `translate(${cursor.x}px,${cursor.y}px)`;
    trail.forEach((dot, i) => {
      const k = Math.min(1, dt * (11 - i * 3));
      dot.x += (cursor.x - dot.x) * k; dot.y += (cursor.y - dot.y) * k;
      if (!dot.el.hidden)
        dot.el.style.transform = `translate(${dot.x}px,${dot.y}px)`;
    });
  }

  renderer.render(scene, camera);
}
requestAnimationFrame(frame);
