import { expect } from 'chai';

// 纯字符串函数，不需要 DOM
import { mapTaskMarkers } from '../src/core/block-decorations/markdown-task.js';

describe('mapTaskMarkers', () => {
	it('maps an unchecked marker', () => {
		expect(mapTaskMarkers('- ☐ write intro')).to.equal('- [ ] write intro');
	});

	it('maps a checked marker', () => {
		expect(mapTaskMarkers('- ☑ done')).to.equal('- [x] done');
	});

	it('maps every line of a list', () => {
		expect(mapTaskMarkers('- ☐ a\n- ☑ b')).to.equal('- [ ] a\n- [x] b');
	});

	it('handles indented nested items', () => {
		expect(mapTaskMarkers('  - ☐ nested')).to.equal('  - [ ] nested');
	});

	it('handles asterisk and plus bullets', () => {
		expect(mapTaskMarkers('* ☐ star')).to.equal('* [ ] star');
		expect(mapTaskMarkers('+ ☑ plus')).to.equal('+ [x] plus');
	});

	it('leaves plain list items alone', () => {
		expect(mapTaskMarkers('- plain')).to.equal('- plain');
	});

	it('leaves a checkbox character in prose alone', () => {
		// 只有列表项前缀后面的复选框才该被替换
		expect(mapTaskMarkers('the ☐ symbol')).to.equal('the ☐ symbol');
	});

	it('leaves a checkbox mid-item alone', () => {
		expect(mapTaskMarkers('- see ☐ here')).to.equal('- see ☐ here');
	});

	it('passes non-strings through untouched', () => {
		expect(mapTaskMarkers(null)).to.equal(null);
		expect(mapTaskMarkers(undefined)).to.equal(undefined);
	});

	it('is idempotent', () => {
		let once = mapTaskMarkers('- ☐ a');
		expect(mapTaskMarkers(once)).to.equal(once);
	});
});
