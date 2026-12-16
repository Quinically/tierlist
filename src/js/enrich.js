// enrich.js — the one-time enrichment setup (#/enrich, deliberately off-nav:
// reached from Settings, the empty library, or a direct link).
//
// One question at a time, metric by metric, title by title. The semantics
// that make this safe to rush through: a number, 'c' (conflicted) and empty
// are all legitimate answers. Empty only means "this title never attempted
// that thing" — once asked, a metric is reviewed either way, and blank is
// never punished anywhere else in the app. Answers save after every
// question (saveSoon) and the flow re-renders in place.
import { getState, saveSoon } from './store.js';
import { escapeHTML } from './util.js';
import {
  enrichStats, enrichable, isItemEnriched, pendingMetrics, markMetricReviewed,
  ensureEnrich, isMetricReviewed, mediaKind, mediaLabel,
} from './enrichProgress.js';
import { itemOverall, pillarShares, effectiveOverall, parseScoreInput, applyScoreInput } from './scoring.js';
import { openAddTitle } from './addTitle.js';

// ---------------------------------------------------------------------------
// The question matrix, keyed by metric name (lowercased, non-letters dropped,
// so "Re-watch" lands on `rewatch`). Each entry gets a small context built
// from the title — its media kind and genres — and returns the question as
// it's asked and a short "what this means / how to judge it" line. A graceful
// generic fallback covers metrics added later; the wizard never hardcodes
// to this list.
// ---------------------------------------------------------------------------

const MATRIX = {
  story: {
    q: () => 'How was the story?',
    why: () => 'What happens, in what order — and whether the turns feel earned rather than bolted on. A sad or downbeat ending can still be a strong story; judge the shape of it, not whether you wanted that outcome.',
  },
  characters: {
    q: () => 'How were the characters?',
    why: () => 'The people you spent the time with: whether they have wants of their own, contradict themselves, and change — or convincingly refuse to. Thin characters are no crime in a plot- or puzzle-driven piece; score what\u2019s actually there.',
  },
  music: {
    q: () => 'How was the music?',
    why: () => 'Score, songs and needle drops — whether the music lifts scenes, keeps a motif you remember afterwards, or just fills the gaps. Leave it empty if the title is essentially unscored.',
  },
  vibes: {
    q: () => 'How were the vibes?',
    why: () => 'The feeling it leaves in the room, and whether it sustains one tone honestly — cosy, grim, electric, melancholy. Trust your gut here: consistency matters more than intensity, and a calm vibe can be a strong one.',
  },
  rewatch: {
    q: (c) => (c.film ? 'Would you rewatch it?' : 'Would you watch it again from the start?'),
    why: () => 'Not \u201Cwas it good once\u201D — is there pleasure left in it? Comfort, details you missed, scenes you\u2019d replay. A great one-off epic can honestly score low here without being punished anywhere else.',
  },
  animation: {
    q: (c) => (c.animated ? 'How was the animation?' : 'How did it look on screen?'),
    why: (c) => {
      if (c.kind === 'anime') return 'Movement first: how bodies, fights and weather actually move, how consistent it stays episode to episode, and whether the big sequences earn their sakuga. The frame should be composed, not just filled — stills should hold up.';
      if (c.animated) return 'Movement first: how bodies and action actually move, how consistent it stays throughout, and whether the peak sequences get the budget they deserve. The frame should be composed, not just filled.';
      return 'This one isn\u2019t animated, so read Animation as visual craft: effects, camera work and staging. Leave it empty if you keep this score strictly for animated titles — blank costs the title nothing.';
    },
  },
  humor: {
    q: () => 'How was the humor?',
    why: (c) => (c.genres.has('comedy')
      ? 'The jokes and the timing: whether the funny parts land in the moment, and whether the comedy stays in character instead of stopping the story for a bit.'
      : 'Whether the jokes land and the timing works — or leave it empty if it never tried to be funny. A grim drama is not failed comedy, and blank costs it nothing.'),
  },
  romance: {
    q: () => 'How was the romance?',
    why: (c) => (c.genres.has('romance')
      ? 'Chemistry and arc: whether the two people actually change each other, and whether the romantic beats are earned by the scenes that come before them.'
      : 'The chemistry and the arc between them — or leave it empty if there\u2019s no romance to judge. A tacked-on love interest doesn\u2019t need a punishment score.'),
  },
  world: {
    q: () => 'How was the world?',
    why: () => 'The setting as a place: its rules, its history and its lived-in detail, and whether being there feels specific rather than generic. That applies whether it\u2019s a fantasy realm or one convincing apartment block.',
  },
  grip: {
    q: (c) => 'How gripping was it?',
    why: (c) => (c.film
      ? 'Whether it held you from the first scene to the last — momentum, tension, and not wanting to pause. A slow burn can grip hard if every scene tightens something.'
      : 'Whether it held you, scene to scene and — just as much — episode to episode. Cliffhangers help, but so does simply making you want to know what happens next.'),
  },
  depth: {
    q: () => 'How much depth was there?',
    why: () => 'Things under the surface: themes it actually works through, ideas you\u2019re still turning over afterwards, details that change meaning on a second look. Twistiness alone isn\u2019t depth.',
  },
  horror: {
    q: () => 'How was the horror?',
    why: (c) => (c.genres.has('horror')
      ? 'Dread and scares, in whatever register it works in — quiet unease, shock, or gore. Judge whether it got under your skin, not how loud it was.'
      : 'Whether it unsettles or scares you, if it tries. Leave it empty if it never aimed to frighten anyone — suspense in a thriller isn\u2019t failed horror.'),
  },
  enjoyment: {
    q: () => 'How much did you enjoy it?',
    why: () => 'Pure pleasure, craft aside — the gut answer, and the love pillar. A flawed favourite can still score high here, and a well-made title you simply didn\u2019t enjoy can honestly score low.',
  },
  impact: {
    q: () => 'How much did it stay with you?',
    why: () => 'Meaning, not quality: whether it\u2019s still in your head weeks later, changed how you see something, or you\u2019d press it on one specific person. This is the meaning pillar — quiet impact counts.',
  },
};

