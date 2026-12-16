// insights.js — your data about you. Pure math over the store, no DOM.
// Everything here comes from scores/ratings already entered; nothing is
// invented. Foggy/forgot titles never contribute an Overall anywhere
// (firewall) — they only show up in the memory lane counts.
import { itemOverall, pillarBreakdown, ratingGap, conflictedCount, pillarShares, effectiveOverall, effectiveShares } from './scoring.js';
import { episodeList, episodeProgress, nextUnwatched, episodeCode } from './episodes.js';

const round1 = (n) => Math.round(n * 10) / 10;
const avgOf = (vals) => (vals.length ? round1(vals.reduce((a, b) => a + b, 0) / vals.length) : null);

function numScore(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'string' && /^c$/i.test(v.trim())) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

const isMemory = (i) => !!(i.foggy || i.forgot);
const STATUS_ORDER = ['completed', 'watching', 'planning', 'paused', 'dropped', 'scattered', 'rewatching'];

function pillarOf(metric) {
  const n = (metric.name || '').toLowerCase();
  if (n === 'enjoyment') return 'love';
  if (n === 'impact') return 'meaning';
  return 'craft';
}

export function computeInsights(state) {
  const metrics = state.metrics || [];
  const lib = state.library || [];
  const phases = state.phases || [];

  const overallOf = new Map(lib.map(i => [i.id, effectiveOverall(i, metrics, state)]));
  const rated = lib.filter(i => overallOf.get(i.id) !== null);
  const memory = lib.filter(isMemory);
  const unscored = lib.filter(i => !isMemory(i) && overallOf.get(i.id) === null);

  const totals = {
    titles: lib.length,
    rated: rated.length,
    memory: memory.length,
    unscored: unscored.length,
    avgOverall: avgOf(rated.map(i => overallOf.get(i.id))),
  };

  // ---- eras, in phase order -------------------------------------------
  const eraKey = (i) => (i.era === null || i.era === undefined ? '' : String(i.era));
  const eraOrder = [];
  const eraLabel = new Map();
  for (const p of phases) {
    if (p.code !== undefined && p.code !== null && !eraLabel.has(String(p.code))) {
      eraOrder.push(String(p.code));
      eraLabel.set(String(p.code), p.name || String(p.code));
    }
  }
  for (const i of lib) {
    const k = eraKey(i);
    if (k && !eraLabel.has(k)) { eraOrder.push(k); eraLabel.set(k, k); }
  }
  if (!eraLabel.has('')) { eraLabel.set('', 'No era'); }
  const eraKeys = [...eraOrder.filter(k => lib.some(i => eraKey(i) === k))];
  if (lib.some(i => eraKey(i) === '')) eraKeys.push('');

  const byEra = eraKeys.map(code => {
    const inEra = lib.filter(i => eraKey(i) === code);
    const r = inEra.filter(i => overallOf.get(i.id) !== null);
    const byOverall = [...r].sort((a, b) => overallOf.get(b.id) - overallOf.get(a.id));
    const topIds = new Set(byOverall.slice(0, 2).map(i => i.id));
    return {
      code: code || null,
      label: eraLabel.get(code) || code || 'No era',
      total: inEra.length,
      rated: r.length,
      avgOverall: avgOf(r.map(i => overallOf.get(i.id))),
      top: byOverall.slice(0, 2).map(i => ({ id: i.id, title: i.title, overall: overallOf.get(i.id) })),
      bottom: [...byOverall].reverse().filter(i => !topIds.has(i.id)).slice(0, 2)
        .map(i => ({ id: i.id, title: i.title, overall: overallOf.get(i.id) })),
    };
  });

  // "No era" is not a point in time — it must never anchor the drift.
  const ratedEras = byEra.filter(e => e.avgOverall !== null && e.code !== null);
  const drift = ratedEras.length >= 2 ? {
    first: { code: ratedEras[0].code, label: ratedEras[0].label, avgOverall: ratedEras[0].avgOverall, rated: ratedEras[0].rated },
    last: { code: ratedEras[ratedEras.length - 1].code, label: ratedEras[ratedEras.length - 1].label, avgOverall: ratedEras[ratedEras.length - 1].avgOverall, rated: ratedEras[ratedEras.length - 1].rated },
    delta: round1(ratedEras[ratedEras.length - 1].avgOverall - ratedEras[0].avgOverall),
  } : null;

  // ---- category + type --------------------------------------------------
  const groupRated = (keyOf) => {
    const groups = new Map();
    for (const i of lib) {
      const k = keyOf(i);
      if (!groups.has(k)) groups.set(k, { key: k, total: 0, rated: 0, vals: [] });
      const g = groups.get(k);
      g.total++;
      const ov = overallOf.get(i.id);
      if (ov !== null) { g.rated++; g.vals.push(ov); }
    }
    return [...groups.values()]
      .map(g => ({ key: g.key, total: g.total, rated: g.rated, avgOverall: avgOf(g.vals) }))
      .sort((a, b) =>
        ((b.avgOverall ?? -1) - (a.avgOverall ?? -1)) ||
        (b.total - a.total) ||
        String(a.key).localeCompare(String(b.key)));
  };
  const byCategory = groupRated(i => (i.category || '').trim() || 'Uncategorised');
  const byType = groupRated(i => i.type === 'movie' ? 'Film' : 'Series');

  // ---- by your tags -------------------------------------------------------
  const byTag = (state.vtags || []).map(t => {
    const tagged = lib.filter(i => (i.vtags || []).includes(t.id));
    const r = tagged.filter(i => overallOf.get(i.id) !== null);
    return {
      id: t.id, label: t.label || t.id, color: t.color || '',
      total: tagged.length, rated: r.length,
      avgOverall: avgOf(r.map(i => overallOf.get(i.id))),
    };
  }).filter(g => g.total > 0)
    .sort((a, b) => ((b.avgOverall ?? -1) - (a.avgOverall ?? -1)) || (b.total - a.total) || String(a.label).localeCompare(String(b.label)));

  // ---- metric profile ---------------------------------------------------
  const metricProfile = metrics.map(m => {
    const vals = [];
    let blank = 0, conflicted = 0;
    for (const i of rated) {
      const v = i.scores?.[m.id];
      const n = numScore(v);
      if (n !== null) vals.push(n);
      else if (typeof v === 'string' && /^c$/i.test(v.trim())) conflicted++;
      else blank++;
    }
    return {
      id: m.id, name: m.name, weight: m.weight, pillar: pillarOf(m),
      scored: vals.length,
      avg: avgOf(vals),
      blank,
      conflicted,
      blankPct: rated.length ? Math.round((blank / rated.length) * 100) : 0,
    };
  }).sort((a, b) =>
    ((b.avg ?? -1) - (a.avg ?? -1)) ||
    (b.scored - a.scored) ||
    String(a.name).localeCompare(String(b.name)));

  // ---- pillars ----------------------------------------------------------
  const pillarVals = { love: [], craft: [], meaning: [] };
  const lovedMore = [], respectedMore = [];
  for (const i of rated) {
    const p = pillarBreakdown(i, metrics);
    if (p.love !== null) pillarVals.love.push(p.love);
    if (p.craft !== null) pillarVals.craft.push(p.craft);
    if (p.meaning !== null) pillarVals.meaning.push(p.meaning);
    if (p.love !== null && p.craft !== null) {
      const diff = round1(p.love - p.craft);
      const row = { id: i.id, title: i.title, love: p.love, craft: p.craft, overall: overallOf.get(i.id), diff };
      if (diff >= 1.5) lovedMore.push(row);
      if (diff <= -1.5) respectedMore.push(row);
    }
  }
  lovedMore.sort((a, b) => b.diff - a.diff || String(a.title).localeCompare(String(b.title)));
  respectedMore.sort((a, b) => a.diff - b.diff || String(a.title).localeCompare(String(b.title)));
  const pillars = {
    love: { avg: avgOf(pillarVals.love), n: pillarVals.love.length },
    craft: { avg: avgOf(pillarVals.craft), n: pillarVals.craft.length },
    meaning: { avg: avgOf(pillarVals.meaning), n: pillarVals.meaning.length },
    lovedMore, respectedMore,
  };

  // ---- gaps + conflicts ---------------------------------------------------
  const gaps = rated.flatMap(i => {
    const g = ratingGap(i, metrics, effectiveShares(i, state));
    return g ? [{ id: i.id, title: i.title, overall: g.ov, marked: g.mk, gap: g.gap }] : [];
  }).sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap) || String(a.title).localeCompare(String(b.title)));

  const conflicts = lib.filter(i => !isMemory(i) && conflictedCount(i) > 0)
    .map(i => ({
      id: i.id, title: i.title, count: conflictedCount(i),
      metrics: metrics.filter(m => typeof i.scores?.[m.id] === 'string' && /^c$/i.test(i.scores[m.id].trim())).map(m => m.name),
    }))
    .sort((a, b) => b.count - a.count || String(a.title).localeCompare(String(b.title)));

  // ---- memory lane --------------------------------------------------------
  const memItems = memory.map(i => ({
    id: i.id, title: i.title,
    kind: i.foggy ? 'foggy' : 'forgot',
    memoryEnjoyment: numScore(i.memoryEnjoyment),
  })).sort((a, b) =>
    ((b.memoryEnjoyment ?? -1) - (a.memoryEnjoyment ?? -1)) ||
    String(a.title).localeCompare(String(b.title)));
  const memoryLane = {
    foggy: memory.filter(i => i.foggy).length,
    forgot: memory.filter(i => i.forgot).length,
    withMemoryEnjoyment: memItems.filter(i => i.memoryEnjoyment !== null).length,
    avgMemoryEnjoyment: avgOf(memItems.map(i => i.memoryEnjoyment).filter(v => v !== null)),
    items: memItems,
  };

  // ---- status counts + unscored list --------------------------------------
  const statusCounts = STATUS_ORDER.map(status => {
    const inStatus = lib.filter(i => i.status === status);
    return {
      status,
      total: inStatus.length,
      rated: inStatus.filter(i => overallOf.get(i.id) !== null).length,
    };
  }).filter(s => s.total > 0);

  const unscoredList = [...unscored]
    .sort((a, b) => String(a.title || '').localeCompare(String(b.title || '')))
    .map(i => ({ id: i.id, title: i.title, status: i.status || '', year: i.year || '', image: i.image || '', watchNext: !!i.watchNext }));

  // ---- platforms vs you ---------------------------------------------------
  // External community scores are detached display data — never your
  // Overall. This only contrasts them: who usually agrees with you, and
  // where you clearly have a soft spot (your Overall far above theirs).
  const PLATFORMS = [
    { key: 'tmdb', label: 'TMDB' }, { key: 'imdb', label: 'IMDb' },
    { key: 'mdblist', label: 'MDBList' }, { key: 'anilist', label: 'AniList' },
    { key: 'trakt', label: 'Trakt' }, { key: 'simkl', label: 'Simkl' },
  ];
  const platforms = PLATFORMS.map(p => {
    const rows = rated.map(i => ({ item: i, ext: numScore(i.externalRatings?.[p.key]) }))
      .filter(r => r.ext !== null);
    const gaps = rows.map(r => round1(overallOf.get(r.item.id) - r.ext));
    const avgGap = avgOf(gaps);
    return {
      key: p.key, label: p.label, n: rows.length,
      avgPlatform: avgOf(rows.map(r => r.ext)),
      avgGap,
      closest: avgGap !== null && Math.abs(avgGap) < 1,
      softSpots: rows
        .map(r => ({ id: r.item.id, title: r.item.title, overall: overallOf.get(r.item.id), platform: r.ext, gap: round1(overallOf.get(r.item.id) - r.ext) }))
        .filter(r => r.gap >= 2)
        .sort((a, b) => b.gap - a.gap || String(a.title).localeCompare(String(b.title)))
        .slice(0, 3),
    };
  }).filter(p => p.n > 0).sort((a, b) => (Math.abs(a.avgGap ?? 99) - Math.abs(b.avgGap ?? 99)) || (b.n - a.n));
  const platformVsYou = {
    platforms,
    closestLabel: platforms[0]?.label || null,
    softSpots: rated.map(i => {
      const vals = PLATFORMS.map(p => numScore(i.externalRatings?.[p.key])).filter(v => v !== null);
      if (!vals.length) return null;
      const platformAvg = avgOf(vals);
      const gap = round1(overallOf.get(i.id) - platformAvg);
      return gap >= 2 ? { id: i.id, title: i.title, overall: overallOf.get(i.id), platformAvg, gap, sources: vals.length } : null;
    }).filter(Boolean).sort((a, b) => b.gap - a.gap || String(a.title).localeCompare(String(b.title))).slice(0, 5),
  };

  // ---- episodes -------------------------------------------------------------
  const epItems = lib.filter(i => !isMemory(i));
  let epWatched = 0, epRatedVals = [];
  const topEpisodes = [];
  const inProgress = [];
  for (const i of epItems) {
    const eps = episodeList(i);
    if (!eps.length && !(i.seasons || []).length) continue;
    const prog = episodeProgress(i);
    epWatched += prog.watched;
    for (const e of eps) {
      if (typeof e.rating === 'number') {
        epRatedVals.push(e.rating);
        topEpisodes.push({ itemId: i.id, itemTitle: i.title, season: e.season, number: e.number, code: episodeCode(e), title: e.title || '', rating: e.rating, still: e.still || '' });
      }
    }
    const nx = nextUnwatched(i);
    if (nx && (i.status === 'watching' || prog.watched > 0)) {
      inProgress.push({ id: i.id, title: i.title, image: i.image || '', next: episodeCode(nx), nextTitle: nx.title || '', watched: prog.watched, known: prog.known, pct: prog.pct });
    }
  }
  topEpisodes.sort((a, b) => (b.rating - a.rating) || String(a.itemTitle).localeCompare(String(b.itemTitle)));
  inProgress.sort((a, b) => String(a.title).localeCompare(String(b.title)));
  const episodesStats = {
    watched: epWatched,
    rated: epRatedVals.length,
    avgRating: avgOf(epRatedVals),
    topEpisodes: topEpisodes.slice(0, 5),
    inProgress: inProgress.slice(0, 8),
  };

  const byEraDisplay = [...byEra.filter(e => e.code !== null)].reverse().concat(byEra.filter(e => e.code === null));
  return { totals, byEra: byEraDisplay, drift, byCategory, byType, byTag, metricProfile, pillars, gaps, conflicts, memory: memoryLane, statusCounts, unscored: unscoredList, platforms: platformVsYou, episodes: episodesStats };
}
