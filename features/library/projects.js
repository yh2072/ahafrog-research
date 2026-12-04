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
 * A project: one collection, one folder on disk, everything in it.
 *
 * The problem this solves is that the app's work was scattered by storage
 * engine rather than by subject. Papers lived in Zotero's `storage/<KEY>/`
 * under names it manages, Studio's output lived wherever Studio's daemon put
 * it, canvases and notebooks lived in the database as note items. Nothing the
 * user could open in Finder, and no single place that held "this piece of
 * research".
 *
 * A project puts them together without inventing a second database:
 *
 *   - A project *is* an ordinary Zotero collection with a folder attached. Not
 *     a new top-level entity -- collections already sync, already search,
 *     already carry tags and citations, and a project that was a separate table
 *     would have to re-earn all of it.
 *   - Papers go into the folder as real files, and the Zotero item points at
 *     them with a *linked-file* attachment rather than a stored copy. The item
 *     stays a first-class citizen of the library; the bytes stay somewhere the
 *     user chose and can open, back up, or put in git.
 *
 * The path is split in two on purpose, which is the same trick Zotero already
 * uses for linked attachments:
 *
 *   - the workspace root is *local* (a pref), because /Users/you/Research does
 *     not exist on your other machine;
 *   - each project's folder name is *synced* (a synced setting), because which
 *     folder belongs to which collection is the same fact everywhere.
 *
 * Storing an absolute path in a synced setting would have made every project
 * break on the second machine.
 *
 * @namespace
 */
