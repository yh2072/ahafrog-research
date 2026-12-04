// Run: npm test  (node --test --experimental-strip-types)
// Pure golden round-trip tests for the HTML <-> block-descriptor layer.
// No engine boot -- linkedom supplies the DOM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { htmlToDescriptors, descriptorToHtml } from '../src/adapter/blocks.ts';

// Build a container the same way the runtime adapter does (div + innerHTML);
// linkedom mishandles a bare <body> fragment, and this matches production.
const { document } = parseHTML('<!DOCTYPE html><html><body></body></html>');

function roundtrip(html) {
	let root = document.createElement('div');
	root.innerHTML = html;
	let descs = htmlToDescriptors(root);
	return descs.map(descriptorToHtml).join('');
}

test('paragraph', () => {
	assert.equal(roundtrip('<p>hello</p>'), '<p>hello</p>');
});

test('headings h1-h3', () => {
	assert.equal(roundtrip('<h1>A</h1><h2>B</h2><h3>C</h3>'), '<h1>A</h1><h2>B</h2><h3>C</h3>');
});

test('bulleted list (single item)', () => {
	assert.equal(roundtrip('<ul><li>a</li></ul>'), '<ul><li>a</li></ul>');
});

test('numbered list (single item)', () => {
	assert.equal(roundtrip('<ol><li>x</li></ol>'), '<ol><li>x</li></ol>');
});

test('todo list item', () => {
	assert.equal(
		roundtrip('<ul><li><input type="checkbox" checked/>done</li></ul>'),
		'<ul><li><input type="checkbox" checked/>done</li></ul>'
	);
});

test('code block', () => {
	assert.equal(roundtrip('<pre><code>let x = 1;</code></pre>'), '<pre><code>let x = 1;</code></pre>');
});

test('divider', () => {
	assert.equal(roundtrip('<hr/>'), '<hr>');
});

test('blockquote', () => {
	assert.equal(roundtrip('<blockquote>q</blockquote>'), '<blockquote>q</blockquote>');
});

test('unknown element preserved verbatim', () => {
	assert.equal(roundtrip('<figure data-x="1">z</figure>'), '<figure data-x="1">z</figure>');
});

// --- B2: inline marks ---

test('bold', () => {
	assert.equal(roundtrip('<p><strong>b</strong></p>'), '<p><strong>b</strong></p>');
});

test('italic', () => {
	assert.equal(roundtrip('<p><em>i</em></p>'), '<p><em>i</em></p>');
});

test('underline + strike', () => {
	assert.equal(roundtrip('<p><u>u</u><s>s</s></p>'), '<p><u>u</u><s>s</s></p>');
});

test('inline code', () => {
	assert.equal(roundtrip('<p><code>c</code></p>'), '<p><code>c</code></p>');
});

test('link', () => {
	assert.equal(roundtrip('<p><a href="https://x.test">t</a></p>'), '<p><a href="https://x.test">t</a></p>');
});

test('nested bold+italic canonical order', () => {
	assert.equal(roundtrip('<p><strong><em>x</em></strong></p>'), '<p><strong><em>x</em></strong></p>');
});

test('mixed text and marks', () => {
	assert.equal(
		roundtrip('<p>a <strong>b</strong> c</p>'),
		'<p>a <strong>b</strong> c</p>'
	);
});

test('marks inside a list item', () => {
	assert.equal(roundtrip('<ul><li><em>x</em></li></ul>'), '<ul><li><em>x</em></li></ul>');
});

test('escapes bare text', () => {
	assert.equal(roundtrip('<p>a &amp; b &lt; c</p>'), '<p>a &amp; b &lt; c</p>');
});

test('normalizes <b>/<i>/<strike>/<del> to canonical tags', () => {
	assert.equal(roundtrip('<p><b>b</b><i>i</i></p>'), '<p><strong>b</strong><em>i</em></p>');
	assert.equal(roundtrip('<p><strike>s</strike><del>d</del></p>'), '<p><s>s</s><s>d</s></p>');
});

