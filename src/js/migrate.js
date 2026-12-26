// migrate.js — turn any old tierlist export (v1…v2) into a clean v2 store.
// Never throws on missing fields; only throws on unrecoverable input.
import { cleanEpisodes, cleanSeasons } from './episodes.js';
import { normalizeShares } from './scoring.js';

export { cleanEpisodes, cleanSeasons };

export const STORAGE_VERSION = 2;

// External community scores (IMDb/TMDB/MDBList/AniList…). Display only —
// they never feed itemOverall. Numbers 0–10, invalid entries dropped.
const EXTERNAL_KEYS = ['imdb', 'tmdb', 'mdblist', 'anilist', 'trakt', 'simkl', 'tvdb', 'myanimelist', 'tomatoes', 'popcorn', 'letterboxd', 'metacritic'];
export function cleanExternalRatings(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const k of EXTERNAL_KEYS) {
    const v = raw[k];
    const n = v && typeof v === 'object' ? Number(v.value) : Number(v);
    if (Number.isFinite(n) && n > 0 && v !== '' && v !== null && v !== undefined) out[k] = Math.round(Math.min(10, n) * 10) / 10;
  }
  return out;
}

// Episode-grid rating bands (SeriesGraph-style keys): label + colour +
// minimum score. Display-only — bands colour your episode grid cells and
// never touch scoring. Sorted descending by min; lowest catches the rest.
export function defaultEpisodeBands() {
  return [
    { label: 'Absolute Cinema', color: '#5aa9ff', min: 9.5 },
    { label: 'Awesome', color: '#2fae6e', min: 8.5 },
    { label: 'Great', color: '#9bc53d', min: 7.0 },
    { label: 'Good', color: '#e3c341', min: 6.0 },
    { label: 'Average', color: '#e08a3c', min: 5.0 },
    { label: 'Bad', color: '#d95f4b', min: 3.0 },
    { label: 'Garbage', color: '#9b7ede', min: 0 },
  ];
}

export function cleanEpisodeBands(raw) {
  if (!Array.isArray(raw) || !raw.length) return defaultEpisodeBands();
  const seenMin = new Set();
  const out = [];
  for (const b of raw) {
    if (!b || typeof b !== 'object') continue;
    const label = String(b.label || '').trim().replace(/\s+/g, ' ').slice(0, 24);
    const color = /^#[0-9a-fA-F]{6}$/.test(String(b.color || '')) ? String(b.color).toLowerCase() : null;
    const min = Number.isFinite(+b.min) ? Math.round(Math.max(0, Math.min(10, +b.min)) * 10) / 10 : null;
    if (!label || !color || min === null || seenMin.has(min)) continue;
    seenMin.add(min);
    out.push({ label, color, min });
    if (out.length >= 10) break;
  }
  out.sort((a, b) => b.min - a.min);
  return out.length ? out : defaultEpisodeBands();
}

export function cleanIntegrations(raw, doc = {}) {
  const src = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
  const pick = (obj, fallback = '') => (typeof obj === 'string' ? obj : fallback);
  const mdblist = (src.mdblist && typeof src.mdblist === 'object') ? src.mdblist : {};
  const aiostreams = (src.aiostreams && typeof src.aiostreams === 'object') ? src.aiostreams : {};
  const tvdb = (src.tvdb && typeof src.tvdb === 'object') ? src.tvdb : {};
  return {
    mdblist: {
      // Flat legacy spellings accepted so hand-edited files still load.
      apiKey: pick(mdblist.apiKey, pick(doc.mdblistApiKey, '')),
      lastSyncAt: pick(mdblist.lastSyncAt, ''),
      lastActivities: (mdblist.lastActivities && typeof mdblist.lastActivities === 'object') ? mdblist.lastActivities : null,
    },
    aiostreams: {
      baseUrl: pick(aiostreams.baseUrl, pick(doc.aioStreamsBase, '')),
    },
    tvdb: {
      apiKey: pick(tvdb.apiKey, pick(doc.tvdbApiKey, '')),
      pin: pick(tvdb.pin, pick(doc.tvdbPin, '')),
    },
    openrouter: {
      apiKey: pick(src.openrouter?.apiKey, ''),
      model: pick(src.openrouter?.model, ''),
    },
  };
}

