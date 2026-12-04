---
name: protocol-spec
description: |
  Experimental protocol spec as a single page — research question, success
  criteria, scope, study arms, design notes, rollout plan, open questions.
  Use when the brief mentions "protocol spec", "study protocol", "experiment
  brief", or legacy "PRD" / "product spec" / "需求文档".
triggers:
  - "protocol spec"
  - "study protocol"
  - "experiment spec"
  - "experimental protocol"
  - "study brief"
  - "prd"
  - "spec"
  - "product spec"
  - "feature brief"
  - "feature doc"
  - "需求文档"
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
    Write a protocol spec for a closed-loop stimulation study in human iEEG —
    primary hypothesis, inclusion criteria, stimulation parameters, analysis
    plan, preregistration milestones, open questions.
---

# Experimental Protocol Spec Skill

Produce a one-page experimental protocol spec.

## Workflow

1. Read the active DESIGN.md.
2. Identify the study + population from the brief.
3. Layout:
   - Header strip: title, status pill (Draft / IRB review / Approved), date, PI.
   - Three-line summary at the top — question, who, why now.
   - "Research question" panel with one paragraph and a quote from prior literature
     or pilot data.
   - "Goals & non-goals" two-column block.
   - "Success criteria" table with endpoint / target / measurement.
   - "Study arms" list with condition / n / intervention format.
   - "Scope" milestone tracker (pilot → main → analysis → write-up).
   - "Open questions" with assignee chips.
4. One inline `<style>`, semantic HTML, accent used twice max.

## Output contract

```
<artifact identifier="protocol-spec" type="text/html" title="Protocol Spec Title">
<!doctype html>...</artifact>
```
