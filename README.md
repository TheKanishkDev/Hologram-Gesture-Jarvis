# Hologram Gesture Jarvis — Standalone

Top-level static web version of sir's Hologram Gesture Jarvis, built so
Chrome can grant camera + microphone directly to the page (the Muse Space
runs in an iframe without camera/microphone delegation, so permissions fail
there with `NotAllowedError`).

## Run / deploy

No build step, no backend, no dependencies to install. Deploy this folder
as-is on any static host (Vercel / GitHub Pages). `vercel.json` already sets
`Permissions-Policy: camera=(self), microphone=(self)`.

Local test: `python3 -m http.server 8000` then open
`http://localhost:8000` in Chrome (localhost is a secure context, so
camera/mic work). Opening via `file://` will NOT get camera/mic.

## Features

- Clean cinematic Stark HUD, clock/date, SYSTEMS panel
- Stable tracking: One Euro adaptive smoothing + deadzone (calm cursor,
  fast when the hand moves fast), gesture hysteresis with hold times
  (PINCH/FIST/OPEN never flicker), sticky card focus with dwell bar,
  cursor trail, always-visible GESTURE GUIDE panel, live status chip
  saying the detected gesture and what happens next
- Voice/fist "open mail/Chrome/..." opens the PROPER app directly in
  ANOTHER tab via window.open (Jarvis page stays open) with a smooth
  cinematic transition — no primed app window. Gesture/voice opens
  rely on popups being allowed for this site once (hinted on the
  INITIALIZE screen); reopening an app focuses its tab while
  reachable. If Chrome blocks, Jarvis says so, shows one-time
  allow-popups guidance and pulses the card OPEN button (real click).
  ASR aliases included (mails/mirror, crome, you tube, soul sink, forum)
- Pinch-grab-carry cards (Hand-Space pattern from viral Jarvis builds):
  pinch a floating card, carry it through the air, release to drop,
  throw it and it flies with inertia and bounces; quick pinch expands.
  Pinch is hand-size-normalized with wide hysteresis so it works at any
  distance from the camera; finger state is joint-angle based
- NEXUS-style floating app cards around the hologram: Chrome, Mail,
  YouTube, WhatsApp, SoulSync, Quorum, GitHub, LinkedIn, Spotify.
  Hover/pinch/dwell focuses a card; fist freezes cursor/focus, opening the hand opens the proper app directly
  proper app opens in its own tab (Jarvis stays open)
- Holograms: Arc Reactor, Earth Globe, Iron Suit (exploded view),
  Quorum Cluster, Turbine Engine, Human Avatar (particle human that
  breathes and pulses while Jarvis speaks) — every model switchable by
  voice ("show the globe", "iron suit", "quorum cluster", "turbine",
  "arc reactor", "Jarvis, switch to human"). Switching to human enters
  Human Conversation Mode: cards/panels/tabs sweep away, screen goes
  clean with only the avatar (larger, facing you), listening line and a
  small hint; say "show cards" / "back", switch model, "open mail", or
  press Esc to bring the full HUD back
- Human formation: on "switch to human" everything sweeps away and the
  avatar FORMS from scattered swirling particles converging into the
  human silhouette (~1.8s), then settles stable; leaving human dissolves
  back into particles. Particle mouth visibly opens/closes in sync while
  Jarvis speaks; idle is a calm closed line
- Weather from his hand: say "show me the weather" (clean or normal
  mode) — the avatar raises its arm and a glass weather card sweeps in
  from his hand with live Open-Meteo data (browser location if granted,
  else New Delhi clearly labelled), spoken summary; "close weather",
  swipe or Esc dismisses it back toward the hand
- General conversation: anything that is not a command gets a real
  Jarvis reply (free Pollinations text API, no key, 7s timeout; rich
  local fallback brain if unavailable) — greetings, jokes, motivation,
  SoulSync/Quorum/Google, follow-ups; commands always take priority.
  Replies are short, spoken in the closest calm British male voice,
  address sir, and show in the transcript while the mouth moves
- Expand / shrink gesture: bring BOTH hands and move them apart to
  expand big in one apart pass; move them together to shrink back in one pass. No fist
  or finger pose needed. The size reached STAYS when hands stop or
  leave — both hands apart again expands further from there
  (cumulative), together shrinks from there. Past the threshold the HUD
  sweeps away (clean screen) and app cards move INSIDE the hologram
  (3x3 orbit), pinch opens the proper app directly. Shrinking below the
  threshold, voice "shrink/back", any-shape swipe, or Esc exits
