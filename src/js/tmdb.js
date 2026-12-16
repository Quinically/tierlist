// tmdb.js — metadata from the same public TMDB api everyone uses.
// No key is bundled in source: paste your free TMDB key in Settings
// (themoviedb.org → Settings → API); it lives only in your data file.
// Enrichment is fill-only for your words/scores: it adds posters, episode
// lists, cast, trailers and external ids around what you already entered.
import { cleanAltTitles, cleanSeasons } from './migrate.js';
import { mergeEpisodeMeta, episodeList, backfillCompletedWatched } from './episodes.js';
import { fetchAniListForTitle, applyAniList, isAnimeLike } from './integrations.js';
import { fetchAndApplyTvdbSplit } from './tvdb.js';

const IMG = 'https://image.tmdb.org/t/p/w342';
const IMG_W185 = 'https://image.tmdb.org/t/p/w185';
const API = 'https://api.themoviedb.org/3';

export function tmdbKey(store) {
  return (store?.apiKey || '').trim();
}

export async function tmdbGet(path, params, store) {
  if (!tmdbKey(store)) throw new Error('TMDB key missing — add your free key in Settings → TMDB');
  const url = new URL(API + path);
  url.searchParams.set('api_key', tmdbKey(store));
  for (const [k, v] of Object.entries(params || {})) url.searchParams.set(k, v);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`TMDB ${res.status}`);
  return res.json();
}

export async function fetchTmdbById(id, kind, store) {
  const d = await tmdbGet(`/${kind}/${id}`, { append_to_response: 'alternative_titles,external_ids,videos,images', include_image_language: 'en,null' }, store);
  return normalizeTmdb(d, kind);
}

// Best title logo (transparent PNG artwork) from a TMDB images payload:
// English first, then language-neutral logos, then anything; by community
// vote, then pixel width. Served at w500 — plenty for the hero (~440px).
export function pickTmdbLogo(logos) {
  if (!Array.isArray(logos) || !logos.length) return '';
  const rank = (l) => (l.iso_639_1 === 'en' ? 0 : (l.iso_639_1 === null || l.iso_639_1 === undefined) ? 1 : 2);
  const best = [...logos].sort((a, b) =>
    (rank(a) - rank(b))
    || ((+b.vote_average || 0) - (+a.vote_average || 0))
    || ((+b.vote_count || 0) - (+a.vote_count || 0))
    || ((+b.width || 0) - (+a.width || 0)))[0];
  return best?.file_path ? `https://image.tmdb.org/t/p/w500${best.file_path}` : '';
}

export async function searchTmdb(query, kind, store) {
  const d = await tmdbGet(`/search/${kind}`, { query, include_adult: 'false' }, store);
  return (d.results || []).slice(0, 8).map(r => normalizeTmdb(r, kind));
}

export function normalizeTmdb(d, kind) {
  if (!d) return null;
  const title = d.title || d.name || '';
  const date = d.release_date || d.first_air_date || '';
  // Alternative titles: original first, then TMDB alternatives with US
  // entries preferred. Cleaned identically everywhere (migrate.js).
  const altSrc = d.alternative_titles || {};
  const altList = [...(altSrc.titles || []), ...(altSrc.results || [])];
  const usFirst = [...altList].sort((a, b) => {
    const rank = (x) => ((x.iso_3166_1 || x.iso_639_1 || '') === 'US' ? 0 : 1);
    return rank(a) - rank(b);
  });
  const altTitles = cleanAltTitles([
    d.original_title || d.original_name || '',
    ...usFirst.map(x => x.title || x.name || ''),
  ], title);
  const ext = d.external_ids || {};
  const videos = [...((d.videos || {}).results || [])];
  const trailer = videos.find(v => v.site === 'YouTube' && /trailer/i.test(v.type || ''))
    || videos.find(v => v.site === 'YouTube');
  const runtime = Number.isFinite(+d.runtime) && +d.runtime > 0 ? Math.trunc(+d.runtime)
    : (Array.isArray(d.episode_run_time) && +d.episode_run_time[0] > 0 ? Math.trunc(+d.episode_run_time[0]) : null);
  return {
    tmdbId: d.id,
    type: kind,
    title,
    year: (date || '').slice(0, 4),
    overview: d.overview || '',
    image: d.poster_path ? IMG + d.poster_path : '',
    backdrop: d.backdrop_path ? 'https://image.tmdb.org/t/p/w780' + d.backdrop_path : '',
    logoUrl: pickTmdbLogo(d.images?.logos),
    genres: (d.genres || []).map(g => g.name),
    tmdbStatus: d.status || '',
    voteAverage: d.vote_average ?? null,
    voteCount: d.vote_count ?? null,
    altTitles,
    imdbId: typeof ext.imdb_id === 'string' ? ext.imdb_id : '',
    tvdbId: Number.isFinite(+ext.tvdb_id) && +ext.tvdb_id > 0 ? Math.trunc(+ext.tvdb_id) : null,
    trailerYoutube: trailer?.key ? String(trailer.key).replace(/[^A-Za-z0-9_-]/g, '') : '',
    runtimeMinutes: runtime,
    seasons: cleanSeasons((d.seasons || []).map(s => ({
      number: s.season_number, name: s.name, episodeCount: s.episode_count, airDate: s.air_date,
    }))),
  };
}

