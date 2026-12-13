# Live integration checks

Recorded 2026-12-13. Fixture tests (`tests/integrations.test.mjs`, fake fetch)
prove parsing/planning; this file records what the **live** endpoints answered
when exercised from this machine with the app's own client code
(`src/js/integrations.js`, default global `fetch`).

## AIOMetadata — REMOVED (owner call, 2026-12-13)

The AIOMetadata enrich feature (detail ⋯ menu button, Settings base URL,
`fetchAioMeta`/`applyAioMeta` in `integrations.js`) was fully removed at the
owner's request. Earlier live probes found public roots serve an
*unconfigured* manifest whose `/meta` answers 404, so enrich only ever
worked with a configured `/stremio/<uuid>` instance — and the owner decided
TMDB + MDBList + AniList cover the metadata needs. Do not re-add without
being asked. (Historical probe details are in git history.)

## MDBList — live-verified 2026-12-13 with owner key

- Unauthenticated probe first: `GET /sync/last_activities` → **HTTP 401**
  “Authentication required… '?apikey=<key>'”, confirming the auth scheme.
- With an owner key (supplied via the git-ignored `integration-keys.local.txt`,
  transferred into `integrations.mdblist.apiKey` in the data file; never
  printed): `last_activities` OK, and watchlist/watched/ratings/up-next all
  fetched and normalized successfully.
- Sync planner verified against a real personal library by applying the plan
  to a **clone**: new watched titles queued as adds, existing titles matched
  for updates, episode records attached to their shows. The real library was
  **not** mutated by the MDBList test: importing still goes through the
  Settings per-title checklist, pull-only, never overwriting owner ratings.

## TVDB — live-verified 2026-12-13 with owner key (no PIN)

- `POST https://api4.thetvdb.com/v4/login` with the owner's key (pin omitted —
  non-subscriber key) → **token issued**. `GET /series/{id}/episodes/default`
  (paginated, Bearer) returns `EpisodeBaseRecord`s as documented.
- Full-library split pass written to the real data file (`.bak` kept,
  zero user-field changes verified by diff): every series in the library
  applied, including one-long-season anime correctly remapped onto TVDB
  season boundaries (the issue-#438 shape).
- Gate lesson (fixed same day): the first pass refused several series
  because TVDB Season-0 extras (one long-running drama carries 244!)
  sank overall coverage — their season ≥1 coverage was actually
  0.98–1.00. Coverage now judges regular seasons only, and the Specials
  display column counts only specials actually mapped. Re-run applied
  the remainder at 0.98–1.00.
- Browser-verified on the real data: series details show the
  “TVDB seasons · TMDB data” badge, TVDB season picker and the episode
  grid. Keys now live in `integrations.tvdb` / `integrations.mdblist` /
  `apiKey` (TMDB) in the data file — the intake file
  `integration-keys.local.txt` remains git-ignored scratch.
- AIOMetadata was removed entirely later the same day (see above).

## Re-running these checks

With a key/config saved in Settings, the same paths are exercised by the UI
(Test connection / Sync). From a terminal, replicate with
the exported client functions in `src/js/integrations.js`
(`fetchMDBListLastActivities`, `fetchMDBListRatings`) pointed at the saved config —
results of the unauthenticated probes above are the baseline to compare against.
