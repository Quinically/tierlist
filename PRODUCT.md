# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

One primary user: the owner-operator, alone. Desktop browser is primary; mobile web is a secondary, already-supported surface. There are no other accounts, roles, or audiences.

## Product Purpose

Keep a personal watchlist as a poster wall, score every title with a personal system instead of generic stars, and see one's own taste reflected back (era drift, metric profile, tag averages). Success is the owner actually recording scores/notes/tags after watching, rediscovering posters on the wall, and trusting the stats view because it is computed only from data they entered.

## Positioning

A local, one-file, single-user scoring instrument — not a social catalog. The mechanism no neighbor can truthfully copy: Overall = love (Enjoyment) + craft (weighted metrics, per-title overrides) + meaning (Impact), weighted by a named preset (default Balanced 50/30/20; also Critics, Heart, Meaning-led), eras (P-1…P3) as life chapters, personal tags as the important layer, and a foggy/forgot memory lane that never receives an Overall. Blank cells are never punished; shares renormalize.

## Operating Context

Solo use at a personal machine, in short sessions: browse the wall, open a title, score it in details or the enrichment setup, tag it, check the You view. Keyboard-driven (`/` search, `1`–`3` views, `a` add, `Esc`, arrow travel, Enter to commit). Posters/metadata come from TMDB; everything else is the owner's, stored in one JSON file on this machine (`data/tierlist.json`), served by a local Python stdlib server that exits when the tab closes. **End state (owner-confirmed at init, 2026-12-13): the app will eventually be published to a public GitHub repository once it is good enough — deliberately not yet; until then it stays local.**

## Capabilities and Constraints

- Poster wall first; artwork is the primary content. Views: Wall, You (insights), Settings; the one-time enrichment setup lives off-nav (#/enrich).
- Per-episode tracking inside series (watched, own scores, notes) — separate from the show's Overall; eager cached enrichment (episode guides, ids) on launch/add.
- Opt-in integrations, pull-only: MDBList sync behind a per-title checklist, AniList anime scores, Stremio watch links. Platform scores are detached reference data, contrasted in You ("soft spots"), never mixed into Overall.
- Scoring pillars and foggy/forgot firewall are invariants: memory-lane titles never get an Overall, tier, or average.
- File is the truth: server writes atomically (tmp + rename + `.bak`); erasure renames, never unlinks; nothing imports/wipes without explicit consent.
- Local-first, no analytics. Network only to configured metadata services: TMDB by default; MDBList (pull-only, owner-supplied key) and AniList (anime scores) as opt-in integrations. GitHub publication is the intended end state, not a current one (see Operating Context).
- Vanilla JS/CSS, no build step, no framework. Python 3 stdlib server only.
- Keyboard flows and autosave-on-edit are product behavior, not decoration.
- Magical-gimmick features are out of scope; enrichment is functional (tags, alternative titles, stats).

## Brand Commitments

Name: tierlist. Voice: plain, first-person owner tooling ("your library", "scored yours"). No social features, no public claims, no invented metrics about the owner beyond what they entered.

## Evidence on Hand

- Real library: `data/tierlist.json` — git-ignored, never published with the repo; the working/demonstration data on the owner's machine.
- Bundled seed: `seed/tierlist.json` (small generic demo library, no personal data or keys) for first-run import.
- Tests: `tests/` (scoring, insights, tags, alt titles, migration, frames, API).

## Product Principles

1. Posters carry the color; chrome stays quiet.
2. Blank is never punished — missing data drops out, never counts against a title.
3. Honest lanes: foggy/forgotten titles are memory, not ratings.
4. The file belongs to the owner: local, inspectable, erasable only by rename.
5. Stats must show their n — small samples are labeled, never smoothed over.

## Accessibility & Inclusion

No specific user needs stated. Baseline held for all work: WCAG AA contrast, visible focus, `prefers-reduced-motion` support, generous targets where practical, status never conveyed by color alone.