// A few obvious aliases, so a renamed metric still gets its tailored wording.
const MATRIX_ALIASES = {
  character: 'characters',
  soundtrack: 'music',
  sound: 'music',
  visuals: 'animation',
  visual: 'animation',
  art: 'animation',
  humour: 'humor',
  comedy: 'humor',
  rewatchability: 'rewatch',
  replayvalue: 'rewatch',
  atmosphere: 'vibes',
  tension: 'grip',
  pacing: 'grip',
  meaning: 'impact',
  worldbuilding: 'world',
  setting: 'world',
  plot: 'story',
};

const compactName = (name) => String(name || '').toLowerCase().replace(/[^a-z]/g, '');

function questionFor(item, metric) {
  const kind = mediaKind(item);
  const ctx = {
    kind,
    item,
    film: kind === 'film' || kind === 'animated film',
    animated: kind === 'anime' || kind === 'animated series' || kind === 'animated film',
    genres: new Set((item?.genres || []).map(g => String(g).toLowerCase())),
  };
  const key = compactName(metric?.name);
  const entry = MATRIX[key] || MATRIX[MATRIX_ALIASES[key] || ''] || null;
  if (entry) return { q: entry.q(ctx), why: entry.why(ctx) };
  const name = String(metric?.name || 'this').trim() || 'this';
  return {
    q: `How was the ${name.toLowerCase()}?`,
    why: `Your ${name} score, in your own terms. Judge only what this ${mediaLabel(item)} actually attempted — if it never tried, leave it empty; blank never counts against it.`,
  };
}

// ---------------------------------------------------------------------------
// Flow state. Module-level so it survives rerender() (which re-calls
// renderEnrich), but it only ever stores ids — items and metrics are looked
// up fresh from the store on every render, so a background sync can never
// leave the wizard holding stale objects.
//   flow = { review, flat: [{itemId, metricId}], index, mode }
// mode: 'question' | 'itemDone' | 'finale'
// ---------------------------------------------------------------------------

let flow = null;

// Leaving the route by any link (Leave, sidebar, finale links) ends the
// flow: coming back to #/enrich should land on the entry screen with a
// Continue button, not mid-question. Registered once; the wizard's own
// buttons are <button>s, so only real exits match.
let exitResetBound = false;
function bindExitReset() {
  if (exitResetBound) return;
  exitResetBound = true;
  document.addEventListener('click', (e) => {
    if (!flow) return;
    if (e.target.closest?.('a[href^="#/"]')) flow = null;
  });
}

const findItem = (s, id) => (s.library || []).find(i => i.id === id) || null;
const findMetric = (s, id) => (s.metrics || []).find(m => m.id === id) || null;

// Which titles the setup asks about. Planning/unwatched titles are left out
// unless the owner opts in. This is a UI preference, not library data, so it
// lives in localStorage instead of the JSON file.
const SCOPE_KEY = 'tierlist.enrich.includeAll';
const includeAllTitles = () => { try { return localStorage.getItem(SCOPE_KEY) === '1'; } catch { return false; } };
const setIncludeAllTitles = (on) => { try { localStorage.setItem(SCOPE_KEY, on ? '1' : '0'); } catch { /* private mode */ } };
const inScope = (item) => enrichable(item) && (includeAllTitles() || item.status !== 'planning');

