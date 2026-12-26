// detail.js — the modal. Three columns: the poster, your scores, your words. Autosaves.
import { getState, saveSoon } from './store.js';
import {
  itemOverall, pillarBreakdown, applyScoreInput, pillarShares, effectiveOverall, effectiveShares, focusCap, givenOverall, formatGiven, parseRatingNumber, PILLAR_PRESETS, effWeight, normalizeShares, sharePercents,
} from './scoring.js';
import { escapeHTML, STATUSES } from './util.js';
import { uid, defaultEpisodeBands } from './migrate.js';
import { tagUseCounts } from './tags.js';
import { initFrames, closeLightbox } from './frames.js';
import {
  episodeList, episodeProgress, nextUnwatched,
  setEpisodeWatched, setEpisodeRating, setEpisodeNote, setSeasonWatched, markWatchedThrough,
  episodeCode, averageEpisodeRating, epKey,
  displaySeasons, regularSeasons, episodesByDisplaySeason, episodeGrid, epDisplaySeason, bandForScore,
  defaultSeason, isPartiallyWatched, seasonSummaries, backfillCompletedWatched,
} from './episodes.js';
import { fetchAndApplyTvdbSplit } from './tvdb.js';
import { seasonRecap, recapText } from './recap.js';
import { suggestFocusMetrics, metricIdsFromNames } from './focus.js';
import { fetchOpenRouterText } from './openrouter.js';
import { fetchTmdbById, applyTmdbRecord, fetchAllSeasonEpisodes, incompleteSeasons, seasonsStale } from './tmdb.js';
import {
  externalLinks, fetchAniListForTitle, applyAniList, isAnimeLike,
  ensureMDBListRatings, applyMDBListRatings,
} from './integrations.js';

