import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { normalizeStore } from '../src/js/migrate.js';

test('the bundled demo seed imports losslessly and carries no keys', () => {
  const seed = JSON.parse(readFileSync(new URL('../seed/tierlist.json', import.meta.url)));
  const store = normalizeStore(seed);
  assert.ok(store.library.length >= 1, 'demo seed has titles');
  assert.ok(store.library.some(i => i.title === 'Spirited Away' && i.status === 'completed'));
  assert.ok(store.library.some(i => i.foggy), 'demo seed shows a memory-lane entry');
  assert.equal(store.metrics.length >= 14, true);
  assert.equal(store.apiKey, '');
  assert.equal(store.traktAccessToken, '');
  assert.equal(store.integrations.mdblist.apiKey, '');
  assert.equal(store.integrations.tvdb.apiKey, '');
});

// Personal backup fixtures are opt-in: point TIERLIST_FIXTURE_DIR at a folder
// containing the two files below to run them; skipped everywhere else.
const FIX = (name) => {
  const p = join(process.env.TIERLIST_FIXTURE_DIR || '', name);
  return process.env.TIERLIST_FIXTURE_DIR && existsSync(p) ? p : null;
};
const OCT_FIX = FIX('tierlist-october-era.json');
const TODAY_FIX = FIX('tierlist-today.json');

test('October-era backups get pillar metrics backfilled', { skip: !OCT_FIX && 'set TIERLIST_FIXTURE_DIR to run personal-fixture tests' }, () => {
  const oct = JSON.parse(readFileSync(OCT_FIX));
  const store = normalizeStore(oct);
  const names = store.metrics.map(m => m.name.toLowerCase());
  assert.ok(names.includes('enjoyment'));
  assert.ok(names.includes('impact'));
  assert.ok(names.includes('horror'));
  assert.ok(names.includes('depth'));
  assert.equal(store.library.length, oct.library.length);
});

test('today’s backup round-trips with every field preserved', { skip: !TODAY_FIX && 'set TIERLIST_FIXTURE_DIR to run personal-fixture tests' }, () => {
  const doc = JSON.parse(readFileSync(TODAY_FIX));
  const store = normalizeStore(doc);
  for (const item of store.library) {
    assert.ok(item.id, 'item has id');
    assert.ok(['completed','watching','planning','paused','dropped','scattered','rewatching'].includes(item.status));
  }
  const rated = store.library.filter(i => Object.keys(i.scores || {}).length).length;
  assert.ok(rated >= 40, `expected scores preserved (got ${rated})`);
  assert.equal(store.phases.length, 5);
});

test('junk input is rejected with a useful error', () => {
  assert.throws(() => normalizeStore(null));
  assert.throws(() => normalizeStore({ hello: 'world' }));
  assert.throws(() => normalizeStore('a string'));
});

test('screenshots array is preserved and sanitized', () => {
  const store = normalizeStore({
    library: [{ title: 'Peak', screenshots: ['a.jpg', '../escape.jpg', 'b.png', 42, 'ok\\file.jpg'] }],
  });
  assert.deepEqual(store.library[0].screenshots, ['a.jpg', 'b.png']);
});

test('frameMeta is preserved and sanitized', () => {
  const store = normalizeStore({
    library: [{
      title: 'Peak',
      screenshots: ['a.jpg', 'b.png'],
      frameMeta: { 'a.jpg': '2026-11-11 · ep 12', 'b.png': { time: '2026-11-12' }, '../escape': 'x', 'c.jpg': 42, 'd.jpg': '' },
    }],
  });
  assert.deepEqual(store.library[0].frameMeta, { 'a.jpg': '2026-11-11 · ep 12', 'b.png': '2026-11-12' });
});

test('frameTags are preserved and sanitized', () => {
  const store = normalizeStore({
    library: [{
      title: 'Peak',
      screenshots: ['a.jpg', 'b.png'],
      frameTags: { 'a.jpg': ['Rem', 'rem', '  Sad   but not much', 'x'.repeat(60)], 'b.png': 'nope', '../escape': ['x'] },
    }],
  });
  assert.deepEqual(store.library[0].frameTags, {
    'a.jpg': ['Rem', 'Sad but not much', 'x'.repeat(24)],
  });
});

test('legacy pending status migrates to planning', () => {
  const store = normalizeStore({ library: [{ title: 'Old Entry', status: 'pending' }] });
  assert.equal(store.library[0].status, 'planning');
});
