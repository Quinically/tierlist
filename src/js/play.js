// play.js — pure selectors for the Play arcade (#/play). Guesses live in
// the view's session state only; nothing here writes to the store. The one
// deliberate write path (c-Docket verdicts) goes through the same score /
// enrich-review helpers the detail view uses.
import { itemOverall, pillarBreakdown, pillarShares, PILLAR_PRESETS } from './scoring.js';

const round1 = (n) => Math.round(n * 10) / 10;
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
  const shares = pillarShares(state);
  const lib = (state?.library || []).filter(hasArt);
  const memory = lib.filter(isMemory);
  const scored = lib.filter(i => !isMemory(i) && itemOverall(i, metrics, shares) !== null);
  const deck = seededOrder(memory, dateStr).slice(0, 5);
  if (deck.length < 5) deck.push(...seededOrder(scored.filter(i => !deck.includes(i)), dateStr).slice(0, 5 - deck.length));
  return deck;
}

export function seanceTruth(item, state) {
  const metrics = state?.metrics || [];
  if (item.foggy) return { kind: 'foggy', label: 'Foggy — rewatch to rate', value: item.memoryEnjoyment ?? null, overall: null, pillars: pillarBreakdown(item, metrics) };
  if (item.forgot) return { kind: 'forgot', label: 'Forgot — blank slate', value: item.memoryEnjoyment ?? null, overall: null, pillars: pillarBreakdown(item, metrics) };
  const overall = itemOverall(item, metrics, pillarShares(state));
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
      if (typeof v === 'string' && /^c$/i.test(v)) out.push({ item, metric });
    }
  }
  return out;
}

// Preset Gauntlet pool: all three pillars present, and the Overall spread
// across the named presets is at least 1.5 with a unique maximum.
export function gauntletPool(state) {
  const metrics = state?.metrics || [];
  const presetIds = ['balanced', 'heart', 'critics', 'meaning'];
  const out = [];
  for (const item of state?.library || []) {
    if (isMemory(item)) continue;
    const p = pillarBreakdown(item, metrics);
    if (p.love === null || p.craft === null || p.meaning === null) continue;
    const scores = {};
    for (const id of presetIds) {
      const pr = PILLAR_PRESETS[id];
      scores[id] = itemOverall(item, metrics, { love: pr.love / 100, craft: pr.craft / 100, meaning: pr.meaning / 100 });
    }
    const vals = Object.entries(scores);
    const best = vals.reduce((a, b) => (b[1] > a[1] ? b : a));
    const spread = round1(Math.max(...vals.map(v => v[1])) - Math.min(...vals.map(v => v[1])));
    const tied = vals.filter(([, v]) => Math.abs(v - best[1]) < 0.05).length > 1;
    if (spread >= 1.5 && !tied) out.push({ item, scores, bestPresetId: best[0], spread });
  }
  return out;
}

export const gauntletDeck = (state, dateStr, n = 5) => seededOrder(gauntletPool(state), dateStr).slice(0, n);
