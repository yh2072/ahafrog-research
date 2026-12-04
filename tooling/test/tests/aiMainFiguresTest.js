"use strict";

describe("Ahafrog.AI.MainFigures", function () {
	var MF = () => Ahafrog.AI.MainFigures;

	describe("assignFigureIds", function () {
		it("should drop detections below the confidence threshold", function () {
			let out = MF().assignFigureIds([
				{ page: 1, box: [0, 0, 10, 10], conf: 0.5 },
				{ page: 2, box: [0, 0, 10, 10], conf: 0.95 }
			]);
			assert.equal(out.length, 1);
			assert.equal(out[0].candId, 'c0');
			assert.equal(out[0].page, 2);
			assert.equal(out[0].orderOnPage, 1);
		});

		it("should sort by appearance and set orderOnPage", function () {
			let out = MF().assignFigureIds([
				{ page: 3, box: [1, 1, 2, 2], conf: 0.99 },
				{ page: 1, box: [50, 200, 80, 240], conf: 0.91 },
				{ page: 1, box: [10, 20, 40, 60], conf: 0.93 },
				{ page: 2, box: [1, 1, 2, 2], conf: 0.95 }
			], 0.9);
			assert.deepEqual(out.map(f => f.candId), ['c0', 'c1', 'c2', 'c3']);
			assert.deepEqual(out.map(f => f.page), [1, 1, 2, 3]);
			assert.deepEqual(out.map(f => f.orderOnPage), [1, 2, 1, 1]);
		});
	});

	describe("applyFigureNumbers + parse", function () {
		it("should map LLM numbers onto f{N-1} ids", function () {
			let cands = MF().assignFigureIds([
				{ page: 1, box: [0, 0, 1, 1], conf: 0.95 },
				{ page: 2, box: [0, 0, 1, 1], conf: 0.96 },
				{ page: 3, box: [0, 0, 1, 1], conf: 0.97 }
			]);
			// LLM says appearance c0 is Fig 2, c1 is Fig 1, c2 is Fig 3
			let figs = MF().applyFigureNumbers(cands, {
				c0: 2,
				c1: 1,
				c2: 3
			});
			assert.deepEqual(figs.map(f => f.number), [1, 2, 3]);
			assert.deepEqual(figs.map(f => f.id), ['f0', 'f1', 'f2']);
			assert.equal(figs[0].page, 2); // Fig 1 came from c1
			assert.equal(figs[1].page, 1);
		});

		it("should parse numbering JSON and ignore collisions", function () {
			let map = MF().parseFigureNumberingResponse(
				'Here you go:\n{"assignments":[{"id":"c0","figureNumber":2},{"id":"c1","figureNumber":2},{"id":"c2","figureNumber":1}]}',
				['c0', 'c1', 'c2']
			);
			assert.equal(map.get('c0'), 2);
			assert.isUndefined(map.get('c1')); // collision ignored after first
			assert.equal(map.get('c2'), 1);
		});

		it("should extract caption hints", function () {
			let hints = MF().extractCaptionHints(
				'Intro text.\nFigure 2: Architecture overview.\nMore text.\nFig. 3 Results.\n图 1 框架图\n'
			);
			assert.include(hints[0], 'Figure 2');
			assert.isTrue(hints.some(h => /Fig\.?\s*3/i.test(h)));
			assert.isTrue(hints.some(h => /图\s*1/.test(h)));
		});
	});

	describe("isCacheValid", function () {
		it("should accept a matching manifest", function () {
			assert.isTrue(MF().isCacheValid(
				{ version: 4, source: { mtime: 10, size: 20 }, figures: [] },
				{ mtime: 10, size: 20 }
			));
		});

		it("should reject mtime or size mismatches", function () {
			assert.isFalse(MF().isCacheValid(
				{ version: 4, source: { mtime: 10, size: 20 }, figures: [] },
				{ mtime: 11, size: 20 }
			));
		});

		it("should reject a wrong version or missing source", function () {
			assert.isFalse(MF().isCacheValid(
				{ version: 2, source: { mtime: 10, size: 20 }, figures: [] },
				{ mtime: 10, size: 20 }
			));
			assert.isFalse(MF().isCacheValid(null, { mtime: 10, size: 20 }));
		});
	});

	describe("caption-driven numbering", function () {
		var item;
		var attachment;
		var textStub, confStub, chatStub;
		var png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

		before(async function () {
			item = await createDataObject('item', { title: 'Numbering paper' });
			attachment = await importFileAttachment('test.pdf', { parentID: item.id });
		});

		after(async function () {
			if (item) {
				await item.eraseTx();
			}
		});

		beforeEach(async function () {
			try {
				let dir = await MF().cacheDirForAttachment(attachment);
				if (dir && (await IOUtils.exists(dir))) {
					await IOUtils.remove(dir, { recursive: true });
				}
			}
			catch (e) {}
		});

		afterEach(function () {
			textStub?.restore();
			confStub?.restore();
			chatStub?.restore();
			textStub = confStub = chatStub = null;
		});

		function stubPages(pages) {
			textStub = sinon.stub(Ahafrog.AI.Context, 'getAttachmentText').resolves({
				pages,
				text: pages.map(p => p.text).join('\n\n')
			});
		}

		it("should number a lone figure by its caption, not as Figure 1", async function () {
			stubPages([{ number: 5, text: 'Figure 3 | Cortical networks involved in the task.' }]);
			confStub = sinon.stub(Ahafrog.AI.Provider, 'isConfigured').resolves(false);

			let manifest = await MF().ensure(attachment, {
				detect: async () => [{ page: 5, box: [1, 2, 3, 4], conf: 0.95, bytes: png }]
			});
			assert.equal(manifest.figures.length, 1);
			assert.equal(manifest.figures[0].number, 3);
			assert.equal(manifest.figures[0].id, 'f2');
		});

		it("should number every candidate from captions without an LLM call", async function () {
			stubPages([
				{ number: 2, text: 'Figure 2 | An early figure.' },
				{ number: 4, text: 'Figure 5 | A later figure.' }
			]);
			confStub = sinon.stub(Ahafrog.AI.Provider, 'isConfigured').resolves(true);
			chatStub = sinon.stub(Ahafrog.AI.Provider, 'chat').rejects(
				new Error('the LLM should not be needed when captions cover every candidate')
			);

			let manifest = await MF().ensure(attachment, {
				detect: async () => [
					{ page: 2, box: [1, 2, 3, 4], conf: 0.95, bytes: png },
					{ page: 4, box: [1, 2, 3, 4], conf: 0.94, bytes: png }
				]
			});
			assert.isFalse(chatStub.called);
			assert.deepEqual(
				manifest.figures.map(f => [f.page, f.number]).sort(),
				[[2, 2], [4, 5]].sort()
			);
		});

		it("should keep caption numbers when the LLM reply is unparseable", async function () {
			// One hinted page, one unhinted -- the LLM is consulted, replies
			// truncated JSON (the maxTokens failure mode from the field), and the
			// caption-derived number must survive instead of appearance order
			stubPages([{ number: 2, text: 'Figure 4 | Hinted caption.' }]);
			confStub = sinon.stub(Ahafrog.AI.Provider, 'isConfigured').resolves(true);
			chatStub = sinon.stub(Ahafrog.AI.Provider, 'chat').resolves('{"assignments":[{"id":"c0","figu');

			let manifest = await MF().ensure(attachment, {
				detect: async () => [
					{ page: 2, box: [1, 2, 3, 4], conf: 0.95, bytes: png },
					{ page: 3, box: [1, 2, 3, 4], conf: 0.94, bytes: png }
				]
			});
			assert.deepEqual(
				manifest.figures.map(f => [f.page, f.number]).sort(),
				[[2, 4], [3, 1]].sort()
			);
		});

		it("should renumber a stale v3 cache without re-running detection", async function () {
			stubPages([{ number: 5, text: 'Figure 3 | The only figure.' }]);
			confStub = sinon.stub(Ahafrog.AI.Provider, 'isConfigured').resolves(false);

			let dir = await MF().cacheDirForAttachment(attachment);
			let stat = await MF().getSourceStat(attachment);
			await IOUtils.makeDirectory(PathUtils.join(dir, 'mains'), {
				ignoreExisting: true, createAncestors: true
			});
			await IOUtils.writeUTF8(PathUtils.join(dir, 'manifest.json'), JSON.stringify({
				version: 3,
				source: stat,
				figures: [{
					id: 'f0', number: 1, page: 5, box: [1, 2, 3, 4], conf: 0.95,
					file: 'mains/f0.png', appearanceIndex: 0, orderOnPage: 1
				}]
			}));
			await IOUtils.write(PathUtils.join(dir, 'mains', 'f0.png'), png);

			let detectCalls = 0;
			let manifest = await MF().ensure(attachment, {
				detect: async () => {
					detectCalls++;
					return [];
				}
			});
			assert.equal(detectCalls, 0, 'renumbering must not pay for detection again');
			assert.equal(manifest.version, 4);
			assert.equal(manifest.figures[0].number, 3);
			assert.equal(manifest.figures[0].id, 'f2');
			let bytes = await IOUtils.read(MF().figurePath(dir, 'mains/f2.png'));
			assert.equal(bytes.length, png.length);
		});
	});

	describe("ensure + getTop", function () {
		var item;
		var attachment;

		before(async function () {
			item = await createDataObject('item', { title: 'Main figure paper' });
			attachment = await importFileAttachment('test.pdf', { parentID: item.id });
		});

		after(async function () {
			if (item) {
				await item.eraseTx();
			}
		});

		it("should number with injected LLM map and keep vision top by conf", async function () {
			let png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
			let assigned = null;
			let manifest = await MF().ensure(attachment, {
				detect: async () => [
					{ page: 2, box: [1, 2, 3, 4], conf: 0.97, bytes: png },
					{ page: 1, box: [5, 6, 7, 8], conf: 0.92, bytes: png },
					{ page: 4, box: [0, 0, 1, 1], conf: 0.5, bytes: png }
				],
				// Flip numbers relative to appearance: page1→Fig2, page2→Fig1
				assignNumbers: async (cands) => {
					assigned = cands.map(c => ({ id: c.candId, page: c.page }));
					return new Map([
						[cands[0].candId, 2],
						[cands[1].candId, 1]
					]);
				}
			});
			assert.ok(assigned, 'assignNumbers should run');
			assert.deepEqual(assigned.map(a => a.page), [1, 2]);
			assert.equal(manifest.figures.length, 2);
			assert.equal(manifest.figures[0].number, 1);
			assert.equal(manifest.figures[0].page, 2);
			assert.equal(manifest.figures[1].number, 2);
			assert.equal(manifest.figures[1].page, 1);

			let top = await MF().getTop(attachment, 1);
			assert.equal(top.length, 1);
			assert.equal(top[0].number, 1); // higher conf was page2 → Fig 1
			assert.equal(top[0].conf, 0.97);
		});

		it("should share one in-flight run between concurrent callers", async function () {
			// Detection can take minutes on a long PDF; before dedup, the chat
			// context and the thumbnail rail each ran it, and the second run's
			// cache clear raced the first run's freshly written crops
			try {
				let dir = await MF().cacheDirForAttachment(attachment);
				if (dir && (await IOUtils.exists(dir))) {
					await IOUtils.remove(dir, { recursive: true });
				}
			}
			catch (e) {}

			let png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
			let detectCalls = 0;
			let detect = async () => {
				detectCalls++;
				await Zotero.Promise.delay(50);
				return [{ page: 1, box: [1, 2, 3, 4], conf: 0.95, bytes: png }];
			};
			let assignNumbers = async cands => new Map([[cands[0].candId, 1]]);

			let [a, b] = await Promise.all([
				MF().ensure(attachment, { detect, assignNumbers }),
				MF().ensure(attachment, { detect, assignNumbers })
			]);
			assert.equal(detectCalls, 1, 'concurrent ensure() calls should share one detection');
			assert.equal(a.figures.length, 1);
			assert.deepEqual(b.figures, a.figures);
		});

		it("should resolve figure thumbs from session cache when turn index lacks assets", async function () {
			MF().clearCitationCache();
			// Bust disk cache from the previous ensure on this attachment
			try {
				let dir = await MF().cacheDirForAttachment(attachment);
				if (dir && (await IOUtils.exists(dir))) {
					await IOUtils.remove(dir, { recursive: true });
				}
			}
			catch (e) {}

			let png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
			await MF().ensure(attachment, {
				detect: async () => [
					{ page: 3, box: [1, 2, 3, 4], conf: 0.95, bytes: png }
				],
				assignNumbers: async (cands) => new Map([[cands[0].candId, 2]])
			});
			let top = await MF().getTopForAttachments([attachment], { perItem: 1 });
			assert.equal(top.length, 1);
			assert.equal(top[0].id, 'f1'); // paper Fig 2 → id f1
			assert.equal(top[0].number, 2);

			let index = new Map();
			MF().registerInIndex(index, top);
			assert.isTrue(index.has(`item:${item.key}#f1`));

			// Empty turn index -- the failure mode from the screenshot
			MF().clearCitationCache();
			MF().rememberCitation(`item:${item.key}#f1`, {
				key: item.key,
				itemID: item.id,
				page: 3,
				figureId: 'f1',
				figureNumber: 2,
				figurePath: top[0].path,
				figureDataURL: top[0].dataURL
			});
			let emptyIndex = new Map();
			let resolved = Ahafrog.AI.Context.resolveCitation(
				`item:${item.key}#f1`,
				emptyIndex,
				item.libraryID
			);
			assert.ok(resolved);
			assert.ok(resolved.figureDataURL || resolved.figurePath);
			assert.equal(resolved.figureNumber, 2);
			assert.equal(resolved.item.id, item.id);
		});
	});

	describe("figureSrc + assetCatalogFor", function () {
		it("should build a stable relative src per figure", function () {
			assert.equal(MF().figureSrc('ABCD1234', 'f2'), 'figures/ABCD1234-f2.png');
		});

		it("should map figures to catalog entries", function () {
			let cat = MF().assetCatalogFor([
				{ itemKey: 'ABCD1234', id: 'f0', number: 1, page: 3, path: '/x/a.png' },
				{ itemKey: 'ABCD1234', id: 'f1', number: 2, page: 5, path: '/x/b.png' }
			]);
			assert.deepEqual(cat, [
				{ citationId: 'item:ABCD1234#f0', src: 'figures/ABCD1234-f0.png', path: '/x/a.png', page: 3, number: 1 },
				{ citationId: 'item:ABCD1234#f1', src: 'figures/ABCD1234-f1.png', path: '/x/b.png', page: 5, number: 2 }
			]);
		});

		it("should skip figures missing key or id", function () {
			let cat = MF().assetCatalogFor([
				{ itemKey: 'ABCD1234', id: '', page: 1 },
				{ itemKey: '', id: 'f0', page: 1 }
			]);
			assert.deepEqual(cat, []);
		});
	});

	describe("spreading figures across a notebook's papers", function () {
		// A notebook's scope is a whole collection. The old allocation walked
		// papers in order and stopped at the global cap, so with cap 4 and 2
		// per paper only the FIRST TWO papers ever contributed a figure and
		// every later paper silently had none.
		function fakeAttachments(n) {
			return Array.from({ length: n }, (_, i) => ({
				id: 100 + i,
				parentItemID: null,
				key: `PAPER${i}`
			}));
		}

		// Stubbed at the manifest/pixels seam so the round-robin itself is what
		// runs. loadFigure is also asserted to be called only for chosen
		// figures -- reading every crop then discarding most is the memory
		// problem a whole-collection scope would hit
		var loadCalls;

		function stubFigureIO(perPaperAvailable) {
			loadCalls = [];
			let rankStub = sinon.stub(MF(), 'rankedManifestFigures').callsFake(
				async (attachment, n) => Array.from(
					{ length: Math.min(n, perPaperAvailable) },
					(_, i) => ({ id: `f${i}`, number: i + 1, page: i + 1, conf: 0.95,
						file: `mains/f${i}.png` })
				)
			);
			let loadStub = sinon.stub(MF(), 'loadFigure').callsFake(async (attachment, entry) => {
				loadCalls.push(`${attachment.key}-${entry.id}`);
				return { id: entry.id, number: entry.number, page: entry.page,
					box: null, conf: entry.conf,
					path: `/x/${attachment.key}-${entry.id}.png`, dataURL: 'd' };
			});
			return { restore: () => { rankStub.restore(); loadStub.restore(); } };
		}

		it("should give every paper a figure before any paper gets a second", async function () {
			let stub = stubFigureIO(3);
			try {
				let out = await MF().getTopForAttachments(fakeAttachments(6), {
					perItem: 2, globalCap: 6
				});
				let keys = [...new Set(out.map(f => f.itemKey))];
				assert.lengthOf(keys, 6, 'every paper should be represented');
				assert.lengthOf(out, 6);
			}
			finally {
				stub.restore();
			}
		});

		it("should still respect the global cap when papers outnumber it", async function () {
			// Sending one image per paper to the model is what the cap protects;
			// the point is that the cap now spreads rather than truncating
			let stub = stubFigureIO(3);
			try {
				let out = await MF().getTopForAttachments(fakeAttachments(10), {
					perItem: 2, globalCap: 4
				});
				assert.lengthOf(out, 4);
				assert.lengthOf(new Set(out.map(f => f.itemKey)), 4,
					'the four slots should come from four different papers');
				assert.lengthOf(loadCalls, 4,
					'only the chosen crops should be read off disk');
			}
			finally {
				stub.restore();
			}
		});

		it("should use the leftover budget for second figures", async function () {
			let stub = stubFigureIO(3);
			try {
				let out = await MF().getTopForAttachments(fakeAttachments(2), {
					perItem: 2, globalCap: 4
				});
				assert.lengthOf(out, 4);
				let byPaper = {};
				out.forEach(f => { byPaper[f.itemKey] = (byPaper[f.itemKey] || 0) + 1; });
				assert.deepEqual(byPaper, { PAPER0: 2, PAPER1: 2 });
			}
			finally {
				stub.restore();
			}
		});

		it("should skip a paper with no figures without wasting its slot", async function () {
			let rankStub = sinon.stub(MF(), 'rankedManifestFigures').callsFake(
				async (attachment, n) => attachment.key === 'PAPER1'
					? []
					: Array.from({ length: Math.min(n, 2) }, (_, i) => ({
						id: `f${i}`, number: i + 1, page: 1, conf: 0.9,
						file: `mains/f${i}.png` }))
			);
			let loadStub = sinon.stub(MF(), 'loadFigure').callsFake(async (attachment, entry) => ({
				id: entry.id, number: entry.number, page: entry.page, box: null,
				conf: entry.conf, path: `/x/${attachment.key}-${entry.id}.png`, dataURL: 'd'
			}));
			let stub = { restore: () => { rankStub.restore(); loadStub.restore(); } };
			try {
				let out = await MF().getTopForAttachments(fakeAttachments(3), {
					perItem: 2, globalCap: 4
				});
				assert.notInclude(out.map(f => f.itemKey), 'PAPER1');
				assert.lengthOf(out, 4, 'the empty paper must not eat a slot');
			}
			finally {
				stub.restore();
			}
		});
	});

	describe("extraction concurrency", function () {
		it("should not detect every paper at once", async function () {
			// ensureForItems used Promise.all over the whole collection. One
			// long PDF already takes minutes; twenty in parallel wedges the UI
			let running = 0;
			let peak = 0;
			let ensureStub = sinon.stub(MF(), 'ensure').callsFake(async () => {
				running++;
				peak = Math.max(peak, running);
				await Zotero.Promise.delay(20);
				running--;
				return { version: 4, source: {}, figures: [] };
			});
			let topStub = sinon.stub(MF(), 'getTopForAttachments').resolves([]);
			let items = Array.from({ length: 8 }, (_, i) => ({
				isRegularItem: () => true,
				getBestAttachment: async () => ({
					id: 200 + i, key: `A${i}`, isPDFAttachment: () => true
				})
			}));
			try {
				await MF().ensureForItems(items);
				assert.equal(ensureStub.callCount, 8, 'every paper is still extracted');
				assert.isAtMost(peak, 3, `ran ${peak} detections at once`);
			}
			finally {
				ensureStub.restore();
				topStub.restore();
			}
		});
	});

	describe("buildContext", function () {
		it("should bundle figures, vision, catalog, and a registrar", async function () {
			let figures = [
				{ itemKey: 'ABCD1234', id: 'f0', number: 1, page: 2, conf: 0.95,
				  path: '/x/a.png', dataURL: 'data:image/png;base64,AAA', attachmentID: null }
			];
			let stub = sinon.stub(MF(), 'ensureForItems').resolves(figures);
			try {
				let ctx = await MF().buildContext([], { topN: 2, cap: 4 });
				assert.equal(ctx.figures.length, 1);
				assert.isTrue(ctx.vision.hasFigures);
				assert.equal(ctx.assetCatalog[0].src, 'figures/ABCD1234-f0.png');
				// registerIn always warms the session cache; the turn-index write
				// depends on resolving a real item (covered by ensure+getTop above)
				let map = new Map();
				assert.equal(ctx.registerIn(map), map);
				assert.equal(MF().lookupCitation('item:ABCD1234#f0').figureNumber, 1);
			}
			finally {
				stub.restore();
				MF().clearCitationCache();
			}
		});

		it("should degrade to empty vision when no figures", async function () {
			let stub = sinon.stub(MF(), 'ensureForItems').resolves([]);
			try {
				let ctx = await MF().buildContext([], {});
				assert.isFalse(ctx.vision.hasFigures);
				assert.deepEqual(ctx.assetCatalog, []);
			}
			finally {
				stub.restore();
			}
		});
	});

	describe("extraction progress", function () {
		it("should report how many papers are done, not just one paper's phases", async function () {
			// The notebook shows this while a collection extracts. Per-paper
			// phases alone can't say "3 of 12": that is the only number that
			// tells a waiting user whether anything is happening
			let seen = [];
			let ensureStub = sinon.stub(MF(), 'ensure').callsFake(async () => {
				await Zotero.Promise.delay(5);
				return { version: 4, source: {}, figures: [] };
			});
			let topStub = sinon.stub(MF(), 'getTopForAttachments').resolves([]);
			let items = Array.from({ length: 3 }, (_, i) => ({
				isRegularItem: () => true,
				getBestAttachment: async () => ({
					id: 900 + i, key: `P${i}`, isPDFAttachment: () => true
				})
			}));
			try {
				await MF().ensureForItems(items, {
					onProgress: report => seen.push(report)
				});
				let paperReports = seen.filter(r => r && r.total);
				assert.isNotEmpty(paperReports, 'progress should carry a paper count');
				assert.equal(paperReports[paperReports.length - 1].total, 3);
				assert.equal(paperReports[paperReports.length - 1].done, 3);
			}
			finally {
				ensureStub.restore();
				topStub.restore();
			}
		});
	});
});
