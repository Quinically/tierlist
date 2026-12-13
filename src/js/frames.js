// frames.js — Frames: peak moments, kept with the title.
// Files live on disk at data/screenshots/<Title>/ — drop images in there and they
// show up in the gallery, or upload straight from the app. Order is manual,
// drag to rearrange, stored in the title's own record.
import { saveSoon } from './store.js';
import { escapeHTML } from './util.js';

export function folderFor(title) {  // same rules as the server: no slashes, dot-dot, control chars; readable name kept
  const clean = String(title || 'Untitled')
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/[\u0000-\u001f]+/g, '-').replace(/\.\.+/g, '-')
    .trim()
    .replace(/^[.\s-]+|[.\s-]+$/g, '')
    .slice(0, 120);
  return clean || 'Untitled';
}

const enc = encodeURIComponent;
export const imgUrl = (folder, name) => `/screenshots/${enc(folder)}/${enc(name)}`;

const notify = (msg) => {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), 3200);
};

const pad2 = (n) => String(n).padStart(2, '0');
const fileExt = (name) => (String(name || '').match(/\.([a-z0-9]+)$/i)?.[1] || 'png').toLowerCase();
const characterList = (raw) => [...new Set(
  String(raw || '').split(/[,;]/).map(t => t.trim().replace(/\s+/g, ' ').slice(0, 24)).filter(Boolean),
)].slice(0, 6);

/* ---------- naming flow: pick images → set characters/name/time → filed on disk ---------- */
let fnameSession = null;
let fnameBound = false;
const fnameEl = () => ({
  overlay: document.getElementById('frameNameModal'),
  img: document.querySelector('#frameNameModal .fname-img'),
  count: document.getElementById('fnameCount'),
  file: document.getElementById('fnameFile'),
  chars: document.getElementById('fnameChars'),
  title: document.getElementById('fnameTitle'),
  time: document.getElementById('fnameTime'),
  preview: document.getElementById('fnamePreviewName'),
  skip: document.getElementById('fnameSkip'),
  add: document.getElementById('fnameAdd'),
});

export function openNameModal(files, item, onDone) {
  if (!files?.length) return;
  fnameSession = { files: [...files], item, index: 0, added: 0, skipped: 0, failed: 0, onDone };
  const { overlay, chars } = fnameEl();
  bindNameOverlayOnce();
  overlay.hidden = false;
  paintNameStep();
  chars.focus();
}

function bindNameOverlayOnce() {
  if (fnameBound) return;
  fnameBound = true;
  const { overlay, chars, title, time, skip, add } = fnameEl();
  for (const el of [chars, title, time]) el.addEventListener('input', updateNamePreview);
  chars.addEventListener('keydown', onNameKey);
  title.addEventListener('keydown', onNameKey);
  time.addEventListener('keydown', onNameKey);
  skip.addEventListener('click', () => commitNameStep(false));
  add.addEventListener('click', () => commitNameStep(true));
  overlay.addEventListener('click', (e) => { if (e.target === overlay) closeNameModal(); });
}

function onNameKey(e) {
  if (e.key === 'Enter') { e.preventDefault(); commitNameStep(true); }
  else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeNameModal(); }
}

function paintNameStep() {
  const s = fnameSession; if (!s) return;
  const f = s.files[s.index];
  const { img, count, file, chars, title, time } = fnameEl();
  if (img.src) URL.revokeObjectURL(img.src);
  img.src = URL.createObjectURL(f);
  count.textContent = `${s.index + 1} / ${s.files.length}`;
  file.textContent = f.name;
  chars.value = ''; title.value = '';
  time.value = timeFromFilename(f.name) || '';
  updateNamePreview();
}

function updateNamePreview() {
  const s = fnameSession; if (!s) return;
  const f = s.files[s.index];
  const { chars, title, time, preview } = fnameEl();
  const when = parseTimeInput(time.value);
  const ext = fileExt(f.name);
  const newName = buildFrameName({ characters: chars.value, name: title.value, when, ext, fallback: 'frame' });
  preview.textContent = '→ ' + newName;
}

