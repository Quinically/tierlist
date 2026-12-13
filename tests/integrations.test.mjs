import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankStore, normalizeStore, cleanExternalRatings } from '../src/js/migrate.js';
import {
  normalizeMDBListWatchlist, normalizeMDBListWatched, normalizeMDBListRatings,
  normalizeMDBListUpNext, planMDBListSync, applyMDBListPlan, matchExistingTitle,
  normalizeAniList, applyAniList,
  externalLinks, mdblistRequest,
  normalizeMDBListScore, normalizeMDBListTitleRatings, fetchMDBListRatings, applyMDBListRatings,
  ensureMDBListRatings, cacheAllMDBListRatings,
} from '../src/js/integrations.js';

const baseState = () => normalizeStore({ ...blankStore(), library: [
  { id: 'show-1', title: 'Breaking Bad', year: '2008', type: 'tv', tmdbId: 1396, imdbId: 'tt0903747', status: 'watching', scores: {}, rating: '10/10 · mine' },
  { id: 'film-1', title: 'Spirited Away', year: '2001', type: 'movie', tmdbId: 129, status: 'completed', scores: {}, rating: '' },
]});

test('MDBList watchlist normalization uses ids + poster', () => {
  const out = normalizeMDBListWatchlist({
    movies: [{ id: 917496, title: 'Beetlejuice Beetlejuice', mediatype: 'movie', release_year: 2024, poster: 'https://x/p.jpg', ids: { tmdb: 917496, imdb: 'tt2049403', tvdb: null } }],
    shows: [{ id: 258902, title: 'English Teacher', mediatype: 'show', release_year: 2024, ids: { tmdb: 258902, imdb: 'tt20782190', tvdb: 421968 } }],
  });
  assert.equal(out.length, 2);
  assert.equal(out[0].type, 'movie');
  assert.equal(out[0].tmdbId, 917496);
  assert.equal(out[1].type, 'tv');
  assert.equal(out[1].tvdbId, 421968);
  assert.equal(out[1].year, '2024');
});

test('MDBList watched normalization handles movie/show/episode holders', () => {
  const out = normalizeMDBListWatched({
    movies: [{ watched_at: '2026-01-02T00:00:00Z', movie: { title: 'Spirited Away', year: 2001, ids: { tmdb: 129, imdb: 'tt0245429' } } }],
    episodes: [{ last_watched_at: '2026-02-01T00:00:00Z', episode: { season: 1, number: 4, name: "Cancer Man", still: 'https://x/s.jpg', ids: { tmdb: 62085 }, show: { title: 'Breaking Bad', year: 2008, ids: { tmdb: 1396, imdb: 'tt0903747' } } } }],
  });
  assert.equal(out.titles[0].title, 'Spirited Away');
  assert.equal(out.titles[0].state, 'watched');
  assert.equal(out.episodes[0].season, 1);
  assert.equal(out.episodes[0].number, 4);
  assert.equal(out.episodes[0].tmdbId, 1396);
});

test('MDBList ratings normalization reads rating_precise', () => {
  const out = normalizeMDBListRatings({
    movies: [{ rating: 9, rating_precise: 8.5, rated_at: '2026-03-01', movie: { title: 'Spirited Away', ids: { tmdb: 129 } } }],
    episodes: [{ rating: 10, rating_precise: 9.5, episode: { season: 1, number: 1, name: 'Pilot', show: { title: 'Breaking Bad', ids: { tmdb: 1396 } } } }],
  });
  assert.equal(out.titles[0].rating, 8.5);
  assert.equal(out.episodes[0].rating, 9.5);
  assert.equal(out.episodes[0].showTitle, 'Breaking Bad');
});

test('upnext normalization keeps next-episode pointer', () => {
  const out = normalizeMDBListUpNext({ items: [{ show: { title: 'Breaking Bad', year: 2008, ids: { tmdb: 1396 } }, next_episode: { season: 3, episode: 7, title: 'One Minute', air_date: '2026-12-20' } }] });
  assert.deepEqual(out[0].nextEpisode, { season: 3, number: 7, title: 'One Minute', airDate: '2026-12-20' });
});

