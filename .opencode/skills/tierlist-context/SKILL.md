---
name: tierlist-context
description: Continue work on the tierlist (v2) app leanly — snapshot-first, budget-protecting. Use at the start of any tierlist session, and whenever the owner says "continue", "what's next", "status", "update github", or types short/simple English.
---

# Tierlist Context (lean continuation)

Goal: be fully ready from the owner's simple English, without burning
context re-deriving history. This skill + `CONTEXT.md` + `AGENTS.md`
replace the Dec 13–19 mega-thread entirely.

## Start (cheap, in order)

1. Read `CONTEXT.md` (repo root) — snapshot, locked decisions, dead list,
   open items, and the simple-English dictionary.
2. `AGENTS.md` is auto-loaded (invariants + architecture) — follow it.
3. Verify the 3 numbers only: `git status` (clean?), `git log --oneline -3`
   (HEAD), test tail if state matters:
   `TIERLIST_DATA_DIR=$(mktemp -d) node --test tests/`

## Owner shorthand

Infer intent generously from short/typo'd English; smallest reasonable
interpretation; state the assumption in one line; act. Full dictionary in
`CONTEXT.md`. Examples: "update github" = explicit-stage commit + push
(never `data/`); "what's next" = ranked options + one recommendation;
"status?" = one line.

## Budget rules (hard)

- Never bulk-load `data/tierlist.json`, whole dirs, or old threads.
  Targeted grep/small reads; small query scripts against the data file.
- Never re-read the Dec 13–19 thread. If a slice is truly needed:
  `t3_thread_read` with `view:"messages"`, position-ranged, user turns +
  long finals only. Ask first if the pull is large.
- No subagent swarms/critic loops unless the owner explicitly asks.
- Personal data never leaves this PC (AGENTS invariant 8): stage files
  explicitly, never `git add -A` into `data/`, screenshots/tests use
  fixtures/tmp copies only.

## Locked decisions (don't re-add unasked)

Compare and Preset Gauntlet were built then dropped by the owner;
AIOMetadata fully removed; Taste DNA and Tonight are pinned (no new
visualisations/rethink until reopened); mobile/Electron/Tauri/PWA rejected.
Full list in `CONTEXT.md`.

## After meaningful change

- Update `CONTEXT.md`'s snapshot (HEAD/VERSION/tests/open items) —
  replace stale facts, don't append a changelog.
- Smallest diff that satisfies the ask; verify (tests + screenshot when UI);
  report in ~10 lines, leading with the outcome.