async function commitNameStep(add) {
  const s = fnameSession; if (!s) return;
  const f = s.files[s.index];
  const els = fnameEl();
  if (add) {
    const when = parseTimeInput(els.time.value);
    const ext = fileExt(f.name);
    const newName = buildFrameName({ characters: els.chars.value, name: els.title.value, when, ext, fallback: 'frame' });
    els.add.disabled = true;
    els.skip.disabled = true;
    try {
      const res = await fetch(`/api/screenshots/${enc(folderFor(s.item.title))}/${enc(newName)}`, {
        method: 'PUT',
        headers: { 'Content-Type': f.type || 'image/*' },
        body: f,
      });
      if (!res.ok) throw new Error('server said ' + res.status);
      const data = await res.json();
      const finalName = data.name;
      if (!s.item.frameMeta || typeof s.item.frameMeta !== 'object') s.item.frameMeta = {};
      if (!s.item.frameTags || typeof s.item.frameTags !== 'object') s.item.frameTags = {};
      if (when) {
        s.item.frameMeta[finalName] = `${when.date.getFullYear()}-${pad2(when.date.getMonth() + 1)}-${pad2(when.date.getDate())} ${pad2(when.date.getHours())}:${pad2(when.date.getMinutes())}`;
      }
      const tags = characterList(els.chars.value);
      if (tags.length) s.item.frameTags[finalName] = tags;
      saveSoon();
      s.added++;
    } catch (e) {
      s.failed++;
      els.preview.textContent = `failed: ${e.message} — fix, or Skip`;
      els.add.disabled = false;
      els.skip.disabled = false;
      return;
    }
    els.add.disabled = false;
    els.skip.disabled = false;
  } else {
    s.skipped++;
  }
  s.index++;
  if (s.index >= s.files.length) {
    closeNameModal();
    return;
  }
  paintNameStep();
  fnameEl().chars.focus();
}

function closeNameModal() {
  const s = fnameSession;
  const { overlay } = fnameEl();
  overlay.hidden = true;
  const img = fnameEl().img;
  if (img.src) URL.revokeObjectURL(img.src);
  const done = s?.onDone;
  const added = s?.added ?? 0, skipped = s?.skipped ?? 0, failed = s?.failed ?? 0;
  fnameSession = null;
  done?.({ added, skipped, failed });
}

const pad = (n) => String(n).padStart(2, '0');

// one place that knows how to read what is typed or pasted in the time field
// returns { date, withSeconds } or null
export function parseTimeInput(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T](\d{1,2})[:.](\d{1,2})(?::(\d{1,2}))?)?$/);
  if (m) return mkDate(+m[1], +m[2], +m[3], m[4] === undefined ? 0 : +m[4], m[5] === undefined ? 0 : +m[5], m[6] === undefined ? 0 : +m[6], m[6] !== undefined);
  // phone-style tail: DDMMYYYY_HHMMSS / DDMMYYYY_HHMM
  m = s.match(/^([0-3]?\d)([01]?\d)(20\d{2})[_-]([0-2]?\d)([0-5]\d)(?:([0-5]\d))?$/);
  if (m) return mkDate(+m[3], +m[2], +m[1], +m[4], +m[5], m[6] === undefined ? 0 : +m[6], m[6] !== undefined);
  // DD-MM-YYYY [HH:MM[:SS]] or DD/MM/YYYY
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](20\d{2})(?:[ T](\d{1,2})[:.](\d{1,2})(?::(\d{1,2}))?)?$/);
  if (m) return mkDate(+m[3], +m[2], +m[1], m[4] === undefined ? 0 : +m[4], m[5] === undefined ? 0 : +m[5], m[6] === undefined ? 0 : +m[6], m[6] !== undefined);
  const d = new Date(s); // last resort — RFC 2822 and friends
  return Number.isNaN(d.getTime()) ? null : { date: d, withSeconds: d.getSeconds() !== 0 };
}
function mkDate(y, mo, d, h, mi, s, withSeconds) {
  const dt = new Date(y, mo - 1, d, h, mi, s || 0);
  if (Number.isNaN(dt.getTime())) return null;
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
  if (h > 23 || mi > 59 || (s || 0) > 59) return null;
  return { date: dt, withSeconds: !!withSeconds };
}

