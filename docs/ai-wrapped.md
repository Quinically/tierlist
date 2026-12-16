# AI Wrapped & taste digest — two ways

tierlist can turn your scores into a Year-in-Review (“Wrapped”) and a taste
portrait two ways. Both start from the same privacy-stripped digest builder
(`src/js/digest.js` → `buildDigestPrompt` / `buildWrappedPrompt`).

## 1. In-app, via OpenRouter (optional, your key)

Settings → **AI — OpenRouter (optional)**: paste your key from
<https://openrouter.ai/keys> and optionally a model id (blank = `openrouter/auto`;
browse <https://openrouter.ai/models>). Then in **Your stats → Wrapped**, click
“Write it with AI”. The app sends only the stripped digest JSON — no API keys
are ever included, reviews/one-liners are excluded by default, unclean titles
can be excluded with the export toggles. Nothing is sent when you don’t click.
Without a key, the deterministic offline Wrapped text always works.

## 2. With a local AI agent (no key, no network)

If your agent can read files on this machine (e.g. OpenCode/Claude Code with
filesystem access):

1. In tierlist Settings, use **Copy AI taste-digest prompt** (or Export with
   Reviews/One-liners unticked for a shareable file).
2. Give the agent the prompt **plus** this repo’s skill:
   **skill id `tierlist-wrapped`** — `.opencode/skills/tierlist-wrapped/SKILL.md`.
3. The agent follows the skill’s honesty rules and writes the Wrapped/taste
   portrait. Nothing leaves the machine unless you paste it somewhere.

## Honesty rules (both paths)

- Films have no watch timestamp in tierlist. A year may only be claimed from
  a dated `watchFinished`; coverage (“dated finishes n of m completed”) must
  be stated next to any year claim.
- Foggy/forgot titles have no Overall and get no tier — mention them only as
  remembered titles (plus `memoryEnjoyment` if present).
- Blank scores mean “never attempted”, `c` means conflicted. Neither is a
  low score; never average them in.
- External platform scores (TMDB/IMDb/MDBList/AniList…) are detached
  reference data, never the owner’s opinion and never an Overall input.
