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
 * Decide which Collection a Coding action should bind to, given the current
 * tree selection and the item shown in the pane. Pure and synchronous so the
 * coding-box element can call it during render.
 *
 * Priority: an explicitly selected tree collection wins; otherwise an explicit
 * user pick among the item's collections; otherwise the item's sole collection;
 * otherwise the item is ambiguous (needs a pick) or has no collection.
 *
 * @namespace
 */
Ahafrog.AI = Ahafrog.AI || {};
Ahafrog.AI.Coding = Ahafrog.AI.Coding || {};

Ahafrog.AI.Coding.ResolveContext = new function () {
	/**
	 * @param {Object} opts
	 * @param {Zotero.Collection[]} [opts.selectedCollections] -- collections from the tree selection
	 * @param {Zotero.Item} [opts.item] -- item shown in the pane
	 * @param {String} [opts.pickedCollectionKey] -- key the user picked for an ambiguous item
	 * @return {{ collection: Zotero.Collection|null, source: string, needsPick: boolean, candidates: Zotero.Collection[] }}
	 */
	this.resolve = function ({ selectedCollections, item, pickedCollectionKey } = {}) {
		let treeCollections = (selectedCollections || []).filter(Boolean);

		// 1. A tree selection always wins, even over a stale pick.
		if (treeCollections.length) {
			return {
				collection: treeCollections[0],
				source: 'tree',
				needsPick: false,
				candidates: treeCollections,
			};
		}

		let itemCollections = this._collectionsForItem(item);

		// 2. An explicit pick among the item's collections.
		if (pickedCollectionKey) {
			let picked = itemCollections.find(c => c.key === pickedCollectionKey);
			if (picked) {
				return {
					collection: picked,
					source: 'pick',
					needsPick: false,
					candidates: itemCollections,
				};
			}
		}

		// 3. The item's sole collection.
		if (itemCollections.length === 1) {
			return {
				collection: itemCollections[0],
				source: 'item',
				needsPick: false,
				candidates: itemCollections,
			};
		}

		// 4. Ambiguous -- the user must pick.
		if (itemCollections.length > 1) {
			return {
				collection: null,
				source: 'ambiguous',
				needsPick: true,
				candidates: itemCollections,
			};
		}

		// 5. Nothing to bind to.
		return {
			collection: null,
			source: 'none',
			needsPick: false,
			candidates: [],
		};
	};

	/**
	 * @param {Zotero.Item} [item]
	 * @return {Zotero.Collection[]}
	 */
	this._collectionsForItem = function (item) {
		if (!item || typeof item.getCollections !== 'function') {
			return [];
		}
		let ids;
		try {
			ids = item.getCollections();
		}
		catch (e) {
			return [];
		}
		return (ids || [])
			.map(id => Zotero.Collections.get(id))
			.filter(Boolean);
	};
};
