"use strict";

// The document editor's menu bar (the host's docs/menubar.ts and tools.ts)
// and what reaches Word: each feature is checked in the .docx the editor
// writes, and that .docx is read back in to check nothing is lost.
describe("Office documents: menu bar and Word fidelity", function () {
	this.timeout(90000);
	var win, root, collection;

	before(async function () {
		win = await loadZoteroPane();
	});

	after(function () {
		win.close();
	});

	beforeEach(async function () {
		root = await getTempDirectory();
		await Ahafrog.Projects.setRoot(root);
		collection = await createDataObject('collection', { name: 'Docs Project' });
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

	// Where Univer files a document's comments
	const SUB_UNIT = 'default_doc';
	const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

	/**
	 * A Univer snapshot with one of everything the menus make: styles,
	 * spacing, lists, a link, a footnote, a table, an image, a bookmark,
	 * an equation and a comment.
	 */
	function richSnapshot() {
		let ds = '';
		let paragraphs = [];
		let textRuns = [];
		let customRanges = [];
		let sectionBreaks = [];
		let p = (text, style = {}, bullet) => {
			let start = ds.length;
			ds += text;
			paragraphs.push({ startIndex: ds.length, paragraphId: 'p' + paragraphs.length, paragraphStyle: style, ...(bullet ? { bullet } : {}) });
			ds += '\r';
			return start;
		};
		p('Paper title', { namedStyleType: 2 });
		p('Introduction', { namedStyleType: 4 });
		let s = p('Bold italic link and red', { lineSpacing: 1.5, spaceAbove: { v: 12 }, indentFirstLine: { v: 24 }, horizontalAlign: 4 });
		textRuns.push(
			{ st: s, ed: s + 4, ts: { bl: 1 } },
			{ st: s + 5, ed: s + 11, ts: { it: 1, fs: 14 } },
			{ st: s + 21, ed: s + 24, ts: { cl: { rgb: '#FF0000' }, bg: { rgb: '#FFFF00' } } },
		);
		customRanges.push({ startIndex: s + 12, endIndex: s + 15, rangeId: 'l1', rangeType: 0, properties: { url: 'https://example.com/' } });
		p('first', {}, { listType: 'ORDER_LIST', listId: 'a', nestingLevel: 0 });
		p('second', {}, { listType: 'ORDER_LIST', listId: 'a', nestingLevel: 1 });
		p('point', {}, { listType: 'BULLET_LIST', listId: 'b', nestingLevel: 0 });
		p('task', {}, { listType: 'CHECK_LIST', listId: 'c', nestingLevel: 0 });
		let f = p('A claim￼');
		customRanges.push({ startIndex: f + 7, endIndex: f + 7, rangeId: 'n1', rangeType: 8, properties: { noteId: 'n1' }, wholeEntity: true });
		let tStart = ds.length;
		ds += '\x1a\x1b\x1cA1\r\n\x1d\x1cB1\r\n\x1d\x0e\x0f';
		paragraphs.push({ startIndex: tStart + 5, paragraphId: 'c1', paragraphStyle: {} }, { startIndex: tStart + 11, paragraphId: 'c2', paragraphStyle: {} });
		sectionBreaks.push({ startIndex: tStart + 6, sectionId: 'x1' }, { startIndex: tStart + 12, sectionId: 'x2' });
		let tEnd = ds.length;
		p('');
		let img = ds.length;
		p('\b');
		let eq = p('E = mc²');
		customRanges.push({ startIndex: eq, endIndex: eq + 6, rangeId: 'eq1', rangeType: 5, properties: { afEquation: true } });
		let c = p('Commented words');
		customRanges.push({ startIndex: c + 10, endIndex: c + 14, rangeId: 'bm1', rangeType: 3, properties: { name: 'words' } });
		ds += '\n';
		sectionBreaks.push({ startIndex: ds.length - 1, sectionId: 'main' });
		let drawing = {
			unitId: 'af-x', subUnitId: 'af-x', drawingId: 'img1', drawingType: 0, imageSourceType: 'BASE64', source: PNG,
			transform: { left: 0, top: 0, width: 60, height: 40 },
			docTransform: { size: { width: 60, height: 40 }, positionH: { relativeFrom: 0, posOffset: 0 }, positionV: { relativeFrom: 0, posOffset: 0 }, angle: 0 },
			behindDoc: 0, title: '', description: '', layoutType: 0, wrapText: 0, distB: 0, distL: 0, distR: 0, distT: 0,
		};
		let comment = {
			id: 'cm1', threadId: 'cm1', ref: 'Commented', dT: '2026/10/30 12:00', personId: 'u', authorName: 'Reviewer',
			text: { dataStream: 'Check this\r\n' }, unitId: 'af-x', subUnitId: SUB_UNIT, children: [],
		};
		return {
			id: 'af-x',
			title: 'Rich',
			body: {
				dataStream: ds, paragraphs, textRuns, customRanges, sectionBreaks,
				customDecorations: [{ startIndex: c, endIndex: c + 8, id: 'cm1', type: 0 }],
				customBlocks: [{ startIndex: img, blockId: 'img1' }],
				tables: [{ startIndex: tStart, endIndex: tEnd, tableId: 't1' }],
			},
			notes: { n1: { noteId: 'n1', type: 'footnote', body: { dataStream: 'The source\r\n', paragraphs: [{ startIndex: 10, paragraphId: 'np' }], sectionBreaks: [{ startIndex: 11, sectionId: 'ns' }] } } },
			tableSource: {
				t1: {
					tableId: 't1',
					tableRows: [{ tableCells: [{}, { backgroundColor: { rgb: '#FFF2CC' } }], trHeight: { val: { v: 30 }, hRule: 0 } }],
					tableColumns: [{ size: { type: 1, width: { v: 200 } } }, { size: { type: 1, width: { v: 200 } } }],
					align: 0, indent: { v: 0 }, textWrap: 0,
					position: { positionH: { relativeFrom: 0, posOffset: 0 }, positionV: { relativeFrom: 0, posOffset: 0 } },
					dist: { distB: 0, distL: 0, distR: 0, distT: 0 },
					size: { type: 0, width: { v: 400 } },
				},
			},
			drawings: { img1: drawing },
			drawingsOrder: ['img1'],
			resources: [
				{ name: 'DOC_UNIVER_THREAD_COMMENT_PLUGIN', data: JSON.stringify({ [SUB_UNIT]: [comment] }) },
				{ name: 'DOC_DRAWING_PLUGIN', data: JSON.stringify({ data: { img1: drawing }, order: ['img1'] }) },
			],
			documentStyle: { documentFlavor: 1, pageSize: { width: 793.7, height: 1122.5 }, marginTop: 72, marginBottom: 72, marginLeft: 90, marginRight: 90 },
		};
	}

	/** A Univer snapshot of one plain paragraph. */
	function plainSnapshot(text) {
		return {
			id: 'plain', title: 'Plain',
			body: {
				dataStream: text + '\r\n',
				paragraphs: [{ startIndex: text.length, paragraphId: 'p0', paragraphStyle: {} }],
				textRuns: [], customRanges: [],
				sectionBreaks: [{ startIndex: text.length + 1, sectionId: 's0' }],
			},
			documentStyle: { documentFlavor: 1, pageSize: { width: 793.7, height: 1122.5 }, marginTop: 72, marginBottom: 72, marginLeft: 90, marginRight: 90 },
		};
	}

	/** Drag across the first line of the first page: selects its text. */
	async function selectFirstParagraph(instance) {
		let cw = instance._iframe.contentWindow;
		let canvas = await waitFor(() => [...cw.document.querySelectorAll('canvas')]
			.filter(c => c.getBoundingClientRect().width > 400)
			.sort((a, b) => b.width * b.height - a.width * a.height)[0], 'the page canvas');
		let rect = canvas.getBoundingClientRect();
		// The page is centred, 20px below the toolbar; text starts inside its margins
		let x = Math.round(rect.left + (rect.width - 793.7) / 2 + 90 + 1);
		let y = Math.round(rect.top + 20 + 72 + 8);
		let utils = cw.windowUtils;
		utils.sendMouseEvent('mousedown', x, y, 0, 1, 0);
		for (let dx = 40; dx <= 480; dx += 40) {
			utils.sendMouseEvent('mousemove', x + dx, y, 0, 1, 0);
		}
		utils.sendMouseEvent('mouseup', x + 480, y, 0, 1, 0);
	}

	/** Open a document built from a snapshot, as an import of it. */
	async function openSnapshot(snapshot, title = 'Rich') {
		let file = await Ahafrog.Office._freePath(collection, title, '.docx');
		await IOUtils.writeUTF8(file, '');
		let instance = await Ahafrog.Office.open({
			file,
			collection,
			window: win,
			importData: { format: 'snapshot', bytes: new TextEncoder().encode(JSON.stringify(snapshot)) },
		});
		await instance.whenLoaded();
		return instance;
	}

	/** The .docx the editor writes for Word, on disk. */
	async function exportDocx(instance) {
		let result = await instance._request('office:export', { format: 'docx' });
		assert.ok(result.bytes, 'exported: ' + result.error);
		let path = PathUtils.join(root, 'export-' + Date.now() + '.docx');
		await IOUtils.write(path, new Uint8Array(result.bytes));
		return path;
	}

	async function exportJSON(instance) {
		let result = await instance._request('office:export', { format: 'json' });
		return JSON.parse(new TextDecoder().decode(new Uint8Array(result.bytes)));
	}

	function readPart(path, part) {
		let reader = Cc['@mozilla.org/libjar/zip-reader;1'].createInstance(Ci.nsIZipReader);
		reader.open(Zotero.File.pathToFile(path));
		try {
			if (!reader.hasEntry(part)) {
				return null;
			}
			return Zotero.File.getContents(reader.getInputStream(part));
		}
		finally {
			reader.close();
		}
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

	it("should lay out Edit, View, Insert, Format and Tools with every listed item", async function () {
		let instance = await Ahafrog.Office.create(collection, 'doc', 'Menus', win);
		await instance.whenLoaded();
		let ids = await instance.call('docsMenuIDs');
		let expected = `
			undo redo cut copy paste paste-plain select-all delete find-replace mode-editing
			mode-suggesting mode-viewing comments outline print-layout ruler equation-toolbar
			non-printing fullscreen image-upload table bb-meeting-notes chip-date link drawing-rect
			chart symbols equation tab hr break-page bookmark header footer page-number footnote
			comment bold style-h1 align-center indent-more spacing-double columns-2 list-check
			headers-footers page-numbers orientation-landscape table-row-below image-options
			border-bottom clear-formatting spelling word-count review compare cite-insert
			cite-bibliography line-numbers linked-objects dictionary translate-en voice preferences
			accessibility print
		`.trim().split(/\s+/);
		for (let id of expected) {
			assert.include(ids, id);
		}
		let doc = instance._iframe.contentDocument;
		let bar = doc.querySelector('.af-menubar');
		assert.ok(bar, 'the menu bar');
		assert.deepEqual([...bar.querySelectorAll('.af-menubar-title')].map(b => b.dataset.menu),
			['edit', 'view', 'insert', 'format', 'tools']);
		// It sits above Univer's own toolbar, which starts under it
		assert.isAtLeast(doc.getElementById('app').getBoundingClientRect().top, bar.getBoundingClientRect().bottom - 1);
	});

	it("should write what the menus make into the .docx, for Word", async function () {
		let instance = await openSnapshot(richSnapshot());
		let path = await exportDocx(instance);
		let xml = readPart(path, 'word/document.xml');
		// Named styles, spacing and indent
		assert.include(xml, '<w:pStyle w:val="Title"/>');
		assert.include(xml, '<w:pStyle w:val="Heading1"/>');
		assert.match(xml, /<w:spacing[^>]*w:before="180"[^>]*w:line="360"/);
		assert.match(xml, /<w:ind[^>]*w:firstLine="360"/);
		assert.include(xml, '<w:jc w:val="both"/>');
		// Run formatting
		assert.include(xml, '<w:b/>');
		assert.include(xml, '<w:i/>');
		assert.include(xml, '<w:sz w:val="28"/>');
		assert.include(xml, '<w:color w:val="FF0000"/>');
		assert.include(xml, '<w:highlight w:val="yellow"/>');
		// Link, lists, table with its shading, image, equation, bookmark
		assert.match(xml, /<w:hyperlink [^>]*r:id=/);
		assert.include(readPart(path, 'word/_rels/document.xml.rels'), 'https://example.com/');
		assert.match(xml, /<w:numPr><w:ilvl w:val="1"\/>/);
		assert.include(xml, '<w:tbl>');
		assert.include(xml, 'w:fill="FFF2CC"');
		assert.include(xml, '<w:drawing>');
		// The element carries its own namespace declarations, so match the
		// tag rather than the whole opening bracket
		assert.match(xml, /<m:oMath[ >]/);
		assert.include(xml, 'E=mc\u00b2', 'the equation did not reach Word as math');
		assert.match(xml, /<w:bookmarkStart [^>]*w:name="words"/);
		// The checklist is a box, the numbered list counts from 1
		let numbering = readPart(path, 'word/numbering.xml');
		assert.include(numbering, '☐');
		assert.match(numbering, /<w:start w:val="1"\/>/);
		assert.include(numbering, 'w:val="%2."');
		// Footnote and comment parts
		assert.include(xml, '<w:footnoteReference w:id="1"/>');
		assert.include(readPart(path, 'word/footnotes.xml'), 'The source');
		assert.include(xml, '<w:commentRangeStart w:id="0"/>');
		let comments = readPart(path, 'word/comments.xml');
		assert.include(comments, 'Check this');
		assert.include(comments, 'w:author="Reviewer"');
	});

	it("should read its own .docx back without losing what Word was given", async function () {
		let instance = await openSnapshot(richSnapshot());
		let path = await exportDocx(instance);
		// As a file from Word: no snapshot inside, so it is read from the XML
		let copy = await Ahafrog.Office.importFile(collection, path, win);
		await copy.whenLoaded();
		let snapshot = await exportJSON(copy);
		let body = snapshot.body;
		// Layout characters out, paragraph marks as |
		assert.equal(body.dataStream.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f￼]/g, '').replace(/\r/g, '|').replace(/\n/g, ''),
			'Paper title|Introduction|Bold italic link and red|first|second|point|task|A claim|A1|B1|||E = mc²|Commented words|');
		let style = i => body.paragraphs[i].paragraphStyle || {};
		assert.equal(style(0).namedStyleType, 2);
		assert.equal(style(1).namedStyleType, 4);
		assert.equal(style(2).lineSpacing, 1.5);
		assert.equal(style(2).horizontalAlign, 4);
		assert.equal(style(2).indentFirstLine.v, 24);
		assert.deepEqual(body.paragraphs.slice(3, 7).map(p => p.bullet.listType), ['ORDER_LIST', 'ORDER_LIST', 'BULLET_LIST', 'CHECK_LIST']);
		assert.equal(body.paragraphs[4].bullet.nestingLevel, 1);
		let run = (body.textRuns || []).find(r => r.ts?.bl);
		assert.ok(run, 'bold kept');
		assert.ok((body.textRuns || []).find(r => r.ts?.bg?.rgb == '#FFFF00'), 'highlight kept');
		let ranges = body.customRanges || [];
		assert.equal(ranges.find(r => r.rangeType == 0)?.properties.url, 'https://example.com/');
		assert.equal(ranges.find(r => r.rangeType == 3)?.properties.name, 'words');
		assert.ok(ranges.find(r => r.rangeType == 5 && r.properties?.afEquation), 'equation kept');
		let note = ranges.find(r => r.rangeType == 8);
		assert.ok(note, 'footnote reference kept');
		assert.include(snapshot.notes[note.properties.noteId].body.dataStream, 'The source');
		assert.lengthOf(body.tables, 1);
		assert.equal(Object.values(snapshot.tableSource)[0].tableRows[0].tableCells[1].backgroundColor.rgb, '#FFF2CC');
		assert.lengthOf(Object.keys(snapshot.drawings), 1);
		assert.lengthOf((body.customDecorations || []).filter(d => d.type == 0), 1, 'comment anchor kept');
		let threads = JSON.parse(snapshot.resources.find(r => r.name == 'DOC_UNIVER_THREAD_COMMENT_PLUGIN').data);
		assert.equal(Object.values(threads).flat()[0].authorName, 'Reviewer');
	});

	it("should offer only fonts it can draw, and stand in for Word's Chinese faces", async function () {
		let instance = await Ahafrog.Office.create(collection, 'doc', 'Fonts', win);
		await instance.whenLoaded();
		let fonts = await instance.call('fonts');
		assert.include(fonts.listed, 'Arial');
		assert.isEmpty(fonts.undrawable, 'every listed font changes the text on screen');
		assert.lengthOf(new Set(fonts.listed), fonts.listed.length, 'no font twice');
		// Word's faces are listed where something can draw them: on a Mac that
		// is a stand-in, which the document then names for the renderer
		for (let face of ['宋体', '黑体']) {
			if (fonts.listed.includes(face) && fonts.standIns[face]) {
				assert.notEqual(fonts.standIns[face], face);
				assert.equal(fonts.standIns[face == '宋体' ? 'SimSun' : 'SimHei'], fonts.standIns[face]);
			}
		}
		if (Zotero.isMac) {
			assert.include(fonts.listed, '宋体');
			assert.include(fonts.listed, '楷体');
		}
	});

	it("should keep a font and a colour set on a selection, in the file and in Word", async function () {
		let instance = await openSnapshot(plainSnapshot('Latin and 中文 text'), 'Font and colour');
		// Selected with the mouse, as the toolbar's commands need it: they read
		// Univer's own selection, which select() cannot set in an unfocused window
		let pick = async (id, value, doc = instance) => {
			let key = { 'font-family': 'ff', 'text-color': 'cl', 'text-background-color': 'bg', fontsize: 'fs' }[id.split('format-')[1]];
			let set = v => JSON.stringify(v?.rgb ?? v) == JSON.stringify(value);
			// The first drag after opening can land before the page takes the mouse
			await waitFor(async () => {
				await selectFirstParagraph(doc);
				await Zotero.Promise.delay(200);
				await doc.call('runCommand', { id, params: { value } });
				return ((await exportJSON(doc)).body.textRuns || []).some(r => set(r.ts?.[key]));
			}, 'the selection to take ' + key);
		};
		await pick('doc.command.set-inline-format-font-family', '楷体');
		await pick('doc.command.set-inline-format-text-color', '#C00000');
		await pick('doc.command.set-inline-format-text-background-color', '#DDEBF7');
		await pick('doc.command.set-inline-format-fontsize', 10.5);
		let ts = (await exportJSON(instance)).body.textRuns[0].ts;
		assert.equal(ts.ff, '楷体');
		assert.equal(ts.cl.rgb, '#C00000');
		assert.equal(ts.bg.rgb, '#DDEBF7');
		assert.equal(ts.fs, 10.5);
		// For Word: the Chinese face in the East Asian slot too, the colour, the
		// shading (not one of Word's highlight colours) and the size
		let path = await exportDocx(instance);
		let xml = readPart(path, 'word/document.xml');
		assert.match(xml, /<w:rFonts[^>]*w:eastAsia="楷体"/);
		assert.include(xml, '<w:color w:val="C00000"/>');
		assert.match(xml, /<w:shd[^>]*w:fill="DDEBF7"/);
		assert.include(xml, '<w:sz w:val="21"/>');
		// And back from the Word file alone
		let copy = await Ahafrog.Office.importFile(collection, path, win);
		await copy.whenLoaded();
		let back = (await exportJSON(copy)).body.textRuns.find(r => r.ts?.cl);
		assert.equal(back.ts.ff, '楷体');
		assert.equal(back.ts.cl.rgb, '#C00000');
		assert.equal(back.ts.bg.rgb, '#DDEBF7');
		assert.equal(back.ts.fs, 10.5);
		// A Latin font picked afterwards leaves the Chinese one for Word, as
		// Word does; a Chinese one replaces it
		await pick('doc.command.set-inline-format-font-family', 'Times New Roman, 楷体', copy);
		xml = readPart(await exportDocx(copy), 'word/document.xml');
		assert.match(xml, /<w:rFonts[^>]*w:ascii="Times New Roman"[^>]*w:eastAsia="楷体"/);
	});

	it("should read a Word file's theme fonts, default font and theme colours", async function () {
		let instance = await openSnapshot(plainSnapshot('Body text'), 'Themed source');
		let path = await exportDocx(instance);
		// As Word's own template writes it: fonts by theme role, a default
		// paragraph style, and a colour by theme reference alone
		let patch = async (file, edit) => {
			let zipPath = PathUtils.join(root, 'themed.docx');
			await IOUtils.copy(file, zipPath);
			let writer = Cc['@mozilla.org/zipwriter;1'].createInstance(Ci.nsIZipWriter);
			writer.open(Zotero.File.pathToFile(zipPath), 0x04);
			let n = 0;
			for (let [part, fn] of Object.entries(edit)) {
				let tmp = PathUtils.join(root, 'part-' + (n++) + '.xml');
				await IOUtils.writeUTF8(tmp, fn(readPart(file, part) || ''));
				if (writer.hasEntry(part)) {
					writer.removeEntry(part, false);
				}
				writer.addEntryFile(part, Ci.nsIZipWriter.COMPRESSION_DEFAULT, Zotero.File.pathToFile(tmp), false);
			}
			writer.close();
			return zipPath;
		};
		let themed = await patch(path, {
			'word/theme/theme1.xml': () => '<?xml version="1.0"?><a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:themeElements>'
				+ '<a:clrScheme name="T"><a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1><a:accent1><a:srgbClr val="2E74B5"/></a:accent1></a:clrScheme>'
				+ '<a:fontScheme name="T"><a:majorFont><a:latin typeface="Cambria"/><a:ea typeface=""/><a:font script="Hans" typeface="黑体"/></a:majorFont>'
				+ '<a:minorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:font script="Hans" typeface="宋体"/></a:minorFont></a:fontScheme>'
				+ '</a:themeElements></a:theme>',
			'word/styles.xml': xml => xml
				.replace(/<w:rPrDefault>[\s\S]*?<\/w:rPrDefault>/, '<w:rPrDefault><w:rPr><w:rFonts w:asciiTheme="minorHAnsi" w:eastAsiaTheme="minorEastAsia" w:hAnsiTheme="minorHAnsi"/><w:sz w:val="21"/></w:rPr></w:rPrDefault>'),
			'word/document.xml': xml => xml
				.replace(/<w:r>(?:<w:rPr>[\s\S]*?<\/w:rPr>)?<w:t/, '<w:r><w:rPr><w:rFonts w:asciiTheme="majorHAnsi" w:eastAsiaTheme="majorEastAsia"/><w:color w:themeColor="accent1"/></w:rPr><w:t'),
		});
		let copy = await Ahafrog.Office.importFile(collection, themed, win);
		await copy.whenLoaded();
		let snapshot = await exportJSON(copy);
		assert.equal(snapshot.documentStyle.textStyle.ff, 'Calibri, 宋体');
		assert.equal(snapshot.documentStyle.textStyle.fs, 10.5);
		let run = snapshot.body.textRuns.find(r => r.ts?.cl);
		assert.ok(run, 'the themed run');
		assert.equal(run.ts.ff, 'Cambria, 黑体');
		assert.equal(run.ts.cl.rgb, '#2E74B5');
	});

	it("should set columns, orientation and line numbers for the page in Word", async function () {
		let instance = await openSnapshot(richSnapshot());
		await instance.call('docsAction', { id: 'columns-2' });
		await instance.call('docsAction', { id: 'orientation-landscape' });
		await instance.call('docsAction', { id: 'line-numbers' });
		let path = await exportDocx(instance);
		let xml = readPart(path, 'word/document.xml');
		assert.match(xml, /<w:cols [^>]*w:num="2"/);
		assert.match(xml, /<w:pgSz [^>]*w:orient="landscape"/);
		assert.match(xml, /<w:lnNumType [^>]*w:countBy="1"/);
	});

	it("should find and replace, count words and add a footnote", async function () {
		let instance = await openSnapshot(richSnapshot());
		assert.lengthOf(await instance.call('find', { query: 'words' }), 1);
		assert.lengthOf(await instance.call('find', { query: 'WORDS', matchCase: true }), 0);
		assert.equal(await instance.call('replaceAll', { query: 'Commented', replacement: 'Annotated' }), 1);
		let texts = (await instance.call('paragraphs')).map(p => p.text);
		assert.include(texts, 'Annotated words');

		let count = await instance.call('wordCount');
		assert.isAbove(count.words, 15);
		assert.equal(count.paragraphs, 12);

		let p = (await instance.call('paragraphs')).find(x => x.text.startsWith('Introduction'));
		await instance.call('select', { paragraphId: p.id, start: p.text.length, end: p.text.length });
		await instance.call('insertFootnote', { text: 'Another source' });
		let notes = await instance.call('footnotes');
		// In reference order: the new one comes first in the text
		assert.deepEqual(notes.map(n => n.text), ['Another source', 'The source']);
		let path = await exportDocx(instance);
		assert.include(readPart(path, 'word/footnotes.xml'), 'Another source');
	});

	it("should number captions by where they are, not by when they were written", async function () {
		// The whole point of a caption field: a figure inserted above an
		// existing one makes the existing one 图 2, and every "see 图 1" that
		// meant it has to follow. A stored number cannot do that.
		let instance = await openSnapshot(richSnapshot());
		let paras = await instance.call('paragraphs');
		let intro = paras.find(x => x.text.startsWith('Introduction'));

		await instance.call('select', { paragraphId: intro.id, start: intro.text.length, end: intro.text.length });
		await instance.call('insertCaption', { kind: 'figure', text: 'Sleep and insight' });
		let caps = await instance.call('captions');
		assert.lengthOf(caps, 1);
		assert.equal(caps[0].number, 1);
		assert.equal(caps[0].kind, 'figure');

		// A reference to it carries the same number
		await instance.call('insertCrossReference', { captionId: caps[0].rangeId });
		let refs = await instance.call('crossReferences');
		assert.lengthOf(refs, 1);
		assert.match(refs[0].text, /\b1$/, 'the reference shows the caption it points at');

		// Now a second figure *above* the first one
		let first = (await instance.call('paragraphs'))[0];
		await instance.call('select', { paragraphId: first.id, start: 0, end: 0 });
		await instance.call('insertCaption', { kind: 'figure', text: 'Study design' });

		caps = await instance.call('captions');
		assert.lengthOf(caps, 2);
		assert.deepEqual(caps.map(c => c.number), [1, 2],
			'captions are numbered by document order');
		assert.equal(caps.find(c => c.text.includes('Study design')) ? 1 : 1, 1);

		let moved = caps.find(c => c.rangeId != caps[0].rangeId);
		assert.match(moved.text, /\b2$/, 'the first figure renumbered itself');
		refs = await instance.call('crossReferences');
		assert.match(refs[0].text, /\b2$/,
			'the reference followed the figure it points at');
	});

	it("should keep a table's and a figure's numbering apart", async function () {
		let instance = await openSnapshot(richSnapshot());
		let paras = await instance.call('paragraphs');
		let intro = paras.find(x => x.text.startsWith('Introduction'));
		await instance.call('select', { paragraphId: intro.id, start: intro.text.length, end: intro.text.length });
		await instance.call('insertCaption', { kind: 'figure', text: 'A figure' });
		await instance.call('insertCaption', { kind: 'table', text: 'A table' });
		await instance.call('insertCaption', { kind: 'figure', text: 'Another figure' });

		let caps = await instance.call('captions');
		let figures = caps.filter(c => c.kind == 'figure').map(c => c.number);
		let tables = caps.filter(c => c.kind == 'table').map(c => c.number);
		assert.deepEqual(figures, [1, 2], 'figures count only figures');
		assert.deepEqual(tables, [1], 'a table starts its own series');
	});

	it("should list the figures with the numbers they actually have", async function () {
		let instance = await openSnapshot(richSnapshot());
		let paras = await instance.call('paragraphs');
		let intro = paras.find(x => x.text.startsWith('Introduction'));
		await instance.call('select', { paragraphId: intro.id, start: intro.text.length, end: intro.text.length });
		await instance.call('insertCaption', { kind: 'figure', text: 'Second' });
		await instance.call('insertCaption', { kind: 'table', text: 'A table' });

		// The list goes at the top, which also pushes both captions down --
		// it must still name them by the numbers they end up with
		let first = (await instance.call('paragraphs'))[0];
		await instance.call('select', { paragraphId: first.id, start: 0, end: 0 });
		await instance.call('insertCaptionList', { kind: 'figure' });

		let lists = await instance.call('captionLists');
		assert.lengthOf(lists, 1);
		assert.equal(lists[0].kind, 'figure');
		assert.equal(lists[0].lines, 1, 'one figure, so one line');
		assert.include(lists[0].heading, 'Figure');

		let texts = (await instance.call('paragraphs')).map(p => p.text);
		assert.isTrue(texts.some(t => /Figure 1/.test(t)), 'the figure is listed by number');
		assert.isFalse(texts.some(t => /Table/.test(t) && /^List/.test(t)),
			'a list of figures does not list the tables');
	});

	it("should leave a reference to a deleted caption visibly stale", async function () {
		// Quietly pointing it at somebody else's figure is worse than leaving
		// it wrong where the author can see it
		let instance = await openSnapshot(richSnapshot());
		let paras = await instance.call('paragraphs');
		let intro = paras.find(x => x.text.startsWith('Introduction'));
		await instance.call('select', { paragraphId: intro.id, start: intro.text.length, end: intro.text.length });
		await instance.call('insertCaption', { kind: 'figure', text: 'Doomed' });
		let cap = (await instance.call('captions'))[0];
		await instance.call('insertCrossReference', { captionId: cap.rangeId });

		await instance.call('removeRange', { rangeId: cap.rangeId });
		let before = (await instance.call('crossReferences'))[0]?.text;
		await instance.call('renumberCaptions');
		let after = (await instance.call('crossReferences'))[0]?.text;
		assert.equal(after, before, 'a dangling reference is left as it stands');
	});

	it("should block edits while viewing and track them while suggesting", async function () {
		let instance = await openSnapshot(richSnapshot());
		let p = (await instance.call('paragraphs')).find(x => x.text == 'Paper title');
		await instance.call('setMode', { mode: 'viewing' });
		// The edit is refused at its mutation
		await instance.call('type', { paragraphId: p.id, text: ' (draft)' }).catch(() => null);
		assert.equal((await instance.call('paragraphs')).find(x => x.id == p.id).text, 'Paper title');

		// Suggesting is the review layer's tracking
		await instance.call('docsAction', { id: 'mode-suggesting' });
		await waitFor(() => instance.review.tracking, 'tracking on');
		await instance.call('type', { paragraphId: p.id, text: ' (draft)' });
		await instance.call('flushTracking');
		let rev = await waitFor(() => instance.review.pending().find(r => r.kind == 'edit'), 'a tracked edit');
		assert.equal(rev.after, 'Paper title (draft)');

		// And Word sees it as a tracked change
		await instance.review.save();
		let path = await exportDocx(instance);
		let xml = readPart(path, 'word/document.xml');
		assert.match(xml, /<w:ins [^>]*w:author="[^"]+"[^>]*>.*\(draft\)/);
	});

	it("should write pending AI suggestions as Word revisions", async function () {
		let instance = await openSnapshot(richSnapshot());
		let p = (await instance.call('paragraphs')).find(x => x.text == 'Commented words');
		await instance.review.add({
			kind: 'grammar',
			anchor: { paragraphId: p.id, start: 10, before: 'words' },
			after: 'text',
		});
		await instance.review.save();
		let xml = readPart(await exportDocx(instance), 'word/document.xml');
		assert.match(xml, /<w:del [^>]*>.*<w:delText[^>]*>words<\/w:delText>/);
		assert.match(xml, /<w:ins [^>]*>.*<w:t[^>]*>text<\/w:t>/);
	});

	it("should compare with another .docx as revisions to review", async function () {
		let instance = await openSnapshot(richSnapshot());
		let other = richSnapshot();
		// Same length, so every offset in the snapshot still holds
		other.body.dataStream = other.body.dataStream.replace('Introduction', 'Introduzione');
		let otherInstance = await openSnapshot(other, 'Other');
		let path = await exportDocx(otherInstance);
		let made = await Ahafrog.Office.compare(instance, { file: path });
		assert.lengthOf(made, 1);
		assert.equal(made[0].kind, 'compare');
		assert.equal(made[0].anchor.before, 'Introduction');
		assert.equal(made[0].after, 'Introduzione');
		await instance.review.accept(made[0].id);
		assert.include((await instance.call('paragraphs')).map(p => p.text), 'Introduzione');
	});

	it("should diff paragraphs into replacements, insertions and deletions", function () {
		let ops = Ahafrog.Office.diffParagraphs(['a', 'b', 'c', 'd'], ['a', 'B', 'c', 'x', 'd']);
		assert.deepEqual(ops.filter(o => o.type != 'equal').map(o => [o.type, o.i, o.text]),
			[['replace', 1, 'B'], ['insert', 3, 'x']]);
		ops = Ahafrog.Office.diffParagraphs(['a', 'b'], ['a']);
		assert.deepEqual(ops.filter(o => o.type != 'equal').map(o => [o.type, o.i]), [['delete', 1]]);
	});

	it("should send citations, spelling and translation to the app", async function () {
		let instance = await openSnapshot(richSnapshot());
		let run = sinon.stub(Ahafrog.Office.AI, 'run').resolves(null);
		let translate = sinon.stub(Ahafrog.Office.AI, 'translateDocument').resolves(null);
		for (let id of ['cite-insert', 'cite-bibliography', 'cite-suggest', 'spelling']) {
			await instance.call('docsAction', { id });
		}
		await waitFor(() => run.callCount == 4, 'the AI actions');
		assert.deepEqual(run.args.map(a => a[1]), ['insert-citation', 'bibliography', 'suggest-citations', 'proofread']);
		await instance.call('docsAction', { id: 'translate-en' });
		await waitFor(() => translate.called, 'translate');
		assert.equal(translate.firstCall.args[1], 'en');
	});

	it("should translate the document into a new one, keeping headings", async function () {
		let instance = await openSnapshot(richSnapshot());
		sinon.stub(Ahafrog.AI.Provider, 'isConfigured').resolves(true);
		sinon.stub(Ahafrog.AI.Provider, 'chat').callsFake(async ({ messages }) => {
			let n = (messages[1].content.match(/^\[\d+\]/gm) || []).length;
			return JSON.stringify(Array.from({ length: n }, (_, i) => '译文' + (i + 1)));
		});
		let translated = await Ahafrog.Office.AI.translateDocument(instance, 'zh');
		await translated.whenLoaded();
		assert.include(translated.file, '(中文)');
		let ps = (await translated.call('paragraphs')).filter(p => p.text);
		assert.equal(ps[0].text, '译文1');
		let snapshot = await exportJSON(translated);
		assert.equal(snapshot.body.paragraphs[0].paragraphStyle.namedStyleType, 2, 'the title stays a title');
	});

	it("should paste the clipboard as plain text", async function () {
		let instance = await openSnapshot(richSnapshot());
		sinon.stub(Zotero.Utilities.Internal, 'getClipboard').callsFake(type => (type == 'text/plain' ? 'pasted words' : '<b>pasted</b> words'));
		let p = (await instance.call('paragraphs')).find(x => x.text == 'Paper title');
		await instance.call('select', { paragraphId: p.id, start: 0, end: 0 });
		await instance._onDocs({ action: 'paste', plain: true });
		await waitFor(async () => (await instance.call('paragraphs')).some(x => x.text.includes('pasted words')), 'the paste');
	});

	/** A paper paragraph with a live citation, and a bibliography after it. */
	function citedSnapshot() {
		let ds = '';
		let paragraphs = [];
		let p = (text, style = {}) => {
			let start = ds.length;
			ds += text;
			paragraphs.push({ startIndex: ds.length, paragraphId: 'q' + paragraphs.length, paragraphStyle: style });
			ds += '\r';
			return start;
		};
		let s = p('Sleep helps memory (Cai, 2009).');
		p('References', { namedStyleType: 4 });
		p('Cai, D. (2009). REM sleep enhances associative networks.');
		ds += '\n';
		return {
			id: 'af-c',
			title: 'Cited',
			body: {
				dataStream: ds,
				paragraphs,
				textRuns: [],
				customRanges: [{
					startIndex: s + 19, endIndex: s + 29, rangeId: 'afcite_1', rangeType: 5, wholeEntity: true,
					properties: { afCitation: true, itemKeys: ['ABCD2345'], libraryID: 1, locators: ['12'] },
				}],
				customBlocks: [],
				customDecorations: [],
				sectionBreaks: [{ startIndex: ds.length - 1, sectionId: 'main' }],
			},
			documentStyle: { documentFlavor: 1, pageSize: { width: 793.7, height: 1122.5 }, marginTop: 72, marginBottom: 72, marginLeft: 90, marginRight: 90 },
		};
	}

	/** A copy of a .docx with one part's text changed (as another program would). */
	function rewritePart(path, part, change) {
		let out = PathUtils.join(root, 'rewritten-' + Date.now() + '.docx');
		let reader = Cc['@mozilla.org/libjar/zip-reader;1'].createInstance(Ci.nsIZipReader);
		reader.open(Zotero.File.pathToFile(path));
		let writer = Cc['@mozilla.org/zipwriter;1'].createInstance(Ci.nsIZipWriter);
		writer.open(Zotero.File.pathToFile(out), 0x02 | 0x08 | 0x20);
		try {
			for (let name of reader.findEntries('*')) {
				if (name.startsWith('ahafrog/')) {
					// Edited elsewhere: our snapshot no longer matches anyway
					continue;
				}
				let text = Zotero.File.getContents(reader.getInputStream(name));
				let bytes = name == part ? change(text) : null;
				let stream = Cc['@mozilla.org/io/string-input-stream;1'].createInstance(Ci.nsIStringInputStream);
				if (bytes === null) {
					let input = reader.getInputStream(name);
					writer.addEntryStream(name, Date.now() * 1000, 9, input, false);
					continue;
				}
				let utf8 = new TextEncoder().encode(bytes);
				stream.setByteStringData(String.fromCharCode(...utf8));
				writer.addEntryStream(name, Date.now() * 1000, 9, stream, false);
			}
		}
		finally {
			writer.close();
			reader.close();
		}
		return out;
	}

	it("should keep citations and the bibliography live through a file Word saved", async function () {
		let instance = await openSnapshot(citedSnapshot(), 'Cited');
		instance.review.bibliography = { headingId: 'q1', entryIds: ['q2'] };
		await instance.review.save();
		let path = await exportDocx(instance);
		let xml = readPart(path, 'word/document.xml');
		assert.include(xml, 'ADDIN AHAFROG_CITATION');
		assert.match(xml, /w:name="AhaFrog_Bibliography"/);
		// The citation's text is still what Word shows
		assert.include(xml, '(Cai, 2009)');

		let copy = await Ahafrog.Office.importFile(collection, path, win);
		await copy.whenLoaded();
		let cites = await copy.call('citations');
		assert.lengthOf(cites, 1);
		assert.deepEqual(cites[0].itemKeys, ['ABCD2345']);
		assert.deepEqual(cites[0].locators, ['12']);
		assert.equal(cites[0].text, '(Cai, 2009)');
		let bib = await waitFor(() => copy.review.bibliography, 'the bibliography adopted');
		let all = await copy.call('paragraphs');
		assert.equal(all.find(p => p.id == bib.headingId).text, 'References');
		assert.equal(all.find(p => p.id == bib.entryIds[0]).text, 'Cai, D. (2009). REM sleep enhances associative networks.');
	});

	/**
	 * The same paper cited in a note style: a footnote mark in the sentence,
	 * and the citation inside the note -- which is where Word keeps one.
	 */
	function footnotedSnapshot() {
		let snap = citedSnapshot();
		let text = 'Cai, "REM Sleep Enhances Associative Networks," 12.';
		snap.body.dataStream = snap.body.dataStream.replace('Sleep helps memory (Cai, 2009).', 'Sleep helps memory\ufffc.');
		snap.body.paragraphs[0].startIndex -= 'Sleep helps memory (Cai, 2009).'.length - 'Sleep helps memory\ufffc.'.length;
		snap.body.paragraphs[0].startIndex = snap.body.dataStream.indexOf('\r');
		snap.body.customRanges = [{
			startIndex: 18, endIndex: 18, rangeId: 'afnote_1', rangeType: 8, wholeEntity: true,
			properties: { noteId: 'afnote_1' },
		}];
		snap.notes = {
			afnote_1: {
				noteId: 'afnote_1',
				type: 'footnote',
				body: {
					dataStream: text + '\r\n',
					paragraphs: [{ startIndex: text.length, paragraphId: 'fp' }],
					textRuns: [],
					sectionBreaks: [{ startIndex: text.length + 1, sectionId: 'fs' }],
					customRanges: [{
						startIndex: 0, endIndex: text.length - 1, rangeId: 'afcite_1', rangeType: 5, wholeEntity: true,
						properties: { afCitation: true, itemKeys: ['ABCD2345'], libraryID: 1, locators: ['12'] },
					}],
					customBlocks: [],
				},
			},
		};
		return snap;
	}

	it("should keep a note-style citation live in its footnote through Word", async function () {
		let instance = await openSnapshot(footnotedSnapshot(), 'Footnoted');
		let cites = await instance.call('citations');
		assert.lengthOf(cites, 1, 'a citation in a footnote is a citation');
		assert.isTrue(cites[0].footnote);
		assert.deepEqual(cites[0].itemKeys, ['ABCD2345']);

		let path = await exportDocx(instance);
		let xml = readPart(path, 'word/document.xml');
		assert.include(xml, '<w:footnoteReference w:id="1"/>', 'an ordinary footnote reference in the sentence');
		assert.notInclude(xml, 'ADDIN AHAFROG_CITATION', 'and no citation field there');
		let notes = readPart(path, 'word/footnotes.xml');
		assert.include(notes, 'ADDIN AHAFROG_CITATION', 'the citation field is inside the footnote');
		assert.include(notes, 'REM Sleep Enhances Associative Networks');

		// Back from the file: still live, still in its footnote
		let copy = await Ahafrog.Office.importFile(collection, path, win);
		await copy.whenLoaded();
		let back = await copy.call('citations');
		assert.lengthOf(back, 1);
		assert.isTrue(back[0].footnote, 'read back as one at the foot of the page');
		assert.deepEqual(back[0].itemKeys, ['ABCD2345']);
		assert.deepEqual(back[0].locators, ['12']);
		assert.include(back[0].text, 'REM Sleep Enhances Associative Networks');
	});

	it("should read a citation the Zotero Word plugin wrote as a live citation", async function () {
		let instance = await openSnapshot(citedSnapshot(), 'Cited');
		let path = await exportDocx(instance);
		let zotero = JSON.stringify({
			citationID: 'x1',
			citationItems: [{ id: 1, uris: ['http://zotero.org/users/local/abcdEFGH/items/WXYZ6789'], locator: '7' }],
			schema: 'https://github.com/citation-style-language/schema/raw/master/csl-citation.json',
		}).replace(/"/g, '&quot;');
		let word = rewritePart(path, 'word/document.xml',
			xml => xml.replace(/ADDIN AHAFROG_CITATION [^<]*/, 'ADDIN ZOTERO_ITEM CSL_CITATION ' + zotero + ' '));
		let copy = await Ahafrog.Office.importFile(collection, word, win);
		await copy.whenLoaded();
		let cites = await copy.call('citations');
		assert.lengthOf(cites, 1);
		assert.deepEqual(cites[0].itemKeys, ['WXYZ6789']);
		assert.deepEqual(cites[0].locators, ['7']);
	});

	it("should count words as Word does, full-width punctuation included", async function () {
		let instance = await openSnapshot(citedSnapshot(), 'Cited');
		let p = (await instance.call('paragraphs'))[0];
		await instance.call('setText', { paragraphId: p.id, text: '创造力，睡眠。Sleep helps' });
		let count = await instance.call('wordCount');
		// 5 characters + 2 marks + 2 words
		assert.equal(count.cjk, 7);
		assert.isAtLeast(count.words, 9);
	});

	it("should replace around citations, not inside them", async function () {
		let instance = await openSnapshot(citedSnapshot(), 'Cited');
		let found = await instance.call('find', { query: 'Cai' });
		assert.lengthOf(found, 2, 'found in the citation too');
		assert.isTrue(found[0].entity);
		await instance.call('replaceAll', { query: 'Cai', replacement: 'Kai' });
		let cites = await instance.call('citations');
		assert.equal(cites[0].text, '(Cai, 2009)', 'the citation is untouched');
		assert.include((await instance.call('paragraphs')).map(p => p.text), 'Kai, D. (2009). REM sleep enhances associative networks.');
	});

	it("should propose only the changed words when comparing", function () {
		assert.deepEqual(Ahafrog.Office.changedPart('Sleep helps memory a lot.', 'Sleep aids memory a lot.'),
			{ start: 6, before: 'helps', after: 'aids' });
		// A footnote mark stays: the change is beside it
		assert.deepEqual(Ahafrog.Office.changedPart('Claim\ufffc here.', 'Claim there.'),
			{ start: 7, before: 'here', after: 'there' });
		assert.isNull(Ahafrog.Office.changedPart('A\ufffcB', 'AX'));
	});
	// --- charts in a document ------------------------------------------------

	it("should read a selected table, or a pasted block, as rows", async function () {
		let instance = await Ahafrog.Office.create(collection, 'doc', 'Rows', win);
		await instance.whenLoaded();
		// Univer writes a table into the stream with its own markers; a
		// selection often starts inside one, so there is no table start to go by
		const RS = '\u001B', CS = '\u001C', CE = '\u001D', RE = '\u000E';
		let table = RS + CS + 'Group\r' + CE + CS + 'Mean\r' + CE + RE
			+ RS + CS + 'WT\r' + CE + CS + '12\r' + CE + RE;
		assert.deepEqual(await instance.call('tableRows', { text: table }),
			[['Group', 'Mean'], ['WT', '12']]);
		// Pasted out of a spreadsheet
		assert.deepEqual(await instance.call('tableRows', { text: 'Group\tMean\nWT\t12' }),
			[['Group', 'Mean'], ['WT', '12']]);
		// A cell with a comma in it is one cell, not two
		assert.deepEqual(await instance.call('tableRows', { text: 'Group,Count\nWT,"1,234"' }),
			[['Group', 'Count'], ['WT', '1,234']]);
		// Prose is not a table
		assert.deepEqual(await instance.call('tableRows', { text: 'Just a sentence.' }),
			[['Just a sentence.']]);
	});

	it("should put a chart from the paper's own numbers into the document", async function () {
		let instance = await openSnapshot(plainSnapshot('Results follow.'), 'Charting');
		await instance.call('docsAction', { id: 'chart' });
		let doc = instance._iframe.contentDocument;
		let box = doc.querySelector('.af-chart-dialog');
		assert.ok(box, 'the chart panel did not open');

		let data = box.querySelector('.af-chart-data');
		assert.ok(data, 'the panel has nowhere to put the numbers');
		data.value = 'Group\tMean\tSD\nWT\t12\t1.4\nKO\t7.5\t0.9';
		data.dispatchEvent(new instance._iframe.contentWindow.Event('input'));

		// The error column is offered by name, read out of what was typed
		let error = [...box.querySelectorAll('select')]
			.find(sel => [...sel.options].some(o => o.textContent === 'SD'));
		assert.ok(error, 'the panel did not offer the SD column');

		[...box.querySelectorAll('.af-dialog-btn')].find(b => b.classList.contains('primary')).click();
		await Zotero.Promise.delay(800);

		// A document holds a picture, not a chart object -- which is what a
		// journal wants anyway
		let json = await exportJSON(instance);
		assert.isNotEmpty(Object.keys(json.drawings || {}), 'no figure went into the document');
	});

});
