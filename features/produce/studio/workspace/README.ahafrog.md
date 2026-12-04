# 学术设计 workspace

This folder is the design workspace behind the project toolbar's 「设计」 button.
It started as Open Design 0.12.1 (Apache-2.0, `LICENSE`), and it now lives in this
repository and gets built along with the app. It is no longer a copy that sits
beside the repository.

## What is here, and what is not

Only what the app runs is kept:

- `apps/daemon`: the local service that `Zotero.Studio.Daemon` spawns
  (`features/produce/studio/bridge/daemon.js`).
- `apps/web`: the workspace UI the daemon serves into the Studio tab.
- `packages/*`: the packages those two use.
- Resource folders the daemon reads by name: `skills`, `design-systems`,
  `design-templates`, `craft`, `plugins`, `prompt-templates`, `assets`,
  `templates`, `data`.

The Electron shells (`apps/desktop`, `apps/packaged`), the landing page, the
`tools/*` control planes and `e2e` were left out. `package.json` and
`pnpm-workspace.yaml` are trimmed to match.

## Building

`npm run build` builds it (`tooling/js-build/studio.js`). The first run does a
`pnpm install`, which also builds the packages and the daemon, and then builds
the web app as a static export. Later runs rebuild only when the sources under
`apps/daemon`, `apps/web` or `packages` change. Build output (`dist/`, `out/`,
`.next/`, `node_modules/`) is gitignored.

## Changes made here

- `apps/daemon/src/runtimes/write-sandbox.ts` (new) and its call in
  `apps/daemon/src/server.ts`. On macOS every agent runtime except Codex runs
  under `sandbox-exec`. The agent can write only to its own working directory,
  meaning the project's `studio/` folder. It cannot write to the linked project
  folders, the rest of the project, the Zotero data directory, the profile, or
  the projects root (`OD_AGENT_PROTECTED_DIRS`, set by the host). Codex is
  confined by its own `workspace-write` sandbox instead. Tests are in
  `apps/daemon/tests/write-sandbox.test.ts`.
- The host sets `OD_DATA_DIR` to `<Zotero data dir>/studio`, so the daemon's
  projects and conversations no longer move along with the code.
