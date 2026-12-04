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

  /**
   * The item's figures, as a way into their walkthroughs.
   *
   * This box IS selection-bound, unlike the Ask pane: it is about whatever
   * item is in front, and following the selection is the whole point.
   *
   * It shows only what Zotero.AI.MainFigures has already cached. Detection is
   * minutes of work per paper, and starting it because someone selected an
   * item would be a cost with no visible trigger.
   */
  class AIFiguresBox extends ItemPaneSectionElementBase {
    content = MozXULElement.parseXULToFragment(`
			<collapsible-section data-l10n-id="section-ai-figures" data-pane="ai-figures">
				<html:div class="body">
					<html:div class="ai-figures-grid"></html:div>
					<html:div class="ai-figures-empty" hidden="hidden"
						data-l10n-id="ai-figures-none"></html:div>
					<html:button class="ai-figures-extract" type="button" hidden="hidden"
						data-l10n-id="ai-figures-extract"></html:button>
				</html:div>
			</collapsible-section>
		`);

    init() {
      this._grid = this.querySelector('.ai-figures-grid');
      this._empty = this.querySelector('.ai-figures-empty');
      this._extract = this.querySelector('.ai-figures-extract');
      this._extract.addEventListener('click', () => this.extract());
    }

    destroy() {}

    /**
     * @return {Promise<void>}
     */
    async render() {
      this._grid.replaceChildren();
      this._empty.hidden = true;
      this._extract.hidden = true;
      this._extract.disabled = false;
      this._setEmptyText('ai-figures-none');
      if (!this.item) {
        return;
      }

      let attachment = await this.item.getBestAttachment();
      if (!attachment) {
        this._empty.hidden = false;
        return;
      }

      let figures = [];
      try {
        figures = await Zotero.AI.MainFigures.getTop(attachment);
      }
      catch (e) {
        // No cache yet is the normal state for an item nobody has asked
        // about. It is not an error the user needs to see
        Zotero.debug(`AI.FiguresBox: no figures for this item (${e})`, 2);
      }

      if (!figures || !figures.length) {
        this._empty.hidden = false;
        // "None found" only after looking; until then, offer to look
        let extracted = true;
        try {
          extracted = !attachment.isPDFAttachment()
            || await Zotero.AI.MainFigures.isExtracted(attachment);
        }
        catch (e) {
          Zotero.debug(`AI.FiguresBox: could not read the figure cache (${e})`, 2);
        }
        if (!extracted) {
          this._setEmptyText('ai-figures-not-yet');
          this._extract.hidden = false;
        }
        return;
      }

      let doc = this.ownerDocument;
      for (let figure of figures) {
        let thumb = doc.createElement('button');
        thumb.type = 'button';
        thumb.className = 'ai-figures-thumb';
        thumb.dataset.figureId = figure.id;

        let img = doc.createElement('img');
        img.src = figure.dataURL;
        img.className = 'ai-figures-image';
        thumb.append(img);

        let label = doc.createElement('span');
        label.className = 'ai-figures-label';
        doc.l10n.setAttributes(label, 'ai-figures-label', {
          number: figure.number,
          page: figure.page
        });
        thumb.append(label);

        thumb.addEventListener('click', () => {
          this.openViewer(attachment, figure.id);
        });
        this._grid.append(thumb);
      }
      // setCount lives on collapsible-section, not on this element. Calling
      // it on `this` with a ?. guard meant the count badge silently never
      // updated -- every other item-pane box does it through _section.
      this.querySelector('collapsible-section')?.setCount(figures.length);
    }

    _setEmptyText(id) {
      this._empty.setAttribute('data-l10n-id', id);
    }

    /**
     * Find the figures of the item in front, on request.
     *
     * @return {Promise<void>}
     */
    async extract() {
      let item = this.item;
      let attachment = await item?.getBestAttachment();
      if (!attachment) {
        return;
      }
      this._extract.disabled = true;
      this._setEmptyText('ai-main-figures-extracting');
      try {
        await Zotero.AI.MainFigures.ensure(attachment);
      }
      catch (e) {
        Zotero.logError(e);
        if (this.item === item) {
          this._extract.disabled = false;
          this._setEmptyText('ai-notebook-figures-failed');
        }
        return;
      }
      // The selection may have moved on while this ran
      if (this.item === item) {
        await this.render();
      }
    }

    /**
     * One viewer per window, reused. Two modals stacked on each other is
     * never what the user meant.
     *
     * @param {Zotero.Item} attachment
     * @param {String} figureId
     * @return {Promise<void>}
     */
    async openViewer(attachment, figureId) {
      let doc = this.ownerDocument;
      let viewer = doc.querySelector('ai-figure-viewer');
      if (!viewer) {
        viewer = doc.createXULElement('ai-figure-viewer');
        doc.documentElement.append(viewer);
      }
      await viewer.open(attachment, figureId);
    }
  }

  customElements.define("ai-figures-box", AIFiguresBox);
}