function startFlow(review, fromId = null) {
  const s = getState();
  const metrics = s.metrics || [];
  if (!metrics.length) return false;
  let segment;
  if (review) {
    segment = (s.library || []).filter(enrichable);
    if (fromId) {
      const at = segment.findIndex(i => i.id === fromId);
      if (at > 0) segment = segment.slice(at);
    }
  } else {
    // Queue in library order, starting at the chosen title (or the first
    // pending one). Titles before it wait; nothing wraps around.
    const pending = (s.library || []).filter(i => inScope(i) && !isItemEnriched(i, metrics));
    if (!pending.length) return false;
    const from = fromId ? pending.findIndex(i => i.id === fromId) : 0;
    segment = pending.slice(Math.max(0, from));
  }
  const flat = [];
  for (const item of segment) {
    const asked = review ? metrics : pendingMetrics(item, metrics);
    for (const m of asked) flat.push({ itemId: item.id, metricId: m.id });
  }
  if (!flat.length) return false;
  flow = { review: !!review, flat, index: 0, mode: 'question', skipped: false };
  return true;
}

// "Haven't watched it": that is a real answer, not a deferral. Record every
// open question for this title as reviewed (values untouched) so it counts as
// complete and the queue moves on; the writing screen follows for what you
// know. Review enrichment can ask again once you have watched it.
function skipTitle() {
  if (!flow || flow.mode !== 'question') return false;
  const s = getState();
  const itemId = flow.flat[flow.index]?.itemId;
  const item = findItem(s, itemId);
  let i = flow.index;
  while (i < flow.flat.length && flow.flat[i].itemId === itemId) i++;
  if (item) {
    for (const m of pendingMetrics(item, s.metrics)) markMetricReviewed(item, m.id);
    const e = ensureEnrich(item);
    e.doneAt = isItemEnriched(item, s.metrics) ? (e.doneAt || new Date().toISOString()) : '';
    saveSoon();
  }
  flow.index = i;
  flow.mode = 'itemDone';
  flow.skipped = true;
  return true;
}

function currentEntry(s) {
  if (!flow || flow.mode !== 'question') return null;
  const e = flow.flat[flow.index];
  if (!e) return null;
  const item = findItem(s, e.itemId);
  const metric = findMetric(s, e.metricId);
  return item && metric ? { ...e, item, metric } : null;
}

function completedEntry(s) {
  if (!flow || flow.mode !== 'itemDone') return null;
  const e = flow.flat[flow.index - 1];
  if (!e) return null;
  const item = findItem(s, e.itemId);
  return item ? { ...e, item } : null;
}

// Validate the flow against the live store; anything dangling resets to the
// entry screen rather than rendering a broken question.
// Each new screen starts at the top — the poster and question are the
// first thing seen, even if the previous card ended below the fold.
function scrollToTop(root) {
  try { root.scrollTop = 0; } catch { /* noop */ }
  try { window.scrollTo(0, 0); } catch { /* noop */ }
  try { document.querySelector('.content-col')?.scrollTo(0, 0); } catch { /* noop */ }
}

function flowIsLive(s) {
  if (!flow) return false;
  if (!flow.flat.length) { flow = null; return false; }
  if (flow.mode === 'finale') {
    if (!findItem(s, flow.flat[0].itemId)) { flow = null; return false; }
    return true;
  }
  const live = flow.mode === 'itemDone' ? completedEntry(s) : currentEntry(s);
  if (!live) { flow = null; return false; }
  return true;
}

function segmentIds(f) {
  const ids = [];
  for (const e of f.flat) if (!ids.includes(e.itemId)) ids.push(e.itemId);
  return ids;
}

function itemPosition(f, itemId) {
  const mine = f.flat.filter(e => e.itemId === itemId);
  // Position within this title's segment, from the flat list directly.
  // In itemDone the index already points past this title, at its last entry.
  const at = f.mode === 'itemDone' ? f.index - 1 : f.index;
  let seen = -1;
  for (let i = 0; i < f.flat.length; i++) {
    if (f.flat[i].itemId !== itemId) continue;
    seen++;
    if (i === at) return { n: seen + 1, total: mine.length };
  }
  return { n: mine.length, total: mine.length };
}

