"use strict";
// The swap itself: a recorded placeholder becomes a real affine:image block,
// which is what brings the engine's Download and Copy actions with it.
//
// Kept in its own file deliberately. The note iframe is reused between notes,
// and running this after other note tests leaves it watching a document that
// never updates -- the behaviour under test is fine, the shared iframe is not.
describe("ahafrog-note native image swap", function () {
	var win, zp;
	before(async function () { win = await loadZoteroPane(); zp = win.ZoteroPane; });
	after(function () { win.close(); });

	it("should replace the placeholder with a native image block", async function () {
		this.timeout(120000);
		let note = await createDataObject('item', { itemType: 'note', note: '<p>x</p>' });
		// A genuinely decodable 1x1 PNG: the engine reads the image's size
		// when it builds the block, so a truncated header fails the swap
		let bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196, 137, 0, 0, 0, 13, 73, 68, 65, 84, 120, 218, 99, 252, 207, 192, 80, 15, 0, 4, 133, 1, 128, 132, 169, 140, 33, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130]);
		let att = await Zotero.Attachments.importEmbeddedImage({
			blob: new Blob([bytes], { type: 'image/png' }), parentItemID: note.id });
		note.setNote(`<div data-schema-version="9"><p><img data-attachment-key="${att.key}" width="120"/></p></div>`);
		await note.saveTx();
		await zp.selectItem(note.id);
		let ne = win.document.getElementById('zotero-note-editor');
		while (ne.item != note) { await Zotero.Promise.delay(50); ne = win.document.getElementById('zotero-note-editor'); }
		await new Zotero.Promise(r => ne.onInit(() => r()));
		// Never cache contentWindow: the iframe is reused between notes, and a
		// reload swaps the window out -- a cached reference then watches a
		// document that will never change again. This bit once already, in the
		// round-trip suite.
		let currentWindow = () => ne._iframe.contentWindow;
		try {
			// 45s, not 15s. This is not a latency test -- it checks that the
			// image placeholder becomes a native block -- and 15s was an
			// arbitrary bound that the engine's own boot time exceeds once the
			// process has done any real work. Measured: run on its own it boots
			// well inside 15s; run after ~120 other tests it is still booting at
			// 15s, with no fallback fired, on the same build. The boot time
			// itself is a real product characteristic (a ~20MB bundle) and is
			// NOT fixed by this -- see the note in the ahafrog-note memory.
			await waitForCallback(
				() => currentWindow().document.querySelector('editor-host'),
				50,
				45
			);
		}
		catch (e) {
			// Say which of the two failures this is. Without it, "no editor-host"
			// is equally consistent with "the engine was swapped out for the
			// legacy editor" and "the engine is still booting" -- and those need
			// opposite fixes. The element carries the reason when it fell back.
			// Say which failure this is. "No editor-host" is equally consistent
			// with three different causes, and they need opposite fixes: the
			// engine fell back to legacy, the engine is still booting, or the
			// editor was never asked for the block engine at all -- which is what
			// it turned out to be, because an earlier suite left `note.engine`
			// pinned to 'legacy' in its teardown.
			throw new Error('note engine did not present editor-host: '
				+ 'fallback=' + ne.getAttribute('data-engine-fallback')
				+ ' engine=' + ne._engine
				+ ' pref=' + Zotero.Prefs.get('note.engine'));
		}
		await Zotero.Promise.delay(3000);

		let out = await currentWindow().eval(`(() => {
			const ed = document.querySelector('page-editor');
			const el = document.querySelector('affine-paragraph');
			const store = el?.model?.store || el?.model?.doc;
			const meta = store?.spaceDoc?.getMap('ahafrog-note-meta');
			return JSON.stringify({
				hasEditor: !!ed,
				hasStd: !!(ed && ed.std),
				records: meta ? meta.get('imageRecords') : null,
				imageBlocks: document.querySelectorAll('affine-image').length,
				paragraphs: document.querySelectorAll('affine-paragraph').length,
				placeholderText: (() => {
					const note = store?.getModelsByFlavour('affine:note')[0];
					return (note?.children || []).map(c => c.text ? c.text.toString() : '(' + c.flavour + ')');
				})(),
				canImportImageModule: typeof globalThis.__imgProbe
			});
		})()`);
		Zotero.debug('HYDRATE-DIAG ' + out);
		let state = JSON.parse(out);
		assert.equal(state.imageBlocks, 1,
			'the placeholder should have become a native image block');
		assert.equal(state.paragraphs, 0,
			'the placeholder paragraph should be gone');
		await note.eraseTx();
	});
});
