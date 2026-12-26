import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  epKey, parseEpKey, setEpisodeWatched, setEpisodeRating, setEpisodeNote,
  mergeEpisodeMeta, episodeList, episodeProgress, nextUnwatched,
  seasonSummaries, averageEpisodeRating, cleanEpisodes, cleanSeasons, episodeCode,
  backfillCompletedWatched, defaultSeason, isPartiallyWatched, displaySeasons, regularSeasons,
  setSeasonWatched, markWatchedThrough,
} from '../src/js/episodes.js';

test('Specials never count as a season or toward completion', () => {
  const item = {
    seasons: [
      { number: 0, name: 'Specials', episodeCount: 2 },
      { number: 1, name: 'Season 1', episodeCount: 4 },
    ],
    episodes: {},
  };
  mergeEpisodeMeta(item, [
    { season: 0, number: 1 }, { season: 0, number: 2 },
    ...[1, 2, 3, 4].map(n => ({ season: 1, number: n })),
  ]);
  assert.deepEqual(displaySeasons(item).map(s => s.number), [0, 1]); // picker still offers Specials
  assert.deepEqual(regularSeasons(item).map(s => s.number), [1]);
  assert.equal(episodeProgress(item).known, 4);
  for (const n of [1, 2, 3, 4]) setEpisodeWatched(item, 1, n, true);
  // all regular episodes watched, no specials watched -> complete, not 4/6
  assert.deepEqual({ watched: episodeProgress(item).watched, known: episodeProgress(item).known, pct: episodeProgress(item).pct }, { watched: 4, known: 4, pct: 100 });
  // a show with only specials still shows them instead of going blank
  const onlySpecial = { seasons: [{ number: 0, name: 'Specials', episodeCount: 1 }], episodes: {} };
  assert.deepEqual(regularSeasons(onlySpecial).map(s => s.number), [0]);
});

test('mark season unwatched clears only that season and keeps ratings/notes', () => {
  const item = { seasons: [{ number: 1, episodeCount: 2 }, { number: 2, episodeCount: 2 }], episodes: {} };
  mergeEpisodeMeta(item, [
    { season: 1, number: 1 }, { season: 1, number: 2 },
    { season: 2, number: 1 }, { season: 2, number: 2 },
  ]);
  setEpisodeWatched(item, 1, 1, true); setEpisodeWatched(item, 1, 2, true); setEpisodeWatched(item, 2, 1, true);
  setEpisodeRating(item, 1, 1, 9); setEpisodeNote(item, 1, 1, 'keep me');
  assert.equal(setSeasonWatched(item, 1, false), 2);
  assert.equal(episodeList(item, 1).every(e => !e.watched), true);
  assert.equal(episodeList(item, 2)[0].watched, true); // other season untouched
  assert.equal(episodeList(item, 1)[0].rating, 9);
  assert.equal(episodeList(item, 1)[0].note, 'keep me');
  assert.equal(setSeasonWatched(item, 1, false), 0); // already unwatched: no flips
});

test('mark watched till here marks through the episode in its season only', () => {
  const item = { seasons: [{ number: 1, episodeCount: 3 }, { number: 2, episodeCount: 2 }], episodes: {} };
  mergeEpisodeMeta(item, [
    { season: 1, number: 1 }, { season: 1, number: 2 }, { season: 1, number: 3 },
    { season: 2, number: 1 }, { season: 2, number: 2 },
  ]);
  assert.equal(markWatchedThrough(item, 1, 2), 2);
  assert.deepEqual(episodeList(item, 1).map(e => !!e.watched), [true, true, false]);
  assert.deepEqual(episodeList(item, 2).map(e => !!e.watched), [false, false]); // never crosses seasons
  assert.equal(markWatchedThrough(item, 1, 2), 0); // already through there
  assert.equal(markWatchedThrough(item, 1, 3), 1);
  assert.equal(markWatchedThrough(item, 9, 9), 0); // unknown episode: no-op
});

test('nextUnwatched never points at Specials when regular episodes exist', () => {
  const item = {
    seasons: [
      { number: 0, name: 'Specials', episodeCount: 2 },
      { number: 1, name: 'Season 1', episodeCount: 3 },
    ],
    episodes: {},
  };
  mergeEpisodeMeta(item, [
    { season: 0, number: 1 }, { season: 0, number: 2 },
    ...[1, 2, 3].map(n => ({ season: 1, number: n })),
  ]);
  // nothing watched yet -> the first regular episode, not S00E01
  assert.equal(episodeCode(nextUnwatched(item)), 'S01E01');
  setEpisodeWatched(item, 1, 1, true);
  setEpisodeWatched(item, 1, 2, true);
  setEpisodeWatched(item, 1, 3, true);
  // regular run finished, specials untouched -> nothing left to do
  assert.equal(nextUnwatched(item), null);
});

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