// Progress for the meter. Normal flow reports the library truth (titles
// fully enriched, via enrichStats). A review pass reports how far through
// the pass you are, since the library counts are already complete there.
function flowProgress(s) {
  const st = enrichStats(s.library, s.metrics);
  if (!flow || !flow.review) {
    return { done: st.done, total: st.items, pct: st.pct, lib: st };
  }
  const ids = segmentIds(flow);
  const idx = Math.min(flow.index, flow.flat.length - 1);
  const curId = flow.flat[idx]?.itemId;
  const pos = Math.max(0, ids.indexOf(curId));
  // In itemDone the index already points at the NEXT title's first entry, so
  // the reviewed count is `pos` (not pos+1) unless the pass is finished.
  const done = flow.mode === 'finale' ? ids.length
    : flow.mode === 'itemDone' ? (flow.index >= flow.flat.length ? ids.length : pos)
    : pos;
  return {
    done, total: ids.length,
    pct: ids.length ? Math.round(done / ids.length * 100) : 0,
    lib: st,
  };
}

function afterAnswer() {
  const answered = flow.flat[flow.index];
  flow.index += 1;
  const lastOfItem = flow.index >= flow.flat.length || flow.flat[flow.index].itemId !== answered.itemId;
  flow.mode = lastOfItem ? 'itemDone' : 'question';
}

function goBack() {
  if (!flow) return false;
  if (flow.mode === 'itemDone' && flow.index > 0) {
    flow.index -= 1;
    flow.mode = 'question';
    flow.skipped = false;
    return true;
  }
  if (flow.mode === 'question' && flow.index > 0) {
    flow.index -= 1;
    return true;
  }
  return false;
}

function goNextFromDone() {
  if (!flow) return;
  flow.skipped = false;
  flow.mode = flow.index >= flow.flat.length ? 'finale' : 'question';
}

// ---------------------------------------------------------------------------
// Shared fragments
// ---------------------------------------------------------------------------

const scoreText = (item, metricId) => {
  const v = item?.scores?.[metricId];
  return v === undefined || v === null ? '' : String(v);
};

function posterHTML(item) {
  if (item.image) {
    return `<img class="enrich-poster" src="${escapeHTML(item.image)}" alt="" />`;
  }
  return `<div class="enrich-poster enrich-poster-fallback" aria-hidden="true">${escapeHTML(item.title || '')}</div>`;
}

function progressTopHTML(s) {
  const p = flowProgress(s);
  const pct = Math.max(0, Math.min(100, p.pct || 0));
  return `
    <div class="enrich-top">
      <p class="enrich-progress-meta"><span class="enrich-progress-num">${p.done}</span> of ${p.total} titles enriched</p>
      <a class="btn-link enrich-leave" href="#/wall" id="enrichLeave">Leave</a>
    </div>
    <div class="enrich-meter" role="progressbar" aria-label="Enrichment progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}">
      <span class="enrich-meter-fill" style="width:${pct}%"></span>
    </div>`;
}

function meterHTML(done, total, label) {
  const pct = total ? Math.round(done / total * 100) : 0;
  return `
    <div class="enrich-meter enrich-meter-entry" role="progressbar" aria-label="${escapeHTML(label)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}">
      <span class="enrich-meter-fill" style="width:${pct}%"></span>
    </div>`;
}

function titleRowHTML(item, metaTail) {
  const meta = [item.year || '—', mediaLabel(item), metaTail].filter(Boolean).join(' · ');
  return `
    <div class="enrich-title-row">
      ${posterHTML(item)}
      <div class="enrich-title-text">
        <p class="enrich-title-name">${escapeHTML(item.title || 'Untitled')}</p>
        <p class="enrich-title-meta">${escapeHTML(meta)}</p>
      </div>
    </div>`;
}

// ---------------------------------------------------------------------------
// Entry screen
// ---------------------------------------------------------------------------

