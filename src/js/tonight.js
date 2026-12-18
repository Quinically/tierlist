// tonight.js — pure "what do I watch tonight?" buckets over the existing
// queue data. No schema, no fetching: episode progress, enrich pending
// counts, runtimes and memoryEnjoyment are already in the file. The view
// passes its clean-filtered library, exactly like You/Ranks do.
import { episodeProgress, nextUnwatched, episodeList, epDisplaySeason } from './episodes.js';
import { givenOverall, effectiveOverall } from './scoring.js';
import { pendingMetrics, enrichable } from './enrichProgress.js';

const addedAt = (i) => {
  if (typeof i.addedAt === 'number' && Number.isFinite(i.addedAt)) return i.addedAt;
  const n = +i.addedAt;
  if (Number.isFinite(n) && String(i.addedAt).trim() !== '') return n;
  const t = Date.parse(i.addedAt || '');
  return Number.isFinite(t) ? t : 0;
};

const startEstimate = (i) => {
  const rt = +i.runtimeMinutes;
  if (!Number.isFinite(rt) || rt <= 0) return 9999;
  if (i.type !== 'tv') return rt;
  const known = episodeProgress(i).known || 0;
  return known > 0 ? rt * known : 9999;
};

// Hero candidate from the FULL Continue pool (never a pre-sliced shortlist):
// freshest-rated recent (<=14 floored days) > undated highly-rated >
// stale-but-loved (>=8 even if old). Returns { entry, tier } or null.
export function heroContinueCandidate(b, now = Date.now()) {
  const cont = b?.continue || [];
  const ageDays = (iso) => {
    const t = Date.parse(iso || '');
    return Number.isFinite(t) ? Math.max(0, Math.floor((now - t) / 86400000)) : Infinity;
  };
  const byRating = (a, bb) => ((bb.lastRating ?? -1) - (a.lastRating ?? -1)) || String(bb.lastWatchedAt || '').localeCompare(String(a.lastWatchedAt || ''));
  const fresh = cont.filter(x => x.lastWatchedAt && ageDays(x.lastWatchedAt) >= 0 && ageDays(x.lastWatchedAt) <= 14).sort(byRating)[0];
  if (fresh) return { entry: fresh, tier: 'fresh' };
  const undatedHot = cont.filter(x => !Number.isFinite(Date.parse(x.lastWatchedAt || '')) && (x.lastRating ?? -1) >= 8).sort(byRating)[0];
  if (undatedHot) return { entry: undatedHot, tier: 'undatedHot' };
  const staleHot = cont.filter(x => Number.isFinite(Date.parse(x.lastWatchedAt || '')) && ageDays(x.lastWatchedAt) > 14 && (x.lastRating ?? -1) >= 8).sort(byRating)[0];
  if (staleHot) return { entry: staleHot, tier: 'staleHot' };
  return null;
}

// Tonight row visibility: freshest 3 dated, then best undated, then
// best stale-but-loved — so runners-up in those tiers stay visible at
// library scale instead of being rationed out by a plain date-desc top-N.
export function continueRowSelection(cont, max = 6, now = Date.now()) {
  const out = [];
  const seen = new Set();
  const take = (x) => {
    if (x && !seen.has(x.item.id) && out.length < max) { seen.add(x.item.id); out.push(x); }
  };
  const byRating = (a, b) => ((b.lastRating ?? -1) - (a.lastRating ?? -1)) || String(b.lastWatchedAt || '').localeCompare(String(a.lastWatchedAt || ''));
  const dated = (cont || []).filter(x => Number.isFinite(Date.parse(x.lastWatchedAt || '')));
  const undated = (cont || []).filter(x => !Number.isFinite(Date.parse(x.lastWatchedAt || '')));
  dated.slice(0, 3).forEach(take);
  [...undated].sort(byRating).slice(0, 1).forEach(take);
  cont.filter(x => {
    const t = Date.parse(x.lastWatchedAt || '');
    return Number.isFinite(t) && Math.floor((now - t) / 86400000) > 14;
  }).sort(byRating).slice(0, 1).forEach(take);
  // Fill by rating, not date order: a second undated/stale 9 beats the
  // fourth dated 5 for the last slot.
  [...(cont || [])].filter(x => !seen.has(x.item.id)).sort(byRating).forEach(take);
  return out;
}

