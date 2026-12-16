// wrapped.js — pure, coverage-honest "Year in Review" stats. Films carry
// no watch timestamp in tierlist (watchStarted/watchFinished are free
// text), so a year is only ever claimed from a 4-digit year actually
// present in watchFinished — and the coverage counts print right next to
// every number. Episode figures are all-time unless an episode carries a
// dated watchedAt, which is then reported as its own honest subset.
import { itemOverall, pillarBreakdown, pillarShares, effectiveOverall } from './scoring.js';
import { episodeList } from './episodes.js';
import { titleWatchMinutes, formatWatchTime } from './taste.js';

const round1 = (n) => Math.round(n * 10) / 10;
const avgOf = (vals) => (vals.length ? round1(vals.reduce((a, b) => a + b, 0) / vals.length) : null);
export const yearOf = (txt) => {
  const s = String(txt || '');
  const iso = s.match(/\b(?:19|20)\d{2}-\d{2}-\d{2}\b/);
  if (iso) return +iso[0].slice(0, 4);
  const years = [...new Set((s.match(/\b(?:19|20)\d{2}\b/g) || []).map(Number))];
  return years.length === 1 ? years[0] : null; // ambiguous multi-year free text claims nothing
};

export function buildWrapped(state, year = null) {
  const metrics = state?.metrics || [];
  const lib = state?.library || [];
  const shares = pillarShares(state);
  const isMemory = (i) => !!(i.foggy || i.forgot);

  const completed = lib.filter(i => i.status === 'completed' && !isMemory(i));
  const dated = completed
    .map(i => ({ item: i, year: yearOf(i.watchFinished) }))
    .filter(x => x.year !== null);
  const years = [...new Set(dated.map(x => x.year))].sort((a, b) => b - a);
  const yr = year ?? years[0] ?? null;
  const inYear = yr === null ? [] : dated.filter(x => x.year === yr).map(x => x.item);

  const ratedInYear = inYear
    .map(i => ({ item: i, overall: effectiveOverall(i, metrics, state), pillars: pillarBreakdown(i, metrics) }))
    .filter(x => x.overall !== null)
    .sort((a, b) => b.overall - a.overall);

  const genreMap = new Map();
  for (const x of ratedInYear) {
    for (const g of new Set(x.item.genres || [])) {
      if (!genreMap.has(g)) genreMap.set(g, { name: g, count: 0, overalls: [] });
      const rec = genreMap.get(g);
      rec.count++;
      rec.overalls.push(x.overall);
    }
  }
  for (const i of inYear) {
    if (ratedInYear.some(x => x.item === i)) continue;
    for (const g of new Set(i.genres || [])) {
      if (!genreMap.has(g)) genreMap.set(g, { name: g, count: 0, overalls: [] });
      genreMap.get(g).count++;
    }
  }
  const topGenres = [...genreMap.values()]
    .map(g => ({ name: g.name, count: g.count, avgOverall: avgOf(g.overalls) }))
    .sort((a, b) => b.count - a.count).slice(0, 5);

  const splitOf = (x) => (x.pillars.love !== null && x.pillars.craft !== null ? round1(x.pillars.love - x.pillars.craft) : null);
  const lovedMore = ratedInYear.map(x => ({ ...x, split: splitOf(x) })).filter(x => x.split !== null && x.split >= 2).sort((a, b) => b.split - a.split)[0] || null;
  const respectedMore = ratedInYear.map(x => ({ ...x, split: splitOf(x) })).filter(x => x.split !== null && x.split <= -2).sort((a, b) => a.split - b.split)[0] || null;

  let minutes = 0, timed = 0;
  for (const i of inYear) { const m = titleWatchMinutes(i); if (m !== null) { minutes += m; timed++; } }

  // Episode figures: dated subset (watchedAt year) vs all-time, labelled.
  let epsDated = 0, epsAllTime = 0, epsRatedDated = [];
  for (const i of lib) {
    if (isMemory(i)) continue;
    for (const e of episodeList(i)) {
      if (!e.watched) continue;
      epsAllTime++;
      if (yr !== null && yearOf(e.watchedAt) === yr) {
        epsDated++;
        if (typeof e.rating === 'number') epsRatedDated.push({ item: i, ep: e, rating: e.rating });
      }
    }
  }
  epsRatedDated.sort((a, b) => b.rating - a.rating);

  return {
    year: yr,
    yearsAvailable: years,
    coverage: { completedTotal: completed.length, datedCount: dated.length, undatedCount: completed.length - dated.length },
    finished: inYear.length,
    byType: {
      movies: inYear.filter(i => i.type !== 'tv').length,
      series: inYear.filter(i => i.type === 'tv').length,
    },
    topGenres,
    topRated: ratedInYear.slice(0, 5),
    bottomRated: [...ratedInYear].sort((a, b) => a.overall - b.overall).slice(0, 3),
    avgOverall: avgOf(ratedInYear.map(x => x.overall)),
    pillars: (() => {
      const ps = inYear.map(i => pillarBreakdown(i, metrics));
      return {
        love: avgOf(ps.map(p => p.love).filter(v => v !== null)),
        craft: avgOf(ps.map(p => p.craft).filter(v => v !== null)),
        meaning: avgOf(ps.map(p => p.meaning).filter(v => v !== null)),
      };
    })(),
    watchMinutes: timed ? minutes : null,
    watchDisplay: timed ? formatWatchTime(minutes) : null,
    timedTitles: timed,
    episodes: {
      datedInYear: epsDated,
      ratedDatedTop: epsRatedDated.slice(0, 5),
      allTimeWatched: epsAllTime,
    },
    lovedMore, respectedMore,
    memoryCount: lib.filter(isMemory).length,
  };
}

