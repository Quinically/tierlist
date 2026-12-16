import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildExportDoc } from '../src/js/exportOptions.js';

const state = () => ({
  library: [{
    id: 'a', title: 'Some Title', review: 'a long review', note: 'a one-liner',
    rating: '9/10', scores: { story: 8 }, episodes: { '1:1': { note: 'episode note' } },
  }],
  metrics: [{ id: 'story', name: 'Story' }],
});

test('no options: plain copy, everything kept, no marker', () => {
  const doc = buildExportDoc(state());
  assert.equal(doc.library[0].review, 'a long review');
  assert.equal(doc.library[0].note, 'a one-liner');
  assert.equal('exportedWith' in doc, false);
  assert.ok(doc.exportedAt);
});

test('include-all options keep writing and say so', () => {
  const doc = buildExportDoc(state(), { includeReviews: true, includeNotes: true });
  assert.equal(doc.library[0].review, 'a long review');
  assert.deepEqual(doc.exportedWith, { reviews: true, notes: true, uncleanTitles: true, secretsRedacted: true, scores: true, episodes: true });
});

test('excluding reviews/one-liners strips only the copy, never the store', () => {
  const s = state();
  const doc = buildExportDoc(s, { includeReviews: false, includeNotes: false });
  assert.equal('review' in doc.library[0], false);
  assert.equal('note' in doc.library[0], false);
  assert.deepEqual(doc.exportedWith, { reviews: false, notes: false, uncleanTitles: true, secretsRedacted: true, scores: true, episodes: true });
  // Original untouched; scores and marked rating ride along. Episode notes
  // are writing, so they strip with the one-liners toggle.
  assert.equal(s.library[0].review, 'a long review');
  assert.equal(s.library[0].note, 'a one-liner');
  assert.equal(doc.library[0].rating, '9/10');
  assert.equal('note' in doc.library[0].episodes['1:1'], false);
  assert.equal(s.library[0].episodes['1:1'].note, 'episode note');
});

test('each exclusion is independent', () => {
  const doc = buildExportDoc(state(), { includeReviews: false });
  assert.equal('review' in doc.library[0], false);
  assert.equal(doc.library[0].note, 'a one-liner');
  assert.deepEqual(doc.exportedWith, { reviews: false, notes: true, uncleanTitles: true, secretsRedacted: true, scores: true, episodes: true });
  assert.equal(doc.library[0].episodes['1:1'].note, 'episode note'); // notes kept -> episode notes kept
});

test('excluding unclean titles drops flagged titles from the copy only', () => {
  const s = state();
  s.library.push({ id: 'u', title: 'Unclean One', hideInClean: true, review: 'x', note: 'y' });
  s.library.push({ id: 'c', title: 'Clean One', hideInClean: false, review: 'x', note: 'y' });
  const doc = buildExportDoc(s, { includeUncleanTitles: false });
  assert.deepEqual(doc.library.map(i => i.id), ['a', 'c']);
  assert.deepEqual(doc.exportedWith, { reviews: true, notes: true, uncleanTitles: false, secretsRedacted: true, scores: true, episodes: true });
  // Store untouched: flagged title still there, writing kept by default.
  assert.equal(s.library.length, 3);
  assert.equal(doc.library[0].review, 'a long review');
});

test('unclean titles are included by default', () => {
  const s = state();
  s.library.push({ id: 'u', title: 'Unclean One', hideInClean: true });
  const doc = buildExportDoc(s, { includeReviews: false });
  assert.deepEqual(doc.library.map(i => i.id), ['a', 'u']);
});

test('downloaded exports always redact secrets; internal saves keep them', () => {
  const s = state();
  s.apiKey = 'tmdb-secret';
  s.integrations = {
    mdblist: { apiKey: 'mdb-secret', lastSyncAt: '2026-01-01' },
    tvdb: { apiKey: 'tvdb-secret', pin: '1234' },
    aiostreams: { baseUrl: 'https://example.invalid' },
    openrouter: { apiKey: 'or-secret', model: 'some/model' },
  };
  const doc = buildExportDoc(s, { includeReviews: true, includeNotes: true });
  assert.equal(doc.apiKey, '');
  assert.equal(doc.integrations.mdblist.apiKey, '');
  assert.equal(doc.integrations.tvdb.apiKey, '');
  assert.equal(doc.integrations.tvdb.pin, '');
  assert.equal(doc.integrations.aiostreams.baseUrl, '');
  assert.equal(doc.integrations.openrouter.apiKey, '');
  assert.equal(doc.integrations.openrouter.model, 'some/model'); // model id is not a secret
  assert.equal(doc.integrations.mdblist.lastSyncAt, '2026-01-01'); // non-secret metadata kept
  // Store untouched.
  assert.equal(s.apiKey, 'tmdb-secret');
  assert.equal(s.integrations.tvdb.pin, '1234');
  // No options = internal persist shape: secrets retained for the on-disk file.
  assert.equal(buildExportDoc(s).apiKey, 'tmdb-secret');
});

test('legacy top-level secrets never ride along in downloaded exports', () => {
  const s = state();
  s.traktClientSecret = 'trakt-secret';
  s.traktAccessToken = 'trakt-token';
  s.mdblistApiKey = 'legacy-mdblist';
  s.tvdbPin = 'legacy-pin';
  s.aioStreamsBase = 'https://legacy.example';
  s.library[0].frameMeta = { 'shot.png': { time: 'my private time note' } };
  s.library[0].frameTags = { 'shot.png': ['secret-character'] };
  s.library[0].progress = 'halfway through my private watch';
  const doc = buildExportDoc(s, { includeReviews: false, includeNotes: false });
  const json = JSON.stringify(doc);
  for (const secret of ['trakt-secret', 'trakt-token', 'legacy-mdblist', 'legacy-pin', 'legacy.example', 'my private time note', 'secret-character', 'halfway through my private watch']) {
    assert.ok(!json.includes(secret), `export leaked: ${secret}`);
  }
  assert.equal(s.traktClientSecret, 'trakt-secret'); // store untouched
});

test('excluding scores/episodes strips numbers and episode+frame data, titles remain', () => {
  const s = state();
  s.library[0].seasons = [{ number: 1, episodeCount: 2 }];
  s.library[0].screenshots = ['shot.png'];
  s.library[0].externalRatings = { tmdb: 8.1 };
  const doc = buildExportDoc(s, { includeScores: false, includeEpisodes: false });
  const it = doc.library[0];
  assert.equal(it.title, 'Some Title');
  assert.equal('scores' in it, false);
  assert.equal('rating' in it, false);
  assert.equal('externalRatings' in it, false);
  assert.deepEqual(it.episodes, {});
  assert.deepEqual(it.seasons, []);
  assert.deepEqual(it.screenshots, []);
  assert.equal(doc.exportedWith.scores, false);
  assert.equal(doc.exportedWith.episodes, false);
  assert.equal(s.library[0].scores.story, 8); // store untouched
});

test('null state stays null', () => {
  assert.equal(buildExportDoc(null), null);
});
