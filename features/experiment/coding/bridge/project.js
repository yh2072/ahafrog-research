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
 * Build and write `.ahafrog/project.json` for a Coding workspace.
 *
 * Items carry metadata plus, where the paper has been prepared, the workspace
 * relative paths of its text and its main figures. Coding agents work by
 * reading files, so grounding means putting the paper on disk next to the code
 * rather than describing it in JSON.
 *
 * @namespace
 */
Ahafrog.AI = Ahafrog.AI || {};
Ahafrog.AI.Coding = Ahafrog.AI.Coding || {};

Ahafrog.AI.Coding.Project = new function () {
	const FIGURES_PER_PAPER = 3;
	// First line of a paper's Markdown we wrote; a file without it is the
	// researcher's and is left alone
	const MARKDOWN_MARKER = '<!-- ahafrog-managed:';

	function creatorsSummary(item) {
		let creators = item.getCreators();
		if (!creators.length) {
			return '';
		}
		if (creators.length === 1) {
			return creators[0].lastName || creators[0].name || '';
		}
		let first = creators[0].lastName || creators[0].name || '';
		return first ? first + ' et al.' : '';
	}

	/**
	 * @param {Zotero.Collection} collection
	 * @return {Promise<Object>}
	 */
	this.buildFromCollection = async function (collection) {
		// SQL and getAsync rather than collection.getChildItems() +
		// Zotero.Items.get(), both of which throw for items nobody has loaded --
		// the state a workspace opened from the home screen, before the library
		// tree has ever rendered, finds every item in.
		let itemIDs = await Zotero.DB.columnQueryAsync(
			"SELECT itemID FROM collectionItems WHERE collectionID=? "
			+ "AND itemID NOT IN (SELECT itemID FROM deletedItems)",
			[collection.id]
		);
		let loaded = (await Zotero.Items.getAsync(itemIDs || [])).filter(Boolean);
		await Zotero.Items.loadDataTypes(loaded);
		let items = [];
		for (let item of loaded) {
			if (item.isAttachment() || item.isNote()) {
				continue;
			}
			let entry = {
				key: item.key,
				title: item.getField('title') || '',
				creators: creatorsSummary(item),
				year: (item.getField('year') || item.getField('date') || '').toString().slice(0, 4)
			};
			// The paper's own folder in the project (papers/<Author-Year-Title>/):
			// its PDF, notes and everything else made from it
			let folder = Ahafrog.Projects && await Ahafrog.Projects.itemFolderFor(item, collection);
			if (folder) {
				entry.folder = folder;
			}
			items.push(entry);
		}
		return {
			version: 1,
			collectionKey: collection.key,
			libraryID: collection.libraryID,
			title: collection.name,
			workspacePath: '',
			items
		};
	};

	/**
	 * Put each paper's text and main figures in the workspace.
	 *
	 * Coding sessions are about the papers in the folder, and an agent that can
	 * only see titles has to ask the user to paste things in. So the text and
	 * the main figures -- the ones the figure detector ranked -- go into each
	 * paper's own folder in the project, `papers/<Author-Year-Title>/.ahafrog/`
	 * (`text.txt`, `figures/fig-N.png`), and project.json says where they are.
	 * A workspace that belongs to no project keeps them in its own
	 * `.ahafrog/papers/<key>.txt` and `.ahafrog/papers/<key>/fig-N.png`.
	 *
	 * Only what is already prepared is written; nothing is generated here.
	 * Extracting a folder's worth of PDFs takes minutes, and doing it between
	 * the click and the window would look like a hang. Papers that are not ready
	 * are named in `pending` and filled in by the background queue.
	 *
	 * @param {String} workspacePath
	 * @param {Object} projectObj - from buildFromCollection(), modified in place
	 * @return {Promise<Object>} { grounded, pending, pendingAttachmentIDs }
	 */
	// attachmentText extracts on demand -- for a PDF that is the same
	// minutes-long pass the background queue exists to do. Read it only when it
	// is already indexed; a paper that is not stays pending and gets picked up
	// there, rather than making the window wait.
	/**
	 * The paper as Markdown in its own folder, beside where its PDF would be:
	 * the reading view's conversion (Ahafrog.AI.Reflow) -- reading order, one
	 * column, headings, tables and equations as Markdown, the main figures
	 * where the text first points at them. Named after the PDF, so
	 * `papers/<Author-Year-Title>/<PDF name>.md`.
	 *
	 * Only from what is ready: the structured pack, or the reading view's own
	 * cache. Building either takes minutes; a paper that has neither is left
	 * for the next open, after the background queue has prepared it.
	 *
	 * The figures it uses are copied into the paper's .ahafrog/figures/ and
	 * linked relatively, so the folder stands on its own.
	 *
	 * @param {Zotero.Item} attachment
	 * @param {String} paperFolder
	 * @param {String} figDir - the paper's .ahafrog/figures/
	 * @return {Promise<String|null>} the file, when there is one
	 */
	async function _writeMarkdown(attachment, paperFolder, figDir) {
		if (!paperFolder || !attachment.isPDFAttachment?.() || !Ahafrog.AI.Reflow) {
			return null;
		}
		let file = await attachment.getFilePathAsync();
		if (!file) {
			return null;
		}
		let reflowCache = PathUtils.join(PathUtils.parent(file), '.zotero-ai-reflow.json');
		if (!(await Ahafrog.SDT?.isCached(attachment.id)) && !(await IOUtils.exists(reflowCache))) {
			return null;
		}
		let doc = await Ahafrog.AI.Reflow.get(attachment);
		let figures = [];
		for (let fig of doc.figures || []) {
			let name = 'fig-' + (fig.number || fig.id) + '.png';
			await IOUtils.makeDirectory(figDir, { createAncestors: true, ignoreExisting: true });
			let target = PathUtils.join(figDir, name);
			if (!(await IOUtils.exists(target))) {
				await IOUtils.copy(fig.file, target);
			}
			figures.push({ ...fig, url: '.ahafrog/figures/' + name });
		}
		let pdfName = PathUtils.filename(file);
		let body = MARKDOWN_MARKER + ' converted from ' + pdfName
			+ ' by AhaFrog-Research; delete this line to keep your own edits -->\n\n'
			+ Ahafrog.AI.Reflow.toMarkdown({ ...doc, figures });
		let path = PathUtils.join(paperFolder, pdfName.replace(/\.pdf$/i, '') + '.md');
		try {
			let existing = await IOUtils.readUTF8(path);
			if (!existing.startsWith(MARKDOWN_MARKER) || existing == body) {
				return path;
			}
		}
		catch (e) {
			// Absent: ours to write
		}
		await IOUtils.writeUTF8(path, body);
		return path;
	}

	async function _cachedText(attachment) {
		let contentType = attachment.attachmentContentType;
		if (!Zotero.FullText.isCachedMIMEType(contentType)) {
			// A text file is just a file; nothing to extract
			return attachment.attachmentText;
		}
		let cacheFile = Zotero.FullText.getItemCacheFile(attachment);
		if (!cacheFile.exists() || !(await Zotero.FullText.isFullyIndexed(attachment))) {
			return '';
		}
		return attachment.attachmentText;
	}

	this.writeGrounding = async function (workspacePath, projectObj) {
		let dir = PathUtils.join(workspacePath, '.ahafrog', 'papers');
		let grounded = 0;
		let pending = [];
		let pendingAttachmentIDs = [];
		// Resolve and load every paper up front: getByLibraryAndKey() returns
		// items whose data may not be loaded, and getBestAttachment() throws on
		// those
		let ids = projectObj.items
			.map(e => Zotero.Items.getIDFromLibraryAndKey(projectObj.libraryID, e.key))
			.filter(Boolean);
		let byKey = new Map();
		let papers = (await Zotero.Items.getAsync(ids)).filter(Boolean);
		await Zotero.Items.loadDataTypes(papers);
		for (let paper of papers) {
			byKey.set(paper.key, paper);
		}
		// A project keeps each paper's text and figures once, in the paper's
		// own folder (Projects.paperCache), whichever workspace asks -- Coding
		// at the project root and Studio in studio/ used to write a copy each.
		// Those entries carry absolute paths; a workspace that is not a
		// project's keeps them under its own .ahafrog/papers/, relative to
		// .ahafrog/ as before
		let collection = Zotero.Collections.getByLibraryAndKey(projectObj.libraryID, projectObj.collectionKey);
		let project = collection && Ahafrog.Projects
			&& (Ahafrog.Projects.isProject(collection) ? collection : Ahafrog.Projects.projectFor(collection));
		for (let entry of projectObj.items) {
			let item = byKey.get(entry.key);
			let attachment = item ? await item.getBestAttachment() : null;
			if (!attachment) {
				pending.push(entry.key);
				continue;
			}
			let cache = project ? await Ahafrog.Projects.paperCache(item, project) : null;
			let textPath = cache ? cache.text : PathUtils.join(dir, entry.key + '.txt');
			let figDir = cache ? cache.figures : PathUtils.join(dir, entry.key);
			let wroteAnything = false;
			try {
				let text = await _cachedText(attachment);
				if (text && text.trim()) {
					await IOUtils.makeDirectory(PathUtils.parent(textPath), { createAncestors: true, ignoreExisting: true });
					await IOUtils.writeUTF8(textPath, text);
					entry.text = cache ? textPath : 'papers/' + entry.key + '.txt';
					wroteAnything = true;
				}
			}
			catch (e) {
				Zotero.logError(new Error('Coding.Project: could not ground text for '
					+ entry.key + ': ' + (e.message || e)));
			}
			try {
				let figures = await Ahafrog.AI.MainFigures.getTop(attachment, FIGURES_PER_PAPER);
				if (figures.length) {
					await IOUtils.makeDirectory(figDir, { createAncestors: true, ignoreExisting: true });
					entry.figures = [];
					for (let fig of figures) {
						let name = 'fig-' + (fig.number || fig.id) + '.png';
						// The crop is already a file; copy it rather than
						// decoding the data URL loadFigure() also returns
						await IOUtils.copy(fig.path, PathUtils.join(figDir, name));
						entry.figures.push({
							number: fig.number,
							page: fig.page,
							caption: fig.caption || '',
							file: cache ? PathUtils.join(figDir, name) : 'papers/' + entry.key + '/' + name
						});
					}
					wroteAnything = true;
				}
			}
			catch (e) {
				Zotero.logError(new Error('Coding.Project: could not ground figures for '
					+ entry.key + ': ' + (e.message || e)));
			}
			if (cache) {
				try {
					let markdown = await _writeMarkdown(attachment, PathUtils.parent(cache.dir), figDir);
					if (markdown) {
						entry.markdown = markdown;
						wroteAnything = true;
					}
				}
				catch (e) {
					Zotero.logError(new Error('Coding.Project: could not write Markdown for '
						+ entry.key + ': ' + (e.message || e)));
				}
			}
			if (wroteAnything) {
				grounded++;
			}
			else {
				pending.push(entry.key);
				pendingAttachmentIDs.push(attachment.id);
			}
		}
		projectObj.grounding = {
			// Said plainly so the shell can tell the user which papers it cannot
			// see yet, rather than answering as though the folder were complete
			grounded,
			pending
		};
		// Local ids stay out of project.json, which travels with the workspace
		return { grounded, pending, pendingAttachmentIDs };
	};


	/**
	 * @param {String} workspacePath
	 * @param {Object} projectObj
	 * @return {Promise<void>}
	 */
	this.write = async function (workspacePath, projectObj) {
		let dir = PathUtils.join(workspacePath, '.ahafrog');
		await IOUtils.makeDirectory(dir, { createAncestors: true, ignoreExisting: true });
		let out = Object.assign({}, projectObj, { workspacePath });
		await IOUtils.writeUTF8(
			PathUtils.join(dir, 'project.json'),
			JSON.stringify(out, null, '\t')
		);
	};
};
