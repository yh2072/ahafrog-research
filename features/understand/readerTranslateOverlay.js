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
 * The translation, drawn where the paragraph is.
 *
 * Reading a paper in a second language in a separate tab means giving up the
 * figures, the tables and the two-column layout that make it navigable. This
 * covers each paragraph with its own translation instead, so the paper still
 * looks like the paper and reads as if it had been written in the reading
 * language.
 *
 * The reader ships prebuilt and has no render-page extension point, so the
 * overlay is injected into the nested pdf.js viewer document from chrome. It
 * touches nothing but its own container, and removing that container leaves the
 * PDF exactly as it was.
 *
 * @namespace
 */
Zotero.AI = Zotero.AI || {};

Zotero.AI.ReaderTranslateOverlay = new function () {
  // A translation squeezed below this fraction of the source's type size is
  // not a translation any more, so it clips and offers itself in full instead
  const MIN_SCALE = 0.7;

  // The viewer document loads the reader bundle's stylesheets, not the app's,
  // so nothing in platform/scss/ applies here. These rules travel with the
  // code that needs them, and cannot use a single one of the app's variables.
  const STYLE_ID = 'ai-translate-overlay-style';
  const STYLE = `
		.ai-translate-layer {
			position: absolute;
			inset: 0;
			z-index: 3;
			pointer-events: none;
		}
		.ai-translate-block {
			position: absolute;
			overflow: hidden;
			/* Opaque: this replaces the paragraph rather than sitting on top of
			   it, which is what makes the page read as one language not two */
			background: #fff;
			color: #111;
			line-height: 1.25;
			pointer-events: auto;
			cursor: pointer;
		}
		.ai-translate-block.is-heading { font-weight: 600; }
		.ai-translate-block.is-peeking { opacity: 0; }
		.ai-translate-block.is-clipped::after {
			content: "";
			position: absolute;
			inset-inline: 0;
			bottom: 0;
			height: 1.2em;
			background: linear-gradient(transparent, #fff);
		}
	`;

  // reader -> { segments, pages, layers, observers, translation }
  var _state = new WeakMap();

  /**
   * @param {ReaderInstance} reader
   * @return {Promise<Boolean>} the state it ended in
   */
  this.toggle = async function (reader) {
    if (_state.has(reader)) {
      this.destroy(reader);
      return false;
    }
    await _enable(reader);
    return _state.has(reader);
  };

  this.isOn = function (reader) {
    return _state.has(reader);
  };

  /**
   * The translation this reader is currently showing, for saving to a note.
   *
   * @return {Object|null} { language, segments, degraded }
   */
  this.current = function (reader) {
    return _state.get(reader)?.translation || null;
  };

  this.destroy = function (reader) {
    let state = _state.get(reader);
    if (!state) {
      return;
    }
    for (let observer of state.observers) {
      observer.disconnect();
    }
    for (let layer of state.layers) {
      layer.remove();
    }
    _state.delete(reader);
  };

  async function _enable(reader) {
    let viewerDoc = Zotero.AI.ReaderPageGeometry.getViewerDocument(reader);
    if (!viewerDoc) {
      // An EPUB, a snapshot, or a reader that has not finished loading.
      // There is nowhere to draw, but the reader still asked for this
      // document in their own language -- so give them the read-through
      // rather than a message telling them to go and find it
      await _fallBackToReadThrough(reader);
      return;
    }

    let attachment = Zotero.Items.get(reader.itemID);
    if (!attachment) {
      return;
    }

    _injectStyle(viewerDoc);

    let state = { segments: [], pages: new Map(), layers: [], observers: [], translation: null };
    _state.set(reader, state);

    try {
      let structure = await Zotero.AI.Context.getAttachmentStructure(attachment);
      for (let [index, page] of (structure?.catalog?.pages || []).entries()) {
        state.pages.set(index, page);
      }

      let doc = await Zotero.AI.Translate.translateStructured(attachment, {
        onProgress: (report) => {
          if (report.segments && _state.get(reader) === state) {
            // Kept so a redraw never costs another translation
            state.segments.push(...report.segments);
            _draw(state, viewerDoc, report.segments);
          }
        }
      });

      if (_state.get(reader) !== state) {
        // Switched off while it was running
        return;
      }
      if (doc.degraded) {
        // Text but no geometry -- a PDF with no structured pack. The
        // translation is already paid for and cached, so the
        // read-through opens on it immediately
        Zotero.AI.ReaderTranslateOverlay.destroy(reader);
        await _fallBackToReadThrough(reader);
        return;
      }
      state.segments = doc.segments;
      state.translation = doc;
      _draw(state, viewerDoc, doc.segments);
      _watch(state, viewerDoc);
    }
    catch (e) {
      Zotero.logError(e);
      Zotero.AI.ReaderTranslateOverlay.destroy(reader);
    }
  }

  function _injectStyle(viewerDoc) {
    if (viewerDoc.getElementById(STYLE_ID)) {
      return;
    }
    let style = viewerDoc.createElement('style');
    style.id = STYLE_ID;
    style.textContent = STYLE;
    (viewerDoc.head || viewerDoc.documentElement).append(style);
  }

  /**
   * Draw or redraw the given segments.
   *
   * Positions are never cached in pixels: everything is recomputed from the
   * page element's current size, so zoom and window resizing need no special
   * handling beyond calling this again.
   */
  function _draw(state, viewerDoc, segments) {
    for (let segment of segments) {
      if (segment.pageIndex === null || !segment.rects.length || !segment.text) {
        continue;
      }
      let pageDiv = Zotero.AI.ReaderPageGeometry.getPageDiv(viewerDoc, segment.pageIndex);
      if (!pageDiv || !pageDiv.clientWidth) {
        // Not rendered yet. The observer redraws when it is
        continue;
      }
      let page = state.pages.get(segment.pageIndex);
      if (!Zotero.AI.ReaderPageGeometry.aspectMatches(page, pageDiv.clientWidth, pageDiv.clientHeight)) {
        // Rotated by hand: the mapping is not trustworthy, and text
        // placed confidently in the wrong place is worse than none
        continue;
      }

      let layer = _layerFor(state, viewerDoc, pageDiv);
      layer.querySelector(`[data-segment-id="${segment.id}"]`)?.remove();
      layer.append(_block(viewerDoc, segment, page, pageDiv));
    }
  }

  function _layerFor(state, viewerDoc, pageDiv) {
    let layer = pageDiv.querySelector(':scope > .ai-translate-layer');
    if (!layer) {
      layer = viewerDoc.createElement('div');
      layer.className = 'ai-translate-layer';
      pageDiv.append(layer);
      state.layers.push(layer);
    }
    return layer;
  }

  function _block(viewerDoc, segment, page, pageDiv) {
    // The union of a paragraph's rects is the space it is allowed to take
    let boxes = segment.rects.map((rect) => Zotero.AI.ReaderPageGeometry.
    pdfRectToCSS(rect, page, pageDiv.clientWidth, pageDiv.clientHeight));

    let block = viewerDoc.createElement('div');
    block.className = 'ai-translate-block';
    block.setAttribute('data-segment-id', segment.id);
    if (segment.kind === 'heading') {
      block.classList.add('is-heading');
    }

    let left = Math.min(...boxes.map((b) => b.left));
    let right = Math.max(...boxes.map((b) => b.left + b.width));
    let top = Math.min(...boxes.map((b) => b.top));
    let bottom = Math.max(...boxes.map((b) => b.top + b.height));
    block.style.left = `${left}px`;
    block.style.top = `${top}px`;
    block.style.width = `${right - left}px`;
    block.style.height = `${bottom - top}px`;

    // Start from the source's own type size -- one line of it, measured off
    // the box rather than guessed
    let lineHeight = Math.max(boxes[0].height, 8);
    block.style.fontSize = `${Math.min(lineHeight * 0.72, 20)}px`;
    block.textContent = segment.text;

    // Clicking reveals what is underneath. The moment a reader most wants
    // the original is the moment the translation reads oddly, and that is a
    // moment when they are pointing at one paragraph -- not a moment when
    // they want to leave the page.
    block.addEventListener('click', () => {
      block.classList.toggle('is-peeking');
    });

    _fit(block, MIN_SCALE);
    return block;
  }

  /**
   * Shrink until it fits, and stop at the floor.
   *
   * Below the floor the block clips with a fade rather than shrinking into
   * illegibility -- clicking it still shows what is underneath, and the
   * read-through has the whole thing.
   */
  function _fit(block, floor) {
    let start = parseFloat(block.style.fontSize);
    let size = start;
    while (block.scrollHeight > block.clientHeight && size > start * floor) {
      size -= 0.5;
      block.style.fontSize = `${size}px`;
    }
    if (block.scrollHeight > block.clientHeight) {
      block.classList.add('is-clipped');
    }
  }

  /**
   * Put the overlay back when pdf.js takes it away.
   *
   * Measured, not assumed (see the design's spike results): scrolling away
   * and back keeps an appended child, but zoom re-renders the page and wipes
   * its children while keeping the same .page element. So the overlay has to
   * be re-injected, not repositioned.
   *
   * The rule is idempotent rather than reactive: re-append to any page that
   * has segments and no layer. Injecting is itself a mutation, so an observer
   * that redrew on any change would feed itself -- but "append only where
   * absent" closes the loop by construction, since appending makes it present
   * and the next pass finds nothing to do.
   */
  function _watch(state, viewerDoc) {
    let container = viewerDoc.querySelector('#viewerContainer') || viewerDoc.body;

    let restore = () => {
      let missing = state.segments.filter((segment) => {
        if (segment.pageIndex === null || !segment.text) {
          return false;
        }
        let pageDiv = Zotero.AI.ReaderPageGeometry.getPageDiv(viewerDoc, segment.pageIndex);
        return pageDiv && !pageDiv.querySelector(':scope > .ai-translate-layer');
      });
      if (missing.length) {
        // Positions are recomputed from the page's current size, so
        // this doubles as the answer to a zoom
        _draw(state, viewerDoc, missing);
      }
    };

    let mutation = new viewerDoc.defaultView.MutationObserver(restore);
    mutation.observe(container, { childList: true, subtree: true });
    state.observers.push(mutation);

    // A window resize can reflow without re-rendering, which leaves the
    // layer in place at the wrong scale. Nothing was removed, so restore()
    // would find nothing to do -- these have to be redrawn outright.
    let resize = new viewerDoc.defaultView.ResizeObserver(() => {
      for (let layer of state.layers) {
        layer.remove();
      }
      state.layers = [];
      _draw(state, viewerDoc, state.segments);
    });
    resize.observe(container);
    state.observers.push(resize);
  }

  /**
   * When the page cannot be drawn on, open the read-through instead.
   *
   * An EPUB, a snapshot, a PDF with no structured pack: all of them have text
   * and none of them has a paragraph rectangle. Telling the reader that
   * in-place translation is unavailable answers a question they did not ask --
   * what they asked for was this document in their own language, and the
   * read-through is that.
   */
  async function _fallBackToReadThrough(reader) {
    try {
      let attachment = Zotero.Items.get(reader.itemID);
      if (attachment) {
        await Zotero.AI.TranslationView.open(attachment);
      }
    }
    catch (e) {
      Zotero.logError(e);
    }
  }
}();
