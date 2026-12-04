/*
    ***** BEGIN LICENSE BLOCK *****

    Copyright © 2026 Ahafrog

    This file is part of Zotero.

    Zotero is free software: you can redistribute it and/or modify
    it under the terms of the GNU Affero General Public License as published by
    the Free Software Foundation, either version 3 of the License, or
    (at your option) any later version.

    Zotero is distributed in the hope that it will be useful,
    but WITHOUT ANY WARRANTY; without even the implied warranty of
    MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
    GNU Affero General Public License for more details.

    You should have received a copy of the GNU Affero General Public License
    along with Zotero.  If not, see <http://www.gnu.org/licenses/>.

    ***** END LICENSE BLOCK *****
*/

/**
 * Hierarchy for notes.
 *
 * Zotero's own model gives a note a single parent, and only a regular item can be that
 * parent (itemNotes.parentItemID). This adds a second, parallel structure -- branches --
 * that lets a note sit under another note and appear in more than one place at once. A
 * branch is a (parent, child, position) mount record; the note itself is unaffected, so
 * "cloning" a note to a second location adds a branch rather than copying content.
 *
 * Branches live in a synced setting so the hierarchy reaches other devices, with an
 * in-memory index for lookups. Measurements behind that choice are in
 * test/tests/noteTreeSpikeTest.js.
 *
 * @namespace
 */
