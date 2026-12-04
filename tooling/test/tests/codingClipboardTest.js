"use strict";

// Pasting in the Coding workbench. It reads the clipboard through
// navigator.clipboard (the terminal's Cmd+V, images into the chat), and Gecko
// confirms every read from a web page with a small "Paste" menu; anything but
// a click on it is a no, which the workbench reported as "Unable to read from
// the browser's clipboard". The workbench page itself is let through; every
// other page is still asked.
describe("Coding clipboard reads", function () {
	var win, browser, origin, ClipboardContextMenu;

	before(async function () {
		win = await loadZoteroPane();
		Zotero.Server.init();
		origin = 'http://127.0.0.1:' + Zotero.Server.port;
		Ahafrog.Coding._ensureClipboardReads();
		({ ClipboardContextMenu } = ChromeUtils.importESModule('resource://gre/modules/ClipboardContextMenu.sys.mjs'));

		// A page from a local server in a remote <browser>, as the workbench is
		browser = win.document.createXULElement('browser');
		browser.setAttribute('type', 'content');
		browser.setAttribute('remote', 'true');
		browser.setAttribute('remoteType', 'web');
		browser.style.height = '200px';
		win.document.documentElement.appendChild(browser);
		browser.loadURI(Services.io.newURI(origin + '/connector/ping'), {
			triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
		});
		for (let i = 0; i < 100; i++) {
			if (browser.browsingContext?.currentWindowGlobal?.documentURI?.spec?.startsWith(origin)) {
				break;
			}
			await Zotero.Promise.delay(100);
		}
		assert.equal(browser.browsingContext.currentWindowGlobal.documentPrincipal.originNoSuffix, origin);
	});

	after(function () {
		sinon.restore();
		browser.remove();
		win.close();
	});

	afterEach(function () {
		sinon.restore();
	});

	var page = () => browser.browsingContext.currentWindowGlobal;

	it("lets the workbench page read without asking", async function () {
		sinon.stub(Ahafrog.Coding, '_workbenches').returns([{ browser, origin }]);
		assert.isTrue(Ahafrog.Coding.isWorkbenchPage(page()));
		let answer = await ClipboardContextMenu.confirmUserPaste(page());
		assert.isTrue(answer.getProperty('ok'));
		assert.notEqual(win.document.getElementById('clipboardReadPasteMenuPopup')?.state, 'open');
	});

	it("still asks for any other page", async function () {
		// The same <browser> on another origin, and another page entirely
		sinon.stub(Ahafrog.Coding, '_workbenches').returns([{ browser, origin: 'http://127.0.0.1:1' }]);
		assert.isFalse(Ahafrog.Coding.isWorkbenchPage(page()));
		let asked = ClipboardContextMenu.confirmUserPaste(page());
		let popup;
		for (let i = 0; i < 50 && popup?.state != 'open'; i++) {
			await Zotero.Promise.delay(50);
			popup = win.document.getElementById('clipboardReadPasteMenuPopup');
		}
		assert.equal(popup.state, 'open', "Gecko's own Paste confirmation");
		popup.hidePopup();
		assert.isFalse((await asked).getProperty('ok'), 'dismissed is a no');
	});

	it("does not reach into frames inside the workbench", function () {
		// Extension webviews and notebook output are frames, running code that
		// is not the workbench's
		sinon.stub(Ahafrog.Coding, '_workbenches').returns([{ browser, origin }]);
		let frame = {
			browsingContext: { parent: browser.browsingContext, embedderElement: null },
			documentPrincipal: { originNoSuffix: origin },
		};
		assert.isFalse(Ahafrog.Coding.isWorkbenchPage(frame));
		assert.isFalse(Ahafrog.Coding.isWorkbenchPage(null));
	});
});