const slug = (s, max = 40) => String(s || '')
  .replace(/[\\/:*?"<>|()\x00-\x1f]+/g, '-')
  .replace(/\s+/g, '_')
  .replace(/_+/g, '_')
  .replace(/^[-_.]+|[-_.]+$/g, '')
  .slice(0, max);
const datePart = (d, withSeconds) =>
  `${pad(d.getDate())}${pad(d.getMonth() + 1)}${d.getFullYear()}_${pad(d.getHours())}${pad(d.getMinutes())}${withSeconds ? pad(d.getSeconds()) : ''}`;

// assembles the stored filename from the naming dialog fields
// pieces: Characters (comma separated) | (name) | DDMMYYYY_HHmm[SS]
export function buildFrameName({ characters = '', name = '', when = null, ext = 'png', fallback = 'frame' } = {}) {
  const seen = new Set(); const chars = [];
  for (const t of String(characters).split(/[,;]/)) {
    const s = slug(t.trim(), 24);
    if (!s) continue;
    const k = s.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k); chars.push(s);
    if (chars.length >= 6) break;
  }
  const core = slug(name, 40);
  const parts = [...chars];
  if (core) parts.push(`(${core})`);
  if (when) parts.push(datePart(when.date, when.withSeconds || when.date.getSeconds() !== 0));
  const cleanExt = String(ext || 'png').toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
  if (!parts.length) return `${slug(fallback, 30) || 'frame'}_${Date.now()}.${cleanExt}`;
  return `${parts.join('_')}.${cleanExt}`;
}

// Filenames may carry character names: <Char>[_<Char>...]_(name)_<ddmmyyyy_HHmm>.png
// Everything before the first '(' is a character list. Phone defaults and bare
// digits are not characters.
const TAG_STOPLIST = new Set([
  'screenshot', 'screen shot', 'screen_capture', 'screencapture', 'screen-capture',
  'capture', 'img', 'image', 'img_', 'pic', 'picture', 'photo', 'frame', 'untitled', 'untitled',
]);
export function tagsFromFilename(name) {
  if (!name) return [];
  const paren = name.indexOf('(');
  if (paren <= 0) return [];
  const tokens = name.slice(0, paren).split(/[_\-\s\.]+/).map(t => t.trim()).filter(Boolean);
  const seen = new Set(); const tags = [];
  for (const t of tokens) {
    const k = t.toLowerCase();
    if (TAG_STOPLIST.has(k)) continue;
    if (/^\d+$/.test(t)) continue;
    if (k.length > 24) continue;
    if (seen.has(k)) continue;
    seen.add(k); tags.push(t);
    if (tags.length >= 6) break;
  }
  return tags;
}

// Screenshot filenames carry the capture time:
//   Screenshot_yyyyMMdd_hhmmss.png      (modern Android / OnePlus)
//   Screenshot_yyyy-MM-dd-HH-mm-ss-ms_*  (older Android)
//   anything_DDMMYYYY_HHmmSS.png         (your naming convention)
// Parse one and give the frame a head start on its + time chip.
export function timeFromFilename(name) {
  if (!name) return '';
  // yyyyMMdd / yyyy-MM-dd forms (screenshot-prefixed or standalone)
  let m = name.match(/Screenshot[_-](20\d{2})[-_]?([01]\d)[-_]?([0-3]\d)[-_]([0-2]\d)[-_]?([0-5]\d)[-_]?([0-5]\d)(?:\D|$)/i);
  if (m) return fmt(m);
  m = name.match(/(20\d{2})([01]\d)([0-3]\d)[-_]([0-2]\d)([0-5]\d)([0-5]\d)(?:\D|$)/);
  if (m) return fmt(m);
  // DDMMYYYY_HHmm[SS] — your convention, seconds optional:
  // <name>_11112026_1448.png = 11 Nov 2026, 14:48 | <name>_11112026_144830.png = 14:48:30
  m = name.match(/(?:^|[_\- ])([0-3]\d)([01]\d)(20\d{2})[-_]([0-2]\d)([0-5]\d)(?:([0-5]\d))?(?:\D|$)/);
  if (m) return fmt([m[0], m[3], m[2], m[1], m[4], m[5], m[6] || '00']);
  return '';
}
function fmt([, y, mo, d, h, mi, s]) {
  const dt = new Date(`${y}-${mo}-${d}T${h}:${mi}:${s}`);
  if (Number.isNaN(dt.getTime())) return '';
  if (dt.getMonth() + 1 !== +mo || dt.getDate() !== +d) return '';
  const pad = (x) => String(x).padStart(2, '0');
  return `${y}-${mo}-${d} ${pad(h)}:${pad(mi)}`;
}

const frameTime = (item, name) => (item.frameMeta && item.frameMeta[name]) || '';
function setFrameTime(item, name, value) {
  if (!item || !name) return;
  if (!item.frameMeta || typeof item.frameMeta !== 'object') item.frameMeta = {};
  const v = String(value || '').trim();
  if (v) item.frameMeta[name] = v; else delete item.frameMeta[name];
  saveSoon();
}
const frameTags = (item, name) => (item.frameTags && Array.isArray(item.frameTags[name]) ? item.frameTags[name] : []);
function setFrameTags(item, name, list) {
  if (!item || !name) return;
  if (!item.frameTags || typeof item.frameTags !== 'object') item.frameTags = {};
  const seen = new Set(); const clean = [];
  for (const raw of (Array.isArray(list) ? list : [])) {
    const t = String(raw).trim().replace(/\s+/g, ' ').slice(0, 24);
    if (!t) continue;
    const k = t.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k); clean.push(t);
    if (clean.length >= 12) break;
  }
  if (clean.length) item.frameTags[name] = clean; else delete item.frameTags[name];
  saveSoon();
}

