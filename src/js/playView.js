// playView.js — the Play arcade (#/play): three small games over your own
// data. Guesses and progress live in module session state only — never in
// the store. The only writes are deliberate verdicts in the c Docket,
// through the same applyScoreInput + markMetricReviewed paths detail uses.
import { getState, saveSoon } from './store.js';
import { escapeHTML } from './util.js';
import { applyScoreInput, effWeight, effectiveOverall, givenOverall, formatGiven, pillarBreakdown, pillarOfMetric, parseRatingNumber } from './scoring.js';
import { markMetricReviewed } from './enrichProgress.js';
import { seanceDeck, seanceTruth, cDocketQueue } from './play.js';

const MODE_KEY = 'tierlist.play.mode';
let mode = (() => {
  try { return ['seance', 'docket'].includes(localStorage.getItem(MODE_KEY)) ? localStorage.getItem(MODE_KEY) : 'seance'; }
  catch { return 'seance'; }
})();
const today = () => new Date().toISOString().slice(0, 10);
let seance = null;
let docketSkipped = new Set();

const fmt = (n) => (n === null || n === undefined ? '—' : (+n).toFixed(1));
function visState(state) {
  return state.cleanMode !== false
    ? { ...state, library: (state.library || []).filter(i => !i.hideInClean) }
    : state;
}
function ensureSeance(s) {
  const date = today();
  if (!seance || seance.date !== date) {
    seance = { date, ids: seanceDeck(s, date).map(i => i.id), index: 0, cat: null, guess: 5, revealed: false, correct: 0, answered: 0 };
  }
  return seance;
}
function seanceHTML(s) {
  const g = ensureSeance(s);
  const byId = new Map((s.library || []).map(i => [i.id, i]));
  const item = byId.get(g.ids[g.index]);
  if (!g.ids.length) return `<section class="panel play-card"><h2>The Séance</h2><p class="you-lede">No titles with artwork yet — add a few posters and the Séance deals its first deck tomorrow (same five, all day).</p></section>`;
  if (!item || g.index >= g.ids.length) {
    return `<section class="panel play-card"><h2>The Séance</h2>
      <p class="you-lede">Deck complete — <strong>${g.correct} of ${g.answered}</strong> memories called right.</p>
      <p class="you-meta export-note">A new deck is dealt each calendar day. Foggy/forgot titles you recognized can be reopened any time — promotion out of the memory lane only ever happens by your hand in details.</p>
      <div class="panel-actions"><button class="btn btn-soft" type="button" data-seance-restart>Restart today’s deck</button><a class="btn btn-soft" href="#/you">Your stats</a></div></section>`;
  }
  const art = item.backdrop || item.image;
  const truth = seanceTruth(item, s);
  const catBtn = (id, label) => `<button type="button" class="btn ${g.cat === id ? 'btn-primary' : 'btn-soft'}" data-seance-cat="${id}" aria-pressed="${g.cat === id}">${label}</button>`;
  const truthValue = truth.value === null ? 'no from-memory score stored' : `${fmt(truth.value)}${truth.kind === 'scored' ? ' overall' : ' from memory'}`;
  const delta = truth.value !== null ? Math.abs(g.guess - truth.value) : null;
  return `<section class="panel play-card">
    <div class="play-head"><h2>The Séance</h2><span class="you-meta">card ${g.index + 1} of ${g.ids.length} · ${g.correct}/${g.answered} called right</span></div>
    <div class="seance-artwrap"><img class="seance-art${g.revealed ? ' is-revealed' : ''}" src="${escapeHTML(art)}" alt="" ${g.revealed ? '' : 'aria-hidden="true"'}></div>
    ${g.revealed ? `
      <p class="seance-truth"><strong>${escapeHTML(item.title)}</strong> — ${escapeHTML(truth.label)}${truth.value !== null ? ` · ${truthValue}` : ''}${delta !== null ? ` · your guess ${fmt(g.guess)} (off by ${fmt(delta)})` : ''}</p>
      ${truth.kind === 'scored' ? `<p class="you-meta">love ${fmt(truth.pillars.love)} · craft ${fmt(truth.pillars.craft)} · meaning ${fmt(truth.pillars.meaning)}</p>` : ''}
      <div class="panel-actions">
        <button class="btn btn-soft" type="button" data-open="${escapeHTML(item.id)}">Open details</button>
        <button class="btn btn-primary" type="button" data-seance-next>${g.index + 1 >= g.ids.length ? 'Finish deck' : 'Next card →'}</button>
      </div>` : `
      <p class="you-lede" style="margin-top:12px">Blind trial — call what this poster is to you, then guess how much you got from it in its day.</p>
      <div class="panel-actions seance-cats" role="group" aria-label="What is this title to you?">
        ${catBtn('foggy', 'Foggy — rewatch to rate')}${catBtn('forgot', 'Forgot — blank slate')}${catBtn('scored', 'I scored this')}
      </div>
      <label class="seance-guess"><span>How much did I get from it?</span>
        <input type="range" id="seanceGuess" min="0" max="10" step="0.5" value="${g.guess}" aria-label="Guessed score out of 10">
        <output id="seanceGuessOut" for="seanceGuess">${fmt(g.guess)}</output>
      </label>
      <div class="panel-actions"><button class="btn btn-primary" type="button" id="seanceReveal" ${g.cat ? '' : 'disabled'}>Reveal</button></div>`}
  </section>`;
}

