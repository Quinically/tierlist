// settings.js — backup, weights, key, theme. Your data, your machine, your rules.
import { getState, saveSoon, exportDoc, importDoc, clearAll, isApiUp, dataFilePath } from './store.js';
import { blankStore, cleanEpisodeBands, defaultEpisodeBands, normalizeStore } from './migrate.js';
import { tagUseCounts, renameTag, recolorTag, mergeTag, deleteTag } from './tags.js';
import { PILLAR_PRESETS, pillarShares, itemOverall } from './scoring.js';
import {
  fetchMDBListAll, fetchMDBListLastActivities, normalizeMDBListWatchlist,
  normalizeMDBListWatched, normalizeMDBListRatings, normalizeMDBListUpNext,
  planMDBListSync, applyMDBListPlan,
} from './integrations.js';
import { episodeProgress, nextUnwatched, episodeCode } from './episodes.js';
import { enrichStats } from './enrichProgress.js';
import { compareLibraries } from './compare.js';
import { buildDigestPrompt } from './digest.js';

// Spreadsheet-friendly snapshot of the whole library (JSON backup stays canonical).
export function buildCSV(state) {
  const esc = (v) => {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // spreadsheet formula-injection guard
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const tagLabel = new Map((state.vtags || []).map(t => [t.id, t.label]));
  const metrics = state.metrics || [];
  const head = ['Title', 'Year', 'Type', 'Status', 'Era', 'Category', 'Rating', 'Overall', 'MemoryEnjoyment', 'Foggy', 'Forgot', 'Progress', 'Started', 'Finished', 'Tags', 'AltTitles', 'Note', 'Review', ...metrics.map(m => `Score_${m.name}`), 'EpisodesWatched', 'EpisodesRated', 'NextEpisode'];
  const rows = (state.library || []).map(it => {
    const ov = itemOverall(it, metrics, pillarShares(state));
    const base = [
      it.title, it.year, it.type, it.status, it.era, it.category, it.rating,
      ov === null ? '' : ov.toFixed(1),
      it.memoryEnjoyment ?? '', it.foggy ? 'yes' : '', it.forgot ? 'yes' : '',
      it.progress, it.watchStarted, it.watchFinished,
      (it.vtags || []).map(id => tagLabel.get(id)).filter(Boolean).join('; '),
      (it.altTitles || []).join('; '),
      it.note, it.review,
    ];
    const prog = episodeProgress(it);
    const nx = it.type === 'tv' ? nextUnwatched(it) : null;
    return [...base, ...metrics.map(m => {
      const v = it.scores?.[m.id];
      return v === undefined || v === null ? '' : v;
    }), prog.watched || '', prog.rated || '', nx ? episodeCode(nx) : ''];
  });
  return [head, ...rows].map(r => r.map(esc).join(',')).join('\n') + '\n';
}
import { escapeHTML, fireViewRefresh } from './util.js';

function compareResultsHTML(cmp) {
  const fmt = (n) => (n === null || n === undefined ? '—' : (+n).toFixed(1));
  const section = (title, rows, render) => rows.length ? `<h4 class="you-sub">${title}</h4><ul class="you-list">${rows.map(render).join('')}</ul>` : '';
  const n = cmp.counts.paired;
  const pearsonNote = cmp.pearson === null
    ? '— (needs 2+ shared rated titles)'
    : `${cmp.pearson.toFixed(2)} over n=${n} shared rated titles${n < 10 ? ' — small sample, read with care' : ''}`;
  return `
    <p><strong>${n}</strong> titles rated by both · you rated ${cmp.counts.mineRated} · they rated ${cmp.counts.theirsRated}</p>
    <p class="you-meta export-note">Agreement (Pearson on Overall, shared titles only): <strong>${pearsonNote}</strong> · mean absolute difference ${cmp.meanAbsDiff === null ? '—' : cmp.meanAbsDiff.toFixed(2)} points</p>
    ${n === 0 ? '<p class="you-meta export-note">No titles are rated by both of you yet — the lists below are the rated titles only on each side.</p>' : ''}
    ${section('Biggest disagreements', cmp.divergences, p => `<li><strong>${escapeHTML(p.mine.title)}</strong> <span class="you-meta export-note">you ${fmt(p.myOverall)} (love ${fmt(p.myPillars.love)} · craft ${fmt(p.myPillars.craft)} · meaning ${fmt(p.myPillars.meaning)}) · them ${fmt(p.theirOverall)} (love ${fmt(p.theirPillars.love)} · craft ${fmt(p.theirPillars.craft)} · meaning ${fmt(p.theirPillars.meaning)})</span></li>`)}
    ${section('Loved by both (S/A on both sides)', cmp.commonTop, p => `<li><strong>${escapeHTML(p.mine.title)}</strong> <span class="you-meta">${fmt(p.myOverall)} · them ${fmt(p.theirOverall)}</span></li>`)}
    ${section('Only you rated', cmp.onlyMineRated.slice(0, 10), x => `<li>${escapeHTML(x.item.title)} <span class="you-meta">${fmt(x.overall)}</span></li>`)}
    ${section('Only they rated', cmp.onlyTheirsRated.slice(0, 10), x => `<li>${escapeHTML(x.item.title)} <span class="you-meta">${fmt(x.overall)}</span></li>`)}
    <div class="panel-actions" style="margin-top:10px"><button class="btn-link" type="button" id="compareClear">clear comparison</button></div>`;
}

export function renderSettings() {
  const s = getState();
  const eff = pillarShares(s);
  const cleanHidden = (s.library || []).filter(i => i.hideInClean);
  const es = enrichStats(s.library, s.metrics);
  const effPct = { love: Math.round(eff.love * 100), craft: Math.round(eff.craft * 100), meaning: Math.round(eff.meaning * 100) };
  const path = isApiUp() ? dataFilePath() : 'local browser storage (server API unreachable)';
  return `
    <div class="settings-wrap">
      <p class="kicker">settings</p>
      <h1>Settings</h1>
      <p class="settings-lede">Everything lives in one JSON file on this machine. Other browsers read the same file. AI assistants with filesystem access can too.</p>

      <section class="panel">
        <h2>Your data</h2>
        <p>Where it’s stored:</p>
        <code class="mono">${escapeHTML(path)}</code>
        <p class="you-meta" style="margin-top:8px"><span id="fileMeta">${s.library.length} titles</span></p>
        <div class="export-opts">
          <span class="export-opts-label">Export includes</span>
          <label class="export-opt"><input type="checkbox" id="exportReviews" checked /> <span>Reviews</span></label>
          <label class="export-opt"><input type="checkbox" id="exportNotes" checked /> <span>One-liners</span></label>
          <label class="export-opt"><input type="checkbox" id="exportUnclean" checked /> <span>Unclean titles</span></label>
          <button class="btn-link" type="button" id="exportIncludeAll">Include all</button>
        </div>
        <p class="you-meta export-note" style="margin-top:6px">Untick to leave your writing out of the exported copy — for sharing a library or building an AI prompt. Your library always keeps everything; only the download changes. Exports never include your API keys — paste them again after restoring on another machine.</p>
        <div class="panel-actions" style="margin-top:12px">
          <button class="btn btn-soft" id="exportBackup">Export (.json)</button>
          <button class="btn btn-soft" id="exportCsv">Export spreadsheet (.csv)</button>
          <button class="btn btn-soft" id="restoreBackup">Restore backup…</button>
        </div>
        <div id="restoreConfirm" hidden style="margin-top:12px"></div>
      </section>

      <section class="panel">
        <h2>Scoring preset</h2>
        <p>Pillar shares for Overall. <strong>Balanced</strong> is the original 50/30/20. <strong>Critics</strong> judges the craft first; <strong>Heart</strong> puts enjoyment first; <strong>Meaning-led</strong> weights Impact above all. Empty pillars drop out and shares redistribute, always. Switching re-scores everything instantly — your metric scores never change.</p>
        <div class="panel-actions" id="presetPick">
          ${Object.entries(PILLAR_PRESETS).map(([id, p]) => {
            const d = id === 'custom' ? effPct : p;
            return `<button class="btn ${(s.pillarPreset || 'balanced') === id ? 'btn-primary' : 'btn-soft'}" type="button" data-preset="${id}" aria-pressed="${(s.pillarPreset || 'balanced') === id}">${escapeHTML(p.label)} <span class="you-meta">Love ${d.love} · Craft ${d.craft} · Meaning ${d.meaning}</span></button>`;
          }).join('')}
        </div>
        <div class="preset-custom" id="presetCustom">
          ${[['love', 'Love'], ['craft', 'Craft'], ['meaning', 'Meaning']].map(([k, l]) =>
            `<label class="preset-row"><span class="preset-name">${l}</span><input type="range" min="0" max="100" step="1" value="${effPct[k]}" data-share="${k}" aria-label="${l} share percent" /><span class="preset-val" data-shareval="${k}">${effPct[k]}%</span></label>`).join('')}
          <p class="you-meta" style="margin:2px 0 0">Moving a slider switches to Custom; the other two rebalance to keep 100 total.</p>
        </div>
      </section>

      <section class="panel">
        <h2>Metrics &amp; weights</h2>
        <p>Craft weights shape the craft pillar (its share comes from the preset above). <strong>Enjoyment</strong> and <strong>Impact</strong> are the love/meaning pillars — they take no weights. Changes save and apply everywhere immediately.</p>
        <div class="weights-list" id="weightsList">
          ${s.metrics.map(m => {
            const pillar = /^(enjoyment|impact)$/i.test(m.name);
            return `
            <div class="weights-row">
              <label for="w-${escapeHTML(m.id)}">${escapeHTML(m.name)}${pillar ? ' <span class="pillar-tag">pillar · fixed</span>' : ''}</label>
              ${pillar
                ? `<span class="weight-lock" title="This pillar's share is fixed and can't be weighted">locked</span>`
                : `<input id="w-${escapeHTML(m.id)}" type="number" min="0" max="10" step="0.5" value="${m.weight}" data-weight="${escapeHTML(m.id)}" />`}
            </div>`;
          }).join('')}
        </div>
      </section>

      <section class="panel">
        <h2>Tags</h2>
        <p>Your personal tags — the layer genres can't express. Rename or recolor inline; <strong>merge</strong> moves every use onto another tag and removes this one; delete removes the tag from all titles. Counts update as you go.</p>
        <div class="tagmgr-list">
          ${(() => {
            const counts = tagUseCounts(s);
            const sorted = [...(s.vtags || [])].sort((a, b) =>
              (counts.get(b.id) || 0) - (counts.get(a.id) || 0) || String(a.label).localeCompare(String(b.label)));
            return sorted.map(t => `
            <div class="tagmgr-row" data-tagrow="${escapeHTML(t.id)}">
              <input type="color" value="${escapeHTML(t.color || '#8A8A96')}" data-tagcolor="${escapeHTML(t.id)}" aria-label="${escapeHTML(t.label)} color" />
              <input type="text" value="${escapeHTML(t.label)}" data-taglabel="${escapeHTML(t.id)}" aria-label="Tag name" maxlength="32" />
              <span class="you-meta">${counts.get(t.id) || 0} use${(counts.get(t.id) || 0) === 1 ? '' : 's'}</span>
              <span class="tagmgr-actions">
                <select data-tagmerge="${escapeHTML(t.id)}" aria-label="Merge ${escapeHTML(t.label)} into">
                  <option value="" selected>merge into…</option>
                  ${(s.vtags || []).filter(o => o.id !== t.id).map(o => `<option value="${escapeHTML(o.id)}">${escapeHTML(o.label)}</option>`).join('')}
                </select>
                <button class="btn btn-soft btn-sm" type="button" data-tagmergebtn="${escapeHTML(t.id)}">Merge</button>
                <button class="btn btn-soft btn-sm btn-danger" type="button" data-tagdelete="${escapeHTML(t.id)}">Delete</button>
              </span>
            </div>`).join('');
          })()}
        </div>
      </section>

      <section class="panel">
        <h2>TMDB key</h2>
        <p>Posters and metadata come from TMDB. Paste your free key below — no key is bundled in the source. It stays only in your data file on this machine.</p>
        <p class="you-meta export-note key-guide"><strong>Get a free TMDB key:</strong> sign up / log in at <a href="https://www.themoviedb.org/settings/api" target="_blank" rel="noopener">themoviedb.org/settings/api</a> → <strong>Settings → API</strong> → fill the short request form (app name + what you&rsquo;ll use it for) → copy the <strong>API Key (v3)</strong> shown there (not the Read Access Token) and paste it below.</p>
        <div class="field" style="margin-bottom:8px">
          <input id="tmdbKeyInput" type="text" autocomplete="off" spellcheck="false" placeholder="${escapeHTML(s.apiKey ? 'your key (saved)' : 'paste your TMDB key')}" value="${escapeHTML(s.apiKey || '')}" />
        </div>
        <div class="panel-actions">
          <button class="btn btn-soft" id="saveTmdbKey">Save key</button>
          ${s.apiKey ? '<button class="btn-link" id="clearTmdbKey">clear saved key</button>' : ''}
        </div>
      </section>

      <section class="panel">
        <h2>Integrations — MDBList, your setup</h2>
        <p><strong>MDBList</strong> is the sync bridge: tick titles there (or let your Trakt/Simkl sync feed it) and tierlist pulls your watchlist, watched history, ratings and next episodes in. Pull-only — tierlist never writes back, and MDBList’s simple 1–10 is stored separately (its own chip in details), never touching your scores. Your detailed scores always win and are never sent anywhere.</p>
        <div class="field" style="margin-bottom:8px">
          <label for="mdblistKeyInput">MDBList API key <span class="you-meta">(mdblist.com → Preferences → API — stays on this machine, in your data file)</span></label>
          <input id="mdblistKeyInput" type="password" autocomplete="off" spellcheck="false" placeholder="${escapeHTML(s.integrations?.mdblist?.apiKey ? 'saved (hidden)' : 'paste your MDBList API key')}" value="${escapeHTML(s.integrations?.mdblist?.apiKey || '')}" />
        </div>
        <p class="you-meta export-note key-guide"><strong>Get a free MDBList key:</strong> sign in at <a href="https://mdblist.com/preferences/#api" target="_blank" rel="noopener">mdblist.com/preferences/#api</a> → <strong>Preferences → API</strong> section → generate/copy your API key → paste it above, then Test connection.</p>
        <div class="panel-actions">
          <button class="btn btn-soft" id="saveMdbKey">Save key</button>
          <button class="btn btn-soft" id="testMdb" ${s.integrations?.mdblist?.apiKey ? '' : 'hidden'}>Test connection</button>
          <button class="btn btn-primary" id="syncMdb" ${s.integrations?.mdblist?.apiKey ? '' : 'hidden'}>Sync from MDBList…</button>
        </div>
        <p class="you-meta" style="margin-top:8px" id="mdbMeta">${s.integrations?.mdblist?.lastSyncAt ? `Last sync ${escapeHTML(s.integrations.mdblist.lastSyncAt)}` : 'Never synced yet.'} Sync asks per title — you tick exactly what comes in.</p>
        <div id="mdbSyncBox" hidden></div>

        <h3 style="margin-top:22px">Your setup (AIOStreams)</h3>
        <p>Playback stays in your player — tierlist is tracking, not streaming, so there are deliberately no play links in details (owner call: redundant). AniList scores for anime need no key and load automatically in details — always shown detached from your own ratings.</p>
        <div class="field" style="margin-bottom:8px">
          <label for="aioStreamsInput">AIOStreams base <span class="you-meta">(optional reference — kept in your file, used for the watch link note)</span></label>
          <input id="aioStreamsInput" type="text" autocomplete="off" spellcheck="false" placeholder="https://… your AIOStreams instance" value="${escapeHTML(s.integrations?.aiostreams?.baseUrl || '')}" />
        </div>
        <div class="panel-actions"><button class="btn btn-soft" id="saveAioStreams">Save AIOStreams base</button></div>

        <h3 style="margin-top:22px">TVDB — season splitting (TMDB-style data, TVDB-style seasons)</h3>
        <p>For anime especially, TMDB often numbers everything as one long season while TVDB splits it into proper aired seasons. With a TVDB key, tierlist maps your TMDB episodes onto TVDB's grouping (verified by title/air date, your scores never renumbered) — posters, stills and overviews stay TMDB's; only the season split is TVDB's. The key (from thetvdb.com → API information) plus your subscriber PIN if your key is user-supported (leave PIN blank otherwise). Stored only in your data file; the login token is never persisted.</p>
        <div class="field" style="margin-bottom:8px">
          <label for="tvdbKeyInput">TVDB API key</label>
          <input id="tvdbKeyInput" type="password" autocomplete="off" spellcheck="false" placeholder="${escapeHTML(s.integrations?.tvdb?.apiKey ? 'saved (hidden)' : 'paste your TVDB v4 API key')}" value="${escapeHTML(s.integrations?.tvdb?.apiKey || '')}" />
        </div>
        <div class="field" style="margin-bottom:8px">
          <label for="tvdbPinInput">TVDB subscriber PIN <span class="you-meta">(only for user-supported keys — blank otherwise)</span></label>
          <input id="tvdbPinInput" type="password" autocomplete="off" spellcheck="false" placeholder="blank for most keys" value="${escapeHTML(s.integrations?.tvdb?.pin || '')}" />
        </div>
        <p class="you-meta export-note key-guide"><strong>Get a TVDB v4 key:</strong> log in at <a href="https://thetvdb.com/api-information" target="_blank" rel="noopener">thetvdb.com/api-information</a> → <strong>Dashboard → Account → API Keys</strong> → <strong>Create a v4 API Key</strong> (project name + description) → copy the key. <strong>PIN:</strong> only if your key is marked user-supported/subscriber — then use the subscriber PIN from your TVDB subscription (<a href="https://support.thetvdb.com/kb/faq.php?id=82" target="_blank" rel="noopener">TVDB support FAQ</a>); leave PIN blank for ordinary project keys.</p>
        <div class="panel-actions"><button class="btn btn-soft" id="saveTvdb">Save TVDB key</button></div>
        <p class="you-meta" style="margin-top:8px">Applies automatically during enrichment (app open / add title / Refresh metadata) when a series has a TVDB id — currently all 62 of yours do.</p>
      </section>

      <section class="panel">
        <h2>AI — OpenRouter (optional)</h2>
        <p>Writes your Wrapped narrative with AI in <strong>Your stats</strong>. Only ever invoked when you click “Write it with AI” there, and only with privacy-stripped stats (no API keys, no reviews or one-liners). No key? The built-in offline Wrapped text always works. The same stripped digest can also be copied as a prompt for a local AI agent — see docs/ai-wrapped.md.</p>
        <p class="you-meta export-note key-guide"><strong>Get an OpenRouter key:</strong> sign up at <a href="https://openrouter.ai/keys" target="_blank" rel="noopener">openrouter.ai/keys</a> → create a key → paste it below. Model id is optional (blank = openrouter/auto); browse models at <a href="https://openrouter.ai/models" target="_blank" rel="noopener">openrouter.ai/models</a>. Your key stays only in your data file and is never included in exports.</p>
        <div class="field" style="margin-bottom:8px">
          <label for="openrouterKeyInput">OpenRouter API key</label>
          <input id="openrouterKeyInput" type="password" autocomplete="off" spellcheck="false" placeholder="${escapeHTML(s.integrations?.openrouter?.apiKey ? 'saved (hidden)' : 'paste your OpenRouter key')}" value="${escapeHTML(s.integrations?.openrouter?.apiKey || '')}" />
        </div>
        <div class="field" style="margin-bottom:8px">
          <label for="openrouterModelInput">Model <span class="you-meta">(optional — blank uses openrouter/auto)</span></label>
          <input id="openrouterModelInput" type="text" autocomplete="off" spellcheck="false" placeholder="openrouter/auto" value="${escapeHTML(s.integrations?.openrouter?.model || '')}" />
        </div>
        <div class="panel-actions">
          <button class="btn btn-soft" id="saveOpenrouter">Save key</button>
          <button class="btn-link" id="clearOpenrouter" ${s.integrations?.openrouter?.apiKey ? '' : 'hidden'}>clear saved key</button>
          <button class="btn btn-soft" id="copyDigest">Copy AI taste-digest prompt</button>
        </div>
        <p class="you-meta" style="margin-top:8px">The digest prompt excludes reviews and one-liners by default and never contains API keys.</p>
      </section>

      <section class="panel">
        <h2>Compare with a friend</h2>
        <p>Pick a friend&rsquo;s exported tierlist JSON (from their Settings → Export). Read-only: nothing is merged into your library. Agreement is measured on titles you have <em>both</em> rated; foggy/forgot titles never pair up on either side.</p>
        <input type="file" id="compareFile" accept="application/json,.json" hidden />
        <div class="panel-actions">
          <button class="btn btn-soft" id="comparePick">Compare with their export…</button>
        </div>
        <div id="compareBox" role="region" aria-label="Comparison results" hidden style="margin-top:12px"></div>
      </section>

      <section class="panel" id="episodeBandsPanel">
        <h2>Episode grid bands — colours &amp; labels</h2>
        <p>The coloured keys in the episode <strong>Grid</strong> view (in any series' details). Each band colours your episode scores at or above its minimum; the lowest band catches everything below it. Rename, recolour, retune the thresholds — the grid, legend and your stats update instantly. This is display only: bands never touch your Overall or any score.</p>
        <div class="bandmgr-list" id="bandList">
          ${(s.episodeBands && s.episodeBands.length ? s.episodeBands : defaultEpisodeBands()).map((b, i) => `
          <div class="bandmgr-row">
            <input type="color" value="${escapeHTML(b.color)}" data-band-color="${i}" aria-label="Band colour" />
            <input type="text" value="${escapeHTML(b.label)}" data-band-label="${i}" maxlength="24" aria-label="Band label" />
            <label class="you-meta">≥ <input type="number" min="0" max="10" step="0.5" value="${b.min}" data-band-min="${i}" aria-label="Minimum score for ${escapeHTML(b.label)}" /></label>
            <button class="btn btn-soft btn-sm btn-danger" type="button" data-band-del="${i}">Remove</button>
          </div>`).join('')}
        </div>
        <div class="panel-actions" style="margin-top:10px">
          <button class="btn btn-soft btn-sm" type="button" id="bandAdd">Add band</button>
          <button class="btn-link" type="button" id="bandReset">reset to defaults</button>
        </div>
      </section>

      <section class="panel">
        <h2>Theme</h2>
        <div class="panel-actions">
          <button class="btn btn-soft" id="themeDark">Dark (cinematic)</button>
          <button class="btn btn-soft" id="themeLight">Light (paper)</button>
        </div>
      </section>

      <section class="panel">
        <h2>Clean view</h2>
        <p>When on (the default), flagged titles are hidden from the Library wall, its search, the Up next strip, Ranks, and Your stats. Flag or unflag any title from its detail panel.</p>
        <div class="panel-actions">
          <button class="btn ${s.cleanMode !== false ? 'btn-primary' : 'btn-soft'}" type="button" id="cleanToggle" aria-pressed="${s.cleanMode !== false}">Clean view: ${s.cleanMode !== false ? 'On' : 'Off'}</button>
        </div>
        <p class="you-meta" style="margin-top:12px">${cleanHidden.length} hidden:</p>
        <div class="tagmgr-list" style="margin-top:6px">
          ${cleanHidden.map(it => `<div class="tagmgr-row"><span style="flex:1;font-size:13px">${s.cleanMode !== false ? '••••••••••' : escapeHTML(it.title)}</span><button class="btn btn-soft btn-sm" type="button" data-unflag="${escapeHTML(it.id)}">Show</button></div>`).join('') || '<p class="you-meta">none flagged</p>'}
        </div>
      </section>

      <section class="panel" id="enrichPanel">
        <h2>Enrichment setup</h2>
        <p>One question at a time, metric by metric, with a line on what each score means. Leave a field empty when a title never attempted it (comedy in a grim drama); <strong>c</strong> marks a conflicted score. Answers save as you go.</p>
        <p class="you-meta" style="margin-top:8px">${es.done} of ${es.items} titles fully enriched · ${es.metricsDone} of ${es.metricsTotal} answers</p>
        <div class="panel-actions">
          <button class="btn btn-soft" id="openEnrich" type="button">${es.items && es.done === es.items ? 'Review enrichment' : es.done ? 'Continue enrichment' : 'Set up enrichment'}</button>
        </div>
      </section>

      <section class="panel">
        <h2>Danger zone</h2>
        <p>Erasing renames your data file to <code class="mono" style="display:inline">tierlist.json.erased-&lt;timestamp&gt;</code> — it is never deleted, and a backup is one rename away. Export a backup first if you want an easy restore. Deliberately kept away from everyday actions.</p>
        <div class="panel-actions">
          <button class="btn btn-soft btn-danger" id="startOver">Erase everything…</button>
        </div>
      </section>

      <section class="panel">
        <h2>About</h2>
        <p>tierlist v2 — a local poster wall for a watchlist. Scoring: love (Enjoyment) + craft (weighted mean of the rest) + meaning (Impact), weighted by the active preset above. Foggy and forgotten titles never get an Overall. Data never leaves this machine.</p>
        <p style="margin-bottom:0;color:var(--ink-mute);font-size:12px">Built as a ground-up rebuild of the old tierlist app. The old one stays untouched in ~/tierlist until you say otherwise.</p>
      </section>
    </div>
  `;
}

export function bindSettings(root, { toast, rerender }) {
  root.querySelector('#openEnrich')?.addEventListener('click', () => { location.hash = '#/enrich'; });
  const s = getState();

  // Export scope: both ticks on = Include all (the plain backup). Untick to
  // strip reviews / one-liners from the downloaded copy only.
  const exportOpts = () => ({
    includeReviews: !!root.querySelector('#exportReviews')?.checked,
    includeNotes: !!root.querySelector('#exportNotes')?.checked,
    includeUncleanTitles: !!root.querySelector('#exportUnclean')?.checked,
  });
  const sharedSuffix = (o) => (o.includeReviews && o.includeNotes && o.includeUncleanTitles ? '' : '-shared');
  const leftOut = (o) => [!o.includeReviews && 'reviews', !o.includeNotes && 'one-liners', !o.includeUncleanTitles && 'unclean titles'].filter(Boolean).join(' + ');
  root.querySelector('#exportIncludeAll')?.addEventListener('click', () => {
    for (const id of ['#exportReviews', '#exportNotes', '#exportUnclean']) {
      const el = root.querySelector(id);
      if (el) el.checked = true;
    }
  });

  root.querySelector('#exportBackup').addEventListener('click', () => {
    const opts = exportOpts();
    const doc = exportDoc(opts);
    const blob = new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `tierlist-${new Date().toISOString().slice(0, 10)}${sharedSuffix(opts)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    toast(leftOut(opts) ? `Exported — ${leftOut(opts)} left out` : 'Backup downloaded');
  });

  fetch('/api/health').then(r => r.json()).then(h => {
    const el = root.querySelector('#fileMeta');
    if (el && h.sizeBytes) el.textContent = `${s.library.length} titles · ${(h.sizeBytes / 1024).toFixed(0)} KB on disk`;
  }).catch(() => {});

  root.querySelector('#cleanToggle')?.addEventListener('click', () => {
    s.cleanMode = !(s.cleanMode !== false);
    saveSoon();
    toast(s.cleanMode ? 'Clean view on — flagged titles hidden on the wall' : 'Clean view off — everything visible');
    rerender();
  });
  root.querySelectorAll('[data-unflag]').forEach(btn => {
    btn.addEventListener('click', () => {
      const it = s.library.find(x => x.id === btn.dataset.unflag);
      if (!it) return;
      it.hideInClean = false;
      saveSoon();
      toast(`Now showing “${it.title}”`);
      rerender();
    });
  });

  root.querySelector('#exportCsv')?.addEventListener('click', () => {
    const opts = exportOpts();
    const blob = new Blob([buildCSV(exportDoc(opts))], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `tierlist-${new Date().toISOString().slice(0, 10)}${sharedSuffix(opts)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
    toast(leftOut(opts) ? `Spreadsheet downloaded — ${leftOut(opts)} left out` : 'Spreadsheet downloaded');
  });

  const restoreFile = document.getElementById('restoreFile');
  root.querySelector('#restoreBackup').addEventListener('click', () => restoreFile.click());
  restoreFile.onchange = async () => {
    const f = restoreFile.files[0];
    if (!f) return;
    let doc;
    try { doc = JSON.parse(await f.text()); } catch { return toast('That file isn’t valid JSON.'); }
    const titles = Array.isArray(doc.library) ? doc.library.length : 0;
    const box = root.querySelector('#restoreConfirm');
    box.hidden = false;
    box.innerHTML = `
      <div class="panel" style="border-color: color-mix(in srgb, var(--warn) 45%, transparent); margin-bottom:0">
        <h2 style="color:var(--warn)">Replace your library?</h2>
        <p><strong>${escapeHTML(f.name)}</strong> holds ${titles} titles. Restoring replaces everything in the current library. Export a backup first if you want an easy way back.</p>
        <div class="panel-actions">
          <button class="btn btn-soft" id="confirmRestore">Replace library with ${titles} titles</button>
          <button class="btn-link" id="cancelRestore">Cancel</button>
        </div>
      </div>`;
    box.querySelector('#cancelRestore').addEventListener('click', () => { box.hidden = true; box.innerHTML = ''; restoreFile.value = ''; });
    box.querySelector('#confirmRestore').addEventListener('click', async () => {
      try {
        await importDoc(doc);
        toast(`Restored ${titles} titles`);
        rerender();
      } catch (e) {
        toast('Restore failed: ' + e.message);
      }
      restoreFile.value = '';
    });
  };

  const startOver = root.querySelector('#startOver');
  startOver.addEventListener('click', async () => {
    if (startOver.dataset.armed === '1') {
      await clearAll();
      location.reload();
      return;
    }
    startOver.dataset.armed = '1';
    startOver.textContent = 'Erase ~/tierlist data file? Click again';
    setTimeout(() => { startOver.dataset.armed = ''; startOver.textContent = 'Erase everything…'; }, 3000);
  });

  root.querySelectorAll('[data-preset]').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.preset;
      if (!PILLAR_PRESETS[id] || s.pillarPreset === id) return;
      s.pillarPreset = id;
      saveSoon();
      fireViewRefresh();
      toast(`Preset: ${PILLAR_PRESETS[id].label} — Love ${PILLAR_PRESETS[id].love} · Craft ${PILLAR_PRESETS[id].craft} · Meaning ${PILLAR_PRESETS[id].meaning}`);
      rerender();
    });
  });

  const shareInputs = [...root.querySelectorAll('[data-share]')];
  const applyShares = (moved) => {
    const raw = {};
    for (const el of shareInputs) raw[el.dataset.share] = Math.max(0, Math.min(100, +el.value || 0));
    const key = moved.dataset.share;
    const others = ['love', 'craft', 'meaning'].filter(k => k !== key);
    const rest = 100 - raw[key];
    const otherSum = raw[others[0]] + raw[others[1]];
    const norm = { ...raw };
    if (otherSum > 0) {
      norm[others[0]] = Math.round((raw[others[0]] / otherSum) * rest);
      norm[others[1]] = rest - norm[others[0]];
    } else {
      norm[others[0]] = Math.round(rest / 2);
      norm[others[1]] = rest - norm[others[0]];
    }
    s.pillarPreset = 'custom';
    s.pillarSharesCustom = norm;
    for (const el of shareInputs) {
      if (el !== moved) el.value = norm[el.dataset.share];
      const val = root.querySelector(`[data-shareval="${el.dataset.share}"]`);
      if (val) val.textContent = `${norm[el.dataset.share]}%`;
    }
    saveSoon();
    fireViewRefresh();
  };
  shareInputs.forEach(el => {
    el.addEventListener('input', () => applyShares(el));
    el.addEventListener('change', () => {
      const c = s.pillarSharesCustom || {};
      toast(`Custom — Love ${c.love} · Craft ${c.craft} · Meaning ${c.meaning}`);
      rerender();
    });
  });

  root.querySelectorAll('[data-weight]').forEach(input => {
    input.addEventListener('change', () => {
      const m = s.metrics.find(x => x.id === input.dataset.weight);
      if (!m) return;
      const w = Math.max(0, Math.min(10, parseFloat(input.value) || 0));
      m.weight = w;
      input.value = w;
      saveSoon();
      fireViewRefresh();
    });
  });

  root.querySelectorAll('[data-taglabel]').forEach(input => {
    input.addEventListener('change', () => {
      const r = renameTag(s, input.dataset.taglabel, input.value);
      if (!r.ok) { toast(r.error === 'duplicate-label' ? 'Another tag already has that name.' : 'Tag name can’t be empty.'); rerender(); return; }
      saveSoon();
      fireViewRefresh();
    });
  });
  root.querySelectorAll('[data-tagcolor]').forEach(input => {
    input.addEventListener('change', () => {
      if (recolorTag(s, input.dataset.tagcolor, input.value).ok) { saveSoon(); fireViewRefresh(); }
    });
  });
  root.querySelectorAll('[data-tagmergebtn]').forEach(btn => {
    btn.addEventListener('click', () => {
      const fromId = btn.dataset.tagmergebtn;
      const sel = [...root.querySelectorAll('[data-tagmerge]')].find(el => el.dataset.tagmerge === fromId);
      const intoId = sel?.value || '';
      const from = (s.vtags || []).find(t => t.id === fromId);
      const into = (s.vtags || []).find(t => t.id === intoId);
      if (!from || !into) { toast('Pick a tag to merge into first.'); return; }
      const label = from.label;
      const r = mergeTag(s, fromId, intoId);
      if (r.ok) { saveSoon(); fireViewRefresh(); toast(`Merged “${label}” into “${into.label}” (${r.moved} title${r.moved === 1 ? '' : 's'})`); rerender(); }
    });
  });
  root.querySelectorAll('[data-tagdelete]').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.tagdelete;
      if (btn.dataset.armed !== '1') {
        btn.dataset.armed = '1';
        btn.textContent = 'click again';
        setTimeout(() => { btn.dataset.armed = ''; btn.textContent = 'Delete'; }, 2600);
        return;
      }
      const tag = (s.vtags || []).find(t => t.id === id);
      const r = deleteTag(s, id);
      if (r.ok) { saveSoon(); fireViewRefresh(); toast(`Deleted “${tag?.label || 'tag'}” (${r.removed} use${r.removed === 1 ? '' : 's'} removed)`); rerender(); }
    });
  });

  root.querySelector('#saveTmdbKey').addEventListener('click', () => {
    const v = root.querySelector('#tmdbKeyInput').value.trim();
    s.apiKey = v;
    saveSoon();
    toast(v ? 'Key saved — it stays on this machine' : 'Key cleared — posters/metadata pause until a key is added');
  });
  root.querySelector('#clearTmdbKey')?.addEventListener('click', () => {
    s.apiKey = '';
    saveSoon();
    rerender();
  });

  // ---- integrations -------------------------------------------------------
  if (!s.integrations) s.integrations = { mdblist: { apiKey: '', lastSyncAt: '', lastActivities: null }, aiostreams: { baseUrl: '' } };
  // Key-gated actions stay hidden until a key exists (saved or just typed) —
  // no dead buttons for options that cannot work yet.
  const syncMdbVisibility = () => {
    const has = !!(root.querySelector('#mdblistKeyInput')?.value.trim() || s.integrations.mdblist.apiKey);
    for (const id of ['#testMdb', '#syncMdb']) { const el = root.querySelector(id); if (el) el.hidden = !has; }
  };
  root.querySelector('#mdblistKeyInput')?.addEventListener('input', syncMdbVisibility);
  root.querySelector('#saveMdbKey')?.addEventListener('click', () => {
    s.integrations.mdblist.apiKey = root.querySelector('#mdblistKeyInput').value.trim();
    saveSoon();
    syncMdbVisibility();
    toast(s.integrations.mdblist.apiKey ? 'MDBList key saved on this machine' : 'MDBList key cleared');
  });
  root.querySelector('#testMdb')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const key = root.querySelector('#mdblistKeyInput').value.trim() || s.integrations.mdblist.apiKey;
    if (!key) return toast('Paste your MDBList API key first (and Save it).');
    btn.disabled = true;
    try {
      const acts = await fetchMDBListLastActivities(key);
      s.integrations.mdblist.lastActivities = acts;
      saveSoon();
      toast(`MDBList connected — last watched ${acts.watched_at || '—'} · last rated ${acts.rated_at || '—'}`);
    } catch (err) { toast(`MDBList test failed: ${err.message}`); }
    finally { btn.disabled = false; }
  });
  root.querySelector('#syncMdb')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const key = root.querySelector('#mdblistKeyInput').value.trim() || s.integrations.mdblist.apiKey;
    const box = root.querySelector('#mdbSyncBox');
    if (!key) return toast('Paste your MDBList API key first (and Save it).');
    btn.disabled = true;
    const original = btn.textContent;
    btn.textContent = 'Syncing from MDBList…';
    try {
      const [wl, watchedRaw, ratingsRaw, upnextRaw] = await Promise.all([
        fetchMDBListAll(key, '/watchlist/items', { params: { append_to_response: 'poster' } }),
        fetchMDBListAll(key, '/sync/watched'),
        fetchMDBListAll(key, '/sync/ratings'),
        fetchMDBListAll(key, '/upnext/watchlist').catch(() => ({ items: [] })),
      ]);
      const plan = planMDBListSync(s, {
        watchlist: normalizeMDBListWatchlist(wl),
        watched: normalizeMDBListWatched(watchedRaw),
        ratings: normalizeMDBListRatings(ratingsRaw),
        upnext: normalizeMDBListUpNext(upnextRaw),
      });
      renderMdbPreview(box, plan, (filtered) => {
        const res = applyMDBListPlan(s, filtered);
        saveSoon();
        toast(`MDBList sync done — ${res.added} added · ${res.updated} updated · ${res.episodesApplied} episode record${res.episodesApplied === 1 ? '' : 's'}`);
        rerender();
      });
      const meta = root.querySelector('#mdbMeta');
      if (meta) meta.textContent = 'Preview below — tick per title, then confirm. Nothing has been imported yet.';
    } catch (err) {
      toast(`MDBList sync failed: ${err.message}`);
    } finally {
      btn.disabled = false;
      btn.textContent = original;
    }
  });

  // Episode grid bands (SeriesGraph-style keys) — live on change.
  const applyBands = (next) => {
    s.episodeBands = cleanEpisodeBands(next);
    saveSoon();
    fireViewRefresh();
    rerender();
  };
  const bandListEl = root.querySelector('#bandList');
  const patchBand = (idx, field, value) => {
    const bands = (s.episodeBands || defaultEpisodeBands()).map(b => ({ ...b }));
    if (!bands[idx]) return;
    bands[idx][field] = value;
    applyBands(bands);
  };
  bandListEl?.addEventListener('change', (e) => {
    const t = e.target;
    if (t.matches('[data-band-color]')) patchBand(+t.dataset.bandColor, 'color', t.value);
    else if (t.matches('[data-band-label]')) patchBand(+t.dataset.bandLabel, 'label', t.value);
    else if (t.matches('[data-band-min]')) patchBand(+t.dataset.bandMin, 'min', parseFloat(t.value));
  });
  bandListEl?.addEventListener('click', (e) => {
    const del = e.target.closest('[data-band-del]');
    if (!del) return;
    const bands = (s.episodeBands || defaultEpisodeBands()).filter((_, i) => i !== +del.dataset.bandDel);
    if (bands.length < 1) return toast('Keep at least one band.');
    applyBands(bands);
    toast('Band removed — scores it covered fall to the next band down.');
  });
  root.querySelector('#bandAdd')?.addEventListener('click', () => {
    const bands = [...(s.episodeBands || defaultEpisodeBands()), { label: 'New band', color: '#7fb069', min: 5 }];
    applyBands(bands);
  });
  root.querySelector('#bandReset')?.addEventListener('click', () => {
    applyBands(defaultEpisodeBands());
    toast('Episode bands reset to defaults.');
  });

  if (!s.integrations.tvdb) s.integrations.tvdb = { apiKey: '', pin: '' };
  root.querySelector('#saveTvdb')?.addEventListener('click', () => {
    s.integrations.tvdb.apiKey = root.querySelector('#tvdbKeyInput').value.trim();
    s.integrations.tvdb.pin = root.querySelector('#tvdbPinInput').value.trim();
    saveSoon();
    toast(s.integrations.tvdb.apiKey ? 'TVDB key saved — season splits will apply during enrichment' : 'TVDB key cleared');
  });
  root.querySelector('#saveAioStreams')?.addEventListener('click', () => {
    s.integrations.aiostreams.baseUrl = root.querySelector('#aioStreamsInput').value.trim().replace(/\/+$/, '');
    saveSoon();
    toast(s.integrations.aiostreams.baseUrl ? 'AIOStreams base saved' : 'AIOStreams base cleared');
  });

  if (!s.integrations.openrouter) s.integrations.openrouter = { apiKey: '', model: '' };
  root.querySelector('#saveOpenrouter')?.addEventListener('click', () => {
    s.integrations.openrouter.apiKey = root.querySelector('#openrouterKeyInput').value.trim();
    s.integrations.openrouter.model = root.querySelector('#openrouterModelInput').value.trim();
    saveSoon();
    const clearBtn = root.querySelector('#clearOpenrouter');
    if (clearBtn) clearBtn.hidden = !s.integrations.openrouter.apiKey;
    toast(s.integrations.openrouter.apiKey ? 'OpenRouter key saved — AI writing enabled in Your stats' : 'OpenRouter key cleared');
  });
  root.querySelector('#clearOpenrouter')?.addEventListener('click', () => {
    s.integrations.openrouter.apiKey = '';
    saveSoon();
    const clearBtn = root.querySelector('#clearOpenrouter');
    if (clearBtn) clearBtn.hidden = true;
    toast('OpenRouter key cleared');
  });
  root.querySelector('#copyDigest')?.addEventListener('click', async () => {
    const built = buildDigestPrompt(s);
    if (!built) return toast('Nothing to digest yet.');
    try {
      await navigator.clipboard.writeText(built.prompt);
      toast('Digest prompt copied — paste it to your AI agent');
    } catch {
      const ta = document.createElement('textarea');
      ta.value = built.prompt; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch { /* noop */ }
      ta.remove();
      toast(ok ? 'Digest prompt copied — paste it to your AI agent' : 'Copy failed — open the console to grab the prompt');
      if (!ok) console.log(built.prompt);
    }
  });

  const compareFile = root.querySelector('#compareFile');
  root.querySelector('#comparePick')?.addEventListener('click', () => compareFile?.click());
  compareFile?.addEventListener('change', async () => {
    const f = compareFile.files?.[0];
    compareFile.value = '';
    if (!f) return;
    let theirs;
    try { theirs = normalizeStore(JSON.parse(await f.text())); }
    catch { return toast('That file isn’t a tierlist export.'); }
    const box = root.querySelector('#compareBox');
    if (!box) return;
    box.innerHTML = compareResultsHTML(compareLibraries(s, theirs));
    box.hidden = false;
    box.querySelector('#compareClear')?.addEventListener('click', () => { box.innerHTML = ''; box.hidden = true; });
    toast('Compared — nothing was merged into your library');
  });

  const setTheme = (t) => { document.documentElement.dataset.theme = t; s.theme = t; saveSoon(); syncThemeIcon(t); };
  root.querySelector('#themeDark').addEventListener('click', () => setTheme('dark'));
  root.querySelector('#themeLight').addEventListener('click', () => setTheme('light'));
}