// Deterministic narrative — works with no AI key and no network. The AI
// path (OpenRouter, opt-in) receives the same stats as its source of truth.
export function wrappedNarrative(w) {
  if (!w || w.year === null) {
    return 'No dated finishes yet — add a finish year (e.g. 2026) in a completed title’s details and your Wrapped will have something honest to say.';
  }
  const lines = [];
  lines.push(`Your ${w.year} in finishes: ${w.finished} title${w.finished === 1 ? '' : 's'} marked finished that year (${w.coverage.datedCount} of ${w.coverage.completedTotal} non-memory completed titles carry a dated finish at all).`);
  if (w.watchDisplay) lines.push(`${w.watchDisplay} of it, from cached runtimes (${w.timedTitles} titles timed).`);
  if (w.topRated.length) {
    const t = w.topRated[0];
    const p = t.pillars || {};
    const ptxt = (p.love !== null && p.love !== undefined) ? ` — love ${(+p.love).toFixed(1)} · craft ${p.craft == null ? '—' : (+p.craft).toFixed(1)} · meaning ${p.meaning == null ? '—' : (+p.meaning).toFixed(1)}` : '';
    lines.push(`Top of the year: ${w.topRated.map(x => `${x.item.title} (${x.overall.toFixed(1)})`).join(' · ')}${ptxt}.`);
  }
  if (w.lovedMore) lines.push(`Loved more than it deserved: ${w.lovedMore.item.title} — enjoyment ${w.lovedMore.pillars.love.toFixed(1)} against craft ${w.lovedMore.pillars.craft.toFixed(1)}.`);
  if (w.respectedMore) lines.push(`Respected more than enjoyed: ${w.respectedMore.item.title} — craft ${w.respectedMore.pillars.craft.toFixed(1)} against enjoyment ${w.respectedMore.pillars.love.toFixed(1)}.`);
  if (w.bottomRated?.length) {
    const btm = w.bottomRated[0];
    const p = btm.pillars || {};
    const weak = [['love', p.love], ['craft', p.craft], ['meaning', p.meaning]].filter(([, v]) => v !== null && v !== undefined).sort((a, b) => a[1] - b[1])[0];
    lines.push(`The floor: ${btm.item.title} (${btm.overall.toFixed(1)})${weak ? ` — weakest pillar ${weak[0]} at ${(+weak[1]).toFixed(1)}` : ''}.`);
  }
  if (w.topGenres.length) lines.push(`Mostly watched: ${w.topGenres.map(g => `${g.name} (${g.count}${g.avgOverall !== null && g.avgOverall !== undefined ? `, avg ${(+g.avgOverall).toFixed(1)}` : ''})`).join(', ')}.`);
  if (w.episodes.ratedDatedTop?.length) {
    const e = w.episodes.ratedDatedTop[0];
    lines.push(`Best dated episode: ${e.item.title} S${String(e.ep.season).padStart(2, '0')}E${String(e.ep.number).padStart(2, '0')} (${e.rating}).`);
  }
  if (w.avgOverall !== null) lines.push(`Average Overall ${w.avgOverall.toFixed(1)} across rated finishes.`);
  if (w.episodes.datedInYear) lines.push(`Episodes ticked with that year’s date: ${w.episodes.datedInYear}.`);
  if (w.memoryCount) lines.push(`${w.memoryCount} titles sit in the memory lane — foggy or forgotten, never scored, never in a Wrapped number.`);
  return lines.join('\n');
}
