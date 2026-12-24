// Continuous speech recognition with auto-restart + spoken replies.
// Exact film voice cannot be copied; closest calm British male device voice.
// One stable voice, one greeting (in main.js), silent until sir speaks.

/* ---------- transcript normalisation (Hinglish + mishearings) ---------- */
const WORD_FIXES = [
  // wake word variations sir actually gets transcribed as
  [/\b(javis|zarvis|jarwis|jarvish|jaavis|jarbis|travis|charvis)\b/g, 'jarvis'],
  [/जार्विस|जाविस|जारविस/g, 'jarvis'],
  // Hindi / Hinglish command verbs -> the English main.js understands
  [/\b(kholo|khol do|kholna|khol)\b/g, 'open'],
  [/खोलो|खोल दो/g, 'open'],
  [/\b(band karo|band kar do|bandh karo)\b/g, 'close'],
  [/बंद करो/g, 'close'],
  [/\b(dikhao|dikha do|dikha)\b/g, 'show'],
  [/दिखाओ/g, 'show'],
  [/\b(mausam|mosam)\b/g, 'weather'],
  [/मौसम/g, 'weather'],
  [/\b(agla|aage wala)\b/g, 'next'],
  [/\b(pichla|peeche wala)\b/g, 'previous'],
  [/\b(chalao|chala do)\b/g, 'open'],
  [/\b(gana|gaana|geet)\b/g, 'song'],
  [/गाना|गीत/g, 'song'],
  [/\b(shoot up|suitup|soot up)\b/g, 'suit up'],
  // app / model mishearings
  [/\b(you tube|u tube|youtub|you tub)\b/g, 'youtube'],
  [/\b(whats app|watsapp|whatsap)\b/g, 'whatsapp'],
  [/\b(soul sink|sole sync|soul sing)\b/g, 'soulsync'],
  [/\b(get hub|git hub|githab)\b/g, 'github'],
  [/\b(link din|linked in|linkdin)\b/g, 'linkedin'],
  [/\b(spotty fy|spot if i|spotifi)\b/g, 'spotify'],
  [/\b(crome|chrom|krome)\b/g, 'chrome'],
  [/\b(g mail|jee mail)\b/g, 'gmail'],
  [/\b(hue man|hyuman)\b/g, 'human'],
  [/मेल/g, 'mail'],
  // more Hinglish verbs sir actually uses
  [/\b(baja do|bajao|baja)\b/g, 'play'],
  [/\b(sunao|suna do)\b/g, 'play'],
  [/\b(laga do|lagao)\b/g, 'set'],
  [/\b(batao|bata do)\b/g, 'tell'],
  [/\b(hata do|hatao)\b/g, 'close'],
  [/\b(rok do|roko)\b/g, 'pause'],
  [/\b(badlo|badal do)\b/g, 'change'],
  [/\b(le aao|lao)\b/g, 'bring'],
  [/\b(pehna do|pehen)\b/g, 'suit up'],
  [/\b(bada karo|bada kar do)\b/g, 'expand'],
  [/\b(chota karo|chhota karo)\b/g, 'shrink'],
  [/\b(wapas|peeche jao)\b/g, 'back'],
  [/बजाओ|सुनाओ/g, 'play'], [/बताओ/g, 'tell'], [/हटाओ/g, 'close'],
  [/लगाओ/g, 'set'], [/बड़ा करो/g, 'expand'], [/छोटा करो/g, 'shrink'],
  [/ग्लोब/g, 'globe'], [/मौसम/g, 'weather'],
];
const APP_WORDS = ['chrome', 'gmail', 'mail', 'youtube', 'whatsapp', 'soulsync',
  'quorum', 'github', 'linkedin', 'spotify', 'weather', 'globe', 'human'];

function editDistance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1,
        d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

export function normalizeTranscript(raw) {
  let t = ` ${String(raw || '').toLowerCase().trim()} `;
  for (const [re, to] of WORD_FIXES) t = t.replace(re, to);
  t = t.trim().replace(/\s+/g, ' ');
  // Fuzzy-fix an app word only inside a command ("open youtubee"),
  // never in free conversation where sir may mean something else.
  if (/\b(open|show|launch|switch|close)\b/.test(t)) {
    t = t.split(' ').map(w => {
      if (w.length < 4 || APP_WORDS.includes(w)) return w;
      const hit = APP_WORDS.find(a => Math.abs(a.length - w.length) <= 2 &&
        editDistance(a, w) <= (a.length > 6 ? 2 : 1));
      return hit || w;
    }).join(' ');
  }
  return t;
}

