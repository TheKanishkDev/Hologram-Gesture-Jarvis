import * as THREE from 'three';

/* Reddish-golden ember palette (sir, 2026-12-24): molten gold, ember
   orange, deep red, rose — blended mesh, never plain blue. Names kept
   for call-site stability; CYAN is now the ember primary. The reactor
   core keeps a small icy centre as its one cool accent. */
export const CYAN = 0x6fc3d8, TEAL = 0x9fd8e8, GOLD = 0xe0aa3e,
             VIOLET = 0x5a7d99, CORAL = 0xc96a4a, BLUE = 0x3d6b8a;

/* Shared-material cache: the suit alone had 126 unique materials.
   Static hologram parts share by (kind,color,opacity); parts whose
   opacity is animated at runtime (suit ignition) stay unique.
   depthWrite off: everything here is translucent hologram — writing
   depth only costs fill and hides wireframe behind fill. */
const matCache = new Map();
const sharedMat = (kind, color, opacity) => {
  opacity = Math.round(opacity * 5) / 5;   // quantize: more sharing, same look
  const key = `${kind}|${color}|${opacity}`;
  if (!matCache.has(key)) matCache.set(key, kind === 'wire'
    ? new THREE.MeshBasicMaterial({ color, wireframe: true, transparent: true,
        opacity: opacity*0.72, depthWrite: false })
    /* solid fills are METALLIC standard material: scene lights give real
       specular depth so armour reads as sculpted metal, not flat blob */
    : new THREE.MeshStandardMaterial({ color, transparent: true, opacity,
        depthWrite: false, metalness: 0.85, roughness: 0.32,
        emissive: color, emissiveIntensity: 0.05, side: THREE.DoubleSide }));
  return matCache.get(key);
};
const wire = (geo, color, opacity = 0.85, shared = true) => new THREE.Mesh(geo,
  shared ? sharedMat('wire', color, opacity)
    : new THREE.MeshBasicMaterial({ color, wireframe: true, transparent: true, opacity, depthWrite: false }));
const solid = (geo, color, opacity = 0.9, shared = true) => new THREE.Mesh(geo,
  shared ? sharedMat('solid', color, opacity)
    : new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
const points = (positions, color, size = 0.035, opacity = 0.9) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return new THREE.Points(g, new THREE.PointsMaterial({
    color, size, transparent: true, opacity, depthWrite: false }));
};
const ring = (r, color, tube = 0.012, opacity = 0.9, shared = true) =>
  wire(new THREE.TorusGeometry(r, tube, 6, 64), color, opacity, shared);


/* Merge static meshes under a root by shared material into one mesh
   per material (baked transforms). The suit went 126 draw calls ->
   ~20: same pixels, far less driver/CPU overhead per frame. Meshes in
   `keep` (spinning rings etc.) and Points/Lines are left alone. */
function mergeStatic(root, keep = new Set()) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const byMat = new Map(), remove = [];
  root.traverse(o => {
    if (!o.isMesh || keep.has(o)) return;
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry;
    const pos = g.attributes.position.array;
    const nor = g.attributes.normal?.array;
    const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    const nm = new THREE.Matrix3().getNormalMatrix(m);
    const v = new THREE.Vector3(), out = new Float32Array(pos.length);
    const nout = nor ? new Float32Array(nor.length) : null;
    for (let i = 0; i < pos.length; i += 3) {
      v.fromArray(pos, i).applyMatrix4(m); v.toArray(out, i);
      if (nout) { v.fromArray(nor, i).applyMatrix3(nm).normalize(); v.toArray(nout, i); }
    }
    if (!byMat.has(o.material)) byMat.set(o.material, []);
    byMat.get(o.material).push({ out, nout });
    remove.push(o);
  });
  remove.forEach(o => o.parent?.remove(o));
  for (const [mat, chunks] of byMat) {
    const total = chunks.reduce((n, c) => n + c.out.length, 0);
    const arr = new Float32Array(total); let off = 0;
    const narr = chunks[0].nout ? new Float32Array(total) : null;
    for (const c of chunks) { arr.set(c.out, off); if (narr && c.nout) narr.set(c.nout, off); off += c.out.length; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    if (narr) g.setAttribute('normal', new THREE.BufferAttribute(narr, 3));
    else g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, mat);
    mesh.frustumCulled = false;
    root.add(mesh);
  }
  return root;
}

