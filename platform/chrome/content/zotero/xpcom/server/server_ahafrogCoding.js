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

Zotero.Server.AhafrogCoding = Zotero.Server.AhafrogCoding || {};

/**
 * @param {String} collectionKey
 * @return {Promise<Number|null>}
 */
Zotero.Server.AhafrogCoding._firstRegularItemID = async function (collectionKey) {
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
	if (!collection) {
		return null;
	}
	for (let id of collection.getChildItems(true)) {
		let item = Zotero.Items.get(id);
		if (item?.isRegularItem()) {
			return item.id;
		}
	}
	return null;
};

Zotero.Server.AhafrogCoding.ImportRun = function () {};
Zotero.Server.Endpoints['/ahafrog/coding/importRun'] = Zotero.Server.AhafrogCoding.ImportRun;
Zotero.Server.AhafrogCoding.ImportRun.prototype = {
	supportedMethods: ['POST'],
	supportedDataTypes: ['application/json'],
	permitBookmarklet: false,

	/**
	 * @param {Object} data
	 * @param {Function} sendResponseCallback
	 */
	init: async function (data, sendResponseCallback) {
		try {
			if (!data || !data.collectionKey || !data.run) {
				sendResponseCallback(400, 'application/json',
					JSON.stringify({ error: 'collectionKey and run required' }));
				return;
			}
			let parentItemID = data.parentItemID || null;
			if (!parentItemID && Zotero.Prefs.get('ai.artifacts.autoImportRuns')) {
				parentItemID = await Zotero.Server.AhafrogCoding._firstRegularItemID(
					data.collectionKey
				);
			}
			let result = await Ahafrog.AI.Coding.RunImport.importRun({
				collectionKey: data.collectionKey,
				run: data.run,
				parentItemID: parentItemID || undefined
			});
			sendResponseCallback(200, 'application/json', JSON.stringify(result));
		}
		catch (e) {
			Zotero.logError(e);
			sendResponseCallback(500, 'application/json',
				JSON.stringify({ error: String(e.message || e) }));
		}
	}
};

Zotero.Server.AhafrogCoding.CollectionFulltext = function () {};
Zotero.Server.Endpoints['/ahafrog/coding/fulltext'] = Zotero.Server.AhafrogCoding.CollectionFulltext;
Zotero.Server.AhafrogCoding.CollectionFulltext.prototype = {
	supportedMethods: ['POST'],
	supportedDataTypes: ['application/json'],
	permitBookmarklet: false,

	init: async function (data, sendResponseCallback) {
		try {
			if (!data || !data.collectionKey) {
				sendResponseCallback(400, 'application/json',
					JSON.stringify({ error: 'collectionKey required' }));
				return;
			}
			let result = await Ahafrog.AI.Coding.LearnBridge.getCollectionFulltext({
				collectionKey: data.collectionKey
			});
			sendResponseCallback(200, 'application/json', JSON.stringify(result));
		}
		catch (e) {
			Zotero.logError(e);
			sendResponseCallback(500, 'application/json',
				JSON.stringify({ error: String(e.message || e) }));
		}
	}
};

Zotero.Server.AhafrogCoding.NavigateReader = function () {};
Zotero.Server.Endpoints['/ahafrog/coding/navigateReader'] = Zotero.Server.AhafrogCoding.NavigateReader;
Zotero.Server.AhafrogCoding.NavigateReader.prototype = {
	supportedMethods: ['POST'],
	supportedDataTypes: ['application/json'],
	permitBookmarklet: false,

	init: async function (data, sendResponseCallback) {
		try {
			if (!data || !data.itemKey) {
				sendResponseCallback(400, 'application/json',
					JSON.stringify({ error: 'itemKey required' }));
				return;
			}
			let result = await Ahafrog.AI.Coding.LearnBridge.navigateReader({
				itemKey: data.itemKey,
				pageLabel: data.pageLabel
			});
			sendResponseCallback(200, 'application/json', JSON.stringify(result));
		}
		catch (e) {
			Zotero.logError(e);
			sendResponseCallback(500, 'application/json',
				JSON.stringify({ error: String(e.message || e) }));
		}
	}
};

Zotero.Server.AhafrogCoding.ImportNote = function () {};
Zotero.Server.Endpoints['/ahafrog/coding/importNote'] = Zotero.Server.AhafrogCoding.ImportNote;
Zotero.Server.AhafrogCoding.ImportNote.prototype = {
	supportedMethods: ['POST'],
	supportedDataTypes: ['application/json'],
	permitBookmarklet: false,

	init: async function (data, sendResponseCallback) {
		try {
			if (!data || !data.collectionKey || !data.title || !data.html) {
				sendResponseCallback(400, 'application/json',
					JSON.stringify({ error: 'collectionKey, title and html required' }));
				return;
			}
			let result = await Ahafrog.AI.Coding.LearnBridge.importNote({
				collectionKey: data.collectionKey,
				parentItemKey: data.parentItemKey,
				title: data.title,
				html: data.html
			});
			sendResponseCallback(200, 'application/json', JSON.stringify(result));
		}
		catch (e) {
			Zotero.logError(e);
			sendResponseCallback(500, 'application/json',
				JSON.stringify({ error: String(e.message || e) }));
		}
	}
};
