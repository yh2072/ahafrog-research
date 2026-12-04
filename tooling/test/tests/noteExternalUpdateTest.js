"use strict";
describe("ahafrog-note external changes", function () {
	this.timeout(120000);
	it("should show a note changed elsewhere while it is open", async function () {
		Zotero.Prefs.set('browser.theme.toolbar-theme', 1, true);
		let win = await loadZoteroPane();
		win.resizeTo(1000, 760);
		let note = new Zotero.Item('note');
		note.setNote('<div data-schema-version="9"><h1>AI: draft</h1><p>…</p></div>');
		await note.saveTx();
		await Zotero.Notes.open(note.id);
		await Zotero.Promise.delay(6000);
		note.setNote("<div class=\"zotero-note znv1\"><div data-schema-version=\"9\"  data-ai-scope=\"%7B%22kind%22%3A%22items%22%2C%22itemKeys%22%3A%5B%22TT6GUDVD%22%5D%2C%22collectionKey%22%3Anull%2C%22name%22%3A%22Reimagining%20research%20papers%20as%20interactive%20and%20reliable%20AI%20agents%22%7D\"><h1>AI: Reimagining research papers as interactive and reliable AI agents</h1><h2>Q</h2><p>\u8fd9\u7bc7\u6587\u7ae0\u7684\u4e3b\u65e8\u662f\u5565</p><h2>A</h2><p>\u8fd9\u7bc7\u6587\u7ae0\u7684\u4e3b\u65e8\u662f\u63d0\u51fa <strong>Paper2Agent</strong> \u6846\u67b6\uff0c\u65e8\u5728\u5c06\u4f20\u7edf\u7684\u9759\u6001\u7814\u7a76\u8bba\u6587\u8f6c\u5316\u4e3a<strong>\u4ea4\u4e92\u5f0f\u3001\u53ef\u9760\u7684 AI \u667a\u80fd\u4f53\uff08AI agents\uff09</strong>\uff0c\u4ece\u800c\u6539\u53d8\u79d1\u5b66\u77e5\u8bc6\u7684\u4f20\u64ad\u4e0e\u590d\u7528\u65b9\u5f0f <a href=\"zotero://select/library/items/TT6GUDVD\">Miao \u7b49 2026</a>\u3002</p><p>\u5177\u4f53\u800c\u8a00\uff0c\u5176\u6838\u5fc3\u4e3b\u5f20\u5305\u62ec\uff1a</p><ol><li><strong>\u4ece\u88ab\u52a8\u6587\u6863\u5230\u4e3b\u52a8\u7cfb\u7edf</strong>\uff1a\u4f20\u7edf\u8bba\u6587\u662f\u88ab\u52a8\u7684\uff0c\u8bfb\u8005\u9700\u8981\u624b\u52a8\u89e3\u6790\u4ee3\u7801\u548c\u6570\u636e\u624d\u80fd\u590d\u7528\u65b9\u6cd5\uff1bPaper2Agent \u901a\u8fc7\u5c06\u8bba\u6587\u7684\u6587\u672c\u3001\u4ee3\u7801\u3001\u6570\u636e\u548c\u6d41\u7a0b\u5c01\u88c5\u4e3a\u6a21\u578b\u4e0a\u4e0b\u6587\u534f\u8bae\uff08MCP\uff09\u670d\u52a1\u5668\uff0c\u4f7f\u8bba\u6587\u6210\u4e3a\u80fd\u591f\u54cd\u5e94\u81ea\u7136\u8bed\u8a00\u67e5\u8be2\u3001\u6267\u884c\u5206\u6790\u5e76\u590d\u73b0\u7ed3\u679c\u7684\u201c\u865a\u62df\u901a\u8baf\u4f5c\u8005\u201d <a href=\"zotero://select/library/items/TT6GUDVD\">Miao \u7b49 2026</a>\u3002</li><li><strong>\u81ea\u52a8\u5316\u6784\u5efa\u4e0e\u53ef\u9760\u6027\u9a8c\u8bc1</strong>\uff1a\u8be5\u6846\u67b6\u901a\u8fc7\u591a\u667a\u80fd\u4f53\u5de5\u4f5c\u6d41\u81ea\u52a8\u63d0\u53d6\u8bba\u6587\u4e2d\u7684\u5de5\u5177\u548c\u73af\u5883\u914d\u7f6e\uff0c\u5e76\u901a\u8fc7\u81ea\u52a8\u5316\u6d4b\u8bd5\u6765\u9a8c\u8bc1\u751f\u6210\u5de5\u5177\u7684\u51c6\u786e\u6027\uff0c\u4ee5\u9632\u6b62\u5927\u6a21\u578b\u4ea7\u751f\u201c\u4ee3\u7801\u5e7b\u89c9\u201d\uff0c\u786e\u4fdd\u7ed3\u679c\u7684\u53ef\u91cd\u590d\u6027 <a href=\"zotero://select/library/items/TT6GUDVD\">Miao \u7b49 2026, Fig. 1 (p. 3)</a>\u3002</li><li><strong>\u652f\u6301\u8de8\u8bba\u6587\u534f\u4f5c\u53d1\u73b0</strong>\uff1a\u6587\u7ae0\u4e0d\u4ec5\u5c55\u793a\u4e86\u5355\u4e2a\u8bba\u6587\u7684\u667a\u80fd\u4f53\u5316\uff0c\u8fd8\u6f14\u793a\u4e86\u591a\u4e2a\u8bba\u6587\u667a\u80fd\u4f53\uff08\u5982 AlphaGenome\u3001scCRISPRi \u548c Perturb-seq\uff09\u53ef\u4ee5\u76f8\u4e92\u8fde\u63a5\uff0c\u7531\u4eba\u7c7b\u79d1\u5b66\u5bb6\u6307\u5bfc\u8fdb\u884c\u8de8\u6570\u636e\u96c6\u7684\u5047\u8bbe\u751f\u6210\u4e0e\u9a8c\u8bc1\uff0c\u4ece\u800c\u52a0\u901f\u79d1\u5b66\u53d1\u73b0 <a href=\"zotero://select/library/items/TT6GUDVD\">Miao \u7b49 2026, Fig. 4 (p. 15)</a>\u3002</li><li><strong>\u8303\u5f0f\u8f6c\u53d8</strong>\uff1a\u4f5c\u8005\u547c\u5401\u5c06\u201c\u667a\u80fd\u4f53\u53ef\u7528\u6027\uff08agent availability\uff09\u201d\u4f5c\u4e3a\u672a\u6765\u79d1\u7814\u53d1\u8868\u7684\u65b0\u6807\u51c6\uff0c\u7c7b\u4f3c\u4e8e\u5f53\u524d\u7684\u6570\u636e\u4e0e\u4ee3\u7801\u53ef\u7528\u6027\u8981\u6c42\uff0c\u4ee5\u4fc3\u8fdb\u66f4\u9ad8\u6548\u7684 AI \u9a71\u52a8\u578b\u79d1\u5b66\u7814\u7a76\u751f\u6001 <a href=\"zotero://select/library/items/TT6GUDVD\">Miao \u7b49 2026</a>\u3002</li></ol><p></p></div></div>");
		await note.saveTx();
		await Zotero.Promise.delay(5000);
		let tab = win.Zotero_Tabs._tabs.find(t => t.data?.itemID == note.id);
		let editor = win.document.querySelector(`#${tab.id} note-editor, #${tab.id} [is="note-editor"]`) || win.document.getElementById(tab.id).querySelector('note-editor');
		let iframe = editor?.querySelector('iframe') || win.document.getElementById(tab.id).querySelector('iframe');
		let idoc = iframe.contentDocument;
		let deep = (root, sel, out = []) => { for (let el of root.querySelectorAll('*')) { if (el.matches(sel)) out.push(el); if (el.shadowRoot) deep(el.shadowRoot, sel, out); } return out; };
		// An AI answer saved into an open note used to leave the tab on the
		// old version: the host never got the legacy update message
		let lists = deep(idoc, 'affine-list');
		assert.lengthOf(lists, 4, 'the four numbered points of the new answer are there');
		win.Zotero_Tabs.close(tab.id);
		Zotero.Prefs.clear('browser.theme.toolbar-theme', true);
		win.close();
	});
});
