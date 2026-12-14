import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  blankEnrich, markMetricReviewed, unmarkMetricReviewed, pendingMetrics,
  isItemEnriched, enrichStats, nextPendingItem, mediaKind,
} from '../src/js/enrichProgress.js';
import { normalizeItem } from '../src/js/migrate.js';

const metrics = [{ id: 'story' }, { id: 'humor' }, { id: 'animation' }];

test('reviewed metrics: number, c and empty all count once reviewed', () => {
  const item = { id: 'a', scores: { story: 8, humor: 'c' }, enrich: blankEnrich() };
  assert.deepEqual(pendingMetrics(item, metrics).map(m => m.id), ['story', 'humor', 'animation']);
  markMetricReviewed(item, 'story');
  markMetricReviewed(item, 'humor');
  markMetricReviewed(item, 'animation'); // skipped: the show never attempted it
  assert.equal(isItemEnriched(item, metrics), true);
  assert.equal(pendingMetrics(item, metrics).length, 0);
});

test('unmarking reopens the item and clears the completion stamp', () => {
  const item = { enrich: blankEnrich() };
  for (const m of metrics) markMetricReviewed(item, m.id);
  item.enrich.doneAt = '2026-12-14';
  unmarkMetricReviewed(item, 'humor');
  assert.equal(isItemEnriched(item, metrics), false);
  assert.equal(item.enrich.doneAt, '');
});

test('memory-lane titles are neither counted nor queued', () => {
  const lib = [
    { id: 'a', foggy: true, enrich: { reviewed: { story: true, humor: true, animation: true } } },
    { id: 'b', enrich: blankEnrich() },
  ];
  const st = enrichStats(lib, metrics);
  assert.equal(st.items, 1);
  assert.equal(st.done, 0);
  assert.equal(nextPendingItem(lib, metrics)?.id, 'b');
});

test('stats count fully enriched titles; the queue moves forward and stops', () => {
  const lib = [
    { id: 'a', enrich: { reviewed: { story: true, humor: true, animation: true } } },
    { id: 'b', enrich: blankEnrich() },
    { id: 'c', enrich: blankEnrich() },
  ];
  const st = enrichStats(lib, metrics);
  assert.deepEqual({ items: st.items, done: st.done, remaining: st.remaining, pct: st.pct }, { items: 3, done: 1, remaining: 2, pct: 33 });
  assert.equal(nextPendingItem(lib, metrics)?.id, 'b');
  assert.equal(nextPendingItem(lib, metrics, 'b')?.id, 'c');
  assert.equal(nextPendingItem(lib, metrics, 'c'), null);
});

test('mediaKind follows category first, then genres and type', () => {
  assert.equal(mediaKind({ category: 'anime', type: 'tv' }), 'anime');
  assert.equal(mediaKind({ category: 'animated movie', type: 'movie' }), 'animated film');
  assert.equal(mediaKind({ type: 'tv', genres: ['Animation'] }), 'animated series');
  assert.equal(mediaKind({ type: 'tv', genres: ['Drama'] }), 'series');
  assert.equal(mediaKind({ type: 'movie' }), 'film');
});

test('normalizeItem gives every title an enrich record and scrubs junk', () => {
  const bare = normalizeItem({ title: 'Bare' });
  assert.deepEqual(bare.enrich, { reviewed: {}, doneAt: '' });
  const it = normalizeItem({ title: 'X', enrich: { reviewed: { story: true, humor: false, '': true }, doneAt: 42, junk: 'x' } });
  assert.deepEqual(it.enrich, { reviewed: { story: true }, doneAt: '' });
});