export function normalizeSeasonEpisodes(d, season) {
  return ((d?.episodes || [])).map(e => ({
    season: Number.isFinite(+e.season_number) ? +e.season_number : +season,
    number: +e.episode_number,
    title: e.name || '',
    overview: e.overview || '',
    still: e.still_path ? IMG_W185 + e.still_path : '',
    airDate: (e.air_date || '').slice(0, 10),
    tmdbId: e.id || null,
  })).filter(e => Number.isFinite(e.number));
}

export async function fetchSeasonEpisodes(tmdbId, season, store) {
  const d = await tmdbGet(`/tv/${tmdbId}/season/${season}`, {}, store);
  return normalizeSeasonEpisodes(d, season);
}

// Seasons that still need a TMDB fetch, counted by stored episode ENTRIES
// (titled or manually ticked blanks both count — a blank-titled tick is
// still a known episode). Unknown expected count + entries present reads
// as complete; unknown + nothing stored needs the fetch. A season stored
// at its known count is never refetched — incremental adds only.
export function incompleteSeasons(item) {
  if (!item?.tmdbId || item.type !== 'tv') return [];
  const meta = item.seasons?.length ? item.seasons : [{ number: 1 }];
  const stored = new Map();
  for (const e of episodeList(item)) stored.set(+e.season, (stored.get(+e.season) || 0) + 1);
  return meta.map(s => +s.number).filter(n => {
    const expected = +meta.find(s => +s.number === n)?.episodeCount;
    const have = stored.get(n) || 0;
    if (!Number.isFinite(expected) || expected <= 0) return have === 0;
    return have < expected;
  });
}

// Season-guide freshness: the show record (which carries grown season
// counts) is only re-fetched for queued items, so a stale stamp re-queues
// a series at most monthly to discover growth. Force-refresh ignores both.
export function seasonsStale(item, days = 30) {
  const t = Date.parse(item?.seasonsCheckedAt || '');
  return !Number.isFinite(t) || (Date.now() - t) > days * 86400000;
}

// Fetch episode lists for incomplete seasons only (or every season when
// forced by an explicit Refresh) and merge them into the item (metadata
// only — watched/rating/note are preserved by the merge). Fetched payload
// lengths repair the cached episodeCount meta. Stamps seasonsCheckedAt.
export async function fetchAllSeasonEpisodes(item, store, { force = false } = {}) {
  if (!item?.tmdbId || item.type !== 'tv') return 0;
  const meta = item.seasons?.length ? item.seasons : [{ number: 1 }];
  const seasons = force ? meta.map(s => +s.number) : incompleteSeasons(item);
  let merged = 0;
  for (const season of seasons) {
    try {
      const eps = await fetchSeasonEpisodes(item.tmdbId, season, store);
      merged += mergeEpisodeMeta(item, eps, { overwrite: force });
      const entry = (item.seasons || []).find(s => +s.number === season);
      if (entry) entry.episodeCount = eps.length;
      else (item.seasons = item.seasons || []).push({ number: season, name: season === 0 ? 'Specials' : `Season ${season}`, episodeCount: eps.length, airDate: '' });
    } catch (e) {
      console.warn(`season ${season} episodes failed for`, item.title, e.message);
    }
  }
  item.seasonsCheckedAt = new Date().toISOString();
  // Completed series with no manual episode ticks count as watched
  // (enrichment brought the episode list, not the ticks).
  if (backfillCompletedWatched(item) > 0) merged++;
  return merged;
}

