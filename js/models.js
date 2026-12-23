import * as THREE from 'three';

export const CYAN = 0x38e1ff, TEAL = 0x2ee6c8, GOLD = 0xffd166,
             VIOLET = 0x9d7bff, CORAL = 0xff7a6b, BLUE = 0x3d7bff;

const wire = (geo, color, opacity = 0.85) => new THREE.Mesh(geo,
  new THREE.MeshBasicMaterial({ color, wireframe: true, transparent: true, opacity }));
const solid = (geo, color, opacity = 0.9) => new THREE.Mesh(geo,
  new THREE.MeshBasicMaterial({ color, transparent: true, opacity }));
const points = (positions, color, size = 0.035, opacity = 0.9) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return new THREE.Points(g, new THREE.PointsMaterial({
    color, size, transparent: true, opacity, depthWrite: false }));
};
const ring = (r, color, tube = 0.012, opacity = 0.9) =>
  wire(new THREE.TorusGeometry(r, tube, 8, 96), color, opacity);

function arcReactor() {
  const g = new THREE.Group(), spin = [];
  const core = solid(new THREE.SphereGeometry(0.42, 32, 32), 0xbdf3ff, 0.95);
  const coreGlow = solid(new THREE.SphereGeometry(0.58, 32, 32), CYAN, 0.16);
  g.add(core, coreGlow); spin.push({ o: coreGlow, axis: 'y', speed: 0.4 });
  [[1.05, CYAN, 'x', 0.55], [1.3, TEAL, 'y', -0.4], [1.55, GOLD, 'z', 0.3],
   [1.8, VIOLET, 'x', -0.22]].forEach(([r, c, axis, speed], i) => {
    const holder = new THREE.Group();
    const t = ring(r, c, 0.014);
    t.rotation.x = Math.PI / 2 + i * 0.42;
    holder.add(t);
    for (let k = 0; k < 10; k++) {           // copper-coil blocks on the ring
      const a = (k / 10) * Math.PI * 2;
      const block = wire(new THREE.BoxGeometry(0.13, 0.09, 0.09), i % 2 ? GOLD : CYAN, 0.8);
      block.position.set(Math.cos(a) * r, Math.sin(a) * r, 0);
      block.rotation.z = a;
      t.add(block);
    }
    g.add(holder); spin.push({ o: holder, axis, speed });
  });
  const dust = [];
  for (let i = 0; i < 420; i++) {
    const r = 2.0 + Math.random() * 0.9, th = Math.random() * Math.PI * 2,
          ph = Math.acos(2 * Math.random() - 1);
    dust.push(r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph), r * Math.sin(ph) * Math.sin(th));
  }
  const p = points(dust, TEAL, 0.03, 0.55); g.add(p);
  spin.push({ o: p, axis: 'y', speed: 0.06 });
  return { group: g, spin, explode: null };
}

function earthGlobe() {
  const g = new THREE.Group(), spin = [], R = 1.55;
  const sphere = wire(new THREE.SphereGeometry(R, 36, 24), BLUE, 0.32);
  g.add(sphere); spin.push({ o: sphere, axis: 'y', speed: 0.12 });
  const land = [];
  for (let i = 0; i < 1100; i++) {
    const th = Math.random() * Math.PI * 2, ph = Math.acos(2 * Math.random() - 1);
    // crude continent clustering so it reads as a planet, not a ball of noise
    const n = Math.sin(th * 3 + ph * 2) * Math.cos(ph * 4 - th);
    if (n < 0.05) continue;
    land.push(R * Math.sin(ph) * Math.cos(th), R * Math.cos(ph), R * Math.sin(ph) * Math.sin(th));
  }
  const lp = points(land, TEAL, 0.045, 0.95); g.add(lp);
  spin.push({ o: lp, axis: 'y', speed: 0.12 });
  const arcs = new THREE.Group();
  for (let i = 0; i < 7; i++) {
    const a = new THREE.Vector3().randomDirection().multiplyScalar(R);
    const b = new THREE.Vector3().randomDirection().multiplyScalar(R);
    const mid = a.clone().add(b).multiplyScalar(0.5).normalize()
      .multiplyScalar(R * (1.25 + Math.random() * 0.35));
    const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(curve.getPoints(48)),
      new THREE.LineBasicMaterial({ color: i % 2 ? GOLD : CORAL, transparent: true, opacity: 0.85 }));
    const pulse = solid(new THREE.SphereGeometry(0.045, 10, 10), GOLD);
    arcs.add(line, pulse);
    spin.push({ o: pulse, curve, speed: 0.12 + Math.random() * 0.15, offset: Math.random() });
  }
  g.add(arcs);
  [[1.95, CYAN, 0.5], [2.15, VIOLET, -0.35]].forEach(([r, c, speed]) => {
    const holder = new THREE.Group(), t = ring(r, c, 0.01, 0.7);
    t.rotation.x = Math.PI / 2.6; holder.add(t); g.add(holder);
    spin.push({ o: holder, axis: 'y', speed });
  });
  return { group: g, spin, explode: null };
}

