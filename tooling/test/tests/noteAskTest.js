"use strict";
// Asking the library from inside a note.
//
// The integration this covers is deliberately thin: it adds no AI of its own,
// it reaches Ahafrog.AI.Ask -- the same run the Ask pane uses -- from the surface
// where the writing happens. So what is worth testing is not the answer but the
// wiring: which items get searched, and that the path does not repeat the
// mistakes the rest of this app already made once.

describe("asking the library from a note", function () {
	var win;

	before(async function () {
		win = await loadZoteroPane();
	});

	after(function () {
		win.close();
	});

	afterEach(async function () {
		await Zotero.SyncedSettings.set(
			Zotero.Libraries.userLibraryID, 'ahafrogProjects', {}
		);
		Zotero.Prefs.clear('ahafrog.workspaceRoot');
		Ahafrog.Projects.setCurrent(null);
	});


	it("searches the items in the given collection", async function () {
		let collection = await createDataObject('collection', { name: 'Scoped' });
		let a = await createDataObject('item', { collections: [collection.id] });
		let b = await createDataObject('item', { collections: [collection.id] });
		let outside = await createDataObject('item');

		let ids = await Ahafrog.AI.Ask.scopeItemIDs(collection);

		assert.sameMembers(ids, [a.id, b.id]);
		assert.notInclude(ids, outside.id, 'the scope is the project, not the library');

		await a.eraseTx();
		await b.eraseTx();
		await outside.eraseTx();
		await collection.eraseTx();
	});

	it("does not read the scope through item objects", async function () {
		// collection.getChildItems() reaches for every item object and throws
		// when they are not loaded -- the exact trap that left the home screen
		// blank at launch. Reproduce that state and require this path to survive
		// it, because a note can be opened before anything has loaded the items.
		let collection = await createDataObject('collection', { name: 'Unloaded' });
		let item = await createDataObject('item', { collections: [collection.id] });
		delete Zotero.Items._objectCache[item.id];
		try {
			let ids = await Ahafrog.AI.Ask.scopeItemIDs(collection);
			assert.deepEqual(ids, [item.id]);
		}
		finally {
			Zotero.Items.registerObject(item);
			await item.eraseTx();
			await collection.eraseTx();
		}
	});

	it("leaves trashed papers out of the answer", async function () {
		// An answer cited from a paper the user deleted is worse than a shorter
		// answer
		let collection = await createDataObject('collection', { name: 'Has Trash' });
		let kept = await createDataObject('item', { collections: [collection.id] });
		let trashed = await createDataObject('item', { collections: [collection.id] });
		trashed.deleted = true;
		await trashed.saveTx();

		let ids = await Ahafrog.AI.Ask.scopeItemIDs(collection);
		assert.deepEqual(ids, [kept.id]);

		await kept.eraseTx();
		await trashed.eraseTx();
		await collection.eraseTx();
	});

	it("reports an empty scope rather than searching the whole library", async function () {
		// With no project and no selection there is nothing to ground an answer
		// in, and answering from everything would be a different feature
		assert.deepEqual(await Ahafrog.AI.Ask.scopeItemIDs(null), []);
	});

	describe("the question", function () {
		// 问问文库 used to ask through Services.prompt: a separate native modal
		// window, opened while the note's message handler waited on it. Its
		// field showed a caret and took no typing. The question is now the
		// app's own <dialog> in the window, which the keyboard and the IME
		// reach like any other field.
		async function questionDialog() {
			let dialog = null;
			for (let i = 0; i < 50 && !dialog; i++) {
				await Zotero.Promise.delay(50);
				dialog = win.document.querySelector('dialog.af-dialog');
			}
			return dialog;
		}

		it("is typed into the app's dialog, IME included, and comes back as a cited answer", async function () {
			let collection = await createDataObject('collection', { name: 'Ask Scope' });
			let item = await createDataObject('item', { title: 'Connectome Dynamics', collections: [collection.id] });
			item.setCreators([{ firstName: 'Manuel', lastName: 'Beiran', creatorType: 'author' }]);
			item.setField('date', '2024');
			await item.saveTx();
			let index = new Map([[`item:${item.key}`, { type: 'item', key: item.key, itemID: item.id, page: null }]]);
			let run = sinon.stub(Ahafrog.AI.Ask, 'run').resolves({
				answer: `A connectome is not enough to constrain the dynamics [item:${item.key}].`,
				index,
			});
			try {
				let pending = Ahafrog.AI.Ask.runForSurface({ window: win, libraryID: item.libraryID, collection });
				let dialog = await questionDialog();
				assert.ok(dialog, 'the question is asked in the window, not a native prompt');
				let input = dialog.querySelector('.af-dialog-input');
				assert.equal(win.document.activeElement, input, 'the field has the keyboard');

				// Trusted keystrokes and an IME composition, through the same
				// path the platform's own input takes
				let tip = Cc['@mozilla.org/text-input-processor;1']
					.createInstance(Ci.nsITextInputProcessor);
				assert.isTrue(tip.beginInputTransactionForTests(win));
				for (let key of 'why ') {
					let event = new win.KeyboardEvent('', { key });
					tip.keydown(event);
					tip.keyup(event);
				}
				tip.setPendingCompositionString('wen');
				tip.appendClauseToPendingComposition(3, tip.ATTR_RAW_CLAUSE);
				tip.flushPendingComposition();
				tip.commitCompositionWith('问');
				assert.equal(input.value, 'why 问');

				// 确定: the question goes to the project's papers, and the
				// answer cites the paper it came from
				dialog.querySelector('.af-dialog-accept').click();
				let result = await pending;
				assert.isTrue(run.calledOnce);
				assert.sameMembers(run.firstCall.args[0], [item.id], 'asked of the project');
				assert.equal(run.firstCall.args[1], 'why 问');
				assert.equal(result.question, 'why 问');
				assert.include(result.html, 'class="ai-citation"');
				assert.include(result.html, `href="zotero://select/library/items/${item.key}"`,
					'the citation opens its paper');
				assert.include(result.html, 'Beiran 2024');
				assert.isNull(win.document.querySelector('dialog.af-dialog'), 'and the dialog is gone');
			}
			finally {
				run.restore();
				await item.eraseTx();
				await collection.eraseTx();
			}
		});

		it("asks nothing when cancelled", async function () {
			let run = sinon.stub(Ahafrog.AI.Ask, 'run');
			try {
				let pending = Ahafrog.AI.Ask.runForSurface({ window: win, libraryID: Zotero.Libraries.userLibraryID });
				let dialog = await questionDialog();
				dialog.querySelector('.af-dialog-cancel').click();
				assert.isNull(await pending);
				assert.isFalse(run.called);
			}
			finally {
				run.restore();
			}
		});
	});

	describe("the wiring", function () {
		var read = async function (relPath) {
			let root = Services.dirsvc.get('CurWorkD', Ci.nsIFile).path;
			return Zotero.File.getContentsAsync(
				PathUtils.join(root, ...relPath.split('/')));
		};

		it("is reachable from the note editor's slash menu", async function () {
			// The command lives in the engine bundle; if the host build stops
			// including it the feature is gone with nothing to notice it
			let bundle = await read('dist/build/resource/ahafrog-note/app.bundle.js');
			assert.include(bundle, 'Ask your library');
			assert.include(bundle, 'ahafrognote:request-ask');
		});

		it("is one ask, not one per surface", async function () {
			// The point of the shared entry point: prompting, scoping, running
			// and citation rendering live in one place, so the note editor and
			// the canvas cannot drift into disagreeing about what "my project"
			// means or rendering citations differently.
			let ask = await read('features/understand/ask.js');
			// Either spelling of the global: Ahafrog is Zotero, and the files
			// recovered from a build on 2026-11-19 carry the built spelling
			// until they are rewritten
			assert.match(ask, /\b(?:Ahafrog|Zotero)\.Projects\?\.contextFor\(win\)/);
			assert.match(ask, /\b(?:Ahafrog|Zotero)\.AI\.Markdown\.toNoteHTML/);

			for (let surface of [
				'platform/chrome/content/zotero/xpcom/editorInstance.js',
				'platform/chrome/content/zotero/xpcom/canvasInstance.js'
			]) {
				let source = await read(surface);
				assert.include(source, 'Ahafrog.AI.Ask.runForSurface',
					surface + ' must call the shared ask');
				assert.notInclude(source, 'Ahafrog.AI.Ask.run(',
					surface + ' must not run its own ask');
			}
		});

		it("is reachable from the canvas too", async function () {
			let bundle = await read('dist/build/resource/canvas/app.bundle.js');
			assert.include(bundle, 'Ask your library');
			assert.include(bundle, 'canvas:request-ask');
		});
	});
});
