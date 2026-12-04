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
 * The notebook workspace: a tab that holds a conversation grounded in a
 * collection.
 *
 * A tab rather than a pane in the item pane. Open Notebook's unit of work is a
 * notebook -- a set of sources you ask questions across -- and that doesn't fit
 * in a sidebar next to one item's metadata. It also maps onto something Zotero
 * already has: a collection is a notebook, and its items are the sources, so no
 * new container type is introduced.
 *
 * Modelled on Zotero.Notes, which is the closest existing manager: open() adds
 * a tab and mounts an element into its container, instances are tracked by tab
 * ID, and behaviour like restoring after a restart is contributed to
 * Zotero_Tabs.tabHooks.
 *
 * @namespace
 */
Zotero.AI = Zotero.AI || {};

Zotero.AI.Notebook = new function () {
  // tabID -> <ai-notebook>
  var _instances = new Map();

  // A notebook's canvas needs an item to hang off, because that is what
  // Zotero.Canvas.Store attaches to -- but a notebook is a collection. Rather
  // than teach the canvas about collections, the notebook keeps one item whose
  // only job is to own that canvas. It is a real item in the collection, so it
  // syncs, trashes and exports like everything else; it is found by tag rather
  // than by title, so renaming the collection does not orphan the canvas.
  const CANVAS_ANCHOR_TAG = 'AI/Notebook Canvas';
  // What RunImport tags an imported agent run with, on both the attachment and
  // its summary note
  const RUN_TAG = 'AI/Run';
  // A note that came back out of the notebook's canvas
  const CANVAS_CAPTURE_TAG = 'AI/Canvas Capture';
  // What Studio.Import tags a design it brought into the library with
  const DESIGN_TAG = 'AI/Design';

  /**
   * The item that owns this notebook's canvas, created on first use.
   *
   * @param {Integer} collectionID
   * @return {Promise<Zotero.Item|null>}
   */
  /**
   * A figure as a canvas card: an image paragraph, then its caption.
   *
   * @param {String} src - figures/KEY-fN.png, or a data: URL
   * @param {String} caption
   * @return {String}
   */
  this.figureCardHTML = function (src, caption) {
    let esc = Zotero.Utilities.htmlSpecialChars;
    return `<p><img src="${esc(src)}" alt="${esc(caption)}"/></p><p><em>${esc(caption)}</em></p>`;
  };

  this.canvasAnchor = async function (collectionID) {
    let collection = Zotero.Collections.get(collectionID);
    if (!collection) {
      return null;
    }
    // Read the members from the database, not through collection
    // .getChildItems(): that call reaches for every item object and throws
    // UnloadedDataException when they are not loaded, which is the trap that
    // left the home screen blank at launch. This runs from a menu that can
    // be used before anything has loaded the library's items -- and now also
    // from the collection context menu, which is reachable on first click.
    let ids = await Zotero.DB.columnQueryAsync(
      "SELECT itemID FROM collectionItems WHERE collectionID=? " +
      "AND itemID NOT IN (SELECT itemID FROM deletedItems)",
      [collectionID]
    );
    let members = await Zotero.Items.getAsync(ids);
    // getAsync() loads primary data; hasTag() needs the 'tags' type, and
    // asks for it with _requireData(), which throws rather than loading it.
    // Exactly the shape that made the AI session list fail one line after
    // its first fix -- getting past Items.get() is not the same as having
    // the field you are about to read.
    await Zotero.Items.loadDataTypes(members, ['tags']);
    let existing = members.
    find((item) => item && !item.deleted && item.hasTag(CANVAS_ANCHOR_TAG));
    if (existing) {
      return existing;
    }
    let item = new Zotero.Item('document');
    item.libraryID = collection.libraryID;
    item.setField('title', collection.name);
    item.addTag(CANVAS_ANCHOR_TAG);
    item.addToCollection(collectionID);
    await item.saveTx();
    return item;
  };

  /**
   * Capture the notebook's canvas back into the collection as a note.
   *
   * The return edge. A canvas is where the thinking is arranged; a note is
   * what the rest of Zotero can read, search, cite and sync -- so the way back
   * is an ordinary note item, not a new kind of object. It exports through the
   * note adapter, so images come out as <img data-attachment-key=...> and
   * survive; the attachments are re-parented onto the note so they are not
   * erased as unreferenced when the canvas item is next tidied.
   *
   * @param {Integer} collectionID
   * @param {Object} [options]
   * @param {Window} [options.win]
   * @return {Promise<Zotero.Item|null>} the note, or null if there was nothing
   */
  this.captureCanvas = async function (collectionID, { win } = {}) {
    let anchorItem = await this.canvasAnchor(collectionID);
    if (!anchorItem) {
      return null;
    }
    // Reuse the canvas if it is already open. Capturing should not make a tab
    // appear: the user asked for a note, not for the canvas.
    let existing = Zotero.Canvas.getByItem(anchorItem);
    let instance = existing || (await Zotero.Canvas.open({
      item: anchorItem,
      window: win || Zotero.getMainWindow()
    }));
    let result;
    try {
      await instance.whenReady();
      result = await instance.exportNoteHTML();
    } finally
    {
      if (!existing) {
        await instance.close();
      }
    }
    if (result?.error || !result?.html) {
      Zotero.debug('Notebook: canvas capture failed -- ' + (result?.error || 'empty'));
      return null;
    }
    // An empty canvas exports a document with no content, and a note saying
    // nothing is worse than no note. Text alone is the wrong test though: a
    // canvas holding one image has no text and is very much not empty.
    let hasText = !!Zotero.Utilities.trimInternal(
      Zotero.Utilities.unescapeHTML(result.html)).length;
    let hasEmbed = /<(img|table|pre|blockquote|hr)\b/i.test(result.html);
    if (!hasText && !hasEmbed) {
      return null;
    }
    let note = new Zotero.Item('note');
    note.libraryID = anchorItem.libraryID;
    note.setNote('<p></p>');
    note.addTag(CANVAS_CAPTURE_TAG);
    note.addToCollection(collectionID);
    await note.saveTx();
    // Only now that the note has an id can its images be attached to it
    note.setNote(await _adoptImages(result.html, anchorItem, note));
    await note.saveTx();
    // Mirror the capture into the project's canvas/ folder. Best-effort on
    // purpose: the note is the deliverable and already saved, so a folder
    // that is missing or read-only must not turn a successful capture into
    // a failed one.
    try {
      let collection = Zotero.Collections.get(collectionID);
      if (collection && Zotero.Projects.isProject(collection)) {
        await Zotero.Projects.writeArtifact(
          collection, 'canvas',
          `${collection.name} canvas.html`,
          note.getNote()
        );
      }
    }
    catch (e) {
      Zotero.logError(e);
    }
    return note;
  };

  /**
   * Give the note its own copy of every image the canvas HTML references.
   *
   * Necessary, not tidy-up: NoteImages.resolve checks that an attachment's
   * parent is the item asking for it, so keys pointing at the canvas anchor
   * resolve to nothing once they are sitting in a note. Copying rather than
   * re-parenting, because the canvas still needs its own.
   *
   * An image that cannot be copied keeps its original key: a broken image is
   * better than a note that failed to save.
   */
  async function _adoptImages(html, fromItem, note) {
    let keys = new Set((html.match(/data-attachment-key="([A-Z0-9]+)"/g) || []).
    map((m) => m.slice('data-attachment-key="'.length, -1)));
    for (let key of keys) {
      try {
        let source = Zotero.Items.getByLibraryAndKey(fromItem.libraryID, key);
        if (!source || source.parentID !== fromItem.id) {
          continue;
        }
        let path = await source.getFilePathAsync();
        if (!path) {
          continue;
        }
        let copy = await Zotero.Attachments.importEmbeddedImage({
          blob: new Blob([await IOUtils.read(path)],
          { type: source.attachmentContentType || 'image/png' }),
          parentItemID: note.id
        });
        html = html.replaceAll(
          `data-attachment-key="${key}"`,
          `data-attachment-key="${copy.key}"`);
      }
      catch (e) {
        Zotero.logError(e);
      }
    }
    return html;
  }

  /**
   * The agent runs already imported into this notebook's collection.
   *
   * Coding sessions are opened per collection, and RunImport lands their
   * results back into that same collection -- so a notebook and a coding
   * session on the same collection are already looking at one set of work.
   * This is the read side of that: the notebook can show what the agent did
   * without knowing anything about how Coding runs.
   *
   * @param {Integer} collectionID
   * @return {Promise<Zotero.Item[]>} run attachments, newest first
   */
  this.codingRuns = async function (collectionID) {
    let collection = Zotero.Collections.get(collectionID);
    if (!collection) {
      return [];
    }
    return Zotero.Items.get(collection.getChildItems(true)).
    filter((item) => item &&
    !item.deleted &&
    item.isAttachment() &&
    item.attachmentContentType === 'application/json' &&
    item.hasTag(RUN_TAG)).
    sort((a, b) => b.dateAdded.localeCompare(a.dateAdded));
  };

  /**
   * The designs already brought into this notebook's collection.
   *
   * The counterpart to codingRuns: what Studio produced and someone kept, as
   * opposed to what Studio merely has open.
   *
   * @param {Integer} collectionID
   * @return {Promise<Zotero.Item[]>}
   */
  this.designs = async function (collectionID) {
    let collection = Zotero.Collections.get(collectionID);
    if (!collection) {
      return [];
    }
    return Zotero.Items.get(collection.getChildItems(true)).
    filter((item) => item && !item.deleted && item.isAttachment() &&
    item.hasTag(DESIGN_TAG)).
    sort((a, b) => b.dateAdded.localeCompare(a.dateAdded));
  };

  /**
   * Keep a Studio design in this notebook's collection.
   *
   * @param {Integer} collectionID
   * @param {String} projectID
   * @return {Promise<Zotero.Item|null>}
   */
  this.keepDesign = async function (collectionID, projectID) {
    return Zotero.Studio.Import.importProject({ collectionID, projectID });
  };

  /**
   * The design projects Studio currently holds.
   *
   * Passed straight through rather than filtered by collection: Studio's
   * workspace is not per-collection the way Coding's is, so pretending these
   * belong to this notebook would be a claim the data does not support. The
   * notebook shows them as "what the design workspace is working on".
   *
   * @return {Promise<Array|null>} null when the workspace is not running
   */
  this.designProjects = async function () {
    return Zotero.Studio.Projects.list();
  };

  /**
   * Open the design workspace.
   *
   * The same entry point the Tools menu uses -- two ways in that disagreed
   * about which workspace to open would be worse than one.
   *
   * @param {Object} [options]
   * @param {Window} [options.win]
   * @return {Promise<Boolean>}
   */
  this.openStudio = async function ({ win } = {}) {
    let instance = await Zotero.Studio.Tab.open({ window: win });
    return !!instance;
  };

  /**
   * Open a Coding session on this notebook's collection.
   *
   * Deliberately the same entry point the item pane uses rather than a
   * notebook-specific one: two ways into the same session that disagree about
   * which workspace it is would be worse than no second way in.
   *
   * @param {Integer} collectionID
   * @param {Object} [options]
   * @param {Window} [options.win]
   * @return {Promise<Boolean>}
   */
  this.openCoding = async function (collectionID, { win } = {}) {
    let collection = Zotero.Collections.get(collectionID);
    if (!collection) {
      return false;
    }
    await Zotero.AI.Coding.Bridge.openCollection(collection, {
      window: win || Zotero.getMainWindow()
    });
    return true;
  };

  /**
   * Open a notebook on a collection, or focus the one already open on it.
   *
   * Reopening rather than duplicating is deliberate: a notebook holds a
   * conversation, and two tabs on the same collection would be two histories
   * over the same sources with no way to tell them apart.
   *
   * @param {Integer} collectionID
   * @param {Object} [options]
   * @param {Window} [options.win]
   * @param {Boolean} [options.openInBackground]
   * @return {Promise<String|null>} the tab ID
   */
  this.open = async function (collectionID, { win, openInBackground } = {}) {
    win = win || Zotero.getMainWindow();
    if (!win) {
      return null;
    }

    let collection = Zotero.Collections.get(collectionID);
    if (!collection) {
      throw new Error(`No collection with ID ${collectionID}`);
    }

    for (let [tabID, notebook] of _instances) {
      if (notebook.collectionID === collectionID) {
        win.Zotero_Tabs.select(tabID);
        return tabID;
      }
    }

    let tabID;
    let { id, container } = win.Zotero_Tabs.add({
      type: 'notebook',
      title: collection.name,
      data: { collectionID },
      select: !openInBackground,
      // Tear the instance down with the tab, so reopening the collection
      // builds a fresh one rather than reviving an element whose container
      // has been detached
      onClose: () => this.unregister(tabID)
    });
    tabID = id;

    let notebook = win.document.createXULElement('ai-notebook');
    container.appendChild(notebook);
    notebook.tabID = id;
    notebook.collectionID = collectionID;
    _instances.set(id, notebook);

    container.addEventListener('tab-selection-change', (event) => {
      if (event.detail.selected) {
        notebook.onShown();
      }
    });

    await notebook.load();
    return id;
  };

  /**
   * @param {String} tabID
   * @return {Element|undefined}
   */
  this.getByTabID = function (tabID) {
    return _instances.get(tabID);
  };

  /**
   * Called when a notebook tab closes, so a reopened collection gets a fresh
   * instance rather than one pointing at a detached container.
   *
   * @param {String} tabID
   */
  this.unregister = function (tabID) {
    _instances.get(tabID)?.destroy();
    _instances.delete(tabID);
  };

  /**
   * The items a notebook is grounded in.
   *
   * Subcollections are included: a collection used as a notebook tends to be
   * the top of a small tree, and excluding the tree would silently answer from
   * part of what the user is looking at.
   *
   * Notes and attachments are left out -- Zotero.AI.Context pulls an item's own
   * notes in itself, and an attachment is reached through its parent.
   *
   * @param {Integer} collectionID
   * @return {Promise<Integer[]>}
   */
  this.getScopeItemIDs = async function (collectionID) {
    let collection = Zotero.Collections.get(collectionID);
    if (!collection) {
      return [];
    }
    // getChildItems() asserts the data is loaded rather than loading it, and
    // a collection reached from a restored tab may never have been opened
    await collection.loadDataType('childItems');
    let items = collection.getChildItems(false, false);
    for (let child of collection.getDescendents(false, 'collection')) {
      let sub = Zotero.Collections.get(child.id);
      if (sub) {
        await sub.loadDataType('childItems');
        items.push(...sub.getChildItems(false, false));
      }
    }
    let seen = new Set();
    return items.
    filter((item) => item.isRegularItem() && !seen.has(item.id) && seen.add(item.id)).
    map((item) => item.id);
  };

  /**
   * Find the note a collection's conversation is stored in.
   *
   * The note lives in the collection itself, so it travels with the notebook,
   * shows up in searches, and survives a client that has none of this code.
   *
   * @param {Integer} collectionID
   * @return {Promise<Zotero.Item|null>}
   */
  // Which of a notebook's sources the user switched off. Item keys, under
  // "<libraryID>/<collectionKey>", so the choice survives a restart; kept
  // in a pref rather than on the collection because it is how this reader
  // is reading the project, not a fact about the project
  const EXCLUDED_PREF = 'ai.notebook.excluded';

  function _readExcluded() {
    try {
      let parsed = JSON.parse(Zotero.Prefs.get(EXCLUDED_PREF) || '{}');
      return parsed && typeof parsed == 'object' ? parsed : {};
    }
    catch (e) {
      Zotero.debug(`AI.Notebook: unreadable ${EXCLUDED_PREF} (${e}); starting over`, 2);
      return {};
    }
  }

  function _excludedKey(collection) {
    return `${collection.libraryID}/${collection.key}`;
  }

  /**
   * @param {Integer} collectionID
   * @return {Integer[]} item IDs the user left out of this notebook
   */
  this.getExcluded = function (collectionID) {
    let collection = Zotero.Collections.get(collectionID);
    if (!collection) {
      return [];
    }
    let keys = _readExcluded()[_excludedKey(collection)] || [];
    return keys.
    map((key) => Zotero.Items.getIDFromLibraryAndKey(collection.libraryID, key)).
    filter((id) => id);
  };

  /**
   * @param {Integer} collectionID
   * @param {Integer[]} itemIDs
   */
  this.setExcluded = function (collectionID, itemIDs) {
    let collection = Zotero.Collections.get(collectionID);
    if (!collection) {
      return;
    }
    let all = _readExcluded();
    let keys = Zotero.Items.get(itemIDs || []).filter((item) => item).map((item) => item.key);
    if (keys.length) {
      all[_excludedKey(collection)] = keys;
    } else
    {
      delete all[_excludedKey(collection)];
    }
    Zotero.Prefs.set(EXCLUDED_PREF, JSON.stringify(all));
  };

  this.findConversationNote = async function (collectionID) {
    // The most recent one: a notebook can hold several conversations now,
    // and reopening it should land where the user left off
    return (await Zotero.AI.Sessions.notesForCollection(collectionID))[0] || null;
  };
}();
