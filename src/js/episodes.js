// episodes.js — per-episode tracking: watched, ratings, notes, progress.
// Pure math over item.episodes (keyed "season:number"), DOM-free like
// scoring.js so tests import it directly. User data (watched/rating/note)
// is never overwritten by metadata merges — TMDB/MDBList only fill
// title/overview/still/airDate around it. Blank rating = not attempted.
import { parseScoreInput } from './scoring.js';

export const epKey = (season, number) => `${Math.trunc(+season || 0)}:${Math.trunc(+number || 0)}`;

export function parseEpKey(key) {
  const m = /^(\d+):(\d+)$/.exec(String(key || ''));
  return m ? { season: +m[1], number: +m[2] } : null;
}

export function ensureEpisodes(item) {
  if (!item.episodes || typeof item.episodes !== 'object' || Array.isArray(item.episodes)) item.episodes = {};
  return item.episodes;
}

const blankEp = (season, number) => ({
  season: Math.trunc(+season || 0), number: Math.trunc(+number || 0),
  title: '', overview: '', still: '', airDate: '', tmdbId: null,
  watched: false, watchedAt: '', rating: null, note: '', updatedAt: '',
  // TVDB-style display split (set by tvdb.js applySeasonSplit; null = show as TMDB).
  tvdbSeason: null, tvdbNumber: null, tvdbEpisodeId: null, absoluteNumber: null,
});

export function getEpisode(item, season, number) {
  return ensureEpisodes(item)[epKey(season, number)] || null;
}

export function upsertEpisode(item, season, number, patch = {}) {
  const eps = ensureEpisodes(item);
  const k = epKey(season, number);
  const ep = { ...blankEp(season, number), ...(eps[k] || {}), ...patch, season: Math.trunc(+season || 0), number: Math.trunc(+number || 0) };
  eps[k] = ep;
  return ep;
}

export function setEpisodeWatched(item, season, number, watched, at = '') {
  const ep = upsertEpisode(item, season, number);
  ep.watched = !!watched;
  ep.watchedAt = watched ? (at || new Date().toISOString().slice(0, 10)) : '';
  ep.updatedAt = new Date().toISOString();
  return ep;
}

// Bulk: flip every KNOWN episode of one display season (TVDB-split aware).
// Ratings/notes are kept — unwatched is not erased. Returns flips made.
export function setSeasonWatched(item, displaySeason, watched) {
  let n = 0;
  for (const ep of episodesByDisplaySeason(item, displaySeason)) {
    if (!!ep.watched !== !!watched) { setEpisodeWatched(item, ep.season, ep.number, !!watched); n++; }
  }
  return n;
}

// Bulk: mark everything up to and including one episode watched, scoped to
// that episode's display season in display order. season/number are storage
// keys. Returns episodes newly marked.
export function markWatchedThrough(item, season, number) {
  const target = episodeList(item).find(e => +e.season === +season && +e.number === +number);
  if (!target) return 0;
  const list = episodesByDisplaySeason(item, epDisplaySeason(target));
  const idx = list.findIndex(e => +e.season === +season && +e.number === +number);
  if (idx < 0) return 0;
  let n = 0;
  for (const ep of list.slice(0, idx + 1)) {
    if (!ep.watched) { setEpisodeWatched(item, ep.season, ep.number, true); n++; }
  }
  return n;
}

// Same cell language as titles: '' clears, 'c' conflicted, 0–10 scores.
export function setEpisodeRating(item, season, number, raw) {
  const ep = upsertEpisode(item, season, number);
  const r = parseScoreInput(raw);
  if (r.kind === 'clear' || r.kind === 'ignore') ep.rating = r.kind === 'clear' ? null : ep.rating;
  else if (r.kind === 'conflicted') ep.rating = 'c';
  else ep.rating = r.v;
  ep.updatedAt = new Date().toISOString();
  return ep;
}

export function setEpisodeNote(item, season, number, note) {
  const ep = upsertEpisode(item, season, number);
  ep.note = String(note ?? '').slice(0, 4000);
  ep.updatedAt = new Date().toISOString();
  return ep;
}

