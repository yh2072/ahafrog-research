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
 * Image bytes for the note and canvas hosts.
 *
 * The hosts render inside an iframe and cannot reach the library, so they ask
 * for an image by name and this answers with bytes. Two kinds of name:
 *
 *   { attachmentKey }              -- an image embedded in the note
 *   { figure: { itemKey, id } }    -- a main-figure crop extracted from a PDF
 *
 * The request comes from a document we render but do not author, so a named
 * key is a claim, not an authorisation. An attachment is served only when it
 * actually belongs to the note asking for it, and only when it is an image --
 * otherwise this would be a way to read arbitrary files out of the library
 * through the editor.
 *
 * Answers are always shaped { bytes, mimeType } or { error }. A host that
 * cannot get its image draws a placeholder; nothing here throws into the
 * message handler.
 *
 * @namespace
 */
Zotero.NoteImages = new function () {
	const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/svg+xml'];

	/**
	 * @param {Object} request - { attachmentKey } or { figure: { itemKey, figureId } }
	 * @param {Object} [context]
	 * @param {Zotero.Item} [context.ownerItem] - the item the surface belongs to
	 *     (a note, or the item a canvas hangs off); required for attachment
	 *     requests, since it is what defines the readable set
	 * @return {Promise<Object>} { bytes, mimeType } or { error }
	 */
	this.resolve = async function (request, { ownerItem } = {}) {
		try {
			if (request?.attachmentKey) {
				return await _fromAttachment(request.attachmentKey, ownerItem);
			}
			if (request?.figure?.itemKey && request?.figure?.figureId) {
				return await _fromFigure(request.figure);
			}
			return { error: 'bad-request' };
		}
		catch (e) {
			Zotero.logError(e);
			return { error: 'failed' };
		}
	};

	/**
	 * An image embedded in the surface, addressed by attachment key.
	 */
	async function _fromAttachment(attachmentKey, ownerItem) {
		if (!ownerItem) {
			return { error: 'not-permitted' };
		}
		let attachment = Zotero.Items.getByLibraryAndKey(ownerItem.libraryID, attachmentKey);
		if (!attachment || !attachment.isAttachment()) {
			return { error: 'not-found' };
		}
		// Ownership, not just existence: the key arrived from the iframe
		if (attachment.parentID !== ownerItem.id) {
			return { error: 'not-permitted' };
		}
		let contentType = attachment.attachmentContentType || '';
		if (!IMAGE_TYPES.includes(contentType)) {
			return { error: 'not-an-image' };
		}
		let path = await attachment.getFilePathAsync();
		if (!path || !(await IOUtils.exists(path))) {
			// Not synced yet is ordinary, not exceptional -- the host shows a
			// placeholder and the file may arrive later
			return { error: 'not-found' };
		}
		return { bytes: await IOUtils.read(path), mimeType: contentType };
	}

	/**
	 * The inverse of resolve: bytes the host produced (a pasted or dropped
	 * image) become an embedded-image attachment of the surface's item, so that
	 * a later resolve() can find them.
	 *
	 * Both hosts keep their image bytes in an in-memory blob store that nothing
	 * persists, so an image that does not pass through here is gone as soon as
	 * the iframe goes away.
	 *
	 * @param {Object} request
	 * @param {String} request.dataURL - base64 data: URL from the host
	 * @param {Zotero.Item} request.ownerItem - the item to attach to
	 * @return {Promise<Object>} { attachmentKey } or { error }
	 */
	this.importFromDataURL = async function ({ dataURL, ownerItem }) {
		try {
			if (!ownerItem || !ownerItem.id) {
				return { error: 'no-owner' };
			}
			let blob = _dataURLToBlob(dataURL);
			if (!blob) {
				return { error: 'bad-data-url' };
			}
			if (!IMAGE_TYPES.includes(blob.type)) {
				return { error: 'not-an-image' };
			}
			let attachment = await Zotero.Attachments.importEmbeddedImage({
				blob,
				parentItemID: ownerItem.id
			});
			return { attachmentKey: attachment.key };
		}
		catch (e) {
			Zotero.logError(e);
			return { error: String(e.message || e) };
		}
	};

	function _dataURLToBlob(dataURL) {
		let parts = String(dataURL || '').split(',');
		let match = /^data:(.*?)(;base64)?$/.exec(parts[0] || '');
		if (!match || !parts[1]) {
			return null;
		}
		let binary = atob(parts[1]);
		let bytes = new Uint8Array(binary.length);
		for (let i = 0; i < binary.length; i++) {
			bytes[i] = binary.charCodeAt(i);
		}
		return new Blob([bytes], { type: match[1] });
	}

	/**
	 * A main-figure crop, addressed by the paper's key and the figure id.
	 *
	 * These are derived from a PDF the user already has and are handed to the
	 * model as part of an answer, so they need no ownership test beyond the
	 * item existing and the crop being in its cache.
	 */
	async function _fromFigure({ itemKey, figureId }) {
		let item = Zotero.Items.getByLibraryAndKey(Zotero.Libraries.userLibraryID, itemKey)
			|| _findInAnyLibrary(itemKey);
		if (!item) {
			return { error: 'not-found' };
		}
		let attachment = item.isAttachment() ? item : await item.getBestAttachment();
		if (!attachment?.isPDFAttachment?.()) {
			return { error: 'not-found' };
		}
		let entries = await Ahafrog.AI.MainFigures.rankedManifestFigures(
			attachment, Number.MAX_SAFE_INTEGER
		);
		let entry = entries.find(e => e.id === figureId);
		if (!entry) {
			return { error: 'not-found' };
		}
		let dir = await Ahafrog.AI.MainFigures.cacheDirForAttachment(attachment);
		let path = Ahafrog.AI.MainFigures.figurePath(dir, entry.file);
		if (!(await IOUtils.exists(path))) {
			return { error: 'not-found' };
		}
		return { bytes: await IOUtils.read(path), mimeType: 'image/png' };
	}

	function _findInAnyLibrary(itemKey) {
		for (let library of Zotero.Libraries.getAll()) {
			let item = Zotero.Items.getByLibraryAndKey(library.libraryID, itemKey);
			if (item) {
				return item;
			}
		}
		return null;
	}
};
