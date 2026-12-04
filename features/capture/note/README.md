# ahafrog-note

Block-editor host for the Zotero note editor, served at
`resource://zotero/ahafrog-note/`. Replaces the ProseMirror note editor while
keeping Zotero's note HTML as the sync/export contract and preserving citations,
annotation references, and embedded images.

## Build

```bash
cd features/capture
npm install                 # shared workspace deps for note + canvas
npm run build:note         # esbuild -> note/build/zotero/
# from repo root, the main build copies build/zotero -> dist/build/resource/ahafrog-note
node tooling/js-build/ahafrog-note.js
```

The engine is bundled entirely from `packages/block-engine/` source (not npm) via the
`ahafrog-note-source` esbuild plugin; only third-party deps and icon assets come
from npm. The build fails if any engine code sneaks in from `node_modules`.

Host shell CSS: `../shared/styles/base.css` + `src/styles.css` (note chrome).

## Architecture

Thin chrome bridge + fat iframe host (mirrors `../canvas/`):

- **Chrome** (`platform/chrome/content/zotero/`):
  - `elements/noteEditor.js` -- picks the engine per the `note.engine` pref,
    (re)loads the iframe, falls back to the legacy editor if the host never boots.
  - `xpcom/editorInstance.js` -- speaks the `ahafrognote:*` postMessage protocol;
    HTML stays the `setNote()` contract, ydoc persists alongside.
  - `xpcom/notes/ahafrogStore.js` -- `note.ydoc` child attachment CRUD.
- **Host** (`src/`):
  - `boot.ts` -- lazy boot (never sync-load the bundle), ydoc <-> HTML, save loop,
    citation/annotation insertion.
  - `adapter/` -- pure HTML <-> block round-trip (`blocks`, `inline`, `document`,
    `assemble`, `fingerprint`) plus the engine store binding (`index.ts`).

## Data model

- YDoc is the source of truth; HTML is an export cache. Each note gets one hidden
  `note.ydoc` child attachment (MIME `application/x-ahafrog-note+ydoc`), stored
  with the embedded-image link mode (the only kind a note may parent) and
  excluded from the note-image GC.
- On open, a fingerprint stamped in the ydoc decides whether to trust it or
  re-import from the note HTML (lazy migration + HTML-priority conflict recovery).

## Lazy load is mandatory

The ~15MB bundle **white-screens the XUL content iframe if sync-loaded** from
`index.html`. `loader.js` defers the import to after first paint. Never add a
`<script src="app.bundle.js">` tag.

## Tests

- Pure adapter golden round-trip: `npm test` (Node, `--experimental-strip-types`).
- In-Zotero engine smoke: `test/runtests.sh -g "ahafrog-note engine" noteeditor`.

## Scope / branding

New code, directories, resource URLs, MIME, and UI use the `ahafrog-note` name.
Upstream identifiers survive only inside vendored engine code (CSS `--affine-*`
vars bridged to `--af-*`, `affine:*` block flavours, custom-element tags).

See `docs/superpowers/specs/2026-07-21-ahafrog-note-editor-design.md` and
`docs/superpowers/plans/2026-07-21-ahafrog-note-editor.md`.