async function apiList(folder) {
  const res = await fetch(`/api/screenshots/${enc(folder)}`, { cache: 'no-store' });
  if (!res.ok) return null;
  const data = await res.json();
  return Array.isArray(data.files) ? data.files : null;
}

// merge disk with item.screenshots (order = array order, new files appended, missing pruned)
export async function framesSync(item) {
  const folder = folderFor(item.title);
  let disk = null;
  try { disk = await apiList(folder); } catch { disk = null; }
  // Server unreachable is NOT an empty folder: keep stored order/meta untouched.
  if (disk === null) return { folder, files: item.screenshots || [], unavailable: true };
  const diskSet = new Set(disk);
  const ordered = (item.screenshots || []).filter(n => diskSet.has(n));
  for (const n of disk) if (!ordered.includes(n)) ordered.push(n);
  const cur = item.screenshots || [];
  const changed = ordered.length !== cur.length || ordered.some((n, i) => n !== cur[i]);
  item.screenshots = ordered;
  // give new screenshot files a head start on their time chip from the filename
  let metaChanged = false;
  if (!item.frameMeta || typeof item.frameMeta !== 'object') item.frameMeta = {};
  if (!item.frameTags || typeof item.frameTags !== 'object') item.frameTags = {};
  for (const n of ordered) {
    if (!item.frameMeta[n]) {
      const t = timeFromFilename(n);
      if (t) { item.frameMeta[n] = t; metaChanged = true; }
    }
  }
  // give new screenshot files a head start on character tags from the filename
  for (const n of ordered) {
    if (item.frameTags[n] === undefined) {
      const t = tagsFromFilename(n);
      if (t.length) { item.frameTags[n] = t; metaChanged = true; }
    }
  }
  // drop time/tag info for files that no longer exist on disk
  for (const key of ['frameMeta', 'frameTags']) {
    if (item[key] && typeof item[key] === 'object') {
      for (const k of Object.keys(item[key])) {
        if (!ordered.includes(k)) delete item[key][k];
      }
    }
  }
  if (changed || metaChanged) saveSoon();
  return { folder, files: ordered };
}

