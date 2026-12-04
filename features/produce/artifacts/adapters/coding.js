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
 * Coding-side Artifact Registry hooks: batch ensure mirrors + write-back.
 *
 * @namespace
 */
Zotero.AI = Zotero.AI || {};
Zotero.AI.Artifacts = Zotero.AI.Artifacts || {};
Zotero.AI.Artifacts.Adapters = Zotero.AI.Artifacts.Adapters || {};

Zotero.AI.Artifacts.Adapters.Coding = new function () {
  /**
   * Export all note artifacts under items in a collection that have no
   * coding mirror yet (or force refresh).
   *
   * @param {Zotero.Collection} collection
   * @return {Promise<Number>} count exported
   */
  this.ensureAllForCollection = async function (collection) {
    if (!collection) {
      return 0;
    }
    let workspacePath = await Zotero.AI.Coding.Bindings.get(collection.key);
    if (!workspacePath) {
      return 0;
    }
    let libraryID = collection.libraryID;
    let count = 0;
    let itemIDs = collection.getChildItems(true);
    for (let itemID of itemIDs) {
      let item = Zotero.Items.get(itemID);
      if (!item || !item.isRegularItem()) {
        continue;
      }
      let arts = await Zotero.AI.Artifacts.ensureForItem(item);
      for (let art of arts) {
        if (art.kind !== 'note' || art.tombstone) {
          continue;
        }
        try {
          await Zotero.AI.Artifacts.Adapters.Note.ensureCoding(art, libraryID);
          count++;
        }
        catch (e) {
          Zotero.logError(e);
        }
      }
    }
    return count;
  };

  /**
   * Write-back from Coding save notification.
   *
   * @param {Object} opts
   * @param {Number} opts.libraryID
   * @param {String} opts.artifactId
   * @param {String} opts.workspacePath
   * @param {String} [opts.baseRev]
   * @return {Promise<Object|null>}
   */
  this.handleCodingSave = async function ({ libraryID, artifactId, workspacePath, baseRev } = {}) {
    if (!libraryID || !artifactId || !workspacePath) {
      throw new Error('libraryID, artifactId, and workspacePath required');
    }
    let artifact = await Zotero.AI.Artifacts.Registry.get(libraryID, artifactId);
    if (!artifact || artifact.tombstone) {
      return null;
    }
    if (artifact.kind === 'note') {
      return Zotero.AI.Artifacts.Adapters.Note.importFromCoding(artifact, {
        workspacePath,
        baseRev
      });
    }
    // Studio/Canvas write-back lands in later tasks.
    Zotero.debug(`Artifacts.Adapters.Coding: no write-back for kind ${artifact.kind}`);
    return artifact;
  };

  /**
   * Import a plot/image file under a regular item and register artifacts.
   *
   * @param {Object} opts
   * @param {Zotero.Item} opts.item
   * @param {String} opts.filePath
   * @param {String} [opts.caption]
   * @param {String} [opts.title]
   * @return {Promise<{ attachment: Zotero.Item, note: Zotero.Item, artifacts: Object[] }>}
   */
  this.importPlotToItem = async function ({ item, filePath, caption, title } = {}) {
    if (!item || !item.isRegularItem() || !filePath) {
      throw new Error('item and filePath required');
    }
    let libraryID = item.libraryID;
    let attTitle = title || PathUtils.filename(filePath);
    let attachment = await Zotero.Attachments.importFromFile({
      file: filePath,
      parentItemID: item.id,
      title: attTitle
    });
    let note = new Zotero.Item('note');
    note.libraryID = libraryID;
    note.parentID = item.id;
    let body = caption || attTitle;
    note.setNote(`<p>${Zotero.Utilities.htmlSpecialChars(body)}</p>`);
    note.addTag('AI/Plot', 1);
    await note.saveTx();

    let runArt = await Zotero.AI.Artifacts.Registry.register(libraryID, {
      kind: 'plot',
      title: attTitle,
      parent: { scope: 'item', libraryID, key: item.key },
      zotero: {
        itemKey: attachment.key,
        contentType: attachment.attachmentContentType || '',
        pathHint: attachment.attachmentFilename || ''
      },
      coding: {
        relPath: filePath
      },
      sync: { status: 'in-sync', lastWriter: 'system' }
    });
    let noteArt = await Zotero.AI.Artifacts.Registry.register(libraryID, {
      kind: 'note',
      title: body.slice(0, 80),
      parent: { scope: 'item', libraryID, key: item.key },
      zotero: { itemKey: note.key, contentType: 'text/html', pathHint: 'note' },
      sync: { status: 'zotero-only', lastWriter: 'system' }
    });
    await Zotero.AI.Artifacts.Registry.link(
      libraryID, noteArt.artifactId, runArt.artifactId, 'produced-by'
    );
    return { attachment, note, artifacts: [runArt, noteArt] };
  };
}();
