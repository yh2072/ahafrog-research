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
 * ahafrog-note YDoc attachment persistence.
 *
 * One child attachment per note item: note.ydoc /
 * application/x-ahafrog-note+ydoc. Chrome owns bytes; the iframe host never
 * touches XPCOM. HTML remains the note's sync contract (item.setNote);
 * this ydoc is a parallel richer-structure channel.
 *
 * Notes already parent child attachments (embedded images), so the ydoc
 * hangs off the note item itself -- unlike Canvas.Store, which attaches to a
 * regular parent item.
 *
 * Must load after data/notes so Zotero.Notes already exists.
 */
Zotero.Notes.AhafrogStore = new function () {
	this.MIME = 'application/x-ahafrog-note+ydoc';
	this.FILENAME = 'note.ydoc';
	this.TITLE = 'ahafrog-note';

	/**
	 * @param {Zotero.Item} noteItem
	 * @return {Promise<Zotero.Item|null>}
	 */
	this.find = async function (noteItem) {
		if (!noteItem || !noteItem.id) {
			return null;
		}
		for (let id of noteItem.getAttachments()) {
			let att = Zotero.Items.get(id);
			if (!att || !att.isAttachment()) {
				continue;
			}
			if (att.attachmentContentType === this.MIME
					&& att.attachmentFilename === this.FILENAME) {
				return att;
			}
		}
		return null;
	};

	/**
	 * Find or create the note.ydoc attachment under noteItem.
	 *
	 * Zotero only permits a note to parent an embedded-image-link-mode
	 * attachment, so the ydoc is created with LINK_MODE_EMBEDDED_IMAGE (built
	 * directly -- importFromFile rejects a note parent, and importEmbeddedImage
	 * forces an image MIME). Zotero.Notes.deleteUnusedEmbeddedImages is patched
	 * to skip this MIME so the note-image GC never erases the ydoc.
	 *
	 * @param {Zotero.Item} noteItem -- must already be saved (have an id)
	 * @return {Promise<Zotero.Item>}
	 */
	this.ensure = async function (noteItem) {
		if (!noteItem || !noteItem.id) {
			throw new Error('AhafrogStore.ensure requires a saved note item');
		}
		let existing = await this.find(noteItem);
		if (existing) {
			return existing;
		}
		let att = new Zotero.Item('attachment');
		let filename = this.FILENAME;
		let mime = this.MIME;
		let title = this.TITLE;
		await Zotero.DB.executeTransaction(async () => {
			att.libraryID = noteItem.libraryID;
			att.parentID = noteItem.id;
			att.attachmentLinkMode = Zotero.Attachments.LINK_MODE_EMBEDDED_IMAGE;
			att.attachmentPath = 'storage:' + filename;
			att.attachmentContentType = mime;
			att.setField('title', title);
			await att.save();
			let destDir = await Zotero.Attachments.createDirectoryForItem(att);
			let file = PathUtils.join(destDir, filename);
			await IOUtils.write(file, new Uint8Array(0));
		});
		return att;
	};

	/**
	 * @param {Zotero.Item} att
	 * @return {Promise<Uint8Array|null>}
	 */
	this.readBytes = async function (att) {
		let path = await att.getFilePathAsync();
		if (!path) {
			return null;
		}
		try {
			return new Uint8Array(await IOUtils.read(path));
		}
		catch {
			return null;
		}
	};

	/**
	 * @param {Zotero.Item} att
	 * @param {Uint8Array} bytes
	 * @return {Promise<void>}
	 */
	this.writeBytes = async function (att, bytes) {
		let path = await att.getFilePathAsync();
		if (!path) {
			throw new Error('ahafrog-note attachment has no file path');
		}
		// tmpPath makes the write atomic -- a crash mid-write can't corrupt the doc
		await IOUtils.write(path, bytes, { tmpPath: path + '.tmp' });
	};
};
