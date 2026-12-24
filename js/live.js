// Live globe + in-page desk: pure helpers (main.js owns DOM/fetch).
// Real data only: wheretheiss.at ISS (CORS-open, verified 2026-12-24)
// and SoulSync/Quorum health. No weather, no city markers — removed
// 2026-12-24 at sir's order; the globe stays clean. Free flight APIs
// send no usable CORS header / need a paid key, so flights are
// reported honestly as unavailable instead of faked.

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
  const B = rad * (360 / 365) * (doy - 81);
  const eot = 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B);
  let lon = -15 * (utcH - 12) - eot / 4;
  lon = ((lon + 540) % 360) - 180;
  return { lat: decl, lon };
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
