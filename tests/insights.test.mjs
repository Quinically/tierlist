import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeInsights } from '../src/js/insights.js';
import { renderYou } from '../src/js/you.js';
import { normalizeStore, blankStore } from '../src/js/migrate.js';

const metrics = [
  { id: 'story', name: 'Story', weight: 2 },
  { id: 'music', name: 'Music', weight: 1 },
  { id: 'enjoyment', name: 'Enjoyment', weight: 2 },
  { id: 'impact', name: 'Impact', weight: 1 },
];
const phases = [
  { id: 'p0', code: 'P0', name: 'P0 · old' },
  { id: 'p3', code: 'P3', name: 'P3 · now' },
];
const item = (extra = {}) => ({
  id: Math.random().toString(36).slice(2), title: 'T', year: '2020', type: 'tv',
  category: 'anime', era: 'P0', status: 'completed', scores: {}, weights: {},
  rating: '', foggy: false, forgot: false, memoryEnjoyment: null, image: '', ...extra,
});
const state = (library, extra = {}) => ({ metrics, phases, library, vtags: [], ...extra });

test('foggy/forgot titles never leak into averages (firewall)', () => {
  const foggyPerfect = item({ title: 'Foggy Perfect', foggy: true, scores: { enjoyment: 10, story: 10, impact: 10 } });
  const forgotPerfect = item({ title: 'Forgot Perfect', forgot: true, scores: { enjoyment: 10 } });
  const normal = item({ title: 'Normal', scores: { enjoyment: 6, story: 6 } });
  const d = computeInsights(state([foggyPerfect, forgotPerfect, normal]));
  assert.equal(d.totals.titles, 3);
  assert.equal(d.totals.rated, 1);
  assert.equal(d.totals.memory, 2);
  assert.equal(d.totals.avgOverall, 6);
  assert.equal(d.memory.foggy, 1);
  assert.equal(d.memory.forgot, 1);
  const story = d.metricProfile.find(m => m.name === 'Story');
  assert.equal(story.scored, 1);
  assert.equal(story.avg, 6);
});

test('era drift uses rated eras only, in phase order, with counts', () => {
  const lib = [
    item({ title: 'Old Loved', era: 'P0', scores: { enjoyment: 9 } }),
    item({ title: 'Old Loved 2', era: 'P0', scores: { enjoyment: 9 } }),
    item({ title: 'New Meh', era: 'P3', scores: { enjoyment: 5 } }),
    item({ title: 'New Mid', era: 'P3', scores: { enjoyment: 7 } }),
    item({ title: 'No Era', era: '', scores: { enjoyment: 8 } }),
  ];
  const d = computeInsights(state(lib));
  assert.equal(d.drift.first.code, 'P0');
  assert.equal(d.drift.first.avgOverall, 9);
  assert.equal(d.drift.last.code, 'P3');
  assert.equal(d.drift.last.avgOverall, 6);
  assert.equal(d.drift.delta, -3);
  assert.deepEqual(d.byEra.map(e => e.code), ['P3', 'P0', null]); // display newest-first, No era last
  const noEra = d.byEra.find(e => e.code === null);
  assert.equal(noEra.label, 'No era');
  assert.equal(noEra.rated, 1);
});

test('metric profile counts blanks, conflicts, and pillars', () => {
  const lib = [
    item({ title: 'A', scores: { enjoyment: 8, story: 'c', music: 10 } }),
    item({ title: 'B', scores: { enjoyment: 4, story: 6 } }),
  ];
  const d = computeInsights(state(lib));
  const story = d.metricProfile.find(m => m.name === 'Story');
  assert.equal(story.scored, 1);
  assert.equal(story.blank, 0);
  assert.equal(story.conflicted, 1);
  assert.equal(story.pillar, 'craft');
  const music = d.metricProfile.find(m => m.name === 'Music');
  assert.equal(music.scored, 1);
  assert.equal(music.blank, 1);
  assert.equal(music.blankPct, 50);
  assert.equal(d.metricProfile.find(m => m.name === 'Enjoyment').pillar, 'love');
  assert.equal(d.metricProfile.find(m => m.name === 'Impact').pillar, 'meaning');
  assert.deepEqual(d.conflicts.map(c => c.title), ['A']);
  assert.deepEqual(d.conflicts[0].metrics, ['Story']);
});

