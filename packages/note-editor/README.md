# Zotero Note Editor

Ahafrog BlockSuite → note / canvas porting kit (transplant table + UX refs):
[`references-never-to-build/PORTING-TABLE.md`](../references-never-to-build/PORTING-TABLE.md).

Block-note host: [`features/capture/note/`](../features/capture/note/).

## Ahafrog layer

Track 1 is styles + ProseMirror plugins only — schema stays at version 10 and
notes remain bidirectionally editable in official Zotero.

Upstream files are left untouched wherever possible so this submodule can still
be merged with `zotero/zotero-note-editor`. The Ahafrog look lives in additive
partials that override by import order, not by editing upstream rules:

| File | Covers |
|---|---|
| `src/stylesheets/abstracts/_ahafrog.scss` | `--af-*` design tokens (light + dark) |
| `src/stylesheets/components/core/_ahafrog-blocks.scss` | T1-01…T1-08 body blocks |
| `src/stylesheets/components/core/_block-decorations.scss` | T1-11 callout, T1-12 task list |
| `src/stylesheets/components/core/_code-highlight.scss` | T1-06 syntax palette |
| `src/stylesheets/components/ui/_ahafrog-menu.scss`, `_slash-menu.scss` | T1-10 slash / insert menus |
| `src/stylesheets/components/ui/_ahafrog-drag.scss` | T1-13 drag handle |
| `src/stylesheets/components/ui/_ahafrog-outline.scss` | T1-14 outline |
| `src/stylesheets/components/ui/_ahafrog-popup.scss` | T1-15 link + shared popup chrome |

Behavioural pieces (not styles):

| File | Covers |
|---|---|
| `src/core/node-views/image.js` | T1-04 corner resize handles (uses the existing `width`/`height` attrs — no schema change) |
| `src/core/plugins/outline.js` + `src/ui/outline.js` | T1-14 heading tree |
| `src/core/plugins/block-decorations.js` | T1-11/T1-12 callout + task decorations |

T1-14 ships as AFFiNE's `outline-viewer` shape — an indicator strip on the
editor's right edge that expands on hover — rather than a Zotero context-pane
panel. The strip is self-contained inside the note iframe, so it needs no
changes under `chrome/`, and it costs no horizontal space in an item pane that
is often only a few hundred pixels wide.

Two constraints worth knowing before editing any of these:

- **Import order is load-bearing.** `_ahafrog-blocks.scss` must stay after
  `_core.scss` / `_image.scss` / `_math.scss` in `main.scss`; where a selector
  has equal specificity, only order decides the winner.
- **`postcss-rtlcss` rewrites directional properties.** `border-left`,
  `padding-left` and `text-align` compile into separate `[dir=ltr]` / `[dir=rtl]`
  rules, so they only apply once `<html dir>` is set (done by
  `src/index.zotero.js`). A test page without `dir` will render them as missing.

## Build

Clone the repository:

```
git clone https://github.com/zotero/zotero-note-editor
```

Run `npm run build` to produce `build/web` and `build/zotero`

## Development

Run `npm start` to open the automatically refreshing development window
