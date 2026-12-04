# features/capture

**Job:** Write understanding — block note + canvas hosts.

## Layout

| Path | Role |
|------|------|
| `note/` | iframe host → `resource://zotero/ahafrog-note/` |
| `canvas/` | iframe host → `resource://zotero/canvas/` |
| `shared/styles/` | shared host shell CSS (concatenated into each host `styles.css` at build) |
| `package.json` | npm workspaces root — one `node_modules` for both hosts |

Engine source: `packages/block-engine/`.

## Install & build

```bash
cd features/capture
npm install
npm run build              # note then canvas
# or:
npm run build:note
npm run build:canvas
```

From repo root, the main app build copies host output into `dist/build/resource/`:

```bash
node tooling/js-build/ahafrog-note.js
node tooling/js-build/canvas.js
```
