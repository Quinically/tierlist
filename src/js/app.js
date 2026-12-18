// app.js — boot, routing, global keys. Views render into #main.
import * as store from './store.js';
import { renderWall, bindWall, setQuery, currentView, initWallPrefs, persistWallPrefs, resetWallPrefs, clearHandoffStatusOnly } from './wall.js';
import { escapeHTML, STATUSES, statusLabel, debounce } from './util.js';
import { renderYou, bindYou } from './you.js';
import { renderRanks, bindRanks } from './ranksView.js';
import { renderPlay, bindPlay } from './playView.js';
import { renderEnrich, bindEnrich } from './enrich.js';
import { renderSettings, bindSettings } from './settings.js';
import { openDetail, closeDetail } from './detail.js';
import { enrichMissing } from './tmdb.js';
import { cacheAllMDBListRatings } from './integrations.js';
import { openAddTitle, closeAddTitle, bindAddTitle } from './addTitle.js';

const main = document.getElementById('main');
const welcome = document.getElementById('welcome');
const toastEl = document.getElementById('toast');
const offlineBanner = document.getElementById('offlineBanner');
// click the padding outside the panel → close the modal
document.getElementById('detail').addEventListener('click', (e) => {
  if (e.target.id === 'detail') closeDetail();
});

// The server stops itself after ~2.5 min without a ping. Ping while we're here.
let heartbeat = null;
function startHeartbeat() {
  if (heartbeat) return;
  const ping = () => fetch('/api/ping', { cache: 'no-store' }).catch(() => {});
  ping();
  heartbeat = setInterval(ping, 20000);
  window.addEventListener('pagehide', () => {
    try { store.flushSave(); } catch { /* leaving anyway */ }
    try { navigator.sendBeacon('/api/ping'); } catch { /* leaving anyway */ }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { try { store.flushSave(); } catch { /* noop */ } }
    else if (document.visibilityState === 'visible') {
      store.syncFromServer().then(changed => { if (changed) { resetWallPrefs(); renderMain(); } }).catch(() => {});
    }
  });
}

export function toast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastEl._t);
  toastEl._t = setTimeout(() => toastEl.classList.remove('show'), 2600);
}

// #/enrich is deliberately off-nav: the one-time setup is reached from
// Settings, the empty library, or a direct link.
const ROUTES = { '#/wall': 'wall', '#/ranks': 'ranks', '#/you': 'you', '#/play': 'play', '#/settings': 'settings', '#/enrich': 'enrich' };
const view = () => ROUTES[location.hash] || 'wall';

