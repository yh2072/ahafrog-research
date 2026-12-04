"use strict";

describe("Ahafrog.WebBrowser", function () {
	this.timeout(30000);
	var win, collection;
	var stubs = [];

	function stub(object, method) {
		let s = sinon.stub(object, method);
		stubs.push(s);
		return s;
	}

	before(async function () {
		win = await loadZoteroPane();
	});

	after(function () {
		win.close();
	});

	beforeEach(async function () {
		collection = await createDataObject('collection', { name: 'Browser Project' });
	});

	afterEach(async function () {
		for (let s of stubs) {
			s.restore();
		}
		stubs = [];
		for (let tab of [...win.Zotero_Tabs._tabs]) {
			if (tab.type === 'browser') {
				win.Zotero_Tabs.close(tab.id);
			}
		}
		Zotero.Prefs.clear('ahafrog.browser.libkey.libraryID');
		Zotero.Prefs.clear('ahafrog.browser.libkey.libraryName');
		Zotero.Prefs.clear('ahafrog.browser.autoSavePDF');
		await collection.eraseTx();
	});

	describe("#extractDOI()", function () {
		it("should find a DOI in a publisher URL and drop the path after it", function () {
			assert.equal(
				Ahafrog.WebBrowser.extractDOI('https://onlinelibrary.wiley.com/doi/full/10.1002/anie.202301234'),
				'10.1002/anie.202301234');
			assert.equal(
				Ahafrog.WebBrowser.extractDOI('https://www.pnas.org/doi/10.1073/pnas.2215300120/pdf?download=true'),
				'10.1073/pnas.2215300120');
		});

		it("should decode an encoded DOI and lowercase it", function () {
			assert.equal(Ahafrog.WebBrowser.extractDOI('https://doi.org/10.1038%2FS41586-020-2649-2'),
				'10.1038/s41586-020-2649-2');
		});

		it("should not take closing punctuation", function () {
			assert.equal(Ahafrog.WebBrowser.extractDOI('(see doi:10.1126/science.abc1234).'),
				'10.1126/science.abc1234');
		});

		it("should return null without a DOI", function () {
			assert.isNull(Ahafrog.WebBrowser.extractDOI('https://example.org/article/123'));
			assert.isNull(Ahafrog.WebBrowser.extractDOI(''));
		});
	});

	describe("#urlFor()", function () {
		it("should keep URLs, add https to hosts, route DOIs and search the rest", function () {
			assert.equal(Ahafrog.WebBrowser.urlFor('https://example.org/a'), 'https://example.org/a');
			assert.equal(Ahafrog.WebBrowser.urlFor('nature.com/articles/x'), 'https://nature.com/articles/x');
			assert.equal(Ahafrog.WebBrowser.urlFor('10.1038/nature12373'), 'https://doi.org/10.1038/nature12373');
			assert.equal(Ahafrog.WebBrowser.urlFor('doi: 10.1038/nature12373'), 'https://doi.org/10.1038/nature12373');
			assert.equal(Ahafrog.WebBrowser.urlFor('sleep spindles memory'),
				'https://scholar.google.com/scholar?q=sleep%20spindles%20memory');
			assert.isNull(Ahafrog.WebBrowser.urlFor('  '));
		});

		it("should not load the app's own about: pages", function () {
			assert.equal(Ahafrog.WebBrowser.urlFor('about:blank'), 'about:blank');
			assert.match(Ahafrog.WebBrowser.urlFor('about:config'), /^https:\/\/scholar\.google\.com\/scholar\?q=/);
		});
	});

	describe("#isPDFResponse()", function () {
		it("should accept application/pdf and forced downloads named .pdf", function () {
			assert.isTrue(Ahafrog.WebBrowser.isPDFResponse({ contentType: 'application/pdf; charset=binary' }));
			assert.isTrue(Ahafrog.WebBrowser.isPDFResponse({
				contentType: 'application/octet-stream',
				contentDisposition: 'attachment; filename="paper.pdf"'
			}));
			assert.isTrue(Ahafrog.WebBrowser.isPDFResponse({
				contentType: 'application/octet-stream',
				url: 'https://cdn.example.org/files/paper.pdf?token=abc'
			}));
		});

		it("should refuse HTML, even at a .pdf address", function () {
			assert.isFalse(Ahafrog.WebBrowser.isPDFResponse({ contentType: 'text/html', url: 'https://x.org/a.pdf' }));
			assert.isFalse(Ahafrog.WebBrowser.isPDFResponse({ contentType: 'application/octet-stream', url: 'https://x.org/a.zip' }));
		});
	});

	describe("LibKey", function () {
		var LibKey;

		before(function () {
			LibKey = Ahafrog.WebBrowser.LibKey;
		});

		it("should read the library number from a libkey.io address", function () {
			assert.equal(LibKey.libraryIDFromURL('https://libkey.io/libraries/1234/10.1/x'), '1234');
			assert.equal(LibKey.libraryIDFromURL('https://libkey.io/libraries/77'), '77');
			assert.isNull(LibKey.libraryIDFromURL('https://libkey.io/'));
			assert.isNull(LibKey.libraryIDFromURL('https://evil.example/libkey.io/libraries/1'));
		});

		it("should use the public link without a token", async function () {
			LibKey.setLibraryID('1234');
			stub(LibKey, 'getToken').resolves('');
			let request = stub(Zotero.HTTP, 'request').rejects(new Error('no network in tests'));
			let target = await LibKey.resolve('10.1038/nature12373');
			assert.deepEqual(target, { url: 'https://libkey.io/libraries/1234/10.1038/nature12373' });
			assert.isFalse(request.called);
		});

		it("should ask the API with the token and take the PDF link", async function () {
			LibKey.setLibraryID('1234');
			stub(LibKey, 'getToken').resolves('secret');
			let request = stub(Zotero.HTTP, 'request').resolves({
				response: { data: { fullTextFile: 'https://libkey.io/libraries/1234/articles/1/full-text-file', contentLocation: 'https://pub.example/a' } }
			});
			let target = await LibKey.resolve('10.1038/nature12373');
			assert.deepEqual(target, { pdfURL: 'https://libkey.io/libraries/1234/articles/1/full-text-file' });
			let [method, url, options] = request.firstCall.args;
			assert.equal(method, 'GET');
			assert.equal(url, 'https://public-api.thirdiron.com/public/v1/libraries/1234/articles/doi/'
				+ '10.1038%2Fnature12373?include=journal');
			assert.equal(options.headers.Authorization, 'Bearer secret');
		});

		it("should fall back to the public link when the API has nothing", async function () {
			LibKey.setLibraryID('1234');
			stub(LibKey, 'getToken').resolves('secret');
			let notFound = new Error('404');
			notFound.status = 404;
			stub(Zotero.HTTP, 'request').rejects(notFound);
			let target = await LibKey.resolve('10.5555/missing');
			assert.deepEqual(target, { url: 'https://libkey.io/libraries/1234/10.5555/missing' });
		});

		it("should keep a DOI's # and ? inside the public link's path", function () {
			assert.equal(LibKey.linkFor('1234', '10.1000/a#b?c'), 'https://libkey.io/libraries/1234/10.1000/a%23b%3Fc');
		});

		it("should resolve nothing without a library", async function () {
			assert.isNull(await LibKey.resolve('10.1038/nature12373'));
		});

		it("should reject a library number that is not a number", function () {
			assert.throws(() => LibKey.setLibraryID('abc'));
		});

		// From Third Iron's directory, as _entry() keeps it
		var DIRECTORY = [
			{ id: '177', name: 'Example University (EXU)', aliases: [], hosts: ['library.school.edu', 'search.library.school.edu'] },
			{ id: '3820', name: 'EXU Health Sciences Library', aliases: [], hosts: ['hsl.med.school.edu', 'search.hsl.med.school.edu'] },
			{ id: '204', name: 'SAGE Corporate Library', aliases: [], hosts: ['sagepub.com'] },
			{ id: '773', name: 'Tsinghua University', aliases: ['清华大学'], hosts: ['lib.tsinghua.edu.cn'] },
			{ id: '901', name: 'ETH Zurich', aliases: [], hosts: ['library.ethz.ch'] },
		];

		it("should read the directory and keep each library's hosts", async function () {
			let request = stub(Zotero.HTTP, 'request').resolves({ response: { data: [
				{ id: 177, attributes: {
					name: 'Example University (EXU)', aliases: [],
					infoURL: 'https://library.school.edu/', webInfoURL: 'http://www.library.school.edu/',
					linkResolverUrlBase: 'https://search.library.school.edu/openurl/01EXU_INST/01EXU_INST:EXU',
					libkeyFallbackUrl: '',
				} },
				{ id: 5, attributes: {} },
			] } });
			let file = PathUtils.join(Zotero.DataDirectory.dir, 'ahafrog-libkey-libraries.json');
			await IOUtils.remove(file, { ignoreAbsent: true });
			let libraries = await LibKey.directory();
			assert.match(request.firstCall.args[1], /api\.thirdiron\.com\/v2\/libraries\?fields/);
			assert.deepEqual(libraries, [{
				id: '177', name: 'Example University (EXU)', aliases: [],
				hosts: ['library.school.edu', 'search.library.school.edu'],
			}]);
		});

		it("should know a school by its sign-in, proxy and library hosts", function () {
			let name = host => LibKey.libraryForHost(host, DIRECTORY)?.name || null;
			assert.equal(name('shibboleth.school.edu'), 'Example University (EXU)');
			assert.equal(name('ezproxy.library.school.edu'), 'Example University (EXU)');
			assert.equal(name('dl-acm-org.proxy.library.school.edu'), 'Example University (EXU)');
			// The medical school's own hosts are the medical library's
			assert.equal(name('login.med.school.edu'), 'EXU Health Sciences Library');
			assert.equal(name('idp.tsinghua.edu.cn'), 'Tsinghua University');
			assert.isNull(name('dl.acm.org'));
			assert.isNull(name('libkey.io'));
		});

		it("should only look at hosts that are a school's own", function () {
			assert.isTrue(LibKey.isInstitutionHost('shibboleth.school.edu'));
			assert.isTrue(LibKey.isInstitutionHost('idp.ox.ac.uk'));
			assert.isTrue(LibKey.isInstitutionHost('library.ethz.ch'));
			assert.isTrue(LibKey.isInstitutionHost('login.ethz.ch'));
			// A publisher's journal site, though the publisher has a library
			assert.isFalse(LibKey.isInstitutionHost('journals.sagepub.com'));
			assert.isFalse(LibKey.isInstitutionHost('onlinelibrary.wiley.com'));
			assert.isFalse(LibKey.isInstitutionHost('www.ethz.ch'));
		});

		it("should tell a school's sign-in, proxy and library hosts from its other pages", function () {
			assert.isTrue(LibKey.isSignInHost('shibboleth.school.edu'));
			assert.isTrue(LibKey.isSignInHost('dl-acm-org.proxy.library.school.edu'));
			assert.isTrue(LibKey.isSignInHost('idp.tsinghua.edu.cn'));
			// A lab's page, where a Scholar search leads anyone
			assert.isFalse(LibKey.isSignInHost('people.csail.mit.edu'));
			assert.isFalse(LibKey.isSignInHost('www.school.edu'));
			// A publisher's own sign-in
			assert.isFalse(LibKey.isSignInHost('login.sagepub.com'));
		});

		it("should not take a school from a page of its that anyone may visit", async function () {
			stub(LibKey, 'directory').resolves(DIRECTORY);
			assert.isNull(await LibKey.noticeHost('www.school.edu', { _showStatus() {} }));
			assert.isNull(await LibKey.noticeHost('login.sagepub.com', { _showStatus() {} }));
			assert.isNull(LibKey.getLibraryID());
		});

		it("should take the school when the tab passes through its sign-in", async function () {
			stub(LibKey, 'directory').resolves(DIRECTORY);
			let instance = { _showStatus: sinon.spy(), _window: win };
			assert.isNull(await LibKey.noticeHost('journals.sagepub.com', instance));
			assert.isNull(LibKey.getLibraryID());
			let library = await LibKey.noticeHost('shibboleth.school.edu', instance);
			assert.equal(library.id, '177');
			assert.equal(LibKey.getLibraryID(), '177');
			assert.equal(LibKey.getLibraryName(), 'Example University (EXU)');
			assert.equal(instance._showStatus.firstCall.args[0], 'web-browser-status-institution-found');
			// Set once; another school's page later does not change it
			assert.isNull(await LibKey.noticeHost('idp.tsinghua.edu.cn', instance));
			assert.equal(LibKey.getLibraryID(), '177');
		});

		it("should search the directory by name and alias", function () {
			assert.equal(LibKey.search('example univ', DIRECTORY)[0].id, '177');
			assert.equal(LibKey.search('清华', DIRECTORY)[0].id, '773');
			// Names starting with the text first
			assert.deepEqual(LibKey.search('exu', DIRECTORY).map(l => l.id), ['3820', '177']);
			assert.lengthOf(LibKey.search('n', DIRECTORY), 0);
		});

		it("should read what was put in the school field", function () {
			assert.equal(LibKey.parseChoice('Example University (EXU) (#177)', DIRECTORY).id, '177');
			assert.equal(LibKey.parseChoice('773', DIRECTORY).name, 'Tsinghua University');
			assert.equal(LibKey.parseChoice('https://libkey.io/libraries/31', DIRECTORY).id, '31');
			assert.equal(LibKey.parseChoice('tsinghua', DIRECTORY).id, '773');
			// Two EXU libraries: not a choice
			assert.isNull(LibKey.parseChoice('exu', DIRECTORY));
		});

		it("should offer the directory as the user types, and take the pick", async function () {
			stub(LibKey, 'directory').resolves(DIRECTORY);
			stub(LibKey, 'setToken').resolves();
			let show = stub(Ahafrog.AF.Dialog, 'show').callsFake(async (w, { fields }) => {
				let choices = await fields[0].suggest('example univ');
				return { libraryID: choices[0].value, token: '' };
			});
			assert.isTrue(await LibKey.configure(win));
			assert.equal(show.firstCall.args[1].fields[0].value, '');
			assert.equal(LibKey.getLibraryID(), '177');
			assert.equal(LibKey.getLibraryName(), 'Example University (EXU)');
		});

		it("should prefill the school of a site the tab has visited", async function () {
			stub(LibKey, 'directory').resolves(DIRECTORY);
			stub(LibKey, 'setToken').resolves();
			stub(Ahafrog.WebBrowser.Session, 'sites').returns(['acm.org', 'school.edu']);
			let show = stub(Ahafrog.AF.Dialog, 'show').resolves(null);
			await LibKey.configure(win);
			assert.equal(show.firstCall.args[1].fields[0].value, 'Example University (EXU) (#177)');
		});

		it("should take a libkey.io library page as the library while none is set", function () {
			assert.isNull(LibKey.noticeLibraryPage('https://libkey.io/search?q=nyu'));
			assert.equal(LibKey.noticeLibraryPage('https://libkey.io/libraries/2345/'), '2345');
			assert.equal(LibKey.getLibraryID(), '2345');
			assert.isNull(LibKey.noticeLibraryPage('https://libkey.io/libraries/999/'));
		});

		it("should accept a pasted libkey.io address in the dialog", async function () {
			stub(LibKey, 'directory').resolves(DIRECTORY);
			stub(Ahafrog.AF.Dialog, 'show').resolves({ libraryID: 'https://libkey.io/libraries/31', token: '' });
			stub(LibKey, 'setToken').resolves();
			assert.isTrue(await LibKey.configure(win));
			assert.equal(LibKey.getLibraryID(), '31');
		});
	});

	describe("Save#savePDF()", function () {
		var record;

		beforeEach(function () {
			record = stub(Ahafrog.AI.Ledger, 'record').resolves('event');
		});

		function browserEvents() {
			return record.args.map(args => args[0]).filter(e => e.data?.via === 'browser');
		}

		function fakeImport() {
			return stub(Zotero.Attachments, 'importFromURL').callsFake(async (options) => {
				let attachment = await Zotero.Attachments.importFromFile({
					file: PathUtils.join(getTestDataDirectory().path, 'test.pdf'),
					parentItemID: options.parentItemID,
					collections: options.collections,
				});
				attachment.setField('url', options.url);
				await attachment.saveTx();
				return attachment;
			});
		}

		it("should make the item from the DOI, attach the PDF, and record the institution", async function () {
			let paper = await createDataObject('item', { title: 'Paywalled paper' });
			paper.setField('DOI', '10.1038/nature12373');
			await paper.saveTx();
			let save = stub(Ahafrog.AI.SaveFromSearch, 'save').resolves(paper);
			let importFromURL = fakeImport();

			let result = await Ahafrog.WebBrowser.Save.savePDF({
				url: 'https://www-nature-com.proxy.library.example.edu/articles/nature12373.pdf',
				pageURL: 'https://www-nature-com.proxy.library.example.edu/articles/nature12373',
				doi: '10.1038/nature12373',
				viaInstitution: true,
				institution: { libkeyLibraryID: '1234' },
				collection,
			});

			assert.equal(save.firstCall.args[0].doi, '10.1038/nature12373');
			assert.equal(save.firstCall.args[1].collectionID, collection.id);
			assert.equal(importFromURL.firstCall.args[0].parentItemID, paper.id);
			assert.isUndefined(importFromURL.firstCall.args[0].collections);
			assert.equal(importFromURL.firstCall.args[0].contentType, 'application/pdf');
			assert.equal(result.item, paper);
			assert.equal(result.attachment.parentID, paper.id);
			assert.isTrue(paper.inCollection(collection.id));
			assert.isFalse(result.existed);

			let [event] = browserEvents();
			assert.ok(event, 'a browser import was recorded');
			assert.equal(event.action, 'import');
			assert.equal(event.actor.kind, 'human');
			assert.sameMembers(event.outputs, [`item:${paper.key}`, `item:${result.attachment.key}`]);
			assert.deepEqual(event.inputs, ['record:DOI/10.1038/nature12373']);
			assert.equal(event.data.url, 'https://www-nature-com.proxy.library.example.edu/articles/nature12373.pdf');
			assert.equal(event.data.pageURL, 'https://www-nature-com.proxy.library.example.edu/articles/nature12373');
			assert.isTrue(event.data.viaInstitution);
			assert.deepEqual(event.data.institution, { libkeyLibraryID: '1234' });
		});

		it("should not download a second PDF for a paper that has one", async function () {
			let paper = await createDataObject('item', { title: 'Already here' });
			await Zotero.Attachments.importFromFile({
				file: PathUtils.join(getTestDataDirectory().path, 'test.pdf'),
				parentItemID: paper.id,
			});
			stub(Ahafrog.AI.SaveFromSearch, 'save').resolves(paper);
			let importFromURL = fakeImport();
			let result = await Ahafrog.WebBrowser.Save.savePDF({
				url: 'https://pub.example/a.pdf', doi: '10.5555/here', collection
			});
			assert.isTrue(result.existed);
			assert.isFalse(importFromURL.called);
			assert.lengthOf(browserEvents(), 0);
		});

		it("should save the PDF when the paper's one has no file here", async function () {
			let paper = await createDataObject('item', { title: 'File never synced' });
			let ghost = await Zotero.Attachments.importFromFile({
				file: PathUtils.join(getTestDataDirectory().path, 'test.pdf'),
				parentItemID: paper.id,
			});
			await IOUtils.remove(ghost.getFilePath());
			stub(Ahafrog.AI.SaveFromSearch, 'save').resolves(paper);
			let importFromURL = fakeImport();
			let result = await Ahafrog.WebBrowser.Save.savePDF({
				url: 'https://pub.example/b.pdf', doi: '10.5555/ghost', collection
			});
			assert.isFalse(result.existed);
			assert.isTrue(importFromURL.calledOnce);
		});

		it("should save two PDFs of one paper one after the other, making the paper once", async function () {
			let paper = await createDataObject('item', { title: 'Opened twice' });
			let running = 0;
			let overlapped = false;
			stub(Ahafrog.AI.SaveFromSearch, 'save').callsFake(async () => {
				running++;
				overlapped = overlapped || running > 1;
				await Zotero.Promise.delay(20);
				running--;
				return paper;
			});
			let importFromURL = fakeImport();
			let [a, b] = await Promise.all([
				Ahafrog.WebBrowser.Save.savePDF({ url: 'https://pub.example/view.pdf', doi: '10.5555/twice', collection }),
				Ahafrog.WebBrowser.Save.savePDF({ url: 'https://pub.example/download.pdf', doi: '10.5555/twice', collection }),
			]);
			assert.isFalse(overlapped);
			assert.isTrue(importFromURL.calledOnce);
			assert.isFalse(a.existed);
			assert.isTrue(b.existed);
		});

		it("should save a PDF without a DOI into the project and retrieve its metadata", async function () {
			let save = stub(Ahafrog.AI.SaveFromSearch, 'save');
			let importFromURL = fakeImport();
			let recognize = stub(Zotero.RecognizeDocument, 'recognizeItems').resolves();
			let result = await Ahafrog.WebBrowser.Save.savePDF({
				url: 'https://repository.example/bitstream/thesis.pdf', collection
			});
			assert.isFalse(save.called);
			assert.deepEqual(importFromURL.firstCall.args[0].collections, [collection.id]);
			assert.isTrue(recognize.calledOnce);
			assert.isTrue(result.attachment.inCollection(collection.id));
			let [event] = browserEvents();
			assert.isFalse(event.data.viaInstitution);
			assert.isNull(event.data.institution);
			assert.deepEqual(event.inputs, []);
		});

		it("should save the PDF the tab received, without downloading it again", async function () {
			let paper = await createDataObject('item', { title: 'Behind a bot check' });
			stub(Ahafrog.AI.SaveFromSearch, 'save').resolves(paper);
			let importFromURL = stub(Zotero.Attachments, 'importFromURL');
			let file = PathUtils.join(Zotero.getTempDirectory().path, 'captured-test.pdf');
			await IOUtils.copy(PathUtils.join(getTestDataDirectory().path, 'test.pdf'), file);

			let result = await Ahafrog.WebBrowser.Save.savePDF({
				url: 'https://dl.acm.org/doi/pdf/10.1145/3828836.3828846',
				file,
				doi: '10.1145/3828836.3828846',
				collection,
			});
			assert.isFalse(importFromURL.called);
			assert.equal(result.attachment.parentID, paper.id);
			assert.isTrue(result.attachment.isPDFAttachment());
			assert.equal(result.attachment.getField('url'), 'https://dl.acm.org/doi/pdf/10.1145/3828836.3828846');
			assert.isTrue(await IOUtils.exists(result.attachment.getFilePath()));
			// The temp file is gone
			assert.isFalse(await IOUtils.exists(file));
			assert.lengthOf(browserEvents(), 1);
		});

		it("should refuse a received page that is not a PDF", async function () {
			stub(Ahafrog.AI.SaveFromSearch, 'save');
			let file = PathUtils.join(Zotero.getTempDirectory().path, 'captured-test.pdf');
			await IOUtils.writeUTF8(file, '<html>Just a moment...</html>');
			let error;
			try {
				await Ahafrog.WebBrowser.Save.savePDF({ url: 'https://dl.acm.org/doi/pdf/1', file, collection });
			}
			catch (e) {
				error = e;
			}
			assert.match(String(error), /other than a PDF/);
			assert.isFalse(await IOUtils.exists(file));
		});

		it("should refuse what is not a web address", async function () {
			let error;
			try {
				await Ahafrog.WebBrowser.Save.savePDF({ url: 'file:///etc/passwd', collection });
			}
			catch (e) {
				error = e;
			}
			assert.ok(error);
		});
	});

	describe("links to papers", function () {
		afterEach(function () {
			Zotero.Prefs.clear('ahafrog.browser.openScholarlyLinks');
		});

		it("should tell a link to a paper from the rest", function () {
			let scholarly = url => Ahafrog.WebBrowser.isScholarlyURL(url);
			assert.isTrue(scholarly('https://doi.org/10.1145/3828836.3828846'));
			assert.isTrue(scholarly('https://dl.acm.org/doi/abs/10.1145/3828836.3828846'));
			assert.isTrue(scholarly('https://arxiv.org/abs/2401.00001'));
			assert.isTrue(scholarly('https://www.nature.com/articles/s41586-020-2649-2'));
			assert.isTrue(scholarly('https://pubmed.ncbi.nlm.nih.gov/12345678/'));
			// A DOI on any site
			assert.isTrue(scholarly('https://repository.example.edu/handle?doi=10.5555/abc.1'));
			assert.isFalse(scholarly('https://www.zotero.org/support/kb/test_builds'));
			assert.isFalse(scholarly('https://github.com/zotero/zotero'));
			// Not a lookalike host
			assert.isFalse(scholarly('https://notnature.com/articles/1'));
			assert.isFalse(scholarly('mailto:someone@example.org'));
		});

		it("should open a paper's link from Zotero.launchURL in the browser tab", function () {
			let open = stub(Ahafrog.WebBrowser, 'open').resolves(null);
			Zotero.launchURL('https://doi.org/10.1145/3828836.3828846');
			assert.isTrue(open.calledOnce);
			assert.equal(open.firstCall.args[0].url, 'https://doi.org/10.1145/3828836.3828846');
			assert.equal(open.firstCall.args[0].window, win);
		});

		it("should leave other links, and every link when turned off, to the system browser", function () {
			let open = stub(Ahafrog.WebBrowser, 'open').resolves(null);
			assert.isFalse(Ahafrog.WebBrowser.openFromLaunch('https://www.zotero.org/support/'));
			Zotero.Prefs.set('ahafrog.browser.openScholarlyLinks', false);
			assert.isFalse(Ahafrog.WebBrowser.openFromLaunch('https://doi.org/10.1/x'));
			assert.isFalse(open.called);
		});
	});

	describe("ReaderFind", function () {
		var ReaderFind;

		before(function () {
			ReaderFind = Ahafrog.WebBrowser.ReaderFind;
		});

		function popup(text) {
			let doc = win.document;
			let appended = [];
			ReaderFind._onRenderPopup({
				doc,
				append: node => appended.push(node),
				params: { annotation: { text } },
				reader: { itemID: null },
			});
			return appended[0]?.querySelector('button') || null;
		}

		it("should find the DOI in a reference, across a line break", function () {
			assert.equal(
				ReaderFind.doiIn('Smith, J. (2024). Sleep and memory. Nature, 1, 2. https://doi.org/ 10.1038/s41586-024-0001-2'),
				'10.1038/s41586-024-0001-2');
			assert.equal(ReaderFind.doiIn('In Proc. CHI. doi:10.1145/ 3828836.3828846.'), '10.1145/3828836.3828846');
			assert.isNull(ReaderFind.doiIn('sleep spindles support memory consolidation'));
		});

		it("should search with several references rather than open one of them", function () {
			let two = 'Smith (2020). doi:10.1038/nature12373. Lee (2021). https://doi.org/10.1126/science.abc1234';
			assert.isNull(Ahafrog.WebBrowser.ReaderFind.doiIn(two));
			// The same DOI twice is still one paper
			assert.equal(Ahafrog.WebBrowser.ReaderFind.doiIn('10.1038/nature12373 https://doi.org/10.1038/nature12373'),
				'10.1038/nature12373');
		});

		it("should add 找文献 to the selection popup, and 打开论文 for a reference with a DOI", function () {
			let find = popup('sleep spindles support memory consolidation');
			assert.ok(find);
			assert.include(find.className, 'af-find-papers-action');
			assert.equal(find.textContent, Zotero.ftl.formatValueSync('reader-af-find-papers'));
			let open = popup('Smith (2024). https://doi.org/10.1038/nature12373');
			assert.equal(open.textContent, Zotero.ftl.formatValueSync('reader-af-open-paper'));
			assert.isNull(popup('ab'));
		});

		it("should search for papers with the selection, in the paper's project", async function () {
			let paper = await createDataObject('item', { collections: [collection.id] });
			stub(Ahafrog.Projects, 'projectFor').callsFake(c => (c?.id == collection.id ? collection : null));
			let dialog = stub(Ahafrog.PaperSearch.Dialog, 'open').resolves(null);
			let text = 'sleep spindles\nsupport the consolidation of declarative memory';
			await ReaderFind.find({ text, reader: { itemID: paper.id } });
			assert.equal(dialog.firstCall.args[0], win);
			assert.equal(dialog.firstCall.args[1].collection, collection);
			assert.equal(dialog.firstCall.args[1].need, 'sleep spindles support the consolidation of declarative memory');
		});

		it("should open the paper a reference's DOI names in the browser tab", async function () {
			let open = stub(Ahafrog.WebBrowser, 'open').resolves(null);
			let dialog = stub(Ahafrog.PaperSearch.Dialog, 'open');
			stub(Ahafrog.Projects, 'contextFor').returns(collection);
			await ReaderFind.find({ text: 'Smith (2024). Sleep. https://doi.org/10.1038/nature12373.' });
			assert.isFalse(dialog.called);
			assert.equal(open.firstCall.args[0].url, 'https://doi.org/10.1038/nature12373');
			assert.equal(open.firstCall.args[0].collection, collection);
		});

		it("should ask for a project when the paper is in none", async function () {
			stub(Ahafrog.Projects, 'contextFor').returns(null);
			let show = stub(Ahafrog.AF.Dialog, 'show').resolves({});
			let dialog = stub(Ahafrog.PaperSearch.Dialog, 'open');
			assert.isNull(await ReaderFind.find({ text: 'sleep spindles and memory' }));
			assert.isTrue(show.calledOnce);
			assert.isFalse(dialog.called);
		});
	});

	describe("Ledger.Hooks#recordBrowserImport()", function () {
		it("should never throw, even when the ledger does", async function () {
			stub(Ahafrog.AI.Ledger, 'record').rejects(new Error('disk full'));
			let item = await createDataObject('item');
			await Ahafrog.AI.Ledger.Hooks.recordBrowserImport({ item, url: 'https://x.org/a.pdf' });
		});
	});

	describe("the tab", function () {
		it("should open a browser tab with its bar, and focus it when opened again", async function () {
			let instance = await Ahafrog.WebBrowser.open({ url: 'about:blank', collection, window: win });
			assert.equal(win.Zotero_Tabs.selectedType, 'browser');
			assert.equal(instance._browser.getAttribute('remote'), 'true');
			assert.equal(instance._browser.getAttribute('messagemanagergroup'), 'ahafrogBrowser');
			// The default jar, so the downloader carries the tab's sign-in
			assert.isFalse(instance._browser.hasAttribute('usercontextid'));
			assert.ok(instance._urlbar);
			assert.isTrue(instance._libkeyBtn.hidden);

			let again = await Ahafrog.WebBrowser.open({ window: win });
			assert.equal(again, instance);
			assert.lengthOf(win.Zotero_Tabs._tabs.filter(t => t.type === 'browser'), 1);
		});

		it("should show the institution button for a page with a DOI", async function () {
			let instance = await Ahafrog.WebBrowser.open({ url: 'about:blank', collection, window: win });
			instance.page.url = 'https://journal.example/article/1';
			Ahafrog.WebBrowser.onPageMessage(instance._browser, 'pageInfo', {
				url: 'https://journal.example/article/1',
				doi: '10.5555/Example.1',
				pdfURL: 'https://journal.example/article/1.pdf',
				title: 'An article',
			});
			assert.equal(instance.page.doi, '10.5555/example.1');
			assert.isFalse(instance._libkeyBtn.hidden);
			assert.isFalse(instance._saveBtn.hidden);

			// A late report from the page before is ignored
			Ahafrog.WebBrowser.onPageMessage(instance._browser, 'pageInfo', {
				url: 'https://journal.example/other', doi: '10.5555/other'
			});
			assert.equal(instance.page.doi, '10.5555/example.1');
		});

		it("should go through LibKey and mark the PDF that arrives as reached through the institution", async function () {
			let instance = await Ahafrog.WebBrowser.open({ url: 'about:blank', collection, window: win });
			instance.page = { url: 'https://journal.example/article/1', doi: '10.5555/example.1', pdfURL: null, title: 'An article' };
			Ahafrog.WebBrowser.LibKey.setLibraryID('1234');
			stub(Ahafrog.WebBrowser.LibKey, 'resolve').resolves({ url: 'https://libkey.io/libraries/1234/10.5555/example.1' });
			let load = stub(instance, 'load');
			let save = stub(Ahafrog.WebBrowser.Save, 'savePDF').resolves({ item: null, attachment: null });

			await instance.getViaInstitution();
			assert.equal(load.firstCall.args[0], 'https://libkey.io/libraries/1234/10.5555/example.1');

			// The proxy lands on the publisher's PDF some redirects later
			instance.page = { url: 'https://journal-example.proxy.edu/x', doi: null, pdfURL: null, title: '' };
			await instance.savePDF('https://journal-example.proxy.edu/x.pdf');
			let request = save.firstCall.args[0];
			assert.isTrue(request.viaInstitution);
			assert.equal(request.doi, '10.5555/example.1');
			assert.equal(request.pageURL, 'https://journal.example/article/1');
			assert.deepEqual(request.institution, { libkeyLibraryID: '1234' });
			assert.equal(request.collection, collection);
		});

		it("should file a PDF under the page's paper only when it is the page's own", async function () {
			let instance = await Ahafrog.WebBrowser.open({ url: 'about:blank', collection, window: win });
			instance.page = {
				url: 'https://journal.example/article/1',
				doi: '10.5555/example.1',
				pdfURL: 'https://cdn.journal-files.example/1.pdf',
				title: 'An article',
			};
			let save = stub(Ahafrog.WebBrowser.Save, 'savePDF').resolves({ item: null, attachment: null });
			// The one the page declares, and one on the same site
			await instance.savePDF('https://cdn.journal-files.example/1.pdf');
			await instance.savePDF('https://journal.example/article/1/pdf');
			// A reference's PDF elsewhere: its own metadata, from the file
			await instance.savePDF('https://arxiv.org/pdf/2101.00001');
			// A PDF whose address names its own DOI
			await instance.savePDF('https://other.example/doi/pdf/10.7777/other.2');
			assert.deepEqual(save.args.map(a => a[0].doi),
				['10.5555/example.1', '10.5555/example.1', null, '10.7777/other.2']);
		});

		it("should take a browser's keys: the address field, back, reload", async function () {
			let instance = await Ahafrog.WebBrowser.open({ url: 'about:blank', collection, window: win });
			let accel = Zotero.isMac ? { metaKey: true } : { ctrlKey: true };
			let key = (target, init) => {
				let event = new win.KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
				target.dispatchEvent(event);
				return event.defaultPrevented;
			};
			let reload = stub(instance._browser, 'reload');
			assert.isTrue(key(instance._browser, { key: 'l', ...accel }));
			assert.equal(win.document.activeElement, instance._urlbar);
			assert.isTrue(key(instance._browser, { key: 'r', ...accel }));
			assert.isTrue(reload.calledOnce);
			// Alt+arrow in the address field moves by word, as it should
			assert.isFalse(key(instance._urlbar, { key: 'ArrowLeft', altKey: true }));
			// Keys that are not a browser's are left alone
			assert.isFalse(key(instance._browser, { key: 'k', ...accel }));
		});

		it("should not go on Enter that picks an input method's candidate", async function () {
			let instance = await Ahafrog.WebBrowser.open({ url: 'about:blank', collection, window: win });
			let load = stub(instance, 'load');
			instance._urlbar.value = 'shuimian';
			instance._urlbar.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true }));
			assert.isFalse(load.called);
			instance._urlbar.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
			assert.isTrue(load.calledOnce);
		});

		it("should take a PDF document load in the tab and leave everything else", async function () {
			let instance = await Ahafrog.WebBrowser.open({ url: 'about:blank', collection, window: win });
			let savePDF = stub(instance, 'savePDF').resolves();
			let capture = stub(Ahafrog.WebBrowser, '_capture').resolves('/tmp/captured.pdf');
			let fakeChannel = (overrides = {}) => ({
				loadInfo: {
					externalContentPolicyType: Ci.nsIContentPolicy.TYPE_DOCUMENT,
					browsingContext: { top: { embedderElement: instance._browser } },
				},
				responseStatus: 200,
				contentType: 'application/pdf',
				URI: Services.io.newURI('https://journal.example/paper.pdf'),
				getResponseHeader() {
					throw new Error('no such header');
				},
				cancel(status) {
					this.cancelled = status;
				},
				...overrides,
			});

			let channel = fakeChannel();
			assert.isTrue(Ahafrog.WebBrowser._onResponse(channel));
			// Taken off the response, not cancelled and fetched again
			assert.isUndefined(channel.cancelled);
			assert.equal(capture.firstCall.args[0], channel);
			assert.equal(savePDF.firstCall.args[0], 'https://journal.example/paper.pdf');
			assert.equal(await savePDF.firstCall.args[1].file, '/tmp/captured.pdf');

			// A page script fetching a PDF for its own viewer
			let xhr = fakeChannel({ loadInfo: {
				externalContentPolicyType: Ci.nsIContentPolicy.TYPE_XMLHTTPREQUEST,
				browsingContext: { top: { embedderElement: instance._browser } },
			} });
			assert.isFalse(Ahafrog.WebBrowser._onResponse(xhr));
			assert.isUndefined(xhr.cancelled);
			// HTML, an error page, another browser
			assert.isFalse(Ahafrog.WebBrowser._onResponse(fakeChannel({ contentType: 'text/html' })));
			assert.isFalse(Ahafrog.WebBrowser._onResponse(fakeChannel({ responseStatus: 403 })));
			assert.isFalse(Ahafrog.WebBrowser._onResponse(fakeChannel({ loadInfo: {
				externalContentPolicyType: Ci.nsIContentPolicy.TYPE_DOCUMENT,
				browsingContext: { top: { embedderElement: win.document.createXULElement('browser') } },
			} })));
			// Turned off in the settings
			Zotero.Prefs.set('ahafrog.browser.autoSavePDF', false);
			assert.isFalse(Ahafrog.WebBrowser._onResponse(fakeChannel()));
			assert.isTrue(savePDF.calledOnce);
			// ... unless the user just pressed "save PDF"
			stub(instance, 'load');
			instance.fetchPDF('https://journal.example/paper.pdf');
			assert.isTrue(Ahafrog.WebBrowser._onResponse(fakeChannel()));
			assert.isTrue(savePDF.calledTwice);
		});

		it("should write the response body to a file and end the tab's own load", async function () {
			let listener;
			let original = {
				onStopRequest(request, status) {
					this.stopped = status;
				},
			};
			let channel = {
				QueryInterface() {
					return this;
				},
				setNewListener(l) {
					listener = l;
					return original;
				},
			};
			let promise = Ahafrog.WebBrowser._capture(channel);
			assert.equal(original.stopped, Cr.NS_BINDING_ABORTED);

			let body = '%PDF-1.4\n\u00e2\u00e3 binary\n%%EOF';
			let feed = (text) => {
				let stream = Cc['@mozilla.org/io/string-input-stream;1'].createInstance(Ci.nsIStringInputStream);
				stream.setByteStringData(text);
				listener.onDataAvailable(channel, stream, 0, text.length);
			};
			listener.onStartRequest(channel);
			feed(body.slice(0, 10));
			feed(body.slice(10));
			listener.onStopRequest(channel, Cr.NS_OK);
			let path = await promise;
			let bytes = await IOUtils.read(path);
			assert.equal(String.fromCharCode(...bytes), body);
			await IOUtils.remove(path);
		});

		it("should offer to find related papers for a selection and open paper search with it", async function () {
			let instance = await Ahafrog.WebBrowser.open({ url: 'about:blank', collection, window: win });
			let open = stub(Ahafrog.PaperSearch.Dialog, 'open').resolves(null);
			let text = 'sleep spindles support the consolidation of declarative memory';

			Ahafrog.WebBrowser.onPageMessage(instance._browser, 'selection', {
				text, rect: { left: 20, top: 40, right: 300, bottom: 60 }
			});
			assert.isFalse(instance._popup.hidden);

			instance._popup.dispatchEvent(new win.MouseEvent('mousedown', { bubbles: true }));
			await Zotero.Promise.delay(0);
			assert.isTrue(open.calledOnce);
			assert.equal(open.firstCall.args[0], win);
			assert.equal(open.firstCall.args[1].collection, collection);
			assert.equal(open.firstCall.args[1].need, text);
			assert.isTrue(instance._popup.hidden);
		});

		it("should not offer a search for a stray click on a word", async function () {
			let instance = await Ahafrog.WebBrowser.open({ url: 'about:blank', collection, window: win });
			Ahafrog.WebBrowser.onPageMessage(instance._browser, 'selection', {
				text: 'the', rect: { left: 0, top: 0, right: 10, bottom: 10 }
			});
			assert.isTrue(instance._popup.hidden);
		});
	});

	describe("Session", function () {
		var Session = null;
		const HOST = 'idp.example.edu';

		before(function () {
			Session = Ahafrog.WebBrowser.Session;
			// Sites the tab tests above went to
			Session._reset();
		});

		afterEach(async function () {
			Services.cookies.remove(HOST, 'shib_session', '/', {});
			Services.cookies.remove('tracker.example.com', 'other', '/', {});
			await IOUtils.remove(Session._path(), { ignoreAbsent: true });
			Session._reset();
		});

		function find(host, name) {
			return Services.cookies.cookies.find(c => c.host == host && c.name == name);
		}

		it("should keep the visited sites' session cookies across a restart", async function () {
			let expiry = Math.floor(Date.now() / 1000) + 3600;
			Services.cookies.add(HOST, '/', 'shib_session', 'abc123', true, true, true, expiry, {},
				Ci.nsICookie.SAMESITE_NONE, Ci.nsICookie.SCHEME_HTTPS, false);
			Services.cookies.add('tracker.example.com', '/', 'other', 'x', true, false, true, expiry, {},
				Ci.nsICookie.SAMESITE_NONE, Ci.nsICookie.SCHEME_HTTPS, false);
			Session.noteVisit('login.example.edu');
			Session.saveNow();

			let saved = await IOUtils.readJSON(Session._path());
			assert.sameMembers(saved.sites, ['example.edu']);
			assert.deepEqual(saved.cookies.map(c => c.name), ['shib_session']);

			// What quitting does to a session cookie
			Services.cookies.remove(HOST, 'shib_session', '/', {});
			Session._reset();
			assert.notOk(find(HOST, 'shib_session'));

			await Session.restore();
			let cookie = find(HOST, 'shib_session');
			assert.ok(cookie, 'restored');
			assert.equal(cookie.value, 'abc123');
			assert.isTrue(cookie.isSecure);
			assert.isTrue(cookie.isHttpOnly);
		});

		it("should not keep a cookie partitioned under another site", async function () {
			let expiry = Math.floor(Date.now() / 1000) + 3600;
			Services.cookies.add(HOST, '/', 'shib_session', 'abc123', true, true, true, expiry, {},
				Ci.nsICookie.SAMESITE_NONE, Ci.nsICookie.SCHEME_HTTPS, false);
			Services.cookies.add(HOST, '/', 'embedded', 'x', true, false, true, expiry,
				{ partitionKey: '(https,tracker.example.com)' },
				Ci.nsICookie.SAMESITE_NONE, Ci.nsICookie.SCHEME_HTTPS, true);
			Session.noteVisit(HOST);
			try {
				assert.deepEqual(Session.collect().map(c => c.name), ['shib_session']);
			}
			finally {
				Services.cookies.remove(HOST, 'embedded', '/', { partitionKey: '(https,tracker.example.com)' });
			}
		});

		it("should drop a saved session older than a week instead of restoring it", async function () {
			await IOUtils.writeJSON(Session._path(), {
				saved: Date.now() - 8 * 24 * 60 * 60 * 1000,
				sites: ['example.edu'],
				cookies: [{ host: HOST, path: '/', name: 'shib_session', value: 'old', isSecure: true, isHttpOnly: true }],
			});
			await Session.restore();
			assert.notOk(find(HOST, 'shib_session'));
			assert.deepEqual(Session.sites(), []);
			assert.isFalse(await IOUtils.exists(Session._path()));
		});

		it("should keep a school's sign-in across a restart, not a publisher's session", async function () {
			let expiry = Math.floor(Date.now() / 1000) + 3600;
			let add = (host, name, path = '/') => Services.cookies.add(host, path, name, 'v', true, true, true, expiry, {},
				Ci.nsICookie.SAMESITE_NONE, Ci.nsICookie.SCHEME_HTTPS, false);
			add(HOST, 'shib_session');
			add('.elsevier.com', '_shibsession_elsevier');
			add('auth.elsevier.com', 'JSESSIONID', '/ShibAuth');
			add('id.elsevier.com', 'PF');
			try {
				Session.noteVisit(HOST);
				Session.noteVisit('auth.elsevier.com');
				assert.deepEqual(Session.collect().map(c => c.name), ['shib_session']);

				// A file written before keeps them all; none come back but the school's
				let all = [...Services.cookies.getCookiesFromHost('elsevier.com', {}), find(HOST, 'shib_session')]
					.map(c => Session._record(c));
				await IOUtils.writeJSON(Session._path(), { saved: Date.now(), sites: Session.sites(), cookies: all });
				Services.cookies.removeAll();
				Session._reset();
				await Session.restore();
				assert.ok(find(HOST, 'shib_session'));
				assert.notOk(find('.elsevier.com', '_shibsession_elsevier'));
				assert.notOk(find('auth.elsevier.com', 'JSESSIONID'));
				assert.notOk(find('id.elsevier.com', 'PF'));
			}
			finally {
				for (let [host, name, path] of [['.elsevier.com', '_shibsession_elsevier', '/'], ['auth.elsevier.com', 'JSESSIONID', '/ShibAuth'], ['id.elsevier.com', 'PF', '/']]) {
					Services.cookies.remove(host, name, path, {});
				}
			}
		});

		it("should restore once, with every caller waiting for it", function () {
			assert.strictEqual(Session.restore(), Session.restore());
		});

		it("should do nothing without a saved session", async function () {
			await Session.restore();
			assert.notOk(find(HOST, 'shib_session'));
		});
	});

	describe("links on a page", function () {
		var httpd, baseURL;
		var PAGE = `<!doctype html><meta charset="utf-8"><title>A</title>
			<style>a, button, summary { display: block; width: 200px; height: 30px; }</style>
			<a id="plain" href="/b">plain</a>
			<a id="blank" target="_blank" href="/b?blank">blank</a>
			<button id="open" onclick="window.open('/b?open')">open</button>
			<a id="spa" href="/spa" onclick="event.preventDefault(); history.pushState({}, '', '/spa')">spa</a>
			<details><summary id="menu">Menu</summary><a id="menu-link" href="/b?menu">item</a></details>
			<a id="handled" href="/b?handled" onclick="event.preventDefault()">handled</a>
			<a id="mail" href="mailto:someone@example.com">mail</a>`;

		before(async function () {
			({ httpd, baseURL } = await startHTTPServer(16247));
			let serve = body => (request, response) => {
				response.setStatusLine(null, 200, 'OK');
				response.setHeader('Content-Type', 'text/html; charset=utf-8', false);
				response.write(body);
			};
			httpd.registerPathHandler('/a', serve(PAGE));
			httpd.registerPathHandler('/b', serve('<!doctype html><title>B</title>B'));
		});

		after(async function () {
			await new Promise(resolve => httpd.stop(resolve));
		});

		async function until(test, ms = 15000) {
			let start = Date.now();
			while (!test()) {
				if (Date.now() - start > ms) {
					throw new Error('Timed out waiting for ' + test);
				}
				await Zotero.Promise.delay(50);
			}
		}

		function browserTabs() {
			return win.Zotero_Tabs._tabs.filter(t => t.type === 'browser');
		}

		function others(instance) {
			return Ahafrog.WebBrowser.getInstances().filter(i => i !== instance);
		}

		// A real click, as the content process gets one from the mouse
		function click(browser, id, { button = 0, modifiers = 0 } = {}) {
			return new Promise((resolve) => {
				let name = 'af-test-click-' + Zotero.Utilities.randomString();
				let mm = browser.messageManager;
				let listener = () => {
					mm.removeMessageListener(name, listener);
					resolve();
				};
				mm.addMessageListener(name, listener);
				let script = `(async () => {
					let el;
					while (!(el = content.document.getElementById(${JSON.stringify(id)}))) {
						await new Promise(r => content.setTimeout(r, 50));
					}
					let r = el.getBoundingClientRect();
					let x = r.left + 10, y = r.top + r.height / 2;
					content.windowUtils.sendMouseEvent('mousedown', x, y, ${button}, 1, ${modifiers});
					content.windowUtils.sendMouseEvent('mouseup', x, y, ${button}, 1, ${modifiers});
					sendAsyncMessage(${JSON.stringify(name)});
				})();`;
				mm.loadFrameScript('data:,' + encodeURIComponent(script), false);
			});
		}

		async function openPage() {
			let instance = await Ahafrog.WebBrowser.open({ url: baseURL + 'a', collection, window: win });
			await until(() => instance._browser.currentURI?.spec == baseURL + 'a' && !instance._loading);
			return instance;
		}

		let ACCEL = Zotero.isMac ? Ci.nsIDOMWindowUtils.MODIFIER_META : Ci.nsIDOMWindowUtils.MODIFIER_CONTROL;

		it("should follow a plain link in the same tab", async function () {
			let instance = await openPage();
			await click(instance._browser, 'plain');
			await until(() => instance._browser.currentURI.spec == baseURL + 'b');
			assert.lengthOf(browserTabs(), 1);
		});

		it("should open a target=_blank link in a new tab in front, next to its opener", async function () {
			let instance = await openPage();
			await click(instance._browser, 'blank');
			await until(() => others(instance).length == 1);
			let opened = others(instance)[0];
			await until(() => opened._browser.currentURI?.spec == baseURL + 'b?blank');
			assert.isFalse(opened._browser.hidden);
			assert.equal(win.Zotero_Tabs.selectedID, opened.tabID);
			assert.equal(win.Zotero_Tabs._getTab(opened.tabID).tabIndex,
				win.Zotero_Tabs._getTab(instance.tabID).tabIndex + 1);
			// It saves to the same project as the page that opened it
			assert.equal(opened.collection, collection);
			assert.equal(instance._browser.currentURI.spec, baseURL + 'a');
			// Nothing went to a hidden <browser> in the window
			assert.lengthOf([...win.document.documentElement.children].filter(n => n.localName == 'browser'), 0);
		});

		it("should open window.open() in a new tab", async function () {
			let instance = await openPage();
			await click(instance._browser, 'open');
			await until(() => others(instance).length == 1);
			let opened = others(instance)[0];
			await until(() => opened._browser.currentURI?.spec == baseURL + 'b?open');
			assert.equal(win.Zotero_Tabs.selectedID, opened.tabID);
		});

		it("should follow a pushState route in the same tab", async function () {
			let instance = await openPage();
			await click(instance._browser, 'spa');
			await until(() => instance.page.url == baseURL + 'spa');
			assert.equal(instance._urlbar.value, baseURL + 'spa');
			assert.lengthOf(browserTabs(), 1);
			await until(() => !instance._back.disabled);
		});

		it("should follow a link in a menu", async function () {
			let instance = await openPage();
			await click(instance._browser, 'menu');
			await click(instance._browser, 'menu-link');
			await until(() => instance._browser.currentURI.spec == baseURL + 'b?menu');
		});

		it("should hand a mailto: link to the system", async function () {
			let launch = stub(Zotero, 'launchURL');
			let instance = await openPage();
			await click(instance._browser, 'mail');
			await until(() => launch.called);
			assert.equal(launch.firstCall.args[0], 'mailto:someone@example.com');
			assert.lengthOf(browserTabs(), 1);
			assert.equal(instance._browser.currentURI.spec, baseURL + 'a');
		});

		it("should open a ⌘-clicked link in a new tab behind this one", async function () {
			let instance = await openPage();
			await click(instance._browser, 'plain', { modifiers: ACCEL });
			await until(() => others(instance).length == 1);
			let opened = others(instance)[0];
			await until(() => opened._browser.currentURI?.spec == baseURL + 'b');
			assert.equal(win.Zotero_Tabs.selectedID, instance.tabID);
			assert.equal(instance._browser.currentURI.spec, baseURL + 'a');
		});

		it("should open a middle-clicked link in a new tab behind this one", async function () {
			let instance = await openPage();
			await click(instance._browser, 'blank', { button: 1 });
			await until(() => others(instance).length == 1);
			let opened = others(instance)[0];
			await until(() => opened._browser.currentURI?.spec == baseURL + 'b?blank');
			assert.equal(win.Zotero_Tabs.selectedID, instance.tabID);
		});

		it("should leave a ⌘-click the page handled itself to the page", async function () {
			let instance = await openPage();
			await click(instance._browser, 'handled', { modifiers: ACCEL });
			await click(instance._browser, 'plain');
			await until(() => instance._browser.currentURI.spec == baseURL + 'b');
			assert.lengthOf(others(instance), 0);
		});

		it("should open a new tab for each restored browser tab", async function () {
			let first = await Ahafrog.WebBrowser.open({ url: 'about:blank', window: win });
			let second = await Ahafrog.WebBrowser.open({ url: 'about:blank', window: win, newTab: true });
			assert.notEqual(first, second);
			assert.lengthOf(browserTabs(), 2);
		});
	});

	describe("signing in", function () {
		var httpd, port;
		var userAgents = [];

		before(async function () {
			({ httpd, port } = await startHTTPServer(16248));
			httpd.registerPathHandler('/ua', (request, response) => {
				response.setStatusLine(null, 200, 'OK');
				response.setHeader('Content-Type', 'text/html; charset=utf-8', false);
				response.write(`<!doctype html><title>UA</title><pre id="header">${request.getHeader('User-Agent')}</pre>`);
			});
			// A sign-in hop: sets its session cookie and sends the page on
			httpd.registerPathHandler('/hop', (request, response) => {
				response.setStatusLine(null, 302, 'Found');
				response.setHeader('Set-Cookie', 'idp_session=1; Path=/', false);
				response.setHeader('Location', `http://localhost:${port}/ua`, false);
			});
			// Cloudflare's check: a cross-site frame and a worker in it
			let record = (request, response, type, body) => {
				userAgents.push(request.getHeader('User-Agent'));
				response.setStatusLine(null, 200, 'OK');
				response.setHeader('Content-Type', type, false);
				response.write(body);
			};
			httpd.registerPathHandler('/check', (request, response) => record(request, response, 'text/html',
				`<!doctype html><title>check</title><iframe src="http://127.0.0.1:${port}/challenge"></iframe>`));
			httpd.registerPathHandler('/challenge', (request, response) => record(request, response, 'text/html',
				`<!doctype html><script>new Worker('/worker.js');</script>`));
			httpd.registerPathHandler('/worker.js', (request, response) => record(request, response, 'text/javascript',
				`fetch('/answer');`));
			httpd.registerPathHandler('/answer', (request, response) => record(request, response, 'text/plain', 'ok'));
			httpd.registerPathHandler('/loop', (request, response) => {
				response.setStatusLine(null, 302, 'Found');
				response.setHeader('Location', `http://localhost:${port}/loop`, false);
			});
		});

		after(async function () {
			await new Promise(resolve => httpd.stop(resolve));
		});

		async function until(test, ms = 15000) {
			let start = Date.now();
			while (!(await test())) {
				if (Date.now() - start > ms) {
					throw new Error('Timed out waiting for ' + test);
				}
				await Zotero.Promise.delay(50);
			}
		}

		// What the page's own script sees
		function inPage(browser, expression) {
			return new Promise((resolve) => {
				let name = 'af-test-page-' + Zotero.Utilities.randomString();
				let mm = browser.messageManager;
				let listener = (message) => {
					mm.removeMessageListener(name, listener);
					resolve(message.data);
				};
				mm.addMessageListener(name, listener);
				mm.loadFrameScript('data:,' + encodeURIComponent(
					`sendAsyncMessage(${JSON.stringify(name)}, (() => { try { return ${expression}; } catch (e) { return null; } })())`
				), false);
			});
		}

		it("should show pages the same Firefox user agent in headers and script", async function () {
			let instance = await Ahafrog.WebBrowser.open({ url: `http://localhost:${port}/ua`, collection, window: win });
			let header;
			await until(async () => (header = await inPage(instance._browser, `content.document.getElementById('header')?.textContent`)));
			let script = await inPage(instance._browser, 'content.navigator.userAgent');
			assert.equal(header, script);
			assert.match(header, /\bFirefox\/\d+\.0$/);
			assert.notInclude(header, Services.appinfo.name);
		});

		it("should send the same user agent from a cross-site frame's worker", async function () {
			userAgents = [];
			await Ahafrog.WebBrowser.open({ url: `http://localhost:${port}/check`, collection, window: win });
			await until(() => userAgents.length == 4);
			assert.sameMembers([...new Set(userAgents)], [Ahafrog.WebBrowser.userAgent()]);
		});

		it("should keep Firefox's default cookie policy", function () {
			assert.equal(Services.prefs.getIntPref('network.cookie.cookieBehavior'),
				Ci.nsICookieService.BEHAVIOR_REJECT_TRACKER_AND_PARTITION_FOREIGN);
		});

		it("should keep the cookie of a sign-in hop the tab only passed through", async function () {
			let instance = await Ahafrog.WebBrowser.open({ url: `http://127.0.0.1:${port}/hop`, collection, window: win });
			await until(() => instance._browser.currentURI?.spec == `http://localhost:${port}/ua`);
			assert.include(Ahafrog.WebBrowser.Session.sites(), '127.0.0.1');
			assert.isTrue(Zotero.VersionHeader._plainUAHosts.has('127.0.0.1'));
		});

		it("should say what went wrong in Chinese", async function () {
			let requested = Services.locale.requestedLocales;
			Services.locale.requestedLocales = ['zh-CN'];
			try {
				let instance = await Ahafrog.WebBrowser.open({ url: `http://localhost:${port}/loop`, collection, window: win });
				let text;
				await until(async () => {
					text = await inPage(instance._browser, `content.document.documentURI.startsWith('about:neterror') && content.document.body.innerText`);
					return text && text.includes('重定向');
				});
				assert.include(text, '此页面不能正确地重定向');
				assert.include(text, 'Cookie');
			}
			finally {
				Services.locale.requestedLocales = requested;
			}
		});
	});
});
