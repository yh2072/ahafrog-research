"use strict";
// Where a diagnostic report goes.
//
// This is a disclosure decision wearing the clothes of a constant. The fork
// inherited three code paths that POSTed the user's debug log -- item titles,
// file paths, SQL, sync state -- to upstream's server, under our brand, to
// people who do not ship this code. A test that only checked "the report was
// submitted" would have passed the whole time.

describe("Zotero.ErrorReportTarget", function () {
	const PREF = 'ahafrog.errorReportURL';

	afterEach(function () {
		Zotero.Prefs.clear(PREF);
	});

	it("sends nothing anywhere by default", function () {
		// The default is the whole point: an install nobody configured must not
		// disclose anything
		assert.isNull(Zotero.ErrorReportTarget.getURL());
		assert.isFalse(Zotero.ErrorReportTarget.isRemote());
	});

	it("treats a blank pref as unconfigured, not as an endpoint", function () {
		// '' and '   ' are what a half-finished setup leaves behind. Posting to
		// them would be an error; treating them as "off" is the safe reading,
		// and it is the one that keeps data on the machine.
		for (let value of ['', '   ']) {
			Zotero.Prefs.set(PREF, value);
			assert.isNull(Zotero.ErrorReportTarget.getURL(), JSON.stringify(value));
		}
	});

	it("posts only when an endpoint was deliberately configured", function () {
		Zotero.Prefs.set(PREF, 'https://reports.example.org/submit');
		assert.equal(Zotero.ErrorReportTarget.getURL(),
			'https://reports.example.org/submit');
		assert.isTrue(Zotero.ErrorReportTarget.isRemote());
	});

	it("writes the report where the user can still find it", async function () {
		// Saving rather than dropping is what keeps this a diagnostic instead of
		// a refusal: the file is the thing the user hands to whoever helps them
		let path = await Zotero.ErrorReportTarget.save('the log body', 'debug');
		assert.include(path, 'reports');
		assert.include(PathUtils.filename(path), 'debug-');
		assert.equal(await Zotero.File.getContentsAsync(path), 'the log body');
		// In the data directory, not a temp folder -- the user is told this path
		// and may open it later
		assert.include(path, Zotero.DataDirectory.dir);
		await IOUtils.remove(path);
	});

	it("saves instead of posting when unconfigured", async function () {
		let result = await Zotero.ErrorReportTarget.submit('body', { kind: 'error' });
		assert.isFalse(result.sent, 'nothing may leave the machine by default');
		assert.ok(result.path);
		await IOUtils.remove(result.path);
	});

	it("keeps two reports from the same second apart", async function () {
		// The filename is a timestamp; two clicks in a row must not have the
		// second silently overwrite the first
		let a = await Zotero.ErrorReportTarget.save('first', 'debug');
		let b = await Zotero.ErrorReportTarget.save('second', 'debug');
		assert.equal(await Zotero.File.getContentsAsync(a), 'first',
			'the earlier report must survive the later one');
		await IOUtils.remove(a);
		if (b !== a) {
			await IOUtils.remove(b);
		}
	});

	describe("the paths that submit reports", function () {
		var read = async function (relPath) {
			let root = Services.dirsvc.get('CurWorkD', Ci.nsIFile).path;
			return Zotero.File.getContentsAsync(
				PathUtils.join(root, ...relPath.split('/')));
		};

		// Three separate call sites inherited the upstream destination, and
		// each is easy to miss because each is in a different kind of file
		let sites = [
			'platform/chrome/content/zotero/errorReport.xhtml',
			'platform/chrome/content/zotero/standalone/standalone.js',
			'platform/chrome/content/zotero/debugViewer.js',
		];

		for (let site of sites) {
			it(`${site.split('/').pop()} does not post to the inherited server`, async function () {
				let source = await read(site);
				assert.notInclude(source, "REPOSITORY_URL + \"report",
					'the report destination must come from ErrorReportTarget');
				assert.include(source, 'ErrorReportTarget');
			});
		}
	});
});