function syncNav() {
  document.querySelectorAll('[data-nav]').forEach(a => {
    const on = a.dataset.nav === view();
    a.classList.toggle('active', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
}

function refreshCurrent() {
  renderMain();
}

// Sidebar filter lists (era/status/tags with counts) — the Library's persistent navigation.
function paintSidebar() {
  let s;
  try { s = store.getState(); } catch { return; }
  initWallPrefs(s);
  const v = currentView();
  const eraEl = document.getElementById('sideEra');
  const statusEl = document.getElementById('sideStatus');
  const tagEl = document.getElementById('sideTags');
  if (!eraEl || !statusEl || !tagEl) return;
  const vis = (i) => !(s.cleanMode !== false && i.hideInClean);
  const visCount = s.library.filter(vis).length;
  const count = (fn) => s.library.filter(i => vis(i) && fn(i)).length;
  const item = (kind, value, label, n, active, dot) =>
    `<button type="button" class="side-item" data-sidekind="${kind}" data-sidevalue="${escapeHTML(value)}" aria-pressed="${active}">
       <span class="lbl">${dot ? `<span class="dot" style="background:${escapeHTML(dot)}"></span>` : ''}${escapeHTML(label)}</span><span class="n">${n}</span>
     </button>`;
  const eras = [...(s.phases || [])].reverse().map(p => ({ value: String(p.code || ''), label: p.name || String(p.code) }))
    .filter(e => count(i => String(i.era || '') === e.value) > 0);
  const noEraN = count(i => !i.era);
  if (noEraN) eras.push({ value: '__none__', label: 'No era' });
  eraEl.innerHTML =
    item('era', 'all', 'All eras', visCount, v.era === 'all') +
    eras.map(e => item('era', e.value, e.label, count(i => e.value === '__none__' ? !i.era : String(i.era || '') === e.value), v.era === e.value)).join('');
  statusEl.innerHTML =
    item('status', 'all', 'All statuses', visCount, v.status === 'all') +
    STATUSES.map(st => ({ ...st, n: count(i => i.status === st.v) })).filter(st => st.n > 0)
      .map(st => item('status', st.v, st.label, st.n, v.status === st.v)).join('');
  const tagCounts = new Map();
  for (const i of s.library) for (const t of i.vtags || []) tagCounts.set(t, (tagCounts.get(t) || 0) + 1);
  const tags = [...(s.vtags || [])].filter(t => tagCounts.get(t.id) > 0)
    .sort((a, b) => tagCounts.get(b.id) - tagCounts.get(a.id)).slice(0, 8);
  tagEl.innerHTML =
    item('tag', 'all', 'All tags', visCount, v.tag === 'all') +
    (tags.map(t => item('tag', t.id, t.label, tagCounts.get(t.id), v.tag === t.id, t.color)).join('') || '<p class="you-meta" style="padding:4px 10px">no tags yet</p>');
}
document.addEventListener('tl-paint-sidebar', () => paintSidebar());
document.addEventListener('click', (e) => {
  const b = e.target.closest?.('[data-sidekind]');
  if (!b) return;
  const v = currentView();
  const inp0 = document.getElementById('searchInput'); if (inp0) setQuery(inp0.value); applySearch.cancel();
  const kind = b.dataset.sidekind;
  if (kind === 'status') clearHandoffStatusOnly();
  v[kind] = v[kind] === b.dataset.sidevalue ? 'all' : b.dataset.sidevalue;
  persistWallPrefs();
  if (location.hash !== '#/wall') location.hash = '#/wall';
  else renderMain();
});

export function renderMain() {
  if (!store.hasData()) return; // boot still loading / welcome screen — nothing to paint yet
  paintSidebar();
  syncNav();
  const onOpen = (id) => openDetail(id, refreshCurrent);
  if (view() === 'enrich') {
    main.innerHTML = renderEnrich();
    bindEnrich(main, { toast, rerender: renderMain, onOpen });
  } else if (view() === 'ranks') {
    main.innerHTML = renderRanks();
    bindRanks(main, { onOpen });
  } else if (view() === 'you') {
    main.innerHTML = renderYou();
    bindYou(main, { onOpen, toast });
  } else if (view() === 'play') {
    main.innerHTML = renderPlay();
    bindPlay(main, { onOpen, toast });
  } else if (view() === 'settings') {
    main.innerHTML = renderSettings();
    bindSettings(main, { toast, rerender: renderMain });
  } else {
    main.innerHTML = renderWall();
    bindWall(main, { onOpen });
  }
}

// ---- welcome / first run ----------------------------------------------
function showWelcome(meta) {
  welcome.hidden = false;
  document.querySelector('.sidebar').style.visibility = 'hidden';
  document.getElementById('welcomeMeta').textContent = meta || 'your old tierlist, rebuilt from scratch — nothing imports until you say so';
}
function hideWelcome() {
  welcome.hidden = true;
  document.querySelector('.sidebar').style.visibility = '';
}
async function enterApp() {
  hideWelcome();
  if (!store.isApiUp()) offlineBanner.hidden = false;
  startHeartbeat();
  const s = store.getState();
  document.documentElement.dataset.theme = s.theme || 'dark';
  syncThemeIcons(document.documentElement.dataset.theme);
  renderMain();
  // Eager backfill: posters, seasons + every episode guide, trailer,
  // external ids and detached platform scores are pulled once and cached
  // in your data file, so later opens are instant. No toast, no modals.
  try {
    enrichMissing(s, {
      limit: 500,
      withEpisodes: true,
      withAniList: true,
      withLogos: true,
      onDone: (updated) => {
        if (updated) { store.saveSoon(); renderMain(); }
      },
    });
  } catch { /* metadata is a bonus, never a blocker */ }
  // Warm every title's MDBList ratings cache in the background too (same
  // fill-missing, once-per-title rules — stamped titles cost nothing on
  // later launches), so detail opens never wait on the ratings pull.
  try {
    cacheAllMDBListRatings(s, {
      onDone: (updated) => { if (updated) store.saveSoon(); },
    }).catch(() => { /* bonus only */ });
  } catch { /* bonus only */ }
}

async function boot() {
  const loaded = await store.load();
  if (loaded) { await enterApp(); return; }

  showWelcome('first run — no library on this machine yet');
  document.getElementById('welcomeImport').addEventListener('click', async () => {
    try {
      const seeded = await store.loadSeed();
      toast(`Library loaded — ${seeded.library.length} titles (demo seed)`);
      await enterApp();
    } catch (e) { toast(e.message); }
  });
  document.getElementById('welcomeRestore').addEventListener('click', () => {
    document.getElementById('restoreFile').click();
  });
  const rf = document.getElementById('restoreFile');
  rf.onchange = async () => {
    const f = rf.files && rf.files[0];
    if (!f) return;
    try {
      const doc = JSON.parse(await f.text());
      await store.importDoc(doc);
      toast(`Restored ${doc.library?.length ?? 0} titles`);
      await enterApp();
    } catch { toast('That file isn’t a tierlist backup.'); }
    rf.value = '';
  };
  document.getElementById('welcomeBlank').addEventListener('click', async () => {
    const { blankStore } = await import('./migrate.js');
    const blank = blankStore();
    await store.importDoc(blank);
    toast('Fresh start — add titles via restore or TMDB later');
    await enterApp();
  });
  // (restoreFile is wired via onchange property — settings replaces it when shown)
}

// ---- globals -------------------------------------------------------------
bindAddTitle({
  toast,
  onAdded: (id) => {
    // The enrichment setup adds titles in place; the wall opens the new title.
    if (location.hash === '#/enrich') { renderMain(); return; }
    if (location.hash !== '#/wall') location.hash = '#/wall'; else renderMain();
    openDetail(id, refreshCurrent);
  },
});
document.getElementById('addTitleBtn').addEventListener('click', openAddTitle);

window.addEventListener('hashchange', () => { const inp = document.getElementById('searchInput'); if (inp) setQuery(inp.value); applySearch.cancel(); renderMain(); });

document.getElementById('scrim').addEventListener('click', closeDetail);
document.getElementById('offlineReload').addEventListener('click', () => location.reload());

const applySearch = debounce(() => {
  const inp = document.getElementById('searchInput');
  setQuery(inp?.value || '');
  syncSearchClear();
  if (view() !== 'wall') { if (inp?.value.trim()) location.hash = '#/wall'; }
  else renderMain();
}, 120);
document.getElementById('searchInput').addEventListener('input', () => {
  syncSearchClear();
  applySearch();
});
// Escape in the search box: first clears the query, then leaves the field.
document.getElementById('searchInput').addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  e.preventDefault();
  e.stopPropagation();
  const inp = e.currentTarget;
  applySearch.cancel();
  if (inp.value) { inp.value = ''; setQuery(''); syncSearchClear(); renderMain(); }
  else inp.blur();
});
const syncSearchClear = () => {
  const btn = document.getElementById('searchClear');
  const inp = document.getElementById('searchInput');
  if (btn && inp) btn.hidden = !inp.value;
};
document.getElementById('searchClear')?.addEventListener('click', () => {
  applySearch.cancel();
  const inp = document.getElementById('searchInput');
  inp.value = '';
  setQuery('');
  syncSearchClear();
  inp.focus();
  if (view() !== 'wall') location.hash = '#/wall';
  else renderMain();
});
syncSearchClear();

document.getElementById('themeToggle').addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  try { const s = store.getState(); s.theme = next; store.saveSoon(); } catch { /* welcome screen */ }
  syncThemeIcons(next);
});
function syncThemeIcons(theme) {
  document.getElementById('iconMoon').style.display = theme === 'dark' ? 'none' : '';
  document.getElementById('iconSun').style.display = theme === 'dark' ? '' : 'none';
}

document.addEventListener('keydown', (e) => {
  const tag = (e.target.tagName || '').toLowerCase();
  const inField = tag === 'input' || tag === 'textarea' || tag === 'select' || e.target.isContentEditable;
  if (e.key === 'Escape') { closeDetail(); closeAddTitle(); return; }
  const modalOpen = !document.getElementById('detail')?.hidden || !document.getElementById('addModal')?.hidden;
  if (modalOpen) return;
  if (inField) return;
  // The enrichment setup owns its own keys (Enter/←/Esc); a lost focus there
  // must never jump views mid-answer.
  if (view() === 'enrich') return;
  if (e.key === '/') { e.preventDefault(); document.getElementById('searchInput').focus(); }
  else if (e.key === 'a') { e.preventDefault(); openAddTitle(); }
  else if (e.key === '1') location.hash = '#/wall';
  else if (e.key === '2') location.hash = '#/ranks';
  else if (e.key === '3') location.hash = '#/you';
  else if (e.key === '4') location.hash = '#/play';
  else if (e.key === '5') location.hash = '#/settings';
});

boot().catch(err => {
  console.error(err);
  toast('Something broke on boot — see console');
});
