// compare.js — pure file-in comparison between your library and a friend's
// exported tierlist.json. Read-only: nothing is merged or written. Matching
// is tmdbId+type, then imdbId, then normalized title+year. Agreement is
// Pearson over Overall on co-rated titles ONLY (including unrated titles —
// the MAL Affinity inflation bug — would fake agreement). Foggy/forgot
// titles have no Overall on either side and never pair up.
import { itemOverall, pillarBreakdown, pillarShares } from './scoring.js';
import { tierForScore } from './ranks.js';

const round2 = (n) => Math.round(n * 100) / 100;
const keyTitle = (t) => String(t || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, ' ').trim();
const isMemory = (i) => !!(i.foggy || i.forgot);

function pearson(xs, ys) {
  const n = xs.length;
  if (n < 2) return null;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0, dx = 0, dy = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i] - mx) * (ys[i] - my);
    dx += (xs[i] - mx) ** 2;
    dy += (ys[i] - my) ** 2;
  }
  if (!dx || !dy) return null;
  return round2(num / Math.sqrt(dx * dy));
}

export function compareLibraries(mine, theirs) {
  const myMetrics = mine?.metrics || [];
  const theirMetrics = theirs?.metrics || [];
  const myShares = pillarShares(mine);
  const theirShares = pillarShares(theirs);
  const myLib = mine?.library || [];
  const theirLib = theirs?.library || [];

  const byTmdb = new Map(), byImdb = new Map(), byTitleYear = new Map();
  for (const t of theirLib) {
    if (t.tmdbId != null) byTmdb.set(`${t.type || ''}:${t.tmdbId}`, t);
    if (t.imdbId) byImdb.set(String(t.imdbId), t);
    byTitleYear.set(`${keyTitle(t.title)}|${t.year || ''}`, t);
  }
  const match = (m) => {
    if (m.tmdbId != null && byTmdb.has(`${m.type || ''}:${m.tmdbId}`)) return byTmdb.get(`${m.type || ''}:${m.tmdbId}`);
    if (m.imdbId && byImdb.has(String(m.imdbId))) return byImdb.get(String(m.imdbId));
    return byTitleYear.get(`${keyTitle(m.title)}|${m.year || ''}`) || null;
  };

  const usedTheir = new Set();
  const paired = [];
  const onlyMineRated = [];
  for (const m of myLib) {
    if (isMemory(m)) continue;
    const myOv = itemOverall(m, myMetrics, myShares);
    const t = match(m);
    if (t && !usedTheir.has(t.id)) usedTheir.add(t.id);
    else if (t) { /* already paired with another of mine — treat as unmatched */ }
    if (!t || !usedTheir.has(t.id) || isMemory(t)) {
      if (myOv !== null) onlyMineRated.push({ item: m, overall: myOv });
      continue;
    }
    const theirOv = itemOverall(t, theirMetrics, theirShares);
    if (myOv === null || theirOv === null) continue;
    paired.push({
      mine: m, theirs: t, myOverall: myOv, theirOverall: theirOv,
      diff: Math.round(Math.abs(myOv - theirOv) * 10) / 10,
      myPillars: pillarBreakdown(m, myMetrics),
      theirPillars: pillarBreakdown(t, theirMetrics),
    });
  }

  const onlyTheirsRated = theirLib
    .filter(t => !usedTheir.has(t.id) && !isMemory(t))
    .map(t => ({ item: t, overall: itemOverall(t, theirMetrics, theirShares) }))
    .filter(x => x.overall !== null)
    .sort((a, b) => b.overall - a.overall);

  const divergences = [...paired].sort((a, b) => b.diff - a.diff).slice(0, 10);
  const commonTop = paired
    .filter(p => tierForScore(p.myOverall) === 'S' || tierForScore(p.myOverall) === 'A')
    .filter(p => tierForScore(p.theirOverall) === 'S' || tierForScore(p.theirOverall) === 'A')
    .sort((a, b) => (b.myOverall + b.theirOverall) - (a.myOverall + a.theirOverall));

  return {
    paired,
    divergences,
    commonTop,
    onlyMineRated: onlyMineRated.sort((a, b) => b.overall - a.overall),
    onlyTheirsRated,
    pearson: pearson(paired.map(p => p.myOverall), paired.map(p => p.theirOverall)),
    meanAbsDiff: paired.length ? round2(paired.reduce((a, p) => a + p.diff, 0) / paired.length) : null,
    counts: {
      mineRated: myLib.filter(i => !isMemory(i) && itemOverall(i, myMetrics, myShares) !== null).length,
      theirsRated: theirLib.filter(i => !isMemory(i) && itemOverall(i, theirMetrics, theirShares) !== null).length,
      paired: paired.length,
    },
  };
}
