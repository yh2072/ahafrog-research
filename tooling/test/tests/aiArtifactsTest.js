"use strict";

describe("Ahafrog.AI.Artifacts.Id", function () {
	it("generate returns art_ + 12 alnum", function () {
		let id = Ahafrog.AI.Artifacts.Id.generate();
		assert.match(id, /^art_[a-z0-9]{12}$/);
	});

	it("isValid rejects bad ids", function () {
		assert.isFalse(Ahafrog.AI.Artifacts.Id.isValid("art_SHORT"));
		assert.isTrue(Ahafrog.AI.Artifacts.Id.isValid("art_abcdefghijkl"));
	});
});

describe("Ahafrog.AI.Artifacts.Rev", function () {
	it("fromString is stable", function () {
		assert.equal(
			Ahafrog.AI.Artifacts.Rev.fromString("hello"),
			Ahafrog.AI.Artifacts.Rev.fromString("hello")
		);
		assert.notEqual(
			Ahafrog.AI.Artifacts.Rev.fromString("hello"),
			Ahafrog.AI.Artifacts.Rev.fromString("world")
		);
	});

	it("fromStat encodes size and mtime", function () {
		assert.equal(
			Ahafrog.AI.Artifacts.Rev.fromStat({ size: 10, lastModified: 99 }),
			"s10-t99"
		);
	});
});

describe("Ahafrog.AI.Artifacts.Registry", function () {
	var Reg = () => Ahafrog.AI.Artifacts.Registry;
	var libraryID;

	before(async function () {
		libraryID = Zotero.Libraries.userLibraryID;
	});

	beforeEach(function () {
		Reg().clearCache();
	});

	describe("transitionSync", function () {
		it("ensureCoding from zotero-only → in-sync", function () {
			assert.equal(Reg().transitionSync('zotero-only', 'ensureCoding'), 'in-sync');
		});

		it("zoteroWrite from in-sync → zotero-ahead", function () {
			assert.equal(Reg().transitionSync('in-sync', 'zoteroWrite'), 'zotero-ahead');
		});

		it("codingWrite while zotero-ahead → conflict", function () {
			assert.equal(Reg().transitionSync('zotero-ahead', 'codingWrite'), 'conflict');
		});
	});

	describe("register / link", function () {
		it("register assigns stable id and persists", async function () {
			let art = await Reg().register(libraryID, {
				kind: 'note',
				title: 'Test note',
				parent: { scope: 'item', libraryID, key: 'AAAAAAAA' },
				zotero: { itemKey: 'BBBBBBBB' }
			});
			assert.match(art.artifactId, /^art_[a-z0-9]{12}$/);
			assert.equal(art.sync.status, 'zotero-only');
			let again = await Reg().get(libraryID, art.artifactId);
			assert.equal(again.title, 'Test note');
		});

		it("link adds a ref edge", async function () {
			let a = await Reg().register(libraryID, {
				kind: 'note',
				title: 'A',
				parent: { scope: 'item', libraryID, key: 'CCCCCCCC' }
			});
			let b = await Reg().register(libraryID, {
				kind: 'plot',
				title: 'B',
				parent: { scope: 'item', libraryID, key: 'CCCCCCCC' }
			});
			let linked = await Reg().link(libraryID, a.artifactId, b.artifactId, 'cites');
			assert.lengthOf(linked.refs, 1);
			assert.equal(linked.refs[0].to, b.artifactId);
			assert.equal(linked.refs[0].relation, 'cites');
		});
	});
});

describe("Ahafrog.AI.Artifacts.Scan", function () {
	var Scan = () => Ahafrog.AI.Artifacts.Scan;

	it("classifyChild accepts AI/ notes", function () {
		let out = Scan().classifyChild({
			isNote: () => true,
			getTags: () => [{ tag: 'AI/Summary' }],
			getNoteTitle: () => 'Summary'
		});
		assert.equal(out.kind, 'note');
		assert.equal(out.title, 'Summary');
	});

	it("classifyChild rejects ordinary notes", function () {
		assert.isNull(Scan().classifyChild({
			isNote: () => true,
			getTags: () => [{ tag: 'todo' }],
			getNoteTitle: () => 'x'
		}));
	});

	it("classifyChild accepts canvas.ydoc", function () {
		let out = Scan().classifyChild({
			isNote: () => false,
			isAttachment: () => true,
			attachmentContentType: 'application/x-ahafrog-canvas+ydoc',
			attachmentFilename: 'canvas.ydoc',
			getField: () => 'Canvas'
		});
		assert.equal(out.kind, 'canvas-ydoc');
	});

	it("classifyChild accepts studio heuristic", function () {
		let out = Scan().classifyChild({
			isNote: () => false,
			isAttachment: () => true,
			contentType: 'text/html',
			hasStudioMeta: true,
			title: 'Deck'
		});
		assert.equal(out.kind, 'studio-html');
	});
});

