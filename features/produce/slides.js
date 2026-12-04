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
 * Slides: presenting the frames drawn on an item's canvas.
 *
 * This used to be a button group welded to the canvas toolbar, which put a
 * presentation control on every canvas including the ones that are just a
 * scratch surface. The frames are still the slide model -- that part was right
 * -- so the split is behavioural, not structural: the canvas owns the surface
 * and knows how to run a presentation, Slides owns the decision to start one
 * and everything the user sees around it.
 *
 * Nothing here draws a frame. Frames are made with the canvas's own Frame tool,
 * because a frame is a canvas object before it is a slide.
 *
 * @namespace
 */
Zotero.Slides = new function () {
  /**
   * Whether an item has anything to present.
   *
   * Cheap enough for a menu's shouldShow: it only asks whether the canvas
   * attachment exists, not whether it holds frames -- reading the ydoc to
   * count them would mean a file read per item on every context menu.
   *
   * @param {Zotero.Item} item
   * @return {Promise<Boolean>}
   */
  this.canPresent = async function (item) {
    if (!item || !item.isRegularItem()) {
      return false;
    }
    return !!(await Zotero.Canvas.Store.find(item));
  };

  /**
   * How many slides there are, when the canvas is open to say.
   *
   * Only an open canvas can answer: the count lives inside the ydoc, and
   * decoding it here would mean a Yjs implementation on the chrome side purely
   * to label a button. Returns null when unknown, which the caller shows as a
   * plain label rather than as zero -- "0 slides" on a canvas nobody has opened
   * is a lie.
   *
   * @param {Zotero.Item} item
   * @return {Number|null}
   */
  this.slideCount = function (item) {
    let instance = Zotero.Canvas.getByItem(item);
    return instance ? instance.frameCount : null;
  };

  /**
   * Present the frames on an item's canvas.
   *
   * Opens or focuses the canvas first -- presenting is a thing you do to a
   * canvas that is on screen, and a presentation starting in a background tab
   * would look like nothing happened.
   *
   * @param {Zotero.Item} item
   * @param {Object} [options]
   * @param {Window} [options.window]
   * @return {Promise<Boolean>} whether the presentation started
   */
  this.present = async function (item, { window: win } = {}) {
    win = win || Zotero.getMainWindow();
    let instance = await Zotero.Canvas.open({ item, window: win });
    if (!instance) {
      return false;
    }
    // The host answers canvas:present-result either way, so a canvas that is
    // still booting delays the presentation rather than dropping it
    let result = await instance.present();
    if (result?.error) {
      this._explain(result.error, win);
      return false;
    }
    return true;
  };

  /**
   * Say why nothing is being presented, in terms of what the user can do.
   *
   * A silent no-op here is the worst outcome: the user clicked Present and the
   * screen did not change, which reads as a broken feature rather than as an
   * empty canvas.
   */
  this._explain = async function (error, win) {
    let id = error === 'no-frames' ? 'slides-no-frames' : 'slides-not-ready';
    let doc = (win || Zotero.getMainWindow())?.document;
    if (!doc) {
      Zotero.debug('Slides: cannot present -- ' + error);
      return;
    }
    let [title, message] = await doc.l10n.formatValues([
    { id: 'slides-title' },
    { id }]
    );
    Zotero.alert(win, title, message);
  };
}();
