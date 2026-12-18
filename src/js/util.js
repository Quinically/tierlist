// util.js — tiny shared helpers.
import { episodeCode } from './episodes.js';
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function escapeHTML(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function debounce(fn, ms) {
  let t;
  const debounced = (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
  debounced.cancel = () => clearTimeout(t);
  return debounced;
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
  return `${item.title || ''} ${item.year || ''} ${(item.genres || []).join(' ')} ${(item.altTitles || []).join(' ')} ${item.note || ''} ${item.review || ''} ${item.progress || ''} ${item.dropReason || ''} ${epText}`;
}

const escapeRegExp = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// The matched line from your own writing, windowed around the hit.
// Full-phrase only (raw phrase first, then punctuation-insensitive): a
// snippet that isn't the matched phrase is worse than none, so single-word
// fallbacks never produce one. Highlighting is built from raw segments and
// escaped per segment — regexing escaped text corrupts entities (&amp;).
// Returns { kind, text, html, ep } or null when the query only matched
// title/meta fields. text is the plain slice (for aria-labels).
export function searchSnippet(item, query) {
  const rawQ = String(query || '').trim();
  const normQ = normTitle(rawQ);
  if (normQ.length < 2) return null;
  let cached = null;
  const sources = () => {
    if (cached) return cached;
    cached = [];
    if (item.note) cached.push({ text: String(item.note), kind: 'one-liner' });
    if (item.review) cached.push({ text: String(item.review), kind: 'review' });
    const entries = Object.entries(item.episodes || {})
      .map(([key, e]) => {
        const m = /^(\d+):(\d+)$/.exec(key);
        return { ...e, season: e.season ?? (m ? +m[1] : 0), number: e.number ?? (m ? +m[2] : 0), _key: key };
      })
      .filter(e => e && typeof e === 'object')
      .sort((a, b) => ((+a.season || 0) - (+b.season || 0)) || ((+a.number || 0) - (+b.number || 0)));
    for (const e of entries) {
      const epRef = { season: e.season, number: e.number };
      if (e.note) cached.push({ text: String(e.note), kind: `${episodeCode(e)} note`, ep: epRef });
      if (e.title) cached.push({ text: String(e.title), kind: `${episodeCode(e)} title`, ep: epRef });
    }
    if (item.progress) cached.push({ text: String(item.progress), kind: 'progress note' });
    if (item.dropReason && item.status === 'dropped') cached.push({ text: String(item.dropReason), kind: 'drop reason' });
    return cached;
  };
  const phraseRe = new RegExp(normQ.split(' ').map(escapeRegExp).join('[^a-z0-9]{1,16}'), 'i');
  const rawRe = new RegExp(escapeRegExp(rawQ), 'i');
  const build = (src, idx, termLen) => {
    let start = Math.max(0, idx - 25);
    if (start > 0) {
      const sp = src.text.indexOf(' ', start);
      if (sp >= start && sp < idx) start = sp + 1;
    }
    let end = Math.min(src.text.length, idx + termLen + 45);
    if (end < src.text.length) {
      const sp = src.text.lastIndexOf(' ', end);
      if (sp >= idx + termLen) end = sp;
    }
    const before = src.text.slice(start, idx);
    const match = src.text.slice(idx, idx + termLen);
    const after = src.text.slice(idx + termLen, end);
    return {
      kind: src.kind,
      ep: src.ep || null,
      text: `${start > 0 ? '\u2026' : ''}${before}${match}${after}${end < src.text.length ? '\u2026' : ''}`.trim(),
      html: `${start > 0 ? '\u2026' : ''}${escapeHTML(before)}<mark>${escapeHTML(match)}</mark>${escapeHTML(after)}${end < src.text.length ? '\u2026' : ''}`,
    };
  };
  for (const src of sources()) {
    const m = rawRe.exec(src.text);
    if (m) return build(src, m.index, m[0].length);
  }
  for (const src of sources()) {
    const m = phraseRe.exec(src.text);
    if (m) return build(src, m.index, m[0].length);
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
