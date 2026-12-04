---
name: lab-dashboard
description: |
  Lab / study analytics dashboard in a single HTML file. Fixed left sidebar,
  top bar, KPI cards and charts for recruitment, sessions, QC, and analysis
  throughput. Use for "lab dashboard", "study dashboard", "recruitment
  analytics", "实验看板", or "课题仪表盘".
triggers:
  - "lab dashboard"
  - "study dashboard"
  - "recruitment dashboard"
  - "dashboard"
  - "analytics"
  - "实验看板"
  - "课题仪表盘"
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
    requires: [state-coverage, accessibility-baseline, laws-of-ux, figure-integrity]
---

# Lab / Study Dashboard Skill

Produce a single-screen research analytics dashboard. Preserve DS art; metrics
must be scientific (sessions, subjects, QC pass rate), not SaaS MRR.

## Workflow

1. **Read the active DESIGN.md**. Do not invent new tokens.
2. **Classify** what is monitored (recruitment, recording QC, analysis queue,
   preprint citations, teaching enrollment) from the brief. Use specific,
   plausible metric names — no "Metric A".
3. **Lay out**:
   - **Left sidebar**: lab mark, 6–8 nav links (Overview, Studies, Subjects,
     Figures, Data, Protocols).
   - **Top bar**: page title, search, user / role.
   - **Main**:
     - Row 1: 3–4 KPI cards (e.g. enrolled n, sessions this week, QC pass %,
       figures due).
     - Row 2: primary chart (inline SVG) — e.g. sessions over weeks.
     - Row 3: table or secondary chart (recent QC failures, top open analyses).
4. Charts: inline SVG only. Label axes with units. Caption any figure region.
5. Self-check: accent ≤2 times; sticky chrome; density matches DS.

## Output contract

```
<artifact identifier="dashboard-slug" type="text/html" title="Lab Dashboard">
<!doctype html>
<html>...</html>
</artifact>
```

One sentence before the artifact, nothing after.