function arcReactor() {
  const g = new THREE.Group(), spin = [];
  const core = solid(new THREE.SphereGeometry(0.30, 24, 18), 0x9fd8e8, 0.4);
  const coreGlow = new THREE.Mesh(new THREE.SphereGeometry(0.52, 20, 14),
    new THREE.MeshBasicMaterial({ color: CYAN, transparent: true, opacity: 0.10,
      depthWrite: false, blending: THREE.AdditiveBlending }));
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
    mergeStatic(holder);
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
  const sphere = wire(new THREE.SphereGeometry(R, 28, 20), BLUE, 0.32);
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

/* Premium Iron Suit — sculpted Mark VII hologram: gold faceplate with
   angular glowing eyes, red helmet shell, layered pauldrons, chest
   reactor with rings, pec/abs plating, gold panel lines, repulsor
   palms, particle dust. Blended red/gold/ember hologram mesh. */
function ironSuit() {
  const g = new THREE.Group(), spin = [], parts = [];
  const RED = 0xa8161f, DEEP = 0x5f0d16, BRIGHT = 0xd42a20;
  const part = dir => {
    const grp = new THREE.Group();
    grp.userData.home = grp.position.clone();
    grp.userData.dir = new THREE.Vector3(...dir);
    g.add(grp); parts.push(grp); return grp;
  };
  // hologram armor: translucent fill + wireframe skin = blended mesh
  const armor = (parent, geo, color, x=0, y=0, z=0, fill=0.42, wireOp=0.34) => {
    const m = new THREE.Group();
    m.add(solid(geo, color, fill), wire(geo, color, wireOp));
    m.position.set(x, y, z); parent.add(m); return m;
  };
  const line = (parent, pts, color, r=0.008, op=0.9) => {
    const curve = new THREE.CatmullRomCurve3(pts.map(p=>new THREE.Vector3(...p)));
    const m = new THREE.Mesh(new THREE.TubeGeometry(curve, 20, r, 5),
      new THREE.MeshBasicMaterial({color, transparent:true, opacity:op}));
    parent.add(m); return m;
  };
  /* Suit-Up ignition: eye / reactor materials stay UNIQUE (not shared)
     so main.js can dim them before ignition and flare them after.
     mergeStatic keeps the material reference on the merged mesh. */
  const ignite = { eyes: [], reactor: [] };
  const uniqueMat = (color, opacity) => new THREE.MeshBasicMaterial({
    color, transparent: true, opacity, depthWrite: false });
  const glowDisc = (parent, x, y, z, r, color=0xd8f7ff, collect=null) => {
    const d = collect
      ? new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.03, 24),
          uniqueMat(color, 0.98))
      : solid(new THREE.CylinderGeometry(r, r, 0.03, 24), color, 0.98);
    if (collect) collect.push({ mat: d.material, base: 0.98 });
    d.rotation.x = Math.PI/2; d.position.set(x,y,z); parent.add(d);
    const halo = collect
      ? new THREE.Mesh(new THREE.SphereGeometry(r*1.7, 14, 10),
          uniqueMat(CYAN, 0.13))
      : solid(new THREE.SphereGeometry(r*1.7, 14, 10), CYAN, 0.13);
    if (collect) collect.push({ mat: halo.material, base: 0.13 });
    halo.position.set(x,y,z); parent.add(halo); return d;
  };

  /* HELMET — red shell + sculpted gold faceplate */
  const helmet = part([0, 1.1, 0]);
  const shell = armor(helmet, new THREE.SphereGeometry(0.37, 26, 19), RED, 0, 1.64, -0.05, 0.16, 0.5);
  shell.scale.set(1.04, 1.14, 1.04);
  const fp = new THREE.Shape();
  fp.moveTo(-0.255, 0.30);
  fp.bezierCurveTo(-0.30, 0.16, -0.285, 0.02, -0.24, -0.10);
  fp.bezierCurveTo(-0.20, -0.22, -0.15, -0.33, -0.085, -0.385);
  fp.lineTo(0.085, -0.385);
  fp.bezierCurveTo(0.15, -0.33, 0.20, -0.22, 0.24, -0.10);
  fp.bezierCurveTo(0.285, 0.02, 0.30, 0.16, 0.255, 0.30);
  fp.bezierCurveTo(0.14, 0.375, -0.14, 0.375, -0.255, 0.30);
  const face = armor(helmet, new THREE.ExtrudeGeometry(fp,
    {depth:0.15, bevelEnabled:true, bevelThickness:0.045, bevelSize:0.035, bevelSegments:2, curveSegments:14}),
    GOLD, 0, 1.63, 0.16, 0.72, 0.26);
  // brow ridge + cheek seams + jaw line (panel lines)
  line(helmet, [[-0.26,1.86,0.36],[-0.12,1.905,0.41],[0.12,1.905,0.41],[0.26,1.86,0.36]], DEEP, 0.011);
  [-1,1].forEach(s=>{
    line(helmet, [[s*0.25,1.78,0.35],[s*0.235,1.58,0.40],[s*0.17,1.38,0.38],[s*0.10,1.27,0.34]], DEEP, 0.008);
    // angular glowing eye slit + halo (unique mats: suit-up ignition)
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.19,0.042,0.02),
      uniqueMat(0xeafcff, 1));
    ignite.eyes.push({ mat: eye.material, base: 1 });
    eye.position.set(s*0.138, 1.725, 0.43); eye.rotation.z = -s*0.22; helmet.add(eye);
    const eyeGlow = new THREE.Mesh(new THREE.SphereGeometry(0.085,14,10),
      uniqueMat(CYAN, 0.20));
    ignite.eyes.push({ mat: eyeGlow.material, base: 0.20 });
    eyeGlow.scale.set(1.5,0.5,0.4); eyeGlow.position.copy(eye.position);
    eyeGlow.rotation.z = -s*0.16; helmet.add(eyeGlow);
    // ear pod
    const ear = armor(helmet, new THREE.CylinderGeometry(0.085,0.085,0.07,16), GOLD, s*0.345, 1.62, 0.0, 0.3, 0.7);
    ear.rotation.z = Math.PI/2;
  });
  const crown = armor(helmet, new THREE.SphereGeometry(0.375,26,12,0,Math.PI*2,0,1.05), RED, 0,1.66,-0.03,0.34,0.5);
  crown.scale.set(1.02,1.12,1.05);
  // mouth grille slits
  [-0.028,0,0.028].forEach(dy=>{
    const slit = solid(new THREE.BoxGeometry(0.17,0.012,0.015), DEEP, 0.95);
    slit.position.set(0, 1.345+dy, 0.395); helmet.add(slit);
  });
  line(helmet, [[-0.09,1.255,0.36],[0,1.235,0.39],[0.09,1.255,0.36]], GOLD, 0.008);

  /* NECK rings */
  const neck = part([0,0.5,0]);
  [1.24,1.17,1.10].forEach((y,i)=>{
    const r = ring(0.175-i*0.012, i%2?GOLD:RED, 0.016, 0.85);
    r.rotation.x = Math.PI/2; r.position.y = y; neck.add(r);
  });

  /* TORSO — tapered chest, pec plates, abs, reactor */
  const torso = part([0,0,-0.7]);
  const chest = armor(torso, new THREE.CylinderGeometry(0.54,0.35,1.08,22,3), RED, 0,0.58,0, 0.26,0.40);
  chest.scale.set(1.42,1,0.68);
  [-1,1].forEach(s=>{
    const pec = armor(torso, new THREE.SphereGeometry(0.34,20,14), s<0?RED:DEEP, s*0.285,0.88,0.20,0.22,0.55);
    pec.scale.set(1.08,0.72,0.42); pec.rotation.z = -s*0.10;
    line(torso, [[s*0.06,1.06,0.36],[s*0.34,1.02,0.34],[s*0.56,0.86,0.22],[s*0.60,0.62,0.10]], GOLD, 0.010);
    line(torso, [[s*0.58,0.55,0.14],[s*0.46,0.30,0.24],[s*0.30,0.08,0.26]], CYAN, 0.007, 0.75);
  });
  for (let i=0;i<3;i++){ // abs segments
    const ab = armor(torso, new THREE.SphereGeometry(0.30,18,12), i%2?DEEP:RED, 0,0.34-i*0.21,0.13,0.30,0.45);
    ab.scale.set(1.18,0.34,0.42);
  }
  line(torso, [[0,0.62,0.38],[0,0.30,0.34],[0,-0.05,0.28]], GOLD, 0.008);
  const reactor = part([0,0.15,2.0]);
  glowDisc(reactor, 0, 0.84, 0.40, 0.145, 0xd8f7ff, ignite.reactor);
  [0.185,0.225].forEach((r,i)=>{
    const rr = ring(r, i?CYAN:GOLD, 0.013, 0.95); rr.position.set(0,0.84,0.40); reactor.add(rr);
    spin.push({o:rr, axis:'z', speed:i?-0.9:0.7});
  });
  for (let k=0;k<10;k++){ const a=k/10*Math.PI*2;
    const coil = wire(new THREE.BoxGeometry(0.045,0.045,0.04), GOLD, 0.9);
    coil.position.set(Math.cos(a)*0.205, 0.84+Math.sin(a)*0.205, 0.40);
    coil.rotation.z=a; reactor.add(coil);
  }

  /* PELVIS */
  const pelvis = part([0,-0.4,-0.7]);
  const pel = armor(pelvis, new THREE.CylinderGeometry(0.42,0.34,0.42,20), GOLD, 0,-0.18,0,0.18,0.5);
  pel.scale.set(1.22,1,0.66);
  line(pelvis, [[-0.48,-0.05,0.16],[0,-0.14,0.30],[0.48,-0.05,0.16]], RED, 0.011);

  /* ARMS + LEGS */
  [-1,1].forEach(s=>{
    const arm = part([s*1.5,0.35,0]);
    const pauldron = armor(arm, new THREE.SphereGeometry(0.38,22,16), RED, s*0.86,1.08,0,0.42,0.34);
    pauldron.scale.set(1.18,0.72,1.02);
    const pauldron2 = armor(arm, new THREE.SphereGeometry(0.27,20,14), GOLD, s*0.86,0.88,0.02,0.22,0.6);
    pauldron2.scale.set(1.08,0.58,0.95);
    const upper = armor(arm, new THREE.CylinderGeometry(0.20,0.145,0.84,16), DEEP, s*1.00,0.42,0,0.42,0.34);
    upper.rotation.z = s*0.17;
    const elbow = armor(arm, new THREE.SphereGeometry(0.15,14,10), GOLD, s*1.07,-0.02,0.02,0.46,0.42);
    const fore = armor(arm, new THREE.CylinderGeometry(0.15,0.215,0.82,16), RED, s*1.14,-0.46,0.05,0.44,0.36);
    fore.rotation.z = s*0.12;
    [0.68,0.30,-0.22,-0.62].forEach((y,i)=>{
      const band = ring(i<2?0.175:0.195, i%2?RED:GOLD, 0.009, 0.65);
      band.rotation.x=Math.PI/2; band.position.set(s*(0.90+ (0.68-y)*0.09), y, 0.02); arm.add(band);
    });
    const hand = armor(arm, new THREE.SphereGeometry(0.165,14,10), GOLD, s*1.20,-0.98,0.08,0.46,0.4);
    hand.scale.set(0.9,1.12,0.9);
    glowDisc(arm, s*1.20,-0.98,0.24, 0.08);   // repulsor palm

    const leg = part([s*0.9,-1.1,0]);
    const thigh = armor(leg, new THREE.CylinderGeometry(0.26,0.185,0.98,18), RED, s*0.34,-0.72,0,0.28,0.45);
    thigh.rotation.z = s*0.03;
    const knee = armor(leg, new THREE.CylinderGeometry(0.16,0.16,0.09,18), GOLD, s*0.36,-1.24,0.10,0.3,0.7);
    knee.rotation.x = Math.PI/2;
    const shin = armor(leg, new THREE.CylinderGeometry(0.17,0.22,0.96,18), DEEP, s*0.37,-1.74,0,0.30,0.50);
    [-0.45,-1.05,-1.55,-2.02].forEach((y,i)=>{
      const band = ring(i<2?0.225:0.205, i%2?GOLD:RED, 0.009, 0.65);
      band.rotation.x=Math.PI/2; band.position.set(s*0.36,y,0); leg.add(band);
    });
    line(leg, [[s*0.20,-0.35,0.20],[s*0.30,-0.95,0.22],[s*0.36,-1.45,0.20],[s*0.37,-2.05,0.18]], GOLD, 0.008);
    const boot = armor(leg, new THREE.BoxGeometry(0.30,0.16,0.58), RED, s*0.37,-2.30,0.13,0.22,0.6);
    const toe = armor(leg, new THREE.SphereGeometry(0.15,14,10), GOLD, s*0.37,-2.32,0.40,0.28,0.65);
    toe.scale.set(1,0.55,1);
  });

  /* extra armour detail: gold chest chevron, shoulder lights, shin guards */
  line(torso, [[-0.62,0.72,0.30],[-0.30,0.60,0.40],[0,0.66,0.42],[0.30,0.60,0.40],[0.62,0.72,0.30]], GOLD, 0.014);
  line(torso, [[-0.55,1.10,0.26],[0,1.18,0.34],[0.55,1.10,0.26]], BRIGHT, 0.010);
  [-1,1].forEach(s=>{
    glowDisc(torso, s*0.52, 1.02, 0.30, 0.035);
    const guard = armor(torso, new THREE.BoxGeometry(0.34,0.52,0.10), GOLD, s*0.40,0.18,0.24,0.30,0.4);
    guard.rotation.z = -s*0.14;
  });
  /* particle dust — red/gold/cyan blended */
  let seed=987654; const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;
  const dustCols=[[RED,0.45],[GOLD,0.35],[CYAN,0.20]];
  dustCols.forEach(([color,frac])=>{
    const pts=[];
    for(let i=0;i<650*frac;i++){
      const a=rnd()*Math.PI*2, r=0.75+rnd()*1.15;
      pts.push(Math.cos(a)*r, -2.3+rnd()*4.5, Math.sin(a)*r*0.7);
    }
    const p=points(pts,color,0.028,0.5); p.material.blending=THREE.AdditiveBlending;
    g.add(p); spin.push({o:p,axis:'y',speed:0.05});
  });
  const halo = ring(2.0, CYAN, 0.01, 0.55);
  halo.rotation.x = Math.PI/2; halo.position.y = -2.48; g.add(halo);
  const halo2 = ring(1.65, GOLD, 0.008, 0.45);
  halo2.rotation.x = Math.PI/2; halo2.position.y = -2.40; g.add(halo2);
  spin.push({o:halo,axis:'z',speed:0.25},{o:halo2,axis:'z',speed:-0.35});

  /* SUIT-UP silhouette: faint wireframe body the armour assembles onto.
     Hidden in normal view; main.js fades it in only during suit-up.
     Cheap primitives, one shared unique material, merged to 1 draw. */
  const silhouetteMat = uniqueMat(CYAN, 0);
  const silhouette = new THREE.Group();
  const sil = (geo, x, y, z, sx=1, sy=1, sz=1, rz=0) => {
    const m = new THREE.Mesh(geo, silhouetteMat);
    m.material.wireframe = true;
    m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.z = rz;
    silhouette.add(m); return m;
  };
  sil(new THREE.SphereGeometry(0.37, 18, 13), 0, 1.64, 0, 1.04, 1.14, 1.04);
  sil(new THREE.CylinderGeometry(0.54, 0.35, 1.08, 16, 2), 0, 0.58, 0, 1.28, 1, 0.64);
  sil(new THREE.CylinderGeometry(0.42, 0.34, 0.42, 14), 0, -0.18, 0, 1.22, 1, 0.66);
  [-1, 1].forEach(s => {
    sil(new THREE.CylinderGeometry(0.19, 0.15, 1.75, 10), s*0.99, 0.0, 0.02, 1, 1, 1, s*0.07);
    sil(new THREE.CylinderGeometry(0.25, 0.20, 1.95, 12), s*0.36, -1.35, 0, 1, 1, 1, s*0.02);
  });
  mergeStatic(silhouette);
  silhouette.visible = false;
  g.add(silhouette);

  /* SUIT-UP HUD rings: sweep in as the helmet docks, then stay as a
     subtle targeting frame around the assembled suit. */
  const hudRings = [];
  [[2.35, CYAN, 0.55, 0.5], [2.6, GOLD, -0.38, -0.35], [1.95, TEAL, 0.9, 0.8]]
    .forEach(([r, color, tilt, speed]) => {
      const mat = uniqueMat(color, 0);
      mat.wireframe = true;
      const holder = new THREE.Group();
      const t = new THREE.Mesh(new THREE.TorusGeometry(r, 0.011, 5, 72), mat);
      t.rotation.x = Math.PI / 2 + tilt;
      t.position.y = -0.25;
      // tick marks around the ring (merged, same material)
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2;
        const tick = new THREE.Mesh(
          new THREE.BoxGeometry(0.02, k % 6 === 0 ? 0.16 : 0.08, 0.02), mat);
        tick.position.set(Math.cos(a) * r, Math.sin(a) * r, 0);
        tick.rotation.z = a + Math.PI / 2;
        t.add(tick);
      }
      holder.add(t);
      mergeStatic(holder);
      g.add(holder);
      spin.push({ o: holder, axis: 'y', speed });
      hudRings.push({ mat, base: 0.5 });
    });

  const spinning = new Set(spin.map(s2 => s2.o));
  parts.forEach(partGrp => mergeStatic(partGrp, spinning));
  g.scale.setScalar(0.92);
  g.position.y = 0.16;
  /* fx levels 0..1, driven by main.js suit-up sequence. Normal view:
     reactor/eyes fully lit, silhouette hidden, HUD rings faint. */
  const fx = {
    setLevels({ reactor = 1, eyes = 1, silhouette: silLevel = 0, hud = 0 } = {}) {
      ignite.reactor.forEach(({ mat, base }) => { mat.opacity = base * reactor; });
      ignite.eyes.forEach(({ mat, base }) => { mat.opacity = base * eyes; });
      silhouetteMat.opacity = silLevel;
      silhouette.visible = silLevel > 0.01;
      hudRings.forEach(({ mat, base }) => { mat.opacity = base * hud; });
    },
  };
  fx.setLevels({ hud: 0.22 });
  return { group: g, spin, explode: parts, fx };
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
    node.add(solid(new THREE.SphereGeometry(0.13, 14, 10), leader ? GOLD : TEAL));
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
  mergeStatic(rotor);
  rotor.add(solid(new THREE.SphereGeometry(0.34, 18, 12), GOLD));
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
    build: arcReactor, idle: 'spin', voice: ['arc reactor', 'reactor'] },
  { id: 'globe', tab: 'EARTH GLOBE', name: 'EARTH GLOBE', sub: 'ORBITAL DATA VIEW',
    facts: ['Surface data nodes', 'Live data arcs with travelling pulses', 'Satellite in inclined orbit'],
    build: earthGlobe, idle: 'spin', voice: ['earth globe', 'globe', 'earth'] },
  { id: 'suit', tab: 'IRON SUIT', name: 'IRON SUIT', sub: 'MARK VII ARMOUR',
    facts: ['Exploded view available', 'Repulsor flight system', 'Chest arc reactor'],
    build: ironSuit, idle: 'heroic', voice: ['iron suit', 'suit', 'armour', 'armor'] },
  { id: 'quorum', tab: 'QUORUM CLUSTER', name: 'QUORUM CLUSTER', sub: 'RAFT CONSENSUS · 5 NODES',
    facts: ['Leader Node B, term 1', 'Majority 3 of 5 to commit', 'Replication packets live'],
    build: quorumCluster, idle: 'spin', voice: ['quorum cluster', 'quorum'] },
  { id: 'turbine', tab: 'TURBINE ENGINE', name: 'TURBINE ENGINE', sub: 'PROPULSION TEST RIG',
    facts: ['9-blade rotor', 'Counter-rotating shroud rings', 'Exhaust particle stream'],
    build: turbine, idle: 'spin', voice: ['turbine engine', 'turbine', 'engine'] },
];