export function defaultMetrics() {
  const mk = (name, weight = 1) => ({ id: uid(), name, weight });
  return [
    mk('Story', 2), mk('Characters', 2), mk('Music', 1), mk('Vibes', 2), mk('Rewatch', 1),
    mk('Animation', 1), mk('Humor', 1), mk('Romance', 1), mk('World', 1), mk('Grip', 2),
    mk('Enjoyment', 2), mk('Depth', 2), mk('Impact', 1), mk('Horror', 1),
  ];
}

export function defaultVTags() {
  return [
    { id: 'vt-gem', label: 'Masterpiece', color: '#9db4d8' },
  ];
}

export function defaultPhases() {
  return [
    { id: uid(), name: 'P-1 · Before streaming', code: 'P-1', desc: 'Earliest watching', borderColor: '#8b949e' },
    { id: uid(), name: 'P0 · The dive-in years', code: 'P0', desc: 'Watching broadly, discerningly later', borderColor: '#7a6c5d' },
    { id: uid(), name: 'P1 · Finding a taste', code: 'P1', desc: 'The shape of later watching forms', borderColor: '#6f8fb0' },
    { id: uid(), name: 'P2 · Going deeper', code: 'P2', desc: 'Committed territory', borderColor: '#9a7fb8' },
    { id: uid(), name: 'P3 · Now', code: 'P3', desc: 'Current era', borderColor: '#c07f5f' },
  ];
}

export function uid() {
  return crypto.randomUUID();
}

export function blankStore() {
  return {
    version: STORAGE_VERSION,
    apiKey: '', traktClientId: '', traktClientSecret: '', traktAccessToken: '',
    traktRefreshToken: '', traktTokenExpiry: 0,
    library: [],
    metrics: defaultMetrics(),
    vtags: defaultVTags(),
    watchSites: [],
    collections: [],
    rankGen: { title: 'My ranking', statuses: ['watching', 'planning', 'scattered', 'completed', 'paused', 'dropped', 'rewatching'], cat: 'all', coll: 'all', excludeFoggy: true, includeUnrated: true, minOverall: 0 },
    scales: [],
    activeScaleId: null,
    theme: 'dark',
    world: 'canon',
    pillarPreset: 'balanced',
    cleanMode: true,
    showTitles: true,
    showMeta: true,
    pillarSharesCustom: { love: 50, craft: 30, meaning: 20 },
    posterDensity: 'm',
    wallPrefs: { sort: 'added', group: 'none', type: 'all', status: 'all', era: 'all', tag: 'all' },
    showTitlesOnCovers: false,
    integrations: cleanIntegrations(null),
    episodeBands: defaultEpisodeBands(),
    phases: defaultPhases(),
    activePhaseId: null,
    compactView: false,
    mainView: 'wall',
  };
}

const ITEM_DEFAULTS = () => ({
  id: uid(), title: 'Untitled', year: '', type: 'tv', overview: '', image: '', backdrop: '', altTitles: [], hideInClean: false,
  tmdbId: null, traktId: null, addedAt: Date.now(),
  tags: [], scores: {}, weights: {}, vtags: [],
  watchSites: [], collections: [],
  pinned: false, pinAt: null, airingOverride: null,
  foggy: false, forgot: false, memoryEnjoyment: null,
  watchDate: '', watchStarted: '', watchFinished: '',
  note: '', review: '', rating: '',
  status: 'completed', progress: '', watched: true,
  watchNext: false, phaseId: null, score: null,
  era: '', category: '', revolutionary: false, beyond: false,
  priority: null, tmdbStatus: '', nextEp: null,
  screenshots: [],
  frameMeta: {},
  frameTags: {},
  // v2.1 — episodes + external identity/scores (display + sync only).
  imdbId: '', tvdbId: null,
  seasons: [], episodes: {}, nextEpisode: null, seasonsCheckedAt: '',
  tvdbSeasons: [], seasonSplit: '', seasonSplitAt: '',
  mdblistRating: null, mdblistState: '', mdblistSyncedAt: '', mdblistRatingsAt: '',
  externalRatings: {}, trailerYoutube: '', runtimeMinutes: null,
  logoUrl: '', logoCheckedAt: '', anilist: null, tmdbVote: null,
  // Enrichment setup progress: metrics the owner has answered (or skipped
  // as not attempted). Independent of the score value.
  enrich: { reviewed: {}, doneAt: '' },
  // Per-title scoring customization: focus metric ids that gate the Measured
  // score, and a preset override ('' = global store preset).
  focusMetrics: [], presetId: '', pillarShares: null, dropReason: '',
});

