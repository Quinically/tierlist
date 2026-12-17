import { test } from 'node:test';
import assert from 'node:assert/strict';
import { searchHaystack, searchSnippet, normTitle } from '../src/js/util.js';

const item = {
  title: 'Echo', year: '2021', genres: ['Drama'], altTitles: [],
  note: 'the lantern memory scene broke me',
  review: 'A slow burn about grief and <b>bold</b> second chances target achieved',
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
  const sn = searchSnippet(item, 'ferry');
  assert.equal(sn.kind, 'episode note');
  assert.match(sn.html, /<mark>ferry<\/mark>/i);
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
});
