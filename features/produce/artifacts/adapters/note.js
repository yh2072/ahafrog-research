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
 * Note artifact ↔ Coding folder mirror (content.md + meta.json).
 *
 * @namespace
 */
Zotero.AI = Zotero.AI || {};
Zotero.AI.Artifacts = Zotero.AI.Artifacts || {};
Zotero.AI.Artifacts.Adapters = Zotero.AI.Artifacts.Adapters || {};

Zotero.AI.Artifacts.Adapters.Note = new function () {
  const CONTENT_FILE = 'content.md';
  const META_FILE = 'meta.json';

  /**
   * @param {String} html
   * @return {String}
   */
  this.htmlToPlain = function (html) {
    // Block boundaries become newlines first: unescapeHTML just drops tags,
    // so a heading ran straight into the next block's first word and a note
    // came out as "...decision makingQ你好"
    let source = String(html || '').
    replace(/<\s*(?:br|hr)\s*\/?>/gi, '\n').
    replace(/<\/\s*(?:p|div|h[1-6]|li|tr|blockquote|pre|section|article)\s*>/gi, '$&\n').
    replace(/<\s*(?:p|div|h[1-6]|li|tr|blockquote|pre|section|article)\b[^>]*>/gi, '\n$&');
    let text = Zotero.Utilities.unescapeHTML(source);
    text = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    // Collapse the runs the insertions above create, and trim each line so
    // indented source HTML doesn't leave ragged leading space
    text = text.split('\n').map((line) => line.trim()).join('\n');
    return text.replace(/\n{3,}/g, '\n\n').trim();
  };

  /**
   * Relative path under the coding workspace.
   *
   * @param {String} artifactId
   * @return {String}
   */
  this.relDir = function (artifactId) {
    // Relative path segments (not absolute) — join with workspacePath later.
    return 'artifacts/' + artifactId;
  };

  /**
   * @param {String} artifactId
   * @return {String}
   */
  this.conflictName = function (artifactId, ts) {
    return `content.conflict-${ts || Date.now()}.md`;
  };

  /**
   * Find a coding workspace bound to any collection of the parent item.
   *
   * @param {Object} artifact
   * @return {Promise<{ bindingId: String, workspacePath: String }|null>}
   */
  this.findWorkspace = async function (artifact) {
    if (!artifact?.parent?.key) {
      return null;
    }
    let parent = Zotero.Items.getByLibraryAndKey(
      artifact.parent.libraryID,
      artifact.parent.key
    );
    if (!parent) {
      return null;
    }
    for (let id of parent.getCollections()) {
      let collection = Zotero.Collections.get(id);
      if (!collection) {
        continue;
      }
      let workspacePath = await Zotero.AI.Coding.Bindings.get(collection.key);
      if (workspacePath) {
        return { bindingId: collection.key, workspacePath };
      }
    }
    return null;
  };

  /**
   * Export note bytes to coding mirror. Injectable IO for tests.
   *
   * @param {Object} artifact
   * @param {Object} opts
   * @param {String} opts.workspacePath
   * @param {String} [opts.noteHTML]
   * @param {Object} [opts.fs] -- { writeUTF8, makeDirectory, exists, readUTF8, move, stat }
   * @return {Promise<Object>} updated artifact
   */
  this.exportToCoding = async function (artifact, { workspacePath, noteHTML, fs } = {}) {
    if (!artifact?.artifactId || !workspacePath) {
      throw new Error('artifact and workspacePath required');
    }
    let io = fs || defaultFS();
    let libraryID = artifact.parent.libraryID;
    let body = noteHTML;
    if (body == null && artifact.zotero?.itemKey) {
      let note = Zotero.Items.getByLibraryAndKey(libraryID, artifact.zotero.itemKey);
      if (!note || !note.isNote()) {
        throw new Error('Note item not found for artifact ' + artifact.artifactId);
      }
      body = note.getNote();
    }
    let plain = this.htmlToPlain(body);
    let relDir = this.relDir(artifact.artifactId);
    let absDir = PathUtils.join(workspacePath, 'artifacts', artifact.artifactId);
    await io.makeDirectory(absDir);
    let contentPath = PathUtils.join(absDir, CONTENT_FILE);
    let metaPath = PathUtils.join(absDir, META_FILE);
    let meta = {
      artifactId: artifact.artifactId,
      kind: 'note',
      zoteroKey: artifact.zotero?.itemKey || null,
      title: artifact.title || ''
    };
    await io.writeUTF8(contentPath, plain);
    await io.writeUTF8(metaPath, JSON.stringify(meta, null, '\t'));
    let zoteroRev = Zotero.AI.Artifacts.Rev.fromString(plain);
    let codingRev = zoteroRev;
    if (io.stat) {
      let st = await io.stat(contentPath);
      if (st) {
        codingRev = Zotero.AI.Artifacts.Rev.fromStat(st);
      }
    }
    let relPath = relDir + '/' + CONTENT_FILE;
    return Zotero.AI.Artifacts.Registry.update(libraryID, artifact.artifactId, {
      coding: {
        bindingId: artifact.coding?.bindingId || null,
        relPath
      },
      sync: {
        status: 'in-sync',
        zoteroRev,
        codingRev,
        lastWriter: 'zotero'
      }
    });
  };

  /**
   * Import content.md back into the Zotero note.
   *
   * @param {Object} artifact
   * @param {Object} opts
   * @param {String} opts.workspacePath
   * @param {String} [opts.baseRev] -- expected codingRev before write; mismatch → conflict
   * @param {Object} [opts.fs]
   * @return {Promise<Object>}
   */
  this.importFromCoding = async function (artifact, { workspacePath, baseRev, fs } = {}) {
    if (!artifact?.artifactId || !workspacePath) {
      throw new Error('artifact and workspacePath required');
    }
    let io = fs || defaultFS();
    let libraryID = artifact.parent.libraryID;
    let relPath = artifact.coding?.relPath ||
    this.relDir(artifact.artifactId) + '/' + CONTENT_FILE;
    let contentPath = PathUtils.join(workspacePath, ...relPath.split('/'));
    if (!(await io.exists(contentPath))) {
      throw new Error('Coding mirror missing: ' + contentPath);
    }
    let plain = await io.readUTF8(contentPath);
    let codingRev = Zotero.AI.Artifacts.Rev.fromString(plain);
    if (io.stat) {
      let st = await io.stat(contentPath);
      if (st) {
        codingRev = Zotero.AI.Artifacts.Rev.fromStat(st);
      }
    }

    // Dual-write conflict: Zotero moved ahead and Coding also changed.
    let zoteroAhead = artifact.sync?.status === 'zotero-ahead';
    let codingChanged = baseRev != null ?
    codingRev !== baseRev :
    artifact.sync?.codingRev && codingRev !== artifact.sync.codingRev;
    if (zoteroAhead && codingChanged) {
      let conflictPath = PathUtils.join(
        PathUtils.parent(contentPath),
        this.conflictName(artifact.artifactId)
      );
      await io.writeUTF8(conflictPath, plain);
      return Zotero.AI.Artifacts.Registry.setSync(libraryID, artifact.artifactId, {
        status: 'conflict',
        codingRev,
        lastWriter: 'coding'
      });
    }

    let note = artifact.zotero?.itemKey ?
    Zotero.Items.getByLibraryAndKey(libraryID, artifact.zotero.itemKey) :
    null;
    if (!note || !note.isNote()) {
      throw new Error('Note item not found for artifact ' + artifact.artifactId);
    }
    // Store as simple HTML paragraphs so Zotero note editor can open it.
    let html = plain.
    split(/\n{2,}/).
    map((p) => `<p>${Zotero.Utilities.htmlSpecialChars(p.replace(/\n/g, '<br/>'))}</p>`).
    join('');
    note.setNote(html || '<p></p>');
    await note.saveTx();
    let zoteroRev = Zotero.AI.Artifacts.Rev.fromString(plain);
    return Zotero.AI.Artifacts.Registry.update(libraryID, artifact.artifactId, {
      sync: {
        status: 'in-sync',
        zoteroRev,
        codingRev,
        lastWriter: 'coding'
      }
    });
  };

  /**
   * Ensure a coding mirror exists when a binding is available.
   *
   * @param {Object} artifact
   * @param {Number} libraryID
   * @param {Object} [opts]
   * @return {Promise<Object>} artifact (possibly unchanged if zotero-only)
   */
  this.ensureCoding = async function (artifact, libraryID, opts = {}) {
    let binding = await this.findWorkspace(artifact);
    if (!binding) {
      return artifact;
    }
    let updated = await Zotero.AI.Artifacts.Registry.update(libraryID, artifact.artifactId, {
      coding: {
        bindingId: binding.bindingId,
        relPath: this.relDir(artifact.artifactId) + '/' + CONTENT_FILE
      }
    });
    return this.exportToCoding(updated, {
      workspacePath: binding.workspacePath,
      fs: opts.fs
    });
  };

  function defaultFS() {
    return {
      async writeUTF8(path, text) {
        await IOUtils.writeUTF8(path, text);
      },
      async readUTF8(path) {
        return IOUtils.readUTF8(path);
      },
      async exists(path) {
        return IOUtils.exists(path);
      },
      async makeDirectory(path) {
        await IOUtils.makeDirectory(path, { createAncestors: true, ignoreExisting: true });
      },
      async move(from, to) {
        await IOUtils.move(from, to);
      },
      async stat(path) {
        try {
          let s = await IOUtils.stat(path);
          return { size: s.size, lastModified: s.lastModified };
        }
        catch {
          return null;
        }
      }
    };
  }
}();
