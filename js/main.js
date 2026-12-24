import * as THREE from 'three';
import { MODELS } from './models.js';
import { GestureEngine, permissionMessage, SwipeDetector, FistPullDetector, FistOpenSuppressor, isFistLike } from './gestures.js';
import { CITIES, ISS_URL, FLIGHTS_NOTE, subsolarPoint, isDaylight,
  weatherCitiesUrl, parseCityWeather, parseISS, fmtLatLon, searchUrl,
  KEYBOARD_ROWS, typeKey, dragScroll, conditionLabel, pickMarker,
  MARKER_PICK_RADIUS, MARKER_SLOW_RADIUS, hoverSlowFactor,
  DWELL_MS, dwellProgress, pointedStopFactor, nextPointed,
  cityLocalTime } from './live.js';
import { ModeLock } from './mode-lock.js';
import { ExpandGesture } from './expand-gesture.js';
import { AppWindowManager, APP_OPEN_ANIMATION_MS } from './app-window.js';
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
    status:'Google · web', url:'https://www.google.com',
    desc:'The web, sir — search, browse and open anything in Chrome.' },
  { id:'mail', name:'Mail', icon:'✉', accent:'#9fd8e8', x:29,   y:22, depth:.85,
    status:'kanishkgupta081@gmail.com', url:'https://mail.google.com/mail/?authuser=kanishkgupta081@gmail.com#inbox',
    desc:'kanishkgupta081@gmail.com — your Google apprenticeship mail account, sir. Recruiter updates and interview mail land here.' },
  { id:'youtube', name:'YouTube', icon:'▶', accent:'#c96a4a', x:71,   y:22, depth:.85,
    status:'Videos · channel', url:'https://www.youtube.com',
    desc:'YouTube, sir — your channel, demos and everything you watch.' },
  { id:'whatsapp', name:'WhatsApp', icon:'☎', accent:'#6fc3d8', x:21.5, y:41, depth:1,
    status:'Chats · web', url:'https://web.whatsapp.com',
    desc:'WhatsApp Web, sir — your chats on the big screen.' },
  { id:'soulsync', name:'SoulSync', icon:'♥', accent:'#9fd8e8', x:78.5, y:41, depth:1,
    status:'Live · AI platform', url:'https://soul-sync-ai-ten.vercel.app',
    desc:'SoulSync, sir — your live AI matrimonial platform.' },
  { id:'quorum', name:'Quorum', icon:'⬡', accent:'#d9a441', x:23.5, y:61, depth:.9,
    status:'Live · Raft lab', url:'https://quorum-frontend-sand.vercel.app',
    desc:'Quorum, sir — five nodes, one replicated log. Your distributed consensus lab.' },
  { id:'github', name:'GitHub', icon:'⌘', accent:'#c8d6de', x:76.5, y:61, depth:.9,
    status:'Code · repos', url:'https://github.com/TheKanishkDev',
    desc:'GitHub, sir — your repositories and code.' },
  { id:'linkedin', name:'LinkedIn', icon:'in', accent:'#6fc3d8', x:41,   y:78, depth:.7,
    status:'Profile · network', url:'https://www.linkedin.com/in/kanishkagupta1609/',
    desc:'LinkedIn, sir — your profile and professional network.' },
  { id:'spotify', name:'Spotify', icon:'♫', accent:'#7fb069', x:59,   y:78, depth:.7,
    status:'Music · playlists', url:'https://open.spotify.com',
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
const DPR_TIERS = [...new Set([Math.min(devicePixelRatio || 1, 1.25), 1, 0.85, 0.7])];
let dprTier = 0, pixelRatio = DPR_TIERS[0];
renderer.setPixelRatio(pixelRatio);
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x04070b, 0.045);
const camera = new THREE.PerspectiveCamera(48, 1, 0.1, 100);
camera.position.set(0, 0.15, 7.4);
/* cinematic lighting: key + rim + fill so metallic armour shades */
scene.add(new THREE.HemisphereLight(0xbfe3f2, 0x2a1408, 0.85));
const keyLight = new THREE.DirectionalLight(0xfff1dd, 2.6);
keyLight.position.set(4, 6, 7); scene.add(keyLight);
const rimLight = new THREE.DirectionalLight(0x6fc3d8, 2.0);
rimLight.position.set(-6, 3, -5); scene.add(rimLight);
const emberLight = new THREE.PointLight(0xff8a3c, 26, 22);
emberLight.position.set(0, -3.4, 3.2); scene.add(emberLight);
const coreLight = new THREE.PointLight(0x7fd4ea, 14, 14);
coreLight.position.set(0, 0.3, 3.4); scene.add(coreLight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
/* Studio environment for real metal reflections: a tiny gradient room
   baked once through PMREM — premium speculars, zero per-frame cost. */
{
  const envScene = new THREE.Scene();
  const panel = (color, intensity, x, y, z, w, h) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity) }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); envScene.add(m);
  };
  panel(0xffffff, 5, 4, 6, 6, 7, 4);       // key softbox
  panel(0x7fd4ea, 3.2, -7, 2, -3, 6, 3);   // cyan rim strip
  panel(0xff8a3c, 2.6, 0, -7, 3, 8, 3);    // ember floor bounce
  panel(0xd9a441, 1.8, 7, -2, -4, 5, 3);   // gold side
  panel(0x22384a, 1.2, 0, 3, -8, 10, 6);   // deep backdrop
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(envScene, 0.04).texture;
  pmrem.dispose();
}
/* Living particle field: ~850 motes spring home, part around sir's
   fingertip / pointer, and brighten with gesture activity. CPU update
   is a flat typed-array loop — no allocation, no layout, no lag. */
const MOTES = 300;
const moteHome = new Float32Array(MOTES * 3), motePos = new Float32Array(MOTES * 3),
      moteVel = new Float32Array(MOTES * 3);
{
  let seed = 13579; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < MOTES; i++) {
    const a = rnd() * Math.PI * 2, r = 0.6 + Math.pow(rnd(), 0.6) * 3.6;
    moteHome[i*3] = Math.cos(a) * r;
    moteHome[i*3+1] = (rnd() - 0.5) * 4.6;
    moteHome[i*3+2] = -1.6 + rnd() * 2.4;
  }
  motePos.set(moteHome);
}
const moteGeo = new THREE.BufferGeometry();
moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
const moteMat = new THREE.PointsMaterial({ color: 0x9fd8e8, size: 0.035,
  transparent: true, opacity: 0.55, depthWrite: false,
  blending: THREE.AdditiveBlending });
const motes = new THREE.Points(moteGeo, moteMat);
motes.frustumCulled = false; scene.add(motes);
const pointerWorld = { x: 0, y: 0, active: false };
function updateMotes(dt, now, energy) {
  const px = pointerWorld.x, py = pointerWorld.y;
  const repel = pointerWorld.active ? 2.6 : 0;
  for (let i = 0; i < MOTES; i++) {
    const j = i * 3;
    let vx = moteVel[j], vy = moteVel[j+1], vz = moteVel[j+2];
    vx += (moteHome[j] - motePos[j]) * dt * 1.6;
    vy += (moteHome[j+1] - motePos[j+1]) * dt * 1.6
        + Math.sin(now * 0.001 + i) * dt * 0.05;
    vz += (moteHome[j+2] - motePos[j+2]) * dt * 1.6;
    if (repel) {
      const dx = motePos[j] - px, dy = motePos[j+1] - py;
      const d2 = dx*dx + dy*dy;
      if (d2 < 1.44 && d2 > 0.0001) {
        const f = repel * (1.2 - Math.sqrt(d2)) * dt / Math.sqrt(d2);
        vx += dx * f; vy += dy * f;
      }
    }
    const damp = Math.pow(0.08, dt);
    moteVel[j] = vx * damp; moteVel[j+1] = vy * damp; moteVel[j+2] = vz * damp;
    motePos[j] += moteVel[j] * dt * 3;
    motePos[j+1] += moteVel[j+1] * dt * 3;
    motePos[j+2] += moteVel[j+2] * dt * 3;
  }
  moteGeo.attributes.position.needsUpdate = true;
  moteMat.opacity = 0.42 + energy * 0.38;
  moteMat.size = 0.032 + energy * 0.022;
}
/* persistent cinematic stage: nebula glow sprites, starfield, polar
   floor grid, orbital rings — depth behind every hologram */
