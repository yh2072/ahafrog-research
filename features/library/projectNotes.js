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
 * Markdown notes in a project's folder, as notes in its library.
 *
 * An agent working in the project (Claude Code in Coding, say) writes its
 * notes as Markdown files: notes/<name>.md, or into a paper's own folder,
 * papers/<Author-Year-Title>/<name>.md. Without this they stayed files --
 * not in the paper's notes, not searchable, not citable -- and the only way
 * in was pasting one into the note editor, which lost its tables and left it
 * under whatever item happened to be selected.
 *
 * Each such file and its note are one note:
 *
 *   - a new file becomes a note, its Markdown converted to note HTML, as a
 *     child of the paper it is about when that can be told -- it sits in the
 *     paper's folder, or names it (papers/<folder>/ in its text, or the
 *     paper's Author-Year at the start of its file name) -- and filed in the
 *     project otherwise;
 *   - a note already in the project with the same title is taken as that
 *     file's note rather than made again;
 *   - after that, whichever side changed is copied to the other: a file an
 *     agent rewrote updates the note, a note edited in the app rewrites the
 *     file. When both changed, the note keeps the user's edits and the file's
 *     version is saved beside it, so neither is lost.
 *
 * Which file is which note is kept in <project>/.ahafrog/notes.json, so the
 * files themselves carry nothing but what the user and the agent wrote.
 *
 * @namespace
 */
