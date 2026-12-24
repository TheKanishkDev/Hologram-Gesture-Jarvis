// Local PC Jarvis agent client — the hologram is only the visual face.
// Voice (mic + Kokoro TTS) and the brain live in the local agent on
// sir's PC; this page talks to it over a loopback WebSocket:
//
//   ws://127.0.0.1:8765/ws?token=jarvis-local
//
// Client -> agent:
//   {type:'hello', client:'hologram', state:{model, card, ...}}
//   {type:'intent', action, target, source:'gesture'}
//   {type:'text', text}            (reply text for the agent to speak)
//   {type:'state', state:{...}}
//   {type:'ping'}
// Agent -> client:
//   {type:'state', phase:'idle'|'listening'|'thinking'|'speaking'}
//   {type:'transcript', text, partial?}   (partial = streaming ASR)
//   {type:'reply', text, partial?}
//   {type:'action', action, target, seconds, label, text}
//   {type:'task', id, label, status}
//   {type:'alert', text}
//   {type:'pong'}
//
// Latency rules (sir's priority): messages are parsed and handed to
// callbacks synchronously on receipt — no debounce, no polling, no
// animation gate. Reconnect backoff starts at 250ms.

export const AGENT_URL = 'ws://127.0.0.1:8765/ws?token=jarvis-local';

export const AGENT_PHASES = ['idle', 'listening', 'thinking', 'speaking'];

export const AGENT_ACTIONS = [
  'open_app', 'model', 'suit_up', 'explode', 'assemble', 'weather',
  'music', 'timer', 'note', 'status', 'expand', 'shrink', 'back',
];

const cleanText = v => (typeof v === 'string' ? v.trim() : '');
const cleanTarget = v =>
  (typeof v === 'string' && v.trim()) ? v.trim()
  : (typeof v === 'number' && Number.isFinite(v)) ? v : null;

/* ---------- outbound builders (exact protocol shapes) ---------- */
export function buildHello(state = {}) {
  return { type: 'hello', client: 'hologram', state: { ...state } };
}
export function buildIntent(action, target = null, source = 'gesture') {
  return { type: 'intent', action, target: target ?? null, source };
}
export function buildText(text) {
  return { type: 'text', text: String(text ?? '') };
}
export function buildState(state = {}) {
  return { type: 'state', state: { ...state } };
}
export function buildPing() {
  return { type: 'ping' };
}

/* ---------- inbound parsing / validation (pure) ---------- */
export function parseAgentMessage(raw) {
  let msg = raw;
  if (typeof raw === 'string') {
    try { msg = JSON.parse(raw); } catch { return null; }
  }
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return null;
  switch (msg.type) {
    case 'state':
      return AGENT_PHASES.includes(msg.phase)
        ? { type: 'state', phase: msg.phase } : null;
    case 'transcript':
    case 'reply': {
      const text = cleanText(msg.text);
      if (!text) return null;
      return { type: msg.type, text, partial: msg.partial === true };
    }
    case 'action': {
      if (!AGENT_ACTIONS.includes(msg.action)) return null;
      const seconds = Number(msg.seconds);
      return {
        type: 'action',
        action: msg.action,
        target: cleanTarget(msg.target),
        seconds: Number.isFinite(seconds) && seconds > 0
          ? Math.min(seconds, 12 * 3600) : null,
        label: cleanText(msg.label) || null,
        text: cleanText(msg.text) || null,
      };
    }
    case 'task': {
      const label = cleanText(msg.label);
      const status = cleanText(msg.status);
      if (!label && !status) return null;
      return { type: 'task',
        id: cleanTarget(msg.id), label: label || null,
        status: status || null };
    }
    case 'alert': {
      const text = cleanText(msg.text);
      return text ? { type: 'alert', text } : null;
    }
    case 'pong':
      return { type: 'pong' };
    default:
      return null;
  }
}

/* ---------- action mapping (pure): agent action -> hologram verb --- */
const norm = v => String(v ?? '').toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ').trim();

function resolveIndex(target, items) {
  if (typeof target === 'number' && Number.isInteger(target))
    return target >= 0 && target < items.length ? target : -1;
  const want = norm(target);
  if (!want) return -1;
  return items.findIndex(item => {
    const names = [item.id, item.name, item.tab, ...(item.voice || [])];
    return names.some(n => norm(n) === want);
  });
}

