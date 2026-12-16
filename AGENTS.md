# AGENTS.md — tierlist (v2)

Ground-up rebuild of the old app at `~/tierlist` (kept untouched). Same data shape, new architecture.

## Invariants — do not break these

1. **Consent first.** Nothing imports, wipes, or overwrites without an explicit click and a confirm. No auto-run flows on load. The seeder runs only on the first-run screen, only from the button.
2. **The file is the truth.** `data/tierlist.json` is the store; the server serves/mutates it atomically (tmp + rename + `.bak`). The front end mirrors to localStorage for resilience but the file wins.
3. **Never unlink user data.** Erase = rename to `tierlist.json.erased-*`. Tests run with `TIERLIST_DATA_DIR` pointed at a tmp dir — never at the real one (see `tests/api.test.mjs`).
4. **Foggy/forgot firewall.** `itemOverall` returns `null` for them everywhere. No exceptions, no "small hint" of a number.
5. **Blank is never punished.** Missing scores drop pillars out, shares renormalize. `c` displays, never counts.
6. **No gradients, no glass for its own sake, no emoji in UI or code.** Posters are the only saturated things on screen. Warm monochrome + terracotta accent. Fraunces for display, Plus Jakarta Sans for UI, JetBrains Mono for meta. (The frosted panes on the top bar, badges and modals were explicitly requested by the owner — keep them tasteful, not decorative.)
7. **No network beyond the configured metadata services.** TMDB by default; MDBList (pull-only, key in `store.integrations.mdblist.apiKey`) and AniList only as below. No analytics, no fonts beyond the two CDNs, no CDNs for JS/CSS. **External/platform scores are detached display data** (`item.externalRatings{}`, `item.mdblistRating`, `item.anilist`) — they never feed `itemOverall`, never overwrite the owner's `rating` except filling it when blank, and tierlist never writes back to MDBList. **One owner-added exception:** OpenRouter (`store.integrations.openrouter`, owner-pasted key) called only on an explicit “Write it with AI” click, with `buildExportDoc`-stripped payloads (secrets always redacted); the offline template is the default and needs no key. The same digest works key-free via a local agent (skill id `tierlist-wrapped`, `docs/ai-wrapped.md`).
8. **This PC's personal data never leaves it.** `data/tierlist.json` (+ `.bak`/`.erased-*`), `data/screenshots/`, `integration-keys.local.txt`, API keys, and exports containing reviews/one-liners are local-only and gitignored — never committed, pushed, or included in a release zip. Stage code/docs/tests explicitly; never `git add -A` into `data/`. Tests and screenshots use fixtures/tmp copies, never the real library contents in public artifacts.
9. **Simple or let it go.** If a feature starts getting hard to explain or complicated to use, prefer cutting or simplifying it over educating around it. Non-essential features (Play, Wrapped AI, deep stats) may be ignored by a user who doesn't care — that is fine; essentials (data safety, API-key handling, scoring truth) get the clarity budget instead and never get simplified away. Options that require an API key stay **hidden** until a key is saved/present — no dead/disabled controls (key-entry fields themselves always show; that is setup, not an option).

## Architecture

