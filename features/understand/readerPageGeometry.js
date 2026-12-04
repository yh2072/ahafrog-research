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
 * Where a paragraph of the source document sits on the screen.
 *
 * The scale is measured off the rendered page element rather than asked of
 * pdf.js. The reader ships as a prebuilt bundle, so its internals are not ours
 * to depend on -- but the size it renders a page at is plain DOM, and a number
 * read from the DOM stays right through zoom, window resizing and re-render
 * without anyone having to be told.
 *
 * @namespace
 */
Zotero.AI = Zotero.AI || {};

Zotero.AI.ReaderPageGeometry = new function () {
  // A rendered page is never exactly its source aspect ratio -- borders and
  // rounding see to that -- so the rotation check needs a tolerance rather
  // than an equality
  const ASPECT_TOLERANCE = 0.02;

  /**
   * Map a rectangle in PDF page space onto the rendered page element.
   *
   * @param {Number[]} rect - [x1, y1, x2, y2] in PDF page coordinates
   * @param {Object} page - SDT PageInfo: { viewRect, rotation }
   * @param {Number} pageWidth - rendered clientWidth
   * @param {Number} pageHeight - rendered clientHeight
   * @return {Object} { left, top, width, height } in CSS pixels
   */
  this.pdfRectToCSS = function (rect, page, pageWidth, pageHeight) {
    let view = page?.viewRect || [0, 0, pageWidth, pageHeight];
    let rotation = _normalizeRotation(page?.rotation);

    // The source may name either corner first
    let x1 = Math.min(rect[0], rect[2]);
    let x2 = Math.max(rect[0], rect[2]);
    let y1 = Math.min(rect[1], rect[3]);
    let y2 = Math.max(rect[1], rect[3]);

    // Page-relative, origin bottom-left, still in points
    let left = x1 - view[0];
    let right = x2 - view[0];
    let bottom = y1 - view[1];
    let top = y2 - view[1];
    let viewWidth = view[2] - view[0];
    let viewHeight = view[3] - view[1];

    // Rotation is applied to the page, so it decides which source axis the
    // rendered width belongs to
    let quarterTurned = rotation === 90 || rotation === 270;
    let scale = quarterTurned ?
    pageWidth / viewHeight :
    pageWidth / viewWidth;

    let box;
    switch (rotation) {
      case 90:
        box = { left: bottom, top: left, width: top - bottom, height: right - left };
        break;

      case 180:
        box = {
          left: viewWidth - right,
          top: bottom,
          width: right - left,
          height: top - bottom
        };
        break;

      case 270:
        box = {
          left: viewHeight - top,
          top: viewWidth - right,
          width: top - bottom,
          height: right - left
        };
        break;

      default:
        // CSS measures y from the top; PDF measures it from the bottom
        box = {
          left: left,
          top: viewHeight - top,
          width: right - left,
          height: top - bottom
        };
    }

    return {
      left: box.left * scale,
      top: box.top * scale,
      width: box.width * scale,
      height: box.height * scale
    };
  };

  /**
   * Does the rendered page still have the shape the source says it has?
   *
   * A manual rotation in the reader changes the element without changing the
   * document's intrinsic rotation, and the mapping above would then be
   * confidently wrong. Better to leave a page untranslated than to cover it
   * in text placed somewhere else.
   */
  this.aspectMatches = function (page, pageWidth, pageHeight) {
    if (!pageWidth || !pageHeight) {
      return false;
    }
    let view = page?.viewRect;
    if (!view) {
      return false;
    }
    let rotation = _normalizeRotation(page?.rotation);
    let viewWidth = view[2] - view[0];
    let viewHeight = view[3] - view[1];
    let expected = rotation === 90 || rotation === 270 ?
    viewHeight / viewWidth :
    viewWidth / viewHeight;
    let actual = pageWidth / pageHeight;
    return Math.abs(expected - actual) / expected <= ASPECT_TOLERANCE;
  };

  function _normalizeRotation(rotation) {
    // Absent means zero in schema 1.1.0 and later, and in earlier schemas
    // absence does not imply zero -- but zero is the only safe reading, and
    // aspectMatches() catches the case where it was wrong
    let value = Number(rotation) || 0;
    return (value % 360 + 360) % 360;
  }

  /**
   * The pdf.js viewer document, two iframes down.
   *
   * The reader instance holds an iframe on resource://zotero/reader/reader.html
   * (reader.js:1976), and the PDF view inside it holds a second iframe on
   * pdf/web/viewer.html (packages/reader/src/pdf/pdf-view.js:185). Chrome code
   * can walk both. Returns null rather than throwing for anything that is not
   * a rendered PDF -- an EPUB, a reader still loading, a closed tab.
   */
  this.getViewerDocument = function (reader) {
    try {
      let readerDoc = reader?._iframeWindow?.document;
      if (!readerDoc) {
        return null;
      }
      let frame = Array.from(readerDoc.querySelectorAll('iframe')).
      find((f) => (f.getAttribute('src') || '').includes('viewer.html'));
      return frame?.contentDocument || null;
    }
    catch (e) {
      // A dead wrapper from a closed tab is expected, not an error
      Zotero.debug('AI.ReaderPageGeometry: no viewer document: ' + e);
      return null;
    }
  };

  /**
   * @param {Document} viewerDoc
   * @param {Number} pageIndex - 0-based, as SDT counts pages
   */
  this.getPageDiv = function (viewerDoc, pageIndex) {
    // pdf.js numbers its page elements from 1
    return viewerDoc?.querySelector(`.page[data-page-number="${pageIndex + 1}"]`) || null;
  };
}();
