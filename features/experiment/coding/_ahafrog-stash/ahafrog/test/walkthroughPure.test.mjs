/**
 * Pure walkthrough unit tests — run after `npm run compile` in coding/:
 *   node --test src/vs/workbench/contrib/ahafrog/test/walkthroughPure.test.mjs
 */
import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import test from 'node:test'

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

test('extractHunksFromMessages: fences + File: line', async () => {
	const { extractHunksFromMessages } = await load('walkthroughExtract.js')
	const hunks = extractHunksFromMessages([
		{
			role: 'assistant',
			displayContent: 'Here:\n```python\nFile: train.py\ndef train():\n    pass\n```\n',
		},
	])
	assert.equal(hunks.length, 1)
	assert.equal(hunks[0].filePath, 'train.py')
	assert.equal(hunks[0].status, 'proposed')
	assert.match(hunks[0].code, /def train/)
})

test('extractHunksFromMessages: rewrite_file tool', async () => {
	const { extractHunksFromMessages } = await load('walkthroughExtract.js')
	const hunks = extractHunksFromMessages([
		{
			role: 'tool',
			name: 'rewrite_file',
			type: 'success',
			filePath: '/proj/model.py',
			code: 'class M:\n    pass\n',
		},
	])
	assert.equal(hunks.length, 1)
	assert.equal(hunks[0].filePath, '/proj/model.py')
	assert.equal(hunks[0].status, 'applied')
})

test('applyHeuristics fills title', async () => {
	const { extractHunksFromMessages } = await load('walkthroughExtract.js')
	const { applyHeuristics } = await load('walkthroughHeuristics.js')
	const hunks = applyHeuristics(extractHunksFromMessages([
		{ role: 'assistant', displayContent: '```js\nconst x = 1\n```' },
	]))
	assert.ok(hunks[0].title.includes('const x'))
	assert.equal(hunks[0].enrichState, 'heuristic')
	assert.ok(hunks[0].why.length > 0)
})

test('extract + heuristics: docstring path and title skip banner', async () => {
	const { extractHunksFromMessages } = await load('walkthroughExtract.js')
	const { applyHeuristics } = await load('walkthroughHeuristics.js')
	const hunks = applyHeuristics(extractHunksFromMessages([{
		role: 'assistant',
		displayContent: '```python\n"""hi.py - 一个简单的 Python 问候程序"""\ndef greet(name):\n    print(name)\n```\n',
	}]))
	assert.equal(hunks[0].filePath, 'hi.py')
	assert.match(hunks[0].title, /greet/)
	assert.ok(!hunks[0].title.includes('"""'))
	assert.equal(hunks[0].viz?.kind, 'flow')
})

test('validateFlowSpec rejects oversized / bad edges', async () => {
	const { validateFlowSpec } = await load('walkthroughValidate.js')
	assert.equal(validateFlowSpec({ nodes: [], edges: [] }), null)
	const ok = validateFlowSpec({
		nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }],
		edges: [{ from: 'a', to: 'b' }],
	})
	assert.ok(ok)
	assert.equal(validateFlowSpec({
		nodes: [{ id: 'a', label: 'A' }],
		edges: [{ from: 'a', to: 'missing' }],
	}), null)
})

test('validateAnimateSpec allowlist only', async () => {
	const { validateAnimateSpec } = await load('walkthroughValidate.js')
	assert.ok(validateAnimateSpec({
		scenes: [{ label: 'scan', draw: 'pointer-scan' }],
	}))
	assert.equal(validateAnimateSpec({
		scenes: [{ label: 'bad', draw: 'evil-eval' }],
	}), null)
})

test('parseEnrichResponse merges titles and caps viz', async () => {
	const { parseEnrichResponse } = await load('walkthroughEnrichParse.js')
	const base = [
		{ id: 'h0', filePath: 'a.py', code: 'x', status: 'proposed', title: 't0', why: '', enrichState: 'heuristic' },
		{ id: 'h1', filePath: 'b.py', code: 'y', status: 'proposed', title: 't1', why: '', enrichState: 'heuristic' },
		{ id: 'h2', filePath: 'c.py', code: 'z', status: 'proposed', title: 't2', why: '', enrichState: 'heuristic' },
		{ id: 'h3', filePath: 'd.py', code: 'w', status: 'proposed', title: 't3', why: '', enrichState: 'heuristic' },
	]
	const viz = {
		kind: 'flow',
		spec: {
			nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }],
			edges: [{ from: 'a', to: 'b' }],
		},
	}
	const text = JSON.stringify([
		{ id: 'h0', title: 'One', why: 'why0', viz },
		{ id: 'h1', title: 'Two', why: 'why1', viz },
		{ id: 'h2', title: 'Three', why: 'why2', viz },
		{ id: 'h3', title: 'Four', why: 'why3', viz },
	])
	const { hunks, error } = parseEnrichResponse(text, base)
	assert.equal(error, undefined)
	assert.equal(hunks[0].title, 'One')
	assert.equal(hunks[0].why, 'why0')
	const withViz = hunks.filter(h => h.viz).length
	assert.equal(withViz, 3)
})
