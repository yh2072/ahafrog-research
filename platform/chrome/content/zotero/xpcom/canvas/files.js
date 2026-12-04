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
 * Canvases as files in a project folder.
 *
 * A canvas used to be a "document" item tagged as a canvas anchor, with its
 * YDoc in a child attachment. That made the canvas a row in the user's
 * reference list, allowed exactly one per collection, and could only be reached
 * from a paper or a collection menu. Here a canvas is a file:
 *
 *   <project>/canvas/<name>.afcanvas          the YDoc bytes, nothing else
 *   <project>/canvas/<name>.assets/meta.json  { title, legacyItemKey? }
 *   <project>/canvas/<name>.assets/<id>.png   images pasted onto it
 *
 * so a project holds as many canvases as the user wants, they show in Finder,
 * and the library holds references and nothing pretending to be one.
 *
 * Old canvases are copied, not moved: migrateLegacy() writes the bytes to a
 * file and records the anchor's key, and the anchor item stays where it was.
 * Images on a migrated canvas still point at the anchor's attachments, which is
 * what legacyItemKey is for -- resolveImage() falls back to it.
 *
 * @namespace
 */
Ahafrog.Canvas = Ahafrog.Canvas || {};

Ahafrog.Canvas.Files = new function () {
	this.EXT = '.afcanvas';

	const IMAGE_EXT = {
		'image/png': 'png',
		'image/jpeg': 'jpg',
		'image/gif': 'gif',
		'image/webp': 'webp',
		'image/svg+xml': 'svg',
	};
	const FILE_KEY = 'file:';
	// The tag features/understand/notebook.js put on a collection's canvas item
	const LEGACY_ANCHOR_TAG = 'AI/Notebook Canvas';

	function assetsDir(path) {
		return path.slice(0, -Ahafrog.Canvas.Files.EXT.length) + '.assets';
	}

	/**
	 * The canvases in a project, newest first.
	 *
	 * @param {Zotero.Collection} collection
	 * @return {Promise<Object[]>} [{ path, title, modified }]
	 */
	this.list = async function (collection) {
		let dir = await Ahafrog.Projects.folderForKind(collection, 'canvas');
		let out = [];
		for (let path of await IOUtils.getChildren(dir)) {
			if (!path.endsWith(this.EXT)) {
				continue;
			}
			let info = await IOUtils.stat(path);
			let meta = await this.readMeta(path);
			out.push({
				path,
				title: meta.title || this.titleFromPath(path),
				modified: info.lastModified,
			});
		}
		return out.sort((a, b) => b.modified - a.modified);
	};

	this.titleFromPath = function (path) {
		return PathUtils.filename(path).slice(0, -this.EXT.length);
	};

	/**
	 * Make a new, empty canvas in a project.
	 *
	 * @param {Zotero.Collection} collection
	 * @param {String} title
	 * @return {Promise<String>} its path
	 */
	this.create = async function (collection, title) {
		let dir = await Ahafrog.Projects.folderForKind(collection, 'canvas');
		let stem = String(title || 'Canvas')
			.replace(/[\/\\:*?"<>|]/g, '-')
			.replace(/^\.+/, '')
			.replace(/[\s.]+$/, '')
			.slice(0, 80)
			.trim() || 'Canvas';
		let path = PathUtils.join(dir, stem + this.EXT);
		let n = 2;
		// Never reuse a name: a second "Brainstorm" is a second canvas
		while (await IOUtils.exists(path) || await IOUtils.exists(assetsDir(path))) {
			path = PathUtils.join(dir, `${stem} ${n++}${this.EXT}`);
		}
		await IOUtils.write(path, new Uint8Array(0));
		await this.writeMeta(path, { title: title || stem });
		return path;
	};

	this.read = async function (path) {
		if (!await IOUtils.exists(path)) {
			return null;
		}
		return new Uint8Array(await IOUtils.read(path));
	};

	this.write = async function (path, bytes) {
		await IOUtils.write(path, bytes, { tmpPath: path + '.tmp' });
	};

	this.readMeta = async function (path) {
		try {
			return await IOUtils.readJSON(PathUtils.join(assetsDir(path), 'meta.json'));
		}
		catch (e) {
			return {};
		}
	};

	this.writeMeta = async function (path, meta) {
		let dir = assetsDir(path);
		await IOUtils.makeDirectory(dir, { createAncestors: true, ignoreExisting: true });
		await IOUtils.writeJSON(PathUtils.join(dir, 'meta.json'), meta);
	};

	/**
	 * Keep an image the user put on the canvas.
	 *
	 * @param {String} path - the canvas file
	 * @param {String} dataURL
	 * @return {Promise<Object>} { attachmentKey } or { error }, the same shape
	 *     Zotero.NoteImages.importFromDataURL answers with, so the host cannot
	 *     tell the two storages apart
	 */
	this.importImage = async function (path, dataURL) {
		try {
			let [head, body] = String(dataURL || '').split(',');
			let match = /^data:(.*?)(;base64)?$/.exec(head || '');
			if (!match || !body) {
				return { error: 'bad-data-url' };
			}
			let ext = IMAGE_EXT[match[1]];
			if (!ext) {
				return { error: 'not-an-image' };
			}
			let binary = atob(body);
			let bytes = new Uint8Array(binary.length);
			for (let i = 0; i < binary.length; i++) {
				bytes[i] = binary.charCodeAt(i);
			}
			let dir = assetsDir(path);
			await IOUtils.makeDirectory(dir, { createAncestors: true, ignoreExisting: true });
			let name = Zotero.Utilities.randomString(12) + '.' + ext;
			await IOUtils.write(PathUtils.join(dir, name), bytes);
			return { attachmentKey: FILE_KEY + name };
		}
		catch (e) {
			Zotero.logError(e);
			return { error: String(e.message || e) };
		}
	};

	/**
	 * Bytes for an image the host asks for.
	 *
	 * Keys from importImage() name a file beside the canvas. Any other key is
	 * an attachment of the canvas's old anchor item, from before the canvas was
	 * migrated -- resolved with the same ownership check notes use, against
	 * that item.
	 *
	 * @param {String} path
	 * @param {Object} request - { attachmentKey } or { figure }
	 * @param {Integer} libraryID
	 * @return {Promise<Object>} { bytes, mimeType } or { error }
	 */
	this.resolveImage = async function (path, request, libraryID) {
		let key = request?.attachmentKey;
		if (key && key.startsWith(FILE_KEY)) {
			let name = key.slice(FILE_KEY.length);
			// The key arrived from the iframe: a name, never a path
			if (!/^[A-Za-z0-9]+\.[a-z]+$/.test(name)) {
				return { error: 'not-permitted' };
			}
			let file = PathUtils.join(assetsDir(path), name);
			if (!await IOUtils.exists(file)) {
				return { error: 'not-found' };
			}
			let ext = name.split('.').pop();
			let mimeType = Object.keys(IMAGE_EXT).find(t => IMAGE_EXT[t] == ext);
			return { bytes: await IOUtils.read(file), mimeType };
		}
		let meta = await this.readMeta(path);
		let owner = meta.legacyItemKey
			? Zotero.Items.getByLibraryAndKey(libraryID, meta.legacyItemKey)
			: null;
		return Zotero.NoteImages.resolve(request, { ownerItem: owner || null });
	};

	/**
	 * Whether an item is an old canvas anchor: a "document" item that exists
	 * only to hold a collection's canvas.ydoc. It is not a paper, so nothing
	 * should be filed under it.
	 *
	 * @param {Zotero.Item} item
	 * @return {Boolean}
	 */
	this.isLegacyAnchor = function (item) {
		if (!item?.isRegularItem?.()) {
			return false;
		}
		try {
			return item.hasTag(LEGACY_ANCHOR_TAG);
		}
		catch {
			// Tags not loaded: callers are guards, and a guard that throws
			// blocks the ordinary case it was never about
			return false;
		}
	};

	/**
	 * Open a project's most recent canvas, making one if it has none.
	 *
	 * The single "open this project's canvas" -- the workbench button, the
	 * collection menu and the notebook's "send figure" all land on the same
	 * board. An old item-based canvas is migrated first, or a project whose
	 * only canvas is still on its anchor item would get a blank new one and
	 * look as if its board had been lost.
	 *
	 * @param {Zotero.Collection} collection
	 * @param {Window} win
	 * @return {Promise<Object>} the CanvasInstance
	 */
	this.openLatest = async function (collection, win) {
		await Ahafrog.Projects.ensure(collection);
		try {
			await this.migrateLegacy(collection);
		}
		catch (e) {
			Zotero.logError(e);
		}
		let [latest] = await this.list(collection);
		let file = latest?.path || await this.create(collection,
			await win.document.l10n.formatValue('home-new-canvas-default'));
		return Ahafrog.Canvas.open({ file, collection, window: win });
	};

	/**
	 * Copy a project's old item-based canvas into its canvas/ folder, once.
	 *
	 * Only finds -- never creates -- the anchor: a project that never had a
	 * canvas must not get an anchor item made just so there is nothing to copy.
	 *
	 * @param {Zotero.Collection} collection
	 * @return {Promise<String|null>} the new file, or null when there was nothing to do
	 */
	this.migrateLegacy = async function (collection) {
		let ids = await Zotero.DB.columnQueryAsync(
			"SELECT itemID FROM collectionItems JOIN itemTags USING (itemID) "
			+ "JOIN tags USING (tagID) WHERE collectionID=? AND tags.name=? "
			+ "AND itemID NOT IN (SELECT itemID FROM deletedItems)",
			[collection.id, LEGACY_ANCHOR_TAG]
		);
		if (!ids?.length) {
			return null;
		}
		let anchor = await Zotero.Items.getAsync(ids[0]);
		if (!anchor) {
			return null;
		}
		for (let existing of await this.list(collection)) {
			if ((await this.readMeta(existing.path)).legacyItemKey == anchor.key) {
				return null;
			}
		}
		await Zotero.Items.loadDataTypes([anchor]);
		// Store.find() reads the children with Items.get(), which throws for
		// ones nothing has loaded yet -- the normal state on the hub
		await Zotero.Items.getAsync(anchor.getAttachments());
		let attachment = await Ahafrog.Canvas.Store.find(anchor);
		let bytes = attachment ? await Ahafrog.Canvas.Store.readBytes(attachment) : null;
		if (!bytes?.length) {
			return null;
		}
		let path = await this.create(collection, collection.name);
		await this.write(path, bytes);
		await this.writeMeta(path, { title: collection.name, legacyItemKey: anchor.key });
		return path;
	};
};
