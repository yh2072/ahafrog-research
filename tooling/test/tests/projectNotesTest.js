"use strict";

describe("Ahafrog.ProjectNotes", function () {
	var collection, folder, paper, paperFolder;

	const NOTE = [
		'# Nikolaou et al. (2026) *Injective* —— 对项目的启发',
		'',
		'> 论文本体：`papers/FOLDER/`',
		'',
		'## 1. 一句话',
		'',
		'是**几乎必然单射**的。',
		'',
		'| 编号 | 实验 |',
		'|---|---|',
		'| A | 词表碰撞 |',
		'| B | 残差可恢复性 |',
		'',
		'- [ ] 做实验 A',
		'- [x] 读完论文',
	].join('\n');

	beforeEach(async function () {
		await Ahafrog.Projects.setRoot(await getTempDirectory());
		collection = await createDataObject('collection', { name: 'Notes Project' });
		folder = await Ahafrog.Projects.ensure(collection);
		paper = createUnsavedDataObject('item', { itemType: 'journalArticle', collections: [collection.id] });
		paper.setField('title', 'Language Models are Injective');
		paper.setField('date', '2026');
		paper.setCreators([{ creatorType: 'author', firstName: 'G', lastName: 'Nikolaou' }]);
		await paper.saveTx();
		paperFolder = await Ahafrog.Projects.ensureItemFolder(paper, collection);
	});

	afterEach(async function () {
		await Zotero.SyncedSettings.set(Zotero.Libraries.userLibraryID, 'ahafrogProjects', {});
		Zotero.Prefs.clear('ahafrog.workspaceRoot');
	});

	function noteText() {
		return NOTE.replace('FOLDER', PathUtils.filename(paperFolder));
	}

	async function write(rel, text) {
		let path = PathUtils.join(folder, ...rel.split('/'));
		await IOUtils.makeDirectory(PathUtils.parent(path), { createAncestors: true, ignoreExisting: true });
		await IOUtils.writeUTF8(path, text);
		return path;
	}

	it("turns a Markdown note into a note under the paper it names", async function () {
		await write('notes/Nikolaou-2026-启发.md', noteText());

		let result = await Ahafrog.ProjectNotes.sync(collection);

		assert.lengthOf(result.created, 1);
		let notes = Zotero.Items.get(paper.getNotes());
		assert.lengthOf(notes, 1, 'a child of the paper it is about');
		let html = notes[0].getNote();
		assert.include(html, '<h1>');
		assert.include(html, '<strong>几乎必然单射</strong>');
		assert.include(html, '<table>', 'the table survives');
		assert.include(html, '<td>残差可恢复性</td>');
		assert.include(html, '☐ 做实验 A');
		assert.notInclude(html, '**', 'Markdown is converted, not stored raw');
		assert.equal(notes[0].getNoteTitle(), 'Nikolaou et al. (2026) Injective —— 对项目的启发');

		let again = await Ahafrog.ProjectNotes.sync(collection);
		assert.deepEqual([again.created, again.adopted, again.toNote, again.toFile].flat(), [],
			'a second visit changes nothing');
	});

	it("knows the paper from its folder, or from the Author-Year in the file name", async function () {
		await write(`papers/${PathUtils.filename(paperFolder)}/reading.md`, '# In the folder\n\ntext');
		await write('notes/Nikolaou-2026-second.md', '# By name\n\ntext');
		await write('notes/general.md', '# About the project\n\ntext');

		await Ahafrog.ProjectNotes.sync(collection);

		let titles = Zotero.Items.get(paper.getNotes()).map(n => n.getNoteTitle()).sort();
		assert.deepEqual(titles, ['By name', 'In the folder']);
		let filed = collection.getChildItems(false).filter(i => i.isNote()).map(n => n.getNoteTitle());
		assert.include(filed, 'About the project', 'no paper named: filed in the project');
	});

	it("takes a note pasted in by hand as the file's, rather than making a second", async function () {
		// The case that was reported: the same text pasted into a new note
		// under whatever was selected
		let other = await createDataObject('item', { title: 'Canvas anchor', collections: [collection.id] });
		let pasted = new Zotero.Item('note');
		pasted.parentItemID = other.id;
		pasted.setNote('<h1>Nikolaou et al. (2026) Injective —— 对项目的启发</h1><p>**raw**</p>');
		await pasted.saveTx();
		await write('notes/Nikolaou-2026-启发.md', noteText());

		let result = await Ahafrog.ProjectNotes.sync(collection);

		assert.deepEqual(result.adopted, ['notes/Nikolaou-2026-启发.md']);
		assert.lengthOf(result.created, 0);
		assert.equal(pasted.parentItemID, paper.id, 'moved under the paper the file names');
		assert.include(pasted.getNote(), '<table>');
		assert.lengthOf(other.getNotes(), 0);
	});

	it("carries an edit on either side to the other, and keeps both when both moved", async function () {
		let path = await write('notes/Nikolaou-2026-启发.md', noteText());
		await Ahafrog.ProjectNotes.sync(collection);
		let note = Zotero.Items.get(paper.getNotes()[0]);

		// The agent rewrites the file
		await IOUtils.writeUTF8(path, noteText() + '\n\n新的一段。');
		let result = await Ahafrog.ProjectNotes.sync(collection);
		assert.deepEqual(result.toNote, ['notes/Nikolaou-2026-启发.md']);
		assert.include(note.getNote(), '新的一段。');

		// The user edits the note
		note.setNote(note.getNote().replace('新的一段。', '用户改过的一段。'));
		await note.saveTx();
		result = await Ahafrog.ProjectNotes.sync(collection);
		assert.deepEqual(result.toFile, ['notes/Nikolaou-2026-启发.md']);
		let written = await IOUtils.readUTF8(path);
		assert.include(written, '用户改过的一段。');
		let haveTranslator = false;
		try {
			haveTranslator = !!Zotero.Translators.get(Zotero.Translators.TRANSLATOR_ID_NOTE_MARKDOWN);
		}
		catch {
			// Not loaded: a run without bundled translators
		}
		if (haveTranslator) {
			// Written back as Markdown, the way the app exports a note, not
			// flattened to text
			assert.match(written, /^# /m);
			assert.include(written, '**几乎必然单射**');
		}

		// Both at once
		await IOUtils.writeUTF8(path, '# Agent version\n\nfrom the file');
		note.setNote(note.getNote().replace('用户改过的一段。', '又改了一次。'));
		await note.saveTx();
		result = await Ahafrog.ProjectNotes.sync(collection);
		assert.lengthOf(result.conflicts, 1);
		assert.include(note.getNote(), '又改了一次。', "the user's edit stays in the note");
		let kept = (await IOUtils.getChildren(PathUtils.join(folder, 'notes')))
			.filter(p => p.includes('.conflict-'));
		assert.lengthOf(kept, 1);
		assert.include(await IOUtils.readUTF8(kept[0]), 'from the file', "the file's version is kept beside it");
	});

	it("does not take another paper's note because it has the same title", async function () {
		let other = createUnsavedDataObject('item', { itemType: 'journalArticle', collections: [collection.id] });
		other.setField('title', 'Attention Is All You Need');
		other.setField('date', '2017');
		other.setCreators([{ creatorType: 'author', firstName: 'A', lastName: 'Vaswani' }]);
		await other.saveTx();
		await Ahafrog.Projects.ensureItemFolder(other, collection);
		let theirs = new Zotero.Item('note');
		theirs.parentItemID = other.id;
		theirs.setNote('<h1>Summary</h1><p>Vaswani: self-attention only.</p>');
		await theirs.saveTx();

		await write(`papers/${PathUtils.filename(paperFolder)}/summary.md`, '# Summary\n\nNikolaou: injective.');
		let result = await Ahafrog.ProjectNotes.sync(collection);

		assert.lengthOf(result.adopted, 0);
		assert.lengthOf(result.created, 1);
		assert.equal(theirs.parentItemID, other.id, "still under its own paper");
		assert.include(theirs.getNote(), 'self-attention only', "its text untouched");
		let ours = Zotero.Items.get(paper.getNotes()).map(n => n.getNote());
		assert.lengthOf(ours, 1);
		assert.include(ours[0], 'injective');
	});

	it("gives a note made with the 笔记 button a Markdown file that follows its edits", async function () {
		let note = new Zotero.Item('note');
		note.setNote('');
		note.addToCollection(collection.id);
		await note.saveTx();
		let path = await Ahafrog.ProjectNotes.register(collection, note);
		assert.match(PathUtils.filename(path), /note\.md$/);
		assert.equal(PathUtils.parent(path), PathUtils.join(folder, 'notes'));

		note.setNote('<div data-schema-version="9"><h1>Reading plan</h1><p>Start with §3.</p></div>');
		await note.saveTx();
		let result = await Ahafrog.ProjectNotes.sync(collection);
		assert.deepEqual(result.toFile, [`notes/${PathUtils.filename(path)}`]);
		assert.lengthOf(result.created, 0, 'the file is the note, not a second one');
		assert.include(await IOUtils.readUTF8(path), 'Start with §3.');
		let html = (await IOUtils.getChildren(PathUtils.join(folder, 'notes'))).filter(p => p.endsWith('.html'));
		assert.lengthOf(html, 0, 'no stale HTML copy beside it');
	});

	it("keeps an agent's nested points nested and its formulas as math", async function () {
		let path = await write('notes/outline.md', [
			'# Outline',
			'',
			'- Claim: the map is injective',
			'  - Evidence: no collisions in $10^6$ prompts',
			'- Loss $\\mathcal{L} = \\sum_i x_i$',
		].join('\n'));
		await Ahafrog.ProjectNotes.sync(collection);
		let note = collection.getChildItems(false).find(i => i.isNote() && i.getNoteTitle() == 'Outline');
		let html = note.getNote();
		assert.match(html, /<li>Claim: the map is injective\s*<ul>\s*<li>Evidence/, 'the evidence nests under its claim');
		assert.include(html, '<span class="math">$\\mathcal{L} = \\sum_i x_i$</span>');

		let haveTranslator = false;
		try {
			haveTranslator = !!Zotero.Translators.get(Zotero.Translators.TRANSLATOR_ID_NOTE_MARKDOWN);
		}
		catch {}
		if (!haveTranslator) {
			return;
		}
		note.setNote(html.replace('</div>', '<p>checked</p></div>'));
		await note.saveTx();
		await Ahafrog.ProjectNotes.sync(collection);
		let written = await IOUtils.readUTF8(path);
		assert.include(written, '\\sum_i x_i', 'the formula is written back unescaped');
		assert.match(written, /\n\s+[-*] Evidence/, 'and the evidence still indented');
	});

	it("does not make the Coding bridge's header the note's title", async function () {
		// features/experiment/coding/bridge/project.js writes a paper's text
		// out for its agents with this line on top. The Markdown converter
		// has no notion of an HTML comment and escapes it into visible text,
		// so it used to be the note's first line -- and so, by
		// getNoteTitle(), what the items list showed for every paper
		let header = '<!-- ahafrog-managed: converted from Nikolaou - 2026 - Injective.pdf'
			+ ' by AhaFrog-Research; delete this line to keep your own edits -->';
		await write(`papers/${PathUtils.filename(paperFolder)}/Nikolaou - 2026 - Injective.md`,
			header + '\n\n# Language Models are Injective\n\n正文。');

		await Ahafrog.ProjectNotes.sync(collection);

		let notes = Zotero.Items.get(paper.getNotes());
		assert.lengthOf(notes, 1);
		assert.equal(notes[0].getNoteTitle(), 'Language Models are Injective');
		assert.notInclude(notes[0].getNote(), 'ahafrog-managed');
	});

	it("leaves an HTML comment that is part of what a note says", async function () {
		// Only the header goes. A comment further down is as likely to be
		// inside a fenced block, in a note *about* HTML, where it is content
		await write('notes/html.md', '# 模板\n\n```html\n<!-- 占位 -->\n```\n');

		await Ahafrog.ProjectNotes.sync(collection);

		let notes = Zotero.Items.get(collection.getChildItems(true)).filter(n => n.isNote());
		assert.lengthOf(notes, 1);
		assert.equal(notes[0].getNoteTitle(), '模板');
		assert.include(notes[0].getNote(), '占位');
	});

	it("does not bring back a note the user deleted", async function () {
		await write('notes/Nikolaou-2026-启发.md', noteText());
		await Ahafrog.ProjectNotes.sync(collection);
		let note = Zotero.Items.get(paper.getNotes()[0]);
		note.deleted = true;
		await note.saveTx();

		let result = await Ahafrog.ProjectNotes.sync(collection);
		assert.lengthOf(result.created, 0);
		assert.lengthOf(result.adopted, 0);
	});
});
