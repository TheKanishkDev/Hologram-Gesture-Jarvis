# Hologram Gesture Jarvis — Standalone

Top-level static web version of sir's Hologram Gesture Jarvis: the
visual face. Hand gestures run in the browser (camera only — the page
never asks for microphone permission); voice, brain and Kokoro TTS run
in the local Jarvis agent on sir's PC, connected over
`ws://127.0.0.1:8765/ws?token=jarvis-local` (`js/agent-client.js`).
The hologram renders the agent's listening/thinking/speaking state and
streaming transcript instantly and executes his actions on receipt;
gesture/dock actions are reported back as intents. Hands and mouse
work fully when the agent is offline (banner + RETRY; start
`run-jarvis.ps1` on the PC). The old in-browser speech recognition,
browser TTS and in-page brain were removed 2026-12-24 — dated sections
below describing them are history.

## Run / deploy

No build step, no backend, no dependencies to install. Deploy this folder
as-is on any static host (Vercel / GitHub Pages). `vercel.json` already sets
`Permissions-Policy: camera=(self), microphone=()`.

Local test: `python3 -m http.server 8000` then open
`http://localhost:8000` in Chrome (localhost is a secure context, so
camera works). Opening via `file://` will NOT get camera.

## Features

- Clean cinematic Stark HUD, clock/date, SYSTEMS panel
- Stable tracking: One Euro adaptive smoothing + deadzone (calm cursor,
  fast when the hand moves fast), gesture hysteresis with hold times
  (PINCH/FIST/OPEN never flicker), sticky card focus with dwell bar,
  cursor trail, always-visible GESTURE GUIDE panel, live status chip
  saying the detected gesture and what happens next
- Agent/fist "open mail/Chrome/..." opens the PROPER app directly in
  ANOTHER tab via window.open (Jarvis page stays open) with a smooth
  transition flash (non-blocking — the tab opens immediately, no
  animation delay). Gesture/agent opens
  rely on popups being allowed for this site once (hinted on the
  INITIALIZE screen); reopening an app focuses its tab while
  reachable. If Chrome blocks, Jarvis says so, shows one-time
  allow-popups guidance and pulses the card OPEN button (real click).
  App/model aliases resolve agent action targets (gmail, globe, suit…)
- Pinch-grab-carry cards (Hand-Space pattern from viral Jarvis builds):
  pinch a floating card, carry it through the air, release to drop,
  throw it and it flies with inertia and bounces; quick pinch expands.
  Pinch is hand-size-normalized with wide hysteresis so it works at any
  distance from the camera; finger state is joint-angle based
- NEXUS-style floating app cards around the hologram: Chrome, Mail,
  YouTube, WhatsApp, SoulSync, Quorum, GitHub, LinkedIn, Spotify.
  Hover/pinch/dwell focuses a card; fist freezes cursor/focus, opening the hand opens the proper app directly
  proper app opens in its own tab (Jarvis stays open)
- Holograms (five): Arc Reactor, Earth Globe, Iron Suit (exploded
  view), Quorum Cluster, Turbine Engine — every model switchable by
  voice ("show the globe", "iron suit", "quorum cluster", "turbine",
  "arc reactor"), by dock tab, or by middle-to-side swipe. Voice and
  hands only
- Weather: say "show me the weather" — a glass weather card sweeps in
  with live Open-Meteo data (browser location if granted, else New
  Delhi clearly labelled), spoken summary; "close weather", swipe or
  Esc dismisses it
- General conversation happens in the local PC agent; the hologram
  shows his phase (listening/thinking/speaking) and streaming partial
  transcript and reply text (Kokoro voice on the PC)
- Expand / shrink gesture: bring BOTH hands and move them apart to
  expand big in one apart pass; move them together to shrink back in one pass. No fist
  or finger pose needed. The size reached STAYS when hands stop or
  leave — both hands apart again expands further from there
  (cumulative), together shrinks from there. Past the threshold the HUD
  sweeps away (clean screen) and app cards move INSIDE the hologram
  (3x3 orbit), pinch opens the proper app directly. Shrinking below the
  threshold, voice "shrink/back", middle-to-side swipe, or Esc exits
- MediaPipe Hands gestures: fingertip cursor, pinch focus/click, pinch
  the hologram itself to grab it (particles open while held, pinch-drag
  rotates with scale frozen — pinch never zooms), two-hand expand/shrink (apart grows, together shrinks, size held between passes), pinch-hold button confirm (no dwell-click),
  fist-freeze→open-hand proper app launch, middle-to-side swipe in any
  hand shape (open/half/fist/pointing/back-of-hand) to switch holograms
  (all five): a swipe counts ONLY when the hand starts near the middle
  of the screen and moves middle → right (next) or middle → left
  (previous) — the return stroke back to the middle never counts, a
  movement starting from a side never counts, and after a swipe the
  hand must re-enter the middle and settle briefly (~200ms) before the
  next swipe arms (center zone x 0.38–0.62, side thresholds x ≤ 0.30 /
  x ≥ 0.70 in mirrored screen coords, raw palm-centroid velocity+travel
  guards). Card/weather open → swipe closes that instead; slow pointing
  never triggers, pinch and two-hand expand block it while they own
  tracking. Visible gesture chip
- Agent actions (`open_app`, `model`, `suit_up`, `explode`,
  `assemble`, `weather`, `music`, `timer`, `note`, `status`,
  `expand`, `shrink`, `back`) execute synchronously on receipt
  (unknown actions are dropped); reconnect backoff starts at 250ms,
  no polling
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
- Opens on arc-reactor HUD + cards.
- Pointing (index up, rest folded) is never a fist; fist needs the index
  folded too. Cursor tracks the fingertip while pointing.
- ONE tracking at a time: pinch-carry / pinch-model / fist / expand each
  lock out every other gesture until released.
- Voice: listen → analyze → act. Only complete utterances, intent must be
  clear, ambiguous hearing asks sir yes/no first. Natural pace (rate 1.09,
  pitch 1.0), most natural voice preferred, short crisp replies.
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
- Everything by hand: big dock targets (PREV/NEXT, WEATHER, BACK,
  SUIT UP, MUSIC, EXPLODE, TIMER with 1/5/10/25m chips, NOTES
  with a pinch hand-keyboard, STATUS) — point + pinch-hold, no
  mouse or voice required.


## Clean cinematic UI + free-form voice (2026-12-24)
One slim dock (hologram tabs + suit/music/timer/notes/status/weather
+ ⋯ menu for gestures/voice/explode/back/reset/fullscreen/guide/
info/help). Systems, model info and gesture guide are on-demand only.
Small orbit cards, hero hologram centre stage, ember-gold glow.
Voice is free-form: speak naturally in English/Hinglish ("mail khol do",
"gaana baja do", "mausam batao", "suit pehna do") — local semantic
matching acts instantly, AI intent extraction (free Pollinations,
allow-list validated) handles the rest, transcript + understood-intent
chip show what Jarvis heard and is doing. Recognition uses alternative
scoring and interim-settle so Hinglish sentences Chrome never finalizes
still land.
