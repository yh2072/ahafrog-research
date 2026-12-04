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

"use strict";

{
  /**
   * The project's files, under the library's item list, always.
   *
   * The folder on disk is the project; this is that folder, opened where the
   * user already is. It follows the selection rather than waiting to be
   * asked: nothing or several papers selected shows the project's folder,
   * one paper -- or its PDF, or one of its notes -- shows that paper's own
   * folder in papers/. A folder the user opens by hand stays open until the
   * selection changes.
   *
   * The project page (homeView.js, embedded) used to be the only view of the
   * folder, and only appeared when a project's row was clicked and its toggle
   * was on; this one never goes away.
   */
  class ProjectFilesPane extends XULElementBase {
    content = MozXULElement.parseXULToFragment(`
			<html:div class="af-files" xmlns:html="http://www.w3.org/1999/xhtml">
				<html:div class="af-files-head">
					<html:nav class="af-files-crumbs"></html:nav>
					<html:span class="af-files-spacer"></html:span>
					<html:button type="button" class="af-files-btn af-files-up"
						data-l10n-id="project-files-up"></html:button>
					<html:button type="button" class="af-files-btn af-files-refresh"
						data-l10n-id="project-files-refresh"></html:button>
					<html:button type="button" class="af-files-btn af-files-reveal"
						data-l10n-id="project-files-reveal"></html:button>
				</html:div>
				<html:div class="af-files-message" hidden="hidden">
					<html:span class="af-files-message-text"></html:span>
					<html:button type="button" class="af-files-make"
						data-l10n-id="project-files-make-project" hidden="hidden"></html:button>
				</html:div>
				<html:ul class="af-files-list" role="listbox"></html:ul>
			</html:div>
		`);

    init() {
      this._crumbs = this.querySelector('.af-files-crumbs');
      this._list = this.querySelector('.af-files-list');
      this._message = this.querySelector('.af-files-message');
      this._messageText = this.querySelector('.af-files-message-text');
      this._make = this.querySelector('.af-files-make');
      this._up = this.querySelector('.af-files-up');
      this._reveal = this.querySelector('.af-files-reveal');
      // What is shown: { collection, project, folder, item }, and a
      // folder the user opened by hand inside it
      this._state = null;
      this._openedPath = null;
      this._generation = 0;

      this._up.addEventListener('click', () => {
        let { folder, root } = this._where();
        if (folder && folder != root) {
          this._open(PathUtils.parent(folder));
        }
      });
      this.querySelector('.af-files-refresh').
      addEventListener('click', () => this.update());
      this._reveal.addEventListener('click', () => {
        let { folder } = this._where();
        if (folder) {
          Zotero.File.reveal(folder);
        }
      });
      this._make.addEventListener('click', () => this._guard(async () => {
        let collection = this._selectedCollection();
        if (collection) {
          await Zotero.Projects.ensure(collection);
          this.update();
        }
      }));
      this._list.addEventListener('keydown', (ev) => this._onKey(ev));
      // The explorer's own menu: on a row for that file or folder, on the
      // empty list for the folder on screen
      this._list.addEventListener('contextmenu', (ev) => {
        ev.preventDefault();
        let row = ev.target.closest('.af-files-row');
        row?.click();
        this._showMenu(ev, row?._entry || null);
      });

      this._notifierID = Zotero.Notifier.registerObserver(this, ['item', 'setting'], 'projectFilesPane');
      this.update();
    }

    destroy() {
      this._destroyed = true;
      clearTimeout(this._timer);
      if (this._notifierID) {
        Zotero.Notifier.unregisterObserver(this._notifierID);
      }
    }

    notify(event, type) {
      // A PDF added or relinked, or a project made elsewhere, can change
      // what the shown folder holds
      if (type == 'setting' || ['add', 'modify', 'delete', 'trash'].includes(event)) {
        this.update({ keepOpened: true });
      }
    }

    /**
     * Follow the library's selection. Debounced: arrowing down a list of
     * papers should not list a folder per keypress.
     *
     * @param {Object} [options]
     * @param {Boolean} [options.keepOpened] - stay in a folder the user
     *     opened by hand, as long as the selection still points at the same place
     * @return {Promise} settles once the pane shows the selection -- a call
     *     superseded by a later one settles with that one
     */
    update({ keepOpened = false } = {}) {
      clearTimeout(this._timer);
      let done = new Promise((resolve) => (this._waiters ||= []).push(resolve));
      this._timer = setTimeout(() => {
        let waiters = this._waiters;
        this._waiters = [];
        this._guard(() => this._update(keepOpened)).
        then(() => waiters.forEach((resolve) => resolve()));
      }, 80);
      return done;
    }

    _selectedCollection() {
      try {
        let row = window.ZoteroPane?.getCollectionTreeRow();
        return row?.isCollection?.() ? row.ref : null;
      }
      catch {
        return null;
      }
    }

    _selectedItems() {
      try {
        return window.ZoteroPane?.getSelectedItems() || [];
      }
      catch {
        return [];
      }
    }

    async _update(keepOpened) {
      let generation = ++this._generation;
      let collection = this._selectedCollection();
      // A subcollection with no folder of its own yet shows its project's,
      // rather than making one just because it was clicked
      let project = collection && (Zotero.Projects.isProject(collection) ?
      collection :
      Zotero.Projects.projectFor(collection));
      if (!collection || !project) {
        this._state = null;
        this._openedPath = null;
        this._showMessage(collection ?
        { id: 'project-files-not-project', args: { name: collection.name }, make: true } :
        { id: 'project-files-no-project' });
        return;
      }
      try {
        await Zotero.Projects.migrateOnce(project);
      }
      catch (e) {
        Zotero.logError(e);
      }
      let target = await Zotero.Projects.folderForSelection(project, this._selectedItems());
      if (generation != this._generation || this._destroyed) {
        return;
      }
      let same = this._state && this._state.folder == target.folder;
      this._state = { collection: project, ...target };
      if (!keepOpened || !same) {
        this._openedPath = null;
      }
      if (!same) {
        // The project's Coding workspace, if open, follows too
        Zotero.AI?.Coding?.Bridge?.follow(project, target.folder).
        catch((e) => Zotero.logError(e));
      }
      await this._render(generation);
    }

    /**
     * The folder on screen and the top the user can climb to.
     */
    _where() {
      if (!this._state) {
        return { folder: null, root: null };
      }
      return { folder: this._openedPath || this._state.folder, root: this._state.project };
    }

    _open(path) {
      this._openedPath = path == this._state?.folder ? null : path;
      this._guard(() => this._render(++this._generation));
    }

    _showMessage({ id, args, make = false }) {
      this._crumbs.replaceChildren();
      this._list.replaceChildren();
      this._list.hidden = true;
      this._message.hidden = false;
      this._make.hidden = !make;
      this._up.disabled = true;
      this._reveal.disabled = true;
      document.l10n.setAttributes(this._messageText, id, args);
    }

    async _render(generation) {
      let { folder, root } = this._where();
      let rows = await this._read(folder);
      let elsewhere = [];
      // The paper's PDF may be in another project's folder for it; say
      // so, rather than let the folder look like a paper with no PDF
      if (this._state.item && !this._openedPath) {
        elsewhere = await Zotero.Projects.filesElsewhere(this._state.item, folder);
      }
      if (generation != this._generation || this._destroyed) {
        return;
      }
      this._message.hidden = true;
      this._list.hidden = false;
      this._up.disabled = folder == root;
      this._reveal.disabled = false;
      this._renderCrumbs(folder, root);

      let html = 'http://www.w3.org/1999/xhtml';
      let items = [];
      for (let row of rows) {
        items.push(this._row(row));
      }
      for (let { path, attachment, project } of elsewhere) {
        items.push(this._row({ path, name: PathUtils.filename(path), dir: false, attachment,
          elsewhere: project || PathUtils.filename(PathUtils.parent(path)) }));
      }
      if (!items.length) {
        let empty = document.createElementNS(html, 'li');
        empty.className = 'af-files-empty';
        document.l10n.setAttributes(empty, 'project-files-empty');
        items.push(empty);
      }
      this._list.replaceChildren(...items);
    }

    async _read(folder) {
      let out = [];
      let children = [];
      try {
        children = await IOUtils.getChildren(folder);
      }
      catch {

        // Deleted from under us: an empty folder, not an error
      }for (let path of children) {
        let name = PathUtils.filename(path);
        // Hidden files and our own bookkeeping are not the user's work
        if (name.startsWith('.') || name.startsWith('~$')) {
          continue;
        }
        let info = await IOUtils.stat(path).catch(() => null);
        if (!info) {
          continue;
        }
        out.push({ path, name, dir: info.type == 'directory', modified: info.lastModified, size: info.size });
      }
      // Folders first, then by name, the way Finder lists them
      return out.sort((a, b) => b.dir - a.dir || a.name.localeCompare(b.name));
    }

    _renderCrumbs(folder, root) {
      let html = 'http://www.w3.org/1999/xhtml';
      let parts = [];
      let path = folder;
      while (path && path.length >= root.length) {
        parts.unshift(path);
        if (path == root) {
          break;
        }
        path = PathUtils.parent(path);
      }
      let crumbs = [];
      for (let [i, part] of parts.entries()) {
        if (i) {
          let sep = document.createElementNS(html, 'span');
          sep.className = 'af-files-sep';
          sep.textContent = '›';
          crumbs.push(sep);
        }
        let crumb = document.createElementNS(html, 'button');
        crumb.type = 'button';
        crumb.className = 'af-files-crumb';
        crumb.textContent = i ? PathUtils.filename(part) : this._state.collection.name;
        crumb.title = part;
        if (part == folder) {
          crumb.setAttribute('aria-current', 'location');
        }
        crumb.addEventListener('click', () => this._open(part));
        crumbs.push(crumb);
      }
      this._crumbs.replaceChildren(...crumbs);
    }

    _row({ path, name, dir, modified, attachment, elsewhere }) {
      let html = 'http://www.w3.org/1999/xhtml';
      let li = document.createElementNS(html, 'li');
      li.className = 'af-files-row';
      li.setAttribute('role', 'option');
      li.setAttribute('tabindex', '-1');
      li.dataset.kind = dir ? 'folder' : (name.split('.').pop() || '').toLowerCase();
      li.title = path;
      let icon = document.createElementNS(html, 'span');
      icon.className = 'af-files-icon';
      icon.append(this._glyph(dir ? 'folder' : 'file'));
      let label = document.createElementNS(html, 'span');
      label.className = 'af-files-name';
      label.textContent = name;
      let meta = document.createElementNS(html, 'span');
      meta.className = 'af-files-meta';
      if (elsewhere) {
        li.classList.add('af-files-elsewhere');
        document.l10n.setAttributes(meta, 'project-files-elsewhere', { folder: elsewhere });
      } else
      if (modified) {
        meta.textContent = new Date(modified).toLocaleDateString(Zotero.locale || undefined);
      }
      li.append(icon, label, meta);
      let open = () => this._guard(() => this._activate({ path, dir, attachment }));
      li.addEventListener('dblclick', open);
      li.addEventListener('click', () => {
        for (let other of this._list.querySelectorAll('[aria-selected="true"]')) {
          other.removeAttribute('aria-selected');
        }
        li.setAttribute('aria-selected', 'true');
        li.focus();
      });
      // Into Coding's chat as context (vs/ahafrog/chatDrop.js reads
      // ahafrog/paths); anywhere that takes text gets the path
      li.draggable = true;
      li.addEventListener('dragstart', (ev) => {
        ev.dataTransfer.setData('ahafrog/paths', JSON.stringify([path]));
        ev.dataTransfer.setData('text/plain', path);
        ev.dataTransfer.effectAllowed = 'copy';
      });
      li._open = open;
      li._entry = { path, dir, attachment, elsewhere };
      return li;
    }

    /**
     * The explorer's own marks, so this pane and Coding's explorer read
     * as the same tree: a chevron on a folder, an outlined page on a file.
     */
    _glyph(name) {
      let svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 16 16');
      svg.setAttribute('aria-hidden', 'true');
      let path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', {
        folder: 'M6 4l4 4-4 4',
        file: 'M4 1.5h5.5L12.5 4.5v10h-8.5zM9.5 1.5v3h3'
      }[name]);
      svg.append(path);
      return svg;
    }

    _onKey(ev) {
      let rows = [...this._list.querySelectorAll('.af-files-row')];
      let current = rows.indexOf(document.activeElement);
      if (ev.key == 'Enter' && current >= 0) {
        ev.preventDefault();
        rows[current]._open();
      } else
      if (ev.key == 'ArrowDown' || ev.key == 'ArrowUp') {
        ev.preventDefault();
        let next = rows[Math.min(rows.length - 1, Math.max(0, current + (ev.key == 'ArrowDown' ? 1 : -1)))];
        next?.click();
      } else
      if (ev.key == 'Backspace') {
        ev.preventDefault();
        this._up.click();
      }
    }

    /**
     * Open a row: a folder in place, a paper's file in the reader, a
     * project work (document, drawing, canvas) in AhaFrog's own editor,
     * anything else in the app the system picks for it.
     */
    async _activate({ path, dir, attachment }) {
      if (dir) {
        this._open(path);
        return;
      }
      attachment = attachment || (await this._attachmentFor(path));
      if (attachment) {
        await window.ZoteroPane.viewAttachment(attachment.id);
        return;
      }
      Zotero.launchFile(path);
    }

    /**
     * The library item that links a file, if any -- so a PDF opens in the
     * reader with its annotations rather than in Preview.
     */
    async _attachmentFor(path) {
      let item = this._state?.item;
      let candidates = item ?
      item.isRegularItem() ? Zotero.Items.get(item.getAttachments()) : [item] :
      this._state.collection.getChildItems(false).filter((i) => i.isAttachment());
      for (let attachment of candidates) {
        if (attachment?.isFileAttachment() && (await attachment.getFilePathAsync()) == path) {
          return attachment;
        }
      }
      return null;
    }

    // -- The context menu --------------------------------------------------

    /**
     * New file and folder, open, reveal, cut, copy and paste, copy path,
     * rename and move to the Trash -- what the Coding explorer offers on
     * the same folder, so the two are one tree with one set of actions.
     *
     * @param {MouseEvent} ev
     * @param {Object|null} entry - the row's { path, dir, attachment,
     *     elsewhere }, or null for the folder on screen
     */
    _showMenu(ev, entry) {
      let { folder, root } = this._where();
      if (!folder) {
        return;
      }
      // A file that lives in another project's folder is that folder's
      // to rename or delete
      let own = !!entry && !entry.elsewhere;
      let target = entry ? entry.path : folder;
      let into = entry?.dir ? entry.path : folder;
      let items = [
      ['project-files-menu-new-file', () => this._newEntry(into, false)],
      ['project-files-menu-new-folder', () => this._newEntry(into, true)],
      null,
      !!entry && !entry.dir && ['project-files-menu-open', () => this._activate(entry)],
      !!entry && !entry.dir && ['project-files-menu-open-system', () => Zotero.launchFile(entry.path)],
      ['project-files-menu-reveal', () => Zotero.File.reveal(target)],
      null,
      own && ['project-files-menu-cut', () => this._setClipboard(target, true)],
      !!entry && ['project-files-menu-copy', () => this._setClipboard(target, false)],
      ['project-files-menu-paste', () => this._paste(into), !this._clipboard],
      null,
      ['project-files-menu-copy-path', () => Zotero.Utilities.Internal.copyTextToClipboard(target)],
      ['project-files-menu-copy-relative-path', () => Zotero.Utilities.Internal.copyTextToClipboard(
        target == root ? '.' : target.slice(root.length + 1))],
      own && null,
      own && ['project-files-menu-rename', () => this._rename(entry)],
      own && trashDir() && ['project-files-menu-trash', () => this._trash(entry)]];

      let popup = document.createXULElement('menupopup');
      let last = null;
      for (let item of items) {
        if (item === false || item === undefined) {
          continue;
        }
        if (item === null) {
          // No separator first, last or twice in a row
          if (last && last.localName != 'menuseparator') {
            last = popup.appendChild(document.createXULElement('menuseparator'));
          }
          continue;
        }
        let [l10n, run, disabled] = item;
        let menuitem = document.createXULElement('menuitem');
        document.l10n.setAttributes(menuitem, l10n);
        menuitem.disabled = !!disabled;
        menuitem.addEventListener('command', () => this._guard(run));
        last = popup.appendChild(menuitem);
      }
      if (last?.localName == 'menuseparator') {
        last.remove();
      }
      popup.addEventListener('popuphidden', () => popup.remove(), { once: true });
      this.append(popup);
      popup.openPopupAtScreen(ev.screenX, ev.screenY, true);
    }

    async _ask(l10n, value = '') {
      let [title, label] = await document.l10n.formatValues([
      { id: l10n + '-title' },
      { id: l10n + '-label' }]
      );
      let input = { value };
      return Services.prompt.prompt(window, title, label, input, null, {}) ?
      String(input.value || '').trim() :
      null;
    }

    /**
     * A name the filesystem takes as one entry in the folder: no
     * separators, nothing that climbs out, nothing hidden.
     */
    _safeName(name) {
      if (!name || /[/\\:*?"<>|]/.test(name) || name == '.' || name == '..') {
        return null;
      }
      return name;
    }

    async _newEntry(into, isFolder) {
      let name = this._safeName(await this._ask(
        isFolder ? 'project-files-new-folder' : 'project-files-new-file'));
      if (!name) {
        return;
      }
      let path = PathUtils.join(into, name);
      if (await IOUtils.exists(path)) {
        this._sayExists(name);
        return;
      }
      if (isFolder) {
        await IOUtils.makeDirectory(path);
      } else
      {
        await IOUtils.writeUTF8(path, '', { mode: 'create' });
      }
      this._refresh();
    }

    async _rename(entry) {
      let old = PathUtils.filename(entry.path);
      let name = this._safeName(await this._ask('project-files-rename', old));
      if (!name || name == old) {
        return;
      }
      let path = PathUtils.join(PathUtils.parent(entry.path), name);
      if (await IOUtils.exists(path)) {
        this._sayExists(name);
        return;
      }
      await this._moveKeepingLinks(entry.path, path);
      this._refresh();
    }

    /**
     * Move a file and keep whatever pointed at it pointing at it: the
     * library's linked attachment, and a project work's item.
     */
    async _moveKeepingLinks(from, to) {
      let attachment = await this._attachmentFor(from);
      await IOUtils.move(from, to, { noOverwrite: true });
      if (attachment) {
        await attachment.relinkAttachmentFile(to);
      }
      await Zotero.ProjectWorks?.renamed(from, to);
    }

    _setClipboard(path, cut) {
      this._clipboard = { path, cut };
    }

    async _paste(into) {
      let clip = this._clipboard;
      if (!clip || !(await IOUtils.exists(clip.path))) {
        this._clipboard = null;
        return;
      }
      // Not into itself or anything inside it
      if (into == clip.path || into.startsWith(clip.path + '/') || into.startsWith(clip.path + '\\')) {
        return;
      }
      let name = PathUtils.filename(clip.path);
      let dot = name.lastIndexOf('.');
      let stem = dot > 0 ? name.slice(0, dot) : name;
      let ext = dot > 0 ? name.slice(dot) : '';
      let to = PathUtils.join(into, name);
      for (let n = 2; await IOUtils.exists(to); n++) {
        // Pasting where it already is makes a copy beside it, as Finder does
        if (clip.cut && to == clip.path) {
          return;
        }
        to = PathUtils.join(into, `${stem} ${n}${ext}`);
      }
      if (clip.cut) {
        await this._moveKeepingLinks(clip.path, to);
        this._clipboard = null;
      } else
      {
        await IOUtils.copy(clip.path, to, { recursive: true });
      }
      this._refresh();
    }

    /**
     * To the Trash, not deleted: the user can put it back. A file the
     * library links to is said to be one before it goes.
     */
    async _trash(entry) {
      let name = PathUtils.filename(entry.path);
      let linked = !entry.dir && !!(await this._attachmentFor(entry.path));
      let [title, message] = await document.l10n.formatValues([
      { id: 'project-files-trash-title' },
      { id: linked ? 'project-files-trash-linked' : 'project-files-trash-confirm', args: { name } }]
      );
      if (!Services.prompt.confirm(window, title, message)) {
        return;
      }
      let trash = trashDir();
      let dot = name.lastIndexOf('.');
      let stem = dot > 0 ? name.slice(0, dot) : name;
      let ext = dot > 0 ? name.slice(dot) : '';
      let to = PathUtils.join(trash, name);
      for (let n = 2; await IOUtils.exists(to); n++) {
        to = PathUtils.join(trash, `${stem} ${n}${ext}`);
      }
      await IOUtils.makeDirectory(trash, { createAncestors: true, ignoreExisting: true });
      await IOUtils.move(entry.path, to, { noOverwrite: true });
      this._refresh();
    }

    _sayExists(name) {
      document.l10n.formatValue('project-files-exists', { name }).
      then((text) => Services.prompt.alert(window, '', text));
    }

    _refresh() {
      this._guard(() => this._render(++this._generation));
    }

    _guard(fn) {
      return Promise.resolve().then(fn).catch((e) => {
        Zotero.logError(e);
      });
    }
  }

  /**
   * Where moved-to-Trash files go: the user's Trash on a Mac, the XDG one
   * on Linux. None on Windows, where the Recycle Bin is not a folder a file
   * can be moved into -- the menu leaves the item out rather than delete.
   *
   * @return {String|null}
   */
  function trashDir() {
    let home = Services.dirsvc.get('Home', Ci.nsIFile).path;
    if (Zotero.isMac) {
      return PathUtils.join(home, '.Trash');
    }
    if (Zotero.isLinux) {
      return PathUtils.join(home, '.local', 'share', 'Trash', 'files');
    }
    return null;
  }

  customElements.define('ahafrog-project-files', ProjectFilesPane);
}