// Detached platform scores as logo chips, in row order: one primary chip
// (MDBList's aggregate when we have it, else TMDB's vote), then IMDb,
// AniList, MyAnimeList (when rated), the Rotten Tomatoes critics +
// Popcornmeter audience bundle, Letterboxd, and Metacritic. All values
// are stored 0–10; format() renders each platform's native scale back
// out (%, /100, /5). Icons are inline SVG (no runtime network), using the
// fetched official glyph paths (Simple Icons: MDBList/IMDb/AniList/
// MyAnimeList/Rotten Tomatoes). TMDB's logo IS a wordmark, so its cyan
// rectangle + lettering is drawn directly; popcorn is drawn, Letterboxd
// is its three tricolour dots, and the Metacritic M sits in its metascore
// colour (green/yellow/red).
const RT_TOMATO_ICON = `<svg class="platicon" viewBox="0 0 24 24" aria-hidden="true"><path fill="#fa320a" d="M5.866 0L4.335 1.262l2.082 1.8c-2.629-.989-4.842 1.4-5.012 2.338 1.384-.323 2.24-.422 3.344-.335-7.042 4.634-4.978 13.148-1.434 16.094 5.784 4.612 13.77 3.202 17.91-1.316C27.26 13.363 22.993.65 10.86 2.766c.107-1.17.633-1.503 1.243-1.602-.89-1.493-3.67-.734-4.556 1.374C7.52 2.602 5.866 0 5.866 0zM4.422 7.217H6.9c2.673 0 2.898.012 3.55.202 1.06.307 1.868.973 2.313 1.904.05.106.092.206.13.305l7.623.008.027 2.912-2.745-.024v7.549l-2.982-.016v-7.522l-2.127.016a2.92 2.92 0 0 1-1.056 1.134c-.287.176-.3.19-.254.264.127.2 2.125 3.642 2.125 3.659l-3.39.019-2.013-3.376c-.034-.047-.122-.068-.344-.084l-.297-.02.037 3.48-3.075-.038zm3.016 2.288l.024.338c.014.186.024.729.024 1.206v.867l.582-.025c.32-.013.695-.049.833-.078.694-.146 1.048-.478 1.087-1.018.027-.378-.063-.636-.303-.87-.318-.309-.761-.416-1.733-.418Z"/></svg>`;
const RT_POPCORN_ICON = `<svg class="platicon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="7" cy="6.5" r="3" fill="#f7d774"/><circle cx="12" cy="4.8" r="3.2" fill="#f7d774"/><circle cx="17" cy="6.5" r="3" fill="#f7d774"/><path fill="#e0342b" d="M5.5 9.5h13l-1.6 10.6a2 2 0 0 1-2 1.7H9.1a2 2 0 0 1-2-1.7L5.5 9.5Z"/><path fill="#fff" d="M9.6 9.5h1.6l.5 12.3H10L9.6 9.5Zm4 0h1.6l-.4 12.3h-1.7l.5-12.3Z"/></svg>`;
const PLATFORM_META = {
  mdblist: {
    label: 'MDBList',
    title: 'MDBList score — detached display data, never part of your Overall',
    icon: `<svg class="platicon" viewBox="0 0 24 24" aria-hidden="true"><path fill="#2e6be6" d="M1.928.029A2.47 2.47 0 0 0 .093 1.673c-.085.248-.09.629-.09 10.33s.005 10.08.09 10.33a2.51 2.51 0 0 0 1.512 1.558l.276.108h20.237l.277-.108a2.51 2.51 0 0 0 1.512-1.559c.085-.25.09-.63.09-10.33s-.005-10.08-.09-10.33A2.51 2.51 0 0 0 22.395.115l-.277-.109L12.117 0C6.615-.004 2.032.011 1.929.029m7.48 8.067 2.123 2.004v1.54c0 .897-.02 1.536-.043 1.527s-.92-.845-1.995-1.86c-1.071-1.01-1.962-1.84-1.977-1.84s-.024 1.91-.024 4.248v4.25H4.911V6.085h1.188l1.183.006zm9.729 3.93v5.94h-2.63l-.01-4.25-.013-4.25-1.907 1.795a367 367 0 0 1-1.98 1.864c-.076.056-.08-.047-.08-1.489v-1.555l2.127-1.995 2.122-1.995 1.187-.005h1.184z"/></svg>`,
  },
  tmdb: {
    label: 'TMDB',
    title: 'TMDB community score — not your rating, never part of your Overall',
    icon: `<svg class="platicon platicon-wide" viewBox="0 0 32 16" aria-hidden="true"><rect width="32" height="16" rx="3" fill="#01b4e4"/><text x="16" y="11.5" text-anchor="middle" font-family="Arial, sans-serif" font-size="7.5" font-weight="800" fill="#fff">TMDB</text></svg>`,
  },
  anilist: {
    label: 'AniList',
    title: 'AniList community score — not your rating, never part of your Overall',
    icon: `<svg class="platicon" viewBox="0 0 24 24" aria-hidden="true"><path fill="#02a9ff" d="M24 17.53v2.421c0 .71-.391 1.101-1.1 1.101h-5l-.057-.165L11.84 3.736c.106-.502.46-.788 1.053-.788h2.422c.71 0 1.1.391 1.1 1.1v12.38H22.9c.71 0 1.1.392 1.1 1.101zM11.034 2.947l6.337 18.104h-4.918l-1.052-3.131H6.019l-1.077 3.131H0L6.361 2.948h4.673zm-.66 10.96-1.69-5.014-1.541 5.015h3.23z"/></svg>`,
  },
  imdb: {
    label: 'IMDb',
    title: 'IMDb rating — detached display data, never part of your Overall',
    icon: `<svg class="platicon" viewBox="0 0 24 24" aria-hidden="true"><path fill="#f5c518" d="M22.3781 0H1.6218C.7411.0583.0587.7437.0018 1.5953l-.001 20.783c.0585.8761.7125 1.543 1.5559 1.6191A.337.337 0 0 0 1.6016 24h20.7971a.4579.4579 0 0 0 .0437-.002c.8727-.0768 1.5568-.8271 1.5568-1.7085V1.7098c0-.8914-.696-1.6416-1.584-1.7078A.3294.3294 0 0 0 22.3781 0zm0 .496a1.2144 1.2144 0 0 1 1.1252 1.2139v20.5797c0 .6377-.4875 1.1602-1.1045 1.2145H1.6016c-.5967-.0543-1.0645-.5297-1.1053-1.1258V1.6284C.5371 1.0185 1.0184.5364 1.6217.496h20.7564zM4.7954 8.2603v7.3636H2.8899V8.2603h1.9055zm6.5367 0v7.3636H9.6707v-4.9704l-.6711 4.9704H7.813l-.6986-4.8618-.0066 4.8618h-1.668V8.2603h2.468c.0748.4476.1492.9694.2307 1.5734l.2712 1.8713.4407-3.4447h2.4817zm2.9772 1.3289c.0742.0404.122.108.1417.2034.0279.0953.0345.3118.0345.6442v2.8548c0 .4881-.0345.7867-.0955.8954-.0609.1152-.2304.1695-.5018.1695V9.5211c.204 0 .3457.0205.4211.0681zm-.0211 6.0347c.4543 0 .8006-.0265 1.0245-.0742.2304-.0477.4204-.1357.5694-.2648.1556-.1218.2642-.298.3251-.5219.0611-.2238.1021-.6648.1021-1.3224v-2.5832c0-.6986-.0271-1.1668-.0742-1.4039-.041-.237-.1431-.4543-.3126-.6437-.1695-.1973-.4198-.3324-.7456-.421-.3191-.0808-.8542-.1285-1.7694-.1285h-1.4244v7.3636h2.3051zm5.14-1.7827c0 .3523-.0199.5762-.0544.6708-.033.0947-.1894.1424-.3046.1424-.1086 0-.19-.0477-.2238-.1351-.041-.0887-.0609-.2986-.0609-.6238v-1.9469c0-.3324.0199-.5423.0543-.6237.0338-.0808.1086-.122.2171-.122.1153 0 .2709.0412.3114.1425.041.0947.0609.2986.0609.6032v1.8926zm-2.4747-5.5809v7.3636h1.7157l.1152-.4675c.1556.1894.3251.3324.5152.4271.1828.0881.4608.1357.678.1357.3047 0 .5629-.0748.7802-.237.2165-.1562.3589-.3462.4198-.5628.0543-.2173.0887-.543.0887-.9841v-2.0675c0-.4409-.0139-.7324-.0344-.8681-.0199-.1357-.0742-.2781-.1695-.4204-.1021-.1425-.2437-.251-.4272-.3325-.1834-.0742-.3999-.1152-.6576-.1152-.2172 0-.4952.0477-.6846.1285-.1835.0887-.353.2238-.5086.4007V8.2603h-1.8309z"/></svg>`,
  },
  myanimelist: {
    label: 'MyAnimeList',
    title: 'MyAnimeList score — detached display data, never part of your Overall',
    icon: `<svg class="platicon" viewBox="0 0 24 24" aria-hidden="true"><path fill="#2e51a2" d="M14.921 6.479c-.82 0-3.683 0-4.947 3.156-.662 1.652-.986 4.812.876 7.886l1.934-1.41s-.767-1.095-1.083-3.191h2.897l.022 3.19h2.604V8.835h-2.581v2.043l-2.46-.023s.413-2.408 2.877-2.336h2.454l-.572-2.04ZM0 6.528v9.624h2.348v-5.84l2.031 2.664 2.047-2.652v5.828h2.336V6.528H6.437L4.368 9.474 2.31 6.528Zm18.447.022v9.583h5.022L24 14.09h-3.232V6.55Z"/></svg>`,
  },
  letterboxd: {
    label: 'Letterboxd',
    title: 'Letterboxd average (out of 5) — detached display data, never part of your Overall',
    format: (v) => (v / 2).toFixed(1),
    icon: `<svg class="platicon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="4.6" fill="#00e054"/><circle cx="12" cy="12" r="4.6" fill="#40bcf4"/><circle cx="19" cy="12" r="4.6" fill="#ff8000"/></svg>`,
  },
  metacritic: {
    label: 'Metacritic',
    title: 'Metascore (out of 100) — detached display data, never part of your Overall',
    format: (v) => String(Math.round(v * 10)),
    icon: (v) => {
      const c = v >= 7.5 ? '#66cc33' : v >= 5 ? '#ffcc33' : '#ff0000';
      return `<svg class="platicon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="${c}"/><text x="12" y="16.5" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" font-weight="800" fill="${c === '#ffcc33' ? '#141414' : '#fff'}">M</text></svg>`;
    },
  },
};
function platformChipsHTML(item) {
  const ext = item.externalRatings || {};
  const has = (k) => ext[k] !== null && ext[k] !== undefined && Number.isFinite(+ext[k]);
  const chip = (k) => {
    const m = PLATFORM_META[k];
    const icon = typeof m.icon === 'function' ? m.icon(+ext[k]) : m.icon;
    const val = m.format ? m.format(+ext[k]) : (+ext[k]).toFixed(1);
    return `<span class="platform-chip" title="${m.title}"><span class="sr">${m.label}</span>${icon}<b>${val}</b></span>`;
  };
  const out = [];
  const primary = has('mdblist') ? 'mdblist' : has('tmdb') ? 'tmdb' : null;
  if (primary) out.push(chip(primary));
  if (has('imdb')) out.push(chip('imdb'));
  if (has('anilist')) out.push(chip('anilist'));
  if (has('myanimelist')) out.push(chip('myanimelist'));
  if (has('tomatoes') || has('popcorn')) {
    const seg = (k, icon, sr) => has(k)
      ? `<span class="sr">${sr}</span>${icon}<b>${Math.round(+ext[k] * 10)}%</b>` : '';
    out.push(`<span class="platform-chip" title="Rotten Tomatoes critics / Popcornmeter audience — detached display data, never part of your Overall">${seg('tomatoes', RT_TOMATO_ICON, 'Rotten Tomatoes')}${has('tomatoes') && has('popcorn') ? '<span class="rt-sep" aria-hidden="true">·</span>' : ''}${seg('popcorn', RT_POPCORN_ICON, 'Popcornmeter')}</span>`);
  }
  if (has('letterboxd')) out.push(chip('letterboxd'));
  if (has('metacritic')) out.push(chip('metacritic'));
  return out.join('');
}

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
// Session-only memory for the episode season picker: the season you last
// browsed to per title. Only honoured while a show is partially watched —
// unwatched/fully-watched titles always land on the first season. Never
// persisted: the data file stays display-free of picker state.
const seasonByItem = new Map();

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
  if (drawer._closeTimer) { clearTimeout(drawer._closeTimer); drawer._closeTimer = null; }
  detailInvoker = document.activeElement;
  drawer.innerHTML = `<div class="detail-frame">${detailHTML(item, s)}</div>`;
  applyHeroTint(drawer, item.backdrop || item.image || '');
  drawer.hidden = false;
  scrim.hidden = false;
  document.body.classList.add('lock-scroll');
  // no rAF: deterministic in throttled/occluded tabs (rAF can stall there)
  void drawer.offsetWidth;
  delete drawer.dataset.quitAfter;
  delete drawer.dataset.stagedQuit;
  delete drawer.dataset.openRecap;
  try { if (sessionStorage.getItem('tierlist.openRecap') === itemId) { drawer.dataset.openRecap = '1'; sessionStorage.removeItem('tierlist.openRecap'); } } catch { /* private mode */ }
  drawer.classList.add('open');
  bindDetail(drawer, item, s, onChange);
  if (drawer.dataset.stagedQuit) { delete drawer.dataset.stagedQuit; } else drawer.querySelector('#detailMenuBtn')?.focus();
}

