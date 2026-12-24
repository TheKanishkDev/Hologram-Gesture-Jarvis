# Hologram Gesture Jarvis — Standalone

Top-level static web version of sir's Hologram Gesture Jarvis.
Hand gestures run in the browser (camera only — the page never asks
for microphone permission). There is no voice agent in this version
(removed 2026-12-24 at sir's order): hands and mouse do everything,
and a slim announcement line shows what just happened.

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
- Fist-then-open-hand opens the PROPER app directly in
  ANOTHER tab via window.open (Jarvis page stays open) with a smooth
  transition flash (non-blocking — the tab opens immediately, no
  animation delay). Gesture opens
  rely on popups being allowed for this site once (hinted on the
  INITIALIZE screen); reopening an app focuses its tab while
  reachable. If Chrome blocks, the announcement line says so, shows one-time
  allow-popups guidance and pulses the card OPEN button (real click).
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
  view), Quorum Cluster, Turbine Engine — every model switchable by dock tab or by middle-to-side swipe
- Weather: pinch-hold WEATHER — a glass weather card sweeps in
  with live Open-Meteo data (browser location if granted, else New
  Delhi clearly labelled); swipe or Esc dismisses it
- Expand / shrink gesture: bring BOTH hands and move them apart to
  expand big in one apart pass; move them together to shrink back in one pass. No fist
  or finger pose needed. The size reached STAYS when hands stop or
  leave — both hands apart again expands further from there
  (cumulative), together shrinks from there. Past the threshold the HUD
  sweeps away (clean screen) and app cards move INSIDE the hologram
  (3x3 orbit), pinch opens the proper app directly. Shrinking below the
  threshold, middle-to-side swipe, or Esc exits
- MediaPipe Hands gestures: fingertip cursor, pinch focus/click, pinch
  the hologram itself to grab it (particles open while held, pinch-drag
  rotates with scale frozen — pinch never zooms), two-hand expand/shrink (apart grows, together shrinks, size held between passes), pinch-hold button confirm (no dwell-click),
  fist-freeze→open-hand proper app launch, middle-to-side swipe in any
  hand shape (open/half/fist/pointing/back-of-hand) to switch holograms
  (all five): a swipe counts ONLY when the hand starts near the middle
  of the screen and moves middle → right (next) or middle → left
  (previous) — the return stroke back to the middle never counts, a
  movement starting from a side never counts, and after a swipe the
  hand must re-enter the middle and settle briefly (~120ms) before the
  next swipe arms (center zone x 0.36–0.64, side thresholds x ≤ 0.33 /
  x ≥ 0.67 in mirrored screen coords, raw palm-centroid velocity+travel
  guards calibrated to a deliberate human stroke; the chip shows
  SWIPE READY when armed). Card/weather open → swipe closes that
  instead; slow pointing never triggers, pinch-carry and two-hand
  expand block it while they own tracking
- Mouse/keyboard fallback, adaptive quality for smooth 60fps feel
- Camera video never leaves the device
- Suit-Up mode (2026-12-24): click SUIT UP or
  pinch-hold the SUIT UP button — Iron Man armour flies in from the
  screen edges and assembles piece by piece onto a wireframe
  silhouette (legs → pelvis → torso → arms → neck → helmet → reactor),
  reactor ignites, eyes light, HUD rings sweep in (~4.4s). EXPLODE
  separates all parts; pinch-hold again to lock them back. Sequence math in
  `js/suit-up.js` (pure, unit-tested)
- Music control (2026-12-24): MUSIC button / pinch-hold the
  card's PLAY/PAUSE controls sir's Spotify
  playlist "Aujla Song" in a floating card via the official Spotify
  Embed IFrame API (free, no key); real now-playing state + progress
  from `playback_update`. Honest limits: the Embed API has NO
  next-track method and reports no track title, so NEXT opens
  Spotify in its own tab and the card shows state/progress only;
  logged-out embeds play 30-second previews, full songs need sir
  logged into Spotify in that Chrome; autoplay may be refused
  by Spotify, in which case the announcement line says so and pulses PLAY for one
  pinch/click instead of pretending

- Live globe + desk (2026-12-24): LIVE button / pinch-hold opens the
  Earth Globe with real city markers at true coordinates, live
  Open-Meteo weather for 8 cities, the real ISS position
  (wheretheiss.at, CORS-open), a true day/night terminator, and
  SoulSync/Quorum health — refreshed every 15s while open. No free
  flight feed allows browser access (OpenSky/adsb.lol/airplanes.live
  verified CORS-blocked or key-gated), so flights are stated
  honestly instead of faked. DESK opens a hand keyboard to search
  Google / YouTube / Maps (app-open transition, own tab). Pinch-drag
  a window header to move it; pinch-drag inside a panel to scroll.
  Interactive: point at a city marker and the globe STOPS (city
  cannot revolve away); ONLY that city's weather + live local-time
  card shows, swapping as you point city to city, and it stays big
  on globe maximize and when apps are minimized (only globe).
  Hold fingertip there (dwell), pinch (huge pick radius +
  grace), or hold on its big panel row —
  the planet rotates that city to face you, the revolve holds, and a
  detail panel shows real temp/condition/feels-like/local time/
  humidity/wind with Open-in-Maps + full-weather buttons. Pinch the
  ISS marker/row to follow the station live (refocuses every refresh).
  RELEASE GLOBE resumes the revolve. Mouse click on a marker works too.
- Fist pull minimize/restore (2026-12-24, forgiving rewrite same
  day): fist-like hand (forming counts) pulled DOWN ~12% of frame
  collapses the whole UI to a minimal pill (hologram keeps turning);
  when collapsed, pulled UP restores. Direction is travel from the
  highest/lowest point seen, not start half (late fist confirmation
  past midline was arming the wrong direction). Big MINIMIZING %
  progress bar. Tolerates flicker/dropped frames mid-pull. A fist
  held still still freezes/arms app-open — travel is required.
  The fist that pulled (minimize or restore) can never arm/trigger
  fist→open app launch: suppression latches until a confirmed open
  hand (that opening frame included), so restoring and naturally
  opening the hand never opens a random app. A fresh fist after
  that open hand arms exactly as before; no fist arms while collapsed.

Built for Kanishka Gupta.
