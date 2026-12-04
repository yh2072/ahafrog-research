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

Ahafrog.AI = Ahafrog.AI || {};
Ahafrog.AI.Coding = Ahafrog.AI.Coding || {};

Ahafrog.AI.Coding.LearnBridge = new function () {
	const MAX_TOTAL_CHARS = 200000;
	const MAX_ITEM_CHARS = 120000;

	this._resolveCollection = function (collectionKey) {
		let collection = Zotero.Collections.getByLibraryAndKey(
			Zotero.Libraries.userLibraryID,
			collectionKey
		);
		if (!collection) {
			for (let library of Zotero.Libraries.getAll()) {
				collection = Zotero.Collections.getByLibraryAndKey(library.libraryID, collectionKey);
				if (collection) break;
			}
		}
		return collection || null;
	};

	// Pure -- pages [{number, text}] to one string with [[page N]] markers, capped at maxChars
	this.formatPagesWithMarkers = function (pages, maxChars) {
		let parts = [];
		let total = 0;
		for (let page of pages) {
			let text = (page.text || '').trim();
			if (!text) {
				continue;
			}
			let chunk = `[[page ${page.number}]]\n${text}`;
			if (total + chunk.length > maxChars) {
				let remaining = maxChars - total;
				if (remaining > 20) {
					parts.push(chunk.slice(0, remaining));
				}
				break;
			}
			parts.push(chunk);
			total += chunk.length + 2;
		}
		return parts.join('\n\n').slice(0, maxChars);
	};

	/**
	 * @param {Object} opts
	 * @param {String} opts.collectionKey
	 * @param {Number} [opts.maxChars]
	 * @return {Promise<{items: {itemKey: String, title: String, text: String}[]}>}
	 */
	this.getCollectionFulltext = async function ({ collectionKey, maxChars = MAX_TOTAL_CHARS } = {}) {
		let collection = this._resolveCollection(collectionKey);
		if (!collection) {
			throw new Error(`Collection not found: ${collectionKey}`);
		}
		let items = [];
		let budget = maxChars;
		for (let id of collection.getChildItems(true)) {
			if (budget <= 0) {
				break;
			}
			let item = Zotero.Items.get(id);
			if (!item?.isRegularItem()) {
				continue;
			}
			let attachment = await item.getBestAttachment();
			if (!attachment || !attachment.isPDFAttachment()) {
				continue;
			}
			let extracted = await Ahafrog.AI.Context.getAttachmentText(attachment);
			let cap = Math.min(MAX_ITEM_CHARS, budget);
			let text = extracted.pages?.length
				? this.formatPagesWithMarkers(extracted.pages, cap)
				: (extracted.text || '').slice(0, cap);
			if (!text) {
				continue;
			}
			items.push({ itemKey: item.key, title: item.getDisplayTitle(), text });
			budget -= text.length;
		}
		return { items };
	};

	/**
	 * @param {Object} opts
	 * @param {String} opts.collectionKey
	 * @param {String} [opts.parentItemKey] -- child note under this regular item; otherwise standalone in collection
	 * @param {String} opts.title
	 * @param {String} opts.html
	 * @return {Promise<{noteKey: String}>}
	 */
	this.importNote = async function ({ collectionKey, parentItemKey, title, html } = {}) {
		if (!collectionKey || !title || !html) {
			throw new Error('collectionKey, title and html required');
		}
		let collection = this._resolveCollection(collectionKey);
		if (!collection) {
			throw new Error(`Collection not found: ${collectionKey}`);
		}
		let note = new Zotero.Item('note');
		note.libraryID = collection.libraryID;
		let parent = parentItemKey
			? Zotero.Items.getByLibraryAndKey(collection.libraryID, parentItemKey)
			: null;
		if (parent && parent.isRegularItem()) {
			// A child note can't also be filed in a collection, so this is either/or
			note.parentItemID = parent.id;
		}
		else {
			note.addToCollection(collection.id);
		}
		note.setNote(
			`<h1>${Zotero.Utilities.htmlSpecialChars(title)}</h1>` + html
		);
		note.addTag('AI/Learn', 1);
		await note.saveTx();
		return { noteKey: note.key };
	};

	/**
	 * v1 navigates to a page only -- the reader API has no text-find navigation,
	 * so `quote` is accepted for the wire contract but unused here.
	 * @param {Object} opts
	 * @param {String} opts.itemKey -- regular item (best PDF used) or attachment key
	 * @param {String} [opts.pageLabel] -- 1-based page number as string
	 * @return {Promise<{ok: true}>}
	 */
	this.navigateReader = async function ({ itemKey, pageLabel } = {}) {
		if (!itemKey) {
			throw new Error('itemKey required');
		}
		let item = Zotero.Items.getByLibraryAndKey(Zotero.Libraries.userLibraryID, itemKey);
		if (!item) {
			for (let library of Zotero.Libraries.getAll()) {
				item = Zotero.Items.getByLibraryAndKey(library.libraryID, itemKey);
				if (item) break;
			}
		}
		if (!item) {
			throw new Error(`Item not found: ${itemKey}`);
		}
		let attachment = item.isRegularItem() ? await item.getBestAttachment() : item;
		if (!attachment || !attachment.isPDFAttachment()) {
			throw new Error('No PDF attachment to open');
		}
		let location;
		let page = parseInt(pageLabel);
		if (!isNaN(page) && page > 0) {
			location = { pageIndex: page - 1 };
		}
		await Zotero.Reader.open(attachment.id, location);
		return { ok: true };
	};
};