function docketHTML(s) {
  const queue = cDocketQueue(s).filter(x => !docketSkipped.has(`${x.item.id}:${x.metric.id}`));
  if (!queue.length) {
    return `<section class="panel play-card"><h2>The c Docket</h2><p class="you-lede">No conflicted cells waiting. Any metric you mark <strong>c</strong> in a title’s details takes its place on the docket — and “keep c, on purpose” is a perfectly good verdict.</p></section>`;
  }
  const { item, metric } = queue[0];
  const others = (s.metrics || []).filter(m => m.id !== metric.id).map(m => {
    const v = item.scores?.[m.id];
    return `${m.name} ${v === undefined ? '—' : v}`;
  }).join(' · ');
  return `<section class="panel play-card">
    <div class="play-head"><h2>The c Docket</h2><span class="you-meta">${queue.length} conflicted cell${queue.length === 1 ? '' : 's'} waiting</span></div>
    <div class="docket-top">
      ${item.image ? `<img class="docket-poster" src="${escapeHTML(item.image)}" alt="" loading="lazy" onerror="this.style.display='none'">` : ''}
      <div>
        <h3 class="docket-title">${escapeHTML(item.title)}</h3>
        <p class="you-lede">You marked <strong>${escapeHTML(metric.name)}</strong> conflicted (×${escapeHTML(String(effWeight(item, metric)))})${item.note ? ` — “${escapeHTML(item.note)}”` : ''}</p>
        ${item.review ? `<p class="docket-review">${escapeHTML(item.review.slice(0, 240))}${item.review.length > 240 ? '…' : ''}</p>` : ''}
        <p class="you-meta export-note">Everything else on this title: ${escapeHTML(others)}</p>
        ${(() => { const p = pillarBreakdown(item, s.metrics); const pk = pillarOfMetric(metric); return `<p class="you-meta export-note">Behind the c: love ${fmt(p.love)} · craft ${fmt(p.craft)} · meaning ${fmt(p.meaning)} — ${escapeHTML(metric.name)} sits in ${pk}.</p>`; })()}
        <p class="docket-scores">Measured <strong>${fmt(effectiveOverall(item, s.metrics, s))}</strong> · Given <strong>${givenOverall(item) === null ? '—' : fmt(givenOverall(item))}</strong> <span class="you-meta">— your gut overall, side by side with the computed one</span></p>
      </div>
    </div>
    <div class="panel-actions">
      <button class="btn btn-primary docket-verdict" type="button" id="docketKeep">Keep c — on purpose</button>
      <input id="docketScore" type="text" inputmode="decimal" placeholder="0–10" aria-label="Score for ${escapeHTML(metric.name)}" style="width:84px">
      <button class="btn btn-primary docket-verdict" type="button" id="docketSet">Rule: set score</button>
      <input id="docketGiven" type="text" inputmode="decimal" placeholder="Given 0–10" aria-label="Your given overall score" style="width:104px">
      <button class="btn btn-soft" type="button" id="docketGivenSet">Set Given</button>
      <button class="btn btn-soft" type="button" id="docketBlank">Blank — not attempted</button>
      <button class="btn-link" type="button" id="docketSkip">Skip</button>
      <button class="btn-link" type="button" data-open="${escapeHTML(item.id)}">Open details</button>
    </div>
  </section>`;
}