// Per-title sync preview: every new title and every existing title with
// changes gets its own checkbox. Nothing applies until Confirm.
function renderMdbPreview(box, plan, onApply) {
  const s = getState();
  const keyOf = (c) => c.tmdbId ? `tmdb:${c.type}:${c.tmdbId}` : c.imdbId ? `imdb:${c.imdbId}` : `title:${String(c.title || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()}:${c.year || ''}`;
  const groups = [];
  plan.adds.forEach((cand, idx) => {
    const eps = plan.episodeUpdates.filter(e => e.addKey === keyOf({ ...cand, type: 'tv', title: cand.showTitle || cand.title }));
    const bits = [cand.state === 'watched' ? `watched ${String(cand.watchedAt || '').slice(0, 10) || '—'}` : 'watchlist'];
    if (cand.rating !== null && cand.rating !== undefined) bits.push(`MDBList ${cand.rating}/10`);
    if (eps.length) bits.push(`${eps.length} episode record${eps.length === 1 ? '' : 's'}`);
    groups.push({ kind: 'add', idx, title: cand.title, year: cand.year, poster: cand.poster, sub: bits.join(' · '), isAddKey: keyOf(cand) });
  });
  const byItem = new Map();
  for (const u of plan.updates) {
    if (!byItem.has(u.itemId)) byItem.set(u.itemId, []);
    byItem.get(u.itemId).push(u);
  }
  for (const [itemId, ups] of byItem) {
    const item = s.library.find(i => i.id === itemId);
    if (!item) continue;
    const bits = [];
    for (const u of ups) {
      if (u.state === 'watched') bits.push(`watched ${String(u.watchedAt || '').slice(0, 10) || '—'}`);
      if (u.state === 'watchlist') bits.push('on MDBList watchlist');
      if (u.rating !== null && u.rating !== undefined) bits.push(`MDBList rating ${u.rating}/10${item.rating ? ' (yours kept)' : ' (fills blank)'}`);
      if (u.state === 'upnext' && u.nextEpisode) bits.push(`next S${u.nextEpisode.season}E${u.nextEpisode.number}`);
    }
    const eps = plan.episodeUpdates.filter(e => e.itemId === itemId);
    if (eps.length) bits.push(`${eps.length} episode update${eps.length === 1 ? '' : 's'}`);
    groups.push({ kind: 'existing', itemId, title: item.title, year: item.year, poster: item.image, sub: [...new Set(bits)].join(' · ') });
  }
  if (!groups.length) {
    box.innerHTML = '<p class="you-meta" style="margin-top:10px">MDBList has nothing new for tierlist right now.</p>';
    return;
  }
  box.classList.add('mdb-sync-box');
  box.innerHTML = `
    <strong>${groups.length} title${groups.length === 1 ? '' : 's'} to review</strong>
    <span class="you-meta"> — tick exactly what should come in. Existing unseen titles update in place; your scores are never touched.</span>
    <div class="mdb-sync-list">
      ${groups.map((g, gi) => `<label class="mdb-sync-row">
        <input type="checkbox" data-mdb-group="${gi}" checked />
        ${g.poster ? `<img src="${escapeHTML(g.poster)}" alt="" loading="lazy">` : ''}
        <span class="grow">${escapeHTML(g.title)}${g.year ? ` <span class="you-meta">(${escapeHTML(g.year)})</span>` : ''}<span class="sub">${escapeHTML(g.sub)}${g.kind === 'add' ? ' · new to tierlist' : ' · already in your library'}</span></span>
      </label>`).join('')}
    </div>
    <div class="panel-actions">
      <button class="btn btn-primary btn-sm" type="button" id="mdbConfirm">Bring in ticked titles</button>
      <button class="btn-link" type="button" id="mdbCancel">Cancel</button>
    </div>`;
  box.querySelector('#mdbCancel').addEventListener('click', () => { box.hidden = true; box.innerHTML = ''; box.classList.remove('mdb-sync-box'); });
  box.querySelector('#mdbConfirm').addEventListener('click', () => {
    const chosen = new Set([...box.querySelectorAll('[data-mdb-group]:checked')].map(el => +el.dataset.mdbGroup));
    const addIdx = new Set(), itemIds = new Set(), addKeys = new Set();
    groups.forEach((g, gi) => {
      if (!chosen.has(gi)) return;
      if (g.kind === 'add') { addIdx.add(g.idx); addKeys.add(g.isAddKey); }
      else itemIds.add(g.itemId);
    });
    const filtered = {
      adds: plan.adds.filter((_, i) => addIdx.has(i)),
      updates: plan.updates.filter(u => itemIds.has(u.itemId)),
      episodeUpdates: plan.episodeUpdates.filter(e => itemIds.has(e.itemId) || (e.addKey && addKeys.has(e.addKey))),
    };
    box.hidden = true; box.innerHTML = ''; box.classList.remove('mdb-sync-box');
    const syncedAt = new Date().toISOString();
    if (s.integrations?.mdblist) s.integrations.mdblist.lastSyncAt = syncedAt;
    onApply(filtered);
  });
}

function syncThemeIcon(theme) {
  document.getElementById('iconMoon').style.display = theme === 'dark' ? 'none' : '';
  document.getElementById('iconSun').style.display = theme === 'dark' ? '' : 'none';
}
