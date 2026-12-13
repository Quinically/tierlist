// detail.js — the modal. Three columns: the poster, your scores, your words. Autosaves.
import { getState, saveSoon } from './store.js';
import {
  itemOverall, pillarBreakdown, applyScoreInput, pillarShares, effWeight,
} from './scoring.js';
import { escapeHTML, STATUSES } from './util.js';
import { uid, defaultEpisodeBands } from './migrate.js';
import { tagUseCounts } from './tags.js';
import { initFrames, closeLightbox } from './frames.js';
import {
  episodeList, episodeProgress, nextUnwatched,
  setEpisodeWatched, setEpisodeRating, setEpisodeNote,
  episodeCode, averageEpisodeRating, epKey,
  displaySeasons, episodesByDisplaySeason, episodeGrid, epDisplaySeason, displaySorted, bandForScore,
} from './episodes.js';
import { fetchAndApplyTvdbSplit } from './tvdb.js';
import { fetchTmdbById, applyTmdbRecord, fetchAllSeasonEpisodes } from './tmdb.js';
import {
  externalLinks, fetchAioMeta, applyAioMeta, fetchAniListForTitle, applyAniList, isAnimeLike,
} from './integrations.js';

const PLATFORM_LABELS = { tmdb: 'TMDB', imdb: 'IMDb', mdblist: 'MDBList', anilist: 'AniList', trakt: 'Trakt', simkl: 'Simkl' };
function platformChipsHTML(item) {
  const chips = Object.entries(item.externalRatings || {})
    .filter(([, v]) => v !== null && v !== undefined)
    .map(([k, v]) => `<span class="platform-chip" title="${PLATFORMS_TITLE[k] || k} community score — not your rating, never part of your Overall">${escapeHTML(PLATFORMS_TITLE[k] || k)} <b>${(+v).toFixed(1)}</b></span>`);
  return chips.join('');
}
const PLATFORMS_TITLE = PLATFORM_LABELS;

// Readable text colour on a band colour (luminance threshold).
function bandTextOn(hex) {
  const n = parseInt(String(hex || '').slice(1), 16);
  if (!Number.isFinite(n)) return '#fffdf8';
  const lum = (0.299 * (n >> 16 & 255) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)) / 255;
  return lum > 0.62 ? '#171208' : '#fffdf8';
}

const MUTED_PALETTE = ['#8A8A96', '#6FA287', '#6FA3A0', '#7C7CA8', '#A05C5C', '#9A8A4F', '#7C6FA8', '#53707A', '#A8763E', '#8A7A5C'];

let travelOrder = null;
let detailInvoker = null;

export function openDetail(itemId, onChange, orderOverride) {
  const s = getState();
  const item = s.library.find(x => x.id === itemId);
  if (!item) return;
  if (Array.isArray(orderOverride) && orderOverride.length) {
    travelOrder = orderOverride;
  } else {
    const ids = [...document.querySelectorAll('.wall .card[data-id], [data-open]')]
      .map(el => el.dataset.id || el.dataset.open).filter(Boolean);
    const unique = [...new Set(ids)].filter(id => s.library.some(x => x.id === id));
    travelOrder = unique.length >= 2 ? unique : s.library.map(x => x.id);
  }
  const drawer = document.getElementById('detail');
  const scrim = document.getElementById('scrim');
  detailInvoker = document.activeElement;
  drawer.innerHTML = `<div class="detail-frame">${detailHTML(item, s)}</div>`;
  applyHeroTint(drawer, item.backdrop || item.image || '');
  drawer.hidden = false;
  scrim.hidden = false;
  document.body.classList.add('lock-scroll');
  // no rAF: deterministic in throttled/occluded tabs (rAF can stall there)
  void drawer.offsetWidth;
  drawer.classList.add('open');
  bindDetail(drawer, item, s, onChange);
  drawer.querySelector('.detail-close').focus();
}

export function closeDetail() {
  closeLightbox(); // a stray lightbox must not outlive its modal
  const drawer = document.getElementById('detail');
  const scrim = document.getElementById('scrim');
  document.body.classList.remove('lock-scroll');
  drawer.classList.remove('open');
  scrim.hidden = true;
  if (detailInvoker && detailInvoker.isConnected && detailInvoker.focus) detailInvoker.focus();
  setTimeout(() => { drawer.hidden = true; }, 260);
}

// Deep bleed: sample the backdrop's dominant colour (canvas, cached per
// URL) and expose it as --heroTint on the panel — CSS bleeds it downward
// from the hero like Nuvio's dynamic background. Silent no-op on failure
// (CORS, missing art): the panel simply keeps its flat surface.
const heroTintCache = new Map();
function applyHeroTint(drawer, bgUrl) {
  const frame = drawer.querySelector('.detail-frame');
  if (!frame || !bgUrl) return;
  if (heroTintCache.has(bgUrl)) {
    const tint = heroTintCache.get(bgUrl);
    if (tint) frame.style.setProperty('--heroTint', tint);
    return;
  }
  const img = new Image();
  img.crossOrigin = 'anonymous';
  // TMDB's CDN sends no CORS header, so sample via the local server's
  // allowlisted proxy (same-origin, canvas stays clean). Other hosts are
  // sampled directly and fail silently if CORS blocks them.
  const srcUrl = /^https:\/\/image\.tmdb\.org\//i.test(bgUrl)
    ? `/api/proxy-image?u=${encodeURIComponent(bgUrl)}`
    : bgUrl;
  img.onload = () => {
    let tint = null;
    try {
      const c = document.createElement('canvas');
      c.width = 28; c.height = 16;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, 28, 16);
      const px = ctx.getImageData(0, 0, 28, 16).data;
      let r = 0, g = 0, b = 0, wSum = 0;
      for (let i = 0; i < px.length; i += 4) {
        const R = px[i], G = px[i + 1], B = px[i + 2];
        const mx = Math.max(R, G, B), mn = Math.min(R, G, B);
        const sat = (mx - mn) / 255;
        const w = 0.25 + sat * 1.75; // weight vivid pixels (the artwork's colour identity)
        r += R * w; g += G * w; b += B * w; wSum += w;
      }
      if (wSum > 0) tint = `rgb(${Math.round(r / wSum)}, ${Math.round(g / wSum)}, ${Math.round(b / wSum)})`;
    } catch { tint = null; }
    heroTintCache.set(bgUrl, tint);
    if (tint) frame.style.setProperty('--heroTint', tint);
  };
  img.src = srcUrl;
}