test('paragraph content is a delta, not a raw html blob', async () => {
	const { htmlToDelta } = await import('../src/adapter/inline.ts');
	let delta = htmlToDelta(makeEl('a <strong>b</strong>'));
	assert.deepEqual(delta, [
		{ insert: 'a ' },
		{ insert: 'b', attributes: { bold: true } },
	]);
});

function makeEl(html) {
	let el = document.createElement('div');
	el.innerHTML = html;
	return el;
}

// --- B3: citations ---

test('citation span round-trips data-citation byte-for-byte', () => {
	let raw = '<p><span class="citation" data-citation="%7B%22citationItems%22%3A%5B%5D%7D">(Smith 2020)</span></p>';
	assert.equal(roundtrip(raw), raw);
});

test('citation payload preserved verbatim through delta', async () => {
	const { htmlToDelta, deltaToHtml } = await import('../src/adapter/inline.ts');
	let el = makeEl('<span class="citation" data-citation="%7B%22x%22%3A1%7D">(A)</span>');
	let delta = htmlToDelta(el);
	assert.equal(delta.length, 1);
	assert.equal(delta[0].insert, '(A)');
	assert.equal(delta[0].attributes.citation, '%7B%22x%22%3A1%7D');
	assert.equal(
		deltaToHtml(delta),
		'<span class="citation" data-citation="%7B%22x%22%3A1%7D">(A)</span>'
	);
});

test('document container attrs round-trip verbatim', async () => {
	const { unwrapDocument, wrapDocument } = await import('../src/adapter/document.ts');
	let html = '<div data-citation-items="%5B%5D" data-schema-version="9"><p>x</p></div>';
	let { inner, meta } = unwrapDocument(html, document);
	assert.equal(meta.citationItems, '%5B%5D');
	assert.equal(meta.schemaVersion, '9');
	assert.equal(inner, '<p>x</p>');
	assert.equal(wrapDocument('<p>x</p>', meta), html);
});

test('unwrapDocument tolerates a note with no container', async () => {
	const { unwrapDocument } = await import('../src/adapter/document.ts');
	let { inner, meta } = unwrapDocument('<p>plain</p>', document);
	assert.equal(inner, '<p>plain</p>');
	assert.equal(meta.citationItems, null);
});

// AI-generated notes wrap in <div data-schema-version="9" data-ai-conversation="...">
// (chat) or data-ahafrog-insight="..." (transformations) -- no data-citation-items.
// Failing to unwrap them turned every AI note into one blank raw placeholder.

test('unwrapDocument recognizes an AI conversation container', async () => {
	const { unwrapDocument } = await import('../src/adapter/document.ts');
	let html = '<div data-schema-version="9" data-ai-conversation="%5B%5D"><h1>AI: Scope</h1><h2>Q</h2><p>hi</p></div>';
	let { inner, meta } = unwrapDocument(html, document);
	assert.equal(inner, '<h1>AI: Scope</h1><h2>Q</h2><p>hi</p>');
	assert.equal(meta.schemaVersion, '9');
});

test('AI container attrs survive the round trip', async () => {
	const { unwrapDocument, wrapDocument } = await import('../src/adapter/document.ts');
	let html = '<div data-schema-version="9" data-ai-conversation="%5B%5D"><p>x</p></div>';
	let { meta } = unwrapDocument(html, document);
	assert.equal(wrapDocument('<p>x</p>', meta), html);
});

test('insight container round-trips with escaped title', async () => {
	const { unwrapDocument, wrapDocument } = await import('../src/adapter/document.ts');
	let html = '<div data-schema-version="9" data-ahafrog-insight="Key &quot;Points&quot;"><p>x</p></div>';
	let { inner, meta } = unwrapDocument(html, document);
	assert.equal(inner, '<p>x</p>');
	assert.equal(wrapDocument('<p>x</p>', meta), html);
});

test('a content div that is not a container still parses as content', async () => {
	const { unwrapDocument } = await import('../src/adapter/document.ts');
	// No zotero-owned data attributes at all -- must not be mistaken for a wrapper
	let html = '<div class="figure"><p>caption</p></div>';
	let { inner, meta } = unwrapDocument(html, document);
	assert.equal(inner, html);
	assert.equal(meta.citationItems, null);
});

