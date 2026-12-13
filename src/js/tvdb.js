// tvdb.js — TheTVDB v4 client + the TMDB→TVDB season-split mapper.
//
// Why this exists (Nuvio Enhanced issue #438, adapted): for anime TMDB
// often numbers a whole series as one long season (e.g. Re:Zero = TMDB
// S1 with 85 episodes), while TVDB splits it into proper aired seasons
// (TVDB S2E2 = TMDB S1E27). TMDB has the rich metadata and stills; TVDB
// has the grouping. So: TMDB stays primary for titles/stills/overviews,
// TVDB supplies the display split, and episodes are matched between the
// two by cumulative count, verified by title or air date (within 2 days),
// ambiguous matches rejected. Storage keys stay TMDB `season:number` —
// your watched/rating/note data is never renumbered; the split lives in
// per-episode tvdbSeason/tvdbNumber display fields (see episodes.js).
import { episodeList, epKey, cleanSeasons } from './episodes.js';

export const TVDB_API = 'https://api4.thetvdb.com/v4';

const normTitle = (s = '') => String(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const intOrNull = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(+v) ? null : Math.trunc(+v));

// ------------------------------------------------------------------ client

export async function tvdbLogin({ apiKey = '', pin = '' } = {}, fetchImpl = fetch) {
  const body = { apikey: String(apiKey || '').trim() };
  const trimmedPin = String(pin || '').trim();
  if (trimmedPin) body.pin = trimmedPin; // omit pin entirely for non-subscriber keys (per TVDB docs)
  const res = await fetchImpl(`${TVDB_API}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`TVDB login ${res.status}`);
  const data = await res.json();
  const token = data?.data?.token || '';
  if (!token) throw new Error('TVDB login: no token returned');
  return token;
}

// Tokens last a month; cache per keypair in memory only (never persisted).
let tokenCache = { apiKey: '', pin: '', token: '', expiresAt: 0 };
export async function getTvdbToken(store, fetchImpl = fetch) {
  const cfg = store?.integrations?.tvdb || {};
  const apiKey = String(cfg.apiKey || '').trim();
  const pin = String(cfg.pin || '').trim();
  if (!apiKey) return null;
  if (tokenCache.apiKey === apiKey && tokenCache.pin === pin && tokenCache.token && Date.now() < tokenCache.expiresAt) {
    return tokenCache.token;
  }
  const token = await tvdbLogin({ apiKey, pin }, fetchImpl);
  tokenCache = { apiKey, pin, token, expiresAt: Date.now() + 20 * 60 * 60 * 1000 };
  return token;
}

export function normalizeTvdbEpisodes(json) {
  const raw = json?.data?.episodes || json?.data || json?.episodes || [];
  if (!Array.isArray(raw)) return [];
  return raw.map(e => {
    const season = intOrNull(e.seasonNumber ?? e.season_number ?? e.season);
    const number = intOrNull(e.number ?? e.episodeNumber);
    if (season === null || number === null) return null;
    return {
      id: intOrNull(e.id),
      season, number,
      absolute: intOrNull(e.absoluteNumber),
      title: String(e.name || e.title || ''),
      overview: String(e.overview || ''),
      airDate: String(e.aired || e.airDate || '').slice(0, 10),
      image: typeof e.image === 'string' ? e.image : '',
      runtime: intOrNull(e.runtime),
      seasonName: String(e.seasonName || ''),
    };
  }).filter(Boolean);
}

export async function fetchTvdbEpisodes(tvdbId, token, fetchImpl = fetch) {
  const out = [];
  const seen = new Set();
  for (let page = 0; page < 25; page++) {
    const res = await fetchImpl(`${TVDB_API}/series/${tvdbId}/episodes/default?page=${page}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) throw new Error(`TVDB episodes ${res.status}`);
    const batch = normalizeTvdbEpisodes(await res.json());
    if (!batch.length) break;
    let fresh = 0;
    for (const ep of batch) {
      const k = ep.id !== null ? `id:${ep.id}` : `${ep.season}:${ep.number}`;
      if (seen.has(k)) continue;
      seen.add(k); out.push(ep); fresh++;
    }
    if (!fresh) break; // paging wrapped — stop
  }
  return out.sort((a, b) => (a.season - b.season) || (a.number - b.number));
}

// -------------------------------------------------------------- the mapper

function dateDiffDays(a, b) {
  const ta = Date.parse(a || ''), tb = Date.parse(b || '');
  if (!Number.isFinite(ta) || !Number.isFinite(tb)) return null;
  return Math.abs(Math.round((ta - tb) / 86400000));
}

function verifies(tmdbEp, tvdbEp) {
  const tt = normTitle(tmdbEp.title), vt = normTitle(tvdbEp.title);
  if (tt && vt && tt === vt) return true;
  const d = dateDiffDays(tmdbEp.airDate, tvdbEp.airDate);
  return d !== null && d <= 2;
}

