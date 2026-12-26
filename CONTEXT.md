# CONTEXT.md — tierlist (v2) session snapshot

Distilled replacement for the giant Dec 13–19 thread *“Remove Separator for
Bleeding Hero”* (2,766 items). **Read this instead of re-reading that thread.**
[AGENTS.md](/home/xero/tierlist-v2/AGENTS.md) holds architecture + the 9
invariants; this file holds current state, locked decisions, and how the
owner talks. Keep the snapshot fresh: replace stale facts, never append a log.

## How the owner talks (simple English is enough)

The owner writes short, typo'd, non-native English. Infer intent generously,
take the smallest reasonable interpretation, state your assumption in one line,
then act. Do not ask clarifying questions you can resolve from this file.

| Owner says | Means |
|---|---|
| `go` / `continue` | Start now, don't re-ask |
| `what's next` | Short ranked options + your one recommendation |
| `status?` | One line: HEAD, tests, clean?, next decision |
| `update github` | Stage explicitly (never `data/`), commit, push; check if a release bump is due and say so |
| `make it better/improve` | One bounded pass on that surface only, screenshot-verified |
| `remove X` | Fully gone (UI + code + docs); if it touches stored user data, confirm first |
| `fix this` + screenshot | Judge visually, fix that surface, re-shoot |
| `remember this: …` | Write it into this file or AGENTS.md, then confirm in one line |
| `looks good` | Landed. Stop unless told otherwise |

Copy-paste starters that all work as-is: `continue` · `what's next?` ·
`status?` · `fix this: …` · `make X better, keep it simple` ·
`update github` · `release it` · `remember this: …`

## Context budget — hard rules (owner-set, 2026-12-19)

This setup exists to relieve a huge context window and cache misses.
Protecting the budget matters more than re-deriving history:

- Never bulk-load `data/tierlist.json`, whole directories, or old threads.
  Targeted `grep` + small reads only; query the data file with small scripts.
- Never re-read the Dec 13–19 mega-thread. If old detail is truly needed,
  pull only that slice: thread `t3_thread_read`, `view:"messages"`,
  position-ranged (user turns + long finals only — never activity/tool spam).
- No subagent swarms / critic loops unless the owner explicitly asks.
  One focused pass, verified, beats a fleet.
- Verify cheaply: `git status`/`git log --oneline -5` + test tail
  (`TIERLIST_DATA_DIR=$(mktemp -d) node --test tests/`). Trust, but verify
  the 3 numbers (HEAD, clean?, test count) — not the whole history.
- After meaningful change: update the snapshot below, commit the file with
  the work (explicit staging only).

## Snapshot — verified 2026-12-26 (re-verify cheaply, don't trust blindly)

Meta/plan layer: [PLAN.md](/home/xero/tierlist-v2/PLAN.md) (gates G0–G4,
agent roster, repo verdicts). G1 candidate = attempt-first compact pizza
move; owner chose judge-current-placement-first (Dec 26) — not yet approved
to build. Model roster: Ember 1.1 = orchestrator + primary workhorse;
hy4.1 = bounded workhorse at Ember's call; DeepSeek 1214 = small ideas /
hard nuts / creative / second opinions. Known follow-up:
global-share callers (Ranks/Settings/Wrapped displays) can disagree with
a tuned title's Measured — same class as per-title presetId before it.

- Branch `master`, synced with `origin/master`. Dec-20 pile + Dec-19/26
  setup committed Dec 26 as a checkpoint (no release, no version bump).
- [VERSION](/home/xero/tierlist-v2/VERSION) = `0.4.0` (tag `v0.4.0` at
  `05e2cfa`); post-tag work (right-click menu, Tonight ladder, episode bulk
  buttons, pizza shares) is on master but **not yet in any release zip**.
- Tests: 180 pass, 0 fail, 2 skipped (fixture-only).
- **Release rule (owner 2026-12-20): don't release yet.** Accumulate until
  enough has piled up; the agent proposes the cut when it warrants one.
- Screenshots: `screenshots/v3/` (7 shots, demo fixture + real TMDB posters,
  never owner items). README gallery points there.
- App: stdlib `server.py` + vanilla JS in `src/js/`; launch via
  `start.sh`/`start.bat` (Chromium `--app` window). No build step, no deps.

## What exists now (one line each — details in AGENTS.md)

- **Wall** `#/wall`: poster grid, search (notes/snippets included — Marginalia),
  filters, tag overlay popover, right-click quick menu, Tonight priority
  ladder (Watching → Planning → small tail; hero = top of ladder).
