// scoring.js — pure math for your rating system. No DOM, no state.
// Overall = love 50 (Enjoyment) + craft 30 (weighted mean of the rest) + meaning 20 (Impact).
// A pillar with no scores drops out and its share is redistributed.
// Blank is never punished. 'c' (conflicted) counts as a scored cell for display but never as math.

export const PILLAR_LOVE = 0.5;
export const PILLAR_CRAFT = 0.3;
export const PILLAR_MEAN = 0.2;

// Named pillar-share presets (percents). The active one lives on the store as
// `pillarPreset`; `pillarShares(state)` resolves it to fractions. Default is
// the original Balanced 50/30/20, so stores without a preset are unchanged.
export const PILLAR_PRESETS = {
  balanced: { label: 'Balanced', love: 50, craft: 30, meaning: 20 },
  critics: { label: 'Critics', love: 20, craft: 60, meaning: 20 },
  heart: { label: 'Heart', love: 70, craft: 10, meaning: 20 },
  meaning: { label: 'Meaning-led', love: 30, craft: 20, meaning: 50 },
  custom: { label: 'Custom', love: 50, craft: 30, meaning: 20 },
};

// Normalize raw slider values to integer percents summing to exactly 100
// (rounding drift lands on the largest share). All-zero falls back to Balanced.
export function normalizeShares(raw) {
  const l = Math.max(0, +raw?.love), c = Math.max(0, +raw?.craft), m = Math.max(0, +raw?.meaning);
  if (![l, c, m].every(Number.isFinite)) return { love: 50, craft: 30, meaning: 20 };
  const sum = l + c + m;
  if (!(sum > 0)) return { love: 50, craft: 30, meaning: 20 };
  const out = {
    love: Math.round((l / sum) * 100),
    craft: Math.round((c / sum) * 100),
    meaning: Math.round((m / sum) * 100),
  };
  const drift = 100 - (out.love + out.craft + out.meaning);
  if (drift !== 0) {
    const entries = [['love', l], ['craft', c], ['meaning', m]].sort((a, b) => b[1] - a[1]);
    out[entries[0][0]] += drift;
  }
  return out;
}

export function pillarShares(state) {
  if (state?.pillarPreset === 'custom') {
    const c = state.pillarSharesCustom || {};
    const l = +c.love, cr = +c.craft, me = +c.meaning;
    const sum = l + cr + me;
    if ([l, cr, me].every(Number.isFinite) && sum > 0) {
      return { love: l / sum, craft: cr / sum, meaning: me / sum };
    }
  }
  const p = (state && PILLAR_PRESETS[state.pillarPreset]) || PILLAR_PRESETS.balanced;
  return { love: p.love / 100, craft: p.craft / 100, meaning: p.meaning / 100 };
}

export function effWeight(item, metric) {
  const o = item?.weights?.[metric.id];
  if (o !== null && o !== undefined && o !== '' && !Number.isNaN(+o)) return Math.max(0, +o);
  const g = +metric.weight;
  return Number.isNaN(g) || g < 0 ? 1 : g;
}

const num = (scores, metricId) => {
  const v = scores?.[metricId];
  return v === null || v === undefined || (typeof v === 'string' && !v.trim()) || Number.isNaN(+v) ? null : +v;
};