function ironSuit() {
  const g = new THREE.Group(), spin = [], parts = [];
  const part = (geo, color, x, y, z, dir) => {
    const m = wire(geo, color, 0.75);
    m.position.set(x, y, z);
    m.userData.home = m.position.clone();
    m.userData.dir = new THREE.Vector3(...dir);
    g.add(m); parts.push(m); return m;
  };
  part(new THREE.SphereGeometry(0.34, 20, 16), CORAL, 0, 1.62, 0, [0, 1, 0]);           // helmet
  part(new THREE.BoxGeometry(0.42, 0.1, 0.1), GOLD, 0, 1.66, 0.3, [0, 0.6, 1]);          // visor
  part(new THREE.CylinderGeometry(0.16, 0.2, 0.28, 12), GOLD, 0, 1.22, 0, [0, 0.4, 0]);  // neck
  part(new THREE.BoxGeometry(1.05, 1.0, 0.55), CORAL, 0, 0.62, 0, [0, 0, -1]);           // torso
  const reactor = solid(new THREE.CylinderGeometry(0.17, 0.17, 0.08, 24), 0xbdf3ff);
  reactor.rotation.x = Math.PI / 2; reactor.position.set(0, 0.82, 0.32);
  reactor.userData = { home: reactor.position.clone(), dir: new THREE.Vector3(0, 0, 2.2) };
  g.add(reactor); parts.push(reactor);
  [-1, 1].forEach(s => {
    part(new THREE.SphereGeometry(0.3, 16, 12), GOLD, s * 0.72, 1.02, 0, [s * 1.4, 0.5, 0]);
    part(new THREE.CylinderGeometry(0.17, 0.15, 0.85, 12), CORAL, s * 0.88, 0.45, 0, [s * 1.8, 0.1, 0]);
    part(new THREE.CylinderGeometry(0.14, 0.17, 0.8, 12), GOLD, s * 0.95, -0.32, 0, [s * 2.1, -0.3, 0]);
    part(new THREE.SphereGeometry(0.17, 14, 10), CYAN, s * 0.98, -0.85, 0, [s * 2.3, -0.7, 0.4]);
    part(new THREE.CylinderGeometry(0.24, 0.2, 1.0, 12), CORAL, s * 0.34, -0.62, 0, [s * 0.9, -0.8, 0]);
    part(new THREE.CylinderGeometry(0.18, 0.22, 1.0, 12), GOLD, s * 0.36, -1.6, 0, [s * 1.1, -1.5, 0]);
    part(new THREE.BoxGeometry(0.3, 0.14, 0.55), CORAL, s * 0.36, -2.18, 0.12, [s * 1.2, -2.0, 0.5]);
  });
  part(new THREE.BoxGeometry(0.85, 0.42, 0.5), GOLD, 0, -0.05, 0, [0, -0.3, -1]);        // pelvis
  const halo = ring(2.35, CYAN, 0.01, 0.55);
  halo.rotation.x = Math.PI / 2; halo.position.y = -2.3; g.add(halo);
  spin.push({ o: halo, axis: 'z', speed: 0.25 });
  g.scale.setScalar(0.82);
  return { group: g, spin, explode: parts };
}

