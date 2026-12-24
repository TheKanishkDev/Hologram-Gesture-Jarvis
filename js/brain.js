// Conversational brain — Tony Stark's Jarvis standard (sir, 2026-12-24):
// calm, witty British butler. Short crisp answers, "sir" at most ONCE
// per reply and not in every reply, no repeated phrases, no random
// filler, answers the actual question. Commands are handled in main.js
// first; only clear speech addressed to Jarvis (or a follow-up inside
// an active conversation) ever reaches here — see intent.js gating.
// Primary: Pollinations free text API (no key). Fallback: local brain.

let lastPick = '';
const pick = arr => {
  const options = arr.filter(x => x !== lastPick);
  const chosen = options[Math.floor(Math.random() * options.length)] || arr[0];
  lastPick = chosen;
  return chosen;
};
const JOKES = [
  'Why do programmers prefer dark mode? Because light attracts bugs.',
  'I told my computer I needed a break. Now it will not stop sending me KitKat ads.',
  'There are only ten kinds of people — those who understand binary, and those who do not.',
  'Why did the developer go broke? He used up all his cache.',
];
const MOTIVATION = [
  'You built SoulSync and Quorum from scratch and cleared two Google interview rounds. That is not luck, that is proof. Keep going.',
  'Rejections are data, not verdicts. Every one made the next version of you stronger.',
  'One focused hour today beats ten distracted hours tomorrow. I am right here with you.',
];

/* Polish EVERY spoken line (brain replies and system lines alike):
   - "sir" at most once; dropped entirely if the previous reply used it
   - max two sentences, ~30 words — crisp, never a lecture
   - repeated sentences / phrases removed, markdown stripped
   The exact greeting "Welcome back, sir. All systems are online."
   passes through unchanged (one "sir", two short sentences). */
