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

  speak(text) {
    if (!window.speechSynthesis) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const voices = speechSynthesis.getVoices();
    /* Closest calm British male — the default Jarvis voice sir hears.
       Prefer natural/neural British male voices; avoid robotic defaults. */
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
    u.voice = [...voices].sort((a, b) => score(b) - score(a))[0] || null;
    u.lang = 'en-GB';
    u.rate = 0.96; u.pitch = 0.82; u.volume = 1;
    this.speaking = true;
    u.onend = u.onerror = () => { this.speaking = false; };
    speechSynthesis.speak(u);
  }
}
