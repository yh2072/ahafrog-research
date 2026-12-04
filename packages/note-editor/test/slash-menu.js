import { expect } from 'chai';
import { JSDOM } from 'jsdom';

let schema, EditorState, TextSelection;
let getSlashContext, filterItems, groupItems, SLASH_MENU_ITEMS;

before(async () => {
	let dom = new JSDOM('<!doctype html><html><body></body></html>');
	global.window = dom.window;
	global.document = dom.window.document;
	global.__BUILD__ = 'zotero';
	({ schema } = await import('../src/core/schema/index.js'));
	({ EditorState, TextSelection } = await import('prosemirror-state'));
	({ getSlashContext, filterItems, groupItems } = await import('../src/core/slash-menu/utils.js'));
	({ SLASH_MENU_ITEMS } = await import('../src/core/slash-menu/items.js'));
});

// 造一个光标停在文档末尾的 state
function stateWithText(text, nodeType = 'paragraph') {
	let node = schema.nodes[nodeType].create(null, text ? schema.text(text) : null);
	let doc = schema.nodes.doc.create(null, node);
	let state = EditorState.create({ doc, schema });
	let pos = doc.content.size - 1;
	return state.apply(state.tr.setSelection(TextSelection.create(state.doc, pos)));
}

describe('getSlashContext', () => {
	it('triggers on a bare slash at line start', () => {
		let ctx = getSlashContext(stateWithText('/'));
		expect(ctx).to.not.equal(null);
		expect(ctx.query).to.equal('');
	});

	it('captures the query after the slash', () => {
		expect(getSlashContext(stateWithText('/tab')).query).to.equal('tab');
	});

	it('triggers after a space', () => {
		expect(getSlashContext(stateWithText('hello /ta')).query).to.equal('ta');
	});

	it('triggers after chinese punctuation', () => {
		// 中文写作的主路径 -- 只认 \s 的正则在这里会失败
		expect(getSlashContext(stateWithText('用了这个方法。/表')).query).to.equal('表');
		expect(getSlashContext(stateWithText('第一，/任')).query).to.equal('任');
		expect(getSlashContext(stateWithText('是吗？/公')).query).to.equal('公');
	});

	it('triggers after ascii punctuation', () => {
		expect(getSlashContext(stateWithText('done./ta')).query).to.equal('ta');
	});

	it('does not trigger mid-word (URLs, paths)', () => {
		expect(getSlashContext(stateWithText('https://x'))).to.equal(null);
		expect(getSlashContext(stateWithText('a/b'))).to.equal(null);
	});

	it('does not trigger while a URL is half-typed', () => {
		// "https:/" 是通往 "https://" 的必经中间状态 --
		// 集成测试抓到过这个：ASCII 冒号当初被算作了合法前导标点
		expect(getSlashContext(stateWithText('https:/'))).to.equal(null);
		expect(getSlashContext(stateWithText('file:/'))).to.equal(null);
	});

	it('still triggers after a full-width colon', () => {
		// 全角冒号不出现在 URL 里，中文写作里却常见
		expect(getSlashContext(stateWithText('注意：/表')).query).to.equal('表');
	});

	it('does not trigger on a double slash', () => {
		expect(getSlashContext(stateWithText('//'))).to.equal(null);
	});

	it('closes once a space is typed after the query', () => {
		expect(getSlashContext(stateWithText('/table '))).to.equal(null);
	});

	it('does not trigger inside a code block', () => {
		expect(getSlashContext(stateWithText('/', 'codeBlock'))).to.equal(null);
	});

	it('reports a range covering the slash and the query', () => {
		let ctx = getSlashContext(stateWithText('/tab'));
		expect(ctx.to - ctx.from).to.equal(4);
	});

	it('reports a range of 1 for a bare slash', () => {
		let ctx = getSlashContext(stateWithText('/'));
		expect(ctx.to - ctx.from).to.equal(1);
	});
});

describe('filterItems', () => {
	it('returns everything for an empty query', () => {
		expect(filterItems(SLASH_MENU_ITEMS, '')).to.have.length(SLASH_MENU_ITEMS.length);
	});

	it('matches english aliases by prefix', () => {
		expect(filterItems(SLASH_MENU_ITEMS, 'tab').map(i => i.id)).to.include('table');
	});

	it('matches chinese aliases', () => {
		expect(filterItems(SLASH_MENU_ITEMS, '表格').map(i => i.id)).to.deep.equal(['table']);
	});

	it('matches chinese task aliases', () => {
		expect(filterItems(SLASH_MENU_ITEMS, '任务').map(i => i.id)).to.include('taskList');
	});

	it('preserves table order among multiple hits', () => {
		let ids = filterItems(SLASH_MENU_ITEMS, 'h').map(i => i.id);
		expect(ids.slice(0, 3)).to.deep.equal(['heading1', 'heading2', 'heading3']);
	});

	it('is case insensitive', () => {
		expect(filterItems(SLASH_MENU_ITEMS, 'TAB').map(i => i.id)).to.include('table');
	});

	it('returns nothing for an unmatched query', () => {
		expect(filterItems(SLASH_MENU_ITEMS, 'zzzz')).to.have.length(0);
	});

	it('every item has a unique id and at least one alias', () => {
		let ids = SLASH_MENU_ITEMS.map(i => i.id);
		expect(new Set(ids).size).to.equal(ids.length);
		for (let item of SLASH_MENU_ITEMS) {
			expect(item.aliases.length, item.id).to.be.above(0);
			expect(item.titleKey, item.id).to.be.a('string');
			expect(item.group, item.id).to.match(/^\d+_\w+@\d+$/);
		}
	});
});

describe('groupItems', () => {
	it('partitions contiguous groups in encounter order', () => {
		let sections = groupItems(SLASH_MENU_ITEMS);
		expect(sections.map(s => s.name)).to.deep.equal(['Style', 'List', 'Insert', 'Callout']);
		expect(sections[0].items.map(i => i.id)).to.deep.equal([
			'heading1', 'heading2', 'heading3'
		]);
		expect(sections[1].items.map(i => i.id)).to.deep.equal([
			'bulletList', 'orderedList', 'taskList'
		]);
		expect(sections[2].labelKey).to.equal('note-editor-slash-group-insert');
		expect(sections[3].items.map(i => i.id)).to.deep.equal([
			'calloutWarning', 'calloutTip'
		]);
		expect(sections[3].labelKey).to.equal('note-editor-slash-group-callout');
	});

	it('drops groups that have no remaining items after filter', () => {
		let filtered = filterItems(SLASH_MENU_ITEMS, 'tab');
		let sections = groupItems(filtered);
		expect(sections).to.have.length(1);
		expect(sections[0].name).to.equal('Insert');
		expect(sections[0].items.map(i => i.id)).to.deep.equal(['table']);
	});

	it('returns an empty array for an empty input', () => {
		expect(groupItems([])).to.deep.equal([]);
	});

	it('keeps a flat item count equal to the input length', () => {
		let sections = groupItems(SLASH_MENU_ITEMS);
		let flat = sections.flatMap(s => s.items);
		expect(flat).to.have.length(SLASH_MENU_ITEMS.length);
		expect(flat.map(i => i.id)).to.deep.equal(SLASH_MENU_ITEMS.map(i => i.id));
	});
});
