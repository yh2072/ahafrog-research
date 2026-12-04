---
name: paper-figure-poster
description: |
  An editorial-style poster for paper figures or journal cover art — newsprint
  paper, dateline, oversized serif headline with a struck-through word and
  italic accent, a 2-column body block, and 6 numbered sections with annotated
  pull-quote captions. Reads like a Sunday-paper full-page essay or a thoughtful
  paper launch poster. Use when the brief asks for "paper figure poster",
  "journal cover poster", "editorial poster", "newsprint", or legacy
  "magazine poster" / "manifesto".
triggers:
  - "paper figure poster"
  - "journal cover poster"
  - "paper poster"
  - "figure poster"
  - "magazine poster"
  - "editorial poster"
  - "newsprint"
  - "newspaper layout"
  - "essay"
  - "manifesto"
  - "long-form poster"
  - "杂志海报"
  - "报纸版式"
od:
  featured: 0.02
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
    Design a paper figure poster for a Nature Neuroscience submission on
    ripple–cortex coupling — newsprint paper, six numbered sections covering
    question, method, main result, controls, limitations, and data availability.
---

# Paper Figure Poster Skill

Produce a single-page editorial poster — looks like a tear-out from a
Sunday paper. Long-form, deliberate, type-driven. Content is scientific,
not commercial.

## Workflow

1. **Read the active DESIGN.md** (injected above). Pick the heaviest serif
   token in the DS for the headline, the body serif for the columns, and
   a typewriter / mono token for the section eyebrows and annotations.
2. **Pick the paper or study** from the brief. Write a real headline —
   one with a struck-through word ("a single session", "the null") and
   an italic accent on a key noun ("ripple timing", "effect size").
3. **Layout**, in order:
   - **Top rule** — thin black hairline + a dateline ("01 · PREPRINT · LAB NAME"
     left, "DD · MMM · YYYY" right). Light typewriter font.
   - **Top eyebrow** — a single mono tag like "FIGURE SUMMARY" or "COVER ART".
   - **Headline** — 2–3 lines, oversized serif. One word struck through
     with `text-decoration: line-through; text-decoration-thickness: 2px`.
     One word italic, in accent color.
   - **Deck** — a 1–2 sentence subhead in italic serif at ~60% size of
     the headline, with a dash separator and a `— main finding` callout
     fragment in accent.
   - **Accent rule** — short horizontal accent-colored bar (~80px).
   - **Body grid** — six numbered cells in a 2×3 (or 3×2) grid. Each cell:
     - eyebrow (`01 · QUESTION`) in mono, accent color.
     - bold serif sub-headline.
     - 2–3 sentence body in body serif.
     - one annotated callout — a quoted methods snippet or figure caption
       on a tinted background block, set in mono.
   - **Footer band** — rule above, three cells: DOI / corresponding author /
     date, with a small "DATA" plate on the left containing one availability line.
4. **Write** a single HTML document:
   - `<!doctype html>` through `</html>`, CSS inline.
   - Background uses a creamy paper tint (`#f3eee2` or DS canvas) plus a
     subtle paper noise (`radial-gradient` dots at low opacity).
   - 2-column body grid via CSS Grid; min-width 1100px page.
   - `data-od-id` on header, headline, deck, each cell, footer.
5. **Self-check**:
   - Type hierarchy is unmistakable — headline owns the page.
   - Strikethrough + italic accent both appear, exactly once each.
   - Body reads like real science, not lorem ipsum.
   - Looks intentional at 1280–1440px wide.

## Output contract

Emit between `<artifact>` tags:

```
<artifact identifier="poster-slug" type="text/html" title="Poster Title">
<!doctype html>
<html>...</html>
</artifact>
```

One sentence before the artifact, nothing after.