function renderEntry(s) {
  const st = enrichStats(s.library, s.metrics);
  const hasMetrics = (s.metrics || []).length > 0;
  const lede = `One question at a time, metric by metric, with a line on what each score means. Empty means the title never attempted it — that costs it nothing. <strong>c</strong> means conflicted. Answers save as you go.`;

  let panel;
  if (st.items === 0) {
    const onlyMemory = (s.library || []).length > 0;
    panel = `
      <section class="panel">
        <h2>${onlyMemory ? 'Nothing to enrich yet' : 'Start your library'}</h2>
        <p>${onlyMemory
          ? 'Your titles here are all foggy or forgotten — they stay in memory lane and never get these questions. Enrichment asks about everything else.'
          : 'Enrichment starts once there are titles to ask about: add the ones you\u2019ve watched, then come back for one short question at a time.'}</p>
        <p>Each question is a single metric — a number, <strong>c</strong> for conflicted, or empty when a title never attempted that thing. Empty is a real answer here, never a punishment.</p>
        <div class="panel-actions">
          <button class="btn btn-primary" type="button" id="enrichAdd">Add the titles you\u2019ve watched</button>
          <a class="btn-link" href="#/settings">Restore a backup instead</a>
        </div>
      </section>`;
  } else if (st.remaining === 0) {
    panel = `
      <section class="panel">
        <h2>Progress</h2>
        <p><strong>All ${st.items} titles</strong> are fully enriched — ${st.metricsDone} of ${st.metricsTotal} answers reviewed.</p>
        ${meterHTML(st.done, st.items, 'Titles fully enriched')}
        <div class="panel-actions">
          <button class="btn btn-primary" type="button" id="enrichReview" ${hasMetrics ? '' : 'disabled'}>Review enrichment</button>
          <button class="btn btn-soft" type="button" id="enrichAddMore">Add more titles</button>
          <a class="btn-link" href="#/wall">Back to the wall</a>
        </div>
        <p class="you-meta enrich-entry-note">Review starts again from the first title with your answers filled in. Changing nothing is fine — blank and <strong>c</strong> answers stay exactly as they are.</p>
      </section>`;
  } else {
    const includeAll = includeAllTitles();
    const planned = (s.library || []).filter(i => enrichable(i) && i.status === 'planning').length;
    const pendingList = (s.library || []).filter(i => inScope(i) && !isItemEnriched(i, s.metrics));
    const scopeLeft = pendingList.length;
    const label = st.done === 0
      ? 'Start enriching'
      : `Continue · ${scopeLeft} left`;
    panel = `
      <section class="panel">
        <h2>Progress</h2>
        <p><strong>${st.done} of ${st.items} titles</strong> fully enriched · ${st.remaining} to go · ${st.metricsDone} of ${st.metricsTotal} questions answered.</p>
        ${meterHTML(st.done, st.items, 'Titles fully enriched')}
        ${planned ? `<label class="enrich-scope"><input type="checkbox" id="enrichIncludeAll" ${includeAll ? 'checked' : ''}/> <span>Include ${planned} planned ${planned === 1 ? 'title' : 'titles'} you haven\u2019t watched yet</span></label>` : ''}
        ${pendingList.length > 1 ? `<label class="enrich-startat"><span>Start from</span>
          <select class="select" id="enrichStartAt">${pendingList.map((i, idx) => `<option value="${escapeHTML(i.id)}" ${idx === 0 ? 'selected' : ''}>${escapeHTML(i.title)}${i.year ? ` \u00b7 ${escapeHTML(String(i.year))}` : ''}</option>`).join('')}</select>
        </label>` : ''}
        <div class="panel-actions">
          <button class="btn btn-primary" type="button" id="enrichStart" ${hasMetrics ? '' : 'disabled'}>${escapeHTML(label)}</button>
          <button class="btn btn-soft" type="button" id="enrichAddMore">Add more titles</button>
          <a class="btn-link" href="#/wall">Back to the wall</a>
        </div>
      </section>`;
  }

  return `
    <div class="settings-wrap enrich-wrap">
      <p class="kicker">setup</p>
      <h1>Enrich</h1>
      <p class="settings-lede">${lede}</p>
      ${panel}
    </div>`;
}

// ---------------------------------------------------------------------------
// Question screen
// ---------------------------------------------------------------------------