// Metadata merge (TMDB season / MDBList plays):
// fills descriptive fields, preserves every user field untouched.
export function mergeEpisodeMeta(item, list, { overwrite = false } = {}) {
  let merged = 0;
  for (const m of list || []) {
    if (!m || !Number.isFinite(+m.season) || !Number.isFinite(+m.number)) continue;
    const ep = upsertEpisode(item, m.season, m.number);
    let changed = false;
    const set = (field, value) => { if (value && ep[field] !== value) { ep[field] = value; changed = true; } };
    if (overwrite) {
      // Explicit Refresh: metadata fields follow TMDB; user fields untouched.
      set('title', m.title ? String(m.title).slice(0, 220) : '');
      set('overview', m.overview ? String(m.overview).slice(0, 1200) : '');
      set('still', String(m.still || ''));
      set('airDate', String(m.airDate || '').slice(0, 10));
      if (m.tmdbId) set('tmdbId', m.tmdbId);
    } else {
      if (m.title && !ep.title) set('title', String(m.title).slice(0, 220));
      else if (m.title && ep.title !== m.title && !ep.rating && !ep.note && !ep.watched) set('title', String(m.title).slice(0, 220));
      if (m.overview && !ep.overview) set('overview', String(m.overview).slice(0, 1200));
      if (m.still && !ep.still) set('still', String(m.still));
      if (m.airDate && !ep.airDate) set('airDate', String(m.airDate).slice(0, 10));
      if (m.tmdbId && !ep.tmdbId) set('tmdbId', m.tmdbId);
    }
    if (changed) merged++;
  }
  return merged;
}

export function episodeList(item, season = null) {
  const eps = Object.values(item?.episodes || {});
  return eps
    .filter(e => season === null || +e.season === +season)
    .sort((a, b) => (+a.season - +b.season) || (+a.number - +b.number));
}

export function knownSeasons(item) {
  const fromMeta = (item?.seasons || []).map(s => +s.number).filter(Number.isFinite);
  const fromEps = episodeList(item).map(e => +e.season);
  return [...new Set([...fromMeta, ...fromEps])].sort((a, b) => a - b);
}

export function seasonEpisodeTotal(item, season) {
  const meta = (item?.seasons || []).find(s => +s.number === +season);
  if (meta && Number.isFinite(+meta.episodeCount) && +meta.episodeCount > 0) return +meta.episodeCount;
  return episodeList(item, season).length;
}

const round1 = (n) => Math.round(n * 10) / 10;

// Display numbering: TVDB split when applied, TMDB numbering otherwise.
// Storage keys stay TMDB (season/number) forever — ratings never renumber.
export const epDisplaySeason = (ep) => (ep?.tvdbSeason !== null && ep?.tvdbSeason !== undefined ? +ep.tvdbSeason : +ep.season);
export const epDisplayNumber = (ep) => (ep?.tvdbNumber !== null && ep?.tvdbNumber !== undefined ? +ep.tvdbNumber : +ep.number);

export function displaySorted(item) {
  return [...episodeList(item)].sort((a, b) =>
    (epDisplaySeason(a) - epDisplaySeason(b)) || (epDisplayNumber(a) - epDisplayNumber(b)) || (+a.season - +b.season) || (+a.number - +b.number));
}

export function episodesByDisplaySeason(item, season) {
  return displaySorted(item).filter(e => epDisplaySeason(e) === +season);
}

export function displaySeasons(item) {
  if (item?.seasonSplit === 'tvdb' && Array.isArray(item.tvdbSeasons) && item.tvdbSeasons.length) {
    return item.tvdbSeasons.map(s => ({ number: +s.number, name: s.name || '', episodeCount: +s.episodeCount || 0 }));
  }
  return knownSeasons(item).map(n => ({ number: n, name: n === 0 ? 'Specials' : `Season ${n}`, episodeCount: seasonEpisodeTotal(item, n) }));
}

// Regular seasons drive counts and completion; Specials (season 0) are extras
// you can still open and rate. A show that only has specials keeps them so
// nothing ever goes blank.
export function regularSeasons(item) {
  const seasons = displaySeasons(item);
  const regular = seasons.filter(s => +s.number >= 1);
  return regular.length ? regular : seasons;
}

// SeriesGraph-style matrix data (clean grid): display seasons as columns,
// episode rows, your score per cell, per-season average of YOUR ratings.
// Which colour band a score falls in (bands sorted desc by min; the
// lowest band catches everything below the next band's minimum).
export function bandForScore(score, bands) {
  if (typeof score !== 'number' || !Array.isArray(bands) || !bands.length) return null;
  for (const b of bands) if (score >= +b.min) return b;
  return bands[bands.length - 1];
}

export function episodeGrid(item) {
  const seasons = displaySeasons(item);
  const byKey = new Map();
  for (const ep of episodeList(item)) byKey.set(`${epDisplaySeason(ep)}:${epDisplayNumber(ep)}`, ep);
  const rows = Math.max(0, ...seasons.map(s => s.episodeCount || 0), ...[...byKey.values()].map(epDisplayNumber));
  const averages = seasons.map(s => {
    const rated = [...byKey.values()].filter(e => epDisplaySeason(e) === s.number && typeof e.rating === 'number').map(e => e.rating);
    return rated.length ? round1(rated.reduce((a, b) => a + b, 0) / rated.length) : null;
  });
  return { seasons, rows, byKey, averages };
}