test('love-vs-craft splits at 1.5 both ways', () => {
  const lib = [
    item({ title: 'Loved Slop', scores: { enjoyment: 10, story: 4 } }),
    item({ title: 'Respected Bore', scores: { enjoyment: 3, story: 9 } }),
    item({ title: 'Even', scores: { enjoyment: 7, story: 7 } }),
  ];
  const d = computeInsights(state(lib));
  assert.deepEqual(d.pillars.lovedMore.map(r => r.title), ['Loved Slop']);
  assert.deepEqual(d.pillars.respectedMore.map(r => r.title), ['Respected Bore']);
  assert.equal(d.pillars.love.n, 3);
});

test('gaps, memory enjoyment, categories, unscored all compute', () => {
  const lib = [
    item({ title: 'Gap', category: 'anime', scores: { enjoyment: 10 }, rating: '5/10' }),
    item({ title: 'Fog', foggy: true, memoryEnjoyment: 9 }),
    item({ title: 'Forg', forgot: true, memoryEnjoyment: 7 }),
    item({ title: 'Future', status: 'planning', scores: {} }),
  ];
  const d = computeInsights(state(lib));
  assert.equal(d.gaps.length, 1);
  assert.equal(d.gaps[0].gap, -5);
  assert.equal(d.memory.withMemoryEnjoyment, 2);
  assert.equal(d.memory.avgMemoryEnjoyment, 8);
  assert.equal(d.byCategory.find(c => c.key === 'anime').rated, 1);
  assert.deepEqual(d.unscored.map(u => u.title), ['Future']);
  assert.equal(d.totals.unscored, 1);
});

test('byTag averages rated only, counts foggy in totals', () => {
  const vtags = [{ id: 'fav', label: 'Favorite', color: '#E5485D' }, { id: 'unused', label: 'Unused', color: '#000000' }];
  const lib = [
    item({ title: 'Loved', vtags: ['fav'], scores: { enjoyment: 9 } }),
    item({ title: 'Mid', vtags: ['fav'], scores: { enjoyment: 5 } }),
    item({ title: 'Foggy Fav', vtags: ['fav'], foggy: true }),
    item({ title: 'Untagged', scores: { enjoyment: 10 } }),
  ];
  const d = computeInsights(state(lib, { vtags }));
  assert.equal(d.byTag.length, 1);
  assert.equal(d.byTag[0].label, 'Favorite');
  assert.equal(d.byTag[0].total, 3);
  assert.equal(d.byTag[0].rated, 2);
  assert.equal(d.byTag[0].avgOverall, 7);
});

test('empty library renders the empty states, not NaN', () => {
  const s = normalizeStore(blankStore());
  const d = computeInsights(s);
  assert.equal(d.totals.titles, 0);
  assert.equal(d.totals.avgOverall, null);
  assert.equal(d.drift, null);
  const html = renderYou(s);
  assert.match(html, /Nothing scored yet/);
  assert.doesNotMatch(html, /NaN/);
});

test('renderYou paints real titles and never an Overall for memory titles', () => {
  const lib = [
    item({ title: 'Painted Gem', scores: { enjoyment: 9, story: 9 } }),
    item({ title: 'Memory Only', foggy: true, memoryEnjoyment: 8, scores: { enjoyment: 10 } }),
  ];
  const html = renderYou(state(lib));
  assert.match(html, /Painted Gem/);
  assert.match(html, /Memory lane/);
  assert.match(html, /from memory 8\.0/);
  assert.match(html, /1<small>/);
});
