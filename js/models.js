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

/* Premium particle human — sculpted bust like the reference video.
   Seeded sampling on anatomical profiles: tapered jaw, cheekbones, brow,
   nose, trapezius slope, deltoids, pectoral shelf, tapered waist, arms
   with hands/fingers. Dense fine particles + faint inner volume + gold
   rim light. Mouth moves while speaking; right arm presents weather. */
function humanAvatar() {
  const g = new THREE.Group(), spin = [];
  let seed = 1234567;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pos = [], col = [];
  const cDeep = new THREE.Color(0x0e7ea8), cCyan = new THREE.Color(CYAN),
        cTeal = new THREE.Color(TEAL), cGold = new THREE.Color(GOLD),
        cViolet = new THREE.Color(VIOLET), cWhite = new THREE.Color(0xeafcff),
        tmp = new THREE.Color();
  let sink = null;
  const push = (x, y, z, tone = 0) => {
    if (sink) sink.pos.push(x - 1.02, y - 0.72, z); else pos.push(x, y, z);
    const rim = Math.min(1, Math.abs(x) / 1.05);
    const front = Math.min(1, Math.max(0, (z + 0.25) / 0.7));
    tmp.copy(cDeep).lerp(cTeal, 0.35 + front * 0.45);
    tmp.lerp(cCyan, Math.max(0, (y - 0.4) / 2.2) * 0.45);
    tmp.lerp(cViolet, rim * rim * 0.55);
    if (tone === 1) tmp.lerp(cGold, 0.75);            // gold accents
    if (tone === 2) tmp.lerp(cWhite, 0.28);           // bright face highlights
    const b = (0.5 + front * 0.55) * (0.82 + rnd() * 0.36) * (Math.abs(x) > 0.95 ? 0.42 : 1);
    (sink ? sink.col : col).push(tmp.r * b, tmp.g * b, tmp.b * b);
  };
  const jit = s => (rnd() - 0.5) * s;
  const prof = (pts, y) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const [y1, w1] = pts[i], [y2, w2] = pts[i + 1];
      if (y <= y1 && y >= y2) return w1 + (w2 - w1) * ((y1 - y) / (y1 - y2));
    }
    return pts[pts.length - 1][1];
  };

  /* HEAD — profile-sculpted: crown, temple, cheekbone, jaw, chin */
  const headW = [[2.02,0.02],[1.94,0.24],[1.82,0.335],[1.66,0.365],[1.52,0.355],
                 [1.40,0.315],[1.28,0.255],[1.18,0.185],[1.10,0.09],[1.06,0.02]];
  for (let i = 0; i < 5200; i++) {
    const y = 1.06 + Math.pow(rnd(), 0.92) * 0.96;
    const w = prof(headW, y);
    const a = rnd() * Math.PI * 2;
    const frontBias = Math.sin(a) > 0 ? 1 : 0.55;    // denser face
    if (rnd() > frontBias) continue;
    const x = Math.cos(a) * w, z = Math.sin(a) * w * 1.08 + 0.02;
    push(x + jit(0.008), y + jit(0.008), z + jit(0.008), y > 1.86 ? 1 : 0);
  }
  /* hair sweep — elegant arc cap with gold rim */
  for (let i = 0; i < 900; i++) {
    const a = Math.PI * (0.05 + rnd() * 0.9), y = 1.80 + rnd() * 0.24;
    const w = prof(headW, Math.min(2.0, y)) * 1.04;
    push(Math.cos(a) * w * (rnd() < 0.5 ? 1 : -1) * 0.92, y,
         Math.sin(a) * w * 0.55 - 0.10, rnd() < 0.4 ? 1 : 0);
  }
  /* face structure: brow ridge, cheekbones, nose bridge + tip, jaw line */
  const feature = (cx, cy, cz, sx, sy, sz, n, tone = 0) => {
    for (let i = 0; i < n; i++)
      push(cx + jit(sx), cy + jit(sy), cz + jit(sz), tone);
  };
  [-1, 1].forEach(s => {
    feature(s * 0.135, 1.635, 0.345, 0.16, 0.04, 0.03, 170);       // brow
    feature(s * 0.235, 1.44, 0.27, 0.13, 0.10, 0.05, 200);          // cheekbone
    feature(s * 0.20, 1.20, 0.20, 0.20, 0.07, 0.05, 150);           // jaw
      });
  for (let i = 0; i < 420; i++) {                                     // nose
    const t = rnd();
    push(jit(0.022 + t * 0.04), 1.60 - t * 0.24, 0.36 + Math.sin(t * Math.PI) * 0.075, 0);
  }
  feature(0, 1.315, 0.345, 0.07, 0.02, 0.03, 160);                   // philtrum/chin shadow line

  /* NECK + TRAPEZIUS slope into shoulders */
  for (let i = 0; i < 1100; i++) {
    const t = rnd(), a = rnd() * Math.PI * 2;
    const y = 1.14 - t * 0.34, w = 0.155 + t * t * 0.62;
    push(Math.cos(a) * w, y, Math.sin(a) * (0.15 + t * 0.16));
  }
  /* TORSO — pectoral shelf, tapered waist, dissolving hem */
  const torsoW = [[0.86,0.92],[0.66,0.90],[0.40,0.80],[0.10,0.68],[-0.25,0.60],
                  [-0.62,0.55],[-0.95,0.58],[-1.25,0.52],[-1.48,0.40]];
  for (let i = 0; i < 9000; i++) {
    const y = 0.86 - Math.pow(rnd(), 0.94) * 2.34;
    const w = prof(torsoW, y), a = rnd() * Math.PI * 2;
    if (Math.sin(a) < 0 && rnd() < 0.35) continue;    // front-weighted
    let z = Math.sin(a) * w * 0.46;
    if (z > 0 && y > 0.28 && y < 0.78)                // pectoral bulge
      z += 0.09 * Math.sin((y - 0.28) / 0.5 * Math.PI) * (1 - Math.abs(Math.cos(a)));
    push(Math.cos(a) * w + jit(0.01), y + jit(0.01), z + jit(0.01));
  }
  /* clavicle + sternum light lines */
  [-1, 1].forEach(s => {
    for (let i = 0; i < 140; i++) {
      const t = rnd();
      push(s * (0.08 + t * 0.72), 0.80 - t * 0.10 + jit(0.02), 0.40 - t * 0.16, 1);
    }
  });
  for (let i = 0; i < 120; i++)
    push(jit(0.035), 0.72 - rnd() * 1.15, 0.40 - Math.abs(rnd() - 0.5) * 0.12, 1);

  /* ARMS — deltoid cap, upper arm, forearm, hand with fingers.
     Right arm pivots at shoulder to present the weather card. */
  const armData = { pos: [], col: [] };
  [-1, 1].forEach(s => {
    if (s === 1) sink = armData;
    const limb = (x1, y1, z1, x2, y2, z2, r1, r2, n) => {
      for (let i = 0; i < n; i++) {
        const t = rnd(), a = rnd() * Math.PI * 2;
        const r = (r1 + (r2 - r1) * t) * (0.9 + rnd() * 0.16);
        push(s * (x1 + (x2 - x1) * t) + Math.cos(a) * r,
             y1 + (y2 - y1) * t + jit(0.015),
             z1 + (z2 - z1) * t + Math.sin(a) * r * 0.88);
      }
    };
    for (let i = 0; i < 1500; i++) {                  // deltoid
      const th = rnd() * Math.PI * 2, ph = Math.acos(2 * rnd() - 1);
      const r = 0.265 * (0.9 + rnd() * 0.14);
      push(s * 1.02 + r * Math.sin(ph) * Math.cos(th),
           0.72 + r * Math.cos(ph) * 0.92, r * Math.sin(ph) * Math.sin(th));
    }
    limb(1.06, 0.62, 0, 1.20, -0.18, 0.03, 0.205, 0.155, 2200);   // upper arm
    limb(1.20, -0.18, 0.03, 1.26, -0.92, 0.10, 0.145, 0.105, 2000); // forearm
    for (let i = 0; i < 650; i++) {                   // palm
      const t = rnd();
      push(s * 1.27 + jit(0.13), -0.98 - t * 0.20, 0.11 + jit(0.05));
    }
    for (let f = 0; f < 5; f++)                       // fingers
      for (let i = 0; i < 130; i++) {
        const t = rnd(), fx = s * (1.20 + f * 0.045) + (f === 0 ? -s * 0.05 : 0);
        push(fx + jit(0.018), -1.16 - t * (0.20 - Math.abs(f - 2) * 0.025),
             0.12 + jit(0.025));
      }
    sink = null;
  });
  /* dissolving hem */
  for (let i = 0; i < 1100; i++) {
    const y = -1.48 - Math.pow(rnd(), 1.5) * 0.62, a = rnd() * Math.PI * 2;
    const w = 0.40 * (1 - (-1.48 - y) * 0.7);
    push(Math.cos(a) * w * rnd(), y, Math.sin(a) * w * 0.45 * rnd());
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const bodyMat = new THREE.PointsMaterial({
    size: 0.023, vertexColors: true, transparent: true, opacity: 0.88,
    depthWrite: false, blending: THREE.AdditiveBlending });
  const body = new THREE.Points(geo, bodyMat);
  g.add(body);
  /* faint inner volume — silhouette reads solid, cinematic */
  const shellMat = new THREE.MeshBasicMaterial({ color: 0x0a4a66, transparent: true,
    opacity: 0.07, depthWrite: false, blending: THREE.AdditiveBlending });
  const headShell = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 18), shellMat);
  headShell.scale.set(0.345, 0.47, 0.37); headShell.position.y = 1.54; g.add(headShell);
  const torsoShell = new THREE.Mesh(new THREE.CylinderGeometry(0.86, 0.52, 2.25, 24, 1, true), shellMat);
  torsoShell.scale.set(1, 1, 0.48); torsoShell.position.y = -0.28; g.add(torsoShell);

  const makeFormation = geometry => {
    const home = Float32Array.from(geometry.attributes.position.array);
    const n = home.length / 3, off = new Float32Array(home.length);
    for (let i = 0; i < n; i++) {
      const th = rnd() * Math.PI * 2, ph = Math.acos(2 * rnd() - 1);
      const r = 0.9 + rnd() * 1.6;
      off[i * 3] = r * Math.sin(ph) * Math.cos(th);
      off[i * 3 + 1] = r * Math.cos(ph) * 0.8 + 0.4;
      off[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
    }
    return { geometry, home, off };
  };
  const formations = [makeFormation(geo)];

  const armGeo = new THREE.BufferGeometry();
  armGeo.setAttribute('position', new THREE.Float32BufferAttribute(armData.pos, 3));
  armGeo.setAttribute('color', new THREE.Float32BufferAttribute(armData.col, 3));
  const arm = new THREE.Group();
  arm.position.set(1.02, 0.72, 0);
  arm.add(new THREE.Points(armGeo, bodyMat));
  const handGlow = solid(new THREE.SphereGeometry(0.11, 16, 12), GOLD, 0.0);
  handGlow.position.set(0.25, -1.95, 0.12);
  arm.add(handGlow);
  g.add(arm);
  formations.push(makeFormation(armGeo));

  /* Mouth — elegant particle lips, opens with speech */
  const lipPoints = (sign, color) => {
    const p = [];
    for (let i = 0; i < 340; i++) {
      const u = rnd() * 2 - 1;
      p.push(u * 0.095 + jit(0.003), sign * 0.024 * (1 - u * u) + jit(0.005),
             0.014 * (1 - u * u) + jit(0.003));
    }
    const m = points(p, color, 0.021, 0.95);
    m.material.blending = THREE.AdditiveBlending;
    return m;
  };
  const mouth = new THREE.Group();
  mouth.position.set(0, 1.255, 0.315);
  const upperLip = lipPoints(1, GOLD), lowerLip = lipPoints(-1, TEAL);
  const mouthCavity = solid(new THREE.SphereGeometry(1, 16, 12), 0x02141c, 0.92);
  mouthCavity.scale.set(0.068, 0.004, 0.02); mouthCavity.position.z = -0.012;
  const mouthGlow = solid(new THREE.SphereGeometry(1, 16, 12), GOLD, 0.0);
  mouthGlow.scale.set(0.08, 0.018, 0.02);
  mouth.add(mouthCavity, upperLip, lowerLip, mouthGlow);
  g.add(mouth);

  /* almond eyes with glow */
  const eyes = [-1, 1].map(s => {
    const e = solid(new THREE.SphereGeometry(0.030, 12, 10), GOLD, 0.98);
    e.scale.set(1.5, 0.62, 0.6);
    e.position.set(s * 0.135, 1.575, 0.345); g.add(e); return e;
  });
  /* small chest reactor — accent, not a disc */
  const core = solid(new THREE.SphereGeometry(0.065, 20, 16), 0xfff3cf, 0.95);
  core.position.set(0, 0.52, 0.43); g.add(core);
  const coreRing = ring(0.115, GOLD, 0.008, 0.9);
  coreRing.position.copy(core.position); g.add(coreRing);
  const coreGlow = solid(new THREE.SphereGeometry(0.105, 20, 16), GOLD, 0.08);
  coreGlow.position.copy(core.position); g.add(coreGlow);
  const voiceRings = [0, 1, 2].map(i => {
    const r = ring(0.16, i === 1 ? TEAL : GOLD, 0.005, 0);
    r.position.copy(core.position); g.add(r); return r;
  });
  [[1.25, TEAL, 0.35], [1.48, VIOLET, -0.22]].forEach(([r, c, speed], i) => {
    const holder = new THREE.Group(), t = ring(r, c, 0.009, 0.65 - i * 0.18);
    t.rotation.x = Math.PI / 2; t.position.y = -2.02 - i * 0.09;
    holder.add(t); g.add(holder); spin.push({ o: holder, axis: 'y', speed });
  });
  const dust = [];
  for (let i = 0; i < 260; i++) {
    const a = rnd() * Math.PI * 2, r = 1.6 + rnd() * 0.8;
    dust.push(Math.cos(a) * r, -1.9 + rnd() * 4.0, Math.sin(a) * r);
  }
  const sparkles = points(dust, VIOLET, 0.024, 0.45); g.add(sparkles);
  spin.push({ o: sparkles, axis: 'y', speed: 0.08 });

  let speakLevel = 0, presentLevel = 0, mouthOpen = 0, formLevel = 0;
  const state = { mouthOpen: 0, present: 0, form: 0, particles: pos.length / 3 + armData.pos.length / 3 };
  const update = (t, dt, speaking, present = false, formTarget = 1) => {
    formLevel += Math.sign(formTarget - formLevel) *
      Math.min(Math.abs(formTarget - formLevel), dt / 1.8);
    const fe = formLevel * formLevel * (3 - 2 * formLevel);
    if (formLevel < 1) {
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
    headShell.visible = torsoShell.visible = formLevel > 0.6;
    core.visible = coreGlow.visible = coreRing.visible = formLevel > 0.55;
    state.form = formLevel;
    speakLevel += ((speaking ? 1 : 0) - speakLevel) * Math.min(1, dt * 5);
    presentLevel += ((present ? 1 : 0) - presentLevel) * Math.min(1, dt * 2.6);
    const pe = presentLevel * presentLevel * (3 - 2 * presentLevel);
    arm.rotation.z = pe * 0.95;
    arm.rotation.x = pe * -0.18;
    handGlow.material.opacity = pe * (0.5 + 0.25 * Math.sin(t * 4));
    handGlow.scale.setScalar(1 + pe * 0.8);
    const syllable = Math.abs(Math.sin(t * 13.5)) * Math.abs(Math.sin(t * 4.7 + 1.3));
    const target = speakLevel * (0.25 + 0.75 * syllable);
    mouthOpen += (target - mouthOpen) * Math.min(1, dt * 18);
    lowerLip.position.y = -mouthOpen * 0.085;
    upperLip.position.y = mouthOpen * 0.016;
    mouthCavity.scale.y = 0.004 + mouthOpen * 0.038;
    mouthGlow.material.opacity = mouthOpen * 0.32;
    mouthGlow.scale.y = 0.018 + mouthOpen * 0.045;
    state.mouthOpen = mouthOpen; state.present = presentLevel;
    const breath = Math.sin(t * 1.15);
    const talk = speakLevel * (0.6 + 0.4 * Math.sin(t * 11) * Math.sin(t * 5.3));
    body.scale.set(1 + breath * 0.008 + talk * 0.012, 1, 1 + breath * 0.014 + talk * 0.02);
    bodyMat.size = 0.023 + talk * 0.007;
    bodyMat.opacity = 0.88 + Math.sin(t * 2.2) * 0.04 + talk * 0.06;
    const pulse = 1 + breath * 0.08 + talk * 0.45;
    core.scale.setScalar(pulse);
    coreRing.scale.setScalar(1 + talk * 0.25);
    coreGlow.scale.setScalar(1 + breath * 0.12 + talk * 0.7);
    coreGlow.material.opacity = 0.07 + talk * 0.14;
    eyes.forEach(e => e.scale.set(1.5 * faceScale, 0.62 * faceScale * (1 + talk * 0.5), 0.6));
    voiceRings.forEach((r, i) => {
      const p = ((t * 0.55 + i / 3) % 1);
      r.scale.setScalar(1 + p * 1.7);
      r.material.opacity = speakLevel * (1 - p) * 0.28;
    });
  };
  g.scale.setScalar(0.93);
  g.position.y = 0.02;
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
