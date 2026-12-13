import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deriveHideInClean, normalizeItem, normalizeStore, blankStore } from '../src/js/migrate.js';
import { renderYou } from '../src/js/you.js';

test('heuristic flags ecchi/fanservice in the owner words', () => {
  assert.equal(deriveHideInClean({ title: 'X', review: 'great ecchi comedy' }), true);
  assert.equal(deriveHideInClean({ title: 'X', note: 'bad fanservice, sorry' }), true);
  assert.equal(deriveHideInClean({ title: 'My First Girlfriend Is a Gal', overview: 'Why am I still a virgin?!' }), true);
});

test('heuristic does not flag ordinary titles or loose substrings', () => {
  assert.equal(deriveHideInClean({ title: 'Normal Show', overview: 'A hero travels the land.', note: 'good', review: '' }), false);
  assert.equal(deriveHideInClean({ title: 'Chainsaw Man', review: 'Better story than Dandadan, not purely sexual.' }), false);
  assert.equal(deriveHideInClean({ title: 'Pseudo Harem', overview: 'dreams of having a harem like in manga' }), false);
});

test('stored hideInClean always wins over the heuristic', () => {
  assert.equal(normalizeItem({ title: 'X', review: 'ecchi', hideInClean: false }).hideInClean, false);
  assert.equal(normalizeItem({ title: 'Clean', review: 'wholesome', hideInClean: true }).hideInClean, true);
});

test('renderYou hides flagged titles entirely when clean is on, shows them when off', () => {
  const metrics = [
    { id: 'enjoyment', name: 'Enjoyment', weight: 2 },
    { id: 'story', name: 'Story', weight: 2 },
  ];
  const mk = (title, extra) => ({ id: title, title, year: '2020', type: 'tv', category: 'anime', era: 'P2', status: 'completed', scores: { enjoyment: 10 }, weights: {}, vtags: [], altTitles: [], foggy: false, forgot: false, memoryEnjoyment: null, image: '', ...extra });
  const base = { metrics, phases: [{ id: 'p2', code: 'P2', name: 'P2' }], vtags: [], pillarPreset: 'balanced', library: [mk('Secret Gal', { hideInClean: true }), mk('Public Show', { hideInClean: false })] };
  const cleanHtml = renderYou({ ...base, cleanMode: true });
  assert.ok(!cleanHtml.includes('Secret Gal'), 'flagged title must not appear anywhere');
  assert.ok(cleanHtml.includes('Public Show'));
  const offHtml = renderYou({ ...base, cleanMode: false });
  assert.ok(offHtml.includes('Public Show'));
});

test('showTitles/showMeta default on and persist explicit off', () => {
  assert.equal(normalizeStore(blankStore()).showTitles, true);
  assert.equal(normalizeStore(blankStore()).showMeta, true);
  const off = normalizeStore({ ...blankStore(), showTitles: false, showMeta: false });
  assert.equal(off.showTitles, false);
  assert.equal(off.showMeta, false);
});

test('new imports derive the flag; cleanMode always starts on at load', () => {
  assert.equal(normalizeItem({ title: 'New', review: 'total goon material' }).hideInClean, true);
  assert.equal(normalizeStore(blankStore()).cleanMode, true);
  // Even a saved "off" must not survive a reload: default-on is absolute.
  assert.equal(normalizeStore({ ...blankStore(), cleanMode: false }).cleanMode, true);
});
