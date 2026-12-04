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
 * "Walk me through this figure", on the reader's right-click menu.
 *
 * The reader has no layer over the page and no figure-aware hit testing, so
 * this works by comparing the pointer's page position against the boxes
 * MainFigures already recorded. Those boxes are in page coordinates, which is
 * what params.pagePosition carries -- unlike the viewer's percentages, which
 * are of the crop. This is the one place the two coordinate systems meet, and
 * only page coordinates are used here.
 *
 * params.pagePosition exists because of a patch to packages/reader. Without it
 * (a stale reader build, say) hitTest() simply finds nothing and the menu item
 * never appears -- the item pane still reaches the same viewer.
 *
 * @namespace
 */
Zotero.AI = Zotero.AI || {};

Zotero.AI.FigureMenu = new function () {
  let _registered = false;

  // itemID -> manifest figures. The context-menu handler cannot await:
  // appendCustomItemGroups throws if append() is called after the event turn
  // ("Append must be called directly and synchronously in the event"), and
  // reading a manifest is file I/O. So the manifest is warmed when the reader
  // renders and read synchronously when the menu opens
  const _figures = new Map();

  /**
   * Read an attachment's figures into memory, so the menu handler can stay
   * synchronous.
   *
   * @param {Integer} itemID
   * @return {Promise<void>}
   */
  this.warm = async function (itemID) {
    if (!itemID || _figures.has(itemID)) {
      return;
    }
    // Claim the slot before awaiting, so two readers opening at once do not
    // both read the same manifest
    _figures.set(itemID, []);
    try {
      let attachment = Zotero.Items.get(itemID);
      if (!attachment) {
        return;
      }
      let manifest = await Zotero.AI.MainFigures.readManifest(attachment);
      _figures.set(itemID, manifest && manifest.figures || []);
    }
    catch (e) {
      Zotero.debug(`AI.FigureMenu: no figures warmed for ${itemID} (${e})`, 2);
    }
  };

  /**
   * Forget what was warmed. For tests, and for a cache that was rebuilt.
   *
   * @param {Integer} [itemID] - all of them when omitted
   */
  this.forget = function (itemID) {
    if (itemID === undefined) {
      _figures.clear();
    } else
    {
      _figures.delete(itemID);
    }
  };

  /**
   * Does this point fall inside a known figure on this page?
   *
   * @param {Object[]} figures - manifest entries, { id, page, box }
   * @param {Object} pagePosition - { pageIndex, rects: [[x1, y1, x2, y2]] }
   * @return {Object|null} the entry, or null
   */
  this.hitTest = function (figures, pagePosition) {
    if (!pagePosition || !Array.isArray(pagePosition.rects) ||
    !pagePosition.rects.length) {
      return null;
    }
    let rect = pagePosition.rects[0];
    let x = rect[0];
    let y = rect[1];
    // Manifest pages are 1-based; the reader's pageIndex is 0-based
    let page = pagePosition.pageIndex + 1;
    return (figures || []).find((figure) => {
      if (figure.page !== page || !Array.isArray(figure.box) ||
      figure.box.length !== 4) {
        return false;
      }
      let [bx, by, bw, bh] = figure.box;
      return x >= bx && x <= bx + bw && y >= by && y <= by + bh;
    }) || null;
  };

  /**
   * Synchronous by necessity -- see the note on _figures.
   *
   * @param {Object} event - the reader event, { reader, doc, params, append }
   */
  this.onViewContextMenu = function (event) {
    let itemID = event.reader && event.reader.itemID;
    if (!itemID) {
      return;
    }
    let attachment = Zotero.Items.get(itemID);
    if (!attachment) {
      return;
    }
    let figure = this.hitTest(
      _figures.get(itemID) || [],
      event.params && event.params.pagePosition
    );
    if (!figure) {
      // Not over a figure -- or the manifest was never warmed, or the
      // reader build predates the pagePosition patch. Add nothing rather
      // than a disabled item; the menu is long enough already
      return;
    }
    let doc = event.doc;
    let menuitem = doc.createXULElement('menuitem');
    // The attribute rather than doc.l10n.setAttributes(): DOMLocalization
    // picks it up from the mutation either way, and this cannot throw on a
    // document that has no l10n attached -- which would take the whole
    // context menu down with it, inside the reader's event dispatch
    menuitem.setAttribute('data-l10n-id', 'ai-figure-walkthrough');
    menuitem.addEventListener('command', () => {
      _openViewer(doc, attachment, figure.id);
    });
    event.append(menuitem);
  };

  /**
   * Register once. Called at startup.
   */
  this.init = function () {
    if (_registered) {
      return;
    }
    // renderToolbar fires when a reader renders, which is the earliest hook
    // available -- Zotero.Reader exposes no tab-opened event. Warming here
    // means the manifest is in memory well before anyone right-clicks
    Zotero.Reader.registerEventListener('renderToolbar', (event) => {
      let itemID = event.reader && event.reader.itemID;
      if (itemID) {
        this.warm(itemID).catch((e) => Zotero.logError(e));
      }
    });
    Zotero.Reader.registerEventListener(
      'createViewContextMenu',
      (event) => this.onViewContextMenu(event)
    );
    _registered = true;
  };

  function _openViewer(doc, attachment, figureId) {
    let win = doc.defaultView.top;
    let target = win.document;
    let viewer = target.querySelector('ai-figure-viewer');
    if (!viewer) {
      viewer = target.createXULElement('ai-figure-viewer');
      target.documentElement.append(viewer);
    }
    viewer.open(attachment, figureId).catch((e) => Zotero.logError(e));
  }
}();
