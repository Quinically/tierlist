import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  itemOverall, parseScoreInput, applyScoreInput, hasRatingSignal,
  ratingGap, conflictedCount, pillarBreakdown, pillarShares, PILLAR_PRESETS, normalizeShares,
  effectiveShares, sharePercents, effectiveOverall,
} from '../src/js/scoring.js';
import { normalizeStore, blankStore } from '../src/js/migrate.js';

const seed = JSON.parse(readFileSync(new URL('../seed/tierlist.json', import.meta.url)));
const store = normalizeStore(seed);
const metrics = store.metrics;
const m = (name) => metrics.find(x => x.name === name);

const item = (scores = {}, extra = {}) => ({ scores, foggy: false, forgot: false, rating: '', review: '', weights: {}, ...extra });

test('blank item has no Overall', () => {
  assert.equal(itemOverall(item({}), metrics), null);
});
test('constant scores produce that constant, whatever the weights', () => {
  const all7 = Object.fromEntries(metrics.map(x => [x.id, 7]));
  assert.equal(itemOverall(item(all7), metrics), 7);
});
test('missing pillar scores drop out and shares renormalize', () => {
  const onlyImpact = { [m('Impact').id]: 5 };
  assert.equal(itemOverall(item(onlyImpact), metrics), 5);
  const onlyStory = { [m('Story').id]: 6 };
  assert.equal(itemOverall(item(onlyStory), metrics), 6);
});
test('love and craft blend at stated pillar weights', () => {
  // Enjoyment 9 (love), Story 5 (craft): (9*0.5 + 5*0.3) / 0.8 = 7.5
  const it = item({ [m('Enjoyment').id]: 9, [m('Story').id]: 5 });
  assert.equal(itemOverall(it, metrics), 7.5);
});
test('conflicted cells never count as math but are counted for display', () => {
  const it = item({ [m('Story').id]: 'c', [m('Music').id]: 8 });
  assert.equal(itemOverall(it, metrics), 8);
  assert.equal(conflictedCount(it), 1);
  assert.equal(hasRatingSignal(it, metrics), true);
});
test('foggy and forgotten titles never get an Overall', () => {
  const all7 = Object.fromEntries(metrics.map(x => [x.id, 7]));
  assert.equal(itemOverall(item(all7, { foggy: true }), metrics), null);
  assert.equal(itemOverall(item(all7, { forgot: true }), metrics), null);
});
test('per-title weight overrides voice within craft', () => {
  const a = item({ [m('Story').id]: 9, [m('Music').id]: 1 });
  const b = item({ [m('Story').id]: 9, [m('Music').id]: 1 }, { weights: { [m('Music').id]: 0 } });
  assert.ok(itemOverall(b, metrics) > itemOverall(a, metrics));
});
test('parseScoreInput: clear, conflicted, clamped values, junk', () => {
  assert.deepEqual(parseScoreInput(''), { kind: 'clear' });
  assert.deepEqual(parseScoreInput('c'), { kind: 'conflicted' });
  assert.deepEqual(parseScoreInput('C'), { kind: 'conflicted' });
  assert.deepEqual(parseScoreInput('-1'), { kind: 'clear' });
  assert.deepEqual(parseScoreInput('9.34'), { kind: 'value', v: 9.3 });
  assert.deepEqual(parseScoreInput('99'), { kind: 'value', v: 10 });
  assert.equal(parseScoreInput('banana').kind, 'ignore');
});
test('applyScoreInput round-trips', () => {
  const it = item({});
  applyScoreInput(it, m('Story').id, '8.25');
  assert.equal(it.scores[m('Story').id], 8.3);
  applyScoreInput(it, m('Story').id, 'c');
  assert.equal(it.scores[m('Story').id], 'c');
  applyScoreInput(it, m('Story').id, '-1');
  assert.equal(m('Story').id in it.scores, false);
});
test('ratingGap flags 1.0+ disagreement only when both sides exist', () => {
  const all10 = Object.fromEntries(metrics.map(x => [x.id, 10]));
  const it = item(all10, { rating: '6/10' });
  assert.ok(Math.abs(ratingGap(it, metrics).gap) >= 1);
  assert.equal(ratingGap(item(all10), metrics), null);
});
test('pillarBreakdown splits love/craft/meaning', () => {
  const it = item({ [m('Enjoyment').id]: 9, [m('Story').id]: 7, [m('Impact').id]: 4 });
  const p = pillarBreakdown(it, metrics);
  assert.equal(p.love, 9);
  assert.equal(p.craft, 7);
  assert.equal(p.meaning, 4);
});
test('pillar presets reweight Overall without touching scores', () => {
  const it = item({ [m('Enjoyment').id]: 10, [m('Story').id]: 0 });
  // Balanced (default call): (10*.5 + 0*.3) / .8 = 6.25
  assert.equal(itemOverall(it, metrics), 6.3);
  // Critics: (10*.2 + 0*.6) / .8 = 2.5
  assert.equal(itemOverall(it, metrics, pillarShares({ pillarPreset: 'critics' })), 2.5);
  assert.deepEqual(pillarShares({ pillarPreset: 'critics' }), { love: 0.2, craft: 0.6, meaning: 0.2 });
  assert.deepEqual(pillarShares({}), { love: 0.5, craft: 0.3, meaning: 0.2 });
  assert.deepEqual(pillarShares({ pillarPreset: 'nope' }), { love: 0.5, craft: 0.3, meaning: 0.2 });
  assert.equal(PILLAR_PRESETS.critics.craft, 60);
});
test('custom shares normalize to 100 and drive Overall', () => {
  assert.deepEqual(normalizeShares({ love: 10, craft: 60, meaning: 20 }), { love: 11, craft: 67, meaning: 22 });
  assert.deepEqual(normalizeShares({ love: 0, craft: 0, meaning: 0 }), { love: 50, craft: 30, meaning: 20 });
  assert.deepEqual(normalizeShares({ love: -20, craft: 60, meaning: 20 }), { love: 0, craft: 75, meaning: 25 }); // negatives clamp, never negative %
  const summed = normalizeShares({ love: 33, craft: 33, meaning: 33 });
  assert.equal(summed.love + summed.craft + summed.meaning, 100);
  const st = { pillarPreset: 'custom', pillarSharesCustom: { love: 25, craft: 50, meaning: 25 } };
  assert.deepEqual(pillarShares(st), { love: 0.25, craft: 0.5, meaning: 0.25 });
  const it = item({ [m('Enjoyment').id]: 8, [m('Story').id]: 4 });
  assert.equal(itemOverall(it, metrics, pillarShares(st)), 5.3); // (8*.25 + 4*.5) / .75 = 5.33
});
test('per-title pizza shares override preset, junk falls back, migrate cleans', () => {
  const st = { pillarPreset: 'balanced', pillarSharesCustom: { love: 50, craft: 30, meaning: 20 } };
  const tuned = item({ [m('Enjoyment').id]: 8, [m('Story').id]: 4 }, { pillarShares: { love: 25, craft: 50, meaning: 25 } });
  assert.deepEqual(sharePercents(tuned, st), { love: 25, craft: 50, meaning: 25 });
  assert.equal(effectiveOverall(tuned, metrics, st), 5.3); // same math as global custom above
  const untuned = item({ [m('Enjoyment').id]: 8, [m('Story').id]: 4 }, { presetId: 'critics' });
  assert.deepEqual(sharePercents(untuned, st), { love: 20, craft: 60, meaning: 20 }); // preset default when pizza untouched
  const junk = item({}, { pillarShares: { love: 'x', craft: 0, meaning: 0 } });
  assert.deepEqual(effectiveShares(junk, st), { love: 0.5, craft: 0.3, meaning: 0.2 });
  const stored = normalizeStore({ ...blankStore(), library: [item({}, { id: 't1', type: 'tv', pillarShares: { love: 10, craft: 10, meaning: 80 } })] });
  assert.deepEqual(stored.library[0].pillarShares, { love: 10, craft: 10, meaning: 80 });
  const junkStored = normalizeStore({ ...blankStore(), library: [item({}, { id: 't2', type: 'tv', pillarShares: { love: 'x' } })] });
  assert.equal(junkStored.library[0].pillarShares, null);
});
test('custom preset survives migration, junk falls back to balanced', () => {
  const good = normalizeStore({ ...blankStore(), pillarPreset: 'custom', pillarSharesCustom: { love: 10, craft: 70, meaning: 20 } });
  assert.equal(good.pillarPreset, 'custom');
  assert.deepEqual(good.pillarSharesCustom, { love: 10, craft: 70, meaning: 20 });
  const junk = normalizeStore({ ...blankStore(), pillarPreset: 'nope', pillarSharesCustom: { love: 'x' } });
  assert.equal(junk.pillarPreset, 'balanced');
  assert.equal(junk.pillarSharesCustom.love + junk.pillarSharesCustom.craft + junk.pillarSharesCustom.meaning, 100);
});
test('foggy firewall holds under every preset', () => {
  const all10 = Object.fromEntries(metrics.map(x => [x.id, 10]));
  for (const id of Object.keys(PILLAR_PRESETS)) {
    assert.equal(itemOverall(item(all10, { foggy: true }), metrics, pillarShares({ pillarPreset: id })), null);
  }
});
test('blankStore produces a loadable empty store', () => {
  const b = normalizeStore(JSON.parse(JSON.stringify(blankStore())));
  assert.equal(b.library.length, 0);
  assert.ok(b.metrics.length >= 14);
  assert.ok(b.phases.length >= 5);
});