const stage = new THREE.Group(); scene.add(stage);
{
  const glowTex = (inner, outer) => {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const ctx = c.getContext('2d');
    const grd = ctx.createRadialGradient(128,128,0,128,128,128);
    grd.addColorStop(0, inner); grd.addColorStop(1, outer);
    ctx.fillStyle = grd; ctx.fillRect(0,0,256,256);
    return new THREE.CanvasTexture(c);
  };
  const sprite = (tex, x, y, z, sx, sy, op) => {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex,
      transparent: true, opacity: op, depthWrite: false,
      blending: THREE.AdditiveBlending }));
    sp.position.set(x,y,z); sp.scale.set(sx,sy,1); stage.add(sp); return sp;
  };
  sprite(glowTex('rgba(111,195,216,0.55)','rgba(111,195,216,0)'), 0, 0.3, -6, 8.5, 6, 0.13);
  sprite(glowTex('rgba(217,164,65,0.5)','rgba(217,164,65,0)'), -4.6, 2.2, -6, 6.5, 4.5, 0.15);
  sprite(glowTex('rgba(201,106,74,0.5)','rgba(201,106,74,0)'), 4.8, -2.0, -6, 6.5, 4.5, 0.13);
  sprite(glowTex('rgba(159,216,232,0.8)','rgba(159,216,232,0)'), 0, 0.2, -3.2, 4.6, 4.6, 0.16);
  let seed = 424242; const rnd = () => (seed = (seed*16807)%2147483647)/2147483647;
  const starCols = [[0x9fd8e8,900],[0xd9a441,450],[0xffffff,350]];
  for (const [color,count] of starCols) {
    const pts = [];
    for (let i=0;i<count;i++) pts.push((rnd()-0.5)*26,(rnd()-0.5)*15,-3-rnd()*9);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts,3));
    const stars = new THREE.Points(geo, new THREE.PointsMaterial({ color,
      size: 0.045, transparent: true, opacity: 0.75, depthWrite: false,
      blending: THREE.AdditiveBlending }));
    stars.userData.spinSpeed = 0.004 + rnd()*0.006; stage.add(stars);
  }
  const floor = new THREE.PolarGridHelper(3.3, 24, 6, 72, 0x6fc3d8, 0x2c5a6e);
  floor.position.set(0,-3.05,-1.4);
  floor.material.transparent = true; floor.material.opacity = 0.26;
  floor.material.blending = THREE.AdditiveBlending; stage.add(floor);
  const floorGlow = sprite(glowTex('rgba(111,195,216,0.65)','rgba(111,195,216,0)'),
    0, -2.95, -1.2, 5.5, 1.1, 0.16);
  floorGlow.material.rotation = 0;
  for (const [r,color,op,tilt] of [[2.75,0x6fc3d8,0.13,1.32],[3.05,0xd9a441,0.10,1.18],[2.45,0x9fd8e8,0.09,1.46]]) {
    const holder = new THREE.Group();
    const t = new THREE.Mesh(new THREE.TorusGeometry(r,0.008,5,128),
      new THREE.MeshBasicMaterial({ color, transparent:true, opacity:op,
        depthWrite:false, blending:THREE.AdditiveBlending }));
    t.rotation.x = tilt; holder.add(t); holder.userData.spinSpeed = 0.05;
    stage.add(holder);
  }
}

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
  b.addEventListener('click', () => { selectModel(i, true); });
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
    if (expandMode) { openApp(APPS[i].name, APPS[i].url); }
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
  return { x: innerWidth / 2 + (i % 3 - 1) * m * 0.275,
           y: innerHeight * 0.47 + (Math.floor(i / 3) - 1) * m * 0.24 };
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
    /* 3D tilt toward fingertip/pointer when near; eases back at rest.
       Quantized writes only — no per-frame style churn. */
    const home = cardHome(i);
    const fx = !cursorEl.hidden ? cursor.x : pointerWorld.active
      ? (pointerWorld.x / 7.2 + .5) * innerWidth : -9999;
    const fy = !cursorEl.hidden ? cursor.y : pointerWorld.active
      ? (0.5 - pointerWorld.y / 4.4) * innerHeight : -9999;
    const ddx = fx - (home.x + c.x), ddy = fy - (home.y + c.y);
    const near = Math.max(0, 1 - Math.hypot(ddx, ddy) / 340);
    const tiltY = ((APPS[i].x - 50) * -0.28 + ddx * 0.045 * near).toFixed(1);
    const tiltX = ((APPS[i].y - 47) * 0.16 - ddy * 0.035 * near).toFixed(1);
    if (c._ty !== tiltY) { c._ty = tiltY; cardEls[i].style.setProperty('--tilt-y', tiltY + 'deg'); }
    if (c._tx !== tiltX) { c._tx = tiltX; cardEls[i].style.setProperty('--tilt-x', tiltX + 'deg'); }
    const lift = (near * 46 + (c.held ? 60 : 0)).toFixed(0);
    if (c._lift !== lift) { c._lift = lift; cardEls[i].style.setProperty('--lift', lift + 'px'); }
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
  if (announce) announceLine(`${app.name}, sir. Tap Open ${app.name}.`);
}
function closeCard(announce = false) {
  if (expandedCard === null) return;
  const box = $('card-expanded');
  box.classList.add('closing');
  setTimeout(() => { box.hidden = true; box.classList.remove('closing'); }, 290);
  expandedCard = null;
  document.body.classList.remove('card-open');
  if (announce) announceLine('Card closed, sir.');
}
focusCard(focusedCard);
$('btn-open-app').addEventListener('click', () => {
  if (expandedCard !== null) {
    openApp(APPS[expandedCard].name, APPS[expandedCard].url);
  }
});
$('btn-close-card').addEventListener('click', () => { closeCard(); });
$('card-expanded').addEventListener('click', e => {
  if (e.target === $('card-expanded')) closeCard();
});
/* gentle parallax — transform only */
addEventListener('pointermove', e => {
  const ring = $('card-ring');
  ring.style.setProperty('--px', (e.clientX / innerWidth - .5).toFixed(3));
  ring.style.setProperty('--py', (e.clientY / innerHeight - .5).toFixed(3));
  pointerWorld.x = (e.clientX / innerWidth - .5) * 7.2;
  pointerWorld.y = (0.5 - e.clientY / innerHeight) * 4.4;
  pointerWorld.active = true;
});
addEventListener('pointerleave', () => { pointerWorld.active = false; });

let weatherOpen = false, modelEnter = 1, modelEnterDir = 1, modelBaseX = 0;
/* EXPAND MODE (sir's rules): both hands apart expands, together shrinks,
   cumulative across passes. Past the threshold everything else sweeps
   away, cards come INSIDE the globe, and it STAYS expanded when the
   hands leave. Shrinking below the threshold, swipe or Esc exits and restores the HUD. */
function enterExpand(announce = false, snap = true) {
  if (expandMode) return;
  expandMode = true;
  if (expandedCard !== null) closeCard();
  if (weatherOpen) closeWeather();
  document.body.classList.add('model-expanded');
  $('expand-hint').hidden = false;
  // Wheel entry snaps large; gesture entry keeps the size the
  // ratchet has reached so far and keeps growing from there.
  if (snap) view.targetScale = Math.max(view.targetScale, 2.05);
  expandGesture.syncScale(view.targetScale);
  layoutCards();
  if (announce) announceLine('Expanded, sir. Your apps are inside the hologram.');
}
function exitExpand(announce = false, preserveScale = false) {
  if (!expandMode) return;
  expandMode = false;
  document.body.classList.remove('model-expanded', 'expand-tracking');
  $('expand-hint').hidden = true;
  // Gesture/wheel shrink-out keeps the size reached (no snap); explicit
  // swipe/Esc exit returns to normal size.
  if (!preserveScale) view.targetScale = 1;
  expandGesture.reset(view.targetScale);
  modeLock.release('expand');
  layoutCards();
  if (announce) announceLine('Back to normal, sir.');
}
/* SUIT-UP state (sequence math in suit-up.js). Declared before
   selectModel so switching models always cancels a running sequence. */
const suitUp = { active: false, elapsed: 0, spoken: false, freeze: null };
const modelCache = new Map();   // build once, reuse: no rebuild hitch on switch
function selectModel(i, announce = false, dir = 0) {
  suitUp.active = false; suitUp.freeze = null;
  if (expandMode) exitExpand();
  const nextIndex = (i + MODELS.length) % MODELS.length;
  // Entry sweeps in from the side sir swiped toward (tab clicks infer it).
  modelEnterDir = dir || Math.sign(nextIndex - currentIndex) || 1;
  currentIndex = nextIndex;
  if (current) scene.remove(current.group);
  if (!modelCache.has(currentIndex)) {
    const built = MODELS[currentIndex].build();
    built.baseScale = built.group.scale.x || 1;
    built.baseY = built.group.position.y || 0;
    modelCache.set(currentIndex, built);
  }
  current = modelCache.get(currentIndex);
  // Reset transient state so a cached model re-enters clean every time.
  current.group.position.set(0, current.baseY, 0);
  current.group.rotation.set(0, 0, 0);
  current.explode?.forEach(part => {
    part.position.copy(part.userData.home); part.rotation.set(0, 0, 0);
  });
  modelEnter = 0; view.rotY = 0; view.rotX = 0.05;  // clean heroic entry
  scene.add(current.group);
  exploded = false; explodeT = 0;
  $('btn-explode').classList.toggle('active', false);
  $('btn-explode').style.opacity = current.explode ? 1 : 0.45;
  const m = MODELS[currentIndex];
  $('model-name').textContent = m.name;
  $('tel-model').textContent =
    `${String(currentIndex + 1).padStart(2, '0')}/${String(MODELS.length).padStart(2, '0')} · ${m.name}`;
  $('model-sub').textContent = m.sub;
  $('model-facts').innerHTML = m.facts.map(f => `<li>${f}</li>`).join('');
  [...tabsEl.children].forEach((b, k) => b.classList.toggle('active', k === currentIndex));
  if (announce) announceLine(`${m.name.toLowerCase()} hologram, sir.`);
}
/* Proper app opening — ANOTHER tab, Jarvis page stays open (sir's rule).
   No primed app window (sir removed it): apps open directly via
   window.open into their own new tab. Gesture opens rely on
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
  const i = APPS.findIndex(a => a.url === url);
  /* Stage 1 (here, ~600ms): the card itself expands and glows open,
     then the veil blooms with the app icon/name. Stage 2: only then
     does the app open in its other tab — Jarvis stays here. */
  if (i >= 0) { focusCard(i); cardEls[i].classList.add('opening'); }
  const veil = document.createElement('div');
  veil.id = 'app-transition';
  veil.style.setProperty('--accent', app?.accent || '#ff8a3c');
  veil.innerHTML = `<div class="at-icon">${app?.icon || '◎'}</div>
    <div class="at-name">${label.toUpperCase()}</div>
    <div class="at-sub">OPENING IN APP TAB · JARVIS STAYS HERE</div>
    <div class="at-bar"><span></span></div>`;
  document.body.appendChild(veil);
  requestAnimationFrame(() => veil.classList.add('in'));
  announceLine(`Opening ${label}, sir.`);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  appWindow.openAfterAnimation(url, app?.id || label,
      { delayMs: reduced ? 0 : APP_OPEN_ANIMATION_MS }).then(result => {
    if (i >= 0) cardEls[i].classList.remove('opening');
    veil.classList.remove('in');
    setTimeout(() => veil.remove(), 420);
    openingApp = false;
    if (result.ok) {
      announceLine(`Opening ${label} in a new tab, sir. Jarvis stays here.`);
    } else {
      // Honest failure, never silent: card + pulsing OPEN (real click works).
      if (i >= 0) { expandCard(i); $('btn-open-app').classList.add('attention'); }
      announceLine(`Sir, Chrome blocked the ${label} tab. Allow popups for ` +
        `this site once, then tap Open ${label}.`);
      showPopupGuidance();
    }
  });
  return true;
}
function openCardAndApp(i) {
  focusCard(i);
  openApp(APPS[i].name, APPS[i].url);              // new app tab, Jarvis stays
}

