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
 * Format registered artifacts for LLM context injection.
 *
 * @namespace
 */
Zotero.AI = Zotero.AI || {};
Zotero.AI.Artifacts = Zotero.AI.Artifacts || {};

Zotero.AI.Artifacts.Context = new function () {
  const NOTE_MAX = 4000;
  const LOG_TAIL_LINES = 80;

  /**
   * @param {Object} artifact
   * @param {Object} [payload]
   * @param {String} [payload.noteBody]
   * @param {String} [payload.caption]
   * @param {String} [payload.logText]
   * @param {String} [payload.path]
   * @return {String}
   */
  this.formatForPrompt = function (artifact, payload = {}) {
    if (!artifact) {
      return '';
    }
    let id = artifact.artifactId;
    let title = artifact.title || id;
    let kind = artifact.kind || 'unknown';
    let header = `### Artifact [@${id}] (${kind}): ${title}`;
    if (kind === 'note' || kind === 'coding-run') {
      let body = String(payload.noteBody || payload.logText || '');
      if (kind === 'coding-run' && body) {
        let lines = body.split('\n');
        if (lines.length > LOG_TAIL_LINES) {
          body = lines.slice(-LOG_TAIL_LINES).join('\n');
        }
      }
      if (body.length > NOTE_MAX) {
        body = body.slice(0, NOTE_MAX) + '\n…';
      }
      return body ? `${header}\n${body}` : header;
    }
    if (kind === 'plot') {
      let caption = payload.caption || title;
      let path = payload.path || artifact.coding?.relPath || artifact.zotero?.pathHint || '';
      return `${header}\nCaption: ${caption}\nPath: ${path}`;
    }
    let path = payload.path || artifact.coding?.relPath || artifact.zotero?.pathHint || '';
    return path ? `${header}\nPath: ${path}` : header;
  };

  /**
   * @param {Number} libraryID
   * @param {String[]} ids
   * @return {Promise<{ blocks: String[], missing: String[] }>}
   */
  this.resolveMany = async function (libraryID, ids) {
    let blocks = [];
    let missing = [];
    for (let id of ids || []) {
      let { artifact, missing: isMissing, zoteroItem } = await Zotero.AI.Artifacts.resolve(
        libraryID, id
      );
      if (!artifact || isMissing) {
        missing.push(id);
        continue;
      }
      let payload = {};
      if (artifact.kind === 'note' && zoteroItem?.isNote?.()) {
        payload.noteBody = Zotero.AI.Artifacts.Adapters.Note ?
        Zotero.AI.Artifacts.Adapters.Note.htmlToPlain(zoteroItem.getNote()) :
        zoteroItem.getNote();
      } else
      if (artifact.kind === 'plot') {
        payload.caption = artifact.title;
        payload.path = artifact.zotero?.pathHint || artifact.coding?.relPath || '';
      }
      blocks.push(this.formatForPrompt(artifact, payload));
    }
    return { blocks, missing };
  };
}();