function needsRich(item) {
  if (item.type === 'tv' && !(item.seasons || []).length) return true;
  if (!item.imdbId && item.tmdbId) return true;
  if (!item.trailerYoutube) return true;
  if (!item.runtimeMinutes) return true;
  if (!item.externalRatings?.tmdb && item.tmdbVote === null || item.tmdbVote === undefined) return true;
  return false;
}

// Apply one normalized TMDB record onto an item, fill-only except for the
// season list (pure metadata cache) which refreshes when TMDB sends one.
export function applyTmdbRecord(item, r) {
  if (!r) return false;
  let changed = false;
  const fill = (field, value) => { if (value && !item[field]) { item[field] = value; changed = true; } };
  fill('image', r.image);
  fill('overview', r.overview);
  fill('backdrop', r.backdrop);
  fill('logoUrl', r.logoUrl);
  fill('tmdbStatus', r.tmdbStatus);
  fill('year', r.year);
  fill('imdbId', r.imdbId);
  fill('trailerYoutube', r.trailerYoutube);
  if (!item.tvdbId && r.tvdbId) { item.tvdbId = r.tvdbId; changed = true; }
  if (!item.runtimeMinutes && r.runtimeMinutes) { item.runtimeMinutes = r.runtimeMinutes; changed = true; }
  if (!item.genres?.length && r.genres?.length) { item.genres = r.genres; changed = true; }
  if (!(item.altTitles || []).length && r.altTitles?.length) { item.altTitles = r.altTitles; changed = true; }
  if (r.seasons?.length) {
    const sig = (list) => (list || []).map(s => `${s.number}:${s.episodeCount}`).join(',');
    if (sig(item.seasons) !== sig(r.seasons)) { item.seasons = r.seasons; changed = true; }
  }
  if (r.voteAverage !== null && r.voteAverage !== undefined) {
    item.tmdbVote = r.voteAverage;
    item.externalRatings = { ...(item.externalRatings || {}), tmdb: Math.round(+r.voteAverage * 10) / 10 };
    changed = true;
  }
  return changed;
}

// Backfill posters/meta for anything missing. Small, quiet, cancellable.
// `withEpisodes` also pulls every season's episode list for series;
// `withAniList` fetches a detached AniList score for anime titles;
// `withLogos` pulls title logo artwork (stamped once via logoCheckedAt,
// so logo-less titles don't re-fetch on every launch).
export async function enrichMissing(store, { limit = 40, onItem, onDone, withEpisodes = false, withAniList = false, withTvdb = true, withLogos = false } = {}) {
  if (!tmdbKey(store)) { onDone?.(0, 0); return 0; }
  const missingRich = (x) => !x.image || !x.tmdbStatus || !(x.altTitles || []).length || !x.backdrop || !x.overview || needsRich(x);
  const wantsSplit = (x) => withTvdb && x.type === 'tv' && x.tvdbId && x.seasonSplit !== 'tvdb' && store.integrations?.tvdb?.apiKey;
  const queue = store.library.filter(x => x.tmdbId && (missingRich(x) || wantsSplit(x) || (withEpisodes && x.type === 'tv' && (incompleteSeasons(x).length > 0 || seasonsStale(x))) || (withAniList && isAnimeLike(x) && !x.anilist) || (withLogos && !x.logoUrl && !x.logoCheckedAt))).slice(0, limit);
  let done = 0, updated = 0;
  for (const item of queue) {
    try {
      const kind = item.type === 'movie' ? 'movie' : 'tv';
      const r = await fetchTmdbById(item.tmdbId, kind, store);
      let changed = applyTmdbRecord(item, r);
      if (withLogos && item.tmdbId && !item.logoCheckedAt) { item.logoCheckedAt = new Date().toISOString(); changed = true; }
      if (withEpisodes && item.type === 'tv') {
        const merged = await fetchAllSeasonEpisodes(item, store);
        if (merged) changed = true;
      }
      if (wantsSplit(item)) {
        try {
          const splitRes = await fetchAndApplyTvdbSplit(item, store);
          if (splitRes.applied) changed = true;
        } catch (e) { console.warn('TVDB season split failed for', item.title, e.message); }
      }
      if (withAniList && isAnimeLike(item) && !item.anilist) {
        try { if (applyAniList(item, await fetchAniListForTitle(item.title))) changed = true; }
        catch { /* detached score is a bonus, never a blocker */ }
      }
      if (changed) updated++;
      onItem?.(item, done, queue.length);
    } catch (e) {
      console.warn('enrich failed for', item.title, e.message);
    }
    done++;
  }
  onDone?.(updated, done);
  return updated;
}
