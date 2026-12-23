// SIR'S TWO-HAND EXPAND / SHRINK GESTURE:
//   Bring BOTH hands into view and move them APART -> the hologram
//   expands, following the hand distance. Move them TOGETHER -> it
//   shrinks. No fist, no finger pose, no arming step: both hands visible
//   plus apart/together movement is enough.
//   The size reached STAYS when the hands stop or leave. Bring both
//   hands again and move apart again -> it expands FURTHER from the
//   size already reached (cumulative ratchet); move together -> it
//   shrinks from there instead. Each pass anchors at the current size
//   and the starting hand distance, with a deadzone and a short
//   movement-confirmation, so two hands merely being present never
//   makes the hologram jump.
// Pure state machine: no DOM, so the exact behaviour is unit-testable.
/* Effectively unlimited (sir: "keep expanding maximum — no limit where
   it stops"): repeated apart passes keep growing the size. 1e12x is only
   a numeric safety bound; rendering soft-compresses the visual scale
   (main.js visualScale) so the model never engulfs the camera. */
export const EXPAND_MAX_SCALE = 1e12;
export const EXPAND_MIN_SCALE = 0.65;
const DEADZONE = 0.04;        // ignore the first 4% of distance change
const CONFIRM_RATIO = 0.045;  // movement must pass this to count
const CONFIRM_MS = 90;        // ...and hold that direction this long
const REANCHOR_MS = 1400;     // still two hands: re-anchor, no drift build-up
const STILL_END_MS = 900;     // tracking pass ends when hands hold still
const SETTLE_MS = 380;        // entry/re-entry settling: re-anchor only
/* Nonlinear gain (sir: one apart pass = full expand, one together pass
   = back to normal, no baar-baar passes). Small movements stay gentle
   and controllable; a full apart/together sweep is amplified hard.
   Symmetric in log space, so one together pass exactly undoes one
   apart pass of the same hand travel. */
const GAIN_SMALL = 1.15;      // slope for the first ~20% of travel
const GAIN_LARGE = 2.4;       // slope beyond that (the full sweep)
const GAIN_KNEE = 0.18;       // log-ratio where large gain takes over

const clampScale = s => Math.min(EXPAND_MAX_SCALE,
  Math.max(EXPAND_MIN_SCALE, s));

export class ExpandGesture {
  constructor(scale = 1) {
    this.state = 'idle';        // idle | candidate | tracking
    this.currentScale = scale;  // size reached; held between passes
    this.anchorScale = scale;   // size at the start of this pass
    this.anchorDist = null;     // hand distance at the start of this pass
    this.distSmooth = null;
    this.candidateSince = 0;
    this.confirmDir = 0;        // +1 apart, -1 together
    this.confirmSince = 0;
    this.lastMoveAt = 0;
    this.lastMoveScale = scale;
    this.direction = 0;         // last confirmed direction while tracking
    this.settleUntil = 0;       // no apart/together counts before this
  }

  // Active = confirmed two-hand sizing owns tracking (mode lock).
  get active() { return this.state === 'tracking'; }
  get candidate() { return this.state === 'candidate'; }

  // Caller resets on explicit exit (voice shrink/back, swipe, Esc, reset
  // view, model switch) and syncs after voice/wheel scale changes.
  reset(scale = 1) {
    this.state = 'idle';
    this.currentScale = scale;
    this.anchorScale = scale;
    this.anchorDist = null;
    this.distSmooth = null;
    this.confirmDir = 0;
    this.direction = 0;
    this.settleUntil = 0;
  }
  syncScale(scale) {            // external change (voice expand / wheel)
    if (this.state === 'tracking' && this.currentScale > 0)
      this.anchorScale *= scale / this.currentScale;
    else this.anchorScale = scale;
    this.currentScale = scale;
  }

