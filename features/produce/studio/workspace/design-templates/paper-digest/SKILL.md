---
name: paper-digest
description: |
  Long-form research digest / journal-club writeup — masthead, hero figure
  placeholder, article body with figures and pull quotes, author byline,
  related papers. Use when the brief asks for "research blog", "paper digest",
  "journal club writeup", "commentary", "科普长文", or "论文解读".
triggers:
  - "research blog"
  - "paper digest"
  - "journal club writeup"
  - "research commentary"
  - "blog post"
  - "article"
  - "essay"
  - "科普长文"
  - "论文解读"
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
    requires: [typography, typography-hierarchy, typography-hierarchy-editorial, rtl-and-bidi, figure-integrity]
  example_prompt: |
    Write a research digest on Frank et al. (Nat Neurosci 2026): human
    hippocampal ripples tune cortical responses under predicted uncertainty —
    abstract-level narrative, one figure caption with units, open questions.
---

# Research Digest Skill

Produce a single long-form research article page — editorial layout, no chrome.
Visual art stays with the active DESIGN.md; content is academic.

## Workflow

1. **Read the active DESIGN.md** (injected above). Lean into typography
   tokens — long-form is 70% type, 20% figure, 10% chrome.
2. **Pick the paper or topic** from the brief (or `paper-demos` when demos
   are available). Write a real digest — at least 600 words across 4–6 H2
   sections. No lorem ipsum. Never invent citations; mark placeholders.
3. **Sections**, in order:
   - **Masthead** — lab / journal club wordmark + 4–6 nav links (Papers,
     Methods, Data, About).
   - **Article header** — field eyebrow (e.g. Systems neuroscience),
     headline, deck (1–2 sentence takeaway), author + affiliation + date.
   - **Hero figure** — 16:9 placeholder with caption (what was measured,
     units, n if known). Prefer fact vs model language when relevant.
   - **Body** — alternating prose with at least:
     - 1 pull quote (key claim or result).
     - 1 figure (schematic or result placeholder + caption).
     - 1 list (methods outline or takeaways).
     - 1 blockquote (limitation or open question).
   - **Author footer** — initials avatar, short bio (role in the study or club).
   - **Related** — 3 cards to related papers / digests (title + one-line claim).
4. **Write** a single HTML document with inline CSS; `data-od-id` on headline,
   hero, body, pull quote, related grid.
5. **Self-check**: type hierarchy clear; line length 60–75 chars; accent at
   most twice; reads like a Nature briefing / journal club, not a SaaS blog.

## Output contract

Emit between `<artifact>` tags:

```
<artifact identifier="post-slug" type="text/html" title="Article Title">
<!doctype html>
<html>...</html>
</artifact>
```

One sentence before the artifact, nothing after.
