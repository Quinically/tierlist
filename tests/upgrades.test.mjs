import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankStore, normalizeItem, normalizeStore } from '../src/js/migrate.js';
import { normalizeTmdb, normalizeSeasonEpisodes, pickTmdbLogo } from '../src/js/tmdb.js';
import { computeInsights } from '../src/js/insights.js';

test('normalizeItem cleans episodes/seasons/external fields, defaults new shape', () => {
  const it = normalizeItem({
    title: 'Show', type: 'tv',
    episodes: { '1:1': { title: 'Pilot', rating: 42, watched: true, note: 'great' }, junk: {} },
    seasons: [{ number: 1, episodeCount: 10 }, { number: 1, episodeCount: 99 }],
    imdbId: 'tt1234567', tvdbId: '384372', mdblistRating: 11,
    externalRatings: { imdb: 9.5, bogus: 5, mdblist: 'x' },
    trailerYoutube: 'abc-123_X', runtimeMinutes: 49, cast: [' A ', 'B'],
    anilist: { score: 8.8, episodes: 24, status: 'FINISHED', siteUrl: 'https://anilist.co/anime/1', title: 'Show' },
  });
  assert.equal(it.episodes['1:1'].rating, 10); // clamped
  assert.equal(it.episodes['junk'], undefined);
  assert.equal(it.seasons.length, 1);
  assert.equal(it.tvdbId, 384372);
  assert.equal(it.mdblistRating, 10);
  assert.equal(it.externalRatings.imdb, 9.5);
  assert.equal(it.externalRatings.bogus, undefined);
  assert.equal(it.externalRatings.mdblist, 10);
  assert.equal(it.externalRatings.anilist, 8.8);
  assert.equal(it.anilist.episodes, 24);
  assert.equal(it.cast, undefined); // people credits removed entirely
  const bare = normalizeItem({ title: 'Bare' });
  assert.deepEqual(bare.episodes, {});
  assert.deepEqual(bare.seasons, []);
  assert.equal(bare.imdbId, '');
  assert.equal(bare.mdblistRating, null);
  assert.equal(bare.anilist, null);
});

test('normalizeStore carries integrations with sane defaults + legacy flat keys', () => {
  const s = normalizeStore({ ...blankStore(), integrations: { mdblist: { apiKey: 'k1', lastSyncAt: '2026-01-01' } } });
  assert.equal(s.integrations.mdblist.apiKey, 'k1');
  assert.equal(s.integrations.aiometadata, undefined); // AIOMetadata removed (owner call)
  const legacy = normalizeStore({ library: [], mdblistApiKey: 'legacy-key' });
  assert.equal(legacy.integrations.mdblist.apiKey, 'legacy-key');
  const bare = normalizeStore({ library: [] });
  assert.equal(bare.integrations.mdblist.apiKey, '');
});

test('normalizeTmdb extracts external ids, trailer, seasons, runtime', () => {
  const n = normalizeTmdb({
    id: 1396, name: 'Breaking Bad', first_air_date: '2008-01-20', status: 'Ended', vote_average: 8.9, vote_count: 100,
    episode_run_time: [49], genres: [{ name: 'Drama' }],
    external_ids: { imdb_id: 'tt0903747', tvdb_id: 81189 },
    videos: { results: [{ site: 'YouTube', type: 'Teaser', key: 'teaser1' }, { site: 'YouTube', type: 'Trailer', key: 'trailer1' }] },
    credits: { cast: [{ name: 'Bryan Cranston' }, { name: 'Aaron Paul' }] },
    seasons: [{ season_number: 0, name: 'Specials', episode_count: 3 }, { season_number: 1, name: 'Season 1', episode_count: 7, air_date: '2008-01-20' }],
  }, 'tv');
  assert.equal(n.imdbId, 'tt0903747');
  assert.equal(n.tvdbId, 81189);
  assert.equal(n.trailerYoutube, 'trailer1');
  assert.equal(n.runtimeMinutes, 49);
  assert.equal(n.seasons.length, 2);
  assert.equal(n.voteAverage, 8.9);
});

