"use strict";

// The provenance ledger: append-only events with inputs and outputs, read
// back as lineage and contributions. Each test gets a fresh ledger file.
describe("Ahafrog.AI.Ledger", function () {
	var Ledger, dir;
	const KEY_A = 'AAAAAAAA';
	const KEY_B = 'BBBBBBBB';
	const KEY_N = 'NNNNNNNN';

	before(function () {
		Ledger = Ahafrog.AI.Ledger;
	});

	beforeEach(async function () {
		dir = await getTempDirectory();
		await Ledger.Store.useFile(PathUtils.join(dir, 'ledger-test.sqlite'));
	});

	afterEach(async function () {
		Ledger.identityProvider = null;
		await Ledger.Store.useFile(null);
	});

	describe("references", function () {
		it("accepts the forms the app cites, and nothing else", function () {
			assert.equal(Ledger.ref(`item:${KEY_A}#p12`), `item:${KEY_A}#p12`);
			assert.equal(Ledger.ref(`note:${KEY_N}`), `note:${KEY_N}`);
			assert.equal(Ledger.ref('artifact:abc@3'), 'artifact:abc@3');
			assert.isNull(Ledger.ref('item:short'));
			assert.isNull(Ledger.ref('record:2'), "a chat's per-turn record number is not stable");
			assert.isNull(Ledger.ref('https://example.org'));
		});

		it("writes a database record by database and ID", function () {
			assert.equal(
				Ledger.ref({ source: 'ClinicalTrials.gov', id: 'NCT03634007', title: 't' }),
				'record:ClinicalTrials.gov/NCT03634007'
			);
			assert.equal(Ledger.ref({ source: 'GWAS Catalog', id: '123' }), 'record:GWASCatalog/123');
		});
	});

	describe("record", function () {
		it("writes an event and reads it back with its edges", async function () {
			let id = await Ledger.record({
				actor: Ledger.actors.ai('gpt-x', 'chat-3'),
				action: 'answer',
				inputs: [`item:${KEY_A}#p3`, { source: 'UniProt', id: 'P02649' }],
				outputs: [`note:${KEY_N}`],
				data: { question: 'What does APOE do?' },
				libraryID: 1,
				at: 1000
			});
			assert.match(id, /^[0-9a-f]{64}$/);
			let [event] = await Ledger.Store.get([id]);
			assert.equal(event.actorKind, 'ai');
			assert.equal(event.actor, 'gpt-x@chat-3');
			assert.deepEqual(event.inputs, [`item:${KEY_A}#p3`, 'record:UniProt/P02649']);
			assert.deepEqual(event.outputs, [`note:${KEY_N}`]);
			assert.deepEqual(event.data, { question: 'What does APOE do?' });
		});

		it("gives the same event the same ID, and stores it once", async function () {
			let event = {
				actor: Ledger.actors.human(),
				action: 'edit',
				outputs: [`note:${KEY_N}`],
				at: 5
			};
			let first = await Ledger.record(event);
			let second = await Ledger.record(Object.assign({}, event, { outputs: [`note:${KEY_N}`, `note:${KEY_N}`] }));
			assert.equal(first, second);
			assert.lengthOf(await Ledger.Store.touching([`note:${KEY_N}`]), 1);
		});

		it("names the person through the identity provider, else as local", function () {
			assert.deepEqual(Ledger.actors.human(), { kind: 'human', id: 'local' });
			Ledger.identityProvider = () => 'aha:user-42';
			assert.equal(Ledger.actors.human().id, 'aha:user-42');
			Ledger.identityProvider = () => {
				throw new Error('signed out');
			};
			assert.equal(Ledger.actors.human().id, 'local');
		});

		it("refuses a malformed event without throwing at the caller", async function () {
			assert.isNull(await Ledger.record({ actor: { kind: 'robot', id: 'x' }, action: 'edit' }));
			assert.isNull(await Ledger.record({ actor: Ledger.actors.human(), action: 'Edit!' }));
			assert.isNull(await Ledger.record({
				actor: Ledger.actors.human(), action: 'decide', decision: 'maybe'
			}));
		});

		it("has no way to change or remove an event", function () {
			let methods = Object.keys(Ledger.Store).filter(name => typeof Ledger.Store[name] == 'function');
			assert.sameMembers(methods, ['append', 'producing', 'touching', 'using', 'get', 'close', 'useFile']);
		});
	});

	describe("lineage", function () {
		it("follows outputs back through their inputs, oldest first", async function () {
			// A paper is imported, a model answers from it into a note, and a
			// person edits the note
			await Ledger.record({
				actor: Ledger.actors.source('translator:DOI'), action: 'import',
				outputs: [`item:${KEY_A}`], at: 1
			});
			await Ledger.record({
				actor: Ledger.actors.ai('m', 'v'), action: 'answer',
				inputs: [`item:${KEY_A}`], outputs: [`note:${KEY_N}`], at: 2
			});
			await Ledger.record({
				actor: Ledger.actors.human(), action: 'edit',
				inputs: [`note:${KEY_N}`], outputs: [`note:${KEY_N}`], at: 3
			});
			// Unrelated
			await Ledger.record({
				actor: Ledger.actors.human(), action: 'import', outputs: [`item:${KEY_B}`], at: 4
			});

			let events = await Ledger.lineage(`note:${KEY_N}`);
			assert.deepEqual(events.map(e => e.action), ['import', 'answer', 'edit']);
			assert.deepEqual(events.map(e => e.actorKind), ['source', 'ai', 'human']);
		});

		it("stops at the depth asked for", async function () {
			await Ledger.record({ actor: Ledger.actors.human(), action: 'import', outputs: [`item:${KEY_A}`], at: 1 });
			await Ledger.record({
				actor: Ledger.actors.ai('m', 'v'), action: 'answer',
				inputs: [`item:${KEY_A}`], outputs: [`note:${KEY_N}`], at: 2
			});
			let events = await Ledger.lineage(`note:${KEY_N}`, { depth: 1 });
			assert.deepEqual(events.map(e => e.action), ['answer']);
		});

		it("returns nothing for a reference it does not recognise", async function () {
			assert.deepEqual(await Ledger.lineage('nonsense'), []);
		});
	});

	describe("contributions and decisions", function () {
		it("counts who did what to a set of things", async function () {
			await Ledger.record({
				actor: Ledger.actors.ai('m', 'v'), action: 'screen', inputs: [`item:${KEY_A}`], at: 1
			});
			await Ledger.record({
				actor: Ledger.actors.ai('m', 'v'), action: 'screen', inputs: [`item:${KEY_B}`], at: 2
			});
			await Ledger.record({
				actor: Ledger.actors.human(), action: 'decide', decision: 'reject',
				note: 'animal study', inputs: [`item:${KEY_B}`], at: 3
			});
			let counts = await Ledger.contributions([`item:${KEY_A}`, `item:${KEY_B}`]);
			assert.deepEqual(counts, { human: { decide: 1 }, ai: { screen: 2 }, source: {} });

			let decisions = await Ledger.decisionsFor(`item:${KEY_B}`);
			assert.lengthOf(decisions, 1);
			assert.equal(decisions[0].decision, 'reject');
			assert.equal(decisions[0].note, 'animal study');
		});
	});

	describe("usesOf", function () {
		it("finds what used a paper or any page of it, and nothing else", async function () {
			await Ledger.record({
				actor: Ledger.actors.ai('m', 'v'), action: 'answer',
				inputs: [`item:${KEY_A}#p3`], outputs: [`note:${KEY_N}`], at: 1
			});
			await Ledger.record({
				actor: Ledger.actors.human(), action: 'decide', decision: 'accept',
				inputs: [`item:${KEY_A}`], at: 2
			});
			await Ledger.record({
				actor: Ledger.actors.ai('m', 'v'), action: 'answer',
				inputs: [`item:${KEY_A.slice(0, 7)}Z`], outputs: [`note:${KEY_N}`], at: 3
			});
			// Produced it, did not use it
			await Ledger.record({
				actor: Ledger.actors.human(), action: 'import', outputs: [`item:${KEY_A}`], at: 4
			});
			let uses = await Ledger.usesOf(`item:${KEY_A}`);
			assert.deepEqual(uses.map(e => e.action), ['decide', 'answer']);
		});
	});

	describe("store", function () {
		it("keeps events across a reopen", async function () {
			let path = PathUtils.join(dir, 'ledger-test.sqlite');
			await Ledger.record({ actor: Ledger.actors.human(), action: 'import', outputs: [`item:${KEY_A}`], at: 1 });
			await Ledger.Store.useFile(path);
			assert.lengthOf(await Ledger.Store.producing([`item:${KEY_A}`]), 1);
		});
	});
});
