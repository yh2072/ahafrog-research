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
 * Canvas YDoc attachment persistence (Track 2).
 *
 * One child attachment per parent item: canvas.ydoc /
 * application/x-ahafrog-canvas+ydoc. Chrome owns bytes; the iframe never
 * touches XPCOM.
 *
 * Must load after canvasInstance.js so Ahafrog.Canvas already exists.
 */

Ahafrog.Canvas.Store = new function () {
	this.MIME = 'application/x-ahafrog-canvas+ydoc';
	this.FILENAME = 'canvas.ydoc';
	this.TITLE = 'Canvas';

	/**
	 * @param {Zotero.Item} parentItem
	 * @return {Promise<Zotero.Item|null>}
	 */
	this.find = async function (parentItem) {
		if (!parentItem) {
			return null;
		}
		for (let id of parentItem.getAttachments()) {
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
	 * Find or create the canvas.ydoc attachment under parentItem.
	 *
	 * @param {Zotero.Item} parentItem
	 * @return {Promise<Zotero.Item>}
	 */
	this.ensure = async function (parentItem) {
		if (!parentItem || !parentItem.isRegularItem()) {
			throw new Error('Canvas.Store.ensure requires a regular parent item');
		}
		let existing = await this.find(parentItem);
		if (existing) {
			return existing;
		}
		let tmp = PathUtils.join(Zotero.getTempDirectory().path, this.FILENAME);
		await IOUtils.write(tmp, new Uint8Array(0));
		try {
			return await Zotero.Attachments.importFromFile({
				file: tmp,
				parentItemID: parentItem.id,
				title: this.TITLE,
				contentType: this.MIME
			});
		}
		finally {
			await IOUtils.remove(tmp, { ignoreAbsent: true });
		}
	};

	/**
	 * @param {Zotero.Item} attachmentItem
	 * @return {Promise<Uint8Array|null>}
	 */
	this.readBytes = async function (attachmentItem) {
		let path = await attachmentItem.getFilePathAsync();
		if (!path) {
			return null;
		}
		try {
			return new Uint8Array(await IOUtils.read(path));
		}
		catch (e) {
			return null;
		}
	};

	/**
	 * @param {Zotero.Item} attachmentItem
	 * @param {Uint8Array} bytes
	 * @return {Promise<void>}
	 */
	this.writeBytes = async function (attachmentItem, bytes) {
		let path = await attachmentItem.getFilePathAsync();
		if (!path) {
			throw new Error('Canvas attachment has no file path');
		}
		// tmpPath makes the write atomic -- a crash mid-write can't corrupt the doc
		await IOUtils.write(path, bytes, { tmpPath: path + '.tmp' });
	};
};
