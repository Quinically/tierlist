// integrations.js — MDBList sync, AIOMetadata enrichment, AniList scores,
// and outbound watch links. Everything here is opt-in: keys live in
// store.integrations (this machine only), nothing imports or pushes
// without an explicit click in Settings, and sync never overwrites your
// metric scores — MDBList adds titles, watched state, and its own simple
// 1–10 rating (stored separately, shown as a chip / marked rating).
// Fetchers take an injectable fetchImpl so tests never touch the network.
import { uid, deriveHideInClean } from './migrate.js';
import { setEpisodeWatched, setEpisodeRating, mergeEpisodeMeta } from './episodes.js';

export const MDBLIST_API = 'https://api.mdblist.com';
export const DEFAULT_AIO_BASE = 'https://aiometadata.elfhosted.com';
export const ANILIST_API = 'https://graphql.anilist.co';

const normKey = (s = '') => String(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const asType = (raw) => {
  const t = String(raw?.mediatype || raw?.media_type || raw?.type || '').toLowerCase();
  return (t === 'movie' || t === 'film') ? 'movie' : 'tv';
};
const numOrNull = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const rating10 = (v) => {
  const n = numOrNull(v);
  return n === null ? null : Math.round(Math.max(0, Math.min(10, n)) * 10) / 10;
};

// ---------------------------------------------------------------- MDBList

export function mdblistRequest(apiKey, path, { method = 'GET', body = null, params = {}, fetchImpl = fetch } = {}) {
  const url = new URL(MDBLIST_API + path);
  url.searchParams.set('apikey', String(apiKey || '').trim());
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
  return fetchImpl(url.toString(), {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  }).then(async (res) => {
    if (!res.ok) {
      let detail = '';
      try { detail = (await res.json())?.error || ''; } catch { /* non-JSON error body */ }
      const err = new Error(`MDBList ${res.status}${detail ? ` — ${detail}` : ''}`);
      err.status = res.status;
      throw err;
    }
    return res;
  });
}

export async function fetchMDBListAll(apiKey, path, { fetchImpl = fetch, params = {}, maxPages = 10 } = {}) {
  const merged = { movies: [], shows: [], seasons: [], episodes: [], items: [] };
  let cursor = '';
  for (let page = 0; page < maxPages; page++) {
    const res = await mdblistRequest(apiKey, path, { fetchImpl, params: { ...params, limit: 1000, ...(cursor ? { cursor } : {}) } });
    const data = await res.json().catch(() => ({}));
    if (Array.isArray(data)) merged.items.push(...data);
    else for (const k of ['movies', 'shows', 'seasons', 'episodes', 'items']) if (Array.isArray(data?.[k])) merged[k].push(...data[k]);
    const next = data?.pagination?.next_cursor;
    const hasMore = typeof res.headers?.get === 'function' ? res.headers.get('x-has-more') : null;
    if (next) cursor = next;
    else if (hasMore === 'true') cursor = String(merged.movies.length + merged.shows.length + merged.items.length);
    else break;
    if (!next && hasMore !== 'true') break;
  }
  return merged;
}

export const fetchMDBListLastActivities = (apiKey, fetchImpl = fetch) =>
  mdblistRequest(apiKey, '/sync/last_activities', { fetchImpl }).then(r => r.json());

function pickIds(raw = {}) {
  const ids = (raw.ids && typeof raw.ids === 'object') ? raw.ids : {};
  const tmdb = numOrNull(ids.tmdb ?? ids.tmdb_id ?? raw.tmdb_id ?? raw.tmdbId);
  const imdbRaw = ids.imdb ?? ids.imdb_id ?? raw.imdb_id ?? raw.imdbId;
  const imdb = typeof imdbRaw === 'string' && /^tt\d+$/i.test(imdbRaw) ? imdbRaw : '';
  const tvdb = numOrNull(ids.tvdb ?? ids.tvdb_id ?? raw.tvdb_id ?? raw.tvdbId);
  const trakt = numOrNull(ids.trakt ?? ids.trakt_id ?? raw.trakt_id ?? raw.traktId);
  const mdblist = typeof ids.mdblist === 'string' ? ids.mdblist : '';
  return { tmdbId: tmdb ? Math.trunc(tmdb) : null, imdbId: imdb, tvdbId: tvdb ? Math.trunc(tvdb) : null, traktId: trakt ? Math.trunc(trakt) : null, mdblistId: mdblist };
}

function pickTitle(raw = {}) {
  return raw.title || raw.name || raw.movie?.title || raw.show?.title || raw.episode?.name || '';
}

function baseCandidate(raw, holder) {
  const src = holder ? { ...raw, ...(holder || {}) } : raw;
  const ids = pickIds(src);
  const yearRaw = numOrNull(src.release_year ?? src.year ?? src.releaseInfo);
  return {
    ...ids,
    type: asType(src),
    title: String(pickTitle(src) || '').trim(),
    year: yearRaw ? String(Math.trunc(yearRaw)).slice(0, 4) : String(src.release_year || '').slice(0, 4),
    poster: typeof src.poster === 'string' ? src.poster : (typeof src.image === 'string' ? src.image : ''),
  };
}

export function normalizeMDBListWatchlist(resp = {}) {
  const out = [];
  for (const raw of resp.movies || []) out.push({ ...baseCandidate(raw), type: 'movie', state: 'watchlist' });
  for (const raw of resp.shows || []) out.push({ ...baseCandidate(raw), type: 'tv', state: 'watchlist' });
  for (const raw of resp.items || []) if (raw && typeof raw === 'object') out.push({ ...baseCandidate(raw), state: 'watchlist' });
  return out.filter(c => c.title);
}

export function normalizeMDBListWatched(resp = {}) {
  const titles = [];
  const episodes = [];
  for (const raw of resp.movies || []) titles.push({ ...baseCandidate(raw, raw.movie), type: 'movie', watchedAt: raw.watched_at || raw.movie?.watched_at || '', state: 'watched' });
  for (const raw of resp.shows || []) titles.push({ ...baseCandidate(raw, raw.show), type: 'tv', watchedAt: raw.watched_at || raw.show?.watched_at || '', state: 'watched' });
  for (const raw of resp.episodes || []) {
    const ep = raw.episode || raw;
    const show = ep.show || raw.show || {};
    const sids = pickIds(show);
    episodes.push({
      ...sids, showTitle: String(show.title || ep.show_title || '').trim(),
      season: numOrNull(ep.season), number: numOrNull(ep.number),
      title: String(ep.name || ep.title || '').trim(),
      still: typeof ep.still === 'string' ? ep.still : (typeof ep.poster === 'string' ? ep.poster : ''),
      watchedAt: raw.last_watched_at || raw.watched_at || ep.watched_at || '',
    });
  }
  // Shows with nested seasons/episodes (Trakt-style payloads).
  for (const raw of resp.shows || []) {
    for (const season of raw.seasons || []) for (const ep of season.episodes || []) {
      const sids = pickIds(raw.show || raw);
      episodes.push({
        ...sids, showTitle: String(raw.show?.title || raw.title || ''),
        season: numOrNull(ep.season ?? season.number), number: numOrNull(ep.number ?? ep.episode),
        title: String(ep.title || ep.name || ''), still: typeof ep.still === 'string' ? ep.still : '',
        watchedAt: ep.watched_at || raw.watched_at || '',
      });
    }
  }
  return { titles: titles.filter(c => c.title), episodes: episodes.filter(e => e.season !== null && e.number !== null) };
}

export function normalizeMDBListRatings(resp = {}) {
  const titles = [];
  const episodes = [];
  const pushTitle = (raw, holder, type) => {
    const rating = rating10(raw.rating_precise ?? raw.rating);
    if (rating === null) return;
    titles.push({ ...baseCandidate(raw, holder), type, rating, ratedAt: raw.rated_at || '', state: 'rating' });
  };
  for (const raw of resp.movies || []) pushTitle(raw, raw.movie, 'movie');
  for (const raw of resp.shows || []) {
    pushTitle(raw, raw.show, 'tv');
    for (const season of raw.seasons || []) for (const ep of season.episodes || []) {
      const r = rating10(ep.rating_precise ?? ep.rating);
      if (r === null) continue;
      episodes.push({
        ...pickIds(raw.show || raw), showTitle: String(raw.show?.title || raw.title || ''),
        season: numOrNull(ep.season ?? season.number), number: numOrNull(ep.number),
        title: String(ep.title || ep.name || ''), still: '', rating: r, ratedAt: ep.rated_at || raw.rated_at || '',
      });
    }
  }
  for (const raw of resp.episodes || []) {
    const ep = raw.episode || raw;
    const rating = rating10(raw.rating_precise ?? ep.rating_precise ?? raw.rating ?? ep.rating);
    if (rating === null) continue;
    const show = ep.show || {};
    episodes.push({
      ...pickIds(show), showTitle: String(show.title || ''),
      season: numOrNull(ep.season), number: numOrNull(ep.number),
      title: String(ep.name || ep.title || ''), still: typeof ep.still === 'string' ? ep.still : '',
      rating, ratedAt: raw.rated_at || ep.rated_at || '',
    });
  }
  return { titles: titles.filter(c => c.title), episodes: episodes.filter(e => e.season !== null && e.number !== null) };
}

export function normalizeMDBListUpNext(resp = {}) {
  const items = resp.items || resp.upnext || [];
  const out = [];
  for (const raw of items) {
    const show = raw.show || raw;
    const nx = raw.next_episode || raw.nextEpisode || null;
    const ids = pickIds(show);
    out.push({
      ...ids,
      type: 'tv',
      title: String(show.title || raw.title || '').trim(),
      year: show.year ? String(Math.trunc(+show.year)) : '',
      poster: typeof show.poster === 'string' ? show.poster : '',
      backdrop: typeof show.backdrop === 'string' ? show.backdrop : '',
      nextEpisode: nx ? {
        season: numOrNull(nx.season), number: numOrNull(nx.episode ?? nx.number),
        title: String(nx.title || nx.name || ''),
        airDate: String(nx.air_date || nx.first_air_date || nx.airDate || '').slice(0, 10),
      } : null,
    });
  }
  return out.filter(c => c.title);
}

export function matchExistingTitle(state, cand) {
  const lib = state?.library || [];
  if (cand.type && cand.tmdbId) {
    const hit = lib.find(i => i.tmdbId && +i.tmdbId === +cand.tmdbId && (i.type || 'tv') === cand.type);
    if (hit) return hit;
  }
  if (cand.imdbId) {
    const hit = lib.find(i => i.imdbId && i.imdbId === cand.imdbId);
    if (hit) return hit;
  }
  if (cand.traktId) {
    const hit = lib.find(i => i.traktId && +i.traktId === +cand.traktId);
    if (hit) return hit;
  }
  if (cand.title) {
    const t = normKey(cand.title);
    return lib.find(i => normKey(i.title) === t && (!cand.year || !i.year || String(i.year) === String(cand.year))) || null;
  }
  return null;
}

// Build an explicit, previewable plan. Pure: mutates nothing.
export function planMDBListSync(state, { watchlist = [], watched = null, ratings = null, upnext = [] } = {}) {
  const adds = new Map(); // key → candidate (+state/watchedAt/rating)
  const updates = [];
  const episodeUpdates = [];
  const ratingsByKey = new Map();
  const keyOf = (c) => c.tmdbId ? `tmdb:${c.type}:${c.tmdbId}` : c.imdbId ? `imdb:${c.imdbId}` : `title:${normKey(c.title)}:${c.year || ''}`;
  for (const r of ratings?.titles || []) ratingsByKey.set(keyOf(r), r);

  const noteCandidate = (cand, extra) => {
    const existing = matchExistingTitle(state, cand);
    const rating = ratingsByKey.get(keyOf(cand))?.rating ?? extra.rating ?? null;
    if (existing) {
      updates.push({ itemId: existing.id, ...extra, rating, candidate: cand });
      return;
    }
    const prev = adds.get(keyOf(cand));
    adds.set(keyOf(cand), { ...(prev || {}), ...cand, ...extra, rating: rating ?? prev?.rating ?? null });
  };
  for (const c of watchlist) noteCandidate(c, { state: 'watchlist', watchedAt: '' });
  for (const c of watched?.titles || []) noteCandidate(c, { state: 'watched', watchedAt: c.watchedAt || '' });
  // Ratings-only titles: attach to your existing copy (or to a queued add);
  // a rating alone never imports a brand-new title.
  for (const r of ratings?.titles || []) {
    const existing = matchExistingTitle(state, r);
    if (existing) updates.push({ itemId: existing.id, state: 'rating', rating: r.rating, candidate: r, watchedAt: '' });
  }
  for (const c of upnext) {
    const existing = matchExistingTitle(state, c);
    if (existing && c.nextEpisode?.season != null) updates.push({ itemId: existing.id, state: 'upnext', nextEpisode: c.nextEpisode, candidate: c });
  }
  const resolveShow = (ep) => adds.get(keyOf({ ...ep, type: 'tv', title: ep.showTitle })) || matchExistingTitle(state, { ...ep, type: 'tv', title: ep.showTitle });
  for (const ep of watched?.episodes || []) {
    const show = resolveShow(ep);
    if (show) episodeUpdates.push({ itemId: show.id || null, addKey: show.id ? null : keyOf({ ...ep, type: 'tv', title: ep.showTitle }), ...ep, watched: true });
  }
  for (const ep of ratings?.episodes || []) {
    const show = resolveShow(ep);
    if (show) episodeUpdates.push({ itemId: show.id || null, addKey: show.id ? null : keyOf({ ...ep, type: 'tv', title: ep.showTitle }), ...ep, rating: ep.rating });
  }
  const addList = [...adds.values()];
  return {
    adds: addList,
    updates,
    episodeUpdates,
    counts: {
      newWatchlist: addList.filter(a => a.state === 'watchlist').length,
      newWatched: addList.filter(a => a.state === 'watched').length,
      alreadyHere: new Set(updates.map(u => u.itemId)).size,
      ratingsAppreciated: 0, // filled below after dedupe
      ratingUpdates: updates.filter(u => u.rating !== null).length + addList.filter(a => a.rating !== null).length,
      episodeUpdates: episodeUpdates.length,
      upnextPointers: updates.filter(u => u.state === 'upnext').length,
    },
  };
}

function newItemFromCandidate(cand, syncedAt) {
  const watched = cand.state === 'watched';
  const item = {
    id: uid(), tmdbId: cand.tmdbId || null, traktId: cand.traktId || null, imdbId: cand.imdbId || '', tvdbId: cand.tvdbId || null,
    title: cand.title, year: cand.year || '', type: cand.type === 'movie' ? 'movie' : 'tv',
    overview: '', image: cand.poster || '', backdrop: '', altTitles: [],
    genres: [], tmdbStatus: '', addedAt: Date.now(),
    tags: [], scores: {}, weights: {}, vtags: [], watchSites: [], collections: [],
    pinned: false, pinAt: null, airingOverride: null,
    foggy: false, forgot: false, memoryEnjoyment: null,
    watchDate: '', watchStarted: '', watchFinished: watched && cand.watchedAt ? String(cand.watchedAt).slice(0, 10) : '',
    note: '', review: '', rating: '',
    status: watched ? 'completed' : 'planning', progress: '', watched,
    watchNext: false, phaseId: null, score: null,
    era: '', category: '', revolutionary: false, beyond: false,
    priority: null, tmdbStatus_: '', nextEp: null,
    screenshots: [], frameMeta: {}, frameTags: {},
    seasons: [], episodes: {}, nextEpisode: null,
    mdblistRating: cand.rating ?? null, mdblistState: watched ? 'watched' : 'watchlist', mdblistSyncedAt: syncedAt,
    externalRatings: cand.rating !== null && cand.rating !== undefined ? { mdblist: cand.rating } : {},
    trailerYoutube: '', runtimeMinutes: null, cast: [], logoUrl: '', anilist: null, tmdbVote: null,
  };
  delete item.tmdbStatus_;
  // MDBList's rating stays in mdblistRating/externalRatings only — the
  // Marked-rating field was dropped from the UI (owner call), and no sync
  // path writes item.rating anymore.
  item.hideInClean = deriveHideInClean(item);
  return item;
}

// Apply a previewed plan. Existing scores/notes are never touched; a
// marked `rating` is only filled when blank (MDBList's simple number).
export function applyMDBListPlan(state, plan, syncedAt = new Date().toISOString()) {
  const byId = new Map((state.library || []).map(i => [i.id, i]));
  const addedByKey = new Map();
  let added = 0;
  for (const cand of plan.adds || []) {
    if (matchExistingTitle(state, cand)) continue; // re-sync safety
    const item = newItemFromCandidate(cand, syncedAt);
    state.library.unshift(item);
    byId.set(item.id, item);
    addedByKey.set(`tmdb:${cand.type}:${cand.tmdbId}`, item);
    addedByKey.set(`imdb:${cand.imdbId}`, item);
    addedByKey.set(`title:${normKey(cand.title)}:${cand.year || ''}`, item);
    added++;
  }
  let updated = 0;
  for (const u of plan.updates || []) {
    const item = byId.get(u.itemId);
    if (!item) continue;
    let touched = false;
    if (!item.imdbId && u.candidate?.imdbId) { item.imdbId = u.candidate.imdbId; touched = true; }
    if (!item.tmdbId && u.candidate?.tmdbId) { item.tmdbId = u.candidate.tmdbId; touched = true; }
    if (!item.tvdbId && u.candidate?.tvdbId) { item.tvdbId = u.candidate.tvdbId; touched = true; }
    if (u.state === 'watched') {
      item.mdblistState = 'watched';
      if (!item.foggy && !item.forgot && item.status === 'planning') item.status = 'completed';
      if (u.watchedAt && !item.watchFinished) item.watchFinished = String(u.watchedAt).slice(0, 10);
      touched = true;
    } else if (u.state === 'watchlist') {
      if (!item.mdblistState) item.mdblistState = 'watchlist';
      touched = true;
    }
    if (u.state === 'upnext' && u.nextEpisode) { item.nextEpisode = u.nextEpisode; touched = true; }
    if (u.rating !== null && u.rating !== undefined) {
      item.mdblistRating = u.rating;
      item.externalRatings = { ...(item.externalRatings || {}), mdblist: u.rating };
      // (item.rating intentionally untouched — field dropped; MDBList's
      // number lives in mdblistRating + the platform chip only.)
      touched = true;
    }
    item.mdblistSyncedAt = syncedAt;
    if (touched) updated++;
  }
  let episodesApplied = 0;
  for (const eu of plan.episodeUpdates || []) {
    let item = eu.itemId ? byId.get(eu.itemId) : null;
    if (!item && eu.addKey) item = addedByKey.get(eu.addKey) || null;
    if (!item) continue;
    if (eu.title || eu.still) mergeEpisodeMeta(item, [{ season: eu.season, number: eu.number, title: eu.title || '', still: eu.still || '' }]);
    if (eu.watched) setEpisodeWatched(item, eu.season, eu.number, true, eu.watchedAt || '');
    if (eu.rating !== null && eu.rating !== undefined) setEpisodeRating(item, eu.season, eu.number, eu.rating);
    if ((eu.watched || eu.rating) && item.status === 'planning') item.status = 'watching';
    episodesApplied++;
  }
  if (state.integrations?.mdblist) state.integrations.mdblist.lastSyncAt = syncedAt;
  return { added, updated, episodesApplied };
}

// Pull-only by design (owner preference, 2026-12-13): tierlist never
// writes back to MDBList. There is deliberately no push path here.

// ------------------------------------------------------------- AIOMetadata
// Best use here (decided): richer artwork + IMDb rating + episode lists
// from the same addon stack as the user's Nuvio setup — a fallback when
// TMDB poster/backdrop/episode data is missing, never a second truth.

export function normalizeAioBase(input = '') {
  let s = String(input || '').trim().replace(/\/+$/, '');
  s = s.replace(/\/manifest\.json$/i, '').replace(/\/+$/, '');
  if (!s) return DEFAULT_AIO_BASE;
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  return s;
}

export function normalizeAioMeta(meta = {}) {
  if (!meta || typeof meta !== 'object') return null;
  const videos = (meta.videos || []).map(v => {
    const parts = String(v.id || '').split(':').map(Number);
    const season = Number.isFinite(parts[parts.length - 2]) ? parts[parts.length - 2] : numOrNull(v.season);
    const number = Number.isFinite(parts[parts.length - 1]) ? parts[parts.length - 1] : numOrNull(v.episode);
    if (season === null || number === null) return null;
    return {
      season: Math.trunc(season), number: Math.trunc(number),
      title: String(v.title || v.name || ''), overview: String(v.overview || v.description || ''),
      still: typeof v.thumbnail === 'string' ? v.thumbnail : '',
      airDate: String(v.released || v.airDate || '').slice(0, 10),
    };
  }).filter(Boolean);
  const trailer = (meta.trailers || []).find(t => t.source === 'youtube' || t.ytId) || (meta.trailer && typeof meta.trailer === 'string' ? { ytId: meta.trailer } : null);
  const yt = trailer?.ytId || trailer?.source_id || '';
  return {
    poster: typeof meta.poster === 'string' ? meta.poster : '',
    background: typeof meta.background === 'string' ? meta.background : '',
    logo: typeof meta.logo === 'string' ? meta.logo : '',
    overview: String(meta.description || meta.overview || ''),
    year: String(meta.releaseInfo || meta.year || '').slice(0, 4),
    imdbRating: rating10(meta.imdbRating),
    imdbId: typeof meta.imdb_id === 'string' && /^tt\d+/i.test(meta.imdb_id) ? meta.imdb_id : (typeof meta.id === 'string' && /^tt\d+/i.test(meta.id) ? meta.id : ''),
    genres: Array.isArray(meta.genres) ? meta.genres.map(String).slice(0, 12) : [],
    cast: Array.isArray(meta.cast) ? meta.cast.map(String).slice(0, 12) : [],
    trailerYoutube: typeof yt === 'string' ? yt.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 24) : '',
    runtimeMinutes: numOrNull(meta.runtime) ? Math.trunc(numOrNull(meta.runtime)) : null,
    episodes: videos,
  };
}

