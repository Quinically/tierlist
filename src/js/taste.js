// taste.js — pure "taste fingerprint" math for the You view: genre DNA,
// movie/series balance, approximate watch time, badges, decade/era/tag
// pillar profiles, divisive titles, preset flips and blind spots.
// Everything reads fields already cached in the file (genres,
// runtimeMinutes, episode ticks) — viewing stats never fetches anything.
// Foggy/forgot titles contribute nothing here (firewall): they have no
// Overall, and they don't count toward the DNA denominator either.
import { itemOverall, pillarBreakdown, pillarShares, PILLAR_PRESETS } from './scoring.js';
import { episodeProgress } from './episodes.js';

const round1 = (n) => Math.round(n * 10) / 10;
const avgOf = (vals) => (vals.length ? round1(vals.reduce((a, b) => a + b, 0) / vals.length) : null);
const isMemory = (i) => !!(i.foggy || i.forgot);
// Watched = started, not merely queued: everything except Planning.
export const isWatchedStatus = (status) => !['planning', '', null, undefined].includes(status);

export function formatWatchTime(minutes) {
  const m = Math.max(0, Math.round(+minutes || 0));
  if (m < 60) return `~${m}m`;
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
  if (d > 0) return `~${d}d ${h}h`;
  if (h > 0) return `~${h}h ${mm}m`;
  return `~${m}m`;
}

// Approximate watched minutes for one title from cached runtimes only:
// movies use runtimeMinutes; series use watched regular episodes x the
// per-episode runtimeMinutes TMDB caches. Missing runtime -> null (the
// title is counted in coverage, never guessed at).
export function titleWatchMinutes(item) {
  const rt = +item?.runtimeMinutes;
  if (!Number.isFinite(rt) || rt <= 0) return null;
  if (item.type === 'tv') {
    const watched = episodeProgress(item).watched;
    return watched > 0 ? watched * rt : null;
  }
  return isWatchedStatus(item.status) ? rt : null;
}

