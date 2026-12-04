"use strict";

describe("Ahafrog.Coding tab", function () {
	var win;

	before(async function () {
		win = await loadZoteroPane();
	});

	after(function () {
		win.close();
	});

	it("should start with context pane collapsed and reopen via strip", async function () {
		let collection = await createDataObject('collection', { name: 'Collapse Coll' });
		let tmp = await getTempDirectory();
		let origStart = Ahafrog.AI.Coding.Server.start;
		let origRelease = Ahafrog.AI.Coding.Server.release;
		Ahafrog.AI.Coding.Server.start = async ({ workspacePath }) => ({
			url: 'http://127.0.0.1:9/?folder=x',
			port: 9,
			workspacePath,
		});
		Ahafrog.AI.Coding.Server.release = async () => {};
		try {
			let inst = await Ahafrog.Coding.open({
				collection,
				workspacePath: tmp,
				window: win,
			});
			assert.isTrue(inst._pane.hidden, 'pane starts collapsed');
			assert.isFalse(inst._strip.hidden, 'strip visible when collapsed');
			assert.ok(
				inst._pane.querySelector('.coding-ai-status'),
				'AI status line exists'
			);
			inst._strip.querySelector('button').click();
			assert.isFalse(inst._pane.hidden, 'pane expands');
			assert.isTrue(inst._strip.hidden, 'strip hides when expanded');
			inst.close();
		}
		finally {
			Ahafrog.AI.Coding.Server.start = origStart;
			Ahafrog.AI.Coding.Server.release = origRelease;
		}
	});

	it("should reuse one tab per collectionKey", async function () {
		let collection = await createDataObject('collection', { name: 'Tab Coll' });
		let tmp = await getTempDirectory();
		let starts = 0;
		let origStart = Ahafrog.AI.Coding.Server.start;
		let origRelease = Ahafrog.AI.Coding.Server.release;
		Ahafrog.AI.Coding.Server.start = async ({ workspacePath }) => {
			starts++;
			return {
				url: 'http://127.0.0.1:9/?folder=' + encodeURIComponent(workspacePath),
				port: 9,
				workspacePath,
			};
		};
		Ahafrog.AI.Coding.Server.release = async () => {};
		try {
			let a = await Ahafrog.Coding.open({
				collection,
				workspacePath: tmp,
				window: win,
			});
			let b = await Ahafrog.Coding.open({
				collection,
				workspacePath: tmp,
				window: win,
			});
			assert.equal(a.tabID, b.tabID);
			assert.equal(starts, 1);
			assert.ok(a._pane);
			assert.equal(a._pane.localName, 'coding-context-pane');
			let tabID = a.tabID;
			a.close();
			await waitForCallback(() => !win.document.getElementById(tabID), 50, 5);
		}
		finally {
			Ahafrog.AI.Coding.Server.start = origStart;
			Ahafrog.AI.Coding.Server.release = origRelease;
		}
	});
});
