import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tagUseCounts, renameTag, recolorTag, mergeTag, deleteTag } from '../src/js/tags.js';

const store = () => ({
  vtags: [
    { id: 'fav', label: 'Favorite', color: '#E5485D' },
    { id: 'gem', label: 'Gem', color: '#C8A24B' },
    { id: 'peak', label: 'Peak', color: '#B89830' },
    { id: 'comfort', label: 'Comfort', color: '#6FA287' },
    { id: 'wholesome', label: 'Wholesome', color: '#8FBF7A' },
    { id: 'dead', label: 'Sports', color: '#5C93A8' },
  ],
  library: [
    { id: '1', vtags: ['peak', 'gem', 'fav'] },
    { id: '2', vtags: ['gem'] },
    { id: '3', vtags: ['comfort', 'wholesome'] },
    { id: '4', vtags: [] },
  ],
});

test('use counts cover every definition incl. zero-use', () => {
  const c = tagUseCounts(store());
  assert.equal(c.get('gem'), 2);
  assert.equal(c.get('fav'), 1);
  assert.equal(c.get('dead'), 0);
});

test('merge moves uses, dedupes, drops definition', () => {
  const s = store();
  const r1 = mergeTag(s, 'gem', 'fav');
  const r2 = mergeTag(s, 'peak', 'fav');
  assert.equal(r1.ok, true);
  assert.equal(r2.ok, true);
  assert.deepEqual(s.library[0].vtags, ['fav']);
  assert.deepEqual(s.library[1].vtags, ['fav']);
  assert.ok(!s.vtags.some(t => t.id === 'gem'));
  assert.ok(!s.vtags.some(t => t.id === 'peak'));
  assert.equal(tagUseCounts(s).get('fav'), 2);
});

test('merge rejects self / unknown ids', () => {
  const s = store();
  assert.equal(mergeTag(s, 'gem', 'gem').ok, false);
  assert.equal(mergeTag(s, 'nope', 'fav').ok, false);
  assert.equal(mergeTag(s, 'gem', 'nope').ok, false);
});

test('delete strips uses and definition', () => {
  const s = store();
  const r = deleteTag(s, 'wholesome');
  assert.equal(r.ok, true);
  assert.equal(r.removed, 1);
  assert.deepEqual(s.library[2].vtags, ['comfort']);
  assert.equal(deleteTag(s, 'wholesome').ok, false);
});

test('rename guards empty and duplicates, trims', () => {
  const s = store();
  assert.equal(renameTag(s, 'fav', '  Best  ').ok, true);
  assert.equal(s.vtags.find(t => t.id === 'fav').label, 'Best');
  assert.equal(renameTag(s, 'fav', '').ok, false);
  assert.equal(renameTag(s, 'fav', 'gem').ok, false);
  assert.equal(renameTag(s, 'fav', 'Comfort').ok, false);
});

test('recolor validates hex', () => {
  const s = store();
  assert.equal(recolorTag(s, 'fav', '#123abc').ok, true);
  assert.equal(s.vtags[0].color, '#123abc');
  assert.equal(recolorTag(s, 'fav', 'red').ok, false);
  assert.equal(recolorTag(s, 'fav', '#12345').ok, false);
});