// --- B4: annotation references ---

test('highlight annotation round-trips class + data-annotation + text', () => {
	let raw = '<p><span class="highlight" data-annotation="%7B%22uri%22%3A%22x%22%7D">quoted text</span></p>';
	assert.equal(roundtrip(raw), raw);
});

test('underline annotation round-trips', () => {
	let raw = '<p><span class="underline" data-annotation="%7B%22a%22%3A1%7D">t</span></p>';
	assert.equal(roundtrip(raw), raw);
});

test('annotation preserves nested marks', () => {
	let raw = '<p><span class="highlight" data-annotation="X"><strong>b</strong> plain</span></p>';
	assert.equal(roundtrip(raw), raw);
});

// --- B5: embedded images ---

test('p-wrapped image round-trips data-attachment-key + width', () => {
	let raw = '<p><img data-attachment-key="ABCD1234" width="320"/></p>';
	assert.equal(roundtrip(raw), raw);
});

test('bare annotation image round-trips all attrs in order', () => {
	let raw = '<img data-attachment-key="K" width="10" height="20" data-annotation="X"/>';
	assert.equal(roundtrip(raw), raw);
});

// --- B6: math (Zotero note markup: span.math $..$, pre.math $$..$$) ---

test('inline math round-trips', () => {
	let raw = '<p><span class="math">$x^2$</span></p>';
	assert.equal(roundtrip(raw), raw);
});

test('inline math preserves escaped LaTeX', () => {
	let raw = '<p><span class="math">$a &lt; b$</span></p>';
	assert.equal(roundtrip(raw), raw);
});

test('block math round-trips', () => {
	let raw = '<pre class="math">$$E=mc^2$$</pre>';
	assert.equal(roundtrip(raw), raw);
});

test('plain pre is still a code block, not math', () => {
	assert.equal(roundtrip('<pre><code>let x = 1;</code></pre>'), '<pre><code>let x = 1;</code></pre>');
});

// --- B7: tables + unknown-element passthrough ---
// Tables are preserved verbatim via the conservative raw path (native
// block-table editing is a deliberate follow-up); fidelity beats a lossy map.

test('2x2 table round-trips verbatim', () => {
	let raw = '<table><tbody><tr><td>a</td><td>b</td></tr><tr><td>c</td><td>d</td></tr></tbody></table>';
	assert.equal(roundtrip(raw), raw);
});

test('table with styled cell + marks round-trips verbatim', () => {
	let raw = '<table><tbody><tr><td style="background-color: yellow;"><strong>h</strong></td></tr></tbody></table>';
	assert.equal(roundtrip(raw), raw);
});

test('unknown element with attributes round-trips verbatim', () => {
	let raw = '<figure data-x="1" class="k">z<figcaption>c</figcaption></figure>';
	assert.equal(roundtrip(raw), raw);
});

// --- B8: document assembly (run-merge lists, whole-note round-trip) ---

test('multi-item list merges into one wrapper', async () => {
	const { parseNoteHtml, assembleNoteHtml } = await import('../src/adapter/assemble.ts');
	let { descriptors, meta } = parseNoteHtml('<ul><li>a</li><li>b</li></ul>', document);
	assert.equal(assembleNoteHtml(descriptors, meta), '<ul><li>a</li><li>b</li></ul>');
});

test('adjacent ul and ol stay separate', async () => {
	const { parseNoteHtml, assembleNoteHtml } = await import('../src/adapter/assemble.ts');
	let { descriptors, meta } = parseNoteHtml('<ul><li>a</li></ul><ol><li>b</li></ol>', document);
	assert.equal(assembleNoteHtml(descriptors, meta), '<ul><li>a</li></ul><ol><li>b</li></ol>');
});

test('whole rich note round-trips through parse + assemble', async () => {
	const { readFileSync } = await import('node:fs');
	const { fileURLToPath } = await import('node:url');
	const { parseNoteHtml, assembleNoteHtml } = await import('../src/adapter/assemble.ts');
	let path = fileURLToPath(new URL('./fixtures/note-rich.html', import.meta.url));
	let fixture = readFileSync(path, 'utf8').trim();
	let { descriptors, meta } = parseNoteHtml(fixture, document);
	assert.equal(assembleNoteHtml(descriptors, meta), fixture);
});

