import * as THREE from 'three';
import { CITIES, latLonToVec3, subsolarPoint } from './live.js';

/* Film holograms: glowing wireframe/energy forms, NOT solid metal.
   Every form is an additive wireframe mesh over a faint translucent
   energy fill — cyan/teal body light, gold/coral accents preserved. */
export const CYAN = 0x7fd4ea, TEAL = 0xbfeaf5, GOLD = 0xd9a441,
             VIOLET = 0x5a7d99, CORAL = 0xc96a4a, BLUE = 0x2e5f7d;
const STEEL = 0x8fa3ad, GUN = 0x2b343b, DARK = 0x141a1f,
      COPPER = 0xb87333, BRASS = 0xc9973f;

const matCache = new Map();
/* Map any authored colour to hologram light: neutrals/darks become
   cyan body-light; saturated accents (gold, red, copper) stay as
   glowing accents, lifted to film brightness. */
function holoColor(color) {
  const c = new THREE.Color(color), hsl = {};
  c.getHSL(hsl);
  if (hsl.s < 0.28) return new THREE.Color(0x3fa9cf);
  return new THREE.Color().setHSL(hsl.h, Math.min(1, hsl.s + 0.2), 0.48);
}
function metalMat(color, rough = 0.3, metalness = 0.92, emissive = 0.04) {
  const key = `wire|${color}`;
  if (!matCache.has(key)) {
    const m = new THREE.MeshBasicMaterial({
      color: holoColor(color), wireframe: true, transparent: true,
      opacity: 0.09, depthWrite: false,
      blending: THREE.AdditiveBlending, side: THREE.FrontSide });
    m.userData.holo = true;
    matCache.set(key, m);
  }
  return matCache.get(key);
}
function fillMat(color) {
  const key = `fill|${color}`;
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshBasicMaterial({
    color: holoColor(color), transparent: true, opacity: 0.012,
    depthWrite: false, blending: THREE.AdditiveBlending,
    side: THREE.FrontSide }));
  return matCache.get(key);
}
const glowMat = (color, opacity) => new THREE.MeshBasicMaterial({
  color, transparent: true, opacity, depthWrite: false,
  blending: THREE.AdditiveBlending });

let glowTex = null;
function glowSprite(parent, x, y, z, scale, color = CYAN, opacity = 0.35, pulse = null) {
  if (!glowTex) {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, 'rgba(255,255,255,.45)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
    glowTex = new THREE.CanvasTexture(c);
  }
  const m = new THREE.SpriteMaterial({ map: glowTex, color, transparent: true,
    opacity, depthWrite: false, blending: THREE.AdditiveBlending });
  const s = new THREE.Sprite(m);
  s.position.set(x, y, z); s.scale.set(scale, scale, 1);
  parent.add(s);
  if (pulse) pulse.push({ mat: m, base: opacity });
  return s;
}
function mesh(parent, geo, color, x = 0, y = 0, z = 0, rough = 0.3) {
  const m = new THREE.Mesh(geo, metalMat(color, rough));
  m.position.set(x, y, z); parent.add(m);
  const fill = new THREE.Mesh(geo, fillMat(color));  // energy volume
  m.add(fill);
  return m;
}
function plate(parent, pts, depth, color, x = 0, y = 0, z = 0, rough = 0.3) {
  const s = new THREE.Shape();
  pts.forEach(([px, py], i) => i ? s.lineTo(px, py) : s.moveTo(px, py));
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true,
    bevelThickness: Math.min(0.035, depth * 0.35), bevelSize: 0.025,
    bevelSegments: 2, curveSegments: 8 });
  geo.translate(0, 0, -depth / 2);
  return mesh(parent, geo, color, x, y, z, rough);
}
function tube(parent, pts, color, r = 0.01, opacity = 0.9) {
  const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)));
  const m = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, r, 6),
    opacity >= 1 ? metalMat(color, 0.35) : glowMat(color, opacity));
  parent.add(m); return m;
}
function torus(parent, r, tubeR, color, x = 0, y = 0, z = 0, rough = 0.25) {
  return mesh(parent, new THREE.TorusGeometry(r, tubeR, 8, 64), color, x, y, z, rough);
}
function points(parent, positions, color, size = 0.03, opacity = 0.7) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const p = new THREE.Points(g, new THREE.PointsMaterial({ color, size,
    transparent: true, opacity, depthWrite: false,
    blending: THREE.AdditiveBlending }));
  parent.add(p); return p;
}
const seeded = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/* Merge static meshes by material: detailed geometry, few draw calls. */
function mergeStatic(root, keep = new Set()) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const byMat = new Map(), remove = [];
  root.traverse(o => {
    if (!o.isMesh || keep.has(o)) return;
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry;
    const pos = g.attributes.position.array, nor = g.attributes.normal?.array;
    const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    const nm = new THREE.Matrix3().getNormalMatrix(m);
    const v = new THREE.Vector3(), out = new Float32Array(pos.length);
    const nout = nor ? new Float32Array(nor.length) : null;
    for (let i = 0; i < pos.length; i += 3) {
      v.fromArray(pos, i).applyMatrix4(m); v.toArray(out, i);
      if (nout) { v.fromArray(nor, i).applyMatrix3(nm).normalize(); v.toArray(nout, i); }
    }
    if (!byMat.has(o.material)) byMat.set(o.material, []);
    byMat.get(o.material).push({ out, nout }); remove.push(o);
  });
  remove.forEach(o => o.parent?.remove(o));
  for (const [mat, chunks] of byMat) {
    const total = chunks.reduce((n, c) => n + c.out.length, 0);
    const arr = new Float32Array(total), narr = new Float32Array(total);
    let off = 0;
    for (const c of chunks) {
      arr.set(c.out, off); if (c.nout) narr.set(c.nout, off); off += c.out.length;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(narr, 3));
    const m = new THREE.Mesh(g, mat); m.frustumCulled = false; root.add(m);
  }
  return root;
}

