---
name: lab-okrs
description: |
  Lab OKR tracker page — quarter banner, three objectives with their key
  results as progress bars, owner avatars, status pills, and a "this
  quarter at a glance" sidebar. Use when the brief mentions "lab OKRs",
  "research objectives", "grant milestones", or legacy "OKRs" / "key results".
triggers:
  - "lab okrs"
  - "research okrs"
  - "lab objectives"
  - "grant milestones"
  - "okr"
  - "okrs"
  - "key results"
  - "objectives"
  - "目标"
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
    Build a lab OKR tracker for Spring 2026 — three objectives (preprint,
    grant renewal, trainee milestones), three key results each, progress bars,
    owners, status pills.
---

# Lab OKRs Skill

Produce a single-screen lab OKR tracker.

## Workflow

1. Read DESIGN.md.
2. Layout:
   - Quarter banner: Spring 2026, dates, overall progress chip.
   - Three objective cards. Each has:
     - Objective title + owner avatar + status pill (On track / At risk / Off track)
     - 3 key results, each a row with metric / current → target / progress bar
       (e.g. sessions collected, figures submitted, grant aims drafted).
   - Right sidebar: at-a-glance KPIs, top movers, blockers callout (equipment,
     IRB, reagent delays).
3. Clear progress visualisation, calm palette, one accent.

## Output contract

```
<artifact identifier="lab-okr-spring26" type="text/html" title="Lab OKRs Spring 2026">
<!doctype html>...</artifact>
```
