"use strict";

// The one list of what a project can hold and what it can start
// (features/library/works.js). These are the invariants that the nine
// hand-kept lists it replaced kept breaking.
describe("Ahafrog.Works", function () {
	describe("the namespace bridge", function () {
		it("should answer to both names, with one object behind them", function () {
			assert.strictEqual(Ahafrog.Works, Ahafrog.Works);
			assert.strictEqual(Ahafrog.Projects, Ahafrog.Projects);
			for (let name of Ahafrog.OWNED) {
				assert.strictEqual(Ahafrog[name], Zotero[name], name);
			}
		});

		it("should pass a write through either name to the other", function () {
			let before = Ahafrog.Convert;
			let mine = {};
			try {
				Ahafrog.Convert = mine;
				assert.strictEqual(Ahafrog.Convert, mine);
				Ahafrog.Convert = before;
				assert.strictEqual(Ahafrog.Convert, before);
			}
			finally {
				Ahafrog.Convert = before;
			}
		});

		it("should leave Zotero's own namespaces alone", function () {
			// Zotero.Notes is the platform's, not ours; claiming it here
			// would put our bridge in front of upstream code
			assert.notInclude(Ahafrog.OWNED, 'Notes');
			assert.notInclude(Ahafrog.OWNED, 'Items');
		});
	});

	describe("the colour rule", function () {
		it("should give every kind you can open one of its own hue", function () {
			let hues = Ahafrog.Works.kinds().map(k => k.hue).filter(Boolean);
			assert.sameMembers(hues, [...new Set(hues)], 'no hue is used twice');
		});

		it("should not spend a kind's hue on something that makes no work", function () {
			let kindHues = new Set(Ahafrog.Works.kinds().map(k => k.hue).filter(Boolean));
			for (let entry of Ahafrog.Works.entries()) {
				if (!entry.hue) {
					continue;
				}
				assert.ok(Ahafrog.Works.get(entry.id)?.folder,
					`${entry.id} takes hue ${entry.hue} without being a kind of work`);
				assert.ok(kindHues.has(entry.hue));
			}
		});
	});

	describe("the folders", function () {
		it("should give every kind of work a folder in the project", function () {
			let folders = Ahafrog.Projects.FOLDERS;
			for (let kind of Ahafrog.Works.kinds()) {
				assert.include(folders, kind.folder, kind.id);
			}
			assert.include(folders, 'papers');
		});
	});

	describe("the works the library lists", function () {
		it("should only claim a file whose kind can open one", function () {
			// A kind that says "this file is mine" without an editor used to
			// fall through to Canvas, which opened a report as a canvas
			for (let kind of Ahafrog.Works.fileKinds()) {
				assert.isFunction(kind.openFile, kind.id);
			}
			// Same for a folder kind: it must say which file stands for the
			// work *and* what opening it does
			for (let kind of Ahafrog.Works.dirKinds()) {
				assert.isFunction(kind.representative, kind.id);
				assert.isFunction(kind.openFile, kind.id);
			}
		});

		it("should give a folder-shaped work one item, not one per file", function () {
			// A LaTeX paper is a folder; its item points at the thing a person
			// opens. Everything inside the paper's folder is that one work.
			let root = PathUtils.join(Zotero.getTempDirectory().path, 'Proj');
			let paper = PathUtils.join(root, 'latex', 'Thesis');
			assert.equal(Ahafrog.Works.kindOfPath(root, PathUtils.join(paper, 'main.tex')), 'latex');
			assert.equal(Ahafrog.Works.kindOfPath(root,
				PathUtils.join(paper, 'build', 'main.pdf')), 'latex');
			assert.equal(Ahafrog.Works.workDirOf(root,
				PathUtils.join(paper, 'build', 'main.pdf')), paper);
			// A loose file straight in latex/ is not a paper
			assert.isNull(Ahafrog.Works.kindOfPath(root,
				PathUtils.join(root, 'latex', 'stray.tex')));
			// And a flat kind still resolves by its folder
			assert.equal(Ahafrog.Works.kindOfPath(root,
				PathUtils.join(root, 'office', 'Draft.docx')), 'office');
		});

		it("should know a document, a drawing and a canvas by its folder", async function () {
			assert.equal(Ahafrog.Works.kindOfFile('office', 'Draft.docx'), 'office');
			assert.equal(Ahafrog.Works.kindOfFile('draw', 'Figure 1.svg'), 'draw');
			assert.equal(Ahafrog.Works.kindOfFile('canvas', 'Ideas.afcanvas'), 'canvas');
			// Word's lock files are not the user's work
			assert.isNull(Ahafrog.Works.kindOfFile('office', '~$Draft.docx'));
			// A note's .html mirror is not a second copy of the note
			assert.isNull(Ahafrog.Works.kindOfFile('notes', 'A note.html'));
		});
	});

	describe("works as artifacts", function () {
		var savedRoot;

		before(async function () {
			savedRoot = Ahafrog.Projects.getRoot();
			await Ahafrog.Projects.setRoot(await getTempDirectory());
		});

		after(async function () {
			if (savedRoot) {
				await Ahafrog.Projects.setRoot(savedRoot);
			}
		});

		it("should make a project's own work visible to the AI", async function () {
			this.timeout(30000);
			let collection = await createDataObject('collection', { name: 'Artifacts' });
			try {
				let root = await Ahafrog.Projects.ensure(collection);
				// A document, written straight into the folder: this is about
				// what the registry and the scan do, not about the editor
				let file = PathUtils.join(root, 'office', 'Draft.docx');
				await IOUtils.write(file, new TextEncoder().encode('x'));

				await Ahafrog.ProjectWorks.sync(collection);
				let arts = await Ahafrog.AI.Artifacts.list(collection.libraryID,
					{ parentKey: collection.key });
				let doc = arts.find(a => a.kind == 'work-office');
				assert.ok(doc, 'the document is an artifact of its project');
				assert.equal(doc.zotero.pathHint, file);

				// Twice over the same project must not register it again
				await Ahafrog.ProjectWorks.sync(collection);
				let again = await Ahafrog.AI.Artifacts.list(collection.libraryID,
					{ parentKey: collection.key });
				assert.lengthOf(again.filter(a => a.kind == 'work-office'), 1);
			}
			finally {
				await collection.eraseTx();
			}
		});

		it("should list a LaTeX paper as one item, at the file you open", async function () {
			this.timeout(30000);
			let collection = await createDataObject('collection', { name: 'Papers' });
			try {
				let root = await Ahafrog.Projects.ensure(collection);
				// A paper as createPaper leaves one: a folder holding main.tex
				// and refs.bib, with build output beside them
				let paper = PathUtils.join(root, 'latex', 'Thesis');
				await IOUtils.makeDirectory(PathUtils.join(paper, 'build'),
					{ createAncestors: true, ignoreExisting: true });
				await IOUtils.writeUTF8(PathUtils.join(paper, 'main.tex'), '\\documentclass{article}');
				await IOUtils.writeUTF8(PathUtils.join(paper, 'refs.bib'), '');
				await IOUtils.writeUTF8(PathUtils.join(paper, 'build', 'main.log'), '');

				await Ahafrog.ProjectWorks.sync(collection);
				let papers = collection.getChildItems(false)
					.filter(i => i.isAttachment() && (i.getFilePath() || '').startsWith(paper));
				// One item for the paper -- not one per .tex, and none for
				// refs.bib or anything the build left
				assert.lengthOf(papers, 1);
				assert.equal(papers[0].getFilePath(), PathUtils.join(paper, 'main.tex'));
				// Named after the folder: the paper is called Thesis, not main
				assert.equal(papers[0].getField('title'), 'Thesis');

				// Twice over the same project must not list it again
				await Ahafrog.ProjectWorks.sync(collection);
				assert.lengthOf(collection.getChildItems(false)
					.filter(i => i.isAttachment() && (i.getFilePath() || '').startsWith(paper)), 1);
			}
			finally {
				await collection.eraseTx();
			}
		});

		it("should make a paper an artifact of its project too", async function () {
			this.timeout(30000);
			let collection = await createDataObject('collection', { name: 'Paper artifacts' });
			try {
				let root = await Ahafrog.Projects.ensure(collection);
				let paper = PathUtils.join(root, 'latex', 'Thesis');
				await IOUtils.makeDirectory(paper, { createAncestors: true, ignoreExisting: true });
				let main = PathUtils.join(paper, 'main.tex');
				await IOUtils.writeUTF8(main, '\\documentclass{article}');

				await Ahafrog.ProjectWorks.sync(collection);
				let arts = await Ahafrog.AI.Artifacts.list(collection.libraryID,
					{ parentKey: collection.key });
				let art = arts.find(a => a.kind == 'work-latex');
				assert.ok(art, 'the paper is an artifact of its project');
				// The file an agent opens, not the folder
				assert.equal(art.zotero.pathHint, main);
				assert.equal(art.title, 'Thesis');
			}
			finally {
				await collection.eraseTx();
			}
		});

		it("should give a work linked before it was an artifact one now", async function () {
			this.timeout(30000);
			let collection = await createDataObject('collection', { name: 'Older project' });
			try {
				let root = await Ahafrog.Projects.ensure(collection);
				let file = PathUtils.join(root, 'draw', 'Figure 1.svg');
				await IOUtils.writeUTF8(file, '<svg xmlns="http://www.w3.org/2000/svg"/>');
				// As an earlier version of this file left it: an item for the
				// work, and nothing in the registry
				await Zotero.Attachments.linkFromFile({
					file,
					title: 'Figure 1',
					collections: [collection.id],
					saveOptions: { skipSelect: true }
				});
				assert.lengthOf(await Ahafrog.AI.Artifacts.list(collection.libraryID,
					{ parentKey: collection.key }), 0);

				let added = await Ahafrog.ProjectWorks.sync(collection);
				// Nothing to link -- the item was already there
				assert.lengthOf(added, 0);
				let arts = await Ahafrog.AI.Artifacts.list(collection.libraryID,
					{ parentKey: collection.key });
				assert.lengthOf(arts.filter(a => a.kind == 'work-draw'), 1);
				assert.equal(arts[0].zotero.pathHint, file);
			}
			finally {
				await collection.eraseTx();
			}
		});

		it("should fall back to any .tex when the paper names no main file", async function () {
			this.timeout(30000);
			let collection = await createDataObject('collection', { name: 'Hand-copied' });
			try {
				let root = await Ahafrog.Projects.ensure(collection);
				// A paper copied in by hand: no settings of ours, no main.tex
				let paper = PathUtils.join(root, 'latex', 'Submission');
				await IOUtils.makeDirectory(paper, { createAncestors: true, ignoreExisting: true });
				await IOUtils.writeUTF8(PathUtils.join(paper, 'article.tex'), '\\documentclass{article}');

				await Ahafrog.ProjectWorks.sync(collection);
				let papers = collection.getChildItems(false)
					.filter(i => i.isAttachment() && (i.getFilePath() || '').startsWith(paper));
				assert.lengthOf(papers, 1);
				assert.equal(papers[0].getFilePath(), PathUtils.join(paper, 'article.tex'));
			}
			finally {
				await collection.eraseTx();
			}
		});
	});

	describe("the labels", function () {
		it("should name every entry in a string the build actually has", async function () {
			for (let entry of Ahafrog.Works.entries()) {
				for (let key of [entry.label, entry.newLabel]) {
					assert.ok(key, entry.id);
					assert.ok(await Zotero.ftl.formatValue(key), key);
				}
			}
		});
	});
});
