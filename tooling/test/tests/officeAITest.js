"use strict";

// AI writing help and tracked review in documents. The model is stubbed:
// these tests check that every AI result waits as a pending revision and
// only reaches the text when the user accepts it.
describe("Office documents: AI writing and review", function () {
	this.timeout(90000);
	var win, root, collection, chat;

	before(async function () {
		win = await loadZoteroPane();
	});

	after(function () {
		win.close();
	});

	beforeEach(async function () {
		root = await getTempDirectory();
		await Ahafrog.Projects.setRoot(root);
		collection = await createDataObject('collection', { name: 'Writing Project' });
		sinon.stub(Ahafrog.AI.Provider, 'isConfigured').resolves(true);
		chat = sinon.stub(Ahafrog.AI.Provider, 'chat');
	});

	afterEach(async function () {
		sinon.restore();
		for (let tab of [...win.Zotero_Tabs._tabs]) {
			if (tab.type === 'office') {
				win.Zotero_Tabs.close(tab.id);
			}
		}
		await collection.eraseTx();
		await Zotero.SyncedSettings.set(Zotero.Libraries.userLibraryID, 'ahafrogProjects', {});
		Zotero.Prefs.clear('ahafrog.workspaceRoot');
	});

	const P1 = 'Sleep help memory consolidation in many study.';
	const P2 = 'Creativity are linked to REM sleep and incubation.';

	/** A document with two paragraphs of text, tracking off. */
	async function openDoc(title = 'Draft') {
		let instance = await Ahafrog.Office.create(collection, 'doc', title, win);
		await instance.whenLoaded();
		let [first] = await instance.call('paragraphs');
		await instance.call('setText', { paragraphId: first.id, text: P1 });
		await instance.call('appendParagraphs', { texts: [P2], afterID: first.id });
		return instance;
	}

	async function texts(instance) {
		return (await instance.call('paragraphs')).map(p => p.text).filter(Boolean);
	}

	async function paragraph(instance, n) {
		return (await instance.call('paragraphs')).filter(p => p.text)[n];
	}

	async function selectIn(instance, n, start, end) {
		let p = await paragraph(instance, n);
		await instance.call('select', { paragraphId: p.id, start, end: end ?? p.text.length });
		return p;
	}

	/**
	 * Quick Copy on a style of this test's choosing: what the citation
	 * surfaces read when the document has no style of its own.
	 */
	function quickCopy(styleID) {
		let pref = sinon.stub(Zotero.Prefs, 'get');
		pref.withArgs('export.quickCopy.setting').returns('bibliography=' + styleID);
		pref.callThrough();
		return pref;
	}

	async function waitFor(fn, what) {
		for (let i = 0; i < 80; i++) {
			let value = await fn();
			if (value) {
				return value;
			}
			await Zotero.Promise.delay(100);
		}
		throw new Error('timed out waiting for ' + what);
	}

	it("should apply a proposed revision only on accept, and forget a rejected one", async function () {
		let instance = await openDoc();
		let p = await paragraph(instance, 0);
		let model = instance.review;
		let keep = await model.add({
			kind: 'grammar',
			anchor: { paragraphId: p.id, start: 6, before: 'help' },
			after: 'helps',
			reason: 'agreement',
		});
		let drop = await model.add({
			kind: 'grammar',
			anchor: { paragraphId: p.id, start: 38, before: 'study' },
			after: 'studies',
		});
		assert.deepEqual(await texts(instance), [P1, P2], 'pending revisions do not touch the text');
		let marks = await instance.call('getMarks');
		assert.lengthOf(marks, 2, 'both are underlined in the document');

		// The panel lists them under their paragraph
		let panel = instance.reviewPanel;
		await waitFor(() => panel.root.querySelectorAll('.office-review-item').length == 2, 'panel cards');
		assert.isFalse(panel.root.hidden, 'new revisions open the panel');

		// The user types elsewhere in the paragraph first: the anchor still holds
		await instance.call('type', { paragraphId: p.id, at: 0, text: 'Good ' });
		assert.isTrue(await model.accept(keep.id));
		assert.isTrue(await model.reject(drop.id));
		assert.equal((await texts(instance))[0], 'Good Sleep helps memory consolidation in many study.');
		assert.equal(model.get(keep.id).status, 'accepted');
		assert.equal(model.get(drop.id).status, 'rejected');
		assert.lengthOf(await instance.call('getMarks'), 0);
	});

	it("should mark a revision whose text changed as conflicting instead of applying it", async function () {
		let instance = await openDoc();
		let p = await paragraph(instance, 1);
		let rev = await instance.review.add({
			kind: 'grammar',
			anchor: { paragraphId: p.id, start: 11, before: 'are' },
			after: 'is',
		});
		await instance.call('setText', { paragraphId: p.id, text: 'Something else entirely.' });
		assert.isFalse(await instance.review.accept(rev.id));
		assert.isTrue(instance.review.get(rev.id).conflict);
		assert.equal((await texts(instance))[1], 'Something else entirely.');
	});

	it("should keep revisions in the .docx across closing and reopening", async function () {
		let instance = await openDoc('Persist');
		let p = await paragraph(instance, 0);
		await instance.review.add({
			kind: 'paraphrase',
			anchor: { paragraphId: p.id, start: 0, before: P1 },
			after: 'Memory consolidation benefits from sleep, as many studies show.',
		});
		await instance.flush();
		let file = instance.file;
		let part = await Ahafrog.Office.Review.readFromFile(file);
		assert.include(part, 'Memory consolidation benefits');
		// Word needs a content type for every part
		let reader = Cc['@mozilla.org/libjar/zip-reader;1'].createInstance(Ci.nsIZipReader);
		reader.open(Zotero.File.pathToFile(file));
		let types = Zotero.File.getContents(reader.getInputStream('[Content_Types].xml'));
		reader.close();
		assert.include(types, '/ahafrog/review.json');

		win.Zotero_Tabs.close(instance.tabID);
		await Zotero.Promise.delay(500);
		let again = await Ahafrog.Office.open({ file, collection, window: win });
		await again.whenLoaded();
		let pending = again.review.pending();
		assert.lengthOf(pending, 1, 'the pending revision came back');
		assert.equal((await again.call('paragraphs')).find(q => q.id == pending[0].anchor.paragraphId)?.text, P1,
			'its paragraph id survived the round trip');
		assert.isTrue(await again.review.accept(pending[0].id));
		assert.equal((await texts(again))[0], 'Memory consolidation benefits from sleep, as many studies show.');
	});

	it("should offer three versions and turn the chosen one into a pending revision", async function () {
		chat.resolves(JSON.stringify([
			'Sleep supports memory consolidation.',
			'Many studies show that sleep helps consolidate memory.',
			'Sleep aids memory.',
		]));
		let instance = await openDoc();
		await selectIn(instance, 0);
		let flow = Ahafrog.Office.AI.rewrite(instance, { instruction: '更简洁' });
		let panel = instance.reviewPanel;
		let uses = await waitFor(() => {
			let found = panel.root.querySelectorAll('.office-ai-choice-use');
			return found.length == 3 && found;
		}, 'three versions');
		assert.include(chat.firstCall.args[0].messages[1].content, '更简洁');
		assert.include(chat.firstCall.args[0].messages[1].content, P1);
		uses[1].click();
		let rev = await flow;
		assert.equal(rev.kind, 'rewrite');
		assert.equal(rev.status, 'pending');
		assert.lengthOf(rev.alternatives, 3);
		assert.deepEqual(await texts(instance), [P1, P2], 'choosing is not applying');
		await instance.review.accept(rev.id);
		assert.equal((await texts(instance))[0], 'Many studies show that sleep helps consolidate memory.');
	});

	it("should paraphrase paragraph by paragraph into pending revisions", async function () {
		chat.callsFake(async ({ messages }) => {
			let count = (messages[1].content.match(/^\[\d+\]/gm) || []).length;
			return JSON.stringify(Array.from({ length: count }, (_, i) => `Restated paragraph ${i + 1}.`));
		});
		let instance = await openDoc();
		let first = await paragraph(instance, 0);
		let second = await paragraph(instance, 1);
		// Select across both paragraphs
		await instance.call('select', { paragraphId: first.id, start: 0, end: first.text.length + 1 + second.text.length });
		let sel = await instance.call('selection');
		assert.lengthOf(sel.paragraphIds, 2);
		let made = await Ahafrog.Office.AI.paraphrase(instance);
		assert.lengthOf(made, 2, 'one revision per paragraph');
		assert.deepEqual(made.map(r => r.anchor.paragraphId), [first.id, second.id]);
		assert.isTrue(made.every(r => r.status == 'pending' && r.author == 'ai'));
		assert.deepEqual(await texts(instance), [P1, P2], 'nothing applied yet');

		// Accept paragraph 2 only
		await instance.review.accept(made[1].id);
		assert.deepEqual(await texts(instance), [P1, 'Restated paragraph 2.']);
	});

	it("should report grammar issues as small pending fixes with reasons", async function () {
		chat.resolves('Here you go:\n```json\n' + JSON.stringify([
			{ p: 1, original: 'help', replacement: 'helps', reason: '主谓不一致' },
			{ p: 1, original: 'many study', replacement: 'many studies', reason: '单复数' },
			{ p: 2, original: 'Creativity are', replacement: 'Creativity is', reason: '主谓不一致' },
			{ p: 2, original: 'not in the text', replacement: 'x', reason: 'ignored' },
		]) + '\n```');
		let instance = await openDoc();
		// Caret only: the whole document is checked
		let p = await paragraph(instance, 0);
		await instance.call('select', { paragraphId: p.id, start: 0, end: 0 });
		let made = await Ahafrog.Office.AI.grammar(instance);
		assert.lengthOf(made, 3, 'words the model did not copy exactly are dropped');
		assert.deepEqual(made.map(r => r.reason), ['主谓不一致', '单复数', '主谓不一致']);
		assert.deepEqual(await texts(instance), [P1, P2]);
		let panel = instance.reviewPanel;
		await waitFor(() => panel.root.querySelectorAll('.office-review-group').length == 2, 'grouped by paragraph');

		assert.equal(await instance.review.acceptAll(), 3);
		assert.deepEqual(await texts(instance), [
			'Sleep helps memory consolidation in many studies.',
			'Creativity is linked to REM sleep and incubation.',
		]);
	});

	it("should track the user's own edits per paragraph and revert one on reject", async function () {
		let instance = await openDoc();
		await instance.review.setTracking(true);
		let p = await paragraph(instance, 1);
		await instance.call('type', { paragraphId: p.id, at: p.text.length, text: ' Really.' });
		await instance.call('type', { paragraphId: p.id, at: 0, text: 'Indeed, ' });
		let mine = await waitFor(() => {
			let found = instance.review.pending().filter(r => r.author == 'me');
			return found.length && found[0].after.startsWith('Indeed') && found;
		}, 'a tracked edit');
		assert.lengthOf(mine, 1, 'two edits to one paragraph coalesce');
		assert.equal(mine[0].anchor.before, P2);
		assert.equal(mine[0].after, 'Indeed, ' + P2 + ' Really.');

		await instance.review.reject(mine[0].id);
		assert.equal((await texts(instance))[1], P2, 'rejecting my edit reverts it');
		// The revert itself is not recorded as a new edit
		await Zotero.Promise.delay(1000);
		assert.lengthOf(instance.review.pending(), 0);

		// Typing a paragraph back to what it was leaves nothing to review
		await instance.call('type', { paragraphId: p.id, at: 0, text: 'X' });
		await waitFor(() => instance.review.pending().length == 1, 'edit recorded');
		await instance.call('setText', { paragraphId: p.id, text: P2 });
		await waitFor(() => instance.review.pending().length == 0, 'edit dropped');
	});

	it("should insert a citation from the project, track it, and build the bibliography", async function () {
		let paper = await createDataObject('item', {
			title: 'REM sleep enhances associative networks',
			collections: [collection.id],
		});
		paper.setCreators([{ firstName: 'Denise', lastName: 'Cai', creatorType: 'author' }]);
		paper.setField('date', '2009');
		await paper.saveTx();
		// An in-text style, said so rather than taken from Quick Copy, which
		// ships on a note style -- that one cites in a footnote instead, and
		// "a note style" below is where that is tested
		quickCopy('http://www.zotero.org/styles/apa');
		let instance = await openDoc();
		let p = await selectIn(instance, 1, 0, P2.length);
		let rev = await Ahafrog.Office.Cite.insert(instance, [paper]);
		assert.equal(rev.kind, 'citation');
		assert.equal(rev.mode, 'applied');
		let cites = await instance.call('citations');
		assert.lengthOf(cites, 1);
		assert.deepEqual(cites[0].itemKeys, [paper.key]);
		assert.include(cites[0].text, 'Cai');
		assert.include(cites[0].text, '2009');
		assert.isTrue((await texts(instance))[1].startsWith(P2 + ' '), 'cited after the claim');

		let bib = await Ahafrog.Office.Cite.refreshBibliography(instance);
		let all = await instance.call('paragraphs');
		let heading = all.find(q => q.id == bib.headingId);
		assert.ok(heading, 'a bibliography heading');
		assert.lengthOf(bib.entryIds, 1);
		let entry = all.find(q => q.id == bib.entryIds[0]);
		assert.include(entry.text, 'REM sleep enhances associative networks');

		// Rejecting the citation takes it out, and the bibliography follows
		await instance.review.reject(rev.id);
		assert.lengthOf(await instance.call('citations'), 0);
		assert.equal((await instance.call('paragraphs')).find(q => q.id == p.id).text, P2);
		assert.lengthOf(instance.review.bibliography.entryIds, 0);
	});

	// Quick Copy ships on a footnote style, so citing three papers showed a
	// single "1"; the 引用 menu now lets the document say which style it wants
	it("should renumber a footnote citation of several papers when IEEE is chosen", async function () {
		let papers = [];
		for (let [last, title] of [['Beiran', 'Prediction'], ['Mathis', 'Modelling'], ['Zhao', 'Attractors']]) {
			let paper = await createDataObject('item', { title, collections: [collection.id] });
			paper.setCreators([{ firstName: 'A', lastName: last, creatorType: 'author' }]);
			paper.setField('date', '2024');
			await paper.saveTx();
			papers.push(paper);
		}
		quickCopy('http://www.zotero.org/styles/chicago-shortened-notes-bibliography');
		let instance = await openDoc();
		await selectIn(instance, 1, 0, P2.length);
		await Ahafrog.Office.Cite.insert(instance, papers);
		await Ahafrog.Office.Cite.refreshBibliography(instance);
		assert.isTrue((await instance.call('citations'))[0].footnote, 'starts as a footnote');

		let menu = win.document.querySelector('.office-cite-style-menu');
		assert.ok(menu, 'the style submenu is in the 引用 menu');
		assert.lengthOf(menu.querySelectorAll('menuitem'), 4);

		let ieee = 'http://www.zotero.org/styles/ieee';
		await Ahafrog.Office.Cite.setStyle(instance, ieee);
		await instance.review.acceptAll();
		let [cite] = await instance.call('citations');
		assert.isFalse(cite.footnote);
		assert.equal(cite.text.trim(), '[1], [2], [3]');
		assert.equal(Ahafrog.Office.Cite.styleID(instance), ieee);
		let ids = instance.review.bibliography.entryIds;
		let entries = (await instance.call('paragraphs')).filter(p => ids.includes(p.id));
		assert.sameMembers(entries.map(e => e.text.slice(0, 3)), ['[1]', '[2]', '[3]']);
	});

	it("should suggest project papers for a claim as pending citations", async function () {
		let relevant = await createDataObject('item', {
			title: 'REM sleep and creative incubation',
			collections: [collection.id],
		});
		await createDataObject('item', { title: 'Tax policy in small economies', collections: [collection.id] });
		chat.callsFake(async ({ messages }) => {
			let listing = messages[1].content;
			let n = listing.split('\n').find(l => l.includes('REM sleep and creative')).match(/^\[(\d+)\]/)[1];
			return JSON.stringify([{ n: Number(n), reason: 'REM 与创造力' }]);
		});
		let instance = await openDoc();
		await selectIn(instance, 1);
		let picks = await Ahafrog.Office.Cite.suggest(instance);
		assert.lengthOf(picks, 1);
		let add = await waitFor(() => instance.reviewPanel.root.querySelector('.office-cite-add'), 'suggestion');
		add.click();
		let rev = await waitFor(() => instance.review.pending().find(r => r.kind == 'cite-suggest'), 'pending citation');
		assert.deepEqual(rev.citation.itemKeys, [relevant.key]);
		assert.lengthOf(await instance.call('citations'), 0, 'a suggestion is not inserted');
		await instance.review.accept(rev.id);
		let cites = await instance.call('citations');
		assert.lengthOf(cites, 1);
		assert.deepEqual(cites[0].itemKeys, [relevant.key]);
	});

	it("should run smart-edit modes as pending revisions of that kind", async function () {
		chat.callsFake(async ({ messages }) => {
			assert.include(messages[0].content, 'academic');
			return JSON.stringify(['Sleep facilitates memory consolidation, as numerous studies indicate.']);
		});
		let instance = await openDoc();
		await selectIn(instance, 0, 0, 0);
		let made = await Ahafrog.Office.AI.run(instance, 'academic');
		assert.lengthOf(made, 1);
		assert.equal(made[0].kind, 'academic');
		assert.deepEqual(await texts(instance), [P1, P2]);
	});

	it("should continue writing as a pending new paragraph after the caret", async function () {
		chat.resolves('**Next**, we test whether naps help too.');
		let instance = await openDoc();
		let p = await paragraph(instance, 1);
		await instance.call('select', { paragraphId: p.id, start: 3, end: 3 });
		let rev = await Ahafrog.Office.AI.run(instance, 'continue');
		assert.equal(rev.kind, 'continue');
		assert.equal(rev.after, '\nNext, we test whether naps help too.', 'markdown stripped, a new paragraph');
		assert.deepEqual(await texts(instance), [P1, P2]);
		await instance.review.accept(rev.id);
		assert.deepEqual(await texts(instance), [P1, P2, 'Next, we test whether naps help too.']);
	});

	it("should translate paragraph by paragraph into pending bilingual paragraphs", async function () {
		chat.callsFake(async ({ messages }) => {
			let count = (messages[1].content.match(/^\[\d+\]/gm) || []).length;
			return JSON.stringify(Array.from({ length: count }, (_, i) => `译文 ${i + 1}`));
		});
		let instance = await openDoc();
		let p = await paragraph(instance, 0);
		await instance.call('select', { paragraphId: p.id, start: 0, end: 0 });
		let made = await Ahafrog.Office.AI.run(instance, 'translate');
		assert.lengthOf(made, 2);
		await instance.review.acceptAll();
		assert.deepEqual(await texts(instance), [P1, '译文 1', P2, '译文 2']);
	});

	it("should summarize into a card and insert it only as a pending revision", async function () {
		chat.resolves('A short summary.');
		let instance = await openDoc();
		let p = await paragraph(instance, 1);
		await instance.call('select', { paragraphId: p.id, start: 0, end: 0 });
		await Ahafrog.Office.AI.run(instance, 'summarize');
		let insert = instance.reviewPanel.root.querySelector('.office-ai-summary .office-ai-insert');
		insert.click();
		let rev = await waitFor(() => instance.review.pending().find(r => r.kind == 'summary'), 'summary revision');
		assert.equal(rev.after, '\nA short summary.');
		assert.deepEqual(await texts(instance), [P1, P2]);
	});

	it("should write a literature review from a scenario, citing the project's papers", async function () {
		let paper = await createDataObject('item', { title: 'REM sleep and creative incubation', collections: [collection.id] });
		paper.setCreators([{ firstName: 'Denise', lastName: 'Cai', creatorType: 'author' }]);
		paper.setField('date', '2009');
		await paper.saveTx();
		chat.callsFake(async ({ messages }) => {
			assert.include(messages[0].content, 'literature review');
			assert.include(messages[1].content, '[1] REM sleep and creative incubation');
			return 'Sleep supports insight [1].\nMore work is needed.';
		});
		// An in-text style: this is about the writing flow, not about where a
		// citation goes (see "a note style" for the drafted footnote)
		quickCopy('http://www.zotero.org/styles/apa');
		let instance = await openDoc();
		let p = await paragraph(instance, 1);
		await instance.call('select', { paragraphId: p.id, start: 0, end: 0 });

		// The box: scenarios as chips, and ⌘J / Control twice open it
		let flow = Ahafrog.Office.Writing.showCreate(instance);
		let panel = instance.reviewPanel;
		let chips = [...panel.root.querySelectorAll('.office-ai-create .office-ai-chip')];
		assert.isAtLeast(chips.length, 14);
		chips.find(c => c.dataset.id == 'review').click();
		panel.root.querySelector('.office-ai-create-go').click();
		let rev = await flow;
		assert.equal(rev.kind, 'create');
		assert.lengthOf(rev.cites, 1);
		assert.deepEqual(await texts(instance), [P1, P2], 'pending, not written');
		await instance.review.accept(rev.id);
		let cites = await instance.call('citations');
		assert.lengthOf(cites, 1);
		assert.deepEqual(cites[0].itemKeys, [paper.key]);
		assert.include(cites[0].text, 'Cai');
		let all = await texts(instance);
		assert.equal(all[2], 'Sleep supports insight ' + cites[0].text + '.');
		assert.equal(all[3], 'More work is needed.');
	});

	it("should keep the user's own instructions and favourites", async function () {
		Zotero.Prefs.clear('ahafrog.office.aiInstructions');
		try {
			let W = Ahafrog.Office.Writing;
			let a = W.addInstruction('Hedge claims', 'Soften overclaims.');
			let b = W.addInstruction('Shorter title', 'Suggest a shorter title.');
			W.moveInstruction(b.id, -1);
			assert.deepEqual(W.loadInstructions().custom.map(c => c.id), [b.id, a.id]);
			assert.isTrue(W.toggleFavorite(a.id));
			assert.isTrue(W.toggleFavorite('abstract'));
			let instance = await openDoc();
			W.showCreate(instance);
			let favs = [...instance.reviewPanel.root.querySelector('.office-ai-create .office-ai-chip-section').querySelectorAll('.office-ai-chip')]
				.map(c => c.dataset.id);
			assert.deepEqual(favs, [a.id, 'abstract']);
			W.removeInstruction(a.id);
			assert.deepEqual(W.loadInstructions().favorites, ['abstract']);

			chat.callsFake(async ({ messages }) => {
				assert.include(messages[0].content, 'Suggest a shorter title.');
				return 'A shorter title';
			});
			let rev = await W.generate(instance, { scenario: b.id });
			assert.equal(rev.reason, 'Shorter title');
		}
		finally {
			Zotero.Prefs.clear('ahafrog.office.aiInstructions');
		}
	});

	it("should chat about the document, keep the history in the file, and insert answers as pending", async function () {
		chat.callsFake(async ({ messages }) => {
			assert.include(messages[0].content, P1, 'grounded in the document');
			return 'It is about sleep and memory.';
		});
		let instance = await openDoc('Chat');
		Ahafrog.Office.Writing.showChat(instance);
		let panel = instance.reviewPanel;
		panel.root.querySelector('.office-ai-chat-input').value = 'What is this about?';
		panel.root.querySelector('.office-ai-chat-form').requestSubmit();
		let insert = await waitFor(() => panel.root.querySelector('.office-ai-chat-turn[data-role="assistant"] .office-ai-insert'), 'answer');
		assert.lengthOf(instance.review.chat, 2);
		insert.click();
		await waitFor(() => instance.review.pending().find(r => r.kind == 'chat'), 'pending answer');
		await instance.flush();
		assert.include(await Ahafrog.Office.Review.readFromFile(instance.file), 'It is about sleep and memory.');
	});

	it("should apply a house style as one change and put the old look back on reject", async function () {
		let instance = await openDoc();
		let [first] = (await instance.call('paragraphs')).filter(p => p.text);
		// A short first line that is really a heading
		await instance.call('appendParagraphs', { texts: ['Introduction'], afterID: null });
		let all = await instance.call('paragraphs');
		let heading = all[all.length - 1];
		let before = await instance.call('formatDescribe');
		chat.callsFake(async ({ messages }) => {
			let n = messages[1].content.split('\n').find(l => l.endsWith('] Introduction')).match(/^\[(\d+)\]/)[1];
			return JSON.stringify([{ p: Number(n), level: '1' }]);
		});
		let preset = Ahafrog.Office.Format.preset('apa');
		let rev = await Ahafrog.Office.Format.apply(instance, { id: 'apa', label: 'APA 7', spec: preset.spec, citationStyle: preset.citationStyle });
		assert.equal(rev.kind, 'format');
		assert.equal(instance.review.citationStyle, preset.citationStyle);
		let after = await instance.call('formatDescribe');
		assert.equal(after.body.ff, 'Times New Roman');
		assert.equal(after.body.fs, 12);
		assert.equal(after.body.lineSpacing, 2);
		assert.equal(after.margins.left, 72);
		assert.equal(after.headingText, 'Introduction', 'the AI found the heading');
		assert.equal(first.text, P1);

		assert.isTrue(await instance.review.reject(rev.id));
		let restored = await instance.call('formatDescribe');
		assert.deepEqual(restored.body, before.body);
		assert.deepEqual(restored.margins, before.margins);
		assert.isNull(instance.review.citationStyle);
		assert.ok(heading);
	});

	it("should take a look from a sample .docx", async function () {
		let source = await openDoc('Sample');
		let ieee = Ahafrog.Office.Format.preset('ieee');
		await Ahafrog.Office.Format.apply(source, { id: 'ieee', label: 'IEEE', spec: ieee.spec }, { headings: false });
		await source.flush();
		let bytes = await IOUtils.read(source.file);
		let target = await openDoc('Target');
		let look = await Ahafrog.Office.Format.fromSample(target, bytes, 'Sample.docx');
		assert.equal(look.spec.body.fs, 10);
		assert.equal(look.spec.body.ff, 'Times New Roman');
		let rev = await Ahafrog.Office.Format.apply(target, look, { headings: false });
		assert.equal((await target.call('formatDescribe')).body.fs, 10);
		assert.equal(rev.after, look.label);
	});

	it("should move ribbon buttons that do not fit into the more menu", async function () {
		let instance = await openDoc();
		let ribbon = instance._iframe.closest('.office-column').querySelector('.office-ai-ribbon');
		let more = ribbon.querySelector('.office-ribbon-more');
		ribbon.style.width = '1400px';
		instance._ribbon.fit();
		assert.isTrue(more.hidden, 'everything fits when wide');
		ribbon.style.width = '360px';
		instance._ribbon.fit();
		assert.isFalse(more.hidden);
		let hidden = [...ribbon.querySelectorAll('.office-ribbon-btn[hidden]')].map(b => b.dataset.action);
		assert.include(hidden, 'cite-menu');
		assert.notInclude(hidden, 'create', 'AI Write always stays');
		ribbon.style.width = '';
	});

	it("should only give documents the AI and review controls", async function () {
		let sheet = await Ahafrog.Office.create(collection, 'sheet', 'Numbers', win);
		assert.isNull(sheet.reviewPanel);
		assert.isNull(sheet._iframe.closest('.office-column').querySelector('.office-ai-ribbon'));
		let doc = await openDoc();
		assert.ok(doc._iframe.closest('.office-column').querySelector('.office-ai-ribbon'));
		// And the AI actions in the editor's own right-click menu
		let ids = await doc.call('contextMenuIDs');
		assert.include(ids, 'ahafrog.ai.rewrite');
		assert.include(ids, 'ahafrog.ai.insert-citation');
	});

	describe("snapshots", function () {
		let outDir;
		before(function () {
			outDir = Services.env.get('AF_SNAPSHOT_DIR');
			if (!outDir) {
				this.skip();
			}
		});

		after(function () {
			Zotero.Prefs.clear('browser.theme.toolbar-theme', true);
		});

		async function shoot(name) {
			await Zotero.Promise.delay(1200);
			let canvas = win.document.createElementNS('http://www.w3.org/1999/xhtml', 'canvas');
			canvas.width = win.innerWidth;
			canvas.height = win.innerHeight;
			canvas.getContext('2d').drawWindow(win, 0, 0, canvas.width, canvas.height, 'rgb(255,255,255)', 0x04 | 0x02);
			let url = canvas.toDataURL('image/png');
			let bytes = Uint8Array.from(atob(url.split(',')[1]), c => c.charCodeAt(0));
			await IOUtils.makeDirectory(outDir, { createAncestors: true, ignoreExisting: true });
			await IOUtils.write(PathUtils.join(outDir, name + '.png'), bytes);
		}

		for (let [scheme, value] of [['light', 1], ['dark', 0]]) {
			it(`captures the review panel (${scheme})`, async function () {
				Zotero.Prefs.set('browser.theme.toolbar-theme', value, true);
				win.resizeTo(1440, 900);
				chat.resolves(JSON.stringify([
					{ p: 1, original: 'help', replacement: 'helps', reason: '主谓不一致' },
					{ p: 2, original: 'Creativity are', replacement: 'Creativity is', reason: '主谓不一致' },
				]));
				let instance = await openDoc('Review ' + scheme);
				let p = await paragraph(instance, 0);
				await instance.call('select', { paragraphId: p.id, start: 0, end: 0 });
				await Ahafrog.Office.AI.grammar(instance);
				await instance.review.setTracking(true);
				let q = await paragraph(instance, 1);
				await instance.call('type', { paragraphId: q.id, at: q.text.length, text: ' (my edit)' });
				await waitFor(() => instance.review.pending().some(r => r.author == 'me'), 'tracked edit');
				await shoot(`office-review-${scheme}`);

				chat.resolves(JSON.stringify(['Version one, concise.', 'Version two, more formal and complete.', 'Version three.']));
				await selectIn(instance, 0);
				Ahafrog.Office.AI.rewrite(instance, { instruction: '更学术一些' });
				await waitFor(() => instance.reviewPanel.root.querySelectorAll('.office-ai-choice-use').length == 3, 'choices');
				await shoot(`office-choices-${scheme}`);
				instance.reviewPanel.root.querySelector('.office-ai-choices-cancel').click();

				Ahafrog.Office.Writing.showCreate(instance);
				await shoot(`office-create-${scheme}`);
				await Ahafrog.Office.Format.showPanel(instance);
				instance.reviewPanel.root.querySelector('.office-format-card[data-id="gbt7714"]').click();
				await shoot(`office-format-${scheme}`);
				instance.reviewPanel.showWork(null);

				let empty = await Ahafrog.Office.create(collection, 'doc', 'Empty ' + scheme, win);
				await empty.whenLoaded();
				await shoot(`office-empty-${scheme}`);
			});
		}
	});

	describe("pasting from the reader", function () {
		async function paper() {
			let item = await createDataObject('item', { title: 'Creative Writing', collections: [collection.id] });
			item.setCreators([
				{ firstName: 'T', lastName: 'Chakrabarty', creatorType: 'author' },
				{ firstName: 'P', lastName: 'Laban', creatorType: 'author' },
				{ firstName: 'D', lastName: 'Agarwal', creatorType: 'author' }
			]);
			item.setField('date', '2024');
			await item.saveTx();
			return item;
		}

		// What the reader puts on the clipboard: a quote, then its citation
		function readerHTML(item, page) {
			let citation = {
				citationItems: [{ uris: [Zotero.URI.getItemURI(item)], locator: page }],
				properties: {}
			};
			return `<p><span class="highlight">“No LLM showed a positive correlation.”</span> `
				+ `<span class="citation" data-citation="${encodeURIComponent(JSON.stringify(citation))}">(Chakrabarty 等, 2024, p. ${page})</span></p>`;
		}

		it("turns the reader's citation into a live one in the document's style", async function () {
			let item = await paper();
			let instance = await openDoc();
			let parsed = await instance.call('parsePaste', { html: readerHTML(item, '1') });
			assert.equal(parsed.text, '“No LLM showed a positive correlation.” (Chakrabarty 等, 2024, p. 1)');
			assert.lengthOf(parsed.cites, 1);

			let p = await paragraph(instance, 1);
			let at = p.start + p.text.length;
			await Ahafrog.Office.Cite.paste(instance, { at, end: at, ...parsed });
			let cites = await instance.call('citations');
			assert.lengthOf(cites, 1, 'the pasted citation is live');
			assert.deepEqual(cites[0].itemKeys, [item.key]);
			assert.deepEqual(cites[0].locators, ['1']);
			assert.notInclude(cites[0].text, '等', 'written in the document style, in English');
			assert.include(cites[0].text, '1');
			assert.include((await texts(instance)).join('\n'), 'No LLM showed a positive correlation.');
			await item.eraseTx();
		});

		it("restyles every citation, keeping its page, as changes to review", async function () {
			let item = await paper();
			let instance = await openDoc();
			let parsed = await instance.call('parsePaste', { html: readerHTML(item, '7') });
			let p = await paragraph(instance, 0);
			await Ahafrog.Office.Cite.paste(instance, { at: p.start, end: p.start, ...parsed });
			// Styles are not installed under -b: a stand-in style that shows
			// what reached the formatter
			let format = sinon.stub(Ahafrog.Office.Cite, 'formatCitations')
				.callsFake(async clusters => clusters.map(({ items, locators = [] }) => `[${items[0].key} @${locators[0] || '-'}]`));
			let revs = await Ahafrog.Office.Cite.restyleAll(instance);
			format.restore();
			assert.lengthOf(revs, 1);
			assert.equal(revs[0].status || 'pending', 'pending', 'nothing changes until accepted');
			assert.equal(revs[0].after, `[${item.key} @7]`, 'the page survives the new style');
			assert.notEqual(revs[0].after, revs[0].anchor.before);
			await item.eraseTx();
		});

		it("takes over a real paste event carrying the reader's citation", async function () {
			let item = await paper();
			let instance = await openDoc();
			await selectIn(instance, 1, P2.length, P2.length);
			// Gecko's own init fields (dataType/data): a synthetic paste
			// ignores a clipboardData passed in. The system clipboard is not
			// touched
			let cw = instance._iframe.contentWindow;
			let event = new cw.ClipboardEvent('paste', {
				dataType: 'text/html',
				data: readerHTML(item, '3'),
				bubbles: true,
				cancelable: true
			});
			(cw.document.activeElement || cw.document.body).dispatchEvent(event);
			assert.isTrue(event.defaultPrevented, 'the editor does not paste it as HTML');
			let cites = [];
			for (let i = 0; i < 50 && !cites.length; i++) {
				await Zotero.Promise.delay(100);
				cites = await instance.call('citations');
			}
			assert.lengthOf(cites, 1);
			assert.deepEqual(cites[0].locators, ['3']);
			await item.eraseTx();
		});

		it("leaves an ordinary paste to the editor", async function () {
			let instance = await openDoc();
			assert.isNull(await instance.call('parsePaste', { html: '<p>Just text</p>' }));
		});
	});
	describe("a note style", function () {
		// Zotero ships Quick Copy on Chicago shortened notes, and that is
		// where these surfaces read the style from when the author has not
		// picked one. previewCitationCluster on a note style hands back the
		// body of a footnote -- author, short title, the lot. That belongs at
		// the foot of the page, and used to land in the middle of the
		// sentence it is the source for, so the citation goes in as a real
		// footnote: the mark in the run of text, the citation in the note.
		const CHICAGO = 'http://www.zotero.org/styles/chicago-shortened-notes-bibliography';

		/** Quick Copy on Chicago notes, as Zotero ships it; null without the bundled styles */
		async function onNotes() {
			await Zotero.Styles.init();
			let style = Zotero.Styles.get(CHICAGO);
			if (!style || style.class != 'note') {
				// Nothing to test against, and passing would mean nothing
				return null;
			}
			quickCopy(CHICAGO);
			return style;
		}

		async function cited() {
			let item = await createDataObject('item', {
				title: 'A Framework for Immersive Virtual Environments',
				collections: [collection.id],
			});
			item.setCreators([
				{ firstName: 'Mel', lastName: 'Slater', creatorType: 'author' },
				{ firstName: 'Sylvia', lastName: 'Wilbur', creatorType: 'author' },
			]);
			item.setField('date', '1997');
			await item.saveTx();
			return item;
		}

		it("cites in a real footnote, never in the run of text", async function () {
			if (!await onNotes()) {
				this.skip();
			}
			let item = await cited();
			let instance = await openDoc();
			let p = await selectIn(instance, 1, P2.length, P2.length);
			let rev = await Ahafrog.Office.Cite.insert(instance, [item]);
			assert.equal(rev.kind, 'citation');

			// The sentence gets the mark, and nothing of the citation
			let text = (await instance.call('paragraphs')).find(q => q.id == p.id).text;
			assert.include(text, '\ufffc', 'a footnote mark closes the sentence');
			assert.notInclude(text, 'Framework', 'the title belongs at the foot of the page');
			assert.notInclude(text, 'Slater');
			assert.equal(text.replace(/\ufffc/g, ''), P2, 'the sentence is otherwise as it was');

			// The citation itself is the note at the foot of the page
			let notes = await instance.call('footnotes');
			assert.lengthOf(notes, 1);
			assert.include(notes[0].text, 'Slater');
			assert.include(notes[0].text, 'Framework', 'the footnote the style renders');

			// Still a live citation, so a restyle and the bibliography see it
			let cites = await instance.call('citations');
			assert.lengthOf(cites, 1);
			assert.isTrue(cites[0].footnote, 'reported as one at the foot of the page');
			assert.deepEqual(cites[0].itemKeys, [item.key]);
			assert.equal(cites[0].text, notes[0].text);

			// The bibliography is the same style, so the document is not half
			// Chicago and half APA
			let bib = await Ahafrog.Office.Cite.refreshBibliography(instance);
			let all = await instance.call('paragraphs');
			assert.lengthOf(bib.entryIds, 1);
			assert.match(all.find(q => q.id == bib.entryIds[0]).text, /^Slater/);

			// Rejecting it takes the mark and its note away together
			await instance.review.reject(rev.id);
			assert.lengthOf(await instance.call('citations'), 0);
			assert.lengthOf(await instance.call('footnotes'), 0, 'no note left behind');
			assert.equal((await instance.call('paragraphs')).find(q => q.id == p.id).text, P2);
			await item.eraseTx();
		});

		it("marks a pasted and a drafted citation the same way", async function () {
			if (!await onNotes()) {
				this.skip();
			}
			let item = await cited();
			let instance = await openDoc();

			// A paste from the reader: the quote stays in the text, its
			// citation goes under the page
			let citation = { citationItems: [{ uris: [Zotero.URI.getItemURI(item)], locator: '12' }], properties: {} };
			let html = '<p><span class="highlight">\u201cPresence is the sense of being there.\u201d</span> '
				+ `<span class="citation" data-citation="${encodeURIComponent(JSON.stringify(citation))}">(Slater, 1997)</span></p>`;
			let parsed = await instance.call('parsePaste', { html });
			let p = await paragraph(instance, 1);
			let at = p.start + p.text.length;
			await Ahafrog.Office.Cite.paste(instance, { at, end: at, ...parsed });
			let cites = await instance.call('citations');
			assert.lengthOf(cites, 1);
			assert.isTrue(cites[0].footnote);
			assert.deepEqual(cites[0].locators, ['12'], 'the page survives the move to the note');
			let text = (await texts(instance)).join('\n');
			assert.include(text, 'Presence is the sense of being there.');
			assert.notInclude(text, 'Slater', 'the citation is not in the run of text');
			assert.include((await instance.call('footnotes'))[0].text, 'Slater');

			// And a drafted sentence: the citation it cites by number comes
			// back as a mark, not as text spliced into the prose
			let resolved = await Ahafrog.Office.Writing.resolveCitations(
				'Presence is well studied [1].',
				[{ item }],
				Ahafrog.Office.Cite.styleID(instance)
			);
			assert.lengthOf(resolved.cites, 1);
			assert.isTrue(resolved.cites[0].footnote);
			await item.eraseTx();
		});

		it("formats the citation and the bibliography in the one style", async function () {
			if (!await onNotes()) {
				this.skip();
			}
			let item = await cited();
			// The style's own footnote -- not coerced to an in-text style,
			// which is what used to keep it out of the sentence
			let text = await Ahafrog.Office.Cite.formatCitation([item]);
			assert.include(text, 'Slater');
			assert.include(text, 'Framework');
			let lines = await Ahafrog.Office.Cite.formatBibliography([item]);
			assert.lengthOf(lines, 1);
			assert.match(lines[0], /^Slater/);
			await item.eraseTx();
		});

		it("moves a citation down to the footnote when the style changes to one", async function () {
			if (!await onNotes()) {
				this.skip();
			}
			let item = await cited();
			let instance = await openDoc();
			// Written in an in-text style first: the document's own style
			// wins over Quick Copy
			instance.review.citationStyle = 'http://www.zotero.org/styles/apa';
			let p = await selectIn(instance, 1, P2.length, P2.length);
			await Ahafrog.Office.Cite.insert(instance, [item]);
			let inText = (await instance.call('citations'))[0];
			assert.isFalse(inText.footnote);
			assert.include(inText.text, '1997');

			// Then restyled to the note style
			instance.review.citationStyle = CHICAGO;
			let revs = await Ahafrog.Office.Format.restyleCitations(instance);
			assert.lengthOf(revs, 1);
			await instance.review.accept(revs[0].id);
			let cites = await instance.call('citations');
			assert.lengthOf(cites, 1);
			assert.isTrue(cites[0].footnote, 'moved to the foot of the page');
			let text = (await instance.call('paragraphs')).find(q => q.id == p.id).text;
			assert.notInclude(text, '1997', 'the in-text citation is gone from the sentence');
			assert.equal(text.replace(/\ufffc/g, ''), P2, 'and so is the space that held it apart');
			await item.eraseTx();
		});
	});

	describe("a numeric style", function () {
		// A numeric style numbers papers in the order the document first
		// cites them. Each citation used to be formatted on its own, with
		// nothing cited before it -- so every one of them came out [1].
		// A numeric style of the test's own: the build may ship no styles
		const NUMERIC = 'http://www.zotero.org/styles/ahafrog-test-numeric';
		const NUMERIC_CSL = `<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0">
  <info>
    <title>AhaFrog Test Numeric</title>
    <id>${NUMERIC}</id>
    <category citation-format="numeric"/>
    <updated>2026-01-01T00:00:00+00:00</updated>
  </info>
  <citation collapse="citation-number">
    <sort><key variable="citation-number"/></sort>
    <layout prefix="[" suffix="]" delimiter=", "><text variable="citation-number"/></layout>
  </citation>
  <bibliography second-field-align="flush">
    <layout>
      <text variable="citation-number" prefix="[" suffix="] "/>
      <names variable="author"><name initialize-with=". "/></names>
      <text variable="title" prefix=", "/>
    </layout>
  </bibliography>
</style>`;
		const AUTHORS = ['Beiran', 'Mathis', 'Jung', 'Pugliese', 'Schaffer'];

		before(async function () {
			if (Zotero.Prefs.get('cite.useCiteprocRs')) {
				this.skip();
			}
			await Zotero.Styles.init();
			await Zotero.Styles.install({ string: NUMERIC_CSL }, NUMERIC, true);
		});

		after(async function () {
			await Zotero.Styles.get(NUMERIC)?.remove();
		});

		/** Quick Copy on the numeric style */
		async function onNumbers() {
			let style = Zotero.Styles.get(NUMERIC);
			assert.equal(style?.categories, 'numeric');
			quickCopy(NUMERIC);
			return style;
		}

		async function papers() {
			let items = [];
			for (let [i, lastName] of AUTHORS.entries()) {
				let item = await createDataObject('item', {
					title: `Paper by ${lastName}`,
					collections: [collection.id],
				});
				item.setCreators([{ firstName: 'A', lastName, creatorType: 'author' }]);
				item.setField('date', String(2020 + i));
				await item.saveTx();
				items.push(item);
			}
			return items;
		}

		let cited = async instance => (await instance.call('citations')).map(c => c.text);
		let keys = async instance => (await instance.call('citations')).map(c => c.itemKeys[0]);

		it("numbers each paper by where the document first cites it, and a paper cited again keeps its number", async function () {
			if (!await onNumbers()) {
				this.skip();
			}
			let items = await papers();
			let instance = await openDoc();
			// What the chat answered: the five project papers by their place
			// in its list, then one of them again
			let answer = items.map((item, i) => `[${i + 1}] ${item.getField('title')}`).join('\n')
				+ '\nMathis again [2].';
			// (The document cites nothing yet, so nothing comes before these)
			let resolved = await Ahafrog.Office.Writing.resolveCitations(
				answer,
				items.map(item => ({ item })),
				Ahafrog.Office.Cite.styleID(instance)
			);
			assert.deepEqual(
				resolved.cites.map(c => resolved.text.slice(c.start, c.end)),
				['[1]', '[2]', '[3]', '[4]', '[5]', '[2]']
			);
			assert.deepEqual(
				resolved.cites.map(c => c.itemKeys),
				[...items.map(item => [item.key]), [items[1].key]],
				'each number still points at its own paper'
			);

			// Into the document, and the bibliography numbered the same way
			let rev = await Ahafrog.Office.AI.proposeInsertion(instance, resolved.text, {
				kind: 'chat',
				cites: resolved.cites,
			});
			assert.isTrue(await instance.review.accept(rev.id));
			assert.deepEqual(await cited(instance), ['[1]', '[2]', '[3]', '[4]', '[5]', '[2]']);
			let bib = await Ahafrog.Office.Cite.refreshBibliography(instance);
			let all = await instance.call('paragraphs');
			let lines = bib.entryIds.map(id => all.find(p => p.id == id).text);
			assert.lengthOf(lines, 5);
			for (let [i, line] of lines.entries()) {
				assert.match(line, new RegExp(`^\\[${i + 1}\\]`));
				assert.include(line, AUTHORS[i]);
			}

			// Drafted again with the document's citations before it: a paper
			// already cited keeps its number, a new one would take the next
			let more = await Ahafrog.Office.Writing.resolveCitations(
				'And Pugliese [4], Beiran [1].',
				items.map(item => ({ item })),
				Ahafrog.Office.Cite.styleID(instance),
				await Ahafrog.Office.Cite.documentClusters(instance)
			);
			assert.deepEqual(more.cites.map(c => more.text.slice(c.start, c.end)), ['[4]', '[1]']);
			for (let item of items) {
				await item.eraseTx();
			}
		});

		it("renumbers when a citation goes in before others, or comes out", async function () {
			if (!await onNumbers()) {
				this.skip();
			}
			let [a, b] = await papers();
			let instance = await openDoc();
			await selectIn(instance, 1, P2.length, P2.length);
			await Ahafrog.Office.Cite.insert(instance, [a]);
			assert.deepEqual(await cited(instance), ['[1]']);

			// Cited earlier in the text: it becomes [1], and a becomes [2]
			await selectIn(instance, 0, P1.length, P1.length);
			let rev = await Ahafrog.Office.Cite.insert(instance, [b]);
			assert.deepEqual(await keys(instance), [b.key, a.key]);
			assert.deepEqual(await cited(instance), ['[1]', '[2]']);

			// Taken out again: a is [1] once more
			await instance.review.reject(rev.id);
			assert.deepEqual(await keys(instance), [a.key]);
			assert.deepEqual(await cited(instance), ['[1]']);
			await a.eraseTx();
			await b.eraseTx();
		});
	});
});

describe("Citations in a Chinese interface", function () {
	it("stay English in Word and in notes", async function () {
		let item = await createDataObject('item', { title: 'Three Authors' });
		item.setCreators([
			{ firstName: 'A', lastName: 'Ames', creatorType: 'author' },
			{ firstName: 'B', lastName: 'Burns', creatorType: 'author' },
			{ firstName: 'C', lastName: 'Cole', creatorType: 'author' }
		]);
		item.setField('date', '2020');
		await item.saveTx();
		let stub = sinon.stub(Zotero, 'locale').value('zh-CN');
		try {
			let text = await Ahafrog.Office.Cite.formatCitation([item]);
			assert.notMatch(text, /等|和/);
			let note = Zotero.EditorInstanceUtilities.formatCitation({
				citationItems: [{ itemData: { author: [{ family: 'Ames' }, { family: 'Burns' }, { family: 'Cole' }], issued: { 'date-parts': [[2020]] } } }]
			});
			assert.include(note, 'Ames et al., 2020');
		}
		finally {
			stub.restore();
			await item.eraseTx();
		}
	});
});
