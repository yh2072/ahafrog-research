# Ahafrog — science & learning usage

How Open Design agents and science templates consume this package.

## Read order

1. `DESIGN.md` — visual contract + science surface rules
2. `readme.md` — brand narrative and caveats
3. `styles.css` — imports the full `tokens/` stack
4. `components/*/ *.prompt.md` — control recipes when building interactive UI
5. `guidelines/` — specimen cards for Design System tab previews
6. Craft: `figure-integrity`, `scientific-visual` (via `od.craft.requires`)

## Wiring tokens into an artifact

**Preferred for self-contained HTML templates** (design-templates):

1. Copy `tokens/fonts.css`, `colors.css`, `typography.css`, `spacing.css`,
   `effects.css`, and optionally `patterns.css` into the template `assets/`
   (or inline their `:root` blocks once).
2. Link Quicksand + Nunito (see `tokens/fonts.css`).
3. Style only with `var(--…)` names from those files.

**When the project already has ahafrog selected as the active design system:**

- Treat injected DESIGN.md + tokens as authoritative; do not recolor.

## Component staticization

JSX under `components/` is a kit for prototyping. For sandboxed HTML artifacts:

- Read the matching `*.prompt.md` for variants and states
- Emit static HTML + CSS that matches pill radii, soft borders, and pastel fills
- Prefer Card / Badge / Tag for evidence boards; Button / Input for explainers

## Science templates that bind here

Academic rename map (legacy → current):

| Legacy | Current |
|---|---|
| `simple-deck` | `journal-club-deck` |
| `blog-post` | `paper-digest` |
| `dashboard` | `lab-dashboard` |
| `kanban-board` | `experiment-board` |
| `meeting-notes` | `lab-meeting-notes` |
| `weekly-update` | `lab-weekly-update` |
| `docs-page` | `methods-docs` |
| `digital-eguide` | `lab-handbook` |
| `saas-landing` | `research-tool-landing` |
| `waitlist-page` | `study-recruitment` |
| `email-marketing` | `lab-newsletter` |
| `social-carousel` | `paper-thread-carousel` |
| `social-media-dashboard` | `research-dissemination` |
| `image-poster` | `conference-poster` |
| `magazine-poster` | `paper-figure-poster` |
| `live-dashboard` | `experiment-live-dashboard` |
| `github-dashboard` | `data-repo-dashboard` |
| `contact-widget` | `corresponding-author-widget` |

Templates:

- `design-templates/science-defense-deck`
- `design-templates/concept-explainer`
- `design-templates/science-evidence-board`
- `design-templates/journal-club-deck` (was `simple-deck`)
- `design-templates/paper-digest` (was `blog-post`)
- `design-templates/methods-docs` (was `docs-page`)
- `design-templates/lab-handbook` (was `digital-eguide`)
- `design-templates/lab-dashboard` (was `dashboard`)
- `design-templates/experiment-board` (was `kanban-board`)
- `design-templates/lab-meeting-notes` (was `meeting-notes`)
- `design-templates/lab-weekly-update` (was `weekly-update`)
- `design-templates/study-recruitment` (was `waitlist-page`)
- `design-templates/lab-newsletter` (was `email-marketing`)
- `design-templates/research-tool-landing` (was `saas-landing`)
- `design-templates/research-dissemination` (was `social-media-dashboard`)
- `design-templates/conference-poster` (was `image-poster`)
- `design-templates/paper-figure-poster` (was `magazine-poster`)
- `design-templates/paper-thread-carousel` (was `social-carousel`)
- `design-templates/experiment-live-dashboard` (was `live-dashboard`)
- `design-templates/data-repo-dashboard` (was `github-dashboard`)
- `design-templates/corresponding-author-widget` (was `contact-widget`)

Those skills set `od.design_system.requires: true` and expect ahafrog tokens.

## Do

- Keep wordmark as lowercase Quicksand text: `ahafrog`
- Use leaf green for primary actions; aqua for focus and informational links
- Reserve gingham/watercolor for covers and empty states

## Avoid

- Second palettes (cobalt academic, purple SaaS gradients)
- Hard-coding hex outside a copied `:root` token block
- Claiming discovery-loop / citation fetching inside visual-only templates
