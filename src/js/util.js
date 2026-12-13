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
// so "Ippo", "Sousou" or "Hajimete" find their posters.
export function searchHaystack(item) {
  return `${item.title || ''} ${item.year || ''} ${(item.genres || []).join(' ')} ${(item.altTitles || []).join(' ')} ${item.note || ''} ${item.review || ''}`;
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
