# PLAN.md — meta / pre-plan (no build until Gate 1 passes)

Created 2026-12-26 on owner return. This is the *pre-build* layer: state of
play, simple rules, agent roster, gates. Feature detail lives in
[CONTEXT.md](/home/xero/tierlist-v2/CONTEXT.md) (snapshot + locked decisions)
and [AGENTS.md](/home/xero/tierlist-v2/AGENTS.md) (invariants + architecture).
Replace stale facts here; never append a log.

## Where we were (verified 2026-12-26, unchanged since Dec 20)

- `master` @ `8d22615`, VERSION `0.4.0`; **uncommitted pile** on top:
  Tonight priority ladder (Watching > Planning), episode bulk buttons
  (mark season unwatched / watched-till-here), pizza pillar-share sliders.
  Plus the Dec-19 setup trio (CONTEXT.md, tierlist-context skill, AGENTS.md).
- Tests: 180 pass / 2 skipped (fixture-only). Tree otherwise clean.
- **Owner rules in force:** don't release until enough accumulates (agent
  proposes the cut); Taste DNA pinned; owner judgement of the Dec-20 pile
  (ladder / pizza / right-click menu) still outstanding.

## The 5 starred repos — verdicts from README reads (orchestrator, Dec 26)

| Repo | What it is | Verdict for tierlist |
|---|---|---|
| MengTo/Skills | Huge visual-effects skill library (3D, games, landing pages) | **Pattern only.** Steal: prompts-are-assets, specs > vibes, references > paragraphs, no-AI-slop, score-to-target loop. Skip the effects themselves. |
| wondelai/skills | 67 book-framework skills + 14 guided journeys + `hillclimb` quality loop | **Cherry-pick later, never all 67** (context poison). Patterns worth stealing: phase docs that survive sessions (what CONTEXT.md already does here), hillclimb scoring, Shape-Up appetite. |
| meta/astryx | Meta design system: React 19 + StyleX, 150+ components, beta | **Skip adoption** (rewrite + build step vs our vanilla/no-build stance). Principles only: guidance > enforcement, strong conventions, earned by measurement, theme = CSS variables (already our token approach). |
| nextlevelbuilder/ui-ux-pro-max-skill | Searchable styles/palettes/fonts/UX guidelines + design-system generator | **Already installed in this harness.** Use on demand for specific UI passes; do not retheme — tierlist already has an identity (warm monochrome + terracotta, DESIGN.md). |
| thesysdev/openui | Generative-UI framework: LLM streams UI in OpenUI Lang | **Skip adoption** (runtime framework + model surface vs invariants). Note the idea: render only components you define — relevant to AI-digest prompt design, nothing more. |

## Simple rules (deliberately non-specific)

1. **Plan before build.** One slice, written down, owner-visible before code.
2. **Judge on screen.** A change isn't done until it's been looked at (screenshot) or test-proven — say which.
3. **Smallest diff that works.** No speculative architecture, no new deps/build step without the owner asking.
4. **Context is a budget.** Snapshots over history; targeted reads only; nobody re-reads the mega-thread.
5. **Personal data never leaves this PC.** Fixtures/tmp for tests and shots; explicit staging only.
6. **Simple or let it go.** If it can't be explained in one sentence, cut or simplify it.
7. **Release is a separate, deliberate act** — only when the pile warrants it (owner rule, Dec 20).
8. **Verify cheap, report honest.** HEAD + tests + clean?, in that order; unknowns stated as unknowns.

## Gates (how work flows now)

- **G0 Orient** — verify the 3 numbers (HEAD, tests, tree). Cheap, every return.
- **G1 Plan** — slice + test plan + kill criteria written here/CONTEXT.md,
  reviewed by orchestrator (Ember), shown to owner in the showcase. **No build before G1.**
- **G2 Build** — smallest diff, pure logic in DOM-free modules where the
  codebase already does that, tests beside behaviour.
- **G3 Verify** — full suite + screenshot for UI; owner judgement requested explicitly.
- **G4 Close** — update CONTEXT.md snapshot, commit when owner says; release only per rule 7.

## Agent roster (varied models, plan-only this round)

Orchestrator: **Ember 1.1 Free** (primary workhorse too — the better one,
owner-confirmed Dec 26; hands-on keyboard, owns gates + synthesis).
Workhorse is Ember's call: Ember by default, hy4.1 for bounded mechanical
jobs when that serves the task. DeepSeek is for small ideas, hard nuts,
creative angles, and second opinions — sized to its 200k window.

