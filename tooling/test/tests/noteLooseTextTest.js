"use strict";

// Notes Zotero's translators write -- text straight under the note, no <p> --
// opened in the block editor as just their heading (34 of 800 notes in a real
// library). The text has to be there.
describe("ahafrog-note: notes with loose text", function () {
	this.timeout(90000);

	it("shows the text of an arXiv-style note", async function () {
		let win = await loadZoteroPane();
		let note = new Zotero.Item('note');
		note.setNote('<div class="zotero-note znv1"><h2>Other</h2>\n51 pages, 17 figures, 9 tables</div>');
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
		let text = win.document.getElementById(tab.id).querySelector('iframe').contentDocument.body.innerText;
		assert.include(text, '51 pages, 17 figures, 9 tables');
		win.Zotero_Tabs.close(tab.id);
		await note.eraseTx();
		win.close();
	});
});