function renderQuestion(s) {
  const cur = currentEntry(s);
  if (!cur) return renderEntry(s);
  const { item, metric } = cur;
  const { q, why } = questionFor(item, metric);
  const here = itemPosition(flow, item.id);
  const ovNow = effectiveOverall(item, s.metrics, s);
  const value = scoreText(item, metric.id);
  const hasScore = value !== '';
  const reviewedBefore = isMetricReviewed(item, metric.id);
  const isLastOfItem = flow.index + 1 >= flow.flat.length
    || flow.flat[flow.index + 1].itemId !== item.id;

  const hints = [`0–10, decimals welcome — or <strong>c</strong> when you\u2019re torn. Enter continues.`];
  if (hasScore && !flow.review) {
    hints.push(`You already have <strong>${escapeHTML(value)}</strong> saved here: Enter keeps it, and \u201CDidn\u2019t attempt it\u201D only marks the question reviewed.`);
  } else if (hasScore && flow.review) {
    hints.push(`Saved: <strong>${escapeHTML(value)}</strong> — clear the field and press Enter to remove it.`);
  } else if (reviewedBefore) {
    hints.push('You left this empty before — Enter keeps it empty.');
  }

  const chips = Array.from({ length: 11 }, (_, n) => {
    const selected = hasScore && !/c/i.test(value) && Number(value) === n;
    return `<button type="button" class="enrich-chip${selected ? ' is-selected' : ''}" data-chip="${n}" aria-pressed="${selected}" aria-label="Score ${n}">${n}</button>`;
  }).join('');

  return `
    <div class="settings-wrap enrich-wrap">
      ${progressTopHTML(s)}
      ${titleRowHTML(item, `Question ${here.n} of ${here.total}`)}
      <section class="panel enrich-card">
        <p class="enrich-metric-label">${escapeHTML(metric.name)}<span class="enrich-live-ov">overall <b>${ovNow === null ? '\u2014' : ovNow.toFixed(1)}</b></span></p>
        <h1 class="enrich-question">${escapeHTML(q)}</h1>
        <p class="enrich-why">${escapeHTML(why)}</p>
        <p class="enrich-scale" aria-label="Scale">
          <span><b>0–3</b> didn\u2019t land</span>
          <span><b>4–6</b> solid</span>
          <span><b>7–8</b> strong</span>
          <span><b>9–10</b> all-timer</span>
        </p>
        <form id="enrichForm" novalidate>
          <div class="enrich-answer">
            <div class="enrich-field">
              <label for="enrichInput">Your score</label>
              <input
                id="enrichInput"
                class="enrich-input${value === 'c' ? ' conflicted' : ''}"
                type="text" inputmode="decimal" autocomplete="off" spellcheck="false"
                value="${escapeHTML(value)}"
                placeholder="—"
                aria-describedby="enrichHint"
              />
            </div>
            <p class="enrich-hint" id="enrichHint">${hints.join(' ')}</p>
          </div>
          <div class="enrich-chips" role="group" aria-label="Quick scores, 0 to 10">${chips}</div>
          <p class="enrich-error" id="enrichError" role="alert" hidden></p>
          <div class="enrich-actions">
            <button class="btn btn-soft" type="button" id="enrichBack" ${flow.index === 0 ? 'disabled' : ''}>\u2190 Back</button>
            <div class="enrich-actions-right">
              <button class="btn btn-soft" type="button" id="enrichSkip">Didn\u2019t attempt it · leave empty</button>
              <button class="btn btn-soft enrich-conflicted-btn" type="button" id="enrichConflicted" aria-pressed="${value === 'c'}">Conflicted (c)</button>
              <button class="btn btn-primary" type="submit" id="enrichContinue">${isLastOfItem ? 'Finish title' : 'Continue'}</button>
            </div>
          </div>
          <p class="enrich-keys">Enter continue · \u2190 back · Esc leave
            <button class="btn-link enrich-skip-title" type="button" id="enrichSkipTitle">Can\u2019t judge the rest? Finish it \u2192</button>
          </p>
        </form>
      </section>
    </div>`;
}

// ---------------------------------------------------------------------------
// Item completion + finale
// ---------------------------------------------------------------------------

const CHECK_SVG = `<svg class="enrich-check" viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 12.5l5 5L19.5 7"/></svg>`;

function renderItemDone(s) {
  const done = completedEntry(s);
  if (!done) return renderEntry(s);
  const { item } = done;
  const skipped = !!flow.skipped;
  const p = flowProgress(s);
  const ov = effectiveOverall(item, s.metrics, s);
  const hasNext = flow.index < flow.flat.length;
  const counts = flow.review
    ? `<strong>${p.done} of ${p.total}</strong> titles reviewed in this pass`
    : `<strong>${p.done} of ${p.total}</strong> titles fully enriched · ${Math.max(0, p.total - p.done)} left`;
  const recap = skipped ? '' : (s.metrics || []).map(m => {
    const v = scoreText(item, m.id);
    const label = v === '' ? '—' : v;
    const cls = v === 'c' ? ' is-conflicted' : '';
    return `<span class="enrich-recap-item${cls}">${escapeHTML(m.name)} <b>${escapeHTML(label)}</b></span>`;
  }).join('');

  // The writing step: reachable after every title, and the landing spot when
  // a title is skipped because it hasn't been watched. Lives on the item so
  // the detail modal sees the same words.
  const writeBox = `
        <div class="enrich-write">
          <p class="enrich-write-head">Write it down <span>optional · saves as you type</span></p>
          <div class="field">
            <label for="enrichNote">One-liner</label>
            <input id="enrichNote" type="text" maxlength="240" value="${escapeHTML(item.note || '')}" placeholder="The thing you\u2019d tell a friend in one breath" autocomplete="off" />
          </div>
          <div class="field">
            <label for="enrichReviewText">Review</label>
            <textarea id="enrichReviewText" rows="4" placeholder="What you thought, why it landed or didn\u2019t\u2026">${escapeHTML(item.review || '')}</textarea>
          </div>
        </div>`;

  return `
    <div class="settings-wrap enrich-wrap">
      ${progressTopHTML(s)}
      ${titleRowHTML(item, '')}
      <section class="panel enrich-card enrich-done-card">
        <p class="enrich-metric-label">${skipped ? 'Finished as-is' : 'Title complete'}</p>
        <h1 class="enrich-done-title">${skipped ? 'Recorded \u00b7 nothing more to add' : `${CHECK_SVG} Fully enriched`}</h1>
        ${skipped
          ? `<p class="enrich-done-note">Every open question is marked reviewed, so this title is complete for now and won\u2019t be asked again \u2014 whether that\u2019s because you haven\u2019t watched it or simply can\u2019t judge it. Write down what you know below; Review enrichment reopens it later.</p>`
          : ov === null
            ? `<p class="enrich-done-note">No numeric scores on this one — blanks and <strong>c</strong> never count toward an Overall, and that\u2019s a complete answer.</p>`
            : `<p class="enrich-overall-row"><span class="enrich-overall-label">Overall</span><span class="enrich-overall-num">${ov.toFixed(1)}</span></p>`}
        <p class="enrich-done-counts">${counts}</p>
        ${recap ? `<div class="enrich-recap" aria-label="Your answers for ${escapeHTML(item.title || 'this title')}">${recap}</div>` : ''}
        ${writeBox}
        <div class="enrich-actions">
          <button class="btn btn-soft" type="button" id="enrichDoneBack">\u2190 ${skipped ? 'Back to questions' : 'Back to last question'}</button>
          <div class="enrich-actions-right">
            <button class="btn btn-primary" type="button" id="enrichNext">${hasNext ? 'Next title' : 'See the totals'}</button>
          </div>
        </div>
        <p class="enrich-keys">${hasNext ? 'Enter next title' : 'Enter finish'} · \u2190 back · Esc leave</p>
      </section>
    </div>`;
}

