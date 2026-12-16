// ranks.js — pure taste scales and tier bands for the Ranks view. No DOM.
//
// A "scale" is one way of slicing the same scores you already gave:
//   overall    — the composite, using the active pillar preset (Settings)
//   emotional  — the love pillar alone (Enjoyment): how it felt
//   critic     — the craft pillar alone (weighted mean of the rest)
//   meaning    — the meaning pillar alone (Impact)
// Blank on a scale means "not scored there" — it lands in `unscored`, never
// in F (blank is never punished). Foggy/forgot titles get no tier on any
// scale and are counted separately as memory lane, like everywhere else.
import { itemOverall, pillarBreakdown, pillarShares, effectiveOverall } from './scoring.js';

export const TIER_BANDS = [
  { tier: 'S', min: 9 },
  { tier: 'A', min: 8 },
  { tier: 'B', min: 7 },
  { tier: 'C', min: 5 },
  { tier: 'D', min: 3 },
  { tier: 'F', min: 0 },
];

export function tierForScore(score) {
  if (score === null || score === undefined || Number.isNaN(+score)) return null;
  const s = +score;
  for (const band of TIER_BANDS) if (s >= band.min) return band.tier;
  return 'F';
}

export const SCALES = [
  {
    id: 'overall', label: 'Overall', pillar: null,
    desc: 'Everything blended with your active preset — the same number the wall and details show.',
  },
  {
    id: 'emotional', label: 'Emotional', pillar: 'love',
    desc: 'Enjoyment alone — how it actually felt to watch, craft and meaning aside.',
  },
  {
    id: 'critic', label: 'Critic', pillar: 'craft',
    desc: 'Craft alone — the weighted mean of every metric except Enjoyment and Impact.',
  },
  {
    id: 'meaning', label: 'Meaning', pillar: 'meaning',
    desc: 'Impact alone — what it left behind, however it was made.',
  },
];

export const scaleById = (id) => SCALES.find(s => s.id === id) || SCALES[0];

const round1 = (n) => Math.round(n * 10) / 10;

export function scaleScore(item, metrics, shares, scaleId) {
  const scale = scaleById(scaleId);
  if (!scale.pillar) return itemOverall(item, metrics, shares);
  return pillarBreakdown(item, metrics)[scale.pillar];
}

// buildRanks(state, scaleId) -> { scale, tiers, scored, unscored, memory, avg, median, top }
// tiers: fixed S..F bands (empty ones included so the board keeps its shape),
// each { tier, min, max, count, avg, items: [{ item, score, overall }] } sorted
// by score desc then title. `unscored` = no score on this scale (not memory
// lane); `memory` = foggy/forgot count, tierless by design. The caller passes
// the library it wants ranked (the view applies clean-mode filtering, as You does).
export function buildRanks(state, scaleId = 'overall') {
  const metrics = state?.metrics || [];
  const shares = pillarShares(state);
  const scale = scaleById(scaleId);
  const lib = state?.library || [];

  const byTier = new Map(TIER_BANDS.map(b => [b.tier, []]));
  const unscored = [];
  let memory = 0;
  const allScores = [];

  for (const item of lib) {
    if (item.foggy || item.forgot) { memory++; continue; }
    const score = scale.pillar ? scaleScore(item, metrics, shares, scale.id) : effectiveOverall(item, metrics, state);
    if (score === null || score === undefined) { unscored.push(item); continue; }
    const tier = tierForScore(score);
    byTier.get(tier).push({ item, score, overall: effectiveOverall(item, metrics, state) });
    allScores.push(score);
  }

  const tiers = TIER_BANDS.map((band, i) => {
    const items = byTier.get(band.tier).sort((a, b) =>
      b.score - a.score || String(a.item.title || '').localeCompare(String(b.item.title || '')));
    const avg = items.length ? round1(items.reduce((a, x) => a + x.score, 0) / items.length) : null;
    return {
      tier: band.tier,
      min: band.min,
      max: i === 0 ? 10 : TIER_BANDS[i - 1].min,
      count: items.length,
      avg,
      items,
    };
  });

  const sorted = [...allScores].sort((a, b) => a - b);
  const median = sorted.length
    ? round1(sorted.length % 2 ? sorted[(sorted.length - 1) / 2] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2)
    : null;
  const top = tiers.flatMap(t => t.items).sort((a, b) => b.score - a.score)[0] || null;

  return {
    scale,
    tiers,
    scored: allScores.length,
    unscored,
    memory,
    avg: allScores.length ? round1(allScores.reduce((a, b) => a + b, 0) / allScores.length) : null,
    median,
    top,
  };
}
