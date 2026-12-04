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
 * "找文献" in the reader's selection popup: the same as selecting text in
 * the browser tab. The selection is the need, and paper search opens on the
 * paper's project with it.
 *
 * What gets selected most is an entry in the reference list. When the
 * selection holds a DOI, that one paper is what the user wants: the button
 * says "打开论文" and opens it in the browser tab, where the institution's
 * access and saving into the project are.
 *
 * Hangs off the reader's own extension point (renderTextSelectionPopup),
 * like the paraphrase, practice and translate actions.
 *
 * @namespace
 */
Zotero.WebBrowser.ReaderFind = new function () {
  // A whole paragraph is still a need; a page of text is not
  const MAX_NEED = 2000;
  const MIN_NEED = 4;

  var _registered = false;

  /**
   * Attach to the reader. Idempotent.
   */
  this.init = function () {
    if (_registered || !Zotero.Reader?.registerEventListener) {
      return;
    }
    Zotero.Reader.registerEventListener('renderTextSelectionPopup', _onRenderPopup);
    _registered = true;
  };

  this.destroy = function () {
    if (_registered) {
      Zotero.Reader.unregisterEventListener('renderTextSelectionPopup', _onRenderPopup);
      _registered = false;
    }
  };

  /**
   * The DOI in a selection, or null. A reference copied out of a PDF
   * often breaks the DOI across lines; the break comes back as a space
   * right after "doi.org/" or the "10.xxxx/" prefix, which is closed up.
   */
  this.doiIn = function (text) {
    let joined = String(text || '').
    replace(/(doi\.org\/|doi:)\s+/gi, '$1').
    replace(/(\b10\.\d{4,9}\/)\s+/g, '$1');
    // Several references selected at once name several papers: that is
    // a need to search with, not one paper to open
    let dois = new Set((joined.match(/\b10\.\d{4,9}\/[^\s"'<>]+/g) || []).
    map((d) => Zotero.WebBrowser.extractDOI(d)).
    filter(Boolean));
    return dois.size == 1 ? [...dois][0] : null;
  };

  /**
   * The project a reader's paper belongs to; the app's current one when
   * the paper is in none.
   */
  this.projectFor = function (reader, win) {
    let item = reader?.itemID && Zotero.Items.get(reader.itemID);
    let paper = item?.parentItem || item;
    for (let id of paper ? paper.getCollections() : []) {
      let project = Zotero.Projects.projectFor(Zotero.Collections.get(id));
      if (project) {
        return project;
      }
    }
    return Zotero.Projects.contextFor(win);
  };

  /**
   * Act on a selection: open the paper its DOI names, or search for papers
   * with it as the need.
   *
   * @param {Object} options
   * @param {String} options.text
   * @param {Object} [options.reader]
   * @return {Promise<Object|null>} the browser tab or the search dialog
   */
  this.find = async function ({ text, reader }) {
    let win = Zotero.getMainWindow();
    let collection = this.projectFor(reader, win);
    let doi = this.doiIn(text);
    if (doi) {
      return Zotero.WebBrowser.open({ url: 'https://doi.org/' + doi, collection, window: win });
    }
    let need = String(text || '').replace(/\s+/g, ' ').
    trim().
    slice(0, MAX_NEED);
    if (need.length < MIN_NEED) {
      return null;
    }
    if (!collection) {
      let [title, message] = await win.document.l10n.formatValues([
      'reader-af-find-papers',
      'web-browser-need-project']
      );
      await Zotero.AF.Dialog.show(win, { title, message, cancel: false });
      return null;
    }
    return Zotero.PaperSearch.Dialog.open(win, { collection, need });
  };

  function _t(id) {
    try {
      return Zotero.ftl.formatValueSync(id) || id;
    }
    catch {
      return id;
    }
  }

  function _onRenderPopup(event) {
    let { doc, append, params, reader } = event;
    let text = params?.annotation?.text;
    if (!text || text.trim().length < MIN_NEED) {
      return;
    }
    let doi = Zotero.WebBrowser.ReaderFind.doiIn(text);
    let row = doc.createElement('div');
    row.className = 'af-reader-actions';
    let button = doc.createElement('button');
    button.className = 'af-reader-action af-find-papers-action';
    button.textContent = _t(doi ? 'reader-af-open-paper' : 'reader-af-find-papers');
    if (doi) {
      button.title = 'https://doi.org/' + doi;
    }
    // The popup's params belong to the reader's window; a plain string
    // is what outlives the popup
    let selected = String(text);
    button.addEventListener('click', () => {
      Zotero.WebBrowser.ReaderFind.find({ text: selected, reader }).
      catch((e) => Zotero.logError(e));
    });
    row.append(button);
    append(row);
  }

  // Exposed for tests, which hand it a fake popup
  this._onRenderPopup = _onRenderPopup;
}();
