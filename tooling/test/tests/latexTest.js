"use strict";

describe("LaTeX papers", function () {
	this.timeout(300000);
	var win, collection, tex;

	before(async function () {
		win = await loadZoteroPane();
		win.resizeTo(1440, 900);
		await Ahafrog.Projects.setRoot(await getTempDirectory());
		collection = await createDataObject('collection', { name: 'LaTeX Project' });
		tex = await Ahafrog.LaTeX.findTeX({ refresh: true });
		if (!tex) {
			Zotero.debug('latexTest: no TeX installation found -- compile tests will be skipped', 1);
		}
	});

	after(async function () {
		await collection?.eraseTx();
		win?.close();
	});

	async function until(test, ms = 20000, what = '') {
		let start = Date.now();
		while (!await test()) {
			if (Date.now() - start > ms) {
				throw new Error('timed out waiting' + (what ? ' for ' + what : ''));
			}
			await Zotero.Promise.delay(100);
		}
	}

	describe("templates", function () {
		it("should list LaTeX and Word templates and mark missing classes", async function () {
			let { latex, word } = await Ahafrog.LaTeX.templates();
			assert.isAtLeast(latex.length, 10);
			assert.isAtLeast(word.length, 6);
			for (let t of latex) {
				assert.ok(t.cls && t.engine, t.id);
				// Every venue template links the venue's own instructions.
				// The plain article is of no venue, so it links nothing
				assert.ok(t.official || t.id == 'article', t.id);
				// The card and createProject both read these by id: a
				// template listed without its files is a card that cannot
				// make a paper
				let tex = await Zotero.File.getResourceAsync(
					`resource://zotero/latex/templates/${t.id}/main.tex`);
				assert.include(tex, `{${t.cls}}`, t.id);
			}
			if (tex) {
				assert.isTrue(latex.find(t => t.id == 'elsarticle').available);
			}
			let none = await Ahafrog.LaTeX.availableClasses(['ahafrog-no-such-class']);
			assert.equal(none.size, 0, 'a class TeX does not have is never offered');
		});

		it("should create a paper folder from a template", async function () {
			let dir = await Ahafrog.LaTeX.createProject(collection, 'elsarticle', 'My Paper');
			assert.equal(PathUtils.filename(dir), 'My Paper');
			assert.equal(PathUtils.filename(PathUtils.parent(dir)), 'latex');
			for (let rel of ['main.tex', 'refs.bib', 'sample.bib', 'figures/example.pdf', '.ahafrog-latex.json']) {
				assert.isTrue(await IOUtils.exists(PathUtils.join(dir, ...rel.split('/'))), rel);
			}
			assert.include(await IOUtils.readUTF8(PathUtils.join(dir, 'main.tex')), '{elsarticle}');
			let settings = await Ahafrog.LaTeX.loadSettings(dir);
			assert.equal(settings.engine, 'pdflatex');
			assert.equal(settings.template, 'elsarticle');
			// Never an existing folder
			let again = await Ahafrog.LaTeX.createProject(collection, 'elsarticle', 'My Paper');
			assert.equal(PathUtils.filename(again), 'My Paper 2');
			let listed = await Ahafrog.LaTeX.list(collection);
			assert.sameMembers(listed.map(p => p.title), ['My Paper', 'My Paper 2']);
		});
	});

	describe("venue style files", function () {
		// NeurIPS, ICML, ICLR and *ACL publish their .sty with no licence of
		// any kind, so none of them is in the repository: a conference
		// template brings its style file in from the venue, or from a copy
		// the user already has, and the paper folder compiles from there

		it("should look up only the classes a template does not carry", function () {
			let needed = t => Ahafrog.LaTeX.classNeeded(t);
			// article is LaTeX itself, not a TeX Live package
			assert.isNull(needed({ cls: 'article' }));
			// A publisher class has to be installed
			assert.equal(needed({ cls: 'elsarticle' }), 'elsarticle');
			// ... unless the template ships it, or gets it from the venue
			assert.isNull(needed({ cls: 'venue27', bundled: ['venue27.cls'] }));
			assert.isNull(needed({ cls: 'venue27', fetch: { provides: ['venue27.cls'] } }));
			// A style file is not a class: it does not answer for one
			assert.equal(needed({ cls: 'venue27', bundled: ['venue27.sty'] }), 'venue27');
		});

		it("should offer a template that carries its class where nothing can be looked up", async function () {
			// No kpsewhich at all: availableClasses finds nothing
			let stub = sinon.stub(Ahafrog.LaTeX, 'availableClasses').resolves(new Set());
			try {
				let { latex } = await Ahafrog.LaTeX.templates();
				let byID = id => latex.find(t => t.id == id);
				// A publisher class cannot be confirmed, so it stays hidden
				assert.isFalse(byID('elsarticle').available, 'elsarticle');
				// The conference templates stand on article plus a style file
				// they bring themselves, so they are offered anyway
				for (let id of ['neurips', 'icml', 'iclr', 'acl', 'aaai', 'colm']) {
					assert.isTrue(byID(id).available, id);
					assert.ok(byID(id).fetch.sources.length, id);
				}
				// and nothing was asked about article in the first place
				assert.notInclude(stub.firstCall.args[0], 'article');
			}
			finally {
				stub.restore();
			}
		});

		it("should put the paper's preamble on a style file the user brought", function () {
			let adapt = (text, names, family) => Ahafrog.LaTeX.adaptPreamble(text, names, family);
			let doc = '\\documentclass{article}\n\\usepackage{graphicx}\n\n\\begin{document}\nhi\n\\end{document}\n';

			// A style file of no venue we know: loaded after \documentclass
			let r = adapt(doc, ['aaai26.sty']);
			assert.include(r.text, '\\documentclass{article}\n\\usepackage{aaai26}\n');
			assert.sameMembers(r.changed, ['aaai26.sty']);
			// and the body is left exactly as it was
			assert.include(r.text, '\\begin{document}\nhi\n\\end{document}\n');

			// A class file replaces \documentclass, keeping its options
			assert.include(adapt('\\documentclass[11pt,twoside]{article}\n', ['llncs.cls']).text,
				'\\documentclass[11pt,twoside]{llncs}');

			// Already loaded: nothing to do, and nothing reported as changed
			assert.deepEqual(adapt(doc, ['graphicx.sty']), { text: doc, changed: [] });
		});

		it("should move the preamble to the venue's new year rather than load both", function () {
			let doc = '\\documentclass{article}\n'
				+ '%\\usepackage[final]{neurips_2025}\n'
				+ '\\usepackage[main]{neurips_2025}\n'
				+ '\\bibliographystyle{plainnat}\n';
			let r = Ahafrog.LaTeX.adaptPreamble(doc, ['neurips_2027.sty'], 'neurips_*');
			// The live line moves to the new year and keeps its options
			assert.include(r.text, '\\usepackage[main]{neurips_2027}');
			// Exactly one \usepackage of the venue, not two
			assert.lengthOf(r.text.match(/^\\usepackage.*neurips/gm), 1);
			// A commented-out line is text, not something to repoint
			assert.include(r.text, '%\\usepackage[final]{neurips_2025}');
			// plainnat is natbib's, not the venue's: left alone
			assert.include(r.text, '\\bibliographystyle{plainnat}');
		});

		it("should leave a venue's supporting packages out of the preamble", function () {
			// ICLR's bundle ships natbib and fancyhdr too; its style file
			// loads those, the paper does not
			let doc = '\\documentclass{article}\n\\usepackage{iclr2026_conference,times}\n'
				+ '\\bibliographystyle{iclr2026_conference}\n';
			let r = Ahafrog.LaTeX.adaptPreamble(doc,
				['iclr2027_conference.sty', 'iclr2027_conference.bst', 'natbib.sty', 'fancyhdr.sty'],
				'iclr*_conference');
			assert.include(r.text, '\\usepackage{iclr2027_conference,times}');
			assert.include(r.text, '\\bibliographystyle{iclr2027_conference}');
			assert.notInclude(r.text, '\\usepackage{natbib}');
			assert.notInclude(r.text, '\\usepackage{fancyhdr}');
			assert.sameMembers(r.changed, ['iclr2027_conference.sty', 'iclr2027_conference.bst']);
		});

		it("should not add a bibliography style where the venue's own file sets it", function () {
			// AAAI and *ACL both set \bibliographystyle inside their .sty,
			// and both return a paper that sets it a second time
			for (let [doc, names, family] of [
				['\\documentclass[letterpaper]{article}\n\\usepackage[submission]{aaai2027}\n',
					['aaai2028.sty', 'aaai2028.bst'], 'aaai*'],
				['\\documentclass[11pt]{article}\n\\usepackage[review]{acl}\n',
					['acl.sty', 'acl_natbib.bst'], 'acl'],
			]) {
				let r = Ahafrog.LaTeX.adaptPreamble(doc, names, family);
				assert.notInclude(r.text, '\\bibliographystyle', names[0]);
			}
			// The AAAI style file does move to the new year, options kept
			assert.include(Ahafrog.LaTeX.adaptPreamble(
				'\\usepackage[submission]{aaai2027}\n', ['aaai2028.sty'], 'aaai*').text,
			'\\usepackage[submission]{aaai2028}');
		});

		it("should make a conference paper from the user's own style file", async function () {
			// What the user has after unzipping the venue's download
			let downloads = await getTempDirectory();
			let sty = PathUtils.join(downloads, 'neurips_2031.sty');
			await IOUtils.writeUTF8(sty, '\\ProvidesPackage{neurips_2031}\n');

			let dir = await Ahafrog.LaTeX.createProject(collection, 'neurips', 'Own Style', { styles: [sty] });
			// The style file is beside main.tex, which is where TeX looks
			// first -- nothing is installed into a texmf tree
			assert.isTrue(await IOUtils.exists(PathUtils.join(dir, 'neurips_2031.sty')));
			let main = await IOUtils.readUTF8(PathUtils.join(dir, 'main.tex'));
			assert.include(main, '{neurips_2031}');
			assert.notInclude(main, '\\usepackage{neurips_2025}');
			assert.deepEqual((await Ahafrog.LaTeX.loadSettings(dir)).styles, ['neurips_2031.sty']);
		});

		it("should refuse a file that is not a style file, and leave no folder behind", async function () {
			let downloads = await getTempDirectory();
			let notAStyle = PathUtils.join(downloads, 'results.csv');
			await IOUtils.writeUTF8(notAStyle, 'a,b\n1,2\n');
			let before = (await Ahafrog.LaTeX.list(collection)).length;
			let err;
			try {
				await Ahafrog.LaTeX.createProject(collection, 'neurips', 'Bad Style', { styles: [notAStyle] });
			}
			catch (e) {
				err = e;
			}
			assert.ok(err, 'createProject rejected the file');
			assert.include(String(err.message), 'results.csv');
			// A paper without its style file would not compile, so the folder
			// goes back out rather than sitting there broken
			assert.equal((await Ahafrog.LaTeX.list(collection)).length, before);
		});

		it("should ship no venue style file in the repository", async function () {
			// The licence check that keeps this honest: if one of these ever
			// lands in templates/, it was not ours to put there
			let { latex } = await Ahafrog.LaTeX.templates();
			let venues = latex.filter(t => t.fetch);
			assert.isAtLeast(venues.length, 6);
			for (let t of venues) {
				assert.isUndefined(t.bundled, t.id);
				for (let name of ['neurips_2025.sty', 'icml2026.sty', 'iclr2027_conference.sty', 'acl.sty',
					'aaai2027.sty', 'colm2026_conference.sty']) {
					let url = `resource://zotero/latex/templates/${t.id}/${name}`;
					let found = await Zotero.File.getResourceAsync(url).then(() => true, () => false);
					assert.isFalse(found, `${t.id}/${name}`);
				}
			}
		});
	});

	describe("compiling", function () {
		before(function () {
			if (!tex) {
				// eslint-disable-next-line no-console
				console.log('    (skipped: no TeX installation -- install MacTeX or TeX Live to run these)');
				this.skip();
			}
		});

		it("should fetch a venue's own style file and compile the paper with it", async function () {
			// The whole point: a NeurIPS paper that a clean TeX Live can set,
			// with the venue's own .sty -- which the app never ships
			let dir;
			try {
				dir = await Ahafrog.LaTeX.createProject(collection, 'neurips', 'Fetched NeurIPS',
					{ styles: 'fetch' });
			}
			catch (e) {
				// neurips.cc is not reachable from here
				// eslint-disable-next-line no-console
				console.log('    (skipped: ' + e.message + ')');
				this.skip();
				return;
			}
			let settings = await Ahafrog.LaTeX.loadSettings(dir);
			assert.lengthOf(settings.styles, 1);
			assert.match(settings.styles[0], /^neurips_\d{4}\.sty$/);
			assert.isTrue(await IOUtils.exists(PathUtils.join(dir, settings.styles[0])));
			// Whatever year arrived, that is what the preamble loads
			let main = await IOUtils.readUTF8(PathUtils.join(dir, 'main.tex'));
			assert.include(main, '{' + settings.styles[0].replace(/\.sty$/, '') + '}');
			let result = await Ahafrog.LaTeX.compile(dir);
			assert.isTrue(result.ok, JSON.stringify(result.issues.filter(i => i.type == 'error')));
			assert.notOk(result.issues.some(i => /Citation .* undefined/.test(i.message)), 'sample citations resolve');
		});

		it("should compile a template to a PDF with the local TeX", async function () {
			let dir = await Ahafrog.LaTeX.createProject(collection, 'ieee-conference', 'Compiles');
			let result = await Ahafrog.LaTeX.compile(dir);
			assert.isTrue(result.ok, JSON.stringify(result.issues.filter(i => i.type == 'error')));
			assert.equal(result.pdfPath, PathUtils.join(dir, 'build', 'main.pdf'));
			let bytes = await IOUtils.read(result.pdfPath);
			assert.equal(String.fromCharCode(...bytes.slice(0, 4)), '%PDF');
			assert.notOk(result.issues.some(i => /Citation .* undefined/.test(i.message)), 'sample citations resolve');
			// SyncTeX: somewhere on page 1 maps back into main.tex
			let hit = await Ahafrog.LaTeX.synctexEdit(dir, 1, 150, 300);
			assert.equal(hit?.path, 'main.tex');
			assert.isAbove(hit.line, 0);
		});

		it("should call a compile with nothing to do a success, not a failure", async function () {
			// latexmk leaves the PDF alone when it is already current, saying
			// so on stdout. That was read as "no new PDF" -- a failed build --
			// and latexmk's own startup banner was shown as the one error.
			//
			// The PDF is aged first: compiling twice in a row lands inside the
			// two-second grace the freshness check allows, so it proves
			// nothing. The real case is a paper reopened later and compiled
			// with nothing changed.
			let dir = await Ahafrog.LaTeX.createProject(collection, 'ieee-conference', 'Twice');
			assert.isTrue((await Ahafrog.LaTeX.compile(dir)).ok, 'the first compile builds it');
			let pdf = PathUtils.join(dir, 'build', 'main.pdf');
			await IOUtils.setModificationTime(pdf, Date.now() - 5 * 60 * 1000);

			let result = await Ahafrog.LaTeX.compile(dir);
			assert.isTrue(result.ok, JSON.stringify(result.issues));
			assert.lengthOf(result.issues.filter(i => i.type == 'error'), 0);
			assert.ok(result.pdfPath, 'the PDF already there is still the result');
		});

		it("should compile the Chinese template with XeLaTeX", async function () {
			let dir = await Ahafrog.LaTeX.createProject(collection, 'ctexart', '中文论文');
			let result = await Ahafrog.LaTeX.compile(dir);
			assert.equal(result.engine, 'xelatex');
			assert.isTrue(result.ok, JSON.stringify(result.issues.filter(i => i.type == 'error')));
		});

		it("should report a deliberate error with its line", async function () {
			let dir = await Ahafrog.LaTeX.createProject(collection, 'elsarticle', 'Broken');
			await IOUtils.writeUTF8(PathUtils.join(dir, 'main.tex'), [
				'\\documentclass{article}',
				'\\begin{document}',
				'Hello.',
				'\\undefinedcommandxyz',
				'World.',
				'\\end{document}',
				'',
			].join('\n'));
			let result = await Ahafrog.LaTeX.compile(dir);
			assert.isFalse(result.ok);
			let error = result.issues.find(i => i.type == 'error');
			assert.ok(error, JSON.stringify(result.issues));
			assert.equal(error.file, 'main.tex');
			assert.equal(error.line, 4);
			assert.include(error.message, 'Undefined control sequence');
			assert.include(error.hint, '\\undefinedcommandxyz', 'the hint names the command');
		});

		it("should read a log that pdfTeX cut mid-character", async function () {
			let dir = await Ahafrog.LaTeX.createProject(collection, 'elsarticle', 'Cut log');
			await IOUtils.writeUTF8(PathUtils.join(dir, 'main.tex'), [
				'\\documentclass{article}',
				'\\begin{document}',
				// Longer than error_line, so pdfTeX cuts the context mid-character
				'中文内容测试'.repeat(30) + ' \\undefinedmacro ' + '后文'.repeat(60),
				'\\end{document}',
				'',
			].join('\n'));
			let result = await Ahafrog.LaTeX.compile(dir, { engine: 'pdflatex' });
			assert.isFalse(result.ok);
			let bytes = await IOUtils.read(PathUtils.join(dir, 'build', 'main.log'));
			assert.throws(() => new TextDecoder('utf-8', { fatal: true }).decode(bytes), null, null, 'the log is not valid UTF-8');
			let error = result.issues.find(i => /Unicode character 中/.test(i.message));
			assert.ok(error, JSON.stringify(result.issues));
			assert.equal(error.line, 3);
			assert.notOk(result.issues.some(i => /-f option|Fatal error/.test(i.message)), 'latexmk advice and TeX giving up are not errors of their own');
		});

		it("should say why latexmk failed without its advice", function () {
			let output = [
				'Latexmk: Errors, so I did not complete making targets',
				'Collected error summary (may duplicate other messages):',
				'  biber main: Could not find file main.bcf',
				'',
				'Latexmk: Sometimes, the -f option can be used to get latexmk',
				'  to try to force complete processing.',
				'  latexmk after you\'ve corrected the files.',
			].join('\n');
			assert.equal(Ahafrog.LaTeX._latexmkReason(output), 'biber main: Could not find file main.bcf');
		});

		it("should explain Chinese under pdfLaTeX and a missing citation", async function () {
			let dir = await Ahafrog.LaTeX.createProject(collection, 'elsarticle', 'Chinese pdflatex');
			await IOUtils.writeUTF8(PathUtils.join(dir, 'main.tex'), [
				'\\documentclass{article}',
				'\\begin{document}',
				'中文 \\cite{nobody2099}',
				'\\bibliographystyle{plain}',
				'\\bibliography{sample}',
				'\\end{document}',
				'',
			].join('\n'));
			let result = await Ahafrog.LaTeX.compile(dir, { engine: 'pdflatex' });
			assert.isFalse(result.ok);
			let unicode = result.issues.find(i => /Unicode character/.test(i.message));
			assert.ok(unicode, JSON.stringify(result.issues));
			assert.equal(unicode.line, 3);
			assert.include(unicode.hint, 'XeLaTeX');
			let cite = result.issues.find(i => /nobody2099/.test(i.message) && i.hint);
			assert.ok(cite, JSON.stringify(result.issues));
			assert.include(cite.hint, 'nobody2099');
		});

		it("should find a source line in the PDF (forward SyncTeX)", async function () {
			let dir = await Ahafrog.LaTeX.createProject(collection, 'ieee-conference', 'Forward Sync');
			let result = await Ahafrog.LaTeX.compile(dir);
			assert.isTrue(result.ok);
			let text = await IOUtils.readUTF8(PathUtils.join(dir, 'main.tex'));
			let line = text.split('\n').findIndex(l => l.startsWith('What the result means')) + 1;
			let hit = await Ahafrog.LaTeX.synctexView(dir, 'main.tex', line);
			assert.ok(hit);
			assert.equal(hit.page, 1);
			assert.isAbove(hit.y, 0);
			assert.isBelow(hit.y, 792, 'within a Letter page');
			// And back again
			let back = await Ahafrog.LaTeX.synctexEdit(dir, hit.page, hit.x + 5, hit.y + hit.height / 2);
			assert.equal(back.path, 'main.tex');
			assert.closeTo(back.line, line, 2);
		});
	});

	describe("log parsing", function () {
		it("should find warnings with their file and line", function () {
			let log = [
				'(./main.tex',
				'LaTeX2e <2024-11-01>',
				'(./sections/intro.tex',
				'LaTeX Warning: Citation `nobody2020\' on page 1 undefined on input line 7.',
				')',
				'Package natbib Warning: Citation `x\' on page 2 undefined on input line 31.',
				'Overfull \\hbox (12.3pt too wide) in paragraph at lines 40--42',
				'./main.tex:55: Missing $ inserted.',
				'l.55 a_b',
				')',
			].join('\n');
			let issues = Ahafrog.LaTeX.parseLog(log);
			let cite = issues.find(i => i.message.includes('nobody2020'));
			assert.equal(cite.file, 'sections/intro.tex');
			assert.equal(cite.line, 7);
			let natbib = issues.find(i => i.message.includes('`x\''));
			assert.equal(natbib.file, 'main.tex');
			assert.equal(natbib.line, 31);
			let box = issues.find(i => i.type == 'typesetting');
			assert.equal(box.line, 40);
			let error = issues.find(i => i.type == 'error');
			assert.deepInclude(error, { file: 'main.tex', line: 55, context: 'a_b' });
		});

		it("should put an error raised inside a TeX Live package on the user's file, not the package's line", function () {
			let sty = '/usr/local/texlive/2025/texmf-dist/tex/latex/foo/foo.sty';
			let log = [
				'(./main.tex',
				'(./sections/method.tex',
				`(${sty}`,
				`${sty}:812: Package foo Error: Option clash.`,
				'l.812 \\fi',
				')',
				')',
				')',
			].join('\n');
			let [error] = Ahafrog.LaTeX.parseLog(log);
			assert.deepInclude(error, { type: 'error', file: 'sections/method.tex', line: null, inside: 'foo.sty' });
		});

		it("should explain common errors in plain words", function () {
			let explain = message => Ahafrog.LaTeX.explain({ message, context: '' });
			assert.deepEqual(Ahafrog.LaTeX.explain({ message: 'Undefined control sequence.', context: 'Hello \\fooo' }),
				{ id: 'undefined-cs-named', args: { cmd: '\\fooo' } });
			assert.equal(explain('Missing $ inserted.').id, 'missing-dollar');
			assert.deepEqual(explain('LaTeX Error: File `figures/a.png\' not found.').args, { file: 'figures/a.png' });
			assert.deepEqual(explain('LaTeX Error: \\begin{figure} on input line 12 ended by \\end{table}.').args,
				{ begin: 'figure', end: 'table' });
			assert.equal(explain('Misplaced alignment tab character &.').id, 'ampersand');
			assert.deepEqual(explain('Citation `smith2020\' on page 1 undefined').args, { key: 'smith2020' });
			assert.isNull(explain('Something nobody has seen'));
			// Every id has its words
			let ids = 'undefined-cs undefined-cs-named unicode missing-dollar file-not-found env-undefined begin-end '
				+ 'ampersand braces runaway no-line citation reference bib-missing font capacity';
			for (let id of ids.split(' ')) {
				assert.ok(Zotero.ftl.formatValueSync('latex-hint-' + id, { cmd: 'x', char: 'x', file: 'x', env: 'x', begin: 'x', end: 'x', key: 'x', font: 'x' }), id);
			}
		});

		it("should read where synctex view puts a line", function () {
			let out = [
				'This is SyncTeX command line utility, version 1.5',
				'SyncTeX result begin',
				'Output:build/main.pdf',
				'Page:2',
				'x:48.96',
				'y:591.19',
				'h:48.963875',
				'v:591.321655',
				'W:251.058517',
				'H:6.749576',
				'Output:build/main.pdf',
				'Page:2',
				'h:1',
				'v:2',
				'SyncTeX result end',
			].join('\n');
			let hit = Ahafrog.LaTeX.parseSynctexView(out);
			assert.equal(hit.page, 2);
			assert.closeTo(hit.y, 591.32 - 6.75, 0.01);
			assert.closeTo(hit.width, 251.06, 0.01);
			assert.isNull(Ahafrog.LaTeX.parseSynctexView('SyncTeX ERROR'));
		});
	});

	describe("references", function () {
		it("should write refs.bib from the project's collection", async function () {
			let item = createUnsavedDataObject('item', { itemType: 'journalArticle', title: 'Sleep and creative insight' });
			item.setCreators([{ firstName: 'Ullrich', lastName: 'Wagner', creatorType: 'author' }]);
			item.setField('date', '2004');
			item.setField('publicationTitle', 'Nature');
			item.addToCollection(collection.id);
			await item.saveTx();
			let dir = await Ahafrog.LaTeX.createProject(collection, 'elsarticle', 'Refs');
			let bib = await IOUtils.readUTF8(PathUtils.join(dir, 'refs.bib'));
			assert.include(bib, 'Sleep and creative insight');
			let { entries, via } = await Ahafrog.LaTeX.writeBib(collection, dir);
			Zotero.debug('latexTest: refs.bib written via ' + via, 1);
			let entry = entries.find(e => e.title.includes('Sleep and creative insight'));
			assert.ok(entry, JSON.stringify(entries));
			assert.equal(entry.year, '2004');
			assert.include(entry.author, 'Wagner');
			let all = await Ahafrog.LaTeX.bibEntries(dir);
			assert.includeMembers(all.map(e => e.key), [entry.key, 'knuth1984texbook']);
			await item.eraseTx();
		});

		it("should write BibTeX without the export translator too", async function () {
			let item = createUnsavedDataObject('item', { itemType: 'book', title: 'The Art of Writing & Thinking' });
			item.setCreators([{ firstName: 'Ann', lastName: 'Ölund', creatorType: 'author' }]);
			item.setField('date', '1999');
			let text = Ahafrog.LaTeX.writeBibTeX([item]);
			let [entry] = Ahafrog.LaTeX.parseBib(text);
			assert.equal(entry.type, 'book');
			assert.equal(entry.key, 'olund_writing_1999');
			assert.include(text, 'Writing \\& Thinking');
		});

		it("should keep the user's notes and local file paths out of refs.bib", async function () {
			let item = createUnsavedDataObject('item', { itemType: 'journalArticle', title: 'Private notes stay home' });
			item.setCreators([{ firstName: 'Ada', lastName: 'Byron', creatorType: 'author' }]);
			item.setField('date', '2021');
			item.setField('DOI', '10.1002/(SICI)1097-4571_test');
			item.addToCollection(collection.id);
			await item.saveTx();
			let note = new Zotero.Item('note');
			note.setNote('<p>MY PRIVATE REVIEW NOTE</p>');
			note.parentID = item.id;
			await note.saveTx();
			let file = PathUtils.join(await getTempDirectory(), 'secret-local-copy.pdf');
			await IOUtils.writeUTF8(file, '%PDF-1.4');
			await Zotero.Attachments.linkFromFile({ file, parentItemID: item.id });

			let dir = await Ahafrog.LaTeX.createProject(collection, 'elsarticle', 'No Leaks');
			let { via } = await Ahafrog.LaTeX.writeBib(collection, dir);
			let bib = await IOUtils.readUTF8(PathUtils.join(dir, 'refs.bib'));
			assert.include(bib, 'Private notes stay home', via);
			assert.notInclude(bib, 'MY PRIVATE REVIEW NOTE');
			assert.notInclude(bib, 'secret-local-copy');
			assert.notInclude(bib, 'annote');
			assert.include(bib, '10.1002/(SICI)1097-4571_test', 'the DOI as it is');
			assert.lengthOf(Ahafrog.LaTeX.parseBib(bib).filter(e => e.title == 'Private notes stay home'), 1, 'still one well-formed entry');
			await item.eraseTx();
		});

		it("should write DOIs verbatim and theses with their school in the built-in writer", function () {
			let article = createUnsavedDataObject('item', { itemType: 'journalArticle', title: 'Under_scored identifiers' });
			article.setField('DOI', 'https://doi.org/10.1000/a_b%20c');
			article.setField('url', 'https://example.org/a_b');
			let thesis = createUnsavedDataObject('item', { itemType: 'thesis', title: 'A Long Study' });
			thesis.setCreators([{ firstName: 'Mei', lastName: 'Li', creatorType: 'author' }]);
			thesis.setField('university', 'Example University');
			thesis.setField('thesisType', "Master's thesis");
			let text = Ahafrog.LaTeX.writeBibTeX([article, thesis]);
			assert.include(text, 'doi = {10.1000/a_b%20c}');
			assert.include(text, 'url = {https://example.org/a_b}');
			assert.include(text, 'Under\\_scored', 'the title is still escaped');
			assert.include(text, '@mastersthesis{');
			assert.include(text, 'school = {Example University}');
		});
	});

	describe("AI proposals", function () {
		var chatStub, inst, dir;

		function passage(messages) {
			return messages[1].content.split('Passage:\n<<<\n')[1].replace(/\n>>>$/, '');
		}

		before(async function () {
			dir = await Ahafrog.LaTeX.createProject(collection, 'elsarticle', 'AI Paper');
			await Ahafrog.LaTeX.saveSettings(dir, { autoCompile: false });
			inst = await Ahafrog.LaTeX.open({ dir, collection, window: win });
			await inst.ready;
			await until(() => inst.host()?.view);
		});

		afterEach(function () {
			chatStub?.restore();
			chatStub = null;
		});

		after(function () {
			win.Zotero_Tabs.close(inst.tabID);
		});

		it("should change the file only when a hunk is accepted", async function () {
			chatStub = sinon.stub(Ahafrog.AI.Provider, 'chat').callsFake(async ({ messages }) => passage(messages).replace('Describe what you did', 'Report exactly what you did'));
			let main = PathUtils.join(dir, 'main.tex');
			let original = await IOUtils.readUTF8(main);
			let host = inst.host();
			let doc = inst._iframe.contentDocument;

			assert.isTrue(host.select('Describe what you did so that someone else could do it again.'));
			await host.runAI('improve');
			assert.equal(chatStub.callCount, 1);
			assert.ok(doc.querySelector('#proposals .hunk'), 'the proposal is shown as a hunk');
			assert.include(doc.querySelector('#proposals .hunk .diff').textContent, 'Report exactly');
			assert.equal(chatStub.firstCall.args[0].surface, 'latex');
			await Zotero.Promise.delay(1200);
			await host.saveNow();
			assert.equal(await IOUtils.readUTF8(main), original, 'a proposal alone writes nothing');
			assert.notInclude(host.view.state.doc.toString(), 'Report exactly', 'nor touches the editor');

			doc.querySelector('#proposals .hunk [data-act=reject]').click();
			await host.saveNow();
			assert.equal(await IOUtils.readUTF8(main), original, 'rejecting writes nothing');

			host.select('Describe what you did so that someone else could do it again.');
			await host.runAI('improve');
			doc.querySelector('#proposals .hunk.pending [data-act=accept]').click();
			await host.saveNow();
			let saved = await IOUtils.readUTF8(main);
			assert.include(saved, 'Report exactly what you did so that someone else could do it again.');
			assert.notInclude(saved, 'Describe what you did');
			assert.equal(saved.length, original.length + 'Report exactly'.length - 'Describe'.length, 'only the hunk changed');

			// Each decision is kept beside the paper
			// (logged after the decision, without the editor waiting for it)
			let historyPath = PathUtils.join(dir, '.ahafrog', 'ai-history.jsonl');
			let read = async () => (await IOUtils.readUTF8(historyPath).catch(() => '')).trim().split('\n').filter(Boolean).map(JSON.parse);
			await until(async () => (await read()).length >= 2, 5000, 'two history lines');
			let history = await read();
			assert.deepEqual(history.map(h => h.decision), ['reject', 'accept']);

			// Accepting is an ordinary edit: undo takes it back
			assert.isTrue(host.undo());
			assert.notInclude(host.view.state.doc.toString(), 'Report exactly');
			assert.include(host.view.state.doc.toString(), 'Describe what you did');
			await host.saveNow();
		});

		it("should offer three versions for an instruction, applying none by itself", async function () {
			chatStub = sinon.stub(Ahafrog.AI.Provider, 'chat').callsFake(async ({ messages }) => {
				let p = passage(messages);
				return ['One', 'Two', 'Three'].map(w => p.replace('What the result means', w + ': what the result means')).join('\n=====\n');
			});
			let main = PathUtils.join(dir, 'main.tex');
			let before = await IOUtils.readUTF8(main);
			let host = inst.host();
			let doc = inst._iframe.contentDocument;
			host.select('What the result means, what it does not show, and what comes next');
			let p = await host.runAI('instruct', Cu.cloneInto({ instruction: 'more formal' }, inst._iframe.contentWindow));
			assert.equal(p.versions.length, 3);
			assert.include(chatStub.firstCall.args[0].messages[1].content, 'more formal');
			let versions = doc.querySelectorAll('#proposals .version');
			assert.equal(versions.length, 3);
			await host.saveNow();
			assert.equal(await IOUtils.readUTF8(main), before);
			versions[1].querySelector('button').click();
			doc.querySelector('#proposals .hunk.pending [data-act=accept]').click();
			await host.saveNow();
			assert.include(await IOUtils.readUTF8(main), 'Two: what the result means');
		});

		it("should mark a proposal stale when its text is edited meanwhile", async function () {
			chatStub = sinon.stub(Ahafrog.AI.Provider, 'chat').callsFake(async ({ messages }) => passage(messages).replace('Equations are', 'Equations get'));
			let host = inst.host();
			let doc = inst._iframe.contentDocument;
			host.select('Equations are');
			await host.runAI('shorten');
			let at = host.view.state.doc.toString().indexOf('Equations are');
			// Inside the proposed range, not at its edge
			host.view.dispatch(Cu.cloneInto({ changes: { from: at + 3, insert: 'X' } }, inst._iframe.contentWindow));
			let card = doc.querySelector('#proposals .proposal');
			assert.isTrue(card.classList.contains('stale'));
			assert.isTrue(card.querySelector('[data-act=accept]').disabled);
		});

		it("should flag a citation key the AI made up", async function () {
			chatStub = sinon.stub(Ahafrog.AI.Provider, 'chat').callsFake(async ({ messages }) => passage(messages)
				.replace('Describe what you did', 'As shown before \\cite{madeup2023,knuth1984texbook}, describe what you did'));
			let host = inst.host();
			let doc = inst._iframe.contentDocument;
			host.select('Describe what you did so that someone else could do it again.');
			await host.runAI('improve');
			assert.include(chatStub.firstCall.args[0].messages[0].content, 'Never add a citation');
			let banner = doc.querySelector('#proposals .proposal:not(.done) .hunk.pending .invented');
			assert.ok(banner, 'the hunk says it cites an unknown key');
			assert.include(banner.textContent, 'madeup2023');
			assert.notInclude(banner.textContent, 'knuth1984texbook', 'a key the paper has is fine');
			assert.deepEqual([...host.inventedCites('see \\cite{a}', 'see \\citep[p.~2]{a, b} and \\nocite{*}')], ['b']);
			doc.querySelector('#proposals .hunk.pending [data-act=reject]').click();
		});

		it("should clean model replies", function () {
			assert.equal(Ahafrog.LaTeX._cleanReply('```latex\nNew text.\n```', '\tOld text.\n'), '\tNew text.\n');
		});
	});

	describe("tab", function () {
		it("should open the template gallery from the project action", async function () {
			let gallery = await Ahafrog.Projects.runAction('latex', collection, win);
			await gallery.ready;
			let doc = gallery._iframe.contentDocument;
			await until(() => doc.querySelector('.tpl-card'));
			let { latex, word } = await Ahafrog.LaTeX.templates();
			assert.equal(doc.querySelectorAll('#latex-grid .tpl-card').length, latex.filter(t => t.available).length);
			assert.equal(doc.querySelectorAll('#word-grid .tpl-card').length, word.length);
			// Choosing a template turns the gallery into the paper
			doc.querySelector('#paper-name').value = 'From Gallery';
			doc.querySelector('#latex-grid .tpl-card[data-id=llncs]').click();
			doc.querySelector('#gallery-create').click();
			await until(() => gallery.dir && gallery._iframe.contentDocument.querySelector('#editor .cm-content'));
			assert.equal(PathUtils.filename(gallery.dir), 'From Gallery');
			assert.include(gallery._iframe.contentDocument.querySelector('.cm-content').textContent, 'llncs');
			if (tex) {
				// The first compile runs by itself and shows the PDF
				await until(() => gallery._iframe.contentDocument.querySelector('#pages canvas.page'), 120000);
			}
			win.Zotero_Tabs.close(gallery.tabID);
		});

		it("should start a conference paper from the style file the user picked", async function () {
			let downloads = await getTempDirectory();
			let sty = PathUtils.join(downloads, 'neurips_2029.sty');
			await IOUtils.writeUTF8(sty, '\\ProvidesPackage{neurips_2029}\n');
			let gallery = await Ahafrog.LaTeX.openGallery(collection, win);
			await gallery.ready;
			let doc = gallery._iframe.contentDocument;
			await until(() => doc.querySelector('.tpl-card'));
			// Nothing is picked yet, so neither way to create is offered
			assert.isTrue(doc.querySelector('#gallery-own-style').hidden);
			doc.querySelector('#paper-name').value = 'Picked Style';
			doc.querySelector('#latex-grid .tpl-card[data-id=neurips]').click();
			// A conference card offers both: download it, or use my own copy
			assert.isFalse(doc.querySelector('#gallery-own-style').hidden);
			assert.equal(doc.querySelector('#gallery-create').textContent,
				Zotero.ftl.formatValueSync('latex-gallery-create-fetch'));
			// The picker is the user's; stand in for their choice
			let picked = sinon.stub(gallery, '_pickStyles').resolves([sty]);
			try {
				doc.querySelector('#gallery-own-style').click();
				await until(() => gallery.dir && gallery._iframe.contentDocument.querySelector('#editor .cm-content'));
			}
			finally {
				picked.restore();
			}
			assert.isTrue(await IOUtils.exists(PathUtils.join(gallery.dir, 'neurips_2029.sty')));
			assert.include(gallery._iframe.contentDocument.querySelector('.cm-content').textContent,
				'neurips_2029');
			win.Zotero_Tabs.close(gallery.tabID);
		});

		it("should add a style file to a paper that is already open", async function () {
			let downloads = await getTempDirectory();
			let sty = PathUtils.join(downloads, 'aaai27.sty');
			await IOUtils.writeUTF8(sty, '\\ProvidesPackage{aaai27}\n');
			let dir = await Ahafrog.LaTeX.createProject(collection, 'article', 'Needs A Style');
			await Ahafrog.LaTeX.saveSettings(dir, { autoCompile: false });
			let inst = await Ahafrog.LaTeX.open({ dir, collection, window: win });
			await inst.ready;
			await until(() => inst.host()?.view);
			let picked = sinon.stub(inst, '_pickStyles').resolves([sty]);
			try {
				await inst.host().addStyleFile();
			}
			finally {
				picked.restore();
			}
			// Beside main.tex, which is where TeX looks before anywhere else
			assert.isTrue(await IOUtils.exists(PathUtils.join(dir, 'aaai27.sty')));
			// and the preamble now loads it -- in the editor's own document,
			// so it reached disk through the normal save
			assert.include(inst._iframe.contentDocument.querySelector('.cm-content').textContent,
				'\\usepackage{aaai27}');
			await until(async () =>
				(await IOUtils.readUTF8(PathUtils.join(dir, 'main.tex'))).includes('\\usepackage{aaai27}'));
			win.Zotero_Tabs.close(inst.tabID);
		});

		it("should draw only the pages in view and show the cursor's line in the PDF", async function () {
			if (!tex) {
				this.skip();
			}
			let dir = await Ahafrog.LaTeX.createProject(collection, 'elsarticle', 'Long Paper');
			let lines = ['\\documentclass{article}', '\\begin{document}'];
			for (let n = 1; n <= 40; n++) {
				lines.push(`This is page ${n}.`, '\\newpage');
			}
			lines.push('\\end{document}', '');
			await IOUtils.writeUTF8(PathUtils.join(dir, 'main.tex'), lines.join('\n'));
			await Ahafrog.LaTeX.saveSettings(dir, { autoCompile: false });
			let inst = await Ahafrog.LaTeX.open({ dir, collection, window: win });
			await inst.ready;
			await until(() => inst.host()?.view);
			assert.isTrue((await inst.compile()).ok);
			let doc = inst._iframe.contentDocument;
			await until(() => doc.querySelectorAll('#pages canvas.page').length == 40, 30000, 'the 40 pages');
			let drawn = () => [...doc.querySelectorAll('#pages canvas.page')].filter(c => c.hasAttribute('width'));
			assert.isAbove(drawn().length, 0);
			assert.isBelow(drawn().length, 10, 'pages out of view wait until they are scrolled to');

			let host = inst.host();
			let line = host.view.state.doc.line(lines.indexOf('This is page 35.') + 1);
			host.view.dispatch(Cu.cloneInto({ selection: { anchor: line.from } }, inst._iframe.contentWindow));
			doc.querySelector('#synctex-forward').click();
			await until(() => doc.querySelector('#pages .sync-mark'), 15000, 'the sync mark');
			let page35 = doc.querySelector('#pages canvas.page[data-page="35"]');
			await until(() => page35.hasAttribute('width'), 10000, 'page 35 drawn');
			let mark = doc.querySelector('#pages .sync-mark').getBoundingClientRect();
			let rect = page35.getBoundingClientRect();
			assert.isAtLeast(mark.top, rect.top - 10, 'the mark is on page 35');
			assert.isAtMost(mark.bottom, rect.bottom + 10);
			win.Zotero_Tabs.close(inst.tabID);
		});

		it("should regenerate refs.bib when the project gains an item", async function () {
			let dir = await Ahafrog.LaTeX.createProject(collection, 'elsarticle', 'Live Refs');
			let inst = await Ahafrog.LaTeX.open({ dir, collection, window: win });
			await inst.ready;
			let item = createUnsavedDataObject('item', { itemType: 'journalArticle', title: 'Incubation and insight' });
			item.addToCollection(collection.id);
			await item.saveTx();
			await until(async () => (await IOUtils.readUTF8(PathUtils.join(dir, 'refs.bib'))).includes('Incubation and insight'), 15000);
			await until(() => inst.host()?.state.bib.some(e => e.title.includes('Incubation')), 5000);
			win.Zotero_Tabs.close(inst.tabID);
			await item.eraseTx();
		});
	});

	// Snapshots for design review, written only with AF_SNAPSHOT_DIR set
	describe("snapshots", function () {
		var outDir;

		before(function () {
			outDir = Services.env.get('AF_SNAPSHOT_DIR');
			if (!outDir) {
				this.skip();
			}
		});

		after(function () {
			Zotero.Prefs.clear('browser.theme.toolbar-theme', true);
		});

		async function shoot(name) {
			await Zotero.Promise.delay(900);
			let canvas = win.document.createElementNS('http://www.w3.org/1999/xhtml', 'canvas');
			canvas.width = win.innerWidth;
			canvas.height = win.innerHeight;
			canvas.getContext('2d').drawWindow(win, 0, 0, canvas.width, canvas.height, 'rgb(255,255,255)', 0x04 | 0x02);
			let bytes = Uint8Array.from(atob(canvas.toDataURL('image/png').split(',')[1]), c => c.charCodeAt(0));
			await IOUtils.makeDirectory(outDir, { createAncestors: true, ignoreExisting: true });
			await IOUtils.write(PathUtils.join(outDir, `latex-${name}.png`), bytes);
		}

		for (let [scheme, value] of [['light', 1], ['dark', 0]]) {
			it(`captures the gallery, editor and review (${scheme})`, async function () {
				Zotero.Prefs.set('browser.theme.toolbar-theme', value, true);
				let gallery = await Ahafrog.LaTeX.openGallery(collection, win);
				await gallery.ready;
				await until(() => gallery._iframe.contentDocument.querySelector('.tpl-card img'));
				await Zotero.Promise.delay(1500);
				await shoot(`${scheme}-1-gallery`);
				win.Zotero_Tabs.close(gallery.tabID);

				let dir = await Ahafrog.LaTeX.createProject(collection, scheme == 'dark' ? 'ctexart' : 'ieee-conference', 'Snapshot ' + scheme);
				await Ahafrog.LaTeX.saveSettings(dir, { autoCompile: false });
				let inst = await Ahafrog.LaTeX.open({ dir, collection, window: win });
				await inst.ready;
				await until(() => inst.host()?.view);
				if (tex) {
					await inst.compile();
					await until(() => inst._iframe.contentDocument.querySelector('#pages canvas.page'), 60000);
				}
				await shoot(`${scheme}-2-editor`);

				let chat = sinon.stub(Ahafrog.AI.Provider, 'chat').callsFake(async ({ messages }) => {
					let p = messages[1].content.split('Passage:\n<<<\n')[1].replace(/\n>>>$/, '');
					return p.replace(/Start from what is known and what is missing/, 'Begin with what is established and identify the gap')
						.replace(/从已有研究出发，指出尚未解决的问题/, '先概述已有研究，再明确指出本文要回答的问题');
				});
				let host = inst.host();
				host.select(scheme == 'dark' ? '从已有研究出发，指出尚未解决的问题' : 'Start from what is known and what is missing');
				await host.runAI('improve');
				chat.restore();
				await shoot(`${scheme}-3-review`);

				// Issues: break the paper on purpose
				if (tex) {
					let text = host.view.state.doc.toString();
					let at = text.indexOf('\\section');
					host.view.dispatch(Cu.cloneInto({ changes: { from: at, insert: '\\badmacro\n' } }, inst._iframe.contentWindow));
					await host.saveNow();
					await inst.compile();
					await Zotero.Promise.delay(800);
					await shoot(`${scheme}-4-issues`);
				}
				win.Zotero_Tabs.close(inst.tabID);
			});
		}
	});
});
