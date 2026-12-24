// Live globe + in-page desk: pure helpers (main.js owns DOM/fetch).
// Real data only: Open-Meteo weather, wheretheiss.at ISS (CORS-open,
// verified 2026-12-24), SoulSync/Quorum health. Free flight APIs
// (OpenSky, adsb.lol, airplanes.live) send no usable CORS header /
// need a paid key — verified 2026-12-24 — so flights are reported
// honestly as unavailable instead of faked.

export const CITIES = [
  { name: 'New Delhi', lat: 28.6139, lon: 77.2090 },
  { name: 'Mumbai', lat: 19.0760, lon: 72.8777 },
  { name: 'Bengaluru', lat: 12.9716, lon: 77.5946 },
  { name: 'Dubai', lat: 25.2048, lon: 55.2708 },
  { name: 'London', lat: 51.5074, lon: -0.1278 },
  { name: 'New York', lat: 40.7128, lon: -74.0060 },
  { name: 'Tokyo', lat: 35.6762, lon: 139.6503 },
  { name: 'Sydney', lat: -33.8688, lon: 151.2093 },
];

export const ISS_URL = 'https://api.wheretheiss.at/v1/satellites/25544';
export const FLIGHTS_NOTE =
  'No free flight feed allows browser access (CORS) — not faked, sir.';

/* lat/lon -> point on sphere radius R.
   lon 0 faces +z (camera), east is +x, north is +y. */
export function latLonToVec3(lat, lon, R = 1) {
  const la = lat * Math.PI / 180, lo = lon * Math.PI / 180;
  return {
    x: R * Math.cos(la) * Math.sin(lo),
    y: R * Math.sin(la),
    z: R * Math.cos(la) * Math.cos(lo),
  };
}

/* Subsolar point (where the sun is overhead) for the day/night
   terminator. Standard low-precision solar position, good to ~1°. */
export function subsolarPoint(date = new Date()) {
  const rad = Math.PI / 180;
  const start = Date.UTC(date.getUTCFullYear(), 0, 0);
  const doy = (date.getTime() - start) / 86400000;
  const decl = -23.44 * Math.cos(rad * (360 / 365) * (doy + 10));
  const utcH = date.getUTCHours() + date.getUTCMinutes() / 60 +
               date.getUTCSeconds() / 3600;
  // equation of time (minutes), Spencer approximation
  const B = rad * (360 / 365) * (doy - 81);
  const eot = 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B);
  let lon = -15 * (utcH - 12) - eot / 4;
  lon = ((lon + 540) % 360) - 180;
  return { lat: decl, lon };
}

export function isDaylight(lat, lon, sun) {
  const a = latLonToVec3(lat, lon), b = latLonToVec3(sun.lat, sun.lon);
  return a.x * b.x + a.y * b.y + a.z * b.z > 0;
}

export function weatherCitiesUrl(cities = CITIES) {
  const lat = cities.map(c => c.lat).join(',');
  const lon = cities.map(c => c.lon).join(',');
  return `https://api.open-meteo.com/v1/forecast?latitude=${lat}` +
    `&longitude=${lon}&current=temperature_2m,apparent_temperature,` +
    `weather_code,is_day,relative_humidity_2m,wind_speed_10m&timezone=auto`;
}

/* Open-Meteo returns an array for multi-location, object for single. */
export function parseCityWeather(json, cities = CITIES) {
  const rows = Array.isArray(json) ? json : [json];
  return cities.map((c, i) => {
    const cur = rows[i]?.current;
    return cur ? { ...c, temp: Math.round(cur.temperature_2m),
      feels: Math.round(cur.apparent_temperature ?? cur.temperature_2m),
      code: cur.weather_code, isDay: cur.is_day !== 0,
      humidity: Math.round(cur.relative_humidity_2m),
      wind: Math.round(cur.wind_speed_10m),
      localTime: (cur.time || '').slice(11, 16),
      timezone: rows[i]?.timezone || '' }
      : { ...c, temp: null, code: null };
  });
}

export function parseISS(json) {
  if (!json || !isFinite(json.latitude) || !isFinite(json.longitude))
    return null;
  return { lat: json.latitude, lon: json.longitude,
    altKm: Math.round(json.altitude || 0),
    velKmh: Math.round(json.velocity || 0),
    visibility: json.visibility || '',
    sun: isFinite(json.solar_lat)
      ? { lat: json.solar_lat,
          lon: ((json.solar_lon + 540) % 360) - 180 } : null };
}

export const fmtLatLon = (lat, lon) =>
  `${Math.abs(lat).toFixed(1)}°${lat >= 0 ? 'N' : 'S'} ` +
  `${Math.abs(lon).toFixed(1)}°${lon >= 0 ? 'E' : 'W'}`;

