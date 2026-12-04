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
 * Facade for the Artifact Registry (identity, refs, sync coordination).
 *
 * Submodules attach under Zotero.AI.Artifacts.*; this file exposes the
 * stable public API used by UI and adapters.
 *
 * @namespace
 */
Zotero.AI = Zotero.AI || {};
Zotero.AI.Artifacts = Zotero.AI.Artifacts || {};

(function () {
  let Reg = () => Zotero.AI.Artifacts.Registry;

  Zotero.AI.Artifacts.register = async function (libraryID, partial) {
    return Reg().register(libraryID, partial);
  };

  Zotero.AI.Artifacts.get = async function (libraryID, artifactId) {
    return Reg().get(libraryID, artifactId);
  };

  Zotero.AI.Artifacts.list = async function (libraryID, opts) {
    return Reg().list(libraryID, opts);
  };

  Zotero.AI.Artifacts.link = async function (libraryID, fromId, toId, relation) {
    return Reg().link(libraryID, fromId, toId, relation);
  };

  /**
   * @param {Number} libraryID
   * @param {String} artifactId
   * @return {Promise<{ artifact: Object|null, missing: boolean, zoteroItem: Zotero.Item|null }>}
   */
  Zotero.AI.Artifacts.resolve = async function (libraryID, artifactId) {
    let artifact = await Reg().get(libraryID, artifactId);
    if (!artifact || artifact.tombstone) {
      return { artifact: artifact || null, missing: true, zoteroItem: null };
    }
    let zoteroItem = null;
    if (artifact.zotero?.itemKey) {
      zoteroItem = Zotero.Items.getByLibraryAndKey(libraryID, artifact.zotero.itemKey);
    }
    let missing = !!(artifact.zotero?.itemKey && !zoteroItem);
    return { artifact, missing, zoteroItem };
  };

  /**
   * Scan + register children; return artifacts for the item.
   *
   * @param {Zotero.Item} item
   * @return {Promise<Object[]>}
   */
  Zotero.AI.Artifacts.ensureForItem = async function (item) {
    return Zotero.AI.Artifacts.Scan.scanItem(item);
  };

  /**
   * Sibling artifacts an Insight should auto-cite (plots / coding runs).
   *
   * @param {Zotero.Item} item
   * @return {Promise<String[]>} artifactIds
   */
  Zotero.AI.Artifacts.citeTargetsForItem = async function (item) {
    if (!item?.isRegularItem()) {
      return [];
    }
    let arts = await this.ensureForItem(item);
    return arts.
    filter((a) => !a.tombstone && (a.kind === 'plot' || a.kind === 'coding-run')).
    map((a) => a.artifactId);
  };

  /**
   * Register/ensure an insight note as an artifact and link cites edges.
   *
   * @param {Zotero.Item} parentItem
   * @param {Zotero.Item} noteItem
   * @param {String[]} [citeIds]
   * @return {Promise<Object|null>}
   */
  Zotero.AI.Artifacts.linkInsightCites = async function (parentItem, noteItem, citeIds) {
    if (!parentItem || !noteItem?.isNote()) {
      return null;
    }
    let libraryID = parentItem.libraryID;
    await this.ensureForItem(parentItem);
    let listed = await Reg().list(libraryID, { parentKey: parentItem.key });
    let insightArt = listed.find(
      (a) => a.zotero?.itemKey === noteItem.key && !a.tombstone
    );
    if (!insightArt) {
      insightArt = await Reg().register(libraryID, {
        kind: 'note',
        title: noteItem.getNoteTitle() || 'Insight',
        parent: { scope: 'item', libraryID, key: parentItem.key },
        zotero: {
          itemKey: noteItem.key,
          contentType: 'text/html',
          pathHint: 'note'
        },
        sync: { status: 'zotero-only', lastWriter: 'system' }
      });
    }
    let targets = citeIds?.length ?
    citeIds :
    await this.citeTargetsForItem(parentItem);
    for (let toId of targets) {
      if (toId === insightArt.artifactId) {
        continue;
      }
      try {
        await Reg().link(libraryID, insightArt.artifactId, toId, 'cites');
      }
      catch (e) {
        Zotero.logError(e);
      }
    }
    return insightArt;
  };
})();