export function itemOverall(item, metrics, shares) {
  if (!item) return null;
  if (item.foggy || item.forgot) return null; // memory lane: never a real rating
  const ejId = metrics.find(m => (m.name || '').toLowerCase() === 'enjoyment')?.id ?? null;
  const imId = metrics.find(m => (m.name || '').toLowerCase() === 'impact')?.id ?? null;
  const scores = item.scores || {};
  const love = ejId ? num(scores, ejId) : null;
  const meaning = imId ? num(scores, imId) : null;
  let craftNum = 0, craftDen = 0;
  for (const m of metrics) {
    if (m.id === ejId || m.id === imId) continue;
    const v = num(scores, m.id);
    if (v === null) continue;
    const w = effWeight(item, m);
    craftNum += v * w; craftDen += w;
  }
  const craft = craftDen > 0 ? craftNum / craftDen : null;
  const sh = shares || { love: PILLAR_LOVE, craft: PILLAR_CRAFT, meaning: PILLAR_MEAN };
  const parts = [[love, sh.love], [craft, sh.craft], [meaning, sh.meaning]].filter(([v]) => v !== null);
  if (!parts.length) return null;
  const total = parts.reduce((a, [, w]) => a + w, 0);
  return Math.round((parts.reduce((a, [v, w]) => a + v * w, 0) / total) * 10) / 10;
}

export function pillarBreakdown(item, metrics) {
  if (!item || item.foggy || item.forgot) return { love: null, craft: null, meaning: null };
  const ejId = metrics.find(m => (m.name || '').toLowerCase() === 'enjoyment')?.id ?? null;
  const imId = metrics.find(m => (m.name || '').toLowerCase() === 'impact')?.id ?? null;
  const scores = item.scores || {};
  let craftNum = 0, craftDen = 0;
  for (const m of metrics) {
    if (m.id === ejId || m.id === imId) continue;
    const v = num(scores, m.id);
    if (v === null) continue;
    const w = effWeight(item, m);
    craftNum += v * w; craftDen += w;
  }
  return {
    love: ejId ? num(scores, ejId) : null,
    craft: craftDen > 0 ? Math.round((craftNum / craftDen) * 10) / 10 : null,
    meaning: imId ? num(scores, imId) : null,
  };
}

export function scoredMetricCount(item) {
  if (!item?.scores) return 0;
  return Object.values(item.scores).filter(v => v !== null && v !== '' && v !== undefined && !Number.isNaN(+v)).length;
}

// Metric cell entry: '' → clear · 'c' → conflicted · -1 → clear · 0–10 → score · anything else ignored
export function parseScoreInput(raw) {
  const v = String(raw ?? '').trim();
  if (v === '') return { kind: 'clear' };
  if (/^c$/i.test(v)) return { kind: 'conflicted' };
  const n = Number(v);
  if (!Number.isFinite(n)) return { kind: 'ignore' };
  if (n < 0) return { kind: 'clear' };
  return { kind: 'value', v: Math.round(Math.max(0, Math.min(10, n)) * 10) / 10 };
}

export function applyScoreInput(item, metricId, raw) {
  if (!item.scores) item.scores = {};
  const r = parseScoreInput(raw);
  if (r.kind === 'clear') delete item.scores[metricId];
  else if (r.kind === 'conflicted') item.scores[metricId] = 'c';
  else if (r.kind === 'value') item.scores[metricId] = r.v;
  return r.kind;
}

export function conflictedCount(item) {
  if (!item?.scores) return 0;
  return Object.values(item.scores).filter(x => typeof x === 'string' && /^c$/i.test(x)).length;
}

export function parseRatingNumber(str = '') {
  const s = String(str ?? '').trim();
  if (!s) return null;
  if (/^beyond(\s+perfect|\s+10|\+)?$/i.test(s)) return 10;
  if (/^shit(\s+0)?$/i.test(s)) return 2;
  const m = s.match(/(\d+(?:\.\d+)?)\s*\/\s*10/);
  if (m) return Math.max(0, Math.min(10, parseFloat(m[1])));
  const bare = s.match(/^(\d+(?:\.\d+)?)$/);
  return bare ? Math.max(0, Math.min(10, parseFloat(bare[1]))) : null;
}

// The Given score: the owner's own gut overall ("just shy of 10"), stored
// canonically in item.rating as "9.5/10". Memory lane has no Given either.
export function givenOverall(item) {
  if (!item || item.foggy || item.forgot) return null;
  return parseRatingNumber(item.rating);
}

