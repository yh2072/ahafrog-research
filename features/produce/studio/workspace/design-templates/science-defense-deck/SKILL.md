---
name: science-defense-deck
description: |
  Lab talk / thesis defense deck in the ahafrog visual system — cream paper,
  olive ink, leaf-green accents. Structured slides: question, prior work,
  method, results with figure captions, limitations, next steps. Use for
  defense, group meeting talks, scientific presentations, lab seminars.
triggers:
  - "science defense"
  - "thesis defense"
  - "lab talk"
  - "group meeting deck"
  - "scientific presentation"
  - "答辩"
  - "组会"
  - "科研汇报"
od:
  mode: deck
  scenario: science
  preview:
    type: html
    entry: example.html
  design_system:
    requires: true
    sections: [color, typography, layout, components]
  craft:
    requires: [typography, color, anti-ai-slop, figure-integrity, scientific-visual]
  speaker_notes: true
  animations: false
  example_prompt: |
    Build a 12-slide ahafrog-styled thesis defense deck on Liu et al. (2025) —
    prefrontal geometry predicts working-memory precision under distraction.
    Include question, methods, one results figure with caption and units,
    limitations, and next steps. Use paper-demos alignment when available.
---

# Science Defense Deck

Produce a multi-slide HTML defense / lab-talk deck that reads as **ahafrog 2.0**
(see `design-systems/ahafrog/DESIGN.md` and `USAGE-science.md`).

## Workflow

1. Read the active design system (expect ahafrog tokens). Copy or inline
   cream / olive / leaf / aqua variables — do not invent a cobalt academic palette.
2. Follow `references/slide-outline.md` for beat order.
3. Cover and section breaks may use light gingham; method/result slides stay quiet.
4. Every figure: caption, units, sample note, and `data-od-source` slot (empty ok).
5. Mark hypotheses with dashed treatment + Tag; facts solid.
6. Clone `example.html` structure: stacked `.slide` with `.active` / `.is-active`,
   keyboard + dots navigation per design-templates deck contract.
7. Keep wordmark text `ahafrog` in Quicksand — never draw a frog logo.

## Output contract

Emit one self-contained `index.html` (or project copy of `example.html`) inside
`<artifact>` tags. One sentence before the artifact, nothing after.
