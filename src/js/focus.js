// focus.js — pure suggester for per-title focus metrics (the metrics that
// define a title and gate its Measured score via scoring.focusCap).
// Deterministic local heuristic from genres/category/title words; the AI
// path (detail view, owner-key OpenRouter only) proposes metric NAMES that
// the view validates against the real metric list before applying.
const GENRE_TO_METRIC = [
  [/romance/i, 'Romance'],
  [/horror/i, 'Horror'],
  [/comedy/i, 'Humor'],
  [/animation/i, 'Animation'],
  [/music/i, 'Music'],
  [/science fiction|sci-fi|fantasy/i, 'World'],
  [/thriller|mystery|crime/i, 'Grip'],
  [/history|war|documentary/i, 'Depth'],
];

export function suggestFocusMetrics(item, metrics) {
  if (!item || !metrics?.length) return [];
  const byName = new Map(metrics.map(m => [(m.name || '').toLowerCase(), m.id]));
  const wanted = [];
  const hayGen = (item.genres || []).join(' ');
  const hayCat = String(item.category || '');
  for (const [re, metricName] of GENRE_TO_METRIC) {
    if (re.test(hayGen) || re.test(hayCat)) {
      const id = byName.get(metricName.toLowerCase());
      if (id && !wanted.includes(id)) wanted.push(id);
    }
  }
  // Animated works live or die by their animation.
  if (/anim/i.test(hayCat) && byName.has('animation') && !wanted.includes(byName.get('animation'))) {
    wanted.push(byName.get('animation'));
  }
  return wanted.slice(0, 3);
}

// Validate AI-proposed metric names against the real metric list.
export function metricIdsFromNames(names, metrics) {
  const byName = new Map((metrics || []).map(m => [(m.name || '').toLowerCase(), m.id]));
  const out = [];
  for (const n of names || []) {
    const id = byName.get(String(n || '').trim().toLowerCase());
    if (id && !out.includes(id)) out.push(id);
  }
  return out.slice(0, 3);
}
