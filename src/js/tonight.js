// tonight.js — pure "what do I watch tonight?" buckets over the existing
// queue data. No schema, no fetching: episode progress, enrich pending
// counts, runtimes and memoryEnjoyment are already in the file. The view
// passes its clean-filtered library, exactly like You/Ranks do.
import { episodeProgress, nextUnwatched, episodeList } from './episodes.js';
import { pendingMetrics, enrichable } from './enrichProgress.js';

const addedAt = (i) => {
  if (typeof i.addedAt === 'number' && Number.isFinite(i.addedAt)) return i.addedAt;
  const n = +i.addedAt;
  if (Number.isFinite(n) && String(i.addedAt).trim() !== '') return n;
  const t = Date.parse(i.addedAt || '');
  return Number.isFinite(t) ? t : 0;
};

export function tonightBuckets(state) {
  const lib = state?.library || [];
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
    const watchedEps = episodeList(i).filter(e => e.watched)
      .sort((a, b) => String(b.watchedAt || '').localeCompare(String(a.watchedAt || '')) || (b.season - a.season) || (b.number - a.number));
    const lastRating = typeof watchedEps[0]?.rating === 'number' ? watchedEps[0].rating : null;
    cont.push({ item: i, next: nx, lastWatchedAt: prog.lastWatched?.at || '', pct: prog.pct, lastRating });
  }
  // Freshest first (momentum): most recently ticked on top, undated last.
  cont.sort((a, b) =>
    String(b.lastWatchedAt || '').localeCompare(String(a.lastWatchedAt || '')) ||
    String(a.item.title || '').localeCompare(String(b.item.title || '')));

  const start = lib
    .filter(i => !isMemory(i) && i.status === 'planning' && (i.watchNext || i.priority != null))
    .sort((a, b) => ((a.priority ?? 99) - (b.priority ?? 99))
      || ((+a.runtimeMinutes > 0 ? +a.runtimeMinutes : 9999) - (+b.runtimeMinutes > 0 ? +b.runtimeMinutes : 9999))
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
