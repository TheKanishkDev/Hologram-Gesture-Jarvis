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
- Voice "open mail/Chrome/..." expands the card full screen AND opens
  the real app in a new tab; if Chrome blocks the popup, the OPEN
  button pulses and Jarvis says to pinch it. ASR aliases included
  (mails/mirror, crome, you tube, soul sink, forum, ...)
- NEXUS-style floating app cards around the hologram: Chrome, Mail,
  YouTube, WhatsApp, SoulSync, Quorum, GitHub, LinkedIn, Spotify.
  Hover/pinch/dwell focuses a card; fist close then open hand expands it
  full screen in the HUD (real app opens in a new tab — apps cannot be
  embedded); fist again, swipe, Esc or click closes
- Holograms: Arc Reactor, Earth Globe, Iron Suit (exploded view),
  Quorum Cluster, Turbine Engine, Human Avatar (particle human that
  breathes and pulses while Jarvis speaks) — every model switchable by
  voice ("show the globe", "iron suit", "quorum cluster", "turbine",
  "arc reactor", "Jarvis, switch to human"). Switching to human enters
  Human Conversation Mode: cards/panels/tabs sweep away, screen goes
  clean with only the avatar (larger, facing you), listening line and a
  small hint; say "show cards" / "back", switch model, "open mail", or
  press Esc to bring the full HUD back
- MediaPipe Hands gestures: fingertip cursor, pinch focus/click, pinch
  the hologram itself to grab it (particles open while held, pinch-drag
  rotates, release settles), two-hand pinch zoom, dwell select,
  fist→open-hand card expand, swipe to switch, visible gesture chip
- Voice commands (webkitSpeechRecognition, continuous + auto-restart,
  LISTENING chip, live transcript): "open mail/Chrome/YouTube…",
  "close", "open app", model switching, time/date, explode, fullscreen;
  spoken replies in the closest calm British voice
- Mouse/keyboard fallback, adaptive quality for smooth 60fps feel
- Camera video never leaves the device

Built for Kanishka Gupta.
