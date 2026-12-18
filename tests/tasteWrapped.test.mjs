import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeTaste, formatWatchTime } from '../src/js/taste.js';
import { tonightBuckets, heroContinueCandidate, continueRowSelection } from '../src/js/tonight.js';
import { buildWrapped, wrappedNarrative } from '../src/js/wrapped.js';

const metrics = [
  { id: 'enjoyment', name: 'Enjoyment', weight: 1 },
  { id: 'story', name: 'Story', weight: 2 },
  { id: 'impact', name: 'Impact', weight: 1 },
];
const E = 'enjoyment', S = 'story', I = 'impact';

const movie = (id, title, o = {}) => ({
  id, title, year: '2020', type: 'movie', status: 'completed', era: 'P3',
  genres: ['Drama'], scores: {}, episodes: {}, seasons: [], foggy: false, forgot: false,
  enrich: { reviewed: {}, doneAt: '' }, addedAt: '2026-01-01', ...o,
});

const state = {
  metrics, pillarPreset: 'balanced', phases: [{ code: 'P3', name: 'P3 · Now' }],
  vtags: [{ id: 'tag-x', label: 'Favorite', color: '#c9b48a' }],
  library: [
    movie('a', 'Alpha', {
      genres: ['Drama', 'Romance'], runtimeMinutes: 120, vtags: ['tag-x'],
      scores: { [E]: 10, [S]: 2, [I]: 2 }, watchFinished: '2026-03-01',
    }),
    movie('b', 'Beta', {
      genres: ['Drama'], runtimeMinutes: 90,
      scores: { [E]: 8, [S]: 8, [I]: 8 }, watchFinished: '2026-05-01',
    }),
    movie('c', 'Gamma', {
      genres: ['Comedy'], status: 'planning', runtimeMinutes: 100, scores: {},
      enrich: { reviewed: { [E]: true, [S]: true }, doneAt: '' },
    }),
    movie('d', 'Delta', {
      genres: ['Drama'], status: 'completed', foggy: true, scores: { [E]: 10 }, memoryEnjoyment: 7,
    }),
    {
      id: 'e', title: 'Echo Series', year: '2021', type: 'tv', status: 'watching', era: 'P3',
      genres: ['Drama', 'Sci-Fi & Fantasy'], runtimeMinutes: 50,
      scores: { [E]: 8, [S]: 8 },
      seasons: [{ number: 1, episodeCount: 4 }],
      episodes: {
        '1:1': { season: 1, number: 1, title: 'One', watched: true, rating: 8, watchedAt: '2026-02-01' },
        '1:2': { season: 1, number: 2, title: 'Two', watched: true, rating: 6, watchedAt: '2026-02-08' },
      },
      enrich: { reviewed: { [E]: true }, doneAt: '' }, addedAt: '2026-01-02',
    },
  ],
};

test('taste DNA: planning and foggy never count toward the denominator', () => {
  const t = computeTaste(state);
  assert.equal(t.dna.watchedTotal, 3); // Alpha, Beta, Echo (not planning Gamma, not foggy Delta)
  assert.equal(t.dna.basedOn, 3);
  assert.equal(t.dna.top.name, 'Drama');
  assert.equal(t.dna.top.pct, 100);
  assert.equal(t.counts.completed, 2);
  assert.equal(t.counts.ongoing, 1);
  assert.equal(t.counts.episodesWatched, 2);
});

test('watch time: movies by runtime, series by watched episodes x runtime; missing is counted not guessed', () => {
  const t = computeTaste(state);
  // Alpha 120 + Beta 90 + Echo 2 eps x 50 = 310
  assert.equal(t.watchTime.minutes, 310);
  assert.equal(t.watchTime.display, '~5h 10m');
  assert.equal(t.watchTime.missingRuntime, 0);
  assert.equal(formatWatchTime(64 * 1440 + 16 * 60), '~64d 16h');
});

test('fingerprint: divisive + preset flip surfaces the love/craft split', () => {
  const t = computeTaste(state);
  assert.equal(t.divisive[0].item.id, 'a'); // love 10 vs craft/meaning 2
  assert.ok(t.presetFlips.some(f => f.item.id === 'a' && f.presetId === 'heart'));
});

test('wrapped: only dated finishes claim a year, coverage prints beside it', () => {
  const w = buildWrapped(state);
  assert.equal(w.year, 2026);
  assert.equal(w.finished, 2);
  assert.equal(w.coverage.completedTotal, 2);
  assert.equal(w.episodes.datedInYear, 2); // Echo eps dated 2026-02
  assert.match(wrappedNarrative(w), /2 of 2 non-memory completed titles carry a dated finish/);
  const undated = buildWrapped({ ...state, library: state.library.map(i => ({ ...i, watchFinished: '' })) });
  assert.equal(undated.year, null);
  assert.match(wrappedNarrative(undated), /No dated finishes yet/);
});

test('tonight buckets: continue, start, finish-soon, rewatch-memory', () => {
  const b = tonightBuckets(state);
  assert.equal(b.continue[0].item.id, 'e');
  assert.equal(b.continue[0].next.number, 3);
  assert.equal(b.finishSoon[0].item.id, 'e'); // exactly 2 pending metrics left
  assert.ok(!b.finishSoon.some(x => x.item.id === 'c')); // planning excluded from finish-soon
  assert.equal(b.rewatchMemory[0].id, 'd');
  assert.ok(b.oneSitting.some(x => x.item.id === 'c')); // planning movie, 100 min
});

