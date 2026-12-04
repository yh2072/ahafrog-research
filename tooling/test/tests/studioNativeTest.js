"use strict";

// Design runs in AhaFrog's own workspace, not in a vendored web app behind a
// local daemon. These are the facts that cutover rests on.
describe("Design, natively", function () {
	var win;

	before(async function () {
		win = await loadZoteroPane();
	});

	after(function () {
		win.close();
	});

	afterEach(function () {
		for (let tab of [...win.Zotero_Tabs._tabs]) {
			if (tab.type === 'studio') {
				win.Zotero_Tabs.close(tab.id);
			}
		}
		sinon.restore();
	});

	it("should open a project's design in this window, with no second process", async function () {
		let spawned = Ahafrog.Studio.Daemon
			? sinon.spy(Ahafrog.Studio.Daemon, 'acquire')
			: null;
		let collection = await createDataObject('collection', { name: 'Design Project' });
		try {
			let tabID = await Ahafrog.Studio.openDesign({ collection, window: win });
			assert.ok(tabID, 'a tab opened');

			let tab = win.Zotero_Tabs._tabs.find(t => t.id === tabID);
			assert.equal(tab.type, 'studio');

			let workspace = win.document.querySelector(`#${CSS.escape(tabID)} studio-workspace`);
			assert.ok(workspace, 'the workspace is an element in this window');
			assert.equal(workspace.collection?.id, collection.id,
				'and it knows which project it is for');

			// The whole point: no daemon, no port, no second data directory
			assert.isFalse(!!spawned?.called, 'nothing spawned a design daemon');
		}
		finally {
			await collection.eraseTx();
		}
	});

	it("should focus the design it already opened rather than a second one", async function () {
		let collection = await createDataObject('collection', { name: 'Twice' });
		try {
			let first = await Ahafrog.Studio.openDesign({ collection, window: win });
			let second = await Ahafrog.Studio.openDesign({ collection, window: win });
			assert.equal(second, first, 'the same tab');
			assert.lengthOf(
				win.Zotero_Tabs._tabs.filter(t => t.type === 'studio'), 1);
		}
		finally {
			await collection.eraseTx();
		}
	});

	it("should ground a deck in the papers that were chosen", async function () {
		let collection = await createDataObject('collection', { name: 'Deck' });
		let paper = await createDataObject('item', { collections: [collection.id] });
		try {
			let tabID = await Ahafrog.Studio.openDesign({
				collection, items: [paper], mode: 'deck', window: win
			});
			let workspace = win.document.querySelector(`#${CSS.escape(tabID)} studio-workspace`);
			assert.ok(workspace);
			assert.deepEqual(workspace.subjectItems.map(i => i.id), [paper.id],
				'a chosen subset is neither "this paper" nor "the whole project"');
		}
		finally {
			await paper.eraseTx();
			await collection.eraseTx();
		}
	});
});
