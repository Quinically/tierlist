import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeStore, normalizeItem, blankStore } from '../src/js/migrate.js';
import {
  normalizeTvdbEpisodes, buildSeasonSplit, applySeasonSplit,
  tvdbLogin, fetchTvdbEpisodes, fetchAndApplyTvdbSplit,
} from '../src/js/tvdb.js';
import { setEpisodeRating, setEpisodeWatched, episodeCode, nextUnwatched, seasonSummaries, episodeGrid } from '../src/js/episodes.js';

// TMDB one-long-season shape: S1E1..E6, titles T1..T6, weekly air dates.
const tmdbEps = [1, 2, 3, 4, 5, 6].map(n => ({
  season: 1, number: n, title: `Ep ${n}`, overview: '', still: `https://tmdb/${n}.jpg`,
  airDate: `2026-01-${String(n * 7).padStart(2, '0')}`, tmdbId: 100 + n,
}));
// TVDB split shape: S1 = eps 1..3, S2 = eps 4..6 of the same run.
const tvdbEps = [
  { id: 11, season: 1, number: 1, absolute: 1, title: 'Ep 1', airDate: '2026-01-07', image: '' },
  { id: 12, season: 1, number: 2, absolute: 2, title: 'Ep 2', airDate: '2026-01-14', image: 'https://tvdb/2.jpg' },
  { id: 13, season: 1, number: 3, absolute: 3, title: 'Ep 3', airDate: '2026-01-21', image: '' },
  { id: 14, season: 2, number: 1, absolute: 4, title: 'Ep 4', airDate: '2026-01-28', image: '' },
  { id: 15, season: 2, number: 2, absolute: 5, title: 'Ep 5', airDate: '2026-02-04', image: '' },
  { id: 16, season: 2, number: 3, absolute: 6, title: 'Ep 6', airDate: '2026-02-11', image: '' },
];

test('normalizeTvdbEpisodes reads v4 EpisodeBaseRecord fields', () => {
  const out = normalizeTvdbEpisodes({ data: { episodes: [
    { id: 1, name: 'Pilot', seasonNumber: 1, number: 1, absoluteNumber: 1, aired: '2026-01-01', image: 'https://x/1.jpg', runtime: 42, seasonName: 'Season 1' },
    { id: 2, name: '', seasonNumber: null, number: 9 },
  ] } });
  assert.equal(out.length, 1);
  assert.deepEqual(out[0], { id: 1, season: 1, number: 1, absolute: 1, title: 'Pilot', overview: '', airDate: '2026-01-01', image: 'https://x/1.jpg', runtime: 42, seasonName: 'Season 1' });
});

test('buildSeasonSplit maps TVDB S2 onto TMDB absolute numbers (issue #438 shape)', () => {
  const split = buildSeasonSplit(tmdbEps, tvdbEps);
  assert.equal(split.coverage, 1);
  assert.deepEqual(split.displaySeasons.map(s => [s.number, s.episodeCount]), [[1, 3], [2, 3]]);
  const ann = split.annotations.get('1:4'); // TVDB S2E1 is TMDB S1E4
  assert.deepEqual(
    { s: ann.tvdbSeason, n: ann.tvdbNumber, id: ann.tvdbEpisodeId, abs: ann.absoluteNumber },
    { s: 2, n: 1, id: 14, abs: 4 });
});

test('direct match wins when TMDB is already split correctly', () => {
  const tmdbSplit = [
    { season: 1, number: 1, title: 'Ep 1', airDate: '2026-01-07' },
    { season: 2, number: 1, title: 'Ep 4', airDate: '2026-01-28' },
  ];
  const split = buildSeasonSplit(tmdbSplit, tvdbEps.filter(e => e.id === 11 || e.id === 14));
  assert.equal(split.annotations.get('2:1').tvdbSeason, 2);
  assert.equal(split.annotations.get('1:1').tvdbSeason, 1);
});

test('unverifiable matches are rejected; ambiguous titles stay unmapped', () => {
  const bad = buildSeasonSplit(tmdbEps, [
    { id: 99, season: 5, number: 1, title: 'Totally Different', airDate: '2030-01-01' },
  ]);
  assert.equal(bad.mapped, 0);
  const dupTitle = buildSeasonSplit(
    [{ season: 1, number: 1, title: 'Same', airDate: '2026-01-01' }, { season: 1, number: 2, title: 'Same', airDate: '2026-01-08' }],
    [{ id: 5, season: 3, number: 9, title: 'Same', airDate: '2031-01-01' }]);
  assert.equal(dupTitle.mapped, 0); // two title hits -> reject
});

