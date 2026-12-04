"use strict";

// "接着问": the suggested follow-up questions were told to be "in the language
// of the answer". A Chinese reader's answer about an English paper is English
// with a Chinese citation label in it, and the questions came back in French.
// The language is named now. The model is stubbed: no network.
describe("AI chat follow-up question language", function () {
	var item, stub, system;

	beforeEach(async function () {
		item = await createDataObject('item', { title: 'Explainability for LLMs' });
		system = null;
		stub = sinon.stub(Ahafrog.AI.Provider, 'chat').callsFake(async ({ messages }) => {
			system = messages.find(m => m.role === 'system').content;
			return '1. One?\n2. Two?\n3. Three?';
		});
	});

	afterEach(async function () {
		stub.restore();
		await item.eraseTx();
	});

	async function suggestFor(question, answer) {
		let session = new Ahafrog.AI.Chat.Session({
			libraryID: item.libraryID,
			itemIDs: [item.id]
		});
		session.messages = [
			{ role: 'user', content: question },
			{ role: 'assistant', content: answer }
		];
		return session.followUps();
	}

	it("writes Chinese when the reader asked in Chinese, whatever the answer is", async function () {
		let questions = await suggestFor(
			'什么是全局解释？',
			'Global explanations give a holistic view of the model (Zhao 等 2024).'
		);
		assert.lengthOf(questions, 3);
		assert.include(system, 'Simplified Chinese');
	});

	it("does not leave the language to the answer", async function () {
		await suggestFor('什么是全局解释？', 'Global explanations give a holistic view.');
		assert.notInclude(system, 'language of the answer');
	});

	it("follows the question when it is not Chinese, not the answer's language", async function () {
		await suggestFor('What is a global explanation?', 'Les explications globales ...');
		assert.include(system, 'same language as the Question');
		assert.include(system, 'not the language of the Answer');
		assert.notInclude(system, 'Simplified Chinese');
	});

	it("falls back to the app's language when there is no question to follow", async function () {
		let session = new Ahafrog.AI.Chat.Session({
			libraryID: item.libraryID,
			itemIDs: [item.id]
		});
		session.messages = [{ role: 'assistant', content: 'An answer with no question before it.' }];
		await session.followUps();
		let zh = (Zotero.locale || '').startsWith('zh');
		assert.include(system, zh ? 'Simplified Chinese' : 'English');
	});
});
