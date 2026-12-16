import { test } from 'node:test';
import assert from 'node:assert/strict';
import { incompleteSeasons, fetchAllSeasonEpisodes } from '../src/js/tmdb.js';

const eps = (season, count, watchedRated = {}) => Object.fromEntries(
  Array.from({ length: count }, (_, i) => [`${season}:${i + 1}`, {
    season, number: i + 1, title: `S${season}E${i + 1}`, ...(watchedRated[i + 1] || {}),
  }]),
);

function show(overrides = {}) {
  return {
    id: 's1', title: 'Show', type: 'tv', tmdbId: 42, status: 'watching',
    seasons: [{ number: 1, episodeCount: 2 }, { number: 2, episodeCount: 2 }],
    episodes: { ...eps(1, 2, { 1: { watched: true, rating: 9, note: 'keep me' } }), ...eps(2, 2) },
    ...overrides,
  };
}

test('incompleteSeasons: fully-loaded seasons at known counts are skipped', () => {
  assert.deepEqual(incompleteSeasons(show()), []);
});

test('incompleteSeasons: grown/new season and unknown counts are fetched', () => {
  const grown = show({ seasons: [{ number: 1, episodeCount: 2 }, { number: 2, episodeCount: 2 }, { number: 3, episodeCount: 3 }] });
  assert.deepEqual(incompleteSeasons(grown), [3]);
  const partial = show({ episodes: eps(1, 1) });
  assert.deepEqual(incompleteSeasons(partial), [1, 2]);
  const noMeta = show({ seasons: [] });
  assert.deepEqual(incompleteSeasons(noMeta), []); // unknown count + entries stored = complete, never refetch-loops
  assert.deepEqual(incompleteSeasons(show({ seasons: [], episodes: {} })), [1]); // nothing stored -> fetch season 1
});

test('fetchAllSeasonEpisodes: no network at all when every season is complete', async () => {
  const item = show();
  const orig = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; throw new Error('must not fetch'); };
  try {
    assert.equal(await fetchAllSeasonEpisodes(item, { apiKey: 'k' }), 0);
    assert.equal(calls, 0);
  } finally { globalThis.fetch = orig; }
});

test('fetchAllSeasonEpisodes: fetches only the incomplete season and preserves user episode data', async () => {
  const item = show({
    seasons: [{ number: 1, episodeCount: 2 }, { number: 2, episodeCount: 2 }, { number: 3, episodeCount: 1 }],
    episodes: { ...eps(1, 2, { 1: { watched: true, rating: 9, note: 'keep me' } }), ...eps(2, 2) },
  });
  const urls = [];
  const orig = globalThis.fetch;
  globalThis.fetch = async (url) => {
    urls.push(String(url));
    return {
      ok: true,
      json: async () => ({ episodes: [{ season_number: 3, episode_number: 1, name: 'New One', overview: '', still_path: null, air_date: '2026-01-01', id: 99 }] }),
    };
  };
  try {
    const merged = await fetchAllSeasonEpisodes(item, { apiKey: 'k' });
    assert.equal(merged, 1);
    assert.equal(urls.length, 1);
    assert.match(urls[0], /\/tv\/42\/season\/3/);
    assert.equal(item.episodes['1:1'].note, 'keep me');
    assert.equal(item.episodes['1:1'].rating, 9);
    assert.equal(item.episodes['3:1'].title, 'New One');
  } finally { globalThis.fetch = orig; }
});

test('untitled stored episodes count as stored (no refetch loop); force refresh overwrites meta only', async () => {
  const untitled = show({
    episodes: {
      '1:1': { season: 1, number: 1, title: '', watched: true },
      '1:2': { season: 1, number: 2, title: '', watched: true },
      ...eps(2, 2),
    },
  });
  assert.deepEqual(incompleteSeasons(untitled), []);

  const item = show();
  const orig = globalThis.fetch;
  const urls = [];
  globalThis.fetch = async (url) => {
    urls.push(String(url));
    const season = /season\/(\d+)/.exec(String(url))[1];
    return {
      ok: true,
      json: async () => ({ episodes: [1, 2].map(n => ({ season_number: +season, episode_number: n, name: `Fresh S${season}E${n}`, overview: 'new ov', still_path: null, air_date: '2026-02-02', id: n })) }),
    };
  };
  try {
    const merged = await fetchAllSeasonEpisodes(item, { apiKey: 'k' }, { force: true });
    assert.equal(urls.length, 2); // both seasons forced
    assert.equal(item.episodes['1:1'].title, 'Fresh S1E1'); // meta overwritten
    assert.equal(item.episodes['1:1'].rating, 9); // user data preserved
    assert.equal(item.episodes['1:1'].note, 'keep me');
    assert.ok(merged >= 2);
  } finally { globalThis.fetch = orig; }
});