/* ---------- ARC REACTOR: machined housing, copper coils, live core --- */
function arcReactor() {
  const g = new THREE.Group(), spin = [], pulse = [];
  // lathe-turned outer housing (front profile)
  const profile = [[0.62,-0.16],[1.02,-0.16],[1.16,-0.06],[1.20,0.08],
    [1.12,0.20],[0.96,0.24],[0.72,0.20],[0.64,0.08]].map(p => new THREE.Vector2(...p));
  const housing = mesh(g, new THREE.LatheGeometry(profile, 48), 0x5d6d78, 0, 0, 0, 0.3);
  housing.rotation.x = Math.PI / 2;
  torus(g, 1.18, 0.035, BRASS, 0, 0, 0.10, 0.22);
  torus(g, 0.66, 0.028, GUN, 0, 0, 0.16, 0.35);
  // ten copper coil blocks seated in the housing, with steel caps + bolts
  for (let k = 0; k < 10; k++) {
    const a = k / 10 * Math.PI * 2, holder = new THREE.Group();
    holder.rotation.z = a; g.add(holder);
    plate(holder, [[-0.13,0.70],[0.13,0.70],[0.17,1.02],[-0.17,1.02]], 0.16, COPPER, 0, 0, 0.20, 0.38);
    for (let w = 0; w < 3; w++)
      tube(holder, [[-0.145,0.78+w*0.09,0.30],[0,0.80+w*0.09,0.33],[0.145,0.78+w*0.09,0.30]], BRASS, 0.012, 1);
    mesh(holder, new THREE.CylinderGeometry(0.035,0.035,0.05,12), DARK, 0, 1.08, 0.30, 0.4)
      .rotation.x = Math.PI / 2;
  }
  // rotating inner ring with teeth
  const inner = new THREE.Group(); g.add(inner);
  torus(inner, 0.52, 0.045, BRASS, 0, 0, 0.10, 0.22);
  for (let k = 0; k < 24; k++) {
    const a = k / 24 * Math.PI * 2;
    const tooth = mesh(inner, new THREE.BoxGeometry(0.045,0.10,0.07),
      k % 2 ? STEEL : COPPER, Math.cos(a)*0.52, Math.sin(a)*0.52, 0.10, 0.3);
    tooth.rotation.z = a + Math.PI / 2;
  }
  spin.push({ o: inner, axis: 'z', speed: 0.55 });
  // core: bright disc, triangular lattice, glow
  const coreMat = glowMat(0xe8fbff, 0.98);
  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.40,0.40,0.06,48), coreMat);
  core.rotation.x = Math.PI / 2; core.position.z = 0.10; g.add(core);
  pulse.push({ mat: coreMat, base: 0.98 });
  for (let k = 0; k < 3; k++) {
    const a = k / 3 * Math.PI * 2 - Math.PI / 2;
    tube(g, [[0,0,0.16],[Math.cos(a)*0.36,Math.sin(a)*0.36,0.16]], CYAN, 0.016, 0.95);
  }
  torus(g, 0.24, 0.014, CYAN, 0, 0, 0.16, 0.2);
  glowSprite(g, 0, 0, 0.28, 1.9, CYAN, 0.42, pulse);
  glowSprite(g, 0, 0, 0.05, 3.4, 0x3d8fb8, 0.16, pulse);
  // gimbal rings with joint housings
  [[1.48, STEEL, 'x', 0.35, 0.5], [1.68, BRASS, 'y', -0.26, 1.1]].forEach(([r,c,axis,speed,tilt]) => {
    const holder = new THREE.Group(), ringM = torus(holder, r, 0.022, c, 0, 0, 0, 0.22);
    ringM.rotation.x = tilt;
    for (let k = 0; k < 4; k++) {
      const a = k / 4 * Math.PI * 2;
      const j = mesh(holder, new THREE.SphereGeometry(0.07,16,12), GUN,
        Math.cos(a)*r, Math.sin(a)*r, 0, 0.3);
      j.rotation.x = tilt;
    }
    g.add(holder); spin.push({ o: holder, axis, speed });
  });
  const rnd = seeded(12345), dust = [];
  for (let i = 0; i < 520; i++) {
    const a = rnd()*Math.PI*2, r = 1.35 + rnd()*0.85;
    dust.push(Math.cos(a)*r, Math.sin(a)*r, (rnd()-0.5)*0.9);
  }
  const p = points(g, dust, TEAL, 0.026, 0.55);
  spin.push({ o: p, axis: 'z', speed: 0.07 });
  mergeStatic(g, new Set(spin.map(s => s.o)));
  return { group: g, spin, explode: null, pulse };
}