const STATUS_FIX = { pending: 'planning' };

// Enrichment progress is a set of reviewed metric ids plus a completion
// stamp. Unknown ids are kept (a metric may be renamed/removed later), junk
// is dropped, and a missing record is simply "not started".
function cleanEnrich(raw) {
  const out = { reviewed: {}, doneAt: '' };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  if (raw.reviewed && typeof raw.reviewed === 'object' && !Array.isArray(raw.reviewed)) {
    for (const [id, on] of Object.entries(raw.reviewed)) {
      if (!on) continue;
      const key = String(id).trim().slice(0, 60);
      if (key) out.reviewed[key] = true;
    }
  }
  if (typeof raw.doneAt === 'string') out.doneAt = raw.doneAt.slice(0, 30);
  return out;
}

// Clean-view heuristic for NEW imports (stored hideInClean always wins):
// sexual/ecchi keywords in the title, synopsis, or the owner's own words.
const CLEAN_PATTERNS = [
  /\becchi\b/i, /\bhentai\b/i, /\bporn\w*/i, /\berotic\b/i, /\bsex\b/i, /\blewd\b/i,
  /\bgoon\w*/i, /\bfanservice\b/i, /\bfan[- ]service\b/i, /\bnudity\b/i, /\bnude\b/i,
  /\bnaked\b/i, /\boppai\b/i, /\bboob\w*/i, /\bvirgin\b/i, /\bperv\w*/i, /\bhorny\b/i,
];
export function deriveHideInClean(item) {
  const text = [item?.title, item?.overview, item?.note, item?.review, (item?.genres || []).join(' '), (item?.altTitles || []).join(' ')]
    .filter(Boolean).join(' \n ');
  return CLEAN_PATTERNS.some(re => re.test(text));
}

// Alternative titles ("also known as"): deduped case-insensitively, the main
// title itself excluded, capped. Used by the migrator, TMDB normalize, and
// the details editor so every path cleans identically.
export function cleanAltTitles(list, title = '') {
  if (!Array.isArray(list)) return [];
  const main = String(title || '').trim().toLowerCase();
  const seen = new Set();
  const out = [];
  for (const raw of list) {
    const s = String(raw ?? '').trim().replace(/\s+/g, ' ');
    if (!s) continue;
    // Search-only layer: romaji/English (Latin script) only — CJK/Cyrillic/etc. dropped.
    if ([...s].some(ch => /\p{L}/u.test(ch) && !/\p{Script=Latin}/u.test(ch))) continue;
    const k = s.toLowerCase();
    if (k === main || seen.has(k)) continue;
    seen.add(k);
    out.push(s);
    if (out.length >= 12) break;
  }
  return out;
}