| Agent | Model | Job (sized to the model) | Status |
|---|---|---|---|
| Design / big-idea planner | `opencode/muse-ember-1.1-free` | Next build slice + pizza-reorder verdict + kill criteria | completed Dec 26 |
| Ideas / hard nuts / second opinion | `openrouter/deepseek/deepseek-v4.1-flash-1214` | Small-context jobs only: idea calls, hard bounded problems, creative angles, independent second verdicts (200k window — no bulk code reads) | completed Dec 26 (README verdicts) |
| Workhorse (bounded, Ember's call) | `openrouter/tencent/hy4.1-flash` | Mechanical jobs at orchestrator discretion: inventories, checklists, bounded transforms — never final judgement | completed Dec 26 — trial passed, kept bounded |

All three briefed **plan/review only — no edits, no commits**. Returns land
in the sections below when they complete; orchestrator reconciles conflicts.

### Agent returns (all three in, reconciled Dec 26)

No conflicts needing owner arbitration: Ember's slice (attempt-first,
compact move) is compatible with DeepSeek's steals (checklist + hillclimb
rubric slot into G3) and hy4.1's risks (G3 manual checks + release gaps at
G4). **G1 plan = Ember slice**, gated on owner judging the current pizza
placement first (see showcase decisions). Orchestrator fix shipped with
this reconciliation: `normalizeShares` negative clamp + test.

- Ember (next slice + pizza verdict): **Attempt-first rating** — finish the
  Dec-20 direction: Detail shows/confirms what a title attempts (pillar
  shares, preset default) *before* scoring, same screen. Moment: rating a
  just-finished title in under a minute, impression fresh. One-sentence
  test: “Say what it tried to do, then score it — in that order.”
  **Pizza verdict: move above the grid, compact form only** — one collapsed
  Attempt row (preset name + shares) with a Tune expander holding the
  existing sliders; sliders move (not duplicated), Focus & preset keeps
  focus cap/preset/Reset. Rules: invisible-by-default (zero extra clicks on
  the common path), one home per control, pure math stays pure. Kill
  criteria: any untouched title's Measured changes; scores pushed below the
  fold; owner always skips tuning after ~10 ratings → revert + cut pizza UI.
- DeepSeek 1214 (repo verdicts): **converges with orchestrator.** MengTo
  SKIP catalogue / steal the no-AI-slop pre-ship audit habit; Wondelai
  ADOPT-LATER pattern-only (hillclimb as a manual stakes-tier rubric, not
  agent loops); Astryx SKIP adoption / steal CSS-variable theming +
  documented conventions; ui-ux-pro-max ADOPT-NOW as reference-only —
  steal its pre-delivery checklist (contrast, focus, reduced motion,
  reflow, accessible truncation) into a small DESIGN_CHECKLIST.md; OpenUI
  SKIP / note component-contract prompt generation. Top-3 steals ranked:
  (1) UI-Ux-Pro-Max pre-delivery checklist, (2) hillclimb discipline,
  (3) Astryx tokens+conventions pattern.
- hy4.1 (pile inventory + risks): **trial verdict — keep as bounded
  workhorse.** Exact inventory (11 modified, 2 untracked, grouped
  ladder/episodes/pizza/docs), no commands failed. Real finds: (1)
  `normalizeShares` had no negative guard → fixed Dec 26 (clamp ≥0 +
  test); (2) global callers (`ranks`, `settings`, `wrapped`) still use
  `pillarShares(state)` so per-title pizza/preset can make some displays
  disagree with a title's Measured — known follow-up class (same as
  presetId before it), not a new bug; (3) TVDB-split “watched till here”
  order + DOM handlers have no automated coverage → manual checks listed
  at G3; (4) release gaps: VERSION/tag, v3 screenshots predate the pile,
  README untouched, migration round-trip still open. Release script has
  no test gate (note for G4).

## Decisions recorded (owner, 2026-12-26, via showcase questions)

1. **Commit the pile now** as a checkpoint — commit + push, still **no
   release**, no version bump. Release stays parked until enough accumulates.
2. **Pizza: judge current placement first.** The attempt-first compact move
   is the G1 candidate but is *not* approved to build until the owner has
   judged the current Focus & preset pizza in the app.
3. **hy4.1: keep, bounded — at Ember's call** (see roster). Ember 1.1 is the
   primary workhorse; DeepSeek 1214 = small ideas / hard nuts / creative /
   second opinions.
