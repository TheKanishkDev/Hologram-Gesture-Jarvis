/* AppWindowManager — apps open in ANOTHER tab, Jarvis page stays open.
   Gesture/voice have no user activation, so Chrome popup-blocks a fresh
   window.open at that moment. Solution: during a REAL click (INITIALIZE)
   prime a named app window; later gesture/voice opens simply navigate
   that already-open window — no popup, nothing blocked. If the primed
   window was closed and popups are not allowed for the site, open()
   reports failure honestly so the UI can show allow-popups guidance and
   a pulsing OPEN button (a real click, which always works). */
export class AppWindowManager {
  constructor({ openWindow, name = 'jarvis-app-window' } = {}) {
    this.openWindow = openWindow || ((url, n) => window.open(url, n));
    this.name = name;
    this.win = null;
    this.primed = false;
  }
  get alive() { return Boolean(this.win && !this.win.closed); }
  /* Call ONLY from a real user click (transient activation). */
  prime(placeholderHtml) {
    if (this.alive) { this.primed = true; return true; }
    let w = null;
    try { w = this.openWindow('about:blank', this.name); } catch { w = null; }
    if (!w) { this.win = null; this.primed = false; return false; }
    this.win = w; this.primed = true;
    try {
      if (placeholderHtml && w.document) {
        w.document.open(); w.document.write(placeholderHtml); w.document.close();
      }
    } catch { /* placeholder is cosmetic */ }
    return true;
  }
  /* Navigate the primed window, or try a fresh open (works when popups
     are allowed for the site, or from a real click). Never same-tab. */
  open(url) {
    if (this.alive) {
      try {
        this.win.location.href = url;
        this.win.focus?.();
        return { ok: true, via: 'primed-window' };
      } catch { this.win = null; }
    }
    let w = null;
    try { w = this.openWindow(url, this.name); } catch { w = null; }
    if (w) {
      this.win = w; this.primed = true;
      try { if (w.location.href !== url) w.location.href = url; } catch { /* already navigating */ }
      try { w.focus?.(); } catch { /* ignore */ }
      return { ok: true, via: 'new-window' };
    }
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