/* Desk search targets — opened with the app-open transition. */
export function searchUrl(kind, query) {
  const q = encodeURIComponent(String(query || '').trim());
  if (!q) return null;
  if (kind === 'youtube')
    return `https://www.youtube.com/results?search_query=${q}`;
  if (kind === 'maps')
    return `https://www.google.com/maps/search/${q}`;
  return `https://www.google.com/search?q=${q}`;
}

export const KEYBOARD_ROWS = ['1234567890', 'QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];

/* Apply a typed key to the desk query. */
export function typeKey(query, key) {
  if (key === 'BACK') return query.slice(0, -1);
  if (key === 'SPACE') return (query + ' ').slice(0, 120);
  if (key === 'CLEAR') return '';
  return (query + key).slice(0, 120);
}

/* Pinch-drag scroll: hand moving up scrolls content down (grab the
   page and pull). Returns new scrollTop, clamped. */
export function dragScroll(startScroll, startY, nowY, maxScroll) {
  return Math.max(0, Math.min(maxScroll, startScroll + (startY - nowY)));
}

/* WMO weather code -> plain English condition. */
export function conditionLabel(code) {
  if (code == null) return 'Unknown';
  if (code === 0) return 'Clear sky';
  if (code <= 2) return 'Partly cloudy';
  if (code === 3) return 'Overcast';
  if (code === 45 || code === 48) return 'Fog';
  if (code >= 51 && code <= 57) return 'Drizzle';
  if (code >= 61 && code <= 67) return 'Rain';
  if (code >= 71 && code <= 77) return 'Snow';
  if (code >= 80 && code <= 82) return 'Rain showers';
  if (code >= 95) return 'Thunderstorm';
  return 'Mixed';
}

/* Nearest front-facing marker within radius px of (x,y), else null.
   markers: [{name, sx, sy, front}] in screen pixels. Radius is HUGE
   by default (sir, 2026-12-24: globe spins, pinch kept missing the
   city) — nearest city wins, precision is not required. Returned
   marker carries `dist` so callers can slow the globe as the finger
   approaches and show dwell progress. */
export const MARKER_PICK_RADIUS = 190;
export const MARKER_SLOW_RADIUS = 380;
export function pickMarker(markers, x, y, radius = MARKER_PICK_RADIUS,
                           preferName = null) {
  let best = null, bestD = radius, preferred = null;
  for (const m of markers) {
    if (!m.front) continue;
    const d = Math.hypot(m.sx - x, m.sy - y);
    if (d < bestD) { bestD = d; best = { ...m, dist: d }; }
    if (preferName && m.name === preferName && d < radius * 1.3)
      preferred = { ...m, dist: d };
  }
  /* Sticky dwell: while sir holds on a city, a neighbour revolving
     slightly nearer must not steal/reset the dwell every frame. */
  return preferred || best;
}

/* How much to slow the globe spin for a finger `dist` px from the
   nearest city: 1 = full stop (inside pick radius, city holds still
   under the fingertip), easing to 0 at MARKER_SLOW_RADIUS. */
export function hoverSlowFactor(dist) {
  if (!isFinite(dist)) return 0;
  if (dist <= MARKER_PICK_RADIUS) return 1;
  if (dist >= MARKER_SLOW_RADIUS) return 0;
  const t = (dist - MARKER_PICK_RADIUS) /
    (MARKER_SLOW_RADIUS - MARKER_PICK_RADIUS);
  return 1 - t * t * (3 - 2 * t);   // smoothstep out
}

/* Dwell select: hold the fingertip on/near a city (no pinch needed)
   for DWELL_MS and it selects. Progress 0..1 for the chip/bar. */
export const DWELL_MS = 900;
export function dwellProgress(since, now, ms = DWELL_MS) {
  if (!since) return 0;
  return Math.max(0, Math.min(1, (now - since) / ms));
}

/* Pointed-city card (sir, 2026-12-24): pointing at a city shows ONLY
   that city's weather/time card; pointing at another city swaps it;
   hand leaving keeps the last pointed city. Globe fully stops while
   pointing anywhere within the slow radius so the city cannot revolve
   away under the fingertip. */
export function pointedStopFactor(dist, slowRadius = MARKER_SLOW_RADIUS) {
  return isFinite(dist) && dist <= slowRadius ? 1 : 0;
}
export function nextPointed(prev, hover) {
  return hover ? { kind: hover.kind, name: hover.name } : prev;
}
/* Live local clock for a city timezone (ticks every second in UI). */
export function cityLocalTime(timezone, date = new Date()) {
  if (!timezone) return '';
  try {
    return new Intl.DateTimeFormat('en-IN', { timeZone: timezone,
      hour: 'numeric', minute: '2-digit', second: '2-digit',
      hour12: true }).format(date);
  } catch { return ''; }
}
