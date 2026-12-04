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
 * The session store behind the Ask pane.
 *
 * A session is an ordinary note tagged AI/Conversation, which is what makes it
 * sync, appear in search and show up in the tag selector. There is deliberately
 * no table and no side index: everything needed to list, name and reopen a
 * conversation is already on the note, put there by Zotero.AI.Chat.
 *
 * Nothing here produces user-facing text. Names come from data -- an item
 * title, a collection name -- and a scope with no data to name it after gets an
 * empty string, which the pane replaces with a localized placeholder. This
 * module is XPCOM and has no element to bind Fluent to, and a stored English
 * label would not re-localize if the user switched language.
 *
 * @namespace
 */
Zotero.AI = Zotero.AI || {};

Zotero.AI.Sessions = new function () {
  const MAX_NAME = 60;

  // A kept answer, not a resumable thread. Distinct from
  // Zotero.AI.Chat.CONVERSATION_TAG so list() never offers to reopen one
  const ANSWER_TAG = 'AI/Answer';
  this.ANSWER_TAG = ANSWER_TAG;

  /**
   * Conversations, newest first.
   *
   * @param {Object} options
   * @param {Integer} options.libraryID
   * @param {Integer} [options.itemID] - only sessions whose scope includes it
   * @param {Integer} [options.collectionID] - only sessions pinned to it
   * @return {Promise<Object[]>} { note, noteID, title, scope, updated }
   */
  this.list = async function ({ libraryID, itemID, collectionID } = {}) {
    let search = new Zotero.Search();
    search.libraryID = libraryID;
    search.addCondition('tag', 'is', Zotero.AI.Chat.CONVERSATION_TAG);
    search.addCondition('itemType', 'is', 'note');
    let noteIDs = await search.search();

    let out = [];
    // getAsync, not get: search() returns ids straight from the database,
    // which are *registered* but not necessarily *loaded* -- and for that
    // state the sync getter throws UnloadedDataException rather than
    // returning nothing. Seen live on a real library at startup: the AI
    // session list threw before it built a single row.
    // getAsync() loads each note's *primary* data, which is not the same as
    // its content: getNote() requires the 'note' data type, and at startup
    // nothing has loaded it. So the previous fix here got past Items.get()
    // throwing and then threw one line later, from getNote(), for the same
    // underlying reason -- an unloaded data type on a fresh launch.
    let notes = await Zotero.Items.getAsync(noteIDs);
    await Zotero.Items.loadDataTypes(notes, ['note']);
    for (let note of notes) {
      if (note.deleted) {
        continue;
      }
      let scope = Zotero.AI.Chat.scopeFromNote(note);
      if (!scope) {
        // Written before scopes were stored. Its parent item is the only
        // thing that says what it is about
        scope = {
          kind: 'items',
          itemIDs: note.parentItemID ? [note.parentItemID] : [],
          collectionID: null,
          scopeName: ''
        };
      }
      if (itemID && !scope.itemIDs.includes(itemID) &&
      note.parentItemID !== itemID) {
        continue;
      }
      if (collectionID && scope.collectionID !== collectionID) {
        continue;
      }
      out.push({
        note,
        noteID: note.id,
        title: scope.scopeName || _titleFromNote(note),
        scope,
        updated: note.dateModified
      });
    }
    out.sort((a, b) => a.updated < b.updated ? 1 : -1);
    return out;
  };

  /**
   * @param {Object} options - { libraryID, kind, itemIDs, collectionID, name }
   * @return {Promise<Zotero.AI.Chat.Session>} already persisted, so it has a note
   */
  this.create = async function ({ libraryID, kind, itemIDs, collectionID, name }) {
    let scopeName = name || this.defaultName({ kind, itemIDs, collectionID });
    if (!name) {
      // Two conversations about the same paper would otherwise both be
      // called after it, leaving the user two identical rows to choose
      // between -- and an identical pair of notes in the notes list, which
      // is why this is stored rather than decorated at display time
      scopeName = await _disambiguate(scopeName, libraryID);
    }
    let session = new Zotero.AI.Chat.Session({
      libraryID,
      itemIDs: itemIDs || [],
      collectionID: collectionID || null,
      scopeKind: kind || 'items',
      scopeName
    });
    // A conversation about specific items is filed under the first of them,
    // so it travels with what it is about
    if (session.scopeKind === 'items' && session.itemIDs.length) {
      session.parentItemID = session.itemIDs[0];
    }
    await session.persist();
    return session;
  };

  /**
   * @param {Integer} noteID
   * @return {Zotero.AI.Chat.Session}
   */
  this.open = function (noteID) {
    let note = Zotero.Items.get(noteID);
    if (!note) {
      throw new Error(`No conversation note ${noteID}`);
    }
    return Zotero.AI.Chat.fromNote(note);
  };

  /**
   * The conversations kept with one paper, newest first.
   *
   * Synchronous on purpose: the item pane renders synchronously, and a
   * paper's child notes are already loaded by the time it is selected --
   * which is what lets this skip the search list() runs. Only single-paper
   * conversations count: an Ask-pane session over several papers is filed
   * under the first of them, but it is not a conversation about that one.
   *
   * @param {Zotero.Item} item
   * @param {Object} [options]
   * @param {Zotero.Item} [options.attachment] - a chapter of the item: its
   *     conversations instead of the whole item's
   * @return {Zotero.Item[]} the notes
   */
  this.notesForItem = function (item, { attachment = null } = {}) {
    if (!item || !item.isRegularItem()) {
      return [];
    }
    // A chapter's conversations and the whole book's are kept apart
    let part = attachment?.key || null;
    return Zotero.Items.get(item.getNotes()).
    filter((note) => {
      if (!note.getTags().some((t) => t.tag === Zotero.AI.Chat.CONVERSATION_TAG)) {
        return false;
      }
      let scope = Zotero.AI.Chat.scopeFromNote(note);
      return (!scope || scope.itemIDs.length <= 1) &&
      (scope?.attachmentKey || null) === part;
    }).
    sort(_newestFirst);
  };

  /**
   * The conversations filed in a collection, newest first.
   *
   * @param {Integer} collectionID
   * @return {Promise<Zotero.Item[]>}
   */
  this.notesForCollection = async function (collectionID) {
    let collection = Zotero.Collections.get(collectionID);
    if (!collection) {
      return [];
    }
    await collection.loadDataType('childItems');
    let notes = Zotero.Items.get(collection.getChildItems(true)).
    filter((item) => item.isNote() &&
    item.getTags().some((t) => t.tag === Zotero.AI.Chat.CONVERSATION_TAG));
    await Zotero.Items.loadDataTypes(notes, ['note']);
    return notes.sort(_newestFirst);
  };

  /**
   * Give a conversation a name of its own.
   *
   * Edits the one attribute on the stored note rather than re-saving the
   * conversation through a session: a session rebuilt from a note has lost
   * its citation indexes, so writing it back would turn every linked
   * citation in the saved answers into plain text just to change a title.
   *
   * @param {Integer} noteID
   * @param {String} title - '' goes back to the first question
   * @return {Promise<void>}
   */
  this.rename = async function (noteID, title) {
    let note = Zotero.Items.get(noteID);
    if (!note) {
      return;
    }
    title = (title || '').trim().slice(0, 200);
    let html = note.getNote().replace(/\s+data-ai-title="[^"]*"/, '');
    if (title) {
      let attr = ` data-ai-title="${encodeURIComponent(title)}"`;
      let wrapped = html.replace(/^(\s*<div\b[^>]*?)(\s*\/?>)/, `$1${attr}$2`);
      if (wrapped === html) {
        throw new Error(`Conversation note ${noteID} has no wrapper to name`);
      }
      html = wrapped;
    }
    note.setNote(html);
    await note.saveTx({
      notifierData: { autoSyncDelay: Zotero.Notes.AUTO_SYNC_DELAY }
    });
  };

  function _newestFirst(a, b) {
    if (a.dateModified == b.dateModified) {
      return b.id - a.id;
    }
    return a.dateModified < b.dateModified ? 1 : -1;
  }

  /**
   * Trash, not erase: a conversation the user deletes by accident is worth
   * being able to get back.
   *
   * @param {Integer} noteID
   * @return {Promise<void>}
   */
  this.remove = async function (noteID) {
    let note = Zotero.Items.get(noteID);
    if (!note) {
      return;
    }
    note.deleted = true;
    await note.saveTx();
  };

  /**
   * Lift one answer out of a conversation into a note of its own.
   *
   * Tagged AI/Answer rather than AI/Conversation: it is a result the user
   * chose to keep, not a thread to resume, and list() must not offer to
   * reopen it as one.
   *
   * @param {Zotero.AI.Chat.Session} session
   * @param {Integer} messageIndex
   * @return {Promise<Zotero.Item>}
   */
  this.saveAnswer = async function (session, messageIndex) {
    let message = session.messages[messageIndex];
    if (!message || message.role !== 'assistant') {
      throw new Error(`No answer at index ${messageIndex}`);
    }
    let note = new Zotero.Item('note');
    note.libraryID = session.libraryID;
    note.addTag(ANSWER_TAG, 1);
    if (session.itemIDs.length) {
      note.parentItemID = session.itemIDs[0];
    } else
    if (session.collectionID) {
      // A child note can't also be filed in a collection, so this is
      // either/or rather than both
      note.addToCollection(session.collectionID);
    }
    let title = session.scopeName || 'AI answer';
    // toNoteHTML, not toHTML: a saved answer has to carry its citations and
    // formulas, or the note shows "[item:KEY]" and "$V$" as raw text
    note.setNote(
      '<div data-schema-version="9">' +
      `<h1>${Zotero.Utilities.htmlSpecialChars(title)}</h1>` +
      Zotero.AI.Markdown.toNoteHTML(message.content, {
        index: message.index,
        libraryID: session.libraryID
      }) +
      '</div>'
    );
    await note.saveTx({
      notifierData: { autoSyncDelay: Zotero.Notes.AUTO_SYNC_DELAY }
    });
    return note;
  };

  /**
   * A name derived from what the scope points at.
   *
   * @param {Object} scope - { kind, itemIDs, collectionID }
   * @return {String} '' when there is no data to name it after
   */
  this.defaultName = function ({ kind, itemIDs, collectionID } = {}) {
    if (kind === 'collection' && collectionID) {
      let collection = Zotero.Collections.get(collectionID);
      return collection ? _clip(collection.name) : '';
    }
    if (kind === 'library') {
      return '';
    }
    let items = Zotero.Items.get(itemIDs || []).filter((item) => item);
    if (items.length === 1) {
      return _clip(items[0].getDisplayTitle());
    }
    // Two or more items have no single title to borrow, and "3 items" is a
    // label rather than data -- the pane builds that one, where it can be
    // localized and pluralized
    return '';
  };

  /**
   * Append " (2)", " (3)" … until the name is not already taken.
   *
   * Compared against every conversation in the library rather than only those
   * on the same item, because the name is what the user reads in the switcher
   * and in the notes list, and both are library-wide.
   *
   * @param {String} base
   * @param {Integer} libraryID
   * @return {Promise<String>}
   */
  async function _disambiguate(base, libraryID) {
    if (!base) {
      return base;
    }
    let taken = new Set(
      (await Zotero.AI.Sessions.list({ libraryID })).map((entry) => entry.title)
    );
    if (!taken.has(base)) {
      return base;
    }
    for (let n = 2; n < 1000; n++) {
      let candidate = `${base} (${n})`;
      if (!taken.has(candidate)) {
        return candidate;
      }
    }
    return base;
  }

  function _clip(text) {
    text = (text || '').trim();
    return text.length > MAX_NAME ? text.slice(0, MAX_NAME - 1) + '…' : text;
  }

  function _titleFromNote(note) {
    let match = note.getNote().match(/<h1>([^<]*)<\/h1>/);
    return match ? match[1] : '';
  }
}();
