import { test } from 'node:test';
import assert from 'node:assert/strict';
import { effectiveOverall, effectiveShares, focusCap, givenOverall, formatGiven, parseRatingNumber } from '../src/js/scoring.js';
import { suggestFocusMetrics, metricIdsFromNames } from '../src/js/focus.js';

const metrics = [
  { id: 'enjoyment', name: 'Enjoyment', weight: 1 },
  { id: 'story', name: 'Story', weight: 2 },
  { id: 'romance', name: 'Romance', weight: 1 },
  { id: 'impact', name: 'Impact', weight: 1 },
];
const state = { pillarPreset: 'balanced', metrics };

test('given overall: plain numbers and x/10 parse; memory lane has none', () => {
  assert.equal(parseRatingNumber('9.5'), 9.5);
  assert.equal(parseRatingNumber('9.5/10'), 9.5);
  assert.equal(givenOverall({ rating: '9.5/10' }), 9.5);
  assert.equal(givenOverall({ rating: '10/10', foggy: true }), null);
  assert.equal(formatGiven(9.5), '9.5/10');
  assert.equal(formatGiven(9), '9/10');
});

test('focus cap: a defining metric at 4 holds the measured score at 6', () => {
  const item = {
    scores: { enjoyment: 10, story: 10, romance: 4, impact: 10 },
    focusMetrics: ['romance'],
  };
  assert.equal(focusCap(item, metrics), 6);
  assert.equal(effectiveOverall(item, metrics, state), 6);
  const noFocus = { scores: item.scores, focusMetrics: [] };
  assert.ok(effectiveOverall(noFocus, metrics, state) >= 9); // equals the raw measured score
});

test('per-title preset changes measured shares; global used otherwise', () => {
  const item = { scores: { enjoyment: 10, story: 2, impact: 2 }, presetId: 'heart' };
  assert.deepEqual(effectiveShares(item, state), { love: 0.7, craft: 0.1, meaning: 0.2 });
  assert.equal(effectiveOverall(item, metrics, state), 7.6); // 10*.7 + 2*.1 + 2*.2
  assert.deepEqual(effectiveShares({ scores: {} }, state), { love: 0.5, craft: 0.3, meaning: 0.2 });
});

test('per-title custom preset uses the global custom slider shares', () => {
  const custom = { pillarPreset: 'balanced', pillarSharesCustom: { love: 70, craft: 20, meaning: 10 }, metrics };
  const item = { scores: { enjoyment: 10, story: 2, impact: 2 }, presetId: 'custom' };
  assert.deepEqual(effectiveShares(item, custom), { love: 0.7, craft: 0.2, meaning: 0.1 });
  assert.equal(effectiveOverall(item, metrics, custom), 7.6); // 10*.7 + 2*.2 + 2*.1
});

test('focus suggestions: genre heuristic and AI-name validation', () => {
  const item = { genres: ['Romance', 'Drama'], category: 'live-action movie' };
  assert.deepEqual(suggestFocusMetrics(item, metrics), ['romance']);
  assert.deepEqual(metricIdsFromNames(['Romance', 'Bogus', 'Story'], metrics), ['romance', 'story']);
  assert.deepEqual(suggestFocusMetrics({ genres: ['Western'] }, metrics), []);
});
