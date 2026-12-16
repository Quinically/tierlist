import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seanceDeck, seanceTruth, cDocketQueue, gauntletPool } from '../src/js/play.js';

const metrics = [
  { id: 'enjoyment', name: 'Enjoyment', weight: 1 },
  { id: 'story', name: 'Story', weight: 2 },
  { id: 'impact', name: 'Impact', weight: 1 },
];
const E = 'enjoyment', S = 'story', I = 'impact';
const mk = (o) => ({
  title: 'Untitled', year: '2020', type: 'movie', status: 'completed', genres: [],
  scores: {}, episodes: {}, seasons: [], foggy: false, forgot: false, enrich: { reviewed: {}, doneAt: '' },
  image: 'https://example.invalid/p.jpg', ...o,
});

const state = {
  metrics, pillarPreset: 'balanced',
  library: [
    mk({ id: 'f1', title: 'Foggy One', foggy: true, memoryEnjoyment: 7 }),
    mk({ id: 'f2', title: 'Forgot One', forgot: true, memoryEnjoyment: null }),
    mk({ id: 's1', title: 'Scored One', scores: { [E]: 9, [S]: 9, [I]: 9 } }),
    mk({ id: 's2', title: 'Loved Mess', scores: { [E]: 10, [S]: 2, [I]: 2 } }),
    mk({ id: 'c1', title: 'Conflicted', scores: { [E]: 8, [S]: 'c', [I]: 'C' } }),
    mk({ id: 'n1', title: 'No Art', image: '', scores: { [E]: 5 } }),
  ],
};

test('seance deck: deterministic per date, memory lane first, art required', () => {
  const a = seanceDeck(state, '2026-12-16').map(i => i.id);
  const b = seanceDeck(state, '2026-12-16').map(i => i.id);
  assert.deepEqual(a, b);
  assert.equal(a.length, 5); // 2 memory + 3 scored (conflicted title rates 8.0 via Enjoyment alone; artless excluded)
  assert.ok(a.slice(0, 2).every(id => id.startsWith('f')));
  assert.ok(!a.includes('n1'));
});

test('seance truth: memory kinds never carry an Overall', () => {
  assert.deepEqual(seanceTruth(state.library[0], state).kind, 'foggy');
  assert.equal(seanceTruth(state.library[0], state).overall, null);
  assert.equal(seanceTruth(state.library[1], state).kind, 'forgot');
  assert.equal(seanceTruth(state.library[2], state).overall, 9);
});

test('c docket: only conflicted cells, memory lane excluded', () => {
  const q = cDocketQueue(state);
  assert.deepEqual(q.map(x => x.metric.id), [S, I]);
  assert.ok(q.every(x => x.item.id === 'c1'));
});

test('gauntlet pool: spread >= 1.5 with a unique best preset', () => {
  const pool = gauntletPool(state);
  const loved = pool.find(x => x.item.id === 's2');
  assert.ok(loved);
  assert.equal(loved.bestPresetId, 'heart'); // enjoyment-led preset inflates a love-heavy title
  assert.ok(!pool.some(x => x.item.id === 's1')); // flat 9s everywhere: no spread
});