export function seasonSummaries(item) {
  return displaySeasons(item).map(({ number: season, episodeCount }) => {
    const eps = episodesByDisplaySeason(item, season);
    const rated = eps.map(e => e.rating).filter(v => typeof v === 'number');
    return {
      season,
      total: episodeCount || eps.length,
      known: eps.length,
      watched: eps.filter(e => e.watched).length,
      rated: rated.length,
      avgRating: rated.length ? round1(rated.reduce((a, b) => a + b, 0) / rated.length) : null,
    };
  });
}

// A Completed series whose episodes were enriched but never ticked shows
// a misleading 0/N watched. If (and only if) no episode has a manual tick,
// mark every known regular-season episode watched — display seasons ≥ 1,
// specials excluded. Never touches partial manual progress, watching/
// planning titles, or memory-lane items. Returns how many were marked.
export function backfillCompletedWatched(item) {
  if (!item || item.status !== 'completed' || item.foggy || item.forgot) return 0;
  const eps = episodeList(item);
  if (!eps.length || eps.some(e => e.watched)) return 0;
  // Only backfill from a guide known complete for regular seasons — a
  // partial fetch must never mark a subset watched and block the rest.
  const regularMeta = displaySeasons(item).filter(s => s.number >= 1 && +s.episodeCount > 0);
  if (regularMeta.length) {
    for (const s of regularMeta) {
      const stored = eps.filter(e => epDisplaySeason(e) === s.number).length;
      if (stored < +s.episodeCount) return 0;
    }
  } else if (!eps.some(e => epDisplaySeason(e) >= 1)) return 0;
  const at = /^\d{4}-\d{2}-\d{2}/.test(String(item.watchFinished || '')) ? String(item.watchFinished).slice(0, 10) : '';
  let marked = 0;
  for (const ep of eps) {
    if (epDisplaySeason(ep) < 1) continue;
    ep.watched = true;
    ep.watchedAt = at;
    marked++;
  }
  return marked;
}

export function episodeProgress(item) {
  const seasons = regularSeasons(item);
  const regularOnly = seasons.some(s => +s.number >= 1);
  const eps = regularOnly ? episodeList(item).filter(e => epDisplaySeason(e) >= 1) : episodeList(item);
  const seasonsTotal = seasons.reduce((a, s) => a + (Number.isFinite(+s.episodeCount) ? +s.episodeCount : 0), 0);
  const known = Math.max(seasonsTotal, eps.length);
  const watched = eps.filter(e => e.watched).length;
  const rated = eps.filter(e => typeof e.rating === 'number').length;
  const conflicted = eps.filter(e => e.rating === 'c').length;
  const last = eps.filter(e => e.watchedAt).sort((a, b) => String(b.watchedAt).localeCompare(String(a.watchedAt)))[0];
  return {
    watched, rated, conflicted, known,
    pct: known ? Math.round((watched / known) * 100) : null,
    lastWatched: last ? { season: last.season, number: last.number, at: last.watchedAt } : null,
  };
}

// Regular-season watch state behind the season picker's landing season.
// Specials (display season 0) never count: a show is "fully watched" when
// every known regular episode is watched, whatever the specials say, and
// totals from season meta count as known even before episode entries load.
function regularWatch(item) {
  const regular = displaySorted(item).filter(ep => epDisplaySeason(ep) >= 1);
  const watched = regular.filter(ep => ep.watched);
  const known = Math.max(
    displaySeasons(item).filter(s => s.number >= 1).reduce((a, s) => a + (+s.episodeCount || 0), 0),
    regular.length,
  );
  return { watched, known, partial: watched.length > 0 && watched.length < known };
}

export function isPartiallyWatched(item) {
  return regularWatch(item).partial;
}

// Where the season picker lands when the Episodes band opens: the first
// regular season when nothing is watched or everything known is watched;
// while a show is partially watched, the frontier season — the one holding
// the last watched episode in display order (where watching left off).
export function defaultSeason(item) {
  const seasons = displaySeasons(item);
  if (!seasons.length) return 1;
  const first = seasons.find(s => s.number > 0)?.number ?? seasons[0].number;
  const { watched, partial } = regularWatch(item);
  if (!partial) return first;
  return epDisplaySeason(watched[watched.length - 1]);
}

