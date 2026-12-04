describe("Debug Output Logging", function () {
	var server;
	var win;
	var doc;
	const PREF = 'ahafrog.errorReportURL';

	before(async function () {
		server = sinon.fakeServer.create();
		server.autoRespond = true;
		Zotero.HTTP.mock = sinon.FakeXMLHttpRequest;

		win = await loadZoteroPane();
		doc = win.document;
	});

	after(function () {
		Zotero.HTTP.mock = null;
		Zotero.Prefs.clear(PREF);
		win.close();
	});

	// This used to assert only that a Debug ID came back from a server. That
	// was a copy of the old behaviour rather than a check of the rule: the log
	// carries item titles, paths, SQL and sync state, and the inherited
	// destination was upstream's server. Both branches are asserted now,
	// because the default is what protects the user and the configured path is
	// what still has to work.
	it("should keep the log on this machine when no endpoint is configured", async function () {
		Zotero.Prefs.clear(PREF);
		doc.getElementById('debug-output-enable-disable').doCommand();
		await createDataObject('item');
		// doCommand() first: the button is disabled until there is output, and
		// click() on a disabled button silently does nothing -- which reads as
		// "the dialog never appeared" rather than "the test never submitted"
		doc.getElementById('debug-output-submit').doCommand();

		var promise = waitForDialog(function (dialog) {
			let text = dialog.document.documentElement.textContent;
			// The path, so the user can actually hand the file to someone
			assert.include(text, 'reports');
			// And the fact that it went nowhere, which is the part they would
			// otherwise have to take on trust
			assert.include(text, 'has not been sent anywhere');
		});
		doc.getElementById('debug-output-submit').click();
		await promise;
	});

	it("should submit to an endpoint that was deliberately configured", async function () {
		Zotero.Prefs.set(PREF, 'http://example.com/report');
		// The previous test left logging off (submit stops the store and clears
		// it), so this has to turn it back on and give it something to send
		doc.getElementById('debug-output-enable-disable').doCommand();
		await createDataObject('item');
		doc.getElementById('debug-output-submit').doCommand();

		server.respond(function (req) {
			if (req.method == "POST") {
				req.respond(
					200,
					{},
					'<?xml version="1.0" encoding="UTF-8"?>\n'
					+ '<xml><reported reportID="1234567890"/></xml>'
				);
			}
		});

		// Make sure Debug ID is shown in dialog
		var promise = waitForDialog(function (dialog) {
			assert.match(dialog.document.documentElement.textContent, /D1234567890/);
		});
		doc.getElementById('debug-output-submit').click();
		await promise;

		win.close();
	});
});
