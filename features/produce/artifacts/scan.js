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
 * Discover registerable child items under a parent (AI notes, Studio, Canvas).
 *
 * @namespace
 */
Zotero.AI = Zotero.AI || {};
Zotero.AI.Artifacts = Zotero.AI.Artifacts || {};

Zotero.AI.Artifacts.Scan = new function () {
  const CANVAS_MIME = 'application/x-ahafrog-canvas+ydoc';
  const CANVAS_FILE = 'canvas.ydoc';

  /**
   * Sync classifier for duck-typed or real items (unit-tested).
   *
   * @param {Object} item -- Zotero.Item or plain object with helpers below
   * @return {{ kind: String, title: String, pathHint?: String }|null}
   */
  this.classifyChild = function (item) {
    if (!item) {
      return null;
    }

    let isNote = typeof item.isNote === 'function' ? item.isNote() : !!item.isNote;
    if (isNote) {
      let tags = typeof item.getTags === 'function' ?
      item.getTags() :
      item.tags || [];
      let hasAI = tags.some((t) => {
        let tag = typeof t === 'string' ? t : t.tag;
        return typeof tag === 'string' && tag.startsWith('AI/');
      });
      if (!hasAI) {
        return null;
      }
      let title = '';
      if (typeof item.getNoteTitle === 'function') {
        title = item.getNoteTitle() || '';
      } else
      if (item.title) {
        title = item.title;
      }
      return { kind: 'note', title: title || 'AI note', pathHint: 'note' };
    }

    let isAttachment = typeof item.isAttachment === 'function' ?
    item.isAttachment() :
    !!item.isAttachment;
    if (!isAttachment) {
      return null;
    }

    let contentType = item.attachmentContentType || (
    typeof item.getContentType === 'function' ? item.getContentType() : item.contentType) ||
    '';
    let filename = item.attachmentFilename || (
    typeof item.getFilename === 'function' ? item.getFilename() : item.filename) ||
    '';
    let title = '';
    if (typeof item.getField === 'function') {
      title = item.getField('title') || '';
    } else
    {
      title = item.title || filename || '';
    }

    if (contentType === CANVAS_MIME || filename === CANVAS_FILE) {
      return { kind: 'canvas-ydoc', title: title || 'Canvas', pathHint: CANVAS_FILE };
    }

    // Sync studio heuristic for tests; real scan also checks studio-meta.json.
    if (item.hasStudioMeta || contentType === 'text/html' && item.studioArtifact) {
      return {
        kind: 'studio-html',
        title: title || 'Studio artifact',
        pathHint: filename || 'index.html'
      };
    }

    return null;
  };

  /**
   * @param {Zotero.Item} child
   * @return {Promise<{ kind: String, title: String, pathHint?: String }|null>}
   */
  this.classifyChildAsync = async function (child) {
    let sync = this.classifyChild(child);
    if (sync) {
      return sync;
    }
    if (!child || !child.isAttachment || !child.isAttachment()) {
      return null;
    }
    if (child.attachmentContentType === 'text/html' &&
    Zotero.AI.Studio?.Store?.loadMeta) {
      let meta = await Zotero.AI.Studio.Store.loadMeta(child);
      if (meta) {
        let title = child.getField('title') || 'Studio artifact';
        return {
          kind: 'studio-html',
          title,
          pathHint: child.attachmentFilename || 'index.html'
        };
      }
    }
    return null;
  };

  /**
   * Register missing artifacts for children of a regular item.
   *
   * @param {Zotero.Item} item
   * @return {Promise<Object[]>}
   */
  this.scanItem = async function (item) {
    if (!item || !item.isRegularItem() || item.isFeedItem) {
      return [];
    }
    let libraryID = item.libraryID;
    let parentKey = item.key;
    let existing = await Zotero.AI.Artifacts.Registry.list(libraryID, { parentKey });
    let byZoteroKey = new Map();
    for (let art of existing) {
      if (art.zotero?.itemKey) {
        byZoteroKey.set(art.zotero.itemKey, art);
      }
    }

    let childIDs = [
    ...item.getNotes(false),
    ...item.getAttachments()];

    for (let id of childIDs) {
      let child = Zotero.Items.get(id);
      if (!child) {
        continue;
      }
      if (byZoteroKey.has(child.key)) {
        continue;
      }
      let classified = await this.classifyChildAsync(child);
      if (!classified) {
        continue;
      }
      let art = await Zotero.AI.Artifacts.Registry.register(libraryID, {
        kind: classified.kind,
        title: classified.title,
        parent: { scope: 'item', libraryID, key: parentKey },
        zotero: {
          itemKey: child.key,
          contentType: child.attachmentContentType || (child.isNote() ? 'text/html' : ''),
          pathHint: classified.pathHint
        },
        sync: { status: 'zotero-only', lastWriter: 'system' }
      });
      byZoteroKey.set(child.key, art);
      existing.push(art);
    }
    return existing;
  };
}();