test('defaultSeason: first season when unwatched or fully watched, frontier when partial', () => {
  const mk = () => {
    const item = {
      seasons: [
        { number: 0, episodeCount: 1 }, { number: 1, episodeCount: 2 },
        { number: 2, episodeCount: 2 }, { number: 3, episodeCount: 2 },
      ],
      episodes: {},
    };
    mergeEpisodeMeta(item, [
      { season: 0, number: 1 }, { season: 1, number: 1 }, { season: 1, number: 2 },
      { season: 2, number: 1 }, { season: 2, number: 2 }, { season: 3, number: 1 }, { season: 3, number: 2 },
    ]);
    return item;
  };

  const unwatched = mk();
  assert.equal(defaultSeason(unwatched), 1); // not Specials, not next-unwatched
  assert.equal(isPartiallyWatched(unwatched), false);

  const partialS1 = mk();
  setEpisodeWatched(partialS1, 1, 1, true);
  assert.equal(defaultSeason(partialS1), 1);
  assert.equal(isPartiallyWatched(partialS1), true);

  const partialS2 = mk(); // S1 done, into S2, specials untouched
  setEpisodeWatched(partialS2, 1, 1, true); setEpisodeWatched(partialS2, 1, 2, true);
  setEpisodeWatched(partialS2, 2, 1, true);
  assert.equal(defaultSeason(partialS2), 2);
  assert.equal(isPartiallyWatched(partialS2), true);

  const full = mk(); // every regular episode watched, special unwatched
  for (const [s, n] of [[1, 1], [1, 2], [2, 1], [2, 2], [3, 1], [3, 2]]) setEpisodeWatched(full, s, n, true);
  assert.equal(defaultSeason(full), 1);
  assert.equal(isPartiallyWatched(full), false);

  const specialsOnly = mk();
  setEpisodeWatched(specialsOnly, 0, 1, true);
  assert.equal(defaultSeason(specialsOnly), 1);
  assert.equal(isPartiallyWatched(specialsOnly), false);

  const totalsAhead = { // entries for S1 watched, S2 known only as totals: not fully watched
    seasons: [{ number: 1, episodeCount: 2 }, { number: 2, episodeCount: 2 }], episodes: {},
  };
  mergeEpisodeMeta(totalsAhead, [{ season: 1, number: 1 }, { season: 1, number: 2 }]);
  setEpisodeWatched(totalsAhead, 1, 1, true); setEpisodeWatched(totalsAhead, 1, 2, true);
  assert.equal(isPartiallyWatched(totalsAhead), true);
  assert.equal(defaultSeason(totalsAhead), 1);

  assert.equal(defaultSeason({ episodes: {} }), 1);
});

test('defaultSeason follows the TVDB display split frontier', () => {
  const item = {
    seasonSplit: 'tvdb',
    tvdbSeasons: [{ number: 1, episodeCount: 2 }, { number: 2, episodeCount: 2 }],
    seasons: [{ number: 1, episodeCount: 4 }],
    episodes: {},
  };
  mergeEpisodeMeta(item, [{ season: 1, number: 1 }, { season: 1, number: 2 }, { season: 1, number: 3 }, { season: 1, number: 4 }]);
  item.episodes['1:1'].tvdbSeason = 1; item.episodes['1:1'].tvdbNumber = 1;
  item.episodes['1:2'].tvdbSeason = 1; item.episodes['1:2'].tvdbNumber = 2;
  item.episodes['1:3'].tvdbSeason = 2; item.episodes['1:3'].tvdbNumber = 1;
  item.episodes['1:4'].tvdbSeason = 2; item.episodes['1:4'].tvdbNumber = 2;
  setEpisodeWatched(item, 1, 1, true); setEpisodeWatched(item, 1, 2, true); setEpisodeWatched(item, 1, 3, true);
  assert.equal(defaultSeason(item), 2);
  setEpisodeWatched(item, 1, 4, true);
  assert.equal(defaultSeason(item), 1);
});

test('episodeList sorts and filters by season', () => {
  const item = { episodes: {} };
  mergeEpisodeMeta(item, [{ season: 2, number: 1 }, { season: 1, number: 10 }, { season: 1, number: 2 }]);
  assert.deepEqual(episodeList(item).map(e => epKey(e.season, e.number)), ['1:2', '1:10', '2:1']);
  assert.equal(episodeList(item, 1).length, 2);
});
