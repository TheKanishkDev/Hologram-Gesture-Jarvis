// Music control — sir's Spotify playlist via the official Spotify
// Embed IFrame API (free, no key). Pure helpers here; DOM/controller
// wiring lives in main.js.
//
// Honest API limits (Spotify docs, checked 2026-12-24): the Embed
// controller supports play / pause / resume / togglePlay / seek /
// loadUri and reports playback_update {isPaused, isBuffering,
// position, duration, playingURI}. There is NO next-track method and
// no track title in the event — so "next song" opens Spotify in its
// own tab, and now-playing shows state + progress, never a fake title.
// Logged-out embeds play 30-second previews; full songs need sir
// logged into Spotify in this Chrome.

export const MUSIC_PLAYLIST = {
  name: 'Aujla Song',
  id: '025xajw293PWUwQdTdcd50',
  uri: 'spotify:playlist:025xajw293PWUwQdTdcd50',
  url: 'https://open.spotify.com/playlist/025xajw293PWUwQdTdcd50',
};

export const SPOTIFY_API_SRC = 'https://open.spotify.com/embed/iframe-api/v1';

export function formatTrackTime(ms) {
  if (!Number.isFinite(ms) || ms < 0) return '0:00';
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/* State label from a playback_update snapshot — honest, no invented
   track name (the API does not provide one). */
export function musicStateLabel(state) {
  if (!state || state.ready === false) return 'LOADING PLAYER…';
  if (state.isBuffering) return 'BUFFERING…';
  if (state.isPaused === false) return 'NOW PLAYING';
  if (state.position > 0) return 'PAUSED';
  return 'READY';
}

/* What a music voice command can actually do through the Embed API. */
export function musicCommandRoute(kind) {
  switch (kind) {
    case 'music-play': return 'embed-play';
    case 'music-pause': return 'embed-pause';
    case 'music-toggle': return 'embed-toggle';
    case 'music-show': return 'embed-show';
    case 'music-hide': return 'embed-hide';
    case 'music-next': return 'open-spotify-tab';  // no nextTrack in API
    default: return null;
  }
}
