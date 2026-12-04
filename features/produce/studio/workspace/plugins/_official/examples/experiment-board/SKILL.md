---
name: experiment-board
description: |
  Experiment / manuscript progress board with columns (Ideas / Piloting /
  Collecting / Analyzing / Writing / Submitted), cards for studies and papers,
  assignee avatars, and a filter bar. Use for "experiment board", "lab kanban",
  "manuscript tracker", "研究看板", or "实验进度板".
triggers:
  - "experiment board"
  - "lab kanban"
  - "manuscript tracker"
  - "kanban"
  - "task board"
  - "研究看板"
  - "实验进度板"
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
  craft:
    requires: [state-coverage, laws-of-ux]
  example_prompt: |
    Make an experiment progress board for a systems neuroscience lab mid-cycle —
    columns Ideas, Piloting, Collecting, Analyzing, Writing; cards for ripple /
    attention / PFC geometry projects with owners.
---

# Experiment Progress Board Skill

Produce a single-screen research kanban. Keep layout/art; rename columns and
cards to scientific work units.

## Workflow

1. Read the active DESIGN.md.
2. Identify lab name, cycle (e.g. Spring 2026), columns, and roster from the brief.
3. Layout:
   - Top bar: lab crumb, cycle chip, filters (people, organism, modality), search.
   - Columns default: Ideas → Piloting → Collecting → Analyzing → Writing
     (optionally Submitted). Each column has a count chip and "+ add".
   - 3–6 cards per column: tag (species / modality), title (paper or experiment),
     assignee, estimate (days or sessions), optional progress.
   - Sidebar: cycle pulse (figures due, IRB/IACUC status), blocked callouts.
4. One inline `<style>`, semantic HTML. No fake p-values on cards.

## Output contract

```
<artifact identifier="kanban-board" type="text/html" title="Experiment Board">
<!doctype html>...</artifact>
```
