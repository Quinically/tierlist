// enrichProgress.js — pure bookkeeping for the enrichment setup.
// DOM-free like scoring.js so tests import it directly.
//
// An item is "fully enriched" when every current metric has been *reviewed*
// in the wizard. Reviewed is deliberately independent of the score value:
// a number, 'c' (conflicted) and empty (the show never attempted it, e.g.
// Berserk comedy) are all legitimate answers. Empty only means "not answered
// yet" while the metric is still unreviewed.

export const blankEnrich = () => ({ reviewed: {}, doneAt: '' });

export function ensureEnrich(item) {
  if (!item.enrich || typeof item.enrich !== 'object' || Array.isArray(item.enrich)) item.enrich = blankEnrich();
  if (!item.enrich.reviewed || typeof item.enrich.reviewed !== 'object' || Array.isArray(item.enrich.reviewed)) item.enrich.reviewed = {};
  if (typeof item.enrich.doneAt !== 'string') item.enrich.doneAt = '';
  return item.enrich;
}

export const isMetricReviewed = (item, metricId) => !!item?.enrich?.reviewed?.[metricId];

export function markMetricReviewed(item, metricId) {
  const e = ensureEnrich(item);
  e.reviewed[metricId] = true;
  return e;
}

export function unmarkMetricReviewed(item, metricId) {
  const e = ensureEnrich(item);
  delete e.reviewed[metricId];
  e.doneAt = '';
  return e;
}

export const pendingMetrics = (item, metrics) => (metrics || []).filter(m => !isMetricReviewed(item, m.id));

export const enrichable = (item) => !!item && !item.foggy && !item.forgot; // memory lane never gets metrics

export const isItemEnriched = (item, metrics) =>
  !!metrics?.length && enrichable(item) && pendingMetrics(item, metrics).length === 0;

export function enrichPct(item, metrics) {
  const total = metrics?.length || 0;
  if (!total) return 0;
  return Math.round((total - pendingMetrics(item, metrics).length) / total * 100);
}

// Library-level counts for the setup screen and Settings entry point.
export function enrichStats(library, metrics) {
  const list = (library || []).filter(enrichable);
  let done = 0, metricsDone = 0;
  for (const it of list) {
    const reviewed = (metrics || []).length - pendingMetrics(it, metrics).length;
    metricsDone += reviewed;
    if ((metrics || []).length && reviewed === metrics.length) done++;
  }
  return {
    items: list.length, done, remaining: list.length - done,
    pct: list.length ? Math.round(done / list.length * 100) : 0,
    metricsDone, metricsTotal: list.length * (metrics || []).length,
  };
}

// The enrichment queue: enrichable titles that still have open questions,
// library order, optionally continuing after a given title.
export function nextPendingItem(library, metrics, afterId = null) {
  const list = (library || []).filter(i => enrichable(i) && !isItemEnriched(i, metrics));
  if (!list.length) return null;
  if (!afterId) return list[0];
  const idx = list.findIndex(i => i.id === afterId);
  return idx === -1 ? list[0] : (list[idx + 1] || null);
}

// Media kind drives the wording of each question: anime asks about
// animation, a live-action series about effects and camera work, a film
// about staging. Category is the owner's field and wins; genres are the
// TMDB fallback.
export function mediaKind(item) {
  const cat = String(item?.category || '').toLowerCase();
  const genres = (item?.genres || []).map(g => String(g).toLowerCase());
  const animated = cat.includes('animated') || cat === 'anime' || genres.includes('animation');
  if (cat === 'anime') return 'anime';
  if (animated) return item?.type === 'movie' ? 'animated film' : 'animated series';
  return item?.type === 'movie' ? 'film' : 'series';
}

export const mediaLabel = (item) => ({
  anime: 'anime',
  'animated series': 'animated series',
  'animated film': 'animated film',
  series: 'series',
  film: 'film',
}[mediaKind(item)] || 'title');
