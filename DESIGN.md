---
name: tierlist
description: A local poster wall for a personal watchlist — near-black cocoon, artwork provides all color.
colors:
  accent: "#D08A7C"
  accent-deep: "#B4685A"
  accent-ink: "#17100E"
  bg: "#121212"
  surface: "#181818"
  surface-2: "#1F1F1F"
  surface-3: "#252525"
  ink: "#FFFFFF"
  ink-soft: "#B3B3B3"
  ink-mute: "#A7A7A7"
  ok: "#9DB380"
  warn: "#FFA42B"
  err: "#F3727F"
  paper-bg: "#F6F6F6"
  paper-surface: "#FFFFFF"
  paper-ink: "#111111"
  paper-accent: "#B4685A"
typography:
  display:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "clamp(22px, 2.6vw, 28px)"
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "22px"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "'JetBrains Mono', ui-monospace, monospace"
    fontSize: "11px"
    fontWeight: 500
    letterSpacing: "0.14em"
rounded:
  sm: "8px"
  md: "12px"
  poster: "12px"
  frame: "16px"
spacing:
  main-x: "clamp(16px, 3vw, 32px)"
  main-y: "clamp(18px, 3vw, 36px)"
  panel: "18px 20px"
  gutter: "14px"
components:
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.bg}"
    rounded: "999px"
    padding: "9px 18px"
  button-soft:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.ink}"
    rounded: "999px"
    padding: "9px 18px"
  chip:
    backgroundColor: "transparent"
    textColor: "{colors.ink-soft}"
    rounded: "999px"
    padding: "5px 12px"
  poster-card:
    backgroundColor: "{colors.surface-2}"
    rounded: "{rounded.poster}"
    padding: "0px"
  sidebar-nav-active:
    backgroundColor: "{colors.surface-3}"
    textColor: "{colors.ink}"
    rounded: "999px"
    padding: "9px 12px"
---

# Design System: tierlist

## Overview

**Creative North Star: "The Quiet Gallery".**

Synthesis, translated from three reference systems in the awesome-design-md collection (Spotify, Runway, Linear): a near-black cocoon where the artwork is the only color, an interface that retreats to hairlines and pill controls, and a single functional accent reserved for focus, selection, progress, and key numbers. Posters are the album art of this library — the UI stays achromatic so they glow.

Headlines are plain functional titles (Library, Rate, Your stats, Settings) in a single grotesk voice with tight tracking. No slogans, no eyebrows, no decorative color. The layout is a persistent left sidebar (search, views, Era/Status/Tag filter lists with counts, Add, saved state, theme) beside a scrolling content column; on narrow screens it collapses to a top block with scrollable filter chips. Desktop-first; mobile is a supported collapse.