export function formatGiven(n) {
  if (n === null || n === undefined || !Number.isFinite(+n)) return '';
  const v = Math.round(Math.max(0, Math.min(10, +n)) * 10) / 10;
  return `${Number.isInteger(v) ? v : v.toFixed(1)}/10`;
}

// Per-title preset: item.presetId ('' = global store preset) picks the
// pillar shares for THIS title only; custom falls back to the global shares.
// item.pillarShares (percents, the tuned "pizza") overrides both when valid.
export function effectiveShares(item, state) {
  const own = item?.pillarShares;
  if (own && typeof own === 'object') {
    const l = +own.love, cr = +own.craft, m = +own.meaning;
    const sum = l + cr + m;
    if ([l, cr, m].every(Number.isFinite) && sum > 0) {
      const n = normalizeShares(own);
      return { love: n.love / 100, craft: n.craft / 100, meaning: n.meaning / 100 };
    }
  }
  const id = item?.presetId;
  if (id === 'custom') {
    const c = state?.pillarSharesCustom || {};
    const l = +c.love, cr = +c.craft, m = +c.meaning;
    const sum = l + cr + m;
    if ([l, cr, m].every(Number.isFinite) && sum > 0) return { love: l / sum, craft: cr / sum, meaning: m / sum };
    return pillarShares(state);
  }
  if (id && PILLAR_PRESETS[id]) {
    const p = PILLAR_PRESETS[id];
    return { love: p.love / 100, craft: p.craft / 100, meaning: p.meaning / 100 };
  }
  return pillarShares(state);
}

// Effective shares as integer percents summing to 100 — for the pizza visual.
export function sharePercents(item, state) {
  const e = effectiveShares(item, state);
  return normalizeShares({ love: e.love * 100, craft: e.craft * 100, meaning: e.meaning * 100 });
}

// Focus cap: metrics the owner marks as defining this title gate the
// Measured score — a romance-focused anime with Romance at 4 cannot
// measure above 6, however perfect everything else is. Cap = min + 2.
export function focusCap(item, metrics) {
  const known = new Set((metrics || []).map(m => m.id));
  const ids = (Array.isArray(item?.focusMetrics) ? item.focusMetrics : []).filter(id => known.has(id));
  if (!ids.length) return null;
  const vals = ids.map(id => num(item.scores || {}, id)).filter(v => v !== null);
  return vals.length ? Math.round((Math.min(...vals) + 2) * 10) / 10 : null;
}

// The Measured score used app-wide: per-title preset shares, focus-capped.
export function effectiveOverall(item, metrics, state) {
  const base = itemOverall(item, metrics, effectiveShares(item, state));
  if (base === null) return null;
  const cap = focusCap(item, metrics);
  return cap === null ? base : Math.round(Math.min(base, cap) * 10) / 10;
}

// Which pillar a metric feeds: exact names only, like the Overall math.
export function pillarOfMetric(metric) {
  const n = (metric?.name || '').toLowerCase();
  if (n === 'enjoyment') return 'love';
  if (n === 'impact') return 'meaning';
  return 'craft';
}

export function ratingGap(item, metrics, shares) {
  if (!item || item.foggy || item.forgot) return null;
  const raw = itemOverall(item, metrics, shares);
  const cap = focusCap(item, metrics);
  const ov = raw === null ? null : (cap === null ? raw : Math.round(Math.min(raw, cap) * 10) / 10);
  const mk = parseRatingNumber(item.rating);
  if (ov === null || mk === null) return null;
  const gap = Math.round((mk - ov) * 10) / 10;
  return Math.abs(gap) >= 1.0 ? { ov, mk, gap } : null;
}

export function hasRatingSignal(item, metrics, shares) {
  if (!item) return false;
  if (itemOverall(item, metrics, shares) !== null) return true;
  if (item.scores && Object.keys(item.scores).length) return true;
  if (parseRatingNumber(item.rating) !== null) return true;
  if ((item.review || '').trim()) return true;
  return false;
}