// --- D1: fingerprint + source decision (conflict recovery) ---

test('fingerprint is stable across insignificant whitespace', async () => {
	const { fingerprintHtml } = await import('../src/adapter/fingerprint.ts');
	assert.equal(fingerprintHtml('<p>a b</p>'), fingerprintHtml('<p>a   b</p>\n'));
});

test('fingerprint changes when content changes', async () => {
	const { fingerprintHtml } = await import('../src/adapter/fingerprint.ts');
	assert.notEqual(fingerprintHtml('<p>a</p>'), fingerprintHtml('<p>b</p>'));
});

test('decideSource: no ydoc -> html', async () => {
	const { decideSource } = await import('../src/adapter/fingerprint.ts');
	assert.equal(decideSource('<p>x</p>', null, false), 'html');
});

test('decideSource: matching fingerprint -> ydoc', async () => {
	const { decideSource, fingerprintHtml } = await import('../src/adapter/fingerprint.ts');
	let html = '<p>trusted</p>';
	assert.equal(decideSource(html, fingerprintHtml(html), true), 'ydoc');
});

test('decideSource: external HTML edit (fingerprint mismatch) -> html', async () => {
	const { decideSource, fingerprintHtml } = await import('../src/adapter/fingerprint.ts');
	// ydoc was exported from the old HTML; the note HTML has since changed
	let staleFp = fingerprintHtml('<p>old</p>');
	assert.equal(decideSource('<p>new</p>', staleFp, true), 'html');
});

test('decideSource: ydoc present but never stamped -> html', async () => {
	const { decideSource } = await import('../src/adapter/fingerprint.ts');
	assert.equal(decideSource('<p>x</p>', null, true), 'html');
});

// --- Non-native blocks must be VISIBLE, not blank ---
// Images and tables round-trip through a raw side-channel keyed by a
// placeholder block. The placeholder used to carry empty text, so a note with
// a figure or a table rendered as blank space -- data preserved, content
// apparently gone.

test('placeholder label describes an image', async () => {
	const { placeholderLabel } = await import('../src/adapter/blocks.ts');
	let root = document.createElement('div');
	root.innerHTML = '<p><img data-attachment-key="ABCD1234" width="600"/></p>';
	const { htmlToDescriptors } = await import('../src/adapter/blocks.ts');
	let [d] = htmlToDescriptors(root);
	assert.match(placeholderLabel(d), /image/i);
});

test('placeholder label reports table shape', async () => {
	const { placeholderLabel, htmlToDescriptors } = await import('../src/adapter/blocks.ts');
	let root = document.createElement('div');
	root.innerHTML = '<table><tr><th>a</th><th>b</th><th>c</th></tr><tr><td>1</td><td>2</td><td>3</td></tr></table>';
	let [d] = htmlToDescriptors(root);
	let label = placeholderLabel(d);
	assert.match(label, /table/i);
	assert.match(label, /2/);
	assert.match(label, /3/);
});

test('placeholder label falls back to the tag name', async () => {
	const { placeholderLabel, htmlToDescriptors } = await import('../src/adapter/blocks.ts');
	let root = document.createElement('div');
	root.innerHTML = '<figure><figcaption>x</figcaption></figure>';
	let [d] = htmlToDescriptors(root);
	assert.ok(placeholderLabel(d).length > 0);
});

test('a labelled placeholder still exports the original html', async () => {
	const { descriptorToHtml, htmlToDescriptors } = await import('../src/adapter/blocks.ts');
	let raw = '<table><tr><td>keep me</td></tr></table>';
	let root = document.createElement('div');
	root.innerHTML = raw;
	let [d] = htmlToDescriptors(root);
	assert.equal(descriptorToHtml(d), raw);
});

// --- Image records: the side-channel that survives becoming a native block ---
// A native affine:image block's model carries sourceId and size, not
// data-attachment-key. Export has to reproduce the original tag byte for byte,
// so the tag's attributes are recorded against the block id and read back.

