# Ahafrog Canvas (Track 2)

ahafrog-note Page / Edgeless host at `resource://zotero/canvas/`.

## Build

```bash
cd features/capture
npm install                 # shared workspace deps for note + canvas
npm run build:canvas       # bundle packages/block-engine → canvas/build/zotero/
# from repo root (copies into dist/build/resource/canvas):
node tooling/js-build/canvas.js
```

The bundle is built entirely from our own engine sources under `packages/block-engine/`
(block/editor layer in `ahafrog-note`, core framework in `framework`).
`scripts/build.js` asserts the bundle contains no engine code pulled from npm
(only `@blocksuite/icons` is allowed).

Host shell CSS: `../shared/styles/base.css` + `src/styles.css` (canvas chrome).

Output is copied into `dist/build/resource/canvas` by the main app build.

## Architecture

- Chrome: `Zotero.Canvas` tab + `Zotero.Canvas.Store` (YDoc attachment persistence)
- **Host:** full Page / Edgeless editor, vendored under `src/vendor/` + `boot.ts`
- **Loading:** `loader.js` paints a skeleton, then injects the ~15MB engine bundle
  async — sync-loading it **white-screens** the XUL content iframe, so never add a
  synchronous `app.bundle.js` tag to `index.html`
- Theme: Ahafrog palette under `src/theme/`; `ahafrog-note-bridge.css` re-skins the
  engine's internal `--affine-*` runtime variables with the `--af-*` palette

> Note: internal engine identifiers kept as-is because they are the vendored
> engine's runtime contract, not brand surface — the `@blocksuite/*` import
> specifiers, the `--affine-*` CSS variables, the `.affine-page-viewport` /
> `.affine-edgeless-viewport` viewport classes, and the `affine:*` block flavours
> serialized into saved YDoc documents. Renaming any of these breaks the build or
> existing canvases.

## Scope

- Do **not** import **this** package into the note-editor iframe. (The note
  editor has its own block-engine host, the sibling `../note/` package --
  this constraint is about not coupling the canvas bundle to it, not a ban on
  the engine in notes.)
- Do **not** rename or touch Studio

See `docs/superpowers/specs/2026-07-21-canvas-ahafrog-note-mvp-design.md`.
