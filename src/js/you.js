// you.js — "You" view: your data about you, computed from your own scores.
// Store math lives in insights.js (pure, tested); this file only paints it.
import { getState } from './store.js';
import { computeInsights } from './insights.js';
import { itemOverall, pillarShares, effectiveOverall } from './scoring.js';
import { escapeHTML, statusLabel } from './util.js';
import { computeTaste } from './taste.js';
import { buildWrapped, wrappedNarrative } from './wrapped.js';
import { buildWrappedPrompt } from './digest.js';
import { fetchOpenRouterText } from './openrouter.js';

const fmt = (n) => (n === null || n === undefined ? '—' : (+n).toFixed(1));
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const signed = (n) => (!n ? '0.0' : (n > 0 ? `+${n.toFixed(1)}` : n.toFixed(1)));

function barHTML(avg, { dim = false } = {}) {
  const pct = avg === null || avg === undefined ? 0 : Math.max(0, Math.min(100, avg * 10));
  return `<span class="bar" role="img" aria-label="${avg === null ? 'no score' : `average ${fmt(avg)} of 10`}"><span class="bar-fill${dim ? ' dim' : ''}" style="width:${pct}%"></span></span>`;
}

function titleBtn(t) {
  return `<button class="rate-title you-title" data-open="${escapeHTML(t.id)}" title="Open details for ${escapeHTML(t.title)}">
    ${t.image ? `<img src="${escapeHTML(t.image)}" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'noposter'}))">` : `<span class="noposter"></span>`}
    <span>${escapeHTML(t.title)}</span>
  </button>`;
}

const panel = (title, body, { span = false, lede = '' } = {}) => `
  <section class="panel you-panel${span ? ' you-span' : ''}">
    <h2>${escapeHTML(title)}</h2>
    ${lede ? `<p class="you-lede">${lede}</p>` : ''}
    ${body}
  </section>`;

const emptyNote = (text) => `<p class="you-empty">${text}</p>`;
const NO_SCORES = 'Nothing scored yet — open a few titles and score them, and this fills in.';

function eraPanel(d) {
  if (!d.totals.rated) return panel('Eras — taste drift', emptyNote(NO_SCORES), { span: true });
  const rows = d.byEra.map(e => `<tr>
      <td class="you-main">${escapeHTML(e.label)}</td>
      <td>${e.total}</td><td>${e.rated}</td>
      <td class="you-num">${fmt(e.avgOverall)}</td>
      <td class="you-bar">${barHTML(e.avgOverall)}</td>
      <td class="you-picks">${[
        ...e.top.map(t => `<span class="you-pick">${titleBtn(t)}<span class="you-meta">${fmt(t.overall)}</span></span>`),
        ...e.bottom.map(t => `<span class="you-pick low">${titleBtn(t)}<span class="you-meta">${fmt(t.overall)}</span></span>`),
      ].join('') || '<span class="you-meta">—</span>'}</td>
    </tr>`).join('');
  return panel('Eras — taste drift', `
    <table class="you-table"><thead><tr><th>Era</th><th>Titles</th><th>Rated</th><th>Avg</th><th aria-hidden="true"></th><th>Highest / lowest in era</th></tr></thead>
    <tbody>${rows}</tbody></table>`, {
    span: true,
    lede: 'Average Overall per era, rated titles only. Memory-lane titles never count here.',
  });
}

function groupTable(rows, labelOf) {
  return `<table class="you-table"><tbody>${rows.map(r => `<tr>
    <td class="you-main">${escapeHTML(labelOf(r))}</td><td>${plural(r.total, 'title')}</td><td>${r.rated} rated</td>
    <td class="you-num">${fmt(r.avgOverall)}</td><td class="you-bar">${barHTML(r.avgOverall)}</td></tr>`).join('')}</tbody></table>`;
}

function byKindPanel(d) {
  const body = !d.totals.titles ? emptyNote('No titles yet — add some from the wall (+ Add).') : `
    <h4 class="you-sub">By category</h4>
    ${groupTable(d.byCategory, r => r.key)}
    <h4 class="you-sub">By type</h4>
    ${groupTable(d.byType, r => r.key)}
    <h4 class="you-sub">By status</h4>
    <table class="you-table"><tbody>${d.statusCounts.map(s => `<tr>
      <td class="you-main">${escapeHTML(statusLabel(s.status) || s.status)}</td><td>${plural(s.total, 'title')}</td><td>${s.rated} rated</td></tr>`).join('')}</tbody></table>
    <h4 class="you-sub">By your tags</h4>
    ${d.byTag?.length ? `<table class="you-table"><tbody>${d.byTag.map(t => `<tr>
      <td class="you-main"><span class="tag-dot" style="background:${escapeHTML(t.color || 'var(--accent)')};display:inline-block;margin-right:7px"></span>${escapeHTML(t.label)}</td><td>${plural(t.total, 'title')}</td><td>${t.rated} rated</td>
      <td class="you-num">${fmt(t.avgOverall)}</td><td class="you-bar">${barHTML(t.avgOverall)}</td></tr>`).join('')}</tbody></table>`
      : emptyNote('No tags applied yet — tag titles in their details and this fills in.')}`;
  return panel('By kind', body, { lede: 'Where your taste actually lands — rated titles only for the averages.' });
}

function pillarPanel(d) {
  const p = d.pillars;
  if (!d.totals.rated) return panel('Love vs craft', emptyNote(NO_SCORES));
  const line = (name, sub, v) => `<div class="you-pillar"><span class="you-pillar-name">${name}<small>${sub}</small></span><span class="you-num">${fmt(v.avg)}</span><span class="you-meta">n=${v.n}</span></div>`;
  const list = (rows, verb) => rows.length ? `<ul class="you-list">${rows.slice(0, 5).map(r => `<li>${titleBtn(r)}
      <span class="you-meta">${verb} ${fmt(r.love)} vs ${fmt(r.craft)} · overall ${fmt(r.overall)}</span></li>`).join('')}</ul>`
    : emptyNote('None currently — no title splits love and craft by 1.5+.');
  const body = `
    ${line('Love 50', 'Enjoyment', p.love)}
    ${line('Craft 30', 'weighted mean of the rest', p.craft)}
    ${line('Meaning 20', 'Impact', p.meaning)}
    <h4 class="you-sub">Loved more than the craft</h4>${list(p.lovedMore, 'enjoyed')}
    <h4 class="you-sub">Respected more than enjoyed</h4>${list(p.respectedMore, 'enjoyed')}`;
  return panel('Love vs craft', body, { lede: 'Your three pillars, averaged. Meaning is rarely scored — watch its n.' });
}

function metricPanel(d) {
  if (!d.totals.rated) return panel('Metric profile', emptyNote(NO_SCORES), { span: true });
  const rows = d.metricProfile.map(m => `<tr>
    <td class="you-main">${escapeHTML(m.name)} <span class="pillar-tag">${m.pillar}</span></td>
    <td class="you-num">×${escapeHTML(String(m.weight))}</td>
    <td class="you-num">${fmt(m.avg)}</td>
    <td class="you-bar">${barHTML(m.avg)}</td>
    <td>${m.scored}/${d.totals.rated}</td>
    <td>${m.blank}<span class="you-meta"> (${m.blankPct}%)</span></td>
    <td>${m.conflicted || '—'}</td></tr>`).join('');
  const usable = d.metricProfile.filter(m => m.avg !== null && m.scored >= 5);
  const mostBlank = [...d.metricProfile].sort((a, b) => b.blank - a.blank)[0];
  const notes = [];
  if (usable.length) {
    const hi = usable[0], lo = usable[usable.length - 1];
    notes.push(`Highest average: <strong>${escapeHTML(hi.name)}</strong> ${fmt(hi.avg)} (n=${hi.scored}). Lowest: <strong>${escapeHTML(lo.name)}</strong> ${fmt(lo.avg)} (n=${lo.scored}). Averages under n=5 are excluded from both.`);
  }
  if (mostBlank && mostBlank.blank > 0) {
    notes.push(`Most left blank: <strong>${escapeHTML(mostBlank.name)}</strong> on ${mostBlank.blank} of ${d.totals.rated} scored titles — you set it ×${escapeHTML(String(mostBlank.weight))} but rarely reach for it.`);
  }
  return panel('Metric profile — what you actually reward', `
    <table class="you-table"><thead><tr><th>Metric</th><th>Weight</th><th>Avg</th><th aria-hidden="true"></th><th>Scored</th><th>Blank</th><th>c</th></tr></thead>
    <tbody>${rows}</tbody></table>
    ${notes.length ? `<p class="you-foot">${notes.join(' ')}</p>` : ''}`, {
    span: true,
    lede: 'The average score you give each metric, how often you use it, and the weight you set it. Blank = not attempted, never punished.',
  });
}

function gapsPanel(d) {
  const gapBody = d.gaps.length ? `<ul class="you-list">${d.gaps.map(g => `<li>${titleBtn(g)}
    <span class="you-meta">marked ${fmt(g.marked)}/10 vs overall ${fmt(g.overall)} (${signed(g.gap)}) — ${g.gap < 0 ? 'you marked it harsher than your scores' : 'you marked it kinder than your scores'}</span></li>`).join('')}</ul>`
    : emptyNote('No marked-vs-calculated gaps of 1.0+ right now.');
  const confBody = d.conflicts.length ? `<ul class="you-list">${d.conflicts.map(c => `<li>${titleBtn(c)}
      <span class="you-meta">${c.count} conflicted — ${c.metrics.map(escapeHTML).join(', ')}</span></li>`).join('')}</ul>`
    : emptyNote('No conflicted (c) cells right now.');
  return panel('Gaps & conflicts', `
    <h4 class="you-sub">Marked rating vs calculated Overall (1.0+)</h4>${gapBody}
    <h4 class="you-sub">Conflicted cells</h4>${confBody}`, {
    lede: 'Where your gut number and your metric math disagree, and where you could not decide.',
  });
}

function platformsPanel(d) {
  const p = d.platforms;
  if (!p?.platforms?.length) return panel('Platforms vs you', emptyNote('No platform scores cached yet — they arrive with metadata enrichment (TMDB) and MDBList sync. They stay detached: platform numbers never become your Overall.'));
  const rows = p.platforms.map(x => `<tr>
    <td class="you-main">${escapeHTML(x.label)}</td><td>${x.n}</td>
    <td class="you-num">${fmt(x.avgPlatform)}</td>
    <td class="you-num">${x.avgGap === null ? '—' : (x.avgGap > 0 ? '+' : '') + fmt(x.avgGap)}</td>
    <td>${x.closest ? '<strong style="color:var(--accent)">closest to you</strong>' : '<span class="you-meta">—</span>'}</td></tr>`).join('');
  const soft = p.softSpots.length ? `<h4 class="you-sub">Your soft spots (you rate far above the platforms)</h4>
    <ul class="you-list">${p.softSpots.map(x => `<li>${titleBtn(x)}<span class="you-meta">you ${fmt(x.overall)} vs platforms ${fmt(x.platformAvg)} avg (${x.sources} source${x.sources === 1 ? '' : 's'}) · gap +${fmt(x.gap)}</span></li>`).join('')}</ul>`
    : emptyNote('No soft spots right now — nowhere do you out-rate the platforms by 2.0+ on average.');
  return panel('Platforms vs you — detached, not your ratings', `
    <table class="you-table"><thead><tr><th>Platform</th><th>n</th><th>Avg</th><th>You − platform</th><th></th></tr></thead><tbody>${rows}</tbody></table>
    ${soft}`, {
    lede: 'TMDB / IMDb / MDBList / AniList community scores, cached as reference only. “You − platform” is your Overall minus theirs, rated titles only — memory-lane titles never count.',
  });
}

function episodesPanel(d) {
  const e = d.episodes;
  if (!e || (!e.watched && !e.rated)) return panel('Episodes', emptyNote('No episodes tracked yet — open a series and tick episodes watched, score them, add notes. Season by season, separate from the show’s own score.'));
  const top = e.topEpisodes.length ? `<h4 class="you-sub">Highest-rated episodes</h4>
    <ul class="you-list">${e.topEpisodes.map(x => `<li><button class="rate-title you-title" data-open="${escapeHTML(x.itemId)}" title="Open ${escapeHTML(x.itemTitle)}"><span>${escapeHTML(x.code)} ${escapeHTML(x.title || '')}</span></button><span class="you-meta">${escapeHTML(x.itemTitle)} · <strong>${fmt(x.rating)}</strong></span></li>`).join('')}</ul>` : '';
  const prog = e.inProgress.length ? `<h4 class="you-sub">In progress — up next</h4>
    <ul class="you-list">${e.inProgress.map(x => `<li>${titleBtn(x)}<span class="you-meta">${escapeHTML(x.next)}${x.nextTitle ? ` ${escapeHTML(x.nextTitle)}` : ''} · ${x.watched}/${x.known} watched${x.pct !== null ? ` (${x.pct}%)` : ''}</span></li>`).join('')}</ul>` : '';
  return panel('Episodes', `
    <p class="you-lede">${plural(e.watched, 'episode')} watched · ${e.rated} rated · your average episode score <strong>${fmt(e.avgRating)}</strong>. Episode scores never feed a show’s Overall — they’re their own record.</p>
    ${top}${prog}`, {
    lede: 'Per-episode watching, scores and notes. Foggy/forgotten series are excluded here too.',
  });
}

function memoryPanel(d) {
  const m = d.memory;
  if (!m.items.length) return panel('Memory lane', emptyNote('Nothing foggy or forgotten right now.'));
  const body = `<div class="you-chips">${m.items.map(i => `<span class="you-chip" title="${escapeHTML(i.kind)}">${titleBtn(i)}<span class="you-meta">${i.kind}${i.memoryEnjoyment !== null ? ` · from memory ${fmt(i.memoryEnjoyment)}` : ''}</span></span>`).join('')}</div>`;
  return panel('Memory lane — foggy & forgot', body, {
    span: true,
    lede: `${plural(m.items.length, 'title')} · ${m.foggy} foggy · ${m.forgot} forgot · ${m.withMemoryEnjoyment} carry a from-memory enjoyment (avg ${fmt(m.avgMemoryEnjoyment)}). No Overall, no tier, ever — rewatch before rating.`,
  });
}

function unscoredPanel(d) {
  if (!d.unscored.length) return panel('Not yet scored', emptyNote('Everything outside the memory lane has an Overall. Clean wall.'), { span: true });
  const body = `<div class="you-chips">${d.unscored.map(t => `<span class="you-chip">${titleBtn(t)}<span class="you-meta">${escapeHTML(statusLabel(t.status) || t.status)}${t.year ? ` · ${escapeHTML(t.year)}` : ''}${t.watchNext ? ' · <strong style="color:var(--accent)">watch next</strong>' : ''}</span></span>`).join('')}</div>`;
  return panel('Not yet scored', body, {
    span: true,
    lede: `${d.unscored.length} titles have no Overall yet. Click one to open it — score it in Rate when you are ready. Blank never counts against a title.`,
  });
}

function tastePanel(t) {
  if (!t.counts.watched) return panel('Taste DNA', emptyNote('Nothing watched yet — finish or start a title and your genre profile appears here.'));
  const top = t.dna.genres.slice(0, 8);
  const shown = top.reduce((a, g) => a + g.count, 0);
  const rest = t.dna.genres.slice(8);
  const restRated = rest.reduce((a, g) => a + g.rated, 0);
  const restAvg = restRated ? Math.round((rest.reduce((a, g) => a + (g.avgOverall || 0) * g.rated, 0) / restRated) * 10) / 10 : null;
  const row = (name, pct, count, rated, avg, dim, clickable = true) => clickable
    ? `<button type="button" class="genre-row genre-rowbtn" data-genre="${escapeHTML(name)}" title="Show ${escapeHTML(name)} on the wall"><span class="genre-name">${escapeHTML(name)}</span><span class="bar" role="img" aria-label="${pct}% of watched titles include ${escapeHTML(name)}"><span class="bar-fill${dim ? ' dim' : ''}" style="width:${pct}%"></span></span><span class="genre-meta">${pct}% · n=${count}${rated ? ` · avg ${fmt(avg)}` : ' · unrated'}</span></button>`
    : `<div class="genre-row"><span class="genre-name">${escapeHTML(name)}</span><span class="bar" role="img" aria-label="${pct}% of watched titles include ${escapeHTML(name)}"><span class="bar-fill${dim ? ' dim' : ''}" style="width:${pct}%"></span></span><span class="genre-meta">${pct}% · n=${count}${rated ? ` · avg ${fmt(avg)}` : ' · unrated'}</span></div>`;
  const rows = top.map((g, i) => row(g.name, g.pct, g.count, g.rated, g.avgOverall, i > 0)).join('')
    + (shown < t.dna.basedOn ? row('Others', Math.round(((t.dna.basedOn - shown) / t.dna.basedOn) * 100), t.dna.basedOn - shown, restRated, restAvg, true, false) : '');
  const b = t.balance;
  const verdict = t.dna.watchedTotal >= 10 ? (b.moviePct >= 35 && b.moviePct <= 65 ? 'Balanced' : b.seriesPct > b.moviePct ? 'Series-led' : 'Movie-led') : null;
  const movieW = (b.movies + b.series) ? (b.movies / (b.movies + b.series) * 100).toFixed(1) : 0;
  const seriesW = (b.movies + b.series) ? (100 - (b.movies / (b.movies + b.series) * 100)).toFixed(1) : 0;
  const body = `
    <div class="taste-stats">
      <div class="stat"><div class="k">Completed</div><div class="v">${t.counts.completed}</div></div>
      <div class="stat"><div class="k">Ongoing</div><div class="v">${t.counts.ongoing}</div></div>
      <div class="stat"><div class="k">Episodes</div><div class="v">${t.counts.episodesWatched}</div></div>
      <div class="stat"><div class="k">Watch time</div><div class="v">${t.watchTime.display || '—'}</div></div>
    </div>
    ${t.dna.top ? `<p class="taste-headline">Mostly <strong>${escapeHTML(t.dna.top.name)}</strong> — ${t.dna.top.pct}% of watched titles${t.dna.top.rated ? `, rated ${fmt(t.dna.top.avgOverall)} on average` : ''}.</p>` : '<p class="you-meta export-note">No genres cached yet — genres arrive with TMDB enrichment.</p>'}
    ${t.dna.basedOn ? `<div class="genre-rows">${rows}</div>` : ''}
    <p class="you-meta export-note dna-based">Based on ${t.dna.basedOn} of ${t.dna.watchedTotal} watched titles with genres cached — planning and memory-lane titles never count. Percentages are title prevalence (a title counts toward each of its genres), not a partition. Watch time is approximate, from cached title runtimes${t.watchTime.missingRuntime ? ` (${t.watchTime.missingRuntime} watched title${t.watchTime.missingRuntime === 1 ? '' : 's'} without a timed runtime or any ticked episodes, excluded)` : ''}.</p>
    <h4 class="you-sub balance-head">Movie and series balance${verdict ? ` <span class="you-meta">by titles: ${verdict}</span>` : ''}</h4>
    <span class="bar balance-bar2" role="img" aria-label="${b.moviePct}% movies, ${b.seriesPct}% series by watched-title count"><span class="balance-seg-movie" style="width:${movieW}%"></span><span class="balance-seg-series" style="width:${seriesW}%"></span></span>
    <div class="balance-labels"><span>Movies ${b.movies}</span><span>Series ${b.series}</span></div>
    ${t.watchTime.movieMinutes || t.watchTime.seriesMinutes ? `<p class="you-meta export-note">Watch-time split: ${b.movieTimePct}% movies · ${b.seriesTimePct}% series</p>` : ''}`;
  return panel('Taste DNA', body, { span: true, lede: 'What you reach for, and how highly you rate it — from cached genres and scores already in your file. No fetching, no recounting.' });
}

function fingerprintPanel(t) {
  const decadeRows = t.decades.filter(d => d.n >= 5).map(d => `<tr><td class="you-main">${escapeHTML(d.label)}</td><td>${d.n}</td><td class="you-num">${fmt(d.avgOverall)}</td><td class="you-bar">${barHTML(d.avgOverall)}</td><td class="you-meta">L ${fmt(d.love)} · C ${fmt(d.craft)} · M ${fmt(d.meaning)}</td></tr>`).join('');
  const divRows = t.divisive.map(x => `<li>${titleBtn(x.item)}<span class="you-meta">spread ${fmt(x.spread)} — love ${fmt(x.pillars.love)} · craft ${fmt(x.pillars.craft)} · meaning ${fmt(x.pillars.meaning)}${x.conflicted ? ` · ${x.conflicted} conflicted` : ''}</span></li>`).join('');
  const flipRows = t.presetFlips.map(f => `<li>${titleBtn(f.item)}<span class="you-meta">${escapeHTML(t.currentPresetLabel)} ${fmt(f.current)} → ${escapeHTML(f.presetLabel)} ${fmt(f.alt)} (${f.diff >= 0 ? '+' : ''}${fmt(f.diff)})</span></li>`).join('');
  const blindRows = t.blindSpots.map(b => `<li><button type="button" class="btn-link" data-blind-genre="${escapeHTML(b.genre)}" title="Show unstarted ${escapeHTML(b.genre)} on the wall"><strong>${escapeHTML(b.genre)}</strong></button> <span class="you-meta">${b.watched} watched · ${b.rated} rated${b.avgOverall !== null ? ` · avg ${fmt(b.avgOverall)} vs your ${fmt(t.globalAvg)}` : ''} — see your unstarted ones</span></li>`).join('');
  if (!decadeRows && !divRows && !flipRows && !blindRows) return '';
  const body = `
    ${decadeRows ? `<h4 class="you-sub">By release decade</h4><table class="you-table"><thead><tr><th>Decade</th><th>Titles</th><th>Avg</th><th aria-hidden="true"></th><th>Pillars</th></tr></thead><tbody>${decadeRows}</tbody></table>` : ''}
    ${divRows ? `<h4 class="you-sub">Most divisive (pillar spread ≥ 1.5)</h4><ul class="you-list">${divRows}</ul>` : ''}
    ${flipRows ? `<h4 class="you-sub">Preset flips (scores unchanged, weighting moves them)</h4><ul class="you-list">${flipRows}</ul>` : ''}
    ${blindRows ? `<h4 class="you-sub">Blind spots</h4><ul class="you-list">${blindRows}</ul>` : ''}`;
  return panel('Taste fingerprint', body, { span: true, lede: 'How your taste splits by decade and pillar, which titles pull you in opposite directions, and where you watch plenty but rate rarely or harshly.' });
}

function wrappedPanel(w, hasAiKey) {
  if (!w.coverage.completedTotal) {
    return panel('Wrapped', emptyNote('No completed titles yet — finish and date a few and your Wrapped fills in here.'), { span: true });
  }
  const narrative = wrappedNarrative(w);
  const body = `
    <pre class="wrapped-text" id="wrappedText">${escapeHTML(narrative)}</pre>
    <div class="panel-actions">
      <button class="btn btn-soft" type="button" data-copy-from="#wrappedText">Copy Wrapped text</button>
      ${hasAiKey ? '<button class="btn btn-primary" type="button" id="aiWrapped">Write it with AI</button>' : '<span class="you-meta export-note">AI writing is available with an OpenRouter key in Settings — the text above always works offline.</span>'}
    </div>
    <pre class="wrapped-text" id="wrappedAi" role="status" aria-live="polite" aria-label="AI-written Wrapped" hidden></pre>`;
  return panel('Wrapped', body, { span: true, lede: `An honest year in finishes${w.year ? ` — ${w.year}` : ''}. Coverage: ${w.coverage.datedCount} of ${w.coverage.completedTotal} non-memory completed titles carry a dated finish year; undated finishes are never assigned one. With an OpenRouter key (Settings), AI writes the narrative from these same numbers — without one, the built-in text stands.` });
}

export function renderYou(state = getState()) {
  const visState = state.cleanMode !== false
    ? { ...state, library: (state.library || []).filter(i => !i.hideInClean) }
    : state;
  const d = computeInsights(visState);
  const taste = computeTaste(visState);
  const wrapped = buildWrapped(visState);
  const top5 = (visState.library || [])
    .map(it => ({ it, ov: effectiveOverall(it, state.metrics, state) }))
    .filter(x => x.ov !== null)
    .sort((a, b) => b.ov - a.ov).slice(0, 5);
  const podiumPanel = top5.length ? `<section class="panel you-span"><h2>Top rated</h2>
    <div class="podium-row">${top5.map(({ it, ov }) =>
      `<button type="button" class="podium-item" data-open="${escapeHTML(it.id)}" title="Open details for ${escapeHTML(it.title)}">
         ${it.image ? `<img src="${escapeHTML(it.image)}" alt="" loading="lazy" onerror="this.style.display='none'">` : ''}
         <span class="podium-name">${escapeHTML(it.title)}</span><span class="podium-ov">${ov.toFixed(1)}</span>
       </button>`).join('')}</div></section>` : '';
  const driftLine = d.drift
    ? `<div class="you-lead"><div class="k">Era drift</div><div class="big">${signed(d.drift.delta)}</div><div class="sub"><strong>${escapeHTML(d.drift.first.label)}</strong> ${fmt(d.drift.first.avgOverall)} (n=${d.drift.first.rated}) → <strong>${escapeHTML(d.drift.last.label)}</strong> ${fmt(d.drift.last.avgOverall)} (n=${d.drift.last.rated}). Small samples — read the n's.</div></div>`
    : `<div class="you-lead"><div class="k">Era drift</div><div class="big">—</div><div class="sub">Score titles across two eras to see drift.</div></div>`;
  const leadLove = d.pillars.love.avg !== null || d.pillars.craft.avg !== null
    ? `<div class="you-lead"><div class="k">Love vs craft</div><div class="big">${fmt(d.pillars.love.avg)} vs ${fmt(d.pillars.craft.avg)}</div><div class="sub">Enjoyment (n=${d.pillars.love.n}) against weighted craft (n=${d.pillars.craft.n}). Meaning: <strong>${fmt(d.pillars.meaning.avg)}</strong> (n=${d.pillars.meaning.n}).</div></div>`
    : `<div class="you-lead"><div class="k">Love vs craft</div><div class="big">—</div><div class="sub">Score a few titles to split love from craft.</div></div>`;
  const leadCov = `<div class="you-lead"><div class="k">Coverage</div><div class="big">${d.totals.rated}/${d.totals.titles} scored</div><div class="sub"><strong>${d.totals.memory}</strong> in the memory lane · <strong>${d.totals.unscored}</strong> not yet scored · avg overall <strong>${fmt(d.totals.avgOverall)}</strong>.</div></div>`;
  return `
    <div class="masthead">
      <div>
        <h1>Your stats</h1>
      </div>
      <div class="masthead-stats">
        <div class="stat"><div class="k">Titles</div><div class="v">${d.totals.titles}</div></div>
        <div class="stat"><div class="k">Scored</div><div class="v">${d.totals.rated}<small> / ${d.totals.titles}</small></div></div>
        <div class="stat"><div class="k">Avg overall</div><div class="v">${fmt(d.totals.avgOverall)}</div></div>
        <div class="stat"><div class="k">Memory lane</div><div class="v">${d.totals.memory}</div></div>
      </div>
    </div>
    <div class="you-leads">${driftLine}${leadLove}${leadCov}</div>
    <div class="you-grid">
      ${podiumPanel}
      ${tastePanel(taste)}
      ${fingerprintPanel(taste)}
      ${wrappedPanel(wrapped, !!state.integrations?.openrouter?.apiKey)}
      ${eraPanel(d)}
      ${byKindPanel(d)}
      ${pillarPanel(d)}
      ${metricPanel(d)}
      ${gapsPanel(d)}
      ${platformsPanel(d)}
      ${episodesPanel(d)}
      ${memoryPanel(d)}
      ${unscoredPanel(d)}
    </div>`;
}