describe("Ahafrog.AI.Artifacts.Adapters.Note", function () {
	var Note = () => Ahafrog.AI.Artifacts.Adapters.Note;
	var Reg = () => Ahafrog.AI.Artifacts.Registry;
	var libraryID;

	before(function () {
		libraryID = Zotero.Libraries.userLibraryID;
	});

	beforeEach(function () {
		Reg().clearCache();
	});

	it("htmlToPlain strips tags", function () {
		assert.equal(Note().htmlToPlain('<p>Hello <b>world</b></p>'), 'Hello world');
	});

	it("htmlToPlain breaks lines at block boundaries", function () {
		// Without this every heading fused into the next line's first word --
		// "...decision makingQ你好" in a canvas card
		let plain = Note().htmlToPlain(
			'<h1>AI: Decision making</h1><h2>Q</h2><p>你好</p><h2>A</h2><p>你好！</p>'
		);
		assert.notInclude(plain, 'makingQ');
		assert.deepEqual(plain.split('\n').filter(Boolean), [
			'AI: Decision making', 'Q', '你好', 'A', '你好！'
		]);
	});

	it("htmlToPlain keeps list items on their own lines", function () {
		let plain = Note().htmlToPlain('<ul><li>first</li><li>second</li></ul>');
		assert.deepEqual(plain.split('\n').filter(Boolean), ['first', 'second']);
	});

	it("htmlToPlain leaves inline markup inside a line", function () {
		assert.equal(
			Note().htmlToPlain('<p>a <strong>b</strong> c</p>'),
			'a b c'
		);
	});

	it("relDir and conflictName layout", function () {
		assert.equal(Note().relDir('art_abcdefghijkl'), 'artifacts/art_abcdefghijkl');
		assert.match(
			Note().conflictName('art_abcdefghijkl', 123),
			/^content\.conflict-123\.md$/
		);
	});

	it("exportToCoding writes meta + content via injectable fs", async function () {
		let art = await Reg().register(libraryID, {
			kind: 'note',
			title: 'Mirror me',
			parent: { scope: 'item', libraryID, key: 'ITEMKEY01' },
			zotero: { itemKey: 'NOTEKEY01' }
		});
		let files = {};
		let fs = {
			async makeDirectory() {},
			async writeUTF8(path, text) { files[path] = text; },
			async exists(path) { return path in files; },
			async readUTF8(path) { return files[path]; },
			async stat() { return { size: 11, lastModified: 1 }; }
		};
		let updated = await Note().exportToCoding(art, {
			workspacePath: '/tmp/ws',
			noteHTML: '<p>hello note</p>',
			fs
		});
		assert.equal(updated.sync.status, 'in-sync');
		assert.equal(updated.coding.relPath, 'artifacts/' + art.artifactId + '/content.md');
		let contentKey = Object.keys(files).find(k => k.endsWith('content.md'));
		let metaKey = Object.keys(files).find(k => k.endsWith('meta.json'));
		assert.ok(contentKey);
		assert.ok(metaKey);
		assert.equal(files[contentKey], 'hello note');
		assert.include(files[metaKey], art.artifactId);
	});

	it("importFromCoding writes conflict copy when zotero-ahead", async function () {
		let art = await Reg().register(libraryID, {
			kind: 'note',
			title: 'Conflict',
			parent: { scope: 'item', libraryID, key: 'ITEMKEY02' },
			zotero: { itemKey: 'NOTEKEY02' },
			coding: { relPath: 'artifacts/art_conflictxx/content.md' },
			sync: {
				status: 'zotero-ahead',
				zoteroRev: 'z1',
				codingRev: 'c1',
				lastWriter: 'zotero'
			}
		});
		// Force known id path for conflict naming
		await Reg().update(libraryID, art.artifactId, {
			coding: { relPath: `artifacts/${art.artifactId}/content.md` }
		});
		art = await Reg().get(libraryID, art.artifactId);
		let files = {};
		let contentPath = `/tmp/ws/artifacts/${art.artifactId}/content.md`;
		files[contentPath] = 'from coding';
		let fs = {
			async makeDirectory() {},
			async writeUTF8(path, text) { files[path] = text; },
			async exists(path) { return path in files; },
			async readUTF8(path) { return files[path]; },
			async stat() { return { size: 11, lastModified: 99 }; }
		};
		let result = await Note().importFromCoding(art, {
			workspacePath: '/tmp/ws',
			baseRev: 'c1',
			fs
		});
		assert.equal(result.sync.status, 'conflict');
		let conflictKey = Object.keys(files).find(k => k.includes('content.conflict-'));
		assert.ok(conflictKey, 'expected conflict file');
		assert.equal(files[conflictKey], 'from coding');
	});
});

