/* AppWindowManager — every app opens in ANOTHER tab, Jarvis stays open.
   No primed/spare app window: sir removed it — apps open directly with
   window.open into their own new tab (named per app, so reopening an app
   reuses/focuses its tab while the handle is reachable). Gesture/voice
   opens have no click activation, so they rely on popups being allowed
   for this site (one-time Chrome setting, hinted on the INITIALIZE
   screen). If Chrome still blocks, open() reports failure honestly so
   main.js can show the allow-popups guidance + pulsing OPEN button.
   NEVER same-tab navigation. */
export class AppWindowManager {
  constructor({ openWindow } = {}) {
    this.openWindow = openWindow || ((url, n) => window.open(url, n));
    this.apps = new Map();     // app key -> window handle (may be COOP-severed)
    this.popupsAllowed = null; // learned: true once a no-activation open works
  }
  static alive(w) { try { return Boolean(w && !w.closed); } catch { return false; } }
  /* Open `url` for app `key` in its own tab. Never same-tab. */
  open(url, key = url) {
    // 1) Same app already open and still reachable: focus + navigate it.
    const existing = this.apps.get(key);
    if (AppWindowManager.alive(existing)) {
      try {
        existing.location.href = url;
        existing.focus?.();
        return { ok: true, via: 'existing-app-tab' };
      } catch { this.apps.delete(key); }
    } else if (existing) this.apps.delete(key); // COOP-severed or closed
    // 2) Direct new tab, named per app so Chrome reuses that app's tab.
    let w = null;
    try { w = this.openWindow(url, `jarvis-app-${key}`); } catch { w = null; }
    if (w) {
      this.popupsAllowed = true;
      this.apps.set(key, w);
      try { w.focus?.(); } catch { /* ignore */ }
      return { ok: true, via: 'new-tab' };
    }
    this.popupsAllowed = false;
    return { ok: false, via: 'blocked' };
  }
}