function quorumCluster() {
  const g = new THREE.Group(), spin = [], nodes = [];
  const names = ['A', 'B', 'C', 'D', 'E'];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
    const leader = i === 1;
    const node = new THREE.Group();
    node.position.set(Math.cos(a) * 1.6, Math.sin(a) * 1.6, 0);
    node.add(wire(new THREE.IcosahedronGeometry(0.42, 1), leader ? GOLD : CYAN, 0.9));
    node.add(solid(new THREE.SphereGeometry(0.13, 16, 16), leader ? GOLD : TEAL));
    const halo = ring(0.62, leader ? GOLD : VIOLET, 0.01, 0.7);
    node.add(halo); spin.push({ o: halo, axis: 'y', speed: leader ? 1.2 : 0.6 });
    node.userData = { name: names[i], leader };
    g.add(node); nodes.push(node);
  }
  const linkMat = new THREE.LineBasicMaterial({ color: TEAL, transparent: true, opacity: 0.4 });
  for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) {
    const geo = new THREE.BufferGeometry().setFromPoints(
      [nodes[i].position, nodes[j].position]);
    g.add(new THREE.Line(geo, linkMat));
  }
  for (let k = 0; k < 4; k++) {  // replication packets leader -> followers
    const target = nodes[[0, 2, 3, 4][k]];
    const curve = new THREE.LineCurve3(nodes[1].position.clone(), target.position.clone());
    const pulse = solid(new THREE.SphereGeometry(0.06, 10, 10), GOLD);
    g.add(pulse);
    spin.push({ o: pulse, curve, speed: 0.35, offset: k * 0.25 });
  }
  const core = ring(0.5, GOLD, 0.014); g.add(core);
  spin.push({ o: core, axis: 'x', speed: 0.7 }, { o: g, axis: 'z', speed: 0.05 });
  return { group: g, spin, explode: null };
}

function turbine() {
  const g = new THREE.Group(), spin = [];
  const rotor = new THREE.Group();
  for (let i = 0; i < 9; i++) {
    const blade = wire(new THREE.BoxGeometry(0.34, 1.5, 0.05), i % 2 ? TEAL : CYAN, 0.8);
    const a = (i / 9) * Math.PI * 2;
    blade.position.set(Math.cos(a) * 0.95, Math.sin(a) * 0.95, 0);
    blade.rotation.z = a + Math.PI / 2;
    blade.rotation.y = 0.55;
    rotor.add(blade);
  }
  rotor.add(solid(new THREE.SphereGeometry(0.34, 20, 16), GOLD));
  rotor.add(wire(new THREE.CylinderGeometry(0.2, 0.34, 0.9, 16), CORAL, 0.8));
  g.add(rotor); spin.push({ o: rotor, axis: 'z', speed: 2.4 });
  [[1.85, GOLD, 0.3], [2.1, VIOLET, -0.2]].forEach(([r, c, speed]) => {
    const holder = new THREE.Group(); holder.add(ring(r, c, 0.016, 0.85));
    g.add(holder); spin.push({ o: holder, axis: 'z', speed });
  });
  const exhaust = [];
  for (let i = 0; i < 260; i++) {
    const a = Math.random() * Math.PI * 2, r = 0.3 + Math.random() * 1.3;
    exhaust.push(Math.cos(a) * r, Math.sin(a) * r, -0.5 - Math.random() * 1.6);
  }
  const p = points(exhaust, CORAL, 0.035, 0.6); g.add(p);
  spin.push({ o: p, axis: 'z', speed: -0.8 });
  return { group: g, spin, explode: null };
}

/* Particle human avatar — "Jarvis, switch to human" (reference video).
   Head / shoulders / torso / arms sampled as glowing particles in blended
   teal-gold-violet mesh colours. Breathes at idle; chest core, voice rings
   and particle shimmer pulse while Jarvis speaks. */