export function normalizeItem(raw) {
  const base = ITEM_DEFAULTS();
  const it = { ...base, ...(raw && typeof raw === 'object' ? raw : {}) };
  it.status = STATUS_FIX[it.status] || it.status || 'completed';
  if (!['completed', 'watching', 'planning', 'paused', 'dropped', 'scattered', 'rewatching'].includes(it.status)) {
    it.status = 'completed';
  }
  if (!it.scores || typeof it.scores !== 'object') it.scores = {};
  if (!it.weights || typeof it.weights !== 'object') it.weights = {};
  if (!Array.isArray(it.tags)) it.tags = [];
  if (!Array.isArray(it.vtags)) it.vtags = [];
  if (!Array.isArray(it.watchSites)) it.watchSites = [];
  if (!Array.isArray(it.collections)) it.collections = [];
  if (!Array.isArray(it.screenshots)) it.screenshots = [];
  it.screenshots = it.screenshots.filter(n => typeof n === 'string' && n.length > 0 && !n.includes('/') && !n.includes('\\') && !n.includes('..'));
  if (!it.frameMeta || typeof it.frameMeta !== 'object' || Array.isArray(it.frameMeta)) it.frameMeta = {};
  const cleanMeta = {};
  for (const [k, v] of Object.entries(it.frameMeta)) {
    if (typeof k !== 'string' || !k.length || k.includes('/') || k.includes('\\') || k.includes('..')) continue;
    if (typeof v === 'string' && v.trim()) cleanMeta[k] = v.trim().replace(/^(\d{4}-\d{2}-\d{2}) · (\d{1,2}:\d{2})$/, '$1 $2');
    else if (v && typeof v === 'object' && typeof v.time === 'string' && v.time.trim()) cleanMeta[k] = v.time.trim();
  }
  it.frameMeta = cleanMeta;
  if (!it.frameTags || typeof it.frameTags !== 'object' || Array.isArray(it.frameTags)) it.frameTags = {};
  const cleanTags = {};
  for (const [k, v] of Object.entries(it.frameTags)) {
    if (typeof k !== 'string' || !k.length || k.includes('/') || k.includes('\\') || k.includes('..')) continue;
    if (!Array.isArray(v)) continue;
    const seen = new Set(); const uniq = [];
    for (const raw of v) {
      const t = String(raw).trim().replace(/\s+/g, ' ').slice(0, 24);
      if (!t) continue;
      const k = t.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k); uniq.push(t);
      if (uniq.length >= 12) break;
    }
    if (uniq.length) cleanTags[k] = uniq;
  }
  it.frameTags = cleanTags;
  // Episodes/seasons/external ids — cleaned, never invented.
  it.episodes = cleanEpisodes(it.episodes);
  it.seasons = cleanSeasons(it.seasons);
  it.tvdbSeasons = cleanSeasons(it.tvdbSeasons);
  it.seasonSplit = it.seasonSplit === 'tvdb' && it.tvdbSeasons.length ? 'tvdb' : '';
  it.seasonSplitAt = typeof it.seasonSplitAt === 'string' ? it.seasonSplitAt : '';
  it.imdbId = typeof it.imdbId === 'string' && /^tt\d+$/i.test(it.imdbId.trim()) ? it.imdbId.trim() : '';
  it.tvdbId = Number.isFinite(+it.tvdbId) && +it.tvdbId > 0 ? Math.trunc(+it.tvdbId) : null;
  it.traktId = Number.isFinite(+it.traktId) && +it.traktId > 0 ? Math.trunc(+it.traktId) : (it.traktId ?? null);
  if (it.nextEpisode && typeof it.nextEpisode === 'object' && Number.isFinite(+it.nextEpisode.season) && Number.isFinite(+it.nextEpisode.number)) {
    it.nextEpisode = {
      season: Math.trunc(+it.nextEpisode.season), number: Math.trunc(+it.nextEpisode.number),
      title: String(it.nextEpisode.title || '').slice(0, 220), airDate: String(it.nextEpisode.airDate || '').slice(0, 10),
    };
  } else it.nextEpisode = null;
  it.mdblistRating = Number.isFinite(+it.mdblistRating) && it.mdblistRating !== null && it.mdblistRating !== '' && it.mdblistRating !== undefined
    ? Math.round(Math.max(0, Math.min(10, +it.mdblistRating)) * 10) / 10 : null;
  it.mdblistState = ['watchlist', 'watched'].includes(it.mdblistState) ? it.mdblistState : '';
  it.mdblistSyncedAt = typeof it.mdblistSyncedAt === 'string' ? it.mdblistSyncedAt : '';
  it.mdblistRatingsAt = typeof it.mdblistRatingsAt === 'string' ? it.mdblistRatingsAt.slice(0, 40) : '';
  it.externalRatings = cleanExternalRatings(it.externalRatings);
  if (it.mdblistRating !== null && it.externalRatings.mdblist === undefined) it.externalRatings.mdblist = it.mdblistRating;
  it.trailerYoutube = typeof it.trailerYoutube === 'string' ? it.trailerYoutube.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 24) : '';
  it.runtimeMinutes = Number.isFinite(+it.runtimeMinutes) && +it.runtimeMinutes > 0 ? Math.trunc(+it.runtimeMinutes) : null;
  it.logoUrl = typeof it.logoUrl === 'string' ? it.logoUrl.slice(0, 600) : '';
  it.logoCheckedAt = typeof it.logoCheckedAt === 'string' ? it.logoCheckedAt.slice(0, 40) : '';
  it.enrich = cleanEnrich(it.enrich);
  it.focusMetrics = Array.isArray(it.focusMetrics)
    ? [...new Set(it.focusMetrics.filter(x => typeof x === 'string' && x))].slice(0, 14)
    : [];
  it.presetId = ['balanced', 'critics', 'heart', 'meaning', 'custom'].includes(it.presetId) ? it.presetId : '';
  it.pillarShares = (it.pillarShares && typeof it.pillarShares === 'object'
    && [+it.pillarShares.love, +it.pillarShares.craft, +it.pillarShares.meaning].every(Number.isFinite)
    && (+it.pillarShares.love + +it.pillarShares.craft + +it.pillarShares.meaning) > 0)
    ? normalizeShares(it.pillarShares) : null;
  it.dropReason = typeof it.dropReason === 'string' ? it.dropReason.slice(0, 240) : '';
  delete it.cast; // people credits removed entirely (owner call) — display + fetch gone
  it.tmdbVote = Number.isFinite(+it.tmdbVote) && it.tmdbVote !== null && it.tmdbVote !== '' && it.tmdbVote !== undefined ? +it.tmdbVote : null;
  if (it.anilist && typeof it.anilist === 'object') {
    const a = it.anilist;
    it.anilist = {
      // null/0 = unrated on AniList (+null is 0, which used to mint a bogus 0.0 chip)
      score: a.score !== null && a.score !== '' && a.score !== undefined && Number.isFinite(+a.score) && +a.score > 0
        ? Math.round(Math.min(10, +a.score) * 10) / 10 : null,
      episodes: Number.isFinite(+a.episodes) ? Math.trunc(+a.episodes) : null,
      status: String(a.status || '').slice(0, 40),
      siteUrl: typeof a.siteUrl === 'string' ? a.siteUrl.slice(0, 300) : '',
      title: String(a.title || '').slice(0, 220),
    };
    if (it.anilist.score !== null && it.externalRatings.anilist === undefined) it.externalRatings.anilist = it.anilist.score;
  } else it.anilist = null;
  if (!it.id) it.id = uid();
  if (!it.title) it.title = 'Untitled';
  it.altTitles = cleanAltTitles(it.altTitles, it.title);
  it.hideInClean = typeof raw?.hideInClean === 'boolean' ? raw.hideInClean : deriveHideInClean(it);
  return it;
}

