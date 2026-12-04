"use strict";

describe("Ahafrog.AI.Studio.Constraints", function () {
	var C;

	before(function () {
		C = Ahafrog.AI.Studio.Constraints;
	});

	describe("#create()", function () {
		it("should assign an id and a timestamp", function () {
			let c = C.create({ kind: 'brief', text: '换个配色', origin: 'typed' });
			assert.match(c.id, /^c_[a-z0-9]+$/);
			assert.isNumber(c.createdAt);
			assert.equal(c.kind, 'brief');
			assert.isNull(c.anchor);
		});

		it("should keep the anchor when one is given", function () {
			let anchor = {
				elementId: 'path-0-3-1',
				selector: '[data-od-id="path-0-3-1"]',
				label: 'h2.slide-title',
				slideIndex: 2
			};
			let c = C.create({ kind: 'note', text: '数据没对上', anchor, origin: 'comment' });
			assert.deepEqual(c.anchor, anchor);
		});
	});

	describe("#upsert()", function () {
		it("should append when the anchor is new", function () {
			let list = [];
			let a = C.create({ kind: 'note', text: '甲', origin: 'comment',
				anchor: { elementId: 'e1', selector: 's1', label: 'l1', slideIndex: 0 } });
			let out = C.upsert(list, a);
			assert.lengthOf(out, 1);
			assert.lengthOf(list, 0, "原数组不应被改动");
		});

		it("should replace an existing entry with the same kind, element and slide", function () {
			let anchor = { elementId: 'e1', selector: 's1', label: 'l1', slideIndex: 0 };
			let a = C.create({ kind: 'note', text: '甲', anchor, origin: 'comment' });
			let b = C.create({ kind: 'note', text: '乙', anchor, origin: 'comment' });
			let out = C.upsert(C.upsert([], a), b);
			assert.lengthOf(out, 1);
			assert.equal(out[0].text, '乙');
		});

		it("should not merge across different slides", function () {
			let a = C.create({ kind: 'note', text: '甲', origin: 'comment',
				anchor: { elementId: 'e1', selector: 's1', label: 'l1', slideIndex: 0 } });
			let b = C.create({ kind: 'note', text: '乙', origin: 'comment',
				anchor: { elementId: 'e1', selector: 's1', label: 'l1', slideIndex: 1 } });
			assert.lengthOf(C.upsert(C.upsert([], a), b), 2);
		});

		it("should not merge across different kinds on the same element", function () {
			let anchor = { elementId: 'e1', selector: 's1', label: 'l1', slideIndex: 0 };
			let a = C.create({ kind: 'note', text: '甲', anchor, origin: 'comment' });
			let b = C.create({ kind: 'style', text: '行高 1.2', anchor, origin: 'promoted' });
			assert.lengthOf(C.upsert(C.upsert([], a), b), 2);
		});

		it("should always append anchorless constraints", function () {
			let a = C.create({ kind: 'brief', text: '甲', origin: 'typed' });
			let b = C.create({ kind: 'brief', text: '乙', origin: 'typed' });
			assert.lengthOf(C.upsert(C.upsert([], a), b), 2);
		});
	});

	describe("#orphan()", function () {
		it("should drop the anchor and become a brief", function () {
			let c = C.create({ kind: 'style', text: '行高 1.2', origin: 'promoted',
				anchor: { elementId: 'e1', selector: 's1', label: 'h2', slideIndex: 0 } });
			let o = C.orphan(c);
			assert.isNull(o.anchor);
			assert.equal(o.kind, 'brief');
			assert.isTrue(o.orphaned);
			assert.equal(o.id, c.id, "id 应保持不变，以便 UI 原地标记");
		});
	});

	describe("#remove()", function () {
		it("should drop the matching id and leave others", function () {
			let a = C.create({ kind: 'brief', text: '甲', origin: 'typed' });
			let b = C.create({ kind: 'brief', text: '乙', origin: 'typed' });
			let out = C.remove([a, b], a.id);
			assert.lengthOf(out, 1);
			assert.equal(out[0].id, b.id);
			assert.lengthOf([a, b], 2, "原数组不应被改动");
		});

		it("should return a copy when the id is missing", function () {
			let a = C.create({ kind: 'brief', text: '甲', origin: 'typed' });
			let out = C.remove([a], 'c_missing');
			assert.lengthOf(out, 1);
			assert.notEqual(out, [a]);
			assert.equal(out[0].id, a.id);
		});
	});

	describe("round trip", function () {
		it("should survive serialize/deserialize", function () {
			let list = [
				C.create({ kind: 'brief', text: '甲', origin: 'typed' }),
				C.create({ kind: 'note', text: '乙', origin: 'comment',
					anchor: { elementId: 'e1', selector: 's1', label: 'l1', slideIndex: 3 } })
			];
			assert.deepEqual(C.deserialize(C.serialize(list)), list);
		});

		it("should return an empty list for malformed JSON", function () {
			assert.deepEqual(C.deserialize('{ not json'), []);
		});

		it("should return an empty list when the JSON is not an array", function () {
			assert.deepEqual(C.deserialize('{"a":1}'), []);
		});
	});
});
