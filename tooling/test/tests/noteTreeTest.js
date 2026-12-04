"use strict";

describe("Zotero.NoteTree", function () {
	var libraryID;

	before(function () {
		libraryID = Zotero.Libraries.userLibraryID;
	});

	beforeEach(async function () {
		await Zotero.NoteTree.reset(libraryID);
	});

	after(async function () {
		await Zotero.NoteTree.reset(libraryID);
	});

	describe("#addBranch()", function () {
		it("should mount a note under a parent", async function () {
			await Zotero.NoteTree.addBranch(libraryID, 'NOTEAAAA', 'PARENTAA');

			let children = Zotero.NoteTree.getChildren(libraryID, 'PARENTAA');
			assert.lengthOf(children, 1);
			assert.equal(children[0].noteKey, 'NOTEAAAA');
		});

		it("should let one note sit under two parents at once", async function () {
			// Cloning in the Trilium sense: a second mount point, not a second note
			await Zotero.NoteTree.addBranch(libraryID, 'NOTEAAAA', 'PARENTAA');
			await Zotero.NoteTree.addBranch(libraryID, 'NOTEAAAA', 'PARENTBB');

			assert.lengthOf(Zotero.NoteTree.getChildren(libraryID, 'PARENTAA'), 1);
			assert.lengthOf(Zotero.NoteTree.getChildren(libraryID, 'PARENTBB'), 1);
			assert.sameMembers(
				Zotero.NoteTree.getParents(libraryID, 'NOTEAAAA'),
				['PARENTAA', 'PARENTBB']
			);
		});
	});

	describe("#getChildren()", function () {
		it("should return children ordered by position", async function () {
			await Zotero.NoteTree.addBranch(libraryID, 'NOTECCCC', 'PARENTAA', 2);
			await Zotero.NoteTree.addBranch(libraryID, 'NOTEAAAA', 'PARENTAA', 0);
			await Zotero.NoteTree.addBranch(libraryID, 'NOTEBBBB', 'PARENTAA', 1);

			let keys = Zotero.NoteTree.getChildren(libraryID, 'PARENTAA').map(c => c.noteKey);
			assert.deepEqual(keys, ['NOTEAAAA', 'NOTEBBBB', 'NOTECCCC']);
		});
	});

	describe("index integrity", function () {
		it("should read stored branches on a first access that isn't a write",
			async function () {
				// Write branches, then throw away the in-memory index the way a restart
				// would. A read has to go back to storage rather than report an empty
				// tree -- the item pane reads before anything writes.
				await Zotero.NoteTree.addBranch(libraryID, 'NOTEAAAA', 'PARENTAA');
				Zotero.NoteTree.unload(libraryID);

				let children = Zotero.NoteTree.getChildren(libraryID, 'PARENTAA');
				assert.lengthOf(children, 1);
				assert.equal(children[0].noteKey, 'NOTEAAAA');
			});

		it("should not let a caller's edit to the returned list reach the index",
			async function () {
				await Zotero.NoteTree.addBranch(libraryID, 'NOTEAAAA', 'PARENTAA');

				Zotero.NoteTree.getChildren(libraryID, 'PARENTAA').push({
					noteKey: 'INJECTED', position: 99
				});

				assert.lengthOf(Zotero.NoteTree.getChildren(libraryID, 'PARENTAA'), 1);
			});

		it("should not let a caller's edit to the parent list reach the index",
			async function () {
				await Zotero.NoteTree.addBranch(libraryID, 'NOTEAAAA', 'PARENTAA');

				Zotero.NoteTree.getParents(libraryID, 'NOTEAAAA').push('INJECTED');

				assert.deepEqual(
					Zotero.NoteTree.getParents(libraryID, 'NOTEAAAA'), ['PARENTAA']
				);
			});

		it("should ignore a mount that already exists", async function () {
			await Zotero.NoteTree.addBranch(libraryID, 'NOTEAAAA', 'PARENTAA');
			await Zotero.NoteTree.addBranch(libraryID, 'NOTEAAAA', 'PARENTAA');

			assert.lengthOf(Zotero.NoteTree.getChildren(libraryID, 'PARENTAA'), 1);
			assert.lengthOf(Zotero.NoteTree.getParents(libraryID, 'NOTEAAAA'), 1);
		});
	});

	describe("cycle prevention", function () {
		it("should refuse to mount a note under itself", async function () {
			let e = await getPromiseError(
				Zotero.NoteTree.addBranch(libraryID, 'NOTEAAAA', 'NOTEAAAA')
			);
			assert.ok(e, "should have thrown");
		});

		it("should refuse to mount a note under its own descendant", async function () {
			// A -> B -> C, then try to put A under C
			await Zotero.NoteTree.addBranch(libraryID, 'NOTEBBBB', 'NOTEAAAA');
			await Zotero.NoteTree.addBranch(libraryID, 'NOTECCCC', 'NOTEBBBB');

			let e = await getPromiseError(
				Zotero.NoteTree.addBranch(libraryID, 'NOTEAAAA', 'NOTECCCC')
			);
			assert.ok(e, "should have thrown");
		});

		it("should find the cycle even when the path runs through a note's second parent",
			async function () {
				// B is mounted under X first and under A second, so an implementation that
				// walks up only the first parent never reaches A and misses the cycle.
				await Zotero.NoteTree.addBranch(libraryID, 'NOTEBBBB', 'NOTEXXXX');
				await Zotero.NoteTree.addBranch(libraryID, 'NOTEBBBB', 'NOTEAAAA');
				await Zotero.NoteTree.addBranch(libraryID, 'NOTECCCC', 'NOTEBBBB');

				let e = await getPromiseError(
					Zotero.NoteTree.addBranch(libraryID, 'NOTEAAAA', 'NOTECCCC')
				);
				assert.ok(e, "should have thrown -- A reaches C via its second mount of B");
			});
	});

	describe("#moveBranch()", function () {
		it("should detach a note from one parent and attach it to another",
			async function () {
				await Zotero.NoteTree.addBranch(libraryID, 'NOTEAAAA', 'PARENTAA');

				await Zotero.NoteTree.moveBranch(libraryID, 'NOTEAAAA', 'PARENTAA', 'PARENTBB');

				assert.lengthOf(Zotero.NoteTree.getChildren(libraryID, 'PARENTAA'), 0);
				assert.deepEqual(Zotero.NoteTree.getParents(libraryID, 'NOTEAAAA'), ['PARENTBB']);
			});

		it("should leave the note's other mount points alone", async function () {
			// Moving one clone must not disturb where the others hang
			await Zotero.NoteTree.addBranch(libraryID, 'NOTEAAAA', 'PARENTAA');
			await Zotero.NoteTree.addBranch(libraryID, 'NOTEAAAA', 'PARENTBB');

			await Zotero.NoteTree.moveBranch(libraryID, 'NOTEAAAA', 'PARENTAA', 'PARENTCC');

			assert.sameMembers(
				Zotero.NoteTree.getParents(libraryID, 'NOTEAAAA'),
				['PARENTBB', 'PARENTCC']
			);
		});

		it("should refuse a move that would create a cycle", async function () {
			await Zotero.NoteTree.addBranch(libraryID, 'NOTEBBBB', 'NOTEAAAA');
			await Zotero.NoteTree.addBranch(libraryID, 'NOTEAAAA', 'PARENTAA');

			let e = await getPromiseError(
				Zotero.NoteTree.moveBranch(libraryID, 'NOTEAAAA', 'PARENTAA', 'NOTEBBBB')
			);
			assert.ok(e, "should have thrown");
		});
	});

	describe("#reorder()", function () {
		it("should apply a new order to a parent's children", async function () {
			await Zotero.NoteTree.addBranch(libraryID, 'NOTEAAAA', 'PARENTAA', 0);
			await Zotero.NoteTree.addBranch(libraryID, 'NOTEBBBB', 'PARENTAA', 1);
			await Zotero.NoteTree.addBranch(libraryID, 'NOTECCCC', 'PARENTAA', 2);

			await Zotero.NoteTree.reorder(
				libraryID, 'PARENTAA', ['NOTECCCC', 'NOTEAAAA', 'NOTEBBBB']
			);

			let keys = Zotero.NoteTree.getChildren(libraryID, 'PARENTAA').map(c => c.noteKey);
			assert.deepEqual(keys, ['NOTECCCC', 'NOTEAAAA', 'NOTEBBBB']);
		});
	});

	describe("#planDrop()", function () {
		// Orientation matches components/utils.js getDragTargetOrient():
		// -1 above the target, 0 onto it, 1 below it
		beforeEach(async function () {
			await Zotero.NoteTree.addBranch(libraryID, 'NOTEAAAA', 'PARENTAA', 0);
			await Zotero.NoteTree.addBranch(libraryID, 'NOTEBBBB', 'PARENTAA', 1);
			await Zotero.NoteTree.addBranch(libraryID, 'NOTECCCC', 'PARENTAA', 2);
		});

		it("should place the note ahead of the target when dropped above it", function () {
			let plan = Zotero.NoteTree.planDrop(libraryID, {
				noteKey: 'NOTEZZZZ',
				targetKey: 'NOTEBBBB',
				targetParentKey: 'PARENTAA',
				orientation: -1
			});

			assert.equal(plan.parentKey, 'PARENTAA');
			assert.deepEqual(plan.orderedKeys,
				['NOTEAAAA', 'NOTEZZZZ', 'NOTEBBBB', 'NOTECCCC']);
		});

		it("should place the note behind the target when dropped below it", function () {
			let plan = Zotero.NoteTree.planDrop(libraryID, {
				noteKey: 'NOTEZZZZ',
				targetKey: 'NOTEBBBB',
				targetParentKey: 'PARENTAA',
				orientation: 1
			});

			assert.equal(plan.parentKey, 'PARENTAA');
			assert.deepEqual(plan.orderedKeys,
				['NOTEAAAA', 'NOTEBBBB', 'NOTEZZZZ', 'NOTECCCC']);
		});

		it("should make the note a child when dropped onto the target", function () {
			let plan = Zotero.NoteTree.planDrop(libraryID, {
				noteKey: 'NOTEZZZZ',
				targetKey: 'NOTEBBBB',
				targetParentKey: 'PARENTAA',
				orientation: 0
			});

			assert.equal(plan.parentKey, 'NOTEBBBB');
			assert.deepEqual(plan.orderedKeys, ['NOTEZZZZ']);
		});

		it("should move rather than duplicate when reordering within one parent",
			function () {
				// A is already the first child; dropping it below C must not leave a
				// second copy of it at the front
				let plan = Zotero.NoteTree.planDrop(libraryID, {
					noteKey: 'NOTEAAAA',
					targetKey: 'NOTECCCC',
					targetParentKey: 'PARENTAA',
					orientation: 1
				});

				assert.deepEqual(plan.orderedKeys,
					['NOTEBBBB', 'NOTECCCC', 'NOTEAAAA']);
			});
	});

	describe("#applyDrop()", function () {
		it("should leave the original mount point behind when cloning", async function () {
			await Zotero.NoteTree.addBranch(libraryID, 'NOTEAAAA', 'PARENTAA');

			let plan = { parentKey: 'PARENTBB', orderedKeys: ['NOTEAAAA'] };
			await Zotero.NoteTree.applyDrop(libraryID, {
				noteKey: 'NOTEAAAA',
				fromParentKey: 'PARENTAA',
				plan,
				clone: true
			});

			assert.sameMembers(
				Zotero.NoteTree.getParents(libraryID, 'NOTEAAAA'),
				['PARENTAA', 'PARENTBB']
			);
		});

		it("should give up the original mount point when moving", async function () {
			await Zotero.NoteTree.addBranch(libraryID, 'NOTEAAAA', 'PARENTAA');

			let plan = { parentKey: 'PARENTBB', orderedKeys: ['NOTEAAAA'] };
			await Zotero.NoteTree.applyDrop(libraryID, {
				noteKey: 'NOTEAAAA',
				fromParentKey: 'PARENTAA',
				plan,
				clone: false
			});

			assert.deepEqual(Zotero.NoteTree.getParents(libraryID, 'NOTEAAAA'), ['PARENTBB']);
		});

		it("should apply the planned order to the destination", async function () {
			await Zotero.NoteTree.addBranch(libraryID, 'NOTEBBBB', 'PARENTBB', 0);
			await Zotero.NoteTree.addBranch(libraryID, 'NOTEAAAA', 'PARENTAA', 0);

			let plan = { parentKey: 'PARENTBB', orderedKeys: ['NOTEAAAA', 'NOTEBBBB'] };
			await Zotero.NoteTree.applyDrop(libraryID, {
				noteKey: 'NOTEAAAA',
				fromParentKey: 'PARENTAA',
				plan,
				clone: false
			});

			let keys = Zotero.NoteTree.getChildren(libraryID, 'PARENTBB').map(c => c.noteKey);
			assert.deepEqual(keys, ['NOTEAAAA', 'NOTEBBBB']);
		});
	});

	describe("sync", function () {
		it("should rebuild the index when sync brings down new branches",
			async function () {
				await Zotero.NoteTree.addBranch(libraryID, 'NOTEAAAA', 'PARENTAA');

				// A version above 0 is what marks a write as incoming sync data rather
				// than a local edit (syncedSettings.js:288)
				await Zotero.SyncedSettings.set(
					libraryID,
					'noteBranches',
					[{ n: 'NOTEZZZZ', p: 'PARENTZZ', i: 0 }],
					99,
					true
				);

				assert.lengthOf(Zotero.NoteTree.getChildren(libraryID, 'PARENTAA'), 0);
				assert.lengthOf(Zotero.NoteTree.getChildren(libraryID, 'PARENTZZ'), 1);
			});
	});

	describe("#removeNote()", function () {
		it("should keep a descendant that is still mounted elsewhere", async function () {
			// Diamond: D hangs under both A and B
			await Zotero.NoteTree.addBranch(libraryID, 'NOTEDDDD', 'NOTEAAAA');
			await Zotero.NoteTree.addBranch(libraryID, 'NOTEDDDD', 'NOTEBBBB');

			let orphaned = await Zotero.NoteTree.removeNote(libraryID, 'NOTEAAAA');

			assert.notInclude(orphaned, 'NOTEDDDD', "D still hangs under B");
			assert.sameMembers(Zotero.NoteTree.getParents(libraryID, 'NOTEDDDD'), ['NOTEBBBB']);
		});

		it("should report a descendant left with no mount point", async function () {
			await Zotero.NoteTree.addBranch(libraryID, 'NOTEDDDD', 'NOTEAAAA');

			let orphaned = await Zotero.NoteTree.removeNote(libraryID, 'NOTEAAAA');

			assert.include(orphaned, 'NOTEDDDD');
			assert.lengthOf(Zotero.NoteTree.getParents(libraryID, 'NOTEDDDD'), 0);
		});
	});
});
