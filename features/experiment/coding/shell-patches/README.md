# AhaFrog's changes to the Coding shell's `out/`

`features/experiment/coding/shell/out/` is the workbench the app serves. Git ignores it,
and a rebuild of the shell writes it afresh from Void's sources, so the changes AhaFrog
makes there are recorded here and put back by

```
node features/experiment/coding/scripts/apply-shell-patches.mjs           # apply
node features/experiment/coding/scripts/apply-shell-patches.mjs --check   # report only
```

`patches.json` holds three lists:

- **owned**: files that are ours outright (`out/vs/ahafrog/**`), copied from `files/`.
- **edits**: our changes to Void's and VS Code's files, each as the exact text it
  replaces (`find`) and what it becomes (`replace`). These apply to a freshly built file
  too, which is the point. An edit whose `find` is no longer in a rebuilt file is
  reported, not guessed at.
- **snapshots**: files changed before this record existed, whose original text was not
  at hand to cut edits against. The whole file is copied from `files/`, so a rebuild
  that changed one of them upstream would be overwritten; the script prints each one it
  copies. Turning a snapshot into edits needs that file as built, before our changes.

Not covered: the product-name changes inside the React bundles
(`react/out/*/index.js`, e.g. "Welcome to AhaFrog Research") that no edit or snapshot
holds. They live only in `out/`.

## After changing something in `out/`

- An owned or snapshot file: `apply-shell-patches.mjs --record` copies it here.
- An edited file: update that file's entry in `patches.json` -- `replace` is the new
  text, `find` stays the original. A new change to a file without edits needs the
  file's original text for `find`; take it from the file before you change it.
- A new file of ours under `out/vs/ahafrog/`: add it to `owned`, then `--record`.

`tooling/test/tests/codingShellPatchesTest.js` fails when `out/` and this record
disagree.