Zotero.Projects = new function () {
  // Where the user keeps their research. Local: absolute paths are per-machine.
  const ROOT_PREF = 'ahafrog.workspaceRoot';
  // collectionKey -> { folder }. Synced: the mapping is machine-independent.
  const SETTING = 'ahafrogProjects';
  // Which project you are working in. Local, and a collection *key* rather
  // than an id: ids are per-database and would point at a stranger's
  // collection after a restore.
  const CURRENT_PREF = 'ahafrog.currentProject';

  /**
   * The subfolders every project gets.
   *
   * Fixed rather than configurable, and created up front rather than on first
   * write. A folder that appears only once a feature has been used tells the
   * user the feature does not exist; seeing `canvas/` sitting empty tells them
   * where their canvases will be. The names are what a person would call these
   * things, not what the code calls them -- this is a directory a human reads.
   */
  this.FOLDERS = ['papers', 'notes', 'canvas', 'draw', 'office', 'latex', 'studio', 'code', 'data', 'reports'];

  /**
   * The workspace root, or null when the user has not chosen one yet.
   *
   * @return {String|null}
   */
  this.getRoot = function () {
    let path = Zotero.Prefs.get(ROOT_PREF);
    return path || null;
  };

  /**
   * Where projects go when the user has not said: ~/Documents/AhaFrog Projects.
   *
   * @return {String}
   */
  this.defaultRoot = function () {
    return PathUtils.join(Services.dirsvc.get('Docs', Ci.nsIFile).path, 'AhaFrog Projects');
  };

  /**
   * The workspace root, choosing the default the first time it is needed.
   *
   * Asking "where should your research live?" before the user can open a
   * canvas or a coding session is a question with an obvious answer, asked at
   * the worst moment. So the first surface that needs a folder gets the
   * default, and the user can move it later in Settings.
   *
   * @return {Promise<String>}
   */
  this.ensureRoot = async function () {
    return this.getRoot() || this.setRoot(this.defaultRoot());
  };

  /**
   * @param {String} path - absolute path to the folder holding all projects
   */
  this.setRoot = async function (path) {
    if (!path) {
      throw new Error('Projects: a workspace root path is required');
    }
    await IOUtils.makeDirectory(path, { createAncestors: true, ignoreExisting: true });
    Zotero.Prefs.set(ROOT_PREF, path);
    // Teach Zotero itself about the root, so linked attachments inside it are
    // stored as relative paths. Without this every linked file records an
    // absolute path and the library breaks on the user's other machine --
    // exactly the failure the split above exists to avoid.
    //
    // But only when the user has no base directory of their own. That pref is
    // how their existing linked files are found: every one stored as
    // `attachments:<relative>` resolves against it, so moving it to the
    // workspace would make all of them point at files that are not there.
    let base = Zotero.Prefs.get('baseAttachmentPath');
    if (!base || base == path) {
      Zotero.Prefs.set('baseAttachmentPath', path);
      Zotero.Prefs.set('saveRelativeAttachmentPath', true);
    }
    return path;
  };

  /**
   * The whole collectionKey -> project map for a library.
   *
   * @param {Integer} [libraryID]
   * @return {Object}
   */
  this.getAll = function (libraryID = Zotero.Libraries.userLibraryID) {
    return Zotero.SyncedSettings.get(libraryID, SETTING) || {};
  };

  /**
   * The absolute folder for a collection, or null when it is not a project.
   *
   * Returns null rather than throwing when the root is unset: "not a project"
   * and "no workspace yet" are both ordinary states a caller has to render,
   * not errors.
   *
   * @param {Zotero.Collection} collection
   * @return {String|null}
   */
  this.folderFor = function (collection) {
    let root = this.getRoot();
    if (!root || !collection) {
      return null;
    }
    let entry = this.getAll(collection.libraryID)[collection.key];
    if (!entry?.folder) {
      return null;
    }
    return joinRelative(root, entry.folder);
  };

  /**
   * A subproject's folder is stored relative to the root as "Parent/Child",
   * with "/" whatever the platform -- it is a synced setting, and a Windows
   * machine and a Mac must read the same string the same way.
   */
  function joinRelative(root, rel) {
    return PathUtils.join(root, ...String(rel).split('/').filter(Boolean));
  }

  /**
   * The nearest project at or above a collection, or null.
   *
   * A subcollection of a project is that project's subproject. This is what
   * lets a surface opened inside a subcollection land in the right place even
   * before the subproject has a folder of its own.
   *
   * @param {Zotero.Collection} collection
   * @return {Zotero.Collection|null}
   */
  this.projectFor = function (collection) {
    let seen = new Set();
    while (collection && !seen.has(collection.id)) {
      if (this.isProject(collection)) {
        return collection;
      }
      seen.add(collection.id);
      collection = collection.parentID ?
      Zotero.Collections.get(collection.parentID) :
      null;
    }
    return null;
  };

  /**
   * @param {Zotero.Collection} collection
   * @return {Boolean} true when an ancestor is a project
   */
  this.isSubproject = function (collection) {
    if (!collection?.parentID) {
      return false;
    }
    return !!this.projectFor(Zotero.Collections.get(collection.parentID));
  };

  /**
   * @param {Zotero.Collection} collection
   * @return {Boolean}
   */
  this.isProject = function (collection) {
    return !!this.folderFor(collection);
  };

  /**
   * Make a collection into a project: pick a folder name, create the tree.
   *
   * Idempotent -- calling it on an existing project re-creates any subfolder
   * the user deleted and returns the same path, so it is safe to call on every
   * open rather than only on create.
   *
   * @param {Zotero.Collection} collection
   * @return {Promise<String>} the project's absolute folder
   */
  this.ensure = async function (collection) {
    let root = await this.ensureRoot();
    let all = this.getAll(collection.libraryID);
    let entry = all[collection.key];
    if (!entry?.folder) {
      // A subcollection of a project nests inside it on disk, so the
      // Finder tree matches the library tree. The parent is ensured first
      // -- a subproject cannot have a folder inside one that does not exist.
      let parent = collection.parentID ?
      Zotero.Collections.get(collection.parentID) :
      null;
      let prefix = '';
      if (parent && this.projectFor(parent)) {
        await this.ensure(parent);
        prefix = this.getAll(collection.libraryID)[parent.key].folder + '/';
      }
      let base = joinRelative(root, prefix);
      let name = await this._pickFolderName(base, collection, prefix);
      entry = { folder: prefix + name };
      all = { ...this.getAll(collection.libraryID), [collection.key]: entry };
      await Zotero.SyncedSettings.set(collection.libraryID, SETTING, all);
    }
    let folder = joinRelative(root, entry.folder);
    await IOUtils.makeDirectory(folder, { ignoreExisting: true });
    for (let sub of this.FOLDERS) {
      await IOUtils.makeDirectory(PathUtils.join(folder, sub),
      { ignoreExisting: true });
    }
    return folder;
  };

  /**
   * A folder name from the collection's own name, made safe and unique.
   *
   * Named after the collection rather than keyed by its ID because the point
   * of this feature is a directory a person can navigate. A folder called
   * `c8f3a1b2` would satisfy the code and defeat the purpose.
   */
  this._pickFolderName = async function (root, collection, prefix = '') {
    let base = String(collection.name || 'project').
    replace(/[\/\\:*?"<>|]/g, '-')
    // Leading dots hide the folder; trailing dots and spaces are invalid
    // on Windows and silently stripped, which would desync the name we
    // recorded from the one on disk
    .replace(/^\.+/, '').
    replace(/[\s.]+$/, '').
    slice(0, 60).
    trim() || 'project';
    let taken = new Set(Object.values(this.getAll(collection.libraryID)).
    map((e) => e.folder));
    // A subproject must not take the name of one of the fixed subfolders --
    // "Parent/canvas" is where Parent's canvases live, not a subproject
    let reserved = prefix ? new Set(this.FOLDERS) : new Set();
    let name = base;
    let n = 2;
    // Both checks matter: another project may have claimed the name, or an
    // unrelated folder may already sit there
    while (taken.has(prefix + name) || reserved.has(name) || (
    await IOUtils.exists(PathUtils.join(root, name)))) {
      name = `${base}-${n++}`;
    }
    return name;
  };

  /**
   * Bring an item's PDF into the project folder and re-point the library at it.
   *
   * The file moves rather than being copied: two copies of a paper, one in
   * Zotero's storage and one in the project, is the scattering this feature
   * exists to end -- and the stale one would be the one the user opens from
   * Finder.
   *
   * @param {Zotero.Item} attachment - a stored-file attachment
   * @param {Zotero.Collection} collection
   * @return {Promise<String|null>} the new path, or null when there is nothing to move
   */
  this.adoptAttachment = async function (attachment, collection) {
    if (!attachment?.isFileAttachment?.() ||
    attachment.attachmentLinkMode === Zotero.Attachments.LINK_MODE_LINKED_FILE) {
      return null;
    }
    let source = await attachment.getFilePathAsync();
    if (!source) {
      return null;
    }
    // Into the paper's own folder, papers/<Author-Year-Title>/, beside
    // everything else made from it
    let dir = await this.ensureItemFolder(attachment, collection);
    let target = await uniquePath(dir, PathUtils.filename(source));
    await IOUtils.move(source, target);
    // Set the link mode and path directly rather than calling
    // relinkAttachmentFile(): that method exists to repair a *stored* file,
    // and for a stored attachment it copies the file back into
    // storage/<KEY>/ -- so the move above would be undone and the user would
    // end up with the two copies this is meant to prevent.
    //
    // The item keeps its key, annotations and citations; only where its
    // bytes live changes. The attachmentPath setter rewrites an absolute
    // path under the base directory into the portable `attachments:` form
    // (see item.js getBaseDirectoryRelativePath).
    attachment.attachmentLinkMode = Zotero.Attachments.LINK_MODE_LINKED_FILE;
    attachment.attachmentPath = target;
    await attachment.saveTx();
    return target;
  };

  /**
   * Move every stored file in a collection into its project folder.
   *
   * The bulk form of adoptAttachment, and the thing that makes a project
   * folder actually contain the research rather than only promising to. Runs
   * one file at a time on purpose: each move is a filesystem operation plus a
   * database write, and a hundred at once would hold a transaction open for
   * the whole batch.
   *
   * Failures do not stop the run. A single unreadable file should not leave
   * half the collection migrated and the other half untouched with no record
   * of where the boundary was -- the caller gets a list of what failed.
   *
   * @param {Zotero.Collection} collection
   * @param {Object} [options]
   * @param {Function} [options.onProgress] - ({done, total, name})
   * @return {Promise<Object>} { moved, skipped, failed: [{title, reason}] }
   */
  this.adoptAll = async function (collection, { onProgress } = {}) {
    await this.ensure(collection);
    let items = collection.getChildItems(false);
    // Attachments hang off their parent, so the interesting set is the
    // children of the regular items, plus any standalone attachment
    let attachments = [];
    for (let item of items) {
      if (item.isAttachment()) {
        attachments.push(item);
        continue;
      }
      if (!item.isRegularItem()) {
        continue;
      }
      for (let id of item.getAttachments()) {
        let att = Zotero.Items.get(id);
        if (att?.isAttachment()) {
          attachments.push(att);
        }
      }
    }

    let result = { moved: 0, skipped: 0, failed: [] };
    let total = attachments.length;
    let done = 0;
    for (let attachment of attachments) {
      done++;
      onProgress?.({ done, total, name: attachment.getDisplayTitle() });
      try {
        let path = await this.adoptAttachment(attachment, collection);
        if (path) {
          result.moved++;
        } else
        {
          // Already linked, or a link-only attachment with no file --
          // not a failure, and counting it as one would make a
          // second run look like it broke something
          result.skipped++;
        }
      }
      catch (e) {
        Zotero.logError(e);
        result.failed.push({
          title: attachment.getDisplayTitle(),
          reason: String(e.message || e)
        });
      }
    }
    return result;
  };

  /**
   * Write something a feature just produced into the project folder.
   *
   * The database keeps the item -- that is what makes it searchable, citable
   * and syncable. This puts a readable copy on disk beside the papers, which
   * is what makes the folder the thing the user was promised: somewhere they
   * can open, back up, or put in git without the app running.
   *
   * A mirror, deliberately, not a move. The item stays authoritative; if the
   * two disagree the database wins, and a file the user edited by hand is not
   * silently read back in. Making the file authoritative would need conflict
   * handling this does not have.
   *
   * @param {Zotero.Collection} collection
   * @param {String} kind - one of FOLDERS
   * @param {String} filename
   * @param {String} content
   * @param {Object} [options]
   * @param {Zotero.Item} [options.item] - made from this one paper: written
   *     into the paper's own folder rather than the project's `kind` folder
   * @return {Promise<String>} the path written
   */
  this.writeArtifact = async function (collection, kind, filename, content, { item } = {}) {
    let dir = await this.folderForKind(collection, kind);
    if (item) {
      dir = await this.ensureItemFolder(item, collection);
    }
    let safe = String(filename || 'untitled').
    replace(/[\/\\:*?"<>|]/g, '-').
    replace(/^\.+/, '').
    slice(0, 120).
    trim() || 'untitled';
    // Never clobber a previous run's output: two syntheses of one project
    // are two documents, and losing the earlier one is losing work
    let path = await uniquePath(dir, safe);
    await IOUtils.writeUTF8(path, content);
    return path;
  };

  /**
   * `name` in `dir`, or `stem-2.ext`, `stem-3.ext`... when it is taken.
   *
   * Never clobber: two papers can share a filename, and the loser would be
   * gone with no way to tell which item lost it.
   */
  async function uniquePath(dir, name) {
    return uniqueIn(dir, name, '-');
  }

  /**
   * Where moved-to-Trash files go: the user's Trash on a Mac, the XDG one
   * on Linux. Windows' Recycle Bin is not a folder a file can be moved
   * into, so there they go to .ahafrog-trash in the workspace root, where
   * the user can still take them back.
   */
  function trashDir() {
    // Tests point this at a temporary folder rather than the user's Trash
    if (Zotero.Projects._trashDirOverride) {
      return Zotero.Projects._trashDirOverride;
    }
    let home = Services.dirsvc.get('Home', Ci.nsIFile).path;
    if (Zotero.isMac) {
      return PathUtils.join(home, '.Trash');
    }
    if (Zotero.isLinux) {
      return PathUtils.join(home, '.local', 'share', 'Trash', 'files');
    }
    let root = Zotero.Projects.getRoot();
    return root ? PathUtils.join(root, '.ahafrog-trash') : null;
  }

  /**
   * Whether there is somewhere a deleted work can be put back from.
   * Without one a delete would be for good, so it is not offered.
   */
  this.canTrash = function () {
    return !!trashDir();
  };

  /**
   * Where trashed works can be found again, for saying so to the user.
   */
  this.trashDir = function () {
    return trashDir();
  };

  /**
   * Move a file or folder to the system Trash, never over something
   * already there ("name 2", as Finder does).
   *
   * @param {String} path
   * @return {Promise<String>} where it went
   */
  this.moveToTrash = async function (path) {
    let trash = trashDir();
    if (!trash) {
      throw new Error('No Trash on this system');
    }
    await IOUtils.makeDirectory(trash, { createAncestors: true, ignoreExisting: true });
    let to = await uniqueIn(trash, PathUtils.filename(path), ' ');
    await IOUtils.move(path, to, { noOverwrite: true });
    return to;
  };

  async function uniqueIn(dir, name, sep) {
    let path = PathUtils.join(dir, name);
    let dot = name.lastIndexOf('.');
    let stem = dot > 0 ? name.slice(0, dot) : name;
    let ext = dot > 0 ? name.slice(dot) : '';
    let n = 2;
    while (await IOUtils.exists(path)) {
      path = PathUtils.join(dir, `${stem}${sep}${n++}${ext}`);
    }
    return path;
  }

  // -- One folder per paper ------------------------------------------------
  //
  // Inside a project, papers/ holds a folder for each item, named the way a
  // person would look for it -- "Vaswani-2017-Attention is all you need" --
  // with the item's PDF and everything made from it: note exports, AI
  // output, its paper agent. The type folders beside papers/ (canvas/,
  // studio/, code/...) keep what is made from the project as a whole.
  //
  // Which folder is which item's is recorded *in the folder*, in a small
  // marker file, rather than in the synced project setting. The setting
  // would grow by a line per paper in every project, and a user who renames
  // a folder in Finder would break a mapping kept elsewhere; a marker moves
  // with the folder, and the folder is found again by the item's key.
  //
  // An item in two projects has a folder in each, for what each project
  // makes from it. Its PDF stays in the first one: a linked attachment
  // points at one file, and a second copy would be the one whose
  // annotations do not match.

  const ITEM_MARKER = '.ahafrog-item.json';
  // Our own bookkeeping in a project folder: the migration log
  const META_DIR = '.ahafrog';

  // papers/ folder -> Map<itemKey, absolute folder>, read from the markers
  let _itemIndex = new Map();
  // itemKey@papers -> Promise, so two quick calls do not make two folders
  let _itemPending = new Map();

  /**
   * The item a folder belongs to: a paper's attachments, notes and
   * annotations live in the paper's folder, not in folders of their own.
   *
   * @param {Zotero.Item} item
   * @return {Zotero.Item}
   */
  this.itemForFolder = function (item) {
    let seen = 0;
    while (item?.parentItem && seen++ < 3) {
      item = item.parentItem;
    }
    return item || null;
  };

  /**
   * "Author-Year-Short title", safe on every filesystem.
   *
   * @param {Zotero.Item} item
   * @return {String}
   */
  this.itemFolderName = function (item) {
    let author = '';
    let year = '';
    if (item.isRegularItem()) {
      let creator = item.getCreators()[0];
      author = creator ? creator.lastName || creator.name || '' : '';
      year = item.getField('year') || '';
    }
    let title = String(item.getDisplayTitle() || item.getField('title') || '')
    // A trailing extension makes a standalone PDF's folder look like a file
    .replace(/\.(pdf|epub|html?)$/i, '');
    // A short title, cut at a word rather than mid-word where there is one
    if (title.length > 40) {
      let cut = title.slice(0, 40);
      let space = cut.lastIndexOf(' ');
      title = space > 20 ? cut.slice(0, space) : cut;
    }
    let name = [author, year, title].
    map((part) => String(part).
    replace(/[/\\:*?"<>|\n\r\t]/g, ' ').
    replace(/\s+/g, ' ').
    trim()).
    filter(Boolean).
    join('-').
    replace(/^\.+/, '').
    replace(/[\s.]+$/, '');
    return name || item.key;
  };

  /**
   * Every item folder under a papers/ folder, by item key.
   *
   * @param {String} papers
   * @param {Boolean} [rescan] - read the disk again rather than the cache
   * @return {Promise<Map<String,String>>}
   */
  async function itemIndex(papers, rescan) {
    if (!rescan && _itemIndex.has(papers)) {
      return _itemIndex.get(papers);
    }
    let index = new Map();
    let children = [];
    try {
      children = await IOUtils.getChildren(papers);
    }
    catch {

      // No papers/ yet is an empty index
    }for (let path of children) {
      let marker = await IOUtils.readJSON(PathUtils.join(path, ITEM_MARKER)).catch(() => null);
      if (marker?.key && !index.has(marker.key)) {
        index.set(marker.key, path);
      }
    }
    _itemIndex.set(papers, index);
    return index;
  }

  /**
   * The papers/ folder of the project a collection belongs to, or null.
   *
   * A subcollection that has no folder of its own yet is shown its nearest
   * project's; one that has is its own project for this purpose.
   */
  function papersFolder(collection) {
    let folder = Zotero.Projects.folderFor(collection);
    return folder ? PathUtils.join(folder, 'papers') : null;
  }

  /**
   * An item's folder in a project, if it has one. Makes nothing.
   *
   * @param {Zotero.Item} item - the paper, or any of its attachments or notes
   * @param {Zotero.Collection} collection
   * @return {Promise<String|null>}
   */
  this.itemFolderFor = async function (item, collection) {
    item = this.itemForFolder(item);
    let papers = collection && papersFolder(collection);
    if (!item || !papers) {
      return null;
    }
    let path = (await itemIndex(papers)).get(item.key);
    if (path && (await IOUtils.exists(path))) {
      return path;
    }
    // Renamed or moved in Finder since the cache was read: the marker
    // travelled with it, so read the disk again before saying there is none
    path = (await itemIndex(papers, true)).get(item.key);
    return path || null;
  };

  /**
   * Every item folder in a project, read from the disk.
   *
   * @param {Zotero.Collection} collection
   * @return {Promise<Map<String,String>>} itemKey -> absolute folder
   */
  this.itemFolders = async function (collection) {
    let papers = collection && papersFolder(collection);
    return papers ? new Map(await itemIndex(papers, true)) : new Map();
  };

  /**
   * An item's folder in a project, made if missing.
   *
   * @param {Zotero.Item} item - the paper, or any of its attachments or notes
   * @param {Zotero.Collection} collection
   * @return {Promise<String>}
   */
  this.ensureItemFolder = async function (item, collection) {
    item = this.itemForFolder(item);
    if (!item) {
      throw new Error('Projects: an item is required');
    }
    await this.ensure(collection);
    let papers = papersFolder(collection);
    let pendingKey = item.key + '@' + papers;
    if (_itemPending.has(pendingKey)) {
      return _itemPending.get(pendingKey);
    }
    let run = (async () => {
      let existing = await this.itemFolderFor(item, collection);
      if (existing) {
        return existing;
      }
      let base = this.itemFolderName(item).slice(0, 100);
      let dir = PathUtils.join(papers, base);
      let n = 2;
      while (await IOUtils.exists(dir)) {
        dir = PathUtils.join(papers, `${base}-${n++}`);
      }
      await IOUtils.makeDirectory(dir, { createAncestors: true, ignoreExisting: true });
      await IOUtils.writeJSON(PathUtils.join(dir, ITEM_MARKER), {
        key: item.key,
        libraryID: item.libraryID,
        title: item.getDisplayTitle()
      });
      (await itemIndex(papers)).set(item.key, dir);
      return dir;
    })().finally(() => _itemPending.delete(pendingKey));
    _itemPending.set(pendingKey, run);
    return run;
  };

  /**
   * The folder the project files pane should show for a selection.
   *
   * Nothing or several items selected: the project. One item, or one of its
   * attachments or notes: that item's folder, made if missing -- a paper
   * with no folder yet is where its PDF and notes will go, and showing the
   * project instead would send the user looking in the wrong place.
   *
   * @param {Zotero.Collection} collection - a project (or a subproject)
   * @param {Zotero.Item[]} items - the selection
   * @return {Promise<Object|null>} { folder, project, item } -- item is null
   *     at the project's root
   */
  this.folderForSelection = async function (collection, items) {
    let project = await this.ensure(collection);
    let subjects = new Set((items || []).map((i) => this.itemForFolder(i)).filter(Boolean));
    if (subjects.size != 1) {
      return { folder: project, project, item: null };
    }
    let [item] = subjects;
    return { folder: await this.ensureItemFolder(item, collection), project, item };
  };

  /**
   * Files that belong to an item but live outside its folder in this
   * project: its PDF when another project holds it, or an attachment the
   * user linked from elsewhere. Shown in the pane so the folder is not
   * mistaken for the paper having no PDF.
   *
   * @param {Zotero.Item} item
   * @param {String} folder - the item's folder in this project
   * @return {Promise<Object[]>} [{ path, attachment, project }] -- project is
   *     the name of the project whose folder holds the file, if any
   */
  this.filesElsewhere = async function (item, folder) {
    item = this.itemForFolder(item);
    if (!item) {
      return [];
    }
    let attachments = item.isRegularItem() ?
    Zotero.Items.get(item.getAttachments()) :
    item.isFileAttachment() ? [item] : [];
    let out = [];
    for (let attachment of attachments) {
      if (!attachment?.isFileAttachment()) {
        continue;
      }
      let path = await attachment.getFilePathAsync();
      if (path && PathUtils.parent(path) != folder) {
        let owner = this.list(item.libraryID).
        filter((p) => path.startsWith(p.folder + '/') || path.startsWith(p.folder + '\\'))
        // The deepest: a subproject's folder sits inside its parent's
        .sort((a, b) => b.folder.length - a.folder.length)[0];
        out.push({ path, attachment, project: owner?.collection.name || null });
      }
    }
    return out;
  };

  // Projects already brought to the per-item layout this session
  let _migrated = new Set();

  /**
   * Bring a project from the flat layout to one folder per paper.
   *
   * The old layout put every PDF straight into papers/, and each paper
   * agent under code/.ahafrog/agents/<KEY>/. Both move into the paper's own
   * folder now. Nothing is deleted and nothing is overwritten: a file is
   * moved and its attachment re-pointed in the same step, and every move is
   * recorded in <project>/.ahafrog/migrations.json so the user can see where
   * a file went. A failure leaves that file where it was and is logged; the
   * rest still move.
   *
   * Safe to run again -- there is nothing flat left to move -- and run on
   * every first open of a project in a session, which is how an existing
   * project gets the new layout without the user doing anything.
   *
   * @param {Zotero.Collection} collection
   * @return {Promise<Object>} { moved: [{ from, to, key }], failed: [{ path, reason }],
   *     kept: [{ path, reason }] -- left where it was because something is already there }
   */
  this.migrate = async function (collection) {
    let result = { moved: [], failed: [], kept: [] };
    let folder = this.folderFor(collection);
    if (!folder) {
      return result;
    }
    let papers = PathUtils.join(folder, 'papers');

    // PDFs lying directly in papers/, linked from this collection's items.
    // Read through SQL and getAsync rather than getChildItems(): Home opens
    // a project before the library has loaded any item, and then that throws
    let ids = await Zotero.DB.columnQueryAsync(
      "SELECT itemID FROM collectionItems WHERE collectionID=? " +
      "AND itemID NOT IN (SELECT itemID FROM deletedItems)",
      [collection.id]
    );
    let items = (await Zotero.Items.getAsync(ids || [])).filter(Boolean);
    await Zotero.Items.loadDataTypes(items);
    let attachments = [];
    for (let item of items) {
      if (item.isRegularItem()) {
        let children = (await Zotero.Items.getAsync(item.getAttachments())).filter(Boolean);
        await Zotero.Items.loadDataTypes(children);
        attachments.push(...children);
      } else
      if (item.isAttachment()) {
        attachments.push(item);
      }
    }
    for (let attachment of attachments) {
      if (attachment?.attachmentLinkMode != Zotero.Attachments.LINK_MODE_LINKED_FILE) {
        continue;
      }
      let from = attachment.getFilePath();
      if (!from || PathUtils.parent(from) != papers || !(await IOUtils.exists(from))) {
        continue;
      }
      try {
        let dir = await this.ensureItemFolder(attachment, collection);
        let to = await uniquePath(dir, PathUtils.filename(from));
        await IOUtils.move(from, to, { noOverwrite: true });
        attachment.attachmentPath = to;
        await attachment.saveTx();
        result.moved.push({ from, to, key: this.itemForFolder(attachment).key });
      }
      catch (e) {
        Zotero.logError(e);
        result.failed.push({ path: from, reason: String(e.message || e) });
      }
    }

    // Paper agents: code/.ahafrog/agents/<KEY>/ -> <paper>/agents/
    let agents = PathUtils.join(folder, 'code', META_DIR, 'agents');
    let children = [];
    try {
      children = await IOUtils.getChildren(agents);
    }
    catch {

      // No agents ever built here
    }for (let from of children) {
      let key = PathUtils.filename(from);
      // _analyses and the like are the project's, not one paper's
      if (key.startsWith('_')) {
        continue;
      }
      try {
        let item = await Zotero.Items.getByLibraryAndKeyAsync(collection.libraryID, key);
        if (!item) {
          continue;
        }
        let to = PathUtils.join(await this.ensureItemFolder(item, collection), 'agents');
        if (await IOUtils.exists(to)) {
          // Both exist: leave the old one for the user rather than
          // pick a winner between two agent builds
          continue;
        }
        await IOUtils.move(from, to, { noOverwrite: true });
        result.moved.push({ from, to, key });
      }
      catch (e) {
        Zotero.logError(e);
        result.failed.push({ path: from, reason: String(e.message || e) });
      }
    }

    await this._migrateCodingWorkspace(collection, folder, result);
    await this._migratePaperCaches(collection, folder, result);

    if (result.moved.length || result.failed.length || result.kept.length) {
      let log = PathUtils.join(folder, META_DIR, 'migrations.json');
      await IOUtils.makeDirectory(PathUtils.parent(log), { ignoreExisting: true });
      let entries = await IOUtils.readJSON(log).catch(() => []);
      entries.push({
        date: new Date().toISOString(),
        layout: 'papers/<item>/, Coding at the project root',
        moved: result.moved,
        failed: result.failed,
        kept: result.kept
      });
      await IOUtils.writeJSON(log, entries);
    }
    return result;
  };

  // -- The whole project, for the model ---------------------------------

  // Files whose text is worth reading as it is
  const TEXT_FILE = /\.(md|markdown|txt|html?|csv|tsv|json|tex|bib|py|r|R|ipynb|ya?ml)$/i;

  /**
   * Every top-level folder of a project an agent should be able to read:
   * papers, notes, canvases, data, documents, reports, code, subprojects --
   * everything but our own bookkeeping and the asking surface's own folder.
   *
   * @param {Zotero.Collection} collection
   * @param {Object} [options]
   * @param {String[]} [options.except] - folder names to leave out (the
   *     surface's own, e.g. 'studio')
   * @return {Promise<String[]>} absolute paths, papers and notes first
   */
  this.projectDirs = async function (collection, { except = [] } = {}) {
    return this.projectDirsIn(collection && this.folderFor(collection), { except });
  };

  /**
   * projectDirs() for a project folder given by path.
   *
   * @param {String} folder
   * @param {Object} [options] - { except }
   * @return {Promise<String[]>}
   */
  this.projectDirsIn = async function (folder, { except = [] } = {}) {
    if (!folder) {
      return [];
    }
    let out = [];
    for (let path of await IOUtils.getChildren(folder).catch(() => [])) {
      let name = PathUtils.filename(path);
      if (name.startsWith('.') || except.includes(name)) {
        continue;
      }
      if ((await IOUtils.stat(path).catch(() => null))?.type == 'directory') {
        out.push(path);
      }
    }
    let rank = (name) => {
      let i = ['papers', 'notes', 'canvas', 'data'].indexOf(name);
      return i < 0 ? 99 : i;
    };
    return out.sort((a, b) => rank(PathUtils.filename(a)) - rank(PathUtils.filename(b)) ||
    PathUtils.filename(a).localeCompare(PathUtils.filename(b)));
  };

  /**
   * What the project holds, as text a model can read: its papers, the
   * researcher's own notes, and the files in its folders -- names for all of
   * them, contents for the ones that are text -- within a character budget.
   *
   * For the surfaces that act on "the project" (a report, finding papers): the
   * papers alone are what the field says; the notes, data and drafts beside
   * them are what the researcher is doing with it, and a report or a search
   * that ignores them answers a different question.
   *
   * @param {Zotero.Collection} collection
   * @param {Object} [options]
   * @param {Integer} [options.budget] - characters, default 24000
   * @param {Boolean} [options.papers] - list the papers too (default true)
   * @return {Promise<String>} '' when the collection is not a project
   */
  this.projectContext = async function (collection, { budget = 24000, papers = true } = {}) {
    let folder = collection && this.folderFor(collection);
    if (!folder) {
      return '';
    }
    let parts = [`Project: ${collection.name}`];
    let left = budget;
    let add = (text) => {
      if (left <= 0) {
        return false;
      }
      text = text.length > left ? text.slice(0, left) + '\n[...]' : text;
      parts.push(text);
      left -= text.length;
      return left > 0;
    };
    let ids = await Zotero.DB.columnQueryAsync(
      "SELECT itemID FROM collectionItems WHERE collectionID=? " +
      "AND itemID NOT IN (SELECT itemID FROM deletedItems)",
      [collection.id]
    );
    let items = (await Zotero.Items.getAsync(ids || [])).filter(Boolean);
    await Zotero.Items.loadDataTypes(items);
    if (papers) {
      let list = items.filter((i) => i.isRegularItem()).
      map((i) => `- ${i.getDisplayTitle()}${i.getField('year') ? ` (${i.getField('year')})` : ''}`);
      if (list.length) {
        add(`\nPapers (${list.length}):\n` + list.slice(0, 80).join('\n'));
      }
    }
    // The researcher's notes: their own words come before any file
    for (let note of items.filter((i) => i.isNote())) {
      let text = Zotero.Utilities.unescapeHTML(note.getNote() || '').trim();
      if (text && !add(`\nNote "${note.getNoteTitle() || ''}":\n${text.slice(0, 4000)}`)) {
        break;
      }
    }
    // The folders: what is in them, and what the text files say
    let names = [];
    let texts = [];
    let walk = async (dir, rel, depth) => {
      for (let path of await IOUtils.getChildren(dir).catch(() => [])) {
        let name = PathUtils.filename(path);
        // Bookkeeping, environments and dependencies are not the project
        if (name.startsWith('.') || ['node_modules', '__pycache__', 'venv', 'env'].includes(name)) {
          continue;
        }
        let info = await IOUtils.stat(path).catch(() => null);
        if (!info) {
          continue;
        }
        let here = rel ? rel + '/' + name : name;
        if (info.type == 'directory') {
          names.push(here + '/');
          if (depth < 3 && names.length < 400) {
            await walk(path, here, depth + 1);
          }
        } else
        {
          names.push(here);
          if (TEXT_FILE.test(name) && info.size < 200000 && !here.startsWith('papers/')) {
            texts.push({ path, here, modified: info.lastModified });
          }
        }
      }
    };
    await walk(folder, '', 0);
    add('\nFiles in the project folder:\n' + names.slice(0, 400).join('\n'));
    // Newest first: what was touched last is what the work is about now
    texts.sort((a, b) => b.modified - a.modified);
    for (let { path, here } of texts) {
      let text;
      try {
        text = await IOUtils.readUTF8(path);
      }
      catch {
        continue;
      }
      if (/\.html?$/i.test(here)) {
        text = Zotero.Utilities.unescapeHTML(text);
      }
      text = text.trim();
      if (text && !add(`\n${here}:\n${text.slice(0, 6000)}`)) {
        break;
      }
    }
    return parts.join('\n');
  };

  // A paper's text and main figures, as Coding and Studio ground their
  // agents in them: one copy, in the paper's own folder
  const PAPER_TEXT = 'text.txt';
  const PAPER_FIGURES = 'figures';

  /**
   * Where a paper's text and main figures are kept for the agents: a
   * hidden folder inside the paper's own, papers/<Author-Year-Title>/.ahafrog/.
   *
   * One copy per paper. Coding and Studio each used to keep their own,
   * named by item key under their workspace (.ahafrog/papers/<KEY>/ and
   * studio/.ahafrog/papers/<KEY>/) -- the same text and figures twice, under
   * names nobody could map back to a paper.
   *
   * @param {Zotero.Item} item
   * @param {Zotero.Collection} collection - a project
   * @return {Promise<Object>} { dir, text, figures } -- absolute paths
   */
  this.paperCache = async function (item, collection) {
    let dir = PathUtils.join(await this.ensureItemFolder(item, collection), META_DIR);
    return { dir, text: PathUtils.join(dir, PAPER_TEXT), figures: PathUtils.join(dir, PAPER_FIGURES) };
  };

  /**
   * Where a Coding workspace put a paper's text: `.ahafrog/papers/<key>.txt`
   * at the project root, or in code/ for a workspace opened before Coding
   * moved to the root. The first that exists, or null.
   *
   * @param {String} folder - the project's folder
   * @param {String} key - the paper's item key
   * @return {Promise<String|null>}
   */
  this.paperTextPath = async function (folder, key) {
    let own = (await itemIndex(PathUtils.join(folder, 'papers'))).get(key);
    if (own) {
      let path = PathUtils.join(own, META_DIR, PAPER_TEXT);
      if (await IOUtils.exists(path)) {
        return path;
      }
    }
    for (let base of [folder, PathUtils.join(folder, 'code')]) {
      let path = PathUtils.join(base, META_DIR, 'papers', key + '.txt');
      if (await IOUtils.exists(path)) {
        return path;
      }
    }
    return null;
  };

  // What AhaFrog writes into a Coding workspace, so the agent in it finds
  // the project: these files carry this key when they are ours (agents.js)
  const CODING_MARKER = 'ahafrog-managed';

  /**
   * Coding's workspace moved from <project>/code/ to the project itself, so
   * the explorer shows the same folder as the project files pane, and an
   * agent started there reads papers/, notes/ and data/ directly. Code still
   * goes in code/.
   *
   * Moves what AhaFrog wrote into code/ -- .ahafrog/ (project.json, the
   * papers' text, runs), artifacts/ (whose registry paths are relative to
   * the workspace, so they stay valid), and AGENTS.md, CLAUDE.md, .mcp.json
   * and .vscode/tasks.json when they are still ours -- and re-points the
   * collection's binding. A file the researcher wrote is not ours and stays.
   *
   * Only for a workspace that was the project's own code/ folder: a folder
   * the user picked elsewhere is theirs, binding and all.
   */
  this._migrateCodingWorkspace = async function (collection, folder, result) {
    let Bindings = Zotero.AI?.Coding?.Bindings;
    let code = PathUtils.join(folder, 'code');
    let binding = Bindings ? await Bindings.get(collection.key) : null;
    if (binding && binding != code) {
      return;
    }
    let moveOne = async (from, to) => {
      try {
        await moveMerging(from, to, result);
      }
      catch (e) {
        Zotero.logError(e);
        result.failed.push({ path: from, reason: String(e.message || e) });
      }
    };
    let ours = async (path) => {
      try {
        return (await IOUtils.readUTF8(path)).includes(CODING_MARKER);
      }
      catch {
        return false;
      }
    };

    // .ahafrog/: everything but agents/, which is the paper agents' store
    // and has its own paths recorded in analyses
    let meta = PathUtils.join(code, META_DIR);
    let children = [];
    try {
      children = await IOUtils.getChildren(meta);
    }
    catch {

      // Coding never opened here
    }for (let from of children) {
      let name = PathUtils.filename(from);
      if (name != 'agents') {
        await moveOne(from, PathUtils.join(folder, META_DIR, name));
      }
    }
    await moveOne(PathUtils.join(code, 'artifacts'), PathUtils.join(folder, 'artifacts'));
    for (let name of ['AGENTS.md', 'CLAUDE.md', '.mcp.json']) {
      let from = PathUtils.join(code, name);
      if (await ours(from)) {
        await moveOne(from, PathUtils.join(folder, name));
      }
    }
    let tasks = PathUtils.join(code, '.vscode', 'tasks.json');
    if (await ours(tasks)) {
      await moveOne(tasks, PathUtils.join(folder, '.vscode', 'tasks.json'));
      await removeIfEmpty(PathUtils.parent(tasks));
    }

    if (binding == code) {
      await Bindings.set(collection.key, folder);
      result.moved.push({ from: code, to: folder, binding: collection.key });
    }
  };

  /**
   * The papers' text and figures, from the per-workspace copies Coding and
   * Studio used to keep -- .ahafrog/papers/, studio/.ahafrog/papers/ and,
   * before Coding moved to the root, code/.ahafrog/papers/ -- into each
   * paper's own folder (paperCache), once.
   *
   * These are copies of what the library already holds (its full-text index
   * and its figure crops), so a second copy identical to the one already
   * moved is removed rather than kept beside it; one that differs is kept
   * where it is and logged.
   */
  this._migratePaperCaches = async function (collection, folder, result) {
    let sources = ['', 'studio', 'code'].map((sub) => PathUtils.join(folder, sub, META_DIR, 'papers'));
    for (let source of sources) {
      let children = [];
      try {
        children = await IOUtils.getChildren(source);
      }
      catch {
        continue;
      }
      for (let path of children) {
        let name = PathUtils.filename(path);
        let key = name.replace(/\.txt$/, '');
        let item;
        try {
          item = /^[A-Z0-9]{8}$/.test(key) && (
          await Zotero.Items.getByLibraryAndKeyAsync(collection.libraryID, key));
        }
        catch {
          item = null;
        }
        if (!item) {
          continue;
        }
        try {
          let cache = await this.paperCache(item, collection);
          if (name.endsWith('.txt')) {
            await moveOrDropDuplicate(path, cache.text, result);
          } else
          {
            for (let fig of await IOUtils.getChildren(path)) {
              await moveOrDropDuplicate(fig, PathUtils.join(cache.figures, PathUtils.filename(fig)), result);
            }
            await removeIfEmpty(path);
          }
        }
        catch (e) {
          Zotero.logError(e);
          result.failed.push({ path, reason: String(e.message || e) });
        }
      }
      await removeIfEmpty(source);
    }
  };

  /**
   * Move a derived copy to `to`; when `to` already holds the same bytes,
   * drop this one instead of keeping a duplicate.
   */
  async function moveOrDropDuplicate(from, to, result) {
    let target = await IOUtils.stat(to).catch(() => null);
    if (!target) {
      await IOUtils.makeDirectory(PathUtils.parent(to), { createAncestors: true, ignoreExisting: true });
      await IOUtils.move(from, to, { noOverwrite: true });
      result.moved.push({ from, to });
      return;
    }
    let source = await IOUtils.stat(from);
    if (source.size == target.size) {
      let [a, b] = await Promise.all([IOUtils.read(from), IOUtils.read(to)]);
      if (a.length == b.length && a.every((byte, i) => byte == b[i])) {
        await IOUtils.remove(from);
        result.moved.push({ from, to, duplicate: true });
        return;
      }
    }
    result.kept.push({ path: from, reason: 'differs from ' + to });
  }

  /**
   * Move `from` to `to`. When both are folders, move what is inside one
   * entry at a time; when a file is at both, leave `from` where it is and
   * say so -- the one at `to` may be newer, and neither is ours to drop.
   */
  async function moveMerging(from, to, result) {
    let source = await IOUtils.stat(from).catch(() => null);
    if (!source) {
      return;
    }
    let target = await IOUtils.stat(to).catch(() => null);
    if (!target) {
      await IOUtils.makeDirectory(PathUtils.parent(to), { createAncestors: true, ignoreExisting: true });
      await IOUtils.move(from, to, { noOverwrite: true });
      result.moved.push({ from, to });
      return;
    }
    if (source.type == 'directory' && target.type == 'directory') {
      for (let child of await IOUtils.getChildren(from)) {
        await moveMerging(child, PathUtils.join(to, PathUtils.filename(child)), result);
      }
      await removeIfEmpty(from);
      return;
    }
    result.kept.push({ path: from, reason: 'already at ' + to });
  }

  async function removeIfEmpty(dir) {
    try {
      if (!(await IOUtils.getChildren(dir)).length) {
        await IOUtils.remove(dir);
      }
    }
    catch {

      // Gone already, or not empty after all
    }}

  /**
   * migrate(), once per project per session.
   *
   * @param {Zotero.Collection} collection
   * @return {Promise<Object|null>} null when it already ran
   */
  this.migrateOnce = async function (collection) {
    let key = collection?.libraryKey;
    if (!key || _migrated.has(key) || !this.isProject(collection)) {
      return null;
    }
    _migrated.add(key);
    try {
      return await this.migrate(collection);
    }
    catch (e) {
      // Let a later open try again
      _migrated.delete(key);
      throw e;
    }
  };

  /**
   * Where a surface should write something it just made.
   *
   * Surfaces ask for a folder rather than composing paths themselves, so the
   * layout stays one decision in one file.
   *
   * @param {Zotero.Collection} collection
   * @param {String} kind - one of FOLDERS
   * @return {Promise<String>}
   */
  this.folderForKind = async function (collection, kind) {
    if (!this.FOLDERS.includes(kind)) {
      throw new Error('Projects: unknown folder kind ' + kind);
    }
    return PathUtils.join(await this.ensure(collection), kind);
  };

  /**
   * The project everything else acts on.
   *
   * Without this the home screen's actions had to ask
   * ZoteroPane.getSelectedCollection() what to work on -- which meant the new
   * surfaces still took their subject from the old library sidebar, and did
   * nothing at all when nothing happened to be selected there. A project is
   * the app's subject; the library selection is one view of it.
   *
   * Local, like the workspace root: which project you are in the middle of is
   * about this machine and this moment, not something to sync.
   *
   * @return {Zotero.Collection|null}
   */
  this.getCurrent = function () {
    let key = Zotero.Prefs.get(CURRENT_PREF);
    if (!key) {
      return null;
    }
    let collection = Zotero.Collections.getByLibraryAndKey(
      Zotero.Libraries.userLibraryID, key);
    // A project whose collection was deleted, or whose folder mapping was
    // dropped, is not current any more -- report null rather than a
    // collection the rest of the app cannot treat as a project
    if (!collection || !this.isProject(collection)) {
      return null;
    }
    return collection;
  };

  /**
   * @param {Zotero.Collection|null} collection
   */
  this.setCurrent = function (collection) {
    if (!collection) {
      Zotero.Prefs.clear(CURRENT_PREF);
      return;
    }
    Zotero.Prefs.set(CURRENT_PREF, collection.key);
  };

  /**
   * The collection a feature should act on, from anywhere in the app.
   *
   * One resolver, so every surface answers "what am I working on?" the same
   * way. The order matters: the current project wins, because a project is the
   * app's subject and the sidebar is one view of it -- but the library
   * selection still works when no project has been chosen, so the app is not
   * useless before you make one.
   *
   * @param {Window} [win]
   * @return {Zotero.Collection|null}
   */
  this.contextFor = function (win) {
    let current = this.getCurrent();
    if (current) {
      return current;
    }
    win = win || Zotero.getMainWindow();
    try {
      return win?.ZoteroPane?.getSelectedCollection() || null;
    }
    catch (e) {
      return null;
    }
  };

  /**
   * How many items each collection in a library holds, counted in SQL.
   *
   * Deliberately not `collection.getChildItems()`. That reads Zotero.Items,
   * and at launch every item id is *registered* while no item object is
   * *loaded*, which is the case where Items.get() throws rather than returning
   * false -- even for the asIDs form, which still touches each item to check
   * whether it is in the trash. The home screen is the startup tab, so it is
   * precisely the caller that cannot assume items are loaded: asking it that
   * way drew a blank project list on every single launch.
   *
   * Counting in the database asks only what a card needs, of the one place
   * that can always answer it, and does not pull the whole library's item data
   * into memory to produce one number.
   *
   * @param {Integer} [libraryID]
   * @param {Object} [options]
   * @param {Boolean} [options.includeSubcollections] - count each paper of
   *     a collection's subcollections too, once however many hold it
   * @return {Promise<Map<Integer,Integer>>} collectionID -> item count
   */
  this.itemCounts = async function (libraryID = Zotero.Libraries.userLibraryID,
  { includeSubcollections = false } = {}) {
    // Trashed items are excluded to match what the library itself shows for
    // a collection; counting them would make a card disagree with the row
    // count the user sees after clicking it
    //
    // Papers only: the number is shown as "N 篇文献". A project's standalone
    // notes and the linked files ProjectWorks adds for its documents,
    // drawings and canvases are collection members too, and counting them
    // made every new work look like a new paper -- and counted it twice,
    // once here and once under 作品.
    let notPapers = ['note', 'attachment', 'annotation'].
    map((type) => Zotero.ItemTypes.getID(type)).
    filter(Boolean);
    let where = "WHERE collections.libraryID=? " +
    "AND itemID NOT IN (SELECT itemID FROM deletedItems) " + (
    notPapers.length ?
    `AND itemTypeID NOT IN (${notPapers.map(() => '?').join(', ')}) ` :
    '');
    if (!includeSubcollections) {
      let rows = await Zotero.DB.queryAsync(
        "SELECT collectionID, COUNT(*) AS num FROM collectionItems " +
        "JOIN collections USING (collectionID) JOIN items USING (itemID) " +
        where + "GROUP BY collectionID",
        [libraryID, ...notPapers]
      );
      return new Map(rows.map((row) => [row.collectionID, row.num]));
    }
    // With subprojects: each collection's papers as a set, folded up into
    // every ancestor, so a paper in two chapters is one paper of the book
    let rows = await Zotero.DB.queryAsync(
      "SELECT collectionID, itemID FROM collectionItems " +
      "JOIN collections USING (collectionID) JOIN items USING (itemID) " + where,
      [libraryID, ...notPapers]
    );
    let parents = new Map((await Zotero.DB.queryAsync(
      "SELECT collectionID, parentCollectionID FROM collections WHERE libraryID=?",
      [libraryID]
    )).map((row) => [row.collectionID, row.parentCollectionID]));
    let sets = new Map();
    for (let { collectionID, itemID } of rows) {
      // Up the tree, guarded against a cycle in damaged data
      for (let id = collectionID, hops = 0; id && hops < 100; id = parents.get(id), hops++) {
        if (!sets.has(id)) {
          sets.set(id, new Set());
        }
        sets.get(id).add(itemID);
      }
    }
    return new Map([...sets].map(([id, set]) => [id, set.size]));
  };

  /**
   * Whether a project's numbers and its report take in its subprojects'
   * papers. One setting for both, so the report reads the papers the page
   * says it has.
   */
  this.includeSubprojects = function () {
    return Zotero.Prefs.get('ahafrog.project.includeSubprojects') !== false;
  };

  this.setIncludeSubprojects = function (include) {
    Zotero.Prefs.set('ahafrog.project.includeSubprojects', !!include);
  };

  /**
   * Every project in a library, newest collections first.
   *
   * Shaped for the home screen: it needs the collection to name and open, and
   * the folder to show. Projects whose collection has been deleted are skipped
   * rather than reported -- the mapping outliving its collection is a stale
   * synced setting, not something the user did wrong.
   *
   * @param {Integer} [libraryID]
   * @return {Object[]} [{ collection, folder, key }]
   */
  this.list = function (libraryID = Zotero.Libraries.userLibraryID) {
    let root = this.getRoot();
    if (!root) {
      return [];
    }
    let out = [];
    for (let [key, entry] of Object.entries(this.getAll(libraryID))) {
      let collection;
      try {
        collection = Zotero.Collections.getByLibraryAndKey(libraryID, key);
      }
      catch (e) {
        // Collections are loaded lazily by the library tree, so on a
        // launch that lands on Home they may not be loaded at all --
        // and this throws rather than returning false. It used to
        // escape all the way out of the home screen's init(), killing
        // everything after the first render call. "No projects yet" is
        // the honest answer until they load; a notifier refresh brings
        // them in.
        Zotero.debug('Projects.list: collections not loaded yet -- ' + e);
        return [];
      }
      if (!collection || !entry?.folder) {
        continue;
      }
      out.push({
        key,
        collection,
        folder: joinRelative(root, entry.folder)
      });
    }
    return out.sort((a, b) => a.collection.name.localeCompare(b.collection.name));
  };

  /**
   * Top-level projects with their subprojects nested, for the project hub.
   *
   * A subproject is any subcollection of a project, whether or not it has a
   * folder yet -- the library already says it belongs there, and it gets its
   * folder the first time something is made in it.
   *
   * @param {Integer} [libraryID]
   * @return {Object[]} [{ collection, folder, children: [...] }]
   */
  this.tree = function (libraryID = Zotero.Libraries.userLibraryID) {
    let node = (collection) => ({
      collection,
      folder: this.folderFor(collection),
      children: collection.getChildCollections(false).
      sort((a, b) => a.name.localeCompare(b.name)).
      map(node)
    });
    return this.list(libraryID).
    filter((p) => !this.isSubproject(p.collection)).
    map((p) => node(p.collection));
  };

  /**
   * What can be done with a whole project, in one place: the item pane's
   * project panel and the side-nav both call this, so a button never does
   * one thing in one spot and another elsewhere.
   *
   * "Open" actions take the project's latest canvas or note when there is
   * one, rather than making another each time the user returns to it.
   *
   * @param {String} id - ask|plan|home|note|new-note|canvas|new-canvas|draw|doc|latex|studio|coding|find-papers|browser|paper-agents
   * @param {Zotero.Collection} collection
   * @param {Window} win - a main window
   */
  this.runAction = async function (id, collection, win) {
    let l10n = win.document.l10n;
    let ensure = () => this.ensure(collection);
    let newNote = async () => {
      let note = new Zotero.Item('note');
      note.libraryID = collection.libraryID;
      note.setNote('');
      note.addToCollection(collection.id);
      await note.saveTx();
      await Zotero.Notes.open(note.id);
    };
    let newCanvas = async () => {
      await ensure();
      let file = await Zotero.Canvas.Files.create(collection,
      await l10n.formatValue('home-new-canvas-default'));
      await Zotero.Canvas.open({ file, collection, window: win });
    };
    switch (id) {
      case 'ask':
        return Zotero.AI.Notebook.open(collection.id, { win });
      case 'plan':
      case 'home':
        await ensure();
        this.setCurrent(collection);
        Zotero.Home.open({ win });
        win.document.querySelector('ahafrog-home')?._setView(id == 'plan' ? 'plan' : 'work');
        return;
      case 'new-note':
        return newNote();
      case 'note':{
          let notes = collection.getChildItems(false).
          filter((item) => item.isNote()).
          sort((a, b) => (b.dateModified || '').localeCompare(a.dateModified || ''));
          return notes.length ? Zotero.Notes.open(notes[0].id) : newNote();
        }
      case 'new-canvas':
        return newCanvas();
      case 'canvas':
        return Zotero.Canvas.Files.openLatest(collection, win);
      case 'draw':
        await ensure();
        return Zotero.Draw.create(collection, await l10n.formatValue('draw-new-default'), win);
      case 'latex':
        // 新建论文: the template gallery, LaTeX and Word
        await ensure();
        return Zotero.LaTeX.openGallery(collection, win);
      case 'doc':
        await ensure();
        return Zotero.Office.create(collection, 'doc', await l10n.formatValue('office-new-doc-default'), win);
      case 'studio':
        await ensure();
        // Still the studio canvas (the vendored surface behind the daemon),
        // on purpose: it is the surface this button is for, and the native
        // shell does not render it yet. Routing this to openDesign landed
        // people on the create form instead, which is a different feature.
        // Switch this line the day the native canvas exists
        return Zotero.Studio.Tab.open({ window: win, collection });
      case 'coding':
        return Zotero.AI.Notebook.openCoding(collection.id, { win });
      case 'find-papers':
        // Resolves once the dialog closes; the import itself is the
        // user's click inside it
        return Zotero.PaperSearch.Dialog.open(win, { collection });
      case 'browser':
        // 内置浏览器: PDFs opened in it are saved into this project
        return Zotero.WebBrowser.open({ collection, window: win });
      case 'paper-agents':
        // 论文智能体: the project's paper agents and cross-paper analysis
        await ensure();
        return Zotero.PaperAgents.UI.openProject(win, collection);
    }
    throw new Error('Projects: unknown action ' + id);
  };
}();
