# Translators

The site translators Zotero uses to import metadata from web pages. Upstream
they are a submodule of their own, [zotero/translators](https://github.com/zotero/translators);
in this repository they were flattened into plain files.

**Licensing.** Upstream has no `LICENSE`, `COPYING` or `README` at its root
either -- checked against `zotero/translators` HEAD, whose only non-`.js` root
entries are dotfiles, `AGENTS.md`, `CLAUDE.md`, `deleted.txt`, `index.d.ts`,
`jsconfig.json` and a `package.json` belonging to its CI helper
(`"name": "translators-check"`). So there is no upstream notice to restore here;
this file is ours, written so that nobody concludes one was lost. For Zotero's
own statement see <https://www.zotero.org/support/licensing>.

**Do not hand-write anything in this directory.** Translators are generated and
tested through Zotero's Scaffold tool -- never write one from scratch, never
invent a UUID, never write a test case by hand. See `translators/CLAUDE.md`
upstream.

`Zotero.Schema.updateBundledFiles()` enumerates this directory with
`/^[^.].+\.js$/`, so a Markdown file beside the translators is ignored rather
than installed.