Zotero.ProjectNotes = new function () {
  const MAP_FILE = 'notes.json';
  const META_DIR = '.ahafrog';
  // How deep under notes/ a Markdown file is still a note
  const MAX_DEPTH = 3;

  let _running = new Map();
  let _writing = new Set();

  /** FNV-1a, enough to tell "changed" from "the same" */
  function hash(text) {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return (h >>> 0).toString(16);
  }

  function mapPath(folder) {
    return PathUtils.join(folder, META_DIR, MAP_FILE);
  }

  async function readMap(folder) {
    return IOUtils.readJSON(mapPath(folder)).catch(() => ({}));
  }

  async function writeMap(folder, map) {
    await IOUtils.makeDirectory(PathUtils.join(folder, META_DIR), { ignoreExisting: true });
    await IOUtils.writeJSON(mapPath(folder), map);
  }

  function relative(folder, path) {
    return path.slice(folder.length + 1).split(/[\\/]/).join('/');
  }

  /**
   * A header comment at the top of the file, off.
   *
   * An HTML comment there is addressed to whoever opens the file, not
   * something the note should say -- the Coding bridge writes
   * "<!-- ahafrog-managed: converted from <paper>.pdf ... -->" above a paper
   * it converted for its agents. The Markdown converter has no notion of a
   * comment and escapes it into visible text, so that line became the note's
   * first line and, by getNoteTitle(), its title in the items list: every
   * converted paper listed as "<!-- ahafrog-managed: converted from...".
   *
   * Only at the top. A comment further down is as likely to be inside a
   * fenced block, in a note *about* HTML, where it is the content.
   *
   * Dropping it from the note means a note the user edits is written back
   * without it, and the bridge then leaves that file alone -- which is what
   * the line itself promises ("delete this line to keep your own edits").
   *
   * @param {String} markdown
   * @return {String}
   */
  function stripHeaderComment(markdown) {
    return String(markdown || '').replace(/^(?:\s*<!--[\s\S]*?-->)+\s*/, '');
  }

  /**
   * The note's HTML for a Markdown file. Its first heading is the note's
   * title, so headings keep their levels.
   *
   * @param {String} markdown
   * @return {String}
   */
  this.toNoteHTML = function (markdown) {
    // Formulas as the note's math, so they open as formulas and survive the
    // export back to the file
    let html = Zotero.AI.Markdown.mathToHTML(
      Zotero.AI.Markdown.toHTML(stripHeaderComment(markdown), { shiftHeadings: false }));
    return '<div data-schema-version="9">' + html + '</div>';
  };

  /**
   * A note as Markdown, through the same Note Markdown export the app uses
   * for copying a note -- so a file written back reads the way an exported
   * note does.
   *
   * @param {Zotero.Item} note
   * @return {Promise<String>}
   */
  this.toMarkdown = async function (note) {
    try {
      // Loaded once per session; a no-op after the first call
      await Zotero.Translators.init();
    }
    catch (e) {
      Zotero.debug('ProjectNotes: translators did not load -- ' + e, 2);
    }
    let translation = new Zotero.Translate.Export();
    translation.setItems([note]);
    translation.setTranslator(Zotero.Translators.TRANSLATOR_ID_NOTE_MARKDOWN);
    let text = null;
    translation.setHandler('done', (obj, worked) => {
      if (worked) {
        text = obj.string.replace(/\r\n/g, '\n');
      }
    });
    try {
      await translation.translate();
    }
    catch (e) {
      Zotero.debug('ProjectNotes: Note Markdown export failed -- ' + e, 2);
    }
    if (text === null) {
      // No translator (a profile without bundled translators): plain text
      // rather than nothing
      text = Zotero.Utilities.unescapeHTML(note.getNote()).trim() + '\n';
    }
    // Tasks back to the Markdown they came from (toNoteHTML made them ☐/☑)
    return text.replace(/^(\s*[-*+]\s+)☐ /gm, '$1[ ] ').replace(/^(\s*[-*+]\s+)☑ /gm, '$1[x] ');
  };

  /**
   * What a note looks like to the comparison: its Markdown, so the note
   * editor re-wrapping the same content on open does not read as an edit.
   */
  async function noteDigest(note) {
    return hash((await Zotero.ProjectNotes.toMarkdown(note)).trim());
  }

  /** The Markdown files that are notes: notes/**, and each paper's folder */
  async function findFiles(folder) {
    let out = [];
    let walk = async (dir, depth) => {
      for (let path of await IOUtils.getChildren(dir).catch(() => [])) {
        let name = PathUtils.filename(path);
        if (name.startsWith('.')) {
          continue;
        }
        let info = await IOUtils.stat(path).catch(() => null);
        if (info?.type == 'directory') {
          if (depth < MAX_DEPTH) {
            await walk(path, depth + 1);
          }
        } else
        if (/\.(md|markdown)$/i.test(name) && !/\.conflict-[\d-]+\.md$/i.test(name)) {
          out.push(path);
        }
      }
    };
    await walk(PathUtils.join(folder, 'notes'), 1);
    for (let paper of await IOUtils.getChildren(PathUtils.join(folder, 'papers')).catch(() => [])) {
      for (let path of await IOUtils.getChildren(paper).catch(() => [])) {
        if (/\.(md|markdown)$/i.test(path)) {
          out.push(path);
        }
      }
    }
    return out;
  }

  /** The title a Markdown note gives itself: its first heading, else its name */
  function titleOf(markdown, path) {
    let heading = stripHeaderComment(markdown).match(/^\s*#{1,6}\s+(.+?)\s*#*\s*$/m);
    let title = heading ? heading[1] : PathUtils.filename(path).replace(/\.(md|markdown)$/i, '');
    // As the note's own title will read: no emphasis or code marks
    return title.replace(/[*_`]/g, '').replace(/\s+/g, ' ').trim();
  }

  function sameTitle(a, b) {
    let norm = (t) => String(t || '').replace(/[*_`\s]/g, '').toLowerCase();
    return !!a && norm(a) == norm(b);
  }

  /**
   * The paper a Markdown note is about, or null.
   *
   * In order: the paper whose folder it sits in; the paper whose folder its
   * text names (papers/<folder>/); the one paper whose folder name begins
   * with the same Author-Year as the file's name.
   */
  this.paperFor = async function (collection, path, markdown) {
    let folders = await Zotero.Projects.itemFolders(collection);
    let byFolder = new Map([...folders].map(([key, dir]) => [dir, key]));
    let lookup = async (key) => key ?
    Zotero.Items.getByLibraryAndKeyAsync(collection.libraryID, key) :
    null;

    let parent = PathUtils.parent(path);
    if (byFolder.has(parent)) {
      return lookup(byFolder.get(parent));
    }
    for (let match of markdown.matchAll(/papers\/([^/`\n]+)\//g)) {
      let named = [...byFolder.keys()].find((dir) => PathUtils.filename(dir) == match[1].trim());
      if (named) {
        return lookup(byFolder.get(named));
      }
    }
    let prefix = PathUtils.filename(path).match(/^([^-]+-\d{4})-/);
    if (prefix) {
      let hits = [...byFolder.keys()].filter((dir) => PathUtils.filename(dir).startsWith(prefix[1] + '-'));
      if (hits.length == 1) {
        return lookup(byFolder.get(hits[0]));
      }
    }
    return null;
  };

  /**
   * Bring a project's Markdown notes and its note items into line.
   *
   * @param {Zotero.Collection} collection - a project
   * @return {Promise<Object>} { created, adopted, toNote, toFile, conflicts }
   */
  this.sync = function (collection) {
    let key = collection?.libraryKey;
    if (!key || !Zotero.Projects?.isProject(collection)) {
      return Promise.resolve(null);
    }
    if (_running.has(key)) {
      return _running.get(key);
    }
    let run = this._sync(collection).finally(() => _running.delete(key));
    _running.set(key, run);
    return run;
  };

  this._sync = async function (collection) {
    let result = { created: [], adopted: [], toNote: [], toFile: [], conflicts: [] };
    let folder = Zotero.Projects.folderFor(collection);
    let map = await readMap(folder);
    let files = await findFiles(folder);
    let present = new Set();

    // Notes in the project that no file claims yet: a file whose note was
    // made by hand (pasted into the editor) is matched to it by title
    // rather than given a second one
    let ids = await Zotero.DB.columnQueryAsync(
      "SELECT itemID FROM collectionItems WHERE collectionID=? " +
      "AND itemID NOT IN (SELECT itemID FROM deletedItems)",
      [collection.id]
    );
    let items = (await Zotero.Items.getAsync(ids || [])).filter(Boolean);
    await Zotero.Items.loadDataTypes(items);
    let claimed = new Set(Object.values(map).map((e) => e.key));
    let candidates = [];
    for (let item of items) {
      if (item.isNote()) {
        candidates.push(item);
      } else
      if (item.isRegularItem()) {
        candidates.push(...(await Zotero.Items.getAsync(item.getNotes())).filter(Boolean));
      }
    }
    await Zotero.Items.loadDataTypes(candidates);
    candidates = candidates.filter((n) => !claimed.has(n.key) && !n.deleted);
    // Papers with a folder of their own. A note under one of them is that
    // paper's, whatever it is called: matched by title alone, papers/A/
    // summary.md took paper B's "Summary", wrote A's text over it and moved
    // it under A -- B's note was gone, and A's citations pointed at B's
    let paperKeys = new Set((await Zotero.Projects.itemFolders(collection)).keys());
    let mayAdopt = (note, paper) => {
      let parent = note.parentItem;
      return !parent || paper && parent.id == paper.id || !paperKeys.has(parent.key);
    };

    for (let path of files) {
      let rel = relative(folder, path);
      present.add(rel);
      let markdown;
      try {
        markdown = await IOUtils.readUTF8(path);
      }
      catch {
        continue;
      }
      let fileHash = hash(markdown.trim());
      let entry = map[rel];
      let note = entry && (await Zotero.Items.getByLibraryAndKeyAsync(collection.libraryID, entry.key));
      if (entry && (!note || note.deleted)) {
        // The note was deleted or trashed in the app: the user's call,
        // not something to undo by recreating it
        continue;
      }
      try {
        if (!note) {
          let title = titleOf(markdown, path);
          let paper = await this.paperFor(collection, path, markdown);
          note = candidates.find((n) => sameTitle(n.getNoteTitle(), title) && mayAdopt(n, paper));
          if (note) {
            candidates.splice(candidates.indexOf(note), 1);
            result.adopted.push(rel);
          } else
          {
            note = new Zotero.Item('note');
            note.libraryID = collection.libraryID;
            result.created.push(rel);
          }
          note.setNote(this.toNoteHTML(markdown));
          // Under its paper when the file says which one; filed in
          // the project otherwise. An adopted note moves to the paper
          // the file names -- pasted in by hand, it went under
          // whatever was selected
          if (paper) {
            note.parentItemID = paper.id;
            note.setCollections([]);
          } else
          if (!note.parentItemID) {
            note.addToCollection(collection.id);
          }
          await note.saveTx({ skipSelect: true });
          map[rel] = {
            key: note.key,
            file: fileHash,
            note: await noteDigest(note),
            html: hash(note.getNote())
          };
          continue;
        }

        let fileChanged = fileHash != entry.file;
        // Unmodified since the last pass: no need to translate it again.
        // Every save of any note starts a pass, and exporting every note
        // in the project each time was a stall a few seconds after each
        // pause in typing
        let noteChanged = entry.html && entry.html == hash(note.getNote()) ?
        false :
        (await noteDigest(note)) != entry.note;
        if (fileChanged && noteChanged) {
          // Both moved: the note keeps the user's edits, and the file's
          // version is kept beside it rather than overwritten
          let stamp = new Date().toISOString().
          slice(0, 19).
          replace(/[T:]/g, '-');
          let copy = path.replace(/\.(md|markdown)$/i, `.conflict-${stamp}.md`);
          await IOUtils.writeUTF8(copy, markdown);
          await this._writeFile(path, note);
          result.conflicts.push(rel);
        } else
        if (fileChanged) {
          note.setNote(this.toNoteHTML(markdown));
          await note.saveTx({ skipSelect: true });
          result.toNote.push(rel);
        } else
        if (noteChanged) {
          await this._writeFile(path, note);
          result.toFile.push(rel);
        } else
        {
          // Re-wrapped without a change to what it says (the editor
          // opening it): the same note from here on
          entry.html = hash(note.getNote());
          continue;
        }
        map[rel] = {
          key: note.key,
          file: hash((await IOUtils.readUTF8(path)).trim()),
          note: await noteDigest(note),
          html: hash(note.getNote())
        };
      }
      catch (e) {
        Zotero.logError(e);
      }
    }
    // A file that is gone leaves its note alone; only the pairing goes
    for (let rel of Object.keys(map)) {
      if (!present.has(rel)) {
        delete map[rel];
      }
    }
    await writeMap(folder, map);
    return result;
  };

  /**
   * A note just made in the project, given its file in notes/ straight away
   * and paired with it, so every later edit in the app reaches the file.
   *
   * The "笔记" button used to leave notes/<date> note.html holding the empty
   * note as it was at creation: never updated, never read back, one more
   * each click -- a folder of blank pages that looked like the notes.
   *
   * @param {Zotero.Collection} collection - a project
   * @param {Zotero.Item} note - saved
   * @return {Promise<String>} the file's path
   */
  this.register = async function (collection, note) {
    let folder = Zotero.Projects.folderFor(collection);
    let markdown = await this.toMarkdown(note);
    let path = await Zotero.Projects.writeArtifact(
      collection, 'notes',
      `${new Date().toISOString().slice(0, 10)} note.md`,
      markdown
    );
    let map = await readMap(folder);
    map[relative(folder, path)] = {
      key: note.key,
      file: hash(markdown.trim()),
      note: await noteDigest(note),
      html: hash(note.getNote())
    };
    await writeMap(folder, map);
    return path;
  };

  this._writeFile = async function (path, note) {
    _writing.add(path);
    try {
      await IOUtils.writeUTF8(path, await this.toMarkdown(note));
    } finally
    {
      _writing.delete(path);
    }
  };

  /**
   * A note that is a file's, edited in the app: write the file now rather
   * than at the next sync, so an agent reading the folder sees the edit.
   */
  this.notify = async function (event, type, ids) {
    if (type != 'item' || event != 'modify') {
      return;
    }
    for (let id of ids) {
      let note = Zotero.Items.get(id);
      if (!note?.isNote?.()) {
        continue;
      }
      let collections = note.parentItem ? note.parentItem.getCollections() : note.getCollections();
      for (let collectionID of collections) {
        let collection = Zotero.Collections.get(collectionID);
        let project = collection && (Zotero.Projects.isProject(collection) ?
        collection :
        Zotero.Projects.projectFor(collection));
        if (project) {
          this._syncSoon(project);
        }
      }
    }
  };

  let _pending = new Map();

  /** sync(), once a burst of saves has settled */
  this._syncSoon = function (project) {
    let key = project.libraryKey;
    clearTimeout(_pending.get(key));
    _pending.set(key, setTimeout(() => {
      _pending.delete(key);
      this.sync(project).catch((e) => Zotero.logError(e));
    }, 1500));
  };

  if (Zotero.Notifier) {
    Zotero.Notifier.registerObserver(this, ['item'], 'projectNotes');
  }
}();