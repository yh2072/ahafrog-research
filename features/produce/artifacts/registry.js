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
 * Persistent Artifact Registry (per-library JSON) + sync state transitions.
 *
 * @namespace
 */
Zotero.AI = Zotero.AI || {};
Zotero.AI.Artifacts = Zotero.AI.Artifacts || {};

Zotero.AI.Artifacts.Registry = new function () {
  const FILE_PREFIX = 'ahafrog-artifacts-';
  const VERSION = 1;
  let _cache = new Map();

  this.FILE_PREFIX = FILE_PREFIX;

  function emptyData() {
    return { version: VERSION, artifacts: {} };
  }

  async function filePath(libraryID) {
    return PathUtils.join(Zotero.Profile.dir, FILE_PREFIX + libraryID + '.json');
  }

  /**
   * Pure sync status transition helper (unit-tested).
   *
   * @param {String} current
   * @param {String} event
   * @return {String}
   */
  this.transitionSync = function (current, event) {
    if (event === 'conflict') {
      return 'conflict';
    }
    if (event === 'resolve' || event === 'caughtUp') {
      return 'in-sync';
    }
    if (event === 'ensureCoding') {
      if (current === 'zotero-only' || current === 'coding-only' || current === 'in-sync') {
        return 'in-sync';
      }
      return current;
    }
    if (event === 'ensureZotero') {
      if (current === 'coding-only' || current === 'zotero-only' || current === 'in-sync') {
        return 'in-sync';
      }
      return current;
    }
    if (event === 'zoteroWrite') {
      if (current === 'coding-ahead') {
        return 'conflict';
      }
      if (current === 'zotero-only' || current === 'coding-only') {
        return current === 'zotero-only' ? 'zotero-only' : 'zotero-ahead';
      }
      return 'zotero-ahead';
    }
    if (event === 'codingWrite') {
      if (current === 'zotero-ahead') {
        return 'conflict';
      }
      if (current === 'coding-only') {
        return 'coding-only';
      }
      return 'coding-ahead';
    }
    return current;
  };

  /**
   * @param {Number} libraryID
   * @return {Promise<Object>}
   */
  this.load = async function (libraryID) {
    if (_cache.has(libraryID)) {
      return _cache.get(libraryID);
    }
    let p = await filePath(libraryID);
    if (!(await IOUtils.exists(p))) {
      let data = emptyData();
      _cache.set(libraryID, data);
      return data;
    }
    try {
      let data = JSON.parse(await IOUtils.readUTF8(p));
      if (!data || typeof data !== 'object') {
        data = emptyData();
      }
      if (!data.artifacts || typeof data.artifacts !== 'object') {
        data.artifacts = {};
      }
      data.version = data.version || VERSION;
      _cache.set(libraryID, data);
      return data;
    }
    catch (e) {
      Zotero.logError(e);
      let data = emptyData();
      _cache.set(libraryID, data);
      return data;
    }
  };

  /**
   * @param {Number} libraryID
   * @param {Object} data
   */
  this.save = async function (libraryID, data) {
    let p = await filePath(libraryID);
    let tmp = p + '.tmp';
    let payload = JSON.stringify(data, null, '\t');
    await IOUtils.writeUTF8(tmp, payload);
    await IOUtils.move(tmp, p);
    _cache.set(libraryID, data);
  };

  /**
   * Drop in-memory cache (tests).
   */
  this.clearCache = function () {
    _cache.clear();
  };

  /**
   * @param {Number} libraryID
   * @param {String} artifactId
   * @return {Promise<Object|null>}
   */
  this.get = async function (libraryID, artifactId) {
    let data = await this.load(libraryID);
    return data.artifacts[artifactId] || null;
  };

  /**
   * @param {Number} libraryID
   * @param {{ parentKey?: String }} [opts]
   * @return {Promise<Object[]>}
   */
  this.list = async function (libraryID, opts = {}) {
    let data = await this.load(libraryID);
    let arts = Object.values(data.artifacts);
    if (opts.parentKey) {
      arts = arts.filter((a) => a.parent && a.parent.key === opts.parentKey);
    }
    return arts;
  };

  /**
   * @param {Number} libraryID
   * @param {Object} partial
   * @return {Promise<Object>}
   */
  this.register = async function (libraryID, partial) {
    let data = await this.load(libraryID);
    let artifactId = partial.artifactId || Zotero.AI.Artifacts.Id.generate();
    if (!Zotero.AI.Artifacts.Id.isValid(artifactId)) {
      throw new Error('Invalid artifactId: ' + artifactId);
    }
    if (data.artifacts[artifactId]) {
      throw new Error('Artifact already registered: ' + artifactId);
    }
    let now = new Date().toISOString();
    let artifact = {
      artifactId,
      kind: partial.kind,
      title: partial.title || '',
      parent: partial.parent || null,
      zotero: partial.zotero || {},
      coding: partial.coding || {},
      refs: Array.isArray(partial.refs) ? partial.refs.slice() : [],
      sync: Object.assign({
        status: 'zotero-only',
        zoteroRev: '',
        codingRev: '',
        lastWriter: 'system',
        updatedAt: now
      }, partial.sync || {}),
      tombstone: !!partial.tombstone
    };
    artifact.sync.updatedAt = artifact.sync.updatedAt || now;
    data.artifacts[artifactId] = artifact;
    await this.save(libraryID, data);
    return artifact;
  };

  /**
   * @param {Number} libraryID
   * @param {String} artifactId
   * @param {Object} patch
   * @return {Promise<Object>}
   */
  this.update = async function (libraryID, artifactId, patch) {
    let data = await this.load(libraryID);
    let cur = data.artifacts[artifactId];
    if (!cur) {
      throw new Error('Artifact not found: ' + artifactId);
    }
    let next = Object.assign({}, cur, patch, { artifactId });
    if (patch.zotero) {
      next.zotero = Object.assign({}, cur.zotero, patch.zotero);
    }
    if (patch.coding) {
      next.coding = Object.assign({}, cur.coding, patch.coding);
    }
    if (patch.sync) {
      next.sync = Object.assign({}, cur.sync, patch.sync, {
        updatedAt: new Date().toISOString()
      });
    }
    if (patch.parent) {
      next.parent = Object.assign({}, cur.parent, patch.parent);
    }
    if (patch.refs) {
      next.refs = patch.refs.slice();
    }
    data.artifacts[artifactId] = next;
    await this.save(libraryID, data);
    return next;
  };

  /**
   * @param {Number} libraryID
   * @param {String} fromId
   * @param {String} toId
   * @param {String} relation
   * @return {Promise<Object>}
   */
  this.link = async function (libraryID, fromId, toId, relation) {
    let data = await this.load(libraryID);
    let from = data.artifacts[fromId];
    if (!from) {
      throw new Error('Artifact not found: ' + fromId);
    }
    let refs = Array.isArray(from.refs) ? from.refs.slice() : [];
    let exists = refs.some((r) => r.to === toId && r.relation === relation);
    if (!exists) {
      refs.push({ to: toId, relation });
    }
    return this.update(libraryID, fromId, { refs });
  };

  /**
   * @param {Number} libraryID
   * @param {String} artifactId
   * @param {Object} syncPatch
   * @return {Promise<Object>}
   */
  this.setSync = async function (libraryID, artifactId, syncPatch) {
    return this.update(libraryID, artifactId, { sync: syncPatch });
  };

  /**
   * Apply a sync event via transitionSync and persist.
   *
   * @param {Number} libraryID
   * @param {String} artifactId
   * @param {String} event
   * @param {Object} [extraSync]
   * @return {Promise<Object>}
   */
  this.applySyncEvent = async function (libraryID, artifactId, event, extraSync = {}) {
    let art = await this.get(libraryID, artifactId);
    if (!art) {
      throw new Error('Artifact not found: ' + artifactId);
    }
    let status = this.transitionSync(art.sync.status, event);
    return this.setSync(libraryID, artifactId, Object.assign({}, extraSync, { status }));
  };
}();
