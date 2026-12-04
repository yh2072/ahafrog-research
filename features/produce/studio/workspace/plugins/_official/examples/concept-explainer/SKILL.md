---
name: concept-explainer
description: |
  Interactive single-page concept explainer in the ahafrog system — learners
  nudge 1–2 parameters and watch a simple model respond. Fact vs model legend
  required. Use for ELI5 science concepts, classroom interactives, and
  "what if" teaching pages.
triggers:
  - "concept explainer"
  - "interactive explainer"
  - "teach this concept"
  - "ELI5 interactive"
  - "parameter slider science"
  - "概念探究"
  - "交互讲解"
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
    requires: [typography, color, anti-ai-slop, figure-integrity, scientific-visual, accessibility-baseline]
  example_prompt: |
    Build an ahafrog-styled interactive explainer for Frank et al. (Nat Neurosci
    2026) — how hippocampal ripple rate scales with predicted uncertainty.
    Two sliders (uncertainty level, session block) and a clear fact/model legend.
    Align figure captions with paper-demos when available.
---

# Concept Explainer

Single-page interactive HTML that teaches one concept by letting the learner
change parameters. Visual language: **ahafrog** (cream, olive, leaf, aqua).

## Workflow

1. Load ahafrog tokens / DESIGN.md.
2. One concept title + short lede.
3. One visualization + 1–2 labeled controls (range inputs).
4. Legend: solid = fact / observation; dashed = model prediction.
5. Prefer pill controls, soft cards, aqua focus rings — match ahafrog Button/Input.
6. Keep gingham off the chart area.
7. Emit self-contained HTML with accessible labels on every control.

## Output contract

One `<artifact>` HTML document. One sentence before, nothing after.
