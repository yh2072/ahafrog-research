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
 * AhaFrog's own namespaces, under AhaFrog's own name.
 *
 * Everything this app added to the Zotero platform used to hang off `Zotero.`:
 * Zotero.AI, Zotero.Projects, Zotero.Studio and so on. That reads as if Zotero
 * shipped them, and it puts our names in the same bag as the platform's, where
 * a new Zotero release could collide with one.
 *
 * So they live on `Ahafrog` now. `Zotero.<name>` keeps working -- not as a copy
 * made at startup, but as the *same* property: both objects get accessors over
 * one backing store, so a write through either name is immediately visible
 * through the other, whichever loads first.
 *
 *     Ahafrog.AI.Chat === Zotero.AI.Chat      // always
 *     Zotero.Works = x; Ahafrog.Works === x   // and the other way round
 *
 * That matters because ~2900 call sites, every test, and any plugin written
 * against this app still say `Zotero.`. They do not have to change, and they
 * can be moved over a namespace at a time instead of in one commit.
 *
 * Zotero's own namespaces are NOT listed here: `Zotero.Notes`, for one, is the
 * platform's note code, not ours. OWNED is the line between the two, and it is
 * the only place that line is drawn.
 *
 * @namespace
 */
(function () {
// Ours: defined somewhere under features/, packages/, ui/, or in the
// AhaFrog files under platform/.../xpcom/. Keep sorted; a name here that
// nothing defines is harmless (the property simply reads undefined), a
// name missing from here keeps living on Zotero alone.
const OWNED = [
	'AF',
	'AI',
	'Canvas',
	'ChapterSplit',
	'Coding',
	'Convert',
	'Draw',
	'Home',
	'LaTeX',
	'LibraryMCP',
	'Office',
	'PDFStructure',
	'PaperAgents',
	'PaperSearch',
	'Planner',
	'ProjectNotes',
	'ReadAloudEdge',
	'ProjectWorks',
	'Projects',
	'SDT',
	'Slides',
	'Studio',
	'WebBrowser',
	'Works',
];

// One slot per name, read and written through both objects
let store = Object.create(null);

for (let name of OWNED) {
	// A namespace that somehow got set before this ran (a reinit, a test
	// stub) keeps its value rather than being blanked by the accessor
	if (Object.prototype.hasOwnProperty.call(Zotero, name)) {
		store[name] = Zotero[name];
	}
	let shared = {
		get: () => store[name],
		set: (value) => {
			store[name] = value;
		},
		// Enumerable and configurable so that makeZoteroContext()'s
		// "empty the old Zotero" loop still clears them on reinit
		enumerable: true,
		configurable: true,
	};
	Object.defineProperty(Zotero, name, shared);
	Object.defineProperty(Ahafrog, name, shared);
}

/**
 * The names that answer to both `Ahafrog.` and `Zotero.`. Read-only; tests
 * assert against it so the list cannot drift silently.
 */
Object.defineProperty(Ahafrog, 'OWNED', {
	value: Object.freeze([...OWNED]),
	enumerable: false,
	configurable: true,
});

/**
 * The platform underneath. AhaFrog code that needs Zotero's own API --
 * Zotero.DB, Zotero.Items, Zotero.getString -- says `Ahafrog.platform.DB`
 * when it wants to be explicit about crossing that line, or just `Zotero.`
 * as before. Both reach the same object.
 */
Object.defineProperty(Ahafrog, 'platform', {
	value: Zotero,
	enumerable: false,
	configurable: true,
});
})();
