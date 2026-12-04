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
  const { ItemPaneSectionElementBase } = ChromeUtils.importESModule(
    "chrome://zotero/content/elements/itemPaneSectionElementBase.mjs",
    { global: "current" }
  );
  const { renderLineage } = ChromeUtils.importESModule(
    "chrome://zotero/content/elements/utils/aiProvenance.mjs"
  );

  /**
   * An item's provenance in the item pane: where it came from, and what it
   * has been used for since -- which answers cited it, which judgments were
   * made about it, by whom.
   *
   * Both halves are ledger reads on an index, cheap enough to follow the
   * selection. Nothing is computed or fetched to fill them.
   */
  class AIProvenanceBox extends ItemPaneSectionElementBase {
    content = MozXULElement.parseXULToFragment(`
			<collapsible-section data-l10n-id="section-ai-provenance" data-pane="ai-provenance">
				<html:div class="body">
					<html:div class="ai-provenance-heading" data-l10n-id="ai-provenance-origin"></html:div>
					<html:div class="ai-provenance-origin"></html:div>
					<html:div class="ai-provenance-heading" data-l10n-id="ai-provenance-uses"></html:div>
					<html:div class="ai-provenance-uses"></html:div>
				</html:div>
			</collapsible-section>
		`);

    init() {
      this._origin = this.querySelector('.ai-provenance-origin');
      this._uses = this.querySelector('.ai-provenance-uses');
      this._renderID = 0;
    }

    destroy() {}

    async render() {
      let item = this.item;
      // Selection moves faster than the ledger answers; only the last
      // render may draw
      let renderID = ++this._renderID;
      this._origin.replaceChildren();
      this._uses.replaceChildren();
      if (!item || !(item.isRegularItem() || item.isNote())) {
        return;
      }
      let ref = `${item.isNote() ? 'note' : 'item'}:${item.key}`;
      let [origin, uses] = await Promise.all([
      Zotero.AI.Ledger.lineage(ref),
      Zotero.AI.Ledger.usesOf(ref)]
      );
      if (renderID != this._renderID) {
        return;
      }
      let doc = this.ownerDocument;
      this._origin.append(renderLineage(doc, origin, { libraryID: item.libraryID }));
      // Newest first reads better for "used by"; the timeline draws in
      // the order it is given
      this._uses.append(renderLineage(doc, uses, { libraryID: item.libraryID }));
    }
  }

  customElements.define('ai-provenance-box', AIProvenanceBox);
}