test('tonight start: newest first at equal priority/runtime; foggy watching never continues', () => {
  const s2 = {
    metrics,
    library: [
      movie('new', 'Newer', { status: 'planning', watchNext: true, addedAt: 200000 }),
      movie('old', 'Older', { status: 'planning', watchNext: true, addedAt: 100000 }),
      {
        id: 'fz', title: 'Foggy Show', type: 'tv', status: 'watching', foggy: true, scores: {},
        seasons: [{ number: 1, episodeCount: 2 }],
        episodes: { '1:1': { season: 1, number: 1, title: 'One', watched: true } },
        enrich: { reviewed: {}, doneAt: '' },
      },
    ],
  };
  const b = tonightBuckets(s2);
  assert.deepEqual(b.start.map(i => i.id), ['new', 'old']); // momentum over oldest-debt guilt
  assert.ok(!b.continue.some(x => x.item.id === 'fz'));
});

test('tonight continue: freshest tick first, undated last, dropped never almost-scored', () => {
  const show = (id, watchedAt, rating) => ({
    id, title: id, type: 'tv', status: 'watching', scores: {},
    seasons: [{ number: 1, episodeCount: 3 }],
    episodes: {
      '1:1': { season: 1, number: 1, title: 'One', watched: true, rating, watchedAt },
      '1:2': { season: 1, number: 2, title: 'Two', watched: false },
    },
    enrich: { reviewed: {}, doneAt: '' },
  });
  const s3 = {
    metrics,
    library: [
      show('stale', '2026-09-01', 9),
      show('fresh', '2026-12-15', 4),
      show('undated', '', 8),
      movie('qd', 'Quit Show', { status: 'dropped', enrich: { reviewed: { [E]: true }, doneAt: '' } }),
    ],
  };
  const b = tonightBuckets(s3);
  assert.deepEqual(b.continue.map(x => x.item.id), ['fresh', 'stale', 'undated']);
  assert.equal(b.continue[0].lastRating, 4);
  assert.ok(!b.finishSoon.some(x => x.item.id === 'qd')); // dropped never resurfaces as homework
});

test('hero candidate comes from the full pool, not a slice', () => {
  const now = Date.parse('2026-12-17T12:00:00');
  const entry = (id, daysAgo, lastRating) => ({
    item: { id }, lastWatchedAt: new Date(now - daysAgo * 86400000).toISOString().slice(0, 10), lastRating,
  });
  const b = { continue: [entry('s1', 90, 9), entry('s2', 60, 9), entry('s3', 40, 9), entry('s4', 20, 9), entry('fresh', 1, 5)] };
  const hero = heroContinueCandidate(b, now);
  assert.equal(hero.entry.item.id, 'fresh'); // 5th in the list, still found
  assert.equal(hero.tier, 'fresh');
  const undated = { continue: [entry('d1', 30, 5), { item: { id: 'u1' }, lastWatchedAt: '', lastRating: 9 }] };
  assert.equal(heroContinueCandidate(undated, now).tier, 'undatedHot');
  const future = { continue: [{ item: { id: 'f1' }, lastWatchedAt: '2027-01-01', lastRating: 7 }] };
  assert.equal(heroContinueCandidate(future, now).tier, 'fresh'); // clock skew clamps to fresh, never invisible
});

test('continue row selection reserves undated and stale-loved slots', () => {
  const now = Date.parse('2026-12-17T12:00:00');
  const e = (id, daysAgo, lastRating) => ({
    item: { id }, lastWatchedAt: daysAgo === null ? '' : new Date(now - daysAgo * 86400000).toISOString().slice(0, 10), lastRating,
  });
  const cont = [e('d1', 1, 5), e('d2', 2, 5), e('d3', 3, 5), e('d4', 4, 5), e('d5', 5, 5), e('d6', 6, 5), e('undated', null, 9), e('stale9', 40, 9)];
  const sel = continueRowSelection(cont, 6, now).map(x => x.item.id);
  assert.ok(sel.includes('undated')); // would be invisible under a plain date-desc top-6
  assert.ok(sel.includes('stale9'));
  assert.equal(sel.length, 6);
  assert.deepEqual(sel.slice(0, 3), ['d1', 'd2', 'd3']);
});

test('continue row fill: highest-rated remaining wins the last slot over a dated 5', () => {
  const now = Date.parse('2026-12-17T12:00:00');
  const e = (id, daysAgo, lastRating) => ({
    item: { id }, lastWatchedAt: daysAgo === null ? '' : new Date(now - daysAgo * 86400000).toISOString().slice(0, 10), lastRating,
  });
  const cont = [e('d1', 1, 5), e('d2', 2, 5), e('d3', 3, 5), e('d4', 4, 5), e('d5', 5, 5), e('d6', 6, 5), e('u1', null, 9), e('u2', null, 9), e('s9', 40, 9)];
  const sel = continueRowSelection(cont, 6, now).map(x => x.item.id);
  assert.equal(sel.length, 6);
  assert.ok(sel.includes('u1') && sel.includes('s9'));
  assert.ok(sel.includes('u2') || sel.includes('d4')); // second undated 9 takes the fill slot over dated 5s
  assert.ok(sel.includes('u2')); // rating-aware fill: u2 (9) beats d4 (5)
});

test('tonight dismissed ids are excluded from every bucket', () => {
  const b = tonightBuckets(state, { dismissedIds: ['e'] });
  assert.ok(!b.continue.some(x => x.item.id === 'e'));
  assert.ok(!b.finishSoon.some(x => x.item.id === 'e'));
});

test('wrapped narrative names the love-vs-craft split, not just counts', () => {
  const w = buildWrapped(state);
  const text = wrappedNarrative(w);
  assert.match(text, /Loved more than it deserved: Alpha/);
  assert.match(text, /Top of the year: Beta/);
});
