# Figure integrity

Guidance for any artifact that presents quantitative or qualitative figures
(charts, tables, diagrams, captioned images). Brand-agnostic; compose with the
active design system for color and type.

## Required on every figure

1. **Title or caption** — one sentence stating what is shown, not what the
   author wishes were true.
2. **Axes / dimensions** — labeled units on every quantitative axis; categorical
   axes named (not left as "Category 1").
3. **Sample or scope** — n, time range, population, or "illustrative placeholder"
   when data is demo-only.
4. **Source slot** — a visible caption or `data-od-source` attribute so later
   discovery modules can attach citations. Never invent DOIs or paper titles.

## Uncertainty

- Prefer explicit error bars, ranges, or "estimate" labels over fake precision
  (avoid trailing decimals that imply measurement you do not have).
- If comparing groups, state whether differences are descriptive only or
  statistically tested — and if not tested, say so in the caption.

## Layout

- Caption sits with the figure (below or beside), not buried in speaker notes only.
- Do not crop axis labels, legends, or units to "look clean."
- Decorative patterns (gingham, florals, grain) must not cross data marks or
  legend text.

## Anti-patterns

- Chartjunk that encodes no data (glowing bars, 3D skew, gratuitous icons on
  every point).
- Dual axes that invite false comparisons.
- Truncated y-axes that exaggerate small effects without a clear callout.
