import assert from 'node:assert/strict'
import test from 'node:test'
import {
	RESEARCH_SUGGESTIONS,
	formatCollapsedProjectLine,
	formatProjectItemLine,
	sliceProjectItemsForExpand,
} from './chatPanelChrome.ts'

test('RESEARCH_SUGGESTIONS are research-oriented', () => {
	assert.deepEqual([...RESEARCH_SUGGESTIONS], [
		'Summarize this collection',
		'Find methods and datasets in these papers',
		'Draft a related-work outline',
	])
})

test('formatCollapsedProjectLine', () => {
	assert.equal(
		formatCollapsedProjectLine({ title: '2026-7', items: new Array(81) }),
		'2026-7 · 81 items',
	)
})

test('formatProjectItemLine omits empty creators/year', () => {
	assert.equal(
		formatProjectItemLine({ title: 'Paper', creators: "D'Ambrogio et al.", year: '2026' }),
		"D'Ambrogio et al. 2026 — Paper",
	)
	assert.equal(
		formatProjectItemLine({ title: 'Solo', creators: '', year: '' }),
		'Solo',
	)
})

test('sliceProjectItemsForExpand', () => {
	const items = [1, 2, 3, 4, 5, 6, 7]
	assert.deepEqual(sliceProjectItemsForExpand(items), { visible: [1, 2, 3, 4, 5], moreCount: 2 })
	assert.deepEqual(sliceProjectItemsForExpand(items.slice(0, 3)), { visible: [1, 2, 3], moreCount: 0 })
})
