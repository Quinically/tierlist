import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildExportDoc } from '../src/js/exportOptions.js';

const state = () => ({
  library: [{
    id: 'a', title: 'Some Title', review: 'a long review', note: 'a one-liner',
    rating: '9/10', scores: { story: 8 }, episodes: { '1:1': { note: 'episode note' } },
  }],
  metrics: [{ id: 'story', name: 'Story' }],
});

test('no options: plain copy, everything kept, no marker', () => {
  const doc = buildExportDoc(state());
  assert.equal(doc.library[0].review, 'a long review');
  assert.equal(doc.library[0].note, 'a one-liner');
  assert.equal('exportedWith' in doc, false);
  assert.ok(doc.exportedAt);
});

test('include-all options keep writing and say so', () => {
  const doc = buildExportDoc(state(), { includeReviews: true, includeNotes: true });
  assert.equal(doc.library[0].review, 'a long review');
  assert.deepEqual(doc.exportedWith, { reviews: true, notes: true, uncleanTitles: true });
});

test('excluding reviews/one-liners strips only the copy, never the store', () => {
  const s = state();
  const doc = buildExportDoc(s, { includeReviews: false, includeNotes: false });
  assert.equal('review' in doc.library[0], false);
  assert.equal('note' in doc.library[0], false);
  assert.deepEqual(doc.exportedWith, { reviews: false, notes: false, uncleanTitles: true });
  // Original untouched; scores, marked rating and episode notes ride along.
  assert.equal(s.library[0].review, 'a long review');
  assert.equal(s.library[0].note, 'a one-liner');
  assert.equal(doc.library[0].rating, '9/10');
  assert.equal(doc.library[0].episodes['1:1'].note, 'episode note');
});

test('each exclusion is independent', () => {
  const doc = buildExportDoc(state(), { includeReviews: false });
  assert.equal('review' in doc.library[0], false);
  assert.equal(doc.library[0].note, 'a one-liner');
  assert.deepEqual(doc.exportedWith, { reviews: false, notes: true, uncleanTitles: true });
});

test('excluding unclean titles drops flagged titles from the copy only', () => {
  const s = state();
  s.library.push({ id: 'u', title: 'Unclean One', hideInClean: true, review: 'x', note: 'y' });
  s.library.push({ id: 'c', title: 'Clean One', hideInClean: false, review: 'x', note: 'y' });
  const doc = buildExportDoc(s, { includeUncleanTitles: false });
  assert.deepEqual(doc.library.map(i => i.id), ['a', 'c']);
  assert.deepEqual(doc.exportedWith, { reviews: true, notes: true, uncleanTitles: false });
  // Store untouched: flagged title still there, writing kept by default.
  assert.equal(s.library.length, 3);
  assert.equal(doc.library[0].review, 'a long review');
});

test('unclean titles are included by default', () => {
  const s = state();
  s.library.push({ id: 'u', title: 'Unclean One', hideInClean: true });
  const doc = buildExportDoc(s, { includeReviews: false });
  assert.deepEqual(doc.library.map(i => i.id), ['a', 'u']);
});

test('null state stays null', () => {
  assert.equal(buildExportDoc(null), null);
});
