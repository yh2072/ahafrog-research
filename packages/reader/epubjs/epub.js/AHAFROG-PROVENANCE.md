# Where this came from

`epubjs` is a dependency of the reader, declared in `packages/reader/package.json`
as `"epubjs": "file:epubjs/epub.js"`. Upstream it is a Git submodule of
zotero/reader. This repository flattened its submodules into ordinary
directories and this one was lost: the directory did not exist at all, so
`tooling/js-build/reader.js` could not build the reader from source and fell
back to whatever happened to sit in `packages/reader/build/`, which is not
tracked by Git. A clean clone therefore produced an app with no reader.

Restored on 2026-11-27 from:

    https://github.com/zotero/epub.js
    branch remove-frontend, commit e68c8b9c868be6ccb5b9684213117e95e52ef880
    ("Add type declarations for DisplayOptions"), epubjs 0.3.93

## How that commit was identified, since the gitlink is gone

Not by guessing a branch. `master` is wrong -- the first attempt used it and
`npm ci` refused, because `packages/reader/package-lock.json` describes an
epub.js whose devDependencies are webpack ^5.90.0 and babel-loader ^9.1.3,
while master is still on webpack ^4 and babel-loader ^8. The lockfile is the
oracle here: it was generated against the real submodule and records that
submodule's `package.json`.

Two branches match it, `remove-frontend` and `detached`. The tiebreak is
upstream itself: zotero/reader's tree records the gitlink directly --

    git ls-tree HEAD epubjs/epub.js
    160000 commit e68c8b9c868be6ccb5b9684213117e95e52ef880  epubjs/epub.js

-- which is `remove-frontend`'s head. And our reader is that same vintage:
`packages/reader/package-lock.json` is byte-identical to upstream reader HEAD's.

So this is the commit, confirmed three ways: the branch head, the gitlink in
upstream's tree, and version/dependencies/devDependencies all equal to what our
own lockfile demands.

## Licence

BSD-2-Clause (Fred Chasen), in `license`. Kept per AGPL-3.0 section 5, which
asks that notices stay intact -- the flattening of the other submodules dropped
theirs, and that is recorded as outstanding work in `NOTICE.md` at the
repository root.
