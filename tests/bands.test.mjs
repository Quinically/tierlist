import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankStore, normalizeStore, normalizeItem, cleanEpisodeBands, defaultEpisodeBands } from '../src/js/migrate.js';
import { bandForScore } from '../src/js/episodes.js';

test('defaults are the SeriesGraph-style seven, sorted desc', () => {
  const d = defaultEpisodeBands();
  assert.deepEqual(d.map(b => b.label), ['Absolute Cinema', 'Awesome', 'Great', 'Good', 'Average', 'Bad', 'Garbage']);
  assert.deepEqual(d.map(b => b.min), [9.5, 8.5, 7, 6, 5, 3, 0]);
});

test('cleanEpisodeBands sorts, clamps, dedupes mins, drops junk, falls back', () => {
  const out = cleanEpisodeBands([
    { label: 'Low', color: '#111111', min: 2 },
    { label: 'High', color: '#AABBCC', min: 9 },
    { label: 'Dup min', color: '#222222', min: 9 },
    { label: '', color: '#333333', min: 5 },
    { label: 'Bad color', color: 'red', min: 5 },
    { label: 'Clamped', color: '#444444', min: 99 },
  ]);
  // 99 clamps to 10 (kept, sorts first); dup 9 dropped; junk dropped.
  assert.deepEqual(out.map(b => [b.label, b.min]), [['Clamped', 10], ['High', 9], ['Low', 2]]);
  assert.equal(out[1].color, '#aabbcc');
  assert.deepEqual(cleanEpisodeBands('nope'), defaultEpisodeBands());
  assert.deepEqual(cleanEpisodeBands([]), defaultEpisodeBands());
  assert.deepEqual(cleanEpisodeBands([{ label: 'X', color: 'no', min: 'x' }]), defaultEpisodeBands());
});

test('bandForScore boundary behaviour', () => {
  const bands = defaultEpisodeBands();
  assert.equal(bandForScore(10, bands).label, 'Absolute Cinema');
  assert.equal(bandForScore(9.5, bands).label, 'Absolute Cinema');
  assert.equal(bandForScore(9.4, bands).label, 'Awesome');
  assert.equal(bandForScore(5, bands).label, 'Average');
  assert.equal(bandForScore(0, bands).label, 'Garbage');
  assert.equal(bandForScore(null, bands), null);
  assert.equal(bandForScore('c', bands), null);
  assert.equal(bandForScore(8, []), null);
});

test('store round-trip carries custom bands; missing bands default', () => {
  const custom = [{ label: 'Elite', color: '#ff0000', min: 9 }, { label: 'Meh', color: '#00ff00', min: 0 }];
  const s = normalizeStore({ library: [], episodeBands: custom, metrics: blankStore().metrics });
  assert.deepEqual(s.episodeBands, custom);
  const bare = normalizeStore({ library: [] });
  assert.equal(bare.episodeBands.length, 7);
  assert.equal(bare.episodeBands[0].label, 'Absolute Cinema');
});
