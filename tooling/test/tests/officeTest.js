"use strict";

describe("Office documents in a project", function () {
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
		collection = await createDataObject('collection', { name: 'Office Project' });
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

	/** Read a part out of an Office package (a zip). */
	async function readPart(path, part) {
		let file = Zotero.File.pathToFile(path);
		let reader = Cc['@mozilla.org/libjar/zip-reader;1'].createInstance(Ci.nsIZipReader);
		reader.open(file);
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

	/**
	 * The host writes the file as soon as the editor exists: a real Office
	 * package with the snapshot inside.
	 */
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

	for (let [kind, ext, format, mainPart] of [
		['doc', '.docx', 'docx', 'word/document.xml'],
		['sheet', '.xlsx', 'xlsx', 'xl/workbook.xml'],
		['slides', '.pptx', 'pptx', 'ppt/presentation.xml'],
	]) {
		it(`should create, save and export a ${kind}`, async function () {
			this.timeout(60000);
			let instance = await Ahafrog.Office.create(collection, kind, 'Test ' + kind, win);
			assert.isTrue(instance.file.endsWith(ext));
			assert.include(instance.file, '/Office Project/office/');

			let snapshot = await waitForSnapshot(instance.file);
			assert.ok(snapshot.id, 'the host wrote a real snapshot, not the placeholder');
			assert.ok(await readPart(instance.file, mainPart), 'the file is a real ' + format);
			// Without a content type for our part, Word calls the file corrupt
			assert.include(await readPart(instance.file, '[Content_Types].xml'), '/ahafrog/univer.json');

			let listed = await Ahafrog.Office.list(collection);
			assert.lengthOf(listed, 1);
			assert.equal(listed[0].kind, kind);

			let exported = await instance.exportToFile({ reveal: false });
			assert.isTrue(exported.endsWith('.' + format));
			let bytes = await IOUtils.read(exported);
			// Every Office format is a zip
			assert.equal(String.fromCharCode(bytes[0], bytes[1]), 'PK');
		});
	}

	it("should keep saving a document whose text has an rgb() colour", async function () {
		// Pasted HTML leaves colours as 'rgb(0, 0, 0)'; the .docx writer threw on
		// them and every save after that failed, so typing never reached disk
		this.timeout(90000);
		let instance = await Ahafrog.Office.create(collection, 'doc', 'Colours', win);
		let file = instance.file;
		let snapshot = await waitForSnapshot(file);
		win.Zotero_Tabs.close(instance.tabID);
		await Zotero.Promise.delay(500);

		// The document as it is after such a paste: one run with an rgb() colour
		let text = 'Black words from the web';
		snapshot.body.dataStream = text + '\r\n';
		snapshot.body.paragraphs = [{ startIndex: text.length, paragraphId: 'p-colour' }];
		snapshot.body.textRuns = [{ st: 0, ed: 11, ts: { cl: { rgb: 'rgb(0, 0, 0)' } } }];
		let journal = Ahafrog.Office._journalPath(file);
		await IOUtils.makeDirectory(PathUtils.parent(journal), { ignoreExisting: true });
		await IOUtils.writeUTF8(journal, JSON.stringify(snapshot));

		instance = await Ahafrog.Office.open({ file, collection, window: win });
		await instance.whenLoaded();
		let [p] = (await instance.call('paragraphs')).filter(x => x.text);
		assert.equal(p.text, text, 'opened with the pasted run');
		await instance.call('type', { paragraphId: p.id, text: ' and typed after' });
		let xml = '';
		for (let i = 0; i < 40 && !xml.includes('typed after'); i++) {
			await Zotero.Promise.delay(250);
			xml = await readPart(file, 'word/document.xml') || '';
		}
		assert.include(xml, 'typed after', 'the edit reached the .docx');
		assert.include(xml, 'w:val="000000"', 'the colour was written as hex');
	});

	it("should import a copy and never touch the original", async function () {
		this.timeout(60000);
		let source = await Ahafrog.Office.create(collection, 'sheet', 'Source', win);
		await waitForSnapshot(source.file);
		let xlsx = await source.exportToFile({ reveal: false });
		let before = await IOUtils.read(xlsx);
		let beforeStat = await IOUtils.stat(xlsx);

		let imported = await Ahafrog.Office.importFile(collection, xlsx, win);
		assert.isTrue(imported.file.endsWith('.xlsx'));
		let snapshot = await waitForSnapshot(imported.file);
		assert.ok(snapshot.sheets, 'the import became a workbook');
		assert.notEqual(imported.file, source.file, 'a new working file, never the old one');

		let after = await IOUtils.read(xlsx);
		assert.deepEqual([...after], [...before], 'the original file is byte-for-byte unchanged');
		assert.equal((await IOUtils.stat(xlsx)).lastModified, beforeStat.lastModified);
		let kept = PathUtils.join(PathUtils.parent(imported.file), 'originals', PathUtils.filename(xlsx));
		assert.isTrue(await IOUtils.exists(kept), 'a copy of the original stays in the project');
	});

	it("should move an old .afsheet working file to .xlsx without deleting it", async function () {
		this.timeout(60000);
		let dir = await Ahafrog.Projects.folderForKind(collection, 'office');
		let old = PathUtils.join(dir, 'Legacy.afsheet');
		await IOUtils.writeUTF8(old, JSON.stringify({
			id: 'legacy', name: 'Legacy', sheetOrder: ['s1'], styles: {},
			sheets: { s1: { id: 's1', name: 'S', cellData: { 0: { 0: { v: 'kept' } } }, rowCount: 20, columnCount: 5 } },
		}));
		let instance = await Ahafrog.Office.open({ file: old, collection, window: win });
		assert.equal(instance.file, PathUtils.join(dir, 'Legacy.xlsx'));
		let snapshot = await waitForSnapshot(instance.file);
		assert.equal(snapshot.sheets.s1.cellData[0][0].v, 'kept');
		assert.isFalse(await IOUtils.exists(old));
		assert.isTrue(await IOUtils.exists(PathUtils.join(dir, 'originals', 'Legacy.afsheet')),
			'the old file is kept, not deleted');
	});

	it("should not overwrite a file another program saved meanwhile", async function () {
		this.timeout(60000);
		let instance = await Ahafrog.Office.create(collection, 'doc', 'Shared', win);
		await waitForSnapshot(instance.file);
		await instance.flush();
		// Word saving the file: different bytes, newer mtime
		let theirs = new TextEncoder().encode('saved by Word');
		await Zotero.Promise.delay(1100);
		await IOUtils.write(instance.file, theirs);
		await instance._write(new Uint8Array([1, 2, 3]));
		assert.deepEqual([...await IOUtils.read(instance.file)], [...theirs]);
		assert.isFalse(instance._staleNote.hidden, 'the bar says so and offers a reload');
	});

	it("should lay the bar across the top, above the editor", async function () {
		this.timeout(60000);
		let instance = await Ahafrog.Office.create(collection, 'doc', 'Layout', win);
		await waitForSnapshot(instance.file);
		let bar = instance._iframe.closest('.office-column').querySelector('.office-bar').getBoundingClientRect();
		let frame = instance._iframe.getBoundingClientRect();
		// The playtest found the bar in a strip to the left of the editor
		assert.isAtMost(bar.bottom, frame.top + 1, 'bar sits above the editor');
		assert.isAbove(bar.width, frame.width * 0.9, 'bar spans the tab, not a side strip');
	});

	it("should speak the app's language in the editor itself", async function () {
		this.timeout(60000);
		for (let [locale, lang] of [['en-US', 'en'], ['zh-CN', 'zh-CN']]) {
			let stub = sinon.stub(Ahafrog.AF.I18n, 'surfaceLocale').returns(locale);
			try {
				let instance = await Ahafrog.Office.create(collection, 'doc', 'Lang ' + lang, win);
				await waitForSnapshot(instance.file);
				assert.equal(instance._iframe.contentDocument.documentElement.lang, lang,
					'the editor no longer pins Chinese');
				win.Zotero_Tabs.close(instance.tabID);
			}
			finally {
				stub.restore();
			}
		}
	});

	it("should save a slide edit, which Univer makes as an operation", async function () {
		this.timeout(60000);
		let instance = await Ahafrog.Office.create(collection, 'slides', 'Deck', win);
		let before = await waitForSnapshot(instance.file);
		let pagesBefore = Object.keys(before.body.pages).length;
		await instance.whenLoaded?.();
		// The "Append Slide" button: an operation, not a mutation. Its command
		// is registered by a UI controller that may come up after the deck loads.
		let ran = false;
		for (let i = 0; i < 40 && !ran; i++) {
			try {
				await instance.call('runCommand', { id: 'slide.operation.append-slide' });
				ran = true;
			}
			catch (e) {
				if (!/not registered/.test(e.message)) {
					throw e;
				}
				await Zotero.Promise.delay(250);
			}
		}
		assert.isTrue(ran, 'the append-slide operation became available');
		let pages = pagesBefore;
		for (let i = 0; i < 40 && pages == pagesBefore; i++) {
			await Zotero.Promise.delay(250);
			let snap = JSON.parse(await readPart(instance.file, 'ahafrog/univer.json')).snapshot;
			pages = Object.keys(snap.body.pages).length;
		}
		assert.equal(pages, pagesBefore + 1, 'the appended slide reached the file');
		win.Zotero_Tabs.close(instance.tabID);
	});

	it("should restore an office tab after a restart", async function () {
		let instance = await Ahafrog.Office.create(collection, 'doc', 'Restored', win);
		await waitForSnapshot(instance.file);
		let tab = win.Zotero_Tabs._tabs.find(t => t.id === instance.tabID);
		assert.equal(tab.data.file, instance.file);
		assert.equal(tab.data.collectionKey, collection.key);
	});
});