- MediaPipe Hands gestures: fingertip cursor, pinch focus/click, pinch
  the hologram itself to grab it (particles open while held, pinch-drag
  rotates, release settles), two-hand expand/shrink (apart grows, together shrinks, size held between passes), pinch-hold button confirm (no dwell-click),
  fist-freeze→open-hand proper app launch, any-shape swipe (open/half/fist/
  pointing/back-of-hand — raw palm-centroid velocity+travel, return-stroke
  guard) left/right in the air to switch holograms (all six; card/weather
  open → swipe closes that instead; slow pointing never triggers, pinch and
  two-hand expand block it while they own tracking), visible gesture chip
- Voice commands (webkitSpeechRecognition, continuous + auto-restart,
  LISTENING chip, live transcript): "open mail/Chrome/YouTube…",
  "close", "open app", model switching, "show me the weather",
  "show cards", time/date, explode, fullscreen
- Mouse/keyboard fallback, adaptive quality for smooth 60fps feel
- Camera video never leaves the device
- Suit-Up mode (2026-12-24): say "Jarvis, suit up", click SUIT UP, or
  pinch-hold the SUIT UP button — Iron Man armour flies in from the
  screen edges and assembles piece by piece onto a wireframe
  silhouette (legs → pelvis → torso → arms → neck → helmet → reactor),
  reactor ignites, eyes light, HUD rings sweep in, Jarvis says once
  "Suit assembled, sir." (~4.4s). "Explode suit" separates all parts,
  "assemble" / "assemble suit" locks them back. Sequence math in
  `js/suit-up.js` (pure, unit-tested)
- Music control (2026-12-24): "play music" / "pause music" (or MUSIC
  button, pinch-hold the card's PLAY/PAUSE) controls sir's Spotify
  playlist "Aujla Song" in a floating card via the official Spotify
  Embed IFrame API (free, no key); real now-playing state + progress
  from `playback_update`. Honest limits: the Embed API has NO
  next-track method and reports no track title, so "next song" opens
  Spotify in its own tab and the card shows state/progress only;
  logged-out embeds play 30-second previews, full songs need sir
  logged into Spotify in that Chrome; voice autoplay may be refused
  by Spotify, in which case Jarvis says so and pulses PLAY for one
  pinch/click instead of pretending

Built for Kanishka Gupta.


## Intention fixes (2026-12-23 night)
- Opens on arc-reactor HUD + cards; human avatar NEVER auto-appears —
  only "switch to human" or the HUMAN tab.
- Pointing (index up, rest folded) is never a fist; fist needs the index
  folded too. Cursor tracks the fingertip while pointing.
- ONE tracking at a time: pinch-carry / pinch-model / fist / expand each
  lock out every other gesture until released.
- Voice: listen → analyze → act. Only complete utterances, intent must be
  clear, ambiguous hearing asks sir yes/no first. Natural pace (rate 1.09,
  pitch 1.0), most human voice preferred, short crisp replies.
- Expand gesture simplified (2026-12-23 late): no fist arming, no finger
  pose — both hands apart expands, together shrinks, cumulative across
  passes, size held on hand removal. No two-hand pinch zoom.

## Reddish-golden theme + utilities + hand-only control (2026-12-24)

- Ember red / molten gold glowing theme across HUD, cards, guide,
  models, aurora + rising embers background (transform/opacity only,
  adaptive quality untouched).
- Voice timer/reminder ("set timer 5 minutes", "remind me in 10
  minutes to stretch") with countdown ring and spoken alarm; voice
  notes ("note this …") saved in localStorage; live SoulSync +
  Quorum health status card (real fetch, honest up/down/latency,
  30s refresh while open).
- Voice brain: strict wake/intent gating (unaddressed room speech
  never triggers a reply; follow-ups work inside a 45s conversation
  window), "sir" at most once per reply and not in consecutive
  replies, repeated-phrase dedupe, conversation memory, calm witty
  British-butler persona with Hinglish understanding.
- Everything by hand: big dock targets (PREV/NEXT, WEATHER, HUMAN,
  BACK, SUIT UP, MUSIC, EXPLODE, TIMER with 1/5/10/25m chips, NOTES
  with a pinch hand-keyboard, STATUS) — point + pinch-hold, no
  mouse or voice required.


## Clean cinematic UI + free-form voice (2026-12-24)
One slim dock (hologram tabs + suit/music/timer/notes/status/weather/
human + ⋯ menu for gestures/voice/explode/back/reset/fullscreen/guide/
info/help). Systems, model info and gesture guide are on-demand only.
Small orbit cards, hero hologram centre stage, ember-gold glow.
Voice is free-form: speak naturally in English/Hinglish ("mail khol do",
"gaana baja do", "mausam batao", "suit pehna do") — local semantic
matching acts instantly, AI intent extraction (free Pollinations,
allow-list validated) handles the rest, transcript + understood-intent
chip show what Jarvis heard and is doing. Recognition uses alternative
scoring and interim-settle so Hinglish sentences Chrome never finalizes
still land.
