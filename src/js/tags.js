// tags.js — pure tag-definition operations (rename/recolor/merge/delete).
// No DOM. The Settings manager and one-off taxonomy cleanups both use these,
// so merges move uses identically everywhere.

export function tagUseCounts(store) {
  const counts = new Map((store.vtags || []).map(t => [t.id, 0]));
  for (const item of store.library || []) {
    for (const id of item.vtags || []) {
      if (counts.has(id)) counts.set(id, counts.get(id) + 1);
    }
  }
  return counts;
}

const findTag = (store, id) => (store.vtags || []).find(t => t.id === id) || null;

export function renameTag(store, id, label) {
  const tag = findTag(store, id);
  const clean = String(label ?? '').trim().replace(/\s+/g, ' ');
  if (!tag || !clean) return { ok: false, error: 'empty' };
  const clash = (store.vtags || []).some(t => t.id !== id && (t.label || '').trim().toLowerCase() === clean.toLowerCase());
  if (clash) return { ok: false, error: 'duplicate-label' };
  tag.label = clean;
  return { ok: true };
}

export function recolorTag(store, id, color) {
  const tag = findTag(store, id);
  const clean = String(color ?? '').trim();
  if (!tag || !/^#[0-9a-fA-F]{6}$/.test(clean)) return { ok: false, error: 'bad-color' };
  tag.color = clean;
  return { ok: true };
}

// Move every use of `fromId` onto `intoId`, dedupe per item, drop the source
// definition. Order on each item: target keeps its earliest position.
export function mergeTag(store, fromId, intoId) {
  const from = findTag(store, fromId);
  const into = findTag(store, intoId);
  if (!from || !into || fromId === intoId) return { ok: false, error: 'bad-merge' };
  let moved = 0;
  for (const item of store.library || []) {
    const tags = item.vtags || [];
    if (!tags.includes(fromId)) continue;
    const next = [];
    for (const t of tags) {
      const mapped = t === fromId ? intoId : t;
      if (!next.includes(mapped)) next.push(mapped);
    }
    item.vtags = next;
    moved++;
  }
  store.vtags = (store.vtags || []).filter(t => t.id !== fromId);
  return { ok: true, moved };
}

export function deleteTag(store, id) {
  if (!findTag(store, id)) return { ok: false, error: 'not-found' };
  let removed = 0;
  for (const item of store.library || []) {
    if ((item.vtags || []).includes(id)) {
      item.vtags = item.vtags.filter(t => t !== id);
      removed++;
    }
  }
  store.vtags = (store.vtags || []).filter(t => t.id !== id);
  return { ok: true, removed };
}
