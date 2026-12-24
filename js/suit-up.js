// Suit-Up sequence — pure timing/pose math (testable without WebGL).
// Parts fly in from the screen edges and assemble piece by piece onto
// the silhouette: legs first, helmet near-last, reactor ignites, eyes
// light last. Index order matches ironSuit()'s parts[] in models.js:
// [helmet, neck, torso, reactor, pelvis, armL, legL, armR, legR].

export const SUIT_UP_DURATION = 4.4;   // seconds, start -> spoken line
const FLY = 0.85;                      // seconds each part spends flying in

const PARTS = [
  { name: 'helmet',  delay: 2.05, from: [0, 5.2, 1.6],    spin: [0.7, 2.4, 0] },
  { name: 'neck',    delay: 1.75, from: [0, 4.4, -1.8],   spin: [1.8, 0, 0.5] },
  { name: 'torso',   delay: 0.95, from: [-5.6, 0.6, -1.2], spin: [0, -1.6, 0.45] },
  { name: 'reactor', delay: 2.55, from: [0, 0.35, 4.1],   spin: [0, 0, 3.2] },
  { name: 'pelvis',  delay: 0.55, from: [0, -4.6, -1.4],  spin: [0.9, 1.2, 0] },
  { name: 'armL',    delay: 1.35, from: [-6.4, 1.8, 0.8], spin: [0.4, 0, 1.9] },
  { name: 'legL',    delay: 0.05, from: [-3.4, -5.0, 0.6], spin: [0, 1.4, -0.8] },
  { name: 'armR',    delay: 1.50, from: [6.4, 1.8, 0.8],  spin: [0.4, 0, -1.9] },
  { name: 'legR',    delay: 0.20, from: [3.4, -5.0, 0.6], spin: [0, -1.4, 0.8] },
];

const clamp01 = v => Math.min(1, Math.max(0, v));
// Fast arrival, soft settle, tiny overshoot as the part locks on.
const easeOutBack = p => {
  const c = 1.35, q = p - 1;
  return 1 + (c + 1) * q * q * q + c * q * q;
};

/* Pose for one part at `elapsed` seconds into the sequence.
   k = 1 at the edge, 0 locked home. Before its delay the part waits
   off-screen (k=1); it never pops in mid-flight. */
export function suitUpPose(elapsed, index) {
  const part = PARTS[index] || PARTS[0];
  const p = clamp01((elapsed - part.delay) / FLY);
  const ease = easeOutBack(p);
  const k = 1 - ease;
  return {
    name: part.name, p, k,
    offset: part.from.map(v => v * k),
    rotation: part.spin.map(v => v * k),
    locked: p >= 1,
  };
}

const ramp = (elapsed, from, to) => clamp01((elapsed - from) / (to - from));

/* Ignition / HUD levels across the sequence. Reactor ignites after it
   docks (~3.4s), eyes light after that, silhouette fades as armour
   covers it, HUD rings sweep in with the helmet and stay subtle. */
export function suitUpLevels(elapsed) {
  return {
    silhouette: 0.34 * (1 - ramp(elapsed, 0.4, 3.1)),
    reactor: 0.12 + 0.88 * ramp(elapsed, 3.35, 3.85),
    eyes: 0.08 + 0.92 * ramp(elapsed, 3.65, 4.05),
    hud: ramp(elapsed, 1.9, 2.7),
    done: elapsed >= SUIT_UP_DURATION,
  };
}

export const SUIT_PART_COUNT = PARTS.length;
