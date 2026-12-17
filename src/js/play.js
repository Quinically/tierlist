// play.js — pure selectors for the Play arcade (#/play). Guesses live in
// the view's session state only; nothing here writes to the store. The one
// deliberate write path (c-Docket verdicts) goes through the same score /
// enrich-review helpers the detail view uses.
import { pillarBreakdown, effectiveOverall } from './scoring.js';
import { isMetricReviewed } from './enrichProgress.js';

const isMemory = (i) => !!(i.foggy || i.forgot);
const hasArt = (i) => !!(i.image || i.backdrop);

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
export const seededOrder = (items, seed) =>
  [...items].sort((a, b) => hashStr(`${seed}|${a.id}`) - hashStr(`${seed}|${b.id}`));

// Today's blind deck: memory-lane titles first (the Séance's whole point),
// filled with scored titles so a small memory lane still deals five cards.
// Deterministic per calendar date — same five all day, new five tomorrow.
export function seanceDeck(state, dateStr) {
  const metrics = state?.metrics || [];
  const lib = (state?.library || []).filter(hasArt);
  const memory = lib.filter(isMemory);
  const scored = lib.filter(i => !isMemory(i) && effectiveOverall(i, metrics, state) !== null);
  const deck = seededOrder(memory, dateStr).slice(0, 5);
  if (deck.length < 5) deck.push(...seededOrder(scored.filter(i => !deck.includes(i)), dateStr).slice(0, 5 - deck.length));
  return deck;
}

export function seanceTruth(item, state) {
  const metrics = state?.metrics || [];
  if (item.foggy) return { kind: 'foggy', label: 'Foggy — rewatch to rate', value: item.memoryEnjoyment ?? null, overall: null, pillars: pillarBreakdown(item, metrics) };
  if (item.forgot) return { kind: 'forgot', label: 'Forgot — blank slate', value: item.memoryEnjoyment ?? null, overall: null, pillars: pillarBreakdown(item, metrics) };
  const overall = effectiveOverall(item, metrics, state);
  return { kind: 'scored', label: 'You scored this', value: overall, overall, pillars: pillarBreakdown(item, metrics) };
}

// Every conflicted (c) cell, in metric order per title. Memory lane excluded.
export function cDocketQueue(state) {
  const metrics = state?.metrics || [];
  const out = [];
  for (const item of state?.library || []) {
    if (isMemory(item)) continue;
    for (const metric of metrics) {
      const v = item.scores?.[metric.id];
      if (typeof v === 'string' && /^c$/i.test(v) && !isMetricReviewed(item, metric.id)) out.push({ item, metric });
    }
  }
  return out;
}
