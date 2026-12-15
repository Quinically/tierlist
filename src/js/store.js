// store.js — one source of truth: data/tierlist.json on this machine.
// The local server reads and writes it atomically; every browser tab on this
// machine sees the same library, and any AI with filesystem access can too.
// If the API is unreachable (file:// etc.), we degrade to localStorage and say so.
import { normalizeStore, blankStore } from './migrate.js';
import { buildExportDoc } from './exportOptions.js';

const LS_KEY = 'tierlist.v2';
let state = null;
let apiUp = false;
let saveTimer = null;
let lastSavedAt = 0;
const savedPill = () => document.getElementById('savedPill');

export function getState() {
  if (!state) throw new Error('store not loaded');
  return state;
}
export function hasData() { return !!state; }
export function isApiUp() { return apiUp; }
export function dataFilePath() { return storePath; }
let storePath = '';

export async function load() {
  try {
    const res = await fetch('/api/health');
    if (res.ok) {
      const h = await res.json();
      apiUp = true;
      storePath = h.dataFile || '';
    }
  } catch { apiUp = false; }

  let raw = null;
  if (apiUp) {
    try {
      const res = await fetch('/api/data', { cache: 'no-store' });
      if (res.status === 204) raw = null;          // first run — nothing saved yet
      else if (res.ok) raw = await res.json();
    } catch { /* fall through to localStorage */ }
  }
  if (!raw) {
    try { raw = JSON.parse(localStorage.getItem(LS_KEY) || 'null'); } catch { raw = null; }
  }
  if (!raw || !Array.isArray(raw.library)) {
    state = null;
    return null;
  }
  state = normalizeStore(raw);
  return state;
}

export async function loadSeed() {
  const res = await fetch('/seed/tierlist.json', { cache: 'no-store' });
  if (!res.ok) throw new Error('Seed library missing from the install.');
  const doc = await res.json();
  state = normalizeStore(doc);
  await persistNow();
  return state;
}

export async function importDoc(doc) {
  state = normalizeStore(doc);
  await persistNow();
  return state;
}

// No options = the plain backup/saved shape. With options ({includeReviews,
// includeNotes}) the returned copy has the excluded writing stripped — used
// for shareable exports only; persistNow always calls this bare.
export function exportDoc(options = null) {
  if (!state) return null;
  return buildExportDoc(state, options);
}

async function persistNow() {
  if (!state) return;
  const payload = JSON.stringify(exportDoc());
  let wrote = 'local';
  if (apiUp) {
    try {
      const res = await fetch('/api/data', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
      });
      if (!res.ok) throw new Error('Server refused the save (' + res.status + ')');
      wrote = 'disk';
    } catch (e) {
      console.warn('tierlist: server unreachable, keeping a local copy —', e.message);
      apiUp = false;
    }
  }
  // Mirror locally either way — resilience, and it keeps file:// usable.
  try { localStorage.setItem(LS_KEY, payload); } catch { /* quota — disk is the real store */ }
  lastSavedAt = Date.now();
  paintSaved(wrote);
}

export function saveSoon() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    persistNow().catch(err => {
      console.error(err);
      const el = savedPill();
      if (el) el.textContent = 'save failed';
    });
  }, 700);
}

// Flush a pending debounced save immediately (tab close/hide) so the last
// edit within the 700ms window is not lost. Uses sendBeacon when available.
export function flushSave() {
  if (!saveTimer || !state) return;
  clearTimeout(saveTimer);
  saveTimer = null;
  const payload = JSON.stringify(exportDoc());
  try { localStorage.setItem(LS_KEY, payload); } catch { /* quota */ }
  lastSavedAt = Date.now();
  let sent = false;
  if (apiUp && typeof navigator !== 'undefined' && navigator.sendBeacon) {
    try { sent = navigator.sendBeacon('/api/data', new Blob([payload], { type: 'application/json' })); } catch { sent = false; }
  }
  if (!sent) persistNow().catch(() => {});
}

// Re-read the file when idle (no pending save): if another tab/session saved
// newer data (e.g. clean flags), adopt it instead of clobbering it later.
export async function syncFromServer() {
  if (!apiUp || saveTimer || !state) return false;
  try {
    const res = await fetch('/api/data', { cache: 'no-store' });
    if (!res.ok) return false;
    const raw = await res.json();
    if (!raw || !Array.isArray(raw.library)) return false;
    const fresh = normalizeStore(raw);
    const sig = (st) => JSON.stringify({ lib: st.library, preset: st.pillarPreset, custom: st.pillarSharesCustom, density: st.posterDensity, prefs: st.wallPrefs, integrations: st.integrations });
    if (sig(fresh) === sig(state)) return false;
    state = fresh;
    return true;
  } catch { return false; }
}

export async function saveNow() {
  clearTimeout(saveTimer);
  return persistNow();
}

export function paintSaved(where) {
  const el = savedPill();
  if (!el) return;
  el.textContent = where === 'disk'
    ? 'saved ' + new Date(lastSavedAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
    : 'local copy — server off';
  el.classList.toggle('flash', where === 'disk');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('flash'), 1400);
}

export async function clearAll() {
  state = null;
  try { await fetch('/api/data', { method: 'DELETE' }); } catch { /* server down — mirror only */ }
  try { localStorage.removeItem(LS_KEY); } catch {}
}
