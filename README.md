# tierlist

A small local app for keeping your own watchlist: poster wall, your own scoring system
(metrics + weights, not stars), episode tracking, notes and reviews. Everything lives in
one JSON file on your machine (`data/tierlist.json`). No account, no cloud, no analytics.
Posters/metadata come from TMDB (and TVDB/MDBList only if you add keys in Settings).

Not a streaming app — it tracks what you've watched and what you thought of it.

## Screenshots

A demo library (well-known public titles with real TMDB poster art and demo scores — not anyone's real watchlist):

<img src="screenshots/v3/wall.png" width="880" alt="Library poster wall: Tonight's hero pick above the poster grid">

<img src="screenshots/v3/detail.png" width="880" alt="Title details: Measured score capped by a focus metric beside the Given gut score, focus chips, tags and flags">

<p><img src="screenshots/v3/ranks.png" width="435" alt="Ranks on the Overall scale, S to F tiers"> <img src="screenshots/v3/play.png" width="435" alt="Play: the Séance blind poster trial"></p>

<img src="screenshots/v3/enrich.png" width="880" alt="Enrichment setup asking one metric question at a time, with live Overall">

<p><img src="screenshots/v3/you.png" width="435" alt="Your stats: Taste DNA genre affinity bars and fingerprint"> <img src="screenshots/v3/settings.png" width="435" alt="Settings: privacy export toggles (reviews, one-liners, unclean, scores, episodes) that never include API keys"></p>

## What's new in 0.4.0

Everything below is new since 0.3.0 (several items arrived across the 0.3.x loop — they’re introduced together here):

- **Given vs Measured scores.** Every title now carries two overalls, always labelled in words: **Your system** (Measured — computed from your 14 metrics under the active preset) and **Given** (your own gut overall, e.g. “just shy of 10” — editable in details and in the c Docket). They’re allowed to disagree; Your stats’ marked-vs-calculated gaps now use them live.
- **Focus & preset per title** (Detail → Focus & preset). Tick the metrics that *define* a title and Measured is capped at the lowest focus score + 2 — a romance-focused anime with Romance at 4 can’t measure above 6 however perfect everything else is. Pick a per-title preset (Balanced/Heart/Critics/Meaning-led/**Custom** from your Settings sliders) instead of the global one. “Suggest from genres” proposes focus metrics from the title’s genres; with an OpenRouter key saved, “Suggest with AI” does the same from scores — either way every suggestion is just chips you can untick.
- **Tonight, rebuilt as a decision.** One hero pick (freshest-rated recent Continue within 14 days, then undated highly-rated, then stale-but-loved, then Start/One-sitting) with its reason and runtime, above a deduped row with reserved slots for undated/stale runners-up. **Quit & record** lives on watched episode rows: quit in place with an optional reason, the receipt (“Dropped after S01E03 — pacing”) persists by the title, stays searchable, and the title never resurfaces in Tonight or Up Next again.
- **Marginalia search.** Wall search now matches your episode titles and episode notes too, and a hit in your own writing shows the matched line on the card, highlighted. Clicking the result lands on that exact episode with its note expanded.
- **Taste DNA, redesigned.** The Nuvio-style donut is gone (its geometry lied for multi-genre titles). Genre affinity is now bars: share of watched titles *and* how highly you rate each genre, click through to the filtered wall. Fingerprint panel: decade pillar profiles, most-divisive titles, preset flips, blind spots (click through to your unstarted titles there).
- **Wrapped + AI.** Coverage-honest year narrative (years only from dated finishes, coverage printed) with a sharper deterministic text. With your own OpenRouter key in Settings, “Write it with AI” narrates from the same stripped stats — the button simply doesn’t exist without a key. Key-free path: copy the taste-digest prompt for a local agent — see [docs/ai-wrapped.md](docs/ai-wrapped.md) and the **`tierlist-wrapped`** skill.
- **Play** (key `4`): **The Séance** (daily blind poster trial for the memory lane — guess foggy/forgot/scored, desaturated art sharpening on reveal; guesses never write to the file) and **The c Docket** (rule on every conflicted cell: set a number, keep `c` on purpose, or blank-reviewed — pillar split shown behind each `c`).
- **Privacy exports, completed.** Besides Reviews / One-liners / Unclean titles, exports can now exclude **Scores** (metrics, Given, external ratings) and **Episodes & frames** entirely. Downloaded exports **never** carry API keys — including legacy top-level key spellings found by audit and now purged on load. Settings carries linked mini-guides for getting TMDB/MDBList/TVDB/OpenRouter keys.
- **Fetching is incremental.** Stats view never fetches. Episode guides only fetch incomplete seasons (complete seasons at known counts are never refetched; explicit Refresh forces), merges preserve your ticks/scores/notes, and a stale-guide monthly revalidation discovers grown seasons.
- **Dropped on purpose:** Compare-with-friends and the Preset Gauntlet game were built, judged, and removed (overlap too rare to mean anything; a quiz about a setting you may not care about). The donut is gone. If it needs a tutorial, it didn’t ship.

## Running it

You need Python 3.9+. That's the only dependency (the server is Python stdlib; the front end
is vanilla JS/CSS, no build step, no Electron). The setup/launcher scripts check for Python
and try to install it for you (winget on Windows, Homebrew/Xcode tools on macOS, your package
manager on Linux — you may get a sudo/UAC prompt); if that fails they point you to python.org.

**Download:** grab `tierlist-<version>.zip` from Releases, unzip it anywhere, then:

- **Windows:** double-click `start.bat` (it opens your browser; `stop.bat` stops it if you ever need to). If it says Python is missing, install Python 3 from python.org with "Add to PATH" ticked.
- **Linux/macOS:** `./start.sh` (`./stop.sh` to stop by hand).

Optional, once: run `./setup.sh` (Linux/macOS) or `setup.bat` (Windows) to get a **Tierlist desktop icon / Start Menu shortcut** that launches the app like a normal program (Linux: app-menu entry + Desktop copy; macOS: `tierlist.app` in ~/Applications; Windows: Desktop + Start Menu links). Delete the icon anytime to undo.

Both launchers open tierlist in a **dedicated app window** (no tabs, no address bar) when a Chromium-family browser is installed, so it sits in your dock/taskbar like a native app — closing the window stops the pings and the server exits as usual. Prefer a normal browser tab? Set `TIERLIST_PLAIN_BROWSER=1` before launching (or `TIERLIST_BROWSER=<path>` to pick a specific Chromium-family browser).

Or clone this repo and run the same scripts. You normally never stop it: the server shuts
itself down ~2.5 minutes after you close the tierlist tab (the app pings it every 20s while
open; no pings → it exits). Close the tab, server dies; run it again and it's back. If the
tab is somehow still open but the server is gone, the app shows your last saved copy with a
banner and keeps a local mirror until you relaunch.

Manually: `python3 server.py 8765`, then open http://localhost:8765/
On Linux there's also a desktop entry (`tierlist2.desktop`) — adjust its paths to where you unpacked it.

First run asks before doing anything. **Import my library** loads the bundled seed
(a small demo library), **Restore a backup…** brings in any old tierlist export,
**Start blank** gives you an empty wall.

## Your data

Everything you see is stored in `data/tierlist.json`.

- Any browser on this machine reads and writes the same file — http://localhost:8765 is the same library in Chrome, Helium, Firefox…
- `data/tierlist.json.bak` holds the previous save (kept automatically, atomic writes).
- Any AI or script with filesystem access can read it directly — that's the point of a file over browser storage.
- `Settings → Export (.json)` downloads a dated copy. The **Export includes** toggles (Reviews / One-liners / Unclean titles) let you leave your writing — or the titles you flagged “Hide in Clean view” — out of the exported copy when sharing a library; your library itself always keeps everything. `Restore backup…` replaces the library after a two-step confirm.
- `Erase everything…` **renames** the data file to `tierlist.json.erased-<timestamp>` — never deletes.

The file is the same shape the old tierlist app exported, plus `version: 2`. Old exports
import cleanly (v1 migrations are built in). Nothing from the old app's
`localStorage` is touched — migrate via export/restore if you want to move copies around.

## Frames — your peak moments

Inside a title's details there's a **Frames** band. Two ways to fill it:

- Click **+ Add frames** and pick images — they're uploaded straight into `data/screenshots/<Title>/`.
- Or drop images into `data/screenshots/<Title>/` with your file manager — reopening the title shows them automatically.

Drag frames to reorder (order is manual and stored in the title's record). Click one to view
it fullscreen (arrows to travel, Esc to close). The × deletes the file from disk — two-step,
since it's your data. Only image formats a browser renders: jpg, png, webp, gif, avif.
In the lightbox you can attach an optional date/time to any frame (click `+ time` in the caption;
it shows as a chip on the thumbnail — free text, so `2026-11-11` or `ep 7 · ~21:40` both work).
Every title already has its folder (`data/screenshots/<Title>/`) — drag images in batches,
they appear on next open.

## Scoring — your system

**Overall = love + craft + meaning, weighted by the active scoring preset** (default Balanced: love 50 + craft 30 + meaning 20; also Critics 20/60/20, Heart 70/10/20, Meaning-led 30/20/50 — Settings → Scoring preset)

| Pillar | What it is |
| --- | --- |
| love 50 | Enjoyment |
| craft 30 | weighted mean of the other 12 metrics, ×weights from Settings |
| meaning 20 | Impact |

A pillar with no scores drops out and its share is redistributed. Blank cells never count.
`c` = conflicted (shown, never in math). `-1` clears a cell. Per-title weight overrides are
in the data model (`item.weights`) and the Settings panel edits the global weights.
Foggy and forgotten titles never get an Overall — they live in their own memory lane.

**Ranks — taste scales (key `2`):** the same scores, sliced four ways — Overall (your active preset), **Emotional** (Enjoyment alone), **Critic** (craft alone), **Meaning** (Impact alone) — each tiered on fixed bands (S 9–10 · A 8–9 · B 7–8 · C 5–7 · D 3–5 · F below 3). Blank on a scale is *unscored*, never F, and memory-lane titles get no tier on any scale. Click a poster to open it.

**Enrichment setup:** instead of a bulk rate-everything table, new libraries get a one-time, one-question-at-a-time setup (`#/enrich`, from Settings → Enrichment setup or the empty wall) that walks each title metric by metric — explaining what each score means, adapted to the title (animation vs live-action craft, and so on). Blank legitimately means “never attempted it”, `c` means conflicted, answers save as you go, and each title ends with a place for your one-liner and review. “Can’t judge the rest? Finish it” completes a title as-is (unwatched or unjudgeable) so the queue moves on, and Review enrichment can reopen it later.

## You — your stats

The **You** view (key `3`) is computed live from scores you already entered — nothing is invented and nothing leaves the machine. Era drift (average Overall per era, with the n's), averages by category/type/status, your metric profile (what you score highest, what you leave blank, what you set ×2 but rarely use), love vs craft splits, marked-vs-calculated rating gaps, conflicted (`c`) cells, the memory lane, and everything not yet scored. Foggy/forgot titles never contribute an Overall anywhere. Click any title to open it. Titles also carry **alternative titles** from TMDB (original + localized names) — searchable on the wall, shown in details under “Also known as”, and editable there. Tag definitions are managed in **Settings → Tags** (rename/recolor/merge/delete with use-counts); the wall has a tag filter and a bulk “Tag multiple” mode.

Keys: `/` search · `1`–`5` views · `a` add a title · `Esc` close · arrows move across the wall posters (Enter opens) · in details `←/→` travel titles, `↑/↓` hop metric boxes · `Enter` commits a cell. Wall also has poster Size (S/M/L), grouping, and hover quick actions (cycle status / watch-next).

## Taste DNA, Tonight, Wrapped & AI

**Your stats** leads with a **Taste DNA** profile in the app’s own language: genre affinity bars (share of watched titles per genre *and* how highly you rate each, with an honest denominator — “based on X of Y watched titles”; percentages are prevalence, not a partition), movie/series balance, approximate watch time from cached runtimes — plus a fingerprint panel (decade profiles, most-divisive titles, preset flips, blind spots). Everything computes from fields already in your file; viewing stats never fetches anything.

The wall’s **Tonight** strip leads with one hero pick and its reason (freshest-rated recent Continue, then undated/stale loved runs, then Start/One-sitting), above a deduped row with reserved slots for undated and stale-loved runners-up — so picking something tonight is a look, not a browse. **Right-click** any poster or Tonight item for quick actions that don’t need the detail page: mark the next episode watched, toggle Watch next, cycle status, hide in Clean view, remove from Tonight for today, or Quit &amp; record where you stand.

**Play** (key `4`) is a small arcade over your own data, guesses never written to the file: **The Séance** deals five blind posters a day — call whether each is foggy, forgotten, or scored by you, guess its score, then the reveal sharpens it (the memory lane becomes the game, never scored by it); **The c Docket** puts every conflicted metric cell on trial (set a number, keep `c` on purpose, or blank-reviewed).

**Wrapped** is coverage-honest: a year is only claimed from dated finishes, with the coverage printed beside it. With your own OpenRouter key in Settings (optional), “Write it with AI” narrates it from a privacy-stripped digest (no keys, no reviews/one-liners by default); without a key the built-in offline text works. The same digest can be copied as a prompt for a local AI agent — see [docs/ai-wrapped.md](docs/ai-wrapped.md) and the **`tierlist-wrapped`** skill in `.opencode/skills/tierlist-wrapped/`. Series details gain a **Catch-up recap** (recently watched, your top/bottom episodes, up next) in the Episodes band.

## Episodes — per-episode watching, scores and notes

Series carry their own **Episodes** band in details, separate from the show's score: season picker (Specials included), episode search, sort (order / unwatched first / highest rated), stills and air dates, a progress bar with “up next”, **Mark watched** per episode, your own 0–10 / `c` / blank score per episode, and a note per episode — plus a clean **Grid view** (seasons as rows, episodes running horizontally across, your score in each cell, per-season average closing each row; click a cell to open the enlarged episode beside the grid). Detail panels open under a cinematic backdrop banner whose sampled colour bleeds downward through the panel (Nuvio-style dynamic tint, silent fallback when sampling fails). The **List | Grid tabs** switch modes, and the grid's coloured rating keys (Absolute Cinema → Garbage by default) are customisable — colour, label and threshold per band — in Settings → Episode grid bands, or via the legend's Customise shortcut. Episode scores never feed the show's Overall — they're a record of their own. Episode guides load from TMDB automatically when you open a series (and eagerly on app launch / via the enrich script below), then cache in your data file. The wall shows your next episode on the poster (e.g. `S02E04 next`), and **Your stats** gains an Episodes panel: totals, highest-rated episodes, what's in progress.

**TVDB season splitting (optional, Settings → Integrations):** for anime TMDB often numbers everything as one long season while TVDB splits proper aired seasons. With a TVDB v4 key (+ subscriber PIN only if your key needs one), enrichment maps your TMDB episodes onto TVDB's grouping — matched by cumulative count and verified by title/air date, ambiguous matches rejected, coverage-gated so a bad mapping never applies. TMDB titles/stills/overviews stay primary (TVDB images only fill blank stills); your watched/rating/note data is never renumbered — the split is a display layer (`tvdbSeason/tvdbNumber` per episode, badge “TVDB seasons · TMDB data”).

## MDBList sync — pull your watchlist in (read-only bridge)

Settings → **Integrations**: paste your MDBList API key (mdblist.com → Preferences → API; free tier works), **Test connection**, then **Sync from MDBList…**. It pulls your MDBList watchlist, watched history, ratings and next-episode pointers (which themselves follow your Trakt/Simkl sync if you linked those to MDBList). Sync shows a **per-title checklist first** — tick exactly what comes in — then applies: new watched titles arrive as Completed with their watched date, watchlist titles as Planning, episode watched/rating records land on the show. MDBList's simple 1–10 rating is stored separately (`mdblistRating` + a platform chip) and your detailed scores always win. **Pull-only by design** — tierlist never writes back to MDBList. Keys live in your data file's `integrations` block, on this machine only.

## Enrich everything, cache it

Opening the app quietly backfills missing metadata for the whole library — posters/backdrops, IMDb/TVDB ids, seasons and **full episode guides** for every series, trailer, runtime, TMDB score — and anime get a detached AniList score. Everything caches into `data/tierlist.json`, so later opens are instant. Titles you add fetch their rich data immediately too. Prefer the terminal? `node scripts/enrich.mjs` does the same full pull with progress output (atomic write, `.bak` kept, your words/scores/episode notes never overwritten).

## Platforms vs you — detached scores, contrasted

Platform numbers (TMDB, IMDb, MDBList, AniList) are **not your ratings** and never enter your Overall. In details they show as small chips beside your own score; in **Your stats → Platforms vs you** tierlist contrasts them: whose average sits closest to your Overall, and your “soft spots” — titles you rate 2.0+ above the platforms. Trailer/runtime and external links (TMDB/Trailer/AniList) live in details too, plus a **Refresh metadata** button (in the detail ⋯ menu) that re-pulls TMDB posters/episodes and the TVDB season split (see [docs/live-integrations.md](docs/live-integrations.md)).

## Development

```bash
node --test tests/*.test.mjs    # scoring, migrations, server roundtrip (sandboxed, never touches real data)
python3 server.py 8765
```

Layout: `server.py` (stdlib HTTP, static + `/api/data` GET/PUT/DELETE, atomic writes) ·
`src/` (front end, ES modules, no build step) · `seed/tierlist.json` (bundle loaded on first
run only, after you click Import) · `tests/` · `screenshots/` (README/release images, demo data only) · `data/` (your library; git-ignored — never commit it).

API keys are optional and stay only in your data file — guides with direct links sit under each key field in Settings: TMDB (free; [themoviedb.org/settings/api](https://www.themoviedb.org/settings/api) → Settings → API → copy the API Key v3), MDBList (free; [mdblist.com/preferences/#api](https://mdblist.com/preferences/#api) → Preferences → API), TVDB v4 (free project key or subscriber; [thetvdb.com/api-information](https://thetvdb.com/api-information) → Dashboard → Account → API Keys → Create a v4 API Key; PIN only for user-supported keys). AniList needs no key. No key is bundled in the source.

**Privacy for contributors/forks:** `data/` (your library, API keys, screenshots) and
`integration-keys.local.txt` are git-ignored and must never be committed — `.gitignore`
enforces this. Note `seed/tierlist.json` is the bundled first-run library; replace it
with your own demo data before publishing a fork you share publicly.