const MUSIC_MODES = ['play', 'pause', 'next', 'show', 'hide', 'toggle'];
const TIMER_MODES = ['cancel', 'pause', 'resume', 'show', 'hide'];
const NOTE_MODES = ['show', 'hide', 'clear'];
const TOGGLE_MODES = ['show', 'hide', 'close', 'open'];
const modeOf = (target, modes, fallback) => {
  const want = norm(target);
  return modes.find(m => want === m || want.endsWith(' ' + m)) || fallback;
};

/* Returns a plain descriptor main.js executes immediately, or null
   when the action cannot be resolved (unknown app/model, no timer
   duration, empty note) — never a guessed action. */
export function mapAgentAction(msg, { apps = [], models = [] } = {}) {
  if (!msg || msg.type !== 'action') return null;
  const { action, target, seconds, label, text } = msg;
  switch (action) {
    case 'open_app': {
      const appIndex = resolveIndex(target ?? label ?? text, apps);
      return appIndex >= 0 ? { kind: 'open_app', appIndex } : null;
    }
    case 'model': {
      const modelIndex = resolveIndex(target ?? label ?? text, models);
      return modelIndex >= 0 ? { kind: 'model', modelIndex } : null;
    }
    case 'music':
      return { kind: 'music',
        mode: modeOf(target ?? label ?? text, MUSIC_MODES, 'toggle') };
    case 'timer': {
      const mode = modeOf(target, TIMER_MODES, null);
      if (mode) return { kind: 'timer', mode };
      return seconds
        ? { kind: 'timer', mode: 'set', seconds, label: label || null }
        : null;
    }
    case 'note': {
      const mode = modeOf(target, NOTE_MODES, null);
      if (mode) return { kind: 'note', mode };
      const noteText = text || label ||
        (typeof target === 'string' ? target : '');
      return noteText.trim()
        ? { kind: 'note', mode: 'add', text: noteText.trim() } : null;
    }
    case 'weather':
      return { kind: 'weather',
        mode: modeOf(target, TOGGLE_MODES, 'show') === 'show' ||
              modeOf(target, TOGGLE_MODES, 'show') === 'open'
          ? 'show' : 'hide' };
    case 'status':
      return { kind: 'status',
        mode: ['hide', 'close'].includes(modeOf(target, TOGGLE_MODES, 'show'))
          ? 'hide' : 'show' };
    case 'suit_up': case 'explode': case 'assemble':
    case 'expand': case 'shrink': case 'back':
      return { kind: action };
    default:
      return null;
  }
}

/* ---------- reconnect + offline queue (pure helpers) ---------- */
/* Fast first retry (250ms), doubling to a 5s ceiling. */
export function backoffDelay(attempt, base = 250, max = 5000) {
  const n = Math.max(0, Math.floor(attempt) || 0);
  return Math.min(max, base * 2 ** n);
}

export const QUEUE_MAX = 32;
export const QUEUE_TTL_MS = 20000;

/* Queue while offline. State messages coalesce (only the newest
   matters); ping/hello are never queued. Oldest drops past the cap
   so a long outage cannot replay a burst of stale actions. */
export function enqueueMessage(queue, msg, now = Date.now()) {
  if (!msg || msg.type === 'ping' || msg.type === 'hello') return queue;
  const next = msg.type === 'state'
    ? queue.filter(e => e.msg.type !== 'state') : [...queue];
  next.push({ msg, at: now });
  while (next.length > QUEUE_MAX) next.shift();
  return next;
}

export function drainQueue(queue, now = Date.now()) {
  return queue.filter(e => now - e.at <= QUEUE_TTL_MS).map(e => e.msg);
}

