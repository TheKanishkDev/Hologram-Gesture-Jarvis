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

- Clean cinematic Stark HUD, clock/date, SYSTEMS panel, launcher ring
- Holograms: Arc Reactor, Earth Globe, Iron Suit (exploded view),
  Quorum Cluster, Turbine Engine
- MediaPipe Hands gestures: fingertip cursor, pinch click, pinch-drag
  rotate, dwell select, fist compress, two-hand zoom, swipe to switch
- Voice commands (webkitSpeechRecognition, continuous + auto-restart,
  LISTENING chip, live transcript) and spoken replies
- Mouse/keyboard fallback, adaptive quality for smooth 60fps feel
- Camera video never leaves the device

Built for Kanishka Gupta.
