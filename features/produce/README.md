# features/produce

**Job:** Deliverables — Studio and Artifacts.

## Layout

| Path | Role |
|------|------|
| `studio/` | Studio XPCOM + bridge + assets |
| `studio/workspace/` | 学术设计 workspace (daemon + web UI), from Open Design; built by `npm run build` -- see its `README.ahafrog.md` |
| `artifacts/` | Artifact registry / adapters |
| `ui/` | Item-pane custom elements |

## UI elements (`ui/`)

| File | Custom element |
|------|----------------|
| `aiStudioBox.js` | `ai-studio-box` |
| `aiArtifactsBox.js` | `ai-artifacts-box` |

Files under `platform/chrome/.../elements/` are symlinks back here so `chrome://zotero/content/elements/…` stays stable.