test('plan + apply: adds new watched, updates existing, never overwrites my rating', () => {
  const s = baseState();
  const plan = planMDBListSync(s, {
    watchlist: normalizeMDBListWatchlist({ shows: [{ title: 'Dark', mediatype: 'show', release_year: 2017, ids: { tmdb: 6140, imdb: 'tt5753856' } }] }),
    watched: normalizeMDBListWatched({ movies: [{ watched_at: '2026-01-02T00:00:00Z', movie: { title: 'Spirited Away', ids: { tmdb: 129 } } }] }),
    ratings: normalizeMDBListRatings({
      movies: [{ rating_precise: 9, movie: { title: 'Spirited Away', ids: { tmdb: 129 } } }],
      shows: [{ rating_precise: 7, show: { title: 'Breaking Bad', ids: { tmdb: 1396 } } }],
    }),
    upnext: normalizeMDBListUpNext({ items: [{ show: { title: 'Breaking Bad', ids: { tmdb: 1396 } }, next_episode: { season: 2, episode: 3, title: 'Bit by a Dead Bee' } }] }),
  });
  assert.equal(plan.adds.length, 1);
  assert.equal(plan.adds[0].title, 'Dark');
  assert.equal(plan.adds[0].state, 'watchlist');
  const res = applyMDBListPlan(s, plan, '2026-12-13T00:00:00Z');
  assert.equal(res.added, 1);
  const dark = s.library.find(i => i.title === 'Dark');
  assert.equal(dark.status, 'planning');
  assert.equal(dark.imdbId, 'tt5753856');
  const bb = s.library.find(i => i.id === 'show-1');
  assert.equal(bb.mdblistRating, 7);
  assert.equal(bb.rating, '10/10 · mine'); // corpus rating is mine — untouched
  assert.equal(bb.nextEpisode.number, 3);
  const spirited = s.library.find(i => i.id === 'film-1');
  assert.equal(spirited.rating, ''); // Marked-rating field dropped — sync never writes it
  assert.equal(spirited.mdblistRating, 9);
  assert.equal(spirited.externalRatings.mdblist, 9);
});

test('episode ratings/watched from MDBList land on the show, planning → watching', () => {
  const s = baseState();
  s.library[0].status = 'planning';
  const plan = planMDBListSync(s, {
    watched: normalizeMDBListWatched({ episodes: [{ last_watched_at: '2026-02-01', episode: { season: 1, number: 2, name: 'Cat\'s in the Bag', show: { title: 'Breaking Bad', ids: { tmdb: 1396 } } } }] }),
    ratings: normalizeMDBListRatings({ episodes: [{ rating_precise: 8, episode: { season: 1, number: 2, show: { title: 'Breaking Bad', ids: { tmdb: 1396 } } } }] }),
  });
  applyMDBListPlan(s, plan);
  const ep = s.library[0].episodes['1:2'];
  assert.equal(ep.watched, true);
  assert.equal(ep.rating, 8);
  assert.equal(s.library[0].status, 'watching');
});

test('matchExistingTitle falls through tmdb → imdb → title+year', () => {
  const s = baseState();
  assert.equal(matchExistingTitle(s, { type: 'tv', tmdbId: 999, imdbId: 'tt0903747', title: 'Nope' }).id, 'show-1');
  assert.equal(matchExistingTitle(s, { type: 'movie', tmdbId: null, title: 'Spirited Away', year: '2001' }).id, 'film-1');
  assert.equal(matchExistingTitle(s, { type: 'movie', tmdbId: null, title: 'Unknown' }), null);
});