// Map every TVDB episode onto a TMDB episode entry (or reject it).
// Returns annotations keyed by TMDB epKey + TVDB-style display seasons.
export function buildSeasonSplit(tmdbEps, tvdbEps) {
  const tmdb = [...(tmdbEps || [])].sort((a, b) => (+a.season - +b.season) || (+a.number - +b.number));
  const byKey = new Map(tmdb.map(e => [epKey(e.season, e.number), e]));
  const flat = tmdb.filter(e => +e.season >= 1); // absolute order across TMDB seasons
  const tvdb = [...(tvdbEps || [])].sort((a, b) => packSeason(a) - packSeason(b) || (a.number - b.number));
  function packSeason(e) { return +e.season; }

  // Cumulative offsets for flattened lookup (season >= 1 only).
  const offsets = new Map(); // season -> index of its first ep in flat order (TVDB counting)
  {
    let acc = 0;
    const counts = new Map();
    for (const e of tvdb) if (+e.season >= 1) counts.set(+e.season, (counts.get(+e.season) || 0) + 1);
    for (const s of [...counts.keys()].sort((a, b) => a - b)) { offsets.set(s, acc); acc += counts.get(s); }
  }

  const used = new Set();
  const annotations = new Map();
  let mapped = 0;
  for (const tv of tvdb) {
    const season = +tv.season;
    let candidate = null;
    if (season >= 1) {
      const direct = byKey.get(epKey(season, tv.number));
      const flatCand = flat[(offsets.get(season) || 0) + (+tv.number) - 1];
      for (const cand of [direct, flatCand]) {
        if (!cand || used.has(epKey(cand.season, cand.number))) continue;
        if (verifies(cand, tv)) { candidate = cand; break; }
      }
    } else {
      const direct = byKey.get(epKey(0, tv.number));
      if (direct && !used.has(epKey(0, tv.number)) && verifies(direct, tv)) candidate = direct;
    }
    if (!candidate) {
      // Unique-title fallback among still-unmapped TMDB episodes.
      const t = normTitle(tv.title);
      if (t) {
        const hits = tmdb.filter(e => !used.has(epKey(e.season, e.number)) && normTitle(e.title) === t);
        if (hits.length === 1) candidate = hits[0];
      }
    }
    if (!candidate) continue; // rejected — ambiguous or unverifiable
    used.add(epKey(candidate.season, candidate.number));
    annotations.set(epKey(candidate.season, candidate.number), {
      tvdbSeason: season,
      tvdbNumber: +tv.number,
      tvdbEpisodeId: tv.id ?? null,
      absoluteNumber: tv.absolute ?? ((offsets.get(season) || 0) + (+tv.number)),
      tvdbImage: tv.image || '',
    });
    mapped++;
  }

  const seasonCounts = new Map();
  for (const e of tvdb) {
    const s = +e.season;
    if (!seasonCounts.has(s)) seasonCounts.set(s, { number: s, name: e.seasonName || (s === 0 ? 'Specials' : `Season ${s}`), episodeCount: 0, airDate: '' });
    seasonCounts.get(s).episodeCount++;
  }
  // Specials (season 0) can be an unbounded TVDB junk drawer (Better Call
  // Saul carries 244 S0 entries). The display list counts only specials we
  // actually mapped, and the coverage gate judges regular seasons only —
  // live-verified 2026-12-13: all 7 initially-refused series sat at
  // 0.98–1.00 coverage on season ≥ 1 while specials sank the overall ratio.
  const mappedBySeason = new Map();
  for (const ann of annotations.values()) mappedBySeason.set(ann.tvdbSeason, (mappedBySeason.get(ann.tvdbSeason) || 0) + 1);
  const displaySeasons = [...seasonCounts.values()]
    .map(s => (s.number === 0 ? { ...s, episodeCount: mappedBySeason.get(0) || 0 } : s))
    .filter(s => s.number !== 0 || s.episodeCount > 0);
  const totalGe1 = tvdb.filter(e => +e.season >= 1).length;
  const mappedGe1 = [...annotations.values()].filter(a => a.tvdbSeason >= 1).length;
  return {
    annotations,
    displaySeasons: cleanSeasons(displaySeasons),
    mapped, total: tvdb.length,
    coverage: totalGe1 ? mappedGe1 / totalGe1 : (tvdb.length ? mapped / tvdb.length : 0),
    mappedGe1, totalGe1,
  };
}

// Apply a TVDB split onto an item: writes display fields onto TMDB-keyed
// episodes, fills a still only when TMDB left it blank, and records the
// TVDB season list. Refuses when coverage is too low to trust the split.
export function applySeasonSplit(item, tvdbEps, { minCoverage = 0.7 } = {}) {
  const eps = episodeList(item);
  if (!eps.length || !tvdbEps?.length) return { applied: false, reason: 'no-data', coverage: 0 };
  const split = buildSeasonSplit(eps, tvdbEps);
  if (split.coverage < minCoverage) return { applied: false, reason: 'low-coverage', coverage: split.coverage, mapped: split.mapped, total: split.total };
  let changed = 0;
  for (const [key, ann] of split.annotations) {
    const ep = item.episodes[key];
    if (!ep) continue;
    ep.tvdbSeason = ann.tvdbSeason;
    ep.tvdbNumber = ann.tvdbNumber;
    ep.tvdbEpisodeId = ann.tvdbEpisodeId;
    ep.absoluteNumber = ann.absoluteNumber;
    if (ann.tvdbImage && !ep.still) ep.still = ann.tvdbImage; // TMDB still wins; TVDB fills blanks
    changed++;
  }
  item.tvdbSeasons = split.displaySeasons;
  item.seasonSplit = 'tvdb';
  item.seasonSplitAt = new Date().toISOString();
  return { applied: true, coverage: split.coverage, mapped: split.mapped, changed };
}

export async function fetchAndApplyTvdbSplit(item, store, { fetchImpl = fetch } = {}) {
  if (!item?.tvdbId) return { applied: false, reason: 'no-tvdb-id' };
  const token = await getTvdbToken(store, fetchImpl);
  if (!token) return { applied: false, reason: 'no-tvdb-key' };
  const eps = await fetchTvdbEpisodes(item.tvdbId, token, fetchImpl);
  return applySeasonSplit(item, eps);
}