- `server.py` — stdlib `http.server`, threading. Routes: static from `src/`, `/api/health`, `/api/data` (GET 204/200, PUT validated + atomic, DELETE renames), `/api/ping` (client heartbeat), `/seed/*` read-only for first run.
- **Lifecycle:** the app pings `/api/ping` every 20s while the tab is open. A watchdog thread exits the server after 150s without any request (env `TIERLIST_IDLE_LIMIT`). Closing the tab is the stop button — do not re-add a manual Stop action to the desktop entry.
- **Offline degrade:** if the API is unreachable at load (or dies mid-session), the app falls back to the localStorage mirror, shows an `#offlineBanner`, and keeps edits local (`local copy — server off`). Relaunch restores the file as truth.
- **Posters are 3:4**, 16px radius. `.card-poster` must stay `display:block` or `aspect-ratio` is silently ignored (inline elements don't take it).
- `src/js/app.js` — boot, hash routing (`#/wall` `#/ranks` `#/you` `#/play` `#/settings`; `#/enrich` off-nav), global keys (1–5 views).
- `src/js/store.js` — all persistence. `saveSoon()` debounces 700ms; `exportDoc()` for backups (adds `exportedAt`). Shareable exports pass `{includeReviews, includeNotes, includeUncleanTitles}` — stripping (writing fields deleted — episode notes go with one-liners — `hideInClean` titles dropped, and API keys/PIN ALWAYS redacted in downloaded exports) is pure in `exportOptions.js` (`buildExportDoc`, clone-only, never touches the live store) and Settings applies the same choice to JSON and CSV.
- `src/js/migrate.js` — normalizer for any v1/v2 export. Backfills pillar metrics, migrates statuses.
- `src/js/scoring.js` — pure math incl. pillar presets (`PILLAR_PRESETS`, `pillarShares(state)`, custom shares). Keep it DOM-free; tests import it directly.
- `src/js/wall.js`, `detail.js`, `settings.js`, `addTitle.js`, `enrich.js`, `welcome` (in app.js) — views. Mutations happen on the object, then `saveSoon()`, then re-render. `#/enrich` is the off-nav one-time enrichment setup; `enrichProgress.js` is its DOM-free bookkeeping (reviewed metrics, per-item completion, media kind).
- `src/js/insights.js` — pure stats for the You view (era drift, metric profile, pillars, gaps, memory lane). DOM-free like `scoring.js`; foggy/forgot never contribute an Overall. `src/js/you.js` only renders it.
- `src/js/ranks.js` — pure taste scales + tier bands for the Ranks view: Overall (active preset), Emotional (love/Enjoyment), Critic (craft), Meaning (Impact) via `pillarBreakdown`; fixed S≥9 A≥8 B≥7 C≥5 D≥3 F<3. Blank on a scale = unscored, never F; foggy/forgot get no tier on any scale. `src/js/ranksView.js` only renders it (scale remembered in localStorage).
- `src/js/taste.js` / `tonight.js` / `wrapped.js` / `compare.js` / `recap.js` / `digest.js` / `openrouter.js` — pure DOM-free logic behind the You-view Taste DNA + fingerprint panels, the wall Tonight buckets, coverage-honest Wrapped (years only from dated `watchFinished`, coverage always printed), read-only friend-export Compare (Settings panel, Pearson on co-rated Overall only), per-series catch-up recap (Detail Episodes band), and the AI digest/Wrapped prompts built from privacy-stripped exports. Stats read cached genres/runtimes/episode ticks only — viewing never fetches. TMDB episode fetching is incremental: `incompleteSeasons()` skips seasons already stored complete at their known counts (no 12-season cap), merging preserves watched/rating/note.
- `src/js/tags.js` — pure tag-definition ops (rename/recolor/merge/delete + use counts) behind the Settings tag manager. `item.altTitles[]` cleaned by `cleanAltTitles` in `migrate.js`, filled from TMDB, searchable on the wall.
- `src/js/frames.js` — Frames: per-title screenshot galleries. Files on disk at `data/screenshots/<Title>/`; order is manual (drag), stored in `item.screenshots`; server routes `GET /api/screenshots/<folder>` (list), `PUT` (upload, image exts only, never overwrites silently), `DELETE` (removes file), `GET /screenshots/<folder>/<name>` (the image).
- `src/js/tmdb.js` — TMDB client; key from Settings only (`store.apiKey`, no bundled key in source). `enrichMissing()` backfills posters/meta/episodes quietly (app launch + `scripts/enrich.mjs` run it with `withEpisodes`/`withAniList`); no-ops when no key is saved.
- `src/js/episodes.js` — pure per-episode ops: `item.episodes{"season:number":{title,still,watched,rating,note}}`, progress/next-episode. Metadata merges never clobber watched/rating/note. Episode scores never feed a show's Overall.
- `src/js/integrations.js` — MDBList pull sync (watchlist/watched/ratings/upnext normalizers + previewable `planMDBListSync`/`applyMDBListPlan`; Settings shows a per-title checklist before anything applies) and per-title MDBList ratings bundle (`fetchMDBListRatings`/`cacheAllMDBListRatings`, cached detached in `externalRatings`, warmed for the whole library on launch), AniList anime scores (detached), external reference links (no play links — owner call). Fetchers take injectable `fetchImpl` for tests. **Pull-only: no push path exists — do not add one without the owner asking.** (AIOMetadata enrich was fully removed 2026-12-13, owner call — do not re-add without being asked.)
- `src/js/tvdb.js` — TVDB v4 client (login omits-empty-pin, token cached in memory only) + `buildSeasonSplit`/`applySeasonSplit`: maps TMDB episodes onto TVDB aired-season grouping (cumulative-count, title/airdate-verified, ≥70% coverage gate). Display-only fields (`tvdbSeason/tvdbNumber/tvdbEpisodeId/absoluteNumber` on episodes, `item.tvdbSeasons`, `item.seasonSplit`) — storage keys/watched/ratings never renumber. `episodes.js` display helpers (`displaySeasons`, `regularSeasons` (Specials excluded from counts/completion), `episodesByDisplaySeason`, `episodeGrid`) drive the picker/grid/next-episode. See Nuvio issue #438 for the origin problem.
- Store-level `integrations`: `{ mdblist:{apiKey,lastSyncAt,lastActivities}, aiostreams:{baseUrl}, tvdb:{apiKey,pin} }` (cleaned by `cleanIntegrations` in `migrate.js`). Owner key intake file: `integration-keys.local.txt` (blank values, git-ignored — the app does not read it; values belong in Settings).

## Data model (per title)

`{ id, tmdbId, title, year, type(tv|movie), overview, image, altTitles[] (search-only, Latin-script, never displayed), genres[], tmdbStatus,
   addedAt, tags[], scores{metricId:0-10|'c'}, weights{metricId:×}, status, era, category,
   progress, watchStarted, watchFinished (free text), note, review, rating,
   watchNext, foggy, forgot, memoryEnjoyment, watchSites[], collections[], vtags[],
   screenshots[] (filenames, manual order — files live in data/screenshots/<Title>),
   imdbId, tvdbId, traktId, seasons[], episodes{} ("s:n" → ep meta + watched/rating/note),
   nextEpisode{season,number,title,airDate}, externalRatings{tmdb,imdb,mdblist,anilist,…} (detached),
   mdblistRating, mdblistState, trailerYoutube, runtimeMinutes, logoUrl, logoCheckedAt, anilist{},
   enrich{reviewed{metricId:true}, doneAt} }`

Metric weights: global in `store.metrics[].weight` (Settings edits), per-title in `item.weights` (wins).
Store-level prefs: `pillarPreset` (+`pillarSharesCustom`) for pillar shares, `posterDensity` (s/m/l), `wallPrefs` (persisted wall sort/group/filters), `episodeBands` (grid colour keys `{label,color,min}` desc — display only, cleaned by `cleanEpisodeBands`).
Eras: `item.era` links to `store.phases[].code` (P-1…P3).

## Known gaps / good next steps

- Ranks shipped (`#/ranks`): fixed S–F bands on four taste scales (Overall, Emotional, Critic, Meaning). Possible follow-up: preset-blend scales (Heart-led / Critics-led Overall) once the pure-pillar scales prove enough.
- Compare shipped (Settings → Compare with a friend, read-only file-in via `compare.js`) and AI taste digest shipped (`digest.js`: copyable prompt from a stripped export; optional owner-key OpenRouter writing in Wrapped). Possible follow-ups: tier-board share image, preset-blend rank scales, watch-log (`watches[]`) enabler for honest dated Wrapped/recaps.
- Tests: add migration round-trip for a real `data/tierlist.json` copy before any schema change ships.