// deterministic pseudo-scatter — stable across renders, no JS randomness
const TILTS = [-3.2, 2.7, -1.7, 3.4, -1.2, 2.1, -2.8, 1.5, -3.7, 2.9, -2.1, 1.8];
const thumbHTML = (folder, name, index, time, tags) => {
  const tilt = TILTS[index % TILTS.length];
  const big = (index % 11 === 4 || index % 17 === 9) ? ' is-big' : '';
  const cap = [time, ...(tags || [])].filter(Boolean).join(' · ');
  return `
  <figure class="frame-thumb${big}" draggable="true" data-file="${escapeHTML(name)}" data-index="${index}" style="--tilt:${tilt}deg" tabindex="0" role="button" aria-label="Frame ${index + 1}: ${escapeHTML(name)}">
    <div class="frame-photo">
      <img src="${escapeHTML(imgUrl(folder, name))}" alt="${escapeHTML(name)}" loading="lazy" draggable="false" onerror="this.closest('.frame-thumb').classList.add('is-broken')" onload="this.closest('.frame-photo').style.setProperty('--ar', Math.min(2.3, Math.max(0.55, this.naturalWidth / this.naturalHeight))); if (this.naturalWidth / this.naturalHeight > 1.35) this.closest('.frame-thumb').classList.add('is-wide')">
      <button class="frame-x" data-delete="${escapeHTML(name)}" title="Delete this frame" aria-label="Delete frame">
        <svg class="icon" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>
      </button>
    </div>
    <figcaption class="frame-cap">${cap ? escapeHTML(cap) : '&nbsp;'}</figcaption>
  </figure>`;
};

const emptyHTML = folder => `
  <div class="frames-empty">
    <p>Your peak moments live here.<br><span class="frames-empty-sub">Add frames from the app — or drop images into <code>screenshots/${escapeHTML(folder)}/</code> and reopen this view.<br>Name them <code>Character_whatever_DDMMYYYY_HHmm.png</code> — e.g. <code>Light_(Evil_Laugh)_11112026_1448.png</code> — or with seconds <code>_HHmmSS</code>; the time chip fills itself.</span></p>
  </div>`;