/* ---------- EARTH GLOBE: solid planet, atmosphere, city lights ------ */
function earthGlobe() {
  const g = new THREE.Group(), spin = [], pulse = [], R = 1.55;
  const planet = new THREE.Group(); g.add(planet);
  mesh(planet, new THREE.SphereGeometry(R, 24, 16), 0x10344d, 0, 0, 0, 0.42);
  // continent masses: clustered raised points + gold city lights
  const rnd = seeded(777), land = [], cities = [];
  const blobs = Array.from({length: 14}, () => [rnd()*Math.PI*2, Math.acos(2*rnd()-1), 0.35+rnd()*0.5]);
  for (let i = 0; i < 2400; i++) {
    const th = rnd()*Math.PI*2, ph = Math.acos(2*rnd()-1);
    let inside = false;
    for (const [bt,bp,br] of blobs) {
      const d = Math.acos(Math.min(1, Math.sin(ph)*Math.sin(bp)*Math.cos(th-bt)+Math.cos(ph)*Math.cos(bp)));
      if (d < br) { inside = true; break; }
    }
    if (!inside) continue;
    const x = R*Math.sin(ph)*Math.cos(th), y = R*Math.cos(ph), z = R*Math.sin(ph)*Math.sin(th);
    land.push(x*1.004, y*1.004, z*1.004);
    if (rnd() < 0.05) cities.push(x*1.012, y*1.012, z*1.012);
  }
  points(planet, land, 0x2fae8f, 0.02, 0.42);
  points(planet, cities, GOLD, 0.026, 0.55);
  // graticule: thin lat/long lines only
  for (let i = 1; i < 6; i++) {
    const y = R*Math.cos(i/6*Math.PI), r = R*Math.sin(i/6*Math.PI);
    const lat = torus(planet, r, 0.004, CYAN, 0, y, 0, 0.4);
    lat.rotation.x = Math.PI/2; lat.material = glowMat(CYAN, 0.10); lat.children.forEach(c => c.visible = false);
  }
  for (let i = 0; i < 8; i++) {
    const lon = torus(planet, R*1.002, 0.004, CYAN, 0, 0, 0, 0.4);
    lon.rotation.y = i/8*Math.PI; lon.material = glowMat(CYAN, 0.08); lon.children.forEach(c => c.visible = false);
  }
  // atmosphere fresnel shell
  const atmo = new THREE.Mesh(new THREE.SphereGeometry(R*1.14, 48, 32),
    new THREE.ShaderMaterial({
      vertexShader: 'varying vec3 vN; void main(){ vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'varying vec3 vN; void main(){ float f = pow(1.0 - abs(vN.z), 2.6); gl_FragColor = vec4(vec3(0.18,0.52,0.78), f * 0.18); }',
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.BackSide }));
  g.add(atmo);
  glowSprite(g, 0, 0, -0.4, 3.6, 0x1d6f9e, 0.08, pulse);
  const planetSpin = { o: planet, axis: 'y', speed: 0.10 };
  spin.push(planetSpin);
  // data arcs with travelling pulses
  for (let i = 0; i < 8; i++) {
    const a = new THREE.Vector3().randomDirection().multiplyScalar(R*1.01);
    const b = new THREE.Vector3().randomDirection().multiplyScalar(R*1.01);
    const mid = a.clone().add(b).multiplyScalar(0.5).normalize()
      .multiplyScalar(R*(1.28+rnd()*0.3));
    const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(56)),
      new THREE.LineBasicMaterial({ color: i%2?GOLD:CYAN, transparent: true, opacity: 0.38 }));
    g.add(line);
    const pulseM = mesh(g, new THREE.SphereGeometry(0.028,10,8), GOLD, 0,0,0, 0.2);
    glowSprite(pulseM, 0, 0, 0, 0.22, GOLD, 0.16, pulse);
    spin.push({ o: pulseM, curve, speed: 0.10+rnd()*0.12, offset: rnd() });
  }
  // orbital ring + detailed satellite
  const orbit = new THREE.Group(); orbit.rotation.x = 1.15; orbit.rotation.z = 0.35; g.add(orbit);
  const oring = torus(orbit, 2.05, 0.012, STEEL, 0, 0, 0, 0.25);
  oring.material = glowMat(CYAN, 0.12); oring.children.forEach(c => c.visible = false);
  const sat = new THREE.Group(); sat.position.set(2.05, 0, 0); orbit.add(sat);
  mesh(sat, new THREE.CylinderGeometry(0.07,0.07,0.22,16), BRASS, 0,0,0, 0.25).rotation.z = Math.PI/2;
  [-1,1].forEach(s => {
    const panel = plate(sat, [[-0.20,-0.09],[0.20,-0.09],[0.20,0.09],[-0.20,0.09]], 0.015, 0x1c4d7a, 0, s*0.24, 0, 0.35);
    panel.rotation.x = Math.PI/2;
  });
  glowSprite(sat, 0, 0, 0.1, 0.4, CYAN, 0.5, pulse);
  spin.push({ o: orbit, axis: 'z', speed: 0.22 });
  /* LIVE layer: real city markers, day/night terminator, ISS.
     Markers sit in planet-local lat/lon space and rotate with it. */
  planet.rotation.y = -77.2 * Math.PI / 180;   // Delhi faces sir first
  const label = (text, color, scale) => {
    const c = document.createElement('canvas'); c.width = 256; c.height = 64;
    const x = c.getContext('2d');
    x.font = '600 30px "Segoe UI", sans-serif'; x.textAlign = 'center';
    x.fillStyle = color; x.fillText(text.toUpperCase(), 128, 42);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: new THREE.CanvasTexture(c), transparent: true, opacity: 0.92,
      depthWrite: false }));
    sp.scale.set(scale, scale / 4, 1); return sp;
  };
  const cityMarkers = [];
  CITIES.forEach(city => {
    const v = latLonToVec3(city.lat, city.lon, R * 1.02);
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8),
      glowMat(GOLD, 0.95));
    dot.position.set(v.x, v.y, v.z); planet.add(dot);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.006, 6, 24),
      glowMat(GOLD, 0.55));
    ring.position.copy(dot.position);
    ring.lookAt(v.x * 2, v.y * 2, v.z * 2); planet.add(ring);
    const lb = label(city.name, '#ffd166', 0.62);
    const lv = latLonToVec3(city.lat, city.lon, R * 1.16);
    lb.position.set(lv.x, lv.y, lv.z); planet.add(lb);
    cityMarkers.push({ kind: 'city', name: city.name, lat: city.lat,
      lon: city.lon, obj: dot, ring, label: lb });
  });
  // terminator: night hemisphere dimmed, dawn/dusk rim warm
  const termMat = new THREE.ShaderMaterial({
    uniforms: { sunDir: { value: new THREE.Vector3(0, 0, 1) } },
    vertexShader: 'varying vec3 vN; void main(){ vN = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `varying vec3 vN; uniform vec3 sunDir;
      void main(){ float d = dot(normalize(vN), normalize(sunDir));
        float night = smoothstep(0.12, -0.25, d);
        float rim = pow(1.0 - abs(d), 6.0);
        vec3 col = mix(vec3(0.0), vec3(0.01,0.03,0.10), night)
                 + vec3(0.85,0.42,0.14) * rim * 0.35;
        gl_FragColor = vec4(col, night * 0.55 + rim * 0.30); }`,
    transparent: true, depthWrite: false });
  const terminator = new THREE.Mesh(
    new THREE.SphereGeometry(R * 1.008, 48, 32), termMat);
  planet.add(terminator);
  const sunGlow = glowSprite(planet, 0, 0, R * 1.3, 0.9, 0xffd166, 0.5, pulse);
  // ISS marker + label, moved by live data
  const iss = new THREE.Group(); planet.add(iss);
  const issBody = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.035, 0.035),
    glowMat(0xeafcff, 0.98)); iss.add(issBody);
  [-1, 1].forEach(sd => {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.005, 0.07),
      glowMat(CYAN, 0.8));
    wing.position.x = sd * 0.14; iss.add(wing);
  });
  glowSprite(iss, 0, 0, 0, 0.42, CYAN, 0.55, pulse);
  const issLabel = label('ISS · LIVE', '#bfeaf5', 0.7);
  issLabel.position.y = 0.16; iss.add(issLabel);
  iss.visible = false;
  let focusTarget = null;   // {rotY, rotX} while a city/ISS is selected
  let hoverSlow = 0, spinFactor = 1;  // finger near a city -> globe holds still
  let hoverName = null, selectedName = null, liveT = 0;
  const live = {
    markers() {
      const out = [...cityMarkers];
      if (iss.visible) out.push({ kind: 'iss', name: 'ISS', obj: iss,
        ring: null, label: issLabel });
      return out;
    },
    /* Rotate the planet so lat/lon faces sir and hold it there
       (auto-spin pauses) until clearFocus() resumes the revolve. */
    focus(lat, lon) {
      planetSpin.speed = 0; hoverSlow = 0;
      const wantY = -lon * Math.PI / 180;
      const cur = planet.rotation.y;
      const wrapped = cur + Math.atan2(Math.sin(wantY - cur),
                                       Math.cos(wantY - cur));
      focusTarget = { rotY: wrapped,
        rotX: Math.max(-0.85, Math.min(0.85, lat * Math.PI / 180)) };
    },
    clearFocus() { focusTarget = null; hoverSlow = 0; },
    get focused() { return focusTarget !== null; },
    setSelected(name) {
      selectedName = name;
      for (const m of cityMarkers) {
        const on = m.name === name;
        m.ring.scale.setScalar(on ? 2.1 : 1);
        m.obj.scale.setScalar(on ? 1.9 : 1);
        m.label.material.opacity = on ? 1 : 0.75;
        m.label.scale.set(on ? 0.85 : 0.62, (on ? 0.85 : 0.62) / 4, 1);
      }
      iss.scale.setScalar(name === 'ISS' ? 1.6 : 1);
    },
    /* Hovering a city (slow=1) stops the revolve so sir can pinch /
       dwell it; approaching eases the spin down. Released on leave. */
    setHover(name, slow = 0) {
      hoverSlow = Math.max(0, Math.min(1, slow));
      hoverName = name;
    },
    tick(dt) {
      liveT += dt;
      /* Obvious hover reaction (sir: cities gave NO reaction):
         hovered ring PULSES big, dot swells, label brightens and
         grows — visible even while the globe is still slowing. */
      for (const m of cityMarkers) {
        const hov = m.name === hoverName && m.name !== selectedName;
        const sel = m.name === selectedName;
        const pulse = 2.3 + Math.sin(liveT * 7) * 0.55;
        m.ring.scale.setScalar(sel ? 2.1 : hov ? pulse : 1);
        m.obj.scale.setScalar(sel ? 1.9 : hov ? 2.2 : 1);
        m.label.material.opacity = sel || hov ? 1 : 0.75;
        const ls = sel ? 0.85 : hov ? 0.92 : 0.62;
        m.label.scale.set(ls, ls / 4, 1);
      }
      iss.scale.setScalar(hoverName === 'ISS' && selectedName !== 'ISS'
        ? 1.9 + Math.sin(liveT * 7) * 0.25
        : selectedName === 'ISS' ? 1.6 : 1);
      // Ease spin toward hover target: full stop near a city, full
      // revolve otherwise. Focus (selected city) always holds.
      const target = focusTarget ? 0 : 1 - hoverSlow;
      spinFactor += (target - spinFactor) *
        Math.min(1, dt * (target < spinFactor ? 14 : 3)); // stop NOW
      if (Math.abs(target - spinFactor) < 0.01) spinFactor = target;
      planetSpin.speed = 0.10 * spinFactor;
      const k = Math.min(1, dt * 3.2);
      if (focusTarget) {
        planet.rotation.y += (focusTarget.rotY - planet.rotation.y) * k;
        planet.rotation.x += (focusTarget.rotX - planet.rotation.x) * k;
      } else if (planet.rotation.x !== 0)
        planet.rotation.x += (0 - planet.rotation.x) * k;
    },
    setSun(lat, lon) {
      const v = latLonToVec3(lat, lon, 1);
      termMat.uniforms.sunDir.value.set(v.x, v.y, v.z);
      const sv = latLonToVec3(lat, lon, R * 1.3);
      sunGlow.position.set(sv.x, sv.y, sv.z);
    },
    setISS(lat, lon) {
      const v = latLonToVec3(lat, lon, R * 1.20);
      iss.position.set(v.x, v.y, v.z);
      iss.lookAt(v.x * 2, v.y * 2, v.z * 2);
      iss.visible = true;
    },
  };
  const sun0 = subsolarPoint(); live.setSun(sun0.lat, sun0.lon);
  return { group: g, spin, explode: null, pulse, live };
}

/* ---------- IRON SUIT: sculpted armour plates, gunmetal joints ------- */
function ironSuit() {
  const g = new THREE.Group(), spin = [], parts = [], pulse = [];
  const RED = 0x9e1420, DEEP = 0x5c0a12, BRIGHT = 0xc22418;
  const part = dir => {
    const grp = new THREE.Group();
    grp.userData.home = grp.position.clone();
    grp.userData.dir = new THREE.Vector3(...dir);
    g.add(grp); parts.push(grp); return grp;
  };
  const ignite = { eyes: [], reactor: [] };
  const uniqueGlow = (color, opacity) => glowMat(color, opacity);

  /* HELMET */
  const helmet = part([0, 1.1, 0]);
  const shell = mesh(helmet, new THREE.SphereGeometry(0.37, 40, 28), RED, 0, 1.64, -0.06, 0.26);
  shell.scale.set(1.02, 1.16, 1.06);
  const fp = new THREE.Shape();
  fp.moveTo(-0.255,0.30);
  fp.bezierCurveTo(-0.30,0.16,-0.285,0.02,-0.24,-0.10);
  fp.bezierCurveTo(-0.20,-0.22,-0.15,-0.33,-0.085,-0.385);
  fp.lineTo(0.085,-0.385);
  fp.bezierCurveTo(0.15,-0.33,0.20,-0.22,0.24,-0.10);
  fp.bezierCurveTo(0.285,0.02,0.30,0.16,0.255,0.30);
  fp.bezierCurveTo(0.14,0.375,-0.14,0.375,-0.255,0.30);
  const faceGeo = new THREE.ExtrudeGeometry(fp, { depth: 0.16, bevelEnabled: true,
    bevelThickness: 0.05, bevelSize: 0.04, bevelSegments: 3, curveSegments: 20 });
  mesh(helmet, faceGeo, GOLD, 0, 1.63, 0.15, 0.24);
  // brow, cheek and jaw seams; crown plate; ear pods; mouth grille
  tube(helmet, [[-0.26,1.87,0.38],[-0.12,1.92,0.43],[0.12,1.92,0.43],[0.26,1.87,0.38]], DEEP, 0.012, 1);
  [-1,1].forEach(s => {
    tube(helmet, [[s*0.25,1.79,0.37],[s*0.235,1.58,0.42],[s*0.17,1.38,0.40],[s*0.10,1.27,0.36]], DEEP, 0.009, 1);
    plate(helmet, [[0,-0.16],[s*0.10,-0.05],[s*0.09,0.14],[0,0.18]], 0.05, BRIGHT, s*0.20, 1.50, 0.34, 0.28);
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.20,0.055,0.03), uniqueGlow(0xeafcff, 1));
    ignite.eyes.push({ mat: eye.material, base: 1 });
    eye.position.set(s*0.138, 1.725, 0.48); eye.rotation.z = -s*0.22; helmet.add(eye);
    glowSprite(helmet, s*0.138, 1.725, 0.48, 0.34, CYAN, 0.35, pulse);
    const ear = mesh(helmet, new THREE.CylinderGeometry(0.09,0.09,0.08,24), GOLD, s*0.35, 1.62, 0, 0.25);
    ear.rotation.z = Math.PI/2;
    mesh(helmet, new THREE.CylinderGeometry(0.045,0.045,0.10,16), GUN, s*0.36, 1.62, 0, 0.35)
      .rotation.z = Math.PI/2;
  });
  const crown = mesh(helmet, new THREE.SphereGeometry(0.38,40,18,0,Math.PI*2,0,1.02), BRIGHT, 0,1.67,-0.04, 0.24);
  crown.scale.set(1.02,1.12,1.06);
  tube(helmet, [[0,2.06,0.18],[0,2.10,-0.08],[0,1.98,-0.34]], GOLD, 0.011, 1);
  [-0.03,0,0.03].forEach(dy =>
    mesh(helmet, new THREE.BoxGeometry(0.17,0.014,0.02), DARK, 0, 1.345+dy, 0.42, 0.5));

  /* NECK */
  const neck = part([0,0.5,0]);
  [1.23,1.16,1.09].forEach((y,i) => {
    const r = torus(neck, 0.175-i*0.014, 0.028, i%2?GOLD:GUN, 0, y, 0, 0.3);
    r.rotation.x = Math.PI/2;
  });

  /* TORSO: extruded chest plate over tapered core, segmented abs */
  const torso = part([0,0,-0.7]);
  const core = mesh(torso, new THREE.CylinderGeometry(0.50,0.32,1.10,32,2), DEEP, 0,0.58,-0.04, 0.34);
  core.scale.set(1.38,1,0.66);
  plate(torso, [[-0.66,1.12],[-0.30,1.22],[0.30,1.22],[0.66,1.12],[0.60,0.72],
    [0.34,0.52],[-0.34,0.52],[-0.60,0.72]], 0.20, RED, 0, 0, 0.16, 0.25);
  [-1,1].forEach(s => {
    plate(torso, [[0,0.18],[s*0.34,0.10],[s*0.38,-0.14],[s*0.10,-0.24],[0,-0.16]],
      0.10, BRIGHT, s*0.28, 0.88, 0.30, 0.26);
    tube(torso, [[s*0.05,1.10,0.38],[s*0.38,1.04,0.36],[s*0.60,0.84,0.26]], GOLD, 0.011, 1);
    plate(torso, [[-0.11,0.24],[0.11,0.24],[0.08,-0.24],[-0.08,-0.24]], 0.09,
      GOLD, s*0.38, 0.20, 0.22, 0.28).rotation.z = -s*0.12;
    glowSprite(torso, s*0.52, 1.04, 0.38, 0.22, CYAN, 0.4, pulse);
  });
  for (let i = 0; i < 3; i++)
    plate(torso, [[-0.30,0.085],[0.30,0.085],[0.26,-0.085],[-0.26,-0.085]], 0.10,
      i%2?DEEP:RED, 0, 0.36-i*0.20, 0.20, 0.28);
  tube(torso, [[0,0.50,0.32],[0,0.18,0.30],[0,-0.10,0.24]], GOLD, 0.009, 1);

  /* REACTOR (own part for suit-up docking) */
  const reactor = part([0,0.15,2.0]);
  torus(reactor, 0.20, 0.035, BRASS, 0, 0.86, 0.34, 0.22);
  torus(reactor, 0.155, 0.018, STEEL, 0, 0.86, 0.37, 0.25);
  const rCore = new THREE.Mesh(new THREE.CylinderGeometry(0.135,0.135,0.05,36),
    uniqueGlow(0xe8fbff, 0.98));
  rCore.rotation.x = Math.PI/2; rCore.position.set(0,0.86,0.36); reactor.add(rCore);
  ignite.reactor.push({ mat: rCore.material, base: 0.98 });
  for (let k = 0; k < 10; k++) {
    const a = k/10*Math.PI*2;
    mesh(reactor, new THREE.BoxGeometry(0.04,0.04,0.05), COPPER,
      Math.cos(a)*0.178, 0.86+Math.sin(a)*0.178, 0.36, 0.35).rotation.z = a;
  }
  glowSprite(reactor, 0, 0.86, 0.46, 0.85, CYAN, 0.45, pulse);

  /* PELVIS */
  const pelvis = part([0,-0.4,-0.7]);
  const pel = mesh(pelvis, new THREE.CylinderGeometry(0.42,0.33,0.42,28), GOLD, 0,-0.18,0, 0.28);
  pel.scale.set(1.22,1,0.68);
  plate(pelvis, [[-0.42,0.06],[0.42,0.06],[0.30,-0.24],[0,-0.34],[-0.30,-0.24]],
    0.12, RED, 0, -0.10, 0.20, 0.27);

  /* ARMS + LEGS: layered shells, tapered limbs, gauntlets, fingers */
  [-1,1].forEach(s => {
    const arm = part([s*1.5,0.35,0]);
    const pauldron = mesh(arm, new THREE.SphereGeometry(0.40,36,22,0,Math.PI*2,0,1.9),
      RED, s*0.86,1.10,0, 0.24);
    pauldron.scale.set(1.02,0.72,0.98); pauldron.rotation.z = -s*0.35;
    const pauldron2 = mesh(arm, new THREE.SphereGeometry(0.30,32,18,0,Math.PI*2,0,1.9),
      GOLD, s*0.90,0.90,0.02, 0.26);
    pauldron2.scale.set(1.1,0.7,1.0); pauldron2.rotation.z = -s*0.3;
    const upper = mesh(arm, new THREE.CylinderGeometry(0.20,0.14,0.86,28), DEEP, s*1.00,0.42,0, 0.3);
    upper.rotation.z = s*0.17;
    plate(arm, [[-0.13,0.34],[0.13,0.34],[0.10,-0.34],[-0.10,-0.34]], 0.08,
      RED, s*1.00,0.46,0.15, 0.27).rotation.z = s*0.17;
    mesh(arm, new THREE.SphereGeometry(0.155,24,18), GOLD, s*1.08,-0.03,0.02, 0.26);
    const fore = mesh(arm, new THREE.CylinderGeometry(0.145,0.22,0.84,28), RED, s*1.15,-0.47,0.05, 0.25);
    fore.rotation.z = s*0.12;
    plate(arm, [[-0.12,0.32],[0.12,0.32],[0.16,-0.30],[-0.16,-0.30]], 0.08,
      BRIGHT, s*1.15,-0.44,0.20, 0.26).rotation.z = s*0.12;
    tube(arm, [[s*1.02,-0.18,0.24],[s*1.14,-0.48,0.28],[s*1.20,-0.76,0.24]], GOLD, 0.009, 1);
    // gauntlet hand + fingers + repulsor
    const hand = mesh(arm, new THREE.SphereGeometry(0.165,28,20), GOLD, s*1.21,-0.99,0.08, 0.26);
    hand.scale.set(0.92,1.15,0.92);
    for (let f = 0; f < 4; f++) {
      const finger = mesh(arm, new THREE.CapsuleGeometry(0.032,0.13,4,10),
        GOLD, s*1.21+(f-1.5)*0.07, -1.24, 0.10, 0.28);
      finger.rotation.z = (f-1.5)*0.10;
    }
    const thumb = mesh(arm, new THREE.CapsuleGeometry(0.034,0.11,4,10),
      GOLD, s*1.08,-1.10,0.14, 0.28);
    thumb.rotation.z = s*0.7;
    const rep = new THREE.Mesh(new THREE.CylinderGeometry(0.075,0.075,0.04,28),
      glowMat(0xe8fbff, 0.95));
    rep.rotation.x = Math.PI/2; rep.position.set(s*1.21,-0.99,0.24); arm.add(rep);
    glowSprite(arm, s*1.21,-0.99,0.32, 0.5, CYAN, 0.4, pulse);

    const leg = part([s*0.9,-1.1,0]);
    const thigh = mesh(leg, new THREE.CylinderGeometry(0.27,0.185,1.0,30), RED, s*0.34,-0.72,0, 0.27);
    thigh.rotation.z = s*0.03;
    plate(leg, [[-0.17,0.42],[0.17,0.42],[0.13,-0.42],[-0.13,-0.42]], 0.09,
      BRIGHT, s*0.34,-0.70,0.19, 0.26);
    const knee = mesh(leg, new THREE.CylinderGeometry(0.165,0.165,0.10,28), GOLD, s*0.36,-1.25,0.10, 0.25);
    knee.rotation.x = Math.PI/2;
    mesh(leg, new THREE.CylinderGeometry(0.17,0.225,0.98,30), DEEP, s*0.37,-1.75,0, 0.3);
    plate(leg, [[-0.14,0.40],[0.14,0.40],[0.17,-0.38],[-0.17,-0.38]], 0.09,
      RED, s*0.37,-1.72,0.18, 0.26);
    tube(leg, [[s*0.22,-0.38,0.26],[s*0.32,-0.95,0.28],[s*0.37,-1.50,0.27],[s*0.37,-2.05,0.24]], GOLD, 0.009, 1);
    plate(leg, [[-0.16,0.10],[0.16,0.10],[0.15,-0.08],[0.30,-0.14],[-0.16,-0.14]],
      0.5, RED, s*0.37,-2.28,0.10, 0.27).rotation.x = 0;
    const toe = mesh(leg, new THREE.SphereGeometry(0.155,24,16), GOLD, s*0.37,-2.34,0.38, 0.26);
    toe.scale.set(1,0.55,1.1);
    glowSprite(leg, s*0.37,-2.46,0.12, 0.55, 0xff8a3c, 0.28, pulse);
  });

  // dust + floor rings
  const rnd = seeded(98765), dust = [];
  for (let i = 0; i < 420; i++) {
    const a = rnd()*Math.PI*2, r = 0.9+rnd()*1.2;
    dust.push(Math.cos(a)*r, -2.3+rnd()*4.5, Math.sin(a)*r*0.65);
  }
  const p = points(g, dust, GOLD, 0.024, 0.4);
  spin.push({ o: p, axis: 'y', speed: 0.045 });
  const halo = torus(g, 1.95, 0.016, CYAN, 0, -2.52, 0, 0.3);
  halo.rotation.x = Math.PI/2; halo.material = glowMat(CYAN, 0.5);
  const halo2 = torus(g, 1.6, 0.012, GOLD, 0, -2.44, 0, 0.3);
  halo2.rotation.x = Math.PI/2; halo2.material = glowMat(GOLD, 0.4);
  spin.push({ o: halo, axis: 'z', speed: 0.2 }, { o: halo2, axis: 'z', speed: -0.3 });

  // suit-up silhouette + HUD rings (fx contract preserved)
  const silhouetteMat = glowMat(CYAN, 0); silhouetteMat.wireframe = true;
  const silhouette = new THREE.Group();
  const sil = (geo,x,y,z,sx=1,sy=1,sz=1,rz=0) => {
    const m = new THREE.Mesh(geo, silhouetteMat);
    m.position.set(x,y,z); m.scale.set(sx,sy,sz); m.rotation.z = rz;
    silhouette.add(m);
  };
  sil(new THREE.SphereGeometry(0.37,18,13),0,1.64,0,1.04,1.14,1.04);
  sil(new THREE.CylinderGeometry(0.54,0.35,1.08,16,2),0,0.58,0,1.28,1,0.64);
  sil(new THREE.CylinderGeometry(0.42,0.34,0.42,14),0,-0.18,0,1.22,1,0.66);
  [-1,1].forEach(s => {
    sil(new THREE.CylinderGeometry(0.19,0.15,1.75,10),s*0.99,0,0.02,1,1,1,s*0.07);
    sil(new THREE.CylinderGeometry(0.25,0.20,1.95,12),s*0.36,-1.35,0,1,1,1,s*0.02);
  });
  mergeStatic(silhouette); silhouette.visible = false; g.add(silhouette);
  const hudRings = [];
  [[2.35,CYAN,0.55,0.5],[2.6,GOLD,-0.38,-0.35]].forEach(([r,color,tilt,speed]) => {
    const mat = glowMat(color, 0);
    const holder = new THREE.Group();
    const t = new THREE.Mesh(new THREE.TorusGeometry(r,0.012,8,96), mat);
    t.rotation.x = Math.PI/2+tilt; t.position.y = -0.25; holder.add(t);
    for (let k = 0; k < 36; k++) {
      const a = k/36*Math.PI*2;
      const tick = new THREE.Mesh(new THREE.BoxGeometry(0.018,k%6===0?0.15:0.07,0.018), mat);
      tick.position.set(Math.cos(a)*r, Math.sin(a)*r, 0);
      tick.rotation.z = a+Math.PI/2; t.add(tick);
    }
    mergeStatic(holder); g.add(holder);
    spin.push({ o: holder, axis: 'y', speed });
    hudRings.push({ mat, base: 0.45 });
  });

  const spinning = new Set(spin.map(s => s.o));
  parts.forEach(pg => mergeStatic(pg, spinning));
  g.scale.setScalar(0.92); g.position.y = 0.16;
  const fx = { setLevels({ reactor = 1, eyes = 1, silhouette: silLevel = 0, hud = 0 } = {}) {
    ignite.reactor.forEach(({mat,base}) => { mat.opacity = base*reactor; });
    ignite.eyes.forEach(({mat,base}) => { mat.opacity = base*eyes; });
    silhouetteMat.opacity = silLevel; silhouette.visible = silLevel > 0.01;
    hudRings.forEach(({mat,base}) => { mat.opacity = base*hud; });
  } };
  fx.setLevels({ hud: 0.22 });
  return { group: g, spin, explode: parts, fx, pulse };
}

/* ---------- QUORUM: machined server pods, curved replication links --- */
function quorumCluster() {
  const g = new THREE.Group(), spin = [], pulse = [], nodes = [];
  const names = ['A','B','C','D','E'];
  for (let i = 0; i < 5; i++) {
    const a = i/5*Math.PI*2 - Math.PI/2, leader = i === 1;
    const node = new THREE.Group();
    node.position.set(Math.cos(a)*1.58, Math.sin(a)*1.58, 0);
    // hexagonal machined housing + bevelled face plate + core window
    const housing = mesh(node, new THREE.CylinderGeometry(0.46,0.46,0.34,6),
      leader ? 0x6e5218 : GUN, 0,0,0, 0.3);
    housing.rotation.x = Math.PI/2; housing.rotation.z = Math.PI/6;
    const face = mesh(node, new THREE.CylinderGeometry(0.38,0.38,0.08,6),
      leader ? BRASS : STEEL, 0,0,0.18, 0.24);
    face.rotation.x = Math.PI/2; face.rotation.z = Math.PI/6;
    const win = new THREE.Mesh(new THREE.CylinderGeometry(0.17,0.17,0.05,32),
      glowMat(leader ? 0xffe2a8 : 0xd8f7ff, 0.95));
    win.rotation.x = Math.PI/2; win.position.z = 0.30; node.add(win);
    pulse.push({ mat: win.material, base: 0.95 });
    torus(node, 0.23, 0.02, leader ? GOLD : CYAN, 0, 0, 0.30, 0.25);
    for (let k = 0; k < 6; k++) {
      const ba = k/6*Math.PI*2 + Math.PI/6;
      mesh(node, new THREE.CylinderGeometry(0.028,0.028,0.05,10), DARK,
        Math.cos(ba)*0.33, Math.sin(ba)*0.33, 0.23, 0.4).rotation.x = Math.PI/2;
    }
    // status LEDs + antenna ring
    for (let k = 0; k < 3; k++)
      glowSprite(node, -0.12+k*0.12, -0.30, 0.26, 0.11, k===1?GOLD:CYAN, 0.55, pulse);
    const halo = torus(node, 0.60, 0.014, leader ? GOLD : CYAN, 0, 0, -0.05, 0.25);
    halo.material = glowMat(leader ? GOLD : CYAN, 0.55);
    spin.push({ o: halo, axis: 'z', speed: leader ? 0.9 : 0.5 });
    glowSprite(node, 0, 0, 0.34, leader ? 1.15 : 0.85, leader ? GOLD : CYAN, 0.32, pulse);
    // letter label sprite
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const ctx = c.getContext('2d');
    ctx.font = '300 72px "Segoe UI", sans-serif'; ctx.textAlign = 'center';
    ctx.textBaseline = 'middle'; ctx.fillStyle = leader ? '#ffd166' : '#bfeaf5';
    ctx.fillText(names[i], 64, 68);
    const label = new THREE.Sprite(new THREE.SpriteMaterial({
      map: new THREE.CanvasTexture(c), transparent: true, opacity: 0.95, depthWrite: false }));
    label.scale.set(0.34,0.34,1); label.position.set(0, 0.68, 0.1); node.add(label);
    node.userData = { name: names[i], leader };
    g.add(node); nodes.push(node);
  }
  // curved links (tubes, not hairlines)
  for (let i = 0; i < 5; i++) for (let j = i+1; j < 5; j++) {
    const a = nodes[i].position, b = nodes[j].position;
    const mid = a.clone().add(b).multiplyScalar(0.5); mid.z = -0.45;
    const curve = new THREE.QuadraticBezierCurve3(a.clone(), mid, b.clone());
    const link = new THREE.Mesh(new THREE.TubeGeometry(curve, 28, 0.012, 6),
      glowMat(i===1||j===1 ? GOLD : CYAN, i===1||j===1 ? 0.5 : 0.28));
    g.add(link);
  }
  for (let k = 0; k < 4; k++) {
    const target = nodes[[0,2,3,4][k]];
    const a = nodes[1].position.clone(), b = target.position.clone();
    const mid = a.clone().add(b).multiplyScalar(0.5); mid.z = 0.35;
    const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
    const packet = mesh(g, new THREE.SphereGeometry(0.055,14,10), GOLD, 0,0,0, 0.2);
    glowSprite(packet, 0, 0, 0, 0.42, GOLD, 0.55, pulse);
    spin.push({ o: packet, curve, speed: 0.32, offset: k*0.25 });
  }
  // central consensus core: lathe hub + rotating ring
  const hubProfile = [[0.08,-0.22],[0.30,-0.18],[0.38,0],[0.30,0.18],[0.08,0.22]]
    .map(p => new THREE.Vector2(...p));
  const hub = mesh(g, new THREE.LatheGeometry(hubProfile, 48), BRASS, 0,0,-0.1, 0.24);
  hub.rotation.x = Math.PI/2;
  const coreRing = torus(g, 0.52, 0.025, GOLD, 0, 0, 0, 0.22);
  spin.push({ o: coreRing, axis: 'x', speed: 0.7 });
  glowSprite(g, 0, 0, 0.25, 1.5, GOLD, 0.3, pulse);
  mergeStatic(g, new Set(spin.map(s => s.o)));
  return { group: g, spin, explode: null, pulse };
}

/* ---------- TURBINE: jet engine nacelle, airfoil fan, exhaust -------- */
function turbine() {
  const g = new THREE.Group(), spin = [], pulse = [];
  // nacelle casing: lathe profile, open intake
  const casingProfile = [[1.62,-1.05],[1.78,-0.75],[1.86,-0.25],[1.86,0.35],
    [1.78,0.80],[1.62,1.02],[1.50,1.02],[1.58,0.70],[1.62,0.20],[1.62,-0.55],[1.50,-0.95]]
    .map(p => new THREE.Vector2(...p));
  const casing = mesh(g, new THREE.LatheGeometry(casingProfile, 80), STEEL, 0,0,0, 0.26);
  casing.rotation.x = Math.PI/2;
  torus(g, 1.68, 0.07, BRASS, 0, 0, 0.92, 0.22);          // intake lip
  torus(g, 1.80, 0.035, GUN, 0, 0, 0.30, 0.3);            // casing bands
  torus(g, 1.80, 0.035, GUN, 0, 0, -0.45, 0.3);
  for (let k = 0; k < 12; k++) {                          // casing panel seams + bolts
    const a = k/12*Math.PI*2;
    tube(g, [[Math.cos(a)*1.84,Math.sin(a)*1.84,0.55],[Math.cos(a)*1.86,Math.sin(a)*1.86,-0.1],
             [Math.cos(a)*1.78,Math.sin(a)*1.78,-0.7]], GUN, 0.012, 1);
    mesh(g, new THREE.SphereGeometry(0.035,12,10), BRASS,
      Math.cos(a)*1.70, Math.sin(a)*1.70, 0.95, 0.3);
  }
  // fan: extruded airfoil blades, twisted
  const rotor = new THREE.Group(); rotor.position.z = 0.55; g.add(rotor);
  const bladeShape = [[-0.06,0],[0.10,0.18],[0.13,0.75],[0.05,1.28],[-0.07,1.34],[-0.10,0.7],[-0.09,0.2]];
  for (let i = 0; i < 18; i++) {
    const holder = new THREE.Group();
    holder.rotation.z = i/18*Math.PI*2; rotor.add(holder);
    const blade = plate(holder, bladeShape, 0.035, i%2 ? 0x9db4c0 : 0x7e97a6, 0, 0.22, 0, 0.24);
    blade.rotation.y = 0.85; blade.rotation.x = 0.10;
  }
  const spinnerProfile = [[0.02,0.78],[0.26,0.52],[0.42,0.12],[0.46,-0.25],[0.34,-0.45]]
    .map(p => new THREE.Vector2(...p));
  const spinner = mesh(rotor, new THREE.LatheGeometry(spinnerProfile, 48), BRASS, 0,0,0.05, 0.22);
  spinner.rotation.x = Math.PI/2;
  glowSprite(rotor, 0, 0, 0.72, 0.55, GOLD, 0.35, pulse);
  spin.push({ o: rotor, axis: 'z', speed: 2.6 });
  // stator vanes behind fan (counter-rotating slowly)
  const stator = new THREE.Group(); stator.position.z = 0.05; g.add(stator);
  for (let i = 0; i < 24; i++) {
    const holder = new THREE.Group(); holder.rotation.z = i/24*Math.PI*2; stator.add(holder);
    const vane = plate(holder, [[-0.05,0],[0.09,0.3],[0.07,1.05],[-0.07,1.08],[-0.09,0.4]],
      0.025, GUN, 0, 0.42, 0, 0.38);
    vane.rotation.y = -0.5;
  }
  spin.push({ o: stator, axis: 'z', speed: -0.35 });
  // exhaust cone + afterburner glow + particle stream
  const coneProfile = [[0.02,-1.35],[0.28,-1.0],[0.42,-0.55],[0.40,-0.2]]
    .map(p => new THREE.Vector2(...p));
  const cone = mesh(g, new THREE.LatheGeometry(coneProfile, 48), COPPER, 0,0,0, 0.32);
  cone.rotation.x = Math.PI/2;
  const burn = new THREE.Mesh(new THREE.CylinderGeometry(0.52,0.30,0.5,40,1,true),
    glowMat(0xff8a3c, 0.30));
  burn.rotation.x = Math.PI/2; burn.position.z = -1.25; g.add(burn);
  pulse.push({ mat: burn.material, base: 0.30 });
  glowSprite(g, 0, 0, -1.45, 1.7, 0xff8a3c, 0.4, pulse);
  const rnd = seeded(4242), exhaust = [];
  for (let i = 0; i < 380; i++) {
    const a = rnd()*Math.PI*2, r = 0.15+rnd()*1.05, z = -0.9-rnd()*1.9;
    exhaust.push(Math.cos(a)*r*(1+(-z-0.9)*0.12), Math.sin(a)*r*(1+(-z-0.9)*0.12), z);
  }
  const p = points(g, exhaust, 0xffa04c, 0.04, 0.65);
  spin.push({ o: p, axis: 'z', speed: -0.9 });
  // outer gimbal rings
  [[2.12, BRASS, 0.28, 0.4],[2.32, STEEL, -0.18, 1.0]].forEach(([r,c,speed,tilt]) => {
    const holder = new THREE.Group();
    const ringM = torus(holder, r, 0.02, c, 0, 0, 0, 0.22);
    ringM.rotation.x = tilt; g.add(holder);
    spin.push({ o: holder, axis: 'z', speed });
  });
  mergeStatic(g, new Set(spin.map(s => s.o)));
  return { group: g, spin, explode: null, pulse };
}

export const MODELS = [
  { id: 'reactor', tab: 'ARC REACTOR', name: 'ARC REACTOR', sub: 'CLEAN ENERGY CORE',
    facts: ['Machined housing, copper coil ring', 'Live core with rotating teeth ring', 'Self-sustaining reaction'],
    build: arcReactor, idle: 'spin' },
  { id: 'globe', tab: 'EARTH GLOBE', name: 'EARTH GLOBE', sub: 'ORBITAL DATA VIEW',
    facts: ['Live weather cities + day/night terminator', 'Real ISS position, updated live', 'City markers at true coordinates'],
    build: earthGlobe, idle: 'spin' },
  { id: 'suit', tab: 'IRON SUIT', name: 'IRON SUIT', sub: 'MARK VII ARMOUR',
    facts: ['Exploded view available', 'Repulsor flight system', 'Chest arc reactor'],
    build: ironSuit, idle: 'heroic' },
  { id: 'quorum', tab: 'QUORUM CLUSTER', name: 'QUORUM CLUSTER', sub: 'RAFT CONSENSUS · 5 NODES',
    facts: ['Leader Node B, term 1', 'Majority 3 of 5 to commit', 'Replication packets live'],
    build: quorumCluster, idle: 'spin' },
  { id: 'turbine', tab: 'TURBINE ENGINE', name: 'TURBINE ENGINE', sub: 'PROPULSION TEST RIG',
    facts: ['18-blade airfoil fan', 'Counter-rotating stator vanes', 'Afterburner exhaust stream'],
    build: turbine, idle: 'spin' },
];