test('applySeasonSplit writes display fields, preserves user data, fills blank stills only', () => {
  const item = { title: 'Show', type: 'tv', episodes: {}, seasons: [{ number: 1, episodeCount: 6 }] };
  for (const e of tmdbEps) item.episodes[`${e.season}:${e.number}`] = { ...e, watched: false, rating: null, note: '' };
  item.episodes['1:4'].still = ''; // TMDB left blank -> TVDB image may fill
  item.episodes['1:4'].note = 'my note';
  setEpisodeRating(item, 1, 4, 9);
  setEpisodeWatched(item, 1, 1, true, '2026-01-07');
  const tvWithStill = tvdbEps.map(e => e.number === 2 && e.season === 1 ? { ...e } : e);
  tvWithStill[3] = { ...tvWithStill[3], image: 'https://tvdb/fill.jpg' };
  const res = applySeasonSplit(item, tvWithStill);
  assert.equal(res.applied, true);
  assert.equal(item.seasonSplit, 'tvdb');
  assert.deepEqual(item.tvdbSeasons.map(s => s.episodeCount), [3, 3]);
  const ep4 = item.episodes['1:4'];
  assert.equal(ep4.tvdbSeason, 2);
  assert.equal(ep4.rating, 9); // untouched
  assert.equal(ep4.note, 'my note');
  assert.equal(ep4.still, 'https://tvdb/fill.jpg'); // blank filled
  assert.equal(item.episodes['1:2'].still, 'https://tmdb/2.jpg'); // TMDB still wins over TVDB image
  assert.equal(episodeCode(ep4), 'S02E01'); // display code follows the split
  assert.deepEqual(seasonSummaries(item).map(s => s.season), [1, 2]);
  assert.equal(episodeCode(nextUnwatched(item)), 'S01E02');
});

test('applySeasonSplit refuses low coverage (no wrong split)', () => {
  const item = { episodes: { '1:1': { season: 1, number: 1, title: 'A', airDate: '2026-01-01' } } };
  const res = applySeasonSplit(item, [
    { id: 1, season: 1, number: 1, title: 'A', airDate: '2026-01-01' },
    { id: 2, season: 1, number: 2, title: 'ZZZ', airDate: '2030-01-01' },
    { id: 3, season: 1, number: 3, title: 'YYY', airDate: '2030-01-08' },
  ]);
  assert.equal(res.applied, false);
  assert.equal(item.seasonSplit, undefined);
});

test('specials flood does not sink coverage; Specials column counts mapped only', () => {
  // Better Call Saul live shape: S1 fully mapped, 244 unmapped S0 extras.
  const tmdb = [
    { season: 1, number: 1, title: 'Uno', airDate: '2015-02-08' },
    { season: 1, number: 2, title: 'Mijo', airDate: '2015-02-09' },
  ];
  const tvdb = [
    { id: 1, season: 1, number: 1, title: 'Uno', airDate: '2015-02-08' },
    { id: 2, season: 1, number: 2, title: 'Mijo', airDate: '2015-02-09' },
    ...Array.from({ length: 20 }, (_, i) => ({ id: 100 + i, season: 0, number: i + 1, title: `Extra ${i + 1}`, airDate: '2016-01-01' })),
  ];
  const split = buildSeasonSplit(tmdb, tvdb);
  assert.equal(split.coverage, 1); // season>=1 judged, specials excluded
  assert.deepEqual(split.displaySeasons.map(s => s.number), [1]); // no fake Specials column
  const item = { episodes: { '1:1': { ...tmdb[0], watched: false, rating: null, note: '' }, '1:2': { ...tmdb[1], watched: false, rating: null, note: '' } } };
  assert.equal(applySeasonSplit(item, tvdb).applied, true);
});

test('episodeGrid builds the clean matrix from display seasons', () => {
  const item = { seasonSplit: 'tvdb', tvdbSeasons: [{ number: 1, episodeCount: 3 }, { number: 2, episodeCount: 3 }], episodes: {} };
  for (const e of tmdbEps) item.episodes[`${e.season}:${e.number}`] = { ...e, watched: false, rating: null, note: '' };
  applySeasonSplit(item, tvdbEps);
  setEpisodeRating(item, 1, 5, 8); // TMDB 1:5 == TVDB S2E2
  const grid = episodeGrid(item);
  assert.equal(grid.rows, 3);
  assert.equal(grid.byKey.get('2:2').rating, 8);
  assert.equal(grid.averages[1], 8);
  assert.equal(grid.averages[0], null);
});