const tagListHTML = (item, files) => {
  const seen = new Map();
  for (const n of files) for (const t of frameTags(item, n)) {
    const k = t.toLowerCase();
    if (!seen.has(k)) seen.set(k, t);
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
};

export async function initFrames(band, item, { onChanged } = {}) {
  const body = band.querySelector('#framesBody');
  const count = band.querySelector('#framesCount');
  const pathHint = band.querySelector('#framesPath');
  const filterWrap = band.querySelector('#framesFilter');
  const addBtn = band.querySelector('#framesAddBtn');
  const fileInput = band.querySelector('#framesFile');
  const changed = onChanged || (() => {});
  let filterTag = null; // lowercase tag to filter by, or null for all
  let currentShown = [];

  const paint = async () => {
    const { folder, files } = await framesSync(item);
    count.textContent = files.length ? String(files.length) : '';
    pathHint.textContent = `screenshots/${folder}/`;
    // filter chips from this title's tagged frames
    const tags = tagListHTML(item, files);
    filterWrap.innerHTML = tags.length
      ? `<span class="frames-filter-label">filter</span>` +
        `<button class="frame-fchip ${filterTag === null ? 'on' : ''}" data-ftag="" type="button">All</button>` +
        tags.map(t => `<button class="frame-fchip ${filterTag === t.toLowerCase() ? 'on' : ''}" data-ftag="${escapeHTML(t)}" type="button">${escapeHTML(t)}</button>`).join('')
      : '';
    const shown = filterTag
      ? files.filter(n => frameTags(item, n).some(t => t.toLowerCase() === filterTag))
      : files;
    currentShown = shown;
    if (!files.length) {
      body.innerHTML = emptyHTML(folder);
    } else if (!shown.length) {
      body.innerHTML = `<div class="frames-empty"><p>No frames tagged “${escapeHTML(filterTag)}”. <button class="btn-link" id="framesClearFilter">Clear filter</button></p></div>`;
    } else {
      body.innerHTML = `<div class="frames-grid">${shown.map((n, i) => thumbHTML(folder, n, i, frameTime(item, n), frameTags(item, n))).join('')}</div>`;
      // dataset.index stays the position in the *shown* set (lightbox steps the shown subset)
    }
    return { folder, files };
  };

  filterWrap.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-ftag]');
    if (!chip) return;
    const v = chip.dataset.ftag.trim().toLowerCase();
    if (v === '') filterTag = null;
    else filterTag = filterTag === v ? null : v;
    paint();
  });
  body.addEventListener('click', (e) => {
    if (e.target.id === 'framesClearFilter') { filterTag = null; paint(); }
  });

  const rerender = async () => { await paint(); changed(); };

  // add via picker → naming dialog
  addBtn.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => {
    const list = [...(fileInput.files || [])];
    fileInput.value = '';
    if (!list.length) return;
    openNameModal(list, item, ({ added, skipped, failed }) => {
      rerender();
      if (added) changed();
      const bits = [];
      if (added) bits.push(`${added} frame${added > 1 ? 's' : ''} filed`);
      if (skipped) bits.push(`${skipped} skipped`);
      if (failed) bits.push(`${failed} failed`);
      if (bits.length) notify(bits.join(' · '));
    });
  });

  // interactions inside the grid (delegated)
  body.addEventListener('click', async (e) => {
    const delBtn = e.target.closest('[data-delete]');
    if (delBtn) {
      e.stopPropagation();
      if (delBtn.dataset.armed !== '1') {
        delBtn.dataset.armed = '1';
        delBtn.classList.add('armed');
        delBtn.title = 'Click again to delete the file';
        setTimeout(() => { delBtn.dataset.armed = ''; delBtn.classList.remove('armed'); delBtn.title = 'Delete this frame'; }, 2600);
        return;
      }
      const folder = folderFor(item.title);
      const name = delBtn.dataset.delete;
      let deleted = false;
      try { const r = await fetch(`/api/screenshots/${enc(folder)}/${enc(name)}`, { method: 'DELETE' }); deleted = r.ok; } catch { deleted = false; }
      if (!deleted) {
        delBtn.title = 'Delete failed — server unreachable, file kept';
        delBtn.classList.add('armed');
        setTimeout(() => { delBtn.classList.remove('armed'); delBtn.title = 'Delete this frame'; }, 2600);
        return;
      }
      item.screenshots = (item.screenshots || []).filter(n => n !== name);
      saveSoon();
      await rerender();
      return;
    }
    const thumb = e.target.closest('.frame-thumb');
    if (thumb) openLightbox(band, item, +thumb.dataset.index, rerender, currentShown.slice());
  });
  body.addEventListener('keydown', (e) => {
    const thumb = e.target.closest('.frame-thumb');
    if (!thumb) return;
    if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault();
      e.stopPropagation();
      const name = thumb.dataset.file;
      const arr = item.screenshots || [];
      const i = arr.indexOf(name);
      const j = i + (e.key === 'ArrowRight' ? 1 : -1);
      if (i >= 0 && j >= 0 && j < arr.length) {
        [arr[i], arr[j]] = [arr[j], arr[i]];
        saveSoon();
        Promise.resolve(rerender()).then(() => {
          band.querySelector(`.frame-thumb[data-file="${CSS.escape(name)}"]`)?.focus();
        });
      }
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openLightbox(band, item, +thumb.dataset.index, rerender, currentShown.slice()); }
  });

  // manual drag-to-reorder
  let dragFrom = null;
  body.addEventListener('dragstart', (e) => {
    const thumb = e.target.closest('.frame-thumb');
    if (!thumb) return;
    dragFrom = +thumb.dataset.index;
    thumb.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', thumb.dataset.file);
  });
  body.addEventListener('dragover', (e) => {
    const thumb = e.target.closest('.frame-thumb');
    if (!thumb || dragFrom === null) return;
    e.preventDefault();
    body.querySelectorAll('.frame-thumb.drop-target').forEach(t => t.classList.remove('drop-target'));
    thumb.classList.add('drop-target');
    e.dataTransfer.dropEffect = 'move';
  });
  body.addEventListener('dragleave', (e) => {
    const thumb = e.target.closest('.frame-thumb');
    if (thumb) thumb.classList.remove('drop-target');
  });
  body.addEventListener('drop', async (e) => {
    const thumb = e.target.closest('.frame-thumb');
    if (!thumb || dragFrom === null) return;
    e.preventDefault();
    const to = +thumb.dataset.index;
    if (to !== dragFrom) {
      const next = [...(item.screenshots || [])];
      const [moved] = next.splice(dragFrom, 1);
      next.splice(to, 0, moved);
      item.screenshots = next;
      saveSoon();
    }
    dragFrom = null;
    await rerender();
  });
  body.addEventListener('dragend', () => {
    dragFrom = null;
    body.querySelectorAll('.frame-thumb.dragging, .frame-thumb.drop-target').forEach(t => t.classList.remove('dragging', 'drop-target'));
  });

  return paint();
}

