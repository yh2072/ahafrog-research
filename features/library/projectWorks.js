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
 * What a project made -- documents, drawings, canvases, papers -- listed
 * among its items.
 *
 * Those are files in the project folder (office/, draw/, canvas/, latex/),
 * which is right for them: they open in Word or Illustrator as they are. But
 * the items list showed only library items, so a manuscript the user had just
 * written was nowhere to be seen in its own project. Each work gets a
 * linked-file attachment in the project's collection: the file stays where it
 * is, the item points at it, and opening the item opens the work in AhaFrog's
 * own editor (ZoteroPane.viewAttachment asks openIfWork).
 *
 * Which folders those are, and what counts as a work in each, is not decided
 * here: Zotero.Works is the one list, and this reads it. A kind whose work is
 * a folder (a LaTeX paper) gets one item for the folder, pointing at the file
 * a person opens -- not one item per .tex, and nothing for the build output.
 *
 * Each work is also registered as an artifact of its project ('work-office',
 * 'work-latex', ...), which is what makes it something the AI can be pointed
 * at and cite. The artifact scanner cannot find these: it walks the children
 * of a regular item, and a project's own work hangs off the collection, under
 * no paper at all. So they are registered here, where they are found.
 *
 * @namespace
 */
Zotero.ProjectWorks = new function () {
  // Which files in a project folder are works, and who opens them, is
  // Zotero.Works's answer (features/library/works.js) -- the one list of
  // what a project can hold. This file used to keep a second copy of that
  // table. It had office, draw and canvas in it and never grew the latex
  // row, so a paper written with "Write paper" was the one thing you could
  // make here that the items list never showed.
  let running = new Map();

  /**
   * The work a path is part of: which project, and which kind of work.
   *
   * Works.kindOfPath answers for everything under a folder-shaped work --
   * a paper's build/main.pdf is the paper -- and null for a path outside
   * the project, so asking each project in turn both finds the project and
   * rules out a file that merely sits near one.
   *
   * @param {String} path
   * @return {Object|null} { project, root, kind }
   */
  function workOf(path) {
    for (let project of Zotero.Projects.list()) {
      let id = project.folder && Zotero.Works.kindOfPath(project.folder, path);
      if (id) {
        return { project, root: project.folder, kind: Zotero.Works.get(id) };
      }
    }
    return null;
  }

  /**
   * The file that stands for a folder-shaped work: the one the kind names
   * for itself, else the first file its `representative` claims.
   *
   * Null when there is none yet -- a paper whose folder exists but whose
   * .tex has not been written. It gets its item on a later pass rather than
   * an item pointing at nothing.
   */
  async function representativeIn(dir, kind) {
    if (kind.representativeIn) {
      let named = await kind.representativeIn(dir).catch(() => null);
      if (named) {
        return named;
      }
    }
    let children = (await IOUtils.getChildren(dir).catch(() => [])).sort();
    return children.find((p) => kind.representative(PathUtils.filename(p))) || null;
  }

  /**
   * Make sure every work in a project's folders has an item in the
   * project's collection. Never moves, renames or deletes a file, and never
   * removes an item: a work the user deleted from the folder simply shows
   * its item as missing, as any linked file does.
   *
   * @param {Zotero.Collection} collection
   * @return {Promise<Zotero.Item[]>} the items it added
   */
  this.sync = function (collection) {
    if (!collection || !Zotero.Projects?.isProject(collection)) {
      return Promise.resolve([]);
    }
    // One pass per project at a time: selecting the row twice quickly must
    // not link the same file twice
    let key = collection.libraryKey;
    if (running.has(key)) {
      return running.get(key);
    }
    // The Markdown notes an agent left in notes/ or a paper's folder, as
    // notes -- on the same visit, alongside the works
    Zotero.ProjectNotes?.sync(collection).catch((e) => Zotero.logError(e));
    let run = (async () => {
      let root = Zotero.Projects.folderFor(collection);
      if (!root) {
        return [];
      }
      let linked = new Map();
      for (let item of collection.getChildItems(false)) {
        if (item.isAttachment() && item.attachmentLinkMode == Zotero.Attachments.LINK_MODE_LINKED_FILE) {
          let path = item.getFilePath();
          if (path) {
            linked.set(path, item);
          }
        }
      }
      // The artifacts this project already has, by the item each is for.
      // Every pass looks at every work, not only the ones it links: a
      // project whose documents were linked before works were artifacts at
      // all has items with nothing in the registry, and they are exactly
      // the works the AI could not see
      let registry = Zotero.AI?.Artifacts?.Registry;
      let byItem = new Map();
      if (registry) {
        for (let art of await registry.list(collection.libraryID, { parentKey: collection.key })) {
          if (art.zotero?.itemKey && !art.tombstone) {
            byItem.set(art.zotero.itemKey, art);
          }
        }
      }
      let added = [];

      /**
       * The project's own work, as something the AI can be pointed at and
       * cite: kind 'work-office', 'work-latex'. pathHint is the file
       * itself, because a work is a file in the project folder and that
       * path is what an agent opens.
       */
      let registerArtifact = async (item, path, kind) => {
        if (!registry || !path || byItem.has(item.key)) {
          return;
        }
        byItem.set(item.key, await registry.register(collection.libraryID, {
          kind: 'work-' + kind.id,
          title: item.getField('title') || PathUtils.filename(path),
          parent: { scope: 'collection', libraryID: collection.libraryID, key: collection.key },
          zotero: {
            itemKey: item.key,
            contentType: item.attachmentContentType || '',
            pathHint: path
          },
          // Both sides are the one file: the item links to it rather than
          // holding a copy, so neither can be ahead of the other
          sync: { status: 'in-sync', lastWriter: 'system' }
        }));
      };

      /** One work: its item, linked if it has none, and its artifact. */
      let ensure = async (path, title, kind) => {
        let item = linked.get(path);
        if (!item) {
          item = await Zotero.Attachments.linkFromFile({
            file: path,
            title,
            collections: [collection.id],
            // Linked in the background on selecting the project: a new
            // item would otherwise be auto-selected, jumping the user
            // (and the item pane) away from the project they clicked
            saveOptions: { skipSelect: true }
          });
          linked.set(path, item);
          added.push(item);
        }
        await registerArtifact(item, path, kind);
      };

      // Kinds whose work is one file: office/Draft.docx, draw/Figure 1.svg,
      // canvas/Ideas.afcanvas
      for (let kind of Zotero.Works.fileKinds()) {
        let dir = PathUtils.join(root, kind.folder);
        for (let path of await IOUtils.getChildren(dir).catch(() => [])) {
          let name = PathUtils.filename(path);
          if (!kind.files(name)) {
            continue;
          }
          let info = await IOUtils.stat(path).catch(() => null);
          if (info?.type != 'regular') {
            continue;
          }
          await ensure(path, name.replace(/\.[^.]+$/, ''), kind);
        }
      }

      // Kinds whose work is a folder: one item for latex/<Paper>/, pointing
      // at the file a person opens and named after the folder. Not one per
      // .tex, and nothing at all for what the build leaves behind
      let workItem = new Map();
      for (let [path, item] of linked) {
        let dir = Zotero.Works.workDirOf(root, path);
        if (dir) {
          workItem.set(dir, item);
        }
      }
      for (let kind of Zotero.Works.dirKinds()) {
        let dir = PathUtils.join(root, kind.folder);
        for (let workDir of await IOUtils.getChildren(dir).catch(() => [])) {
          if (PathUtils.filename(workDir).startsWith('.')) {
            continue;
          }
          // Already one of the project's items: it keeps the file it points
          // at, and only its artifact may still be missing
          let have = workItem.get(workDir);
          if (have) {
            await registerArtifact(have, have.getFilePath(), kind);
            continue;
          }
          let info = await IOUtils.stat(workDir).catch(() => null);
          if (info?.type != 'directory') {
            continue;
          }
          let main = await representativeIn(workDir, kind);
          if (main) {
            await ensure(main, PathUtils.filename(workDir), kind);
          }
        }
      }
      return added;
    })().finally(() => running.delete(key));
    running.set(key, run);
    return run;
  };

  /**
   * Open a work item in AhaFrog's own editor.
   *
   * @param {Zotero.Item} item
   * @param {Window} win
   * @return {Promise<Boolean>} false when the item is not a project work
   */
  this.openIfWork = async function (item, win) {
    if (!item?.isAttachment() || item.attachmentLinkMode != Zotero.Attachments.LINK_MODE_LINKED_FILE) {
      return false;
    }
    let path = await item.getFilePathAsync();
    let work = path && workOf(path);
    // A kind that claims a file without saying what opens it used to fall
    // through to Canvas, which opened a report as a canvas. Now it simply
    // is not a work we open, and the item behaves as any linked file does
    if (!work?.kind?.openFile) {
      return false;
    }
    let collection = work.project.collection ||
    Zotero.Collections.get(item.getCollections()[0]);
    await work.kind.openFile(path, collection, win);
    return true;
  };

  /**
   * A work was renamed from its tab: keep its item pointing at it.
   */
  this.renamed = async function (oldPath, newPath) {
    let work = workOf(newPath);
    let collection = work?.project?.collection;
    if (!collection) {
      return;
    }
    for (let item of collection.getChildItems(false)) {
      if (item.isAttachment() && item.getFilePath() == oldPath) {
        await item.relinkAttachmentFile(newPath);
        // A paper is named by its folder; renaming main.tex does not
        // rename the paper, and must not retitle its item "main"
        let workDir = Zotero.Works.workDirOf(work.root, newPath);
        item.setField('title', workDir ?
        PathUtils.filename(workDir) :
        PathUtils.filename(newPath).replace(/\.[^.]+$/, ''));
        await item.saveTx();
      }
    }
  };
}();
