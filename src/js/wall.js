// wall.js — the poster wall. Posters first, your numbers on top.
import { getState, saveSoon } from './store.js';
import { itemOverall, pillarShares, effectiveOverall, effectiveShares, focusCap, givenOverall } from './scoring.js';
import { escapeHTML, normTitle, statusLabel, setViewRefresh, fireViewRefresh, searchHaystack, searchSnippet, STATUSES } from './util.js';
import { nextUnwatched, episodeProgress, episodeCode, setEpisodeWatched, episodeList } from './episodes.js';
import { tonightBuckets, heroContinueCandidate, continueRowSelection } from './tonight.js';

const view = { type: 'all', status: 'all', sort: 'added', query: '', tag: 'all', era: 'all', genre: '', group: 'none', density: 'm', nextOnly: false, tagMode: false, selected: new Set() };
let handoffStatusOnly = false;

const TYPE_FILTERS = [
  { v: 'all', label: 'All' },
  { v: 'movie', label: 'Films' },
  { v: 'tv', label: 'Series' },
  { v: 'anime', label: 'Anime' },
];

export function setQuery(q) { view.query = q.trim().toLowerCase(); }
export function currentView() { return view; }

let prefsLoaded = false;
export function resetWallPrefs() { prefsLoaded = false; }
export function clearHandoffStatusOnly() { handoffStatusOnly = false; }
export function persistWallPrefs() {
  try {
    const st = getState();
    st.wallPrefs = { sort: view.sort, group: view.group, type: view.type, status: handoffStatusOnly ? (st.wallPrefs?.status || 'all') : view.status, era: view.era, tag: view.tag, nextOnly: view.nextOnly }; // genre + handoff status are session-only, never persisted
    saveSoon();
  } catch { /* welcome screen */ }
}
export function initWallPrefs(s) {
  if (prefsLoaded || !s?.wallPrefs) return;
  const p = s.wallPrefs;
  if (p.sort) view.sort = p.sort;
  if (p.group) view.group = p.group;
  if (p.type) view.type = p.type;
  if (p.status) view.status = p.status;
  if (p.era) view.era = p.era;
  if (p.tag) view.tag = p.tag;
  if (p.nextOnly !== undefined) view.nextOnly = !!p.nextOnly;
  prefsLoaded = true;
}

function matches(item) {
  if (getState().cleanMode !== false && item.hideInClean) return false;
  const { type, status, query } = view;
  if (type === 'anime') {
    const isAnime = item.category === 'anime' || (item.type === 'tv' && (item.genres || []).includes('Animation'));
    if (!isAnime) return false;
  } else if (type !== 'all' && item.type !== type) return false;
  if (status !== 'all' && item.status !== status) return false;
  if (view.genre && !(item.genres || []).includes(view.genre)) return false;
  if (view.tag !== 'all' && !(item.vtags || []).includes(view.tag)) return false;
  if (view.nextOnly && !item.watchNext) return false;
  if (view.era === '__none__' && item.era) return false;
  if (view.era !== 'all' && view.era !== '__none__' && String(item.era || '') !== view.era) return false;
  if (query) {
    const hay = normTitle(searchHaystack(item));
    if (!hay.includes(normTitle(query))) return false;
  }
  return true;
}

function sortItems(items) {
  const ov = (it) => { const st = getState(); return effectiveOverall(it, st.metrics, st); };
  const arr = [...items];
  if (view.sort === 'era') {
    const phases = getState().phases || [];
    const rank = (it) => {
      const code = String(it.era || '');
      const pi = phases.findIndex(p => String(p.code || '') === code);
      if (pi >= 0) return phases.length - 1 - pi;
      return code ? phases.length : phases.length + 1;
    };
    arr.sort((a, b) => (rank(a) - rank(b)) || (a.title || '').localeCompare(b.title || ''));
  }
  else if (view.sort === 'overall') arr.sort((a, b) => (ov(b) ?? -1) - (ov(a) ?? -1));
  else if (view.sort === 'az') arr.sort((a, b) => (a.title || '').localeCompare(b.title || ''));
  else arr.sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
  return arr;
}

