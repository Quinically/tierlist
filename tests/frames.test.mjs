import { test } from 'node:test';
import assert from 'node:assert/strict';
import { timeFromFilename, folderFor, tagsFromFilename, parseTimeInput, buildFrameName, framesSync } from '../src/js/frames.js';

test('OnePlus/OxygenOS screenshot names parse', () => {
  assert.equal(timeFromFilename('Screenshot_20261114_223008.png'), '2026-11-14 22:30');
  assert.equal(timeFromFilename('Screenshot_20261113_202155.jpg'), '2026-11-13 20:21');
  assert.equal(timeFromFilename('IMG_20261114_223008.jpeg'), '2026-11-14 22:30');
});

test('older Android screenshot names parse', () => {
  assert.equal(timeFromFilename('Screenshot_2026-10-28-19-53-47-13_c763d94ce369705e26f040b75d2fda41.jpg'), '2026-10-28 19:53');
  assert.equal(timeFromFilename('Screenshot_2026-11-04-17-16-23-12_abcdef.jpg'), '2026-11-04 17:16');
});

test('your convention: Character_whatever_DDMMYYYY_HHmm[SS].png', () => {
  assert.equal(timeFromFilename('Rem_smiles_10112026_230000.png'), '2026-11-10 23:00');
  assert.equal(timeFromFilename('fight-club-projection_02062026_215430.png'), '2026-06-02 21:54');
  assert.equal(timeFromFilename('Emil_chaos_31122026_003000.jpg'), '2026-12-31 00:30');
  assert.equal(timeFromFilename('10112026_230000.png'), '2026-11-10 23:00');
  // no seconds — your Light_(Evil_Laugh) example, verbatim
  assert.equal(timeFromFilename('Light_(Evil_Laugh)_11112026_1448.png'), '2026-11-11 14:48');
  assert.equal(timeFromFilename('Rem_smiles_10112026_1448.png'), '2026-11-10 14:48');
  assert.equal(timeFromFilename('No_seconds_31122026_2359.png'), '2026-12-31 23:59');
  // month/day out of range rejected
  assert.equal(timeFromFilename('Nope_32062026_230000.png'), '');
  assert.equal(timeFromFilename('Nope_10132026_230000.png'), '');
  // seven trailing digits rejected
  assert.equal(timeFromFilename('Nope_10112026_1448300.png'), '');
});

test('junk and near-misses do not match', () => {
  assert.equal(timeFromFilename('peak-moment.png'), '');
  assert.equal(timeFromFilename(''), '');
  assert.equal(timeFromFilename('2026.png'), '');
  assert.equal(timeFromFilename('rem_final_form.png'), '');
});

test('character tags parse from filename prefix, phone defaults skipped', () => {
  assert.deepEqual(tagsFromFilename('Light_Misa_L_(Evil_Laugh)_11112026_1448.png'), ['Light', 'Misa', 'L']);
  assert.deepEqual(tagsFromFilename('Light_(Evil_Laugh)_11112026_1448.png'), ['Light']);
  assert.deepEqual(tagsFromFilename('(name)_10112026_230000.png'), []);
  assert.deepEqual(tagsFromFilename('Screenshot_20261114_223008.png'), []);
  assert.deepEqual(tagsFromFilename('IMG_20261114_223008.jpg'), []);
  assert.deepEqual(tagsFromFilename('Rem_Rem_sad_(crying)_10112026_230000.png'), ['Rem', 'sad']); // case preserved from filename
  // no '(' at all → not your convention, no parsing
  assert.deepEqual(tagsFromFilename('Rem_Rem_sad_10112026_230000.png'), []);
  assert.deepEqual(tagsFromFilename('20261114_223008.png'), []); // bare digits are not characters
});

test('parseTimeInput accepts the shapes a human types', () => {
  const iso = parseTimeInput('2026-11-11 14:48');
  assert.equal(iso.date.getFullYear(), 2026);
  assert.equal(iso.date.getMonth(), 10);
  assert.equal(iso.date.getDate(), 11);
  assert.equal(iso.date.getHours(), 14);
  assert.equal(iso.withSeconds, false);

  const full = parseTimeInput('2026-11-11T14:48:30');
  assert.equal(full.withSeconds, true);
  assert.equal(full.date.getSeconds(), 30);

  const ddmmyyyy = parseTimeInput('11112026_1448');
  assert.equal(ddmmyyyy.date.getDate(), 11);
  assert.equal(ddmmyyyy.withSeconds, false);

  const withSec = parseTimeInput('11112026_144830');
  assert.equal(withSec.withSeconds, true);

  const dmy = parseTimeInput('11-11-2026 14:48');
  assert.equal(dmy.date.getMonth(), 10);

  assert.equal(parseTimeInput('banana'), null);
  assert.equal(parseTimeInput('2026-13-99 14:48'), null);
});

test('buildFrameName assembles your convention from the fields', () => {
  const t = parseTimeInput('2026-11-11 14:48:30');
  assert.equal(buildFrameName({ characters: 'Light, Misa', name: 'evil_laugh', when: t, ext: 'png' }),
    'Light_Misa_(evil_laugh)_11112026_144830.png');

  const t2 = parseTimeInput('2026-11-11 14:48');
  assert.equal(buildFrameName({ characters: 'Light', name: '', when: t2, ext: 'jpg' }),
    'Light_11112026_1448.jpg');

  assert.equal(buildFrameName({ name: 'evil_laugh', when: t2, ext: 'png' }),
    '(evil_laugh)_11112026_1448.png');

  assert.equal(buildFrameName({ characters: 'L', name: '(station)', when: null, ext: 'png' }),
    'L_(station).png');

  // dedupe characters case-insensitively, preserve order and case
  const t3 = parseTimeInput('11112026_1448');
  assert.equal(buildFrameName({ characters: 'l, light, L', name: '', when: t3, ext: 'png' }),
    'l_light_11112026_1448.png');

  // nothing given → safe unique fallback, no garbage
  const bare = buildFrameName({});
  assert.match(bare, /^frame_\d+\.png$/);
});

test('framesSync keeps stored gallery when the server is unreachable', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('down'); };
  try {
    const item = { title: 'Keep Me', screenshots: ['a.png', 'b.png'], frameMeta: { 'a.png': '2026-01-01 10:00' }, frameTags: { 'a.png': ['Rem'] } };
    const r = await framesSync(item);
    assert.equal(r.unavailable, true);
    assert.deepEqual(item.screenshots, ['a.png', 'b.png']);
    assert.equal(item.frameMeta['a.png'], '2026-01-01 10:00');
    assert.deepEqual(item.frameTags['a.png'], ['Rem']);
  } finally { globalThis.fetch = realFetch; }
});

test('folderFor keeps names filesystem-safe and readable', () => {
  assert.equal(folderFor('Death Note'), 'Death Note');
  assert.equal(folderFor('Fate/strange Fake'), 'Fate-strange Fake');
  assert.equal(folderFor('  …padded… '), '…padded…');
  assert.equal(folderFor('a/b\\c:d*e?f"g<h>i|j'), 'a-b-c-d-e-f-g-h-i-j');
  assert.equal(folderFor('..hidden..'), 'hidden');
});
