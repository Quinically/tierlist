import { test } from 'node:test';
import assert from 'node:assert/strict';
import { searchHaystack, searchSnippet, normTitle } from '../src/js/util.js';

const item = {
  title: 'Echo', year: '2021', genres: ['Drama'], altTitles: [],
  note: 'the lantern memory scene broke me',
  review: 'A slow burn about grief <b>bold</b> target achieved',
  episodes: {
    '1:2': { season: 1, number: 2, title: 'Half Loop', note: 'the ferry lantern memory again' },
  },
};

test('haystack includes episode notes and titles', () => {
  const hay = normTitle(searchHaystack(item));
  assert.ok(hay.includes('ferry lantern memory'));
  assert.ok(hay.includes('half loop'));
});

test('snippet finds one-liner first and highlights the term', () => {
  const sn = searchSnippet(item, 'lantern memory');
  assert.equal(sn.kind, 'one-liner');
  assert.match(sn.html, /<mark>lantern memory<\/mark>/i);
});

test('snippet falls through to episode notes with their kind', () => {
  const sn = searchSnippet(item, 'ferry lantern');
  assert.equal(sn.kind, 'S01·E02 note');
  assert.match(sn.html, /<mark>ferry lantern<\/mark>/i);
});

test('snippet escapes HTML in your writing before marking', () => {
  const sn = searchSnippet(item, 'target');
  assert.equal(sn.kind, 'review');
  assert.ok(sn.html.includes('&lt;b&gt;'));
  assert.ok(!sn.html.includes('<b>bold</b>'));
  assert.match(sn.html, /<mark>target<\/mark>/i);
});

test('no writing match -> null (title-only hits show nothing extra)', () => {
  assert.equal(searchSnippet(item, 'Echo'), null);
  assert.equal(searchSnippet(item, ''), null);
  assert.equal(searchSnippet(item, 'a'), null); // below the 2-char gate
});

test('highlighting never corrupts escaped entities', () => {
  const it = { title: 'Toon', note: 'Tom & Jerry, a lamp glows', review: '', episodes: {} };
  const sn = searchSnippet(it, 'lamp');
  assert.ok(sn.html.includes('&amp;'));
  assert.ok(!sn.html.includes('&<mark>'));
  assert.match(sn.html, /<mark>lamp<\/mark>/);
});

test('full phrase in review beats a partial word in the one-liner; partial alone is null', () => {
  const it = {
    title: 'Echo',
    note: 'pure memory lane',
    review: 'the lantern memory fades slowly',
    episodes: {},
  };
  assert.equal(searchSnippet(it, 'lantern memory').kind, 'review');
  const partialOnly = { ...it, review: 'nothing relevant' };
  assert.equal(searchSnippet(partialOnly, 'lantern memory'), null);
});

test('punctuation-insensitive phrase still matches and marks', () => {
  const sn = searchSnippet(item, 'lantern, memory!');
  assert.ok(sn);
  assert.match(sn.html, /<mark>lantern memory<\/mark>/i);
});

test('very long term still gets its mark inside the window', () => {
  const term = 'z'.repeat(200);
  const it = { title: 'Long', note: `prefix ${term} suffix`, review: '', episodes: {} };
  const sn = searchSnippet(it, term);
  assert.ok(sn.html.includes(`<mark>${term}</mark>`));
});