function cardHTML(item, index) {
  const s = getState();
  const ov = effectiveOverall(item, s.metrics, s);
  const given = givenOverall(item);
  const customised = (() => {
    const baseOv = itemOverall(item, s.metrics, pillarShares(s));
    const capNow = focusCap(item, s.metrics);
    if (capNow !== null && baseOv !== null && capNow < baseOv) return true;
    if (item.presetId) {
      const a = effectiveShares(item, s), b = pillarShares(s);
      return a.love !== b.love || a.craft !== b.craft || a.meaning !== b.meaning;
    }
    return false;
  })();
  const status = item.status;
  const tagObjs = (item.vtags || []).map(id => s.vtags.find(v => v.id === id)).filter(Boolean);
  const tagLabels = tagObjs.map(t => t.label);
  const tooltip = [item.title, item.note, ...tagLabels].filter(Boolean).join(' — ');
  const sn = view.query && !view.tagMode ? searchSnippet(item, view.query) : null;
  const ribbon = (item.foggy || item.forgot)
    ? `<span class="badge ribbon memory">${item.foggy ? 'Foggy' : 'Forgot'}</span>`
    : ['watching', 'planning', 'paused', 'dropped', 'scattered', 'rewatching'].includes(status)
      ? `<span class="badge ribbon ${status}">${escapeHTML(statusLabel(status))}</span>` : '';
  const isSel = view.tagMode && view.selected.has(item.id);
  // Tag overlay: a display-only span inside the card button (never a nested
  // focusable, which would be invalid HTML). Click toggles the full list;
  // bindWall swallows the click so it can never open the title. The full
  // list also stays in the card's aria-label above for screen readers.
  const tagOverlay = tagObjs.length ? `
        <span class="poster-tags" title="${escapeHTML(tagLabels.join(' · '))}">
          <span class="poster-tag">
            <span class="poster-tag-dot" aria-hidden="true" style="background:${escapeHTML(tagObjs[0].color || '#8A8A96')}"></span>
            <span class="poster-tag-label">${escapeHTML(tagObjs[0].label)}</span>
            ${tagObjs.length > 1 ? `<span class="poster-tag-more">+${tagObjs.length - 1}</span>` : ''}
            <span class="poster-tag-chev" aria-hidden="true"></span>
          </span>
          <span class="poster-tag-panel">
            <span class="poster-tag-panel-head">
              <span>Tags</span>
              <span class="poster-tag-close" aria-hidden="true">×</span>
            </span>
            <span class="poster-tag-list">
              ${tagObjs.map(t => `<span class="poster-tag-row" title="${escapeHTML(t.label)}"><span class="poster-tag-dot" aria-hidden="true" style="background:${escapeHTML(t.color || '#8A8A96')}"></span><span class="poster-tag-row-label">${escapeHTML(t.label)}</span></span>`).join('')}
            </span>
          </span>
        </span>` : '';
  return `
    <button class="card${isSel ? ' selected' : ''}" data-id="${escapeHTML(item.id)}" ${sn?.ep ? `data-focus-ep="${sn.ep.season}:${sn.ep.number}"` : ''} style="--index:${index}" aria-label="${escapeHTML([tagLabels.length ? `${item.title} — ${tagLabels.join(', ')}` : item.title, ov !== null ? `your system ${ov.toFixed(1)}` : '', given !== null ? `your gut ${given}` : '', customised ? 'judged by its own preset/focus' : '', sn ? `${sn.kind}: ${sn.text}` : ''].filter(Boolean).join(' — '))}" title="${escapeHTML(tooltip)}" ${view.tagMode ? `aria-pressed="${isSel}"` : ''}>
      <span class="card-poster">
        ${item.image
          ? `<img src="${escapeHTML(item.image)}" alt="Poster for ${escapeHTML(item.title)}" loading="lazy" decoding="async" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'card-fallback',textContent:${JSON.stringify(item.title)}}))">`
          : `<span class="card-fallback">${escapeHTML(item.title)}</span>`}
        ${item.era && view.group !== 'era' && view.era === 'all' ? `<span class="badge era">${escapeHTML(item.era)}</span>` : ''}
        ${ribbon}
        ${ov !== null ? `<span class="badge ov" title="${escapeHTML(customised ? 'Your system score — judged by its own preset/focus, see details' : 'Your system score (Measured)')}" >${ov.toFixed(1)}${customised ? '†' : ''}</span>` : ''}
        ${(() => {
          const epBadge = item.type === 'tv' ? episodeProgress(item) : null;
          const epNext = item.type === 'tv' ? nextUnwatched(item) : null;
          const label = item.progress || (epNext && epBadge.watched > 0 ? `${episodeCode(epNext)} next` : epBadge?.pct ? `${epBadge.pct}% watched` : '');
          return label ? `<span class="badge progress-note" title="${escapeHTML(label)}">${escapeHTML(label)}</span>` : '';
        })()}
        ${tagOverlay}
      </span>
      ${s.showTitles !== false ? `<span class="card-name">${escapeHTML(item.title)}</span>` : ''}
      ${s.showMeta !== false ? `<span class="card-sub">${escapeHTML(item.year || '—')} · ${item.type === 'tv' ? 'series' : 'film'}</span>` : ''}
      ${sn ? `<span class="card-snippet"><span class="card-snippet-kind">${escapeHTML(sn.kind)}</span><span class="card-snippet-text">${sn.html}</span></span>` : ''}
    </button>`;
}

function groupedHTML(items, s) {
  if (view.group === 'none') return `<div class="wall${view.tagMode ? ' tagging' : ''}" data-density="${escapeHTML(view.density)}">${items.map((it, idx) => cardHTML(it, idx)).join('')}</div>`;
  const ovOf = (it) => effectiveOverall(it, s.metrics, s);
  let order, keyOf, labelOf;
  if (view.group === 'era') {
    const phaseCodes = [...new Set((s.phases || []).map(p => String(p.code || '')))];
    const extras = [...new Set(items.map(i => String(i.era || '')))].filter(k => k !== '' && !phaseCodes.includes(k));
    order = [...phaseCodes.reverse(), ...extras, ''];
    keyOf = (i) => String(i.era || '');
    labelOf = (k) => (s.phases || []).find(p => String(p.code || '') === k)?.name || (k === '' ? 'No era' : k);
  } else if (view.group === 'status') {
    order = STATUSES.map(x => x.v);
    keyOf = (i) => i.status || '';
    labelOf = (k) => statusLabel(k) || k;
  } else {
    order = [...new Set(items.map(i => (i.category || '').trim() || 'Uncategorised'))]
      .sort((a, b) => (a === 'Uncategorised' ? 1 : b === 'Uncategorised' ? -1 : a.localeCompare(b)));
    keyOf = (i) => (i.category || '').trim() || 'Uncategorised';
    labelOf = (k) => k;
  }
  return order.map(k => {
    const bucket = items.filter(i => keyOf(i) === k);
    if (!bucket.length) return '';
    const rated = bucket.map(ovOf).filter(v => v !== null);
    const avg = rated.length ? (rated.reduce((a, b) => a + b, 0) / rated.length).toFixed(1) : null;
    return `<section class="wall-group">
      <div class="wall-group-head"><h2>${escapeHTML(labelOf(k))}</h2><span class="meta">${bucket.length} title${bucket.length === 1 ? '' : 's'}${avg ? ` · avg ${avg}` : ''}</span></div>
      <div class="wall${view.tagMode ? ' tagging' : ''}" data-density="${escapeHTML(view.density)}">${bucket.map((it, idx) => cardHTML(it, idx)).join('')}</div>
    </section>`;
  }).join('');
}

function tagOptions(s, selectedId) {
  const counts = new Map();
  for (const i of s.library) for (const t of i.vtags || []) counts.set(t, (counts.get(t) || 0) + 1);
  return [...(s.vtags || [])]
    .sort((a, b) => String(a.label).localeCompare(String(b.label)))
    .map(t => `<option value="${escapeHTML(t.id)}" ${selectedId === t.id ? 'selected' : ''}>${escapeHTML(t.label)} (${counts.get(t.id) || 0})</option>`)
    .join('');
}

function tonightItemHTML(it, sub = '', titleText = '', attrs = '') {
  return `<button type="button" class="upnext-item" data-upnext="${escapeHTML(it.id)}" ${attrs} title="${escapeHTML(titleText || `Open details for ${it.title}`)}">${(it.backdrop || it.image) ? `<img class="${it.backdrop ? 'is-backdrop' : ''}" src="${escapeHTML(it.backdrop || it.image)}" alt="" loading="lazy" onerror="this.style.display='none'">` : ''}${it.priority != null ? `<span class="upnext-pri">#${escapeHTML(String(it.priority))}</span>` : ''}<span class="upnext-name">${escapeHTML(it.title)}${sub ? ` · ${escapeHTML(sub)}` : ''}</span></button>`;
}

function tonightHTML(s) {
  if (view.genre || view.status !== 'all' || view.type !== 'all' || view.tag !== 'all' || view.era !== 'all' || view.nextOnly) return ''; // a filtered wall shows no global pick
  const vis = s.cleanMode !== false ? { ...s, library: (s.library || []).filter(i => !i.hideInClean) } : s;
  const b = tonightBuckets(vis, { dismissedIds: loadDismissed() });
  // One hero pick with its reason, then a deduped row of the rest.
  // Bucket priority: Continue > Start > One sitting > Almost scored > Rewatch.
  const seen = new Set();
  const picks = [];
  const QUOTAS = { Continue: 6, Start: 2, 'One sitting': 1, 'Almost scored': 1, Rewatch: 1 };
  const bucketCounts = {};
  const push = (bucket, item, sub, reason, attrs = '', meta = null) => {
    if (!item || seen.has(item.id) || picks.length >= 12) return;
    if ((bucketCounts[bucket] || 0) >= (QUOTAS[bucket] ?? 4)) return;
    seen.add(item.id);
    bucketCounts[bucket] = (bucketCounts[bucket] || 0) + 1;
    picks.push({ bucket, item, sub, reason, attrs, meta });
  };
  const leftPhrase = (iso) => {
    const t = Date.parse(iso || '');
    if (!iso || !Number.isFinite(t)) return 'mid-run, undated last tick';
    const days = Math.floor((Date.now() - t) / 86400000);
    if (days < 0) return 'recently';
    if (days === 0) return 'today';
    if (days === 1) return 'yesterday';
    if (days < 7) return `${days} days ago`;
    const w = Math.floor(days / 7);
    return w === 1 ? 'a week ago' : `${w} weeks ago`;
  };
  const dateFmt = (ts) => {
    if (ts === null || ts === undefined || ts === '') return '';
    const d = new Date(ts);
    return Number.isFinite(d.getTime()) && d.getFullYear() >= 2000 ? d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '';
  };
  const continueReason = (x) => {
    const rt = +x.item.runtimeMinutes;
    const base = `${episodeCode(x.next)}${x.next.title ? ` ${x.next.title}` : ''}${Number.isFinite(rt) && rt > 0 ? (x.item.type === 'tv' ? ` · ${rt} min/episode` : ` · ${rt} min`) : ''}`;
    const rated = x.lastEpRating !== null && x.lastEpRating !== undefined ? ` · last ep ${x.lastEpRating}` : '';
    return `${base}${rated} — you left it ${leftPhrase(x.lastWatchedAt)}`;
  };
  // Hero candidate from the FULL Continue pool (persona fix): slicing to
  // the top 4 first made fresh/loved shows invisible whenever 5+ are active.
  const heroCand = heroContinueCandidate(b);
  const preHeroEntry = heroCand?.entry || null;
  for (const x of continueRowSelection(b.continue)) { // reserved slots; hero selection uses the full pool
    push('Continue', x.item, `${episodeCode(x.next)} next`, continueReason(x), 'data-recap="1"', { lastWatchedAt: x.lastWatchedAt, lastRating: x.lastRating });
  }
  for (const it of b.start.slice(0, 4)) {
    const rt = +it.runtimeMinutes;
    const since = dateFmt(it.addedAt);
    push('Start', it, it.year ? `${it.year} · ${it.type === 'tv' ? 'series' : 'film'}` : (it.type === 'tv' ? 'series' : 'film'),
      `${since ? `In your backlog since ${since}` : 'In your backlog'}${Number.isFinite(rt) && rt > 0 ? (it.type === 'tv' ? ` · ${rt} min/episode` : ` · ${rt} min`) : ''}`);
  }
  for (const x of b.oneSitting.slice(0, 4)) {
    push('One sitting', x.item, x.episodesLeft ? `${x.episodesLeft} episode${x.episodesLeft === 1 ? '' : 's'} left` : `${x.minutes} min`,
      x.episodesLeft ? `${x.episodesLeft} episode${x.episodesLeft === 1 ? '' : 's'} between you and done` : `${x.minutes} min — fits one sitting`);
  }
  for (const x of b.finishSoon.slice(0, 4)) push('Almost scored', x.item, `${x.pending} question${x.pending === 1 ? '' : 's'} left`, `${x.pending} scoring question${x.pending === 1 ? '' : 's'} left — a five-minute finish`);
  for (const it of b.rewatchMemory.slice(0, 4)) push('Rewatch', it, it.memoryEnjoyment != null ? `memory ${it.memoryEnjoyment}` : 'from memory', it.memoryEnjoyment != null ? `You remember it at ${it.memoryEnjoyment} — rewatch to rate it properly` : 'From memory only — rewatch to rate it properly');
  if (!picks.length && !preHeroEntry) return '';
  // Hero rule (persona fix): momentum first, guilt second. Fresh Continue
  // outranks everything; undated/stale-but-loved (>=8) outrank Start;
  // remaining stale Continue demotes below Start/One sitting.
  const contPicks = picks.filter(p => p.bucket === 'Continue');
  for (const p of contPicks) {
    const stale = p.meta?.lastWatchedAt && Number.isFinite(Date.parse(p.meta.lastWatchedAt)) && Math.floor((Date.now() - Date.parse(p.meta.lastWatchedAt)) / 86400000) > 14;
    p.label = stale ? 'Stale' : 'Continue';
  }
  const preHeroPick = preHeroEntry ? {
    bucket: 'Continue',
    label: heroCand.tier === 'staleHot' ? 'Stale' : 'Continue',
    item: preHeroEntry.item,
    sub: `${episodeCode(preHeroEntry.next)} next`,
    reason: heroCand.tier === 'staleHot'
      ? `Stale — you left it ${leftPhrase(preHeroEntry.lastWatchedAt)} (${episodeCode(preHeroEntry.next)} next). Resume it, or quit it in details and it stops coming back.`
      : continueReason(preHeroEntry),
    attrs: 'data-recap="1"',
    meta: { lastWatchedAt: preHeroEntry.lastWatchedAt, lastRating: preHeroEntry.lastRating },
  } : null;
  const hero = preHeroPick
    || picks.find(p => p.bucket === 'Start')
    || picks.find(p => p.bucket === 'One sitting')
    || contPicks[0]
    || picks[0];
  if (hero.bucket === 'Continue' && hero !== preHeroPick) {
    hero.reason = hero.label === 'Stale'
      ? `Stale — you left it ${leftPhrase(hero.meta?.lastWatchedAt)} (${hero.sub}). Resume it, or quit it in details and it stops coming back.`
      : `Mid-run — undated last tick (${hero.sub}). Resume it, or quit it in details and it stops coming back.`;
  }
  const heroImg = hero.item.backdrop || hero.item.image;
  const heroHTML = `<article class="tonight-hero">
    ${heroImg ? `<img class="tonight-hero-img" src="${escapeHTML(heroImg)}" alt="" loading="lazy" onerror="this.style.display='none'">` : ''}
    <div class="tonight-hero-body">
      <span class="tonight-label">Tonight's pick — ${escapeHTML(hero.label || hero.bucket)}</span>
      <h3 class="tonight-hero-title">${escapeHTML(hero.item.title)}</h3>
      <p class="tonight-hero-reason">${escapeHTML(hero.reason)}</p>
      <button type="button" class="btn btn-primary" data-upnext="${escapeHTML(hero.item.id)}" ${hero.attrs}>Open it →</button>
    </div>
  </article>`;
  const rowHTML = picks.filter(pk => pk !== hero && pk.item.id !== hero.item.id).map(pk => tonightItemHTML(pk.item, `${pk.label || pk.bucket} · ${pk.sub}`, `${pk.item.title} — ${pk.label || pk.bucket}: ${pk.sub}`, pk.attrs)).join('');
  return `<section class="upnext tonight" aria-label="Tonight"><div class="wall-group-head"><h2>Tonight</h2><span class="meta">pick one, watch one</span></div>${heroHTML}${rowHTML ? `<div class="upnext-row">${rowHTML}</div>` : ''}</section>`;
}

// ---- right-click title menu (quick verdicts; details stays one click away)
const DISMISS_KEY = 'tierlist.tonight.dismissed';
const localDateStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
function loadDismissed() {
  try {
    const d = JSON.parse(localStorage.getItem(DISMISS_KEY) || 'null');
    if (d && d.date === localDateStr() && Array.isArray(d.ids)) return new Set(d.ids);
  } catch { /* private mode */ }
  return new Set();
}
function saveDismissed(set) {
  try { localStorage.setItem(DISMISS_KEY, JSON.stringify({ date: localDateStr(), ids: [...set] })); } catch { /* private mode */ }
}
let ctxMenuEl = null, ctxInvoker = null, ctxCleanup = null;
function closeTitleMenu(refocus = true) {
  if (ctxCleanup) { ctxCleanup(); ctxCleanup = null; }
  ctxMenuEl?.remove();
  ctxMenuEl = null;
  if (refocus) ctxInvoker?.focus?.();
  ctxInvoker = null;
}
function showTitleMenu(x, y, item, source, onOpen, invoker) {
  closeTitleMenu(false);
  const nx = item.type === 'tv' ? nextUnwatched(item) : null;
  const items = [];
  const push = (label, action, opts = {}) => items.push({ label, action, ...opts });
  if (source === 'tonight' && item.type === 'tv' && nx && episodeProgress(item).watched > 0) {
    push('Catch-up recap', () => {
      try { sessionStorage.setItem('tierlist.openRecap', item.id); } catch { /* private mode */ }
      onOpen(item.id);
    }, { hint: episodeCode(nx) });
  }
  push('Open details', () => onOpen(item.id));
  if (nx && item.status !== 'dropped') {
    push(`Mark ${episodeCode(nx)} watched`, () => {
      setEpisodeWatched(item, nx.season, nx.number, true);
      saveSoon();
      fireViewRefresh();
    }, { hint: 'quick tick' });
  }
  if (source === 'tonight') {
    push('Remove from Tonight (today)', () => {
      const d = loadDismissed();
      d.add(item.id);
      saveDismissed(d);
      fireViewRefresh();
    });
  }
  push(item.watchNext ? 'Watch next: on' : 'Add to Watch next', () => {
    item.watchNext = !item.watchNext;
    saveSoon();
    document.dispatchEvent(new CustomEvent('tl-paint-sidebar'));
    fireViewRefresh();
  }, { checked: !!item.watchNext });
  push(`Status: ${statusLabel(item.status) || item.status} ↻`, () => {
    const i = STATUSES.findIndex(st => st.v === item.status);
    item.status = STATUSES[(i + 1) % STATUSES.length].v;
    if (item.status === 'dropped') item.watchNext = false;
    if (item.status !== 'dropped') item.dropReason = '';
    if (item.status === 'completed' && !item.watchFinished) item.watchFinished = localDateStr();
    saveSoon();
    document.dispatchEvent(new CustomEvent('tl-paint-sidebar'));
    fireViewRefresh();
  }, { hint: 'cycle' });
  push(item.hideInClean ? 'Show in Clean view' : 'Hide in Clean view', () => {
    item.hideInClean = !item.hideInClean;
    if (item.hideInClean) view.selected.delete(item.id);
    saveSoon();
    fireViewRefresh();
  }, { tick: !!item.hideInClean });
  push('Quit & record…', () => {
    const watchedEps = episodeList(item).filter(e => e.watched)
      .sort((a, b) => String(b.watchedAt || '').localeCompare(String(a.watchedAt || '')) || (b.season - a.season) || (b.number - a.number));
    const code = watchedEps[0] ? episodeCode(watchedEps[0]) : '';
    try { sessionStorage.setItem('tierlist.openQuit', JSON.stringify({ id: item.id, code })); } catch { /* private mode */ }
    onOpen(item.id);
  }, { danger: true });

  const menu = document.createElement('div');
  menu.className = 'context-menu';
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', `Actions for ${item.title}`);
  menu.innerHTML = items.map((it, i) => `
    ${it.danger ? '<div class="ctx-sep" aria-hidden="true"></div>' : ''}
    <button type="button" class="ctx-item${it.danger ? ' is-danger' : ''}" role="${'checked' in it ? 'menuitemcheckbox' : 'menuitem'}" data-ctx-index="${i}"${'checked' in it ? ` aria-checked="${it.checked ? 'true' : 'false'}"` : ''}>
      <span class="ctx-check" aria-hidden="true">${it.checked || it.tick ? '✓' : ''}</span>
      <span class="ctx-label">${escapeHTML(it.label)}</span>
      ${it.hint ? `<span class="ctx-hint">${escapeHTML(it.hint)}</span>` : ''}
    </button>`).join('');
  document.body.appendChild(menu);
  if (!x && !y && invoker) {
    const r = invoker.getBoundingClientRect();
    x = r.left; y = r.bottom + 4;
  }
  const mw = menu.offsetWidth, mh = menu.offsetHeight;
  menu.style.left = `${Math.max(8, Math.min(x, innerWidth - mw - 8))}px`;
  menu.style.top = `${Math.max(8, Math.min(y, innerHeight - mh - 8))}px`;
  ctxMenuEl = menu;
  ctxInvoker = invoker || null;

  const onDocClick = (e) => { if (menu && !menu.contains(e.target)) closeTitleMenu(false); };
  const onDocMenu = (e) => { if (menu && !menu.contains(e.target)) closeTitleMenu(false); };
  const onResize = () => closeTitleMenu(false);
  const onScroll = (e) => { if (e.target !== menu && !menu.contains(e.target)) closeTitleMenu(false); };
  const onHash = () => closeTitleMenu(false);
  const onFocusIn = (e) => { if (menu && !menu.contains(e.target)) closeTitleMenu(false); };
  document.addEventListener('click', onDocClick, true);
  document.addEventListener('contextmenu', onDocMenu, true);
  document.addEventListener('focusin', onFocusIn, true);
  window.addEventListener('resize', onResize);
  window.addEventListener('scroll', onScroll, true);
  window.addEventListener('hashchange', onHash);
  ctxCleanup = () => {
    document.removeEventListener('click', onDocClick, true);
    document.removeEventListener('contextmenu', onDocMenu, true);
    document.removeEventListener('focusin', onFocusIn, true);
    window.removeEventListener('resize', onResize);
    window.removeEventListener('scroll', onScroll, true);
    window.removeEventListener('hashchange', onHash);
  };
  menu.querySelectorAll('[data-ctx-index]').forEach(btn => btn.addEventListener('click', () => {
    const it = items[+btn.dataset.ctxIndex];
    const inv = ctxInvoker;
    closeTitleMenu(false);
    inv?.focus?.();
    it?.action?.();
    if (document.activeElement === document.body) {
      const t = inv?.matches?.('[data-upnext]')
        ? document.querySelector(`[data-upnext="${CSS.escape(item.id)}"]`)
        : document.querySelector(`.card[data-id="${CSS.escape(item.id)}"]`);
      (t || document.querySelector(`[data-upnext="${CSS.escape(item.id)}"]`))?.focus?.();
    }
  }));
  menu.addEventListener('keydown', (e) => {
    const btns = [...menu.querySelectorAll('[data-ctx-index]')];
    const idx = btns.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeTitleMenu(true); }
    else if (/^[1-5]$/.test(e.key)) closeTitleMenu(false);
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next = btns[(idx + (e.key === 'ArrowDown' ? 1 : -1) + btns.length) % btns.length];
      next?.focus();
    }
  });
  menu.querySelector('[data-ctx-index]')?.focus();
}

export function renderWall() {
  const s = getState();
  initWallPrefs(s);
  try {
    const h = JSON.parse(sessionStorage.getItem('tierlist.wallHandoff') || 'null');
    if (h) { if (h.genre) view.genre = h.genre; if (h.status) { view.status = h.status; handoffStatusOnly = true; } sessionStorage.removeItem('tierlist.wallHandoff'); }
  } catch { try { sessionStorage.removeItem('tierlist.wallHandoff'); } catch { /* private mode */ } }
  if (s.posterDensity && ['s', 'm', 'l'].includes(s.posterDensity)) view.density = s.posterDensity;
  const items = s.library;
  const scored = items.filter(i => effectiveOverall(i, s.metrics, s) !== null).length;
  const avg = (() => {
    const ovs = items.map(i => effectiveOverall(i, s.metrics, s)).filter(v => v !== null);
    return ovs.length ? (ovs.reduce((a, b) => a + b, 0) / ovs.length).toFixed(1) : '—';
  })();
  const visible = sortItems(items.filter(matches));
  const dismissedTonight = loadDismissed();
  const queue = items
    .filter(i => !dismissedTonight.has(i.id) && !(s.cleanMode !== false && i.hideInClean) && i.status !== 'dropped' && (i.watchNext || (i.status === 'planning' && i.priority != null) || (i.type === 'tv' && i.status === 'watching' && nextUnwatched(i))))
    .sort((a, b) => ((a.priority ?? 99) - (b.priority ?? 99)) || ((b.addedAt || 0) - (a.addedAt || 0)));
  const hidden = items.length - visible.length;
  const tonightSuppressed = !!(view.genre || view.status !== 'all' || view.type !== 'all' || view.tag !== 'all' || view.era !== 'all' || view.nextOnly);

  return `
    <div class="masthead">
      <div>
        <h1>Library</h1>
      </div>
      <div class="masthead-stats">
        <div class="stat"><div class="k">Titles</div><div class="v">${items.length}</div></div>
        <div class="stat"><div class="k">Scored</div><div class="v">${scored}<small> / ${items.length}</small></div></div>
        <div class="stat"><div class="k">Avg overall</div><div class="v">${avg}</div></div>
      </div>
    </div>
    <div class="chiprow" id="typeRow">
      ${TYPE_FILTERS.map(t => `<button class="chip" data-type="${t.v}" aria-pressed="${view.type === t.v}">${t.label}</button>`).join('')}
      <span class="controls">
        <button class="chip" id="cleanModeBtn" type="button" aria-pressed="${s.cleanMode !== false}" title="Clean view: hide flagged titles on the wall">Clean</button>
        ${view.genre ? `<button class="chip genre-chip" type="button" data-clear-genre aria-pressed="true" title="Clear genre filter">Genre: ${escapeHTML(view.genre)} ×</button>` : ''}
        <button class="chip" id="nextOnlyBtn" type="button" aria-pressed="${view.nextOnly}">Watch next</button>
        <button class="chip" id="titlesToggle" type="button" aria-pressed="${s.showTitles !== false}" title="Show title text under posters">Titles</button>
        <button class="chip" id="metaToggle" type="button" aria-pressed="${s.showMeta !== false}" title="Show year · type under posters">Info</button>
        <label class="hidden-count" for="tagSelect">Tag</label>
        <select id="tagSelect" class="select" aria-label="Filter by tag">
          <option value="all" ${view.tag === 'all' ? 'selected' : ''}>All tags</option>
          ${tagOptions(s, view.tag)}
        </select>
        <button class="chip" id="tagModeBtn" type="button" aria-pressed="${view.tagMode}">Tag multiple</button>
        <label class="hidden-count" for="groupSelect">Group</label>
        <select id="groupSelect" class="select" aria-label="Group posters by">
          <option value="none" ${view.group === 'none' ? 'selected' : ''}>No grouping</option>
          <option value="era" ${view.group === 'era' ? 'selected' : ''}>Era</option>
          <option value="status" ${view.group === 'status' ? 'selected' : ''}>Status</option>
          <option value="category" ${view.group === 'category' ? 'selected' : ''}>Category</option>
        </select>
        <label class="hidden-count" for="densitySelect">Size</label>
        <select id="densitySelect" class="select" aria-label="Poster size">
          <option value="s" ${view.density === 's' ? 'selected' : ''}>Small</option>
          <option value="m" ${view.density === 'm' ? 'selected' : ''}>Medium</option>
          <option value="l" ${view.density === 'l' ? 'selected' : ''}>Large</option>
        </select>
        <label class="hidden-count" for="sortSelect">Sort</label>
        <select id="sortSelect" class="select">
          <option value="added" ${view.sort === 'added' ? 'selected' : ''}>Recently added</option>
          <option value="era" ${view.sort === 'era' ? 'selected' : ''}>Era order</option>
          <option value="overall" ${view.sort === 'overall' ? 'selected' : ''}>Overall</option>
          <option value="az" ${view.sort === 'az' ? 'selected' : ''}>A → Z</option>
        </select>
      </span>
    </div>
    ${view.tagMode ? `<div class="bulkbar" role="region" aria-label="Bulk tagging">
      <span><strong>${view.selected.size}</strong> selected — click posters to toggle</span>
      <select id="bulkTagSelect" class="select" aria-label="Tag to apply">${tagOptions(s, '')}</select>
      <button class="btn btn-soft btn-sm" id="bulkAdd" type="button">Add tag</button>
      <button class="btn btn-soft btn-sm" id="bulkRemove" type="button">Remove tag</button>
      <button class="btn-link" id="bulkClear" type="button">clear selection</button>
      <span class="grow"></span>
      <button class="btn btn-soft btn-sm" id="tagModeDone" type="button">Done</button>
    </div>` : ''}
    ${hidden > 0 ? `<p class="hidden-count" style="margin:-8px 0 14px">${hidden} hidden by filters — <button type="button" data-clear-filters>clear filters</button></p>` : ''}
    ${!view.query ? tonightHTML(s) || (queue.length && !tonightSuppressed ? `<section class="upnext" aria-label="Up next">
      <div class="wall-group-head"><h2>Up next</h2><span class="meta">${queue.length} queued</span></div>
      <div class="upnext-row">${queue.map(it => {
        const nx = it.type === 'tv' ? nextUnwatched(it) : null;
        const sub = it.status === 'watching' && nx ? `${episodeCode(nx)}${nx.title ? ` ${nx.title}` : ''}` : it.progress || '';
        return tonightItemHTML(it, sub);
      }).join('')}</div>
    </section>` : '') : ''}
    ${visible.length
      ? groupedHTML(visible, s)
      : items.length === 0
        ? `<div class="wall-empty">
            <p class="wall-empty-title">Your library is empty.</p>
            <p class="hidden-count">Add a title from TMDB, or restore a backup you exported earlier.</p>
            <div class="wall-empty-actions">
              <button type="button" class="btn btn-primary" data-empty-add>+ Add your first title</button>
              <a class="btn btn-soft" href="#/enrich">Set up my library</a>
              <a class="btn btn-soft" href="#/settings">Restore a backup</a>
            </div>
          </div>`
        : `<p class="hidden-count" style="margin-top:40px">Nothing matches “${escapeHTML(view.query || (view.tag !== 'all' ? 'that tag' : '') || (view.status !== 'all' ? view.status : '') || view.type)}”. <button type="button" data-clear-filters>Clear filters</button></p>`}
  `;
}

export function bindWall(root, { onOpen }) {
  function refresh(focusSel) {
    persistWallPrefs();
    root.innerHTML = renderWall();
    bindWall(root, { onOpen });
    document.dispatchEvent(new CustomEvent('tl-paint-sidebar'));
    if (focusSel) root.querySelector(focusSel)?.focus();
  }
  setViewRefresh(refresh);
  root.querySelectorAll('[data-type]').forEach(b => b.addEventListener('click', () => {
    view.type = b.dataset.type; refresh(`[data-type="${CSS.escape(view.type)}"]`);
  }));
  root.querySelector('#sortSelect')?.addEventListener('change', e => { view.sort = e.target.value; refresh('#sortSelect'); });
  root.querySelector('#tagSelect')?.addEventListener('change', e => { view.tag = e.target.value; refresh('#tagSelect'); });
  root.querySelector('#groupSelect')?.addEventListener('change', e => { view.group = e.target.value; refresh('#groupSelect'); });
  root.querySelector('#densitySelect')?.addEventListener('change', e => {
    view.density = e.target.value;
    const st = getState();
    st.posterDensity = view.density;
    saveSoon();
    refresh('#densitySelect');
  });
  root.querySelector('#nextOnlyBtn')?.addEventListener('click', () => { view.nextOnly = !view.nextOnly; refresh('#nextOnlyBtn'); });
  root.querySelector('#cleanModeBtn')?.addEventListener('click', () => {
    const st = getState(); st.cleanMode = !(st.cleanMode !== false); saveSoon(); refresh('#cleanModeBtn');
  });
  root.querySelector('#titlesToggle')?.addEventListener('click', () => {
    const st = getState(); st.showTitles = !(st.showTitles !== false); saveSoon(); refresh('#titlesToggle');
  });
  root.querySelector('#metaToggle')?.addEventListener('click', () => {
    const st = getState(); st.showMeta = !(st.showMeta !== false); saveSoon(); refresh('#metaToggle');
  });
  root.querySelector('#tagModeBtn')?.addEventListener('click', () => {
    view.tagMode = !view.tagMode;
    if (!view.tagMode) view.selected.clear();
    refresh();
  });
  if (view.tagMode) {
    const bulkApply = (add) => {
      const tagId = root.querySelector('#bulkTagSelect')?.value || '';
      if (!tagId || !view.selected.size) return;
      const s = getState();
      for (const id of view.selected) {
        const item = s.library.find(x => x.id === id);
        if (!item) continue;
        if (!Array.isArray(item.vtags)) item.vtags = [];
        item.vtags = add
          ? (item.vtags.includes(tagId) ? item.vtags : [...item.vtags, tagId])
          : item.vtags.filter(t => t !== tagId);
      }
      saveSoon();
      refresh();
    };
    root.querySelector('#bulkAdd')?.addEventListener('click', () => bulkApply(true));
    root.querySelector('#bulkRemove')?.addEventListener('click', () => bulkApply(false));
    root.querySelector('#bulkClear')?.addEventListener('click', () => { view.selected.clear(); refresh(); });
    root.querySelector('#tagModeDone')?.addEventListener('click', () => { view.tagMode = false; view.selected.clear(); refresh(); });
  }
  root.querySelector('[data-empty-add]')?.addEventListener('click', () => document.getElementById('addTitleBtn')?.click());
  root.querySelectorAll('[data-clear-filters]').forEach(b => b.addEventListener('click', () => {
    view.type = 'all'; view.status = 'all'; view.query = ''; view.tag = 'all'; view.era = 'all'; view.genre = ''; view.nextOnly = false; handoffStatusOnly = false; view.group = 'none';
    const s = document.getElementById('searchInput'); if (s) s.value = '';
    refresh();
  }));
  // Tag overlay: click toggles the full tag list. The click is swallowed
  // (stopPropagation) so it never bubbles to the card button / opens the
  // title — in tag mode it also must not toggle bulk selection. Escape or a
  // click anywhere outside closes it. No hover expansion and no
  // :focus-within pinning, so nothing can get stuck open. While open, the
  // native title tooltips on the overlay/card are cleared so they don't
  // pop over the panel; they are restored on close.
  const setPosterTagsOpen = (el, open) => {
    const card = el.closest?.('.card');
    if (open) {
      el.classList.add('is-open');
      // The panel lives inside .card-poster (overflow:hidden), so cap the
      // list to the artwork that's actually left at this density instead of
      // letting small posters clip it.
      const list = el.querySelector('.poster-tag-list');
      const panel = el.querySelector('.poster-tag-panel');
      const poster = el.closest?.('.card-poster');
      if (list && panel && poster) {
        const space = poster.getBoundingClientRect().bottom - panel.getBoundingClientRect().top - 8;
        const chrome = panel.getBoundingClientRect().height - list.getBoundingClientRect().height;
        list.style.maxHeight = Math.max(40, Math.min(164, space - chrome)) + 'px';
      }
      if (card && card.title && !card.dataset.tagOverlayTitle) { card.dataset.tagOverlayTitle = card.title; card.title = ''; }
      if (el.title && !el.dataset.tagOverlayTitle) { el.dataset.tagOverlayTitle = el.title; el.title = ''; }
    } else {
      el.classList.remove('is-open');
      const list = el.querySelector('.poster-tag-list');
      if (list) list.style.maxHeight = '';
      if (card?.dataset.tagOverlayTitle) { card.title = card.dataset.tagOverlayTitle; delete card.dataset.tagOverlayTitle; }
      if (el.dataset.tagOverlayTitle) { el.title = el.dataset.tagOverlayTitle; delete el.dataset.tagOverlayTitle; }
    }
  };
  const closePosterTags = () => root.querySelectorAll('.poster-tags.is-open').forEach(el => setPosterTagsOpen(el, false));
  root.querySelectorAll('.poster-tags').forEach(t => t.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!t.classList.contains('is-open')) {
      closePosterTags();
      setPosterTagsOpen(t, true);
      return;
    }
    // Open: the trigger row and the × collapse it; clicks on a tag row
    // inside the panel do nothing (and never fall through to the card).
    if (e.target.closest?.('.poster-tag, .poster-tag-close')) setPosterTagsOpen(t, false);
  }));
  if (root._posterTagsClick) document.removeEventListener('click', root._posterTagsClick);
  root._posterTagsClick = (e) => { if (!e.target.closest?.('.poster-tags')) closePosterTags(); };
  document.addEventListener('click', root._posterTagsClick);
  if (root._posterTagsKey) document.removeEventListener('keydown', root._posterTagsKey);
  root._posterTagsKey = (e) => { if (e.key === 'Escape') closePosterTags(); };
  document.addEventListener('keydown', root._posterTagsKey);
  root.querySelectorAll('.card').forEach(card => card.addEventListener('click', (e) => {
    const q = e.target.closest?.('[data-quick]');
    if (q) {
      e.preventDefault();
      const st = getState();
      const it = st.library.find(x => x.id === q.dataset.id);
      if (it) {
        if (q.dataset.quick === 'status') {
          const i = STATUSES.findIndex(x => x.v === it.status);
          it.status = STATUSES[(i + 1) % STATUSES.length].v;
        } else {
          it.watchNext = !it.watchNext;
        }
        saveSoon();
        refresh();
        document.dispatchEvent(new CustomEvent('tl-paint-sidebar'));
      }
      return;
    }
    if (view.tagMode) {
      const id = card.dataset.id;
      if (view.selected.has(id)) view.selected.delete(id); else view.selected.add(id);
      refresh();
      root.querySelector(`.card[data-id="${CSS.escape(id)}"]`)?.focus();
      return;
    }
    if (card.dataset.focusEp) {
      try { sessionStorage.setItem('tierlist.focusEpisode', JSON.stringify({ id: card.dataset.id, ep: card.dataset.focusEp })); } catch { /* private mode */ }
    }
    onOpen(card.dataset.id);
  }));
  root.querySelectorAll('.card').forEach(card => card.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const it = getState().library.find(x => x.id === card.dataset.id);
    if (it) showTitleMenu(e.clientX, e.clientY, it, 'wall', onOpen, card);
  }));

  if (root._quickKey) root.removeEventListener('keydown', root._quickKey);
  root._quickKey = (e) => {
    const q = e.target.closest?.('[data-quick]');
    if (q && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); q.click(); }
  };
  root.addEventListener('keydown', root._quickKey);

  root.querySelector('.tonight-hero')?.addEventListener('contextmenu', (e) => {
    const b = e.currentTarget.querySelector('[data-upnext]');
    const it = b ? getState().library.find(x => x.id === b.dataset.upnext) : null;
    if (it) { e.preventDefault(); showTitleMenu(e.clientX, e.clientY, it, 'tonight', onOpen, b); }
  });
  root.querySelectorAll('[data-upnext]').forEach(b => {
    b.addEventListener('click', () => {
      if (b.dataset.recap) { try { sessionStorage.setItem('tierlist.openRecap', b.dataset.upnext); } catch { /* private mode */ } }
      onOpen(b.dataset.upnext);
    });
    b.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const it = getState().library.find(x => x.id === b.dataset.upnext);
      if (it) showTitleMenu(e.clientX, e.clientY, it, b.closest('.tonight') ? 'tonight' : 'wall', onOpen, b);
    });
  });
  root.querySelector('[data-clear-genre]')?.addEventListener('click', () => { view.genre = ''; if (handoffStatusOnly) { view.status = getState().wallPrefs?.status || 'all'; handoffStatusOnly = false; } persistWallPrefs(); refresh(); });

  // Spatial keyboard navigation across the poster grid.
  if (root._kbd) document.removeEventListener('keydown', root._kbd);
  root._kbd = (e) => {
    if (e.altKey || !['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;
    const detail = document.getElementById('detail');
    if (detail && !detail.hidden) return;
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    const cards = [...root.querySelectorAll('.card')];
    if (!cards.length) return;
    const curIdx = cards.indexOf(document.activeElement);
    e.preventDefault();
    if (curIdx === -1) { cards[0].focus(); return; }
    const cols = cards.filter(c => c.offsetTop === cards[curIdx].offsetTop).length || 1;
    let nextIdx = curIdx;
    if (e.key === 'ArrowRight') nextIdx = Math.min(cards.length - 1, curIdx + 1);
    if (e.key === 'ArrowLeft') nextIdx = Math.max(0, curIdx - 1);
    if (e.key === 'ArrowDown') nextIdx = Math.min(cards.length - 1, curIdx + cols);
    if (e.key === 'ArrowUp') nextIdx = Math.max(0, curIdx - cols);
    cards[nextIdx].focus();
    cards[nextIdx].scrollIntoView({ block: 'nearest' });
  };
  document.addEventListener('keydown', root._kbd);
}
