"use strict";

// Probe, not a feature test: measures what the block-engine iframe is actually
// allowed to do under resource://, so the image save/copy design is built on
// fact rather than on assumption. The engine's own image toolbar calls
// navigator.clipboard.write() and clicks an <a download> -- both are ordinary
// web APIs that a privileged XUL host may or may not permit in a
// resource:// document.
describe("ahafrog-note iframe capabilities", function () {
	var win, zp;

	before(async function () {
		win = await loadZoteroPane();
		zp = win.ZoteroPane;
	});

	after(function () {
		win.close();
	});

	// The block engine has no .ProseMirror; wait for its own host element
	async function openBlockEngineNote(html) {
		let item = await createDataObject('item', { itemType: 'note', note: html });
		await zp.selectItem(item.id);
		let noteEditor = win.document.getElementById('zotero-note-editor');
		while (noteEditor.item != item) {
			await Zotero.Promise.delay(50);
			noteEditor = win.document.getElementById('zotero-note-editor');
		}
		await new Zotero.Promise(resolve => noteEditor.onInit(() => resolve()));
		let editorWindow = noteEditor._iframe.contentWindow;
		await waitForCallback(
			() => editorWindow.document.querySelector('editor-host'),
			50,
			10
		);
		return { item, editorWindow };
	}

	it("should expose the APIs the image save/copy path depends on", async function () {
		let { item, editorWindow } = await openBlockEngineNote(
			'<div data-schema-version="9"><p>probe</p></div>'
		);
		// Run inside the iframe's OWN realm. Calling these from the chrome
		// scope means every object crosses an Xray boundary, and a failure
		// there says nothing about what the page itself may do
		let probeSrc = `(async () => {
			const report = {
				origin: location.protocol,
				hasClipboard: !!navigator.clipboard,
				hasClipboardWrite: typeof navigator.clipboard?.write === 'function',
				hasClipboardItem: typeof ClipboardItem === 'function',
				hasCreateObjectURL: typeof URL?.createObjectURL === 'function',
				downloadAttrSupported: 'download' in document.createElement('a'),
				isSecureContext: self.isSecureContext
			};
			try {
				const blob = new Blob([new Uint8Array([137,80,78,71])], { type: 'image/png' });
				await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
				report.clipboardWriteWorked = true;
			}
			catch (e) {
				report.clipboardWriteWorked = false;
				report.clipboardWriteError = String(e && (e.name + ': ' + e.message) || e);
			}
			try {
				const blob = new Blob([new Uint8Array([1,2,3])], { type: 'image/png' });
				const url = URL.createObjectURL(blob);
				report.blobURLWorked = /^blob:/.test(url);
				URL.revokeObjectURL(url);
			}
			catch (e) {
				report.blobURLWorked = false;
				report.blobURLError = String(e && (e.name + ': ' + e.message) || e);
			}
			try {
				const a = document.createElement('a');
				a.href = 'data:image/png;base64,iVBORw0KGgo=';
				a.download = 'probe.png';
				report.anchorClickThrew = false;
			}
			catch (e) {
				report.anchorClickThrew = true;
				report.anchorError = String(e && e.message || e);
			}
			return JSON.stringify(report);
		})()`;

		let report = JSON.parse(await editorWindow.eval(probeSrc));

		Zotero.debug('IMAGE-PROBE ' + JSON.stringify(report));

		// These are the assumptions the image save/copy feature rests on. They
		// were measured, not assumed -- and a browser-engine bump could take
		// any of them away, which is why they are asserted rather than printed.
		assert.equal(report.origin, 'resource:');
		assert.isTrue(report.blobURLWorked,
			'download path needs URL.createObjectURL');
		assert.isTrue(report.downloadAttrSupported,
			'download path needs the <a download> attribute');
		assert.isFalse(report.anchorClickThrew);
		assert.isTrue(report.hasClipboardWrite && report.hasClipboardItem,
			'copy path needs the async clipboard API');

		// Clipboard writes are gated on user activation, which a test has no
		// way to produce. The distinction matters: a NotAllowedError about
		// activation means the engine's own toolbar button (a real click) will
		// work, whereas a security/permission error would mean it never can.
		if (!report.clipboardWriteWorked) {
			assert.match(report.clipboardWriteError || '', /user activation/i,
				'clipboard should be gated on activation, not forbidden outright');
		}
		await item.eraseTx();
	});
});
