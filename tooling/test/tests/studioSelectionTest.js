"use strict";

describe("Zotero Studio selection bridge", function () {
	var win, S, B;

	before(async function () {
		win = await loadZoteroPane();
		S = Ahafrog.AI.Studio.Store;
		B = Ahafrog.Studio.Bridge;
	});

	after(function () {
		win.close();
	});

	var ARTIFACT = '<html><head></head><body>'
		+ '<h2 data-od-id="title-1" class="slide-title big">标题</h2>'
		+ '<p>这是一段足够长的正文，用来让结构选择器回退路径有东西可指。</p>'
		+ '</body></html>';

	// 真实点击无法跨 chrome/content 边界模拟（editorInstance.js:101），
	// 所以从桥导出的测试钩子驱动
	var openAndSelect = async function (html, selector) {
		let item = await S.save({
			html: B.inject(html, ['selection']),
			constraints: [],
			title: 't'
		});
		let instance = await win.Zotero.Studio.open({ item, window: win });
		instance.postToArtifact({ type: 'od:comment-mode', enabled: true, mode: 'picker' });
		await Zotero.Promise.delay(150);
		let got = new Promise((resolve, reject) => {
			instance.onMessage('od:comment-target', resolve);
			win.setTimeout(() => reject(new Error('no od:comment-target')), 8000);
		});
		let el = instance._iframeWindow.document.querySelector(selector);
		assert.ok(el, `未找到 ${selector}`);
		// 必须穿透 Xray：chrome 代码看到的是内容窗口的 Xray 视图，
		// 内容脚本挂在 window 上的 expando 属性在那个视图里不可见
		Cu.waiveXrays(instance._iframeWindow).__odSelectForTest(el);
		let msg = await got;
		return { instance, msg };
	};

	it("should prefer data-od-id as the element identity", async function () {
		let { instance, msg } = await openAndSelect(ARTIFACT, 'h2');
		try {
			assert.equal(msg.elementId, 'title-1');
			assert.equal(msg.selector, '[data-od-id="title-1"]');
		}
		finally {
			instance.close();
		}
	});

	it("should build a label from tag plus the first two classes", async function () {
		let { instance, msg } = await openAndSelect(ARTIFACT, 'h2');
		try {
			assert.equal(msg.label, 'h2.slide-title.big');
		}
		finally {
			instance.close();
		}
	});

	it("should fall back to a structural selector when data-od-id is absent", async function () {
		let { instance, msg } = await openAndSelect(ARTIFACT, 'p');
		try {
			assert.match(msg.elementId, /^dom:/);
			assert.isString(msg.selector);
			assert.isNotEmpty(msg.selector);
		}
		finally {
			instance.close();
		}
	});

	it("should carry position and computed style", async function () {
		let { instance, msg } = await openAndSelect(ARTIFACT, 'h2');
		try {
			assert.containsAllKeys(msg.position, ['x', 'y', 'width', 'height']);
			assert.containsAllKeys(msg.style, ['color', 'fontSize', 'lineHeight']);
			assert.isAbove(msg.position.width, 0);
		}
		finally {
			instance.close();
		}
	});

	it("should truncate text at 160 characters", async function () {
		let long = '甲'.repeat(400);
		let { instance, msg } = await openAndSelect(
			`<html><head></head><body><h2 data-od-id="t">${long}</h2></body></html>`, 'h2');
		try {
			assert.isAtMost(msg.text.length, 160);
		}
		finally {
			instance.close();
		}
	});

	// 上游手误修正的回归：/\s+/ 若写成单反斜杠会变成 /s+/，把字母 s 换掉
	it("should collapse whitespace rather than the letter s", async function () {
		let { instance, msg } = await openAndSelect(
			'<html><head></head><body>'
			+ '<h2 data-od-id="t">less    stress   somewhere</h2></body></html>', 'h2');
		try {
			assert.equal(msg.text, 'less stress somewhere');
		}
		finally {
			instance.close();
		}
	});

	it("should carry only the opening tag in htmlHint", async function () {
		let { instance, msg } = await openAndSelect(ARTIFACT, 'h2');
		try {
			assert.match(msg.htmlHint, /^<h2 /);
			assert.notInclude(msg.htmlHint, '标题');
		}
		finally {
			instance.close();
		}
	});
});
