// Useful everyday utilities: voice timer/reminder, voice notes,
// live SoulSync + Quorum health. Pure helpers here; main.js owns DOM.

const WORD_NUMBERS = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6,
  seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  fifteen: 15, twenty: 20, thirty: 30, forty: 40, fortyfive: 45,
  forty_five: 45, sixty: 60, ninety: 90, ek: 1, do: 2, teen: 3,
  paanch: 5, panch: 5, das: 10,
};
const UNIT_SECONDS = {
  second: 1, seconds: 1, sec: 1, secs: 1,
  minute: 60, minutes: 60, min: 60, mins: 60, mint: 60,
  hour: 3600, hours: 3600, ghanta: 3600, ghante: 3600,
};

/* Parse "5 minutes", "90 seconds", "one hour", "1 hour 30 minutes",
   "aadha ghanta" (30m), "half an hour". Returns seconds or null.
   Bounded 5s..12h so a mishearing never sets a silly timer. */
export function parseDuration(text) {
  const cmd = String(text || '').toLowerCase().replace(/-/g, ' ');
  if (/\b(half an hour|aadha ghanta|adha ghanta)\b/.test(cmd)) return 1800;
  let total = 0, found = false;
  const re = /(\d+(?:\.\d+)?|[a-z_]+)\s*(seconds?|secs?|minutes?|mins?|mint|hours?|ghanta|ghante)\b/g;
  let m;
  while ((m = re.exec(cmd))) {
    const n = /^\d/.test(m[1]) ? parseFloat(m[1]) : WORD_NUMBERS[m[1]];
    if (!n) continue;
    total += n * UNIT_SECONDS[m[2]];
    found = true;
  }
  if (!found) return null;
  total = Math.round(total);
  return total >= 5 && total <= 12 * 3600 ? total : null;
}

export function formatCountdown(totalSeconds) {
  const s = Math.max(0, Math.ceil(totalSeconds));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60),
        sec = s % 60;
  const mm = h ? String(m).padStart(2, '0') : String(m);
  return `${h ? h + ':' : ''}${mm}:${String(sec).padStart(2, '0')}`;
}

export function describeDuration(totalSeconds) {
  const s = Math.round(totalSeconds);
  if (s < 60) return `${s} second${s === 1 ? '' : 's'}`;
  if (s % 3600 === 0) return `${s / 3600} hour${s === 3600 ? '' : 's'}`;
  if (s < 3600 && s % 60 === 0) return `${s / 60} minute${s === 60 ? '' : 's'}`;
  return formatCountdown(s);
}

/* Notes: newest first, capped, plain JSON in localStorage. */
export const NOTES_KEY = 'jarvis-notes-v1';
export const NOTES_MAX = 12;
export function loadNotes(storage) {
  try {
    const raw = storage?.getItem(NOTES_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr)
      ? arr.filter(n => n && typeof n.text === 'string' && n.text.trim())
           .slice(0, NOTES_MAX)
      : [];
  } catch { return []; }
}
export function saveNotes(storage, notes) {
  try { storage?.setItem(NOTES_KEY, JSON.stringify(notes.slice(0, NOTES_MAX))); }
  catch { /* private mode etc: note still shows for this session */ }
  return notes.slice(0, NOTES_MAX);
}
export function addNote(notes, text, now = Date.now()) {
  const clean = String(text || '').trim().replace(/\s+/g, ' ');
  if (!clean) return notes;
  return [{ id: now, text: clean.slice(0, 240), at: now }, ...notes]
    .slice(0, NOTES_MAX);
}

/* Live health targets — sir's real backends, free health endpoints. */
export const HEALTH_TARGETS = [
  { id: 'soulsync', name: 'SoulSync',
    url: 'https://soulsync-ai-8hyt.onrender.com/api/health' },
  { id: 'quorum', name: 'Quorum',
    url: 'https://quorum-backend-bxzd.onrender.com/api/health' },
];

/* Honest classification: ok only on a readable 2xx; opaque (no-cors
   fallback) means reachable but unverified; anything else is down. */
export function classifyHealth({ ok, status, opaque, error } = {}) {
  if (error) return { state: 'down', label: 'UNREACHABLE' };
  if (opaque) return { state: 'unknown', label: 'REACHABLE · UNVERIFIED' };
  if (ok) return { state: 'up', label: 'ONLINE' };
  return { state: 'down', label: `ERROR ${status || ''}`.trim() };
}

export function healthSummary(results) {
  return results.map(r =>
    `${r.name} is ${r.state === 'up' ? 'online' :
      r.state === 'unknown' ? 'reachable' : 'not responding'}` +
    (r.latencyMs != null ? `, ${Math.round(r.latencyMs)} milliseconds` : '')
  ).join('. ') + ', sir.';
}
