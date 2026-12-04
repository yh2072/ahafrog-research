# Ahafrog 2.0 Design System

A soft, springtime pastel design system for **ahafrog 2.0** — built from five uploaded inspiration boards (no codebase, Figma, or logo was provided):

- `uploads/98affa59c33c6f995d2b175bbb4d96f5.jpg` — watercolor flower patchwork on gingham tiles (crops now live in `assets/illustrations/`)
- `uploads/35011ba94b02480f7d50ea5f493e9fcb.jpg` — 28 pastel seamless-pattern swatches (gingham, plaid, tiny motifs)
- `uploads/62895f4213be1c8fb22d514187e9bb63.jpg` — "Spring Break" palette (#FDF3D6 #C2DAD6 #D3EDC5 #F9B2BC #9CCFCE #FFBE98 #FEE3EC)
- `uploads/b95d59c87774d548a4dce00dd7e123ea.jpg` — "Dreamy Sorbet" palette (#36C9D1 #A3DBCF #F0917E #F4BAA5 #F8E8CB)
- `uploads/c4cd542256dd53783656f45396021487.jpg` — baby-pink pairing sheet (#FEE3D7 anchors ~18 companion pastels)

**Vibe:** hand-painted picnic-blanket cuteness — gingham, watercolor florals, sorbet pastels, generous rounding, olive-ink type. "ahafrog" reads as a playful frog-mascot brand, so leaf green leads and blush pink supports.

**No logo exists.** Render the brand name in plain Quicksand 700 lowercase ("ahafrog 2.0") wherever a mark would go. Never draw a frog mark or logo.

## Content fundamentals
No product copy was provided; these rules are derived from the boards' art direction and should be confirmed:
- Lowercase-friendly, warm, first-person-plural voice: "let's plant something new", "your garden is growing".
- Short sentences. Verbs over nouns. No jargon, no exclamation stacking (one "!" max).
- "you/your" to the user; "we" for the brand. Casing: sentence case everywhere; ALL-CAPS only for tiny letterspaced labels (like the boards' "COLOR PALETTE" eyebrows).
- Emoji: not used in UI copy — the illustration set does that job.
- Numbers and hexes render in Nunito; no mono font in the brand.

## Visual foundations
- **Color:** cream paper (`--surface-page` #FFFDF8), white cards, olive ink (#414B36) for all text. Leaf green #AFCF69 is the primary action color; blush pink #F9B2BC secondary; tropical aqua #36C9D1 is the focus/link/info accent. Full ramps in `tokens/colors.css`. Status colors stay pastel (coral #FF9977 for danger, never firetruck red).
- **Type:** Quicksand (600/700) display + Nunito (400–800) body — Google-Font substitutes, see Caveats. Headings sentence-case, olive ink; eyebrow labels 12px caps with .14em tracking.
- **Backgrounds:** flat cream or a gingham/grid pattern (`tokens/patterns.css`); watercolor flower tiles as spot illustration. No photography, no dark mode, no gradients except soft two-pastel washes (aqua→peach, as on the sorbet board).
- **Corners:** everything rounded — 10/16/22/30px scale, pill for buttons/badges/inputs, and an organic "blob" radius (`--radius-blob`) for sticker-like accents.
- **Borders & shadows:** 1.5px warm-sand borders; soft olive-tinted drop shadows (`--shadow-card`, `--shadow-float`). No hard black borders, no inner bevels.
- **Cards:** white, `--radius-lg`, `--border-card`, `--shadow-card`; cream or gingham header strips optional.
- **Motion:** small and springy — `--ease-bounce` for entrances/toggles, `--ease-soft` for fades; 150–250ms. Hover = slightly darker fill + 1px lift; press = flatten + `--shadow-press`. No parallax or long animations.
- **Transparency/blur:** rarely; dialogs use an olive scrim `rgba(65,75,54,.35)`, no backdrop blur.
- **Imagery:** warm, hand-painted watercolor with visible texture; never neon, never photoreal.

## Iconography
No icon set shipped with the sources. **Substitute: [Lucide](https://lucide.dev) via CDN** — 2px rounded strokes match the friendly geometry; render at 16–20px in `currentColor`. Icons and gingham crops in `assets/`. Unicode chars (✓ ×) are OK inside tiny controls. Flowers from `assets/illustrations/` serve as decorative/empty-state art — prefer them over icons for personality moments.

## Index
- `styles.css` → imports `tokens/` (fonts, colors, typography, spacing, effects, patterns)
- `assets/illustrations/` — 14 watercolor flower tiles + full patchwork sheet
- `components/actions/` — Button, IconButton
- `components/forms/` — Input, Select, Checkbox, Radio, Switch
- `components/display/` — Card, Badge, Tag, Tabs
- `components/feedback/` — Dialog, Toast, Tooltip
- `guidelines/` — specimen cards for the Design System tab
- `SKILL.md` — agent skill entry point

### Intentional additions
None beyond the standard from-scratch component set (no source inventory existed). No UI kits or slide templates: no product surfaces or decks were provided to recreate.

## Caveats
- **Fonts are substitutes** (Quicksand/Nunito from Google Fonts). Provide real brand font files to replace `tokens/fonts.css` with `@font-face`.
- Palette names ("Spring Break", "Dreamy Sorbet") come from the boards; token names are ours.
- Copy/tone rules are inferred, not sourced.
