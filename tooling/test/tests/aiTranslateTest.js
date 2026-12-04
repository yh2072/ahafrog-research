"use strict";

// In-place translation of a selected passage. The reader hands text over and
// gets a translation back; everything model-facing lives here.
describe("Ahafrog.AI.Translate", function () {
	var TR = () => Ahafrog.AI.Translate;
	var chatStub;

	afterEach(function () {
		chatStub?.restore();
		chatStub = null;
		TR().clearCache();
	});

	function stubChat(answer) {
		chatStub = sinon.stub(Ahafrog.AI.Provider, 'chat').resolves(answer);
	}

	it("should translate a passage", async function () {
		stubChat('注意力影响选择。');
		let out = await TR().translate('Attention shapes choice.', { to: 'zh-CN' });
		assert.equal(out.text, '注意力影响选择。');
	});

	it("should reuse a cached translation rather than paying twice", async function () {
		stubChat('缓存的译文。');
		await TR().translate('Same passage.', { to: 'zh-CN' });
		let second = await TR().translate('Same passage.', { to: 'zh-CN' });
		assert.equal(chatStub.callCount, 1, 'the same passage must not be billed twice');
		assert.equal(second.text, '缓存的译文。');
		assert.isTrue(second.cached);
	});

	it("should not confuse two target languages", async function () {
		let calls = 0;
		chatStub = sinon.stub(Ahafrog.AI.Provider, 'chat').callsFake(async () => `out${++calls}`);
		let zh = await TR().translate('One passage.', { to: 'zh-CN' });
		let ja = await TR().translate('One passage.', { to: 'ja' });
		assert.notEqual(zh.text, ja.text, 'the cache key must include the language');
	});

	it("should default to the interface language", async function () {
		stubChat('ok');
		await TR().translate('Some text.');
		let prompt = chatStub.firstCall.args[0].messages
			.map(m => m.content).join('\n');
		assert.include(prompt, Zotero.locale.split('-')[0]);
	});

	it("should refuse an empty selection", async function () {
		let error;
		try {
			await TR().translate('   ');
		}
		catch (e) {
			error = e;
		}
		assert.ok(error, 'nothing to translate should say so, not call the model');
	});

	it("should cap how much text one request may carry", async function () {
		// A user can select an entire chapter. Sending it verbatim is a
		// surprise bill and often a context-limit error
		stubChat('ok');
		let huge = 'word '.repeat(20000);
		await TR().translate(huge, { to: 'zh-CN' });
		let sent = chatStub.firstCall.args[0].messages.map(m => m.content).join('');
		assert.isBelow(sent.length, huge.length, 'an oversized selection should be trimmed');
	});

	it("should report truncation rather than hide it", async function () {
		stubChat('ok');
		let huge = 'word '.repeat(20000);
		let out = await TR().translate(huge, { to: 'zh-CN' });
		assert.isTrue(out.truncated,
			'a silently shortened translation looks like a bad translation');
	});

	it("should surface a provider failure", async function () {
		chatStub = sinon.stub(Ahafrog.AI.Provider, 'chat').rejects(new Error('provider down'));
		let error;
		try {
			await TR().translate('Text.', { to: 'zh-CN' });
		}
		catch (e) {
			error = e;
		}
		assert.ok(error);
		assert.include(error.message, 'provider down');
	});
});
