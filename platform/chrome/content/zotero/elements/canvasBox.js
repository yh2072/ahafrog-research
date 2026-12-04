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
	 * Item-pane entry for Canvas: open an in-memory Page/Edgeless surface
	 * for the current regular item. Separate from Studio (AI artifacts).
	 */
	class CanvasBox extends ItemPaneSectionElementBase {
		content = MozXULElement.parseXULToFragment(`
			<collapsible-section data-l10n-id="section-canvas" data-pane="canvas"
					extra-buttons="open">
				<html:div class="body">
					<html:div class="canvas-status" hidden="hidden"></html:div>
						<!-- Slides lives here, beside the canvas, rather than on the
						     canvas toolbar: it is an action you take on a surface, not a
						     control every surface should have to carry -->
						<html:button type="button" class="canvas-present"
							data-l10n-id="slides-present" hidden="hidden"></html:button>
				</html:div>
			</collapsible-section>
		`);

		get item() {
			return this._item;
		}

		set item(item) {
			super.item = item;
			this.hidden = !item?.isRegularItem() || !!item?.isFeedItem;
			this._refreshPresent().catch(e => Zotero.logError(e));
		}

		// The pane renders every section; the work is done when the item is
		// set, so this only keeps the Present button current
		render() {
			this._refreshPresent().catch(e => Zotero.logError(e));
		}

		init() {
			this.initCollapsibleSection();
			this._status = this.querySelector('.canvas-status');
			this._present = this.querySelector('.canvas-present');
			this._present.addEventListener('command', this._handlePresent);
			this._present.addEventListener('click', this._handlePresent);
			this._section.addEventListener('open', this._handleOpen);
		}

		destroy() {
			this._present?.removeEventListener('command', this._handlePresent);
			this._present?.removeEventListener('click', this._handlePresent);
			this._section?.removeEventListener('open', this._handleOpen);
		}

		// Only offered once the item actually has a canvas -- a Present button on
		// an item that has never been drawn on is an invitation to a dead end
		async _refreshPresent() {
			if (!this._present) {
				return;
			}
			let item = this._item;
			let can = await Ahafrog.Slides.canPresent(item);
			// The pane may have moved on while we were reading
			if (this._item !== item) {
				return;
			}
			this._present.hidden = !can;
			// Only an open canvas can say how many frames it holds. When it can,
			// the button says so -- a Present button that looks the same on an
			// empty canvas as on a full one teaches people it does nothing.
			let count = Ahafrog.Slides.slideCount(item);
			if (count === null) {
				this._present.removeAttribute('data-l10n-args');
				this._present.setAttribute('data-l10n-id', 'slides-present');
				this._present.disabled = false;
				return;
			}
			this._present.setAttribute('data-l10n-id',
				count ? 'slides-present-count' : 'slides-present-empty');
			this._present.setAttribute('data-l10n-args', JSON.stringify({ count }));
			this._present.disabled = !count;
		}

		_handlePresent = () => {
			Ahafrog.Slides.present(this._item, { window: this.ownerGlobal })
				.catch(e => Zotero.logError(e));
		};

		_handleOpen = () => {
			this._open();
		};

		_setStatus(text, isError) {
			if (!text) {
				this._status.hidden = true;
				this._status.textContent = '';
				return;
			}
			this._status.hidden = false;
			this._status.textContent = text;
			this._status.classList.toggle('is-error', !!isError);
		}

		async _open() {
			if (!this._item) {
				return;
			}
			try {
				this._setStatus(null);
				await Ahafrog.Canvas.open({
					item: this._item,
					window: this.ownerGlobal
				});
			}
			catch (e) {
				Zotero.logError(e);
				this._setStatus(String(e.message || e), true);
			}
		}
	}

	customElements.define('canvas-box', CanvasBox);
}
