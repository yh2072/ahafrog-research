"use strict";

// Slides in a project (Ahafrog.Office.Slides): a deck written from papers says
// only what the papers say, cites the right paper under each number, names
// its sources on each slide and in the ledger, and can be presented and
// printed to PDF. The model is stubbed.
describe("Office slides", function () {
	this.timeout(180000);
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
		collection = await createDataObject('collection', { name: 'Slides Project' });
		sinon.stub(Ahafrog.AI.Provider, 'isConfigured').resolves(true);
		chat = sinon.stub(Ahafrog.AI.Provider, 'chat');
	});

	afterEach(async function () {
		sinon.restore();
		for (let tab of [...win.Zotero_Tabs._tabs]) {
			if (tab.type == 'office') {
				win.Zotero_Tabs.close(tab.id);
			}
		}
		await Zotero.Promise.delay(300);
		await collection.eraseTx();
		await Zotero.SyncedSettings.set(Zotero.Libraries.userLibraryID, 'ahafrogProjects', {});
		Zotero.Prefs.clear('ahafrog.workspaceRoot');
	});

	async function paper(title, abstract, lastName, year) {
		let item = await createDataObject('item', { title });
		item.setField('abstractNote', abstract);
		item.setField('date', year);
		item.setCreators([{ firstName: 'A', lastName, creatorType: 'author' }]);
		await item.saveTx();
		await item.addToCollection(collection.id);
		await item.saveTx();
		return item;
	}

	async function openDeck() {
		let instance = await Ahafrog.Office.create(collection, 'slides', 'Talk', win);
		await instance.whenLoaded();
		return instance;
	}

	function zipEntries(path, pattern) {
		let reader = Cc['@mozilla.org/libjar/zip-reader;1'].createInstance(Ci.nsIZipReader);
		reader.open(Zotero.File.pathToFile(path));
		let out = {};
		let entries = reader.findEntries(pattern);
		while (entries.hasMore()) {
			let name = entries.getNext();
			out[name] = Zotero.File.getContents(reader.getInputStream(name), 'utf-8');
		}
		reader.close();
		return out;
	}

	describe("figures()", function () {
		it("should find decimals, percentages and multi-digit numbers, not citations or bare digits", function () {
			let found = [...Zotero.Office.Slides.figures('Accuracy 87.3 % in 1,200 trials (p < .05), Study 2 [1, 3]').keys()];
			assert.sameMembers(found, [87.3, 1200, 0.05]);
		});
	});

	describe("groundDeck()", function () {
		it("should drop citations to papers it was not given and flag figures not in the sources", async function () {
			let a = await paper('Spindles', 'Spindle density rose by 62% after learning.', 'Zeta', '2014');
			let papers = [{ item: a, year: '2014', abstract: a.getField('abstractNote') }];
			let given = Ahafrog.Office.Slides.paperListing(papers);
			let [spec] = Ahafrog.Office.Slides.groundDeck([{
				title: 'Findings',
				layout: 'bullets',
				bullets: ['Density rose by 62% [1]', 'Recall improved by 87% [2]'],
				notes: '',
			}], papers, given);
			assert.deepEqual(spec.bullets, ['Density rose by 62% [1]', 'Recall improved by 87%']);
			assert.deepEqual(spec.unknownCites, [2]);
			assert.deepEqual(spec.unsupported, ['87%'], '62% is in the abstract, 87% is not');
			assert.deepEqual(spec.cites.map(c => c.key), [a.key]);
			assert.deepEqual(spec.sources, ['[1] Zeta, 2014']);
			assert.isFalse(spec.uncited);
		});
	});

	describe("from papers", function () {
		it("should pair each [n] with its own paper, warn on the card, and record the slide's sources", async function () {
			Zotero.Prefs.set('export.quickCopy.setting', 'bibliography=http://www.zotero.org/styles/apa');
			// Ranked first for the topic, but last alphabetically: APA's
			// bibliography would put it second
			let zeta = await paper('Sleep spindles predict memory', 'Spindle density rose by 62% after learning.', 'Zeta', '2014');
			let alpha = await paper('Rodent ripples', 'Ripples were recorded in 12 rats.', 'Alpha', '2019');
			let instance = await openDeck();
			sinon.stub(instance.proposals, 'ask').resolves('sleep spindles predict memory');
			chat.resolves(JSON.stringify({ slides: [
				{ title: '睡眠纺锤波', layout: 'title', bullets: ['组会'] },
				{ title: '发现', bullets: ['纺锤波密度上升 62% [1]', '记忆提升 87% [3]', '大鼠实验 [2]'], notes: '' },
			] }));
			let proposals = await Ahafrog.Office.Slides.groupReport(instance);
			assert.lengthOf(proposals, 3);
			let [, finding, refs] = proposals;

			// The references: [1] is Zeta, [2] is Alpha, whatever the style's order
			assert.match(refs.data.spec.bullets[0], /^\[1\] Zeta/);
			assert.match(refs.data.spec.bullets[1], /^\[2\] Alpha/);
			assert.lengthOf(refs.data.spec.bullets, 2, 'no entry for the paper that does not exist');

			// The made-up number and citation are named on the card
			assert.notInclude(finding.data.spec.bullets.join(' '), '[3]');
			assert.deepEqual(finding.data.spec.unsupported, ['87%']);
			let card = instance.proposals.root.querySelectorAll('.af-slide-warning');
			assert.isAtLeast(card.length, 2, 'the figure and the citation are both flagged');

			// Accepted: the slide carries its sources, and the ledger has both
			// the draft and the decision, back to the papers
			assert.isTrue(await instance.proposals.accept(finding.id));
			let deck = await instance.call('slidesDescribe');
			let added = deck.pages.find(p => p.id == finding.data.addedPageId);
			let source = added.elements.find(el => el.role == 'source');
			assert.ok(source, 'a sources line at the foot of the slide');
			assert.include(source.text, '[1] Zeta, 2014');
			assert.include(source.text, '[2] Alpha, 2019');

			let uses = await Ahafrog.AI.Ledger.usesOf(`item:${zeta.key}`);
			assert.includeMembers(uses.map(e => e.action), ['draft', 'decide']);
			let decision = uses.find(e => e.action == 'decide');
			assert.equal(decision.decision, 'accept');
			assert.equal(decision.actorKind, 'human');
			assert.include(decision.outputs[0], finding.data.addedPageId);
			assert.include(decision.inputs, `item:${alpha.key}`);

			// Chinese text reaches PowerPoint marked as Chinese
			await Zotero.Promise.delay(900);
			await instance.flush();
			let slides = Object.values(zipEntries(instance.file, 'ppt/slides/slide*.xml')).join('');
			assert.include(slides, 'lang="zh-CN"');
			assert.include(slides, '纺锤波密度上升 62% [1]');
			Zotero.Prefs.clear('export.quickCopy.setting');
		});
	});

	describe("present and PDF", function () {
		async function twoSlides(instance) {
			let page = await instance.call('slidesBuildPage', {
				spec: { title: '第二页', layout: 'bullets', bullets: ['一点', 'Second point'] },
			});
			await instance.call('slidesApply', { ops: [{ op: 'addPage', page }] });
		}

		it("should present the deck full window, step through it and stop on Escape", async function () {
			let instance = await openDeck();
			await twoSlides(instance);
			let first = (await instance.call('slidesDescribe')).pages[0].id;
			let show = await Ahafrog.Office.Slides.present(instance, { from: first });
			try {
				let overlay = win.document.querySelector('.af-slide-show');
				assert.ok(overlay);
				assert.include(overlay.textContent, '1 / 2');
				let key = k => win.dispatchEvent(new win.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
				key('ArrowRight');
				assert.include(overlay.textContent, '2 / 2');
				assert.include(overlay.textContent, '第二页');
				key('ArrowRight');
				assert.equal(show.index(), 1, 'stays on the last slide');
				key('Escape');
				assert.isNull(win.document.querySelector('.af-slide-show'));
			}
			finally {
				win.document.querySelector('.af-slide-show') && show.stop();
				win.fullScreen = false;
			}
		});

		it("should print one PDF page per slide at the slide's size", async function () {
			let instance = await openDeck();
			await twoSlides(instance);
			let path = await Ahafrog.Office.Slides.exportPDF(instance, { reveal: false });
			assert.match(path, /\.pdf$/);
			let bytes = await IOUtils.read(path);
			let text = new TextDecoder('latin1').decode(bytes);
			assert.equal(text.slice(0, 5), '%PDF-');
			let pages = text.match(/\/Type\s*\/Page(?!s)/g) || [];
			assert.lengthOf(pages, 2);
			// 10in x 5.625in in points
			assert.match(text, /\/MediaBox\s*\[\s*0\s+0\s+720(?:\.0+)?\s+405(?:\.0+)?\s*\]/);
			// Nothing of the print sheet is left in the editor
			assert.isNull(instance._iframe.contentWindow.document.querySelector('.af-print-deck'));
		});
	});
	describe("fidelity", function () {
		async function shot(instance, name) {
			let dir = Services.env.get('AF_SNAPSHOT_DIR');
			if (!dir) {
				return;
			}
			await Zotero.Promise.delay(1500);
			let frame = instance._iframe;
			let cw = frame.contentWindow;
			let canvas = win.document.createElementNS('http://www.w3.org/1999/xhtml', 'canvas');
			canvas.width = cw.innerWidth;
			canvas.height = cw.innerHeight;
			canvas.getContext('2d').drawWindow(cw, 0, 0, canvas.width, canvas.height, 'rgb(255,255,255)');
			let bytes = Uint8Array.from(atob(canvas.toDataURL('image/png').split(',')[1]), c => c.charCodeAt(0));
			await IOUtils.makeDirectory(dir, { createAncestors: true, ignoreExisting: true });
			await IOUtils.write(PathUtils.join(dir, `slides-${name}.png`), bytes);
		}

		async function openDeckSpec(deckSpec, title) {
			let path = await Ahafrog.Office._freePath(collection, title, '.pptx');
			await IOUtils.writeUTF8(path, '');
			let instance = await Ahafrog.Office.open({
				file: path, collection, window: win,
				importData: { format: 'deck', bytes: new TextEncoder().encode(JSON.stringify(deckSpec)) },
			});
			await instance.whenLoaded();
			return instance;
		}

		it("should keep runs, alignment, fonts, rotation and outlines through a .pptx and back", async function () {
			let instance = await openDeckSpec({
				pageSize: { width: 960, height: 540 },
				pages: [{
					background: '#f1f7fc',
					elements: [
						{ kind: 'shape', box: { left: 100, top: 300, width: 200, height: 100, angle: 30 }, shape: 'roundRect', radius: 12,
							fill: '#7fb9e6', outline: { color: '#1e2430', weight: 2 } },
						{ kind: 'text', box: { left: 60, top: 60, width: 840, height: 80 }, paragraphs: [
							{ align: 'center', runs: [
								{ text: 'Bold red ', fs: 30, bold: true, color: '#ff0000', font: 'Georgia' },
								{ text: '斜体', fs: 30, italic: true, color: '#1e2430' },
							] },
							{ align: 'right', lineSpacing: 1.5, runs: [{ text: 'Second line', fs: 16, underline: true }] },
						] },
					],
				}],
			}, 'Fidelity');
			await shot(instance, 'rich');
			await Zotero.Promise.delay(900);
			await instance.flush();
			let xml = Object.values(zipEntries(instance.file, 'ppt/slides/slide*.xml')).join('');
			assert.match(xml, /<a:rPr[^>]*\bb="1"[^>]*>/, 'the bold run');
			assert.match(xml, /<a:rPr[^>]*lang="zh-CN"[^>]*\bi="1"|<a:rPr[^>]*\bi="1"[^>]*lang="zh-CN"/, 'the Chinese italic run');
			assert.include(xml, 'algn="ctr"');
			assert.include(xml, 'algn="r"');
			assert.include(xml, 'typeface="Georgia"');
			assert.include(xml, 'FF0000');
			assert.include(xml, 'rot="1800000"', 'rotated 30°');
			assert.include(xml, 'prst="roundRect"');
			assert.match(xml, /<a:ln w="\d+"/);

			// And back in: the runs keep their own look
			let copy = await Ahafrog.Office.importFile(collection, instance.file, win);
			await copy.whenLoaded();
			let deck = await copy.call('slidesSnapshot');
			let els = Object.values(deck.pages[0].pageElements);
			let text = els.find(el => el.type == 2 && /Bold red/.test(el.richText.rich?.body?.dataStream || ''));
			assert.ok(text, 'the text is rich');
			let body = text.richText.rich.body;
			let bold = body.textRuns.find(r => body.dataStream.slice(r.st, r.ed).includes('Bold'));
			let italic = body.textRuns.find(r => body.dataStream.slice(r.st, r.ed).includes('斜体'));
			assert.equal(bold.ts.bl, 1);
			assert.equal(bold.ts.cl.rgb.toLowerCase(), '#ff0000');
			assert.equal(bold.ts.ff, 'Georgia');
			assert.equal(italic.ts.it, 1);
			assert.notOk(italic.ts.bl);
			assert.deepEqual(body.paragraphs.map(p => p.paragraphStyle.horizontalAlign), [2, 3]);
			let shape = els.find(el => el.type == 0 && el.shape.shapeType == 'roundRect');
			assert.approximately(shape.angle, 30, 0.01);
			assert.equal(deck.pages[0].pageBackgroundFill.rgb.toLowerCase(), '#f1f7fc');
			assert.approximately(text.left, 60, 1, 'the box where it was');
		});

		it("should read a design page into editable slides: text as runs, boxes as shapes, figures as pictures", async function () {
			let dir = await getTempDirectory();
			let png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
			let html = `<!doctype html><html><head><meta charset="utf-8"><style>
				html, body { margin: 0; background: #ffffff; font-family: Helvetica, Arial, sans-serif; }
				.slide { position: absolute; inset: 0; background: #f1f7fc; padding: 80px; box-sizing: border-box; }
				h1 { font-size: 72px; font-weight: 700; color: #1e2430; text-align: center; margin: 0 0 40px; }
				.card { border-left: 12px solid #7fb9e6; background: #ffffff; padding: 24px 32px; width: 900px; }
				p { font-size: 36px; color: #4a5363; margin: 0; }
				img { position: absolute; right: 120px; bottom: 120px; width: 400px; height: 300px; }
				svg { position: absolute; left: 120px; bottom: 120px; }
			</style></head><body><section class="slide">
				<h1>Spindles 纺锤波</h1>
				<div class="card"><p>Density rose by <b>62%</b> after learning</p></div>
				<img src="${png}">
				<svg width="200" height="200"><circle cx="100" cy="100" r="80" fill="#f98ba9"/></svg>
			</section></body></html>`;
			let file = PathUtils.join(dir, 'design.html');
			await IOUtils.writeUTF8(file, html);
			// Served as Studio serves a design: an attachment's page
			let attachment = await Zotero.Attachments.importFromFile({ file });
			let deck = await Ahafrog.AI.Studio.Export.captureEditable({
				window: win, artifactURL: Ahafrog.AI.Studio.Store.getURL(attachment), title: 'Design',
			});
			assert.lengthOf(deck.pages, 1);
			assert.deepEqual(deck.pageSize, { width: 960, height: 540 });
			let els = deck.pages[0].elements;
			let texts = els.filter(e => e.kind == 'text');
			let title = texts.find(e => e.paragraphs[0].runs.some(r => r.text.includes('纺锤波')));
			assert.ok(title, 'the heading is text');
			assert.equal(title.paragraphs[0].align, 'center');
			assert.isTrue(title.paragraphs[0].runs[0].bold);
			// 72px on a 1920px page is 36px on 960, i.e. 27pt
			assert.approximately(title.paragraphs[0].runs[0].fs, 27, 0.5);
			let body = texts.find(e => e.paragraphs[0].runs.some(r => r.text.includes('Density')));
			let runs = body.paragraphs[0].runs;
			assert.deepEqual(runs.map(r => r.text), ['Density rose by ', '62%', ' after learning']);
			assert.deepEqual(runs.map(r => !!r.bold), [false, true, false]);
			assert.equal(runs[0].color, '#4a5363');
			assert.ok(els.find(e => e.kind == 'shape' && e.fill == '#f1f7fc'), 'the slide background');
			assert.ok(els.find(e => e.kind == 'shape' && e.fill == '#7fb9e6' && e.box.width < 10), 'the accent bar');
			let pictures = els.filter(e => e.kind == 'image');
			assert.lengthOf(pictures, 2, 'the image and the SVG');
			assert.isTrue(pictures.every(p => p.data.startsWith('data:image/png')));

			let instance = await openDeckSpec(deck, 'Design');
			await shot(instance, 'studio');
			let described = await instance.call('slidesDescribe');
			let words = described.pages[0].elements.map(e => e.text).join(' ');
			assert.include(words, 'Spindles 纺锤波');
			assert.include(words, 'Density rose by 62% after learning');
		});
	});
	describe("menu bar", function () {
		it("should offer Google Slides' menus, run what the deck supports and grey out the rest", async function () {
			let instance = await openDeck();
			let doc = instance._iframe.contentWindow.document;
			let bar = doc.querySelector('.af-slides-menubar');
			assert.ok(bar, 'a menu bar above the editor');
			assert.deepEqual([...bar.querySelectorAll('.af-menubar-title')].map(b => b.dataset.menu),
				['file', 'edit', 'view', 'insert', 'slide', 'tools']);
			let items = await instance.call('slidesMenuItems');
			let byId = id => items.find(i => i.id == id);
			assert.isTrue(byId('table').disabled, 'a table is not something this editor can make');
			assert.isFalse(byId('slide-duplicate').disabled);

			let deck = () => instance.call('slidesDescribe');
			let menu = id => instance.call('slidesMenu', { id });

			// Find and replace, keeping each run's look
			let title = (await deck()).pages[0].elements.find(e => e.role == 'title' || e.text);
			let result = await instance.call('slidesApply', { ops: [{ op: 'replace', find: 'Talk', with: '报告' }] });
			assert.isTrue(result.ok);
			assert.equal(result.replaced, 1);
			assert.include((await deck()).pages[0].elements.find(e => e.id == title.id).text, '报告');

			await menu('slide-new');
			assert.lengthOf((await deck()).pages, 2);
			await menu('slide-duplicate');
			let now = await deck();
			assert.lengthOf(now.pages, 3);
			assert.equal(now.active, now.pages[2].id, 'the copy is shown');
			await menu('move-start');
			assert.equal((await deck()).pages[0].id, now.pages[2].id);
			// Undo takes the move back, from the menu as from ⌘Z
			await menu('undo');
			assert.deepEqual((await deck()).pages.map(p => p.id), now.pages.map(p => p.id));

			await menu('slide-numbers');
			let numbered = await deck();
			assert.deepEqual(numbered.pages.map(p => p.elements.find(e => e.role == 'slide-number')?.text), ['1', '2', '3']);
			await menu('delete-slide');
			assert.lengthOf((await deck()).pages, 2);

			await menu('page-43');
			assert.deepEqual((await deck()).pageSize, { width: 720, height: 540 });


			// A look at the bar with a menu open
			bar.querySelector('[data-menu="slide"]').click();
			assert.ok(doc.querySelector('.af-menu [data-id="slide-duplicate"]'));
			await shot2(instance, 'menubar');
			doc.body.click();

			// Import slides: another deck's pages after this one
			let other = await openDeckSpec2({ pageSize: { width: 960, height: 540 }, pages: [
				{ elements: [{ kind: 'text', box: { left: 60, top: 60, width: 600, height: 60 }, paragraphs: [{ runs: [{ text: 'Imported A', fs: 28 }] }] }] },
				{ elements: [{ kind: 'text', box: { left: 60, top: 60, width: 600, height: 60 }, paragraphs: [{ runs: [{ text: 'Imported B', fs: 28 }] }] }] },
			] });
			await Zotero.Promise.delay(900);
			await other.flush();
			let bytes = await IOUtils.read(other.file);
			win.Zotero_Tabs.select(instance.tabID);
			let imported = await instance.call('slidesImport', { bytes }, 120000);
			assert.isTrue(imported.ok);
			let texts = (await deck()).pages.map(p => p.elements.map(e => e.text).join(' '));
			assert.lengthOf(texts, 4);
			assert.include(texts.join('|'), 'Imported A');
			assert.include(texts.join('|'), 'Imported B');

		});

		async function openDeckSpec2(deckSpec) {
			let path = await Ahafrog.Office._freePath(collection, 'Other', '.pptx');
			await IOUtils.writeUTF8(path, '');
			let instance = await Ahafrog.Office.open({
				file: path, collection, window: win,
				importData: { format: 'deck', bytes: new TextEncoder().encode(JSON.stringify(deckSpec)) },
			});
			await instance.whenLoaded();
			return instance;
		}

		async function shot2(instance, name) {
			let dir = Services.env.get('AF_SNAPSHOT_DIR');
			if (!dir) {
				return;
			}
			await Zotero.Promise.delay(1500);
			let cw = instance._iframe.contentWindow;
			let canvas = win.document.createElementNS('http://www.w3.org/1999/xhtml', 'canvas');
			canvas.width = cw.innerWidth;
			canvas.height = cw.innerHeight;
			canvas.getContext('2d').drawWindow(cw, 0, 0, canvas.width, canvas.height, 'rgb(255,255,255)');
			let bytes = Uint8Array.from(atob(canvas.toDataURL('image/png').split(',')[1]), c => c.charCodeAt(0));
			await IOUtils.write(PathUtils.join(dir, `slides-${name}.png`), bytes);
		}
	});
});
