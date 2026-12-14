// addTitle.js — search TMDB, pick one, it lands on the wall. No questions asked.
import { getState, saveNow } from './store.js';
import { tmdbGet, fetchTmdbById, fetchAllSeasonEpisodes } from './tmdb.js';
import { fetchAndApplyTvdbSplit } from './tvdb.js';
import { escapeHTML } from './util.js';
import { uid } from './migrate.js';

const $modal = () => document.getElementById('addModal');
const $input = () => document.getElementById('addSearchInput');
const $results = () => document.getElementById('addResults');
let debounced = null;

export function openAddTitle() {
  const modal = $modal();
  modal.hidden = false;
  $input().value = '';
  $results().innerHTML = '<p class="add-hint">Type a title. Movies and series.</p>';
  $input().focus();
}

export function closeAddTitle() {
  $modal().hidden = true;
}

export function bindAddTitle({ toast, onAdded }) {
  const modal = $modal();
  modal.querySelector('[data-close-add]').addEventListener('click', closeAddTitle);
  modal.addEventListener('click', (e) => { if (e.target === modal) closeAddTitle(); });
  modal.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    const f = [...modal.querySelectorAll('button:not([disabled]), input:not([disabled])')]
      .filter(el => el.offsetParent !== null || el === document.activeElement);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });

  $input().addEventListener('input', () => {
    clearTimeout(debounced);
    const q = $input().value.trim();
    if (q.length < 2) { $results().innerHTML = '<p class="add-hint">Keep typing…</p>'; return; }
    $results().innerHTML = '<p class="add-hint">Searching…</p>';
    debounced = setTimeout(() => searchAndPaint(q, toast, onAdded), 450);
  });
  $input().addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeAddTitle();
    if (e.key === 'Enter') { const first = $results().querySelector('.add-result'); first?.click(); }
  });
}

async function searchAndPaint(q, toast, onAdded) {
  try {
    const s = getState();
    // /search/multi covers films and series in one call; people are filtered out
    const data = await tmdbGet('/search/multi', { query: q, include_adult: 'false', page: '1' }, s);
    const hits = (data.results || [])
      .filter(r => r.media_type === 'movie' || r.media_type === 'tv')
      .sort((a, b) => (b.popularity || 0) - (a.popularity || 0))
      .slice(0, 12);
    if (!hits.length) { $results().innerHTML = '<p class="add-hint">Nothing found. Try fewer words.</p>'; return; }
    $results().innerHTML = hits.map(r => {
      const kind = r.media_type === 'movie' ? 'film' : 'series';
      const name = r.title || r.name || '';
      const year = (r.release_date || r.first_air_date || '').slice(0, 4);
      const img = r.poster_path ? `https://image.tmdb.org/t/p/w92${r.poster_path}` : '';
      const dupe = s.library.some(x => x.tmdbId === r.id);
      return `
        <button class="add-result ${dupe ? 'is-dupe' : ''}" data-kind="${r.media_type}" data-id="${r.id}" ${dupe ? 'disabled title="Already in your library"' : ''}>
          ${img ? `<img src="${escapeHTML(img)}" alt="" width="46" height="69" loading="lazy">` : '<span class="add-result-blank"></span>'}
          <span class="add-result-meta"><span class="add-result-title">${escapeHTML(name)}</span><span class="add-result-sub">${escapeHTML(year || '—')} · ${kind}${dupe ? ' · in your library already' : ''}</span></span>
          <span class="add-result-vote">${r.vote_average ? r.vote_average.toFixed(1) : ''}</span>
        </button>`;
    }).join('');
    $results().querySelectorAll('.add-result:not([disabled])').forEach(btn =>
      btn.addEventListener('click', () => addOne(btn.dataset.kind, +btn.dataset.id, toast, onAdded)));
  } catch (e) {
    $results().innerHTML = `<p class="add-hint">Search failed — ${escapeHTML(e.message)}</p>`;
  }
}

let adding = false;
async function addOne(kind, tmdbId, toast, onAdded) {
  // One add at a time: two fast clicks would both pass the dupe check
  // before either lands the title in the library.
  if (adding) return;
  adding = true;
  const s = getState();
  const buttons = [...$results().querySelectorAll('.add-result')];
  buttons.forEach(b => { b.disabled = true; });
  try {
    const full = await fetchTmdbById(tmdbId, kind, s);
    if (!full) return toast('Couldn’t fetch that title.');
    if (s.library.some(x => x.tmdbId === tmdbId)) return toast('Already in your library.');
    const item = {
      id: uid(),
      tmdbId: full.tmdbId,
      title: full.title,
      year: full.year,
      type: kind === 'movie' ? 'movie' : 'tv',
      overview: full.overview,
      altTitles: full.altTitles || [],
      image: full.image,
      backdrop: full.backdrop || '',
      genres: full.genres,
      tmdbStatus: full.tmdbStatus || '',
      addedAt: Date.now(),
      tags: [], scores: {}, weights: {}, vtags: [],
      watchSites: [], collections: [],
      pinned: false, pinAt: null, airingOverride: null,
      foggy: false, forgot: false, memoryEnjoyment: null,
      watchDate: '', watchStarted: '', watchFinished: '',
      note: '', review: '', rating: '',
      status: 'planning', progress: '', watched: false,
      watchNext: false, phaseId: null, score: null,
      era: '', category: kind === 'movie' ? 'live-action movie' : '', revolutionary: false, beyond: false,
      priority: null,
      // Rich metadata lands with the add (cached from the first second):
      imdbId: full.imdbId || '', tvdbId: full.tvdbId || null,
      seasons: full.seasons || [], episodes: {},
      trailerYoutube: full.trailerYoutube || '',
      runtimeMinutes: full.runtimeMinutes || null, tmdbVote: full.voteAverage ?? null,
      externalRatings: full.voteAverage !== null && full.voteAverage !== undefined ? { tmdb: Math.round(+full.voteAverage * 10) / 10 } : {},
      nextEpisode: null, mdblistRating: null, mdblistState: '', mdblistSyncedAt: '', mdblistRatingsAt: '',
      logoUrl: '', logoCheckedAt: '', anilist: null, screenshots: [], frameMeta: {}, frameTags: {},
    };
    if (kind === 'tv') {
      try { await fetchAllSeasonEpisodes(item, s); } catch { /* episode guide fills on next open */ }
      try { await fetchAndApplyTvdbSplit(item, s); } catch { /* TVDB split is a bonus grouping, never a blocker */ }
    }
    s.library.unshift(item);
    await saveNow();
    closeAddTitle();
    toast(`Added “${item.title}”`);
    onAdded(item.id);
  } catch (e) {
    toast('Couldn’t add that — ' + e.message);
  } finally {
    adding = false;
    // The modal is gone on success; on failure re-enable the list
    // (dupes stay disabled).
    buttons.forEach(b => { b.disabled = b.classList.contains('is-dupe'); });
  }
}