test('imageRecordFrom captures attrs and wrapper', async () => {
	const { imageRecordFrom, htmlToDescriptors } = await import('../src/adapter/blocks.ts');
	let root = document.createElement('div');
	root.innerHTML = '<p><img data-attachment-key="ABCD1234" width="600"/></p>';
	let [d] = htmlToDescriptors(root);
	let rec = imageRecordFrom(d);
	assert.equal(rec.wrap, 'p');
	assert.deepEqual(rec.attrs, [['data-attachment-key', 'ABCD1234'], ['width', '600']]);
});

test('a record round-trips back to the original tag', async () => {
	const { imageRecordFrom, htmlToDescriptors, descriptorFromImageRecord, descriptorToHtml }
		= await import('../src/adapter/blocks.ts');
	let raw = '<p><img data-attachment-key="ABCD1234" width="600" data-annotation="%7B%22a%22%3A1%7D"/></p>';
	let root = document.createElement('div');
	root.innerHTML = raw;
	let [d] = htmlToDescriptors(root);
	let rec = imageRecordFrom(d);
	// The trip the export path actually takes: record -> descriptor -> html
	assert.equal(descriptorToHtml(descriptorFromImageRecord(rec)), raw);
});

test('a bare img keeps its lack of wrapper', async () => {
	const { imageRecordFrom, htmlToDescriptors, descriptorFromImageRecord, descriptorToHtml }
		= await import('../src/adapter/blocks.ts');
	let root = document.createElement('div');
	root.innerHTML = '<img src="x.png"/>';
	let [d] = htmlToDescriptors(root);
	let rec = imageRecordFrom(d);
	assert.equal(rec.wrap, null);
	assert.equal(descriptorToHtml(descriptorFromImageRecord(rec)), '<img src="x.png"/>');
});

test('records serialize through the ydoc meta as JSON', async () => {
	const { imageRecordFrom, htmlToDescriptors, parseImageRecords, serializeImageRecords }
		= await import('../src/adapter/blocks.ts');
	let root = document.createElement('div');
	root.innerHTML = '<p><img data-attachment-key="K1"/></p>';
	let [d] = htmlToDescriptors(root);
	let json = serializeImageRecords({ 'block-1': imageRecordFrom(d) });
	let back = parseImageRecords(json);
	assert.deepEqual(back['block-1'].attrs, [['data-attachment-key', 'K1']]);
});

test('unreadable records degrade to empty rather than throwing', async () => {
	const { parseImageRecords } = await import('../src/adapter/blocks.ts');
	assert.deepEqual(parseImageRecords('not json'), {});
	assert.deepEqual(parseImageRecords(null), {});
	assert.deepEqual(parseImageRecords('[1,2]'), {});
});

test('a quote in an attribute survives the record round trip', async () => {
	const { imageRecordFrom, htmlToDescriptors, descriptorFromImageRecord, descriptorToHtml }
		= await import('../src/adapter/blocks.ts');
	let root = document.createElement('div');
	root.innerHTML = '<img alt="a &quot;quoted&quot; caption"/>';
	let [d] = htmlToDescriptors(root);
	let html = descriptorToHtml(descriptorFromImageRecord(imageRecordFrom(d)));
	assert.match(html, /alt="a &quot;quoted&quot; caption"/);
});

// --- What a recorded image should be fetched by --------------------------
// Zotero embeds images as data-attachment-key; AI main figures arrive as a
// relative figures/KEY-fN.png src. Anything already carrying its own bytes
// (a data: URL) needs no fetch at all.

test('an attachment key becomes an attachment request', async () => {
	const { imageRequestFrom } = await import('../src/adapter/blocks.ts');
	let req = imageRequestFrom({ attrs: [['data-attachment-key', 'ABCD1234'], ['width', '600']], wrap: 'p' });
	assert.deepEqual(req, { attachmentKey: 'ABCD1234' });
});

test('a figure src becomes a figure request', async () => {
	const { imageRequestFrom } = await import('../src/adapter/blocks.ts');
	let req = imageRequestFrom({ attrs: [['src', 'figures/XH5KUQQS-f2.png']], wrap: null });
	assert.deepEqual(req, { figure: { itemKey: 'XH5KUQQS', figureId: 'f2' } });
});

