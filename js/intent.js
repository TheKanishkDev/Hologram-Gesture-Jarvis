// Listen → analyze → act. Pure intent analysis: a command only fires when
// sir's COMPLETE utterance clearly means it. A target word merely mentioned
// in a sentence ("human", "mail", "weather") is NEVER a command by itself —
// that misfire is why the human avatar used to appear uninvited.
import { parseDuration } from './utilities.js';

// Returns { kind, target?, label?, clear, confirmLabel? } where kind is one
// of: open-app, model, weather, close-weather, expand, exit-expand,
// show-cards, close, open-expanded, next, previous, explode, fullscreen,
// reset, time, date, stop-listening, greet, help, confirm-yes, confirm-no,
// ambiguous (ask sir first), converse, ignore.

const has = (cmd, phrase) =>
  new RegExp(`(^|\\b)${phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\b|$)`).test(cmd);

export function analyzeIntent(raw, { apps = [], models = [], confidence = 1 } = {}) {
  let cmd = String(raw || '').toLowerCase().trim().replace(/\s+/g, ' ');
  const addressed = /^jarvis\b/.test(cmd);
  cmd = cmd.replace(/^jarvis[, ]*/, '');
  // Bare "Jarvis" IS the command sir uses most: instant ack, then listen.
  if (!cmd || /^(suno|sun rahe ho|sun rahe|are you (there|listening)|you there|hello|hi|hey)$/.test(cmd))
    return { kind: addressed ? 'wake' : 'ignore', clear: addressed };
  const words = cmd.split(' ');

  if (/^(yes|yeah|haan|ha|correct|do it|kar do)$/.test(cmd))
    return { kind: 'confirm-yes', clear: true };
  if (/^(no|nahi|nahin|cancel|mat karo|rehne do)$/.test(cmd))
    return { kind: 'confirm-no', clear: true };

  // Find every app/model target mentioned, longest alias first.
  const appHits = [];
  apps.forEach((app, i) => {
    const alias = [...app.voice].sort((a, b) => b.length - a.length)
      .find(v => has(cmd, v));
    if (alias) appHits.push({ i, alias, name: app.name });
  });
  const modelHits = [];
  models.forEach((m, i) => {
    const alias = [...m.voice].sort((a, b) => b.length - a.length)
      .find(v => has(cmd, v));
    if (alias) modelHits.push({ i, alias, name: m.name, id: m.id });
  });
  // Semantic verb sets — sir speaks naturally, not in preset phrases.
  // Any of these + a target = do it, whatever the word order.
  const openVerb = /\b(open|launch|start|chalao|chala|baja|bajao|kholo|khol|lagao|laga|le aao|lao|check karo|check kar)\b/.test(cmd);
  const showVerb = /\b(show|switch|change|bring|dikhao|dikha|batao|bata|sunao|suna|dekhna|dekhte|badlo|badal)\b/.test(cmd);
  const desire = /\b(dekhna hai|dekhna|chahiye|karna hai|kar do|kardo|please|plz|zara|ek baar)\b/.test(cmd);
  const questionAbout = /\b(kya hai|kaisa hai|kaisi hai|mein kya|me kya|what is in|what's in|check)\b/.test(cmd);
  const lowConf = confidence > 0 && confidence < 0.32; // Chrome conf is unreliable; only truly poor hearing confirms

  const finish = intent => {
    // Heard poorly but looks like a command → confirm with sir, never guess.
    if (lowConf && intent.clear && intent.confirmLabel)
      return { kind: 'ambiguous', clear: false, pending: intent,
               confirmLabel: intent.confirmLabel };
    return intent;
  };

  // --- explicit phrases first ---
  // Suit-Up / exploded suit: exact phrases only, never bare "suit".
  if (/\b(suit up|suitup)\b/.test(cmd) ||
      /\b(suit|armour|armor)\b.*\b(pehna|pehen|lagao|laga|set|chadhao)\b/.test(cmd) ||
      /\b(pehna|pehen)\b.*\b(suit|armour|armor)\b/.test(cmd))
    return finish({ kind: 'suit-up', clear: true, confirmLabel: 'suit up' });
  if (/\b(explode|exploded view|open up)\b.*\b(suit|armour|armor)\b/.test(cmd) ||
      /\b(suit|armour|armor)\b.*\b(explode|exploded)\b/.test(cmd))
    return finish({ kind: 'explode-suit', clear: true, confirmLabel: 'explode the suit' });
  if (/\b(assemble|put together)\b.*\b(suit|armour|armor)\b/.test(cmd) ||
      /\b(suit|armour|armor)\b.*\b(assemble|back together)\b/.test(cmd))
    return finish({ kind: 'assemble-suit', clear: true, confirmLabel: 'assemble the suit' });
  // Music: play/pause/next + music/song words. "open spotify" stays an
  // app open (below); "next" alone stays next hologram.
  if (/\b(next|agla)\b.*\b(song|track|gana)\b/.test(cmd) ||
      /\b(song|track|gana)\b.*\b(next|change|badlo)\b/.test(cmd) ||
      cmd === 'next song')
    return finish({ kind: 'music-next', clear: true, confirmLabel: 'open Spotify for the next song' });
  if (/\b(play|chalao|chala|start|open|baja|bajao|sunao|suna|lagao|laga)\b.*\b(music|song|gana|gaana|playlist)\b/.test(cmd) ||
      /\b(kuch|koi)\b.*\b(music|song|gana|gaana)\b/.test(cmd) ||
      /\b(play|chalao)\b.*\b(spotify)\b/.test(cmd) ||
      /\b(music|song|gana|gaana)\b.*\b(play|chalao|chala|open|baja|sunao|lagao)\b/.test(cmd) ||
      cmd === 'play music' || cmd === 'play')
    return finish({ kind: 'music-play', clear: true, confirmLabel: 'play your music' });
  if (/\b(pause|stop|roko|band|close)\b.*\b(music|song|gana|gaana|playlist)\b/.test(cmd) ||
      /\b(music|song|gana|gaana)\b.*\b(pause|stop|band|close)\b/.test(cmd) ||
      cmd === 'pause music' || cmd === 'pause')
    return finish({ kind: 'music-pause', clear: true, confirmLabel: 'pause the music' });
  if (/\b(show|bring)\b.*\b(music|player)\b/.test(cmd) || cmd === 'music')
    return finish({ kind: 'music-show', clear: true, confirmLabel: 'show the music player' });
  if (/\b(hide|dismiss)\b.*\b(music|player)\b/.test(cmd))
    return finish({ kind: 'music-hide', clear: true });
  // --- useful utilities: timer / reminder, notes, live status ---
  if (/\b(cancel|stop|band|clear|dismiss|hide)\b.*\b(timer|reminder)\b/.test(cmd) ||
      /\b(timer|reminder)\b.*\b(cancel|stop|band|off)\b/.test(cmd))
    return finish({ kind: 'timer-cancel', clear: true });
  if (/\b(pause|resume|continue|roko|chalu)\b.*\b(timer|reminder)\b/.test(cmd) ||
      /\b(timer|reminder)\b.*\b(pause|resume)\b/.test(cmd))
    return finish({ kind: 'timer-pause', clear: true });
  const remind = cmd.match(/\bremind me\b(?:\s+in\s+.+?)?(?:\s+to\s+(.+))?$/);
  if (/\b(timer|reminder|remind me)\b/.test(cmd) || /\byaad\b.*\b(dilana|dila|rakhna)\b/.test(cmd) || /\bbaad\b.*\byaad\b/.test(cmd)) {
    const seconds = parseDuration(cmd);
    if (seconds)
      return finish({ kind: 'timer-set', clear: true, seconds,
        label: (remind?.[1] || '').trim() || null,
        confirmLabel: 'set that timer' });
    if (/\b(set|start|lagao|laga)\b.*\b(timer|reminder)\b/.test(cmd) ||
        /\bremind me\b/.test(cmd) || /\byaad\b/.test(cmd))
      return finish({ kind: 'timer-ask', clear: true });
  }
  const noteMatch = String(raw || '').match(
    /\b(?:note this|note down|make a note|take a note|yaad rakho|note kar lo|note karo|likh lo|likh do|yaad kar lo)[:\s]+(.+)$/i);
  if (noteMatch && noteMatch[1].trim())
    return finish({ kind: 'note-add', clear: true,
      text: noteMatch[1].trim(), confirmLabel: 'save that note' });
  if (/\b(clear|delete|remove|erase)\b.*\b(all\s+)?notes?\b/.test(cmd))
    return finish({ kind: 'notes-clear', clear: true,
      confirmLabel: 'clear all your notes' });
  if (/\b(show|open|read|dikhao)\b.*\bnotes?\b/.test(cmd) || cmd === 'notes')
    return finish({ kind: 'notes-show', clear: true });
  if (/\b(hide|close|dismiss)\b.*\bnotes?\b/.test(cmd))
    return finish({ kind: 'notes-hide', clear: true });
  if (/\b(hide|close|dismiss)\b.*\b(status|health)\b/.test(cmd))
    return finish({ kind: 'status-hide', clear: true });
  if (/\b(show|check|what|how|dikhao|batao|bata)\b.*\b(status|health)\b/.test(cmd) ||
      /\b(status|health)\b.*\b(check|batao|bata|dikhao)\b/.test(cmd) ||
      /\b(soulsync|quorum|system|apps?)\b.*\b(status|online|up|down|health)\b/.test(cmd) ||
      cmd === 'status')
    return finish({ kind: 'status-show', clear: true,
      confirmLabel: 'check SoulSync and Quorum status' });
  if (/^(back|close|shrink|normal|show cards|exit|band karo|go back)$/.test(cmd) ||
      /\b(show|bring back) (the )?cards\b/.test(cmd) ||
      /\b(normal mode|show everything)\b/.test(cmd))
    return finish({ kind: 'back', clear: true });
  if (/\b(close|hide|dismiss|remove)\b.*\b(weather)\b/.test(cmd) ||
      /\bweather\b.*\b(close|band)\b/.test(cmd))
    return finish({ kind: 'close-weather', clear: true });
  if (/\b(expand|zoom in|make it big|bada karo|bada kar|enlarge|phaila|faila)\b/.test(cmd) &&
      !appHits.length)
    return finish({ kind: 'expand', clear: true, confirmLabel: 'expand the hologram' });
  if (/\b(shrink|zoom out|chota karo|chota kar|chhota karo|normal karo|normal kar)\b/.test(cmd))
    return finish({ kind: 'back', clear: true });
  if (/^(close|dismiss|band karo|band kar|hatao|hata do)$/.test(cmd) ||
      /\b(ye|yeh|isko|ise|is ko)\b.*\b(band|hatao|hata|close)\b/.test(cmd) ||
      /\b(band|hatao|hata)\b.*\b(ye|yeh|isko|ise)\b/.test(cmd))
    return finish({ kind: 'close', clear: true });
  if (/^(open|launch) (the )?app$/.test(cmd) || cmd === 'open it')
    return finish({ kind: 'open-expanded', clear: true });

  // --- weather: only a clear weather request, never the bare word ---
  if (/\b(show|tell|what|how|check|dikhao|batao|bata)\b[^.]*\b(weather|mausam)\b/.test(cmd) ||
      /\b(weather|mausam)\b.*\b(kaisa|kaisi|hai|today|now|batao|bata|tell|dikhao)\b/.test(cmd) ||
      cmd === 'weather' || cmd === 'mausam')
    return finish({ kind: 'weather', clear: true, confirmLabel: 'show the weather' });

  // --- human: ONLY an explicit switch/show request (sir's rule) ---
  const human = modelHits.find(h => h.id === 'human');
  if (human) {
    if (/\b(switch to|show|bring|change to|human mode|human avatar|human form|dikhao|dikha|ban jao|aa jao|aao|dekhna)\b/.test(cmd))
      return finish({ kind: 'model', target: human.i, clear: true,
                      confirmLabel: 'switch to the human avatar' });
    // "human" merely mentioned → not a command. Fall through to converse.
    modelHits.splice(modelHits.indexOf(human), 1);
  }

  // --- apps: open/show verb + app, app + open, or exact app name alone ---
  if (appHits.length === 1) {
    const hit = appHits[0];
    const exact = cmd === hit.alias;
    const verbForm = (openVerb || showVerb || desire || questionAbout) ||
      new RegExp(`\\b${hit.alias}\\b.*\\b(open|kholo|chalao|dikhao|dekhna)\\b`).test(cmd);
    if (exact || verbForm)
      return finish({ kind: 'open-app', target: hit.i, clear: true,
                      confirmLabel: `open ${hit.name}` });
    // Mentioned without an action verb ("mail mein kya hai") → ask, don't act.
    if (words.length <= 5)
      return { kind: 'ambiguous', clear: false,
               pending: { kind: 'open-app', target: hit.i, clear: true },
               confirmLabel: `open ${hit.name}` };
  }
  if (appHits.length > 1 && (openVerb || showVerb))
    return { kind: 'ambiguous', clear: false, confirmLabel: null,
             pending: null, multi: appHits.map(h => h.name) };

  // --- models: switch/show verb + model, or exact model name alone ---
  if (modelHits.length === 1) {
    const hit = modelHits[0];
    if (cmd === hit.alias || showVerb || openVerb || desire || questionAbout)
      return finish({ kind: 'model', target: hit.i, clear: true,
                      confirmLabel: `show the ${hit.name.toLowerCase()}` });
    if (words.length <= 5)
      return { kind: 'ambiguous', clear: false,
               pending: { kind: 'model', target: hit.i, clear: true },
               confirmLabel: `show the ${hit.name.toLowerCase()}` };
  }

  // --- simple exact commands ---
  if (/^(next|agla|agla wala|aage wala|swipe right)$/.test(cmd) || /\b(agla|next)\b.*\b(dikhao|dikha|show|wala)\b/.test(cmd)) return { kind: 'next', clear: true };
  if (/^(previous|pichla|pichla wala|peeche wala|swipe left)$/.test(cmd) || /\b(pichla|previous|peeche)\b.*\b(dikhao|dikha|show|wala)\b/.test(cmd)) return { kind: 'previous', clear: true };
  if (/^(explode|assemble)$/.test(cmd)) return { kind: 'explode', clear: true };
  if (/^(full ?screen)$/.test(cmd) || /\b(full ?screen)\b.*\b(karo|kar|do)\b/.test(cmd)) return { kind: 'fullscreen', clear: true };
  if (/^(reset|reset view)$/.test(cmd) || /\b(reset|theek karo|seedha karo)\b.*\b(view|screen|hologram)?\b/.test(cmd) && /\b(reset|view)\b/.test(cmd)) return { kind: 'reset', clear: true };
  if (/\b(what|tell|kitna|kitne|batao|bata)\b.*\b(time|baja|baje|samay)\b/.test(cmd) || /\b(time|samay)\b.*\b(kya|batao|bata)\b/.test(cmd) || cmd === 'time')
    return { kind: 'time', clear: true };
  if (/\b(what|tell|aaj|batao|bata)\b.*\b(date|day|tarikh|tareekh)\b/.test(cmd) || cmd === 'date')
    return { kind: 'date', clear: true };
  if (/^(stop listening|voice off)$/.test(cmd)) return { kind: 'stop-listening', clear: true };
  if (/^(hello|hi|hey|wake up|namaste)$/.test(cmd)) return { kind: 'greet', clear: true };
  if (/^(help|show help|gesture guide)$/.test(cmd) || /\b(help|guide)\b.*\b(dikhao|show|batao)\b/.test(cmd)) return { kind: 'help', clear: true };

  // --- conversation vs background noise (strict gating, sir 2026-12-24) ---
  // Short unknown fragments are noise — never act, never reply.
  if (words.length < 3 && !addressed) return { kind: 'ignore', clear: false };
  // Poorly heard free speech is background until proven otherwise.
  if (lowConf && !addressed) return { kind: 'ignore', clear: false };
  // Only speech ADDRESSED to Jarvis starts a conversation. Unaddressed
  // speech (room, TV, other people) is 'converse-maybe': main.js answers
  // it ONLY inside an active conversation window or clean human mode,
  // never out of nowhere — no random reactions.
  if (addressed) return { kind: 'converse', clear: true };
  // A question or request spoken to the interface IS for Jarvis —
  // sir should not need the wake word for every sentence (2026-12-24).
  // Plain statements with no question/request shape stay background.
  const directed = /\?$/.test(String(raw || '').trim()) ||
    /^(what|why|how|when|where|which|who|can you|could you|tell me|kya|kyun|kaise|kab|kahan|kaun|batao|bata|sunao|suna)\b/.test(cmd) ||
    /\b(tum|tumhe|you|your)\b/.test(cmd);
  if (directed) return { kind: 'converse', clear: true };
  return { kind: 'converse-maybe', clear: false };
}
