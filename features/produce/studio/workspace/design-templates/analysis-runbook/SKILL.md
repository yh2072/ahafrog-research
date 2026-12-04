---
name: analysis-runbook
description: |
  An analysis pipeline runbook — study overview, QC alerts table, notebook
  links, common procedures with copy-pasteable commands, rotation schedule,
  and a failed-run checklist. Use when the brief mentions "analysis runbook",
  "pipeline doc", "reproducibility guide", or legacy "runbook" / "ops doc" /
  "运维手册".
triggers:
  - "analysis runbook"
  - "pipeline runbook"
  - "reproducibility guide"
  - "analysis pipeline doc"
  - "runbook"
  - "ops doc"
  - "on-call"
  - "sre doc"
  - "service runbook"
  - "运维手册"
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
    Write an analysis runbook for our human iEEG ripple pipeline — QC alerts,
    Snakemake targets, common reruns, compute cluster queue, and on-call
    rotation for failed jobs.
---

# Analysis Pipeline Runbook Skill

Produce a single-page analysis pipeline runbook.

## Workflow

1. Read DESIGN.md.
2. Identify the pipeline or study from the brief.
3. Layout:
   - Header: pipeline name, maintainer lab, data tier, version / commit hash.
   - Pipeline summary paragraph + dependency list (raw data, env, cluster).
   - QC alerts table: alert name / severity / what it means / first response.
   - Notebooks & dashboard links list.
   - Common procedures block (3–4) with code blocks (rerun stage, rebuild env,
     regenerate figures, export for preregistration).
   - Rotation table (week / primary analyst / secondary / backup).
   - Failed-run checklist (5 numbered steps).
4. One inline `<style>`, semantic HTML, monospace for code blocks.

## Output contract

```
<artifact identifier="runbook-name" type="text/html" title="Analysis Runbook">
<!doctype html>...</artifact>
```