const CATEGORIES = [
  ['', '—'], ['anime', 'Anime'], ['animated tv', 'Animated series'], ['animated movie', 'Animated film'],
  ['live-action tv', 'Live-action series'], ['live-action movie', 'Live-action film'],
];

function detailHTML(item, s) {
  const heroBg = item.backdrop || item.image || '';
  const ov = itemOverall(item, s.metrics, pillarShares(s));
  const sh = pillarShares(s);
  const pillars = pillarBreakdown(item, s.metrics);
  const metrics = s.metrics;
  const ejId = metrics.find(m => (m.name || '').toLowerCase() === 'enjoyment')?.id;
  const imId = metrics.find(m => (m.name || '').toLowerCase() === 'impact')?.id;
  const displayVal = v => (v === undefined || v === null ? '' : v);

  return `
    <div class="detail-topbtns">
      <button class="iconbtn" id="detailPrev" aria-label="Previous title (left arrow)"><svg class="icon" viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg></button>
      <button class="iconbtn" id="detailNext" aria-label="Next title (right arrow)"><svg class="icon" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg></button>
      <div class="detail-menuwrap">
        <button class="iconbtn" id="detailMenuBtn" aria-haspopup="menu" aria-expanded="false" aria-label="Title actions">
          <svg class="icon" viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.6" fill="currentColor" stroke="none"/></svg>
        </button>
        <div class="detail-menu" id="detailMenu" role="menu" aria-label="Title actions" hidden>
          <button class="detail-menu-item" type="button" id="refreshMetaBtn" role="menuitem">Refresh metadata<span class="menu-sub">TMDB posters/episodes + TVDB season split</span></button>
          <button class="detail-menu-item" type="button" id="aioEnrichBtn" role="menuitem">AIOMetadata enrich<span class="menu-sub">fill missing artwork/episodes from your configured instance</span></button>
          <button class="detail-menu-item" type="button" id="bandSettingsBtn" role="menuitem">Episode grid bands…<span class="menu-sub">colours &amp; labels for the grid (Settings)</span></button>
          <p class="menu-note" id="enrichNote"></p>
        </div>
      </div>
      <button class="iconbtn detail-close" aria-label="Close details">
        <svg class="icon" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>
      </button>
    </div>
    <div class="detail-hero${heroBg ? ' has-backdrop' : ''}">
      <div class="detail-hero-bg" aria-hidden="true">${heroBg ? `<img src="${escapeHTML(heroBg)}" alt="">` : ''}<span class="detail-hero-scrim"></span></div>
    <div class="detail-head2">
      ${item.image
        ? `<img class="detail-thumb" src="${escapeHTML(item.image)}" alt="Poster for ${escapeHTML(item.title)}">`
        : `<div class="detail-thumb card-fallback">${escapeHTML(item.title)}</div>`}
      <div class="detail-head-main">
        <h2>${escapeHTML(item.title)}</h2>
        <div class="detail-meta">
          ${escapeHTML(item.year || '—')} · ${item.type === 'tv' ? 'series' : 'film'}${item.tmdbStatus ? ` · ${escapeHTML(item.tmdbStatus)}` : ''}<br/>
          ${(item.genres || []).slice(0, 4).map(escapeHTML).join(' · ') || '&nbsp;'}
        </div>
        ${item.overview ? `<p class="detail-overview">${escapeHTML(item.overview)}</p>` : ''}
        ${item.cast?.length ? `<p class="detail-cast">${escapeHTML(item.cast.slice(0, 5).join(' · '))}</p>` : ''}
        <div class="detail-runtime">${[
          item.runtimeMinutes ? `${item.runtimeMinutes} min` : '',
          displaySeasons(item).length ? `${displaySeasons(item).length} season${displaySeasons(item).length === 1 ? '' : 's'} · ${displaySeasons(item).reduce((a, x) => a + (+x.episodeCount || 0), 0)} episodes` : '',
          item.nextEpisode ? `Next ${episodeCode(item.nextEpisode)}${item.nextEpisode.airDate ? ` · ${escapeHTML(item.nextEpisode.airDate)}` : ''}` : '',
        ].filter(Boolean).join(' · ')}</div>
        <div class="platform-chips" id="platformChips">${platformChipsHTML(item)}</div>
        <div class="detail-links">${externalLinks(item).map(l => `<a class="detail-link" href="${escapeHTML(l.href)}" target="_blank" rel="noopener">${escapeHTML(l.label)} ↗</a>`).join('')}</div>
      </div>
      <div class="detail-head-score">
        <div class="overall-num ${ov === null ? 'empty' : ''}" id="ovNum">${ov === null ? (item.foggy || item.forgot ? 'memory lane' : 'unscored') : ov.toFixed(1)}</div>
        <div class="pillars">
          <div class="pillar"><b id="pillLove">${pillars.love ?? '—'}</b>love</div>
          <div class="pillar"><b id="pillCraft">${pillars.craft ?? '—'}</b>craft</div>
          <div class="pillar"><b id="pillMean">${pillars.meaning ?? '—'}</b>meaning</div>
        </div>
        <p class="overall-cap">love ${Math.round(sh.love * 100)} · craft ${Math.round(sh.craft * 100)} · meaning ${Math.round(sh.meaning * 100)}</p>
      </div>
    </div>
    </div>

    <div class="detail-sections">
      <section>
        <h3>Score</h3>
        <div class="metric-grid two">
          ${metrics.map(m => {
            const isPillar = m.id === ejId || m.id === imId;
            const cls = m.id === ejId ? 'pillar-love' : m.id === imId ? 'pillar-meaning' : '';
            const v = item.scores?.[m.id];
            const conflicted = typeof v === 'string' && /^c$/i.test(v);
            return `
              <div class="metric-row ${cls}" title="${escapeHTML(m.name)}${isPillar ? ' — love/meaning pillar, fixed share' : ''}">
                <span class="metric-name">${escapeHTML(m.name)}${isPillar ? ' *' : ''}</span>
                <span class="metric-wt" title="effective weight${(item.weights && item.weights[m.id] !== undefined) ? ' (custom for this title)' : ''}">×${effWeight(item, m)}${(item.weights && item.weights[m.id] !== undefined) ? '*' : ''}</span>
                <input class="metric-input ${conflicted ? 'conflicted' : ''}" inputmode="decimal" autocomplete="off"
                       data-metric="${escapeHTML(m.id)}" value="${escapeHTML(displayVal(v))}" aria-label="${escapeHTML(m.name)} score" />
              </div>`;
          }).join('')}
        </div>
        <p class="overall-cap" style="margin-top:12px;max-width:none">Blanks never count, <strong>c</strong> = conflicted. Weights live in Settings → Metrics &amp; weights.</p>
        <h3 style="margin-top:20px">Details</h3>
        <div class="field-row">
          <div class="field">
            <label for="fStatus">Status</label>
            <select id="fStatus">${STATUSES.map(st => `<option value="${st.v}" ${item.status === st.v ? 'selected' : ''}>${st.label}</option>`).join('')}</select>
          </div>
          <div class="field">
            <label for="fEra">Era</label>
            <select id="fEra">
              <option value="" ${!item.era ? 'selected' : ''}>—</option>
              ${[...s.phases].reverse().map(p => `<option value="${escapeHTML(p.code || '')}" ${item.era === p.code ? 'selected' : ''} title="${escapeHTML(p.desc || '')}">${escapeHTML(p.name)}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="field-row">
          <div class="field">
            <label for="fCategory">Category</label>
            <select id="fCategory">${CATEGORIES.map(([v, l]) => `<option value="${v}" ${item.category === v ? 'selected' : ''}>${l}</option>`).join('')}${item.category && !CATEGORIES.some(([v]) => v === item.category) ? `<option value="${escapeHTML(item.category)}" selected>${escapeHTML(item.category)}</option>` : ''}</select>
          </div>
          <div class="field">
            <label for="fProgress">Progress</label>
            <input id="fProgress" type="text" value="${escapeHTML(item.progress || '')}" placeholder="S2 E4 · 12 of 24 · …" autocomplete="off" />
          </div>
        </div>
        <div class="field-row">
          <div class="field">
            <label for="fStarted">Started</label>
            <input id="fStarted" type="text" value="${escapeHTML(item.watchStarted || '')}" placeholder="2019? · summer 2011 · …" autocomplete="off" />
          </div>
          <div class="field">
            <label for="fFinished">Finished</label>
            <input id="fFinished" type="text" value="${escapeHTML(item.watchFinished || '')}" placeholder="…" autocomplete="off" />
          </div>
        </div>

        <div class="field-row">
          <div class="field">
            <label for="fMemory">From-memory enjoyment</label>
            <input id="fMemory" type="text" inputmode="decimal" value="${item.memoryEnjoyment ?? ''}" placeholder="memory lane only · 0–10" autocomplete="off" ${!(item.foggy || item.forgot) ? 'disabled' : ''} />
          </div>
        </div>

      </section>

      <section>
        <h3>Your take</h3>
        <div class="field">
          <label for="fNote">One-liner</label>
          <input id="fNote" type="text" value="${escapeHTML(item.note || '')}" placeholder="The thing you’d tell a friend in one breath" autocomplete="off" />
        </div>
        <div class="field">
          <label for="fReview">Review</label>
          <textarea id="fReview" placeholder="What you thought, why it landed or didn’t…">${escapeHTML(item.review || '')}</textarea>
        </div>

        <h3 style="margin-top:20px">Tags</h3>
        <div class="tag-chips" id="tagChips">${tagChipsHTML(item, s)}</div>
        <div class="tag-add">
          <input id="tagNew" type="text" maxlength="32" placeholder="Filter tags — or type a new one + Enter" autocomplete="off" aria-label="Filter tags, or new tag name" />
          <button class="btn btn-soft" id="tagAddBtn" type="button">Add</button>
        </div>

        <div class="flags" style="margin-top:12px">
          <button class="flag" id="flagWatchNext" aria-pressed="${item.watchNext ? 'true' : 'false'}">Watch next</button>
          <button class="flag" id="flagFoggy" aria-pressed="${item.foggy ? 'true' : 'false'}">Foggy — rewatch to rate</button>
          <button class="flag" id="flagForgot" aria-pressed="${item.forgot ? 'true' : 'false'}">Forgot — blank slate</button>
        <button class="flag" id="flagClean" aria-pressed="${item.hideInClean ? 'true' : 'false'}">Hide in Clean view</button>
        </div>
        <p class="detail-saved">changes save themselves · ←/→ previous/next title · <button class="btn-link" id="removeTitle" style="font-size:10.5px">remove from library</button></p>
      </section>
    </div>

    ${item.type === 'tv' ? `
    <section class="episodes-band" id="episodesBand" aria-label="Episodes">
      <div class="episodes-head">
        <h3>Episodes <span class="episodes-count" id="episodesCount"></span> <span class="ep-splitbadge" id="epSplitBadge"></span></h3>
        <div class="episodes-controls">
          <div class="ep-viewtabs" role="tablist" aria-label="Episode view">
            <button type="button" role="tab" data-ep-view="list" aria-selected="true">List</button>
            <button type="button" role="tab" data-ep-view="grid" aria-selected="false">Grid</button>
          </div>
          <label class="hidden-count" for="epSeasonSelect">Season</label>
          <select id="epSeasonSelect" class="select" aria-label="Season"></select>
          <input id="epSearch" type="search" placeholder="Search episodes…" aria-label="Search episodes" autocomplete="off" />
          <label class="hidden-count" for="epSortSelect">Sort</label>
          <select id="epSortSelect" class="select" aria-label="Sort episodes">
            <option value="order">Episode order</option>
            <option value="unwatched">Unwatched first</option>
            <option value="rated">Highest rated</option>
          </select>
          <button class="btn btn-soft btn-sm" type="button" id="epMarkSeasonBtn">Mark season watched</button>
        </div>
      </div>
      <div class="ep-progress" role="progressbar" aria-label="Episode progress" id="epProgressWrap"><span class="ep-progress-fill" id="epProgressFill"></span></div>
      <p class="ep-nextline" id="epNextLine"></p>
      <div id="epList" class="ep-list"></div>
      <p class="you-meta" style="margin-top:6px">Episode scores are yours alone — blank never counts, <strong>c</strong> = conflicted, exactly like titles. Platform episode ratings (MDBList) stay separate.</p>
    </section>` : ''}

    <section class="frames-band" id="framesBand" aria-label="Frames — your peak moments">
      <div class="frames-head">
        <h3>Frames <span class="frames-count" id="framesCount"></span></h3>
        <div class="frames-actions">
          <span class="frames-path" id="framesPath"></span>
          <button class="btn btn-soft" id="framesAddBtn" type="button">+ Add frames</button>
        </div>
      </div>
      <div class="frames-filter" id="framesFilter"></div>
      <div class="frames-body" id="framesBody"></div>
      <input type="file" id="framesFile" accept="image/*" multiple hidden />
    </section>
  `;
}

function tagChipsHTML(item, s, filter = '') {
  const active = new Set(item.vtags || []);
  const counts = tagUseCounts(s);
  const q = String(filter || '').trim().toLowerCase();
  const defs = (s.vtags || [])
    .filter(t => !q || (t.label || '').toLowerCase().includes(q))
    .sort((a, b) =>
      (active.has(b.id) ? 1 : 0) - (active.has(a.id) ? 1 : 0) ||
      (counts.get(b.id) || 0) - (counts.get(a.id) || 0) ||
      String(a.label).localeCompare(String(b.label)));
  if (!defs.length) return '<span class="you-meta">no matching tag — Enter creates it</span>';
  return defs.map(t => `
    <button class="tag-chip" style="--tagc:${escapeHTML(t.color || '#8A8A96')}" data-tag="${escapeHTML(t.id)}"
            aria-pressed="${active.has(t.id) ? 'true' : 'false'}" aria-label="${escapeHTML(t.label)}">
      <span class="tag-dot"></span>${escapeHTML(t.label)}<span class="tag-count">${counts.get(t.id) || 0}</span>
    </button>`).join('');
}

function bindEpisodes(band, item, s, save) {
  const listEl = band.querySelector('#epList');
  const seasonSel = band.querySelector('#epSeasonSelect');
  const searchEl = band.querySelector('#epSearch');
  const sortSel = band.querySelector('#epSortSelect');
  const countEl = band.querySelector('#episodesCount');
  const fillEl = band.querySelector('#epProgressFill');
  const wrapEl = band.querySelector('#epProgressWrap');
  const nextLine = band.querySelector('#epNextLine');
  const nx = nextUnwatched(item);
  const lastSeason = [...displaySorted(item)].reverse().find(e => e.watched) ? epDisplaySeason([...displaySorted(item)].reverse().find(e => e.watched)) : null;
  const state = {
    season: nx ? epDisplaySeason(nx) : lastSeason ?? displaySeasons(item)[0]?.number ?? 1,
    query: '', sort: 'order', view: 'list', selectedKey: null,
  };

  // Live UI refresh while typing an episode score: header counts plus the
  // grid cell + season AVG repaint immediately, without a full re-render
  // (which would steal focus from the input being typed in).
  function paintCounts() {
    const prog = episodeProgress(item);
    const avg = averageEpisodeRating(item);
    countEl.textContent = prog.known ? `${prog.watched}/${prog.known} watched · ${prog.rated} rated${avg !== null ? ` · avg ${avg.toFixed(1)}` : ''}` : '';
  }
  function refreshGridCell(ep) {
    const key = epKey(ep.season, ep.number);
    const cellEl = listEl.querySelector(`[data-ep-goto="${CSS.escape(key)}"]`);
    if (!cellEl) return;
    const bands = (s.episodeBands && s.episodeBands.length ? s.episodeBands : defaultEpisodeBands());
    const band = typeof ep.rating === 'number' ? bandForScore(ep.rating, bands) : null;
    const label = typeof ep.rating === 'number' ? ep.rating.toFixed(1).replace(/\.0$/, '') : ep.rating === 'c' ? 'c' : ep.watched ? '✓' : '–';
    const cls = band ? 'is-band' : ep.rating === 'c' ? 'is-conflicted' : ep.watched ? 'is-watched' : 'is-empty';
    const sel = state.selectedKey === key ? ' is-selected' : '';
    cellEl.textContent = label;
    cellEl.className = `ep-cell ${cls}${sel}`;
    if (band) { cellEl.style.setProperty('--band', band.color); cellEl.style.color = bandTextOn(band.color); }
    else { cellEl.removeAttribute('style'); }
    const title = `${episodeCode(ep)}${ep.title ? ` · ${ep.title}` : ''}${typeof ep.rating === 'number' ? ` · your ${ep.rating}${band ? ` (${band.label})` : ''}` : ''}${ep.watched ? ' · watched' : ''}`;
    cellEl.title = title;
    cellEl.setAttribute('aria-label', title);
    const avgCell = cellEl.closest('tr')?.querySelector('.ep-grid-avgcell');
    if (avgCell) {
      const grid = episodeGrid(item);
      const si = grid.seasons.findIndex(x => x.number === epDisplaySeason(ep));
      const avg = si >= 0 ? grid.averages[si] : null;
      avgCell.textContent = avg === null ? '—' : avg.toFixed(1);
    }
  }

  function renderGrid() {
    const grid = episodeGrid(item);
    if (!grid.seasons.length || !grid.rows) {
      listEl.innerHTML = '<p class="episodes-empty">No episode data yet — it loads itself when you open the title (⋯ → Refresh metadata if stuck).</p>';
      return;
    }
    const bands = (s.episodeBands && s.episodeBands.length ? s.episodeBands : defaultEpisodeBands());
    const cell = (ep) => {
      if (!ep) return '<span class="ep-cell-blank" aria-hidden="true">·</span>';
      const label = typeof ep.rating === 'number' ? ep.rating.toFixed(1).replace(/\.0$/, '') : ep.rating === 'c' ? 'c' : ep.watched ? '✓' : '–';
      const band = typeof ep.rating === 'number' ? bandForScore(ep.rating, bands) : null;
      const cls = band ? 'is-band' : ep.rating === 'c' ? 'is-conflicted' : ep.watched ? 'is-watched' : 'is-empty';
      const style = band ? ` style="--band:${escapeHTML(band.color)};color:${bandTextOn(band.color)}"` : '';
      const title = `${episodeCode(ep)}${ep.title ? ` · ${ep.title}` : ''}${typeof ep.rating === 'number' ? ` · your ${ep.rating}${band ? ` (${band.label})` : ''}` : ''}${ep.watched ? ' · watched' : ''}`;
      const sel = state.selectedKey === epKey(ep.season, ep.number) ? ' is-selected' : '';
      return `<button type="button" class="ep-cell ${cls}${sel}"${style} data-ep-goto="${escapeHTML(epKey(ep.season, ep.number))}" title="${escapeHTML(title)}" aria-label="${escapeHTML(title)}" aria-pressed="${state.selectedKey === epKey(ep.season, ep.number)}">${escapeHTML(label)}</button>`;
    };
    const legend = `<div class="ep-band-legend" aria-label="Rating bands">
      ${bands.map((b, i) => {
        const range = i === bands.length - 1 ? `&lt;${bands[i - 1] ? bands[i - 1].min : b.min}` : `≥${b.min}`;
        return `<span class="ep-band-chip" title="Scores ${i === bands.length - 1 ? 'below' : 'at or above'} ${b.min}"><span class="ep-band-dot" style="background:${escapeHTML(b.color)}"></span>${escapeHTML(b.label)} <span class="you-meta">${range}</span></span>`;
      }).join('')}
      <button type="button" class="btn-link" data-ep-customize>Customise</button>
    </div>`;
    const hint = `<div class="ep-grid-hint"><p><strong>Enlarged episode</strong></p><p class="you-meta">Click any grid cell — its still, overview, score and note open here, beside the grid.</p></div>`;
    // Transposed (owner-requested): seasons are ROWS, episodes run
    // HORIZONTALLY across E1..En, per-season AVG closes each row.
    listEl.innerHTML = `<div class="ep-grid-layout">
      <div class="ep-grid-main">
        ${legend}
        <div class="ep-grid-wrap"><table class="ep-grid" aria-label="Episode score grid">
        <thead><tr><th scope="col" aria-hidden="true"></th>${Array.from({ length: grid.rows }, (_, i) => `<th scope="col">E${i + 1}</th>`).join('')}<th scope="col">AVG</th></tr></thead>
        <tbody>
        ${grid.seasons.map((s, si) => `<tr><th scope="row">${s.number === 0 ? 'Spc' : `S${s.number}`}</th>${Array.from({ length: grid.rows }, (_, i) => `<td>${cell(grid.byKey.get(`${s.number}:${i + 1}`))}</td>`).join('')}<td class="ep-grid-avgcell">${grid.averages[si] === null ? '—' : grid.averages[si].toFixed(1)}</td></tr>`).join('')}
        </tbody></table></div>
        <p class="you-meta ep-grid-note">Your episode scores — seasons down the side, episodes across. Blank is just not-yet, never a punishment.</p>
      </div>
      <aside class="ep-grid-side">${gridDetailHTML() || hint}</aside>
    </div>`;
  }

  // Enlarged episode editor shown under the grid when a cell is clicked —
  // compact grid + full detail at once, no view switch, no lost place.
  function gridDetailHTML() {
    if (!state.selectedKey) return '';
    const ep = episodeList(item).find(e => epKey(e.season, e.number) === state.selectedKey);
    if (!ep) return '';
    const ratingVal = ep.rating === null || ep.rating === undefined ? '' : ep.rating;
    return `<article class="ep-grid-detail" data-epkey="${escapeHTML(state.selectedKey)}">
      ${ep.still ? `<img class="ep-grid-still" src="${escapeHTML(ep.still)}" alt="" loading="lazy">` : `<span class="ep-grid-still ep-still-empty" aria-hidden="true">${escapeHTML(String(epDisplayNumber(ep)))}</span>`}
      <div class="ep-main">
        <div class="ep-title"><span class="ep-code">${episodeCode(ep)}</span> ${escapeHTML(ep.title || 'Untitled episode')}${ep.airDate ? `<span class="ep-air">${escapeHTML(ep.airDate)}</span>` : ''}</div>
        ${ep.overview ? `<p class="ep-grid-overview">${escapeHTML(ep.overview)}</p>` : ''}
        <div style="margin-top:8px"><span class="ep-rate">Your note</span>
          <textarea class="ep-note" data-ep-note rows="2" placeholder="What landed, what dragged…" aria-label="Note for ${episodeCode(ep)}">${escapeHTML(ep.note || '')}</textarea>
        </div>
      </div>
      <div class="ep-actions">
        <button type="button" class="ep-watch" data-ep-watch aria-pressed="${ep.watched ? 'true' : 'false'}">${ep.watched ? 'Watched' : 'Mark watched'}</button>
        <label class="ep-rate">Score
          <input class="ep-rating${ep.rating === 'c' ? ' conflicted' : ''}" data-ep-rating inputmode="decimal" autocomplete="off"
                 value="${escapeHTML(String(ratingVal))}" aria-label="Score for ${episodeCode(ep)} (0–10, c, or blank)" placeholder="—" />
        </label>
        <button type="button" class="btn-link" data-ep-close>close</button>
      </div>
    </article>`;
  }

  function renderList() {
    const badge = band.querySelector('#epSplitBadge');
    if (badge) badge.textContent = item.seasonSplit === 'tvdb' ? 'TVDB seasons · TMDB data' : '';
    const seasons = displaySeasons(item).map(s => s.number);
    const seasonOpts = seasons.length ? seasons : [state.season];
    if (!seasonOpts.includes(state.season)) state.season = seasonOpts[0];
    seasonSel.innerHTML = seasonOpts.map(n => `<option value="${n}" ${n === state.season ? 'selected' : ''}>${n === 0 ? 'Specials' : `Season ${n}`}</option>`).join('');
    const prog = episodeProgress(item);
    paintCounts();
    const pct = prog.pct ?? 0;
    fillEl.style.width = `${pct}%`;
    wrapEl.setAttribute('aria-valuenow', String(pct));
    const next = nextUnwatched(item);
    nextLine.textContent = next ? `Up next: ${episodeCode(next)}${next.title ? ` — ${next.title}` : ''}` : (prog.known && prog.watched >= prog.known ? 'Every known episode watched.' : '');

    if (state.view === 'grid') { renderGrid(); return; }

    let eps = episodesByDisplaySeason(item, state.season);
    if (state.query) {
      const q = state.query.trim().toLowerCase();
      eps = eps.filter(e => `${e.title} ${e.overview} ${episodeCode(e)}`.toLowerCase().includes(q));
    }
    if (state.sort === 'unwatched') eps = [...eps].sort((a, b) => (a.watched - b.watched) || (a.number - b.number));
    if (state.sort === 'rated') eps = [...eps].sort((a, b) => ((typeof b.rating === 'number' ? b.rating : -1) - (typeof a.rating === 'number' ? a.rating : -1)) || (a.number - b.number));
    if (!eps.length) {
      listEl.innerHTML = `<p class="episodes-empty">${state.query ? 'No episodes match that search.' : item.tmdbId ? 'No episode data yet — it loads itself when you open the title (⋯ → Refresh metadata if stuck).' : 'No TMDB link for this title — episodes come from TMDB enrichment or MDBList sync.'}</p>`;
      return;
    }
    listEl.innerHTML = eps.map(ep => {
      const key = epKey(ep.season, ep.number);
      const isNext = next && +next.season === +ep.season && +next.number === +ep.number;
      const ratingVal = ep.rating === null || ep.rating === undefined ? '' : ep.rating;
      const conflicted = ep.rating === 'c';
      return `<article class="ep-row${ep.watched ? ' is-watched' : ''}${isNext ? ' is-next' : ''}" data-epkey="${escapeHTML(key)}">
        ${ep.still ? `<img class="ep-still" src="${escapeHTML(ep.still)}" alt="" loading="lazy">` : `<span class="ep-still ep-still-empty" aria-hidden="true">${escapeHTML(String(ep.number))}</span>`}
        <div class="ep-main">
          <div class="ep-title"><span class="ep-code">${episodeCode(ep)}</span> ${escapeHTML(ep.title || 'Untitled episode')}${ep.airDate ? `<span class="ep-air">${escapeHTML(ep.airDate)}</span>` : ''}${isNext ? '<span class="ep-nextbadge">up next</span>' : ''}</div>
          ${ep.overview ? `<p class="ep-overview">${escapeHTML(ep.overview.slice(0, 220))}</p>` : ''}
          <details class="ep-notewrap"${ep.note ? ' open' : ''}>
            <summary>${ep.note ? 'Your note' : 'Add a note'}</summary>
            <textarea class="ep-note" data-ep-note rows="2" placeholder="What landed, what dragged…" aria-label="Note for ${episodeCode(ep)}">${escapeHTML(ep.note || '')}</textarea>
          </details>
        </div>
        <div class="ep-actions">
          <button type="button" class="ep-watch" data-ep-watch aria-pressed="${ep.watched ? 'true' : 'false'}">${ep.watched ? 'Watched' : 'Mark watched'}</button>
          <label class="ep-rate">Score
            <input class="ep-rating${conflicted ? ' conflicted' : ''}" data-ep-rating inputmode="decimal" autocomplete="off"
                   value="${escapeHTML(String(ratingVal))}" aria-label="Score for ${episodeCode(ep)} (0–10, c, or blank)" placeholder="—" />
          </label>
        </div>
      </article>`;
    }).join('');
  }

  band.querySelectorAll('[data-ep-view]').forEach(tab => tab.addEventListener('click', () => {
    state.view = tab.dataset.epView;
    band.querySelectorAll('[data-ep-view]').forEach(t => t.setAttribute('aria-selected', String(t === tab)));
    renderList();
  }));
  seasonSel.addEventListener('change', () => { state.season = +seasonSel.value; renderList(); });
  searchEl?.addEventListener('input', () => { state.query = searchEl.value; renderList(); });
  sortSel?.addEventListener('change', () => { state.sort = sortSel.value; renderList(); });

  listEl.addEventListener('click', (e) => {
    const closeBtn = e.target.closest('[data-ep-close]');
    if (closeBtn) { state.selectedKey = null; renderList(); return; }
    const gotoBtn = e.target.closest('[data-ep-goto]');
    if (gotoBtn) {
      // Grid cell -> enlarged panel under the grid (stays in grid view).
      state.selectedKey = gotoBtn.dataset.epGoto;
      renderList();
      band.querySelector('.ep-grid-detail')?.scrollIntoView({ block: 'nearest' });
      return;
    }
    const btn = e.target.closest('[data-ep-watch]');
    if (!btn) return;
    const row = btn.closest('[data-epkey]');
    const [season, number] = row.dataset.epkey.split(':').map(Number);
    const ep = episodeList(item).find(x => +x.season === season && +x.number === number);
    setEpisodeWatched(item, season, number, !(ep?.watched));
    save();
    renderList();
    band.querySelector(`[data-epkey="${CSS.escape(epKey(season, number))}"] [data-ep-watch]`)?.focus();
  });
  listEl.addEventListener('input', (e) => {
    const row = e.target.closest('[data-epkey]');
    if (!row) return;
    const [season, number] = row.dataset.epkey.split(':').map(Number);
    if (e.target.matches('[data-ep-rating]')) {
      const ep = setEpisodeRating(item, season, number, e.target.value);
      e.target.classList.toggle('conflicted', ep.rating === 'c');
      paintCounts();
      refreshGridCell(ep);
      saveSoonEp();
    } else if (e.target.matches('[data-ep-note]')) {
      setEpisodeNote(item, season, number, e.target.value);
      saveSoonEp();
    }
  });
  listEl.addEventListener('change', (e) => {
    if (!e.target.matches('[data-ep-rating]')) return;
    const row = e.target.closest('[data-epkey]');
    const [season, number] = row.dataset.epkey.split(':').map(Number);
    const ep = setEpisodeRating(item, season, number, e.target.value);
    e.target.value = ep.rating === null ? '' : ep.rating;
    save();
  });
  let saveTimer = null;
  function saveSoonEp() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => save(), 600);
  }

  band.querySelector('#epMarkSeasonBtn')?.addEventListener('click', () => {
    if (item.seasonSplit === 'tvdb') {
      // Display seasons map onto many TMDB keys — only mark episodes we know.
      for (const ep of episodesByDisplaySeason(item, state.season)) {
        if (!ep.watched) setEpisodeWatched(item, ep.season, ep.number, true);
      }
    } else {
      const eps = episodeList(item, state.season);
      const total = Math.max(eps.length, ...eps.map(x => +x.number), 0);
      for (let n = 1; n <= total; n++) if (!eps.find(x => +x.number === n)?.watched) setEpisodeWatched(item, state.season, n, true);
    }
    save();
    renderList();
  });
  renderList();

  // Everything loads as soon as it can: pull the full episode guide once,
  // cache it on the item, then it's instant forever after.
  if (item.tmdbId && !episodeList(item).some(e => e.title)) {
    nextLine.textContent = 'Loading episodes from TMDB…';
    fetchAllSeasonEpisodes(item, s)
      .then((n) => { if (n) { save(); renderList(); } })
      .catch((err) => { nextLine.textContent = `Couldn’t load episodes (${err.message}).`; });
  }
  return { renderList };
}

function bindDetail(drawer, item, s, onChange) {
  const changed = onChange || (() => {});
  const save = () => { saveSoon(); changed(); };
  const repaintOverall = () => {
    const ov = itemOverall(item, s.metrics, pillarShares(s));
    const p = pillarBreakdown(item, s.metrics);
    const numEl = drawer.querySelector('#ovNum');
    numEl.textContent = ov === null ? (item.foggy || item.forgot ? 'memory lane' : 'unscored') : ov.toFixed(1);
    numEl.classList.toggle('empty', ov === null);
    drawer.querySelector('#pillLove').textContent = p.love ?? '—';
    drawer.querySelector('#pillCraft').textContent = p.craft ?? '—';
    drawer.querySelector('#pillMean').textContent = p.meaning ?? '—';
  };

  drawer.querySelector('.detail-close').addEventListener('click', () => closeDetail());

  // Arrow travel: left/right between titles (current view order), up/down hops metric boxes.
  if (drawer._travel) drawer.removeEventListener('keydown', drawer._travel);
  drawer._travel = (e) => {
    if (e.altKey) return; // Alt+arrows belong to frames reorder etc.
    const t = e.target;
    if (t?.classList?.contains('metric-input')) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const inputs = [...drawer.querySelectorAll('.metric-input')];
        const i = inputs.indexOf(t);
        const n = inputs[i + (e.key === 'ArrowDown' ? 1 : -1)];
        if (n) { n.focus(); n.select?.(); }
      }
      return;
    }
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const order = travelOrder?.length ? travelOrder : s.library.map(x => x.id);
    const idx = order.indexOf(item.id);
    const nxt = order[idx + (e.key === 'ArrowRight' ? 1 : -1)];
    if (!nxt) return;
    e.preventDefault();
    openDetail(nxt, onChange, order);
  };
  drawer.addEventListener('keydown', drawer._travel);
  const travelTo = (dir) => {
    const order = travelOrder?.length ? travelOrder : s.library.map(x => x.id);
    const idx = order.indexOf(item.id);
    const nxt = order[idx + dir];
    if (nxt) openDetail(nxt, onChange, order);
  };
  drawer.querySelector('#detailPrev')?.addEventListener('click', () => travelTo(-1));
  drawer.querySelector('#detailNext')?.addEventListener('click', () => travelTo(1));
  if (drawer._trap) drawer.removeEventListener('keydown', drawer._trap);
  drawer._trap = (e) => {
    if (e.key !== 'Tab') return;
    const f = [...drawer.querySelectorAll('button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])')]
      .filter(el => el.offsetParent !== null || el === document.activeElement);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };
  drawer.addEventListener('keydown', drawer._trap);

  const band = drawer.querySelector('#framesBand');
  if (band) initFrames(band, item, { onChanged: changed }).catch(e => {
    console.warn('frames failed to load', e);
    band.querySelector('#framesBody').innerHTML = '<p class="frames-empty">Frames unavailable — is the server running?</p>';
  });

  // Episodes (series only) — its own band, separate from the show's scores.
  let epView = null;
  const epBand = drawer.querySelector('#episodesBand');
  if (epBand) epView = bindEpisodes(epBand, item, s, save);
  const gotoEpisodeBands = () => {
    closeDetail();
    location.hash = '#/settings';
    setTimeout(() => document.querySelector('#episodeBandsPanel')?.scrollIntoView({ block: 'start' }), 350);
  };
  epBand?.addEventListener('click', (e) => {
    if (!e.target.closest('[data-ep-customize]')) return;
    gotoEpisodeBands();
  });
  drawer.querySelector('#bandSettingsBtn')?.addEventListener('click', gotoEpisodeBands);

  const paintChips = () => {
    const el = drawer.querySelector('#platformChips');
    if (el) el.innerHTML = platformChipsHTML(item);
  };
  const enrichNote = drawer.querySelector('#enrichNote');
  // ⋯ overflow menu (title actions live far from the scoring surface).
  const menuBtn = drawer.querySelector('#detailMenuBtn');
  const menu = drawer.querySelector('#detailMenu');
  menuBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!menu) return;
    menu.hidden = !menu.hidden;
    menuBtn.setAttribute('aria-expanded', String(!menu.hidden));
  });
  if (drawer._menuOutside) drawer.removeEventListener('click', drawer._menuOutside);
  drawer._menuOutside = (e) => {
    if (menu && !menu.hidden && !e.target.closest('.detail-menuwrap')) {
      menu.hidden = true;
      menuBtn?.setAttribute('aria-expanded', 'false');
    }
  };
  drawer.addEventListener('click', drawer._menuOutside);
  drawer.querySelector('#refreshMetaBtn')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    if (!item.tmdbId) { if (enrichNote) enrichNote.textContent = 'no TMDB link on this title'; return; }
    btn.disabled = true;
    if (enrichNote) enrichNote.textContent = 'refreshing from TMDB…';
    try {
      const r = await fetchTmdbById(item.tmdbId, item.type === 'movie' ? 'movie' : 'tv', s);
      applyTmdbRecord(item, r);
      if (item.type === 'tv') {
        await fetchAllSeasonEpisodes(item, s);
        try { await fetchAndApplyTvdbSplit(item, s); } catch { /* TVDB split re-apply is a bonus grouping */ }
      }
      save();
      paintChips();
      epView?.renderList();
      if (enrichNote) enrichNote.textContent = 'metadata refreshed · cached on this title';
    } catch (err) {
      if (enrichNote) enrichNote.textContent = `refresh failed (${err.message})`;
    } finally { btn.disabled = false; }
  });
  drawer.querySelector('#aioEnrichBtn')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    if (enrichNote) enrichNote.textContent = 'asking AIOMetadata…';
    try {
      const meta = await fetchAioMeta(s.integrations?.aiometadata?.baseUrl, item);
      if (!meta) { if (enrichNote) enrichNote.textContent = 'AIOMetadata returned nothing — check Settings → Integrations: the base must be your configured instance (…/stremio/<uuid>), a bare public root serves no meta'; return; }
      const changedMeta = applyAioMeta(item, meta);
      if (changedMeta) { save(); paintChips(); epView?.renderList(); }
      if (enrichNote) enrichNote.textContent = changedMeta ? 'filled gaps from AIOMetadata' : 'AIOMetadata had nothing new — your data wins';
    } catch (err) {
      if (enrichNote) enrichNote.textContent = `AIOMetadata failed (${err.message})`;
    } finally { btn.disabled = false; }
  });
  // AniList is fully detached (not your rating) — fetched automatically for
  // anime, shown only as a contrasted platform chip.
  if (isAnimeLike(item) && !item.anilist) {
    fetchAniListForTitle(item.title)
      .then(a => { if (a && applyAniList(item, a)) { saveSoon(); paintChips(); } })
      .catch(() => { /* bonus only */ });
  }

  drawer.querySelectorAll('.metric-input').forEach(input => {
    // Live repaint per keystroke — the Overall never waits for blur.
    input.addEventListener('input', () => {
      const kind = applyScoreInput(item, input.dataset.metric, input.value);
      input.classList.toggle('conflicted', kind === 'conflicted');
      repaintOverall();
      saveSoon();
    });
    input.addEventListener('change', () => {
      // commit: repaint the cell with whatever was actually stored
      const v = item.scores?.[input.dataset.metric];
      input.value = v === undefined || v === null ? '' : v;
      input.classList.toggle('conflicted', typeof v === 'string' && /^c$/i.test(v));
      repaintOverall();
      save();
    });
    input.addEventListener('keydown', e => { if (e.key === 'Enter') input.blur(); });
  });

  const bindField = (id, fn) => { const el = drawer.querySelector(id); el.addEventListener('input', () => { fn(el); save(); }); };
  bindField('#fProgress', el => { item.progress = el.value.trim(); });
  bindField('#fStarted', el => { item.watchStarted = el.value.trim(); });
  bindField('#fFinished', el => { item.watchFinished = el.value.trim(); });
  bindField('#fMemory', el => {
    const v = parseFloat(el.value);
    item.memoryEnjoyment = Number.isFinite(v) ? Math.round(Math.max(0, Math.min(10, v)) * 10) / 10 : null;
  });
  bindField('#fNote', el => { item.note = el.value; });
  bindField('#fReview', el => { item.review = el.value; });

  drawer.querySelector('#fStatus').addEventListener('change', e => {
    item.status = e.target.value;
    if (item.status === 'completed' && !item.watchFinished) {
      item.watchFinished = new Date().toISOString().slice(0, 10);
      drawer.querySelector('#fFinished').value = item.watchFinished;
    }
    save();
  });
  drawer.querySelector('#fEra').addEventListener('change', e => { item.era = e.target.value; save(); });
  drawer.querySelector('#fCategory').addEventListener('change', e => { item.category = e.target.value; save(); });

  // tags — toggle chips (delegate, survives repaints)
  const chips = drawer.querySelector('#tagChips');
  const repaintChips = () => { chips.innerHTML = tagChipsHTML(item, s, newTagInput?.value || ''); };
  chips.addEventListener('click', e => {
    const b = e.target.closest('[data-tag]');
    if (!b) return;
    const id = b.dataset.tag;
    if (!Array.isArray(item.vtags)) item.vtags = [];
    const i = item.vtags.indexOf(id);
    if (i >= 0) item.vtags.splice(i, 1); else item.vtags.push(id);
    b.setAttribute('aria-pressed', String(i < 0));
    save();
  });
  const newTagInput = drawer.querySelector('#tagNew');
  const addTag = () => {
    const label = newTagInput.value.trim();
    if (!label) return;
    if (s.vtags.some(t => (t.label || '').toLowerCase() === label.toLowerCase())) {
      // already exists — just apply it to this title
      const existing = s.vtags.find(t => (t.label || '').toLowerCase() === label.toLowerCase());
      if (!(item.vtags || []).includes(existing.id)) item.vtags = [...(item.vtags || []), existing.id];
      newTagInput.value = '';
      repaintChips();
      save();
      return;
    }
    const color = MUTED_PALETTE[(s.vtags.length + 3) % MUTED_PALETTE.length];
    s.vtags.push({ id: uid(), label, color });
    item.vtags = [...(item.vtags || []), s.vtags[s.vtags.length - 1].id];
    newTagInput.value = '';
    repaintChips();
    save();
  };
  drawer.querySelector('#tagAddBtn').addEventListener('click', addTag);

  newTagInput.addEventListener('keydown', e => { if (e.key === 'Enter') addTag(); });
  newTagInput.addEventListener('input', () => repaintChips());

  const bindFlag = (id, fn) => {
    const el = drawer.querySelector(id);
    el.addEventListener('click', () => {
      const on = el.getAttribute('aria-pressed') !== 'true';
      el.setAttribute('aria-pressed', String(on));
      fn(on);
      repaintOverall();
      save();
    });
  };
  bindFlag('#flagWatchNext', on => { item.watchNext = on; });
  bindFlag('#flagFoggy', on => {
    item.foggy = on;
    if (on) { item.forgot = false; drawer.querySelector('#flagForgot').setAttribute('aria-pressed', 'false'); }
    const mem = drawer.querySelector('#fMemory');
    if (mem) mem.disabled = !(item.foggy || item.forgot);
  });
  bindFlag('#flagForgot', on => {
    item.forgot = on;
    if (on) { item.foggy = false; drawer.querySelector('#flagFoggy').setAttribute('aria-pressed', 'false'); }
    const mem = drawer.querySelector('#fMemory');
    if (mem) mem.disabled = !(item.foggy || item.forgot);
  });

  bindFlag('#flagClean', on => { item.hideInClean = on; });

  const removeBtn = drawer.querySelector('#removeTitle');
  removeBtn.addEventListener('click', () => {
    if (removeBtn.dataset.armed === '1') {
      const idx = s.library.findIndex(x => x.id === item.id);
      if (idx >= 0) s.library.splice(idx, 1);
      saveSoon();
      closeDetail();
      changed();
      return;
    }
    removeBtn.dataset.armed = '1';
    removeBtn.textContent = 'click again to remove';
    setTimeout(() => { removeBtn.dataset.armed = ''; removeBtn.textContent = 'remove from library'; }, 2600);
  });
}