test('re-applying the same plan adds nothing twice', () => {
  const s = baseState();
  const input = {
    watchlist: normalizeMDBListWatchlist({ shows: [{ title: 'Dark', mediatype: 'show', release_year: 2017, ids: { tmdb: 6140 } }] }),
  };
  applyMDBListPlan(s, planMDBListSync(s, input));
  const again = applyMDBListPlan(s, planMDBListSync(s, input));
  assert.equal(again.added, 0);
  assert.equal(s.library.filter(i => i.title === 'Dark').length, 1);
});

test('mdblistRequest sends apikey as query param (schema security scheme)', async () => {
  let seenUrl = '';
  const fakeFetch = async (url) => { seenUrl = url; return { ok: true, json: async () => ({ watched_at: 'x' }), headers: { get: () => null } }; };
  await mdblistRequest('sekret', '/sync/last_activities', { fetchImpl: fakeFetch });
  assert.match(seenUrl, /apikey=sekret/);
  assert.match(seenUrl, /api\.mdblist\.com\/sync\/last_activities/);
});

test('AniList normalization converts 0–100 to 0–10 and stays detached', () => {
  const a = normalizeAniList({ data: { Page: { media: [{ averageScore: 86, episodes: 64, status: 'FINISHED', siteUrl: 'https://anilist.co/anime/1', title: { english: 'Cowboy Bebop', romaji: 'Kauboi Bibappu' } }] } } });
  assert.equal(a.score, 8.6);
  const item = { anilist: null, externalRatings: {} };
  applyAniList(item, a);
  assert.equal(item.externalRatings.anilist, 8.6);
  assert.equal(item.anilist.episodes, 64);
});

test('external links are reference-only (no play links — owner call)', () => {
  const links = externalLinks({ type: 'tv', title: 'Breaking Bad', tmdbId: 1396, imdbId: 'tt0903747', tvdbId: 81189, trailerYoutube: 'abc' });
  assert.equal(links[0].label, 'TMDB');
  assert.ok(!links.some(l => l.label === 'Watch in your setup'));
  assert.ok(links.some(l => l.label === 'Trailer'));
  // Owner call 2026-12-13: IMDb / TVDB / MDBList links gone.
  for (const gone of ['IMDb', 'TVDB', 'MDBList']) assert.ok(!links.some(l => l.label === gone), gone);
});

test('MDBList score: 0-100 scale normalised, fetched by tmdb id, cached detached', async () => {
  assert.equal(normalizeMDBListScore({ score: 84 }), 8.4);
  assert.equal(normalizeMDBListScore({ score: 8.4 }), 8.4);
  assert.equal(normalizeMDBListScore({ score: null, score_average: 73 }), 7.3);
  assert.equal(normalizeMDBListScore({}), null);
  assert.equal(normalizeMDBListScore(null), null);
  assert.equal(normalizeMDBListScore({ score: 0 }), null); // 0 = unrated, never a chip

  // Per-source payload (shape/scales verified live 2026-12-13): every
  // source's `score` is 0–100; stored normalised to 0–10.
  const payload = {
    score: 92,
    ratings: [
      { source: 'imdb', value: 9.5, score: 95 }, { source: 'metacritic', value: 87, score: 87 },
      { source: 'trakt', value: 93, score: 93 }, { source: 'tomatoes', value: 96, score: 96 },
      { source: 'popcorn', value: 97, score: 97 }, { source: 'letterboxd', value: 4.4, score: 88 },
      { source: 'myanimelist', value: null, score: null }, { source: 'tmdb', value: 89, score: 89 },
    ],
  };
  assert.deepEqual(normalizeMDBListTitleRatings(payload), {
    mdblist: 9.2, imdb: 9.5, metacritic: 8.7, tomatoes: 9.6, popcorn: 9.7, letterboxd: 8.8,
  });

  const seen = [];
  const fakeFetch = async (url) => {
    seen.push(url);
    return { ok: true, status: 200, json: async () => payload };
  };
  const fetched = await fetchMDBListRatings({ type: 'tv', tmdbId: 1396 }, 'KEY', fakeFetch);
  assert.equal(fetched.mdblist, 9.2);
  assert.ok(seen[0].includes('/tmdb/show/1396'));
  assert.ok(seen[0].includes('apikey=KEY'));
  assert.equal((await fetchMDBListRatings({ type: 'movie', imdbId: 'tt0111161' }, 'KEY', fakeFetch)).imdb, 9.5);
  assert.ok(seen[1].includes('/imdb/movie/tt0111161'));
  assert.equal(await fetchMDBListRatings({ type: 'tv', tmdbId: 1 }, '', fakeFetch), null);
  assert.equal(seen.length, 2); // no key → no request

  const item = { externalRatings: { tmdb: 8.5 } };
  assert.equal(applyMDBListRatings(item, fetched), true);
  assert.equal(item.externalRatings.mdblist, 9.2);
  assert.equal(item.externalRatings.tomatoes, 9.6);
  const synced = { externalRatings: { mdblist: 9.1, imdb: 9.0 } }; // synced/AIO values already there win
  assert.equal(applyMDBListRatings(synced, fetched), true);
  assert.equal(synced.externalRatings.mdblist, 9.1);
  assert.equal(synced.externalRatings.imdb, 9.0);
  assert.equal(synced.externalRatings.popcorn, 9.7);

  // migrate keeps the new keys (0–10 store) and drops unknown ones.
  assert.deepEqual(cleanExternalRatings({ tomatoes: 9.6, letterboxd: 5.8, bogus: 5 }), { tomatoes: 9.6, letterboxd: 5.8 });
  assert.deepEqual(cleanExternalRatings({ anilist: 0, imdb: 8 }), { imdb: 8 }); // +null-era 0s dropped
});