import { polishSpeech } from './brain.js';

const STRONG_COMMAND = /\b(open|launch|show|switch|close|weather|mausam|next|previous|explode|assemble|suit|play|pause|song|music|full ?screen|reset|timer|remind|note|status|kholo|dikhao|chalao|bajao|sunao|lagao|batao|expand|shrink|human|globe|mail|youtube|whatsapp|spotify|chrome|github|linkedin|soulsync|quorum)\b/;
const FILLER = /^(uh+|um+|hmm+|ah+|oh+|ha+|the|a|i|you)$/;

/* Chrome's top alternative is often the mishearing. Score every
   alternative for command/target words; a lower alternative wins
   ONLY when it clearly looks like a command and the top does not. */
const SCORE_WORDS = new Set(('open show close play pause next previous ' +
  'weather mausam timer note status suit human globe mail gmail youtube ' +
  'whatsapp spotify chrome github linkedin soulsync quorum music song ' +
  'kholo dikhao chalao bajao sunao lagao batao expand shrink jarvis').split(' '));
export function pickAlternative(alts) {
  const list = [...alts].filter(a => a && a.transcript?.trim());
  if (!list.length) return { transcript: '', confidence: 1 };
  const score = a => normalizeTranscript(a.transcript).split(' ')
    .reduce((n, w) => n + (SCORE_WORDS.has(w) ? 2 : 0), 0) +
    (a.confidence || 0);
  const top = list[0];
  const best = [...list].sort((x, y) => score(y) - score(x))[0];
  return best !== top && score(best) >= score(top) + 2 ? best : top;
}

export class VoiceEngine {
  constructor({ onTranscript, onCommand, onState, onLevel }) {
    this.onTranscript = onTranscript;
    this.onCommand = onCommand;
    this.onState = onState;
    this.onLevel = onLevel;      // optional mic-level hook (0..1)
    this.level = 0;
    this.wantListening = false;
    this.recognition = null;
    this.restartTimer = null;
    this.watchdog = null;
    this.errorStreak = 0;
    this.speaking = false;
    this.voice = null;           // ONE voice, chosen once, used for every line
    this.voiceLocked = false;    // locked after first utterance — never changes
    this.speakToken = 0;         // newest utterance wins; older ones never play
    this.lastSpoken = { text: '', at: 0 };
    this.currentSpeech = '';     // for echo detection / barge-in
    this.muteUntil = 0;          // echo grace after Jarvis finishes speaking
    this.lastCommand = { text: '', at: 0 };
    this.interimTimer = null;
    this.interimText = '';
    this.interimAt = 0;
    if (window.speechSynthesis) {
      this.pickVoice();
      speechSynthesis.addEventListener?.('voiceschanged', () => this.pickVoice());
    }
  }

  pickVoice() {
    if (!window.speechSynthesis || this.voiceLocked) return this.voice;
    const voices = speechSynthesis.getVoices();
    if (!voices.length) return null; // list loads async — wait, don't fall back
    const score = v => {
      const name = v.name.toLowerCase(), lang = v.lang.toLowerCase();
      let s = 0;
      if (lang.startsWith('en-gb')) s += 22;
      else if (lang.startsWith('en-in')) s += 14;
      else if (lang.startsWith('en')) s += 10;
      // Known calm British / natural male voices, best first.
      if (/ryan/.test(name)) s += 45;
      if (/thomas|george|daniel|arthur|oliver|brian|christopher|eric|guy|davis|steffan|andrew/.test(name)) s += 35;
      if (/google uk english male/.test(name)) s += 40;
      if (/natural|neural|online/.test(name)) s += 70;   // most human voice wins, accent second
      if (/microsoft/.test(name)) s += 8;
      if (/\bmale\b/.test(name)) s += 12;
      if (/female|zira|hazel|susan|libby|sonia|heera|aria|jenny|samantha|karen|moira|fiona|veena|priya/.test(name)) s -= 60;
      if (/compact|espeak|festival/.test(name)) s -= 30; // robotic engines
      return s;
    };
    const best = [...voices].sort((a, b) => score(b) - score(a))[0] || null;
    // Before first speech a better voice may still load — upgrade then,
    // but once sir has heard a voice it stays that voice all session.
    if (best && (!this.voice || score(best) > score(this.voice))) this.voice = best;
    return this.voice;
  }

