// SIR'S RULE: ONE tracking at a time, never mix. A gesture mode owns the
// hand until it completes/releases — while pinch-carrying a card, model
// rotate / swipe / fist / zoom are all locked out, and likewise for
// fist-freeze, two-hand expand/shrink and pinch-model.
export class ModeLock {
  constructor() { this.mode = null; }
  // Acquire (or upgrade fist -> expand when the second hand joins for
  // two-hand sizing; the fist itself never arms anything).
  acquire(mode) {
    if (!this.mode || this.mode === mode) { this.mode = mode; return true; }
    if (this.mode === 'fist' && mode === 'expand') {
      this.mode = mode; return true;
    }
    return false;
  }
  release(mode) {
    if (this.mode === mode) this.mode = null;
  }
  get locked() { return this.mode !== null; }
  // May this action run right now?
  allows(action) {
    if (!this.mode) return true;
    const owner = {
      'pinch-carry': 'pinch-carry',
      'rotate-model': 'pinch-model',
      'fist': 'fist',
      'zoom': null,               // zoom handled by expand gesture only
      'swipe': null,              // swipe only from idle
      'hover-focus': null,        // focus only from idle
      'pinch-grab': null,         // new grabs only from idle
    }[action];
    if (action === 'zoom')
      return this.mode === 'expand';
    if (action === 'fist')
      return this.mode === 'fist';
    return owner !== null && this.mode === owner;
  }
}
