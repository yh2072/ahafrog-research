// Run: node --test src/vs/workbench/contrib/ahafrog/test/learnPure.test.mjs
// Prereq: cd coding && npm run compile
import assert from 'node:assert/strict'
import { test } from 'node:test'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const outCommon = path.resolve(__dirname, '../../../../../../out/vs/workbench/contrib/ahafrog/common')

async function load(name) {
	try {
		return await import(pathToFileURL(path.join(outCommon, name)).href)
	}
	catch (e) {
		throw new Error(`Missing compiled module ${name}. Run: cd coding && npm run compile\n${e}`)
	}
}

test('learnTypes: caps exported', async () => {
	const { MAX_LEARN_NODES } = await load('learnTypes.js')
	assert.equal(MAX_LEARN_NODES, 16)
})

test('learnChunker: splits at top-level defs, keeps line numbers', async () => {
	const { chunkFilesForLearn } = await load('learnChunker.js')
	const text = 'import os\n\ndef alpha():\n    return 1\n\ndef beta():\n    return 2\n'
	const hunks = chunkFilesForLearn([{ path: 'src/model.py', text }], 'node-1')
	assert.equal(hunks.length, 2)
	assert.equal(hunks[0].filePath, 'src/model.py')
	assert.equal(hunks[0].startLine, 3)
	assert.match(hunks[0].code, /def alpha/)
	assert.equal(hunks[1].startLine, 6)
	assert.equal(hunks[0].id, 'node-1-h0')
	assert.equal(hunks[0].status, 'unknown')
	assert.equal(hunks[0].enrichState, 'heuristic')
})

test('learnChunker: file without defs becomes one head hunk', async () => {
	const { chunkFilesForLearn } = await load('learnChunker.js')
	const hunks = chunkFilesForLearn([{ path: 'config.yaml', text: 'lr: 0.1\nepochs: 3\n' }], 'n')
	assert.equal(hunks.length, 1)
	assert.equal(hunks[0].startLine, 1)
})

test('validateCitation: verbatim quote survives, hallucinated quote dies', async () => {
	const { validateCitation } = await load('learnValidate.js')
	const papers = { ABCD1234: '[[page 3]]\nWe minimize the contrastive loss over batches.' }
	const good = validateCitation(
		{ itemKey: 'ABCD1234', pageLabel: '3', quote: 'minimize the contrastive loss', label: 'paper §3' },
		papers
	)
	assert.ok(good)
	assert.equal(good.pageLabel, '3')
	const bad = validateCitation(
		{ itemKey: 'ABCD1234', quote: 'we use a transformer decoder', label: 'paper §3' },
		papers
	)
	assert.equal(bad, null)
	const unknownItem = validateCitation({ itemKey: 'ZZZZ', label: 'x' }, papers)
	assert.equal(unknownItem, null)
	const noQuote = validateCitation({ itemKey: 'ABCD1234', label: 'paper §3' }, papers)
	assert.ok(noQuote)
})

test('parseMapResponse: valid payload round-trips, unknown paths dropped', async () => {
	const { parseMapResponse } = await load('learnMapParse.js')
	const raw = JSON.stringify({
		nodes: [
			{ id: 'core', title: 'Core model', summary: 's', whyRead: 'w', paths: ['src/model.py', 'ghost.py'], paperRefs: [] },
			{ id: 'data', title: 'Data', summary: 's', whyRead: 'w', paths: ['src/data.py'], paperRefs: [] },
		],
		edges: [{ from: 'data', to: 'core' }],
		readingOrder: ['data', 'core'],
	})
	const { payload, error } = parseMapResponse('```json\n' + raw + '\n```', {
		knownPaths: ['src/model.py', 'src/data.py'],
		paperTexts: {},
	})
	assert.equal(error, undefined)
	assert.equal(payload.nodes.length, 2)
	assert.deepEqual(payload.nodes[0].paths, ['src/model.py'])
	assert.deepEqual(payload.readingOrder, ['data', 'core'])
})

test('parseMapResponse: node with no valid paths is dropped, dangling edges pruned', async () => {
	const { parseMapResponse } = await load('learnMapParse.js')
	const raw = JSON.stringify({
		nodes: [
			{ id: 'a', title: 'A', summary: 's', whyRead: 'w', paths: ['real.py'], paperRefs: [] },
			{ id: 'b', title: 'B', summary: 's', whyRead: 'w', paths: ['ghost.py'], paperRefs: [] },
		],
		edges: [{ from: 'a', to: 'b' }],
		readingOrder: ['a', 'b'],
	})
	const { payload } = parseMapResponse(raw, { knownPaths: ['real.py'], paperTexts: {} })
	assert.equal(payload.nodes.length, 1)
	assert.equal(payload.edges.length, 0)
	assert.deepEqual(payload.readingOrder, ['a'])
})