export function bindYou(root, { onOpen, toast } = {}) {
  root.querySelectorAll('[data-open]').forEach(b => b.addEventListener('click', () => onOpen(b.dataset.open)));
  // Taste rows click through to the filtered wall (blind spots land on
  // unstarted Planning titles in that genre).
  root.querySelectorAll('[data-genre],[data-blind-genre]').forEach(b => b.addEventListener('click', () => {
    const genre = b.dataset.genre || b.dataset.blindGenre;
    try { sessionStorage.setItem('tierlist.wallHandoff', JSON.stringify(b.dataset.blindGenre ? { genre, status: 'planning' } : { genre })); } catch { /* private mode */ }
    location.hash = '#/wall';
  }));
  const copyText = async (text) => {
    try { await navigator.clipboard.writeText(text); return true; }
    catch {
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch { /* noop */ }
      ta.remove();
      return ok;
    }
  };
  root.querySelectorAll('[data-copy-from]').forEach(b => b.addEventListener('click', async () => {
    const src = root.querySelector(b.dataset.copyFrom);
    if (!src) return;
    toast?.(await copyText(src.textContent) ? 'Copied' : 'Copy failed — select the text manually');
  }));
  root.querySelector('#aiWrapped')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const box = root.querySelector('#wrappedAi');
    const s = getState();
    const built = buildWrappedPrompt(s);
    if (!built || !box) return;
    btn.disabled = true;
    const orig = btn.textContent;
    btn.textContent = 'Writing…';
    try {
      const text = await fetchOpenRouterText({
        apiKey: s.integrations?.openrouter?.apiKey,
        model: s.integrations?.openrouter?.model,
        prompt: built.prompt, system: built.system,
      });
      box.textContent = text;
      box.classList.remove('is-error');
      box.hidden = false;
      toast?.('AI Wrapped written');
    } catch (err) {
      box.textContent = err.message;
      box.classList.add('is-error');
      box.hidden = false;
      toast?.('AI writing failed — offline text still above');
    } finally {
      btn.disabled = false;
      btn.textContent = orig;
    }
  });
}
