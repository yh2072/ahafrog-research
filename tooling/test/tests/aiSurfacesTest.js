"use strict";

// AI agents in documents, slides, drawings and canvases -- all human in the
// loop. The model is stubbed: what is checked is that every AI result waits
// as a pending proposal, that nothing reaches the file before the user
// accepts, and that accepting adds exactly what was accepted.
describe("AI surfaces: proposals the user accepts", function () {
	this.timeout(180000);
	var win, root, collection, chat;

	before(async function () {
		win = await loadZoteroPane();
		win.resizeTo(1440, 900);
	});

	after(function () {
		Zotero.Prefs.clear('browser.theme.toolbar-theme', true);
		win.close();
	});

	beforeEach(async function () {
		root = await getTempDirectory();
		await Ahafrog.Projects.setRoot(root);
		collection = await createDataObject('collection', { name: 'Surfaces Project' });
		sinon.stub(Ahafrog.AI.Provider, 'isConfigured').resolves(true);
		chat = sinon.stub(Ahafrog.AI.Provider, 'chat');
	});

	afterEach(async function () {
		sinon.restore();
		for (let tab of [...win.Zotero_Tabs._tabs]) {
			if (['office', 'draw', 'canvas'].includes(tab.type)) {
				win.Zotero_Tabs.close(tab.id);
			}
		}
		await Zotero.Promise.delay(300);
		await collection.eraseTx();
		await Zotero.SyncedSettings.set(Zotero.Libraries.userLibraryID, 'ahafrogProjects', {});
		Zotero.Prefs.clear('ahafrog.workspaceRoot');
	});

	async function waitFor(fn, what, tries = 100) {
		for (let i = 0; i < tries; i++) {
			let value = await fn();
			if (value) {
				return value;
			}
			await Zotero.Promise.delay(100);
		}
		throw new Error('timed out waiting for ' + what);
	}

	/**
	 * Light and dark captures of the window for review, when AF_SNAPSHOT_DIR
	 * is set (same as uiSnapshotTest).
	 */
	async function shoot(name) {
		let dir = Services.env.get('AF_SNAPSHOT_DIR');
		if (!dir) {
			return;
		}
		await IOUtils.makeDirectory(dir, { createAncestors: true, ignoreExisting: true });
		for (let [scheme, value] of [['light', 1], ['dark', 0]]) {
			Zotero.Prefs.set('browser.theme.toolbar-theme', value, true);
			await Zotero.Promise.delay(900);
			let canvas = win.document.createElementNS('http://www.w3.org/1999/xhtml', 'canvas');
			canvas.width = win.innerWidth;
			canvas.height = win.innerHeight;
			canvas.getContext('2d').drawWindow(win, 0, 0, canvas.width, canvas.height, 'rgb(255,255,255)', 0x04 | 0x02);
			let url = canvas.toDataURL('image/png');
			let bytes = Uint8Array.from(atob(url.split(',')[1]), c => c.charCodeAt(0));
			await IOUtils.write(PathUtils.join(dir, `ai-${name}-${scheme}.png`), bytes);
		}
		Zotero.Prefs.clear('browser.theme.toolbar-theme', true);
	}

	async function paperInProject(title, abstract) {
		let item = await createDataObject('item', { title });
		item.setField('abstractNote', abstract);
		item.setField('date', '2014');
		item.setCreators([{ firstName: 'Kyunghyun', lastName: 'Cho', creatorType: 'author' }]);
		await item.saveTx();
		await item.addToCollection(collection.id);
		await item.saveTx();
		return item;
	}

	// -- Documents: insertAsRevision --

	describe("Office.insertAsRevision", function () {
		const P1 = 'Sleep helps memory consolidation.';

		async function openDoc() {
			let instance = await Ahafrog.Office.create(collection, 'doc', 'Chapter', win);
			await instance.whenLoaded();
			let [first] = await instance.call('paragraphs');
			await instance.call('setText', { paragraphId: first.id, text: P1 });
			return instance;
		}

		async function texts(instance) {
			return (await instance.call('paragraphs')).map(p => p.text).filter(Boolean);
		}

		it("should land as a pending revision that changes the text only on accept", async function () {
			let instance = await openDoc();
			let item = await paperInProject('Learning phrase representations', 'RNN encoder-decoder.');
			let rev = await Ahafrog.Office.insertAsRevision({
				file: instance.file,
				collection,
				text: 'A paraphrased sentence about consolidation.',
				citation: { text: '(Cho, 2014)', itemKeys: [item.key], libraryID: item.libraryID },
				where: 'end',
				kind: 'paraphrase',
				window: win,
			});
			assert.equal(rev.status, 'pending');
			assert.equal(rev.author, 'ai');
			assert.deepEqual(await texts(instance), [P1], 'nothing inserted yet');
			let panel = instance.reviewPanel;
			assert.isTrue(panel.isOpen(), 'the review panel shows it');
			await waitFor(() => panel.root.querySelector(`.office-review-item[data-id="${rev.id}"]`), 'card');
			await shoot('doc-insert');

			assert.isTrue(await instance.review.accept(rev.id));
			assert.deepEqual(await texts(instance), [P1, 'A paraphrased sentence about consolidation. (Cho, 2014)']);
			let cites = await instance.call('citations');
			assert.lengthOf(cites, 1, 'the citation is a real citation range');
			assert.deepEqual(cites[0].itemKeys, [item.key]);
			assert.equal(cites[0].text, '(Cho, 2014)');
		});

		it("should insert at the caret, and leave the text alone when rejected", async function () {
			let instance = await openDoc();
			let [p] = await instance.call('paragraphs');
			await instance.call('select', { paragraphId: p.id, start: 5, end: 5 });
			let rev = await Ahafrog.Office.insertAsRevision({ instance, html: '<p>First <b>line</b></p><p>Second</p>' });
			assert.equal(rev.after, '\nFirst line\nSecond', 'HTML arrives as paragraphs of text');
			assert.isTrue(await instance.review.reject(rev.id));
			assert.deepEqual(await texts(instance), [P1]);
			let again = await Ahafrog.Office.insertAsRevision({ instance, text: 'Kept.' });
			await instance.review.accept(again.id);
			assert.deepEqual(await texts(instance), [P1, 'Kept.']);
		});
	});

	// -- Slides --

	describe("Slides", function () {
		const DECK = JSON.stringify({
			slides: [
				{ title: 'Sleep and memory', layout: 'title', bullets: ['Journal club'], notes: 'Welcome.' },
				{ title: 'Background', bullets: ['Replay during NREM', 'Spindles [1]'], notes: 'Context.' },
				{ title: 'Open questions', bullets: ['Causality?'], notes: '' },
			],
		});

		async function openDeck() {
			let instance = await Ahafrog.Office.create(collection, 'slides', 'Talk', win);
			await instance.whenLoaded();
			return instance;
		}

		async function deck(instance) {
			return instance.call('slidesDescribe');
		}

		it("should propose slides from an outline and add only the accepted ones, in outline order", async function () {
			chat.resolves(DECK);
			let instance = await openDeck();
			let before = await deck(instance);
			assert.lengthOf(before.pages, 1);
			let proposals = await Ahafrog.Office.Slides.outline(instance, { prompt: 'A talk on sleep', count: 3 });
			assert.lengthOf(proposals, 3);
			assert.isTrue(proposals.every(p => p.status == 'pending' && p.kind == 'slide-new'));
			assert.lengthOf((await deck(instance)).pages, 1, 'nothing added before accepting');
			let panel = instance.proposals;
			assert.isTrue(panel.isOpen());
			assert.lengthOf(panel.root.querySelectorAll('.af-slide-preview'), 3, 'each slide is previewed');
			await shoot('slides-outline');

			// Accept the second before the first: the deck still follows the outline
			assert.isTrue(await panel.accept(proposals[1].id));
			assert.isTrue(await panel.accept(proposals[0].id));
			assert.isTrue(await panel.reject(proposals[2].id));
			let after = await deck(instance);
			assert.lengthOf(after.pages, 3, 'exactly the two accepted slides were added');
			let titles = after.pages.map(p => p.elements.find(el => el.role == 'title')?.text);
			assert.deepEqual(titles.slice(1), ['Sleep and memory', 'Background']);
			assert.equal(after.pages[2].notes, 'Context.', 'speaker notes come with the slide');

			// The decisions are kept in the file and come back with it
			await instance.flush();
			let json = await Ahafrog.Office.Review.readFromFile(instance.file);
			let stored = JSON.parse(json);
			assert.equal(stored.kind, 'slides');
			assert.deepEqual(stored.proposals.map(p => p.status), ['accepted', 'accepted', 'rejected']);

			// And the speaker notes reach PowerPoint's notes
			let reader = Cc['@mozilla.org/libjar/zip-reader;1'].createInstance(Ci.nsIZipReader);
			reader.open(Zotero.File.pathToFile(instance.file));
			let notesParts = [];
			let entries = reader.findEntries('ppt/notesSlides/*.xml');
			while (entries.hasMore()) {
				notesParts.push(entries.getNext());
			}
			let notesText = notesParts.map(e => Zotero.File.getContents(reader.getInputStream(e), 'utf-8')).join('');
			reader.close();
			assert.include(notesText, 'Context.');
		});

		it("should propose text, notes and a theme per slide, applying each only on accept", async function () {
			let instance = await openDeck();
			let start = await deck(instance);
			let title = start.pages[0].elements.find(el => el.text);
			chat.resolves(JSON.stringify([{ id: title.id, text: 'Talk, polished' }]));
			let [polish] = await Ahafrog.Office.Slides.rewriteSlide(instance, 'polish');
			assert.equal(polish.data.before, title.text);
			assert.equal((await deck(instance)).pages[0].elements.find(el => el.id == title.id).text, title.text,
				'pending: the slide is unchanged');

			chat.resolves(JSON.stringify([{ slide: 1, notes: 'Say hello and state the question.' }]));
			let [notes] = await Ahafrog.Office.Slides.speakerNotes(instance);
			let [theme] = await Ahafrog.Office.Slides.proposeTheme(instance, 'matcha');
			await shoot('slides-edits');

			assert.isTrue(await instance.proposals.accept(polish.id));
			assert.isTrue(await instance.proposals.accept(notes.id));
			let now = await deck(instance);
			assert.equal(now.pages[0].elements.find(el => el.id == title.id).text, 'Talk, polished');
			assert.equal(now.pages[0].notes, 'Say hello and state the question.');
			assert.equal(now.pages[0].background, '#ffffff', 'the theme is still only proposed');
			assert.isTrue(await instance.proposals.accept(theme.id));
			assert.equal((await deck(instance)).pages[0].background.toLowerCase(), '#f6f9ee');
		});

		it("should undo the last accepted change, back to pending, from the panel and from ⌘Z", async function () {
			let instance = await openDeck();
			let title = (await deck(instance)).pages[0].elements.find(el => el.text);
			let original = title.text;
			chat.resolves(JSON.stringify([{ id: title.id, text: 'Polished' }]));
			let [p] = await Ahafrog.Office.Slides.rewriteSlide(instance, 'polish');
			let panel = instance.proposals;
			assert.isTrue(await panel.accept(p.id));
			let text = async () => (await deck(instance)).pages[0].elements.find(el => el.id == title.id).text;
			assert.equal(await text(), 'Polished');

			let undo = panel.root.querySelector('.office-review-undo');
			assert.ok(undo, 'the most recent accepted change offers Undo');
			assert.isTrue(await panel.undo(p.id));
			assert.equal(await text(), original, 'the deck is back as it was');
			assert.equal(panel.get(p.id).status, 'pending', 'still there to accept again');

			// ⌘Z right after accepting does the same
			assert.isTrue(await panel.accept(p.id));
			let cw = instance._iframe.contentWindow;
			cw.dispatchEvent(new cw.KeyboardEvent('keydown', {
				key: 'z', metaKey: Zotero.isMac, ctrlKey: !Zotero.isMac, bubbles: true, cancelable: true
			}));
			for (let i = 0; i < 30 && panel.get(p.id).status != 'pending'; i++) {
				await Zotero.Promise.delay(100);
			}
			assert.equal(panel.get(p.id).status, 'pending');
			assert.equal(await text(), original);
		});

		it("should edit speaker notes under the slide and save them into the .pptx", async function () {
			let instance = await openDeck();
			let doc = instance._iframe.contentWindow.document;
			let pane = doc.querySelector('.af-slide-notes');
			assert.ok(pane, 'the notes pane is under the slide');
			let app = doc.getElementById('app').getBoundingClientRect();
			assert.isAtMost(app.bottom, pane.getBoundingClientRect().top + 1, 'the slide does not run under it');
			await shoot('slides-notes');
			let append = [...doc.querySelectorAll('*')].find(el => el.children.length == 0 && /Append Slide/.test(el.textContent));
			// The whole slide is in view and centred, not run off the right edge
			await Zotero.Promise.delay(1600);
			let v = await instance.call('slidesView');
			assert.isAtMost(v.page.width * v.scale, v.canvasWidth, 'the slide fits the width');
			assert.isAtMost(v.page.height * v.scale, v.canvasHeight, 'and the height');
			let centredX = (v.sceneWidth - v.page.width) / 2 - (v.canvasWidth / v.scale - v.page.width) / 2;
			assert.approximately(v.scrollX, centredX, 2, 'centred');

			let pageId = await instance.call('slidesTypeNotes', { text: 'Open with the sleep diary result.' });
			assert.ok(pageId);
			assert.equal((await deck(instance)).pages[0].notes, 'Open with the sleep diary result.');
			await Zotero.Promise.delay(800);
			await instance.flush();
			let reader = Cc['@mozilla.org/libjar/zip-reader;1'].createInstance(Ci.nsIZipReader);
			reader.open(Zotero.File.pathToFile(instance.file));
			let text = '';
			let entries = reader.findEntries('ppt/notesSlides/*.xml');
			while (entries.hasMore()) {
				text += Zotero.File.getContents(reader.getInputStream(entries.getNext()), 'utf-8');
			}
			reader.close();
			assert.include(text, 'Open with the sleep diary result.');
		});

		it("should refuse to undo once the deck was edited past the change", async function () {
			let instance = await openDeck();
			let start = await deck(instance);
			let title = start.pages[0].elements.find(el => el.text);
			chat.resolves(JSON.stringify([{ id: title.id, text: 'Polished' }]));
			let [p] = await Ahafrog.Office.Slides.rewriteSlide(instance, 'polish');
			assert.isTrue(await instance.proposals.accept(p.id));
			// The user's own edit afterwards must survive
			await instance.call('slidesApply', { ops: [{ op: 'setNotes', pageId: start.pages[0].id, notes: 'Mine' }] });
			assert.isFalse(await instance.proposals.undo(p.id));
			assert.equal(instance.proposals.get(p.id).status, 'accepted');
			assert.equal((await deck(instance)).pages[0].notes, 'Mine');
		});

		it("should mark a text proposal as conflicting when the slide changed since", async function () {
			let instance = await openDeck();
			let title = (await deck(instance)).pages[0].elements.find(el => el.text);
			chat.resolves(JSON.stringify([{ id: title.id, text: 'Shorter' }]));
			let [p] = await Ahafrog.Office.Slides.rewriteSlide(instance, 'shorten');
			// The user edits the box first
			await instance.call('slidesApply', { ops: [{ op: 'setText', pageId: p.data.pageId, elementId: title.id, text: 'Edited by me' }] });
			assert.isFalse(await instance.proposals.accept(p.id));
			assert.isTrue(instance.proposals.get(p.id).conflict);
			assert.equal(instance.proposals.get(p.id).status, 'pending');
			assert.equal((await deck(instance)).pages[0].elements.find(el => el.id == title.id).text, 'Edited by me');
		});

		it("should ground a group-meeting report in the project's papers with a references slide", async function () {
			let item = await paperInProject('Sleep spindles and memory', 'Spindles predict overnight memory gains.');
			let instance = await openDeck();
			let ask = sinon.stub(instance.proposals, 'ask').resolves('sleep spindles');
			chat.callsFake(async ({ messages }) => {
				assert.include(messages[1].content, 'Sleep spindles and memory', 'the papers are in the prompt');
				return JSON.stringify({ slides: [
					{ title: 'Spindles', layout: 'title', bullets: ['Group meeting'] },
					{ title: 'Finding', bullets: ['Spindles predict gains [1]'] },
				] });
			});
			let proposals = await Ahafrog.Office.Slides.groupReport(instance);
			assert.isTrue(ask.called);
			assert.lengthOf(proposals, 3, 'two slides and the references');
			let refs = proposals[2];
			assert.equal(refs.data.spec.layout, 'references');
			assert.deepEqual(refs.data.cites.map(c => c.key), [item.key]);
			assert.include(refs.data.spec.bullets[0], '[1]');
			assert.lengthOf((await deck(instance)).pages, 1, 'nothing added yet');
		});
	});

	// -- Drawings --

	describe("Drawings", function () {
		const MODEL_SVG = '```svg\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 200" onload="alert(1)">'
			+ '<script>alert(2)</script>'
			+ '<style>@import url(https://evil.example/x.css);</style>'
			+ '<rect x="10" y="10" width="120" height="60" fill="#7FB9E6" onclick="alert(3)"/>'
			+ '<rect x="200" y="10" width="120" height="60" style="fill:url(https://evil.example/p.svg)"/>'
			+ '<text x="20" y="45" font-size="16" fill="#1E2430">Recruit</text>'
			+ '<image href="https://evil.example/a.png" x="0" y="0" width="10" height="10"/>'
			+ '<use href="https://evil.example/s.svg#x"/>'
			+ '<foreignObject><div xmlns="http://www.w3.org/1999/xhtml">x</div></foreignObject>'
			+ '<a href="javascript:alert(4)"><circle cx="5" cy="5" r="3"/></a>'
			+ '</svg>\n```';

		it("should strip scripts, handlers and external references from model SVG", function () {
			let clean = Ahafrog.AF.SVG.sanitize(MODEL_SVG);
			assert.ok(clean);
			for (let bad of ['script', 'onload', 'onclick', 'evil.example', 'foreignObject', 'javascript:', '<style', '<a ']) {
				assert.notInclude(clean, bad);
			}
			assert.include(clean, 'Recruit', 'the drawing itself stays');
			assert.include(clean, '#7FB9E6');
			assert.include(clean, 'fill="#c3ccd9"', 'a stripped fill falls back to the neutral, not black');
			assert.include(Ahafrog.AF.SVG.sanitize('<svg viewBox="0 0 10 10"><use href="#icon:mouse" x="1" y="1" width="5" height="5"/></svg>'),
				'#icon:mouse', 'in-document references stay');
			assert.isNull(Ahafrog.AF.SVG.sanitize('no drawing here'));
			assert.isNull(Ahafrog.AF.SVG.sanitize('<svg><script>x</script></svg>'), 'nothing left to draw');
		});

		it("should show a figure as a ghost and insert it as one group only on accept", async function () {
			chat.resolves(MODEL_SVG);
			let instance = await Ahafrog.Draw.create(collection, 'Figure', win);
			await instance.ready;
			await waitFor(() => instance.call('count').then(n => n === 0), 'empty drawing');
			let [p] = await Ahafrog.Draw.AI.figure(instance, 'a flowchart');
			assert.equal(p.status, 'pending');
			assert.notInclude(p.data.svg, 'script');
			assert.equal(await instance.call('count'), 0, 'nothing in the drawing yet');
			let ghostDoc = instance._iframe.contentWindow.document;
			await waitFor(() => ghostDoc.getElementById('af-ai-preview'), 'ghost layer');
			assert.notInclude(await instance.call('svg'), 'af-ai-preview', 'the ghost is never saved');
			assert.ok(instance.ai.root.querySelector('img.af-draw-preview'), 'previewed as an image');
			await shoot('draw-figure');

			assert.isTrue(await instance.ai.accept(p.id));
			assert.equal(await instance.call('count'), 1, 'exactly one group');
			assert.isNull(ghostDoc.getElementById('af-ai-preview'), 'the ghost is gone');
			let svg = await instance.call('svg');
			assert.include(svg, 'Recruit');
			for (let bad of ['<script', 'onclick', 'evil.example']) {
				assert.notInclude(svg, bad);
			}
			await instance.flush();
			assert.include(await IOUtils.readUTF8(instance.file), 'Recruit', 'saved to the .svg');
		});

		it("should propose an improvement of the selection and a caption, and drop rejected ones", async function () {
			chat.resolves('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="50" height="50" fill="#F4D77A"/></svg>');
			let instance = await Ahafrog.Draw.create(collection, 'Improve', win);
			await instance.ready;
			let [first] = await Ahafrog.Draw.AI.figure(instance, 'a box');
			await instance.ai.accept(first.id);
			let { selection } = await instance.call('describe');
			assert.ok(selection, 'the inserted group is selected');

			chat.resolves('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="50" height="50" fill="#B7C96A"/><text x="5" y="30">A</text></svg>');
			let [better] = await Ahafrog.Draw.AI.improveSelection(instance, { instruction: 'recolour' });
			assert.equal(better.data.targetId, selection.id);
			assert.notInclude(await instance.call('svg'), '#B7C96A', 'pending: unchanged');

			chat.resolves('Figure 1. A box.');
			let [caption] = await Ahafrog.Draw.AI.caption(instance);
			assert.isTrue(await instance.ai.reject(caption.id));
			assert.isTrue(await instance.ai.accept(better.id));
			let svg = await instance.call('svg');
			assert.include(svg, '#B7C96A');
			assert.notInclude(svg, '#F4D77A', 'the selection was replaced, not duplicated');
			assert.notInclude(svg, 'Figure 1. A box.', 'the rejected caption was never added');
			assert.equal(await instance.call('count'), 1);
		});
	});

	// -- Canvas --

	describe("Canvas", function () {
		async function openBoard() {
			let file = await Ahafrog.Canvas.Files.create(collection, 'Board');
			let instance = await Ahafrog.Canvas.open({ file, collection, window: win });
			assert.isTrue(await instance.whenReady(), 'canvas ready');
			let ids = [];
			for (let text of ['Sleep spindles predict recall', 'Replay in hippocampus', 'REM and creativity']) {
				ids.push((await instance.call('addNote', { text })).id);
			}
			return { instance, ids };
		}

		it("should cluster and link only what is accepted", async function () {
			let { instance, ids } = await openBoard();
			let base = await instance.call('count');
			chat.resolves(JSON.stringify([{ title: 'Memory', notes: [1, 2] }, { title: 'Alone', notes: [3] }]));
			let groups = await Ahafrog.Canvas.AI.cluster(instance);
			assert.lengthOf(groups, 1, 'a one-note group is not proposed');
			assert.deepEqual(groups[0].data.ids, [ids[0], ids[1]]);
			assert.equal((await instance.call('count')).groups, base.groups, 'no group before accepting');
			assert.isTrue(instance.ai.isOpen());
			await shoot('canvas-cluster');
			assert.isTrue(await instance.ai.accept(groups[0].id));
			assert.equal((await instance.call('count')).groups, base.groups + 1);

			chat.resolves(JSON.stringify([{ from: 1, to: 3, label: 'contrasts' }, { from: 2, to: 3, label: 'leads to' }, { from: 1, to: 1 }]));
			let links = await Ahafrog.Canvas.AI.links(instance);
			assert.lengthOf(links, 2, 'self-links are dropped');
			assert.equal((await instance.call('count')).connectors, base.connectors);
			await instance.ai.accept(links[0].id);
			await instance.ai.reject(links[1].id);
			assert.equal((await instance.call('count')).connectors, base.connectors + 1, 'exactly the accepted link');
		});

		it("should summarize the selection and propose research questions as notes", async function () {
			let { instance, ids } = await openBoard();
			let base = await instance.call('count');
			await instance.call('select', { ids: [ids[0], ids[1]] });
			chat.resolves('Memory\n- spindles\n- replay');
			let [summary] = await Ahafrog.Canvas.AI.summarize(instance);
			assert.include(summary.data.text, 'spindles');
			chat.resolves(JSON.stringify([{ question: 'Do spindles cause recall?', why: 'only correlational' }, { question: 'Q2' }]));
			let questions = await Ahafrog.Canvas.AI.questions(instance);
			assert.lengthOf(questions, 2);
			assert.equal((await instance.call('count')).notes, base.notes, 'nothing added yet');
			await instance.ai.accept(summary.id);
			await instance.ai.accept(questions[0].id);
			await instance.ai.reject(questions[1].id);
			assert.equal((await instance.call('count')).notes, base.notes + 2);
			let board = await instance.call('describe');
			assert.ok(board.nodes.some(n => n.text.includes('Do spindles cause recall?')));
			assert.notOk(board.nodes.some(n => n.text.includes('Q2')));
		});

		it("should build a mind map of the project's papers branch by branch, with citations", async function () {
			await paperInProject('Sleep spindles and memory', 'Spindles predict overnight memory gains.');
			let { instance } = await openBoard();
			let base = await instance.call('count');
			chat.resolves(JSON.stringify({
				center: 'Sleep and memory',
				branches: [
					{ title: 'Spindles', points: [{ text: 'predict gains', papers: [1] }] },
					{ title: 'Open', points: [{ text: 'causality', papers: [] }] },
				],
			}));
			let branches = await Ahafrog.Canvas.AI.mindmap(instance);
			assert.lengthOf(branches, 2);
			assert.include(branches[0].data.text, '(Cho, 2014)', 'points cite their papers');
			assert.equal((await instance.call('count')).notes, base.notes);
			await instance.ai.accept(branches[0].id);
			let one = await instance.call('count');
			assert.equal(one.notes, base.notes + 2, 'centre + the branch');
			assert.equal(one.connectors, base.connectors + 1);
			await instance.ai.accept(branches[1].id);
			let two = await instance.call('count');
			assert.equal(two.notes, base.notes + 3, 'the centre is reused');
			assert.equal(two.connectors, base.connectors + 2);
		});
	});
});