function renderFinale(s) {
  const st = enrichStats(s.library, s.metrics);
  return `
    <div class="settings-wrap enrich-wrap">
      <p class="kicker">setup</p>
      <h1>Enrich</h1>
      <section class="panel enrich-finale">
        <h2>Done</h2>
        <p class="enrich-finale-title"><strong>Every title has been asked.</strong></p>
        <p>${st.done} of ${st.items} titles fully enriched · ${st.metricsDone} of ${st.metricsTotal} answers reviewed.</p>
        ${meterHTML(st.done, st.items, 'Titles fully enriched')}
        <p>Blank answers stayed blank and <strong>c</strong> stayed conflicted — nothing was rounded into a number it didn\u2019t earn. Foggy and forgotten titles were never asked, and never will be here.</p>
        <div class="panel-actions">
          <a class="btn btn-primary" href="#/wall">Back to the wall</a>
          <a class="btn btn-soft" href="#/settings">Settings</a>
          <button class="btn btn-soft" type="button" id="enrichReviewAgain">Review enrichment</button>
        </div>
      </section>
    </div>`;
}

// ---------------------------------------------------------------------------
// Render + bind (the exports app.js uses)
// ---------------------------------------------------------------------------

export function renderEnrich() {
  const s = getState();
  if (flowIsLive(s)) {
    if (flow.mode === 'question' && currentEntry(s)) return renderQuestion(s);
    if (flow.mode === 'itemDone' && completedEntry(s)) return renderItemDone(s);
    if (flow.mode === 'finale') return renderFinale(s);
  }
  flow = null;
  return renderEntry(s);
}