test('login omits pin when blank; episodes fetch pages + dedupes with bearer', async () => {
  const bodies = [];
  const fake = async (url, init = {}) => {
    if (String(url).includes('/login')) {
      bodies.push(JSON.parse(init.body));
      return { ok: true, json: async () => ({ data: { token: 'tok-1' } }) };
    }
    assert.match(init.headers.Authorization, /^Bearer tok-1$/);
    const page = Number(new URL(url).searchParams.get('page'));
    const eps = page === 0 ? tvdbEps.slice(0, 4) : page === 1 ? [...tvdbEps.slice(4), tvdbEps[0]] : [];
    return { ok: true, json: async () => ({ data: { episodes: eps.map(e => ({ id: e.id, name: e.title, seasonNumber: e.season, number: e.number, absoluteNumber: e.absolute, aired: e.airDate })) } }) };
  };
  const token = await tvdbLogin({ apiKey: 'KEY' }, fake);
  assert.equal(token, 'tok-1');
  assert.deepEqual(bodies[0], { apikey: 'KEY' }); // no pin key at all
  const eps = await fetchTvdbEpisodes(123, token, fake);
  assert.equal(eps.length, 6); // duplicate across pages collapsed
  await tvdbLogin({ apiKey: 'KEY', pin: '1234' }, fake);
  assert.deepEqual(bodies[1], { apikey: 'KEY', pin: '1234' });
});

test('fetchAndApplyTvdbSplit end-to-end with fake fetch; no key -> quiet skip', async () => {
  const store = { integrations: { tvdb: { apiKey: 'KEY', pin: '' } } };
  const item = { title: 'Show', type: 'tv', tvdbId: 55, episodes: {} };
  for (const e of tmdbEps) item.episodes[`${e.season}:${e.number}`] = { ...e, watched: false, rating: null, note: '' };
  const fake = async (url) => {
    if (String(url).includes('/login')) return { ok: true, json: async () => ({ data: { token: 't' } }) };
    const page = Number(new URL(url).searchParams.get('page'));
    const eps = page === 0 ? tvdbEps : [];
    return { ok: true, json: async () => ({ data: { episodes: eps.map(e => ({ id: e.id, name: e.title, seasonNumber: e.season, number: e.number, absoluteNumber: e.absolute, aired: e.airDate, image: e.image })) } }) };
  };
  const res = await fetchAndApplyTvdbSplit(item, store, { fetchImpl: fake });
  assert.equal(res.applied, true);
  assert.equal(item.episodes['1:6'].tvdbSeason, 2);
  const noKey = await fetchAndApplyTvdbSplit({ tvdbId: 1, episodes: {} }, { integrations: { tvdb: { apiKey: '' } } }, { fetchImpl: fake });
  assert.deepEqual(noKey, { applied: false, reason: 'no-tvdb-key' });
});

test('migrate cleans tvdbSeasons + integrations.tvdb; split survives round-trip', () => {
  const it = normalizeItem({
    title: 'Show', type: 'tv', seasonSplit: 'tvdb',
    tvdbSeasons: [{ number: 2, episodeCount: 3 }, { number: 1, episodeCount: 3 }, { number: 2, episodeCount: 99 }],
    episodes: { '1:4': { title: 'Ep 4', tvdbSeason: 2, tvdbNumber: 1, tvdbEpisodeId: 14, absoluteNumber: 4, rating: 9 } },
  });
  assert.equal(it.seasonSplit, 'tvdb');
  assert.deepEqual(it.tvdbSeasons.map(s => s.number), [1, 2]);
  assert.equal(it.episodes['1:4'].tvdbSeason, 2);
  const bare = normalizeItem({ title: 'Bare', seasonSplit: 'tvdb' });
  assert.equal(bare.seasonSplit, ''); // no tvdbSeasons -> no split claim
  const s = normalizeStore({ library: [], integrations: { tvdb: { apiKey: 'k', pin: '9' } } });
  assert.equal(s.integrations.tvdb.pin, '9');
  assert.equal(normalizeStore(blankStore()).integrations.tvdb.apiKey, '');
});
