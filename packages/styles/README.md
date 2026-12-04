# Bundled citation styles

The 16 `.csl` files here are the styles Zotero ships with. Upstream they are a
submodule of their own, [zotero/bundled-styles](https://github.com/zotero/bundled-styles);
in this repository they were flattened into plain files.

**Licensing.** Upstream has no `LICENSE` file at its root -- the notice is in
each file instead, and it survived the flattening intact:

```xml
<rights license="http://creativecommons.org/licenses/by-sa/3.0/">This work is licensed under a Creative Commons Attribution-ShareAlike 3.0 License</rights>
```

So every style here is CC BY-SA 3.0, stated in its own `<info>` block. There was
no root notice to restore; this file is ours, written to say where the real one
is. The styles themselves come from the
[CSL style repository](https://github.com/citation-style-language/styles).

`Zotero.Schema.updateBundledFiles()` enumerates this directory with
`/^[^.].+\.csl$/`, so a Markdown file beside the styles is ignored rather than
installed.