/* ---------- weather card ---------- */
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
  if (announce) announceLine('Weather dismissed, sir.');
}
$('weather-close').addEventListener('click', () => { closeWeather(); });

async function showWeather() {
  if (expandMode) exitExpand();
  if (expandedCard !== null) closeCard();
  weatherOpen = true;
  const card = $('weather-card');
  card.hidden = false; card.classList.remove('closing');
  card.style.animation = 'none'; void card.offsetWidth; card.style.animation = '';
  $('weather-city').textContent = 'WEATHER';
  $('weather-cond').textContent = 'Fetching live weather…';
  $('weather-note').textContent = 'Live · Open-Meteo';
  announceLine('Of course, sir. One moment.');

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
    if (weatherOpen) announceLine(
      `In ${place}, sir, it is ${Math.round(c.temperature_2m)} degrees with ${cond.toLowerCase()}. ` +
      `Feels like ${Math.round(c.apparent_temperature)}, humidity ${Math.round(c.relative_humidity_2m)} percent.`);
  } catch {
    $('weather-cond').textContent = 'Could not reach the weather service';
    $('weather-note').textContent = 'Check the connection, then tap Weather again.';
    if (weatherOpen) announceLine('I could not reach the weather service, sir. Please check the connection.');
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

/* Announcement line: one slim readout under the title. Display
   only — there is no voice agent in this hologram (removed
   2026-12-24 at sir's order); hands and mouse do everything. */
function announceLine(text) {
  if (!text) return;
  const bar = $('announce-bar');
  if (bar) bar.hidden = false;
  $('announcement').textContent = text;
}

function doBack() {
  if (uiCollapsed) return setCollapsed(false, true);
  if (deskVisible) return hideDesk(true);
  if (liveVisible) return hideLive(true);
  if (statusVisible) return hideStatus(true);
  if (notesVisible) return hideNotes(true);
  if (expandMode) return exitExpand(true);
  if (expandedCard !== null) return closeCard(true);
  if (music.visible) return hideMusic(true);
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
    grabbingModel = false, grabT = 0, pinchFrozenScale = null,
    swipePinchSuppress = false;
const swipeDetector = new SwipeDetector();   // middle-to-side swipe, any shape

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
      /* A dropped tracking frame mid-swipe must not kill the stroke:
         only a hand gone for >350ms resets the swipe detector. */
      if (lastHandSeenAt && nowMs() - lastHandSeenAt > 350)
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
      fistSince = 0; modeLock.mode = null; pinchFrozenScale = null;
      dragWindow = null; dragScrollEl = null;
      /* fistPull NOT reset here: dropped tracking frames mid-pull
         were killing minimize; its 800ms grace handles real loss. */
      if (lastHandSeenAt && nowMs() - lastHandSeenAt > 800) {
        showFistProgress(null, 0);
        /* Hand truly gone: a fist that returns later is a FRESH
           fist, and no stale app-open arm survives the absence. */
        fistOpenSuppressor.reset();
        fistArmedAt = 0; openConfirmSince = 0;
      }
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
    const anyPinch = hands.some(hand => hand.pinch);
    if (twoHands && !anyPinch &&
        (modeLock.mode === 'pinch-model' || modeLock.mode === 'pinch-carry')) {
      modeLock.mode = null; pinchFrozenScale = null;  // stale pinch lock
    }
    if ((!twoHands || anyPinch ||
         (modeLock.mode && modeLock.mode !== 'expand')) &&
        expandGesture.state !== 'idle' && !expandGesture.active)
      expandGesture.update({ twoHands: false, now, scale: view.targetScale });
    if ((twoHands || expandGesture.active) && !anyPinch &&
        (!modeLock.mode || modeLock.mode === 'expand' ||
         modeLock.mode === 'fist')) {
      const r = expandGesture.update({ twoHands, dist: palmDist,
        scale: view.targetScale, now });
      if (r.event === 'tracking-start') modeLock.acquire('expand');
      if (expandGesture.active) {
        view.targetScale = r.scale;
        if (!expandMode && view.targetScale >= 1.35) {
          enterExpand(true, false);
        } else if (expandMode && view.targetScale <= 1.12) {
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
       never launches an app by accident. ALSO suppressed for the
       fist that pulled minimize/restore (sir's bug: pull-up restore
       re-armed app-open from the same still-closed fist, then his
       natural hand-opening launched a random app) and for any fist
       while collapsed — that fist is a restore attempt, never an
       app launch. The latch releases only on a confirmed open
       hand, and that opening frame is suppressed too. */
    if (uiCollapsed && isFistLike(h) && !twoHands)
      fistOpenSuppressor.latch();
    const fistOpenSuppressed = fistOpenSuppressor.update(h);
    if (fistOpenSuppressed) {
      fistArmedAt = 0; fistSince = 0; openConfirmSince = 0;
    }
    if (h.fist && !twoHands && !expandActive && !uiCollapsed &&
        !fistOpenSuppressed && modeLock.acquire('fist')) {
      if (!fistSince) fistSince = now;
      if (now - fistSince >= 450 && !fistArmedAt) fistArmedAt = now;
      openConfirmSince = 0;
    } else if (h.openHand && fistArmedAt && !twoHands && !expandActive &&
               !uiCollapsed && !fistOpenSuppressed &&
               now > expandSuppressUntil &&
               now - fistArmedAt < 3000 && now - lastFistTriggerAt > 1500) {
      // Open hand must be HELD briefly — a passing open hand never fires.
      if (!openConfirmSince) openConfirmSince = now;
      else if (now - openConfirmSince >= 150) {
        lastFistTriggerAt = now; fistArmedAt = 0; fistSince = 0;
        openConfirmSince = 0; modeLock.release('fist');
        if (expandedCard !== null) { closeCard(true); }
        else { openApp(APPS[focusedCard].name, APPS[focusedCard].url); }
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
    const hoverCard = twoHands || h.frozen || !modeLock.allows('hover-focus') ? null   // fist forming: focus frozen too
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

    /* Globe city picking (sir: "globe spins, pinch nahi ho raha"):
       HUGE pick radius, finger near a city SLOWS then STOPS the
       revolve, and holding the fingertip there DWELL-selects — no
       precise pinch on a moving target needed. City list rows dwell
       the same way. Pinch still works, with a grace window. */
    const rowEl = hitEl?.closest('.live-city, #live-iss-btn');
    /* Reaction must NEVER be gated: markers are visible whenever the
       globe model is up, LIVE panel open or not, finger over a card
       or not (sir: cities showed but gave no reaction at all — the
       old liveVisible + button gates silently killed hover/dwell).
       Only the actual SELECT (dwell/pinch) yields to UI under the
       finger, so cards/buttons keep their own gestures. */
    const overUI = !!hitEl?.closest('button, .holo-window');
    const slowRadius = Math.max(MARKER_SLOW_RADIUS,
      Math.min(innerWidth, innerHeight) * 0.45);
    const nearMarker = (!twoHands && !h.fist && !rowEl)
      ? markerAt(cursor.tx, cursor.ty, slowRadius,
                 dwellLiveKey?.split(':')[1] || hoverLiveMarker?.name)
      : null;
    hoverLiveMarker = nearMarker && nearMarker.dist <=
      Math.max(MARKER_PICK_RADIUS,
               Math.min(innerWidth, innerHeight) * 0.30)
      ? nearMarker : null;
    if (hoverLiveMarker && !overUI) {
      lastHoverLiveMarker = hoverLiveMarker;
      lastHoverLiveAt = now;
    }
    if (MODELS[currentIndex]?.id === 'globe') globeLive()?.setHover(
      hoverLiveMarker?.name || nearMarker?.name || null,
      pointedStopFactor(nearMarker?.dist ?? Infinity, slowRadius));
    /* Pointed-city card: ONLY the city under the finger, swapping
       live as sir points city to city (row hover counts too). */
    const pointedNow = hoverLiveMarker
      ? { kind: hoverLiveMarker.kind, name: hoverLiveMarker.name }
      : rowEl ? (rowEl.id === 'live-iss-btn'
          ? { kind: 'iss', name: 'ISS' }
          : { kind: 'city', name: rowEl.dataset.city }) : null;
    if (pointedNow) setPointed(pointedNow.kind, pointedNow.name);
    const dwellTarget = hoverLiveMarker && !overUI
      ? { kind: hoverLiveMarker.kind, name: hoverLiveMarker.name }
      : rowEl ? (rowEl.id === 'live-iss-btn'
          ? { kind: 'iss', name: 'ISS' }
          : { kind: 'city', name: rowEl.dataset.city })
      : null;
    dwellLiveProgress = 0;
    if (dwellTarget && !h.pinch && !h.fist && !twoHands &&
        selectedLive?.name !== dwellTarget.name) {
      const key = dwellTarget.kind + ':' + dwellTarget.name;
      if (dwellLiveKey !== key) { dwellLiveKey = key; dwellLiveSince = now; }
      dwellLiveProgress = dwellProgress(dwellLiveSince, now);
      cursorEl.style.setProperty('--dwell', dwellLiveProgress);
      if (dwellLiveProgress >= 1 && dwellLiveDoneKey !== key) {
        dwellLiveDoneKey = key;
        selectLive(dwellTarget.kind, dwellTarget.name);
      }
    } else {
      if (!dwellTarget) { dwellLiveKey = null; dwellLiveDoneKey = null; }
      dwellLiveSince = 0;
    }
    document.querySelectorAll('.live-city.hover, #live-iss-btn.hover')
      .forEach(el => { if (el !== rowEl) el.classList.remove('hover'); });
    rowEl?.classList.add('hover');
    const focusedName = APPS[focusedCard].name;
    const gestureLabel =
      expandActive ? `${expandGesture.direction < 0 ? 'SHRINKING' : 'EXPANDING'} ${Math.round(view.targetScale * 100)}%`
      : twoHands ? 'BOTH HANDS · APART / TOGETHER'
      : fistPull.armedDir === 'down' && fistPull.progress > 0.05
        ? `MINIMIZING ${Math.round(fistPull.progress * 100)}% · KEEP PULLING DOWN`
      : fistPull.armedDir === 'up' && fistPull.progress > 0.05
        ? `RESTORING ${Math.round(fistPull.progress * 100)}% · KEEP PULLING UP`
      : dwellLiveProgress > 0
        ? `HOLD · ${(hoverLiveMarker?.name || dwellLiveKey?.split(':')[1] || '').toUpperCase()} ${Math.round(dwellLiveProgress * 100)}%`
      : hoverLiveMarker ? `PINCH OR HOLD · ${hoverLiveMarker.name.toUpperCase()}`
      : nearMarker ? `GLOBE SLOWING · ${nearMarker.name.toUpperCase()}`
      : fistPull.armedDir === 'down' ? 'FIST · PULL DOWN = MINIMIZE'
      : fistPull.armedDir === 'up' ? 'FIST · PULL UP = RESTORE'
      : h.fist && fistArmedAt ? `FIST · OPEN HAND = OPEN ${focusedName.toUpperCase()}`
      : openConfirmSince ? `OPENING ${focusedName.toUpperCase()}…`
      : h.fist ? 'FIST · FROZEN'
      : dragCard >= 0 ? `CARRYING ${APPS[dragCard].name.toUpperCase()}`
      : h.pointing ? 'POINT'
      : h.pinch ? 'PINCH · ROTATE'
      : swipeDetector.armed ? 'SWIPE READY · MIDDLE → SIDE'
      : h.openHand ? 'SWIPE · MIDDLE → SIDE'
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
    if (h.pinch && !pinchDown && !twoHands && !swipePinchSuppress && now - lastPinchAt > 250 && modeLock.allows('pinch-grab')) {
      lastPinchAt = now;
      const pinchMarker = hoverLiveMarker ||
        (now - lastHoverLiveAt < 700 ? lastHoverLiveMarker : null);
      if (pinchMarker && !hitEl?.closest('button, .holo-window')) {
        // Pinch ON/near a city/ISS marker selects it (grace window:
        // pinch forming shifts the cursor off the moving marker).
        selectLive(pinchMarker.kind, pinchMarker.name);
        swipePinchSuppress = true;   // held pinch must not rotate after
        modeLock.acquire('pinch-model');
        pinchFrozenScale = view.targetScale; view.scale = pinchFrozenScale;
      } else {
      const el = hitEl?.closest('button');
      const winHead = hitEl?.closest('[data-drag-window]');
      const scrollBody = hitEl?.closest('.scroll-body');
      if (winHead && !el) {
        startWindowDrag($(winHead.dataset.dragWindow), cursor.tx, cursor.ty);
        modeLock.acquire('pinch-carry');
      } else if (scrollBody && !el) {
        dragScrollEl = { el: scrollBody, startY: cursor.ty,
          startScroll: scrollBody.scrollTop };
        modeLock.acquire('pinch-carry');
      } else if (el?.classList.contains('app-card') && expandedCard === null) {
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
      /* SIR'S RULE: pinch-rotate NEVER zooms. Freeze the exact scale
         for the whole pinch; zoom/expand stay locked out until the
         pinch is released (mode lock + anyPinch guard above). */
      pinchFrozenScale = view.targetScale;
      view.scale = pinchFrozenScale;
      }
    }
    if (dragCard >= 0) {
      const c = cardPhys[dragCard], home = cardHome(dragCard);
      if (h.pinch) {
        const nx = cursor.tx - c.grabDX - home.x, ny = cursor.ty - c.grabDY - home.y;
        dragMovedPx = Math.max(dragMovedPx, Math.hypot(nx - c.tx, ny - c.ty));
        c.tx = nx; c.ty = ny;
      } else {
        c.held = false; cardEls[dragCard].classList.remove('dragging');
        if (now - dragStartAt >= 150 && now - dragStartAt < 450 && dragMovedPx < 14) {
          if (expandMode) { openApp(APPS[dragCard].name, APPS[dragCard].url); }
          else expandCard(dragCard, true);
        }
        dragCard = -1; lastPinchAt = now; modeLock.release('pinch-carry');
        pinchFrozenScale = null; expandSuppressUntil = now + 900;
      }
    }
    if (dragWindow) {
      if (h.pinch) moveWindowDrag(cursor.tx, cursor.ty);
      else { dragWindow = null; modeLock.release('pinch-carry');
             expandSuppressUntil = now + 350; }
    }
    if (dragScrollEl) {
      if (h.pinch) dragScrollEl.el.scrollTop = dragScroll(
        dragScrollEl.startScroll, dragScrollEl.startY, cursor.ty,
        dragScrollEl.el.scrollHeight - dragScrollEl.el.clientHeight);
      else { dragScrollEl = null; modeLock.release('pinch-carry');
             expandSuppressUntil = now + 350; }
    }
    // pinch-drag rotates: smoothed velocity of the filtered cursor, with a
    // deadzone so a still pinch holds the hologram perfectly steady.
    if (h.pinch && pinchDown && !swipePinchSuppress && modeLock.allows('rotate-model') && hands.length === 1 && prevCursorPx) {
      const dx = cursor.tx - prevCursorPx.x, dy = cursor.ty - prevCursorPx.y;
      rotVel.x += ((Math.abs(dx) < 0.7 ? 0 : dx) - rotVel.x) * 0.45;
      rotVel.y += ((Math.abs(dy) < 0.7 ? 0 : dy) - rotVel.y) * 0.45;
      view.rotY += rotVel.x * 0.0038;
      view.rotX = THREE.MathUtils.clamp(view.rotX + rotVel.y * 0.003, -0.9, 0.9);
    } else rotVel.x = rotVel.y = 0;
    if (pinchBtn) {
      if (!h.pinch) pinchBtn = null;
      else if (now - pinchBtnSince >= 140) { pinchBtn.click(); pinchBtn = null; }
    }
    if (pinchFrozenScale !== null &&
        (modeLock.mode === 'pinch-model' || modeLock.mode === 'pinch-carry')) {
      view.targetScale = pinchFrozenScale;
      view.scale = pinchFrozenScale;
    }
    prevCursorPx = { x: cursor.tx, y: cursor.ty };
    if (!h.pinch && modeLock.mode === 'pinch-model') {
      modeLock.release('pinch-model');
      pinchFrozenScale = null;
      expandSuppressUntil = now + 350;  // release settling != zoom
      if (expandGesture.state !== 'idle' && !expandGesture.active)
        expandGesture.update({ twoHands: false, now, scale: view.targetScale });
    }
    pinchDown = h.pinch;
    if (!h.pinch) swipePinchSuppress = false;

    /* No dwell-click on apps/buttons: pinch confirms there. Dwell
       ONLY selects globe cities / live rows (moving target). */
    const hover = hitEl?.closest('button');
    cursorEl.style.setProperty('--dwell', dwellLiveProgress);

    /* Pinch grabs the central hologram itself to ROTATE only:
       scale stays frozen exactly as it was (sir's rule). */
    grabbingModel = h.pinch && modeLock.mode === 'pinch-model' &&
      expandedCard === null && !hover;
    cursorEl.classList.toggle('grabbing', grabbingModel);


    /* FIST PULL: fist near top pulled DOWN collapses the UI to
       minimal; fist near bottom pulled UP restores it. Cancels the
       fist app-open arm so the pull never opens an app. */
    const pull = fistPull.push(h.palmRaw || h.palm, now,
      isFistLike(h) && !twoHands && !expandActive,
      dragCard >= 0 || pinchBtn !== null || !!dragWindow || !!dragScrollEl,
      uiCollapsed ? 'up' : 'down');
    showFistProgress(isFistLike(h) ? fistPull.armedDir : null,
                     fistPull.progress);
    /* A fist that is genuinely pulling (or just pulled) must never
       become the fist→open app launch: latch suppression until sir
       opens that hand, so restore + natural hand-opening can never
       open a random app. A fresh fist afterwards works as before. */
    if (pull || (isFistLike(h) && fistPull.progress >= 0.35)) {
      fistOpenSuppressor.latch();
      fistArmedAt = 0; fistSince = 0; openConfirmSince = 0;
    }
    if (pull === 'down' && !uiCollapsed) {
      fistArmedAt = 0; fistSince = 0; openConfirmSince = 0;
      modeLock.release('fist'); setCollapsed(true, true);
    } else if (pull === 'up' && uiCollapsed) {
      fistArmedAt = 0; fistSince = 0; openConfirmSince = 0;
      modeLock.release('fist'); setCollapsed(false, true);
    }

    /* MIDDLE-TO-SIDE swipe switches hologram models (all five).
       Sir's exact rule: swipe counts ONLY when the hand starts near
       the middle of the screen and moves middle -> right (next) or
       middle -> left (previous); the return stroke back to the
       middle never counts, and a movement starting from a side never
       counts. Any hand shape — open, half, fist, pointing, back of
       hand; pose never gates. After a swipe the hand must re-enter
       the middle and settle briefly before the next swipe arms.
       Conflict rule: expanded card / weather open → swipe closes
       that instead. Exclusive tracking preserved: pinch (grab /
       carry / rotate), two-hand expand and any mode lock block
       swipe — the one exception is fist-freeze, where a FAST fist
       movement from the middle is a swipe and cancels the fist arm,
       while a fist held still still freezes/arms exactly as before. */
    const swipeBlocked = uiCollapsed || hands.length !== 1 || expandActive ||
      dragCard >= 0 || pinchBtn !== null || !!dragWindow || !!dragScrollEl ||
      (modeLock.mode !== null && modeLock.mode !== 'fist' &&
       modeLock.mode !== 'pinch-model');
    const swipeDir = swipeDetector.push(h.palmRaw || h.palm, now,
      swipeBlocked, h.pointing);
    if (swipeDir !== 0) {
      fistArmedAt = 0; fistSince = 0; openConfirmSince = 0;
      modeLock.release('fist');
      if (modeLock.mode === 'pinch-model') {
        // Swipe won over a pinch misread: cancel the rotate grab and
        // suppress re-grab/rotate until the pinch fully releases.
        modeLock.release('pinch-model');
        pinchFrozenScale = null; swipePinchSuppress = true;
      }
      if (expandMode) { exitExpand(true); }
      else if (weatherOpen) { closeWeather(true); }
      else if (expandedCard !== null) { closeCard(true); }
      else { const nextIdx = (currentIndex + swipeDir + MODELS.length) % MODELS.length;
             selectModel(nextIdx, true, swipeDir); }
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
    if (announce) announceLine('Exploded view is available on the iron suit, sir.');
    return;
  }
  exploded = force === null ? !exploded : force;
  $('btn-explode').classList.toggle('active', exploded);
  if (announce) announceLine(exploded ? 'Exploding the suit, sir.' : 'Assembling, sir.');
}
/* SUIT UP (sir approved): armour flies in from the edges and assembles
   piece by piece onto the silhouette, reactor ignites, eyes light,
   HUD rings sweep in, Jarvis speaks ONCE at the end. Trigger: SUIT UP button click, or pinch-hold on that button. */
function startSuitUp() {
  if (expandMode) exitExpand();
  if (expandedCard !== null) closeCard();
  if (weatherOpen) closeWeather();
  const suitIdx = MODELS.findIndex(m => m.id === 'suit');
  if (currentIndex !== suitIdx) selectModel(suitIdx);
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
  if (currentIndex !== suitIdx) selectModel(suitIdx);
  toggleExplode(true, true);
}
function assembleSuit() {
  if (!current?.explode) { announceLine('The suit is already assembled, sir.'); return; }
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
      'tap Next and Spotify opens in its own tab.';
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
  if (announce) announceLine('Music player hidden, sir. Playback continues.');
}
function attemptMusicPlay() {
  if (!music.controller || !music.ready) { music.pendingPlay = true; return; }
  try { music.controller.play(); } catch { /* verified below */ }
  clearTimeout(music.verifyTimer);
  /* Honest check: a gesture is not a user click, and Spotify may refuse
     autoplay. Only claim playing when the embed says so. */
  music.verifyTimer = setTimeout(() => {
    if (music.state.isPaused === false || music.state.isBuffering) {
      $('music-toggle').classList.remove('attention');
      announceLine(`Playing your ${MUSIC_PLAYLIST.name} playlist, sir.`);
    } else {
      $('music-toggle').classList.add('attention');
      announceLine('Sir, Spotify needs one tap to start. ' +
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
    if (announce) announceLine('Music paused, sir.');
  } else if (announce) announceLine('Nothing is playing, sir.');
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
  announceLine('Next song: opening Spotify in its own tab (embed has no next control).');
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
  try {  // gentle two-tone chime + announcement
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
  announceLine(timer.label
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
  if (announce) announceLine(label
    ? `Reminder set, sir. In ${describeDuration(seconds)}: ${label}.`
    : `Timer set for ${describeDuration(seconds)}, sir.`);
}
function cancelTimer(announce = false) {
  if (!timer.active && $('timer-card').hidden) {
    if (announce) announceLine('No timer is running, sir.');
    return;
  }
  timer.active = false; clearInterval(timer.tick);
  $('timer-card').hidden = true; updateUtilLayout();
  $('timer-card').classList.remove('ringing');
  $('btn-timer').classList.remove('active');
  if (announce) announceLine('Timer cancelled, sir.');
}
function toggleTimerPause(announce = false) {
  if (!timer.active) { if (announce) announceLine('No timer is running.'); return; }
  if (timer.paused) {
    timer.paused = false;
    timer.endsAt = Date.now() + timer.remaining * 1000;
    if (announce) announceLine('Timer resumed.');
  } else {
    timer.paused = true;
    timer.remaining = Math.max(0, (timer.endsAt - Date.now()) / 1000);
    if (announce) announceLine('Timer paused.');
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
$('timer-cancel').addEventListener('click', () => { cancelTimer(); });
$('btn-timer').addEventListener('click', () => {
  if ($('timer-card').hidden) { startTimer(300, null, false); }
  else { cancelTimer(); }
});

let notes = loadNotes(localStorage);
let notesVisible = false;
function renderNotes() {
  const list = $('notes-list');
  list.innerHTML = '';
  if (!notes.length) {
    list.innerHTML = '<p class="note-empty">No notes yet, sir. ' +
      'Write one by hand below and it will be kept here.</p>';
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
  if (announce) announceLine(notes.length
    ? `Your notes, sir. ${notes.length} saved. Latest: ${notes[0].text}`
    : 'No notes yet, sir. Write one by hand below and it will be saved.');
}
function hideNotes(announce = false) {
  notesVisible = false;
  $('notes-stack').hidden = true; updateUtilLayout();
  $('btn-notes').classList.remove('active');
  if (announce) announceLine('Notes hidden, sir. They stay saved.');
}
function addHandNote(text) {
  notes = saveNotes(localStorage, addNote(notes, text));
  showNotes();
  announceLine('Noted, sir.');
}
function clearNotes(announce = false) {
  notes = saveNotes(localStorage, []);
  renderNotes();
  if (announce) announceLine('All notes cleared, sir.');
}
$('notes-close').addEventListener('click', () => { hideNotes(); });
$('notes-clear').addEventListener('click', () => { clearNotes(); });
$('btn-notes').addEventListener('click', () => {
  if (notesVisible) { hideNotes(); }
  else { showNotes(); }
});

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
  if (announce && statusVisible) announceLine(healthSummary(results));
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
  if (announce) announceLine('Status hidden, sir.');
}
$('status-close').addEventListener('click', () => { hideStatus(); });
$('status-refresh').addEventListener('click', () => { refreshStatus(true); });
$('btn-status').addEventListener('click', () => {
  if (statusVisible) { hideStatus(); }
  else { showStatus(true); }
});

/* ---------- LIVE GLOBE + DESK + COLLAPSE (sir, 2026-12-24) ----------
   Real data only: Open-Meteo city weather, wheretheiss.at ISS,
   true terminator, SoulSync/Quorum health. Flights have no free
   CORS feed — stated honestly, never faked. */
let liveVisible = false, liveTimer = null, liveBusy = false;
let deskVisible = false, deskQuery = '';
let uiCollapsed = false;
const fistPull = new FistPullDetector();
const fistOpenSuppressor = new FistOpenSuppressor();
let dragWindow = null, dragScrollEl = null;

let liveRows = [], liveISS = null, selectedLive = null;  // {kind,name}
let hoverLiveMarker = null, lastHoverLiveMarker = null, lastHoverLiveAt = 0;
let pointedLive = null;   // {kind,name} city sir is pointing at (card)
let dwellLiveKey = null, dwellLiveSince = 0, dwellLiveProgress = 0,
    dwellLiveDoneKey = null;
function showFistProgress(dir, progress) {
  const box = $('fist-progress'); if (!box) return;
  const show = dir && progress > 0.02;
  box.hidden = !show;
  if (!show) return;
  $('fist-progress-label').textContent =
    `${dir === 'down' ? 'MINIMIZING' : 'RESTORING'} ` +
    `${Math.round(progress * 100)}% · KEEP PULLING ${dir.toUpperCase()}`;
  $('fist-progress-bar').style.width = `${progress * 100}%`;
}
function globeLive() {
  const i = MODELS.findIndex(m => m.id === 'globe');
  if (!modelCache.has(i)) {
    const built = MODELS[i].build();
    built.baseScale = built.group.scale.x || 1;
    built.baseY = built.group.position.y || 0;
    modelCache.set(i, built);
  }
  return modelCache.get(i).live;
}
async function refreshLive() {
  if (liveBusy) return; liveBusy = true;
  const sun = subsolarPoint();
  globeLive()?.setSun(sun.lat, sun.lon);
  $('live-flights').textContent = FLIGHTS_NOTE;
  const jobs = [
    fetch(ISS_URL, { cache: 'no-store' }).then(r => r.json()).then(j => {
      const iss = parseISS(j);
      if (!iss) throw new Error('iss');
      liveISS = iss;
      globeLive()?.setISS(iss.lat, iss.lon);
      if (selectedLive?.kind === 'iss') { globeLive()?.focus(iss.lat, iss.lon); renderLiveDetail(); }
      if (pointedLive?.kind === 'iss') renderCityCard();
      if (iss.sun) globeLive()?.setSun(iss.sun.lat, iss.sun.lon);
      $('live-iss-text').textContent =
        `${fmtLatLon(iss.lat, iss.lon)} · ${iss.altKm} km up · ` +
        `${iss.velKmh.toLocaleString('en-IN')} km/h` +
        (iss.visibility ? ` · ${iss.visibility}` : '');
    }).catch(() => { $('live-iss-text').textContent =
      'ISS feed unreachable right now, sir.'; }),
    fetch(weatherCitiesUrl(), { cache: 'no-store' }).then(r => r.json())
      .then(j => {
        liveRows = parseCityWeather(j);
        $('live-cities').innerHTML = liveRows.map(c => {
          const day = c.isDay ?? isDaylight(c.lat, c.lon, sun);
          const sel = selectedLive?.name === c.name ? ' selected' : '';
          return `<button type="button" class="live-row live-city${sel}" data-city="${c.name}">` +
            `<span class="live-dot ${day ? 'day' : 'night'}"></span>` +
            `<strong>${c.name}</strong>` +
            (c.temp == null ? '<span class="live-meta">UNREACHABLE</span>'
              : `<span class="live-temp">${c.temp}°</span>` +
                `<span class="live-meta">${conditionLabel(c.code).toUpperCase()} · ${c.localTime || ''}<br>HOLD FINGER / PINCH</span>`) +
            `</button>`;
        }).join('');
        if (selectedLive?.kind === 'city') renderLiveDetail();
        renderCityCard();
      }).catch(() => { $('live-cities').innerHTML =
        '<p class="util-note">Weather feed unreachable right now, sir.</p>'; }),
    Promise.all(HEALTH_TARGETS.map(checkHealth)).then(results => {
      $('live-systems').innerHTML = results.map(r =>
        `<div class="live-row"><span class="status-dot ${r.state}"></span>` +
        `<strong>${r.name}</strong><span class="live-meta">${r.label}` +
        `${r.latencyMs != null ? ' · ' + Math.round(r.latencyMs) + 'ms' : ''}</span></div>`
      ).join('');
    }),
  ];
  await Promise.allSettled(jobs);
  $('live-updated').textContent = 'UPDATED ' + new Date().toLocaleTimeString(
    'en-IN', { hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true });
  liveBusy = false;
}
function showLive(announce = false) {
  liveVisible = true; $('live-card').hidden = false;
  $('btn-live').classList.add('active');
  const gi = MODELS.findIndex(m => m.id === 'globe');
  if (currentIndex !== gi) selectModel(gi);
  refreshLive();
  clearInterval(liveTimer);
  liveTimer = setInterval(refreshLive, 15000);
  if (announce) announceLine('Live globe, sir — real weather, the ISS, and your systems.');
}
function hideLive(announce = false) {
  if (selectedLive) { selectedLive = null; globeLive()?.clearFocus();
    globeLive()?.setSelected(null); }
  globeLive()?.setHover(null, 0);
  liveVisible = false; $('live-card').hidden = true;
  $('btn-live').classList.remove('active');
  /* Pointed-city card stays (sir: time/weather in every state) and
     its data keeps refreshing even with the LIVE panel closed. */
  if (!pointedLive) clearInterval(liveTimer);
  renderCityCard();
  if (announce) announceLine('Live globe hidden, sir.');
}
$('btn-live').addEventListener('click', () =>
  liveVisible ? hideLive(true) : showLive(true));
$('live-close').addEventListener('click', () => hideLive());
$('live-refresh').addEventListener('click', refreshLive);
/* Interactive globe: pinch a city marker (or its row) -> planet
   rotates that city to face sir, spin holds, detail panel shows
   real weather + local time. Pinch ISS -> tracks it live. */
function renderLiveDetail() {
  const box = $('live-detail');
  if (!selectedLive) { box.hidden = true; return; }
  box.hidden = false;
  if (selectedLive.kind === 'iss') {
    const i = liveISS;
    box.innerHTML = `<div class="live-detail-title">◎ ISS · LIVE TRACKING</div>` +
      (i ? `<div class="live-detail-big">${fmtLatLon(i.lat, i.lon)}</div>
        <div class="live-detail-grid">
          <span>ALTITUDE<b>${i.altKm} km</b></span>
          <span>SPEED<b>${i.velKmh.toLocaleString('en-IN')} km/h</b></span>
          <span>VISIBILITY<b>${(i.visibility || '—').toUpperCase()}</b></span>
          <span>ORBIT<b>~93 MIN / LAP</b></span></div>
        <p class="util-note">Globe is following the station, sir — it moves
          about 7.7 km every second.</p>`
       : '<p class="util-note">Locating the station, sir…</p>') +
      `<div class="live-detail-actions">
         <button type="button" data-live-action="iss-map">TRACK ON MAP ↗</button>
         <button type="button" data-live-action="release">RELEASE GLOBE</button></div>`;
    return;
  }
  const c = liveRows.find(r => r.name === selectedLive.name) ||
            CITIES.find(r => r.name === selectedLive.name);
  if (!c) { box.hidden = true; return; }
  box.innerHTML = `<div class="live-detail-title">◎ ${c.name.toUpperCase()} · ${fmtLatLon(c.lat, c.lon)}</div>` +
    (c.temp == null
      ? '<p class="util-note">Weather feed unreachable for this city right now, sir.</p>'
      : `<div class="live-detail-big">${c.temp}°C <small>${conditionLabel(c.code)}</small></div>
        <div class="live-detail-grid">
          <span>FEELS LIKE<b>${c.feels}°C</b></span>
          <span>LOCAL TIME<b>${c.localTime || '—'}</b></span>
          <span>HUMIDITY<b>${c.humidity}%</b></span>
          <span>WIND<b>${c.wind} km/h</b></span>
          <span>${c.isDay ? 'DAYTIME' : 'NIGHT'}<b>${(c.timezone || '').split('/').pop().replace('_', ' ')}</b></span>
          <span>COORDINATES<b>${fmtLatLon(c.lat, c.lon)}</b></span></div>`) +
    `<div class="live-detail-actions">
       <button type="button" data-live-action="maps">OPEN IN MAPS ↗</button>
       <button type="button" data-live-action="weather">FULL WEATHER ↗</button>
       <button type="button" data-live-action="release">RELEASE GLOBE</button></div>`;
}
function selectLive(kind, name, announce = true) {
  if (!liveVisible) showLive(false);
  const gi = MODELS.findIndex(m => m.id === 'globe');
  if (currentIndex !== gi) selectModel(gi);
  selectedLive = { kind, name };
  pointedLive = { kind, name }; renderCityCard();
  const live = globeLive();
  if (kind === 'iss') {
    if (liveISS) live?.focus(liveISS.lat, liveISS.lon);
    if (announce) announceLine('Tracking the space station live, sir.');
  } else {
    const c = CITIES.find(r => r.name === name);
    if (c) live?.focus(c.lat, c.lon);
    const row = liveRows.find(r => r.name === name);
    if (announce) announceLine(row?.temp != null
      ? `${name}, sir — ${row.temp} degrees, ${conditionLabel(row.code).toLowerCase()}.`
      : `${name}, sir.`);
  }
  live?.setSelected(kind === 'iss' ? 'ISS' : name);
  document.querySelectorAll('.live-city').forEach(el =>
    el.classList.toggle('selected', el.dataset.city === name));
  renderLiveDetail();
}
function releaseLive() {
  selectedLive = null; pointedLive = null; renderCityCard();
  globeLive()?.clearFocus(); globeLive()?.setSelected(null);
  document.querySelectorAll('.live-city.selected')
    .forEach(el => el.classList.remove('selected'));
  renderLiveDetail();
  announceLine('Globe released, sir — revolving again.');
}
$('live-cities').addEventListener('click', e => {
  const b = e.target.closest('[data-city]');
  if (b) selectLive('city', b.dataset.city);
});
$('live-iss-btn').addEventListener('click', () => selectLive('iss', 'ISS'));
$('live-detail').addEventListener('click', e => {
  const b = e.target.closest('[data-live-action]'); if (!b) return;
  const act = b.dataset.liveAction;
  if (act === 'release') releaseLive();
  else if (act === 'maps' && selectedLive)
    openApp('Maps · ' + selectedLive.name,
      'https://www.google.com/maps/search/' + encodeURIComponent(selectedLive.name));
  else if (act === 'weather' && selectedLive)
    openApp('Weather · ' + selectedLive.name,
      'https://www.google.com/search?q=' +
      encodeURIComponent(selectedLive.name + ' weather'));
  else if (act === 'iss-map')
    openApp('ISS tracker', 'https://www.n2yo.com/?s=25544');
});
/* Pointed-city card: ONLY the pointed city's weather + live local
   time. Lives outside #live-card so globe maximize (model-expanded)
   and apps-minimized (ui-collapsed, only globe) both keep it — big
   in those states. Swaps instantly as sir points city to city. */
function ensureLiveData() {
  if (!liveRows.length && !liveBusy) refreshLive();
  if (!liveTimer) liveTimer = setInterval(refreshLive, 15000);
}
function setPointed(kind, name) {
  const next = nextPointed(pointedLive, { kind, name });
  if (pointedLive?.kind === next.kind && pointedLive?.name === next.name)
    return;
  pointedLive = next;
  ensureLiveData();
  renderCityCard();
}
function renderCityCard() {
  const box = $('city-card'); if (!box) return;
  if (!pointedLive || MODELS[currentIndex]?.id !== 'globe') {
    box.hidden = true; return;
  }
  box.hidden = false;
  if (pointedLive.kind === 'iss') {
    const i = liveISS;
    box.innerHTML = `<div class="city-card-title">◎ ISS · LIVE</div>` +
      (i ? `<div class="city-card-time">${fmtLatLon(i.lat, i.lon)}</div>
        <div class="city-card-big">${i.altKm} km <small>altitude</small></div>
        <div class="live-detail-grid">
          <span>SPEED<b>${i.velKmh.toLocaleString('en-IN')} km/h</b></span>
          <span>VISIBILITY<b>${(i.visibility || '—').toUpperCase()}</b></span></div>`
       : '<p class="util-note">Locating the station, sir…</p>');
    return;
  }
  const c = liveRows.find(r => r.name === pointedLive.name) ||
            CITIES.find(r => r.name === pointedLive.name);
  if (!c) { box.hidden = true; return; }
  const clock = cityLocalTime(c.timezone) || c.localTime || '—';
  box.innerHTML =
    `<div class="city-card-title">◎ ${c.name.toUpperCase()} · ${c.isDay === false ? 'NIGHT' : 'DAYTIME'}</div>` +
    `<div class="city-card-time" id="city-card-clock">${clock}</div>` +
    (c.temp == null
      ? '<p class="util-note">Weather loading, sir…</p>'
      : `<div class="city-card-big">${c.temp}°C <small>${conditionLabel(c.code)}</small></div>
        <div class="live-detail-grid">
          <span>FEELS LIKE<b>${c.feels}°C</b></span>
          <span>HUMIDITY<b>${c.humidity}%</b></span>
          <span>WIND<b>${c.wind} km/h</b></span>
          <span>COORDINATES<b>${fmtLatLon(c.lat, c.lon)}</b></span></div>`);
}
/* Ticking local clock on the pointed-city card. */
setInterval(() => {
  const el = $('city-card-clock');
  if (!el || pointedLive?.kind !== 'city') return;
  const c = liveRows.find(r => r.name === pointedLive.name);
  const t = cityLocalTime(c?.timezone);
  if (t) el.textContent = t;
}, 1000);
/* Which globe marker is under the fingertip right now (screen px)? */
function markerAt(x, y, radius = MARKER_PICK_RADIUS, preferName = null) {
  /* NOT gated on liveVisible: city markers render on the globe
     whether or not the LIVE panel is open, so they must react
     either way; selecting one opens the panel (selectLive). */
  if (MODELS[currentIndex]?.id !== 'globe' || !current)
    return null;
  camera.updateMatrixWorld();
  const live = globeLive(); if (!live) return null;
  const centre = new THREE.Vector3();
  current.group.getWorldPosition(centre);
  const pts = live.markers().map(m => {
    const w = new THREE.Vector3();
    m.obj.getWorldPosition(w);
    const front = w.clone().sub(centre).normalize()
      .dot(camera.position.clone().sub(centre).normalize()) > 0.02;
    const v = w.clone().project(camera);
    return { ...m, front,
      sx: (v.x * 0.5 + 0.5) * innerWidth,
      sy: (-v.y * 0.5 + 0.5) * innerHeight };
  });
  return pickMarker(pts, x, y, radius, preferName);
}

/* Desk: hand keyboard -> Google / YouTube / Maps search. */
function renderDeskQuery() {
  const el = $('desk-query');
  el.textContent = deskQuery || 'Type with your hand, sir…';
  el.classList.toggle('empty', !deskQuery);
}
{
  const keys = $('desk-keys');
  KEYBOARD_ROWS.forEach(row => {
    const div = document.createElement('div'); div.className = 'desk-row';
    [...row].forEach(k => {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = k;
      b.addEventListener('click', () => {
        deskQuery = typeKey(deskQuery, k); renderDeskQuery();
      });
      div.appendChild(b);
    });
    keys.appendChild(div);
  });
}
function deskSearch(kind) {
  const url = searchUrl(kind, deskQuery);
  if (!url) { announceLine('Type something first, sir.'); return; }
  openApp(kind === 'youtube' ? 'YouTube search'
        : kind === 'maps' ? 'Maps search' : 'Google search', url);
}
document.querySelectorAll('#desk-actions [data-search]').forEach(b =>
  b.addEventListener('click', () => deskSearch(b.dataset.search)));
$('desk-space').addEventListener('click', () => {
  deskQuery = typeKey(deskQuery, 'SPACE'); renderDeskQuery(); });
$('desk-back').addEventListener('click', () => {
  deskQuery = typeKey(deskQuery, 'BACK'); renderDeskQuery(); });
$('desk-clear').addEventListener('click', () => {
  deskQuery = typeKey(deskQuery, 'CLEAR'); renderDeskQuery(); });
function showDesk(announce = false) {
  deskVisible = true; $('desk-card').hidden = false;
  $('btn-desk').classList.add('active'); renderDeskQuery();
  if (announce) announceLine('Desk open, sir. Pinch-hold letters to type.');
}
function hideDesk(announce = false) {
  deskVisible = false; $('desk-card').hidden = true;
  $('btn-desk').classList.remove('active');
  if (announce) announceLine('Desk hidden, sir.');
}
$('btn-desk').addEventListener('click', () =>
  deskVisible ? hideDesk(true) : showDesk(true));
$('desk-close').addEventListener('click', () => hideDesk());

/* Collapse: fist at top pulled down minimizes the whole UI;
   fist at bottom pulled up (or the pill) restores it. */
function setCollapsed(on, announce = false) {
  uiCollapsed = on;
  document.body.classList.toggle('ui-collapsed', on);
  $('collapsed-pill').hidden = !on;
  if (announce) announceLine(on
    ? 'Minimized, sir. Fist at the bottom, pull up to restore.'
    : 'Welcome back, sir. Everything restored.');
}
$('collapsed-pill').addEventListener('click', () => setCollapsed(false, true));

/* Drag windows by header + scroll panels — mouse and pinch share this. */
function startWindowDrag(el, x, y) {
  const r = el.getBoundingClientRect();
  el.style.left = r.left + 'px'; el.style.top = r.top + 'px';
  el.style.right = 'auto'; el.style.bottom = 'auto';
  el.style.transform = 'none';
  dragWindow = { el, dx: x - r.left, dy: y - r.top };
}
function moveWindowDrag(x, y) {
  if (!dragWindow) return;
  const el = dragWindow.el, r = el.getBoundingClientRect();
  el.style.left = Math.max(-r.width + 90,
    Math.min(innerWidth - 90, x - dragWindow.dx)) + 'px';
  el.style.top = Math.max(0,
    Math.min(innerHeight - 60, y - dragWindow.dy)) + 'px';
}
document.querySelectorAll('[data-drag-window]').forEach(head => {
  head.addEventListener('pointerdown', e => {
    if (e.target.closest('button')) return;
    startWindowDrag($(head.dataset.dragWindow), e.clientX, e.clientY);
  });
});
addEventListener('pointermove', e => moveWindowDrag(e.clientX, e.clientY));
addEventListener('pointerup', () => { dragWindow = null; });


function resetView(announce = false) {
  if (expandMode) exitExpand();
  view.rotY = 0; view.rotX = 0.08; view.targetScale = 1;
  expandGesture.reset(1);
  cardPhys.forEach(c => { c.x = c.y = c.vx = c.vy = c.tx = c.ty = 0; c.held = false; });
  if (announce) announceLine('View reset, sir.');
}
function toggleFullscreen() {
  document.fullscreenElement ? document.exitFullscreen()
    : document.documentElement.requestFullscreen?.();
}
$('btn-explode').addEventListener('click', () => { toggleExplode(); });
/* Hand-only dock: every feature reachable by point + pinch-hold. */
$('btn-prev').addEventListener('click', () => {
  const i = (currentIndex - 1 + MODELS.length) % MODELS.length;
  selectModel(i, true);
});
$('btn-next').addEventListener('click', () => {
  const i = (currentIndex + 1) % MODELS.length;
  selectModel(i, true);
});
$('btn-weather').addEventListener('click', () => {
  if (weatherOpen) { closeWeather(true); }
  else { showWeather(); }
});
$('btn-back').addEventListener('click', () => { doBack(); });
document.querySelectorAll('#timer-chips button').forEach(b =>
  b.addEventListener('click', () => {
    const secs = parseInt(b.dataset.min) * 60;
    startTimer(secs, null, false);
  }));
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
$('btn-suit-up').addEventListener('click', () => { startSuitUp(); });
$('btn-music').addEventListener('click', () => {
  if (music.visible) { hideMusic(); }
  else { showMusic(); }
});
$('music-toggle').addEventListener('click', () => {
  const playing = music.state.isPaused === false;
  toggleMusic();
});
$('music-next').addEventListener('click', () => { nextSong(); });
$('music-close').addEventListener('click', () => { hideMusic(); });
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
  if (!expandMode && view.targetScale >= 1.35) enterExpand();
  else if (expandMode && view.targetScale <= 1.12) exitExpand(false, true);
}, { passive: true });
addEventListener('keydown', e => {
  if (deskVisible && !e.metaKey && !e.ctrlKey && !e.altKey) {
    if (e.key === 'Backspace') { deskQuery = typeKey(deskQuery, 'BACK'); renderDeskQuery(); return; }
    if (e.key === 'Enter') { deskSearch('google'); return; }
    if (e.key.length === 1) { deskQuery = typeKey(deskQuery, e.key.toUpperCase()); renderDeskQuery(); return; }
  }
  if (e.key === 'Escape') {
    if (uiCollapsed) setCollapsed(false, true);
    else if (deskVisible) hideDesk();
    else if (liveVisible) hideLive();
    if (expandMode) exitExpand(true);
    else if (weatherOpen) closeWeather();
    else if (expandedCard !== null) closeCard();
  }
  if (e.key === 'ArrowDown') { focusCard((focusedCard + 1) % APPS.length); cardEls[focusedCard].focus(); }
  if (e.key === 'ArrowUp') { focusCard((focusedCard + APPS.length - 1) % APPS.length); cardEls[focusedCard].focus(); }
  if (e.key === 'ArrowRight') { const i = (currentIndex + 1) % MODELS.length;
    selectModel(i, true); }
  if (e.key === 'ArrowLeft') { const i = (currentIndex - 1 + MODELS.length) % MODELS.length;
    selectModel(i, true); }
  if (e.key.toLowerCase() === 'e') toggleExplode();
  if (e.key.toLowerCase() === 's') startSuitUp();
  if (e.key.toLowerCase() === 'm') music.visible ? hideMusic() : showMusic();
  if (e.key.toLowerCase() === 'f') toggleFullscreen();
});

/* ---------- initialize ---------- */
/* ONE greeting, once, on the announcement line. */
let greeted = false;
function greetOnce() {
  if (greeted) return;
  greeted = true;
  announceLine('Welcome back, sir. All systems are online.');
}
$('btn-initialize').addEventListener('click', async () => {
  clearBanners();
  $('initialize').hidden = true;
  /* Gestures only: camera permission, no microphone, no agent. */
  await startGestures();
  greetOnce();
});
$('btn-mouse-only').addEventListener('click', () => {
  $('initialize').hidden = true;
  greetOnce();
});

/* ---------- render loop: interpolation + adaptive quality ---------- */
/* Default on open/initialize: normal HUD, arc reactor + cards. */
selectModel(0);
const params = new URLSearchParams(location.search);
if (params.has('mouse')) $('initialize').hidden = true;
const startCard = APPS.findIndex(a => a.id === params.get('card'));
if (startCard >= 0) focusCard(startCard);
if (params.has('expanded')) expandCard(startCard >= 0 ? startCard : focusedCard);
if (params.has('dragdemo')) { const c = cardPhys[1]; c.x = 260; c.y = 120; c.vx = 500; c.vy = -260; focusCard(1); }     // audit: dragged card
if (params.has('suit')) selectModel(MODELS.findIndex(m => m.id === 'suit'));
const modelParam = MODELS.findIndex(m => m.id === params.get('model'));
if (modelParam >= 0) selectModel(modelParam);
if (params.has('enter')) modelEnter = 1;
if (params.has('expand')) enterExpand();   // audit: latched expanded globe, cards inside
if (params.has('tracking')) {              // audit: two-hand sizing state
  enterExpand(); document.body.classList.add('expand-tracking');
  const chip = $('gesture-chip'); chip.hidden = false;
  chip.textContent = 'EXPANDING 205% — HANDS APART EXPANDS · TOGETHER SHRINKS · SIZE STAYS';
  $('expand-hint').textContent = 'EXPANDING - PULL HANDS APART TO GROW - TOGETHER TO SHRINK - SIZE STAYS WHEN YOU STOP';
}
if (params.has('nostage')) stage.visible = false;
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
if (params.has('live')) showLive();
if (params.get('city')) { showLive(); selectLive('city', params.get('city'), false); }
if (params.has('iss')) { showLive(); selectLive('iss', 'ISS', false); }
if (params.has('desk')) { deskQuery = params.get('desk') || ''; showDesk(); }
if (params.has('collapsed')) setCollapsed(true);
const sessionStart = performance.now();
const telEls = Object.fromEntries(['fps','tel-render','tel-fps-bar','tel-rot',
  'tel-scale','tel-scale-bar','rail-fps','rail-model','rail-scale','rail-rot',
  'rail-net','rail-tracking','tel-tracking','rail-gesture','rail-camera',
  'rail-mode','tel-uptime','stat-rot','stat-scale','sys-camera','sys-gesture']
  .map(id => [id, $(id)]));
const setText = (el, v) => { if (el && el.textContent !== v) el.textContent = v; };
let lastT = performance.now(), fpsFrames = 0, fpsSince = lastT,
    lowFpsStreak = 0, highFpsStreak = 0, tierCooldownUntil = 0;
function applyDprTier() {
  pixelRatio = DPR_TIERS[dprTier];
  renderer.setPixelRatio(pixelRatio); resize();
  /* Lowest tiers also pause decorative CSS animation (card float,
     trail dots) — gestures/models/cards all keep working. */
  document.body.classList.toggle('perf-low', dprTier >= 2);
  tierCooldownUntil = performance.now() + 1500;
}
$('scene').addEventListener('click', e => {
  const m = markerAt(e.clientX, e.clientY,
    Math.max(MARKER_PICK_RADIUS, Math.min(innerWidth, innerHeight) * 0.30));
  if (m) selectLive(m.kind, m.name);
});
/* Mouse hover gives the same obvious reaction when no hand is up. */
addEventListener('pointermove', e => {
  if (!cursorEl.hidden) return;   // hand owns hover while tracking
  const m = markerAt(e.clientX, e.clientY,
    Math.max(MARKER_SLOW_RADIUS, Math.min(innerWidth, innerHeight) * 0.45));
  if (MODELS[currentIndex]?.id === 'globe') globeLive()?.setHover(m?.name || null,
    pointedStopFactor(m?.dist ?? Infinity,
      Math.max(MARKER_SLOW_RADIUS, Math.min(innerWidth, innerHeight) * 0.45)));
  if (m && m.dist <= Math.max(MARKER_PICK_RADIUS,
      Math.min(innerWidth, innerHeight) * 0.30)) setPointed(m.kind, m.name);
});
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.max(0, Math.min(0.05, (now - lastT) / 1000)); lastT = now;

  fpsFrames++;
  if (now - fpsSince >= 500) {
    const fps = Math.round(fpsFrames * 1000 / (now - fpsSince));
    setText(telEls.fps, String(fps));
    setText(telEls['tel-render'], `${fps} FPS \u00b7 DPR ${DPR_TIERS[dprTier].toFixed(2)}`);
    telEls['tel-fps-bar'].style.width = `${Math.min(100, fps / 60 * 100)}%`;
    const rotDeg = `${Math.round(THREE.MathUtils.radToDeg(view.rotY) % 360)}\u00b0`;
    const scalePct = `${Math.round(view.scale * 100)}%`;
    setText(telEls['tel-rot'], rotDeg); setText(telEls['rail-rot'], rotDeg);
    setText(telEls['tel-scale'], scalePct); setText(telEls['rail-scale'], scalePct);
    telEls['tel-scale-bar'].style.width = `${Math.min(100, view.scale / 2.6 * 100)}%`;
    const up = Math.floor((now - sessionStart) / 1000);
    setText(telEls['rail-fps'], `${fps} FPS`);
    setText(telEls['rail-model'], MODELS[currentIndex].name);
    setText(telEls['rail-net'], navigator.onLine ? 'ONLINE' : 'OFFLINE');
    setText(telEls['rail-tracking'], telEls['sys-camera'].textContent);
    setText(telEls['tel-tracking'], telEls['sys-camera'].textContent);
    setText(telEls['rail-gesture'], telEls['sys-gesture'].textContent);
    setText(telEls['rail-camera'], telEls['sys-camera'].textContent);
    setText(telEls['rail-mode'], expandMode ? 'EXPANDED' : 'AMBIENT');
    setText(telEls['tel-uptime'],
      `${String(Math.floor(up / 60)).padStart(2, '0')}:${String(up % 60).padStart(2, '0')}`);
    fpsFrames = 0; fpsSince = now;
    /* Adaptive quality with hysteresis: step DOWN fast when lagging
       (<50fps twice), step back UP only after sustained 58+ so the
       resolution never oscillates. Cooldown after every change. */
    if (now > tierCooldownUntil) {
      if (fps < 50 && dprTier < DPR_TIERS.length - 1) {
        // Clearly lagging (<42) steps down at once; borderline needs two.
        if (fps < 42 || ++lowFpsStreak >= 2) { dprTier++; applyDprTier(); lowFpsStreak = 0; }
        highFpsStreak = 0;
      } else if (fps >= 58 && dprTier > 0) {
        if (++highFpsStreak >= 6) { dprTier--; applyDprTier(); highFpsStreak = 0; }
        lowFpsStreak = 0;
      } else { lowFpsStreak = 0; highFpsStreak = 0; }
    }
  }

  if (!dragging && !pinchDown) {
    if (MODELS[currentIndex]?.idle === 'heroic') {
      /* suit presents front-facing heroic, gentle sway only */
      const target = Math.sin(now * 0.00042) * 0.40;
      view.rotY += (target - view.rotY) * Math.min(1, dt * 1.4);
      view.rotX += (0.03 - view.rotX) * Math.min(1, dt * 1.4);
    } else view.rotY += view.velY * dt;
  }
  for (const o of stage.children)
    if (o.userData.spinSpeed) o.rotation.y += o.userData.spinSpeed * dt;
  if (pinchFrozenScale !== null) view.scale = pinchFrozenScale;
  else view.scale += ((compressing ? 0.55 : view.targetScale) - view.scale) * Math.min(1, dt * 7);
  grabT += ((grabbingModel ? 1 : 0) - grabT) * Math.min(1, dt * 6);
  explodeT += ((exploded ? 1 : 0) - explodeT) * Math.min(1, dt * 4);

  if (current) {
    current.group.rotation.set(view.rotX, view.rotY, 0);
    /* Pinch-hold rotates only — never zooms/expands (sir's rule). */
    modelEnter = Math.min(1, modelEnter + dt * 1.7);
    const enterEase = 1 - Math.pow(1 - modelEnter, 3);
    /* Expand has no practical limit (sir's rule): gesture scale grows
       pass after pass. Past 2.6x growth is logarithmic but UNBOUNDED —
       keep pulling apart and you go inside the globe, cards inside
       with you; wireframe stays visible from within.
       The % readout still shows the true gesture scale. */
    const visualScale = view.scale <= 2.6 ? view.scale
      : 2.6 + 2.4 * Math.log1p(view.scale - 2.6);  // unlimited, inside globe
    current.group.scale.setScalar(
      visualScale * (current.baseScale || 1) *
      (0.72 + 0.28 * enterEase));
    current.group.rotation.y += (1 - enterEase) * 0.9 * modelEnterDir; // sweep from swipe side
    current.group.position.y = (current.baseY || 0) + Math.sin(now * 0.0009) * 0.07;
    const targetX = weatherOpen ? -0.85 : 0;      // make room for the card
    modelBaseX += (targetX - modelBaseX) * Math.min(1, dt * 2.6);
    current.group.position.x = modelBaseX + (1 - enterEase) * 1.6 * modelEnterDir;
    current.live?.tick(dt);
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
          announceLine('Suit assembled, sir.');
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
  setText(telEls['stat-rot'], `${Math.round(THREE.MathUtils.radToDeg(view.rotY) % 360)}°`);
  setText(telEls['stat-scale'], `${Math.round(view.scale * 100)}%`);

  /* Living layer: gesture activity drives glow energy; fingertip
     (or pointer) parts the motes, tilts nearby cards, parallaxes. */
  const phaseEnergy = pinchDown || expandMode
    ? 0.65 + Math.sin(now * 0.008) * 0.2
    : 0.3 + Math.sin(now * 0.004) * 0.08;
  if (!cursorEl.hidden) {
    pointerWorld.x = (cursor.x / innerWidth - .5) * 7.2;
    pointerWorld.y = (0.5 - cursor.y / innerHeight) * 4.4;
    pointerWorld.active = true;
  }
  updateMotes(dt, now, phaseEnergy);
  coreLight.intensity = 10 + phaseEnergy * 16;
  if (current?.pulse)
    for (const p of current.pulse)
      p.mat.opacity = Math.min(1, p.base * (0.72 + phaseEnergy * 0.55));
  camera.position.x += ((pointerWorld.active ? pointerWorld.x * 0.055 : 0)
    - camera.position.x) * Math.min(1, dt * 2.2);
  camera.position.y += ((0.15 + (pointerWorld.active ? pointerWorld.y * 0.04 : 0))
    - camera.position.y) * Math.min(1, dt * 2.2);
  camera.lookAt(0, 0.05, 0);

  stepCards(dt);
  cursor.x += (cursor.tx - cursor.x) * Math.min(1, dt * 40);
  cursor.y += (cursor.ty - cursor.y) * Math.min(1, dt * 40);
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
