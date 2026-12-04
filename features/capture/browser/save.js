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
 * A PDF from the browser tab, into the project: an item with full metadata
 * and the file attached, and a ledger entry saying where it came from.
 *
 * Built from the pieces "Add by Identifier" and the connector already use,
 * not a parallel path. The parent comes from the DOI through the DOI
 * translators (Zotero.AI.SaveFromSearch, which also finds an existing item
 * rather than duplicating it). The file is normally the one the tab itself
 * received (request.file, taken off the browser's own response), so a bot
 * check or a one-time link that would refuse a second request does not
 * matter; it is checked to be a PDF and added with importFromFile. Without
 * it, the file comes down through Zotero.Attachments.importFromURL, in the
 * default cookie jar the tab browses in. Either way a sign-in page in place
 * of the PDF is refused rather than stored. Without a DOI, the PDF is saved
 * on its own and Zotero's metadata retrieval makes the parent from the
 * file, as for a dropped PDF.
 *
 * @namespace
 */
Zotero.WebBrowser.Save = new function () {
  // One entry point; the rest are the existing savers it strings together

  // Saves run one after another. Two PDFs of one paper arriving together
  // (a framed viewer and its download link) would otherwise both miss the
  // other's new item and make the paper twice
  let queue = Promise.resolve();

  /**
   * @param {Object} request
   * @param {String} request.url - the PDF
   * @param {String} [request.pageURL] - the page it was reached from
   * @param {String} [request.file] - the PDF as the tab received it, a temp
   *     file this removes when done
   * @param {String} [request.doi]
   * @param {String} [request.title] - the page's title, for an item the
   *     DOI translators could not fill
   * @param {Boolean} [request.viaInstitution] - reached through LibKey
   * @param {Object} [request.institution] - { libkeyLibraryID }
   * @param {Zotero.Collection} [request.collection] - the project; the
   *     user library without one
   * @return {Promise<Object>} { item, attachment, existed }
   */
  this.savePDF = async function ({
    url,
    pageURL,
    file,
    doi,
    title,
    viaInstitution = false,
    institution = null,
    collection
  }) {
    if (!/^https?:\/\//i.test(url || '')) {
      throw new Error('WebBrowser: not a web address: ' + url);
    }
    let run = queue.then(() => _save({ url, pageURL, file, doi, title, viaInstitution, institution, collection }));
    queue = run.catch(() => {});
    try {
      return await run;
    } finally
    {
      if (file) {
        IOUtils.remove(file).catch((e) => Zotero.logError(e));
      }
    }
  };

  async function _save({ url, pageURL, file, doi, title, viaInstitution, institution, collection }) {
    if (file && !(await _isPDF(file))) {
      throw new Error('WebBrowser: the page sent something other than a PDF: ' + url);
    }
    let libraryID = collection ? collection.libraryID : Zotero.Libraries.userLibraryID;
    let item = null;
    if (doi) {
      item = await Zotero.AI.SaveFromSearch.save({ doi, title, url: pageURL || url }, {
        libraryID,
        collectionID: collection?.id
      });
      if (collection && !item.inCollection(collection.id)) {
        item.addToCollection(collection.id);
        await item.saveTx();
      }
    }

    // The same paper opened twice gets one PDF, not two
    let existing = item && (await _existingPDF(item, url));
    if (existing) {
      return { item, attachment: existing, existed: true };
    }

    let attachment;
    if (file) {
      attachment = await Zotero.Attachments.importFromFile({
        file,
        libraryID,
        parentItemID: item ? item.id : undefined,
        collections: !item && collection ? [collection.id] : undefined,
        title: 'Full Text PDF',
        fileBaseName: item ? (await Zotero.Attachments.getRenamedFileBaseNameIfAllowedType(item, file)) || undefined : undefined,
        contentType: 'application/pdf'
      });
      attachment.setField('url', url);
      attachment.setField('accessDate', 'CURRENT_TIMESTAMP');
      await attachment.saveTx();
    } else
    {
      attachment = await Zotero.Attachments.importFromURL({
        libraryID,
        url,
        parentItemID: item ? item.id : undefined,
        collections: !item && collection ? [collection.id] : undefined,
        contentType: 'application/pdf',
        referrer: pageURL || undefined,
        renameIfAllowedType: !!item
      });
    }

    if (!item) {
      // Metadata from the PDF itself; failing that, the attachment is
      // still in the project and the user can retrieve it by hand
      try {
        await Zotero.RecognizeDocument.recognizeItems([attachment]);
        item = attachment.parentItem || null;
      }
      catch (e) {
        Zotero.debug('WebBrowser: metadata retrieval failed: ' + e, 2);
      }
    }

    await Zotero.AI.Ledger.Hooks.recordBrowserImport({
      item: item || attachment,
      attachment,
      url,
      pageURL,
      doi,
      viaInstitution,
      institution
    });
    return { item: item || attachment, attachment, existed: false };
  }

  // %PDF within the first kilobyte, as Zotero.MIME sniffs it
  async function _isPDF(path) {
    let head = await IOUtils.read(path, { maxBytes: 1024 });
    return new TextDecoder('latin1').decode(head).includes('%PDF-');
  }

  // A PDF the paper already has, with its file on this computer: an
  // attachment whose file never synced down is no PDF to read
  async function _existingPDF(item, url) {
    let pdfs = Zotero.Items.get(item.getAttachments()).filter((a) => a.isPDFAttachment());
    pdfs.sort((a, b) => (b.getField('url') == url) - (a.getField('url') == url));
    for (let pdf of pdfs) {
      if (await pdf.fileExists()) {
        return pdf;
      }
    }
    return null;
  }
}();
