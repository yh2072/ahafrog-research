---
name: grant-spend-report
description: |
  Quarterly / monthly grant spend report — masthead with KPIs, burn and
  allocation charts, budget summary table, top-line highlights, and an outlook
  paragraph. Use when the brief mentions "grant spend report", "budget report",
  "NIH financial report", or legacy "financial report" / "P&L" / "财报".
triggers:
  - "grant spend report"
  - "grant budget report"
  - "nih financial report"
  - "sponsor report"
  - "budget burn report"
  - "financial report"
  - "finance report"
  - "quarterly report"
  - "p&l"
  - "mrr review"
  - "财报"
  - "财务报告"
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
    requires: [rtl-and-bidi]
  example_prompt: |
    Build a Q2 grant spend report for an R01 — personnel vs supplies vs
    equipment burn, indirect costs, remaining balance, and top vendor lines.
---

# Grant Spend Report Skill

Produce a single-screen grant spend report in one self-contained HTML file.

## Workflow

1. **Read the active DESIGN.md.** Tables, KPI cards, and chart strokes use
   palette tokens — never invent new ones.
2. **Classify** the period (monthly / quarterly / yearly) and grant
   (R01, R21, foundation award) from the brief. If unspecified, assume a
   quarterly NIH-style report and pick believable numbers.
3. **Layout** the page in this order:
   - Masthead: PI / lab / period / "Confidential — Grant Finance" badge.
   - Headline KPI strip (4 cards): Total awarded, Spent to date, Remaining balance, Burn rate.
   - Spend trend chart (inline SVG line + area).
   - Category breakdown chart (inline SVG bar) — personnel, supplies, equipment, travel.
   - Budget summary table (Awarded / Spent / Committed / Remaining) with current vs prior period.
   - Top vendor / core facility table with description, amount, status badge.
   - Outlook paragraph + footer with PI + report date.
4. **Write** one self-contained HTML doc (CSS in one inline `<style>` block).
5. **Self-check**: every number ties to a labelled chart or table; deltas
   show direction and percentage; accent colour used at most twice.

## Output contract

```
<artifact identifier="grant-spend-q2" type="text/html" title="Q2 Grant Spend Report">
<!doctype html>
<html>...</html>
</artifact>
```
