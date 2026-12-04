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

	***** END LICENSE BLOCK *****
*/

/**
 * The app's look for the PDF/EPUB reader.
 *
 * The reader is a separate document that loads only its own prebuilt
 * stylesheet, and it cannot be rebuilt from source in this checkout, so the
 * look is brought in from here: platform/scss/ahafrog-reader.scss is compiled
 * with the chrome styles and its text is put into reader.html as the last
 * <style>, where it beats reader.css on ties. The accent and style choice
 * reach it the usual way -- Ahafrog.AF.Appearance puts data-af-accent on
 * reader.html like on every resource://zotero/ document -- and light/dark
 * follow prefers-color-scheme.
 *
 * @namespace
 */
Ahafrog.AF = Ahafrog.AF || {};

Ahafrog.AF.ReaderTheme = new function () {
	const SHEET_URL = 'chrome://zotero/skin/ahafrog-reader.css';
	const STYLE_ID = 'af-reader-theme';

	let _css = null;

	/**
	 * The compiled sheet, read once.
	 *
	 * @return {String}
	 */
	this.css = function () {
		if (_css === null) {
			try {
				_css = Zotero.File.getContentsFromURL(SHEET_URL);
			}
			catch (e) {
				Zotero.logError(e);
				_css = '';
			}
		}
		return _css;
	};

	/**
	 * Put the sheet into a reader document. Idempotent.
	 *
	 * @param {Document} doc - reader.html
	 * @return {Boolean} whether a sheet is in place
	 */
	this.apply = function (doc) {
		if (!doc?.documentElement) {
			return false;
		}
		if (doc.getElementById(STYLE_ID)) {
			return true;
		}
		let css = this.css();
		if (!css) {
			return false;
		}
		let style = doc.createElement('style');
		style.id = STYLE_ID;
		style.textContent = css;
		(doc.head || doc.documentElement).append(style);
		return true;
	};

	/**
	 * Whether the reader's own menu component can draw this context menu.
	 *
	 * ReaderInstance draws reader menus with that component (styled by the
	 * sheet above) instead of a platform menu, which on macOS is native and
	 * cannot be styled at all. The component has no submenus, and plugins may
	 * append XUL elements rather than item objects; either sends the menu
	 * back to the platform path.
	 *
	 * @param {Object} params - { x, y, itemGroups }
	 * @return {Boolean}
	 */
	this.canDrawMenu = function (params) {
		// params comes from the reader's window: walk it with chrome loops.
		// Calling its own array methods (every/some) with a chrome callback
		// does not work across the compartment boundary, and quietly said no.
		let groups = params?.itemGroups;
		if (!groups || !(groups.length >= 0)) {
			return false;
		}
		for (let i = 0; i < groups.length; i++) {
			let group = groups[i];
			if (!group || !(group.length >= 0)) {
				return false;
			}
			for (let j = 0; j < group.length; j++) {
				let item = group[j];
				if (!item || item.groups || typeof item.label != 'string'
						|| typeof item.onCommand != 'function') {
					return false;
				}
			}
		}
		return true;
	};
};