  #startCandidate(dist, scale, now, settle = false) {
    this.state = 'candidate';
    this.currentScale = scale;
    this.anchorScale = scale;
    this.anchorDist = Math.max(0.05, dist);
    this.distSmooth = dist;
    this.candidateSince = now;
    this.confirmDir = 0;
    this.confirmSince = 0;
    this.direction = 0;
    // Fresh entry/re-entry settles first (see candidate branch).
    this.settleUntil = settle ? now + SETTLE_MS : 0;
  }

  #desiredScale() {
    const ratio = this.distSmooth / this.anchorDist;
    const change = ratio - 1;
    const effective = Math.abs(change) <= DEADZONE ? 1
      : 1 + Math.sign(change) * (Math.abs(change) - DEADZONE);
    const logRatio = Math.log(effective);
    const a = Math.abs(logRatio);
    const logFactor = Math.sign(logRatio) *
      (GAIN_SMALL * Math.min(a, GAIN_KNEE) +
       GAIN_LARGE * Math.max(0, a - GAIN_KNEE));
    return clampScale(this.anchorScale * Math.exp(logFactor));
  }

  /* input: { twoHands, dist, scale, now }
     dist  = palm-to-palm distance (normalized), or null if <2 hands.
     scale = caller's current target scale (source of truth between
             passes, so voice/wheel changes are honoured).
     returns { state, scale, event, direction } — scale is the size to
     apply. It grows while hands move apart, shrinks while they move
     together, and holds exactly where it reached when they stop. */
  update({ twoHands = false, dist = null,
           scale = this.currentScale, now = 0 } = {}) {
    const prevNow = this.lastNow; this.lastNow = now;
    if (!twoHands || !(dist > 0)) {
      // One hand / no hands: pass ends, size held exactly as reached.
      const was = this.state;
      this.state = 'idle';
      this.anchorDist = null;
      this.distSmooth = null;
      this.confirmDir = 0;
      this.direction = 0;
      this.settleUntil = 0;
      if (was === 'idle') this.currentScale = scale;
      return { state: this.state, scale: this.currentScale,
               event: was === 'tracking' ? 'pass-end' : null,
               direction: 0 };
    }

    if (this.state === 'idle') {
      this.#startCandidate(dist, scale, now, true);
      return { state: this.state, scale: this.currentScale,
               event: 'candidate', direction: 0 };
    }

    /* Frame-rate independent smoothing (time constant ~90ms): same
       feel at 24fps or 60fps, no jump when inference rate changes. */
    const dtMs = Math.min(120, Math.max(1, now - (prevNow ?? now)));
    const alpha = 1 - Math.exp(-dtMs / 90);
    this.distSmooth = this.distSmooth === null ? dist
      : this.distSmooth + (dist - this.distSmooth) * alpha;

    if (this.state === 'candidate') {
      /* Entry/re-entry settling (sir's bug): hands leaving the camera
         and coming back closer together read as a deliberate shrink
         against the old anchor. While settling, continuously
         re-anchor at the CURRENT size and distance and count no
         apart/together movement at all — hands merely appearing
         changes nothing. Only clear movement after settling counts:
         apart then expands further, together shrinks to normal. */
      if (now < this.settleUntil) {
        this.anchorDist = Math.max(0.05, this.distSmooth);
        this.anchorScale = scale;
        this.currentScale = scale;
        this.candidateSince = now;
        this.confirmDir = 0; this.confirmSince = 0;
        return { state: this.state, scale: this.currentScale,
                 event: null, direction: 0 };
      }
      // Two hands present but not deliberately moving: keep re-anchoring
      // at the current size/distance so presence alone changes nothing.
      if (now - this.candidateSince > REANCHOR_MS) {
        this.#startCandidate(this.distSmooth, scale, now);
        return { state: this.state, scale: this.currentScale,
                 event: null, direction: 0 };
      }
      const ratio = this.distSmooth / this.anchorDist;
      const dir = ratio > 1 + CONFIRM_RATIO ? 1
        : ratio < 1 - CONFIRM_RATIO ? -1 : 0;
      if (dir === 0) { this.confirmDir = 0; this.confirmSince = 0; }
      else if (dir !== this.confirmDir) {
        this.confirmDir = dir;
        this.confirmSince = now;
      } else if (now - this.confirmSince >= CONFIRM_MS) {
        this.state = 'tracking';
        this.direction = dir;
        this.lastMoveAt = now;
        this.currentScale = this.#desiredScale();
        this.lastMoveScale = this.currentScale;
        return { state: this.state, scale: this.currentScale,
                 event: 'tracking-start', direction: dir };
      }
      return { state: this.state, scale: this.currentScale,
               event: null, direction: 0 };
    }

    // tracking: apart expands, together shrinks, following the hands.
    const desired = this.#desiredScale();
    if (Math.abs(desired - this.currentScale) > 0.0015)
      this.direction = desired > this.currentScale ? 1 : -1;
    if (Math.abs(desired - this.lastMoveScale) > 0.01) {
      this.lastMoveScale = desired;
      this.lastMoveAt = now;
    } else if (now - this.lastMoveAt > STILL_END_MS) {
      // Hands held still at the reached size: pass ends, size latched.
      // The next both-hands movement anchors from here (cumulative).
      this.state = 'idle';
      this.anchorDist = null;
      this.distSmooth = null;
      this.confirmDir = 0;
      this.direction = 0;
      this.settleUntil = 0;
      return { state: this.state, scale: this.currentScale,
               event: 'pass-end', direction: 0 };
    }
    this.currentScale = desired;
    return { state: this.state, scale: this.currentScale,
             event: null, direction: this.direction };
  }
}
