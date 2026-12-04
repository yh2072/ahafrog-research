"use strict";
describe("Draw colour picker", function () {
	this.timeout(120000);
	it("should draw its colour map, not a flat block", async function () {
		Zotero.Prefs.set('browser.theme.toolbar-theme', 1, true);
		let win = await loadZoteroPane();
		win.resizeTo(1440, 900);
		await Ahafrog.Projects.setRoot(await getTempDirectory());
		let c = await createDataObject('collection', { name: 'Pick' });
		let inst = await Ahafrog.Draw.create(c, 'Pick', win);
		await Zotero.Promise.delay(5000);
		let doc = inst._iframe.contentDocument;
		let picker = doc.querySelector('se-colorpicker#fill_color') || doc.querySelector('se-colorpicker');
		let block = picker.shadowRoot.querySelector('#picker') || picker.shadowRoot.querySelector('div');
		block.click();
		await Zotero.Promise.delay(1500);
		let maps = [];
		let walk = (root) => { for (let el of root.querySelectorAll('*')) { let bg = inst._iframe.contentWindow.getComputedStyle(el).backgroundImage; if (bg && bg.includes('Maps.png')) maps.push(bg); if (el.shadowRoot) walk(el.shadowRoot); } };
		walk(doc);
		// The map images resolved against upstream's page and never loaded,
		// leaving a solid red square
		assert.isAbove(maps.length, 0);
		assert.include(maps[0], '/draw/editor/components/jgraduate/images/Maps.png');
		win.Zotero_Tabs.close(inst.tabID);
		await c.eraseTx();
		Zotero.Prefs.clear('browser.theme.toolbar-theme', true);
		win.close();
	});
});