/* ---------------- lightbox ---------------- */
let lightboxEl = null;
let lightboxState = { item: null, index: 0, folder: '', onMetaChanged: null };

function ensureLightbox() {
  if (lightboxEl) return lightboxEl;
  lightboxEl = document.createElement('div');
  lightboxEl.id = 'lightbox';
  lightboxEl.className = 'lightbox';
  lightboxEl.hidden = true;
  lightboxEl.innerHTML = `
    <button class="iconbtn lightbox-close" aria-label="Close frames">
      <svg class="icon" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>
    </button>
    <button class="lightbox-nav lightbox-prev" aria-label="Previous frame"><svg class="icon" viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg></button>
    <img class="lightbox-img" alt="" />
    <button class="lightbox-nav lightbox-next" aria-label="Next frame"><svg class="icon" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg></button>
    <div class="lightbox-cap">
      <span class="lightbox-idx"></span>
      <span class="lightbox-name"></span>
      <button class="lightbox-time" type="button" title="Attach a date or time to this frame"></button>
      <button class="lightbox-tags" type="button" title="Tag this frame — comma separated, e.g. Rem, Sad"></button>
    </div>`;
  document.body.appendChild(lightboxEl);
  lightboxEl.querySelector('.lightbox-close').addEventListener('click', closeLightbox);
  lightboxEl.querySelector('.lightbox-prev').addEventListener('click', () => stepLightbox(-1));
  lightboxEl.querySelector('.lightbox-next').addEventListener('click', () => stepLightbox(1));
  lightboxEl.addEventListener('click', (e) => { if (e.target === lightboxEl) closeLightbox(); });
  lightboxEl.addEventListener('click', (e) => {
    const kind = e.target.closest('.lightbox-time') ? 'time' : e.target.closest('.lightbox-tags') ? 'tags' : null;
    if (kind) startCaptionEdit(kind);
  });
  return lightboxEl;
}

function paintLightbox() {
  const { item, index, folder } = lightboxState;
  const files = lightboxState.files?.length ? lightboxState.files : (item?.screenshots || []);
  const img = lightboxEl.querySelector('.lightbox-img');
  const name = files[index];
  if (!name) return closeLightbox();
  img.src = imgUrl(folder, name);
  img.alt = name;
  lightboxEl.querySelector('.lightbox-idx').textContent = `${index + 1} / ${files.length}`;
  lightboxEl.querySelector('.lightbox-name').textContent = name;
  const ensureBtn = (cls, title) => {
    let btn = lightboxEl.querySelector(cls);
    if (!btn) {
      btn = document.createElement('button');
      btn.className = cls.slice(1);
      btn.type = 'button';
      btn.title = title;
      lightboxEl.querySelector('.lightbox-cap').appendChild(btn);
    }
    return btn;
  };
  const timeBtn = ensureBtn('.lightbox-time', 'Attach a date or time to this frame');
  timeBtn.textContent = frameTime(item, name) || '+ time';
  timeBtn.classList.toggle('set', !!frameTime(item, name));
  const tagsBtn = ensureBtn('.lightbox-tags', 'Tag this frame — comma separated');
  const tags = frameTags(item, name);
  tagsBtn.textContent = tags.length ? `tags: ${tags.join(', ')}` : '+ tags';
  tagsBtn.classList.toggle('set', tags.length > 0);
}

