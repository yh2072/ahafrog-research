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
 * Push registered artifacts into a Canvas page / edgeless surface.
 *
 * @namespace
 */
Zotero.AI = Zotero.AI || {};
Zotero.AI.Artifacts = Zotero.AI.Artifacts || {};
Zotero.AI.Artifacts.Adapters = Zotero.AI.Artifacts.Adapters || {};

Zotero.AI.Artifacts.Adapters.Canvas = new function () {
  /**
   * Ensure the source artifact is registered, open Canvas, insert a stub
   * block/card, and record a Registry edge.
   *
   * @param {Zotero.Item} parentItem -- regular item owning the canvas
   * @param {Object} sourceArtifact -- registry artifact (or partial with zotero.itemKey)
   * @param {Object} opts
   * @param {'page'|'edgeless'} opts.mode
   * @param {Window} [opts.window]
   * @param {String} [opts.excerpt]
   * @return {Promise<{ canvasArtifact: Object, sourceArtifact: Object }>}
   */
  this.insertFromArtifact = async function (parentItem, sourceArtifact, opts = {}) {
    let mode = opts.mode === 'edgeless' ? 'edgeless' : 'page';
    if (!parentItem?.isRegularItem()) {
      throw new Error('Canvas adapter requires a regular parent item');
    }
    if (!sourceArtifact?.artifactId) {
      throw new Error('sourceArtifact.artifactId required');
    }
    let libraryID = parentItem.libraryID;
    let source = await Zotero.AI.Artifacts.Registry.get(
      libraryID, sourceArtifact.artifactId
    );
    if (!source) {
      source = sourceArtifact;
    }

    await Zotero.AI.Artifacts.ensureForItem(parentItem);
    let listed = await Zotero.AI.Artifacts.Registry.list(libraryID, {
      parentKey: parentItem.key
    });
    let canvasArt = listed.find((a) => a.kind === 'canvas-ydoc' && !a.tombstone);
    if (!canvasArt) {
      let att = await Zotero.Canvas.Store.ensure(parentItem);
      canvasArt = await Zotero.AI.Artifacts.Registry.register(libraryID, {
        kind: 'canvas-ydoc',
        title: 'Canvas',
        parent: { scope: 'item', libraryID, key: parentItem.key },
        zotero: {
          itemKey: att.key,
          contentType: Zotero.Canvas.Store.MIME,
          pathHint: Zotero.Canvas.Store.FILENAME
        },
        sync: { status: 'zotero-only', lastWriter: 'system' }
      });
    }

    let excerpt = opts.excerpt;
    // The note's own HTML travels with the insert so the host can rebuild
    // real blocks. excerpt stays as the fallback for non-note sources and
    // for a host too old to read html.
    let html = '';
    if (source.kind === 'note' && source.zotero?.itemKey) {
      let note = Zotero.Items.getByLibraryAndKey(libraryID, source.zotero.itemKey);
      if (note?.isNote()) {
        html = note.getNote() || '';
        if (excerpt === null || excerpt === undefined) {
          let plain = Zotero.AI.Artifacts.Adapters.Note.htmlToPlain(html);
          excerpt = plain.slice(0, 280);
        }
      }
    }

    await Zotero.Canvas.insertFromArtifact(parentItem, {
      mode,
      artifactId: source.artifactId,
      title: source.title || source.artifactId,
      kind: source.kind,
      excerpt: excerpt || '',
      html,
      window: opts.window
    });

    let relation = mode === 'page' ? 'derived-from' : 'embeds';
    await Zotero.AI.Artifacts.Registry.link(
      libraryID, canvasArt.artifactId, source.artifactId, relation
    );
    return { canvasArtifact: canvasArt, sourceArtifact: source };
  };

  /**
   * Register studio-html if needed, then send to Canvas page.
   *
   * @param {Zotero.Item} parentItem
   * @param {Zotero.Item} studioAttachment
   * @param {Object} [opts]
   */
  this.sendStudioToPage = async function (parentItem, studioAttachment, opts = {}) {
    if (!studioAttachment?.isAttachment()) {
      throw new Error('studio attachment required');
    }
    let libraryID = parentItem.libraryID;
    await Zotero.AI.Artifacts.ensureForItem(parentItem);
    let listed = await Zotero.AI.Artifacts.Registry.list(libraryID, {
      parentKey: parentItem.key
    });
    let source = listed.find(
      (a) => a.zotero?.itemKey === studioAttachment.key && !a.tombstone
    );
    if (!source) {
      source = await Zotero.AI.Artifacts.Registry.register(libraryID, {
        kind: 'studio-html',
        title: studioAttachment.getField('title') || 'Studio artifact',
        parent: { scope: 'item', libraryID, key: parentItem.key },
        zotero: {
          itemKey: studioAttachment.key,
          contentType: 'text/html',
          pathHint: studioAttachment.attachmentFilename || 'index.html'
        },
        sync: { status: 'zotero-only', lastWriter: 'system' }
      });
    }
    return this.insertFromArtifact(parentItem, source, {
      mode: 'page',
      window: opts.window
    });
  };

  /**
   * Send a note (Chat/Insight) to Canvas edgeless.
   *
   * @param {Zotero.Item} parentItem
   * @param {Zotero.Item} noteItem
   * @param {Object} [opts]
   */
  this.sendNoteToEdgeless = async function (parentItem, noteItem, opts = {}) {
    if (!noteItem?.isNote()) {
      throw new Error('note item required');
    }
    let libraryID = parentItem.libraryID;
    await Zotero.AI.Artifacts.ensureForItem(parentItem);
    let listed = await Zotero.AI.Artifacts.Registry.list(libraryID, {
      parentKey: parentItem.key
    });
    let source = listed.find(
      (a) => a.zotero?.itemKey === noteItem.key && !a.tombstone
    );
    if (!source) {
      source = await Zotero.AI.Artifacts.Registry.register(libraryID, {
        kind: 'note',
        title: noteItem.getNoteTitle() || 'AI note',
        parent: { scope: 'item', libraryID, key: parentItem.key },
        zotero: {
          itemKey: noteItem.key,
          contentType: 'text/html',
          pathHint: 'note'
        },
        sync: { status: 'zotero-only', lastWriter: 'system' }
      });
    }
    return this.insertFromArtifact(parentItem, source, {
      mode: 'edgeless',
      window: opts.window,
      excerpt: opts.excerpt
    });
  };
}();