export function computeTaste(state) {
  const metrics = state?.metrics || [];
  const lib = state?.library || [];
  const shares = pillarShares(state);
  const tagLabel = new Map((state?.vtags || []).map(t => [t.id, t.label]));

  const overallOf = new Map(lib.map(i => [i.id, isMemory(i) ? null : itemOverall(i, metrics, shares)]));
  const rated = lib.filter(i => overallOf.get(i.id) !== null);
  const watched = lib.filter(i => isWatchedStatus(i.status) && !isMemory(i));
  const watchedWithGenres = watched.filter(i => (i.genres || []).length);

  // ---- genre DNA (Nuvio-style donut data, honest denominator) ----------
  const genreCounts = new Map();
  for (const i of watchedWithGenres) for (const g of new Set(i.genres)) genreCounts.set(g, (genreCounts.get(g) || 0) + 1);
  const genres = [...genreCounts.entries()]
    .map(([name, count]) => ({ name, count, pct: watchedWithGenres.length ? Math.round((count / watchedWithGenres.length) * 100) : 0 }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  // ---- watch time + balance ---------------------------------------------
  let minutes = 0, timed = 0, missingRuntime = 0;
  const byTypeMinutes = { movie: 0, tv: 0 };
  const byTypeTimed = { movie: 0, tv: 0 };
  for (const i of watched) {
    const m = titleWatchMinutes(i);
    if (m === null) { missingRuntime++; continue; }
    minutes += m; timed++;
    const kind = i.type === 'tv' ? 'tv' : 'movie';
    byTypeMinutes[kind] += m; byTypeTimed[kind]++;
  }
  const movies = watched.filter(i => i.type !== 'tv');
  const series = watched.filter(i => i.type === 'tv');
  const balance = {
    movies: movies.length,
    series: series.length,
    moviePct: watched.length ? Math.round((movies.length / watched.length) * 100) : 0,
    seriesPct: watched.length ? Math.round((series.length / watched.length) * 100) : 0,
    movieTimePct: minutes ? Math.round((byTypeMinutes.movie / minutes) * 100) : null,
    seriesTimePct: minutes ? Math.round((byTypeMinutes.tv / minutes) * 100) : null,
  };

  const episodesWatched = lib.reduce((a, i) => a + (isMemory(i) ? 0 : episodeProgress(i).watched), 0);
  const completed = lib.filter(i => i.status === 'completed' && !isMemory(i)).length;
  const ongoing = lib.filter(i => ['watching', 'paused', 'scattered', 'rewatching'].includes(i.status)).length;

  // ---- badges (derived labels, honest thresholds) ------------------------
  const badges = [];
  if (balance.moviePct >= 35 && balance.moviePct <= 65 && watched.length >= 10) badges.push('Balanced viewer');
  else if (balance.seriesTimePct !== null && balance.seriesTimePct >= 75) badges.push('Series-led');
  else if (balance.movieTimePct !== null && balance.movieTimePct >= 75) badges.push('Movie-led');
  if (minutes >= 30 * 1440) badges.push('Marathoner');
  else if (minutes >= 7 * 1440) badges.push('Long-haul watcher');
  if (episodesWatched >= 500) badges.push('Binge ready');
  else if (episodesWatched >= 100) badges.push('Episode-heavy');
  if (completed >= 50) badges.push('Completionist');
  if (watched.length >= 75) badges.push('Deep library');

  // ---- fingerprint slices (rated only; view suppresses n<5) --------------
  const slice = (keyOf, labelOf) => {
    const map = new Map();
    for (const i of rated) {
      for (const key of keyOf(i)) {
        if (!map.has(key)) map.set(key, { key, label: labelOf(key), items: [] });
        map.get(key).items.push(i);
      }
    }
    return [...map.values()].map(({ key, label, items }) => ({
      key, label, n: items.length,
      avgOverall: avgOf(items.map(i => overallOf.get(i.id))),
      love: avgOf(items.map(i => pillarBreakdown(i, metrics).love).filter(v => v !== null)),
      craft: avgOf(items.map(i => pillarBreakdown(i, metrics).craft).filter(v => v !== null)),
      meaning: avgOf(items.map(i => pillarBreakdown(i, metrics).meaning).filter(v => v !== null)),
    }));
  };
  const decadeOf = (i) => {
    const y = +i.year;
    return Number.isFinite(y) && y > 0 ? `${Math.floor(y / 10) * 10}s` : null;
  };
  const decades = slice(i => { const d = decadeOf(i); return d ? [d] : []; }, k => k)
    .sort((a, b) => a.key.localeCompare(b.key));
  const eraPillars = slice(i => [i.era ? String(i.era) : ''], k => k || 'No era');
  const tagPillars = slice(i => i.vtags || [], k => tagLabel.get(k) || k)
    .sort((a, b) => b.n - a.n || a.label.localeCompare(b.label));

  // ---- most divisive: pillar spread, then conflicted count ---------------
  const divisive = rated.map(i => {
    const p = pillarBreakdown(i, metrics);
    const vals = [p.love, p.craft, p.meaning].filter(v => v !== null);
    const spread = vals.length >= 2 ? round1(Math.max(...vals) - Math.min(...vals)) : null;
    const conflicted = Object.values(i.scores || {}).filter(x => typeof x === 'string' && /^c$/i.test(x)).length;
    return { item: i, overall: overallOf.get(i.id), pillars: p, spread, conflicted };
  }).filter(x => x.spread !== null)
    .sort((a, b) => b.spread - a.spread || b.conflicted - a.conflicted)
    .slice(0, 5);

  // ---- preset flips: Overall under other presets moves >= 1.5 ------------
  const presetFlips = [];
  for (const [presetId, preset] of Object.entries(PILLAR_PRESETS)) {
    if (presetId === 'custom' || presetId === (state.pillarPreset || 'balanced')) continue;
    const altShares = { love: preset.love / 100, craft: preset.craft / 100, meaning: preset.meaning / 100 };
    for (const i of rated) {
      const alt = itemOverall(i, metrics, altShares);
      if (alt === null) continue;
      const diff = round1(Math.abs(alt - overallOf.get(i.id)));
      if (diff >= 1.5) presetFlips.push({ item: i, presetId, presetLabel: preset.label, current: overallOf.get(i.id), alt, diff });
    }
  }
  presetFlips.sort((a, b) => b.diff - a.diff);

  // ---- blind spots: genres watched often, rated rarely / harshly ---------
  const globalAvg = avgOf(rated.map(i => overallOf.get(i.id)));
  const blindSpots = genres.map(g => {
    const inGenre = watched.filter(i => (i.genres || []).includes(g.name));
    const ratedInGenre = inGenre.filter(i => overallOf.get(i.id) !== null);
    return {
      genre: g.name,
      watched: inGenre.length,
      rated: ratedInGenre.length,
      avgOverall: avgOf(ratedInGenre.map(i => overallOf.get(i.id))),
    };
  }).filter(b => b.watched >= 5 && (b.rated < 3 || (b.avgOverall !== null && globalAvg !== null && b.avgOverall <= globalAvg - 1)))
    .sort((a, b) => b.watched - a.watched);

  return {
    counts: { titles: lib.length, watched: watched.length, completed, ongoing, episodesWatched, rated: rated.length },
    dna: {
      basedOn: watchedWithGenres.length,
      watchedTotal: watched.length,
      genres,
      top: genres[0] || null,
    },
    balance,
    watchTime: {
      minutes: timed ? minutes : null,
      display: timed ? formatWatchTime(minutes) : null,
      timedTitles: timed,
      missingRuntime,
      movieMinutes: byTypeMinutes.movie, seriesMinutes: byTypeMinutes.tv,
    },
    badges,
    decades, eraPillars, tagPillars, divisive, presetFlips: presetFlips.slice(0, 5), blindSpots,
    globalAvg,
  };
}
