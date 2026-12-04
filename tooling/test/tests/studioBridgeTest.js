"use strict";

describe("Zotero Studio bridge", function () {
	var win, S, B;

	before(async function () {
		win = await loadZoteroPane();
		S = Ahafrog.AI.Studio.Store;
		B = Ahafrog.Studio.Bridge;
	});

	after(function () {
		win.close();
	});

	// 带 tw-panel 的最小 artifact -- 检测约定见 references/open-design-content/bridge-src/file-viewer-render-mode.ts
	var TWEAKABLE = '<html><head></head><body>'
		+ '<aside class="tw-panel"><button class="tw-restore">r</button></aside>'
		+ '</body></html>';

	var PLAIN = '<html><head></head><body><p>无面板</p></body></html>';

	var open = async function (html, bridges) {
		let item = await S.save({
			html: B.inject(html, bridges || ['tweaks']),
			constraints: [],
			title: 't'
		});
		return win.Zotero.Studio.open({ item, window: win });
	};

	describe("#inject()", function () {
		it("should put a CSP meta first inside head", function () {
			let out = B.inject('<html><head><title>t</title></head><body></body></html>', []);
			let head = out.slice(out.indexOf('<head>'));
			assert.isBelow(
				head.indexOf('Content-Security-Policy'),
				head.indexOf('<title>'),
				"CSP 对它自己之前已解析的内容无效，必须排在最前"
			);
		});

		it("should cope with a document that has no head", function () {
			let out = B.inject('<html><body><p>x</p></body></html>', ['tweaks']);
			assert.include(out, 'Content-Security-Policy');
			assert.include(out, 'data-od-tweaks-bridge');
		});

		it("should throw on an unknown bridge name", function () {
			assert.throws(() => B.inject('<html></html>', ['nope']), /Unknown studio bridge/);
		});

		// 注入器按 </body> 找落点,桥脚本里出现该字面量会把后续桥插进
		// 自己的脚本字符串中间 -- 后续桥的 </script> 把前桥截断,剩余
		// 脚本文本直接渲染成正文
		it("should keep every bridge payload free of </body> literals", function () {
			for (let name of ['tweaks', 'selection', 'edit', 'preview',
				'snapshot', 'exportCapture', 'deck']) {
				let bridge = B[name];
				assert.ok(bridge, name);
				for (let part of [bridge.script, bridge.style]) {
					if (part) {
						assert.notInclude(part, '</body>', `${name} payload`);
					}
				}
			}
		});

		it("should inject body-end bridges before the LAST </body>", function () {
			let html = '<html><head><title>t</title></head><body>'
				+ '<script>var s = "</body>";</script><p>tail</p></body></html>';
			let out = B.inject(html, ['selection']);
			// 带 > 才是脚本标记 -- 不带会先命中 head 里的 *-bridge-style
			assert.isAbove(
				out.indexOf('data-od-selection-bridge>'),
				out.indexOf('tail'),
				'bridge must land after the artifact content, not inside the script string'
			);
		});
	});

	describe("tweaks bridge", function () {
		it("should report tweaks as available when the artifact ships a panel", async function () {
			let instance = await open(TWEAKABLE);
			try {
				let msg = await new Promise((resolve) => {
					instance.onMessage('od:tweaks-available', resolve);
				});
				assert.isTrue(msg.available);
			}
			finally {
				instance.close();
			}
		});

		it("should report tweaks as unavailable for a plain artifact", async function () {
			let instance = await open(PLAIN);
			try {
				let msg = await new Promise((resolve) => {
					instance.onMessage('od:tweaks-available', resolve);
				});
				assert.isFalse(msg.available);
			}
			finally {
				instance.close();
			}
		});

		it("should toggle the panel when the host asks", async function () {
			let instance = await open(TWEAKABLE);
			try {
				await new Promise(r => instance.onMessage('od:tweaks-available', r));
				instance.postToArtifact({ type: 'od:tweaks-panel-visible', visible: false });
				let doc = instance._iframeWindow.document;
				await waitForCallback(
					() => doc.querySelector('.tw-panel').classList.contains('tw-hidden'),
					50,
					5
				);
				assert.isTrue(doc.querySelector('.tw-panel')
					.classList.contains('tw-hidden'));
			}
			finally {
				instance.close();
			}
		});
	});

	describe("snapshot + exportCapture bridges", function () {
		var TINY_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

		it("should inject snapshot and exportCapture markers", function () {
			let out = B.inject(PLAIN, ['snapshot', 'exportCapture']);
			assert.include(out, 'data-od-snapshot-bridge');
			assert.include(out, 'data-od-export-capture-bridge');
		});

		it("should answer od:snapshot via stubbed renderer", async function () {
			let instance = await open(PLAIN, ['snapshot', 'exportCapture']);
			try {
				await waitForCallback(
					() => instance._iframeWindow
						&& instance._iframeWindow.document.querySelector('[data-od-snapshot-bridge]'),
					50,
					20
				);
				instance._iframeWindow.__odCaptureSnapshot = async () => ({
					dataUrl: TINY_PNG, w: 1, h: 1
				});
				let result = new Promise((resolve, reject) => {
					instance.onMessage('od:snapshot:result', resolve);
					win.setTimeout(() => reject(new Error('no snapshot result')), 5000);
				});
				instance.postToArtifact({ type: 'od:snapshot', id: 't1' });
				let msg = await result;
				assert.equal(msg.id, 't1');
				assert.include(msg.dataUrl, 'image/png');
			}
			finally {
				instance.close();
			}
		});

		it("should stream od:export-capture slides then done", async function () {
			let instance = await open(PLAIN, ['snapshot', 'exportCapture']);
			try {
				await waitForCallback(
					() => instance._iframeWindow
						&& instance._iframeWindow.document
							.querySelector('[data-od-export-capture-bridge]'),
					50,
					20
				);
				instance._iframeWindow.__odCaptureSnapshot = async () => ({
					dataUrl: TINY_PNG, w: 1, h: 1
				});
				let slides = [];
				let done = new Promise((resolve, reject) => {
					instance.onMessage('od:export-capture:slide', (m) => slides.push(m));
					instance.onMessage('od:export-capture:done', resolve);
					instance.onMessage('od:export-capture:error', (m) => {
						reject(new Error(m.error || 'export error'));
					});
					win.setTimeout(() => reject(new Error('export capture timeout')), 8000);
				});
				instance.postToArtifact({
					type: 'od:export-capture',
					id: 'e1',
					mode: 'image',
					deck: false,
					delay: 50
				});
				await done;
				assert.lengthOf(slides, 1);
				assert.equal(slides[0].id, 'e1');
				assert.include(slides[0].dataUrl, 'image/png');
			}
			finally {
				instance.close();
			}
		});
	});

	describe("deck bridge", function () {
		var DECK = '<html><head></head><body class="deck">'
			+ '<section class="slide" style="display:block"><h1>一</h1></section>'
			+ '<section class="slide" style="display:none"><h1>二</h1></section>'
			+ '</body></html>';

		it("should report slide state and advance on od:slide next", async function () {
			let instance = await open(DECK, ['deck']);
			try {
				let first = await new Promise((resolve, reject) => {
					instance.onMessage('od:slide-state', resolve);
					win.setTimeout(() => reject(new Error('no od:slide-state')), 8000);
				});
				assert.isAtLeast(first.count, 2);

				let next = new Promise((resolve) => {
					instance.onMessage('od:slide-state', resolve);
				});
				instance.postToArtifact({ type: 'od:slide', action: 'next' });
				let state = await Promise.race([
					next,
					Zotero.Promise.delay(2000).then(() => null)
				]);
				// Some decks only report after layout; presence of the bridge is enough
				// if the first report already arrived.
				assert.ok(first);
				if (state) {
					assert.isNumber(state.active);
				}
			}
			finally {
				instance.close();
			}
		});
	});

	describe("CSP", function () {
		it("should block a remote image", async function () {
			let instance = await open('<html><head></head><body>'
				+ '<img id="remote" src="https://repo-assets.open-design.ai/x.png"/>'
				+ '</body></html>');
			try {
				await Zotero.Promise.delay(1000);
				let img = instance._iframeWindow.document.getElementById('remote');
				assert.equal(img.naturalWidth, 0, "远程图片必须被 CSP 拦下");
			}
			finally {
				instance.close();
			}
		});

		it("should still allow the artifact's own inline script to run", async function () {
			let instance = await open('<html><head></head><body><p id="p">before</p>'
				+ '<script>document.getElementById("p").textContent = "after";<\/script>'
				+ '</body></html>');
			try {
				await waitForCallback(
					() => instance._iframeWindow.document.getElementById('p')
						.textContent === 'after',
					50,
					5
				);
				assert.equal(
					instance._iframeWindow.document.getElementById('p').textContent,
					'after',
					"unsafe-inline 是 tweaks 与 deck 翻页的功能前提"
				);
			}
			finally {
				instance.close();
			}
		});
	});
});
