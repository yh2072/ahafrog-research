---
name: lab-meeting-notes
description: |
  Lab / journal-club meeting notes — title bar with attendees, agenda
  checklist, decisions block, action items with owners + dates, next meeting
  footer. Use for "lab meeting notes", "journal club minutes", "group meeting
  recap", "组会纪要", or "论文讨论纪要".
triggers:
  - "lab meeting notes"
  - "journal club minutes"
  - "group meeting notes"
  - "meeting notes"
  - "minutes"
  - "组会纪要"
  - "论文讨论纪要"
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
    Write lab meeting notes for a journal club on Warsi et al. (closed-loop
    stimulation and attention shifting) — agenda, decisions, action items with
    owners, next meeting.
---

# Lab Meeting Notes Skill

Produce a single-screen lab / journal-club notes page. Keep the page art
unchanged; swap business standup language for research ops language.

## Workflow

1. Read DESIGN.md.
2. Layout:
   - Header: meeting title, date, time, room/Zoom, attendees row.
   - Agenda checklist (4–6 items: paper walkthrough, methods critique,
     figure deep-dive, next experiments).
   - Decisions panel — e.g. analysis choices, preregistration, authorship.
   - Action items table with owner, due date, status (piloting / analyzing /
     writing / blocked).
   - Open questions + next meeting footer.
3. Subdued colour palette, clear hierarchy. Prefer paper titles over product
   codenames.

## Output contract

```
<artifact identifier="notes-name" type="text/html" title="Lab Meeting Notes">
<!doctype html>...</artifact>
```
