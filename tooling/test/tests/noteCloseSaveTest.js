"use strict";

// Typing in a note and closing its tab straight away -- inside the host's
// save debounce -- must not lose the last words.
describe("ahafrog-note: closing right after typing", function () {
	this.timeout(90000);

	it("keeps what was typed just before the tab closed", async function () {
		let win = await loadZoteroPane();
		let note = new Zotero.Item('note');
		note.setNote('<div data-schema-version="9"><p>Start</p></div>');
		await note.saveTx();
		await Zotero.Notes.open(note.id);
		let tab;
		let host;
		for (let i = 0; i < 300 && !host?.store?.root; i++) {
			await Zotero.Promise.delay(100);
			tab = win.Zotero_Tabs._tabs.find(t => t.data?.itemID == note.id);
			let iframe = tab && win.document.getElementById(tab.id)?.querySelector('iframe');
			host = iframe?.contentWindow?.wrappedJSObject?.__ahafrogNoteHost;
		}
		assert.ok(host?.store?.root, 'the block editor mounted');
		await Zotero.Promise.delay(1000);

		// An edit, as typing makes one, then the tab closed at once
		let t0 = Date.now();
		host.insertFragment('<p>Last words before closing</p>');
		win.Zotero_Tabs.close(tab.id);
		let saved = '';
		for (let i = 0; i < 60 && !saved.includes('Last words'); i++) {
			await Zotero.Promise.delay(100);
			saved = Zotero.Items.get(note.id).getNote();
		}
		dump(`noteCloseSave: saved after ${Date.now() - t0} ms\n`);
		assert.include(saved, 'Last words before closing');
		await note.eraseTx();
		win.close();
	});
});