test('cacheAllMDBListRatings warms unstamped titles once, dedupes in-flight', async () => {
  const seen = [];
  const payload = { score: 80, ratings: [{ source: 'imdb', value: 8.1, score: 81 }] };
  const fakeFetch = async (url) => {
    seen.push(url);
    return { ok: true, status: 200, json: async () => payload };
  };
  const store = {
    integrations: { mdblist: { apiKey: 'KEY' } },
    library: [
      { id: 'a', title: 'A', type: 'tv', tmdbId: 1, episodes: {}, seasons: [], externalRatings: {} },
      { id: 'b', title: 'B', type: 'tv', tmdbId: 2, episodes: {}, seasons: [], externalRatings: {}, mdblistRatingsAt: '2026-01-01T00:00:00.000Z' },
      { id: 'c', title: 'C', type: 'tv', episodes: {}, seasons: [], externalRatings: {} },
    ],
  };
  assert.equal(await cacheAllMDBListRatings(store, { fetchImpl: fakeFetch }), 1);
  assert.equal(seen.length, 1); // only the unstamped, id-carrying title was fetched
  assert.ok(store.library[0].mdblistRatingsAt);
  assert.equal(store.library[0].externalRatings.mdblist, 8);
  assert.equal(store.library[0].externalRatings.imdb, 8.1);
  assert.equal(await cacheAllMDBListRatings(store, { fetchImpl: fakeFetch }), 0);
  assert.equal(seen.length, 1); // second sweep: everything stamped, zero requests

  // no key → no-op
  assert.equal(await cacheAllMDBListRatings({ integrations: {}, library: store.library }, { fetchImpl: fakeFetch }), 0);
  assert.equal(seen.length, 1);

  // concurrent ensure() calls for one title share a single request
  let calls = 0;
  const slowFetch = async () => {
    calls++;
    await new Promise(r => setTimeout(r, 20));
    return { ok: true, status: 200, json: async () => payload };
  };
  const item = { id: 'x', type: 'tv', tmdbId: 9 };
  const [r1, r2] = await Promise.all([
    ensureMDBListRatings(item, 'KEY', slowFetch),
    ensureMDBListRatings(item, 'KEY', slowFetch),
  ]);
  assert.equal(calls, 1);
  assert.deepEqual(r1, r2);
});
