// SIR'S EXPAND GESTURE (replaces two-fist-apart expand):
//   1. Both hands as FISTS shown to the camera = ARM only. The system
//      understands sir is ABOUT to expand; fists alone never expand,
//      however far apart they move.
//   2. Sir then OPENS both hands (all ten fingers) and moves them apart
//      -> the hologram expands, following the hand distance.
//   3. RATCHET: the size reached STAYS. Bringing the hands back together
//      (or making fists again, or removing the hands) never shrinks it.
//      A second pass — fists, open, apart — expands FURTHER from the
//      size already reached. It never snaps back to normal between
//      passes; only an explicit exit (voice "shrink/back", swipe, Esc)
//      resets it, handled by the caller via reset().
// Pure state machine: no DOM, so the exact behaviour is unit-testable.
export const EXPAND_MAX_SCALE = 2.6;
const GAIN = 0.55;          // one pass grows a lot, but not all the way
const DEADZONE = 1.03;      // ignore the first 3% of apart-movement
const ARM_GRACE_MS = 1400;  // armed survives brief classification flicker

export class ExpandGesture {
  constructor(scale = 1) {
    this.state = 'idle';        // idle | armed | expanding
    this.peakScale = scale;     // ratchet: size reached, never decreases
    this.passStartScale = scale;
    this.passStartDist = null;
    this.distSmooth = null;
    this.armedSince = 0;
    this.lastArmedSeen = 0;     // last frame both fists were seen
  }

  get active() { return this.state !== 'idle'; }

  // Caller resets on explicit exit (voice shrink/back, swipe, Esc, reset
  // view, model switch) and syncs after voice/wheel scale changes.
  reset(scale = 1) {
    this.state = 'idle';
    this.peakScale = scale;
    this.passStartScale = scale;
    this.passStartDist = null;
    this.distSmooth = null;
  }
  syncScale(scale) {            // external change (voice expand / wheel)
    if (this.state === 'idle') this.peakScale = scale;
  }

  /* input: { twoFists, bothOpen, dist, scale, now }
     dist  = palm-to-palm distance (normalized), or null if <2 hands.
     scale = caller's current target scale (source of truth on entry).
     returns { state, scale, event } — scale is the size to apply; it
     NEVER decreases inside a pass or between passes. */
  update({ twoFists = false, bothOpen = false, dist = null,
           scale = this.peakScale, now = 0 } = {}) {
    let event = null;

    if (this.state === 'idle') {
      this.peakScale = Math.max(this.peakScale, scale);
      if (twoFists) {
        this.state = 'armed';
        this.armedSince = now;
        this.lastArmedSeen = now;
        event = 'armed';
      }
      return { state: this.state, scale: this.peakScale, event };
    }

    if (this.state === 'armed') {
      if (twoFists) this.lastArmedSeen = now;
      if (bothOpen && dist > 0) {
        // Pass begins: anchor at the size ALREADY reached (ratchet) and
        // at the distance the open hands start from. No jump.
        this.state = 'expanding';
        this.passStartScale = this.peakScale;
        this.passStartDist = Math.max(0.08, dist);
        this.distSmooth = dist;
        event = 'expanding';
      } else if (!twoFists && now - this.lastArmedSeen > ARM_GRACE_MS) {
        this.state = 'idle';    // fists gone, hands never opened: disarm
        event = 'disarmed';
      }
      // Fists apart/together while armed: scale untouched, by design.
      return { state: this.state, scale: this.peakScale, event };
    }

    // expanding
    if (twoFists) {
      // Sir closes both hands into fists again = re-arm for the next
      // pass. Size reached stays exactly where it is.
      this.state = 'armed';
      this.armedSince = now;
      this.lastArmedSeen = now;
      this.passStartDist = null;
      this.distSmooth = null;
      return { state: this.state, scale: this.peakScale, event: 'rearmed' };
    }
    if (bothOpen && dist > 0) {
      this.distSmooth = this.distSmooth === null ? dist
        : this.distSmooth + (dist - this.distSmooth) * 0.35;
      const ratio = this.distSmooth / this.passStartDist;
      if (ratio > DEADZONE) {
        const desired = this.passStartScale * (1 + (ratio - 1) * GAIN);
        // Ratchet: only ever grow within the pass.
        this.peakScale = Math.min(EXPAND_MAX_SCALE,
          Math.max(this.peakScale, desired));
      }
      return { state: this.state, scale: this.peakScale, event };
    }
    // Hands lost / one hand / pointing / pinch: pass ends, size latched.
    this.state = 'idle';
    this.passStartDist = null;
    this.distSmooth = null;
    return { state: this.state, scale: this.peakScale, event: 'pass-end' };
  }
}
