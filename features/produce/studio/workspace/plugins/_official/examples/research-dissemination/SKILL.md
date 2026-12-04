---
name: research-dissemination
description: |
  Research dissemination analytics dashboard in a single HTML file. A channel
  switcher (X / LinkedIn / institutional blog / preprint servers), KPI cards
  (views, citations, altmetric score, downloads), a growth chart, a "top
  post this week" preview, and a trending topics / top comments side panel.
  Use when the brief mentions "research dissemination dashboard", "paper
  impact analytics", "preprint metrics", or legacy "social media dashboard" /
  "creator analytics".
triggers:
  - "research dissemination"
  - "paper impact dashboard"
  - "preprint analytics"
  - "altmetric dashboard"
  - "science outreach dashboard"
  - "social media dashboard"
  - "social analytics"
  - "creator dashboard"
  - "creator analytics"
  - "social media analytics"
  - "社媒后台"
  - "创作者后台"
  - "社交媒体仪表盘"
od:
  mode: prototype
  platform: desktop
  scenario: science
  preview:
    type: html
    entry: index.html
  design_system:
    requires: true
    sections: [color, typography, layout, components]
  example_prompt: |
    Create a research dissemination dashboard for a systems neuroscience lab.
    Show X, LinkedIn, bioRxiv, and institutional blog with view counts,
    citation velocity, altmetric score, downloads, trending topics, and top
    comments on the latest preprint thread.
---

# Research Dissemination Dashboard Skill

Produce a single-screen research dissemination analytics dashboard.

## Workflow

1. **Read the active DESIGN.md** (injected above). Colors, typography,
   spacing, radii, and component styling all come from it. Do not invent
   new tokens; do not hard-code brand colors of the platforms — let the
   DESIGN.md carry the visual identity, and reference platforms only by
   name and monogram.
2. **Identify** which channels the brief calls out. Default to
   X / LinkedIn / bioRxiv / Lab blog if unspecified. Keep the channel
   switcher to a single row, max 5 entries.
3. **Generate plausible data**, never `Metric A / Metric B` placeholders.
   Pick a lab persona (default: "systems neuroscience lab, one flagship
   preprint") and derive consistent numbers across the page — e.g. view
   counts on the switcher must match the KPI row when X is selected.
4. **Lay out** the page top-to-bottom:
   - **Header bar**: lab mark + section label ("DISSEMINATION"), a
     dark/light toggle, time-range tabs (7D · 30D · 90D · YTD), and a
     PI avatar block on the right.
   - **Hero strip**: a one-sentence summary in display type
     ("Your preprint gained 2.4K views on X this week."), one supporting
     line of metadata, and two CTAs ("Export report", "Share update →").
   - **Ask bar**: a single-line input styled as a search field, with
     ghost-text suggestions ("top performing thread last week",
     "comments from verified researchers").
   - **Channel switcher**: 4 cards in one row, each with channel
     monogram, name, view or download count, and a `+X.XK this week` delta.
     The active channel uses an elevated surface from DESIGN.md.
   - **KPI row**: 4 cards — Views · Citation velocity · Altmetric · Downloads (7D).
     Each card has a label (uppercase, label-md), a big value (display or
     headline-lg), a delta vs prior period, and a small footnote.
   - **Main grid (2/3 + 1/3)**:
     - Left: **Engagement Growth · 30D** — a full-width inline SVG line
       chart with a soft area fill underneath, axis ticks at start /
       midpoint / end, and two labelled annotation dots
       ("Journal club tweet +842", "Preprint server bump +1.2K").
     - Right: **Top Post · This Week** — a card showing the rendered
       thread (avatar, handle, post body, optional 16:9 figure block),
       with a header tag "click-through rate 5.6%" in the DS accent.
   - **Lower grid (1/2 + 1/2)**:
     - **Trending topics**: 5–7 chip-style rows with topic name + mention
       count + 24h delta sparkline (10 polyline points, no labels).
     - **Top comments**: 3 cards, each with avatar, handle (verified
       check if relevant), comment body (2 lines max, ellipsised), and
       a small engagement row in muted text.
5. **Write** one self-contained HTML document:
   - `<!doctype html>` through `</html>`, CSS in one inline `<style>` block.
   - CSS Grid for page-level layout; Flexbox inside cards.
   - Semantic HTML: `<header>`, `<main>`, `<section>`, `<article>`.
   - Tag each logical region with `data-od-id="slug"` for comment mode:
     `header`, `hero`, `ask`, `channel-switcher`, `kpis`,
     `engagement-growth`, `top-post`, `trending`, `top-comments`.
6. **Charts**: inline SVG only, no JS libraries.
7. **Self-check**:
   - Every color resolves to a DESIGN.md token.
   - Numbers are internally consistent across switcher and KPIs.
   - Header bar and hero strip are sticky; main content scrolls.

## Output contract

Emit between `<artifact>` tags:

```
<artifact identifier="research-dissemination" type="text/html" title="Research Dissemination Dashboard">
<!doctype html>
<html>...</html>
</artifact>
```

One sentence before the artifact, nothing after.
