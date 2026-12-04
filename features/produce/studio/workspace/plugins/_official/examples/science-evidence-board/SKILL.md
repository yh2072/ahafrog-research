---
name: science-evidence-board
description: |
  Visual evidence board in ahafrog styling — three columns for Claims, Evidence,
  and Open questions. Confidence bars use green→peach semantics. Not a
  literature-fetching workflow; pure visual synthesis board for debates and
  teaching. Use for claim–evidence maps, lit-map visuals, and lab discussions.
triggers:
  - "evidence board"
  - "claim evidence map"
  - "science evidence board"
  - "lit map visual"
  - "证据板"
  - "主张证据"
od:
  mode: prototype
  platform: desktop
  scenario: science
  preview:
    type: html
    entry: example.html
  design_system:
    requires: true
    sections: [color, typography, layout, components]
  craft:
    requires: [typography, color, anti-ai-slop, figure-integrity, scientific-visual]
  example_prompt: |
    Create an ahafrog evidence board for Warsi et al. — closed-loop stimulation
    shifts attention by modulating prefrontal geometry. Three evidence cards
    from human iEEG / behavior studies and two open questions. Use
    paper-demos figure language when available.
---

# Science Evidence Board

Single-page HTML board with Claims / Evidence / Open questions. Visual grammar
from **ahafrog** Card, Badge, and Tag patterns.

## Workflow

1. Bind ahafrog tokens.
2. Three columns (stack on narrow viewports).
3. Each claim card: short statement + confidence bar (0–100 visual only).
4. Evidence cards: solid fact chips; include `data-od-source` empty slots.
5. Open questions: cream chips, no fake numbers.
6. Never invent citations; label placeholders clearly.

## Output contract

One self-contained HTML artifact.
