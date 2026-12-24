// MediaPipe Hands wrapper. Inference is throttled to ~30fps and decoupled
// from rendering; the main loop interpolates the cursor between results.
export class GestureEngine {
  constructor(video, overlay, handlers) {
    this.video = video;
    this.overlay = overlay;
    this.ctx = overlay.getContext('2d');
    this.handlers = handlers;
    this.running = false;
    this.busy = false;
    this.stabilizer = new HandStabilizer();
    this.lastSend = 0;
    this.stream = null;
  }

  async start() {
    if (typeof Hands === 'undefined')
      throw Object.assign(new Error('Hand-tracking library failed to load. Check your connection and retry.'),
        { name: 'LibraryError' });
    // Permission first, so Chrome's prompt appears immediately on the tap.
    this.stream = await navigator.mediaDevices.getUserMedia({
      // Higher capture resolution = finer landmarks = steadier fingertip.
      video: { width: { ideal: 1280 }, height: { ideal: 720 },
        frameRate: { ideal: 60, min: 24 }, facingMode: 'user' },
      audio: false,
    });
    this.video.srcObject = this.stream;
    await this.video.play();

    this.hands = new Hands({
      locateFile: f => `https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1675469240/${f}`,
    });
    this.hands.setOptions({
      // Full model (complexity 1): noticeably steadier landmarks than lite;
      // sir's RTX 3050 handles it easily at the 30fps inference throttle.
      maxNumHands: 2, modelComplexity: 1,
      minDetectionConfidence: 0.65, minTrackingConfidence: 0.6,
    });
    this.hands.onResults(r => this.onResults(r));
    this.running = true;
    this.loop();
  }

  stop() {
    this.running = false;
    this.stream?.getTracks().forEach(t => t.stop());
    this.stream = null;
  }

  /* Newest frame only (top learning from gesture-mouse builders):
     stale buffered frames add 33-100ms lag no filter can fix.
     requestVideoFrameCallback fires per NEW camera frame; if inference
     is still busy we DROP that frame instead of queueing it, so we
     always track the freshest image. No artificial 30fps cap: on a
     fast GPU we track at full camera rate. */
  loop() {
    if (!this.running) return;
    const step = async () => {
      if (!this.running) return;
      /* Inference capped ~45/s: uncapped 60fps MediaPipe (full model,
         1280x720) competed with rendering for the same GPU and the
         whole page lagged. Still newest-frame-only — frames between
         inferences are dropped, never queued — and 45/s is well past
         what the vote/hold gesture logic needs to feel instant. */
      if (!this.busy && this.video.readyState >= 2 &&
          performance.now() - (this.lastSendAt || 0) >= 22) {
        this.lastSendAt = performance.now();
        this.busy = true;
        const t0 = performance.now();
        try { await this.hands.send({ image: this.video }); }
        catch (e) { this.handlers.onError?.(e); }
        const dt = performance.now() - t0;
        this.inferMs = this.inferMs ? this.inferMs * 0.85 + dt * 0.15 : dt;
        if (this.lastResultAt) {
          const fps = 1000 / Math.max(1, t0 - this.lastResultAt);
          this.fps = this.fps ? this.fps * 0.85 + fps * 0.15 : fps;
        }
        this.lastResultAt = t0;
        this.busy = false;
      }
      this.loop();
    };
    if (this.video.requestVideoFrameCallback)
      this.video.requestVideoFrameCallback(step);
    else requestAnimationFrame(step);
  }

  onResults(results) {
    const hands = results.multiHandLandmarks || [];
    this.draw(hands);
    const classified = hands.map((lm, i) => {
      const h = classify(lm);
      const hd = results.multiHandedness?.[i];
      if (hd) { h.handedness = hd.label; h.handScore = hd.score; }
      return h;
    });
    this.handlers.onHands?.(this.stabilizer.update(classified),
      { fps: this.fps || 0, inferMs: this.inferMs || 0 });
  }