**Key Characteristics:**
- Near-black surface ladder (#121212 → #181818 → #1F1F1F → #252525), hairline borders, no visible panel chrome competing with art.
- One grotesk (Inter) at weights 400/600/700; JetBrains Mono reserved for data and meta.
- Pill geometry for every interactive control; posters at 12px radius with heavy soft shadows.
- Terracotta accent (#D08A7C) is functional only: focus rings, selection, progress, Overall column, queue badges.
- Primary buttons are inverted (white pill, black text) in both themes.

## Colors

Achromatic near-black ladder; the single chromatic accent is muted terracotta. Light theme is a paper inversion with a deepened green for contrast.

### Primary
- **Terracotta** (#D08A7C): focus rings, text selection, progress bars, Rate Overall column, podium scores, Up-next priority badges. Never backgrounds, never decoration.

### Neutral
- **Cocoon Black** (#121212): app background (dark).
- **Wall Surface** (#181818): sidebar, panels.
- **Raised Surface** (#1F1F1F): inputs on hover/focus, pressed chips.
- **Lifted Surface** (#252525): active nav, emphasized tiles.
- **Pure Ink** (#FFFFFF): primary text on dark.
- **Silver** (#B3B3B3): secondary text, inactive nav.
- **Muted Gray** (#A7A7A7): meta labels and counts (≥4.5:1 on surfaces).
- **Paper** (#F6F6F6 / #FFFFFF, ink #111111, accent #B4685A): light-theme equivalents.

### Semantic
- **Negative Red** (#F3727F), **Warning Orange** (#FFA42B): errors, conflicted cells, destructive isolation — always paired with text labels.

### Named Rules
**The One Accent Rule.** Terracotta appears only where it means something: focus, selection, progress, your key numbers. If everything is terracotta, nothing is.

## Typography

**Display Font:** Inter, system-ui, sans-serif
**Body Font:** Inter, system-ui, sans-serif
**Label/Mono Font:** JetBrains Mono, ui-monospace, monospace

**Character:** One grotesk voice from display to caption; hierarchy comes from weight (700 headings, 400 body, 600 buttons) and size, with tight negative tracking on titles. Mono is reserved for data so scores and counts read as instrument readouts.

### Hierarchy
- **Display** (Inter 700, clamp(22px, 2.6vw, 28px), 1.1, -0.02em): page titles only — Library, Rate, Your stats, Settings. Plain words, sentence case, no taglines.
- **Title** (Inter 700, 22px, 1.2): detail panel title, section heads.
- **Body** (Inter 400, 14px, 1.5): UI text, fields, panels.
- **Label** (JetBrains Mono 500, 11px, 0.14em, uppercase): micro-labels, table heads, badges, counts.

### Named Rules
**The Plain Title Rule.** Page titles name the view and nothing else. Personality lives in structure and data, never in a headline slogan.
**The Compact Scale Rule.** Type stays in a 10–28px functional range; emphasis comes from weight contrast, not giant display sizes.

## Layout

Desktop shell: 252px sticky sidebar (view nav, independently scrolling Era/Status/Tag filter lists with counts, Add/saved/theme pinned at the bottom) + flexible content column (max ~1560px, padded clamp(16px, 3vw, 32px)). The wall toolbar (filters/group/size/sort) is sticky under the slim masthead while shelves scroll beneath it, and an Up next strip (priority queue posters) sits above the grid when queued titles exist. Wall grouping turns the grid into era/status/category shelves with ruled section heads (name, count, average). Poster density: Small ≥104px, Medium ≥148–168px, Large ≥212px columns, 3:4 posters. Rate is a wide table inside a horizontally scrolling frame with sticky Title and Overall columns and pillar-grouped header rows. Detail is a centered ~980px panel: sticky header (thumb, title/meta, Overall + pillars, prev/next buttons), then Score | Your take sections, then Frames. Your stats leads with three insight cards and a Top rated podium, then a two-column panel grid. ≤1020px: sidebar collapses to a top block (search, nav row, scrollable filter-chip rows, Add + theme); content stacks single-column. Mobile is supported, not designed separately.

## Elevation & Depth

Hierarchy by surface ladder and hairlines, with deliberately heavy shadows on dark (light shadows vanish on near-black). Posters carry a resting shadow and deepen it on hover; the modal floats on the heaviest shadow in the system.

### Shadow Vocabulary
- **Poster rest** (`0 8px 20px rgba(0,0,0,0.45)`): every poster, always — artwork sits lifted off the cocoon.
- **Poster hover** (`0 16px 40px rgba(0,0,0,0.55)`): hover/focus lift with 4px rise.
- **Modal** (`0 24px 64px rgba(0,0,0,0.6)`): detail panel over scrim.

### Named Rules
**The Heavy-On-Dark Rule.** Shadows on near-black surfaces must be strong enough to read; subtle ones are invisible and therefore absent by accident.

## Shapes

Pill geometry for every interactive control (999px buttons, chips, selects, nav items, single-line inputs). Posters and panels use small comfortable radii (12px); the modal 16px. No gradients anywhere in chrome — color comes only from artwork (and tag dots, which are data). Badges on artwork are small frosted capsules confined to corners.

## Components

### Buttons
- **Shape:** full pill (999px), uppercase 12px label with 0.08em tracking, weight 600.
- **Primary:** inverted — ink ground, bg-colored text (white pill on dark, black pill on light). One per region.
- **Secondary:** raised surface with hairline border; hover fills surface-3.
- **Focus:** 2px terracotta outline (`:focus-visible`), never removed.

### Chips
- **Style:** transparent ground, hairline border, silver text, pill shape.
- **State:** pressed inverts to ink ground with bg text (filters); tags carry a color dot, label, and mono use-count. Poster tags collapse to one chip (dot + first tag + `+N`) top-left and expand on hover/focus to reveal all.

### Cards / Containers
- **Poster card:** 3:4 artwork, 12px radius, heavy resting shadow; title single-line ellipsized below, mono year/type meta. Badges (era, status/memory ribbon, Overall) are small frosted capsules confined to corners; era badge hides when already grouped/filtered by era.
- **Panels:** surface ground, hairline border, 12px radius, 18px 20px padding.
- **Up next strip:** queued posters (priority badge in green) in a horizontal row above the grid; click opens detail.

### Inputs / Fields
- **Score inputs:** borderless transparent with a hairline underline; hover/focus fills raised surface and green underline. `c` = conflicted (ochre), blank = not attempted (never punished).
- **Text fields:** raised ground, hairline border, pill radius for single-line, 14px for multiline; labels above, 11px mono.
- **Selects:** pill radius with native chevron.

### Navigation
- **Sidebar:** wordmark, search pill, vertical view links (active = lifted surface pill, bold white, no accent fill), then Era/Status/Tag filter lists with mono counts and tag color dots, then Add (primary pill), saved state, and theme toggle pinned at the bottom. Mobile: top block with horizontal nav and scrollable filter-chip rows.

### Signature: Era Shelves
Wall grouping by Era renders ruled section heads (era name, title count, rated average) above each poster row, newest era on top (P3 … P-1 last). Era also exists as a sidebar filter with counts.

### Signature: Memory Lane
Foggy/Forgot titles never show an Overall anywhere (wall, detail reads “memory lane”, stats exclude them). On the wall they carry a Foggy/Forgot ribbon instead of a score.

## Do's and Don'ts

### Do:
- **Do** let posters be the only saturated objects; keep chrome near-black, flat, and quiet.
- **Do** reserve terracotta for focus, selection, progress, and key numbers only.
- **Do** show counts and averages with their n — small samples are labeled, never smoothed.
- **Do** keep score inputs borderless until hover/focus; blank must look calm, not broken.
- **Do** preserve keyboard flows: `/` search, `1`–`4` views, arrows across posters, `←/→` detail travel, `↑/↓` metric hops, Enter commit/next.
- **Do** keep focus visible, trapped in modals, and restored to the invoking element on close.

### Don't:
- **Don't** add slogans, eyebrows, or hero headlines — titles name the view.
- **Don't** introduce a second accent hue for chrome; status/mood color lives in data (tags, scores), not furniture.
- **Don't** use gradients or glass decoratively; frosted pills on artwork are the only glass allowed.
- **Don't** use thin shadows on dark surfaces — they vanish.
- **Don't** convey state by color alone (status/memory labels always carry text).
- **Don't** display alternative titles anywhere — they exist only as search data (Latin-script/romaji + English).
