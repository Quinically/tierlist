import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tierForScore, scaleScore, buildRanks } from '../src/js/ranks.js';
import { pillarShares } from '../src/js/scoring.js';

const metrics = [
  { id: 'enjoyment', name: 'Enjoyment', weight: 1 },
  { id: 'story', name: 'Story', weight: 2 },
  { id: 'impact', name: 'Impact', weight: 1 },
];

const masterpiece = { id: 'm', title: 'Masterpiece', scores: { enjoyment: 9, story: 9, impact: 9 } };
const lovedMess = { id: 'l', title: 'Loved Mess', scores: { enjoyment: 10, story: 2, impact: 2 } };
const noImpact = { id: 'n', title: 'No Impact', scores: { enjoyment: 8, story: 8 } };
const blank = { id: 'b', title: 'Blank', scores: {} };
const foggy = { id: 'f', title: 'Foggy', foggy: true, scores: { enjoyment: 10, story: 10, impact: 10 } };

const state = { metrics, pillarPreset: 'balanced', library: [masterpiece, lovedMess, noImpact, blank, foggy] };

test('tier bands: fixed edges, null stays tierless', () => {
  assert.equal(tierForScore(10), 'S');
  assert.equal(tierForScore(9), 'S');
  assert.equal(tierForScore(8.9), 'A');
  assert.equal(tierForScore(8), 'A');
  assert.equal(tierForScore(7), 'B');
  assert.equal(tierForScore(5), 'C');
  assert.equal(tierForScore(3), 'D');
  assert.equal(tierForScore(2.9), 'F');
  assert.equal(tierForScore(0), 'F');
  assert.equal(tierForScore(null), null);
  assert.equal(tierForScore(undefined), null);
});

test('scales slice the same scores differently', () => {
  const shares = pillarShares(state);
  // Loved Mess: felt amazing (10), made poorly (2), left little (2).
  assert.equal(scaleScore(lovedMess, metrics, shares, 'emotional'), 10);
  assert.equal(scaleScore(lovedMess, metrics, shares, 'critic'), 2);
  assert.equal(scaleScore(lovedMess, metrics, shares, 'meaning'), 2);
  assert.equal(scaleScore(lovedMess, metrics, shares, 'overall'), 6); // 10*.5 + 2*.3 + 2*.2
  // Blank pillar on a scale is null there, not zero.
  assert.equal(scaleScore(noImpact, metrics, shares, 'meaning'), null);
  assert.equal(scaleScore(blank, metrics, shares, 'overall'), null);
});

test('buildRanks overall: tiers, unscored and memory lane stay apart', () => {
  const d = buildRanks(state, 'overall');
  const byTier = Object.fromEntries(d.tiers.map(t => [t.tier, t]));
  assert.equal(byTier.S.count, 1);
  assert.equal(byTier.S.items[0].item.id, 'm');
  assert.equal(byTier.A.count, 1); // No Impact: (8*.5 + 8*.3) / .8 = 8
  assert.equal(byTier.C.count, 1); // Loved Mess overall 6 (C is 5–7, B starts at 7)
  assert.equal(d.scored, 3);
  assert.deepEqual(d.unscored.map(i => i.id), ['b']);
  assert.equal(d.memory, 1); // foggy: no tier anywhere, counted separately
  assert.equal(d.avg, 7.7); // (9 + 8 + 6) / 3
  assert.equal(d.median, 8);
  assert.equal(d.top.item.id, 'm');
});

test('buildRanks emotional vs critic: same title, different tier', () => {
  const emo = buildRanks(state, 'emotional');
  const crit = buildRanks(state, 'critic');
  const tierOf = (d, id) => d.tiers.find(t => t.items.some(x => x.item.id === id))?.tier;
  assert.equal(tierOf(emo, 'l'), 'S'); // enjoyment 10
  assert.equal(tierOf(crit, 'l'), 'F'); // craft 2
  assert.equal(tierOf(crit, 'n'), 'A'); // craft 8
});

test('buildRanks meaning: missing Impact is unscored, never F', () => {
  const d = buildRanks(state, 'meaning');
  assert.deepEqual(d.unscored.map(i => i.id).sort(), ['b', 'n']);
  assert.equal(d.tiers.find(t => t.tier === 'F').count, 1); // Loved Mess impact 2
  assert.equal(d.memory, 1);
});

test('buildRanks unknown scale falls back to overall; empty library is safe', () => {
  assert.equal(buildRanks(state, 'nonsense').scale.id, 'overall');
  const empty = buildRanks({ metrics, library: [] }, 'overall');
  assert.equal(empty.scored, 0);
  assert.equal(empty.avg, null);
  assert.equal(empty.top, null);
  assert.equal(empty.tiers.length, 6);
});
