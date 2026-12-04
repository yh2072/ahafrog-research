"use strict";

describe("Ahafrog.ChapterSplit", function () {
	this.timeout(60000);

	async function makeBook(filename, title = 'A Book of Tests') {
		let book = await createDataObject('item', { itemType: 'book', title });
		let pdf = await importFileAttachment(filename, { parentID: book.id });
		return { book, pdf };
	}

	async function pageCount(item) {
		let source = await Zotero.PDFWorker.readChapterSource(await item.getFilePathAsync(), 'getOutline');
		return source;
	}

	function chaptersOf(book) {
		return Zotero.Items.get(book.getAttachments())
			.filter(a => Ahafrog.ChapterSplit.provenance(a))
			.sort((a, b) => Ahafrog.ChapterSplit.provenance(a).index - Ahafrog.ChapterSplit.provenance(b).index);
	}

	describe("deciding the chapters", function () {
		it("should look through a single bookmark that wraps the whole book", function () {
			let chapters = Ahafrog.ChapterSplit.chaptersFromOutline({
				pageCount: 30,
				outline: [{ title: 'The Book', pageIndex: 0, items: [
					{ title: 'One', pageIndex: 0, items: [] },
					{ title: 'Two', pageIndex: 10, items: [{ title: '2.1', pageIndex: 12, items: [] }] },
					{ title: 'Three', pageIndex: 20, items: [] },
				] }],
			});
			assert.deepEqual(chapters.map(c => [c.title, c.start, c.end]),
				[['One', 0, 9], ['Two', 10, 19], ['Three', 20, 29]]);
		});

		it("should not cut twice at one page, and keep bookmarks in page order", function () {
			let chapters = Ahafrog.ChapterSplit.chaptersFromOutline({
				pageCount: 12,
				outline: [
					{ title: 'B', pageIndex: 6, items: [] },
					{ title: 'A', pageIndex: 2, items: [] },
					{ title: 'A again', pageIndex: 2, items: [] },
					{ title: 'A link', pageIndex: null, items: [] },
				],
			}, { frontMatterTitle: 'Front' });
			assert.deepEqual(chapters.map(c => [c.title, c.start, c.end]),
				[['Front', 0, 1], ['A', 2, 5], ['B', 6, 11]]);
		});

		it("should not call one bookmark a division into chapters", function () {
			assert.isNull(Ahafrog.ChapterSplit.chaptersFromOutline({
				pageCount: 10,
				outline: [{ title: 'Only', pageIndex: 0, items: [] }],
			}));
			assert.isNull(Ahafrog.ChapterSplit.chaptersFromOutline({ pageCount: 10, outline: [] }));
		});

		it("should read Chinese chapter openers and ignore running heads", function () {
			let page = (lines, body = 10) => ({ lines, bodyFontSize: body });
			let chapters = Ahafrog.ChapterSplit.chaptersFromHeadings({
				pageCount: 6,
				pages: [
					page([{ text: '第一章 绪论', fontSize: 20 }]),
					// A running head says the same in body size
					page([{ text: '第一章 绪论 3', fontSize: 9 }, { text: '正文', fontSize: 10 }]),
					page([{ text: '第二章', fontSize: 10 }, { text: '方法', fontSize: 22 }]),
					page([{ text: '正文', fontSize: 10 }]),
					// A cross-reference back to an earlier chapter, set large
					page([{ text: '第一章 绪论', fontSize: 20 }]),
					page([{ text: '第十二章 结论', fontSize: 20 }]),
				],
			});
			assert.deepEqual(chapters.map(c => [c.title, c.start, c.end]),
				[['第一章 绪论', 0, 1], ['第二章 方法', 2, 4], ['第十二章 结论', 5, 5]]);
		});

		it("should name files by number and title, safely", function () {
			assert.equal(Ahafrog.ChapterSplit.fileName(3, 'Chapter 3: Results / Discussion', 12),
				'03-Chapter 3 Results Discussion.pdf');
			assert.equal(Ahafrog.ChapterSplit.fileName(7, 'x', 120), '007-x.pdf');
		});
	});

	describe("the item menu", function () {
		it("should offer a book and its PDF, but not an article or a chapter already cut", async function () {
			let { book, pdf } = await makeBook('book_chapters_flat.pdf');
			assert.isTrue(Ahafrog.ChapterSplit.canSplit(book));
			assert.isTrue(Ahafrog.ChapterSplit.canSplit(pdf));

			let article = await createDataObject('item', { itemType: 'journalArticle' });
			await importFileAttachment('book_chapters_flat.pdf', { parentID: article.id });
			assert.isFalse(Ahafrog.ChapterSplit.canSplit(article));

			await Ahafrog.ChapterSplit.split(await Ahafrog.ChapterSplit.plan(book));
			let [chapter] = chaptersOf(book);
			assert.isFalse(Ahafrog.ChapterSplit.canSplit(chapter));
			// The book's own PDF is still the one it resolves to
			assert.equal(Ahafrog.ChapterSplit.resolve(book).attachment.id, pdf.id);
		});
	});

	describe("a book with a multi-level outline", function () {
		it("should split at the top level, keep the front matter and page labels", async function () {
			let { book, pdf } = await makeBook('book_chapters_multilevel.pdf');
			let plan = await Ahafrog.ChapterSplit.plan(book);
			assert.equal(plan.method, 'outline');
			assert.equal(plan.pageCount, 14);
			assert.deepEqual(plan.chapters.map(c => [c.title, c.start, c.end]), [
				[Zotero.ftl.formatValueSync('chapter-split-front-matter'), 0, 1],
				['Preface', 2, 2],
				['Chapter 1 Origins', 3, 6],
				['Chapter 2 Methods', 7, 9],
				['Chapter 3 Results', 10, 12],
				['Index', 13, 13],
			]);
			assert.equal(Ahafrog.ChapterSplit.pageLabel(plan.pageLabels, 2), 'iii');
			assert.equal(Ahafrog.ChapterSplit.pageLabel(plan.pageLabels, 3), '1');

			let { created } = await Ahafrog.ChapterSplit.split(plan);
			assert.lengthOf(created, 6);
			let chapters = chaptersOf(book);
			assert.deepEqual(chapters.map(c => c.getField('title')), [
				'01-' + Zotero.ftl.formatValueSync('chapter-split-front-matter'),
				'02-Preface',
				'03-Chapter 1 Origins',
				'04-Chapter 2 Methods',
				'05-Chapter 3 Results',
				'06-Index',
			]);
			let ch1 = chapters[2];
			assert.equal(PathUtils.filename(await ch1.getFilePathAsync()), '03-Chapter 1 Origins.pdf');
			assert.equal(ch1.parentItemID, book.id);

			// The file holds exactly the chapter's pages, without the book's bookmarks
			let cut = await pageCount(ch1);
			assert.equal(cut.pageCount, 4);
			assert.deepEqual(cut.outline, []);

			// Back to the book and its pages
			let provenance = Ahafrog.ChapterSplit.provenance(ch1);
			assert.include(provenance, {
				source: pdf.key, book: book.key, start: 3, end: 6,
				firstPage: '1', lastPage: '4', method: 'outline',
			});
			assert.include(ch1.getNote(), 'A Book of Tests');
			assert.include(ch1.relatedItems, pdf.key);
			assert.include(pdf.relatedItems, ch1.key);
			let events = await Ahafrog.AI.Ledger.lineage(`item:${ch1.key}`);
			assert.isTrue(events.some(e => e.action == 'split' && e.inputs.includes(`item:${pdf.key}#p4`)));
		});

		it("should leave chapters already cut alone when run again", async function () {
			let { book } = await makeBook('book_chapters_multilevel.pdf');
			await Ahafrog.ChapterSplit.split(await Ahafrog.ChapterSplit.plan(book));
			let again = await Ahafrog.ChapterSplit.split(await Ahafrog.ChapterSplit.plan(book));
			assert.lengthOf(again.created, 0);
			assert.lengthOf(again.skipped, 6);
			assert.lengthOf(chaptersOf(book), 6);
		});
	});

	describe("a book whose top level is its parts", function () {
		it("should split into the chapters under the parts, not the parts", async function () {
			let { book } = await makeBook('book_chapters_parts.pdf', 'An Edited Volume');
			let plan = await Ahafrog.ChapterSplit.plan(book);
			assert.equal(plan.method, 'outline');
			// Each part's divider page goes with its first chapter; the
			// authors after the bullet are not part of the title
			assert.deepEqual(plan.chapters.map(c => [c.title, c.start, c.end]), [
				['Contents', 0, 0],
				['1 Minds', 1, 4],
				['2 Bodies', 5, 6],
				['3 Schools', 7, 9],
				['Index', 10, 10],
			]);
			await Ahafrog.ChapterSplit.split(plan);
			let chapters = chaptersOf(book);
			assert.equal(chapters[1].getField('title'), '02-1 Minds');
			assert.equal((await pageCount(chapters[1])).pageCount, 4);
		});

		it("should know a part by its title or by chapters under it", function () {
			let chapters = Ahafrog.ChapterSplit.chaptersFromOutline({
				pageCount: 40,
				outline: [
					{ title: '第一部分 基础', pageIndex: 0, items: [
						{ title: '第一章 绪论', pageIndex: 1, items: [] },
						{ title: '第二章 方法', pageIndex: 10, items: [] },
					] },
					// No part-like title, but numbered chapters under it
					{ title: 'Applications', pageIndex: 20, items: [
						{ title: '3. Schools', pageIndex: 21, items: [] },
						{ title: '4. Work', pageIndex: 30, items: [] },
					] },
				],
			});
			assert.deepEqual(chapters.map(c => [c.title, c.start, c.end]), [
				['第一章 绪论', 0, 9],
				['第二章 方法', 10, 19],
				['3. Schools', 20, 29],
				['4. Work', 30, 39],
			]);
		});
	});

	describe("a book with a one-level outline", function () {
		it("should split at every bookmark with no front matter", async function () {
			let { book, pdf } = await makeBook('book_chapters_flat.pdf', 'Flat Book');
			// Started from the PDF rather than the book
			let plan = await Ahafrog.ChapterSplit.plan(pdf);
			assert.equal(plan.method, 'outline');
			assert.deepEqual(plan.chapters.map(c => [c.title, c.start, c.end]),
				[['Chapter 1 First', 0, 2], ['Chapter 2 Second', 3, 5], ['Chapter 3 Third', 6, 8]]);
			await Ahafrog.ChapterSplit.split(plan);
			let chapters = chaptersOf(book);
			assert.deepEqual(chapters.map(c => c.getField('title')),
				['01-Chapter 1 First', '02-Chapter 2 Second', '03-Chapter 3 Third']);
			for (let chapter of chapters) {
				assert.equal((await pageCount(chapter)).pageCount, 3);
			}
		});
	});

	describe("a book without an outline", function () {
		it("should find chapters from their opening pages, past running heads and the contents", async function () {
			let { book } = await makeBook('book_chapters_headings.pdf', 'A Book Without Bookmarks');
			let plan = await Ahafrog.ChapterSplit.plan(book);
			assert.equal(plan.method, 'headings');
			assert.deepEqual(plan.chapters.map(c => [c.title, c.start, c.end]), [
				[Zotero.ftl.formatValueSync('chapter-split-front-matter'), 0, 1],
				['CHAPTER 1 Beginnings', 2, 4],
				['Chapter 2 Middles', 5, 7],
				['CHAPTER 3 Endings', 8, 10],
			]);
			await Ahafrog.ChapterSplit.split(plan);
			let chapters = chaptersOf(book);
			assert.lengthOf(chapters, 4);
			assert.equal(Ahafrog.ChapterSplit.provenance(chapters[1]).method, 'headings');
		});

		it("should say there is no chapter information instead of guessing", async function () {
			let { book } = await makeBook('book_no_chapters.pdf', 'An Essay');
			let plan = await Ahafrog.ChapterSplit.plan(book);
			assert.isNull(plan.chapters);

			let shown = [];
			let stub = sinon.stub(Ahafrog.AF.Dialog, 'show').callsFake(async (win, options) => {
				shown.push(options);
				return {};
			});
			try {
				let result = await Ahafrog.ChapterSplit.run(window, book);
				assert.isNull(result);
			}
			finally {
				stub.restore();
			}
			assert.lengthOf(shown, 1);
			assert.equal(shown[0].message, Zotero.ftl.formatValueSync('chapter-split-no-chapters'));
			assert.isFalse(shown[0].cancel !== false, 'an alert, not a question');
			assert.lengthOf(chaptersOf(book), 0);
		});
	});

	describe("the command", function () {
		it("should preview every chapter with its pages and split only on yes", async function () {
			let { book } = await makeBook('book_chapters_flat.pdf', 'Previewed');
			let win = window;
			let previews = [];
			let answer = null;
			let stub = sinon.stub(Ahafrog.AF.Dialog, 'show').callsFake(async (w, options) => {
				previews.push(options);
				return answer;
			});
			try {
				assert.isNull(await Ahafrog.ChapterSplit.run(win, book));
				assert.lengthOf(chaptersOf(book), 0, 'cancelled: nothing written');

				let rows = previews[0].content.querySelectorAll('.af-chapter-preview-row');
				assert.lengthOf(rows, 3);
				assert.equal(rows[1].querySelector('.af-chapter-preview-title').textContent, 'Chapter 2 Second');
				assert.include(rows[1].querySelector('.af-chapter-preview-pages').textContent, '4');
				assert.include(rows[1].querySelector('.af-chapter-preview-pages').textContent, '6');

				answer = {};
				let result = await Ahafrog.ChapterSplit.run(win, book);
				assert.lengthOf(result.created, 3);
			}
			finally {
				stub.restore();
			}
		});
	});

	describe("from the main window", function () {
		var win;

		before(async function () {
			win = await loadZoteroPane();
		});

		after(function () {
			win.close();
		});

		// The runner's own window has no ZoteroPane, so the step after the
		// split -- select the book, open its row -- only runs here
		it("should leave the book selected with its row open, and say nothing went wrong", async function () {
			let { book } = await makeBook('book_chapters_flat.pdf', 'Opened After');
			await win.ZoteroPane.collectionsView.selectLibrary(Zotero.Libraries.userLibraryID);
			await win.ZoteroPane.itemsView.waitForLoad();
			let shown = [];
			let stub = sinon.stub(Ahafrog.AF.Dialog, 'show').callsFake(async (w, options) => {
				shown.push(options);
				return {};
			});
			let result;
			try {
				result = await Ahafrog.ChapterSplit.run(win, book);
			}
			finally {
				stub.restore();
			}
			assert.lengthOf(shown, 1, 'only the preview: ' + shown.map(o => o.title + ': ' + o.message).join(' | '));
			assert.lengthOf(result.created, 3);
			let view = win.ZoteroPane.itemsView;
			assert.sameMembers(win.ZoteroPane.getSelectedItems(true), [book.id]);
			let row = view.getRowIndexByID(book.id);
			assert.isTrue(view.isContainerOpen(row));
			for (let chapter of result.created) {
				assert.isAbove(view.getRowIndexByID(chapter.id), row);
			}
		});
	});

	describe("AI insights on a chapter", function () {
		var book, chapters, prompts, stubs;

		beforeEach(async function () {
			({ book } = await makeBook('book_chapters_flat.pdf', 'Insightful Book'));
			await Ahafrog.ChapterSplit.split(await Ahafrog.ChapterSplit.plan(book));
			chapters = chaptersOf(book);
			prompts = [];
			stubs = [
				sinon.stub(Ahafrog.AI.Provider, 'chat').callsFake(async ({ messages }) => {
					let user = messages.find(m => m.role == 'user').content;
					prompts.push(typeof user == 'string' ? user : user.map(part => part.text || '').join(''));
					return 'The chapter argues something.';
				}),
				// The figures are read from the same attachment as the text;
				// no vision model in a test
				sinon.stub(Ahafrog.AI.MainFigures, 'buildContext').callsFake(async (items, options) => {
					prompts.figuresFrom = options.attachment || null;
					// The real buildContext always answers with figures and an
					// asset catalog; a stub that leaves them out tests a shape
					// the product never produces
					return {
						registerIn() {},
						figures: [],
						assetCatalog: [],
						vision: { parts: [], legend: '', hasFigures: false }
					};
				}),
				// Planning a database lookup would be a model call of its own
				sinon.stub(Ahafrog.AI.Connectors, 'consult').resolves([]),
			];
		});

		afterEach(function () {
			for (let stub of stubs) {
				stub.restore();
			}
		});

		it("should read the chapter's PDF, not the book's, and keep its insight apart", async function () {
			let chapter = chapters[1];
			let note = await Ahafrog.AI.Transformations.run(book, 'summary', { attachment: chapter, replaceExisting: true });
			assert.include(prompts[0], 'Chapter 2 Second');
			assert.notInclude(prompts[0], 'Chapter 1 First');
			assert.notInclude(prompts[0], 'Chapter 3 Third');
			assert.equal(prompts.figuresFrom, chapter);
			assert.equal(note.parentItemID, book.id);
			assert.equal(Ahafrog.AI.Context.getInsightSource(note), chapter.key);
			assert.include(note.getNote(), chapter.getDisplayTitle());

			// The whole book's summary is its own note, from the whole book
			let whole = await Ahafrog.AI.Transformations.run(book, 'summary', { replaceExisting: true });
			assert.notEqual(whole.id, note.id);
			assert.isNull(Ahafrog.AI.Context.getInsightSource(whole));
			assert.include(prompts[1], 'Chapter 1 First');
			assert.include(prompts[1], 'Chapter 3 Third');

			// Running the chapter's again replaces the chapter's, nothing else
			let again = await Ahafrog.AI.Transformations.run(book, 'summary', { attachment: chapter, replaceExisting: true });
			assert.equal(again.id, note.id);
			assert.isFalse(whole.deleted);
		});

		it("should answer Ask This Paper from the chapter only, in a conversation of its own", async function () {
			let chapter = chapters[1];
			let all = messages => messages.map(m => (typeof m.content == 'string'
				? m.content
				: m.content.map(part => part.text || '').join(''))).join('\n');
			let asked = [];
			stubs[0].callsFake(async ({ messages }) => {
				asked.push(all(messages));
				return 'An answer.';
			});

			let session = new Ahafrog.AI.Chat.Session({
				libraryID: book.libraryID, itemIDs: [book.id], attachmentID: chapter.id, scopeName: 'chapter',
			});
			session.parentItemID = book.id;
			await session.ask('What does it argue?');
			assert.include(asked[0], 'Chapter 2 Second');
			assert.notInclude(asked[0], 'Chapter 1 First');
			assert.notInclude(asked[0], 'Chapter 3 Third');
			assert.equal(prompts.figuresFrom, chapter);

			let whole = new Ahafrog.AI.Chat.Session({ libraryID: book.libraryID, itemIDs: [book.id], scopeName: 'book' });
			whole.parentItemID = book.id;
			await whole.ask('And the book?');
			assert.include(asked[asked.length - 1], 'Chapter 1 First');

			// Two histories: the chapter's conversation is not the book's
			assert.deepEqual(Ahafrog.AI.Sessions.notesForItem(book, { attachment: chapter }).map(n => n.id), [session.note.id]);
			assert.deepEqual(Ahafrog.AI.Sessions.notesForItem(book).map(n => n.id), [whole.note.id]);
			// and reopening the chapter's still reads the chapter
			let reopened = Ahafrog.AI.Chat.fromNote(session.note);
			assert.equal(reopened.attachmentID, chapter.id);
		});

		it("should list a chapter's insights when the chapter is selected, and the book's for the book", async function () {
			let chapter = chapters[2];
			let mine = await Ahafrog.AI.Transformations.run(book, 'summary', { attachment: chapter });
			let books = await Ahafrog.AI.Transformations.run(book, 'summary');
			let win = await loadZoteroPane();
			try {
				let pane = win.ZoteroPane.itemPane;
				let rail = pane.querySelector('ai-item-rail');
				let box = pane.querySelector('ai-insights-box');
				let listed = async () => {
					await box._forceRenderAll();
					return box.querySelectorAll('.ai-insights-row').length;
				};

				await win.ZoteroPane.selectItem(chapter.id);
				pane._syncAIRail(chapter);
				assert.isTrue(pane.aiRailAvailable, 'a chapter has the AI rail of its book');
				assert.equal(rail.item, book);
				assert.equal(box.attachment, chapter);
				assert.equal(await listed(), 1);

				await win.ZoteroPane.selectItem(book.id);
				pane._syncAIRail(book);
				assert.isNull(box.attachment);
				assert.equal(await listed(), 1);
				assert.notEqual(mine.id, books.id);

				// Ask This Paper follows the same part
				let chat = pane.querySelector('ai-chat-box');
				pane._syncAIRail(chapter);
				assert.equal(chat.attachment, chapter);
				await chat._forceRenderAll();
				assert.equal(chat.activeSession.attachmentID, chapter.id);
				pane._syncAIRail(book);
				assert.isNull(chat.attachment);
				await chat._forceRenderAll();
				assert.isNull(chat.activeSession.attachmentID);

				// In the reader, the open chapter decides, through the context pane
				let contextPane = win.document.querySelector('context-pane');
				let reader = sinon.stub(Zotero.Reader, 'getByTabID').returns({ itemID: chapter.id });
				try {
					contextPane._syncAIRail({ item: book, tabID: 'chapter-tab', tabType: 'reader' });
					assert.equal(contextPane.querySelector('ai-item-rail').attachment, chapter);
				}
				finally {
					reader.restore();
				}
			}
			finally {
				win.close();
			}
		});
	});

	describe("while the shared PDF worker is busy", function () {
		// A figure scan of a long book holds the shared worker for minutes;
		// before the split had a worker of its own, it waited behind it
		it("should split without waiting for the shared worker's queue", async function () {
			let { book } = await makeBook('book_chapters_flat.pdf', 'Busy Worker');
			let release;
			let started;
			let running = new Promise(resolve => started = resolve);
			// At the front, and waited for: the queue may still be busy with
			// earlier tests' background work, and the block has to be real
			let held = Zotero.PDFWorker._enqueue(() => new Promise((resolve) => {
				release = resolve;
				started();
			}), true);
			await running;
			let timeout;
			try {
				let result = await Promise.race([
					(async () => Ahafrog.ChapterSplit.split(await Ahafrog.ChapterSplit.plan(book)))(),
					new Promise((resolve, reject) => {
						timeout = setTimeout(() => reject(new Error('split waited for the shared worker')), 20000);
					}),
				]);
				assert.lengthOf(result.created, 3);
			}
			finally {
				clearTimeout(timeout);
				release();
				await held;
			}
		});

		it("should not start a second split of a book that is still being split", async function () {
			let { book } = await makeBook('book_chapters_flat.pdf', 'Clicked Twice');
			let answerPreview;
			let shown = [];
			let stub = sinon.stub(Ahafrog.AF.Dialog, 'show').callsFake(async (win, options) => {
				shown.push(options);
				if (shown.length == 1) {
					return new Promise(resolve => answerPreview = resolve);
				}
				return {};
			});
			try {
				let first = Ahafrog.ChapterSplit.run(window, book);
				while (!answerPreview) {
					await Zotero.Promise.delay(20);
				}
				assert.isNull(await Ahafrog.ChapterSplit.run(window, book));
				assert.equal(shown[1].message, Zotero.ftl.formatValueSync('chapter-split-busy'));
				answerPreview({});
				assert.lengthOf((await first).created, 3);
				assert.lengthOf(chaptersOf(book), 3);
			}
			finally {
				stub.restore();
			}
		});
	});

	describe("in a project", function () {
		var root;

		beforeEach(async function () {
			root = await getTempDirectory();
			await Ahafrog.Projects.setRoot(root);
		});

		afterEach(async function () {
			await Zotero.SyncedSettings.set(Zotero.Libraries.userLibraryID, 'ahafrogProjects', {});
			Zotero.Prefs.clear('ahafrog.workspaceRoot');
		});

		it("should put the chapter files in the book's folder in the project", async function () {
			let collection = await createDataObject('collection', { name: 'Reading Group' });
			let folder = await Ahafrog.Projects.ensure(collection);
			let book = await createDataObject('item', {
				itemType: 'book', title: 'Flat Book', collections: [collection.id]
			});
			await importFileAttachment('book_chapters_flat.pdf', { parentID: book.id });

			let result = await Ahafrog.ChapterSplit.split(await Ahafrog.ChapterSplit.plan(book));
			let itemFolder = await Ahafrog.Projects.itemFolderFor(book, collection);
			assert.equal(result.folder, PathUtils.join(itemFolder, 'chapters'));
			assert.isTrue(itemFolder.startsWith(PathUtils.join(folder, 'papers')));
			let chapters = chaptersOf(book);
			assert.lengthOf(chapters, 3);
			for (let chapter of chapters) {
				assert.equal(chapter.attachmentLinkMode, Zotero.Attachments.LINK_MODE_LINKED_FILE);
				assert.equal(PathUtils.parent(await chapter.getFilePathAsync()), result.folder);
			}
			assert.isTrue(await IOUtils.exists(PathUtils.join(result.folder, '02-Chapter 2 Second.pdf')));
		});
	});

	describe("an EPUB", function () {
		const { EPUB } = ChromeUtils.importESModule("chrome://zotero/content/EPUB.mjs");

		async function makeEPUBBook(filename, title = 'A Book of Tests') {
			let book = await createDataObject('item', { itemType: 'book', title });
			let epub = await importFileAttachment(filename, { parentID: book.id, contentType: 'application/epub+zip' });
			return { book, epub };
		}

		// What a chapter file holds: its spine, contents, files and title
		async function readEPUB(item) {
			let epub = new EPUB(await item.getFilePathAsync());
			try {
				let flatten = entries => entries.flatMap(e => [e.title, ...flatten(e.items)]);
				let zip = Components.Constructor("@mozilla.org/libjar/zip-reader;1", "nsIZipReader", "open")(
					Zotero.File.pathToFile(await item.getFilePathAsync()));
				let entries = [];
				let it = zip.findEntries(null);
				while (it.hasMore()) {
					entries.push(it.getNext());
				}
				let mimetype = zip.getEntry('mimetype');
				zip.close();
				// The first local file header's name, as a reading system sees it
				let head = await IOUtils.read(await item.getFilePathAsync(), { maxBytes: 38 });
				let rdf = await epub.getMetadataRDF();
				return {
					spine: (await epub.getSpine()).map(s => s.href),
					toc: flatten(await epub.getTableOfContents()),
					entries,
					firstEntry: new TextDecoder().decode(head.slice(30, 38)),
					mimetypeStored: mimetype.compression == 0,
					title: rdf.match(/<dc:title[^>]*>([^<]*)</)[1],
				};
			}
			finally {
				epub.close();
			}
		}

		it("should be offered, after the book's PDF when it has both", async function () {
			let { book, epub } = await makeEPUBBook('book_chapters_epub3.epub');
			assert.isTrue(Ahafrog.ChapterSplit.canSplit(epub));
			assert.equal(Ahafrog.ChapterSplit.resolve(book).attachment.id, epub.id);
			let pdf = await importFileAttachment('book_chapters_flat.pdf', { parentID: book.id });
			assert.equal(Ahafrog.ChapterSplit.resolve(book).attachment.id, pdf.id);
		});

		it("should split at the chapters of its contents, under its parts, between section files", async function () {
			let { book, epub } = await makeEPUBBook('book_chapters_epub3.epub', 'Parts and Chapters');
			let plan = await Ahafrog.ChapterSplit.plan(epub);
			assert.equal(plan.format, 'epub');
			assert.equal(plan.method, 'outline');
			// Spine: cover, part1, ch1, ch2, part2, ch3. A part's divider goes
			// with its first chapter; "2.1" points into ch2 and is no cut
			assert.deepEqual(plan.chapters.map(c => [c.title, c.start, c.end]), [
				['Cover', 0, 0],
				['1 The First Chapter', 1, 2],
				['2 The Second Chapter', 3, 3],
				['3 The Third Chapter', 4, 5],
			]);

			let { created } = await Ahafrog.ChapterSplit.split(plan);
			assert.lengthOf(created, 4);
			let first = created[1];
			assert.isTrue(first.isEPUBAttachment());
			assert.equal(first.getField('title'), '02-1 The First Chapter');
			assert.equal(first.attachmentFilename, '02-1 The First Chapter.epub');
			let p = Ahafrog.ChapterSplit.provenance(first);
			assert.equal(p.format, 'epub');
			assert.equal(p.source, epub.key);
			assert.equal(p.firstSection, 'OEBPS/text/part1.xhtml');
			assert.equal(p.lastSection, 'OEBPS/text/ch1.xhtml');
			assert.include(first.getNote(), 'Parts and Chapters');

			let content = await readEPUB(first);
			assert.deepEqual(content.spine, ['OEBPS/text/part1.xhtml', 'OEBPS/text/ch1.xhtml']);
			assert.deepEqual(content.toc, ['Part I Beginnings', '1 The First Chapter']);
			assert.equal(content.firstEntry, 'mimetype');
			assert.isTrue(content.mimetypeStored);
			assert.include(content.title, '1 The First Chapter');
			// Its own image, the stylesheet's, the cover -- not another chapter's
			assert.includeMembers(content.entries, [
				'OEBPS/images/one.png', 'OEBPS/images/paper.png', 'OEBPS/images/cover.png', 'OEBPS/css/style.css',
			]);
			assert.notInclude(content.entries, 'OEBPS/images/three.png');
			assert.notInclude(content.entries, 'OEBPS/text/ch2.xhtml');

			let third = await readEPUB(created[3]);
			assert.deepEqual(third.spine, ['OEBPS/text/part2.xhtml', 'OEBPS/text/ch3.xhtml']);
			assert.include(third.entries, 'OEBPS/images/three.png');
			assert.notInclude(third.entries, 'OEBPS/images/one.png');

			let again = await Ahafrog.ChapterSplit.split(await Ahafrog.ChapterSplit.plan(book));
			assert.lengthOf(again.created, 0);
			assert.lengthOf(again.skipped, 4);
		});

		it("should read an EPUB 2 NCX and keep the title page", async function () {
			let { book } = await makeEPUBBook('book_chapters_epub2.epub');
			let plan = await Ahafrog.ChapterSplit.plan(book);
			assert.equal(plan.method, 'outline');
			assert.deepEqual(plan.chapters.map(c => [c.title, c.start, c.end]), [
				[Zotero.ftl.formatValueSync('chapter-split-front-matter'), 0, 0],
				['Chapter One: Rain', 1, 1],
				['Chapter Two: Wind', 2, 2],
				['Chapter Three: Sun', 3, 3],
			]);
			await Ahafrog.ChapterSplit.split(plan);
			let content = await readEPUB(chaptersOf(book)[2]);
			assert.deepEqual(content.spine, ['OEBPS/text/c2.xhtml']);
			assert.deepEqual(content.toc, ['Chapter Two: Wind', 'Gusts']);
		});

		it("should find chapters from section headings when it has no contents", async function () {
			let { book } = await makeEPUBBook('book_chapters_epub_headings.epub');
			let plan = await Ahafrog.ChapterSplit.plan(book);
			assert.equal(plan.method, 'headings');
			assert.deepEqual(plan.chapters.map(c => [c.title, c.start, c.end]), [
				[Zotero.ftl.formatValueSync('chapter-split-front-matter'), 0, 0],
				['CHAPTER ONE Beginnings', 1, 2],
				['Chapter 2 Middles', 3, 3],
				['Chapter 3 Ends', 4, 4],
			]);
		});

		it("should say there is no chapter information, and preview sections, not pages", async function () {
			let { book } = await makeEPUBBook('book_no_chapters.epub', 'An Essay');
			assert.isNull((await Ahafrog.ChapterSplit.plan(book)).chapters);
			let { book: other } = await makeEPUBBook('book_chapters_epub3.epub', 'Previewed');

			let shown = [];
			let stub = sinon.stub(Ahafrog.AF.Dialog, 'show').callsFake(async (win, options) => {
				shown.push(options);
				return null;
			});
			try {
				assert.isNull(await Ahafrog.ChapterSplit.run(window, book));
				assert.isNull(await Ahafrog.ChapterSplit.run(window, other));
			}
			finally {
				stub.restore();
			}
			assert.equal(shown[0].message, Zotero.ftl.formatValueSync('chapter-split-no-chapters-epub'));
			assert.equal(shown[1].message, Zotero.ftl.formatValueSync('chapter-split-epub-preview-from-outline', { count: 4 }));
			let rows = shown[1].content.querySelectorAll('.af-chapter-preview-pages');
			assert.equal(rows[1].textContent, Zotero.ftl.formatValueSync('chapter-split-preview-sections', { count: 2 }));
			assert.lengthOf(chaptersOf(other), 0);
		});
	});
});