function humanAvatar() {
  const g = new THREE.Group(), spin = [];
  const pos = [], col = [];
  const cTeal = new THREE.Color(TEAL), cCyan = new THREE.Color(CYAN),
        cGold = new THREE.Color(GOLD), cViolet = new THREE.Color(VIOLET),
        tmp = new THREE.Color();
  let sink = null;   // when set, particles go to the presenting arm instead
  const push = (x, y, z) => {
    if (sink) { sink.pos.push(x - 0.80, y - 0.94, z); }  // relative to shoulder pivot
    else pos.push(x, y, z);
    // blended mesh colour: teal/cyan body, gold heart of the chest,
    // violet at the edges and crown — never plain blue.
    const edge = Math.min(1, Math.abs(x) / 1.15);
    tmp.copy(cTeal).lerp(cCyan, Math.max(0, Math.min(1, (y + 1.2) / 3)));
    tmp.lerp(cViolet, Math.min(1, edge * 0.72 + (y > 1.78 ? 0.5 : 0)));
    const heart = Math.exp(-((x * x) / 0.10 + ((y - 0.55) ** 2) / 0.22 + (z * z) / 0.10));
    tmp.lerp(cGold, Math.min(0.9, heart));
    const b = 0.62 + Math.random() * 0.38;
    (sink ? sink.col : col).push(tmp.r * b, tmp.g * b, tmp.b * b);
  };
  const jitter = s => (Math.random() - 0.5) * s;

  // head — ellipsoid surface, denser toward the face
  for (let i = 0; i < 1700; i++) {
    const th = Math.random() * Math.PI * 2;
    const ph = Math.acos(2 * Math.random() - 1);
    const r = 0.94 + Math.random() * 0.08;
    push(0.33 * r * Math.sin(ph) * Math.cos(th) + jitter(0.012),
         1.56 + 0.42 * r * Math.cos(ph),
         0.35 * r * Math.sin(ph) * Math.sin(th) + jitter(0.012));
  }
  // neck
  for (let i = 0; i < 260; i++) {
    const a = Math.random() * Math.PI * 2, y = 1.02 + Math.random() * 0.24;
    push(Math.cos(a) * 0.14, y, Math.sin(a) * 0.14);
  }
  // torso — tapered elliptical cross-sections, shoulders to dissolving waist
  const profile = [[1.04, 0.86], [0.78, 0.82], [0.38, 0.72], [0.0, 0.60],
                   [-0.45, 0.54], [-0.85, 0.62], [-1.2, 0.57], [-1.42, 0.44]];
  const halfW = y => {
    for (let i = 0; i < profile.length - 1; i++) {
      const [y1, w1] = profile[i], [y2, w2] = profile[i + 1];
      if (y <= y1 && y >= y2) return w1 + (w2 - w1) * ((y1 - y) / (y1 - y2));
    }
    return 0.44;
  };
  for (let i = 0; i < 3800; i++) {
    const y = 1.04 - Math.pow(Math.random(), 0.9) * 2.46;
    const a = Math.random() * Math.PI * 2, w = halfW(y);
    const r = 0.90 + Math.random() * 0.12;
    push(Math.cos(a) * w * r + jitter(0.015), y + jitter(0.015),
         Math.sin(a) * w * 0.52 * r + jitter(0.015));
  }
  // shoulder caps + arms angled down and slightly out, hands open.
  // The right arm (screen right) is its own pivoting group so the avatar can
  // raise it and present a card from his hand, like the reference video.
  const armData = { pos: [], col: [] };
  [-1, 1].forEach(s => {
    if (s === 1) sink = armData;
    for (let i = 0; i < 420; i++) {
      const th = Math.random() * Math.PI * 2, ph = Math.acos(2 * Math.random() - 1);
      const r = 0.26 * (0.9 + Math.random() * 0.15);
      push(s * 0.80 + r * Math.sin(ph) * Math.cos(th),
           0.94 + r * Math.cos(ph) * 0.9, r * Math.sin(ph) * Math.sin(th));
    }
    const limb = (x1, y1, x2, y2, r1, r2, n) => {
      for (let i = 0; i < n; i++) {
        const t = Math.random(), a = Math.random() * Math.PI * 2;
        const r = (r1 + (r2 - r1) * t) * (0.88 + Math.random() * 0.18);
        push(s * (x1 + (x2 - x1) * t) + Math.cos(a) * r,
             y1 + (y2 - y1) * t + jitter(0.02), Math.sin(a) * r * 0.9);
      }
    };
    limb(0.86, 0.88, 1.06, 0.08, 0.185, 0.14, 780);   // upper arm
    limb(1.06, 0.08, 1.16, -0.78, 0.135, 0.10, 720);  // forearm
    for (let i = 0; i < 200; i++) {                    // hand
      const th = Math.random() * Math.PI * 2, ph = Math.acos(2 * Math.random() - 1);
      push(s * 1.17 + 0.10 * Math.sin(ph) * Math.cos(th),
           -0.92 + 0.16 * Math.cos(ph), 0.06 * Math.sin(ph) * Math.sin(th));
    }
    sink = null;
  });
  // dissolving particle trail below the waist — hologram, not a statue
  for (let i = 0; i < 650; i++) {
    const y = -1.42 - Math.pow(Math.random(), 1.6) * 0.75;
    const a = Math.random() * Math.PI * 2, w = halfW(-1.42) * (1 - (-1.42 - y) * 0.55);
    push(Math.cos(a) * w * Math.random(), y, Math.sin(a) * w * 0.5 * Math.random());
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const bodyMat = new THREE.PointsMaterial({
    size: 0.032, vertexColors: true, transparent: true, opacity: 0.92,
    depthWrite: false, blending: THREE.AdditiveBlending });
  const body = new THREE.Points(geo, bodyMat);
  g.add(body);

  /* Formation: particles start scattered in a swirling cloud and fly in
     to assemble the human silhouette (~1.8s), then settle stable.
     Leaving human reverses it — dissolve back into the cloud. */
  const makeFormation = geometry => {
    const home = Float32Array.from(geometry.attributes.position.array);
    const n = home.length / 3, off = new Float32Array(home.length);
    for (let i = 0; i < n; i++) {
      const th = Math.random() * Math.PI * 2, ph = Math.acos(2 * Math.random() - 1);
      const r = 0.9 + Math.random() * 1.5;
      off[i * 3] = r * Math.sin(ph) * Math.cos(th);
      off[i * 3 + 1] = r * Math.cos(ph) * 0.8 + 0.4;
      off[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
    }
    return { geometry, home, off };
  };
  const formations = [makeFormation(geo)];

  // presenting arm — pivots at the shoulder, raises to offer the weather card
  const armGeo = new THREE.BufferGeometry();
  armGeo.setAttribute('position', new THREE.Float32BufferAttribute(armData.pos, 3));
  armGeo.setAttribute('color', new THREE.Float32BufferAttribute(armData.col, 3));
  const arm = new THREE.Group();
  arm.position.set(0.80, 0.94, 0);
  arm.add(new THREE.Points(armGeo, bodyMat));
  const handGlow = solid(new THREE.SphereGeometry(0.13, 16, 12), GOLD, 0.0);
  handGlow.position.set(0.37, -1.86, 0.05);          // at the hand
  arm.add(handGlow);
  g.add(arm);
  formations.push(makeFormation(armGeo));

  /* Mouth — particle lips that visibly open/close while Jarvis speaks.
     Upper lip arc is fixed, lower lip arc + dark mouth cavity move down
     with a speech-like oscillation. Idle: a calm closed line. */
  const lipPoints = (sign, color) => {
    const p = [];
    for (let i = 0; i < 260; i++) {
      const u = (Math.random() * 2 - 1);                    // -1..1 across mouth
      const arc = sign * 0.028 * (1 - u * u);               // lip curvature
      p.push(u * 0.105 + jitter(0.004), arc + jitter(0.006),
             0.012 * (1 - u * u) + jitter(0.004));
    }
    const m = points(p, color, 0.026, 0.95);
    m.material.blending = THREE.AdditiveBlending;
    return m;
  };
  const mouth = new THREE.Group();
  mouth.position.set(0, 1.365, 0.305);
  const upperLip = lipPoints(1, GOLD);
  const lowerLip = lipPoints(-1, TEAL);
  const mouthCavity = solid(new THREE.SphereGeometry(1, 16, 12), 0x02141c, 0.92);
  mouthCavity.scale.set(0.075, 0.004, 0.02);
  mouthCavity.position.z = -0.012;
  const mouthGlow = solid(new THREE.SphereGeometry(1, 16, 12), GOLD, 0.0);
  mouthGlow.scale.set(0.09, 0.02, 0.02);
  mouth.add(mouthCavity, upperLip, lowerLip, mouthGlow);
  g.add(mouth);

  // faint inner volume so the silhouette reads solid, not hollow
  const headShell = solid(new THREE.SphereGeometry(1, 20, 16), CYAN, 0.035);
  headShell.scale.set(0.33, 0.42, 0.35); headShell.position.y = 1.56; g.add(headShell);

  // glowing eyes + chest core (the speaking heart)
  const eyes = [-1, 1].map(s => {
    const e = solid(new THREE.SphereGeometry(0.028, 10, 10), GOLD, 0.95);
    e.position.set(s * 0.115, 1.63, 0.325); g.add(e); return e;
  });
  const core = solid(new THREE.SphereGeometry(0.13, 20, 16), GOLD, 0.9);
  core.position.set(0, 0.55, 0.30); g.add(core);
  const coreGlow = solid(new THREE.SphereGeometry(0.30, 20, 16), GOLD, 0.14);
  coreGlow.position.copy(core.position); g.add(coreGlow);

  // voice rings that ripple out from the chest while speaking
  const voiceRings = [0, 1, 2].map(i => {
    const r = ring(0.32, i === 1 ? TEAL : GOLD, 0.008, 0);
    r.position.copy(core.position); g.add(r); return r;
  });
  // pedestal halo rings under the figure
  [[1.35, TEAL, 0.35], [1.62, VIOLET, -0.22], [1.05, GOLD, 0.55]].forEach(([r, c, speed], i) => {
    const holder = new THREE.Group(), t = ring(r, c, 0.011, 0.75 - i * 0.15);
    t.rotation.x = Math.PI / 2; t.position.y = -2.02 - i * 0.09;
    holder.add(t); g.add(holder); spin.push({ o: holder, axis: 'y', speed });
  });
  // sparse orbiting sparkles
  const dust = [];
  for (let i = 0; i < 320; i++) {
    const a = Math.random() * Math.PI * 2, r = 1.5 + Math.random() * 0.8;
    dust.push(Math.cos(a) * r, -1.9 + Math.random() * 3.9, Math.sin(a) * r);
  }
  const sparkles = points(dust, VIOLET, 0.028, 0.55); g.add(sparkles);
  spin.push({ o: sparkles, axis: 'y', speed: 0.09 });

  let speakLevel = 0, presentLevel = 0, mouthOpen = 0, formLevel = 0;
  const state = { mouthOpen: 0, present: 0, form: 0 };   // exposed for audit/tests
  const update = (t, dt, speaking, present = false, formTarget = 1) => {
    formLevel += Math.sign(formTarget - formLevel) *
      Math.min(Math.abs(formTarget - formLevel), dt / 1.8);
    const fe = formLevel * formLevel * (3 - 2 * formLevel);
    if (formLevel < 1) {                     // only touch particles mid-formation
      const swirl = (1 - fe) * 2.4, cs = Math.cos(swirl), sn = Math.sin(swirl);
      for (const f of formations) {
        const arr = f.geometry.attributes.position.array;
        for (let i = 0; i < arr.length; i += 3) {
          const ox = f.off[i], oz = f.off[i + 2], k = 1 - fe;
          arr[i] = f.home[i] + (ox * cs - oz * sn) * k;
          arr[i + 1] = f.home[i + 1] + f.off[i + 1] * k;
          arr[i + 2] = f.home[i + 2] + (ox * sn + oz * cs) * k;
        }
        f.geometry.attributes.position.needsUpdate = true;
      }
    }
    const faceScale = Math.max(0.001, fe);
    mouth.scale.setScalar(faceScale);
    eyes.forEach(e => { if (!speaking) e.scale.setScalar(faceScale); });
    core.visible = coreGlow.visible = formLevel > 0.55;
    state.form = formLevel;
    speakLevel += ((speaking ? 1 : 0) - speakLevel) * Math.min(1, dt * 5);
    presentLevel += ((present ? 1 : 0) - presentLevel) * Math.min(1, dt * 2.6);
    const pe = presentLevel * presentLevel * (3 - 2 * presentLevel);  // smoothstep
    arm.rotation.z = pe * 0.98;                       // raise arm out to present
    arm.rotation.x = pe * -0.18;                      // hand comes toward sir
    handGlow.material.opacity = pe * (0.55 + 0.25 * Math.sin(t * 4));
    handGlow.scale.setScalar(1 + pe * 0.9);
    /* Speech-like mouth: fast syllable oscillation with natural pauses,
       only while actually speaking; settles to a calm closed line. */
    const syllable = Math.abs(Math.sin(t * 13.5)) * Math.abs(Math.sin(t * 4.7 + 1.3));
    const target = speakLevel * (0.25 + 0.75 * syllable);
    mouthOpen += (target - mouthOpen) * Math.min(1, dt * 18);
    lowerLip.position.y = -mouthOpen * 0.095;
    upperLip.position.y = mouthOpen * 0.018;
    mouthCavity.scale.y = 0.004 + mouthOpen * 0.042;
    mouthGlow.material.opacity = mouthOpen * 0.35;
    mouthGlow.scale.y = 0.02 + mouthOpen * 0.05;
    state.mouthOpen = mouthOpen; state.present = presentLevel;
    const breath = Math.sin(t * 1.15);                       // idle breathing
    const talk = speakLevel * (0.6 + 0.4 * Math.sin(t * 11) * Math.sin(t * 5.3));
    body.scale.set(1 + breath * 0.012 + talk * 0.02, 1, 1 + breath * 0.02 + talk * 0.03);
    body.rotation.z = Math.sin(t * 0.5) * 0.012;             // gentle sway
    bodyMat.size = 0.032 + talk * 0.014;                     // particles flare as he talks
    bodyMat.opacity = 0.92 + Math.sin(t * 2.2) * 0.05 + talk * 0.08;  // shimmer
    const pulse = 1 + breath * 0.10 + talk * 0.55;
    core.scale.setScalar(pulse);
    coreGlow.scale.setScalar(1 + breath * 0.15 + talk * 0.9);
    coreGlow.material.opacity = 0.12 + talk * 0.30;
    eyes.forEach(e => e.scale.setScalar(Math.max(0.001, fe) * (1 + talk * 0.6)));
    voiceRings.forEach((r, i) => {
      const p = ((t * 0.55 + i / 3) % 1);
      r.scale.setScalar(1 + p * 3.4);
      r.material.opacity = speakLevel * (1 - p) * 0.65;
    });
  };
  g.scale.setScalar(0.88);
  g.position.y = -0.14;
  return { group: g, spin, explode: null, update, state };
}

export const MODELS = [
  { id: 'reactor', tab: 'ARC REACTOR', name: 'ARC REACTOR', sub: 'CLEAN ENERGY CORE',
    facts: ['Palladium-free core', '3 GJ per second output', 'Self-sustaining reaction'],
    build: arcReactor, voice: ['arc reactor', 'reactor'] },
  { id: 'globe', tab: 'EARTH GLOBE', name: 'EARTH GLOBE', sub: 'ORBITAL DATA VIEW',
    facts: ['Surface data nodes', 'Live data arcs with travelling pulses', 'Satellite in inclined orbit'],
    build: earthGlobe, voice: ['earth globe', 'globe', 'earth', 'glow', 'global'] },
  { id: 'suit', tab: 'IRON SUIT', name: 'IRON SUIT', sub: 'MARK VII ARMOUR',
    facts: ['Exploded view available', 'Repulsor flight system', 'Chest arc reactor'],
    build: ironSuit, voice: ['iron suit', 'suit', 'armour', 'armor'] },
  { id: 'quorum', tab: 'QUORUM CLUSTER', name: 'QUORUM CLUSTER', sub: 'RAFT CONSENSUS · 5 NODES',
    facts: ['Leader Node B, term 1', 'Majority 3 of 5 to commit', 'Replication packets live'],
    build: quorumCluster, voice: ['quorum cluster', 'quorum'] },
  { id: 'turbine', tab: 'TURBINE ENGINE', name: 'TURBINE ENGINE', sub: 'PROPULSION TEST RIG',
    facts: ['9-blade rotor', 'Counter-rotating shroud rings', 'Exhaust particle stream'],
    build: turbine, voice: ['turbine engine', 'turbine', 'engine'] },
  { id: 'human', tab: 'HUMAN', name: 'HUMAN AVATAR', sub: 'PARTICLE PRESENCE · SPEAKS WITH JARVIS',
    facts: ['Say “Jarvis, switch to human”', 'Chest core pulses while Jarvis speaks',
            'Pinch to grab, drag to rotate'],
    build: humanAvatar,
    voice: ['switch to human', 'human avatar', 'show human', 'human form', 'human', 'hue man', 'human mode'] },
];