test('parseMapResponse: garbage returns error', async () => {
	const { parseMapResponse } = await load('learnMapParse.js')
	const { payload, error } = parseMapResponse('not json at all', { knownPaths: [], paperTexts: {} })
	assert.equal(payload, null)
	assert.ok(error)
})

test('buildMapPrompt: mentions schema, embeds tree, samples and papers', async () => {
	const { buildMapPrompt } = await load('learnMapPrompt.js')
	const { system, user } = buildMapPrompt({
		dirTree: 'src/\n  model.py',
		samples: [{ path: 'src/model.py', text: 'def f(): pass' }],
		papers: [{ itemKey: 'ABCD1234', title: 'Paper', text: '[[page 1]]\nhello' }],
	})
	assert.match(system, /readingOrder/)
	assert.match(system, /verbatim/i)
	assert.match(user, /src\/model\.py/)
	assert.match(user, /ABCD1234/)
	assert.match(user, /\[\[page 1\]\]/)
})

test('parseEnrichResponse: citations validated and attached with paperTexts', async () => {
	const { parseEnrichResponse } = await load('walkthroughEnrichParse.js')
	const hunks = [{
		id: 'n-h0', filePath: 'a.py', code: 'def f(): pass',
		status: 'unknown', title: '', why: '', enrichState: 'loading',
	}]
	const resp = JSON.stringify([{
		id: 'n-h0', title: 'Loss', why: 'Implements eq 5',
		citations: [
			{ itemKey: 'ABCD1234', pageLabel: '3', quote: 'the contrastive loss', label: 'paper §3' },
			{ itemKey: 'ABCD1234', quote: 'made up nonsense', label: 'bad' },
		],
	}])
	const { hunks: out } = parseEnrichResponse(resp, hunks, {
		paperTexts: { ABCD1234: '[[page 3]]\nWe minimize the contrastive loss.' },
	})
	assert.equal(out[0].citations.length, 1)
	assert.equal(out[0].citations[0].pageLabel, '3')
})

test('parseEnrichResponse: no opts keeps old behavior (no citations field)', async () => {
	const { parseEnrichResponse } = await load('walkthroughEnrichParse.js')
	const hunks = [{
		id: 'h', filePath: null, code: 'x', status: 'unknown', title: '', why: '', enrichState: 'loading',
	}]
	const { hunks: out } = parseEnrichResponse(JSON.stringify([{ id: 'h', title: 't', why: 'w' }]), hunks)
	assert.equal(out[0].citations, undefined)
})

test('buildLearnEnrichPrompt: includes citations schema and papers', async () => {
	const { buildLearnEnrichPrompt } = await load('learnEnrichPrompt.js')
	const { system, user } = buildLearnEnrichPrompt(
		[{ id: 'h', filePath: 'a.py', code: 'def f(): pass', status: 'unknown', title: '', why: '', enrichState: 'heuristic' }],
		[{ itemKey: 'ABCD1234', title: 'P', text: '[[page 1]]\nhi' }],
	)
	assert.match(system, /citations/)
	assert.match(system, /verbatim/i)
	assert.match(user, /ABCD1234/)
})

test('walkthroughToNoteHtml: escapes code, includes files, titles, citations', async () => {
	const { walkthroughToNoteHtml } = await load('learnNoteHtml.js')
	const html = walkthroughToNoteHtml(
		{
			version: 1, walkthroughId: 'w', threadId: 'learn:core', messageIndex: 0,
			createdAt: '2026-07-21T00:00:00Z', dismissed: false, activeStepId: null,
			source: { kind: 'learn', nodeId: 'core' },
			hunks: [{
				id: 'core-h0', filePath: 'src/model.py', startLine: 3, endLine: 9,
				code: 'def f():\n    return a < b', status: 'unknown',
				title: 'Forward pass', why: 'Implements eq 5', enrichState: 'ready',
				citations: [{ itemKey: 'ABCD1234', pageLabel: '3', label: 'paper §3.2' }],
			}],
		},
		{ id: 'core', title: 'Core model', summary: 'The model', whyRead: 'start here', paths: ['src/model.py'], paperRefs: [], status: 'reading' },
	)
	assert.match(html, /Core model/)
	assert.match(html, /Forward pass/)
	assert.match(html, /src\/model\.py:3/)
	assert.match(html, /&lt; b/)
	assert.match(html, /paper §3\.2/)
})

test('learnChunker: caps total hunks and per-hunk chars', async () => {
	const { chunkFilesForLearn } = await load('learnChunker.js')
	const many = Array.from({ length: 20 }, (_, i) => `def f${i}():\n    ` + 'x'.repeat(2000) + '\n').join('\n')
	const hunks = chunkFilesForLearn([{ path: 'big.py', text: many }], 'n')
	assert.ok(hunks.length <= 12)
	assert.ok(hunks.every(h => h.code.length <= 1200))
})