// First unwatched episode we actually know about, in display (TVDB-split
// when applied, else TMDB) order. Falls back to a stored pointer (MDBList).
export function nextUnwatched(item) {
  const eps = displaySorted(item);
  // Specials are extras: when regular seasons exist they never count as
  // "next" (or as something left to finish).
  const regularOnly = eps.some(ep => epDisplaySeason(ep) >= 1);
  for (const ep of eps) {
    if (regularOnly && epDisplaySeason(ep) < 1) continue;
    if (!ep.watched && epDisplaySeason(ep) >= 0 && +ep.number > 0) return ep;
  }
  const nx = item?.nextEpisode;
  if (nx && Number.isFinite(+nx.season) && Number.isFinite(+nx.number) && !(regularOnly && +nx.season < 1)) {
    return { season: +nx.season, number: +nx.number, title: nx.title || '', airDate: nx.airDate || '' };
  }
  // Known season lengths but no per-episode entries: first gap after watched run.
  const watchedKeys = new Set(episodeList(item).filter(e => e.watched).map(e => epKey(e.season, e.number)));
  for (const s of [...(item?.seasons || [])].sort((a, b) => (+a.number) - (+b.number))) {
    if (regularOnly && +s.number < 1) continue;
    const total = +s.episodeCount || 0;
    for (let n = 1; n <= total; n++) if (!watchedKeys.has(epKey(s.number, n))) return { season: +s.number, number: n, title: '', airDate: '' };
  }
  return null;
}

export function averageEpisodeRating(item) {
  if (!item || item.foggy || item.forgot) return null; // memory lane firewall
  const rated = episodeList(item).map(e => e.rating).filter(v => typeof v === 'number');
  return rated.length ? round1(rated.reduce((a, b) => a + b, 0) / rated.length) : null;
}

export function episodeCode(ep) {
  if (!ep) return '';
  return `S${String(epDisplaySeason(ep)).padStart(2, '0')}E${String(epDisplayNumber(ep)).padStart(2, '0')}`;
}

// Scrub an untrusted episodes map (imported backups, sync payloads) into
// the shape every reader assumes. User fields and meta fields both kept,
// junk dropped, rating clamped by the same 0–10/'c' rules as titles.
export function cleanEpisodes(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    const parsed = parseEpKey(k) || (v && Number.isFinite(+v.season) && Number.isFinite(+v.number) ? { season: +v.season, number: +v.number } : null);
    if (!parsed || !v || typeof v !== 'object') continue;
    const ep = { ...blankEp(parsed.season, parsed.number), ...v, season: parsed.season, number: parsed.number };
    if (v.rating === 'c') ep.rating = 'c';
    else if (v.rating === null || v.rating === undefined || v.rating === '') ep.rating = null;
    else {
      const n = Number(v.rating);
      ep.rating = Number.isFinite(n) ? Math.round(Math.max(0, Math.min(10, n)) * 10) / 10 : null;
    }
    ep.watched = !!v.watched;
    ep.title = String(v.title || '').slice(0, 220);
    ep.overview = String(v.overview || '').slice(0, 1200);
    ep.still = typeof v.still === 'string' ? v.still.slice(0, 600) : '';
    ep.airDate = String(v.airDate || '').slice(0, 10);
    ep.note = String(v.note || '').slice(0, 4000);
    ep.watchedAt = String(v.watchedAt || '').slice(0, 10);
    ep.tmdbId = Number.isFinite(+v.tmdbId) ? +v.tmdbId : null;
    const intOrNull = (x) => (x === null || x === undefined || x === '' || !Number.isFinite(+x) ? null : Math.trunc(+x));
    ep.tvdbSeason = intOrNull(v.tvdbSeason);
    ep.tvdbNumber = intOrNull(v.tvdbNumber);
    ep.tvdbEpisodeId = intOrNull(v.tvdbEpisodeId);
    ep.absoluteNumber = intOrNull(v.absoluteNumber);
    out[epKey(ep.season, ep.number)] = ep;
  }
  return out;
}

export function cleanSeasons(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (const s of raw) {
    if (!s || !Number.isFinite(+s.number)) continue;
    const n = Math.trunc(+s.number);
    if (seen.has(n)) continue;
    seen.add(n);
    out.push({
      number: n,
      name: String(s.name || (n === 0 ? 'Specials' : `Season ${n}`)).slice(0, 80),
      episodeCount: Number.isFinite(+s.episodeCount) ? Math.max(0, Math.trunc(+s.episodeCount)) : 0,
      airDate: String(s.airDate || '').slice(0, 10),
    });
  }
  return out.sort((a, b) => a.number - b.number);
}
