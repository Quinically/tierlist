// rate.js — score the wall. Dense rows, one metric per column, Overall live.
import { getState, saveSoon } from './store.js';
import { itemOverall, applyScoreInput, pillarShares } from './scoring.js';
import { escapeHTML, setViewRefresh } from './util.js';

export function renderRate() {
  const s = getState();
  const allMetrics = s.metrics;
  const byName = (n) => allMetrics.find(m => (m.name || '').toLowerCase() === n);
  const loveM = byName('enjoyment'), meanM = byName('impact');
  const craftM = allMetrics.filter(m => m !== loveM && m !== meanM);
  const metrics = [...craftM, ...(loveM ? [loveM] : []), ...(meanM ? [meanM] : [])];
  const shares = pillarShares(s);
  const isScored = (i) => itemOverall(i, metrics, shares) !== null;
  const isMemory = (i) => i.foggy || i.forgot;
  const visLib = s.cleanMode !== false ? s.library.filter(i => !i.hideInClean) : s.library;
  const hiddenCount = s.library.length - visLib.length;
  const scored = visLib.filter(i => isScored(i));
  const unscored = visLib.filter(i => !isScored(i) && !isMemory(i));
  const memory = visLib.filter(isMemory);
  const sortByTitle = (a, b) => (a.title || '').localeCompare(b.title || '');

  const head = `
    <thead>
      <tr>
        <th rowspan="2" style="text-align:left">Title</th>
        <th class="pillar-head" colspan="${craftM.length}">Craft · ${Math.round(shares.craft * 100)}</th>
        ${loveM ? `<th class="pillar-head love">Love · ${Math.round(shares.love * 100)}</th>` : ''}
        ${meanM ? `<th class="pillar-head meaning">Meaning · ${Math.round(shares.meaning * 100)}</th>` : ''}
        <th rowspan="2">Overall</th>
      </tr>
      <tr>
        ${metrics.map(m => `<th data-metric="${escapeHTML(m.id)}" title="${escapeHTML(m.name)} — weight ×${m.weight}">${escapeHTML(shortName(m.name))}<span class="wt">×${m.weight}</span></th>`).join('')}
      </tr>
    </thead>`;

  const row = (item) => {
    const ov = itemOverall(item, metrics, shares);
    return `
      <tr data-id="${escapeHTML(item.id)}">
        <td class="titlecell">
          <button class="rate-title" data-open="${escapeHTML(item.id)}" title="Open details for ${escapeHTML(item.title)}">
            ${item.image
              ? `<img src="${escapeHTML(item.image)}" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'noposter'}))">`
              : `<span class="noposter"></span>`}
            <span>${escapeHTML(item.title)}${item.era ? ` <span class="you-meta">${escapeHTML(item.era)}</span>` : ''}</span>
          </button>
        </td>
        ${metrics.map(m => {
          const v = item.scores?.[m.id];
          const conflicted = typeof v === 'string' && /^c$/i.test(v);
          return `<td><input class="rate-input ${conflicted ? 'conflicted' : ''}" inputmode="decimal" autocomplete="off" data-metric="${escapeHTML(m.id)}" value="${escapeHTML(v ?? '')}" aria-label="${escapeHTML(item.title)} — ${escapeHTML(m.name)}"/></td>`;
        }).join('')}
        <td class="rate-overall" data-overall>${ov === null ? '—' : ov.toFixed(1)}</td>
      </tr>`;
  };

  const memoryRow = (item) => `
    <tr data-id="${escapeHTML(item.id)}">
      <td class="titlecell" colspan="${metrics.length + 2}">
        <button class="rate-title" data-open="${escapeHTML(item.id)}" title="Open details for ${escapeHTML(item.title)}">
          ${item.image
            ? `<img src="${escapeHTML(item.image)}" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'noposter'}))">`
            : `<span class="noposter"></span>`}
          <span>${escapeHTML(item.title)} — ${item.foggy ? 'foggy memory' : 'forgot'}${item.memoryEnjoyment != null ? ` · enjoyed ${escapeHTML(String(item.memoryEnjoyment))} from memory` : ''} · never gets an Overall</span>
        </button>
      </td>
    </tr>`;

  const section = (label, items) => items.length ? `
    <tr class="rate-section"><th colspan="${metrics.length + 2}">${label} · ${items.length}</th></tr>
    ${[...items].sort(sortByTitle).map(row).join('')}
  ` : '';
  const memorySection = memory.length ? `
    <tr class="rate-section"><th colspan="${metrics.length + 2}">Memory lane — rewatch before rating · ${memory.length}</th></tr>
    ${[...memory].sort(sortByTitle).map(memoryRow).join('')}
  ` : '';

  return `
    <div class="masthead" style="margin-bottom:10px">
      <h1>Rate</h1>
      <p class="hidden-count">love ${Math.round(shares.love * 100)} · craft ${Math.round(shares.craft * 100)} · meaning ${Math.round(shares.meaning * 100)}${unscored.length ? ' · <button type="button" class="btn-link" id="jumpUnscored">score next unscored ↓</button>' : ''}${hiddenCount ? ` · <strong>${hiddenCount} hidden by Clean view</strong>` : ''}</p>
    </div>
    <div class="rate-wrap">
      <table class="rate-table">
        ${head}
        <tbody id="rateBody">
          ${section('Not scored yet', unscored)}
          ${section('Scored', scored)}
          ${memorySection}
        </tbody>
      </table>
    </div>
    <p class="rate-legend"><strong>0–10</strong> per cell. Blank = not attempted, never punished. <strong>c</strong> = conflicted. <strong>-1</strong> clears a cell. <strong>Enjoyment</strong> and <strong>Impact</strong> are the love/meaning pillars (marked * in details). Overall recalculates as you type and saves itself. <strong>Enter</strong> moves to the next cell; <strong>arrow keys</strong> move across the grid.</p>
  `;
}

function shortName(name) {
  return name;
}

export function bindRate(root, { onOpen }) {
  // repaint overalls + weight labels in place (no scroll loss) when weights change
  const repaint = () => {
    const s = getState();
    root.querySelectorAll('tr[data-id]').forEach(tr => {
      const item = s.library.find(x => x.id === tr.dataset.id);
      if (!item) return;
      const cell = tr.querySelector('[data-overall]');
      if (cell) {
        const ov = itemOverall(item, s.metrics, pillarShares(s));
        cell.textContent = ov === null ? '—' : ov.toFixed(1);
      }
    });
    root.querySelectorAll('thead th[data-metric]').forEach((th) => {
      const m = s.metrics.find(x => x.id === th.dataset.metric);
      const wt = th.querySelector('.wt');
      if (wt && m) { wt.textContent = '×' + m.weight; th.title = `${m.name} — weight ×${m.weight}`; }
    });
  };
  setViewRefresh(repaint);
  root.querySelectorAll('.rate-input').forEach(input => {
    input.addEventListener('change', () => {
      const tr = input.closest('tr');
      const s = getState();
      const item = s.library.find(x => x.id === tr.dataset.id);
      if (!item) return;
      const beforeOv = itemOverall(item, s.metrics, pillarShares(s));
      const kind = applyScoreInput(item, input.dataset.metric, input.value);
      const conflicted = kind === 'conflicted';
      input.classList.toggle('conflicted', conflicted);
      if (kind === 'value') input.value = item.scores[input.dataset.metric];
      else if (kind === 'clear') input.value = '';
      else if (kind === 'ignore') input.value = item.scores[input.dataset.metric] ?? '';
      const ov = itemOverall(item, s.metrics, pillarShares(s));
      saveSoon();
      if ((beforeOv === null) !== (ov === null)) {
        // Crossed scored/unscored boundary: re-render so section counts stay honest, restore focus.
        root.innerHTML = renderRate();
        bindRate(root, { onOpen });
        const ni = root.querySelector(`tr[data-id="${CSS.escape(item.id)}"] [data-metric="${CSS.escape(input.dataset.metric)}"]`);
        if (ni) { ni.focus(); ni.select(); }
        return;
      }
      const cell = tr.querySelector('[data-overall]');
      if (cell) cell.textContent = ov === null ? '—' : ov.toFixed(1);
    });
    input.addEventListener('keydown', e => {
      const inputs = [...root.querySelectorAll('.rate-input')];
      const idx = inputs.indexOf(input);
      if (['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key)) {
        e.preventDefault();
        const cols = input.closest('tr')?.querySelectorAll('.rate-input').length || 1;
        const delta = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowDown' ? cols : -cols;
        const n = inputs[idx + delta];
        if (n) { n.focus(); n.select(); }
        return;
      }
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const n = inputs[idx + 1];
      if (n) { n.focus(); n.select(); } else input.blur();
    });
  });
  root.querySelectorAll('[data-open]').forEach(b => b.addEventListener('click', () => onOpen(b.dataset.open)));
  root.querySelector('#jumpUnscored')?.addEventListener('click', () => {
    const rows = [...root.querySelectorAll('#rateBody tr[data-id]')];
    const target = rows.find(tr => tr.querySelector('[data-overall]')?.textContent.trim() === '—');
    if (!target) return;
    const inputs = [...target.querySelectorAll('.rate-input')];
    const first = inputs.find(i => !i.value.trim()) || inputs[0];
    target.scrollIntoView({ block: 'center' });
    first?.focus();
    first?.select();
  });
}
