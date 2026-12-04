"use strict";

// Cross-document transformations: one run reads a whole collection and
// produces a single note, unlike an insight which reads one paper.
describe("Ahafrog.AI.Transformations cross-document", function () {
	var T = () => Ahafrog.AI.Transformations;
	var libraryID, collection, a, b;
	var chatStub;

	before(async function () {
		libraryID = Zotero.Libraries.userLibraryID;
		collection = await createDataObject('collection');
		a = await createDataObject('item', { title: 'First paper', collections: [collection.id] });
		a.setField('abstractNote', 'Alpha studies attention.');
		await a.saveTx();
		b = await createDataObject('item', { title: 'Second paper', collections: [collection.id] });
		b.setField('abstractNote', 'Beta studies memory.');
		await b.saveTx();
	});

	after(async function () {
		if (collection) await collection.eraseTx();
		if (a) await a.eraseTx();
		if (b) await b.eraseTx();
	});

	afterEach(function () {
		chatStub?.restore();
		chatStub = null;
	});

	function stubChat(answer) {
		chatStub = sinon.stub(Ahafrog.AI.Provider, 'chat').resolves(answer);
	}

	describe("scope", function () {
		it("should ship cross-document templates alongside the per-item ones", function () {
			let all = T().getAll(libraryID);
			assert.isTrue(all.some(t => t.scope === 'collection'),
				'there should be at least one cross-document template');
			assert.isTrue(all.some(t => t.scope !== 'collection'),
				'per-item templates must still be there');
		});

		it("should treat a template with no scope as per-item", function () {
			// Every stored template predates this field
			let all = T().getAll(libraryID);
			let legacy = all.find(t => t.name === 'summary');
			assert.notEqual(legacy.scope, 'collection');
		});
	});

	describe("runOverCollection", function () {
		it("should send every paper in scope to the model", async function () {
			stubChat('A synthesis.');
			await T().runOverCollection(collection.id, 'literature-review');

			let prompt = chatStub.firstCall.args[0].messages
				.map(m => (typeof m.content === 'string' ? m.content : '')).join('\n');
			assert.include(prompt, 'First paper');
			assert.include(prompt, 'Second paper',
				'a synthesis that silently drops papers is not a synthesis');
		});

		it("should read the rest of the project, not only the papers", async function () {
			// A report on the papers alone describes the field; the project's
			// notes, data and drafts are what the researcher is doing with it
			let root = await getTempDirectory();
			await Ahafrog.Projects.setRoot(root);
			let folder = await Ahafrog.Projects.ensure(collection);
			await IOUtils.writeUTF8(PathUtils.join(folder, 'data', 'scores.csv'), 'hub,score\nC,0.8\n');
			try {
				stubChat('A synthesis.');
				await T().runOverCollection(collection.id, 'literature-review');
				let prompt = chatStub.firstCall.args[0].messages
					.map(m => (typeof m.content === 'string' ? m.content : '')).join('\n');
				assert.include(prompt, 'hub,score');
				assert.include(prompt, 'First paper');
			}
			finally {
				await Zotero.SyncedSettings.set(libraryID, 'ahafrogProjects', {});
				Zotero.Prefs.clear('ahafrog.workspaceRoot');
			}
		});

		it("should save the result as one note in the collection", async function () {
			stubChat('# Findings\n\nBoth papers converge.');
			let note = await T().runOverCollection(collection.id, 'literature-review');

			assert.isTrue(note.isNote());
			assert.include(note.getNote(), 'converge');
			assert.include(note.getCollections(), collection.id,
				'the note belongs to the collection it summarises');
			await note.eraseTx();
		});

		it("should refuse a per-item template", async function () {
			// Running "summarise this paper" over a collection would quietly
			// summarise only whichever paper happened to come first
			let error;
			try {
				await T().runOverCollection(collection.id, 'summary');
			}
			catch (e) {
				error = e;
			}
			assert.ok(error);
			assert.match(error.message, /cross-document|collection/i);
		});

		it("should refuse an empty collection", async function () {
			let empty = await createDataObject('collection');
            let error;
			try {
				await T().runOverCollection(empty.id, 'literature-review');
			}
			catch (e) {
				error = e;
			}
			assert.ok(error, 'nothing to synthesise should say so');
			await empty.eraseTx();
		});
	});

	describe("context strategy", function () {
		it("should keep every paper present when full text will not fit", async function () {
			// The point of a synthesis is coverage. Retrieval would return the
			// best passages from a few papers and leave the rest out entirely,
			// so a tight budget drops to metadata + abstract for ALL papers
			// rather than full text for some
			stubChat('ok');
			await T().runOverCollection(collection.id, 'literature-review', { budget: 200 });

			let prompt = chatStub.firstCall.args[0].messages
				.map(m => (typeof m.content === 'string' ? m.content : '')).join('\n');
			assert.include(prompt, 'First paper');
			assert.include(prompt, 'Second paper');
		});
	});

	describe("coverage of a project too long to read whole", function () {
		var project, papers, attachments;

		// A paper with a findable opening, middle, conclusion and references,
		// about 21,000 characters long -- five of them overrun a 3,000-token
		// budget several times over
		function paperText(i) {
			let filler = `We describe the procedure in detail for study ${i}. `.repeat(100);
			return `INTRO-${i} We ask what drives semantic distance.\n\n${filler}`
				+ `\n\nMethods\n\nMETHOD-${i} ${filler}${filler}`
				+ `\n\n5. Conclusion\n\nCONCLUDE-${i} Distance predicts originality.\n\n${filler}`
				+ `\n\nReferences\n\nREFLIST-${i} Kenett, Y. (2019).`;
		}

		function prompt() {
			return chatStub.firstCall.args[0].messages
				.map(m => (typeof m.content === 'string' ? m.content : '')).join('\n');
		}

		before(async function () {
			project = await createDataObject('collection', { name: 'Semantic Space' });
			papers = [];
			attachments = [];
			for (let i = 0; i < 5; i++) {
				let paper = await createDataObject('item', { title: `Study ${i}`, collections: [project.id] });
				paper.setField('abstractNote', `Abstract of study ${i}.`);
				await paper.saveTx();
				let attachment = await importFileAttachment('test.pdf', { parentID: paper.id });
				let text = paperText(i);
				Object.defineProperty(attachment, 'attachmentText', {
					configurable: true,
					get: () => Promise.resolve(text)
				});
				papers.push(paper);
				attachments.push(attachment);
			}
		});

		after(async function () {
			for (let attachment of attachments) {
				delete attachment.attachmentText;
			}
			for (let paper of papers) {
				await paper.eraseTx();
			}
			await project.eraseTx();
		});

		beforeEach(function () {
			sinon.stub(Ahafrog.SDT, 'getPack').resolves({ ok: false, reason: 'test' });
		});

		afterEach(function () {
			Ahafrog.SDT.getPack.restore?.();
		});

		it("should read every paper's opening and conclusion rather than drop papers", async function () {
			stubChat('A review.');
			let note = await T().runOverCollection(project.id, 'literature-review', { budget: 3000 });
			let text = prompt();
			for (let i = 0; i < 5; i++) {
				assert.include(text, `Study ${i}`);
				assert.include(text, `INTRO-${i}`, 'the opening of every paper');
				assert.include(text, `CONCLUDE-${i}`, 'the conclusion of every paper');
				assert.notInclude(text, `REFLIST-${i}`, 'references are the first thing to go');
			}
			assert.include(text, 'opening and conclusion', 'the model is told what it is reading');

			let html = note.getNote();
			let depth = Zotero.ftl.formatValueSync('ai-synthesis-depth-excerpt', { count: 5 });
			assert.include(html, Zotero.Utilities.htmlSpecialChars(
				Zotero.ftl.formatValueSync('ai-synthesis-coverage-mixed', {
					used: 5,
					total: 5,
					depth,
					date: new Date().toLocaleDateString(Zotero.locale || undefined),
				})
			), 'the header says all five were read, and how deeply');
			await note.eraseTx();
		});

		it("should say which papers were read whole and which in part", async function () {
			// One short paper fits whole; the rest are cut. The header counts both
			let short = await createDataObject('item', { title: 'Short note paper', collections: [project.id] });
			let attachment = await importFileAttachment('test.pdf', { parentID: short.id });
			Object.defineProperty(attachment, 'attachmentText', {
				configurable: true,
				get: () => Promise.resolve('SHORT-WHOLE A two-line paper.')
			});
			let bare = await createDataObject('item', { title: 'No file at all', collections: [project.id] });
			try {
				stubChat('A review.');
				let note = await T().runOverCollection(project.id, 'literature-review', { budget: 3000 });
				assert.include(prompt(), 'SHORT-WHOLE');
				let html = note.getNote();
				for (let [depth, count] of [['full', 1], ['excerpt', 5], ['abstract', 1]]) {
					assert.include(html, Zotero.Utilities.htmlSpecialChars(
						Zotero.ftl.formatValueSync(`ai-synthesis-depth-${depth}`, { count })
					), depth);
				}
				assert.notInclude(html, Zotero.Utilities.htmlSpecialChars(
					Zotero.ftl.formatValueSync('ai-synthesis-coverage-full', {
						used: 7, total: 7, date: new Date().toLocaleDateString(Zotero.locale || undefined),
					})
				), 'not claimed as read in full');
				await note.eraseTx();
			}
			finally {
				delete attachment.attachmentText;
				await short.eraseTx();
				await bare.eraseTx();
			}
		});

		it("should not let a paper's converted copies crowd out the others", async function () {
			// What happened on a real project: each paper carried its PDF,
			// converted to Markdown, as child notes -- three copies of 85,000
			// characters apiece. Counted as the user's notes they went in whole,
			// and the second paper's copies alone overran the budget, so the
			// review read one paper of forty-six
			let copied = await createDataObject('collection', { name: 'Copied' });
			let items = [];
			for (let i = 0; i < 4; i++) {
				let paper = await createDataObject('item', { title: `Copied ${i}`, collections: [copied.id] });
				items.push(paper);
				for (let n = 0; n < 3; n++) {
					let note = new Zotero.Item('note');
					note.parentID = paper.id;
					note.setNote(`<div data-schema-version="9"><p>&lt;!-- ahafrog-managed: converted from copied-${i}.pdf `
						+ `by AhaFrog-Research; delete this line to keep your own edits --&gt;</p>`
						+ `<p>COPY-OPENING-${i} ${'Body text of the paper. '.repeat(16000)}</p></div>`);
					await note.saveTx();
				}
			}
			try {
				stubChat('A review.');
				let note = await T().runOverCollection(copied.id, 'literature-review', { budget: 20000 });
				let text = prompt();
				for (let i = 0; i < 4; i++) {
					assert.include(text, `Copied ${i}`, 'every paper is in');
					assert.include(text, `COPY-OPENING-${i}`, 'the copy stands in for a missing file');
					assert.equal(text.split(`COPY-OPENING-${i}`).length - 1, 1, 'once, not once per copy');
				}
				assert.notInclude(text, 'ahafrog-managed', 'a copy is not one of the user\'s notes');
				assert.isBelow(Ahafrog.AI.Context.estimateTokens(text), 20000 + 2000,
					'the budget holds');
				assert.include(note.getNote(), Zotero.Utilities.htmlSpecialChars(
					Zotero.ftl.formatValueSync('ai-synthesis-depth-excerpt', { count: 4 })));
				await note.eraseTx();
			}
			finally {
				for (let item of items) {
					await item.eraseTx();
				}
				await copied.eraseTx();
			}
		});

		it("should write in the app's language", async function () {
			let locale = Zotero.locale;
			Zotero.locale = 'zh-CN';
			try {
				stubChat('综述。');
				let note = await T().runOverCollection(project.id, 'literature-review', { budget: 3000 });
				assert.include(chatStub.firstCall.args[0].messages[0].content, 'Simplified Chinese');
				await note.eraseTx();
			}
			finally {
				chatStub.restore();
				Zotero.locale = 'en-US';
			}
			try {
				stubChat('Review.');
				let note = await T().runOverCollection(project.id, 'literature-review', { budget: 3000 });
				assert.notInclude(chatStub.firstCall.args[0].messages[0].content, '# LANGUAGE');
				await note.eraseTx();
			}
			finally {
				Zotero.locale = locale;
			}
		});
	});

	describe("notebook entry point", function () {
		var win;

		before(async function () {
			win = await loadZoteroPane();
		});

		after(function () {
			win.close();
		});

		async function openNotebook(collectionID) {
			await Ahafrog.AI.Notebook.open(collectionID, { win });
			let el = null;
			await waitForCallback(() => {
				el = [...win.document.querySelectorAll('ai-notebook')]
					.find(c => c.collectionID == collectionID && c._session);
				return el;
			}, 50, 10);
			return el;
		}

		it("should offer only cross-document templates", async function () {
			this.timeout(45000);
			let el = await openNotebook(collection.id);
			let names = [...el.querySelectorAll('.ai-notebook-synthesis-pick option')]
				.map(o => o.value);
			assert.include(names, 'literature-review');
			assert.notInclude(names, 'summary',
				'a per-item template here would only be refused by the engine');
		});

		it("should write a note and select it", async function () {
			this.timeout(45000);
			stubChat('# Across the collection\n\nBoth converge.');
			let el = await openNotebook(collection.id);
			el.querySelector('.ai-notebook-synthesis-pick').value = 'literature-review';
			el.querySelector('.ai-notebook-synthesis-run').click();

			let note = null;
			await waitForCallback(() => {
				note = Zotero.Items.get(collection.getChildItems(true))
					.find(i => i.isNote() && i.getNote().includes('converge'));
				return note;
			}, 200, 20);
			assert.ok(note, 'the run should leave a note in the collection');
			await note.eraseTx();
		});

		it("should surface a failure instead of looking idle", async function () {
			this.timeout(45000);
			chatStub = sinon.stub(Ahafrog.AI.Provider, 'chat').rejects(new Error('provider down'));
			let empty = await createDataObject('collection');
			let el = await openNotebook(empty.id);
			el.querySelector('.ai-notebook-synthesis-run').click();

			// An empty collection is refused before the provider is even asked
			await waitForCallback(() => {
				let status = el.querySelector('.ai-notebook-status');
				return !status.hidden && status.textContent;
			}, 100, 15);
			assert.match(
				el.querySelector('.ai-notebook-status').textContent,
				/synthesise|nothing/i
			);
			await empty.eraseTx();
		});
	});
});