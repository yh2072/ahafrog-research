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
 * Read AgentRun audit files from a Coding workspace (.ahafrog/runs/).
 *
 * @namespace
 */
Ahafrog.AI = Ahafrog.AI || {};
Ahafrog.AI.Coding = Ahafrog.AI.Coding || {};

Ahafrog.AI.Coding.Runs = new function () {
	/**
	 * @param {String} workspacePath
	 * @return {Promise<Array<{ runId: string, status: string, goal: string, startedAt: string, endedAt?: string, path: string }>>}
	 */
	this.list = async function (workspacePath) {
		let dir = PathUtils.join(workspacePath, '.ahafrog', 'runs');
		let entries;
		try {
			if (!(await IOUtils.exists(dir))) {
				return [];
			}
			entries = await IOUtils.getChildren(dir);
		}
		catch (e) {
			Zotero.debug('Coding.Runs.list: ' + e);
			return [];
		}
		let out = [];
		for (let path of entries) {
			if (!path.toLowerCase().endsWith('.json')) {
				continue;
			}
			try {
				let raw = await IOUtils.readUTF8(path);
				let run = JSON.parse(raw);
				out.push({
					runId: run.runId || PathUtils.filename(path).replace(/\.json$/i, ''),
					status: run.status || 'unknown',
					goal: run.goal || '',
					startedAt: run.startedAt || '',
					endedAt: run.endedAt,
					path,
				});
			}
			catch (e) {
				Zotero.debug('Coding.Runs.list skip corrupt ' + path + ': ' + e);
			}
		}
		out.sort((a, b) => {
			let ta = Date.parse(a.startedAt) || 0;
			let tb = Date.parse(b.startedAt) || 0;
			return tb - ta;
		});
		return out;
	};

	/**
	 * @param {String} workspacePath
	 * @param {String} runId
	 * @return {Promise<Object|null>}
	 */
	this.read = async function (workspacePath, runId) {
		if (!runId) {
			return null;
		}
		let safe = String(runId).replace(/[^a-zA-Z0-9_-]/g, '_');
		let path = PathUtils.join(workspacePath, '.ahafrog', 'runs', safe + '.json');
		try {
			if (!(await IOUtils.exists(path))) {
				// Fall back: list and match runId field
				let all = await this.list(workspacePath);
				let hit = all.find(r => r.runId === runId);
				if (!hit) {
					return null;
				}
				path = hit.path;
			}
			let raw = await IOUtils.readUTF8(path);
			return JSON.parse(raw);
		}
		catch (e) {
			Zotero.debug('Coding.Runs.read: ' + e);
			return null;
		}
	};
};
