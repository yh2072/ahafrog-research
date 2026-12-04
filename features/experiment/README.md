# features/experiment

**Job:** Run code against the library (Coding shell + pane).

## Layout

| Path | Role |
|------|------|
| `coding/shell/` | Code-OSS tree; **Web / `code-server` only** (no Win/Mac/Linux desktop Electron) |
| `coding/shell/src/.../contrib/void/` | Full Void AI (sidebar, chat, edit, settings, tools) from `void-main`; registered in `workbench.common.main.ts`. Build UI with `npm run buildreact` before `compile-client`. `electron-main` is excluded from compile (Web-only). |
| `coding/shell/src/.../contrib/ahafrog/` | Partial Zotero overlays; excluded from compile until merged onto Void |
| `coding/bridge/` | XPCOM bridge (`server.js` starts code-server for in-app tabs) |
| `coding/_ahafrog-stash/` | Backup copy of Ahafrog contrib |
| `ui/` | Item-pane / context custom elements |

## UI elements (`ui/`)

| File | Custom element |
|------|----------------|
| `codingBox.js` | `coding-box` |
| `codingContextPane.js` | (context pane helper) |

## Run Coding shell (Web MVP)

Desktop launchers (`scripts/code.sh`, Electron packaging) are **out of scope**.

```bash
cd features/experiment/coding/shell
# Prefer Node from .nvmrc (e.g. 24.18.0)
npm install
npm run compile
# Confirm:
ls out/server-main.js

./scripts/code-server.sh \
  --host 127.0.0.1 --port 8000 \
  --without-connection-token \
  --default-folder "$PWD"
```

Open `http://127.0.0.1:8000` in a browser; use the integrated Terminal for real PTY commands.

Dev auto-detect (profile under `.ahafrog-dev-profile`):  
`features/experiment/coding/shell/scripts/code-server.sh`  
Or set pref `ahafrog.codingServer` to that path.