export async function fetchAioMeta(baseUrl, item, fetchImpl = fetch) {
  const base = normalizeAioBase(baseUrl);
  const stremioType = item.type === 'movie' ? 'movie' : 'series';
  const ids = [item.imdbId, item.tmdbId ? `tmdb:${item.tmdbId}` : ''].filter(Boolean);
  for (const id of ids) {
    try {
      const res = await fetchImpl(`${base}/meta/${stremioType}/${encodeURIComponent(id)}.json`);
      if (!res.ok) continue;
      const data = await res.json();
      const meta = normalizeAioMeta(data?.meta || data);
      if (meta) return meta;
    } catch { /* try next id */ }
  }
  return null;
}

export function applyAioMeta(item, meta) {
  if (!meta) return false;
  let changed = false;
  const fill = (field, value) => { if (value && !item[field]) { item[field] = value; changed = true; } };
  fill('image', meta.poster);
  fill('backdrop', meta.background);
  fill('logoUrl', meta.logo);
  fill('overview', meta.overview);
  fill('year', meta.year);
  fill('trailerYoutube', meta.trailerYoutube);
  if (!item.runtimeMinutes && meta.runtimeMinutes) { item.runtimeMinutes = meta.runtimeMinutes; changed = true; }
  if (!item.imdbId && meta.imdbId) { item.imdbId = meta.imdbId; changed = true; }
  if ((!item.genres || !item.genres.length) && meta.genres.length) { item.genres = meta.genres; changed = true; }
  if ((!item.cast || !item.cast.length) && meta.cast.length) { item.cast = meta.cast; changed = true; }
  if (meta.imdbRating !== null && meta.imdbRating !== undefined) {
    item.externalRatings = { ...(item.externalRatings || {}), imdb: meta.imdbRating };
    changed = true;
  }
  if (meta.episodes.length) { mergeEpisodeMeta(item, meta.episodes); changed = true; }
  return changed;
}

