# Ahafrog palette for `engine`

**Source of truth:** `references/design-system/tokens/colors.css`  
**Product semantic layer:** `--af-*` (shared with `note-editor/.../abstracts/_ahafrog.scss`)  
**BlockSuite bridge:** `--affine-*` → `--af-*` so Track 1/2 refs render on brand

## Files

| File | Role |
|---|---|
| [`colors.css`](./colors.css) | DS ramp + semantic aliases (`--ink-*`, `--green-*`, `--status-*`, …) |
| [`af-tokens.css`](./af-tokens.css) | Editor semantic tokens (`--af-surface`, `--af-accent`, callout, syntax) + dark |
| [`affine-bridge.css`](./affine-bridge.css) | Remap AFFiNE vars used in `track-*/refs` |
| [`index.css`](./index.css) | Import all three |
| [`targets/_block-decorations.scss`](./targets/_block-decorations.scss) | Drop-in restyle for note-editor decorations |

## Load order

```text
colors.css → af-tokens.css → affine-bridge.css
```

For a static preview of refs:

```html
<link rel="stylesheet" href="engine/palette/index.css" />
```

For note-editor production: keep using `_ahafrog.scss` (already wired in `main.scss`); when porting Track 1 UX, prefer `var(--af-*)` and the mappings below — do not reintroduce AFFiNE blues (`#4072e5`, `--affine-blue-700` raw hex).

## Key mappings (light)

| Role | DS / `--af-*` | Hex |
|---|---|---|
| Page | `--af-surface` ← cream-000 | `#fffdf8` |
| Raised | `--af-surface-raised` | `#ffffff` |
| Body text | `--af-ink` ← ink-900 | `#414b36` |
| Primary | `--af-accent` ← green-300 | `#afcf69` |
| Primary hover | `--af-accent-hover` ← green-400 | `#8fb14b` |
| Primary label on fill | `--af-accent-ink` | `#2f3826` |
| Focus / info | `--af-focus` ← aqua-300 | `#36c9d1` |
| Link | `--af-link` ← aqua-400 | `#25a7ae` |
| Border | `--af-border` | `#f0e3d4` |
| Callout warning | peach / cream | `#fcc190` / `#fdf3d6` |
| Callout tip | aqua | `#36c9d1` / `#d9f2f0` |
| Callout pin | lilac | `#b9abd3` / `#ede3ff` |
| Callout important | coral / peach | `#ff9977` / `#fee3d7` |

Dark surfaces follow the derived olive set in `af-tokens.css` (same as editor-theme design).

## Rules for Track 1 / Track 2 implementers

1. **Never** hardcode AFFiNE blue or Notion purple in new SCSS — use `--af-*`.
2. Buttons / active chips: **ink on green** (`--af-accent-ink` on `--af-accent`), not white on green-300.
3. Status / callout: use `--status-*` or `--af-callout-*`, not firetruck red.
4. When copying styles from `track-1/refs/**`, either load `affine-bridge.css` or rewrite `var(--affine-…)` → `var(--af-…)`.
5. Re-sync DS colors:

```bash
cp "references/design-system/tokens/colors.css" \
  note-editor/ahafrog-note/engine/palette/colors.css
# then normalize :root formatting if needed; keep af-tokens / bridge in sync
```

Or: `node engine/scripts/sync-refs.mjs` (also refreshes palette colors from DS when present).