  get supported() {
    return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
  }

  async requestMic() {
    // Ask up front so the permission prompt rides the INITIALIZE tap.
    // Echo cancellation + noise suppression = sir heard clearly over speakers.
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    if (this.onLevel) this.watchLevel(stream); // keep stream only for the meter
    else stream.getTracks().forEach(t => t.stop());
  }

  watchLevel(stream) {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const buf = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        if (!this.wantListening && !this.speaking) { this.level = 0; }
        analyser.getByteTimeDomainData(buf);
        let peak = 0;
        for (const v of buf) peak = Math.max(peak, Math.abs(v - 128) / 128);
        this.level += (peak - this.level) * 0.4;
        this.onLevel?.(this.level);
        requestAnimationFrame(tick);
      };
      tick();
    } catch { /* meter is optional — recognition still works */ }
  }

  start() {
    if (!this.supported) { this.onState?.('unsupported'); return false; }
    this.wantListening = true;
    this.spawn();
    return true;
  }

  stop() {
    this.wantListening = false;
    clearTimeout(this.restartTimer);
    clearInterval(this.watchdog);
    try { this.recognition?.stop(); } catch { /* already stopped */ }
    this.onState?.('off');
  }

  isEcho(text) {
    // Is this just Jarvis's own voice coming back through the mic?
    if (!this.currentSpeech) return false;
    const heard = new Set(normalizeTranscript(text).split(' ').filter(w => w.length > 2));
    if (!heard.size) return true;
    const spoken = new Set(normalizeTranscript(this.currentSpeech).split(' '));
    let overlap = 0;
    for (const w of heard) if (spoken.has(w)) overlap++;
    return overlap / heard.size > 0.6;
  }

  deliver(rawText, { confidence = 1 } = {}) {
    const cmd = normalizeTranscript(rawText);
    if (!cmd || cmd.length < 2 || FILLER.test(cmd)) return; // noise fragment
    const now = Date.now();
    if (cmd === this.lastCommand.text && now - this.lastCommand.at < 3000) return;
    this.lastCommand = { text: cmd, at: now };
    // main.js analyzes intent before acting; confidence travels with it.
    this.onCommand?.(cmd, { confidence });
  }

  spawn() {
    if (!this.wantListening) return;
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const rec = new SR();
    this.recognition = rec;
    // en-IN hears sir's English + Hinglish words best; Devanagari that
    // still slips through is normalised above.
    rec.lang = 'en-IN';
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 3;
    let lastAlive = Date.now();
    rec.onstart = () => { lastAlive = Date.now(); this.errorStreak = 0; this.onState?.('listening'); };
    rec.onaudiostart = rec.onspeechstart = () => { lastAlive = Date.now(); };
    rec.onresult = e => {
      lastAlive = Date.now();
      let interim = '', final = '', finalConf = 1;
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        const best = pickAlternative(res);
        if (res.isFinal) { final += best.transcript; finalConf = best.confidence || 1; }
        else interim += best.transcript;
      }
      const heard = (final || interim).trim();
      if (!heard) return;
      if (this.speaking || Date.now() < this.muteUntil) {
        // Barge-in: sir talking over Jarvis (and it is not Jarvis's echo)
        // stops Jarvis immediately and sir is heard.
        const words = normalizeTranscript(heard).split(' ').filter(Boolean);
        if (this.speaking && words.length >= 2 && !this.isEcho(heard)) {
          this.interrupt();
          this.onTranscript?.(heard, Boolean(final));
          if (final) this.deliver(final, { confidence: finalConf });
        }
        return; // otherwise: never hear himself, no self-reply loop
      }
      this.onTranscript?.(heard, Boolean(final));
      if (final.trim()) {
        clearTimeout(this.interimTimer); this.interimText = '';
        if (finalConf < 0.3 && !STRONG_COMMAND.test(normalizeTranscript(final))) return;
        this.deliver(final, { confidence: finalConf });
      } else if (interim.trim()) {
        /* Chrome often never finalizes Hinglish sentences — the words
           sit in interim forever and Jarvis looks deaf. If the interim
           text is stable for ~1s, sir has finished: deliver it.
           Dedupe in deliver() stops a late final double-firing. */
        const text = interim.trim();
        if (text !== this.interimText) {
          this.interimText = text; this.interimAt = Date.now();
          clearTimeout(this.interimTimer);
          this.interimTimer = setTimeout(() => {
            if (this.interimText === text && !this.speaking &&
                Date.now() >= this.muteUntil &&
                text.split(/\s+/).length >= 2) {
              this.interimText = '';
              this.onTranscript?.(text, true);
              this.deliver(text, { confidence: 0.75 });
            }
          }, 1000);
        }
      }
    };
    rec.onerror = e => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        this.wantListening = false;
        this.onState?.('blocked');
      } else this.errorStreak++;
      // 'no-speech' / 'network' / 'aborted' fall through to onend restart.
    };
    rec.onend = () => {
      if (!this.wantListening) return;
      this.onState?.('restarting');
      clearTimeout(this.restartTimer);
      // Near-instant restart; back off only if errors keep repeating.
      const delay = Math.min(40 * 2 ** Math.min(this.errorStreak, 4), 900);
      this.restartTimer = setTimeout(() => this.spawn(), delay);
    };
    // Watchdog: if a session dies silently (no end event), revive it.
    clearInterval(this.watchdog);
    this.watchdog = setInterval(() => {
      if (this.wantListening && this.recognition === rec &&
          Date.now() - lastAlive > 12000) {
        try { rec.stop(); } catch { this.spawn(); }
      }
    }, 5000);
    try { rec.start(); }
    catch { this.restartTimer = setTimeout(() => this.spawn(), 400); }
  }

  interrupt() {
    this.speakToken++;
    this.speaking = false;
    this.currentSpeech = '';
    this.muteUntil = 0;
    try { speechSynthesis.cancel(); } catch { /* nothing playing */ }
  }

  async speak(rawText) {
    if (!window.speechSynthesis || !rawText) return;
    // Every line is polished: "sir" at most once and not in consecutive
    // replies, short and crisp — no sir-spam, no repeated phrases.
    const text = polishSpeech(rawText, this.lastSpoken.text);
    if (!text) return;
    const now = Date.now();
    const norm = x => x.toLowerCase().replace(/[^a-z0-9 ]/g, '').trim();
    // Dedupe: same line, or same opening, never plays twice back-to-back.
    if (now - this.lastSpoken.at < 15000 &&
        (norm(text) === norm(this.lastSpoken.text) ||
         norm(text).split(' ').slice(0, 4).join(' ') ===
           norm(this.lastSpoken.text).split(' ').slice(0, 4).join(' ') &&
           norm(text).length > 12)) return;
    this.lastSpoken = { text, at: now };
    const token = ++this.speakToken;
    speechSynthesis.cancel(); // clear any queue — one voice, one line at a time
    // Wait (briefly) for the voice list so the FIRST line uses the same
    // chosen voice as every later line — no two-voices effect.
    for (let i = 0; i < 20 && !this.pickVoice(); i++)
      await new Promise(r => setTimeout(r, 100));
    if (token !== this.speakToken) return; // superseded / barged-in
    this.voiceLocked = true;
    // Sentence chunks: long replies breathe naturally instead of one
    // robotic run-on, and never clip mid-sentence.
    const chunks = String(text).match(/[^.!?]+[.!?]+["']?\s*|[^.!?]+$/g)
      ?.map(c => c.trim()).filter(Boolean) || [text];
    this.speaking = true;
    this.currentSpeech = text;
    this.muteUntil = Date.now() + 120000; // until the last chunk ends
    for (const chunk of chunks) {
      if (token !== this.speakToken) return;
      await new Promise(resolve => {
        const u = new SpeechSynthesisUtterance(chunk);
        u.voice = this.voice;
        u.lang = this.voice?.lang || 'en-GB';
        u.rate = 1.09; u.pitch = 1.0; u.volume = 1; // sir's natural conversational pace
        u.onend = u.onerror = resolve;
        speechSynthesis.speak(u);
      });
      // No artificial pauses between sentences — natural flow like sir.
    }
    if (token !== this.speakToken) return;
    this.speaking = false;
    this.currentSpeech = '';
    this.muteUntil = Date.now() + 350; // echo grace, then listen to sir again
  }
}