Zotero.NoteTree = new function () {
	const SETTING = 'noteBranches';

	// libraryID -> { byParent: Map(parentKey -> [{noteKey, position}]),
	//                byChild: Map(noteKey -> [parentKey]) }
	var _index = {};

	// Libraries whose sync-download listener is already installed
	var _listening = new Set();

	function _emptyIndex() {
		return { byParent: new Map(), byChild: new Map() };
	}

	/**
	 * Install the sync listener and build the index for a library, once.
	 *
	 * Listeners are registered per library and the set of libraries isn't known when
	 * this module loads, so it happens on first contact instead. Registration is kept
	 * separate from index building because reset() empties the index, and tying the two
	 * together would drop the listener.
	 *
	 * @param {Integer} libraryID
	 */
	function _ensureLibrary(libraryID) {
		if (!_listening.has(libraryID)) {
			// addListener() appends, so registering twice would rebuild twice
			_listening.add(libraryID);
			Zotero.SyncedSettings.onSyncDownload.addListener(
				libraryID,
				SETTING,
				(oldValue, newValue) => _rebuildIndex(libraryID, newValue || [])
			);
		}
		if (!_index[libraryID]) {
			_rebuildIndex(libraryID, _getStored(libraryID));
		}
	}

	/**
	 * Read the stored branches, tolerating a library whose settings aren't loaded yet.
	 *
	 * @param {Integer} libraryID
	 * @return {Object[]} branch records in stored form: { n, p, i }
	 */
	function _getStored(libraryID) {
		return Zotero.SyncedSettings.get(libraryID, SETTING) || [];
	}

	function _rebuildIndex(libraryID, branches) {
		let index = _emptyIndex();
		for (let branch of branches) {
			if (!index.byParent.has(branch.p)) {
				index.byParent.set(branch.p, []);
			}
			index.byParent.get(branch.p).push({ noteKey: branch.n, position: branch.i });

			if (!index.byChild.has(branch.n)) {
				index.byChild.set(branch.n, []);
			}
			index.byChild.get(branch.n).push(branch.p);
		}
		for (let children of index.byParent.values()) {
			children.sort((a, b) => a.position - b.position);
		}
		_index[libraryID] = index;
	}

	/**
	 * Drop every branch in a library.
	 *
	 * @param {Integer} libraryID
	 */
	this.reset = async function (libraryID) {
		await Zotero.SyncedSettings.loadAll(libraryID);
		_ensureLibrary(libraryID);
		await Zotero.SyncedSettings.clear(libraryID, SETTING);
		_index[libraryID] = _emptyIndex();
	};

	/**
	 * Whether candidateKey sits anywhere below ancestorKey.
	 *
	 * Walks down through children rather than up through parents: a note can have
	 * several parents, so "up" is a search over every path, and following one of them
	 * would miss cycles that close through another.
	 *
	 * @param {Integer} libraryID
	 * @param {String} ancestorKey
	 * @param {String} candidateKey
	 * @return {Boolean}
	 */
	function _isDescendant(libraryID, ancestorKey, candidateKey) {
		let index = _index[libraryID];
		if (!index) {
			return false;
		}
		let seen = new Set();
		let queue = [ancestorKey];
		while (queue.length) {
			for (let child of index.byParent.get(queue.shift()) || []) {
				if (child.noteKey === candidateKey) {
					return true;
				}
				// Guards against looping forever on data that already contains a cycle
				if (!seen.has(child.noteKey)) {
					seen.add(child.noteKey);
					queue.push(child.noteKey);
				}
			}
		}
		return false;
	}

	/**
	 * Mount a note under a parent.
	 *
	 * @param {Integer} libraryID
	 * @param {String} noteKey
	 * @param {String|null} parentKey - null mounts the note at the top of the tree
	 * @param {Integer} [position]
	 * @throws {Error} if the mount would create a cycle
	 */
	this.addBranch = async function (libraryID, noteKey, parentKey, position = 0) {
		_ensureLibrary(libraryID);
		if (parentKey === noteKey) {
			throw new Error(`Can't mount note ${noteKey} under itself`);
		}
		if (parentKey !== null && _isDescendant(libraryID, noteKey, parentKey)) {
			throw new Error(`Can't mount note ${noteKey} under its descendant ${parentKey}`);
		}

		let branches = _getStored(libraryID);
		// Dropping a note onto a parent it already sits under is a no-op rather than an
		// error -- it's an easy thing to do by accident while dragging
		if (branches.some(b => b.n === noteKey && b.p === parentKey)) {
			return;
		}
		branches.push({ n: noteKey, p: parentKey, i: position });
		await Zotero.SyncedSettings.set(libraryID, SETTING, branches);
		_rebuildIndex(libraryID, branches);
	};

	/**
	 * Forget a library's cached index. The next access rebuilds it from storage.
	 *
	 * Used when a library goes away or its data is reloaded underneath us -- a group
	 * being removed, or sync doing a full reset.
	 *
	 * @param {Integer} libraryID
	 */
	this.unload = function (libraryID) {
		// The sync listener stays registered: it holds only the library ID and is still
		// correct if the library comes back, whereas re-registering would double it up
		delete _index[libraryID];
	};

	/**
	 * @param {Integer} libraryID
	 * @param {String|null} parentKey
	 * @return {Object[]} - [{ noteKey, position }], ordered by position. A copy: tree
	 *     rendering tends to sort and splice what it gets back, and those are in-place
	 *     operations that would otherwise rewrite the index.
	 */
	this.getChildren = function (libraryID, parentKey) {
		_ensureLibrary(libraryID);
		return (_index[libraryID].byParent.get(parentKey) || []).map(child => ({ ...child }));
	};

	/**
	 * Every place a note is mounted. More than one means the note is cloned.
	 *
	 * @param {Integer} libraryID
	 * @param {String} noteKey
	 * @return {Array<String|null>} parent keys. A copy, so callers can't reach the
	 *     index; a shallow one is enough here because the entries are strings.
	 */
	this.getParents = function (libraryID, noteKey) {
		_ensureLibrary(libraryID);
		return (_index[libraryID].byChild.get(noteKey) || []).slice();
	};

	/**
	 * Move one of a note's mount points to a different parent.
	 *
	 * Only the named mount point moves. A note mounted in several places keeps the
	 * others exactly where they are -- that's the difference between dragging a clone
	 * and dragging the note.
	 *
	 * @param {Integer} libraryID
	 * @param {String} noteKey
	 * @param {String|null} fromParentKey
	 * @param {String|null} toParentKey
	 * @param {Integer} [position]
	 * @throws {Error} if the move would create a cycle
	 */
	this.moveBranch = async function (libraryID, noteKey, fromParentKey, toParentKey, position = 0) {
		_ensureLibrary(libraryID);
		if (toParentKey === noteKey) {
			throw new Error(`Can't mount note ${noteKey} under itself`);
		}
		if (toParentKey !== null && _isDescendant(libraryID, noteKey, toParentKey)) {
			throw new Error(`Can't mount note ${noteKey} under its descendant ${toParentKey}`);
		}

		let branches = _getStored(libraryID)
			.filter(b => !(b.n === noteKey && b.p === fromParentKey));
		if (!branches.some(b => b.n === noteKey && b.p === toParentKey)) {
			branches.push({ n: noteKey, p: toParentKey, i: position });
		}

		await Zotero.SyncedSettings.set(libraryID, SETTING, branches);
		_rebuildIndex(libraryID, branches);
	};

	/**
	 * Set the order of a parent's children.
	 *
	 * @param {Integer} libraryID
	 * @param {String|null} parentKey
	 * @param {String[]} orderedNoteKeys - children in their new order. Keys not mounted
	 *     under this parent are ignored; children left out keep their current position.
	 */
	this.reorder = async function (libraryID, parentKey, orderedNoteKeys) {
		_ensureLibrary(libraryID);
		let branches = _getStored(libraryID);
		for (let branch of branches) {
			if (branch.p !== parentKey) {
				continue;
			}
			let position = orderedNoteKeys.indexOf(branch.n);
			if (position !== -1) {
				branch.i = position;
			}
		}
		await Zotero.SyncedSettings.set(libraryID, SETTING, branches);
		_rebuildIndex(libraryID, branches);
	};

	/**
	 * Work out what a drop means, without performing it.
	 *
	 * Which of the three drop zones the pointer was in decides whether the note becomes
	 * a sibling or a child; see getDragTargetOrient() in components/utils.js, which
	 * splits a row into above / onto / below.
	 *
	 * Kept separate from applying the drop so the decision can be tested on its own and
	 * so the caller can show a preview before committing.
	 *
	 * @param {Integer} libraryID
	 * @param {Object} options
	 * @param {String} options.noteKey - the note being dragged
	 * @param {String} options.targetKey - the note it was dropped on
	 * @param {String|null} options.targetParentKey - where the target itself is mounted
	 * @param {Integer} options.orientation - -1 above, 0 onto, 1 below
	 * @return {Object} - { parentKey, orderedKeys } describing the destination and the
	 *     full order its children should end up in
	 */
	this.planDrop = function (libraryID, { noteKey, targetKey, targetParentKey, orientation }) {
		_ensureLibrary(libraryID);

		// Dropped onto the target: it becomes the parent, and the note goes last
		if (orientation === 0) {
			let siblings = this.getChildren(libraryID, targetKey)
				.map(child => child.noteKey)
				.filter(key => key !== noteKey);
			return { parentKey: targetKey, orderedKeys: [...siblings, noteKey] };
		}

		// Dropped above or below: the note joins the target's own parent. Removing it
		// first keeps a reorder within one parent from leaving a copy behind.
		let siblings = this.getChildren(libraryID, targetParentKey)
			.map(child => child.noteKey)
			.filter(key => key !== noteKey);
		let targetIndex = siblings.indexOf(targetKey);
		let insertAt = orientation < 0 ? targetIndex : targetIndex + 1;
		siblings.splice(insertAt, 0, noteKey);

		return { parentKey: targetParentKey, orderedKeys: siblings };
	};

	/**
	 * Carry out a drop planned by planDrop().
	 *
	 * Built from addBranch/moveBranch/reorder rather than writing branches directly, so
	 * cycle checks and duplicate handling apply here too and dragging can't end up with
	 * different rules from the rest of the tree.
	 *
	 * @param {Integer} libraryID
	 * @param {Object} options
	 * @param {String} options.noteKey
	 * @param {String|null} options.fromParentKey - the mount point being dragged
	 * @param {Object} options.plan - result of planDrop()
	 * @param {Boolean} [options.clone] - keep the original mount point as well
	 */
	this.applyDrop = async function (libraryID, { noteKey, fromParentKey, plan, clone }) {
		if (clone) {
			await this.addBranch(libraryID, noteKey, plan.parentKey);
		}
		else {
			await this.moveBranch(libraryID, noteKey, fromParentKey, plan.parentKey);
		}
		await this.reorder(libraryID, plan.parentKey, plan.orderedKeys);
	};

	/**
	 * Take a note out of the tree, along with anything left dangling.
	 *
	 * A child mounted under the removed note survives if it is also mounted somewhere
	 * else -- with clones, removing one mount point isn't removing the note.
	 *
	 * This only edits the tree. Deciding what to do with the notes it reports -- trash
	 * them, or move them up to the top of the tree -- is left to the caller.
	 *
	 * @param {Integer} libraryID
	 * @param {String} noteKey
	 * @return {Promise<String[]>} keys of notes left with no mount point
	 */
	this.removeNote = async function (libraryID, noteKey) {
		_ensureLibrary(libraryID);
		let branches = _getStored(libraryID);
		let orphaned = [];
		let removed = new Set();
		let queue = [noteKey];

		while (queue.length) {
			let key = queue.shift();
			if (removed.has(key)) {
				continue;
			}
			removed.add(key);

			let children = branches.filter(b => b.p === key).map(b => b.n);
			// Drop both the note's own mount points and the ones it provided
			branches = branches.filter(b => b.n !== key && b.p !== key);

			for (let childKey of children) {
				if (removed.has(childKey) || branches.some(b => b.n === childKey)) {
					continue;
				}
				orphaned.push(childKey);
				queue.push(childKey);
			}
		}

		await Zotero.SyncedSettings.set(libraryID, SETTING, branches);
		_rebuildIndex(libraryID, branches);
		return orphaned;
	};
};