/* ---------- client ---------- */
export class AgentClient {
  constructor({
    url = AGENT_URL,
    WebSocketImpl = globalThis.WebSocket,
    getState = () => ({}),
    onConnection = () => {},   // 'connecting' | 'online' | 'offline'
    onPhase = () => {},
    onTranscript = () => {},   // (text, partial)
    onReply = () => {},        // (text, partial)
    onAction = () => {},
    onTask = () => {},
    onAlert = () => {},
    onMessage = () => {},
    pingMs = 25000,            // keepalive only — never state polling
  } = {}) {
    this.url = url;
    this.WebSocketImpl = WebSocketImpl;
    this.getState = getState;
    this.onConnection = onConnection;
    this.onPhase = onPhase;
    this.onTranscript = onTranscript;
    this.onReply = onReply;
    this.onAction = onAction;
    this.onTask = onTask;
    this.onAlert = onAlert;
    this.onMessage = onMessage;
    this.pingMs = pingMs;
    this.status = 'offline';   // 'offline' | 'connecting' | 'online'
    this.phase = 'idle';
    this.ws = null;
    this.wanted = false;
    this.attempt = 0;
    this.queue = [];
    this.reconnectTimer = null;
    this.pingTimer = null;
  }

  get connected() { return this.status === 'online'; }

  connect() {
    this.wanted = true;
    if (this.ws || this.status === 'connecting') return;
    this.#open();
  }

  /* Manual retry (offline banner): skip the backoff wait. */
  retryNow() {
    this.wanted = true;
    this.attempt = 0;
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    if (!this.ws) this.#open();
  }

  disconnect() {
    this.wanted = false;
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    this.#stopPing();
    const ws = this.ws;
    this.ws = null;
    try { ws?.close(); } catch { /* already gone */ }
    this.#setStatus('offline');
  }

  send(msg) {
    if (this.connected && this.ws) {
      try { this.ws.send(JSON.stringify(msg)); return true; }
      catch { /* fall through to queue */ }
    }
    this.queue = enqueueMessage(this.queue, msg);
    return false;
  }

  sendIntent(action, target = null, source = 'gesture') {
    return this.send(buildIntent(action, target, source));
  }
  sendText(text) { return this.send(buildText(text)); }
  sendState(state) { return this.send(buildState(state)); }
  ping() {
    if (!this.connected || !this.ws) return false;
    try { this.ws.send(JSON.stringify(buildPing())); return true; }
    catch { return false; }
  }

  #setStatus(status) {
    if (this.status === status) return;
    this.status = status;
    this.onConnection(status);
  }

  #open() {
    if (!this.WebSocketImpl) { this.#setStatus('offline'); return; }
    this.#setStatus('connecting');
    let ws;
    try { ws = new this.WebSocketImpl(this.url); }
    catch { this.#scheduleReconnect(); return; }
    this.ws = ws;
    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.attempt = 0;
      this.#setStatus('online');
      // Hello first (fresh state), then anything queued while offline.
      try { ws.send(JSON.stringify(buildHello(this.getState()))); }
      catch { /* close handler will reconnect */ }
      const queued = drainQueue(this.queue);
      this.queue = [];
      for (const msg of queued) {
        try { ws.send(JSON.stringify(msg)); } catch { break; }
      }
      this.#startPing();
    };
    ws.onmessage = event => {
      if (this.ws !== ws) return;
      const msg = parseAgentMessage(event?.data);
      if (!msg) return;
      // Synchronous dispatch: visual state + actions land this frame.
      this.onMessage(msg);
      switch (msg.type) {
        case 'state':
          this.phase = msg.phase;
          this.onPhase(msg.phase);
          break;
        case 'transcript': this.onTranscript(msg.text, msg.partial); break;
        case 'reply': this.onReply(msg.text, msg.partial); break;
        case 'action': this.onAction(msg); break;
        case 'task': this.onTask(msg); break;
        case 'alert': this.onAlert(msg.text); break;
        case 'pong': break;
      }
    };
    ws.onerror = () => { try { ws.close(); } catch { /* noop */ } };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.#stopPing();
      this.phase = 'idle';
      this.#setStatus('offline');
      if (this.wanted) this.#scheduleReconnect();
    };
  }

  #scheduleReconnect() {
    if (!this.wanted || this.reconnectTimer) return;
    const delay = backoffDelay(this.attempt++);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.wanted && !this.ws) this.#open();
    }, delay);
    this.reconnectTimer?.unref?.();
  }

  #startPing() {
    this.#stopPing();
    if (!this.pingMs) return;
    this.pingTimer = setInterval(() => this.ping(), this.pingMs);
    this.pingTimer?.unref?.();
  }
  #stopPing() {
    clearInterval(this.pingTimer);
    this.pingTimer = null;
  }
}
