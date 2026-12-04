---
name: paper-thread-carousel
description: |
  A three-card social carousel for paper threads — 1080×1080 squares with
  display headlines that connect across the series ("the question." →
  "the method." → "the result."). Each card has a lab mark, slide number,
  caption, and loop affordance. Use when the brief asks for "paper thread",
  "science carousel", "preprint thread", or legacy "social carousel" /
  "Instagram carousel" / "三连发".
triggers:
  - "paper thread"
  - "science carousel"
  - "preprint thread"
  - "research thread"
  - "social carousel"
  - "carousel post"
  - "instagram carousel"
  - "linkedin carousel"
  - "x thread cards"
  - "social series"
  - "三连发"
  - "轮播图"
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
    Design a 3-card paper thread carousel for a hippocampal replay study —
    ‘the question.’, ‘the method.’, ‘the result.’. 1080×1080 squares,
    lab wordmark, figure placeholders, drop-into-social ready.
---

# Paper Thread Carousel Skill

Produce a 3-panel paper thread carousel on a single dark stage. Each panel is a
1080×1080 cinematic still — connected as a series, but each readable on its
own.

## Workflow

1. **Read the active DESIGN.md** (injected above). Pick the loudest serif
   token for the headline lockups and a mono token for stamps / counters.
2. **Pick the paper + 3 captions** from the brief. The captions must read
   as one narrative when stacked: ("the question." → "the method." →
   "the result." or "hypothesis." → "design." → "finding.").
3. **Stage** — full-bleed dark page. Top header strip:
   - Left: serif italic display "Three slides. One paper."
   - Just below the title: a one-line description in muted mono ("1080×1080
     · figure panels · minimal type. Drop into X, LinkedIn, or Bluesky —
     each post stands on its own or runs as a three-part thread.").
   - Right: small mono badge "THREAD · 01 → 03".
4. **Cards** — 3 squares in a horizontal row (wraps to stack on narrow
   viewports). Each card is `aspect-ratio: 1 / 1` with rounded 12px corners
   and a subtle 1px border, plus a soft drop shadow.
   - Background: a layered gradient that *suggests* a figure or schematic —
     panel 1 = cool blue wash (hypothesis); panel 2 = neutral grey (methods);
     panel 3 = warm accent (result). Use `radial-gradient` + `linear-gradient`
     only — no images unless the brief supplies them.
   - Top-left chip: lab wordmark in serif italic with a small accent dot.
   - Top-left below chip: micro mono index "PAPER · 01 / 03" (and 02, 03).
   - Bottom-left: the headline lockup in white serif display, italic accent
     on one word.
   - Bottom-right corner: a `1× LOOP` mono stamp inside a thin border.
   - Bottom strip caption: small caps mono describing the panel content
     ("Ripple rate vs prediction error.", "Closed-loop stimulation design.",
     "Effect size d = 0.8, n = 24.").
5. **Write** a single HTML document:
   - `<!doctype html>` through `</html>`, CSS inline.
   - Cards are sized via `width: clamp(280px, 30vw, 380px)` so 3 fit
     comfortably across most desktops and stack at < 1100px.
   - `data-od-id` on stage, each card, each headline.
6. **Self-check**:
   - The three headlines together form one paper narrative.
   - Mono is used only for the wordmark index, the loop stamp, and the
     bottom captions. The headlines stay serif.
   - Each panel's color story is distinct — no two share a dominant hue.

## Output contract

Emit between `<artifact>` tags:

```
<artifact identifier="carousel-slug" type="text/html" title="Carousel — Title">
<!doctype html>
<html>...</html>
</artifact>
```

One sentence before the artifact, nothing after.
