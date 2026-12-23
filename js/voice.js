// Continuous speech recognition with auto-restart + spoken replies.
// Exact film voice cannot be copied; closest calm British male device voice.
export class VoiceEngine {
  constructor({ onTranscript, onCommand, onState }) {
    this.onTranscript = onTranscript;
    this.onCommand = onCommand;
    this.onState = onState;
    this.wantListening = false;
    this.recognition = null;
    this.restartTimer = null;
    this.speaking = false;
    this.voice = null;          // ONE voice, chosen once, used for every line
    this.speakToken = 0;        // newest utterance wins; older ones never play
    this.lastSpoken = { text: '', at: 0 };
    this.muteUntil = 0;         // ignore mic while Jarvis speaks (no self-hearing loop)
    if (window.speechSynthesis) {
      this.pickVoice();
      speechSynthesis.addEventListener?.('voiceschanged', () => this.pickVoice());
    }
  }

  pickVoice() {
    if (this.voice || !window.speechSynthesis) return this.voice;
    const voices = speechSynthesis.getVoices();
    if (!voices.length) return null; // list loads async — wait, don't fall back to a different voice
    const score = v => {
      let s = 0;
      if (/en[-_]GB/i.test(v.lang)) s += 40;
      if (/ryan|george|daniel|arthur|brian|thomas|oliver/i.test(v.name)) s += 30;
      if (/natural|neural|online/i.test(v.name)) s += 25;
      if (/male/i.test(v.name)) s += 10;
      if (/female|zira|hazel|susan|libby|sonia/i.test(v.name)) s -= 40;
      if (/^en/i.test(v.lang)) s += 5;
      return s;
    };
    this.voice = [...voices].sort((a, b) => score(b) - score(a))[0] || null;
    return this.voice;
  }

  get supported() {
    return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
  }

  async requestMic() {
    // Ask up front so the permission prompt rides the INITIALIZE tap.
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach(t => t.stop());
  }

  start() {
    if (!this.supported) {
      this.onState?.('unsupported');
      return false;
    }
    this.wantListening = true;
    this.spawn();
    return true;
  }

  stop() {
    this.wantListening = false;
    clearTimeout(this.restartTimer);
    try { this.recognition?.stop(); } catch { /* already stopped */ }
    this.onState?.('off');
  }

  spawn() {
    if (!this.wantListening) return;
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const rec = new SR();
    this.recognition = rec;
    rec.lang = 'en-IN';
    rec.continuous = true;
    rec.interimResults = true;
    rec.onstart = () => this.onState?.('listening');
    rec.onresult = e => {
      // Jarvis must never hear himself: while speaking (+ grace), drop mic input.
      if (this.speaking || Date.now() < this.muteUntil) return;
      let interim = '', final = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript;
        if (e.results[i].isFinal) final += t; else interim += t;
      }
      this.onTranscript?.((final || interim).trim(), Boolean(final));
      if (final.trim()) this.onCommand?.(final.trim().toLowerCase());
    };
    rec.onerror = e => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        this.wantListening = false;
        this.onState?.('blocked');
      }
      // 'no-speech' / 'network' / 'aborted' fall through to onend restart.
    };
    rec.onend = () => {
      if (!this.wantListening) return;
      this.onState?.('restarting');
      clearTimeout(this.restartTimer);
      this.restartTimer = setTimeout(() => this.spawn(), 350);
    };
    try { rec.start(); }
    catch { this.restartTimer = setTimeout(() => this.spawn(), 600); }
  }

  async speak(text) {
    if (!window.speechSynthesis || !text) return;
    const now = Date.now();
    // Dedupe: the same line never plays twice in a row.
    if (text === this.lastSpoken.text && now - this.lastSpoken.at < 6000) return;
    this.lastSpoken = { text, at: now };
    const token = ++this.speakToken;
    speechSynthesis.cancel(); // clear any queue — one utterance at a time
    // Wait (briefly) for the voice list so the FIRST line uses the same
    // chosen voice as every later line — no two-voices effect.
    for (let i = 0; i < 20 && !this.pickVoice(); i++)
      await new Promise(r => setTimeout(r, 100));
    if (token !== this.speakToken) return; // superseded while waiting
    const u = new SpeechSynthesisUtterance(text);
    u.voice = this.voice;
    u.lang = 'en-GB';
    u.rate = 0.96; u.pitch = 0.82; u.volume = 1;
    this.speaking = true;
    this.muteUntil = Date.now() + 60000; // until onend resets it
    u.onend = u.onerror = () => {
      if (token !== this.speakToken) return;
      this.speaking = false;
      this.muteUntil = Date.now() + 700; // echo grace, then listen to sir again
    };
    speechSynthesis.speak(u);
  }
}