// ----------------------------------------------------------------- AniList
// Best use (decided): anime scores/episode counts in the same spirit as
// Nuvio's AniList tracking — display chips only, fetched on demand. AniList's
// public GraphQL search needs no key.

export function isAnimeLike(item) {
  if (!item) return false;
  if (item.category === 'anime') return true;
  return item.type === 'tv' && (item.genres || []).includes('Animation');
}

export function normalizeAniList(json) {
  const media = json?.data?.Page?.media?.[0] || json?.data?.Media || null;
  if (!media) return null;
  return {
    score: media.averageScore ? Math.round((+media.averageScore / 10) * 10) / 10 : null,
    episodes: Number.isFinite(+media.episodes) ? Math.trunc(+media.episodes) : null,
    status: String(media.status || ''),
    siteUrl: typeof media.siteUrl === 'string' ? media.siteUrl : '',
    title: String(media.title?.english || media.title?.romaji || media.title?.native || ''),
  };
}

export async function fetchAniListForTitle(title, fetchImpl = fetch) {
  const query = `query ($search: String) { Page(perPage: 1) { media(search: $search, type: ANIME) { id title { english romaji native } averageScore episodes status siteUrl format } } }`;
  const res = await fetchImpl(ANILIST_API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables: { search: String(title || '') } }),
  });
  if (!res.ok) throw new Error(`AniList ${res.status}`);
  return normalizeAniList(await res.json());
}

