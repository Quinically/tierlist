// ranksView.js — the Ranks view: your library tiered on one taste scale at a
// time. All math lives in ranks.js (pure, tested); this file only paints it
// and remembers the chosen scale (localStorage UI preference, not library data).
import { getState } from './store.js';
import { buildRanks, SCALES, scaleById } from './ranks.js';
import { PILLAR_PRESETS, pillarShares } from './scoring.js';
import { escapeHTML } from './util.js';

const SCALE_KEY = 'tierlist.ranks.scale';
let currentScale = (() => {
  try { return scaleById(localStorage.getItem(SCALE_KEY) || 'overall').id; }
  catch { return 'overall'; }
})();

const fmt = (n) => (n === null || n === undefined ? '—' : (+n).toFixed(1));
const bandLabel = (t) => (t.tier === 'S' ? '9–10' : t.tier === 'F' ? 'below 3' : `${t.min}–${t.max}`);

function tileHTML({ item, score, overall }, scaleId) {
  const other = scaleId === 'overall' ? null : overall;
  return `<button type="button" class="rank-tile" data-open="${escapeHTML(item.id)}" title="Open details for ${escapeHTML(item.title)}">
    ${item.image
      ? `<img class="rank-poster" src="${escapeHTML(item.image)}" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'rank-poster rank-noposter'}))">`
      : `<span class="rank-poster rank-noposter"></span>`}
    <span class="rank-name">${escapeHTML(item.title)}${item.year ? ` <span class="rank-year">${escapeHTML(String(item.year))}</span>` : ''}</span>
    <span class="rank-score">${fmt(score)}${other !== null && other !== undefined ? ` <span class="rank-ov">overall ${fmt(other)}</span>` : ''}</span>
  </button>`;
}

export function renderRanks(state = getState()) {
  const visState = state.cleanMode !== false
    ? { ...state, library: (state.library || []).filter(i => !i.hideInClean) }
    : state;
  const d = buildRanks(visState, currentScale);
  const shares = pillarShares(state);
  const preset = PILLAR_PRESETS[state.pillarPreset] || PILLAR_PRESETS.balanced;
  const sharesNote = currentScale === 'overall'
    ? ` Blended ${Math.round(shares.love * 100)}/${Math.round(shares.craft * 100)}/${Math.round(shares.meaning * 100)} (${escapeHTML(preset.label)} preset — change it in Settings).`
    : '';

  const tabs = SCALES.map(s =>
    `<button type="button" class="btn ${s.id === currentScale ? 'btn-primary' : 'btn-soft'}" data-scale="${s.id}" aria-pressed="${s.id === currentScale}">${escapeHTML(s.label)}</button>`).join('');

  const board = d.tiers.map(t => `
    <section class="rank-tier rank-tier-${t.tier.toLowerCase()}">
      <div class="rank-rail">
        <div class="rank-letter">${t.tier}</div>
        <div class="rank-band">${bandLabel(t)}<span>${t.count} title${t.count === 1 ? '' : 's'}${t.avg !== null ? ` · avg ${fmt(t.avg)}` : ''}</span></div>
      </div>
      <div class="rank-row">
        ${t.items.length ? t.items.map(x => tileHTML(x, currentScale)).join('') : `<p class="rank-empty">No titles at this level on the ${escapeHTML(d.scale.label)} scale.</p>`}
      </div>
    </section>`).join('');

  const unscored = d.unscored.length ? `
    <section class="panel">
      <h2>Not scored on ${escapeHTML(d.scale.label)}</h2>
      <p class="you-lede">${d.unscored.length} title${d.unscored.length === 1 ? '' : 's'} with no ${escapeHTML(d.scale.label)} score yet. Blank is never punished — these simply have no tier here. Click one to open it.</p>
      <div class="rank-unscored">${d.unscored.map(i =>
        `<button type="button" class="rank-chip" data-open="${escapeHTML(i.id)}" title="Open details for ${escapeHTML(i.title)}">${escapeHTML(i.title)}${i.year ? ` <span class="rank-year">${escapeHTML(String(i.year))}</span>` : ''}</button>`).join('')}</div>
    </section>` : '';

  const emptyLib = !visState.library?.length;

  return `
    <div class="masthead">
      <div><h1>Ranks</h1></div>
      <div class="masthead-stats">
        <div class="stat"><div class="k">Scale</div><div class="v">${escapeHTML(d.scale.label)}</div></div>
        <div class="stat"><div class="k">Tiered</div><div class="v">${d.scored}</div></div>
        <div class="stat"><div class="k">Avg</div><div class="v">${fmt(d.avg)}</div></div>
        <div class="stat"><div class="k">Median</div><div class="v">${fmt(d.median)}</div></div>
      </div>
    </div>
    <div class="panel-actions rank-tabs" role="group" aria-label="Taste scale">${tabs}</div>
    <p class="you-lede rank-desc">${escapeHTML(d.scale.desc)}${sharesNote} Bands are fixed: S 9–10 · A 8–9 · B 7–8 · C 5–7 · D 3–5 · F below 3.${d.top ? ` Top on this scale: <strong>${escapeHTML(d.top.item.title)}</strong> (${fmt(d.top.score)}).` : ''}</p>
    ${emptyLib
      ? `<section class="panel"><p class="rank-empty">No titles yet — add some from the wall (+ Add), then they tier themselves here as you score them.</p></section>`
      : `<div class="rank-board">${board}</div>`}
    ${unscored}
    <p class="you-meta rank-foot">${d.memory} title${d.memory === 1 ? '' : 's'} in the memory lane (foggy / forgot) get no tier on any scale — no Overall, no tier, ever. Rewatch before rating. External platform scores never feed these scales.</p>`;
}

export function bindRanks(root, { onOpen }) {
  root.querySelectorAll('[data-scale]').forEach(b => b.addEventListener('click', () => {
    currentScale = b.dataset.scale;
    try { localStorage.setItem(SCALE_KEY, currentScale); } catch { /* private mode */ }
    root.innerHTML = renderRanks();
    bindRanks(root, { onOpen });
  }));
  root.querySelectorAll('[data-open]').forEach(b => b.addEventListener('click', () => onOpen(b.dataset.open)));
}
