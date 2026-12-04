---
name: research-plans
description: |
  A standalone access / licensing plans page — header, tier cards, feature
  comparison table, and an FAQ. Use when the brief asks for "research plans",
  "lab access tiers", "tool licensing", or legacy "pricing" / "subscription"
  / "compare plans".
triggers:
  - "research plans"
  - "lab access tiers"
  - "tool licensing"
  - "academic plans"
  - "pricing"
  - "pricing page"
  - "plans"
  - "subscription"
  - "compare plans"
  - "定价"
  - "套餐"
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
    requires: [laws-of-ux]
  example_prompt: |
    Pricing page for an open analysis tool — Individual lab (free), Consortium
    (shared compute), Core facility (SLA). Compare features: batch jobs, FAIR
    export, priority support.
---

# Research Tool Plans Skill

Produce a single-screen access / licensing plans page that respects the active DESIGN.md.

## Workflow

1. **Read the active DESIGN.md** (injected above). Use only its colors, type
   tokens, and component patterns.
2. **Classify** the tool from the brief and pick a tier shape:
   - 3-tier (most common): Individual lab / Consortium / Core facility.
   - 4-tier when the brief says "multi-site" or "national infrastructure".
   - 2-tier when it says "academic / commercial" or "student / lab".
3. **Sections**, in order:
   1. **Hero** — page title (e.g. "Access & Licensing"), one-line subhead, optional
      annual/term toggle.
   2. **Plan cards** — one card per tier. Each card: tier name, price or "Contact us",
      1-line positioning, 4–6 bullet features, primary CTA. Mark the recommended tier
      with the DS accent border or a small badge.
   3. **Comparison table** — feature rows × tier columns, ✓ / — / value cells.
      Group features into 2–3 logical sections (Analysis, Collaboration,
      Support, Data export…). Sticky header.
   4. **FAQ** — 4–6 collapsible Q&A items. Use `<details><summary>` for the
      collapse — no JS.
   5. **Footer CTA** — single line + button, accent band sparingly.
4. **Write** one self-contained HTML document:
   - `<!doctype html>` through `</html>`, CSS in one inline `<style>`.
   - CSS Grid for the plan-card row; CSS Grid for the comparison table.
   - `data-od-id` on each tier card and each table row.
5. **Money rendering**: use the display font for the big number, body for the
   currency and "/yr" — sizes per DESIGN.md scale. Use "Free for academic use"
   where appropriate.
6. **Self-check**:
   - Tiers are plausible for a research tool (not generic SaaS filler).
   - Accent is on the recommended tier and one CTA only.
   - Comparison table renders cleanly at 1024px and stacks readably below 768px.
   - No fake feature names — every row reads as something a real lab tool would offer.

## Output contract

Emit between `<artifact>` tags:

```
<artifact identifier="plans-slug" type="text/html" title="Plans — Tool Name">
<!doctype html>
<html>...</html>
</artifact>
```

One sentence before the artifact, nothing after.
