"use strict";

describe("LaTeX uploads", function () {
	this.timeout(120000);
	var win, collection;
	let LaTeX = () => Ahafrog.LaTeX;

	before(async function () {
		win = await loadZoteroPane();
		await Ahafrog.Projects.setRoot(await getTempDirectory());
		collection = await createDataObject('collection', { name: 'Upload Project' });
	});

	after(async function () {
		await collection?.eraseTx();
		win?.close();
	});

	async function until(test, ms = 20000) {
		let start = Date.now();
		while (!await test()) {
			if (Date.now() - start > ms) {
				throw new Error('timed out waiting');
			}
			await Zotero.Promise.delay(100);
		}
	}

	async function makeZip(name, files) {
		let tmp = await getTempDirectory();
		let writer = Cc['@mozilla.org/zipwriter;1'].createInstance(Ci.nsIZipWriter);
		let path = PathUtils.join(tmp, name);
		// read-write, create, truncate
		writer.open(Zotero.File.pathToFile(path), 0x04 | 0x08 | 0x20);
		let i = 0;
		for (let [entry, content] of Object.entries(files)) {
			let source = PathUtils.join(tmp, `entry-${i++}`);
			await IOUtils.writeUTF8(source, content);
			writer.addEntryFile(entry, Ci.nsIZipWriter.COMPRESSION_DEFAULT,
				Zotero.File.pathToFile(source), false);
		}
		writer.close();
		return path;
	}

	let read = (...parts) => IOUtils.readUTF8(PathUtils.join(...parts));
	let exists = (...parts) => IOUtils.exists(PathUtils.join(...parts));
	const PAPER = '\\documentclass{article}\n\\begin{document}\nHi\n\\end{document}\n';

	describe("fetchStyles()", function () {
		it("names a file by the end of its URL", async function () {
			// PathUtils.filename() threw on a URL, so ACL and COLM never downloaded
			let download = sinon.stub(Zotero.HTTP, 'download').callsFake(async (url, path) => {
				await IOUtils.writeUTF8(path, url);
			});
			try {
				let { latex } = await LaTeX().templates();
				let dir = await getTempDirectory();
				let { names } = await LaTeX().fetchStyles(latex.find(t => t.id == 'acl').fetch, dir);
				assert.sameMembers(names, ['acl.sty', 'acl_natbib.bst']);
				assert.isTrue(await exists(dir, 'acl.sty'));
			}
			finally {
				download.restore();
			}
		});
	});

	describe("importFiles()", function () {
		it("unpacks a zip with its folders, and loose files beside it", async function () {
			let zip = await makeZip('more.zip', { 'sections/intro.tex': 'intro', 'figures/a.svg': '<svg/>' });
			let loose = PathUtils.join(await getTempDirectory(), 'extra.bib');
			await IOUtils.writeUTF8(loose, '@book{x, title={X}}');
			let dir = await getTempDirectory();
			let { written } = await LaTeX().importFiles(dir, [zip, loose]);
			assert.sameMembers(written, ['sections/intro.tex', 'figures/a.svg', 'extra.bib']);
			assert.equal(await read(dir, 'sections', 'intro.tex'), 'intro');
		});

		it("never overwrites: a different file of the same name goes beside it", async function () {
			let dir = await getTempDirectory();
			await IOUtils.writeUTF8(PathUtils.join(dir, 'main.tex'), 'mine');
			let zip = await makeZip('p.zip', { 'main.tex': 'theirs' });
			let { renamed } = await LaTeX().importFiles(dir, [zip]);
			assert.deepEqual(renamed, ['main-2.tex']);
			assert.equal(await read(dir, 'main.tex'), 'mine');
			assert.equal(await read(dir, 'main-2.tex'), 'theirs');

			// The same bytes again are not a third copy
			let again = await LaTeX().importFiles(dir, [await makeZip('q.zip', { 'main.tex': 'mine' })]);
			assert.isEmpty(again.written);
		});

		it("leaves out latexmkrc, which latexmk would run, and hidden files", async function () {
			let zip = await makeZip('evil.zip', {
				'latexmkrc': 'system("true");',
				'.latexmkrc': 'system("true");',
				'sub/latexmkrc': 'system("true");',
				'.hidden': 'x',
				'build/main.pdf': 'x',
				'ok.tex': 'ok'
			});
			let dir = await getTempDirectory();
			let { written, skipped } = await LaTeX().importFiles(dir, [zip]);
			assert.deepEqual(written, ['ok.tex']);
			assert.lengthOf(skipped, 5);
			assert.isFalse(await exists(dir, 'latexmkrc'));
			assert.isFalse(await exists(dir, '.latexmkrc'));
		});
	});

	describe("createFromUpload()", function () {
		it("makes a paper of a zipped project, dropping its wrapping folder", async function () {
			let zip = await makeZip('My Thesis.zip', {
				'thesis-v3/paper.tex': '\\documentclass{ctexart}\n\\begin{document}\n\\end{document}\n',
				'thesis-v3/sections/one.tex': 'one',
				'thesis-v3/refs.bib': '@book{own, title={My own}}'
			});
			let { dir } = await LaTeX().createFromUpload(collection, [zip], '');
			assert.equal(PathUtils.filename(dir), 'My Thesis');
			let settings = await LaTeX().loadSettings(dir);
			assert.equal(settings.main, 'paper.tex');
			assert.equal(settings.engine, 'xelatex');
			assert.isTrue(await exists(dir, 'sections', 'one.tex'));
			// The project's own bibliography is not replaced by the library's
			assert.include(await read(dir, 'refs.bib'), 'My own');
			await LaTeX().writeBib(collection, dir);
			assert.include(await read(dir, 'refs.bib'), 'My own');
		});

		it("refuses a zip with nothing to compile and leaves no folder", async function () {
			let zip = await makeZip('Notes.zip', { 'readme.txt': 'no tex here' });
			let error = await getPromiseError(LaTeX().createFromUpload(collection, [zip], ''));
			assert.ok(error);
			let root = await Ahafrog.Projects.folderForKind(collection, 'latex');
			assert.isFalse(await exists(root, 'Notes'));
		});
	});

	describe("copyStyles()", function () {
		it("takes the style files from a venue zip, not its example paper", async function () {
			let zip = await makeZip('venue.zip', {
				'kit/venue2029.sty': '\\ProvidesPackage{venue2029}',
				'kit/venue2029.bst': 'bst',
				'kit/main.tex': 'example',
				'__MACOSX/kit/._venue2029.sty': 'junk'
			});
			let dir = await getTempDirectory();
			await IOUtils.writeUTF8(PathUtils.join(dir, 'main.tex'), 'mine');
			let names = await LaTeX().copyStyles(dir, [zip]);
			assert.sameMembers(names, ['venue2029.sty', 'venue2029.bst']);
			assert.equal(await read(dir, 'main.tex'), 'mine');
		});
	});

	describe("buttons", function () {
		it("should start a paper from an upload in the gallery", async function () {
			let zip = await makeZip('Uploaded.zip', { 'main.tex': PAPER });
			let gallery = await LaTeX().openGallery(collection, win);
			await gallery.ready;
			let doc = () => gallery._iframe.contentDocument;
			await until(() => doc().querySelector('#gallery-upload'));
			let picked = sinon.stub(gallery, '_pickUpload').resolves([zip]);
			try {
				doc().querySelector('#gallery-upload').click();
				await until(() => gallery.dir && doc().querySelector('#editor .cm-content'));
			}
			finally {
				picked.restore();
			}
			assert.equal(PathUtils.filename(gallery.dir), 'Uploaded');
			assert.include(doc().querySelector('.cm-content').textContent, 'documentclass');
			win.Zotero_Tabs.close(gallery.tabID);
		});

		it("should add uploaded files to an open paper and list them", async function () {
			let dir = await LaTeX().createProject(collection, 'article', 'Takes Uploads');
			await LaTeX().saveSettings(dir, { autoCompile: false });
			let inst = await LaTeX().open({ dir, collection, window: win });
			await inst.ready;
			let doc = () => inst._iframe.contentDocument;
			await until(() => doc().querySelector('#upload-btn'));
			let zip = await makeZip('add.zip', { 'appendix/proofs.tex': 'proofs' });
			let picked = sinon.stub(inst, '_pickUpload').resolves([zip]);
			try {
				doc().querySelector('#upload-btn').click();
				await until(() => [...doc().querySelectorAll('#tree li')]
					.some(li => li.title == 'appendix/proofs.tex'));
			}
			finally {
				picked.restore();
			}
			assert.isTrue(await exists(dir, 'appendix', 'proofs.tex'));
			win.Zotero_Tabs.close(inst.tabID);
		});
	});
});