export function closeDetail() {
  closeLightbox(); // a stray lightbox must not outlive its modal
  const drawer = document.getElementById('detail');
  const scrim = document.getElementById('scrim');
  document.body.classList.remove('lock-scroll');
  drawer.classList.remove('open');
  if (detailInvoker && detailInvoker.isConnected && detailInvoker.focus) detailInvoker.focus();
  // Scrim hides with the frame at the end of its exit transition, not
  // instantly — otherwise the panel fades against the undimmed wall.
  if (drawer._closeTimer) clearTimeout(drawer._closeTimer);
  drawer._closeTimer = setTimeout(() => { drawer.hidden = true; scrim.hidden = true; }, 260);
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
  // sampled directly and fail silently if CORS blocks them. TMDB art is
  // re-sized to w185 first — a 28×16 average needs no more, and the tiny
  // thumbnail lands in a fraction of the full backdrop's download time.
  const srcUrl = /^https:\/\/image\.tmdb\.org\//i.test(bgUrl)
    ? `/api/proxy-image?u=${encodeURIComponent(bgUrl.replace(/(\/t\/p\/)(?:w\d+|original)(\/)/i, '$1w185$2'))}`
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

function capLinesFor(item, s) {
  const cap = focusCap(item, s.metrics);
  const base = itemOverall(item, s.metrics, effectiveShares(item, s));
  let capLine = '';
  if (cap !== null && base !== null && cap < base) {
    const knownIds = new Set(s.metrics.map(m => m.id));
  const vals = (item.focusMetrics || []).filter(id => knownIds.has(id))
      .map(id => {
        const raw = item.scores?.[id];
        const v = (raw === null || raw === undefined || (typeof raw === 'string' && (!raw.trim() || /^c$/i.test(raw))) || !Number.isFinite(+raw)) ? null : +raw;
        return { name: s.metrics.find(m => m.id === id)?.name || '', v };
      })
      .filter(x => x.v !== null);
    const minV = vals.length ? Math.min(...vals.map(x => x.v)) : null;
    const names = vals.filter(x => x.v === minV).map(x => x.name).filter(Boolean);
    capLine = names.length ? `Capped at ${cap} — ${names.join(', ')} here` : `Capped at ${cap} — focus metric here`;
  }
  const presetLine = item.presetId && PILLAR_PRESETS[item.presetId] ? `Judged by ${PILLAR_PRESETS[item.presetId].label} for this title` : '';
  return { capLine, presetLine };
}

function detailHTML(item, s) {
  const heroBg = item.backdrop || item.image || '';
  const ov = effectiveOverall(item, s.metrics, s);
  const pillars = pillarBreakdown(item, s.metrics);
  const { capLine, presetLine } = capLinesFor(item, s);
  const metrics = s.metrics;
  const ejId = metrics.find(m => (m.name || '').toLowerCase() === 'enjoyment')?.id;
  const imId = metrics.find(m => (m.name || '').toLowerCase() === 'impact')?.id;
  const displayVal = v => (v === undefined || v === null ? '' : v);

  return `
    <div class="detail-topbtns">
      <div class="detail-menuwrap">
        <button class="iconbtn detail-menubtn" id="detailMenuBtn" aria-haspopup="menu" aria-expanded="false" aria-label="Title actions">
          <span class="menubtn-lines" aria-hidden="true"><span></span><span></span><span></span></span>
        </button>
        <div class="detail-menu" id="detailMenu" role="menu" aria-label="Title actions" hidden>
          ${s.apiKey ? '<button class="detail-menu-item" type="button" id="refreshMetaBtn" role="menuitem">Refresh metadata<span class="menu-sub">TMDB posters/episodes + TVDB season split</span></button>' : ''}
          <button class="detail-menu-item" type="button" id="bandSettingsBtn" role="menuitem">Episode grid bands…<span class="menu-sub">colours &amp; labels for the grid (Settings)</span></button>
          <p class="menu-note" id="enrichNote"></p>
        </div>
      </div>
    </div>
    <div class="detail-hero${heroBg ? ' has-backdrop' : ''}">
      <div class="detail-hero-bg" aria-hidden="true">${heroBg ? `<img src="${escapeHTML(heroBg)}" alt="">` : ''}<span class="detail-hero-scrim"></span></div>
    <div class="detail-head2">
      <div class="detail-postercol">
        ${item.image
          ? `<img class="detail-thumb" src="${escapeHTML(item.image)}" alt="Poster for ${escapeHTML(item.title)}">`
          : `<div class="detail-thumb card-fallback">${escapeHTML(item.title)}</div>`}
        <div class="platform-chips" id="platformChips">${platformChipsHTML(item)}</div>
      </div>
      <div class="detail-head-main">
        <div class="detail-titlewrap">
          ${item.logoUrl ? `<img class="detail-logo" src="${escapeHTML(item.logoUrl)}" alt="${escapeHTML(item.title)}" onerror="this.parentNode.querySelector('h2').classList.remove('logo-sr');this.remove()">` : ''}
          <h2${item.logoUrl ? ' class="logo-sr"' : ''}>${escapeHTML(item.title)}</h2>
        </div>
        <div class="detail-meta">
          ${escapeHTML(item.year || '—')} · ${item.type === 'tv' ? 'series' : 'film'}${item.tmdbStatus ? ` · ${escapeHTML(item.tmdbStatus)}` : ''}<br/>
          ${(item.genres || []).slice(0, 4).map(escapeHTML).join(' · ') || '&nbsp;'}
        </div>
        ${item.overview ? `<div class="detail-overviewwrap"><button type="button" class="detail-overviewbtn" id="detailOverviewBtn" aria-expanded="false" aria-controls="detailOverview">More</button><p class="detail-overview" id="detailOverview">${escapeHTML(item.overview)}</p></div>` : ''}
        <div class="detail-runtime">${[
          item.runtimeMinutes ? `${item.runtimeMinutes} min` : '',
          regularSeasons(item).length ? `${regularSeasons(item).length} season${regularSeasons(item).length === 1 ? '' : 's'} · ${regularSeasons(item).reduce((a, x) => a + (+x.episodeCount || 0), 0)} episodes` : '',
        ].filter(Boolean).join(' · ')}${item.nextEpisode ? `<span id="hdNext"${item.status === 'dropped' ? ' hidden' : ''}>${item.runtimeMinutes || regularSeasons(item).length ? ' · ' : ''}Next ${episodeCode(item.nextEpisode)}${item.nextEpisode.airDate ? ` · ${escapeHTML(item.nextEpisode.airDate)}` : ''}</span>` : ''}</div>
        <div class="detail-links">${externalLinks(item).map(l => `<a class="detail-link" href="${escapeHTML(l.href)}" target="_blank" rel="noopener">${escapeHTML(l.label)} ↗</a>`).join('')}</div>
        ${item.status === 'dropped' && item.dropReason ? `<div class="quit-receipt">${escapeHTML(item.dropReason)}</div>` : ''}
      </div>
      <div class="detail-head-score">
        <div class="ov-label">Your system</div>
        <div class="overall-num ${ov === null ? 'empty' : ''}" id="ovNum">${ov === null ? (item.foggy || item.forgot ? 'memory lane' : 'unscored') : ov.toFixed(1)}</div>
        <div class="overall-meter" aria-hidden="true"><span class="overall-meter-fill" id="ovMeterFill" style="width:${ov === null ? 0 : ov * 10}%"></span></div>
        <div class="pillars">
          <div class="pillar"><b id="pillLove">${pillars.love ?? '—'}</b>love</div>
          <div class="pillar"><b id="pillCraft">${pillars.craft ?? '—'}</b>craft</div>
          <div class="pillar"><b id="pillMean">${pillars.meaning ?? '—'}</b>meaning</div>
        </div>
        <div class="focus-capline" id="capLine">${escapeHTML(capLine)}</div>
        <div class="focus-capline" id="presetLine">${escapeHTML(presetLine)}</div>
        ${item.foggy || item.forgot
          ? '<div class="given-row"><span class="given-label">Given</span><span class="you-meta">— memory lane</span></div>'
          : `<div class="given-row"><label class="given-label" for="givenInput">Given</label><input id="givenInput" class="given-input" type="text" inputmode="decimal" autocomplete="off" value="${givenOverall(item) === null ? '' : givenOverall(item)}" placeholder="your gut 0–10" aria-label="Your given overall score, out of 10"></div>`}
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
        <p class="overall-cap" style="margin-top:12px;max-width:none">Blanks never count, <strong>c</strong> = conflicted. Weights live in Settings → Metrics &amp; weights. <strong>Your system score</strong> (above) is computed; <strong>Given</strong> is your own gut overall — they’re allowed to disagree.</p>
        <h3 style="margin-top:20px">Focus &amp; preset</h3>
        <p class="you-meta export-note">Focus metrics define this title: your system score is capped at the lowest focus score + 2, so a defining metric at 4 can’t hide behind perfect everything-else scores. The preset picks this title’s pillar shares instead of the global one.</p>
        <div class="field-row">
          <div class="field">
            <label for="fPreset">Preset for this title</label>
            <select id="fPreset">
              <option value="" ${!item.presetId ? 'selected' : ''}>Use global (${escapeHTML(PILLAR_PRESETS[s.pillarPreset]?.label || 'Balanced')})</option>
              ${['balanced', 'heart', 'critics', 'meaning'].map(id => `<option value="${id}" ${item.presetId === id ? 'selected' : ''}>${escapeHTML(PILLAR_PRESETS[id].label)}</option>`).join('')}
              <option value="custom" ${item.presetId === 'custom' ? 'selected' : ''}>Custom (your Settings sliders)</option>
            </select>
          </div>
        </div>
        <div class="pizza-row">
          ${pizzaHTML(sharePercents(item, s), item.pillarShares ? 'Tuned' : (PILLAR_PRESETS[item.presetId || s.pillarPreset]?.label || 'Balanced'))}
          <div class="pizza-controls">
            ${[['love', 'Love'], ['craft', 'Craft'], ['meaning', 'Meaning']].map(([k, label]) => `<label class="pizza-slider"><span>${label} <strong data-pizza-val="${k}">${sharePercents(item, s)[k]}%</strong></span><input type="range" min="0" max="100" step="1" data-pizza="${k}" value="${sharePercents(item, s)[k]}" aria-label="${label} share for this title (tune what it attempts, then rate)"></label>`).join('')}
            <button type="button" class="btn-link" id="pizzaReset" ${item.pillarShares ? '' : 'hidden'}>Reset to preset</button>
          </div>
        </div>
        <p class="you-meta export-note">What this title attempts — tune the pizza, then rate${item.pillarShares ? ' (sliders override the preset for this title only)' : ''}. Untuned, it defaults to the preset.</p>
        <div class="focus-chips" role="group" aria-label="Focus metrics for this title">
          ${metrics.map(m => `<button type="button" class="focus-chip" data-focus="${escapeHTML(m.id)}" aria-pressed="${(item.focusMetrics || []).includes(m.id)}">${escapeHTML(m.name)}</button>`).join('')}
        </div>
        <div class="panel-actions" style="margin-top:8px">
          <button class="btn btn-soft btn-sm" type="button" id="focusSuggestLocal">Suggest from genres</button>
          ${s.integrations?.openrouter?.apiKey ? '<button class="btn btn-soft btn-sm" type="button" id="focusSuggestAi">Suggest with AI</button>' : ''}
        </div>
        <p class="you-meta export-note" id="focusNote"></p>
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
        ${item.type !== 'tv' ? `<div class="field-row quit-row">
          <div class="field">
            <label>Quit this title</label>
            <button type="button" class="btn btn-soft btn-sm" id="quitToggle">Quit &amp; record why…</button>
          </div>
        </div>` : ''}
        <div class="quit-form" id="quitForm" hidden>
          <input id="quitReason" type="text" maxlength="240" placeholder="Dropped after S01E03 — pacing broke it" autocomplete="off" aria-label="Why are you quitting this title?" />
          <button type="button" class="btn btn-soft btn-sm" id="quitSave">Record quit</button>
        </div>
        <p class="you-meta export-note" id="quitNote"></p>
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
            <button class="btn-link" type="button" id="finishTodayBtn">Finished today</button>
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
        <p class="you-meta export-note">Your own labels for this title (different from Focus chips above) — click to toggle. The number counts titles using that tag. Type below to create a new one.</p>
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
          <div class="ep-seasonwrap" id="epSeasonWrap">
            <span class="hidden-count">Season</span>
            <button type="button" class="ep-seasonbtn" id="epSeasonBtn" aria-haspopup="listbox" aria-expanded="false" aria-label="Season">
              <span id="epSeasonBtnText">Season 1</span>
              <svg class="icon ep-seasonchev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
            </button>
            <div class="ep-seasonmenu" id="epSeasonMenu" role="listbox" aria-label="Season" hidden></div>
          </div>
          <input id="epSearch" type="search" placeholder="Search episodes…" aria-label="Search episodes" autocomplete="off" />
          <label class="hidden-count" for="epSortSelect">Sort</label>
          <select id="epSortSelect" class="select" aria-label="Sort episodes">
            <option value="order">Episode order</option>
            <option value="unwatched">Unwatched first</option>
            <option value="rated">Highest rated</option>
          </select>
          <button class="btn btn-soft btn-sm" type="button" id="epMarkSeasonBtn">Mark season watched</button>
          <button class="btn btn-soft btn-sm" type="button" id="epUnmarkSeasonBtn">Mark season unwatched</button>
        </div>
      </div>
      <div class="ep-progress" role="progressbar" aria-label="Episode progress" id="epProgressWrap"><span class="ep-progress-fill" id="epProgressFill"></span></div>
      <p class="ep-nextline" id="epNextLine"></p>
      <div id="epRecap"></div>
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

// Pillar-share "pizza": three donut segments (pathLength=100) showing what
// this title attempts. Sliders in Focus & preset tune it per title; without
// tuning it just mirrors the preset (item.pillarShares null).
function pizzaHTML(p, centreLabel) {
  const seg = (k, off, color) => `<circle class="pizza-seg" data-seg="${k}" cx="21" cy="21" r="15.9155" fill="none" stroke="${color}" stroke-width="5.5" pathLength="100" stroke-dasharray="${p[k]} ${100 - p[k]}" stroke-dashoffset="${off}"/>`;
  return `<svg class="pizza-svg" viewBox="0 0 42 42" role="img" aria-label="What this title attempts: love ${p.love}%, craft ${p.craft}%, meaning ${p.meaning}%">${seg('love', 25, 'var(--accent)')}${seg('craft', 25 - p.love, '#93887a')}${seg('meaning', 25 - p.love - p.craft, '#bfa27f')}<text x="21" y="23.5" text-anchor="middle" class="pizza-centre">${escapeHTML(centreLabel)}</text></svg>`;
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
  const seasonWrap = band.querySelector('#epSeasonWrap');
  const seasonBtn = band.querySelector('#epSeasonBtn');
  const seasonBtnText = band.querySelector('#epSeasonBtnText');
  const seasonMenu = band.querySelector('#epSeasonMenu');
  const searchEl = band.querySelector('#epSearch');
  const sortSel = band.querySelector('#epSortSelect');
  const countEl = band.querySelector('#episodesCount');
  const fillEl = band.querySelector('#epProgressFill');
  const wrapEl = band.querySelector('#epProgressWrap');
  const nextLine = band.querySelector('#epNextLine');
  const seasonLabel = (n) => (n === 0 ? 'Specials' : `Season ${n}`);
  // Landing: first season when unwatched/fully watched, the frontier
  // ("current") season while partially watched — unless you already
  // browsed elsewhere this session, which wins for partially watched.
  const landing = defaultSeason(item);
  const remembered = seasonByItem.get(item.id);
  const state = {
    season: isPartiallyWatched(item) && remembered !== undefined
      && displaySeasons(item).some(x => x.number === remembered) ? remembered : landing,
    query: '', sort: 'order', view: 'list', selectedKey: null,
  };
  // Marginalia landing ref (consumed here, re-applied after async renders
  // so a late TMDB fetch/backfill can't clobber the flash or scroll).
  let landingRef = null;
  try {
    const rawFocus = sessionStorage.getItem('tierlist.focusEpisode');
    if (rawFocus) {
      sessionStorage.removeItem('tierlist.focusEpisode');
      const f = JSON.parse(rawFocus);
      if (f.id === item.id && f.ep) {
        const [sn, nn] = String(f.ep).split(':').map(Number);
        const ep = episodeList(item).find(e => +e.season === sn && +e.number === nn);
        if (ep) { landingRef = { season: sn, number: nn }; state.season = epDisplaySeason(ep); }
      }
    }
  } catch { /* private mode / stale handoff */ }
  function applyLanding() {
    if (!landingRef) return;
    const row = listEl.querySelector(`[data-epkey="${CSS.escape(`${landingRef.season}:${landingRef.number}`)}"]`);
    const det = row?.querySelector('details.ep-notewrap');
    if (det) det.open = true;
    if (row) { row.classList.add('ep-flash'); row.scrollIntoView({ block: 'center' }); }
  }

  // Season picker: a styled menu in place of the native <select>, whose
  // popup belongs to the browser (Chromium blue highlight and all).
  function setSeasonMenuOpen(open) {
    seasonMenu.hidden = !open;
    seasonBtn.setAttribute('aria-expanded', String(open));
    seasonWrap.classList.toggle('is-open', open);
    if (open) {
      // Flip above the button when the panel would spill past the frame's
      // bottom edge (the frame scrolls, so a downward panel just clips).
      const frame = seasonWrap.closest('.detail-frame');
      if (frame) {
        const r = seasonBtn.getBoundingClientRect();
        const fr = frame.getBoundingClientRect();
        const mh = Math.min(seasonMenu.scrollHeight || 0, 300);
        seasonMenu.classList.toggle('is-up', r.bottom + 6 + mh > fr.bottom - 8);
      }
      const sel = seasonMenu.querySelector('[aria-selected="true"]') || seasonMenu.querySelector('.ep-seasonopt');
      sel?.focus();
    }
  }
  function paintSeasonMenu(seasonOpts) {
    const sums = new Map(seasonSummaries(item).map(x => [x.season, x]));
    const partial = isPartiallyWatched(item);
    seasonBtnText.textContent = seasonLabel(state.season);
    seasonMenu.innerHTML = seasonOpts.map(n => {
      const sum = sums.get(n);
      const total = sum ? (sum.total || sum.known || 0) : 0;
      const meta = total ? `${sum.watched}/${total}` : '';
      const cur = partial && n === landing ? '<span class="ep-seasonmenu-cur">current</span>' : '';
      const sel = n === state.season;
      const aria = total ? `${seasonLabel(n)}, ${sum.watched} of ${total} watched` : seasonLabel(n);
      return `<button type="button" role="option" aria-selected="${sel}" aria-label="${escapeHTML(aria)}" class="ep-seasonopt${sel ? ' is-selected' : ''}" data-season="${n}">
        <span class="ep-seasonopt-check" aria-hidden="true">${sel ? '✓' : ''}</span>
        <span class="ep-seasonopt-name">${escapeHTML(seasonLabel(n))}</span>${cur}
        ${meta ? `<span class="ep-seasonmenu-meta">${escapeHTML(meta)}</span>` : ''}
      </button>`;
    }).join('');
  }
  function pickSeason(n) {
    setSeasonMenuOpen(false);
    state.season = n;
    seasonByItem.set(item.id, n);
    renderList();
    seasonBtn.focus();
  }

  // Live UI refresh while typing an episode score: header counts plus the
  // grid cell + season AVG repaint immediately, without a full re-render
  // (which would steal focus from the input being typed in).
  function paintCounts() {
    const prog = episodeProgress(item);
    const avg = averageEpisodeRating(item);
    countEl.textContent = prog.known ? `${prog.watched}/${prog.known} watched · ${prog.rated} rated${avg !== null ? ` · avg ${avg.toFixed(1)}` : ''}` : '';
    const recapEl = band.querySelector('#epRecap');
    if (recapEl) {
      const recap = seasonRecap(item);
      const text = recap ? recapText(recap) : '';
      const sig = `${item.id}|${text}`;
      if (recapEl._sig !== sig) {
        let wantOpen = recapEl.querySelector('details')?.open;
        try { const dr = band.closest('#detail'); if (dr?.dataset.openRecap === '1') wantOpen = true; } catch { /* private mode */ }
        recapEl.innerHTML = recap ? `<details class="ep-recap"><summary>Catch-up recap</summary><pre>${escapeHTML(text)}</pre></details>` : '';
        const det = recapEl.querySelector('details');
        if (det && wantOpen) { det.open = true; try { const dr2 = band.closest('#detail'); if (dr2) delete dr2.dataset.openRecap; } catch { /* private mode */ } }
        recapEl._sig = sig;
      }
    }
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
      listEl.innerHTML = `<p class="episodes-empty">No episode data yet — ${s.apiKey ? 'it loads itself when you open the title (⋯ → Refresh metadata if stuck).' : 'add a TMDB key in Settings and episode guides load themselves.'}</p>`;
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
        ${ep.watched ? '' : '<button type="button" class="btn-link" data-ep-till>Watched till here</button>'}
        ${ep.watched ? '<button type="button" class="btn-link ep-quit" data-ep-quit>Quit here</button>' : ''}
        <label class="ep-rate">Score
          <input class="ep-rating${ep.rating === 'c' ? ' conflicted' : ''}" data-ep-rating inputmode="decimal" autocomplete="off"
                 value="${escapeHTML(String(ratingVal))}" aria-label="Score for ${episodeCode(ep)} (0–10, c, or blank)" placeholder="—" />
        </label>
        <button type="button" class="btn-link" data-ep-close>close</button>
      </div>
    </article>`;
  }

  function renderList() {
    // Capture an open inline quit form across the rebuild (typed reason survives).
    const quitFormNode = listEl.querySelector('.ep-quitform');
    const quitCapture = quitFormNode ? {
      form: quitFormNode,
      hadFocus: quitFormNode.contains(document.activeElement),
      key: quitFormNode.closest('[data-epkey]')?.dataset.epkey || '',
      reason: quitFormNode.querySelector('.ep-quit-reason')?.value || '',
      selStart: quitFormNode.querySelector('.ep-quit-reason')?.selectionStart ?? null,
      selEnd: quitFormNode.querySelector('.ep-quit-reason')?.selectionEnd ?? null,
      code: quitFormNode.dataset.code || '',
    } : null;
    if (quitFormNode) quitFormNode.remove();
    const restoreQuit = () => {
      if (!quitCapture) return;
      const row = listEl.querySelector(`[data-epkey="${CSS.escape(quitCapture.key)}"]`);
      const main = row?.querySelector('[data-ep-quit]') ? row.querySelector('.ep-main') : null;
      if (main) {
        main.appendChild(quitCapture.form);
        const inp = quitCapture.form.querySelector('input');
        if (inp && quitCapture.reason) inp.value = quitCapture.reason;
        if (inp && quitCapture.hadFocus) { inp.focus(); try { inp.setSelectionRange(quitCapture.selStart ?? inp.value.length, quitCapture.selEnd ?? inp.value.length); } catch { /* noop */ } }
      } else {
        const dr = band.closest('#detail');
        if (dr && quitCapture.code && dr.dataset.quitAfter === quitCapture.code) delete dr.dataset.quitAfter;
      }
    };
    const badge = band.querySelector('#epSplitBadge');
    if (badge) badge.textContent = item.seasonSplit === 'tvdb' ? 'TVDB seasons · TMDB data' : '';
    const seasons = displaySeasons(item).map(s => s.number);
    const seasonOpts = seasons.length ? seasons : [state.season];
    if (!seasonOpts.includes(state.season)) state.season = seasonOpts[0];
    paintSeasonMenu(seasonOpts);
    const prog = episodeProgress(item);
    paintCounts();
    const pct = prog.pct ?? 0;
    fillEl.style.width = `${pct}%`;
    wrapEl.setAttribute('aria-valuenow', String(pct));
    const next = nextUnwatched(item);
    nextLine.textContent = item.status === 'dropped'
      ? 'Dropped.'
      : next ? `Up next: ${episodeCode(next)}${next.title ? ` — ${next.title}` : ''}` : (prog.known && prog.watched >= prog.known ? 'Every known episode watched.' : '');

    if (state.view === 'grid') { renderGrid(); restoreQuit(); return; }

    let eps = episodesByDisplaySeason(item, state.season);
    if (state.query) {
      const q = state.query.trim().toLowerCase();
      eps = eps.filter(e => `${e.title} ${e.overview} ${episodeCode(e)}`.toLowerCase().includes(q));
    }
    if (state.sort === 'unwatched') eps = [...eps].sort((a, b) => (a.watched - b.watched) || (a.number - b.number));
    if (state.sort === 'rated') eps = [...eps].sort((a, b) => ((typeof b.rating === 'number' ? b.rating : -1) - (typeof a.rating === 'number' ? a.rating : -1)) || (a.number - b.number));
    if (!eps.length) {
      listEl.innerHTML = `<p class="episodes-empty">${state.query ? 'No episodes match that search.' : item.tmdbId ? (s.apiKey ? 'No episode data yet — it loads itself when you open the title (⋯ → Refresh metadata if stuck).' : 'No episode data yet — add a TMDB key in Settings and episode guides load themselves.') : 'No TMDB link for this title — episodes come from TMDB enrichment or MDBList sync.'}</p>`;
      restoreQuit();
      return;
    }
    listEl.innerHTML = eps.map(ep => {
      const key = epKey(ep.season, ep.number);
      const isNext = item.status !== 'dropped' && next && +next.season === +ep.season && +next.number === +ep.number;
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
          ${ep.watched ? '' : `<button type="button" class="btn-link" data-ep-till>Watched till here</button>`}
          ${ep.watched ? `<button type="button" class="btn-link ep-quit" data-ep-quit>Quit here</button>` : ''}
          <label class="ep-rate">Score
            <input class="ep-rating${conflicted ? ' conflicted' : ''}" data-ep-rating inputmode="decimal" autocomplete="off"
                   value="${escapeHTML(String(ratingVal))}" aria-label="Score for ${episodeCode(ep)} (0–10, c, or blank)" placeholder="—" />
          </label>
        </div>
      </article>`;
    }).join('');
    restoreQuit();
  }

  band.querySelectorAll('[data-ep-view]').forEach(tab => tab.addEventListener('click', () => {
    if (tab.dataset.epView === 'grid') {
      const openForm = listEl.querySelector('.ep-quitform');
      const fk = openForm?.closest('[data-epkey]')?.dataset.epkey;
      if (fk) state.selectedKey = fk;
    }
    state.view = tab.dataset.epView;
    band.querySelectorAll('[data-ep-view]').forEach(t => t.setAttribute('aria-selected', String(t === tab)));
    renderList();
    applyLanding();
  }));
  seasonBtn.addEventListener('click', () => setSeasonMenuOpen(seasonMenu.hidden));
  seasonBtn.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' && seasonMenu.hidden) { e.preventDefault(); setSeasonMenuOpen(true); }
  });
  seasonMenu.addEventListener('click', (e) => {
    const opt = e.target.closest('[data-season]');
    if (opt) pickSeason(+opt.dataset.season);
  });
  seasonWrap.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !seasonMenu.hidden) {
      e.preventDefault();
      setSeasonMenuOpen(false);
      seasonBtn.focus();
    } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && e.target !== seasonBtn) {
      e.preventDefault();
      const opts = [...seasonMenu.querySelectorAll('.ep-seasonopt')];
      opts[opts.indexOf(e.target) + (e.key === 'ArrowDown' ? 1 : -1)]?.focus();
    }
  });
  const drawerEl = band.closest('#detail');
  if (drawerEl) {
    if (drawerEl._epSeasonOutside) drawerEl.removeEventListener('click', drawerEl._epSeasonOutside);
    drawerEl._epSeasonOutside = (e) => {
      if (!seasonMenu.hidden && !e.target.closest('#epSeasonWrap')) setSeasonMenuOpen(false);
    };
    drawerEl.addEventListener('click', drawerEl._epSeasonOutside);
  }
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
    const quitSaveBtn = e.target.closest('[data-ep-quit-save]');
    if (quitSaveBtn) {
      const qRow = quitSaveBtn.closest('[data-epkey]');
      const qForm = qRow?.querySelector('.ep-quitform');
      const detInp = drawerEl?.querySelector('#quitReason');
      if (detInp) detInp.value = qRow?.querySelector('.ep-quit-reason')?.value || '';
      if (drawerEl && qForm?.dataset.code) drawerEl.dataset.quitAfter = qForm.dataset.code;
      qForm?.remove();
      drawerEl?.querySelector('#quitSave')?.click();
      return;
    }
    if (e.target.closest('[data-ep-quit-cancel]')) {
      const cf = e.target.closest('.ep-quitform');
      if (drawerEl && cf?.dataset.code && drawerEl.dataset.quitAfter === cf.dataset.code) delete drawerEl.dataset.quitAfter;
      cf?.remove();
      return;
    }
    const quitBtn = e.target.closest('[data-ep-quit]');
    if (quitBtn) {
      const qRow = quitBtn.closest('[data-epkey]');
      const [qs, qn] = (qRow?.dataset.epkey || '').split(':').map(Number);
      const qEp = episodeList(item).find(x => +x.season === qs && +x.number === qn);
      const code = qEp ? episodeCode(qEp) : '';
      if (drawerEl) drawerEl.dataset.quitAfter = code;
      const main = qRow?.querySelector('.ep-main');
      if (main && !main.querySelector('.ep-quitform')) {
        listEl.querySelectorAll('.ep-quitform').forEach(el => el.remove());
        const form = document.createElement('div');
        form.className = 'ep-quitform';
        form.dataset.code = code;
        form.innerHTML = `<span>Quit after ${escapeHTML(code)}?</span> <input class="ep-quit-reason" type="text" maxlength="240" placeholder="Reason (optional)" aria-label="Why quit after ${escapeHTML(code)}?"> <button type="button" class="btn btn-primary btn-sm" data-ep-quit-save>Record quit</button> <button type="button" class="btn-link" data-ep-quit-cancel>Keep watching</button>`;
        main.appendChild(form);
        form.querySelector('input')?.focus();
      }
      return;
    }
    const tillBtn = e.target.closest('[data-ep-till]');
    if (tillBtn) {
      const row = tillBtn.closest('[data-epkey]');
      const [season, number] = row.dataset.epkey.split(':').map(Number);
      if (markWatchedThrough(item, season, number) > 0) save();
      renderList();
      band.querySelector(`[data-epkey="${CSS.escape(epKey(season, number))}"] [data-ep-watch]`)?.focus();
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
      paintCounts();
      saveSoonEp();
    }
  });
  listEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.matches?.('.ep-quit-reason')) {
      e.preventDefault();
      e.target.closest('.ep-quitform')?.querySelector('[data-ep-quit-save]')?.click();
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
  band.querySelector('#epUnmarkSeasonBtn')?.addEventListener('click', () => {
    if (setSeasonWatched(item, state.season, false) > 0) save();
    renderList();
  });
  renderList();

  applyLanding();

  // Completed-but-unticked shows backfill from an already-complete guide
  // without any network (guarded inside backfillCompletedWatched).
  if (backfillCompletedWatched(item) > 0) { save(); renderList(); applyLanding(); }

  // Everything loads as soon as it can: pull the full episode guide once,
  // cache it on the item, then it's instant forever after. A stale guide
  // revalidates the show record first so grown seasons are discovered;
  // complete seasons are never refetched either way.
  if (item.tmdbId && item.status !== 'dropped' && (incompleteSeasons(item).length > 0 || seasonsStale(item))) {
    nextLine.textContent = 'Loading episodes from TMDB…';
    (async () => {
      if (seasonsStale(item)) {
        const r = await fetchTmdbById(item.tmdbId, 'tv', s);
        applyTmdbRecord(item, r);
      }
      return fetchAllSeasonEpisodes(item, s);
    })()
      .then((n) => { if (n) { save(); renderList(); applyLanding(); } })
      .catch((err) => { if (episodeList(item).some(e => e.title)) renderList(); else nextLine.textContent = `Couldn’t load episodes (${err.message}).`; });
  }
  return { renderList, applyLanding };
}

function bindDetail(drawer, item, s, onChange) {
  const changed = onChange || (() => {});
  const save = () => { saveSoon(); changed(); };
  const repaintOverall = () => {
    const ov = effectiveOverall(item, s.metrics, s);
    const p = pillarBreakdown(item, s.metrics);
    const numEl = drawer.querySelector('#ovNum');
    numEl.textContent = ov === null ? (item.foggy || item.forgot ? 'memory lane' : 'unscored') : ov.toFixed(1);
    numEl.classList.toggle('empty', ov === null);
    const meterFill = drawer.querySelector('#ovMeterFill');
    if (meterFill) meterFill.style.width = ov === null ? '0%' : `${ov * 10}%`;
    drawer.querySelector('#pillLove').textContent = p.love ?? '—';
    drawer.querySelector('#pillCraft').textContent = p.craft ?? '—';
    drawer.querySelector('#pillMean').textContent = p.meaning ?? '—';
    const linesNow = capLinesFor(item, s);
    const capEl = drawer.querySelector('#capLine');
    if (capEl) capEl.textContent = linesNow.capLine;
    const presetEl = drawer.querySelector('#presetLine');
    if (presetEl) presetEl.textContent = linesNow.presetLine;
  };

  // Given overall: the owner's gut score, stored as "9.5/10" in item.rating.
  const givenInput = drawer.querySelector('#givenInput');
  givenInput?.addEventListener('change', () => {
    const raw = givenInput.value.trim();
    if (!raw) {
      item.rating = '';
      const fnote0 = drawer.querySelector('#focusNote');
      if (fnote0 && fnote0.textContent.startsWith('Given needs')) fnote0.textContent = '';
      save();
      return;
    }
    const n = parseRatingNumber(raw);
    if (n === null) {
      givenInput.value = givenOverall(item) === null ? '' : givenOverall(item);
      const fnote = drawer.querySelector('#focusNote');
      if (fnote) fnote.textContent = 'Given needs a number 0–10 — or leave it blank.';
      return;
    }
    item.rating = formatGiven(n);
    givenInput.value = givenOverall(item);
    { const fn2 = drawer.querySelector('#focusNote'); if (fn2 && fn2.textContent.startsWith('Given needs')) fn2.textContent = ''; }
    save();
  });

  givenInput?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); givenInput.blur(); } });

  // Focus & preset: per-title preset shares + focus metrics gating Measured.
  const paintFocusChips = () => {
    drawer.querySelectorAll('[data-focus]').forEach(b => b.setAttribute('aria-pressed', String((item.focusMetrics || []).includes(b.dataset.focus))));
  };
  const paintPizza = (syncSliders = true) => {
    const p = sharePercents(item, s);
    const root = drawer.querySelector('.pizza-row');
    if (!root) return;
    [['love', 25], ['craft', 25 - p.love], ['meaning', 25 - p.love - p.craft]].forEach(([k, off]) => {
      const segEl = root.querySelector(`[data-seg="${k}"]`);
      if (segEl) { segEl.setAttribute('stroke-dasharray', `${p[k]} ${100 - p[k]}`); segEl.setAttribute('stroke-dashoffset', String(off)); }
      const val = root.querySelector(`[data-pizza-val="${k}"]`);
      if (val) val.textContent = `${p[k]}%`;
      if (syncSliders) { const inp = root.querySelector(`[data-pizza="${k}"]`); if (inp) inp.value = p[k]; }
    });
    const centre = root.querySelector('.pizza-centre');
    if (centre) centre.textContent = item.pillarShares ? 'Tuned' : (PILLAR_PRESETS[item.presetId || s.pillarPreset]?.label || 'Balanced');
    const reset = root.querySelector('#pizzaReset');
    if (reset) reset.hidden = !item.pillarShares;
  };
  drawer.querySelector('#fPreset')?.addEventListener('change', (e) => {
    item.presetId = e.target.value;
    item.pillarShares = null; // preset is the new default pizza
    paintPizza();
    save();
    repaintOverall();
  });
  drawer.querySelectorAll('[data-pizza]').forEach(inp => inp.addEventListener('input', () => {
    const root = drawer.querySelector('.pizza-row');
    const raw = {};
    root?.querySelectorAll('[data-pizza]').forEach(x => { raw[x.dataset.pizza] = +x.value; });
    item.pillarShares = normalizeShares(raw);
    paintPizza(false); // don't fight the thumb mid-drag; pie uses normalized %
    repaintOverall();
    saveSoon();
  }));
  drawer.querySelector('#pizzaReset')?.addEventListener('click', () => {
    item.pillarShares = null;
    paintPizza();
    save();
    repaintOverall();
  });
  drawer.querySelectorAll('[data-focus]').forEach(b => b.addEventListener('click', () => {
    const id = b.dataset.focus;
    item.focusMetrics = item.focusMetrics || [];
    item.focusMetrics = item.focusMetrics.includes(id)
      ? item.focusMetrics.filter(x => x !== id)
      : [...item.focusMetrics, id];
    paintFocusChips();
    save();
    repaintOverall();
  }));
  const applyFocus = (ids, note) => {
    item.focusMetrics = ids;
    paintFocusChips();
    save();
    repaintOverall();
    const n = drawer.querySelector('#focusNote');
    if (n) n.textContent = note;
  };
  drawer.querySelector('#focusSuggestLocal')?.addEventListener('click', () => {
    const ids = suggestFocusMetrics(item, s.metrics);
    applyFocus(ids, ids.length
      ? `Suggested from genres: ${ids.map(id => s.metrics.find(m => m.id === id)?.name).filter(Boolean).join(', ')} — untick anything that’s wrong.`
      : 'No genre cues matched a metric — tick the defining ones yourself.');
  });
  drawer.querySelector('#focusSuggestAi')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const note = drawer.querySelector('#focusNote');
    btn.disabled = true;
    if (note) note.textContent = 'Asking AI…';
    try {
      const payload = {
        title: item.title, genres: item.genres || [], category: item.category || '', type: item.type,
        scores: Object.fromEntries((s.metrics || []).map(m => [m.name, item.scores?.[m.id] ?? null])),
      };
      const text = await fetchOpenRouterText({
        apiKey: s.integrations?.openrouter?.apiKey,
        model: s.integrations?.openrouter?.model,
        prompt: `Pick up to 3 metrics from this list that define this title — the ones it would fail as itself if they were low: ${JSON.stringify((s.metrics || []).map(m => m.name))}\n\n${JSON.stringify(payload)}\n\nReply with ONLY a JSON array of metric names.`,
        system: 'You reply with only a JSON array of metric names from the supplied list.',
      });
      const m = text.match(/\[[^\]]*\]/);
      const ids = metricIdsFromNames(m ? JSON.parse(m[0]) : [], s.metrics);
      applyFocus(ids, ids.length ? 'AI suggested — untick anything that’s wrong.' : 'AI suggested nothing usable — tick the defining metrics yourself.');
    } catch (err) {
      if (note) note.textContent = `AI suggestion failed (${err.message}) — genre suggestion and manual ticks still work.`;
    } finally { btn.disabled = false; }
  });

  // Overview: fully hidden by default — no text at all, just the More
  // button. Expanding animates max-height 0 → measured full height, then
  // clears the inline cap so the text reflows naturally with the panel.
  const ovEl = drawer.querySelector('#detailOverview');
  const ovBtn = drawer.querySelector('#detailOverviewBtn');
  if (ovEl && ovBtn) {
    let ovOpen = false;
    let ovTimer = null;
    const settleOv = () => { ovEl.style.maxHeight = ''; };
    ovEl.addEventListener('transitionend', (e) => { if (e.propertyName === 'max-height') settleOv(); });
    ovBtn.addEventListener('click', () => {
      ovOpen = !ovOpen;
      ovBtn.setAttribute('aria-expanded', String(ovOpen));
      ovBtn.textContent = ovOpen ? 'Less' : 'More';
      clearTimeout(ovTimer);
      ovTimer = setTimeout(settleOv, 420);
      if (ovOpen) {
        ovEl.classList.add('is-open');
        const to = ovEl.scrollHeight;
        ovEl.style.maxHeight = '0px';
        requestAnimationFrame(() => { ovEl.style.maxHeight = `${to}px`; });
      } else {
        ovEl.style.maxHeight = `${ovEl.scrollHeight}px`;
        requestAnimationFrame(() => {
          ovEl.classList.remove('is-open');
          ovEl.style.maxHeight = '0px';
        });
      }
    });
  }

  // No close/prev/next buttons (owner call) — Esc, scrim click, and
  // ←/→ keyboard travel remain. Arrow travel: left/right between titles
  // (current view order), up/down hops metric boxes.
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
      item.logoCheckedAt = new Date().toISOString(); // logo rides along in the same pull
      if (item.type === 'tv') {
        await fetchAllSeasonEpisodes(item, s, { force: true });
        try { await fetchAndApplyTvdbSplit(item, s); } catch { /* TVDB split re-apply is a bonus grouping */ }
      }
      save();
      paintChips();
      epView?.renderList(); epView?.applyLanding();
      if (enrichNote) enrichNote.textContent = 'metadata refreshed · cached on this title';
    } catch (err) {
      if (enrichNote) enrichNote.textContent = `refresh failed (${err.message})`;
    } finally { btn.disabled = false; }
  });
  // AniList is fully detached (not your rating) — fetched automatically for
  // anime, shown only as a contrasted platform chip.
  if (isAnimeLike(item) && !item.anilist) {
    fetchAniListForTitle(item.title)
      .then(a => { if (a && applyAniList(item, a)) { saveSoon(); paintChips(); } })
      .catch(() => { /* bonus only */ });
  }
  // MDBList ratings likewise detached — the aggregate score plus IMDb /
  // MAL / Rotten Tomatoes / Letterboxd / Metacritic, fetched once per title
  // (key from Settings, no-op without one) and cached fill-missing in
  // externalRatings. mdblistRatingsAt marks the attempt so titles with
  // legitimately-empty sources don't re-fetch on every open (quota).
  if ((item.tmdbId || item.imdbId) && !item.mdblistRatingsAt) {
    ensureMDBListRatings(item, s.integrations?.mdblist?.apiKey)
      .then(ratings => {
        if (ratings === null) return;
        item.mdblistRatingsAt = new Date().toISOString();
        applyMDBListRatings(item, ratings);
        saveSoon();
        paintChips();
      })
      .catch(() => { /* bonus only — retried next open */ });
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
  const clearQuitStaging = () => {
    delete drawer.dataset.quitAfter;
    const ri = drawer.querySelector('#quitReason');
    if (ri) ri.value = '';
    drawer.querySelectorAll('.ep-quitform').forEach(el => el.remove());
    const qf = drawer.querySelector('#quitForm');
    if (qf) qf.hidden = true;
  };
  const syncHeaderNext = () => {
    const el = drawer.querySelector('#hdNext');
    if (el) el.hidden = item.status === 'dropped';
  };
  drawer.querySelector('#finishTodayBtn')?.addEventListener('click', () => {
    delete drawer.dataset.quitAfter;
    const now = new Date();
    item.watchFinished = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    item.status = 'completed';
    item.dropReason = '';
    drawer.querySelector('.quit-receipt')?.remove();
    { const qn2 = drawer.querySelector('#quitNote'); if (qn2) qn2.textContent = ''; }
    clearQuitStaging();
    const stSel0 = drawer.querySelector('#fStatus');
    if (stSel0) stSel0.value = 'completed';
    const inp = drawer.querySelector('#fFinished');
    if (inp) inp.value = item.watchFinished;
    save();
    epView?.renderList();
    syncHeaderNext();
  });
  // Quit & record: the drop decision as a verdict — exits Continue/Start
  // (status dropped), stays searchable via progress, never nags again.
  const toggleQuitForm = () => {
    const form = drawer.querySelector('#quitForm');
    if (!form) return;
    form.hidden = !form.hidden;
    delete drawer.dataset.quitAfter;
    if (!form.hidden) {
      const inp = drawer.querySelector('#quitReason');
      if (inp && !inp.value && item.dropReason) {
        inp.value = item.dropReason.replace(/^(?:Dropped after \S+|Dropped)(?:\s*—\s*|\s*$)/, '');
      }
      form.scrollIntoView({ block: 'center' });
      inp?.focus();
    }
  };
  drawer.querySelector('#quitToggle')?.addEventListener('click', toggleQuitForm);
  drawer.querySelector('#quitSave')?.addEventListener('click', () => {
    const reason = (drawer.querySelector('#quitReason')?.value || '').trim();
    // Receipt anchors on the episode being judged (Quit here sets
    // drawer.dataset.quitAfter), else the last episode actually watched.
    const watchedEps = episodeList(item).filter(e => e.watched)
      .sort((a, b) => String(b.watchedAt || '').localeCompare(String(a.watchedAt || '')) || (b.season - a.season) || (b.number - a.number));
    const last = watchedEps[0];
    const code = drawer.dataset.quitAfter || (last ? episodeCode(last) : '');
    delete drawer.dataset.quitAfter;
    item.status = 'dropped';
    item.watchNext = false;
    item.dropReason = code
      ? `Dropped after ${code}${reason ? ` — ${reason}` : ''}`
      : `Dropped${reason ? ` — ${reason}` : ''}`;
    const stSel = drawer.querySelector('#fStatus');
    if (stSel) stSel.value = 'dropped';
    const note = drawer.querySelector('#quitNote');
    if (note) note.textContent = '';
    let receipt = drawer.querySelector('.quit-receipt');
    if (!receipt) {
      receipt = document.createElement('div');
      receipt.className = 'quit-receipt';
      drawer.querySelector('.detail-links')?.insertAdjacentElement('afterend', receipt);
    }
    if (receipt) receipt.textContent = item.dropReason;
    const qForm = drawer.querySelector('#quitForm');
    if (qForm) qForm.hidden = true;
    save();
    epView?.renderList();
    syncHeaderNext();
  });
  // Arrived from a wall/Tonight right-click Quit: open the form pre-staged
  // to the episode that was being judged when the menu was used.
  try {
    const rawQ = sessionStorage.getItem('tierlist.openQuit');
    if (rawQ) {
      const q = JSON.parse(rawQ);
      if (q && q.id === item.id) {
        sessionStorage.removeItem('tierlist.openQuit');
        toggleQuitForm();
        drawer.dataset.stagedQuit = '1';
        if (q.code) drawer.dataset.quitAfter = q.code;
      }
    }
  } catch { /* private mode / stale handoff */ }
  bindField('#fMemory', el => {
    const v = parseFloat(el.value);
    item.memoryEnjoyment = Number.isFinite(v) ? Math.round(Math.max(0, Math.min(10, v)) * 10) / 10 : null;
  });
  bindField('#fNote', el => { item.note = el.value; });
  bindField('#fReview', el => { item.review = el.value; });

  drawer.querySelector('#fStatus').addEventListener('change', e => {
    item.status = e.target.value;
    clearQuitStaging();
    if (item.status === 'completed' && !item.watchFinished) {
      const now2 = new Date();
      item.watchFinished = `${now2.getFullYear()}-${String(now2.getMonth() + 1).padStart(2, '0')}-${String(now2.getDate()).padStart(2, '0')}`;
      drawer.querySelector('#fFinished').value = item.watchFinished;
    }
    if (item.status !== 'dropped') {
      item.dropReason = '';
      clearQuitStaging();
      const qn = drawer.querySelector('#quitNote');
      if (qn) qn.textContent = '';
      drawer.querySelector('.quit-receipt')?.remove();
    }
    save();
    epView?.renderList();
    syncHeaderNext();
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
