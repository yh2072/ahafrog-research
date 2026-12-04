"use strict";

// The reader in the app's look, and paraphrasing while reading.
//
// The reader is prebuilt (packages/reader cannot build from source here), so
// both of these come from the chrome side: Ahafrog.AF.ReaderTheme puts the
// compiled ahafrog-reader.css into reader.html, and Ahafrog.AI.ReaderParaphrase
// hangs a button off the selection popup's extension point.
//
// With AF_SNAPSHOT_DIR set, the theme tests also write drawWindow() PNGs of
// the reader in light and dark for design review.
describe("Reader: AhaFrog look and paraphrase", function () {
	this.timeout(120000);
	var win, parent, attachment, reader;
	var chatStub, officeStubs = [];
	const REWRITE = 'Sleep after learning, the authors find, makes remote associations easier to reach.';

	before(async function () {
		win = await loadZoteroPane();
		win.resizeTo(1440, 900);
		parent = await createDataObject('item', { title: 'Sleep and creative insight' });
		parent.setCreators([
			{ firstName: 'Yong-Gwi', lastName: 'Cho', creatorType: 'author' },
			{ firstName: 'Shoji', lastName: 'Hashimoto', creatorType: 'author' },
			{ firstName: 'Andreas', lastName: 'Jüttner', creatorType: 'author' },
		]);
		parent.setField('date', '2014-12-19');
		await parent.saveTx();
		attachment = await importFileAttachment('recognizePDF_test_arXiv.pdf', { parentID: parent.id });
		reader = await Zotero.Reader.open(attachment.id);
		await reader._initPromise;
		await waitForCallback(() => reader._iframeWindow.document.querySelector('.toolbar'), 50, 10);
	});

	after(async function () {
		Zotero.Prefs.clear('browser.theme.toolbar-theme', true);
		Zotero.Prefs.clear('ahafrog.theme.accent');
		win.Zotero_Tabs.closeAll();
		win.close();
		await parent.eraseTx();
	});

	afterEach(function () {
		chatStub?.restore();
		chatStub = null;
		officeStubs.forEach(s => s.restore());
		officeStubs = [];
		Ahafrog.AI.ReaderParaphrase.panelIn(win)?.close();
	});

	function rdoc() {
		return reader._iframeWindow.document;
	}

	// A token as the reader document resolves it, as an rgb() string
	function resolve(value) {
		let doc = rdoc();
		let probe = doc.createElement('div');
		probe.style.color = value;
		doc.body.append(probe);
		let color = reader._iframeWindow.getComputedStyle(probe).color;
		probe.remove();
		return color;
	}

	function style(selector, prop) {
		let el = rdoc().querySelector(selector);
		assert.ok(el, selector + ' should be in the reader');
		return reader._iframeWindow.getComputedStyle(el)[prop];
	}

	async function setScheme(value) {
		Zotero.Prefs.set('browser.theme.toolbar-theme', value, true);
		let dark = value === 0;
		await waitForCallback(
			() => reader._iframeWindow.matchMedia('(prefers-color-scheme: dark)').matches === dark, 50, 10);
		await Zotero.Promise.delay(200);
	}

	function showSelection(text) {
		let ir = reader._internalReader;
		ir._updateState(Components.utils.cloneInto({
			primaryViewSelectionPopup: {
				rect: [320, 220, 620, 260],
				annotation: {
					type: 'highlight',
					color: '#ffd400',
					text,
					pageLabel: '1',
					sortIndex: '00000|000100|00100',
					position: { pageIndex: 0, rects: [[100, 600, 400, 620]] }
				}
			}
		}, reader._iframeWindow));
	}

	function hideSelection() {
		reader._internalReader._updateState(Components.utils.cloneInto(
			{ primaryViewSelectionPopup: null }, reader._iframeWindow));
	}

	async function shoot(name) {
		let dir = Services.env.get('AF_SNAPSHOT_DIR');
		if (!dir) {
			return;
		}
		await IOUtils.makeDirectory(dir, { createAncestors: true, ignoreExisting: true });
		await Zotero.Promise.delay(700);
		let canvas = win.document.createElementNS('http://www.w3.org/1999/xhtml', 'canvas');
		canvas.width = win.innerWidth;
		canvas.height = win.innerHeight;
		canvas.getContext('2d').drawWindow(win, 0, 0, canvas.width, canvas.height, 'rgb(255,255,255)', 0x04 | 0x02);
		let url = canvas.toDataURL('image/png');
		let bytes = Uint8Array.from(atob(url.split(',')[1]), c => c.charCodeAt(0));
		await IOUtils.write(PathUtils.join(dir, 'reader-' + name + '.png'), bytes);
	}

	function stubModel() {
		chatStub = sinon.stub(Ahafrog.AI.Provider, 'chat').callsFake(async ({ onToken }) => {
			onToken?.(REWRITE.slice(0, 20));
			onToken?.(REWRITE.slice(20));
			return REWRITE;
		});
	}

	async function openPanelFromPopup(text) {
		showSelection(text);
		let button = await waitForCallback(() => rdoc().querySelector('.selection-popup .af-paraphrase-action'), 50, 10);
		button.click();
		let panel = await waitForCallback(() => Ahafrog.AI.ReaderParaphrase.panelIn(win), 50, 10);
		await waitForCallback(() => !panel.busy, 50, 10);
		return panel;
	}

	describe("look", function () {
		it("should carry the app's sheet, after the reader's own", function () {
			let sheet = rdoc().getElementById('af-reader-theme');
			assert.ok(sheet, 'ahafrog-reader.css is injected into reader.html');
			assert.include(sheet.textContent, '--material-sidepane');
			let readerCSS = [...rdoc().querySelectorAll('link[rel="stylesheet"]')]
				.find(link => /reader\.css$/.test(link.href));
			assert.ok(readerCSS, 'reader.html loads its own reader.css');
			assert.isTrue(!!(readerCSS.compareDocumentPosition(sheet) & Node.DOCUMENT_POSITION_FOLLOWING),
				'after reader.css, so it wins ties with it');
			assert.equal(rdoc().documentElement.getAttribute('data-af-accent'),
				Ahafrog.AF.Appearance.get().accent, 'the accent choice reaches the reader document');
		});

		for (let [scheme, value] of [['light', 1], ['dark', 0]]) {
			it(`should paint surfaces, ink and accent from the tokens (${scheme})`, async function () {
				await setScheme(value);
				let ir = reader._internalReader;
				ir.toggleSidebar(true);
				ir.setSidebarView('thumbnails');
				await Zotero.Promise.delay(300);

				assert.equal(style('.toolbar', 'backgroundColor'), resolve('var(--af-surface)'), 'toolbar on the page ground');
				assert.equal(style('.toolbar', 'color'), resolve('var(--af-ink)'), 'toolbar ink follows the theme (was #404040)');
				assert.equal(style('#sidebarContainer', 'backgroundColor'), resolve('var(--af-surface-accent)'),
					'sidebar on the accent-tinted ground, like the library sidebar');
				assert.equal(style('.thumbnails-view .thumbnail.selected .image', 'outlineColor'), resolve('var(--af-accent)'),
					'the selected page is marked in the accent');

				let surface = style('.toolbar', 'backgroundColor');
				if (scheme == 'dark') {
					assert.equal(surface, 'rgb(21, 23, 28)', 'dark ground, not the creative-mode cream');
				}
				else {
					assert.equal(surface, 'rgb(247, 249, 252)');
				}
				await shoot(`${scheme}-1-thumbnails`);

				ir.setSidebarView('outline');
				await waitForCallback(() => rdoc().querySelector('.outline-view .item'), 50, 10);
				await shoot(`${scheme}-2-outline`);

				ir.setSidebarView('annotations');
				showSelection('A selected sentence about sleep and insight.');
				await waitForCallback(() => rdoc().querySelector('.selection-popup'), 50, 10);
				assert.equal(style('.selection-popup', 'backgroundColor'), resolve('var(--af-surface-raised)'));
				assert.equal(style('.selection-popup', 'borderTopLeftRadius'), '12px', 'card radius');
				await shoot(`${scheme}-3-selection`);
				hideSelection();
			});
		}

		it("should follow the accent the user picks", async function () {
			await setScheme(1);
			Zotero.Prefs.set('ahafrog.theme.accent', 'pink');
			await waitForCallback(() => rdoc().documentElement.getAttribute('data-af-accent') == 'pink', 50, 10);
			reader._internalReader.toggleSidebar(true);
			reader._internalReader.setSidebarView('thumbnails');
			await Zotero.Promise.delay(200);
			assert.equal(style('.thumbnails-view .thumbnail.selected .image', 'outlineColor'), 'rgb(249, 139, 169)',
				'Pink, not the old lime');
			Zotero.Prefs.clear('ahafrog.theme.accent');
			await waitForCallback(() => rdoc().documentElement.getAttribute('data-af-accent') == 'sky', 50, 10);
		});

		for (let [scheme, value] of [['light', 1], ['dark', 0]]) {
			it(`should draw the colour menu with the reader's own component, in the app's look (${scheme})`, async function () {
				await setScheme(value);
				let popupsBefore = win.document.querySelectorAll('menupopup').length;
				let rwin = reader._iframeWindow;
				let picked = null;
				let params = Components.utils.cloneInto({
					x: 520,
					y: 160,
					itemGroups: [
						[{ label: 'Add to Note', onCommand: () => {} }],
						[
							{ label: 'Yellow', color: '#ffd400', checked: true, onCommand: () => (picked = 'yellow') },
							{ label: 'Red', color: '#ff6666', onCommand: () => (picked = 'red') },
							{ label: 'Green', color: '#5fb236', onCommand: () => (picked = 'green') },
						]
					]
				}, rwin, { cloneFunctions: true });
				reader._internalReader._onOpenContextMenu(params);
				let menu = await waitForCallback(() => rdoc().querySelector('.context-menu'), 50, 10);
				assert.equal(win.document.querySelectorAll('menupopup').length, popupsBefore,
					'no platform menu was opened');
				await Zotero.Promise.delay(200);
				assert.equal(style('.context-menu', 'backgroundColor'), resolve('var(--af-surface-raised)'));
				assert.equal(style('.context-menu', 'borderTopLeftRadius'), '12px');
				assert.equal(menu.querySelectorAll('button.row').length, 4);
				await shoot(`${scheme}-4-colour-menu`);
				menu.querySelectorAll('button.row')[2].click();
				await waitForCallback(() => picked == 'red', 50, 10);
				await waitForCallback(() => !rdoc().querySelector('.context-menu'), 50, 10);
			});
		}

		it("should leave menus with submenus or elements to the platform", function () {
			let item = { label: 'A', onCommand() {} };
			assert.isTrue(Ahafrog.AF.ReaderTheme.canDrawMenu({ itemGroups: [[item]] }));
			assert.isFalse(Ahafrog.AF.ReaderTheme.canDrawMenu({ itemGroups: [[{ label: 'Sub', groups: [[item]] }]] }));
			assert.isFalse(Ahafrog.AF.ReaderTheme.canDrawMenu({ itemGroups: [[win.document.createXULElement('menuitem')]] }));
		});
	});

	describe("paraphrase", function () {
		it("should offer Paraphrase on a selection, and show original, rewrite and citation", async function () {
			await setScheme(1);
			stubModel();
			let text = 'We find that sleep after learning facilitates access to remote associations.';
			let panel = await openPanelFromPopup(text);
			hideSelection();

			let root = win.document.querySelector('.af-paraphrase');
			assert.ok(root, 'the panel lives in the chrome window, not in the closing popup');
			assert.equal(root.querySelector('.af-paraphrase-original .af-paraphrase-text').textContent, text);
			assert.equal(root.querySelector('.af-paraphrase-output').value, REWRITE);
			let cite = root.querySelector('.af-paraphrase-cite').textContent;
			assert.equal(cite, '(Cho et al., 2014, p. 1)', 'paper and page');
			assert.include(root.querySelector('.af-paraphrase-reference').textContent, 'Sleep and creative insight');

			let [{ messages }] = chatStub.firstCall.args;
			assert.equal(messages[1].content, text, 'the selection is what gets rewritten');
			assert.match(messages[0].content, /same language/);
			assert.isFalse(panel.copyButton.disabled);
			await shoot('light-5-paraphrase');

			await setScheme(0);
			await shoot('dark-5-paraphrase');
			await setScheme(1);
		});

		it("should copy the rewrite with its citation, rich and plain", async function () {
			stubModel();
			let panel = await openPanelFromPopup('Remote associations become easier to reach after sleep.');
			hideSelection();
			Zotero.Utilities.Internal.copyTextToClipboard('something else');
			panel.copyButton.click();
			let plain = Zotero.Utilities.Internal.getClipboard('text/plain');
			assert.equal(plain, REWRITE + ' (Cho et al., 2014, p. 1)');
			let html = Zotero.Utilities.Internal.getClipboard('text/html');
			assert.include(html, '<p>');
			assert.include(html, '(Cho et al., 2014, p. 1)', 'Word gets the citation too');
		});

		it("should insert nothing anywhere until the user picks a document", async function () {
			stubModel();
			let root = await getTempDirectory();
			await Ahafrog.Projects.setRoot(root);
			let project = await createDataObject('collection', { name: 'Thesis' });
			await Ahafrog.Projects.ensure(project);
			await parent.addToCollection(project.id);
			await parent.saveTx();

			let opened = sinon.stub(Ahafrog.Office, 'open').resolves(null);
			let created = sinon.stub(Ahafrog.Office, 'create').resolves(null);
			let inserted = sinon.stub(Ahafrog.Office, 'insertAsRevision').resolves({ id: 'r1', status: 'pending' });
			let listed = sinon.stub(Ahafrog.Office, 'list').resolves([
				{ path: PathUtils.join(root, 'Chapter 2.docx'), title: 'Chapter 2', kind: 'doc', modified: 2 },
				{ path: PathUtils.join(root, 'Data.xlsx'), title: 'Data', kind: 'sheet', modified: 1 },
			]);
			officeStubs.push(opened, created, listed, inserted);

			let panel = await openPanelFromPopup('A passage to put in the thesis.');
			hideSelection();
			assert.isFalse(opened.called || created.called, 'opening the panel touches no document');

			panel.insertButton.click();
			let docs = await waitForCallback(() => panel.chooser.querySelectorAll('.af-paraphrase-doc'), 50, 10);
			await waitForCallback(() => !panel.chooser.hidden, 50, 10);
			docs = panel.chooser.querySelectorAll('.af-paraphrase-doc');
			assert.deepEqual([...docs].map(d => d.textContent), ['Chapter 2', '+ ' + Zotero.ftl.formatValueSync('reader-af-paraphrase-new-doc')],
				'documents only, plus a new one');
			assert.isFalse(opened.called || created.called || inserted.called, 'listing is not inserting');

			// Picking a document proposes the paraphrase there as a pending
			// revision (Office.insertAsRevision), with its citation -- no paste
			docs[0].click();
			await waitForCallback(() => inserted.called, 50, 10);
			let args = inserted.firstCall.args[0];
			assert.equal(args.file, PathUtils.join(root, 'Chapter 2.docx'));
			assert.equal(args.collection.id, project.id);
			assert.equal(args.text, REWRITE);
			assert.equal(args.citation.text, '(Cho et al., 2014, p. 1)');
			assert.deepEqual(args.citation.itemKeys, [parent.key], 'a real citation of the paper');
			assert.notInclude(panel.status.textContent, Zotero.isMac ? '⌘V' : 'Ctrl+V', 'no paste instruction');
			await parent.removeFromCollection(project.id);
			await parent.saveTx();
		});

		it("should add quote, rewrite and citation to the paper's paraphrase note", async function () {
			stubModel();
			let panel = await openPanelFromPopup('Sleep reorganises memory.');
			hideSelection();
			assert.isFalse(Zotero.Items.get(parent.getNotes()).some(n => n.hasTag('AI 改写')),
				'no note before the click');
			let note = await panel.addToNote();
			assert.ok(note.hasTag('AI 改写'));
			assert.equal(note.parentID, parent.id);
			let html = note.getNote();
			assert.include(html, 'data-citation-items=', 'the note editor can render its citations');
			assert.include(html, 'class="highlight"', 'the quote clicks back to the page');
			assert.include(html, 'Sleep reorganises memory.');
			assert.include(html, Zotero.Utilities.htmlSpecialChars(REWRITE));
			assert.include(html, 'class="citation"');

			// A second one goes into the same note
			let again = await panel.addToNote();
			assert.equal(again.id, note.id);
			assert.equal((again.getNote().match(/<blockquote>/g) || []).length, 2);
		});

		it("should say what went wrong instead of leaving an empty panel", async function () {
			chatStub = sinon.stub(Ahafrog.AI.Provider, 'chat').rejects(new Error('no provider configured'));
			let panel = await openPanelFromPopup('Anything.');
			hideSelection();
			assert.include(panel.status.textContent, 'no provider configured');
			assert.isTrue(panel.status.classList.contains('is-error'));
			assert.isTrue(panel.copyButton.disabled, 'nothing to copy');
			assert.isFalse(panel.retryButton.disabled, 'but it can be tried again');
		});
	});
});