export function applyAniList(item, a) {
  if (!a) return false;
  item.anilist = a;
  if (a.score !== null) item.externalRatings = { ...(item.externalRatings || {}), anilist: a.score };
  return true;
}

// -------------------------------------------------------------- watch links
// External reference links only. Playback stays in the user's own player
// (owner call 2026-12-13: play/deep links in a tracker are redundant).

export function externalLinks(item) {
  const links = [];
  if (item.tmdbId) links.push({ label: 'TMDB', href: `https://www.themoviedb.org/${item.type === 'movie' ? 'movie' : 'tv'}/${item.tmdbId}` });
  if (item.imdbId) links.push({ label: 'IMDb', href: `https://www.imdb.com/title/${item.imdbId}` });
  if (item.tvdbId) links.push({ label: 'TVDB', href: `https://thetvdb.com/series/${item.tvdbId}` });
  if (item.trailerYoutube) links.push({ label: 'Trailer', href: `https://www.youtube.com/watch?v=${item.trailerYoutube}` });
  if (item.anilist?.siteUrl) links.push({ label: 'AniList', href: item.anilist.siteUrl });
  const q = encodeURIComponent(item.title || '');
  links.push({ label: 'MDBList', href: `https://mdblist.com/search?q=${q}` });
  return links;
}