- **Detail**: bleeding hero (72px tail), TMDB title logo, detached external
  rating chips under poster, **Measured vs Given** (Given = `item.rating` gut
  score), Focus & preset (per-title `presetId` incl. Custom, tuned-pizza
  `pillarShares` override with sliders, `focusMetrics`
  cap Measured at lowest focus + 2, genre-suggest free / AI-suggest key-gated),
  custom season picker (Specials excluded from counts), episode grid + bands,
  inline row-level Quit & record with persisted `dropReason` receipt, Frames.
- **Ranks** `#/ranks`: Overall / Emotional / Critic / Meaning scales,
  S≥9 A≥8 B≥7 C≥5 D≥3 F<3, blank ≠ F, foggy/forgot = no tier.
- **You** `#/you`: stats, Taste DNA affinity bars (no donut), fingerprint,
  Wrapped (offline template default; OpenRouter AI only on explicit click,
  key-gated UI hidden without a key).
- **Play** `#/play`: Séance (de-blurred blind posters) + c-Docket. Gauntlet dropped.
- **Enrich** `#/enrich`: off-nav one-question-at-a-time setup (replaced Rate tab);
  blank = reviewed, `c` = conflicted, “haven’t watched” finishes the title.
- **Settings**: export toggles (Reviews / One-liners / Unclean / Scores /
  Episodes & frames; keys ALWAYS redacted), API-key mini-guides, integrations
  (TMDB, MDBList pull-only, AniList, TVDB season split — all detached/key-gated).

## Locked owner decisions — do not re-litigate, do not re-add unasked

- Compare-with-friends and Preset Gauntlet: **built, then dropped by the
  owner** (shared titles too rare; Gauntlet replaced by Focus/preset).
- AIOMetadata enrich: fully removed (2026-12-13). AIOStreams settings note kept.
- Taste DNA: **pinned** (owner-confirmed 2026-12-20) — no new visualisation
  modes until the owner reopens it. Tonight's pin was lifted by the owner
  the same day (see ladder below).
- **Tonight simplified (2026-12-20):** priority ladder Watching > Planning >
  small tail (One sitting / Almost scored / Rewatch); hero tiers, stale
  demotion and row-slot machinery deleted (`priorityLadder` in tonight.js,
  the one rule). Fallback Up-next queue sorted by the same ladder.
- **Rating rework direction (2026-12-20):** express what a title *attempts*
  as a tunable pillar-share “pizza” first, defaulting to the preset, then
  rate. First slice shipped: pizza + 3 sliders in Detail → Focus & preset
  (`item.pillarShares` overrides preset/global Measured; changing preset or
  Reset restores the default). Owner to judge visually; moving the attempt
  step above the score grid (“tune, then rate”) is not yet done.
- **Episode bulk actions (2026-12-20):** “Mark season unwatched” button
  (counterpart to Mark season watched; keeps ratings/notes) and per-episode
  “Watched till here” (marks through the selected episode in its season).
  Pure helpers `setSeasonWatched` / `markWatchedThrough` in episodes.js.
- **No release until enough accumulates (2026-12-20)** — see snapshot.
- Mobile app: last priority, forget it. Electron/Tauri/PWA: rejected as junk.
- Invariants 8+9 (AGENTS.md): personal data never leaves this PC; simple-or-
  let-it-go (one-sentence test); key-gated options hidden until a key exists.

## Dead list — superseded, ignore if seen in old threads/commits

Rate tab · genre donut · stacked Tonight buckets · stalest-guilt hero ·
Details-form quit (TV) · full-blur Séance · glass-pill rating chips ·
2-line collapsed overview · ⋯/morph-to-X menu button · no-expand tag chip ·
tan accent · Specials-as-season · cast line · IMDb/TVDB/MDBList links ·
native `<select>` popups · the Dec 14 fork thread (zero unique content).

## Open items (as of snapshot)

1. **Release:** deliberately pending only — accumulate until enough
   (owner 2026-12-20). Agent proposes 0.5.0 when the pile warrants it;
   pending pile: context menu, Tonight ladder, episode bulk buttons, pizza.
2. **“Custom button” (ambiguous ask):** agent assumed per-title Custom preset
   (`05e2cfa`), flagged it, owner never confirmed. Pizza sliders now cover
   per-title tuning — owner to confirm if anything else was meant.
3. Taste DNA visualisations: pinned. Tonight: ladder shipped, owner to judge.
4. Owner's own enrichment pass in-app (manual; nothing app-side blocks it).

## If context ever runs low again

Don't bulk-read anything. Hand off the same way this file was made:
messages-only, user turns + long finals, position-ranged, then
cross-check HEAD/tests/git. Update this file's snapshot and continue here.
