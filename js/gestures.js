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
      video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
      audio: false,
    });
    this.video.srcObject = this.stream;
    await this.video.play();

    this.hands = new Hands({
      locateFile: f => `https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1675469240/${f}`,
    });
    this.hands.setOptions({
      maxNumHands: 2, modelComplexity: 0,          // lite model: smooth on laptop GPUs
      minDetectionConfidence: 0.6, minTrackingConfidence: 0.5,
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

  async loop() {
    if (!this.running) return;
    const now = performance.now();
    if (!this.busy && this.video.readyState >= 2 && now - this.lastSend >= 33) {
      this.busy = true; this.lastSend = now;
      try { await this.hands.send({ image: this.video }); }
      catch (e) { this.handlers.onError?.(e); }
      this.busy = false;
    }
    requestAnimationFrame(() => this.loop());
  }

  onResults(results) {
    const hands = results.multiHandLandmarks || [];
    this.draw(hands);
    this.handlers.onHands?.(this.stabilizer.update(hands.map(classify)));
  }

  draw(hands) {
    const { overlay, ctx, video } = this;
    if (overlay.width !== video.videoWidth) {
      overlay.width = video.videoWidth || 640;
      overlay.height = video.videoHeight || 480;
    }
    ctx.clearRect(0, 0, overlay.width, overlay.height);
    const links = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],
      [9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];
    for (const lm of hands) {
      ctx.strokeStyle = 'rgba(56,225,255,.75)'; ctx.lineWidth = 2;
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

export function classify(lm) {
  const wrist = lm[0];
  const curled = [8, 12, 16, 20].filter(tip =>
    dist(lm[tip], wrist) < dist(lm[tip - 2], wrist) * 1.05).length;
  const extended = [8, 12, 16, 20].filter(tip =>
    dist(lm[tip], wrist) > dist(lm[tip - 2], wrist) * 1.18).length;
  const pinchDist = dist(lm[4], lm[8]);
  const pinch = pinchDist < 0.055;
  return {
    landmarks: lm,
    cursor: { x: 1 - lm[8].x, y: lm[8].y },          // mirrored index fingertip
    pinch, pinchDist, curled, extended,
    fist: curled >= 3 && !pinch,
    openHand: extended >= 3 && curled === 0 && !pinch,
    palm: { x: 1 - lm[9].x, y: lm[9].y },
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
  constructor(minCutoff = 0.7, beta = 12, dCutoff = 1.0) {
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

class PointFilter {
  constructor() { this.fx = new OneEuro(); this.fy = new OneEuro(); this.out = null; }
  update(p, t) {
    const x = this.fx.filter(p.x, t), y = this.fy.filter(p.y, t);
    // Deadzone: sub-3px residual movement is jitter, hold perfectly still.
    if (!this.out || Math.hypot(x - this.out.x, y - this.out.y) > 0.0016)
      this.out = { x, y };
    return this.out;
  }
  reset() { this.fx.reset(); this.fy.reset(); this.out = null; }
}

/* Map the comfortable centre of the camera view to the full screen, so sir
   does not have to stretch to the frame edges to reach corner cards. */
const remap = (v, lo, hi) => Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
export const mapCursor = p => ({ x: remap(p.x, 0.14, 0.86), y: remap(p.y, 0.10, 0.90) });

const HOLD_MS = { pinch: 70, fist: 110, openHand: 110, point: 60 };

/* Open-hand air swipe decision — pure, so guide behaviour is testable.
   Needs: every sampled frame open-hand, mostly-horizontal travel,
   enough distance AND velocity. Pointing/pinch/fist never qualify. */
export function swipeDirection(trail, now) {
  if (!trail || trail.length < 4 || !trail.every(p => p.open)) return 0;
  const first = trail[0], last = trail[trail.length - 1];
  const dx = last.x - first.x, dy = last.y - first.y;
  const dtMs = Math.max(1, now - first.t);
  if (Math.abs(dx) > 0.16 && Math.abs(dx) > Math.abs(dy) * 1.6 &&
      Math.abs(dx) / dtMs > 0.00045) return dx > 0 ? 1 : -1;
  return 0;
}

export class HandStabilizer {
  constructor() {
    this.cursorF = new PointFilter();
    this.palmF = new PointFilter();
    this.palm2F = new PointFilter();
    this.state = 'point';              // point | pinch | fist | openHand
    this.candidate = null; this.candidateSince = 0;
    this.lastSeen = 0;
  }
  /* Desired state with hysteresis: entering a gesture needs a stricter
     signal than staying in it, so borderline poses cannot flicker. */
  desired(h) {
    const pinchIn = h.pinchDist < 0.042, pinchOut = h.pinchDist > 0.072;
    if (this.state === 'pinch' && !pinchOut) return 'pinch';
    if (pinchIn) return 'pinch';
    if (this.state === 'fist' && h.curled >= 2) return 'fist';
    if (h.curled >= 3) return 'fist';
    if (this.state === 'openHand' && h.extended >= 2 && h.curled <= 1) return 'openHand';
    if (h.extended >= 3 && h.curled === 0) return 'openHand';
    return 'point';
  }
  update(hands, now = performance.now()) {
    if (!hands.length) {
      if (now - this.lastSeen > 350) {   // hand really gone: reset cleanly
        this.cursorF.reset(); this.palmF.reset(); this.palm2F.reset();
        this.state = 'point'; this.candidate = null;
      }
      return hands;
    }
    this.lastSeen = now;
    const t = now / 1000, h = hands[0];
    h.cursor = mapCursor(this.cursorF.update(h.cursor, t));
    h.palm = this.palmF.update(h.palm, t);

    const want = this.desired(h);
    if (want === this.state) this.candidate = null;
    else if (want !== this.candidate) { this.candidate = want; this.candidateSince = now; }
    else if (now - this.candidateSince >= (HOLD_MS[want] ?? 80)) {
      this.state = want; this.candidate = null;
    }
    h.pinch = this.state === 'pinch';
    h.fist = this.state === 'fist';
    h.openHand = this.state === 'openHand';
    h.gesture = this.state;

    if (hands[1]) hands[1].palm = this.palm2F.update(hands[1].palm, t);
    return hands;
  }
}