test('a data URL needs no request', async () => {
	const { imageRequestFrom } = await import('../src/adapter/blocks.ts');
	assert.equal(imageRequestFrom({ attrs: [['src', 'data:image/png;base64,AAA']], wrap: null }), null);
});

test('an external URL is not fetched through the host', async () => {
	// The host has no business reaching the network on the note's behalf
	const { imageRequestFrom } = await import('../src/adapter/blocks.ts');
	assert.equal(imageRequestFrom({ attrs: [['src', 'https://example.com/x.png']], wrap: null }), null);
});

test('an attachment key wins over a src', async () => {
	const { imageRequestFrom } = await import('../src/adapter/blocks.ts');
	let req = imageRequestFrom({
		attrs: [['src', 'figures/AAAA1111-f0.png'], ['data-attachment-key', 'BBBB2222']],
		wrap: null
	});
	assert.deepEqual(req, { attachmentKey: 'BBBB2222' });
});

test('a record with nothing addressable yields no request', async () => {
	const { imageRequestFrom } = await import('../src/adapter/blocks.ts');
	assert.equal(imageRequestFrom({ attrs: [['alt', 'x']], wrap: null }), null);
	assert.equal(imageRequestFrom(null), null);
});

test('inline data is read straight off the record', async () => {
	const { inlineDataFrom } = await import('../src/adapter/blocks.ts');
	let d = inlineDataFrom({ attrs: [['src', 'data:image/png;base64,iVBORw0KGgo=']], wrap: null });
	assert.equal(d.mimeType, 'image/png');
	assert.equal(d.base64, 'iVBORw0KGgo=');
	assert.equal(inlineDataFrom({ attrs: [['src', 'figures/A-f0.png']], wrap: null }), null);
});

// Zotero's translators write text straight under the note, no <p>. It used to
// be dropped: an arXiv "Other" note opened as just its heading
test('loose text under the note becomes a paragraph', () => {
	assert.equal(
		roundtrip('<h2>Other</h2>\n51 pages, 17 figures, 9 tables'),
		'<h2>Other</h2><p>51 pages, 17 figures, 9 tables</p>'
	);
});

test('loose inline markup keeps its formatting, and line breaks split nothing', () => {
	assert.equal(
		roundtrip('Published in <b>ICML 2024</b> Position paper track<br><p>next</p>'),
		'<p>Published in <strong>ICML 2024</strong> Position paper track</p><p>next</p>'
	);
});

test('whitespace between blocks is not a paragraph', () => {
	assert.equal(roundtrip('<p>a</p>\n  \n<p>b</p>'), '<p>a</p><p>b</p>');
});

// --- Nested structure: an indented bullet, a list item holding paragraphs, a
// quote of several paragraphs. Each used to flatten its text into one run --
// "A<ul><li>B</li></ul>" opened as "AB" -- and the engine's indented blocks
// (Tab) never reached the HTML at all, so an outline lost its sub-points.

test('a nested list keeps its sub-items, nested', async () => {
	const { parseNoteHtml, assembleNoteHtml } = await import('../src/adapter/assemble.ts');
	let html = '<ul><li>A<ul><li>B</li><li>C</li></ul></li><li>D</li></ul>';
	let { descriptors, meta } = parseNoteHtml(html, document);
	assert.equal(descriptors.length, 2);
	assert.equal(descriptors[0].children.length, 2);
	assert.equal(assembleNoteHtml(descriptors, meta), html);
});

test('a numbered list nested in a bulleted one keeps its own kind', async () => {
	const { parseNoteHtml, assembleNoteHtml } = await import('../src/adapter/assemble.ts');
	let html = '<ul><li>A<ol><li>1</li><li>2</li></ol></li></ul>';
	let { descriptors, meta } = parseNoteHtml(html, document);
	assert.equal(assembleNoteHtml(descriptors, meta), html);
});