export function bindEnrich(root, { toast, rerender } = {}) {
  bindExitReset();
  const s = getState();
  const done = () => { if (typeof rerender === 'function') rerender(); };

  // Entry + finale share these simple actions.
  root.querySelector('#enrichAdd')?.addEventListener('click', () => openAddTitle());
  root.querySelector('#enrichAddMore')?.addEventListener('click', () => openAddTitle());
  root.querySelector('#enrichStart')?.addEventListener('click', () => {
    const from = root.querySelector('#enrichStartAt')?.value || null;
    if (startFlow(false, from)) done();
    else toast?.('Nothing left to ask about in that scope.');
  });
  root.querySelector('#enrichIncludeAll')?.addEventListener('change', (e) => {
    setIncludeAllTitles(e.target.checked);
    done();
  });
  const startReview = () => {
    if (startFlow(true)) done();
    else toast?.('No metrics to ask about yet.');
  };
  // Scope to the button: the writing step has its own review field.
  root.querySelector('button#enrichReview')?.addEventListener('click', startReview);
  root.querySelector('#enrichReviewAgain')?.addEventListener('click', startReview);
  root.querySelector('#enrichLeave')?.addEventListener('click', () => { flow = null; });

  if (!flowIsLive(s)) return;

  const wrap = root.querySelector('.enrich-wrap');

  if (flow.mode === 'question') {
    const cur = currentEntry(s);
    const form = root.querySelector('#enrichForm');
    const input = root.querySelector('#enrichInput');
    const errorEl = root.querySelector('#enrichError');
    const conflictedBtn = root.querySelector('#enrichConflicted');
    if (!cur || !form || !input) return;
    const { item, metric } = cur;

    const showError = (msg) => {
      if (errorEl) { errorEl.hidden = false; errorEl.textContent = msg; }
      input.setAttribute('aria-invalid', 'true');
    };
    const clearError = () => {
      if (errorEl) { errorEl.hidden = true; errorEl.textContent = ''; }
      input.removeAttribute('aria-invalid');
    };

    // Submit one answer: a number, 'c', or empty. Empty marks the metric
    // reviewed. Outside a review pass it never deletes a score that was
    // already saved — skipping a question is not a correction (the detail
    // panel is for that, and a review pass clears on empty).
    const submit = (raw) => {
      const parsed = parseScoreInput(raw);
      if (parsed.kind === 'ignore') {
        showError('That isn\u2019t a score — use 0 to 10, a decimal, or c. Nothing was changed.');
        input.focus();
        return;
      }
      const isEmpty = parsed.kind === 'clear' && String(raw ?? '').trim() === '';
      if (isEmpty && !flow.review) {
        markMetricReviewed(item, metric.id);
      } else {
        applyScoreInput(item, metric.id, raw);
        markMetricReviewed(item, metric.id);
      }
      const e = ensureEnrich(item);
      e.doneAt = isItemEnriched(item, s.metrics) ? (e.doneAt || new Date().toISOString()) : '';
      saveSoon();
      afterAnswer();
      done();
    };

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      submit(input.value);
    });

    // Keep the chips and the conflicted button in step with typing,
    // without re-rendering (which would steal focus and caret).
    input.addEventListener('input', () => {
      clearError();
      const v = input.value.trim().toLowerCase();
      input.classList.toggle('conflicted', v === 'c');
      conflictedBtn?.setAttribute('aria-pressed', String(v === 'c'));
      const n = Number(v);
      root.querySelectorAll('[data-chip]').forEach(chip => {
        const on = v !== '' && v !== 'c' && Number.isFinite(n) && +chip.dataset.chip === n;
        chip.classList.toggle('is-selected', on);
        chip.setAttribute('aria-pressed', String(on));
      });
    });

    root.querySelectorAll('[data-chip]').forEach(chip => {
      chip.addEventListener('click', () => submit(chip.dataset.chip));
    });
    root.querySelector('#enrichSkip')?.addEventListener('click', () => submit(''));
    conflictedBtn?.addEventListener('click', () => submit('c'));
    root.querySelector('#enrichBack')?.addEventListener('click', () => {
      if (goBack()) done();
    });
    root.querySelector('#enrichSkipTitle')?.addEventListener('click', () => {
      if (skipTitle()) done();
    });

    wrap?.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        flow = null;
        location.hash = '#/wall';
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (goBack()) done();
      }
    });

    scrollToTop(root);
    input.focus({ preventScroll: true });
    if (input.value) input.select();
    return;
  }

  if (flow.mode === 'itemDone') {
    const item = completedEntry(s)?.item;
    const nextBtn = root.querySelector('#enrichNext');
    root.querySelector('#enrichDoneBack')?.addEventListener('click', () => {
      if (goBack()) done();
    });
    nextBtn?.addEventListener('click', () => {
      goNextFromDone();
      done();
    });
    // Writing step: one-liner + review, saved on the item as you type.
    const noteEl = root.querySelector('#enrichNote');
    const reviewEl = root.querySelector('#enrichReviewText');
    const saveWrites = () => {
      if (!item) return;
      if (noteEl) item.note = noteEl.value;
      if (reviewEl) item.review = reviewEl.value;
      saveSoon();
    };
    noteEl?.addEventListener('input', saveWrites);
    reviewEl?.addEventListener('input', saveWrites);
    wrap?.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        flow = null;
        location.hash = '#/wall';
        return;
      }
      // Writing fields own their keys (caret, newlines).
      if (e.target.closest?.('input, textarea')) return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (goBack()) done();
      } else if (e.key === 'Enter' && !e.target.closest('button, a')) {
        e.preventDefault();
        goNextFromDone();
        done();
      }
    });
    scrollToTop(root);
    // Land in the writing box, not on Next: a stray Space/Enter while writing
    // must never advance the wizard.
    if (reviewEl) reviewEl.focus({ preventScroll: true });
    else nextBtn?.focus({ preventScroll: true });
  }
}