describe("Ahafrog.AI.Artifacts.Context", function () {
	var Ctx = () => Ahafrog.AI.Artifacts.Context;

	it("formatForPrompt truncates long notes", function () {
		let body = 'x'.repeat(5000);
		let out = Ctx().formatForPrompt(
			{ artifactId: 'art_abcdefghijkl', kind: 'note', title: 'Long' },
			{ noteBody: body }
		);
		assert.include(out, '@art_abcdefghijkl');
		assert.include(out, '…');
		assert.isBelow(out.length, 4500);
	});

	it("formatForPrompt for plot uses caption + path", function () {
		let out = Ctx().formatForPrompt(
			{ artifactId: 'art_plotplotplot', kind: 'plot', title: 'Fig' },
			{ caption: 'Accuracy curve', path: 'runs/a.png' }
		);
		assert.include(out, 'Accuracy curve');
		assert.include(out, 'runs/a.png');
	});
});

describe("Ahafrog.AI.Artifacts.Adapters.Canvas", function () {
	it("insertFromArtifact rejects bad parent", async function () {
		try {
			await Ahafrog.AI.Artifacts.Adapters.Canvas.insertFromArtifact(
				null,
				{ artifactId: 'art_abcdefghijkl' },
				{ mode: 'page' }
			);
			assert.fail('expected throw');
		}
		catch (e) {
			assert.match(String(e.message || e), /regular parent/i);
		}
	});

	it("insertFromArtifact rejects missing artifactId", async function () {
		let item = await createDataObject('item');
		try {
			await Ahafrog.AI.Artifacts.Adapters.Canvas.insertFromArtifact(
				item,
				{},
				{ mode: 'page' }
			);
			assert.fail('expected throw');
		}
		catch (e) {
			assert.match(String(e.message || e), /artifactId/i);
		}
	});
});

describe("Ahafrog.AI.Artifacts.linkInsightCites", function () {
	var Reg = () => Ahafrog.AI.Artifacts.Registry;
	var libraryID;

	before(function () {
		libraryID = Zotero.Libraries.userLibraryID;
	});

	beforeEach(function () {
		Reg().clearCache();
	});

	it("links cites from insight note to plot/coding-run targets", async function () {
		let item = await createDataObject('item', { title: 'Cite host' });
		let note = new Zotero.Item('note');
		note.libraryID = libraryID;
		note.parentID = item.id;
		note.setNote('<p>Insight body</p>');
		note.addTag('AI/Summary', 1);
		await note.saveTx();

		let plotArt = await Reg().register(libraryID, {
			kind: 'plot',
			title: 'curve',
			parent: { scope: 'item', libraryID, key: item.key },
			sync: { status: 'zotero-only' }
		});
		let insightArt = await Ahafrog.AI.Artifacts.linkInsightCites(
			item, note, [plotArt.artifactId]
		);
		assert.ok(insightArt);
		let again = await Reg().get(libraryID, insightArt.artifactId);
		assert.isTrue(again.refs.some(
			r => r.to === plotArt.artifactId && r.relation === 'cites'
		));
	});
});
