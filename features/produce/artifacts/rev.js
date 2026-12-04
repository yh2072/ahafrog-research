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
 * Content / file revision tokens for Artifact Registry sync.
 *
 * @namespace
 */
Zotero.AI = Zotero.AI || {};
Zotero.AI.Artifacts = Zotero.AI.Artifacts || {};

Zotero.AI.Artifacts.Rev = {
  /**
   * @param {String} text
   * @return {String}
   */
  fromString(text) {
    return Zotero.Utilities.Internal.md5(String(text ?? ''), false);
  },

  /**
   * @param {{ size?: number, lastModified?: number }} stat
   * @return {String}
   */
  fromStat({ size, lastModified } = {}) {
    return `s${size || 0}-t${lastModified || 0}`;
  }
};