test('paragraphs inside a list item do not run together', async () => {
	const { parseNoteHtml, assembleNoteHtml } = await import('../src/adapter/assemble.ts');
	let { descriptors, meta } = parseNoteHtml(
		'<ul>\n<li>\n<p>First</p>\n</li>\n<li>\n<p>Second</p>\n<p>more</p>\n</li>\n</ul>', document);
	assert.equal(
		assembleNoteHtml(descriptors, meta),
		'<ul><li>First</li><li>Second<p>more</p></li></ul>'
	);
});

test('a quote of several paragraphs stays several paragraphs', async () => {
	const { parseNoteHtml, assembleNoteHtml } = await import('../src/adapter/assemble.ts');
	let { descriptors, meta } = parseNoteHtml('<blockquote><p>one</p><p>two</p></blockquote>', document);
	assert.equal(assembleNoteHtml(descriptors, meta), '<blockquote>one</blockquote><blockquote>two</blockquote>');
});

test('an indented paragraph is exported after its parent, not dropped', async () => {
	const { assembleNoteHtml } = await import('../src/adapter/assemble.ts');
	let child = { flavour: 'affine:paragraph', props: { type: 'text', delta: [{ insert: 'child' }] }, children: [] };
	let parent = { flavour: 'affine:paragraph', props: { type: 'text', delta: [{ insert: 'parent' }] }, children: [child] };
	assert.equal(assembleNoteHtml([parent], {}), '<p>parent</p><p>child</p>');
});

test('a table made in the editor exports as a table, in row and column order', async () => {
	const { tableHtml } = await import('../src/adapter/blocks.ts');
	let html = tableHtml({
		rows: { r2: { rowId: 'r2', order: 'b' }, r1: { rowId: 'r1', order: 'a' } },
		columns: { c2: { columnId: 'c2', order: 'b' }, c1: { columnId: 'c1', order: 'a' } },
		cells: {
			'r1:c1': [{ insert: 'Model' }], 'r1:c2': [{ insert: 'F1' }],
			'r2:c1': [{ insert: 'BERT' }], 'r2:c2': [{ insert: '0.91', attributes: { bold: true } }],
		},
	});
	assert.equal(html,
		'<table><tbody><tr><td>Model</td><td>F1</td></tr>'
		+ '<tr><td>BERT</td><td><strong>0.91</strong></td></tr></tbody></table>');
});

// --- Image captions. The engine's image block has a caption the user types
// under it -- often "Fig. 3: ablation on ..." -- and note HTML had nowhere to
// put it, so it was gone on the next open. A captioned image is written as a
// <figure> with a <figcaption>; one without a caption keeps its old tag.

test('a captioned figure round-trips', () => {
	let html = '<figure><img data-attachment-key="ABCD1234" width="600"/><figcaption>Fig. 3: ablation &amp; error bars</figcaption></figure>';
	assert.equal(roundtrip(html), html);
});

test('the caption rides on the image record', async () => {
	const { imageRecordFrom, descriptorFromImageRecord } = await import('../src/adapter/blocks.ts');
	let root = document.createElement('div');
	root.innerHTML = '<figure><img data-attachment-key="K1"/><figcaption> Fig. 1 </figcaption></figure>';
	let record = imageRecordFrom(htmlToDescriptors(root)[0]);
	assert.equal(record.caption, 'Fig. 1');
	assert.equal(descriptorToHtml(descriptorFromImageRecord({ ...record, caption: 'Fig. 2' })),
		'<figure><img data-attachment-key="K1"/><figcaption>Fig. 2</figcaption></figure>');
});

test('an image without a caption keeps its old tag', async () => {
	const { descriptorFromImageRecord } = await import('../src/adapter/blocks.ts');
	assert.equal(descriptorToHtml(descriptorFromImageRecord({ attrs: [['data-attachment-key', 'K1']], wrap: 'p', caption: '' })),
		'<p><img data-attachment-key="K1"/></p>');
	assert.equal(roundtrip('<p><img data-attachment-key="K1"/></p>'), '<p><img data-attachment-key="K1"/></p>');
});

test('a figure that is not one image stays raw', () => {
	let html = '<figure><img src="a.png"><img src="b.png"><figcaption>two</figcaption></figure>';
	assert.equal(roundtrip(html), html);
});
