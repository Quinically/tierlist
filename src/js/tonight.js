// tonight.js — pure "what do I watch tonight?" buckets over the existing
// queue data. No schema, no fetching: episode progress, enrich pending
// counts, runtimes and memoryEnjoyment are already in the file. The view
// passes its clean-filtered library, exactly like You/Ranks do.
import { episodeProgress, nextUnwatched } from './episodes.js';
import { pendingMetrics, enrichable } from './enrichProgress.js';

const addedAt = (i) => {
  const t = Date.parse(i.addedAt || '');
  return Number.isFinite(t) ? t : 0;
};

export function tonightBuckets(state) {
  const lib = state?.library || [];
  const metrics = state?.metrics || [];

  const cont = [];
  for (const i of lib) {
    if (i.type !== 'tv' || !['watching', 'paused', 'scattered', 'rewatching'].includes(i.status)) continue;
    const nx = nextUnwatched(i);
    if (!nx) continue;
    const prog = episodeProgress(i);
    cont.push({ item: i, next: nx, lastWatchedAt: prog.lastWatched?.at || '', pct: prog.pct });
  }
  // Stalest first: oldest last-watched (undated last), then title.
  cont.sort((a, b) =>
    (a.lastWatchedAt || '9999').localeCompare(b.lastWatchedAt || '9999') ||
    String(a.item.title || '').localeCompare(String(b.item.title || '')));

  const start = lib
    .filter(i => i.status === 'planning' && (i.watchNext || i.priority != null))
    .sort((a, b) => ((a.priority ?? 99) - (b.priority ?? 99)) || (addedAt(a) - addedAt(b)));

  const oneSitting = [];
  for (const i of lib) {
    if (i.foggy || i.forgot) continue;
    if (i.type === 'tv') {
      const prog = episodeProgress(i);
      const left = prog.known - prog.watched;
      if (prog.watched > 0 && left > 0 && left <= 3 && ['watching', 'paused', 'scattered'].includes(i.status)) {
        oneSitting.push({ item: i, minutes: null, episodesLeft: left });
      }
    } else if (['planning', 'watching'].includes(i.status) || i.watchNext) {
      const rt = +i.runtimeMinutes;
      if (Number.isFinite(rt) && rt > 0 && rt <= 180) oneSitting.push({ item: i, minutes: rt, episodesLeft: null });
    }
  }
  oneSitting.sort((a, b) => ((a.minutes ?? 999) - (b.minutes ?? 999)) || String(a.item.title || '').localeCompare(String(b.item.title || '')));

  const finishSoon = lib
    .filter(i => enrichable(i) && i.status !== 'planning')
    .map(i => ({ item: i, pending: pendingMetrics(i, metrics).length }))
    .filter(x => x.pending >= 1 && x.pending <= 2)
    .sort((a, b) => a.pending - b.pending || String(a.item.title || '').localeCompare(String(b.item.title || '')));

  const rewatchMemory = lib
    .filter(i => i.foggy || i.forgot)
    .sort((a, b) => ((b.memoryEnjoyment ?? -1) - (a.memoryEnjoyment ?? -1)) || String(a.title || '').localeCompare(String(b.title || '')));

  return { continue: cont, start, oneSitting, finishSoon, rewatchMemory };
}
