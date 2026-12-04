# Design System — ahafrog 2.0

> Category: Science & Learning
> Soft springtime pastel system for learning and scientific discovery surfaces —
> cream paper, olive ink, leaf-green actions, watercolor accents.

Token source of truth: `tokens/colors.css`, `tokens/typography.css`,
`tokens/spacing.css`, `tokens/effects.css`, `tokens/patterns.css`. Prefer CSS
variable names over raw hex in generated artifacts.

## 1. Visual Theme & Atmosphere

Hand-painted picnic-blanket cuteness: gingham, watercolor florals, sorbet
pastels, generous rounding, olive-ink type. Playful frog-mascot brand energy
without drawing a frog logo — wordmark is Quicksand 700 lowercase `ahafrog`.

- **Visual style:** soft, spring, rounded, illustrative
- **Color stance:** leaf green primary, blush secondary, aqua focus/info
- **Design intent:** Warm enough for learners; quiet enough for data slides

## 2. Color

- **Primary / accent:** `--accent-primary` → `--green-300` `#AFCF69`
- **Secondary:** `--accent-secondary` → `--pink-200` `#F9B2BC`
- **Focus / link / info:** `--accent-tertiary` / `--aqua-300` `#36C9D1`
- **Danger:** `--status-danger` → `--coral-300` `#FF9977` (pastel, never firetruck)
- **Surface page:** `--surface-page` → `--cream-000` `#FFFDF8`
- **Surface card:** `--surface-card` `#FFFFFF`
- **Text:** `--text-body` → `--ink-900` `#414B36`
- **Soft text:** `--text-soft` → `--ink-700`

Favor leaf green for primary actions. Keep body copy on olive ink. Use aqua for
links, focus rings, and informational highlights.

## 3. Typography

- **Display:** `--font-display` Quicksand (600/700), sentence case
- **Body:** `--font-body` Nunito (400–800); numerals also Nunito (no brand mono)
- **Scale:** `--text-hero` … `--text-caption` from `tokens/typography.css`
- **Eyebrows:** 12px caps with `--tracking-caps` (.14em)

Headings carry personality; body optimizes scanability at 1.55 leading.

## 4. Spacing & Grid

- **Spacing:** `--space-1`…`--space-16` (4px base)
- **Radii:** `--radius-sm` 10 → `--radius-xl` 30; pills `--radius-pill`; organic `--radius-blob`
- Keep vertical rhythm consistent; avoid ad-hoc offsets

## 5. Layout & Composition

- Clear blocks with consistent padding; white cards on cream page
- Optional gingham / cream header strips on cards
- Hierarchy: eyebrow → display headline → support → action
- Science & learning surfaces: see section 10

## 6. Components

Canonical recipes live under `components/` (Button, Card, Badge, Tag, Tabs,
forms, Dialog, Toast, Tooltip). Prefer those shapes:

- Buttons: pill, leaf-green primary, soft borders
- Cards: white, `--radius-lg`, `--border-card`, `--shadow-card`
- Tags/Badges: pastel fills; use Tag for hypothesis / fact labels
- Focus: `--ring-focus` aqua glow

## 7. Motion & Interaction

- `--duration-quick` 150ms / `--duration-normal` 250ms
- Entrances/toggles: `--ease-bounce`; fades: `--ease-soft`
- Hover: slightly darker fill + 1px lift; press: `--shadow-press`
- No parallax, no long decorative animations

## 8. Voice & Brand

- Lowercase-friendly, warm, first-person-plural where brand speaks
- Short sentences; verbs over nouns; one "!" max
- Sentence case everywhere; ALL-CAPS only for tiny letterspaced labels
- No emoji in UI copy — illustrations carry personality
- Science copy: distinguish fact / inference / speculation in plain language

## 9. Anti-patterns

- Do not invent off-palette hex when a token exists
- Do not use pure black text or hard black borders
- Do not invent a frog logo mark
- Do not full-bleed gingham behind dense charts or evidence tables
- Do not style hypotheses as more certain than measured results
- Avoid purple neon gradients and photoreal stock photography

## 10. Science & learning surfaces

Apply when generating defense decks, concept explainers, evidence boards, or
science figures:

1. Covers / section breaks may use light gingham or watercolor tiles.
2. Method, result, and evidence views stay quiet: cream/white, olive type,
   green/aqua data accents only.
3. Mark **fact** with solid strokes/fills; **hypothesis** with dashes /
   translucent fills and a Tag; **open questions** on soft cream chips.
4. Every figure needs caption, units, and a source slot (`data-od-source` ok).
5. Opt into craft: `figure-integrity`, `scientific-visual`.
