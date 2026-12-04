"use strict";
// The skin's delivery path, exercised in a running application.
//
// Everything here is invisible when it breaks. apply() catches its own errors
// and logs; a sheet scoped to a stale origin is a valid registration that
// matches nothing; a wrong service constant registers happily and does nothing.
// None of that fails a build or throws in a tab -- it just leaves the workbench
// in the shell's own borders, which reads as "the CSS did not take".
//
// So these assert against nsIStyleSheetService itself rather than against
// skin.js's private state: the question is not "did apply() run" but "is a
// sheet registered, for this origin, right now".

describe("the coding skin's delivery", function () {
	var win, sss;
	const ORIGIN_A = 'http://127.0.0.1:31771';
	const ORIGIN_B = 'http://127.0.0.1:31772';

	// Ask the style system, not skin.js. The URI comes from the skin because
	// only it knows what it built, but every assertion below is answered by
	// nsIStyleSheetService -- so a skin that thinks it applied a sheet the
	// service rejected still fails.
	var registeredFor = function (origin) {
		let uri = Ahafrog.AI.Coding.Skin.sheetURI();
		if (!uri || !sss.sheetRegistered(uri, sss.USER_SHEET)) {
			return false;
		}
		// A registration is worthless if it is scoped to a different port, and
		// that is the failure mode that looks identical to "not registered"
		return decodeURIComponent(uri.spec).includes(`url-prefix("${origin}")`);
	};

	before(async function () {
		win = await loadZoteroPane();
		sss = Cc['@mozilla.org/content/style-sheet-service;1']
			.getService(Ci.nsIStyleSheetService);
	});

	after(function () {
		Ahafrog.AI.Coding.Skin.remove();
		win.close();
	});

	afterEach(function () {
		Ahafrog.AI.Coding.Skin.remove();
	});

	it("registers a real user sheet, scoped to the daemon's origin", function () {
		Ahafrog.AI.Coding.Skin.apply(ORIGIN_A + '/?folder=x');
		assert.isTrue(registeredFor(ORIGIN_A),
			'apply() must leave a sheet registered with the style sheet service');
	});

	it("registers as a USER sheet, which the workbench can still outrank", function () {
		Ahafrog.AI.Coding.Skin.apply(ORIGIN_A);
		let ours = Ahafrog.AI.Coding.Skin.sheetURI();
		assert.isTrue(sss.sheetRegistered(ours, sss.USER_SHEET));
		// An agent sheet outranks the page's own layout rules, not just its
		// colours -- Studio's skin broke the page that way once already
		assert.isFalse(sss.sheetRegistered(ours, sss.AGENT_SHEET),
			'an agent sheet would outrank the workbench\'s own layout');
	});

	it("moves to the new port instead of accumulating sheets", function () {
		// The daemon's port is not stable across restarts, and a sheet scoped
		// to the old one is still *registered* -- it just matches nothing. This
		// is the failure that looks exactly like "the skin stopped working".
		Ahafrog.AI.Coding.Skin.apply(ORIGIN_A);
		let first = Ahafrog.AI.Coding.Skin.sheetURI();
		Ahafrog.AI.Coding.Skin.apply(ORIGIN_B);
		assert.isTrue(registeredFor(ORIGIN_B), 'the new origin must be skinned');
		assert.isFalse(sss.sheetRegistered(first, sss.USER_SHEET),
			'the old port\'s sheet must be unregistered, not left behind');
	});

	it("unregisters on remove, so a restart does not stack sheets", function () {
		Ahafrog.AI.Coding.Skin.apply(ORIGIN_A);
		let ours = Ahafrog.AI.Coding.Skin.sheetURI();
		Ahafrog.AI.Coding.Skin.remove();
		assert.isFalse(sss.sheetRegistered(ours, sss.USER_SHEET));
		assert.isNull(Ahafrog.AI.Coding.Skin.scopedOrigin());
	});

	it("gives no containing block to anything that holds the chat's menus", function () {
		// Void's mode and model menus are position: fixed boxes inside
		// .void-input's controls row, placed by floating-ui. floating-ui takes
		// a container-type, transform, filter or contain ancestor as their
		// containing block whether or not the browser does -- container-type
		// on .void-input opened both menus at the window's top left
		Ahafrog.AI.Coding.Skin.apply(ORIGIN_A);
		let sheet = decodeURIComponent(Ahafrog.AI.Coding.Skin.sheetURI().spec)
			.replace(/\/\*[\s\S]*?\*\//g, '');
		let ancestors = /\.void-input(\s*>\s*\.void-flex-row)?\s*$/;
		for (let [, selectors, body] of sheet.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
			if (!/container-type|transform|filter|contain\s*:|will-change/.test(body)) {
				continue;
			}
			for (let selector of selectors.split(',')) {
				assert.notMatch(selector.trim(), ancestors,
					'a containing block on the menus\' ancestor: ' + selector.trim());
			}
		}
	});

	it("survives a URL it cannot parse", function () {
		// apply() is called with whatever the daemon printed on stdout
		Ahafrog.AI.Coding.Skin.apply('not a url');
		Ahafrog.AI.Coding.Skin.apply('');
		Ahafrog.AI.Coding.Skin.apply(null);
		// No throw is the assertion: this runs inside Server.start(), and a
		// throw here would take the whole coding session down over a stylesheet
	});

	describe("starting a session", function () {
		it("skins the origin the tab is about to load", async function () {
			// The real Server.start(), with only the spawn stubbed -- the same
			// hook the server exposes for tests. Stubbing start() itself (as the
			// tab tests do) would skip the skin call entirely, which is how this
			// wiring could rot without a red test.
			let tmp = await getTempDirectory();
			Ahafrog.AI.Coding.Server._spawnForTest = async ({ workspacePath }) => ({
				process: { kill() {} },
				url: ORIGIN_A + '/',
				port: 31771,
				workspacePath,
			});
			try {
				let session = await Ahafrog.AI.Coding.Server.start({ workspacePath: tmp });
				assert.include(session.url, '127.0.0.1:31771');
				assert.isTrue(registeredFor(ORIGIN_A),
					'starting a session must skin the origin it just spawned');
			}
			finally {
				await Ahafrog.AI.Coding.Server.stopAll();
				delete Ahafrog.AI.Coding.Server._spawnForTest;
			}
		});

		it("reaches the workbench's own document, in its own process", async function () {
			// The end of the chain, and the only part the assertions above
			// cannot reach: chrome registers the sheet, but the workbench runs
			// out-of-process, so "registered" and "applied" are separate facts.
			// A wrong service constant, a mis-scoped @-moz-document, or a
			// content process that never receives the sheet all look identical
			// from chrome -- a registration that is real and does nothing.
			//
			// So: a real daemon, a real remote <browser>, and the resolved value
			// read from the workbench document itself.
			this.timeout(240000);
			// The daemon auto-detects its shell relative to the profile, and the
			// test profile is a temp directory outside the repo -- so point it at
			// the working tree explicitly, the way a packaged launcher would.
			let repo = Services.dirsvc.get('CurWorkD', Ci.nsIFile).path;
			let script = PathUtils.join(repo, 'features', 'experiment', 'coding',
				'shell', 'scripts', 'code-server.sh');
			assert.isTrue(await IOUtils.exists(script),
				'the shell script the daemon runs is missing from the tree');
			Zotero.Prefs.set('ahafrog.codingServer', script);

			let collection = await createDataObject('collection', { name: 'Skin E2E' });
			let tmp = await getTempDirectory();
			let inst = null;
			try {
				inst = await Ahafrog.Coding.open({
					collection,
					workspacePath: tmp,
					window: win,
				});
			}
			catch (e) {
				// The daemon needs the Node the shell's native modules are
				// ABI-locked to. Say so rather than passing quietly: a skip that
				// reads like a pass is how this stayed unverified.
				assert.fail('the coding daemon did not start: ' + (e.message || e));
			}

			try {
				let browser = inst._browser;
				// init() catches a failed start and swaps in a fallback panel,
				// so a missing browser here means the daemon did not come up --
				// and the reason is only in that panel
				assert.ok(browser, 'no workbench browser; the tab fell back with: '
					+ (inst._fallback?.textContent || '(no message)'));
				assert.include(String(browser.remoteType || ''), 'webIsolated',
					'this check is only meaningful against an out-of-process page');

				// Tolerant on purpose: the workbench navigates while it boots, so
				// a query can land on a document that unloads under it. That is
				// a transient, not an answer -- treat it as "not yet" and ask
				// again, rather than failing the run on a race.
				var ask = async function (name, data) {
					try {
						let wg = browser.browsingContext?.top?.currentWindowGlobal;
						return wg ? await wg.getActor('PageData').sendQuery(name, data) : null;
					}
					catch (e) {
						return null;
					}
				};

				var askUntil = async function (name, data, seconds) {
					for (let i = 0; i < seconds * 2; i++) {
						let result = await ask(name, data);
						if (result) {
							return result;
						}
						await Zotero.Promise.delay(500);
					}
					return null;
				};

				// Not waitForCallback(): it does `if (cb())`, so an async
				// callback hands it a Promise, which is always truthy, and the
				// wait returns on the first tick having waited for nothing.
				var waitForSelector = async function (selector, seconds) {
					for (let i = 0; i < seconds * 2; i++) {
						if (await ask('querySelectorMatches', { selector })) {
							return true;
						}
						await Zotero.Promise.delay(500);
					}
					return false;
				};

				// The activity bar rather than the title bar: embed mode really
				// does drop `.part.titlebar`, so asserting on it would fail for
				// a reason that has nothing to do with the skin.
				assert.isTrue(
					await waitForSelector('.monaco-workbench .part.activitybar', 120),
					'the workbench never finished mounting, so nothing can be styled'
				);

				// The custom property first, because it is the one assertion
				// that cannot be satisfied by anything else: --cm-ink exists
				// only in our sheet, so a resolved value means the style system
				// applied it to this document, in this content process.
				let root = await askUntil('computedStyle', {
					selector: '.monaco-workbench',
					properties: ['--cm-ink', '--cm-paper'],
				}, 60);
				assert.ok(root, 'could not read the workbench\'s computed style');
				// The sheet follows the app's light/dark setting, which defaults
				// to following macOS -- so the expected ink is whichever theme
				// the window is actually in, not always the light one
				let dark = win.matchMedia('(prefers-color-scheme: dark)').matches;
				assert.equal((root['--cm-ink'] || '').trim(), dark ? '#e8ecf2' : '#1e2430',
					'the user sheet never reached the workbench document');
				assert.equal((root['--cm-paper'] || '').trim(), dark ? '#1e2128' : '#ffffff');

				// No structure: the sheet sets colour only, by decision. The
				// activity bar keeps whatever edge the workbench draws for
				// itself, which is what "colour only" has to mean at the far end
				// of the pipe.
				let rail = await askUntil('computedStyle', {
					selector: '.part.activitybar',
					properties: ['border-right-width'],
				}, 30);
				assert.ok(rail, 'could not read the activity bar\'s computed style');
				assert.notEqual(rail['border-right-width'], '3px',
					'the coding skin is imposing structure again');
			}
			finally {
				await Ahafrog.AI.Coding.Server.stopAll();
				delete Ahafrog.AI.Coding.Server._spawnForTest;
			}
		});

		it("reaches the workbench's own document, in its own process", async function () {
			// The end of the chain, and the only part the assertions above
			// cannot reach: chrome registers the sheet, but the workbench runs
			// out-of-process, so "registered" and "applied" are separate facts.
			// A wrong service constant, a mis-scoped @-moz-document, or a
			// content process that never receives the sheet all look identical
			// from chrome -- a registration that is real and does nothing.
			//
			// So: a real daemon, a real remote <browser>, and the resolved value
			// read from the workbench document itself.
			this.timeout(240000);
			// The daemon auto-detects its shell relative to the profile, and the
			// test profile is a temp directory outside the repo -- so point it at
			// the working tree explicitly, the way a packaged launcher would.
			let repo = Services.dirsvc.get('CurWorkD', Ci.nsIFile).path;
			let script = PathUtils.join(repo, 'features', 'experiment', 'coding',
				'shell', 'scripts', 'code-server.sh');
			assert.isTrue(await IOUtils.exists(script),
				'the shell script the daemon runs is missing from the tree');
			Zotero.Prefs.set('ahafrog.codingServer', script);

			let collection = await createDataObject('collection', { name: 'Skin E2E' });
			let tmp = await getTempDirectory();
			let inst = null;
			try {
				inst = await Ahafrog.Coding.open({
					collection,
					workspacePath: tmp,
					window: win,
				});
			}
			catch (e) {
				// The daemon needs the Node the shell's native modules are
				// ABI-locked to. Say so rather than passing quietly: a skip that
				// reads like a pass is how this stayed unverified.
				assert.fail('the coding daemon did not start: ' + (e.message || e));
			}

			try {
				let browser = inst._browser;
				// init() catches a failed start and swaps in a fallback panel,
				// so a missing browser here means the daemon did not come up --
				// and the reason is only in that panel
				assert.ok(browser, 'no workbench browser; the tab fell back with: '
					+ (inst._fallback?.textContent || '(no message)'));
				assert.include(String(browser.remoteType || ''), 'webIsolated',
					'this check is only meaningful against an out-of-process page');

				// Tolerant on purpose: the workbench navigates while it boots, so
				// a query can land on a document that unloads under it. That is
				// a transient, not an answer -- treat it as "not yet" and ask
				// again, rather than failing the run on a race.
				var ask = async function (name, data) {
					try {
						let wg = browser.browsingContext?.top?.currentWindowGlobal;
						return wg ? await wg.getActor('PageData').sendQuery(name, data) : null;
					}
					catch (e) {
						return null;
					}
				};

				var askUntil = async function (name, data, seconds) {
					for (let i = 0; i < seconds * 2; i++) {
						let result = await ask(name, data);
						if (result) {
							return result;
						}
						await Zotero.Promise.delay(500);
					}
					return null;
				};

				// Not waitForCallback(): it does `if (cb())`, so an async
				// callback hands it a Promise, which is always truthy, and the
				// wait returns on the first tick having waited for nothing.
				var waitForSelector = async function (selector, seconds) {
					for (let i = 0; i < seconds * 2; i++) {
						if (await ask('querySelectorMatches', { selector })) {
							return true;
						}
						await Zotero.Promise.delay(500);
					}
					return false;
				};

				// The activity bar rather than the title bar: embed mode really
				// does drop `.part.titlebar`, so asserting on it would fail for
				// a reason that has nothing to do with the skin.
				assert.isTrue(
					await waitForSelector('.monaco-workbench .part.activitybar', 120),
					'the workbench never finished mounting, so nothing can be styled'
				);

				// The custom property first, because it is the one assertion
				// that cannot be satisfied by anything else: --cm-ink exists
				// only in our sheet, so a resolved value means the style system
				// applied it to this document, in this content process.
				let root = await askUntil('computedStyle', {
					selector: '.monaco-workbench',
					properties: ['--cm-ink', '--cm-paper'],
				}, 60);
				assert.ok(root, 'could not read the workbench\'s computed style');
				// The sheet follows the app's light/dark setting, which defaults
				// to following macOS -- so the expected ink is whichever theme
				// the window is actually in, not always the light one
				let dark = win.matchMedia('(prefers-color-scheme: dark)').matches;
				assert.equal((root['--cm-ink'] || '').trim(), dark ? '#e8ecf2' : '#1e2430',
					'the user sheet never reached the workbench document');
				assert.equal((root['--cm-paper'] || '').trim(), dark ? '#1e2128' : '#ffffff');

				// And then a property that actually paints, so the test covers
				// more than a variable nobody reads. It is a colour rather than
				// a border because the skin deliberately carries no structure:
				// borders, radii and shadows were removed after they landed on
				// elements nobody had measured and turned Studio's project
				// cards into ellipses. See the note in coding/bridge/skin.js.
				let rail = await askUntil('computedStyle', {
					selector: '.part.activitybar',
					properties: ['border-right-width', 'background-color'],
				}, 30);
				assert.ok(rail, 'could not read the activity bar\'s computed style');
				// --af-surface-sunken (#eef2f7), by way of the brand theme
				// --af-surface-sunken of the theme in force: #eef2f7 light, #111317 dark
				assert.equal(rail['background-color'],
					win.matchMedia('(prefers-color-scheme: dark)').matches ? 'rgb(17, 19, 23)' : 'rgb(238, 242, 247)',
					'the sunken surface never reached the workbench, so the skin is '
					+ 'registered but not painting');
				assert.equal(rail['border-right-width'], '0px',
					'structure stays out of this sheet on purpose');
			}
			finally {
				if (inst) {
					inst.close();
				}
				await Ahafrog.AI.Coding.Server.stopAll();
				await collection.eraseTx();
				Zotero.Prefs.clear('ahafrog.codingServer');
			}
		});

		it("claims the sheet back when a second workspace reuses a session", async function () {
			// One sheet, one origin: if another workspace's daemon claimed it,
			// the session being reused would be left unskinned. The reuse path
			// re-applies for exactly this reason.
			let tmp = await getTempDirectory();
			Ahafrog.AI.Coding.Server._spawnForTest = async ({ workspacePath }) => ({
				process: { kill() {} },
				url: ORIGIN_A + '/',
				port: 31771,
				workspacePath,
			});
			try {
				await Ahafrog.AI.Coding.Server.start({ workspacePath: tmp });
				// Something else takes the sheet
				Ahafrog.AI.Coding.Skin.apply(ORIGIN_B);
				assert.isFalse(registeredFor(ORIGIN_A),
					'precondition: the sheet now belongs to the other origin');

				await Ahafrog.AI.Coding.Server.start({ workspacePath: tmp });
				assert.isTrue(registeredFor(ORIGIN_A),
					'the reuse path must take the sheet back');
			}
			finally {
				await Ahafrog.AI.Coding.Server.stopAll();
				delete Ahafrog.AI.Coding.Server._spawnForTest;
			}
		});
	});
});