export function tonightBuckets(state, { dismissedIds = [] } = {}) {
  const dismissed = new Set(dismissedIds);
  const lib = (state?.library || []).filter(i => !dismissed.has(i.id));
  const metrics = state?.metrics || [];
  const isMemory = (i) => !!(i.foggy || i.forgot);
  // Each helper sorts/scans internally — compute once per title per render.
  const progCache = new Map(), nextCache = new Map();
  const progOf = (i) => { if (!progCache.has(i.id)) progCache.set(i.id, episodeProgress(i)); return progCache.get(i.id); };
  const nextOf = (i) => { if (!nextCache.has(i.id)) nextCache.set(i.id, nextUnwatched(i)); return nextCache.get(i.id); };

  const cont = [];
  for (const i of lib) {
    if (isMemory(i) || i.type !== 'tv' || !['watching', 'paused', 'scattered', 'rewatching'].includes(i.status)) continue;
    const nx = nextOf(i);
    if (!nx) continue;
    const prog = progOf(i);
    const allWatched = episodeList(i).filter(e => e.watched);
    const regularWatched = allWatched.some(e => epDisplaySeason(e) >= 1)
      ? allWatched.filter(e => epDisplaySeason(e) >= 1) : allWatched;
    const watchedEps = [...regularWatched]
      .sort((a, b) => String(b.watchedAt || '').localeCompare(String(a.watchedAt || '')) || (b.season - a.season) || (b.number - a.number));
    const lastEpRating = watchedEps.find(e => typeof e.rating === 'number')?.rating ?? null;
    const lastRating = lastEpRating ?? givenOverall(i) ?? effectiveOverall(i, metrics, state);
    cont.push({ item: i, next: nx, lastWatchedAt: prog.lastWatched?.at || '', pct: prog.pct, lastRating, lastEpRating });
  }
  // Freshest first (momentum): most recently ticked on top, undated last.
  cont.sort((a, b) =>
    String(b.lastWatchedAt || '').localeCompare(String(a.lastWatchedAt || '')) ||
    String(a.item.title || '').localeCompare(String(b.item.title || '')));

  const start = lib
    .filter(i => !isMemory(i) && i.status === 'planning' && (i.watchNext || i.priority != null))
    .sort((a, b) => ((a.priority ?? 99) - (b.priority ?? 99))
      || (startEstimate(a) - startEstimate(b))
      || (addedAt(b) - addedAt(a)));

  const oneSitting = [];
  for (const i of lib) {
    if (isMemory(i)) continue;
    if (i.type === 'tv') {
      const prog = progOf(i);
      const left = prog.known - prog.watched;
      if (prog.watched > 0 && left > 0 && left <= 3 && ['watching', 'paused', 'scattered', 'rewatching'].includes(i.status)) {
        const rt = +i.runtimeMinutes;
        oneSitting.push({ item: i, minutes: null, episodesLeft: left, sortMinutes: left * (Number.isFinite(rt) && rt > 0 ? rt : 45) });
      }
    } else if (['planning', 'watching'].includes(i.status)) {
      const rt = +i.runtimeMinutes;
      if (Number.isFinite(rt) && rt > 0 && rt <= 180) oneSitting.push({ item: i, minutes: rt, episodesLeft: null, sortMinutes: rt });
    }
  }
  oneSitting.sort((a, b) => ((a.sortMinutes ?? 999) - (b.sortMinutes ?? 999)) || String(a.item.title || '').localeCompare(String(b.item.title || '')));

  const finishSoon = lib
    .filter(i => enrichable(i) && i.status !== 'planning' && i.status !== 'dropped')
    .map(i => ({ item: i, pending: pendingMetrics(i, metrics).length }))
    .filter(x => x.pending >= 1 && x.pending <= 2)
    .sort((a, b) => a.pending - b.pending || String(a.item.title || '').localeCompare(String(b.item.title || '')));

  const rewatchMemory = lib
    .filter(i => (i.foggy || i.forgot) && i.status !== 'dropped')
    .sort((a, b) => ((b.memoryEnjoyment ?? -1) - (a.memoryEnjoyment ?? -1)) || String(a.title || '').localeCompare(String(b.title || '')));

  return { continue: cont, start, oneSitting, finishSoon, rewatchMemory };
}
