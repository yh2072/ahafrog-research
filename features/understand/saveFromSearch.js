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
 * Turn a search result into a library item.
 *
 * This is what makes a web-mode answer more than reading material: the papers
 * it cites carry DOIs, and a DOI is an identifier Zotero already knows how to
 * resolve into full metadata. Where that path is available it is preferred over
 * the four fields the search returned; where it is not, the four fields still
 * beat losing the paper.
 *
 * @namespace
 */
Zotero.AI = Zotero.AI || {};

Zotero.AI.SaveFromSearch = new function () {
  const CREATOR_TYPE = 'author';

  /**
   * Save one search result.
   *
   * @param {Object} paper - { title, authors, year, venue, doi, url }
   * @param {Object} options - { libraryID, collectionID }
   * @return {Promise<Zotero.Item>} the new item, or the existing one
   */
  this.save = async function (paper, { libraryID, collectionID } = {}) {
    if (paper.doi) {
      let existing = await _findByDOI(paper.doi, libraryID);
      if (existing) {
        // Saving the same paper twice is a normal thing to do by
        // accident; making a duplicate is not a normal thing to want
        return existing;
      }
      try {
        return await this.translateDOI(paper.doi, libraryID, collectionID);
      }
      catch (e) {
        Zotero.debug(`AI: no translator result for ${paper.doi} (${e}); ` +
        'saving what the search gave us', 2);
      }
    }
    return _minimal(paper, libraryID, collectionID);
  };

  /**
   * Resolve a DOI through the same path the Add by Identifier button uses.
   *
   * Separate and exported so tests can stub it, which is what keeps the
   * fallback in save() exercised rather than hypothetical.
   *
   * @param {String} doi
   * @param {Integer} libraryID
   * @param {Integer} [collectionID]
   * @return {Promise<Zotero.Item>}
   */
  this.translateDOI = async function (doi, libraryID, collectionID) {
    let translate = new Zotero.Translate.Search();
    translate.setIdentifier({ DOI: doi });
    // Be lenient about translators, as lookup.js is
    let translators = await translate.getTranslators();
    translate.setTranslator(translators);
    let items = await translate.translate({
      libraryID,
      collections: collectionID ? [collectionID] : [],
      saveAttachments: false
    });
    if (!items || !items.length) {
      throw new Error(`No translator result for ${doi}`);
    }
    return items[0];
  };

  async function _findByDOI(doi, libraryID) {
    let search = new Zotero.Search();
    search.libraryID = libraryID;
    search.addCondition('DOI', 'is', doi);
    let ids = await search.search();
    // getAsync: a search id may not be loaded yet, and get() throws for
    // exactly that case
    if (!ids.length) {
      return null;
    }
    return Zotero.Items.getAsync(ids[0]);
  }

  async function _minimal(paper, libraryID, collectionID) {
    let item = new Zotero.Item('journalArticle');
    item.libraryID = libraryID;
    item.setField('title', paper.title || '');
    if (paper.year) {
      item.setField('date', String(paper.year));
    }
    if (paper.venue) {
      item.setField('publicationTitle', paper.venue);
    }
    if (paper.url) {
      item.setField('url', paper.url);
    }
    if (paper.doi) {
      item.setField('DOI', paper.doi);
    }
    item.setCreators((paper.authors || []).map((name) => {
      // A search result gives one display string, not split names. Last
      // word as surname is wrong for some names, but it is what the data
      // supports -- and a translated item, where available, has the real
      // split already
      let parts = String(name).trim().split(/\s+/);
      let lastName = parts.pop() || String(name);
      return {
        creatorType: CREATOR_TYPE,
        lastName,
        firstName: parts.join(' ')
      };
    }));
    if (collectionID) {
      item.addToCollection(collectionID);
    }
    await item.saveTx();
    return item;
  }
}();
