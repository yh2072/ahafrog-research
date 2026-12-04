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
 * Opening the home screen.
 *
 * A single tab, not one per invocation: home is a place, and a second copy of
 * it is never what someone meant by clicking Home twice.
 *
 * @namespace
 */
Zotero.Home = new function () {
  // tabID of the one home tab, per window
  var _tabs = new WeakMap();

  /**
   * Open the home screen, or bring the existing one forward.
   *
   * @param {Object} [options]
   * @param {Window} [options.win]
   * @param {Boolean} [options.select=true] - false to open it behind whatever
   *     the user is already looking at, which is what session restore wants
   * @return {String} the tab's id
   */
  this.open = function ({ win, select = true } = {}) {
    win = win || Zotero.getMainWindow();
    let existing = _tabs.get(win);
    if (existing) {
      // The tab may have been closed since; selecting a dead id is a
      // no-op that leaves the user on whatever they were looking at, so
      // check the deck still has our container before trusting it
      let container = win.document.getElementById(existing);
      if (container) {
        if (select) {
          win.Zotero_Tabs.select(existing);
        }
        return existing;
      }
      _tabs.delete(win);
    }

    let tabID;
    let { id, container } = win.Zotero_Tabs.add({
      type: 'home',
      title: 'Home',
      data: { icon: 'surface-home' },
      // Home sits directly after the library tab rather than at the end:
      // it is a fixed place in the app, not another document you opened
      index: 1,
      select,
      onClose: () => {
        if (_tabs.get(win) === tabID) {
          _tabs.delete(win);
        }
      }
    });
    tabID = id;
    _tabs.set(win, tabID);
    // The tab bar takes a plain string; put the user's language in it once
    // Fluent has it, rather than leaving "Home" in a Chinese window
    win.document.l10n.formatValue('home-tab-title').then((title) => {
      if (title && win.document.getElementById(tabID)) {
        win.Zotero_Tabs.rename(tabID, title);
      }
    }).catch((e) => Zotero.logError(e));

    let home = win.document.createXULElement('ahafrog-home');
    container.appendChild(home);
    home.tabID = tabID;

    // The element re-reads the project list when the tab comes forward, so
    // a project created elsewhere shows up without a reload
    container.addEventListener('tab-selection-change', () => {
      if (win.Zotero_Tabs.selectedID === tabID) {
        home.onShown?.();
      }
    });
    return tabID;
  };
}();
