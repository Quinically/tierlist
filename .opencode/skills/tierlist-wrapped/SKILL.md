---
name: tierlist-wrapped
description: Write an honest tierlist Wrapped / taste portrait from a privacy-stripped tierlist digest prompt or export. Use when the user asks for their Year in Review, taste DNA/digest, or "wrapped by AI" from tierlist data.
---

# Tierlist Wrapped

Turn a tierlist taste digest into a short, honest Year-in-Review and taste portrait.

## Inputs (use only what is provided)

- A digest prompt from tierlist (Settings → Copy AI taste-digest prompt, or Your stats → Wrapped), and/or
- A tierlist export JSON the user exported deliberately (Settings → Export, ideally with Reviews/One-liners unticked unless the user asks for writing-based commentary).

Never ask for or read API keys. If the data contains keys (`apiKey`, `integrations.*.apiKey`, TVDB `pin`), ignore those fields entirely and warn the user once that their export contained secrets.

## Rules

- Only claim a year where dated finishes support it; always state coverage (“dated finishes: n of m completed”) next to any year claim. tierlist films have no watch timestamp — `watchFinished` is free text.
- Foggy/forgot (memory-lane) titles have **no Overall and no tier, ever**. Mention them only as remembered titles, plus `memoryEnjoyment` if present.
- Blank score = never attempted (costs nothing); `c` = conflicted (never averaged). Do not treat either as zero or as a low score.
- External platform scores (TMDB/IMDb/MDBList/AniList/MAL/RT/Letterboxd/Metacritic) are detached reference data — contrast them with the owner's Overall if useful, never present them as the owner's opinion or blend them into one.
- Use titles, years, genres, pillars (love/craft/meaning), eras and tags exactly as given. Do not invent titles, dates, genres, or view counts.

## Output

1. **The year** — finishes count with coverage, top titles, genre centre of gravity, watch-time if provided.
2. **Taste DNA** — top genres, movie/series balance, pillars (what they love vs respect), blind spots.
3. **Drift** — era/decade movement only where sample sizes in the data support it; otherwise say the n is too small.
4. **Three from the backlog** — specific planning/watch-next titles from the data, each with a one-line reason tied to their profile.

Keep it tight, specific, and dry. If the data is too thin for a section, say so in one line instead of filling space.
