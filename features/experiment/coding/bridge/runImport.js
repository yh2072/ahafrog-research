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
 * Import an AgentRun JSON snapshot as a standalone attachment under a Collection.
 *
 * @namespace
 */
Ahafrog.AI = Ahafrog.AI || {};
Ahafrog.AI.Coding = Ahafrog.AI.Coding || {};

Ahafrog.AI.Coding.RunImport = new function () {
	/**
	 * @param {Object} opts
	 * @param {String} opts.collectionKey
	 * @param {Object} opts.run -- AgentRun JSON
	 * @param {Number} [opts.parentItemID] -- optional regular item for AI/Run summary note
	 * @return {Promise<{attachmentKey: String, artifactId?: String, noteKey?: String}>}
	 */
	this.importRun = async function ({ collectionKey, run, parentItemID } = {}) {
		if (!collectionKey || !run) {
			throw new Error('collectionKey and run required');
		}
		let collection = Zotero.Collections.getByLibraryAndKey(
			Zotero.Libraries.userLibraryID,
			collectionKey
		);
		// Also search other libraries if not in user library
		if (!collection) {
			for (let library of Zotero.Libraries.getAll()) {
				collection = Zotero.Collections.getByLibraryAndKey(library.libraryID, collectionKey);
				if (collection) break;
			}
		}
		if (!collection) {
			throw new Error('Collection not found: ' + collectionKey);
		}

		let runId = (run.runId || 'unknown').toString().replace(/[^a-zA-Z0-9_-]/g, '_');
		let tmpFile = PathUtils.join(
			Zotero.getTempDirectory().path,
			`ahafrog-run-${runId}.json`
		);
		await IOUtils.writeUTF8(tmpFile, JSON.stringify(run, null, '\t'));

		let attachment = await Zotero.Attachments.importFromFile({
			file: tmpFile,
			title: `Agent run ${run.runId || runId}`,
			contentType: 'application/json',
			charset: 'utf-8',
			libraryID: collection.libraryID
		});
		await IOUtils.remove(tmpFile, { ignoreAbsent: true });
		// Tagged like the summary note below it, so the run is findable as a run
		// rather than by guessing at its title. The notebook reads these to show
		// what the agent did on the same collection.
		attachment.addTag('AI/Run', 1);
		await attachment.saveTx();
		await Zotero.DB.executeTransaction(async () => {
			await collection.addItems([attachment.id]);
		});

		// Mirror the run into the project's data/ folder, the way notes, canvases,
		// reports and designs already mirror into theirs. data/ was the last of
		// the seven folders every project is given that nothing ever wrote to --
		// an empty directory promising a feature. An agent run *is* the data this
		// app produces: a record the user can open, diff and commit without the
		// app running, which is the whole point of the project folder.
		//
		// Best-effort: the attachment above is the deliverable, and a collection
		// that is not a project must not turn a successful import into a failure.
		try {
			if (Ahafrog.Projects.isProject(collection)) {
				await Ahafrog.Projects.writeArtifact(
					collection, 'data', `run-${runId}.json`,
					JSON.stringify(run, null, '\t'));
			}
		}
		catch (e) {
			Zotero.logError(e);
		}

		let out = { attachmentKey: attachment.key };
		if (!Ahafrog.AI.Artifacts?.Registry) {
			return out;
		}
		let libraryID = collection.libraryID;
		let runArt = await Ahafrog.AI.Artifacts.Registry.register(libraryID, {
			kind: 'coding-run',
			title: attachment.getField('title') || `run ${runId}`,
			parent: { scope: 'collection', libraryID, key: collection.key },
			zotero: {
				itemKey: attachment.key,
				contentType: 'application/json',
				pathHint: attachment.attachmentFilename || ''
			},
			coding: { bindingId: collection.key, relPath: '' },
			sync: { status: 'in-sync', lastWriter: 'system' }
		});
		out.artifactId = runArt.artifactId;

		if (parentItemID) {
			let parent = Zotero.Items.get(parentItemID);
			if (parent?.isRegularItem()) {
				let note = new Zotero.Item('note');
				note.libraryID = libraryID;
				note.parentID = parent.id;
				let summary = (run.summary || run.title || attachment.getField('title') || 'Agent run')
					.toString()
					.slice(0, 2000);
				note.setNote(`<p>${Zotero.Utilities.htmlSpecialChars(summary)}</p>`);
				note.addTag('AI/Run', 1);
				await note.saveTx();
				out.noteKey = note.key;
				let noteArt = await Ahafrog.AI.Artifacts.Registry.register(libraryID, {
					kind: 'note',
					title: summary.slice(0, 80),
					parent: { scope: 'item', libraryID, key: parent.key },
					zotero: { itemKey: note.key, contentType: 'text/html', pathHint: 'note' },
					sync: { status: 'zotero-only', lastWriter: 'system' }
				});
				await Ahafrog.AI.Artifacts.Registry.link(
					libraryID, noteArt.artifactId, runArt.artifactId, 'produced-by'
				);
			}
		}
		return out;
	};
};
