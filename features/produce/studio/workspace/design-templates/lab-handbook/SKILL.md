---
name: lab-handbook
description: |
  A two-spread digital lab handbook preview — page 1 is a cover (display title,
  PI author, "What's inside" stats, table of contents teaser); page 2 is a
  spread (onboarding body with pull-quote and a step list). Lab policy and
  culture tone. Use when the brief asks for "lab handbook", "lab onboarding
  guide", "e-guide", or legacy "digital guide" / "playbook" / "电子指南".
triggers:
  - "lab handbook"
  - "lab onboarding guide"
  - "lab policies"
  - "e-guide"
  - "digital guide"
  - "lead magnet"
  - "lookbook"
  - "creator guide"
  - "playbook"
  - "pdf guide"
  - "ebook"
  - "电子指南"
  - "电子书"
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
    requires: [typography, typography-hierarchy, typography-hierarchy-editorial, rtl-and-bidi]
  example_prompt: |
    Design 'The Memory Lab Handbook' — cover page and one inside spread on
    data management, IRB expectations, and authorship norms. Lab onboarding tone.
---

# Lab Handbook E-Guide Skill

Produce a two-page digital lab handbook preview side-by-side. Cover on the inline-start,
inside spread on the inline-end. Lab onboarding tone, lots of negative space,
serif display headings, careful column rhythm.

## Workflow

1. **Read the active DESIGN.md** (injected above). Pick a serif display
   token for the title (italic ligatures encouraged), a body serif for
   long-form, and a mono token for stats / labels.
2. **Pick the lab + PI** from the brief. Generate a real title (e.g.
   "The Memory Lab Handbook"), a real subtitle, and a one-line PI byline.
3. **Layout** — center two pages on a tinted backdrop:
   - **Page 1 — cover**:
     - Eyebrow ("LAB HANDBOOK · ONBOARDING").
     - Display title with mixed weights and one italic flourish word
       ("The Memory Lab Handbook" — `&` and `Handbook` italic).
     - 3-cell stat row ("12 CORE POLICIES", "8 SAFETY CHECKLISTS",
       "1 DATA CONTRACT") in mono, separated by `·`.
     - "What's inside" header with a 2-column TOC (chapters + page numbers
       in mono, leader dots).
     - Footer: "WELCOME TO THE LAB" + page 01 mono.
     - Subtle decorative dot or sticker (CSS) in a corner.
   - **Page 2 — spread**:
     - Eyebrow with chapter number + name ("CHAPTER 02 · DATA").
     - Display sub-title ("Share raw data before you share interpretations.").
     - 2-column body: opening paragraph + a numbered 4-step list ("01 Register
       the dataset", "02 Document preprocessing"…).
     - Pull-quote pinned to inline-end: script-aware emphasis rules apply.
     - Bottom strip with "EXERCISE" callout (mono label + 1 sentence prompt
       in italic).
     - Footer: chapter title + page 18 mono.
4. **Write** a single HTML document:
   - `<!doctype html>` through `</html>`, CSS inline.
   - Pages are 600×860 paper-tone cards with 6px shadow, slight rotation
     opposing each other (±0.6deg) for a magazine-on-desk feel.
   - `data-od-id` on cover, spread, toc, pull-quote, exercise.
5. **Self-check**:
   - Type hierarchy is editorial — title owns page 1, sub-title owns page 2.
   - Italic accent appears once per page.
   - Mono used only for labels, stats, and TOC numbers.

## Output contract

Emit between `<artifact>` tags:

```
<artifact identifier="handbook-slug" type="text/html" title="Lab Handbook — Title">
<!doctype html>
<html>...</html>
</artifact>
```

One sentence before the artifact, nothing after.
