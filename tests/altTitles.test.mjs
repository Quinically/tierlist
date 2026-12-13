import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanAltTitles, normalizeItem, normalizeStore, blankStore } from '../src/js/migrate.js';
import { normalizeTmdb } from '../src/js/tmdb.js';
import { searchHaystack, normTitle } from '../src/js/util.js';

test('cleanAltTitles dedupes case-insensitively, excludes main title, trims', () => {
  assert.deepEqual(cleanAltTitles([' Hajime no Ippo ', 'hajime no ippo', '', 'Fighting Spirit'], 'Fighting Spirit'),
    ['Hajime no Ippo']);
  assert.deepEqual(cleanAltTitles('not-an-array', 'X'), []);
  assert.deepEqual(cleanAltTitles(['a  b', 'A B'], 'X'), ['a b']);
});

test('cleanAltTitles caps at 12', () => {
  const many = Array.from({ length: 20 }, (_, i) => `Alt ${i}`);
  assert.equal(cleanAltTitles(many, 'Main').length, 12);
});

test('normalizeItem defaults and sanitizes altTitles', () => {
  const it = normalizeItem({ title: 'Fighting Spirit', altTitles: ['Hajime no Ippo', 'fighting spirit', 'HAJIME NO IPPO'] });
  assert.deepEqual(it.altTitles, ['Hajime no Ippo']);
  const bare = normalizeItem({ title: 'No Alts' });
  assert.deepEqual(bare.altTitles, []);
});

test('normalizeTmdb extracts original + US-preferred alternatives, excludes title', () => {
  const d = {
    id: 42705, name: 'Fighting Spirit', original_name: 'はじめの一歩', first_air_date: '2000-10-03',
    overview: 'x', poster_path: '/p.jpg', backdrop_path: '/bd.jpg', genres: [{ name: 'Animation' }], status: 'Ended',
    alternative_titles: { results: [
      { title: 'Hajime no Ippo', iso_3166_1: 'JP' },
      { title: 'Fighting Spirit', iso_3166_1: 'US' },
      { title: 'Hajime no Ippo: The Fighting!', iso_3166_1: 'US' },
    ] },
  };
  const n = normalizeTmdb(d, 'tv');
  assert.equal(n.altTitles[0], 'Hajime no Ippo: The Fighting!');
  assert.ok(n.altTitles.includes('Hajime no Ippo'));
  assert.ok(!n.altTitles.includes('Fighting Spirit'));
  assert.equal(n.backdrop, 'https://image.tmdb.org/t/p/w780/bd.jpg');
  assert.ok(!n.altTitles.some(t => /[\u3040-\u30FF]/.test(t)), 'non-Latin scripts dropped');
});

test('normalizeTmdb tolerates missing alternative_titles (search results)', () => {
  const n = normalizeTmdb({ id: 1, name: 'Solo', first_air_date: '2020-01-01' }, 'tv');
  assert.deepEqual(n.altTitles, []);
});

test('wall search haystack matches alternative titles', () => {
  const item = { title: 'Fighting Spirit', altTitles: ['Hajime no Ippo'], year: '2000', genres: ['Animation'] };
  const hay = normTitle(searchHaystack(item));
  assert.ok(hay.includes(normTitle('Ippo')));
  assert.ok(hay.includes(normTitle('hajime no ippo')));
  assert.ok(hay.includes(normTitle('fighting')));
});

test('blank store round-trips through normalizeStore with empty alts', () => {
  const s = normalizeStore(blankStore());
  assert.deepEqual(s.library, []);
});
