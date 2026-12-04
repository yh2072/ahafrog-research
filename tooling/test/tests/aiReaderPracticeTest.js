"use strict";

// Practice exercises are written in the interface language -- all of them,
// cloze sentences and options included, whatever language the paper is in.
describe("Ahafrog.AI.ReaderPractice", function () {
	var stubs = [], sent;

	const ROUND = JSON.stringify({
		title: '测验',
		exercises: [
			{ type: 'flashcard', front: '内部一致性', back: '同一模型多次输出之间的一致程度 (internal consistency)' }
		]
	});

	beforeEach(function () {
		sent = null;
		stubs.push(sinon.stub(Ahafrog.AI.Provider, 'chat').callsFake(async ({ messages }) => {
			sent = messages;
			return ROUND;
		}));
	});

	afterEach(function () {
		for (let s of stubs) {
			s.restore();
		}
		stubs = [];
	});

	it("asks for every exercise in Chinese when the interface is Chinese", async function () {
		stubs.push(sinon.stub(Ahafrog.AF.I18n, 'isChinese').returns(true));
		await Ahafrog.AI.ReaderPractice.generate('LLM outputs exhibit higher internal consistency than annotators.');
		let [system, user] = sent.map(m => m.content);
		assert.notInclude(system, '{LANGUAGE}', 'every placeholder is filled, not only the first');
		assert.include(system, 'cloze sentences and their answers and distractors');
		assert.include(system, 'restated in Simplified Chinese');
		assert.notInclude(system, "text's own language.`", 'cloze is no longer left in the paper language');
		assert.include(user, 'Write every exercise in Simplified Chinese.');
	});

	it("asks for English when the interface is English", async function () {
		stubs.push(sinon.stub(Ahafrog.AF.I18n, 'isChinese').returns(false));
		await Ahafrog.AI.ReaderPractice.generate('Ein kurzer deutscher Text über Kreativität und Gedächtnis.');
		let [system, user] = sent.map(m => m.content);
		assert.notInclude(system, 'Simplified Chinese');
		assert.include(user, 'Write every exercise in English.');
	});
});