// Make sure the pillar metrics exist (October-era stores predate Enjoyment/Impact).
function ensureCoreMetrics(metrics) {
  const names = new Set(metrics.map(m => (m.name || '').toLowerCase()));
  const out = [...metrics];
  if (!names.has('enjoyment')) out.push({ id: uid(), name: 'Enjoyment', weight: 2 });
  if (!names.has('impact')) out.push({ id: uid(), name: 'Impact', weight: 1 });
  if (!names.has('horror')) out.push({ id: uid(), name: 'Horror', weight: 1 });
  if (!names.has('depth')) out.push({ id: uid(), name: 'Depth', weight: 2 });
  return out;
}

export function normalizeStore(doc) {
  if (!doc || typeof doc !== 'object') throw new Error('Not a tierlist backup.');
  if (!Array.isArray(doc.library)) throw new Error('Backup has no library array.');
  const blank = blankStore();
  const store = {
    ...blank,
    ...doc,
    version: STORAGE_VERSION,
    library: doc.library.map(normalizeItem),
    metrics: Array.isArray(doc.metrics) && doc.metrics.length
      ? ensureCoreMetrics(doc.metrics.map(m => ({ id: m.id || uid(), name: String(m.name || 'Metric'), weight: Number.isFinite(+m.weight) ? +m.weight : 1 })))
      : blank.metrics,
    vtags: Array.isArray(doc.vtags) && doc.vtags.length
      ? doc.vtags.filter(t => t && typeof t === 'object').map(t => ({
        ...t,
        label: String(t.label || 'Tag').slice(0, 64),
        color: /^#[0-9a-fA-F]{6}$/.test(String(t.color || '')) ? t.color : '#8A8A96',
      }))
      : blank.vtags,
    watchSites: Array.isArray(doc.watchSites) ? doc.watchSites : [],
    collections: Array.isArray(doc.collections) ? doc.collections : [],
    scales: Array.isArray(doc.scales) ? doc.scales : [],
    phases: Array.isArray(doc.phases) && doc.phases.length ? doc.phases : blank.phases,
    rankGen: doc.rankGen && typeof doc.rankGen === 'object' ? { ...blank.rankGen, ...doc.rankGen } : blank.rankGen,
    mainView: 'wall',
    theme: doc.theme === 'light' ? 'light' : 'dark',
    pillarPreset: ['balanced', 'critics', 'heart', 'meaning', 'custom'].includes(doc.pillarPreset) ? doc.pillarPreset : 'balanced',
    // Clean view is session state: ALWAYS starts on at load (owner requirement),
    // regardless of any previously saved value. Toggling off lasts until reload.
    cleanMode: true,
    posterDensity: ['s', 'm', 'l'].includes(doc.posterDensity) ? doc.posterDensity : 'm',
    wallPrefs: (() => {
      const p = (doc.wallPrefs && typeof doc.wallPrefs === 'object') ? doc.wallPrefs : {};
      const pick = (v, allowed, d) => (allowed.includes(v) ? v : d);
      const str = (v, d) => (typeof v === 'string' && v ? v : d);
      return {
        sort: pick(p.sort, ['added', 'overall', 'az', 'era'], 'added'),
        group: pick(p.group, ['none', 'era', 'status', 'category'], 'none'),
        type: str(p.type, 'all'), status: str(p.status, 'all'), era: str(p.era, 'all'), tag: str(p.tag, 'all'), nextOnly: p.nextOnly === true,
      };
    })(),
    pillarSharesCustom: (() => {
      const c = doc.pillarSharesCustom || {};
      const clamp = (v, d) => (Number.isFinite(+v) ? Math.max(0, Math.min(100, Math.round(+v))) : d);
      const out = { love: clamp(c.love, 50), craft: clamp(c.craft, 30), meaning: clamp(c.meaning, 20) };
      return (out.love + out.craft + out.meaning) > 0 ? out : { love: 50, craft: 30, meaning: 20 };
    })(),
    // Legacy TMDB key field is imported as-is; it never leaves the machine.
    apiKey: typeof doc.apiKey === 'string' ? doc.apiKey : '',
    integrations: cleanIntegrations(doc.integrations, doc),
    episodeBands: cleanEpisodeBands(doc.episodeBands),
  };
  delete store.exportedAt;
  // Legacy top-level secret spellings were folded into integrations above —
  // purge them (and any inert legacy Trakt credentials) from the live shape.
  for (const k of ['mdblistApiKey', 'tvdbApiKey', 'tvdbPin', 'aioStreamsBase']) delete store[k];
  for (const k of ['traktClientId', 'traktClientSecret', 'traktAccessToken', 'traktRefreshToken']) store[k] = '';
  store.traktTokenExpiry = 0;
  if (!store.activeScaleId && store.scales[0]) store.activeScaleId = store.scales[0].id;
  return store;
}
