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

export const MODELS = [
  { id: 'reactor', tab: 'ARC REACTOR', name: 'ARC REACTOR', sub: 'CLEAN ENERGY CORE',
    facts: ['Palladium-free core', '3 GJ per second output', 'Self-sustaining reaction'],
    build: arcReactor, voice: ['arc reactor', 'reactor'] },
  { id: 'globe', tab: 'EARTH GLOBE', name: 'EARTH GLOBE', sub: 'ORBITAL DATA VIEW',
    facts: ['Surface data nodes', 'Live data arcs with travelling pulses', 'Satellite in inclined orbit'],
    build: earthGlobe, voice: ['earth globe', 'globe', 'earth'] },
  { id: 'suit', tab: 'IRON SUIT', name: 'IRON SUIT', sub: 'MARK VII ARMOUR',
    facts: ['Exploded view available', 'Repulsor flight system', 'Chest arc reactor'],
    build: ironSuit, voice: ['iron suit', 'suit', 'armour', 'armor'] },
  { id: 'quorum', tab: 'QUORUM CLUSTER', name: 'QUORUM CLUSTER', sub: 'RAFT CONSENSUS · 5 NODES',
    facts: ['Leader Node B, term 1', 'Majority 3 of 5 to commit', 'Replication packets live'],
    build: quorumCluster, voice: ['quorum cluster', 'quorum'] },
  { id: 'turbine', tab: 'TURBINE ENGINE', name: 'TURBINE ENGINE', sub: 'PROPULSION TEST RIG',
    facts: ['9-blade rotor', 'Counter-rotating shroud rings', 'Exhaust particle stream'],
    build: turbine, voice: ['turbine engine', 'turbine', 'engine'] },
];
