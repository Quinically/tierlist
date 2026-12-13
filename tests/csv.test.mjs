import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCSV } from '../src/js/settings.js';

const state = {
  pillarPreset: 'balanced',
  metrics: [
    { id: 'story', name: 'Story', weight: 2 },
    { id: 'enjoyment', name: 'Enjoyment', weight: 2 },
  ],
  vtags: [{ id: 'fav', label: 'Favorite', color: '#E5485D' }],
  library: [
    {
      title: 'Comma, "Quoted" Title', year: '2020', type: 'tv', status: 'completed', era: 'P2',
      category: 'anime', rating: '9/10', scores: { story: 8, enjoyment: 10 }, vtags: ['fav'],
      altTitles: ['Romaji Name'], note: 'line one', review: 'long\nreview', foggy: false, forgot: false,
      memoryEnjoyment: null, progress: '', watchStarted: '', watchFinished: '',
    },
    {
      title: 'Foggy One', year: '1999', type: 'movie', status: 'completed', era: 'P-1',
      category: '', rating: '', scores: { story: 10 }, vtags: [], altTitles: [],
      note: '', review: '', foggy: true, forgot: false, memoryEnjoyment: 8,
      progress: '', watchStarted: '', watchFinished: '',
    },
  ],
};

test('buildCSV escapes commas/quotes/newlines and computes Overall', () => {
  const csv = buildCSV(state);
  const lines = csv.trim().split('\n');
  assert.match(lines[0], /^Title,Year,Type,Status,Era,Category,Rating,Overall,/);
  assert.ok(csv.includes('"Comma, ""Quoted"" Title"'));
  assert.ok(csv.includes('"long\nreview"'));
  // Overall with renormalized pillars: (10*.5 + 8*.3)/.8 = 9.25 -> 9.3? itemOverall rounds to 1dp: 9.3? actually 7.4/0.8=9.25 -> 9.3 via Math.round(92.5)=93
  assert.ok(csv.includes(',9.3,'));
  assert.ok(csv.includes('Romaji Name'));
  assert.ok(csv.includes('Favorite'));
});

test('buildCSV leaves Overall blank for foggy titles, keeps memory enjoyment', () => {
  const csv = buildCSV(state);
  const foggyLine = csv.split('\n').find(l => l.startsWith('Foggy One'));
  assert.ok(foggyLine.includes(',,8,yes'), foggyLine);
});
