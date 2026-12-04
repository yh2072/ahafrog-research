---
name: conference-poster
description: |
  Single-image generation skill for conference posters, paper figure key art,
  and scientific illustrations. Defaults to gpt-image-2 but is provider-agnostic —
  the same workflow drives Flux, Imagen, or Midjourney via the active upstream
  tooling. Output is one or more PNG/JPEG files saved to the project folder.
  Legacy triggers "poster", "key art", "illustration" still match.
triggers:
  - "conference poster"
  - "scientific poster"
  - "poster session"
  - "research poster"
  - "poster"
  - "key art"
  - "illustration"
  - "image"
  - "cover art"
  - "海报"
  - "插画"
od:
  mode: image
  surface: image
  scenario: science
  preview:
    type: html
    entry: example.html
  design_system:
    requires: false
  example_prompt: |
    Conference poster image for SfN 2026 — hippocampal replay during sleep
    and cortical reactivation. Clean layout zones for title, authors, three
    figure panels, and QR code placeholder. Muted academic palette, readable
    at arm's length.
---

# Conference Poster Image Skill

Produce **one** finished image asset per turn unless the user asks for
variations. Image generation rewards a tight, structured prompt — your
job is to assemble that prompt from the user's brief, then dispatch.

## Resource map

```
conference-poster/
├── SKILL.md         ← you're reading this
└── example.html     ← what the resulting card looks like in Examples
```

## Workflow

### Step 0 — Read the project metadata

The active project carries `imageModel`, `imageAspect`, and (optional)
`imageStyle` notes. Use them as the upstream model + canvas + style
anchor; only ask the user to fill them in if they're marked `(unknown
— ask)`.

### Step 1 — Compose the prompt

Plan in this exact order before calling any tool:

1. **Subject + composition** — poster layout zones (title band, figure
   panels, methods sidebar); eye-line and crop for a 48×36 or A0 portrait.
2. **Lighting + mood** — clean academic / conference hall lighting; neutral
   or slightly warm; high legibility for text zones.
3. **Palette + textures** — institutional or lab palette when given;
   otherwise muted blues, greys, and one accent for highlights.
4. **Camera / lens** — only if photographic realism is requested
   ("flat lay of printed poster on easel").
5. **What to avoid** — warped text, illegible microtype, fake p-values,
   extra fingers, logo placeholders, AI-slop gradients.

### Step 2 — Dispatch via the media contract

Use the unified dispatcher — do **not** call upstream provider APIs by
hand. Run from your shell tool:

```bash
"$OD_NODE_BIN" "$OD_BIN" media generate \
  --project "$OD_PROJECT_ID" \
  --surface image \
  --model "<imageModel from metadata>" \
  --aspect "<imageAspect from metadata>" \
  --output "<short-descriptive-name>.png" \
  --prompt "<the full assembled prompt from Step 1>"
```

The command prints one line of JSON: `{"file": {"name": "...", ...}}`.
The daemon writes the bytes into the project folder; the FileViewer
picks it up automatically.

### Step 3 — Hand off

Reply with a one-paragraph summary of the prompt you used and the
filename returned by the dispatcher (e.g. *I generated `sfN-poster.png`
with `gpt-image-2` at 2:3.*). Do **not** emit an `<artifact>` tag.

## Hard rules

- One image per turn unless asked for variations.
- Honor `imageAspect` exactly — the upstream cost is the same; matching
  the aspect avoids a re-render.
- No filler typography in the image itself unless the user asked for
  in-frame text. Real paper titles beat lorem.
- Save every render — never describe an image without producing the
  file. The user expects something to open in the file viewer.
