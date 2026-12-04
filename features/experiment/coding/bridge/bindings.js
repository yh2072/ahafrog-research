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
 * Persist Collection → workspace folder bindings for Ahafrog Coding.
 *
 * One JSON file in the profile so reset/export stays trivial.
 *
 * @namespace
 */
Ahafrog.AI = Ahafrog.AI || {};
Ahafrog.AI.Coding = Ahafrog.AI.Coding || {};

Ahafrog.AI.Coding.Bindings = new function () {
	const FILE = 'ahafrog-coding-bindings.json';

	async function path() {
		return PathUtils.join(Zotero.Profile.dir, FILE);
	}

	async function readAll() {
		let p = await path();
		if (!(await IOUtils.exists(p))) {
			return {};
		}
		try {
			return JSON.parse(await IOUtils.readUTF8(p));
		}
		catch (e) {
			Zotero.logError(e);
			return {};
		}
	}

	async function writeAll(obj) {
		await IOUtils.writeUTF8(await path(), JSON.stringify(obj, null, '\t'));
	}

	/**
	 * @param {String} collectionKey
	 * @return {Promise<String|null>}
	 */
	this.get = async function (collectionKey) {
		let all = await readAll();
		return all[collectionKey] || null;
	};

	/**
	 * @param {String} collectionKey
	 * @param {String} workspacePath
	 * @return {Promise<void>}
	 */
	this.set = async function (collectionKey, workspacePath) {
		let all = await readAll();
		all[collectionKey] = workspacePath;
		await writeAll(all);
	};

	/**
	 * Every binding.
	 *
	 * @return {Promise<Object>} collectionKey -> workspacePath
	 */
	this.all = async function () {
		return readAll();
	};

	/**
	 * @param {String} collectionKey
	 * @return {Promise<void>}
	 */
	this.remove = async function (collectionKey) {
		let all = await readAll();
		delete all[collectionKey];
		await writeAll(all);
	};
};
