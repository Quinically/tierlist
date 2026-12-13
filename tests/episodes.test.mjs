import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  epKey, parseEpKey, setEpisodeWatched, setEpisodeRating, setEpisodeNote,
  mergeEpisodeMeta, episodeList, episodeProgress, nextUnwatched,
  seasonSummaries, averageEpisodeRating, cleanEpisodes, cleanSeasons, episodeCode,
  backfillCompletedWatched,
} from '../src/js/episodes.js';

test('watched/rating/note round-trip, blank clears, c is conflicted', () => {
  const item = { episodes: {} };
  setEpisodeWatched(item, 1, 4, true, '2026-12-01');
  setEpisodeRating(item, 1, 4, '9');
  setEpisodeNote(item, 1, 4, 'the rooftop scene');
  const ep = item.episodes['1:4'];
  assert.equal(ep.watched, true);
  assert.equal(ep.watchedAt, '2026-12-01');
  assert.equal(ep.rating, 9);
  assert.equal(ep.note, 'the rooftop scene');
  setEpisodeRating(item, 1, 4, 'c');
  assert.equal(item.episodes['1:4'].rating, 'c');
  setEpisodeRating(item, 1, 4, '');
  assert.equal(item.episodes['1:4'].rating, null);
  setEpisodeWatched(item, 1, 4, false);
  assert.equal(item.episodes['1:4'].watched, false);
  assert.equal(item.episodes['1:4'].watchedAt, '');
});

test('metadata merge fills titles but never clobbers user data', () => {
  const item = { episodes: {} };
  setEpisodeWatched(item, 2, 1, true, '2026-11-01');
  setEpisodeRating(item, 2, 1, 10);
  setEpisodeNote(item, 2, 1, 'perfect opener');
  mergeEpisodeMeta(item, [
    { season: 2, number: 1, title: 'TMDB title', overview: 'ov', still: 'https://x/y.jpg', airDate: '2026-01-01' },
    { season: 2, number: 2, title: 'Second', overview: 'ov2' },
  ]);
  const first = item.episodes['2:1'];
  assert.equal(first.title, 'TMDB title'); // was empty → filled
  assert.equal(first.watched, true);
  assert.equal(first.rating, 10);
  assert.equal(first.note, 'perfect opener');
  assert.equal(item.episodes['2:2'].title, 'Second');
  // A later merge with a different title must not rewrite a user-touched ep.
  mergeEpisodeMeta(item, [{ season: 2, number: 1, title: 'Other title' }]);
  assert.equal(item.episodes['2:1'].title, 'TMDB title');
});

test('progress, next unwatched, season summaries', () => {
  const item = {
    seasons: [{ number: 1, name: 'Season 1', episodeCount: 3, airDate: '' }],
    episodes: {},
  };
  mergeEpisodeMeta(item, [1, 2, 3].map(n => ({ season: 1, number: n, title: `Ep ${n}` })));
  setEpisodeWatched(item, 1, 1, true, '2026-10-01');
  setEpisodeRating(item, 1, 1, 8);
  setEpisodeRating(item, 1, 2, 6);
  const p = episodeProgress(item);
  assert.deepEqual({ watched: p.watched, rated: p.rated, known: p.known, pct: p.pct }, { watched: 1, rated: 2, known: 3, pct: 33 });
  assert.equal(episodeCode(nextUnwatched(item)), 'S01E02');
  const [s1] = seasonSummaries(item);
  assert.equal(s1.watched, 1);
  assert.equal(s1.avgRating, 7);
  assert.equal(averageEpisodeRating(item), 7);
});

test('next unwatched falls back to season lengths, then stored pointer', () => {
  const item = { seasons: [{ number: 1, episodeCount: 2 }, { number: 2, episodeCount: 2 }], episodes: {} };
  setEpisodeWatched(item, 1, 1, true);
  setEpisodeWatched(item, 1, 2, true);
  assert.equal(episodeCode(nextUnwatched(item)), 'S02E01');
  const pointed = { episodes: {}, nextEpisode: { season: 3, number: 5, title: 'Next' } };
  assert.equal(episodeCode(nextUnwatched(pointed)), 'S03E05');
});

test('foggy items never contribute an episode average', () => {
  const item = { foggy: true, episodes: {} };
  setEpisodeRating(item, 1, 1, 10);
  assert.equal(averageEpisodeRating(item), null);
});

test('cleanEpisodes/clamps junk, keeps keys canonical', () => {
  const clean = cleanEpisodes({
    '1:2': { season: 1, number: 2, title: 'T', rating: 99, watched: 1, note: 'n' },
    'bogus': { season: 'x' },
    '0:1': { title: 'Special', rating: 'c' },
  });
  assert.equal(clean['1:2'].rating, 10);
  assert.equal(clean['1:2'].watched, true);
  assert.equal(clean['0:1'].rating, 'c');
  assert.equal(Object.keys(clean).length, 2);
  assert.deepEqual(parseEpKey('2:10'), { season: 2, number: 10 });
  assert.equal(epKey(2, 10), '2:10');
});

test('cleanSeasons dedupes and sorts', () => {
  const s = cleanSeasons([{ number: 2, episodeCount: 12 }, { number: 1, episodeCount: 12 }, { number: 2, episodeCount: 99 }, { number: 'x' }]);
  assert.deepEqual(s.map(x => x.number), [1, 2]);
  assert.equal(s[1].episodeCount, 12);
});

test('backfillCompletedWatched: completed+unticked only, specials excluded, partial ticks respected', () => {
  const done = { status: 'completed', watchFinished: '2026-01-05', episodes: {} };
  mergeEpisodeMeta(done, [
    { season: 0, number: 1, title: 'Special' },
    { season: 1, number: 1, title: 'A' },
    { season: 1, number: 2, title: 'B' },
  ]);
  assert.equal(backfillCompletedWatched(done), 2); // regular seasons only
  assert.equal(done.episodes['1:1'].watched, true);
  assert.equal(done.episodes['1:1'].watchedAt, '2026-01-05');
  assert.equal(done.episodes['0:1'].watched, false);

  const partial = { status: 'completed', episodes: {} };
  mergeEpisodeMeta(partial, [{ season: 1, number: 1, title: 'A' }, { season: 1, number: 2, title: 'B' }]);
  setEpisodeWatched(partial, 1, 1, true);
  assert.equal(backfillCompletedWatched(partial), 0); // manual progress wins
  assert.equal(partial.episodes['1:2'].watched, false);

  for (const st of ['watching', 'planning', 'paused']) {
    const it = { status: st, episodes: {} };
    mergeEpisodeMeta(it, [{ season: 1, number: 1, title: 'A' }]);
    assert.equal(backfillCompletedWatched(it), 0);
  }
  const foggy = { status: 'completed', foggy: true, episodes: {} };
  mergeEpisodeMeta(foggy, [{ season: 1, number: 1, title: 'A' }]);
  assert.equal(backfillCompletedWatched(foggy), 0); // memory lane untouched
});

test('episodeList sorts and filters by season', () => {
  const item = { episodes: {} };
  mergeEpisodeMeta(item, [{ season: 2, number: 1 }, { season: 1, number: 10 }, { season: 1, number: 2 }]);
  assert.deepEqual(episodeList(item).map(e => epKey(e.season, e.number)), ['1:2', '1:10', '2:1']);
  assert.equal(episodeList(item, 1).length, 2);
});
