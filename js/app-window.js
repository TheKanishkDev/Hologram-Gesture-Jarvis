/* AppWindowManager — every app opens in ANOTHER tab, Jarvis stays open.
   Why the second app used to say "Chrome blocked": Gmail/WhatsApp/YouTube
   send Cross-Origin-Opener-Policy: same-origin. The moment the single
   primed tab navigated to one of them, Chrome severed our handle to it
   (win.closed reads true) — so the next gesture/voice open had no primed
   window left and a fresh window.open without user activation is
   popup-blocked.
   Fix: a POOL of spare primed tabs. Each real click primes one spare
   (Chrome allows one popup per click); each app open consumes one spare
   and registers it per-app, so reopening the same app focuses/navigates
   its tab while it is still reachable, and a different app takes the
   next spare. If popups are allowed for this site, fresh opens always
   succeed and the pool is just a bonus. Only when the pool is empty AND
   popups are not allowed can Chrome still block — then open() reports
   failure honestly for the allow-popups guidance + pulsing OPEN button. */
const MAX_SPARES = 3;
export class AppWindowManager {
  constructor({ openWindow } = {}) {
    this.openWindow = openWindow || ((url, n) => window.open(url, n));
    this.spares = [];          // primed about:blank tabs, ready to navigate
    this.apps = new Map();     // app key -> window handle (may be COOP-severed)
    this.seq = 0;
    this.popupsAllowed = null; // learned: true once a no-activation open works
  }
  static alive(w) { try { return Boolean(w && !w.closed); } catch { return false; } }
  get spareCount() {
    this.spares = this.spares.filter(w => AppWindowManager.alive(w));
    return this.spares.length;
  }
  /* Call ONLY from a real user click (transient activation). Primes ONE
     spare tab; returns true if a spare is ready afterwards. */
  prime(placeholderHtml) {
    if (this.spareCount >= MAX_SPARES) return true;
    let w = null;
    try { w = this.openWindow('about:blank', `jarvis-spare-${++this.seq}`); }
    catch { w = null; }
    if (!w) { this.popupsAllowed = false; return this.spareCount > 0; }
    try {
      if (placeholderHtml && w.document) {
        w.document.open(); w.document.write(placeholderHtml); w.document.close();
      }
    } catch { /* placeholder is cosmetic */ }
    this.spares.push(w);
    return true;
  }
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
    // 2) Consume a primed spare — navigating an open tab is never blocked.
    while (this.spares.length) {
      const spare = this.spares.shift();
      if (!AppWindowManager.alive(spare)) continue;
      try {
        spare.location.href = url;
        spare.focus?.();
        this.apps.set(key, spare);
        return { ok: true, via: 'spare-tab' };
      } catch { /* try next spare */ }
    }
    // 3) Fresh open: works from a real click, or always if sir allowed
    //    popups for this site. Named per app so Chrome reuses that tab.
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
export const APP_PLACEHOLDER = `<!DOCTYPE html><html><head><title>Jarvis App Window</title></head>
<body style="margin:0;height:100vh;display:grid;place-content:center;background:#02070d;
color:#dff6ff;font-family:system-ui,sans-serif;text-align:center">
<div><div style="font-size:54px;color:#ffd166">◎</div>
<h1 style="font-weight:300;letter-spacing:.3em">APP WINDOW READY</h1>
<p style="color:#8fb8c9;letter-spacing:.12em">Sir, Mail / WhatsApp / any app will open here.<br>
Switch back to the Jarvis tab and command away.</p></div></body></html>`;
