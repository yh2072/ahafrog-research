"use strict";

// The project's "More" menu: Spreadsheet, and Import Word / Excel / PowerPoint.
// What reaches the file and what an import keeps.
describe("Office spreadsheets and imports", function () {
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
		collection = await createDataObject('collection', { name: 'Import Project' });
	});

	afterEach(async function () {
		for (let tab of [...win.Zotero_Tabs._tabs]) {
			if (tab.type === 'office') {
				win.Zotero_Tabs.close(tab.id);
			}
		}
		await collection.eraseTx();
		await Zotero.SyncedSettings.set(Zotero.Libraries.userLibraryID, 'ahafrogProjects', {});
		Zotero.Prefs.clear('ahafrog.workspaceRoot');
	});

	async function readPart(path, part) {
		let reader = Cc['@mozilla.org/libjar/zip-reader;1'].createInstance(Ci.nsIZipReader);
		reader.open(Zotero.File.pathToFile(path));
		try {
			return reader.hasEntry(part) ? Zotero.File.getContents(reader.getInputStream(part)) : null;
		}
		finally {
			reader.close();
		}
	}

	async function waitForSnapshot(path) {
		for (let i = 0; i < 160; i++) {
			let bytes = await IOUtils.read(path).catch(() => new Uint8Array());
			if (bytes.length > 4) {
				let part = await readPart(path, 'ahafrog/univer.json');
				if (part) {
					return JSON.parse(part).snapshot;
				}
			}
			await Zotero.Promise.delay(250);
		}
		throw new Error('no snapshot written to ' + path);
	}

	/** A zip of the given parts, as Word, Excel and PowerPoint packages are. */
	async function makePackage(path, parts) {
		let dir = await getTempDirectory();
		for (let [name, content] of Object.entries(parts)) {
			let file = PathUtils.join(dir, ...name.split('/'));
			await IOUtils.makeDirectory(PathUtils.parent(file), { ignoreExisting: true });
			if (typeof content == 'string') {
				await IOUtils.writeUTF8(file, content);
			}
			else {
				await IOUtils.write(file, content);
			}
		}
		let writer = Cc['@mozilla.org/zipwriter;1'].createInstance(Ci.nsIZipWriter);
		writer.open(Zotero.File.pathToFile(path), 0x04 | 0x08 | 0x20);
		for (let name of Object.keys(parts)) {
			writer.addEntryFile(name, Ci.nsIZipWriter.COMPRESSION_DEFAULT,
				Zotero.File.pathToFile(PathUtils.join(dir, ...name.split('/'))), false);
		}
		writer.close();
		return path;
	}

	const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" '
		+ 'xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" '
		+ 'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" '
		+ 'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" '
		+ 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" '
		+ 'xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office"';
	const mr = t => `<m:r><m:t>${t}</m:t></m:r>`;
	const run = t => `<w:r><w:t xml:space="preserve">${t}</w:t></w:r>`;

	function docx(body) {
		return {
			'[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
				+ '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
				+ '<Default Extension="xml" ContentType="application/xml"/>'
				+ '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
			'_rels/.rels': '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
				+ '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
			'word/_rels/document.xml.rels': '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
				+ '<Relationship Id="rId7" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/eq.wmf"/></Relationships>',
			'word/media/eq.wmf': new Uint8Array([1, 2, 3, 4]),
			'word/document.xml': `<?xml version="1.0" encoding="UTF-8"?><w:document ${NS}><w:body>${body}</w:body></w:document>`,
		};
	}

	it("should write a filled formula into the .xlsx, not only its value", async function () {
		// Univer keeps a filled range as one formula and cells that only name
		// it (si); the .xlsx had the first formula and plain numbers below it
		this.timeout(90000);
		let instance = await Ahafrog.Office.create(collection, 'sheet', 'Filled', win);
		let file = instance.file;
		let snapshot = await waitForSnapshot(file);
		win.Zotero_Tabs.close(instance.tabID);
		await Zotero.Promise.delay(500);

		let sheetID = snapshot.sheetOrder[0];
		snapshot.sheets[sheetID].cellData = {
			0: { 0: { v: 1, t: 2 }, 1: { f: '=A1*2', si: 'fill1' } },
			1: { 0: { v: 2, t: 2 }, 1: { si: 'fill1' } },
			2: { 0: { v: 3, t: 2 }, 1: { si: 'fill1' } },
			3: { 0: { v: 0, t: 2 }, 1: { f: '=1/A4' } },
		};
		let journal = Ahafrog.Office._journalPath(file);
		await IOUtils.makeDirectory(PathUtils.parent(journal), { ignoreExisting: true });
		await IOUtils.writeUTF8(journal, JSON.stringify(snapshot));

		instance = await Ahafrog.Office.open({ file, collection, window: win });
		await instance.whenLoaded();
		let exported = await instance.exportToFile({ reveal: false });
		let sheet = await readPart(exported, 'xl/worksheets/sheet1.xml');
		assert.match(sheet, /<f>A3\*2<\/f>/, 'the third row keeps its own formula');
		assert.match(sheet, /<f>A2\*2<\/f>/);
		assert.include(await readPart(exported, 'xl/workbook.xml'), 'fullCalcOnLoad="1"',
			'Excel recomputes rather than trusting the stored results');
	});

	it("should keep equations, Symbol-font Greek and moved text from a .docx", async function () {
		this.timeout(90000);
		let source = await makePackage(PathUtils.join(await getTempDirectory(), 'Methods.docx'), docx(
			`<w:p>${run('Energy: ')}<m:oMath>${mr('E=m')}<m:sSup><m:e>${mr('c')}</m:e><m:sup>${mr('2')}</m:sup></m:sSup></m:oMath></w:p>`
			+ `<w:p><m:oMathPara><m:oMath><m:f><m:num>${mr('a+b')}</m:num><m:den>${mr('c')}</m:den></m:f></m:oMath></m:oMathPara></w:p>`
			+ `<w:p>${run('Cells of 5 ')}<w:r><w:rPr><w:rFonts w:ascii="Symbol" w:hAnsi="Symbol"/></w:rPr><w:t>m</w:t></w:r>${run('m, ')}`
			+ `<w:r><w:sym w:font="Symbol" w:char="F073"/></w:r>${run(' = 0.2')}</w:p>`
			+ `<w:p>${run('Order: ')}<w:moveFrom>${run('gone ')}</w:moveFrom><w:moveTo>${run('moved here')}</w:moveTo></w:p>`
			+ `<w:p>${run('MathType: ')}<w:r><w:object><v:shape style="width:30pt;height:12pt"><v:imagedata r:id="rId7"/></v:shape>`
			+ '<o:OLEObject ProgID="Equation.DSMT4"/></w:object></w:r></w:p>'
		));
		let instance = await Ahafrog.Office.importFile(collection, source, win);
		await instance.whenLoaded();
		let texts = (await instance.call('paragraphs')).map(p => p.text.replace(/￼/g, ''));
		// Spaced around the =, as Word draws it: the linear format drops those
		// spaces because Word puts them back, and we have to put them back too
		assert.include(texts, 'Energy: E = mc^2', 'x² is not read as x2');
		assert.include(texts, '(a+b)/c', 'a fraction is not read as abc');
		assert.include(texts, 'Cells of 5 μm, σ = 0.2', 'Symbol-font letters are the Greek they show');
		assert.include(texts, 'Order: moved here', 'moved text is kept at its new place');
		let mathType = texts.find(t => t.startsWith('MathType: '));
		assert.isAbove(mathType.length, 'MathType: '.length, 'an equation object is said, not dropped');

		// ...and goes back out as a Word equation, not the linear text
		let exported = await instance.exportToFile({ reveal: false });
		let xml = await readPart(exported, 'word/document.xml');
		assert.match(xml, /<m:sSup><m:e><m:r>(?:(?!<\/m:e>).)*>c<\/m:t>(?:(?!<\/m:sSup>).)*>2<\/m:t>/, 'c^2 is a superscript');
		assert.match(xml, /<m:f><m:num><m:r>(?:(?!<\/m:num>).)*>a\+b<\/m:t>(?:(?!<\/m:f>).)*<m:den>/, '(a+b)/c is a fraction');
		assert.notInclude(xml, 'c^2', 'no caret is left in the equation');
	});

	it("should keep a slide's table and equation from a .pptx", async function () {
		this.timeout(90000);
		const P = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" '
			+ 'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" '
			+ 'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
		let tc = t => `<a:tc><a:txBody><a:bodyPr/><a:p><a:r><a:t>${t}</a:t></a:r></a:p></a:txBody></a:tc>`;
		let slide = `<?xml version="1.0" encoding="UTF-8"?><p:sld ${P}><p:cSld><p:spTree>`
			+ '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>'
			+ '<p:sp><p:nvSpPr><p:cNvPr id="2" name="t"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>'
			+ '<p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="6000000" cy="600000"/></a:xfrm></p:spPr>'
			+ '<p:txBody><a:bodyPr/><a:p><a:r><a:t>Loss: </a:t></a:r>'
			+ '<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006">'
			+ '<mc:Choice xmlns:a14="http://schemas.microsoft.com/office/drawing/2010/main" Requires="a14"><a14:m>'
			+ '<m:oMathPara xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"><m:oMath>'
			+ `<m:sSup><m:e>${mr('x')}</m:e><m:sup>${mr('2')}</m:sup></m:sSup></m:oMath></m:oMathPara></a14:m></mc:Choice>`
			+ '<mc:Fallback><a:r><a:t>[picture of the equation]</a:t></a:r></mc:Fallback></mc:AlternateContent></a:p></p:txBody></p:sp>'
			+ '<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="3" name="tbl"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>'
			+ '<p:xfrm><a:off x="900000" y="1800000"/><a:ext cx="6000000" cy="1000000"/></p:xfrm>'
			+ '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblGrid/>'
			+ `<a:tr h="300000">${tc('组')}${tc('p')}</a:tr><a:tr h="300000">${tc('A')}${tc('0.03')}</a:tr>`
			+ '</a:tbl></a:graphicData></a:graphic></p:graphicFrame>'
			+ '</p:spTree></p:cSld></p:sld>';
		let source = await makePackage(PathUtils.join(await getTempDirectory(), 'Talk.pptx'), {
			'[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
				+ '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
				+ '<Default Extension="xml" ContentType="application/xml"/>'
				+ '<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/></Types>',
			'ppt/presentation.xml': `<?xml version="1.0" encoding="UTF-8"?><p:presentation ${P}>`
				+ '<p:sldIdLst><p:sldId id="256" r:id="rId2"/></p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/></p:presentation>',
			'ppt/_rels/presentation.xml.rels': '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
				+ '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/></Relationships>',
			'ppt/slides/slide1.xml': slide,
		});
		let instance = await Ahafrog.Office.importFile(collection, source, win);
		let snapshot = await waitForSnapshot(instance.file);
		let page = snapshot.body.pages[snapshot.body.pageOrder[0]];
		// Plain text, or rich text (a document body: paragraphs end in \r)
		let texts = Object.values(page.pageElements)
			.map(el => el.richText?.text ?? el.richText?.rich?.body?.dataStream.replace(/\r?\n$/, '').replace(/\r$/, '').replace(/\r/g, '\n'))
			.filter(Boolean);
		assert.include(texts, 'Loss: x^2', 'the equation, not its fallback picture text');
		// The table comes in cell by cell (a box each), Chinese and numbers intact
		assert.includeMembers(texts, ['组', 'p', 'A', '0.03'], 'the table comes in as its text');
	});

	it("should say why a protected or broken file cannot be imported, and copy nothing", async function () {
		let dir = await getTempDirectory();
		// A password-protected .docx is an OLE compound file, not a zip
		let locked = PathUtils.join(dir, 'Locked.docx');
		await IOUtils.write(locked, new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0, 0, 0]));
		let broken = PathUtils.join(dir, 'Broken.xlsx');
		await IOUtils.writeUTF8(broken, 'not a spreadsheet');
		// A real package of the wrong kind
		let wrong = await makePackage(PathUtils.join(dir, 'Wrong.xlsx'), docx(`<w:p>${run('words')}</w:p>`));

		for (let [file, id] of [[locked, 'office-import-protected'], [broken, 'office-import-invalid'], [wrong, 'office-import-invalid']]) {
			let error = null;
			try {
				await Ahafrog.Office.importFile(collection, file, win);
			}
			catch (e) {
				error = e;
			}
			assert.ok(error, PathUtils.filename(file) + ' is refused');
			let name = PathUtils.filename(file);
			assert.equal(error.message, Zotero.ftl.formatValueSync(id, { name, format: name.split('.').pop() }));
		}
		assert.lengthOf(await Ahafrog.Office.list(collection), 0, 'no working copy was left behind');
		assert.isFalse(win.Zotero_Tabs._tabs.some(t => t.type == 'office'), 'no empty tab was opened');
	});

	it("should keep the original of each import, even with the same name", async function () {
		this.timeout(60000);
		let first = await makePackage(PathUtils.join(await getTempDirectory(), 'Report.docx'), docx(`<w:p>${run('first')}</w:p>`));
		let second = await makePackage(PathUtils.join(await getTempDirectory(), 'Report.docx'), docx(`<w:p>${run('second one')}</w:p>`));
		let a = await Ahafrog.Office.importFile(collection, first, win);
		await a.whenLoaded();
		let b = await Ahafrog.Office.importFile(collection, second, win);
		await b.whenLoaded();
		let originals = PathUtils.join(PathUtils.parent(a.file), 'originals');
		let kept = (await IOUtils.getChildren(originals)).map(p => PathUtils.filename(p)).sort();
		assert.deepEqual(kept, ['Report 2.docx', 'Report.docx']);
		// The same file again is not kept twice
		await Ahafrog.Office.importFile(collection, second, win);
		assert.lengthOf(await IOUtils.getChildren(originals), 2);
	});
});
