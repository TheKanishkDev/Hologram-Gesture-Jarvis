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
    this.handlers.onHands?.(hands.map(classify));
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
  const pinch = dist(lm[4], lm[8]) < 0.055;
  return {
    landmarks: lm,
    cursor: { x: 1 - lm[8].x, y: lm[8].y },          // mirrored index fingertip
    pinch,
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
