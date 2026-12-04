# Notices

AhaFrog-Research is licensed under the **GNU Affero General Public License,
version 3 or later** (`LICENSE`). It is a fork of [Zotero](https://github.com/zotero/zotero),
which is AGPL-3.0, and every source file here carries that header.

Because it is AGPL, anyone the packaged application is conveyed to is entitled
to the corresponding source of the version they received.

## Bundled third-party components

Each of these keeps its own licence text in the tree; the paths below are where
to read it.

| Component | Where | Licence | Text |
|---|---|---|---|
| Void (a fork of VS Code), rebranded as the Coding shell | `features/experiment/coding/shell/` | Apache-2.0 over MIT | `shell/LICENSE.txt`, `shell/LICENSE-VS-Code.txt`, `shell/ThirdPartyNotices.txt` |
| Open Design 0.12.1, as the Studio workspace | `features/produce/studio/workspace/` | Apache-2.0 | `workspace/LICENSE` |
| Open Design | `open-design/` | Apache-2.0 | `open-design/LICENSE` |
| Zotero reader | `packages/reader/` | AGPL-3.0 | `packages/reader/COPYING` |
| Zotero note editor | `packages/note-editor/` | AGPL-3.0 | `packages/note-editor/COPYING` |
| Zotero document worker | `packages/document-worker/` | AGPL-3.0 | `packages/document-worker/COPYING` |
| epub.js (Fred Chasen), a reader dependency | `packages/reader/epubjs/epub.js/` | BSD-2-Clause | `epubjs/epub.js/license` |

`features/experiment/coding/shell-patches/` and
`features/experiment/coding/_ahafrog-stash/` are AhaFrog's own work, not
vendored code, despite sitting beside the shell.

## Components flattened out of their own repositories

These were Git submodules and were flattened into ordinary directories during
the repository reorganisation. This section used to say that all seven had lost
their `LICENSE` / `README` files. That was checked properly on 2026-11-28, one
repository at a time against each upstream's own HEAD tree, and it was not
accurate. **Two were genuinely missing, not seven**, and both have been
restored. Three never lost anything. For the remaining two, upstream has no root
notice to lose -- one keeps its notice inside every file, the other has none
anywhere.

| Path | Upstream | Where its notice is |
|---|---|---|
| `platform/chrome/content/zotero/xpcom/utilities/` | https://github.com/zotero/utilities | `utilities/COPYING` -- never lost |
| `platform/chrome/content/zotero/xpcom/translate/` | https://github.com/zotero/translate | `translate/COPYING` -- never lost |
| `platform/resource/SingleFile/` | https://github.com/gildas-lormeau/SingleFile | `SingleFile/LICENSE` (AGPL-3.0) -- **restored** from upstream `cefbf983` |
| `platform/chrome/content/zotero/locale/csl/` | https://github.com/citation-style-language/locales | `csl/README.md`, whose Licensing section states CC BY-SA 3.0 -- **restored** from upstream `2a7d750c`. Each `locales-*.xml` also carries its own `<rights>` element, and those survived |
| `packages/styles/` | https://github.com/zotero/bundled-styles | Upstream has no root notice. Each `.csl` carries `<rights license=".../by-sa/3.0/">` in its `<info>` block, and those survived. `packages/styles/README.md` (ours) records this |
| `packages/translators/` | https://github.com/zotero/translators | Upstream has no root `LICENSE`, `COPYING` or `README` either -- verified against its HEAD tree. `packages/translators/README.md` (ours) records this and points at https://www.zotero.org/support/licensing |
| `platform/resource/schema/global/` | https://github.com/zotero/zotero-schema | `schema/global/README.md` -- never lost, and byte-identical to upstream `b86c7956`. Note though that this upstream repository declares no licence at all, at the root or anywhere else |

So AGPL-3.0 §5 -- keep all notices intact -- is met for every notice that
exists upstream. The one real gap left is not ours to close: `zotero-schema`
ships `schema.json` with no licence statement anywhere in the repository.

`.gitmodules` still declares these paths as submodules. It no longer describes
the repository -- none of them is a gitlink any more -- and three of the paths
it names do not exist at all.

One flattened submodule was not merely missing its notice but missing
altogether: `packages/reader/epubjs/epub.js`, a dependency the reader cannot be
built without. It was restored on 2026-11-27 with its own licence text, from the
commit upstream pins; how that commit was identified is written down in
`packages/reader/epubjs/epub.js/AHAFROG-PROVENANCE.md`. It is in the bundled
table above rather than this one.
