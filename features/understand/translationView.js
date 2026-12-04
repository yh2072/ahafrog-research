/*
    ***** BEGIN LICENSE BLOCK *****

    Copyright © 2026 Ahafrog

    This file is part of Zotero.

    Zotero is free software: you can redistribute it and/or modify
    it under the terms of the GNU Affero General Public License as published by
    the Free Software Foundation, either version 3 of the License, or
    (at your option) any later version.

    ***** END LICENSE BLOCK *****
*/

/**
 * The reflowed paper (one column, reading order, optional translation), in
 * its own tab.
 *
 * A fallback now: the reflow people read is the reader's own Reading Mode,
 * which readerReadingMode.js extends with translation, Markdown and the PDF's
 * outline. Nothing in the UI opens this tab any more; it is still reached by
 * session restore of a saved 'translation' tab and by the retired in-place
 * overlay (pref ai.reader.inPlaceTranslation) when it has nowhere to draw.
 * It is the only reflow that works without a structured pack (from the
 * reader's pdf.js text layer), which is why it has not been deleted yet.
 *
 * It is a tab of our own rather than a view inside the reader because the
 * reader ships prebuilt here and exposes no view-level extension point -- only
 * its toolbar, selection popup and sidebar header.
 *
 * @namespace
 */
Zotero.AI = Zotero.AI || {};

Zotero.AI.TranslationView = new function () {
  var _instances = new Map();

  /**
   * Open (or focus) the reflow of an attachment.
   *
   * @param {Zotero.Item} attachment
   * @param {Object} [options]
   * @param {Window} [options.win]
   * @param {Object} [options.pdfDocument] - the reader's pdf.js document,
   *     for a file with no structured pack
   * @return {Promise<String>} tabID
   */
  this.open = async function (attachment, { win, pdfDocument } = {}) {
    win = win || Zotero.getMainWindow();
    if (!win || !attachment) {
      return null;
    }

    for (let [tabID, instance] of _instances) {
      if (instance.attachmentID === attachment.id) {
        win.Zotero_Tabs.select(tabID);
        return tabID;
      }
    }

    let parent = attachment.parentItem;
    let title = parent ? parent.getDisplayTitle() : attachment.getDisplayTitle();

    let tabID;
    let { id, container } = win.Zotero_Tabs.add({
      type: 'translation',
      title,
      data: { attachmentID: attachment.id },
      select: true,
      onClose: () => _instances.delete(tabID)
    });
    tabID = id;

    let view = win.document.createXULElement('ai-translation-view');
    container.append(view);
    view.attachmentID = attachment.id;
    view.pdfDocument = pdfDocument || null;
    _instances.set(tabID, { attachmentID: attachment.id, view });

    // After the element is in the tree: it renders progress as it goes, and
    // a long document should show that rather than an empty tab
    view.load().catch((e) => {
      Zotero.logError(e);
    });
    return tabID;
  };

  this.getByTabID = function (tabID) {
    return _instances.get(tabID);
  };
}();
