// Run: npm test  (node --test --experimental-strip-types)
// The empty note's hint: it names 问问文库 (Ask your library), in the app's
// language, on the note's only line -- and nowhere else.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { placeholderFor, isOnlyLine } from '../src/placeholder.ts';

// page > note > paragraphs, the shape the engine gives a note
function page(lines) {
	let page = { flavour: 'affine:page', children: [] };
	let note = { flavour: 'affine:note', parent: page, children: [] };
	page.children.push(note);
	for (let i = 0; i < lines; i++) {
		note.children.push({ flavour: 'affine:paragraph', parent: note, props: { type: 'text' } });
	}
	return note.children;
}

test('an empty note points at 问问文库, in Chinese', () => {
	let [only] = page(1);
	assert.equal(isOnlyLine(only), true);
	let hint = placeholderFor('text', isOnlyLine(only), true);
	assert.match(hint, /问问文库/);
	assert.match(hint, /\//, 'and says how to open it');
});

test('an empty note points at Ask your library, in English', () => {
	let hint = placeholderFor('text', true, false);
	assert.match(hint, /Ask your library/);
	assert.match(hint, /'\/'/);
});

test('a note with more than one line keeps the short hint', () => {
	let [first, second] = page(2);
	assert.equal(isOnlyLine(first), false);
	assert.equal(isOnlyLine(second), false);
	assert.equal(placeholderFor('text', false, true), '输入 / 打开命令');
	assert.equal(placeholderFor('text', false, false), "Type '/' for commands");
});

test('headings keep their own placeholder', () => {
	assert.equal(placeholderFor('h1', true, true), 'Heading 1');
	assert.equal(placeholderFor('quote', true, false), '');
});

test('a line outside a note is not an empty note', () => {
	assert.equal(isOnlyLine({ parent: { flavour: 'affine:page', children: [{}] } }), false);
	assert.equal(isOnlyLine(null), false);
});