test('pickTmdbLogo prefers English by vote, then wider; normalizeTmdb carries it', () => {
  const logos = [
    { iso_639_1: 'ja', width: 4000, height: 900, vote_average: 9, vote_count: 9, file_path: '/ja.png' },
    { iso_639_1: 'en', width: 800, height: 300, vote_average: 1, vote_count: 1, file_path: '/en-small.png' },
    { iso_639_1: 'en', width: 1600, height: 400, vote_average: 5, vote_count: 2, file_path: '/en-best.png' },
    { iso_639_1: null, width: 3000, height: 800, vote_average: 8, vote_count: 8, file_path: '/neutral.png' },
  ];
  assert.equal(pickTmdbLogo(logos), 'https://image.tmdb.org/t/p/w500/en-best.png');
  assert.equal(pickTmdbLogo([]), '');
  assert.equal(pickTmdbLogo(null), '');
  const n = normalizeTmdb({ id: 1, name: 'X', images: { logos } }, 'tv');
  assert.equal(n.logoUrl, 'https://image.tmdb.org/t/p/w500/en-best.png');
});

test('normalizeSeasonEpisodes maps TMDB season payload', () => {
  const eps = normalizeSeasonEpisodes({ episodes: [
    { id: 111, name: 'Pilot', overview: 'o', still_path: '/s.jpg', air_date: '2008-01-20', season_number: 1, episode_number: 1 },
    { name: 'Bad', episode_number: 'x' },
  ] }, 1);
  assert.equal(eps.length, 1);
  assert.deepEqual(eps[0], { season: 1, number: 1, title: 'Pilot', overview: 'o', still: 'https://image.tmdb.org/t/p/w185/s.jpg', airDate: '2008-01-20', tmdbId: 111 });
});

const FIXED_METRICS = [
  { id: 'm-ej', name: 'Enjoyment', weight: 2 },
  { id: 'm-im', name: 'Impact', weight: 1 },
  { id: 'm-story', name: 'Story', weight: 1 },
];
function stateWith(lib) {
  return normalizeStore({ library: lib, metrics: FIXED_METRICS });
}
const scored = (id, title, enjoyment, extra = {}) => ({
  id, title, type: 'tv', status: 'completed', scores: { 'm-ej': enjoyment }, ...extra,
});

test('platforms vs you: closest platform, soft spots, foggy excluded', () => {
  const lib = [
    scored('a', 'Agree Show', 9, { externalRatings: { imdb: 8.8, tmdb: 8.5 } }),
    scored('b', 'Soft Spot Show', 10, { externalRatings: { imdb: 7.0 } }),
    scored('c', 'Flat Film', 5, { externalRatings: { imdb: 8.0 } }),
    { ...scored('d', 'Foggy One', 10), foggy: true, externalRatings: { imdb: 0.5 } },
  ];
  const d = computeInsights(stateWith(lib));
  const imdb = d.platforms.platforms.find(p => p.key === 'imdb');
  assert.equal(imdb.n, 3); // foggy excluded
  assert.ok(d.platforms.softSpots.some(x => x.title === 'Soft Spot Show'));
  assert.ok(!d.platforms.softSpots.some(x => x.title === 'Foggy One'));
});

test('episodes stats: counts, top episodes, in-progress; foggy excluded', () => {
  const lib = [
    scored('a', 'Dark', 9, { status: 'watching', seasons: [{ number: 1, episodeCount: 3 }], episodes: {
      '1:1': { season: 1, number: 1, title: 'Secrets', watched: true, rating: 9 },
      '1:2': { season: 1, number: 2, title: 'Lies', watched: true, rating: 10 },
      '1:3': { season: 1, number: 3, title: 'Past and Present', watched: false, rating: null },
    } }),
    { ...scored('b', 'Foggy Show', 9), foggy: true, episodes: { '1:1': { season: 1, number: 1, title: 'X', watched: true, rating: 10 } } },
  ];
  const d = computeInsights(stateWith(lib));
  assert.equal(d.episodes.watched, 2);
  assert.equal(d.episodes.rated, 2);
  assert.equal(d.episodes.avgRating, 9.5);
  assert.equal(d.episodes.topEpisodes[0].title, 'Lies');
  assert.equal(d.episodes.inProgress[0].next, 'S01E03');
});