export function polishSpeech(text, previous = '') {
  let t = String(text || '').replace(/[*_`#>]/g, '').replace(/\s+/g, ' ').trim();
  if (!t) return t;
  // Dedupe repeated sentences.
  const seen = new Set();
  t = t.split(/(?<=[.!?])\s+/).filter(part => {
    const key = part.toLowerCase().replace(/[^a-z0-9 ]/g, '').trim();
    if (!key || seen.has(key)) return false;
    seen.add(key); return true;
  }).join(' ');
  // "sir" once at most; alternate replies go without it entirely.
  const prevHadSir = /\bsir\b/i.test(previous);
  let sirUsed = false;
  t = t.replace(/,?\s*\bsir\b([,.!?])?/gi, (m, punct) => {
    if (!sirUsed && !prevHadSir) { sirUsed = true; return m; }
    return punct && punct !== ',' ? punct : '';
  }).replace(/\s+([,.!?])/g, '$1').replace(/\s+/g, ' ').trim();
  t = t.replace(/^sir[,.]\s*/i, prevHadSir ? '' : 'Sir, ');
  // Cap length: two sentences, then a word ceiling with a clean stop.
  const sentences = t.split(/(?<=[.!?])\s+/).filter(Boolean);
  if (sentences.length > 2) t = sentences.slice(0, 2).join(' ');
  const words = t.split(' ');
  if (words.length > 32) {
    t = words.slice(0, 32).join(' ').replace(/[,;:]?\s*\S*$/, '') + '.';
  }
  if (t && !/[.!?]$/.test(t)) t += '.';
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export function isRepeatReply(text, recent = []) {
  const norm = x => String(x || '').toLowerCase()
    .replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
  const t = norm(text);
  if (!t) return true;
  return recent.some(r => {
    const o = norm(r);
    return o === t || (t.length > 24 && (o.includes(t) || t.includes(o)));
  });
}

export function localReply(cmd) {
  const c = String(cmd || '').toLowerCase().replace(/^jarvis[, ]*/, '');
  if (/^(hi|hello|hey|namaste|good (morning|evening|afternoon))\b/.test(c))
    return pick(['Good evening. Always a pleasure.',
      'Hello. How may I assist?',
      'Namaste. I am listening.']);
  if (/how are you|kaise ho|kaisa hai|how do you feel/.test(c))
    return pick(['All systems running beautifully. More importantly — how are you?',
      'Splendid. Fully charged and at your command.']);
  if (/your name|who are you|tum kaun|aap kaun/.test(c))
    return 'Jarvis — your hologram interface, modelled on the finest butler in fiction, and built by you.';
  if (/what can you do|kya kar sakte|your features/.test(c))
    return 'Apps, holograms, weather, music, timers, notes, live status — and conversation. Say "open mail", or simply talk.';
  if (/joke|funny|hasao/.test(c)) return pick(JOKES);
  if (/motivat|tired|thak|give up|demotivat|sad|depress|haar/.test(c))
    return pick(MOTIVATION);
  if (/soulsync|soul sync/.test(c))
    return 'SoulSync — your live AI matrimonial platform. Spring Boot, React and Gemini, real-time requests, cinematic swipe deck. Your flagship.';
  if (/quorum|raft/.test(c))
    return 'Quorum — five Raft nodes, leader election, replication and partitions, all visible live. Interviewers love seeing it work.';
  if (/google|apprentice|interview/.test(c))
    return 'Both technical rounds cleared, documents with Monika, result awaited. I am watching your mail for it.';
  if (/thank|shukriya|dhanyavaad/.test(c))
    return pick(['Always.', 'My pleasure.', 'Anytime. That is what I am here for.']);
  if (/bye|good ?night|see you|alvida/.test(c))
    return 'Good night. Rest well — I will keep the systems warm.';
  if (/love you|amazing|great job|awesome/.test(c))
    return 'You are too kind. I merely reflect the quality of my creator.';
  if (/who made you|kisne banaya|your creator/.test(c))
    return 'You did — Kanishk Gupta. I am rather proud of that.';
  if (/hungry|khana|food|eat/.test(c))
    return 'I would offer to cook, but my hands are made of particles. Shall I open WhatsApp so you can order in?';
  if (/bored|bore/.test(c))
    return 'Then let us fix that. Weather, a hologram swipe, music — or a joke. Your call.';
  if (/sing/.test(c))
    return 'My singing voice is still in beta. Say "play music" and I shall put on something proper.';
  if (/^(yes|yeah|haan|ok|okay|sure|theek hai)\b/.test(c))
    return pick(['Very good.', 'As you wish.', 'Consider it noted.']);
  if (/^(no|nahi|nope)\b/.test(c)) return 'Understood. Standing by.';
  if (/\b(time|baja|baje)\b/.test(c))
    return `It is ${new Date().toLocaleTimeString('en-IN',
      { hour: 'numeric', minute: '2-digit', hour12: true })}.`;
  if (/\b(date|day|tarikh)\b/.test(c))
    return `Today is ${new Date().toLocaleDateString('en-IN',
      { weekday: 'long', day: 'numeric', month: 'long' })}.`;
  if (/why|kyun/.test(c))
    return 'A fair question. Give me a little more, and I shall reason it through with you.';
  if (/\?$/.test(c.trim()) || /^(what|when|where|which|kya|kab|kahan)/.test(c))
    return 'Good question. My local knowledge is limited there — ask about your projects, or say "open Chrome" and we shall look it up together.';
  return pick([
    'I hear you. Tell me more.',
    'Interesting. Go on.',
    'Noted. What next — an app, the weather, or simply talk?',
  ]);
}

const SYSTEM = 'You are Jarvis, Tony Stark\'s calm, witty British AI butler, speaking by voice ' +
  'with your creator Kanishk Gupta through a hologram interface. Rules, strictly: ' +
  'answer the actual question directly; ONE or two short crisp sentences, under 28 words; ' +
  'say "sir" at most once and usually not at all — never repeat it; no filler, no lists, ' +
  'no markdown, no repeating his words back; dry wit is welcome, childish enthusiasm is not; ' +
  'mirror his language — mostly English, light Hinglish only if he uses Hindi words. ' +
  'Context: Java/Spring Boot developer; built SoulSync (AI matrimonial app) and Quorum ' +
  '(Raft consensus lab); cleared two Google apprenticeship interview rounds, result awaited; ' +
  'this hologram has gesture app cards, six hologram models, weather, music, timers, notes.';

export async function converse(cmd, history = [], recentReplies = []) {
  const context = history.slice(-6).join('\n');
  const prompt = `${SYSTEM}\n${context ? 'Recent conversation:\n' + context + '\n' : ''}` +
    `He says: "${cmd}"\nJarvis replies:`;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 7000);
    const r = await fetch('https://text.pollinations.ai/' + encodeURIComponent(prompt),
      { signal: ctrl.signal });
    clearTimeout(timer);
    if (!r.ok) throw new Error(`brain ${r.status}`);
    const raw = (await r.text()).trim().replace(/\s+/g, ' ')
      .replace(/^jarvis\s*:\s*/i, '').replace(/^["']|["']$/g, '');
    const reply = polishSpeech(raw, recentReplies[recentReplies.length - 1] || '');
    if (reply && reply.length < 400 && !/error|<!doctype/i.test(reply) &&
        !isRepeatReply(reply, recentReplies)) return reply;
    throw new Error('empty or repeated brain reply');
  } catch {
    return polishSpeech(localReply(cmd),
      recentReplies[recentReplies.length - 1] || '');
  }
}

/* Free-form AI intent extraction: sir speaks naturally; when local
   semantic matching finds no clear action but the utterance sounds
   like a request, the free brain maps it to ONE allowed action as
   strict JSON. Validated against the allow-list — the model can
   never invent an action outside it. Returns null on any failure
   (offline/slow/garbage) so local conversation takes over. */
export const AI_ACTIONS = ['open-app','model','weather','close-weather',
  'expand','back','close','next','previous','explode','suit-up',
  'explode-suit','assemble-suit','music-play','music-pause','music-next',
  'music-show','music-hide','timer-set','timer-cancel','note-add',
  'notes-show','notes-clear','status-show','fullscreen','reset',
  'time','date','help','converse'];
export function parseAiIntent(rawText, { apps = [], models = [] } = {}) {
  try {
    const m = String(rawText || '').match(/\{[\s\S]*\}/);
    if (!m) return null;
    const j = JSON.parse(m[0]);
    if (!AI_ACTIONS.includes(j.action)) return null;
    const out = { kind: j.action, clear: true, viaAi: true };
    if (j.action === 'open-app') {
      const i = apps.findIndex(a =>
        a.name.toLowerCase() === String(j.target || '').toLowerCase() ||
        a.id === String(j.target || '').toLowerCase());
      if (i < 0) return null;
      out.target = i; out.confirmLabel = `open ${apps[i].name}`;
    }
    if (j.action === 'model') {
      const t = String(j.target || '').toLowerCase();
      const i = models.findIndex(md => md.id === t ||
        md.name.toLowerCase() === t);
      if (i < 0) return null;
      out.target = i; out.confirmLabel = `show the ${models[i].name.toLowerCase()}`;
    }
    if (j.action === 'timer-set') {
      const sec = Math.round(Number(j.seconds));
      if (!sec || sec < 5 || sec > 43200) return null;
      out.seconds = sec; out.label = j.label || null;
    }
    if (j.action === 'note-add') {
      if (!j.text || !String(j.text).trim()) return null;
      out.text = String(j.text).trim().slice(0, 240);
    }
    if (typeof j.reply === 'string' && j.reply.trim())
      out.reply = polishSpeech(j.reply);
    return out;
  } catch { return null; }
}
export async function extractIntent(cmd, { apps = [], models = [], history = [] } = {}) {
  const prompt =
    'You are Jarvis intent parser. The user speaks English/Hinglish naturally. ' +
    'Map his utterance to ONE action. Reply ONLY with JSON, no other text: ' +
    '{"action":"...","target":"...","seconds":0,"text":"...","reply":"short spoken reply"}\n' +
    `Actions: ${AI_ACTIONS.join(', ')}.\n` +
    `Apps (target for open-app): ${apps.map(a => a.name).join(', ')}.\n` +
    `Holograms (target id for model): ${models.map(m => m.id).join(', ')}.\n` +
    'timer-set needs seconds. note-add needs text. If he is just talking/' +
    'asking a question, action=converse and reply answers it in 1-2 short ' +
    'crisp sentences, calm British butler, "sir" at most once. ' +
    'If unsure between action and talk, choose converse.\n' +
    (history.length ? 'Recent: ' + history.slice(-4).join(' | ') + '\n' : '') +
    `Utterance: "${cmd}"\nJSON:`;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6500);
    const r = await fetch('https://text.pollinations.ai/' +
      encodeURIComponent(prompt), { signal: ctrl.signal });
    clearTimeout(timer);
    if (!r.ok) return null;
    return parseAiIntent(await r.text(), { apps, models });
  } catch { return null; }
}