const CAPTION_FIELDS = {
  time: {
    button: '.lightbox-time',
    get: (item, name) => frameTime(item, name),
    set: (item, name, v) => setFrameTime(item, name, v),
    placeholder: '2026-11-11 · ep 12 · ~21:40',
  },
  tags: {
    button: '.lightbox-tags',
    get: (item, name) => frameTags(item, name).join(', '),
    set: (item, name, v) => setFrameTags(item, name, String(v).split(',')),
    placeholder: 'Rem, Sad, Favorite',
  },
};

function startCaptionEdit(kind) {
  const field = CAPTION_FIELDS[kind];
  const { item, index } = lightboxState;
  const name = (lightboxState.files?.length ? lightboxState.files : (item?.screenshots || []))[index];
  const btn = lightboxEl.querySelector(field.button);
  if (!name || !btn) return;
  let done = false;
  const input = document.createElement('input');
  input.className = 'lightbox-time-input';
  input.type = 'text';
  input.maxLength = 128;
  input.value = field.get(item, name);
  input.placeholder = field.placeholder;
  btn.replaceWith(input);
  input.focus();
  input.setSelectionRange(input.value.length, input.value.length);
  const commit = (save) => {
    if (done) return;
    done = true;
    const v = input.value.trim();
    if (save) field.set(item, name, v);
    input.remove();
    lightboxState.onMetaChanged?.();
    paintLightbox();
  };
  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') input.blur();
    else if (e.key === 'Escape') commit(false);
  });
  input.addEventListener('blur', () => commit(true));
}

export function openLightbox(band, item, startIndex = 0, onMetaChanged = null, shownFiles = null) {
  const thumb = band.querySelector(`.frame-thumb[data-index="${startIndex}"]`);
  const index = thumb ? +thumb.dataset.index : startIndex;
  lightboxState = { item, index, folder: folderFor(item.title), onMetaChanged, files: shownFiles?.length ? shownFiles : null, invoker: document.activeElement };
  ensureLightbox();
  ensureKeysBound();
  document.body.classList.add('lock-scroll');
  lightboxEl.hidden = false;
  void lightboxEl.offsetWidth;
  lightboxEl.classList.add('open');
  paintLightbox();
  lightboxEl.querySelector('.lightbox-close')?.focus();
}

export function closeLightbox() {
  if (!lightboxEl) return;
  lightboxEl.classList.remove('open');
  lightboxEl.hidden = true;
  const inv = lightboxState?.invoker;
  if (inv && inv.isConnected && inv.focus) inv.focus();
  // unlock the page only if the detail modal behind it isn't still open
  const detail = typeof document !== 'undefined' ? document.getElementById('detail') : null;
  const detailOpen = !!detail && !detail.hidden && detail.classList.contains('open');
  if (!detailOpen) document.body.classList.remove('lock-scroll');
}

export function isLightboxOpen() {
  return !!lightboxEl && !lightboxEl.hidden;
}

function stepLightbox(delta) {
  const files = lightboxState.files?.length ? lightboxState.files : (lightboxState.item?.screenshots || []);
  if (!files.length) return;
  lightboxState.index = (lightboxState.index + delta + files.length) % files.length;
  paintLightbox();
}

let keysBound = false;
function ensureKeysBound() {
  if (keysBound || typeof document === 'undefined') return;
  keysBound = true;
  document.addEventListener('keydown', (e) => {
    if (!isLightboxOpen()) return;
    if (e.key === 'Tab') {
      const f = [...lightboxEl.querySelectorAll('button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])')]
        .filter(el => el.offsetParent !== null || el === document.activeElement);
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
    else if (e.key === 'Escape') { e.stopPropagation(); closeLightbox(); }
    else if (e.key === 'ArrowLeft') stepLightbox(-1);
    else if (e.key === 'ArrowRight') stepLightbox(1);
  }, { capture: true });
}
