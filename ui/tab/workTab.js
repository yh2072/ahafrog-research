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
 * The frame every embedded editor sits in.
 *
 * Documents, drawings, papers and the built-in browser all open the same
 * way: a tab, a thin bar across the top saying which file this is and where
 * it lives, and a content iframe under it -- with an optional row beside the
 * iframe for a panel (review, proposals, the agent).
 *
 * Each of the four built that frame itself. They had drifted the way four
 * copies do: draw.js said "Same thin bar as the office tab" in a comment and
 * then rebuilt it line by line, latex.js reached for `office-column` and
 * `office-bar` from a stylesheet named after a different feature, and the
 * browser did the same again with a third set of tweaks. A fix to one -- the
 * vbox that stops the bar rendering as a strip to the left of the editor,
 * say -- had to be remembered in the other three.
 *
 * So the frame is here, once, and the hosts bring only what is theirs: their
 * buttons, their panels, their iframe URL.
 *
 *     let frame = Ahafrog.WorkTab.open({
 *         window: win, type: 'draw', title: 'Figure 1',
 *         file: path, data: { instanceID },
 *         onClose: () => this._teardown(),
 *         split: true,          // a panel will sit beside the iframe
 *     });
 *     frame.bar.append(myExportButton);
 *     frame.body.append(myPanel.element);
 *     frame.iframe.setAttribute('src', url);
 *
 * The class names stay `office-*` for now: the stylesheet
 * (scss/elements/_office.scss) and every host still use them, and renaming
 * them is a separate change from stopping the duplication.
 *
 * @namespace
 */
Ahafrog.WorkTab = new function () {
	const XHTML = 'http://www.w3.org/1999/xhtml';

	/**
	 * Open a tab with the standard frame in it.
	 *
	 * @param {Object} options
	 * @param {Window} options.window - a main window
	 * @param {String} options.type - the tab type, e.g. 'office', 'draw'
	 * @param {String} options.title - the tab's title
	 * @param {String} [options.file] - the file being edited; its name fills
	 *     the bar, and renaming the tab writes back through `nameLabel`
	 * @param {Object} [options.data] - carried on the tab (instanceID, file…)
	 * @param {Function} [options.onClose]
	 * @param {Boolean} [options.select] - select the new tab (default true)
	 * @param {Number} [options.index] - where the tab goes, for a tab opened
	 *     from another one (the browser opens pages beside their opener)
	 * @param {Boolean} [options.split] - make the row beside the iframe, for
	 *     a panel. Without it `body` is null and the iframe fills the column.
	 * @param {Boolean} [options.placeIframe] - false to hand the iframe back
	 *     unplaced, for a host that nests it (LaTeX puts it in a positioned
	 *     stage under the preview overlay) or that puts a row of its own
	 *     between the bar and the content (Office's writing ribbon). Those
	 *     call `frame.mount()` when they are ready. Place the iframe before
	 *     setting its src: moving an iframe in the DOM reloads it.
	 * @param {Object} [options.classes] - extra class names per slot:
	 *     { column, bar, iframe }, each a string or an array. Spelled out
	 *     rather than derived from one prefix because the names already in
	 *     the stylesheets do not follow one pattern (the browser's column is
	 *     `af-browser`, its bar `af-browser-bar`), and renaming CSS is a
	 *     separate change from sharing the frame.
	 * @return {Object} { tabID, container, column, bar, body, iframe, nameLabel }
	 */
	this.open = function (options) {
		let win = options.window;
		let doc = win.document;
		let { id, container } = win.Zotero_Tabs.add({
			type: options.type,
			title: options.title,
			data: options.data || {},
			index: options.index,
			select: options.select !== false,
			onClose: options.onClose,
		});

		let extra = options.classes || {};
		let more = slot => [].concat(extra[slot] || []);
		// tab-content lays its children out in a row; without a vertical box
		// the bar sits in a strip to the left of the editor instead of above it
		let column = doc.createXULElement('vbox');
		column.setAttribute('flex', '1');
		column.classList.add('office-column', ...more('column'));
		container.append(column);

		let bar = doc.createXULElement('hbox');
		bar.classList.add('office-bar', ...more('bar'));
		bar.setAttribute('align', 'center');
		column.append(bar);

		// The file's name, and the element a rename writes back into
		let nameLabel = null;
		if (options.file) {
			nameLabel = doc.createXULElement('label');
			nameLabel.classList.add('office-bar-name');
			nameLabel.setAttribute('value', PathUtils.filename(options.file));
			nameLabel.setAttribute('crop', 'center');
			nameLabel.setAttribute('flex', '1');
			bar.append(nameLabel);
		}

		let iframe = doc.createXULElement('iframe');
		iframe.setAttribute('type', 'content');
		iframe.setAttribute('flex', '1');
		iframe.classList.add('office-iframe', ...more('iframe'));

		let frame = { tabID: id, container, column, bar, body: null, iframe, nameLabel };

		/**
		 * Put the content into the column: the iframe, or a row holding the
		 * iframe and a panel beside it. Called for you unless you asked for
		 * `placeIframe: false`, in which case call it once whatever goes
		 * above the content is in place.
		 *
		 * @param {Object} [opts] - { split } overrides the one given to open()
		 * @return {Object} the frame, with `body` filled in when split
		 */
		frame.mount = function ({ split = options.split } = {}) {
			if (split) {
				frame.body = doc.createXULElement('hbox');
				frame.body.setAttribute('flex', '1');
				frame.body.classList.add('office-body');
				column.append(frame.body);
				frame.body.append(iframe);
			}
			else {
				column.append(iframe);
			}
			return frame;
		};

		if (options.placeIframe !== false) {
			frame.mount();
		}
		return frame;
	};

	/**
	 * The "show me where this is" button every one of these tabs carries.
	 *
	 * @param {Document} doc
	 * @param {Function} path - returns the current path; a function rather
	 *     than a string because a renamed file moves under the open tab
	 * @return {Element}
	 */
	this.revealButton = function (doc, path) {
		let btn = doc.createElementNS(XHTML, 'button');
		btn.className = 'af-btn af-btn-bare office-reveal';
		btn.setAttribute('data-l10n-id', 'home-reveal-folder');
		btn.addEventListener('click', () => Zotero.File.reveal(path()));
		return btn;
	};

	/**
	 * A bare bar button: the shape all four hosts were writing out by hand.
	 *
	 * @param {Document} doc
	 * @param {Object} options - { l10n, args, className, onClick }
	 * @return {Element}
	 */
	this.barButton = function (doc, { l10n, args, className, onClick }) {
		let btn = doc.createElementNS(XHTML, 'button');
		btn.className = 'af-btn af-btn-bare' + (className ? ' ' + className : '');
		if (l10n) {
			doc.l10n.setAttributes(btn, l10n, args);
		}
		if (onClick) {
			btn.addEventListener('click', onClick);
		}
		return btn;
	};
};