  draw(hands) {
    const { overlay, ctx, video } = this;
    /* Overlay at half video res (CSS stretches it): quarter the
       canvas pixels to clear/stroke every result, same look. */
    const ow = Math.round((video.videoWidth || 640) / 2);
    if (overlay.width !== ow) {
      overlay.width = ow;
      overlay.height = Math.round((video.videoHeight || 480) / 2);
    }
    ctx.clearRect(0, 0, overlay.width, overlay.height);
    const links = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],
      [9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];
    for (const lm of hands) {
      ctx.strokeStyle = 'rgba(255,150,70,.8)'; ctx.lineWidth = 2;
      ctx.beginPath();
      for (const [a, b] of links) {
        ctx.moveTo((1 - lm[a].x) * overlay.width, lm[a].y * overlay.height);
        ctx.lineTo((1 - lm[b].x) * overlay.width, lm[b].y * overlay.height);
      }
      ctx.stroke();
      ctx.fillStyle = '#ffd166';
      for (const p of lm) {
        ctx.beginPath();
        ctx.arc((1 - p.x) * overlay.width, p.y * overlay.height, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/* Research-backed classification (viral Jarvis / Hand-Space builds):
   pinch is a RATIO to hand size (wrist→middle knuckle), never an absolute
   distance — absolute thresholds break as the hand moves toward/away from
   the camera, which is exactly why pinch felt unreliable. Finger state is
   joint-angle based, steadier than distance-to-wrist at odd angles. */
const angleAt = (a, b, c) => {
  const v1 = { x: a.x - b.x, y: a.y - b.y }, v2 = { x: c.x - b.x, y: c.y - b.y };
  const m = Math.hypot(v1.x, v1.y) * Math.hypot(v2.x, v2.y) || 1;
  return Math.acos(Math.min(1, Math.max(-1, (v1.x * v2.x + v1.y * v2.y) / m)));
};
export function classify(lm) {
  /* Hand size = median of three palm measures (wrist->middle knuckle,
     palm width 5->17 scaled, wrist->index knuckle scaled). One measure
     wobbles when fingers curl/rotate; the median keeps pinch ratio
     thresholds in stable "palm units" at any camera distance. */
  const sizeEst = [dist(lm[0], lm[9]), dist(lm[5], lm[17]) * 1.12,
                   dist(lm[0], lm[5]) * 1.35].sort((a, b) => a - b);
  const handSize = Math.max(0.05, sizeEst[1]);
  /* Per-finger state. SIR'S BUG: pointing = index extended, other three
     folded — counting "3 curled" read that as a FIST and froze the cursor.
     Now the INDEX decides: index extended can NEVER be a fist; a fist
     requires the index finger itself folded shut too. */
  const fingers = [[5,6,7,8],[9,10,11,12],[13,14,15,16],[17,18,19,20]]
    .map(([mcp, pip, dip, tip]) => {
      const bend = angleAt(lm[mcp], lm[pip], lm[dip]) +
                   angleAt(lm[pip], lm[dip], lm[tip]);
      // Also: a straight finger's tip sits far from its knuckle.
      const reach = dist(lm[mcp], lm[tip]) / handSize;
      // Extension ratio (tip vs PIP distance from knuckle) is rotation
      // invariant: straight finger tip sits much farther than its PIP.
      const extRatio = dist(lm[mcp], lm[tip]) /
        Math.max(0.01, dist(lm[mcp], lm[pip]));
      return {
        bend, reach, extRatio,
        extended: (bend > 5.0 || reach > 0.72) && extRatio > 1.12,
        curled: bend < 3.7 && reach < 0.62,
      };
    });
  const curled = fingers.filter(f => f.curled).length;
  const extended = fingers.filter(f => f.extended).length;
  // Thumb state too, for a reliable fully-open-hand classification.
  const thumbBend = angleAt(lm[2], lm[3], lm[4]);
  const thumbExtended = thumbBend > 2.35 &&
    dist(lm[2], lm[4]) / handSize > 0.42;
  const indexExtended = fingers[0].extended;
  const indexCurled = fingers[0].curled;
  const pointing = indexExtended && extended <= 2;
  const pinchDist = dist(lm[4], lm[8]);
  const pinchRatio = pinchDist / handSize;
  // A fist's thumb rests near the tucked index tip, so pinch distance
  // alone would steal fist detection: index folded shut = never pinch.
  const pinch = pinchRatio < 0.30 && !pointing && !indexCurled;
  /* Cursor = index fingertip while pointing; as thumb closes in, blend to
     the thumb-index midpoint (the proven pinch point) so grabbing a card
     does not make the cursor jump sideways. */
  const blend = pointing ? 0   // pointing: cursor is the fingertip, exactly
    : Math.min(1, Math.max(0, (0.55 - pinchRatio) / 0.3));
  const cx = lm[8].x + ((lm[4].x + lm[8].x) / 2 - lm[8].x) * blend;
  const cy = lm[8].y + ((lm[4].y + lm[8].y) / 2 - lm[8].y) * blend;
  return {
    landmarks: lm, handSize, pinchRatio, fingers,
    indexExtended, indexCurled, pointing,
    cursor: { x: 1 - cx, y: cy },
    // Raw points for the stabilizer's anchored pinch: the fingertip is
    // where sir hovers; the pinch point sits LOWER (thumb below index),
    // so switching to it directly made the cursor drop on pinch.
    fingertip: { x: 1 - lm[8].x, y: lm[8].y },
    pinchPoint: { x: 1 - (lm[4].x + lm[8].x) / 2, y: (lm[4].y + lm[8].y) / 2 },
    pinch, pinchDist, curled, extended,
    // FIST only when the index is folded too — pointing is never a fist.
    fist: indexCurled && curled >= 3 && !pinch,
    openHand: extended >= 3 && curled === 0 && !pinch,
    thumbExtended,
    // Fully open hand: fingers + thumb out.
    // >=3 (not 4): the pinky under-detects on real hands; curled===0
    // still guarantees no finger is folded shut.
    allFingersOpen: extended >= 3 && curled === 0 && thumbExtended && !pinch,
    // Palm CENTROID (wrist + 4 knuckles): far steadier than one knuckle
    // for two-hand distance / swipe, fingers moving don't drag it.
    palm: { x: 1 - (lm[0].x + lm[5].x + lm[9].x + lm[13].x + lm[17].x) / 5,
            y: (lm[0].y + lm[5].y + lm[9].y + lm[13].y + lm[17].y) / 5 },
  };
}

export function permissionMessage(err, kind) {
  const name = err?.name || '';
  if (name === 'NotAllowedError' || name === 'SecurityError')
    return `${kind} permission was blocked. Click the lock/tune icon in Chrome's address bar, ` +
      `allow ${kind} for this site, then tap Retry. Also check Windows Settings → Privacy & ` +
      `security → ${kind} → turn on access and allow desktop apps.`;
  if (name === 'NotFoundError' || name === 'OverconstrainedError')
    return `No ${kind.toLowerCase()} device was found on this PC. Connect one, then tap Retry.`;
  if (name === 'NotReadableError' || name === 'AbortError')
    return `The ${kind.toLowerCase()} is busy in another app. Close that app, then tap Retry.`;
  return err?.message || `${kind} could not start. Tap Retry.`;
}

/* ---------- stability: One Euro filter + gesture hysteresis ----------
   Raw MediaPipe landmarks jitter several pixels frame to frame, which made
   the cursor shake. The One Euro filter smooths heavily while the hand is
   still and loosens as it moves fast, so the cursor feels locked-on yet
   responsive. Gesture states use different enter/exit thresholds and must
   persist briefly before switching, so PINCH/FIST/OPEN never flicker and
   single-frame misclassifications are ignored. */
export class OneEuro {
  // Heavier still-hand smoothing than before (sir: cursor must NOT shake
  // when the finger is held still), beta keeps fast moves responsive.
  constructor(minCutoff = 0.55, beta = 7, dCutoff = 1.0) {
    this.minCutoff = minCutoff; this.beta = beta; this.dCutoff = dCutoff;
    this.x = null; this.dx = 0; this.t = null;
  }
  static alpha(cutoff, dt) {
    const tau = 1 / (2 * Math.PI * cutoff);
    return 1 / (1 + tau / dt);
  }
  filter(x, t) {                       // t in seconds
    if (this.x === null) { this.x = x; this.t = t; return x; }
    const dt = Math.min(0.1, Math.max(0.001, t - this.t)); this.t = t;
    const dxRaw = (x - this.x) / dt;
    this.dx += OneEuro.alpha(this.dCutoff, dt) * (dxRaw - this.dx);
    const cutoff = this.minCutoff + this.beta * Math.abs(this.dx);
    this.x += OneEuro.alpha(cutoff, dt) * (x - this.x);
    return this.x;
  }
  reset() { this.x = null; this.dx = 0; this.t = null; }
}

/* Point pipeline: outlier rejection (huge one-frame jump ignored unless
   it persists) → One Euro → small predictive lead → deadzone. The lead
   (velocity x ~35ms, capped, zero at rest) cancels filter+inference lag
   while moving without overshoot when stopping — the trick smooth
   gesture-mouse builds use. No median stage: it cost a frame of lag. */
export class PointFilter {
  constructor() {
    this.fx = new OneEuro(); this.fy = new OneEuro(); this.out = null;
    this.hist = []; this.lastRaw = null; this.outlierStreak = 0;
  }
  update(p, t) {
    if (this.lastRaw && Math.hypot(p.x - this.lastRaw.x, p.y - this.lastRaw.y) > 0.16) {
      if (++this.outlierStreak < 3) return this.out || p;   // spike: ignore
      this.hist = []; this.fx.reset(); this.fy.reset();     // real jump: re-acquire
    } else this.outlierStreak = 0;
    this.lastRaw = p;
    let x = this.fx.filter(p.x, t), y = this.fy.filter(p.y, t);
    const speed = Math.hypot(this.fx.dx, this.fy.dx);
    if (speed > 0.12) {           // moving: lead ahead, capped
      const lead = 0.035;
      x += Math.max(-0.02, Math.min(0.02, this.fx.dx * lead));
      y += Math.max(-0.02, Math.min(0.02, this.fy.dx * lead));
    }
    // Deadzone (~3px): residual micro-movement is jitter — hold still.
    if (!this.out || Math.hypot(x - this.out.x, y - this.out.y) > 0.0028)
      this.out = { x, y };
    return this.out;
  }
  reset() {
    this.fx.reset(); this.fy.reset(); this.out = null;
    this.hist = []; this.lastRaw = null; this.outlierStreak = 0;
  }
}

/* Map the comfortable centre of the camera view to the full screen, so sir
   does not have to stretch to the frame edges to reach corner cards. */
const remap = (v, lo, hi) => Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
export const mapCursor = p => ({ x: remap(p.x, 0.14, 0.86), y: remap(p.y, 0.10, 0.90) });

/* Stricter confirmation: a gesture must be held deliberately before it
   counts, so normal hand movement never triggers an action. */
const HOLD_MS = { pinch: 50, fist: 120, openHand: 120, point: 0 };

/* CENTER-START air swipe — sir's exact rule (2026-12-24): a swipe
   counts ONLY when the hand starts near the MIDDLE of the screen and
   moves middle -> right (next) or middle -> left (previous). The
   return stroke back to the middle NEVER counts as the opposite
   swipe, a movement starting from a side NEVER counts, and there is
   no swipe unless it is middle-to-side. Any hand shape counts — pose
   never gates, only where the stroke starts and ends.
   Coordinates are the mirrored screen frame (palm.x already flipped
   in classify): x grows toward sir's right, so dx>0 = swipe right.

   Reliability audit (2026-12-24, sir: "swipe is not working"): the
   old gates rejected ordinary swipes — a natural ~700ms middle-to-
   side stroke, a pointing flick under ~450ms, a stroke ending at
   x=0.68, a hand brought quickly into the middle then swiped, and
   any stroke after a blocked frame (pinch misread / mode lock) in
   the middle all silently failed, and the peak-velocity scan
   measured the whole stroke instead of the fastest sub-segment.
   Gates are now calibrated to a deliberate human stroke while the
   middle-to-side rule itself is unchanged: center zone x 0.36-0.64
   arms, crossing x >= 0.67 / x <= 0.33 with real travel, mostly-
   horizontal motion and swipe speed fires exactly once. After
   firing, the hand must re-enter the middle and settle briefly
   before the next swipe can arm — return stroke, side-to-center
   pass-through and side starts still never fire. */
export const SWIPE_CENTER_MIN = 0.36, SWIPE_CENTER_MAX = 0.64;
export const SWIPE_LEFT_MAX = 0.33, SWIPE_RIGHT_MIN = 0.67;
export const SWIPE_SETTLE_MS = 120;
const inSwipeCenter = x => x >= SWIPE_CENTER_MIN && x <= SWIPE_CENTER_MAX;

/* Pure middle-to-side decision over an armed trail: the latest point
   must be past a side threshold and some segment starting INSIDE the
   center zone must reach it with swipe kinematics. A trail that
   starts at a side, ends in the center (return stroke), or only
   wiggles in the middle returns 0. */
export function swipeDirection(trail, now, opts = {}) {
  const peakMin = opts.peakMin ?? 0.32, avgMin = opts.avgMin ?? 0.25;
  if (!trail || trail.length < 3) return 0;
  const last = trail[trail.length - 1];
  if (now !== undefined && now - last.t > 160) return 0;   // stale trail
  const dir = last.x >= SWIPE_RIGHT_MIN ? 1
    : last.x <= SWIPE_LEFT_MAX ? -1 : 0;
  if (!dir) return 0;                    // not middle-to-side (yet)
  for (let s = 0; s <= trail.length - 3; s++) {
    const first = trail[s];
    if (!inSwipeCenter(first.x)) continue;   // stroke must start middle
    const dtMs = last.t - first.t;
    if (dtMs > 900) continue;
    if (dtMs < 60) break;
    const dx = last.x - first.x, dy = last.y - first.y;
    if (Math.sign(dx) !== dir) continue;
    const adx = Math.abs(dx);
    if (adx < 0.14) continue;              // real middle-to-side travel
    if (adx < Math.abs(dy) * 1.15) continue;               // mostly horizontal
    const avgVel = adx / dtMs * 1000;                      // frame-widths / s
    if (avgVel < avgMin) continue;         // slow traverse is not a swipe
    let path = 0, peakVel = 0;
    for (let i = s + 1; i < trail.length; i++) {
      path += Math.abs(trail[i].x - trail[i - 1].x);
      /* Peak velocity over the SHORTEST >=50ms sub-segment ending at
         i (single-frame landmark jumps must not read as swipe speed,
         but an ease-in stroke's fast middle must count). */
      for (let j = i - 1; j >= s; j--) {
        const d = trail[i].t - trail[j].t;
        if (d >= 50) {
          peakVel = Math.max(peakVel,
            Math.abs(trail[i].x - trail[j].x) / d * 1000);
          break;
        }
      }
    }
    if (path > 0 && adx / path < 0.50) continue;           // wiggle / reversal
    if (peakVel < peakMin) continue;                       // never actually fast
    return dir;
  }
  return 0;
}

/* Stateful center-arming swipe detector (sir's rule above).
   States: awaiting center -> armed (hand in the middle) -> fired /
   side arrival -> awaiting center with a settle requirement.
   Arming: first appearance in the center (no side start was ever
   observed), a slow entry into the center, or a brief slow settle
   there arms. A fast entry tracked FROM a side (return stroke,
   side-to-center pass-through) or any re-entry after a swipe must
   settle slow in the center for SWIPE_SETTLE_MS before arming, so
   continuing through the middle to the other side never fires.
   Blocked frames (pinch-carry / two-hand expand / mode lock) drop
   the trail but do not poison arming while the hand stays in the
   middle. While armed, leaving the center starts a completion
   window: cross the side threshold with swipe kinematics inside it
   or the stroke is spent and the hand must re-center + settle. */
export class SwipeDetector {
  constructor() { this.reset(); }
  reset() {
    this.trail = []; this.hist = [];
    this.armed = false; this.needSettle = false; this.seen = false;
    this.settleSince = null; this.exitAt = null; this.wasCenter = false;
    this.lastFireAt = -Infinity;
  }
  #disarm(needSettle = true) {
    this.armed = false; this.needSettle = needSettle;
    this.settleSince = null; this.exitAt = null; this.trail = [];
  }
  /* p = raw palm centroid {x,y} in mirrored screen coords;
     blocked = pinch-carry / two hands / a mode lock owns tracking
     (exclusive tracking preserved). pointing raises the velocity
     bar a little: a pointing hand legitimately traverses the
     screen to reach cards, so only a deliberate pointing flick
     from the middle swipes — every other shape swipes at the
     normal bar. Returns -1/0/1. */
  push(p, now, blocked = false, pointing = false) {
    // Smoothed velocity over ~120ms: raw frame-to-frame palm jitter
    // must not read as movement, and a fast pass through the center
    // must read as fast even between dropped frames.
    this.hist.push({ x: p.x, y: p.y, t: now });
    while (this.hist.length > 2 && now - this.hist[0].t > 120)
      this.hist.shift();
    const h0 = this.hist[0];
    const vel = now > h0.t
      ? Math.hypot(p.x - h0.x, p.y - h0.y) / (now - h0.t) * 1000 : 0;
    const center = inSwipeCenter(p.x);
    const firstSeen = !this.seen;
    this.seen = true;
    if (blocked) {
      /* Another mode owns tracking: drop any stroke. Staying in the
         middle keeps arming available the moment it releases (a
         pinch misread in the center must not kill the next swipe);
         blocked travel outside the middle still needs a settle. */
      this.#disarm(!center);
      this.wasCenter = center;
      return 0;
    }

    if (!this.armed) {
      this.wasCenter = center;
      if (!center) { this.settleSince = null; return 0; }
      /* Fast entry into the middle tracked from a side = return
         stroke / pass-through: it must settle before it can arm.
         A hand first seen in the middle never started at a side. */
      if (vel >= 0.45 && !firstSeen) this.needSettle = true;
      if (!this.needSettle) {
        this.armed = true;
        this.trail = [{ x: p.x, y: p.y, t: now }];
        return 0;
      }
      if (vel < 0.45) {
        if (this.settleSince === null) this.settleSince = now;
        if (now - this.settleSince >= SWIPE_SETTLE_MS) {
          this.armed = true; this.needSettle = false;
          this.settleSince = null;
          this.trail = [{ x: p.x, y: p.y, t: now }];
        }
      } else this.settleSince = null;
      return 0;
    }

    /* Armed: the hand was in the middle. Track the stroke. */
    this.trail.push({ x: p.x, y: p.y, t: now });
    while (this.trail.length && now - this.trail[0].t > 1000)
      this.trail.shift();
    if (center) {
      if (!this.wasCenter) {
        /* Drifted out of the middle and back without swiping: that
           excursion is spent — re-center + settle before re-arming,
           so a reversal through the middle never fires. */
        this.#disarm(true); this.wasCenter = true; return 0;
      }
      this.exitAt = null;
      return 0;
    }
    this.wasCenter = false;
    if (this.exitAt === null) this.exitAt = now;
    const dir = swipeDirection(this.trail, now,
      pointing ? { peakMin: 0.45, avgMin: 0.32 } : {});
    if (dir !== 0) {
      this.#disarm(true);          // return stroke can never flip back
      this.lastFireAt = now;
      return dir;
    }
    /* Stroke spent: outside the middle too long without a valid
       middle-to-side crossing (side hover / slow traverse). */
    if (now - this.exitAt > 900) this.#disarm(true);
    return 0;
  }
}

/* One hand's gesture state machine (hysteresis + hold times). Used for
   both hands so two-hand sizing sees both palms reliably. */
class GestureState {
  constructor() {
    this.state = 'point'; this.candidate = null; this.since = 0;
    this.votes = []; this.settleUntil = 0;
  }
  desired(h) {
    // Wide hysteresis band (research: start ~0.26, end ~0.45 of hand size)
    // stops pinch chattering on borderline frames.
    const pinchIn = h.pinchRatio < 0.27, pinchOut = h.pinchRatio > 0.46;
    if (h.pointing) return 'point';   // index up = pointing, NEVER fist/pinch
    if (h.indexCurled && h.curled >= 3) return 'fist';  // fist beats pinch
    if (this.state === 'pinch' && !pinchOut) return 'pinch';
    if (pinchIn) return 'pinch';
    // Fist hysteresis, but the index opening always breaks the fist.
    if (this.state === 'fist' && h.indexCurled && h.curled >= 2) return 'fist';
    if (h.indexCurled && h.curled >= 3) return 'fist';
    if (this.state === 'openHand' && h.extended >= 2 && h.curled <= 1) return 'openHand';
    if (h.extended >= 3 && h.curled === 0) return 'openHand';
    return 'point';
  }
  update(h, now) {
    let want = this.desired(h);
    /* Pose settle: right after a big pose change (fist/open), fingers
       pass through pinch-like shapes. Suppress pinch adoption briefly
       so transitions never fire accidental grabs. */
    if (want === 'pinch' && this.state !== 'pinch' && now < this.settleUntil)
      want = this.state;
    /* Five-frame vote (asymmetric): adopting pinch/fist needs 3 of the
       last 5 readings + hold time; releasing needs only 2 — a single
       bad frame never clicks, and release never feels stuck. */
    this.votes.push(want); if (this.votes.length > 5) this.votes.shift();
    const votesFor = this.votes.filter(v => v === want).length;
    const need = (want === 'pinch' || want === 'fist') ? 3 : 2;
    if (want === this.state) this.candidate = null;
    else if (want !== this.candidate) { this.candidate = want; this.since = now; }
    else if (now - this.since >= (HOLD_MS[want] ?? 80) && votesFor >= need) {
      const prev = this.state;
      this.state = want; this.candidate = null; this.votes = [];
      if (prev === 'fist' || prev === 'openHand' ||
          want === 'fist' || want === 'openHand')
        this.settleUntil = now + 120;
    }
    h.pinch = this.state === 'pinch';
    h.fist = this.state === 'fist';
    h.openHand = this.state === 'openHand';
    h.gesture = this.state;
    h.fistForming = want === 'fist' && h.indexCurled; // index folding shut
    h.pinchForming = want === 'pinch' && this.state !== 'pinch';
    return this.state;
  }
  reset() { this.state = 'point'; this.candidate = null; this.votes = []; this.settleUntil = 0; }
}

/* Fist pull: fist pulled DOWN collapses the UI to minimal; fist
   pulled UP restores it. ROOT CAUSE of sir's "still not minimizing"
   (2026-12-24): direction was decided by which half the fist was in
   when detection CONFIRMED (vote + 120ms hold) — by then his pull
   had already carried the fist past midline, so it armed "restore"
   and pulling down counted as the wrong way and reset. Also the
   strict fist state (index curled + 3 curled) often never confirmed
   during a moving pull, and one dropped tracking frame in main.js
   reset the detector outright.
   Now VERY forgiving: direction comes from travel between the
   highest/lowest points seen while fist-like (extremes tracking),
   the caller says which direction it wants (minimize unless already
   collapsed), fist-FORMING counts, travel is only 0.12 of frame,
   dropout grace 800ms, window 4s. A fist held still still never
   fires — travel is required. Mostly-horizontal = swipe, not pull. */
export function isFistLike(h) {
  return !!h && !h.pointing &&
    (h.fist || h.fistForming ||
     (h.indexCurled && h.curled >= 2) ||
     (!h.indexExtended && h.curled >= 3));
}
export const FIST_PULL_TRAVEL = 0.12;
export class FistPullDetector {
  constructor() { this.reset(); }
  reset() { this.anchor = null; this.lastFireAt = -Infinity;
            this.progress = 0; this.armedDir = null; }
  push(p, now, isFist, blocked = false, preferDir = null) {
    if (blocked) { this.anchor = null; this.progress = 0;
                   this.armedDir = null; return null; }
    if (!isFist) {
      // dropout grace: keep the anchor, fist/tracking flickers mid-pull
      if (this.anchor && now - this.anchor.lastFistAt > 800) {
        this.anchor = null; this.progress = 0; this.armedDir = null;
      }
      return null;
    }
    if (!this.anchor || now - this.anchor.t > 4000) {
      this.anchor = { minX: p.x, minY: p.y, maxX: p.x, maxY: p.y,
                      t: now, lastFistAt: now };
      this.progress = 0; this.armedDir = preferDir;
      return null;
    }
    const a = this.anchor; a.lastFistAt = now;
    if (p.y < a.minY) { a.minY = p.y; a.minX = p.x; }
    if (p.y > a.maxY) { a.maxY = p.y; a.maxX = p.x; }
    const downTravel = p.y - a.minY, upTravel = a.maxY - p.y;
    const downDx = Math.abs(p.x - a.minX), upDx = Math.abs(p.x - a.maxX);
    // Mostly-horizontal travel is a swipe, never a pull.
    const ok = (travel, dx) => travel >= FIST_PULL_TRAVEL &&
      dx < travel + 0.05;  // diagonal ok, sideways swipe never
    const dirs = preferDir ? [preferDir] : ['down', 'up'];
    this.armedDir = preferDir ||
      (downTravel >= upTravel ? 'down' : 'up');
    const travel = this.armedDir === 'down' ? downTravel : upTravel;
    this.progress = Math.max(0, Math.min(1, travel / FIST_PULL_TRAVEL));
    for (const dir of dirs) {
      const tr = dir === 'down' ? downTravel : upTravel;
      const dx = dir === 'down' ? downDx : upDx;
      if (ok(tr, dx) && now - this.lastFireAt > 900) {
        this.lastFireAt = now; this.anchor = null;
        this.progress = 1; this.armedDir = dir;
        return dir;
      }
    }
    return null;
  }
}

/* Fist-open suppression after a fist PULL (sir, 2026-12-24):
   pull-down minimize worked, but pull-up restore then opened a
   random app. Root cause: the pull cleared the fist app-open arm,
   yet the SAME fist was still closed after restore, so 450ms later
   it re-armed app-open — and sir's natural hand-opening after the
   restore fired it on whatever card was focused. Fix: once a fist
   has pulled (or is fist-like while collapsed, i.e. a restore
   attempt), that fist can NEVER arm/trigger app-open. The latch
   holds through every partial shape and releases only on a
   confirmed open hand — and that opening frame itself is still
   suppressed, so it can never be read as "fist → open = launch".
   A FRESH fist after that open hand arms exactly as before. */
export class FistOpenSuppressor {
  constructor() { this.latched = false; }
  latch() { this.latched = true; }
  reset() { this.latched = false; }
  /* Returns true while fist→open app launch must be suppressed
     this frame (including the releasing open-hand frame). */
  update(h) {
    if (!this.latched) return false;
    if (h?.openHand) this.latched = false;  // release AFTER this frame
    return true;
  }
}

export class HandStabilizer {
  constructor() {
    this.cursorF = new PointFilter();   // fingertip (hover) filter
    this.pinchF = new PointFilter();    // pinch-point filter, per grab
    this.palmF = new PointFilter();
    this.palm2F = new PointFilter();
    this.g1 = new GestureState();
    this.g2 = new GestureState();
    this.frozenCursor = null;
    this.lastSeen = 0;
    this.lastHandCount = 0;
    /* Anchored pinch (sir's bug): hovering a card then pinching made
       the cursor drop, because the pinch point (thumb-index midpoint)
       sits below the fingertip he was hovering with. Now the cursor
       anchors at the last stable hover position the moment a pinch
       starts forming, and during the pinch only the pinch point's
       MOVEMENT from its grab position is applied — so the grab point
       and card offset are preserved exactly, with no downward jump.
       On release the offset decays back to the fingertip smoothly,
       with no upward jump either. */
    this.lastHover = null;      // last stable hover, raw coords
    this.pinchAnchor = null;    // cursor position locked at grab
    this.grabPinch = null;      // pinch point at confirmed grab
    this.pinchCursor = null;    // current anchored cursor, raw coords
    this.releaseOffset = null;  // decaying offset after release
    this.releaseAt = 0;
  }
  #resetPinch() {
    this.pinchAnchor = null; this.grabPinch = null;
    this.pinchCursor = null; this.releaseOffset = null;
    this.pinchF.reset();
  }
  update(hands, now = performance.now()) {
    if (!hands.length) {
      if (now - this.lastSeen > 350) {   // hand really gone: reset cleanly
        this.cursorF.reset(); this.palmF.reset(); this.palm2F.reset();
        this.g1.reset(); this.g2.reset(); this.frozenCursor = null;
        this.lastHover = null; this.#resetPinch(); this.lastHandCount = 0;
      }
      return hands;
    }
    this.lastSeen = now;
    /* Hand identity continuity: MediaPipe may swap hand order between
       frames; primary hand must stay the SAME physical hand or cursor/
       pinch jump to the other hand. Reorder by handedness label when
       known, else nearest palm to last frame's primary palm. */
    if (hands.length === 2 && this.prevPalms?.length) {
      const [a, b] = hands;
      let swap = false;
      if (this.prevLabel && a.handedness && b.handedness &&
          a.handedness !== b.handedness)
        swap = b.handedness === this.prevLabel;
      else if (this.prevPalms[0]) {
        const d = h => Math.hypot(h.palm.x - this.prevPalms[0].x,
                                  h.palm.y - this.prevPalms[0].y);
        swap = d(b) < d(a) - 0.03;
      }
      if (swap) { hands[0] = b; hands[1] = a; }
    }
    this.prevPalms = hands.map(h => ({ ...h.palm }));
    if (hands[0].handedness) this.prevLabel = hands[0].handedness;
    /* Hand-count change (a hand left/returned, or hands swapped order):
       palm filters must not carry stale positions into the two-hand
       distance — that jump read as a shrink on expand re-entry. */
    if (hands.length !== this.lastHandCount) {
      this.palmF.reset(); this.palm2F.reset();
      if (hands.length < 2) this.g2.reset();
      this.lastHandCount = hands.length;
    }
    const t = now / 1000, h = hands[0];
    this.g1.update(h, now);
    const tip = this.cursorF.update(h.fingertip || h.cursor, t);
    /* SIR'S RULE: closing the finger into a fist = FREEZE. From the first
       frame the fist starts forming, cursor and focus stop dead where
       they were — the curling fingertip must not drag anything. */
    if (h.fist || h.fistForming) {
      if (!this.frozenCursor)
        this.frozenCursor = mapCursor(this.pinchCursor || this.lastHover || tip);
      h.cursor = this.frozenCursor;
      h.frozen = true;
      this.#resetPinch();
    } else {
      this.frozenCursor = null;
      h.frozen = false;
      // Pinch approaching/forming: thumb closing in (ratio falling)
      // before the confirmed pinch state. Anchor NOW, at hover.
      const approaching = h.pinch || h.pinchForming ||
        (h.pinchRatio < 0.50 && !h.pointing);
      if (approaching && !this.pinchAnchor) {
        this.pinchAnchor = { ...(this.lastHover || tip) };
        this.pinchCursor = { ...this.pinchAnchor };
        this.releaseOffset = null;
      }
      if (h.pinch && this.pinchAnchor && !h.pointing && h.pinchRatio <= 0.46) {
        const pp = this.pinchF.update(h.pinchPoint || h.cursor, t);
        if (!this.grabPinch) this.grabPinch = { ...pp };
        this.pinchCursor = {
          x: this.pinchAnchor.x + (pp.x - this.grabPinch.x),
          y: this.pinchAnchor.y + (pp.y - this.grabPinch.y),
        };
        h.cursor = mapCursor(this.pinchCursor);
      } else if (this.pinchAnchor && (approaching || h.pinch)) {
        h.cursor = mapCursor(this.pinchCursor);   // forming/exiting: hold
      } else {
        if (this.pinchAnchor) {
          // Released: decay the anchored offset back to the fingertip.
          const base = this.pinchCursor || this.pinchAnchor;
          this.releaseOffset = { x: base.x - tip.x, y: base.y - tip.y };
          this.releaseAt = now;
          this.pinchAnchor = null; this.grabPinch = null;
          this.pinchCursor = null; this.pinchF.reset();
        }
        let cur = tip;
        if (this.releaseOffset) {
          const k = Math.exp(-(now - this.releaseAt) / 130);
          if (k < 0.02) this.releaseOffset = null;
          else cur = { x: tip.x + this.releaseOffset.x * k,
                       y: tip.y + this.releaseOffset.y * k };
        }
        if (!this.releaseOffset) this.lastHover = { ...tip };
        h.cursor = mapCursor(cur);
      }
    }
    /* Raw (unfiltered) palm centroid for swipe kinematics: the filtered
       palm's smoothing/deadzone/outlier rejection eats exactly the fast
       travel a swipe is made of. Filtered palm still drives expand. */
    h.palmRaw = { ...h.palm };
    h.palm = this.palmF.update(h.palm, t);

    if (hands[1]) {
      this.g2.update(hands[1], now);
      hands[1].palmRaw = { ...hands[1].palm };
      hands[1].palm = this.palm2F.update(hands[1].palm, t);
    }
    return hands;
  }
}
