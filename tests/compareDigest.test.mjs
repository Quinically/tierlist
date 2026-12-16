import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareLibraries } from '../src/js/compare.js';
import { seasonRecap, recapText } from '../src/js/recap.js';
import { buildDigestPrompt, buildWrappedPrompt } from '../src/js/digest.js';
import { fetchOpenRouterText } from '../src/js/openrouter.js';

const metrics = [
  { id: 'enjoyment', name: 'Enjoyment', weight: 1 },
  { id: 'story', name: 'Story', weight: 2 },
  { id: 'impact', name: 'Impact', weight: 1 },
];
const E = 'enjoyment', S = 'story', I = 'impact';
const mk = (o) => ({
  title: 'Untitled', year: '2020', type: 'movie', status: 'completed', genres: [],
  scores: {}, episodes: {}, seasons: [], foggy: false, forgot: false,
  enrich: { reviewed: {}, doneAt: '' }, ...o,
});

const mine = {
  metrics, pillarPreset: 'balanced',
  library: [
    mk({ id: 'a', title: 'Alpha', tmdbId: 1, scores: { [E]: 10, [S]: 8, [I]: 8 } }),
    mk({ id: 'b', title: 'Beta', tmdbId: 2, scores: { [E]: 4, [S]: 4, [I]: 4 } }),
    mk({ id: 'c', title: 'Only Mine', tmdbId: 3, scores: { [E]: 9, [S]: 9, [I]: 9 } }),
    mk({ id: 'd', title: 'Foggy One', tmdbId: 4, foggy: true, scores: { [E]: 10 } }),
  ],
};
const theirs = {
  metrics, pillarPreset: 'balanced',
  library: [
    mk({ id: 'x', title: 'Alpha', tmdbId: 1, scores: { [E]: 9, [S]: 9, [I]: 9 } }),
    mk({ id: 'y', title: 'Beta', tmdbId: 2, scores: { [E]: 2, [S]: 3, [I]: 2 } }),
    mk({ id: 'z', title: 'Only Theirs', tmdbId: 5, scores: { [E]: 10, [S]: 10, [I]: 10 } }),
  ],
};

test('compare: paired by tmdbId, Pearson on co-rated only, foggy never pairs', () => {
  const c = compareLibraries(mine, theirs);
  assert.equal(c.counts.paired, 2);
  assert.equal(c.pearson, 1); // both orderings agree perfectly
  assert.deepEqual(c.onlyMineRated.map(x => x.item.title), ['Only Mine']);
  assert.deepEqual(c.onlyTheirsRated.map(x => x.item.title), ['Only Theirs']);
  assert.ok(c.divergences.length >= 1);
});

test('season recap: progress, top/bottom, next, notes stripped on request', () => {
  const show = mk({
    id: 's', title: 'Echo', type: 'tv', status: 'watching',
    seasons: [{ number: 1, episodeCount: 4 }],
    episodes: {
      '1:1': { season: 1, number: 1, title: 'One', watched: true, rating: 9, note: 'great' },
      '1:2': { season: 1, number: 2, title: 'Two', watched: true, rating: 5, note: 'meh' },
    },
  });
  const r = seasonRecap(show);
  assert.equal(r.progress.watched, 2);
  assert.equal(r.topRated[0].code, 'S01E01');
  assert.equal(r.next.number, 3);
  assert.match(recapText(r), /Catch-up: Echo/);
  assert.equal(seasonRecap(show, { includeNotes: false }).lastWatched[0].note, '');
  assert.equal(seasonRecap({ ...show, foggy: true }), null);
});

test('digest prompt: secrets and excluded writing never enter the payload', () => {
  const state = {
    ...mine, apiKey: 'tmdb-secret',
    integrations: { mdblist: { apiKey: 'mdb-secret' }, tvdb: { apiKey: 'tvdb-secret', pin: '9' }, openrouter: { apiKey: 'or-secret', model: 'm' } },
    library: mine.library.map(i => ({ ...i, review: 'my private review', note: 'my one-liner' })),
  };
  const { prompt } = buildDigestPrompt(state); // safe defaults: no writing
  assert.ok(!prompt.includes('tmdb-secret'));
  assert.ok(!prompt.includes('mdb-secret'));
  assert.ok(!prompt.includes('or-secret'));
  assert.ok(!prompt.includes('my private review'));
  assert.ok(!prompt.includes('my one-liner'));
  assert.ok(!buildWrappedPrompt(state).prompt.includes('tmdb-secret'));
});

test('openrouter: posts to the chat endpoint with the bearer key; missing key throws', async () => {
  let seen = null;
  const fake = async (url, init) => {
    seen = { url, init };
    return { ok: true, json: async () => ({ choices: [{ message: { content: '  a wrapped story  ' } }] }) };
  };
  const text = await fetchOpenRouterText({ apiKey: 'k', model: 'some/model', prompt: 'hi', system: 'sys', fetchImpl: fake });
  assert.equal(text, 'a wrapped story');
  assert.equal(seen.url, 'https://openrouter.ai/api/v1/chat/completions');
  assert.equal(seen.init.headers.Authorization, 'Bearer k');
  assert.equal(JSON.parse(seen.init.body).model, 'some/model');
  await assert.rejects(() => fetchOpenRouterText({ apiKey: '', prompt: 'hi', fetchImpl: fake }), /No OpenRouter API key/);
});

test('compare: duplicate matches pair once; unrated matches neither pair nor vanish', () => {
  const dupMine = {
    metrics, pillarPreset: 'balanced',
    library: [
      mk({ id: 'a', title: 'Alpha', tmdbId: 1, scores: { [E]: 9, [S]: 9, [I]: 9 } }),
      mk({ id: 'a2', title: 'Alpha Again', tmdbId: 1, scores: { [E]: 8, [S]: 8, [I]: 8 } }),
      mk({ id: 'u', title: 'Unrated Mine', tmdbId: 7, scores: {} }),
    ],
  };
  const dupTheirs = {
    metrics, pillarPreset: 'balanced',
    library: [
      mk({ id: 'x', title: 'Alpha', tmdbId: 1, scores: { [E]: 10, [S]: 10, [I]: 10 } }),
      mk({ id: 'v', title: 'Unrated Mine', tmdbId: 7, scores: { [E]: 9, [S]: 9, [I]: 9 } }),
    ],
  };
  const c = compareLibraries(dupMine, dupTheirs);
  assert.equal(c.counts.paired, 1); // second Alpha must not double-pair
  assert.deepEqual(c.onlyMineRated.map(x => x.item.id), ['a2']);
  assert.deepEqual(c.onlyTheirsRated, []); // Unrated Mine exists on both sides: neither list
});

test('digest: null and {} opts keep safe defaults (no writing leaks)', () => {
  const state = {
    ...mine,
    library: mine.library.map(i => ({ ...i, review: 'private review text', note: 'private one-liner' })),
  };
  for (const opts of [null, {}]) {
    const built = buildDigestPrompt(state, opts);
    assert.ok(!built.prompt.includes('private review text'));
    assert.ok(!built.prompt.includes('private one-liner'));
  }
});
