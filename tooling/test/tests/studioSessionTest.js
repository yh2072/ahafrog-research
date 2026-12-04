"use strict";

describe("Ahafrog.AI.Studio.Session", function () {
	var win, S, C, stub;

	before(async function () {
		win = await loadZoteroPane();
		S = Ahafrog.AI.Studio.Session;
		C = Ahafrog.AI.Studio.Constraints;
	});

	after(function () {
		win.close();
	});

	var page = body => `<!doctype html><html><head><title>t</title></head><body>
<div class="deck-stage" id="deck-stage">
<section class="slide active">${body}</section>
</div>
<nav class="deck-counter"></nav>
</body></html>`;

	beforeEach(function () {
		stub = sinon.stub(Ahafrog.AI.Provider, 'chat')
			.resolves(page('<h2 data-od-id="t1">第一版</h2>'));
	});

	afterEach(function () {
		if (stub) {
			stub.restore();
			stub = null;
		}
	});

	var start = async function () {
		let item = await createDataObject('item', {
			itemType: 'journalArticle', title: '一篇文献'
		});
		return S.start({ items: [item], title: '汇报', window: win });
	};

	it("should render the generated artifact in a studio tab", async function () {
		let session = await start();
		try {
			await waitForCallback(
				() => session.instance._iframeWindow.document.querySelector('h2'),
				50,
				10
			);
			assert.equal(
				session.instance._iframeWindow.document.querySelector('h2').textContent,
				'第一版'
			);
		}
		finally {
			session.close();
		}
	});

	it("should feed the selected items into the prompt", async function () {
		let session = await start();
		try {
			let msgs = stub.firstCall.args[0].messages;
			assert.include(msgs.map(m => m.content).join('\n'), '一篇文献');
		}
		finally {
			session.close();
		}
	});

	it("should inject the bridges into what gets persisted", async function () {
		let session = await start();
		try {
			let loaded = await Ahafrog.AI.Studio.Store.load(session.item);
			assert.include(loaded.html, 'data-od-tweaks-bridge');
			assert.include(loaded.html, 'data-od-selection-bridge');
			assert.include(loaded.html, 'data-od-snapshot-bridge');
			assert.include(loaded.html, 'data-od-export-capture-bridge');
			assert.include(loaded.html, 'data-od-deck-bridge');
			assert.include(loaded.html, 'data-od-preview-bridge');
			assert.include(loaded.html, 'Content-Security-Policy');
		}
		finally {
			session.close();
		}
	});

	it("should load the deck-framework into the prompt for deck kind", async function () {
		let session = await start();
		try {
			assert.equal(session.outputKind, 'deck');
			assert.equal(session.framework, 'deck-framework');
			let msgs = stub.firstCall.args[0].messages;
			assert.include(msgs[0].content, '<html-framework>');
			assert.include(msgs[0].content, '--deck-scale');
		}
		finally {
			session.close();
		}
	});

	it("should inject the core craft pack by default", async function () {
		let session = await start();
		try {
			assert.equal(session.craftPack, 'core');
			let msgs = stub.firstCall.args[0].messages;
			assert.include(msgs[0].content, '<craft>');
			assert.include(msgs[0].content, 'Anti-AI-slop');
		}
		finally {
			session.close();
		}
	});

	it("should allow clearing the craft pack", async function () {
		let session = await start();
		try {
			await session.setCraftPack('none');
			stub.resetHistory();
			await session.regenerate();
			let msgs = stub.firstCall.args[0].messages;
			assert.notInclude(msgs[0].content, '<craft>');
		}
		finally {
			session.close();
		}
	});

	it("should resume an existing artifact without regenerating", async function () {
		let session = await start();
		let item = session.item;
		await session.addConstraint(C.create({
			kind: 'brief', text: '保留我', origin: 'typed'
		}));
		session.close();
		stub.resetHistory();

		let resumed = await S.resume({ item, window: win });
		try {
			assert.isFalse(stub.called, "resume 不得再调模型");
			assert.lengthOf(resumed.constraints, 1);
			assert.equal(resumed.constraints[0].text, '保留我');
			assert.ok(resumed.instance._pane);
		}
		finally {
			resumed.close();
		}
	});

	it("should remove a constraint by id", async function () {
		let session = await start();
		try {
			let c = C.create({ kind: 'brief', text: '删我', origin: 'typed' });
			await session.addConstraint(c);
			await session.removeConstraint(c.id);
			let loaded = await Ahafrog.AI.Studio.Store.load(session.item);
			assert.lengthOf(loaded.constraints, 0);
		}
		finally {
			session.close();
		}
	});

	it("should leave a reloadable attachment behind", async function () {
		let session = await start();
		let item = session.item;
		session.close();
		let loaded = await Ahafrog.AI.Studio.Store.load(item);
		assert.include(loaded.html, '第一版');
	});

	it("should feed constraints into the next generation", async function () {
		let session = await start();
		try {
			await session.addConstraint(C.create({
				kind: 'note', text: '标题改成第二版', origin: 'comment',
				anchor: { elementId: 't1', selector: '[data-od-id="t1"]',
					label: 'h2', slideIndex: 0 }
			}));

			stub.restore();
			stub = sinon.stub(Ahafrog.AI.Provider, 'chat')
				.callsFake(async ({ messages }) => {
					let all = messages.map(m => m.content).join('\n');
					assert.include(all, '标题改成第二版',
						'约束必须出现在重新生成的提示词里');
					assert.include(all, 'change ONLY the elements identified below',
						'有锚点时必须带上硬边界');
					return page('<h2 data-od-id="t1">第二版</h2>');
				});

			await session.regenerate();
			await waitForCallback(
				() => session.instance._iframeWindow.document
					.querySelector('h2').textContent === '第二版',
				50,
				10
			);
			assert.equal(session.instance._iframeWindow.document
				.querySelector('h2').textContent, '第二版');
		}
		finally {
			session.close();
		}
	});

	it("should keep constraints across a regeneration", async function () {
		let session = await start();
		try {
			await session.addConstraint(C.create({
				kind: 'style', text: 'h2 的行高为 1.2', origin: 'promoted',
				anchor: { elementId: 't1', selector: '[data-od-id="t1"]',
					label: 'h2', slideIndex: 0 }
			}));
			await session.regenerate();
			let loaded = await Ahafrog.AI.Studio.Store.load(session.item);
			assert.lengthOf(loaded.constraints, 1);
			assert.equal(loaded.constraints[0].text, 'h2 的行高为 1.2');
			assert.isNotNull(loaded.constraints[0].anchor, "元素还在，锚点应保留");
		}
		finally {
			session.close();
		}
	});

	it("should orphan a constraint whose element the model dropped", async function () {
		let session = await start();
		try {
			await session.addConstraint(C.create({
				kind: 'note', text: '别丢了我', origin: 'comment',
				anchor: { elementId: 't1', selector: '[data-od-id="t1"]',
					label: 'h2', slideIndex: 0 }
			}));

			stub.restore();
			// 模型换了个 id，旧锚点就指不到了
			stub = sinon.stub(Ahafrog.AI.Provider, 'chat')
				.resolves(page('<h2 data-od-id="totally-different">x</h2>'));

			await session.regenerate();
			let loaded = await Ahafrog.AI.Studio.Store.load(session.item);
			assert.lengthOf(loaded.constraints, 1, "不得丢弃");
			assert.isNull(loaded.constraints[0].anchor);
			assert.isTrue(loaded.constraints[0].orphaned);
			assert.equal(loaded.constraints[0].text, '别丢了我');
		}
		finally {
			session.close();
		}
	});

	it("should open the skeleton stage before generate and save the final after", async function () {
		let item = await createDataObject('item', {
			itemType: 'journalArticle', title: '一篇文献'
		});
		let stages = [];
		let session = await S.start({
			items: [item],
			title: '汇报',
			window: win,
			onProgress: (s) => stages.push(s)
		});
		try {
			assert.include(stages, 'open');
			assert.include(stages, 'generate');
			assert.include(stages, 'save');
			assert.isBelow(
				stages.indexOf('open'),
				stages.indexOf('generate'),
				'skeleton must open before the model runs'
			);
			assert.isBelow(
				stages.indexOf('generate'),
				stages.indexOf('save'),
				'final save follows generate'
			);
			let loaded = await Ahafrog.AI.Studio.Store.load(session.item);
			assert.include(loaded.html, '第一版');
			assert.include(loaded.html, 'deck-stage');
			let meta = await Ahafrog.AI.Studio.Store.loadMeta(session.item);
			assert.equal(meta.skill, 'deck-swiss-international');
		}
		finally {
			session.close();
		}
	});

	it("should restore catalog fields from studio-meta on resume", async function () {
		let session = await start();
		let item = session.item;
		assert.equal(session.skill, 'deck-swiss-international');
		session.close();
		stub.resetHistory();

		let resumed = await S.resume({ item, window: win });
		try {
			assert.equal(resumed.skill, 'deck-swiss-international');
			assert.equal(resumed.framework, 'deck-framework');
			assert.equal(resumed.outputKind, 'deck');
			assert.isFalse(stub.called);
		}
		finally {
			resumed.close();
		}
	});

	var pages = bodies => `<!doctype html><html><head><title>t</title></head><body>
<div class="deck-stage" id="deck-stage">
${bodies.map((b, i) => `<section class="slide${i === 0 ? ' active' : ''}" data-od-id="p${i}">${b}</section>`).join('\n')}
</div>
<nav class="deck-counter"></nav>
</body></html>`;

	describe("patch editing", function () {
		var startMulti = async function () {
			stub.restore();
			stub = sinon.stub(Ahafrog.AI.Provider, 'chat')
				.resolves(pages(['<h2>甲</h2>', '<h2>乙</h2>', '<h2>丙</h2>']));
			let session = await start();
			stub.resetHistory();
			return session;
		};

		it("should patch only the routed slide on a chat edit", async function () {
			let session = await startMulti();
			try {
				stub.onCall(0).resolves('{"mode":"patch","slides":[1]}');
				stub.onCall(1).resolves(
					'<section class="slide" data-od-id="p1"><h2>乙改</h2></section>');
				let result = await session.edit({ text: '第二页标题加个"改"字' });
				assert.deepEqual(result, { mode: 'patch', slides: [1] });
				assert.equal(stub.callCount, 2);
				let loaded = await Ahafrog.AI.Studio.Store.load(session.item);
				assert.include(loaded.html, '乙改');
				assert.include(loaded.html, '甲');
				assert.include(loaded.html, '丙');
				// 消息进了约束列表 -- 全量重生时仍会回放
				assert.ok(session.constraints.some(
					c => c.kind === 'brief' && c.text.includes('加个')));
			}
			finally {
				session.close();
			}
		});

		it("should fall back to full regenerate when the route says full", async function () {
			let session = await startMulti();
			try {
				stub.onCall(0).resolves('{"mode":"full"}');
				stub.onCall(1).resolves(pages(['<h2>全新</h2>']));
				let result = await session.edit({ text: '整体换成深色主题' });
				assert.deepEqual(result, { mode: 'full' });
				let loaded = await Ahafrog.AI.Studio.Store.load(session.item);
				assert.include(loaded.html, '全新');
			}
			finally {
				session.close();
			}
		});

		it("should fall back to full when the patch is unusable", async function () {
			let session = await startMulti();
			try {
				stub.onCall(0).resolves('{"mode":"patch","slides":[1]}');
				stub.onCall(1).resolves('抱歉，这是散文不是 section');
				stub.onCall(2).resolves(pages(['<h2>兜底</h2>']));
				let result = await session.edit({ text: '第二页改一下' });
				assert.deepEqual(result, { mode: 'full' });
				assert.equal(stub.callCount, 3);
				let loaded = await Ahafrog.AI.Studio.Store.load(session.item);
				assert.include(loaded.html, '兜底');
			}
			finally {
				session.close();
			}
		});

		it("should patch the anchored slide for a committed style edit", async function () {
			let session = await startMulti();
			try {
				stub.onCall(0).resolves(
					'<section class="slide" data-od-id="p2"><h2 style="color:#333">丙改色</h2></section>');
				let c = Ahafrog.AI.Studio.Collectors.fromStyleEdit({
					elementId: 'p2',
					selector: '[data-od-id="p2"]',
					label: 'h2',
					slideIndex: 2
				}, 'color', '#333');
				let result = await session.applyAnchored(c);
				assert.deepEqual(result, { mode: 'patch', slides: [2] });
				// 锚定约束 → 不经路由,直接一次补丁调用
				assert.equal(stub.callCount, 1);
				let loaded = await Ahafrog.AI.Studio.Store.load(session.item);
				assert.include(loaded.html, '丙改色');
			}
			finally {
				session.close();
			}
		});

		it("should persist chat history and restore it on resume", async function () {
			let session = await startMulti();
			try {
				stub.onCall(0).resolves('{"mode":"patch","slides":[1]}');
				stub.onCall(1).resolves(
					'<section class="slide" data-od-id="p1"><h2>乙改</h2></section>');
				await session.edit({ text: '第二页改标题' });
				let saved = await Ahafrog.AI.Studio.Store.loadChat(session.item);
				assert.ok(saved.some(e => e.role === 'user' && e.text === '第二页改标题'));
				assert.ok(saved.some(e => e.event === 'patched'));

				let item = session.item;
				session.close();
				let resumed = await S.resume({ item, window: win });
				try {
					assert.ok(resumed.chatLog.some(
						e => e.role === 'user' && e.text === '第二页改标题'));
				}
				finally {
					resumed.close();
				}
			}
			finally {
				session.close();
			}
		});

		it("should only record an anchored constraint without slideIndex", async function () {
			let session = await startMulti();
			try {
				let c = Ahafrog.AI.Studio.Collectors.fromComment({
					elementId: 'p0', selector: 'x', label: 'y', slideIndex: undefined
				}, '整体再紧凑一点');
				let result = await session.applyAnchored(c);
				assert.equal(result.mode, 'recorded');
				assert.equal(stub.callCount, 0);
			}
			finally {
				session.close();
			}
		});
	});

	describe("overflow audit", function () {
		var startTwoPages = async function () {
			stub.restore();
			stub = sinon.stub(Ahafrog.AI.Provider, 'chat')
				.resolves(pages(['<h2>甲</h2>', '<h2>乙</h2>']));
			let session = await start();
			stub.resetHistory();
			return session;
		};

		it("should patch overflowing slides and drop the audit constraints on success", async function () {
			let session = await startTwoPages();
			try {
				sinon.stub(session, 'audit').resolves([
					{ index: 0, overflowY: 0, overflowX: 0 },
					{ index: 1, overflowY: 300, overflowX: 0 }
				]);
				stub.onCall(0).resolves(
					'<section class="slide" data-od-id="p1"><h2>乙紧凑</h2></section>');
				let result = await session.auditAndRepair();
				assert.deepEqual(result, { issues: 1, repaired: true });
				let loaded = await Ahafrog.AI.Studio.Store.load(session.item);
				assert.include(loaded.html, '乙紧凑');
				assert.isFalse(session.constraints.some(c => c.origin === 'audit'));
			}
			finally {
				session.close();
			}
		});

		it("should keep the audit constraint when the repair patch fails", async function () {
			let session = await startTwoPages();
			try {
				sinon.stub(session, 'audit').resolves([
					{ index: 1, overflowY: 300, overflowX: 0 }
				]);
				stub.resolves('这不是 section');
				let result = await session.auditAndRepair();
				assert.deepEqual(result, { issues: 1, repaired: false });
				assert.ok(session.constraints.some(c => c.origin === 'audit'));
			}
			finally {
				session.close();
			}
		});

		it("should be a no-op for clean decks", async function () {
			let session = await startTwoPages();
			try {
				sinon.stub(session, 'audit').resolves([
					{ index: 0, overflowY: 0, overflowX: 0 }
				]);
				let result = await session.auditAndRepair();
				assert.deepEqual(result, { issues: 0, repaired: false });
				assert.equal(stub.callCount, 0);
			}
			finally {
				session.close();
			}
		});

		it("should repair column heading collisions without stage overflow", async function () {
			let session = await startTwoPages();
			try {
				sinon.stub(session, 'audit').resolves([
					{
						index: 0,
						overflowY: 0,
						overflowX: 0,
						collisions: [
							{ label: 'h2.col-title:FORAGINGMEMORY', overflowX: 42 }
						]
					}
				]);
				stub.onCall(0).resolves(
					'<section class="slide" data-od-id="p0"><h2>Foraging</h2></section>');
				let result = await session.auditAndRepair();
				assert.deepEqual(result, { issues: 1, repaired: true });
				let patchCall = stub.getCall(0);
				assert.include(
					patchCall.args[0].messages.map(m => m.content).join('\n'),
					'letter-spacing');
				assert.include(
					patchCall.args[0].messages.map(m => m.content).join('\n'),
					'列标题');
			}
			finally {
				session.close();
			}
		});
	});

	describe("repair loop", function () {
		it("should repair a truncated response and keep the repaired document", async function () {
			stub.restore();
			stub = sinon.stub(Ahafrog.AI.Provider, 'chat');
			// 第一次：截断输出；第二次（修复）：完整文档
			stub.onCall(0).resolves('<!doctype html><html><head><title>t</title></head><body><div class="deck-stage" id="deck-stage"><section class="slide active"><h2 data-od-id="t1">半截');
			stub.onCall(1).resolves(page('<h2 data-od-id="t1">修好了</h2>'));
			let session = await start();
			try {
				assert.equal(stub.callCount, 2);
				let repairMsgs = stub.secondCall.args[0].messages;
				assert.include(repairMsgs.map(m => m.content).join('\n'), 'truncated');
				let loaded = await Ahafrog.AI.Studio.Store.load(session.item);
				assert.include(loaded.html, '修好了');
			}
			finally {
				session.close();
			}
		});

		it("should feed validation errors back to the model once", async function () {
			stub.restore();
			stub = sinon.stub(Ahafrog.AI.Provider, 'chat');
			// 缺 deck-stage → 校验失败 → 修复
			stub.onCall(0).resolves('<!doctype html><html><head><title>t</title></head><body><p>没有舞台</p></body></html>');
			stub.onCall(1).resolves(page('<h2 data-od-id="t1">修好了</h2>'));
			let session = await start();
			try {
				assert.equal(stub.callCount, 2);
				assert.include(
					stub.secondCall.args[0].messages.map(m => m.content).join('\n'),
					'deck-stage'
				);
			}
			finally {
				session.close();
			}
		});

		it("should reject when the repair attempt is still invalid", async function () {
			stub.restore();
			stub = sinon.stub(Ahafrog.AI.Provider, 'chat')
				.resolves('<!doctype html><html><head><title>t</title></head><body><p>还是没有舞台</p></body></html>');
			let thrown;
			try {
				let session = await start();
				session.close();
			}
			catch (e) {
				thrown = e;
			}
			assert.ok(thrown);
			assert.include(String(thrown.message), 'failed validation');
			assert.equal(stub.callCount, 2);
		});

		it("should retry once on a transient failure", async function () {
			stub.restore();
			stub = sinon.stub(Ahafrog.AI.Provider, 'chat');
			stub.onCall(0).rejects(new Error('socket hang up'));
			stub.onCall(1).resolves(page('<h2 data-od-id="t1">重试成功</h2>'));
			let session = await start();
			try {
				assert.equal(stub.callCount, 2);
			}
			finally {
				session.close();
			}
		});

		it("should not retry on a 4xx provider error", async function () {
			stub.restore();
			let err = new Ahafrog.AI.Provider.Error('bad key');
			err.status = 401;
			stub = sinon.stub(Ahafrog.AI.Provider, 'chat').rejects(err);
			let thrown;
			try {
				await start();
			}
			catch (e) {
				thrown = e;
			}
			assert.equal(thrown, err);
			assert.equal(stub.callCount, 1);
		});
	});

	describe("abort", function () {
		var hangingStub = function () {
			stub.restore();
			stub = sinon.stub(Ahafrog.AI.Provider, 'chat')
				.callsFake(({ signal }) => new Promise((resolve, reject) => {
					signal.addEventListener('abort', () => {
						let err = new Error('Aborted');
						err.name = 'AbortError';
						reject(err);
					});
				}));
		};

		it("should abort an in-flight regenerate via abort()", async function () {
			let session = await start();
			try {
				hangingStub();
				let promise = session.regenerate();
				await waitForCallback(() => stub.called, 10, 5);
				session.abort();
				let thrown;
				try {
					await promise;
				}
				catch (e) {
					thrown = e;
				}
				assert.equal(thrown && thrown.name, 'AbortError');
			}
			finally {
				session.close();
			}
		});

		it("should abort the in-flight run when the session closes", async function () {
			let session = await start();
			hangingStub();
			let promise = session.regenerate();
			await waitForCallback(() => stub.called, 10, 5);
			session.close();
			let thrown;
			try {
				await promise;
			}
			catch (e) {
				thrown = e;
			}
			assert.equal(thrown && thrown.name, 'AbortError');
		});

		it("should pass an AbortSignal to the provider", async function () {
			let session = await start();
			try {
				let signal = stub.firstCall.args[0].signal;
				assert.ok(signal);
				assert.isFunction(signal.addEventListener);
				assert.isFalse(signal.aborted);
			}
			finally {
				session.close();
			}
		});
	});

	it("should forward onToken during regenerate", async function () {
		let session = await start();
		try {
			let seen = 0;
			stub.restore();
			stub = sinon.stub(Ahafrog.AI.Provider, 'chat').callsFake(async ({ onToken }) => {
				if (onToken) {
					onToken('hello');
				}
				return page('<h2 data-od-id="t1">第二版</h2>');
			});
			await session.regenerate({
				onToken: () => { seen++; }
			});
			assert.isAbove(seen, 0);
		}
		finally {
			session.close();
		}
	});
});