export function renderPlay(state = getState()) {
  const s = visState(state);
  const tabs = [['seance', 'The Séance'], ['docket', 'The c Docket']]
    .map(([id, label]) => `<button type="button" class="btn ${mode === id ? 'btn-primary' : 'btn-soft'}" data-play-mode="${id}" aria-pressed="${mode === id}">${label}</button>`).join('');
  const body = mode === 'docket' ? docketHTML(s) : seanceHTML(s);
  return `<div class="masthead"><div><h1>Play</h1></div>
    <div class="masthead-stats"><div class="stat"><div class="k">Mode</div><div class="v">${mode === 'docket' ? 'c Docket' : 'Séance'}</div></div></div></div>
    <div class="panel-actions rank-tabs" role="group" aria-label="Play mode">${tabs}</div>
    ${body}
    <p class="you-meta export-note play-foot">Games over your own data. Guesses live only in this tab; the only writes are verdicts you click in the c Docket. Memory-lane titles are never scored by a game — the Séance only asks you to recognize them.</p>`;
}

export function bindPlay(root, { onOpen, toast } = {}) {
  const rerender = () => { root.innerHTML = renderPlay(); bindPlay(root, { onOpen, toast }); };
  const s0 = visState(getState());

  root.querySelectorAll('[data-play-mode]').forEach(b => b.addEventListener('click', () => {
    mode = b.dataset.playMode;
    try { localStorage.setItem(MODE_KEY, mode); } catch { /* private mode */ }
    rerender();
  }));
  root.querySelectorAll('[data-open]').forEach(b => b.addEventListener('click', () => onOpen(b.dataset.open)));

  // Séance
  const g = ensureSeance(s0);
  root.querySelectorAll('[data-seance-cat]').forEach(b => b.addEventListener('click', () => { g.cat = b.dataset.seanceCat; rerender(); }));
  const range = root.querySelector('#seanceGuess');
  range?.addEventListener('input', () => {
    g.guess = +range.value;
    const out = root.querySelector('#seanceGuessOut');
    if (out) out.textContent = fmt(g.guess);
  });
  root.querySelector('#seanceReveal')?.addEventListener('click', () => {
    const byId = new Map((s0.library || []).map(i => [i.id, i]));
    const item = byId.get(g.ids[g.index]);
    if (!item) return;
    const truth = seanceTruth(item, s0);
    g.answered++;
    if (g.cat === truth.kind) g.correct++;
    g.revealed = true;
    rerender();
  });
  root.querySelector('[data-seance-next]')?.addEventListener('click', () => {
    g.index++; g.cat = null; g.guess = 5; g.revealed = false;
    rerender();
  });
  root.querySelector('[data-seance-restart]')?.addEventListener('click', () => { seance = null; rerender(); });

  // c Docket
  const queue = cDocketQueue(s0).filter(x => !docketSkipped.has(`${x.item.id}:${x.metric.id}`));
  const cur = queue[0];
  if (cur) {
    const fresh = () => (visState(getState()).library || []).find(i => i.id === cur.item.id) || cur.item;
    const rule = (apply) => {
      const item = fresh();
      apply(item);
      docketSkipped.add(`${cur.item.id}:${cur.metric.id}`); // verdict given: advance, don't re-deal
      markMetricReviewed(item, cur.metric.id);
      saveSoon();
      toast?.('Verdict saved');
      rerender();
    };
    root.querySelector('#docketSet')?.addEventListener('click', () => {
      const v = (root.querySelector('#docketScore')?.value || '').trim();
      if (!v) return toast?.('Type a score 0–10 — or use Blank if it was never attempted.');
      const item = fresh();
      const before = item.scores?.[cur.metric.id];
      const kind = applyScoreInput(item, cur.metric.id, v);
      if (kind === 'ignore') { item.scores[cur.metric.id] = before; return toast?.('That is not a score — 0–10, c, or blank.'); }
      if (kind === 'conflicted') docketSkipped.add(`${cur.item.id}:${cur.metric.id}`);
      markMetricReviewed(item, cur.metric.id);
      saveSoon();
      toast?.('Verdict saved');
      rerender();
    });
    root.querySelector('#docketGivenSet')?.addEventListener('click', () => {
      const raw = (root.querySelector('#docketGiven')?.value || '').trim();
      const item = fresh();
      if (!raw) { item.rating = ''; }
      else {
        const n = parseRatingNumber(raw);
        if (n === null) return toast?.('Given needs a number 0–10 (blank clears it).');
        item.rating = formatGiven(n);
      }
      saveSoon();
      toast?.('Given saved');
      rerender();
    });
    root.querySelector('#docketKeep')?.addEventListener('click', () => rule(() => {}));
    root.querySelector('#docketBlank')?.addEventListener('click', () => rule(item => applyScoreInput(item, cur.metric.id, '')));
    root.querySelector('#docketSkip')?.addEventListener('click', () => { docketSkipped.add(`${cur.item.id}:${cur.metric.id}`); rerender(); });
  }
}
