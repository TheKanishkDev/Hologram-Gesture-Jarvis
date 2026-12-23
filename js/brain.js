// Conversational brain for the human avatar. Commands are handled in
// main.js first; everything else lands here so sir can simply TALK to
// Jarvis. Primary: Pollinations free text API (no key, CORS-open),
// with a short timeout. Fallback: rich local Jarvis-style brain that
// always answers gracefully — never a dead "command not recognized".

const pick = arr => arr[Math.floor(Math.random() * arr.length)];
const JOKES = [
  'Why do programmers prefer dark mode, sir? Because light attracts bugs.',
  'I told my computer I needed a break, sir. Now it will not stop sending me KitKat ads.',
  'There are only ten kinds of people, sir — those who understand binary and those who do not.',
  'Why did the developer go broke, sir? He used up all his cache.',
];
const MOTIVATION = [
  'Sir, you built SoulSync and Quorum from scratch and cleared two Google interview rounds. That is not luck, that is proof. Keep going.',
  'Rejections are data, sir, not verdicts. Every one of them made the next version of you stronger.',
  'One focused hour today beats ten distracted hours tomorrow, sir. I am right here with you.',
];

export function localReply(cmd) {
  const c = cmd.toLowerCase();
  if (/^(hi|hello|hey|namaste|good (morning|evening|afternoon))\b/.test(c))
    return pick(['Good evening, sir. Always a pleasure.',
      'Hello, sir. How may I assist you this evening?',
      'Namaste, sir. I am listening.']);
  if (/how are you|kaise ho|kaisa hai|how do you feel/.test(c))
    return pick(['All systems running beautifully, sir. More importantly — how are you?',
      'Splendid, sir. Fully charged and at your command.']);
  if (/your name|who are you|tum kaun|aap kaun/.test(c))
    return 'I am Jarvis, sir — your hologram interface, modelled on the finest butler in fiction and built by you.';
  if (/what can you do|kya kar sakte|help me|your features/.test(c))
    return 'I can open your apps, switch holograms, show the weather, and simply talk, sir. Try saying open mail, show me the weather, or swipe your open hand to change holograms.';
  if (/joke|funny|hasao/.test(c)) return pick(JOKES);
  if (/motivat|tired|thak|give up|demotivat|sad|depress|haar/.test(c)) return pick(MOTIVATION);
  if (/soulsync|soul sync/.test(c))
    return 'SoulSync is your live AI matrimonial platform, sir — Spring Boot, React and Gemini, with real-time requests, privacy controls and that cinematic swipe deck. Your flagship.';
  if (/quorum|raft/.test(c))
    return 'Quorum is your distributed consensus lab, sir — five Raft nodes, leader election, replication and partitions, all visible live. Interviewers love seeing it work.';
  if (/google|apprentice|interview/.test(c))
    return 'You cleared both technical rounds for the Google apprenticeship, sir, and your documents are with Monika. The result is awaited — and I am watching your mail for it.';
  if (/thank|shukriya|dhanyavaad/.test(c))
    return pick(['Always, sir.', 'My pleasure, sir.', 'Anytime, sir. That is what I am here for.']);
  if (/bye|good ?night|see you|alvida/.test(c))
    return 'Good night, sir. Rest well — I will keep the systems warm.';
  if (/love you|best|amazing|great job|awesome|cool/.test(c))
    return 'You are too kind, sir. I merely reflect the quality of my creator.';
  if (/who made you|kisne banaya|your creator/.test(c))
    return 'You did, sir — Kanishk Gupta. I am rather proud of that.';
  if (/hungry|khana|food|eat/.test(c))
    return 'I would offer to cook, sir, but my hands are made of particles. Shall I open WhatsApp so you can order in?';
  if (/bored|bore/.test(c))
    return 'Then let us fix that, sir. Say show me the weather, swipe through the holograms, or ask me for a joke.';
  if (/sing|song|music/.test(c))
    return 'My singing voice is still in beta, sir. Say open Spotify and I shall put on something proper.';
  if (/^(yes|yeah|haan|ok|okay|sure|theek hai)\b/.test(c))
    return pick(['Very good, sir.', 'As you wish, sir.', 'Consider it noted, sir.']);
  if (/^(no|nahi|nope)\b/.test(c)) return 'Understood, sir. Standing by.';
  if (/why|kyun/.test(c))
    return 'A fair question, sir. Tell me a little more and I shall reason it through with you.';
  if (/\?$/.test(c.trim()) || /^(what|when|where|which|kya|kab|kahan)/.test(c))
    return 'Good question, sir. My local knowledge is limited here — ask me about your projects, the weather, or say open Chrome and we shall look it up together.';
  return pick([
    'I hear you, sir. Tell me more — I am listening.',
    'Interesting, sir. Go on.',
    'Noted, sir. What would you like to do next — open an app, see the weather, or just talk?',
  ]);
}

const SYSTEM = 'You are Jarvis, a calm British AI butler hologram talking with your creator, ' +
  'whom you always address as "sir". Reply in ONE short crisp spoken sentence, maximum 20 words, warm and witty, ' +
  'mostly English with an occasional Hindi word if he uses Hindi. No lists, no markdown. ' +
  'Context: sir is Kanishk Gupta, a Java/Spring Boot developer who built SoulSync (AI matrimonial app) ' +
  'and Quorum (Raft consensus lab), awaiting Google apprenticeship result after two interview rounds. ' +
  'He is speaking to you by voice through a hologram interface.';

export async function converse(cmd, history = []) {
  const context = history.slice(-4).join('\n');
  const prompt = `${SYSTEM}\n${context ? 'Recent conversation:\n' + context + '\n' : ''}Sir says: "${cmd}"\nJarvis replies:`;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 7000);
    const r = await fetch('https://text.pollinations.ai/' + encodeURIComponent(prompt),
      { signal: ctrl.signal });
    clearTimeout(timer);
    if (!r.ok) throw new Error(`brain ${r.status}`);
    const text = (await r.text()).trim().replace(/\s+/g, ' ');
    if (text && text.length < 600 && !/error|<!doctype/i.test(text)) return text;
    throw new Error('empty brain reply');
  } catch {
    return localReply(cmd);          // graceful local fallback, always answers
  }
}
