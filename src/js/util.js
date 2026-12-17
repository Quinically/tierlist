// util.js — tiny shared helpers.
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function escapeHTML(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function debounce(fn, ms) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

export function normTitle(s = '') {
  return String(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

// Everything the wall search matches against — including alternative titles,
// so "Ippo", "Sousou" or "Hajimete" find their posters, and your own episode
// notes, so a half-remembered phrase from an episode note finds its show.
export function searchHaystack(item) {
  const epText = Object.values(item.episodes || {})
    .map(e => `${e?.title || ''} ${e?.note || ''}`).join(' ');
  return `${item.title || ''} ${item.year || ''} ${(item.genres || []).join(' ')} ${(item.altTitles || []).join(' ')} ${item.note || ''} ${item.review || ''} ${epText}`;
}

const escapeRegExp = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// The matched line from your own writing, windowed around the hit and
// highlighted. Returns { kind, html } with html already escaped + marked,
// or null when the query only matched title/meta fields (nothing to show).
export function searchSnippet(item, query, maxLen = 150) {
  const rawQ = String(query || '').trim();
  if (!rawQ) return null;
  const sources = [];
  if (item.note) sources.push({ text: String(item.note), kind: 'one-liner' });
  if (item.review) sources.push({ text: String(item.review), kind: 'review' });
  for (const e of Object.values(item.episodes || {})) {
    if (e?.note) sources.push({ text: String(e.note), kind: 'episode note' });
  }
  const terms = [rawQ, ...normTitle(rawQ).split(' ').filter(Boolean)];
  for (const src of sources) {
    const lower = src.text.toLowerCase();
    let idx = -1, term = '';
    for (const t of terms) {
      const i = lower.indexOf(t.toLowerCase());
      if (i >= 0) { idx = i; term = t; break; }
    }
    if (idx < 0) continue;
    const start = Math.max(0, idx - 55);
    const end = Math.min(src.text.length, idx + term.length + 75, start + maxLen);
    const slice = src.text.slice(start, end);
    const highlighted = escapeHTML(slice).replace(
      new RegExp(escapeRegExp(escapeHTML(term)), 'gi'),
      (m) => `<mark>${m}</mark>`,
    );
    return {
      kind: src.kind,
      html: `${start > 0 ? '…' : ''}${highlighted}${end < src.text.length ? '…' : ''}`,
    };
  }
  return null;
}

// "September 2026", "2019?", "summer 2011", "as a kid" — kept as free text.
export function displayStamp(s) {
  const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]} ${['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][+m[2] - 1]} ${m[1]}` : String(s || '');
}

export function timeStamp(ts) {
  if (!ts) return '';
  try { return new Date(ts).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }); }
  catch { return ''; }
}

// Let the visible view repaint itself when global inputs change (e.g. metric weights)
let viewRefresh = null;
export const setViewRefresh = (fn) => { viewRefresh = fn || null; };
export const fireViewRefresh = () => { if (viewRefresh) { try { viewRefresh(); } catch (e) { console.warn('view refresh failed', e); } } };

export const STATUSES = [
  { v: 'watching', label: 'Watching' },
  { v: 'completed', label: 'Completed' },
  { v: 'planning', label: 'Planning' },
  { v: 'paused', label: 'Paused' },
  { v: 'dropped', label: 'Dropped' },
  { v: 'scattered', label: 'Scattered' },
  { v: 'rewatching', label: 'Rewatching' },
];

export function statusLabel(v) {
  return STATUSES.find(s => s.v === v)?.label || v || '';
}
