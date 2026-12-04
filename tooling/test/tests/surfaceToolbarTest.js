"use strict";
// The three folder-level surfaces on the items toolbar.
//
// They started as text buttons and did not fit: three labels beside the search
// box truncated to single letters, so the toolbar read "画不  S…  C…". Icons
// are the fix, and the thing worth testing is not that the rule exists but
// that it reached the button -- a missing SVG resolves to no image and leaves
// a blank 28px square, which looks like a working button that does nothing.

describe("the folder surfaces on the items toolbar", function () {
	var win, doc;

	before(async function () {
		win = await loadZoteroPane();
		doc = win.document;
	});

	after(function () {
		if (win) {
			win.close();
		}
	});

	const BUTTONS = [
		['zotero-tb-collection-canvas', 'surface-canvas'],
		['zotero-tb-collection-studio', 'surface-studio'],
		['zotero-tb-collection-coding', 'surface-coding'],
	];

	for (let [id, icon] of BUTTONS) {
		it(`${id} draws its icon`, function () {
			let button = doc.getElementById(id);
			assert.ok(button, 'the button is not in the toolbar at all');
			let image = win.getComputedStyle(button).listStyleImage;
			assert.include(image, icon + '.svg',
				'the icon rule never reached the button');
		});
	}

	it("carries no text label, so nothing truncates", function () {
		for (let [id] of BUTTONS) {
			let button = doc.getElementById(id);
			assert.equal(button.getAttribute('label'), null,
				`${id} has a label again; three of them do not fit`);
			assert.ok(button.getAttribute('tooltiptext'),
				`${id} must still say what it does on hover`);
		}
	});

	it("says what it does in the language the app is running in", function () {
		// Fluent resolves at runtime, so this catches a key that was added to
		// one locale and not the other
		for (let [id] of BUTTONS) {
			let tip = doc.getElementById(id).getAttribute('tooltiptext');
			assert.notInclude(tip, 'toolbar-collection',
				`${id} is showing its l10n id, so the string is missing`);
		}
	});

	describe("what Studio does with them", function () {
		it("routes every entry through one grounded path", async function () {
			// The item menu used to run a different flow -- an AI session that
			// produced a standalone HTML artifact -- so "in Studio" meant two
			// unrelated things depending on where it was clicked
			let source = await Zotero.File.getContentsAsync(PathUtils.join(
				Services.dirsvc.get('CurWorkD', Ci.nsIFile).path,
				'platform', 'chrome', 'content', 'zotero', 'zoteroPane.js'));
			let calls = source.match(/openStudioDeckFor\(/g) || [];
			assert.isAtLeast(calls.length, 3,
				'menu bar, toolbar and item menu should all call the shared path');
			let itemMenu = source.slice(source.indexOf('this.generateStudioDeckFromSelected'));
			itemMenu = itemMenu.slice(0, itemMenu.indexOf('\n\t};'));
			assert.include(itemMenu, 'openStudioDeckFor',
				'the item menu must open the same workspace as the toolbar');
			assert.notInclude(itemMenu, 'Session.start',
				'the artifact-generating flow is not what "in Studio" means now');
		});
	});
});
