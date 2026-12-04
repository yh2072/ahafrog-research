// Run: npm test  (node --test --experimental-strip-types)
// 大纲 / Outline: which headings it lists, in what order, which one is being
// read, and what it says -- in both languages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { outlineOf, activeHeading, outlineWords, blocksOf } from '../src/outline.ts';

let n = 0;
const p = (type, text, children = []) => ({ id: `b${++n}`, flavour: 'affine:paragraph', type, text, children });
const page = (...blocks) => ({
	id: 'page', flavour: 'affine:page',
	children: [{ id: 'note', flavour: 'affine:note', children: blocks }],
});

test('lists the headings in document order, Chinese and English alike', () => {
	let doc = page(
		p('h1', '连接组与动力学'),
		p('text', 'Body text is not a heading.'),
		p('h2', 'Methods'),
		p('h3', '结果 Results'),
		p('quote', 'A quote is not one either'),
		p('h2', 'Discussion'),
	);
	assert.deepEqual(outlineOf(doc).map(e => [e.level, e.text]), [
		[1, '连接组与动力学'],
		[2, 'Methods'],
		[3, '结果 Results'],
		[2, 'Discussion'],
	]);
});

test('finds headings nested under other blocks', () => {
	let doc = page(p('text', 'list', [p('h4', 'Nested heading')]));
	assert.deepEqual(outlineOf(doc).map(e => e.text), ['Nested heading']);
});

test('leaves out empty headings and tidies whitespace', () => {
	let doc = page(p('h1', '   '), p('h2', '  Two\n words  '));
	assert.deepEqual(outlineOf(doc).map(e => e.text), ['Two words']);
});

test('an empty note has an empty outline', () => {
	assert.deepEqual(outlineOf(page(p('text', ''))), []);
	assert.deepEqual(outlineOf(page()), []);
	assert.deepEqual(outlineOf(null), []);
});

test('the heading being read is the last one scrolled to', () => {
	assert.equal(activeHeading([]), -1);
	assert.equal(activeHeading([200, 600]), 0, 'none reached yet: the first');
	assert.equal(activeHeading([-300, 10, 400]), 1);
	assert.equal(activeHeading([-900, -500, -20]), 2);
});

test('reads the live store shape', () => {
	let yText = s => ({ toString: () => s });
	let model = {
		id: 'root', flavour: 'affine:page', props: {},
		children: [{
			id: 'n', flavour: 'affine:note', props: {},
			children: [{ id: 'h', flavour: 'affine:paragraph', props: { type: 'h2', text: yText('标题') }, children: [] }],
		}],
	};
	assert.deepEqual(outlineOf(blocksOf(model)), [{ id: 'h', level: 2, text: '标题' }]);
});

test('says it in the app language', () => {
	assert.equal(outlineWords(true).title, '大纲');
	assert.equal(outlineWords(false).title, 'Outline');
	assert.match(outlineWords(true).empty, /一级标题/);
	assert.match(outlineWords(false).empty, /Heading/);
});
