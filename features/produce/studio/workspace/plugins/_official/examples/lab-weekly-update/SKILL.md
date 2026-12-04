---
name: lab-weekly-update
description: |
  Single-file horizontal-swipe slide deck for a lab weekly update — experiments
  completed, in flight, blocked, lab metrics, and asks. 6–8 slides. Use when the
  brief mentions "lab weekly update", "group meeting slides", "weekly lab status",
  or legacy "weekly update" / "team update slides" / "周报演示".
triggers:
  - "lab weekly update"
  - "group meeting slides"
  - "lab status deck"
  - "weekly update"
  - "team update slides"
  - "weekly status"
  - "weekly review"
  - "周报演示"
od:
  mode: deck
  scenario: science
  preview:
    type: html
    entry: index.html
  design_system:
    requires: true
    sections: [color, typography, layout, components]
  example_prompt: |
    Make a lab weekly update deck for the Memory & Decision lab — week of
    March 10: sessions collected, analyses in flight, blocked IRB amendment,
    figures due, asks for next week.
---

# Lab Weekly Update Deck Skill

Produce a single-file horizontal-swipe HTML deck for a lab weekly update.

## Workflow

1. Read DESIGN.md.
2. Identify lab name, week range, and audience (lab-internal vs department PI).
3. Slides:
   1. Cover (lab + week + presenter + date)
   2. Headline (one sentence + one number that matters this week — e.g. sessions run)
   3. What completed (3–5 items: analyses, figures, submissions)
   4. In flight (3–5 items: experiments, writing, reviews — owner avatars)
   5. Blocked (1–3 items + clear ask — equipment, IRB, reagent)
   6. Lab metrics that matter (1–2 inline charts — enrollment, QC pass rate)
   7. Asks for next week (named owners)
   8. Closing + next group meeting
4. Arrow keys or click navigation. Each slide is 100vw wide.

## Output contract

```
<artifact identifier="lab-weekly-w11" type="text/html" title="Lab Weekly Update — Memory Lab · W11">
<!doctype html>...</artifact>
```
