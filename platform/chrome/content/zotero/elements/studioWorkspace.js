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
	// OD-shaped Studio shell (Mode A host): left create rail + right gallery,
	// then artifact stage (iframe + pane). Not the OD React app.
	const PRIMARY_MODES = ['prototype', 'deck', 'design', 'image'];

	class StudioWorkspace extends XULElementBase {
		content = MozXULElement.parseXULToFragment(`
			<hbox class="studio-workspace" flex="1">
				<html:aside class="studio-workspace-landing">
					<html:div class="studio-landing-inner">
						<html:div class="studio-create">
							<html:div class="studio-create-brand">
								<html:span class="studio-create-item"></html:span>
								<html:span class="studio-gallery-count"></html:span>
							</html:div>

							<html:main class="studio-gallery">
								<html:div class="studio-empty"></html:div>
								<html:div class="studio-workspace-list"></html:div>
							</html:main>

							<html:div class="studio-composer">
								<html:div class="studio-composer-top">
									<html:select id="studio-workspace-ds"
										class="studio-chip studio-workspace-ds"></html:select>
								</html:div>

								<html:textarea class="studio-composer-brief" rows="3"
									data-l10n-id="studio-workspace-brief"
									data-l10n-attrs="placeholder"></html:textarea>

								<html:div class="studio-composer-row">
									<html:details class="studio-composer-more">
										<html:summary class="studio-chip studio-composer-plus"
											data-l10n-id="studio-workspace-more"></html:summary>
										<html:div class="studio-composer-sheet">
											<html:label class="studio-field-label"
												data-l10n-id="studio-framework-label"
												for="studio-workspace-framework"></html:label>
											<html:select id="studio-workspace-framework"
												class="studio-workspace-framework"></html:select>
											<html:label class="studio-field-label"
												data-l10n-id="studio-craft-label"
												for="studio-workspace-craft"></html:label>
											<html:select id="studio-workspace-craft"
												class="studio-workspace-craft"></html:select>
											<html:label class="studio-field-label"
												data-l10n-id="studio-prompt-label"
												for="studio-workspace-prompt"></html:label>
											<html:select id="studio-workspace-prompt"
												class="studio-workspace-prompt"></html:select>
										</html:div>
									</html:details>
									<html:select id="studio-workspace-skill"
										class="studio-chip studio-workspace-skill"></html:select>
									<html:select class="studio-chip studio-mode-tabs"></html:select>
									<html:button type="button" class="studio-workspace-generate"
										data-l10n-id="studio-workspace-send"></html:button>
									<html:button type="button" class="studio-workspace-cancel"
										data-l10n-id="studio-workspace-cancel" hidden="hidden"></html:button>
								</html:div>

								<html:div class="studio-workspace-status" hidden="hidden"></html:div>
								<html:div class="studio-create-foot"
									data-l10n-id="studio-workspace-privacy"></html:div>
							</html:div>
						</html:div>
					</html:div>
				</html:aside>

				<vbox class="studio-workspace-stage" flex="1">
					<html:div class="studio-workspace-stage-bar">
						<html:span class="studio-stage-title"
							data-l10n-id="studio-workspace-canvas-title"></html:span>
						<html:div class="studio-stage-tools">
							<html:button type="button" class="studio-stage-tool studio-stage-new-sketch"
								data-l10n-id="studio-workspace-new-sketch"></html:button>
							<html:button type="button" class="studio-stage-tool studio-stage-new-doc"
								data-l10n-id="studio-workspace-create-document"></html:button>
							<html:button type="button" class="studio-stage-tool studio-stage-upload"
								data-l10n-id="studio-workspace-upload"></html:button>
							<html:button type="button" class="studio-workspace-back"
								data-l10n-id="studio-workspace-back" hidden="hidden"></html:button>
						</html:div>
					</html:div>

					<html:div class="studio-stage-canvas">
						<hbox class="studio-workspace-stage-body" flex="1"></hbox>

						<html:div class="studio-stage-empty">
							<html:div class="studio-stage-empty-card">
								<html:div class="studio-stage-empty-title"
									data-l10n-id="studio-workspace-canvas-empty"></html:div>
								<html:div class="studio-stage-empty-actions">
									<html:button type="button"
										class="studio-stage-make is-primary studio-stage-new-sketch"
										data-l10n-id="studio-workspace-new-sketch"></html:button>
									<html:button type="button"
										class="studio-stage-make studio-stage-new-browser"
										data-l10n-id="studio-workspace-new-browser"></html:button>
									<html:button type="button"
										class="studio-stage-make studio-stage-new-doc"
										data-l10n-id="studio-workspace-create-document"></html:button>
								</html:div>
							</html:div>
						</html:div>
					</html:div>

					<html:div class="studio-stage-drop">
						<html:div class="studio-stage-drop-title"
							data-l10n-id="studio-workspace-drop-title"></html:div>
						<html:div class="studio-stage-drop-body"
							data-l10n-id="studio-workspace-drop-body"></html:div>
					</html:div>
				</vbox>
			</hbox>
		`);

		tabID = null;

		_parentItem = null;

		_busy = false;

		_instance = null;

		_session = null;

		_notifierID = null;

		_modes = [];

		_currentMode = 'deck';

		// Open straight onto the newest design rather than onto the form.
		// Someone coming back to a project wants what they were working on;
		// the create form is one click away on the stage's own back button.
		// Cleared when the caller asked for a particular output type -- that
		// is a request to make something new, and resuming would answer a
		// different question from the one that was asked.
		resumeNewest = true;

		_collection = null;

		_items = null;

		/**
		 * The chosen papers a design is grounded in, when it is neither one
		 * paper nor a whole project.
		 */
		set subjectItems(items) {
			this._items = items && items.length ? items.slice() : null;
			this._updateItemChrome();
		}

		get subjectItems() {
			return this._items;
		}

		/**
		 * Which of the four modes the workspace opens in.
		 */
		set mode(mode) {
			if (PRIMARY_MODES.includes(mode)) {
				this._currentMode = mode;
			}
		}

		get parentItem() {
			return this._parentItem;
		}

		set parentItem(item) {
			this._parentItem = item;
			this._collection = item ? null : this._collection;
			this._updateItemChrome();
		}

		/**
		 * The project this workspace designs for, when its subject is a whole
		 * project rather than one paper.
		 *
		 * Design used to come in two shapes: this element, scoped to a paper,
		 * and a second surface scoped to a project that ran a vendored web app
		 * behind a local daemon. They are the same job -- read some papers,
		 * write a design -- so the difference is only what "some papers" means,
		 * and that is all this adds.
		 */
		get collection() {
			return this._collection;
		}

		set collection(collection) {
			this._collection = collection;
			this._parentItem = collection ? null : this._parentItem;
			this._updateItemChrome();
		}

		/**
		 * The papers a generation reads: one, or the project's.
		 *
		 * @return {Zotero.Item[]}
		 */
		_subjectItems() {
			// An explicit set of papers wins: a deck the user chose five
			// papers for is neither "this paper" nor "the whole project"
			if (this._items?.length) {
				return this._items;
			}
			if (this._parentItem) {
				return [this._parentItem];
			}
			if (this._collection) {
				return this._collection.getChildItems(false)
					.filter(item => item.isRegularItem());
			}
			return [];
		}

		_subjectTitle() {
			if (this._parentItem) {
				return this._parentItem.getDisplayTitle();
			}
			if (this._collection) {
				return this._collection.name;
			}
			if (this._items?.length == 1) {
				return this._items[0].getDisplayTitle();
			}
			return '';
		}

		_subjectEditable() {
			if (this._parentItem) {
				return this._parentItem.isEditable();
			}
			let libraryID = this._collection?.libraryID ?? this._items?.[0]?.libraryID;
			if (libraryID === undefined) {
				return false;
			}
			return Zotero.Libraries.get(libraryID)?.editable !== false;
		}

		init() {
			this._landing = this.querySelector('.studio-workspace-landing');
			this._stage = this.querySelector('.studio-workspace-stage');
			this._stageBody = this.querySelector('.studio-workspace-stage-body');
			this._itemLine = this.querySelector('.studio-create-item');
			this._createCard = this.querySelector('.studio-create');
			this._modeTabs = this.querySelector('.studio-mode-tabs');
			this._brief = this.querySelector('.studio-composer-brief');
			this._empty = this.querySelector('.studio-empty');
			this._list = this.querySelector('.studio-workspace-list');
			this._count = this.querySelector('.studio-gallery-count');
			this._status = this.querySelector('.studio-workspace-status');
			this._generateBtn = this.querySelector('.studio-workspace-generate');
			this._backBtn = this.querySelector('.studio-workspace-back');
			this._stageEmpty = this.querySelector('.studio-stage-empty');
			this._dropHint = this.querySelector('.studio-stage-drop');
			this._els = {
				skillSelect: this.querySelector('.studio-workspace-skill'),
				frameworkSelect: this.querySelector('.studio-workspace-framework'),
				craftSelect: this.querySelector('.studio-workspace-craft'),
				promptSelect: this.querySelector('.studio-workspace-prompt'),
				dsSelect: this.querySelector('.studio-workspace-ds')
			};

			this._cancelBtn = this.querySelector('.studio-workspace-cancel');
			this._generateBtn.addEventListener('click', () => this.generate());
			this._modeTabs.addEventListener('change', () => {
				this._onModeTab(this._modeTabs.value);
			});
			// Enter sends, Shift+Enter breaks the line -- the composer is a
			// place to say one thing, not to draft in.
			this._brief.addEventListener('keydown', (event) => {
				if (event.key === 'Enter' && !event.shiftKey
						&& !event.ctrlKey && !event.metaKey && !event.altKey) {
					event.preventDefault();
					this.generate();
				}
			});
			this._cancelBtn.addEventListener('click', () => {
				if (this._session) {
					this._session.abort();
				}
			});
			this._backBtn.addEventListener('click', () => this.showLanding());

			// The canvas's own ways in. "New sketch" and "Create document"
			// are the generate path under two output types; "New Browser" is
			// the built-in browser, which is a real surface of its own.
			// Upload has no native path yet, so it is not shown rather than
			// shown dead -- see studio-stage-upload in the template
			for (let btn of this.querySelectorAll('.studio-stage-new-sketch')) {
				btn.addEventListener('click', () => this.generate());
			}
			for (let btn of this.querySelectorAll('.studio-stage-new-doc')) {
				btn.addEventListener('click', () => {
					this._currentMode = 'other';
					this.generate();
				});
			}
			for (let btn of this.querySelectorAll('.studio-stage-new-browser')) {
				btn.addEventListener('click', () => {
					Zotero.WebBrowser?.open?.({
						collection: this._collection,
						window: this.ownerGlobal
					});
				});
			}
			for (let btn of this.querySelectorAll('.studio-stage-upload')) {
				btn.hidden = true;
			}

			// The chips show their value, not a label, so each select has to
			// carry its own name. Reusing the field labels keeps the two in
			// step -- there is no second string to go stale.
			for (let [el, id] of [
				[this._els.skillSelect, 'studio-skill-label'],
				[this._els.dsSelect, 'studio-ds-label'],
				[this._modeTabs, 'studio-workspace-output-label']
			]) {
				document.l10n.formatValue(id).then((text) => {
					el.setAttribute('aria-label', text);
					el.setAttribute('title', text);
				});
			}

			this._notifierID = Zotero.Notifier.registerObserver(
				this, ['item'], 'studioWorkspace'
			);
		}

		destroy() {
			if (this._notifierID) {
				Zotero.Notifier.unregisterObserver(this._notifierID);
				this._notifierID = null;
			}
			if (this._instance) {
				this._instance.close();
				this._instance = null;
			}
		}

		notify(action, type, ids) {
			if (type !== 'item') {
				return;
			}
			if (this._collection) {
				// A project's gallery changes whenever anything under it does
				this._renderList();
				return;
			}
			if (!this._parentItem) {
				return;
			}
			let watch = new Set([
				this._parentItem.id,
				...this._parentItem.getAttachments()
			]);
			if (ids.some(id => watch.has(id))) {
				this._renderList();
			}
		}

		onShown() {
			this._renderList();
		}

		async load() {
			this._updateItemChrome();
			await this._populateCatalog();
			await this._renderList();
			if (this.resumeNewest) {
				await this._resumeNewest();
			}
		}

		/**
		 * The design most recently worked on, opened on the stage.
		 *
		 * Quietly does nothing when there is none -- an empty project should
		 * land on the form, because there is nothing to come back to. A
		 * failure here is not worth a message either: the landing is already
		 * on screen behind it, which is exactly where a failed resume should
		 * leave someone.
		 */
		async _resumeNewest() {
			let attachments = this._galleryAttachments();
			if (!attachments?.length) {
				return;
			}
			let newest = null;
			for (let att of attachments) {
				try {
					if (!(await ZoteroPane.isStudioArtifact(att))) {
						continue;
					}
				}
				catch (e) {
					continue;
				}
				if (!newest || String(att.dateModified || '') > String(newest.dateModified || '')) {
					newest = att;
				}
			}
			if (newest) {
				await this.openArtifact(newest);
			}
		}

		_updateItemChrome() {
			let title = this._subjectTitle();
			if (this._itemLine) {
				this._itemLine.textContent = title;
			}
		}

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

		_modeLabel(mode) {
			let map = {
				prototype: 'studio-mode-tab-prototype',
				deck: 'studio-mode-tab-deck',
				design: 'studio-mode-tab-design',
				image: 'studio-mode-tab-image',
				other: 'studio-mode-tab-other'
			};
			return map[mode] || null;
		}

		// Inline line-icons for the mode picker and capability tiles. Injected via
		// innerHTML (the HTML parser resolves the SVG namespace); stroke inherits
		// currentColor so CSS drives the color per-state.
		// The rail's empty state: one line saying where creations land. The
		// stage's own empty card is the invitation -- this used to repeat it
		// with capability tiles and Academic Design copy, which is neither
		// what this surface is called nor where the work starts.
		_renderEmptyState() {
			if (!this._empty || this._empty.childElementCount) {
				return;
			}
			let card = document.createElement('div');
			card.className = 'studio-empty-card';
			card.setAttribute('data-l10n-id', 'studio-workspace-canvas-empty');
			this._empty.appendChild(card);
			if (document.l10n) {
				document.l10n.translateFragment(this._empty);
			}
		}

		async _populateCatalog() {
			try {
				this._modes = await Ahafrog.AI.Studio.Catalog.listModes();
				let systems = await Ahafrog.AI.Studio.Catalog.listDesignSystems();
				let dsSel = this._els.dsSelect;
				let craftSel = this._els.craftSelect;
				dsSel.replaceChildren();
				craftSel.replaceChildren();

				for (let [value, label] of [
					['none', 'none'],
					['core', 'core'],
					['all', 'all']
				]) {
					let opt = document.createElement('option');
					opt.value = value;
					opt.textContent = label;
					craftSel.appendChild(opt);
				}

				let none = document.createElement('option');
				none.value = '';
				none.textContent = await document.l10n.formatValue(
					'studio-workspace-ds-none'
				);
				dsSel.appendChild(none);
				for (let d of systems) {
					let opt = document.createElement('option');
					opt.value = d.id;
					opt.textContent = Ahafrog.AI.Studio.Catalog.labelFor(d);
					dsSel.appendChild(opt);
				}

				craftSel.value = 'core';
				this._currentMode = this._modes.includes(
					Ahafrog.AI.Studio.Generate.DEFAULT_OUTPUT_KIND
				)
					? Ahafrog.AI.Studio.Generate.DEFAULT_OUTPUT_KIND
					: (this._modes[0] || 'deck');
				await this._renderModeTabs();
				await this._refillSkillsAndFrameworks(this._currentMode);
				this._renderEmptyState();
			}
			catch (e) {
				Zotero.logError(e);
			}
		}

		/**
		 * The output kind, as the composer's own chip.
		 *
		 * It used to be a grid of icon pills under an OUTPUT TYPE heading --
		 * a form standing where the conversation belongs. One select says the
		 * same thing in one line and leaves the rail to the brief.
		 */
		async _renderModeTabs() {
			this._modeTabs.replaceChildren();
			let tabs = PRIMARY_MODES.filter(m => this._modes.includes(m));
			let hasOther = this._modes.some(m => !PRIMARY_MODES.includes(m));
			if (hasOther) {
				tabs.push('other');
			}
			if (!tabs.length) {
				tabs = this._modes.slice(0, 4);
			}

			for (let mode of tabs) {
				let opt = document.createElement('option');
				opt.value = mode;
				let l10n = this._modeLabel(mode);
				if (l10n) {
					opt.setAttribute('data-l10n-id', l10n);
				}
				else {
					opt.textContent = mode;
				}
				if (mode === this._currentMode
						|| (mode === 'other' && !PRIMARY_MODES.includes(this._currentMode))) {
					opt.selected = true;
				}
				this._modeTabs.appendChild(opt);
			}
			if (window.document.l10n) {
				window.document.l10n.translateFragment(this._modeTabs);
			}
		}

		async _onModeTab(mode) {
			if (mode === 'other') {
				let other = this._modes.find(m => !PRIMARY_MODES.includes(m));
				this._currentMode = other || this._currentMode;
			}
			else {
				this._currentMode = mode;
			}
			await this._refillSkillsAndFrameworks(this._currentMode);
		}

		async _refillSkillsAndFrameworks(kind) {
			let skills = await Ahafrog.AI.Studio.Catalog.listSkills({ mode: kind });
			// "other" tab: pool skills from non-primary modes
			if (!skills.length && kind && !PRIMARY_MODES.includes(kind)) {
				skills = [];
				for (let m of this._modes) {
					if (PRIMARY_MODES.includes(m)) {
						continue;
					}
					skills.push(...await Ahafrog.AI.Studio.Catalog.listSkills({ mode: m }));
				}
			}
			let frameworks = await Ahafrog.AI.Studio.Catalog.listTemplates({ mode: kind });
			let skillSel = this._els.skillSelect;
			let fwSel = this._els.frameworkSelect;
			let promptSel = this._els.promptSelect;
			skillSel.replaceChildren();
			fwSel.replaceChildren();
			promptSel.replaceChildren();

			let fwNone = document.createElement('option');
			fwNone.value = '';
			fwNone.textContent = '—';
			fwSel.appendChild(fwNone);

			let promptNone = document.createElement('option');
			promptNone.value = '';
			promptNone.textContent = '—';
			promptSel.appendChild(promptNone);

			for (let s of skills) {
				let opt = document.createElement('option');
				opt.value = s.id;
				opt.textContent = Ahafrog.AI.Studio.Catalog.labelFor(s);
				skillSel.appendChild(opt);
			}
			for (let t of frameworks) {
				let opt = document.createElement('option');
				opt.value = t.id;
				opt.textContent = Ahafrog.AI.Studio.Catalog.labelFor(t) || t.id;
				fwSel.appendChild(opt);
			}

			let usesPrompts = Ahafrog.AI.Studio.Catalog.usesPromptTemplates(kind);
			promptSel.disabled = !usesPrompts;
			if (usesPrompts) {
				let prompts = await Ahafrog.AI.Studio.Catalog.listPromptTemplates({ kind });
				for (let p of prompts) {
					let opt = document.createElement('option');
					opt.value = p.id;
					opt.textContent = Ahafrog.AI.Studio.Catalog.labelFor(p) || p.id;
					promptSel.appendChild(opt);
				}
			}

			let currentSkill = Ahafrog.AI.Studio.Generate.DEFAULT_SKILL;
			if ([...skillSel.options].some(o => o.value === currentSkill)) {
				skillSel.value = currentSkill;
			}
			else if (skillSel.options.length) {
				skillSel.selectedIndex = 0;
			}

			fwSel.value = Ahafrog.AI.Studio.Catalog.defaultTemplateId(kind) || '';
			promptSel.value = '';
		}

		async _renderList() {
			this._list.replaceChildren();
			let attachments = this._galleryAttachments();
			if (!attachments) {
				this._setGalleryMode(0);
				return;
			}
			let count = 0;
			let openLabel = await document.l10n.formatValue(
				'studio-workspace-open-artifact'
			);
			for (let att of attachments) {
				// One broken artifact must not abort the whole gallery
				try {
					if (!(await ZoteroPane.isStudioArtifact(att))) {
						continue;
					}
					count++;
					this._list.appendChild(await this._buildCard(att, openLabel));
				}
				catch (e) {
					Zotero.logError(e);
				}
			}
			this._setGalleryMode(count);
		}

		async _buildCard(att, openLabel) {
			let card = document.createElement('button');
			card.type = 'button';
			card.className = 'studio-gallery-card';
			card.addEventListener('click', () => this.openArtifact(att));

			let thumb = document.createElement('div');
			thumb.className = 'studio-gallery-card-thumb';
			thumb.setAttribute('aria-hidden', 'true');
			let snippet = '';
			try {
				let meta = await Ahafrog.AI.Studio.Store.loadMeta(att);
				snippet = meta?.snippet || '';
				if (!snippet) {
					let loaded = await Ahafrog.AI.Studio.Store.load(att);
					snippet = Ahafrog.AI.Studio.StreamPreview.gallerySnippet(loaded.html);
				}
			}
			catch {
				// ignore — thumb stays empty
			}
			if (snippet) {
				thumb.textContent = snippet;
				thumb.classList.add('has-snippet');
			}
			card.appendChild(thumb);

			let metaEl = document.createElement('div');
			metaEl.className = 'studio-gallery-card-meta';

			let title = document.createElement('div');
			title.className = 'studio-gallery-card-title';
			title.textContent = att.getField('title') || att.key;
			metaEl.appendChild(title);

			let sub = document.createElement('div');
			sub.className = 'studio-gallery-card-sub';
			sub.textContent = openLabel;
			metaEl.appendChild(sub);

			card.appendChild(metaEl);
			return card;
		}

		// The create card is always visible. Without artifacts it sits centered
		// on its own (hero); with artifacts the gallery grid follows below.
		_setGalleryMode(count) {
			this._landing.classList.toggle('has-artifacts', count > 0);
			this._count.textContent = count ? String(count) : '';
		}

		_catalogOptions() {
			return {
				outputKind: this._currentMode
					|| Ahafrog.AI.Studio.Generate.DEFAULT_OUTPUT_KIND,
				skill: this._els.skillSelect.value
					|| Ahafrog.AI.Studio.Generate.DEFAULT_SKILL,
				framework: this._els.frameworkSelect.value || null,
				craftPack: this._els.craftSelect.value || 'core',
				promptTemplate: this._els.promptSelect.value || null,
				designSystem: this._els.dsSelect.value || null
			};
		}

		/**
		 * Nothing open on the canvas.
		 *
		 * The left rail does not come and go with it any more: the canvas is
		 * the surface, and the rail beside it is how you talk to it. Only
		 * what the canvas holds changes.
		 */
		showLanding() {
			if (this._instance) {
				this._instance.close();
				this._instance = null;
			}
			this._stageBody.replaceChildren();
			this._showCanvasEmpty(true);
			this._renderList();
			this._setStatus('');
		}

		_showCanvasEmpty(empty) {
			if (this._stageEmpty) {
				this._stageEmpty.hidden = !empty;
			}
			if (this._dropHint) {
				this._dropHint.hidden = !empty;
			}
			if (this._backBtn) {
				this._backBtn.hidden = !!empty;
			}
		}

		async enterSession(session) {
			this._session = session;
			if (this._instance) {
				this._instance.close();
				this._instance = null;
			}

			this._showCanvasEmpty(false);
			this._stageBody.replaceChildren();

			this._instance = await Ahafrog.Studio.open({
				item: session.item,
				title: session.title,
				window: this.ownerGlobal,
				session,
				tabID: this.tabID,
				container: this._stageBody
			});
			return this._instance;
		}

		async generate() {
			let items = this._subjectItems();
			if (!items.length || this._busy) {
				return;
			}
			// Check the subject itself -- ZoteroPane.canEdit() follows the
			// library collection selection when the studio tab has no itemID yet.
			if (!this._subjectEditable()) {
				this._setStatus(
					await document.l10n.formatValue('studio-workspace-cannot-edit'),
					true
				);
				return;
			}
			if (!await Ahafrog.AI.Provider.isConfigured()) {
				this._setStatus(
					await document.l10n.formatValue('ai-studio-not-configured'),
					true
				);
				return;
			}

			this._busy = true;
			this._generateBtn.disabled = true;
			this._cancelBtn.hidden = false;
			this._setStatus(await document.l10n.formatValue('ai-studio-generating'));
			try {
				let opts = this._catalogOptions();
				let brief = this._brief.value.trim();
				let streamChars = 0;
				let lastStatusAt = 0;
				await Ahafrog.AI.Studio.Session.start({
					items,
					title: this._subjectTitle(),
					// A project's design belongs to no single paper, so it is
					// saved as a top-level attachment (Store.save takes null)
					parentItemID: this._parentItem ? this._parentItem.id : null,
					collection: this._collection || null,
					window: this.ownerGlobal,
					attachWorkspace: this,
					brief,
					...opts,
					onProgress: (stage) => {
						let map = {
							skill: 'ai-studio-stage-skill',
							context: 'ai-studio-stage-context',
							generate: 'ai-studio-stage-generate',
							save: 'ai-studio-stage-save',
							open: 'ai-studio-stage-open'
						};
						let id = map[stage];
						if (id) {
							document.l10n.formatValue(id).then(t => this._setStatus(t));
						}
					},
					onToken: (delta) => {
						streamChars += delta.length;
						let now = Date.now();
						// Throttle status updates -- SSE can fire dozens of
						// times per second and Fluent formatValue is async
						if (now - lastStatusAt < 250) {
							return;
						}
						lastStatusAt = now;
						document.l10n.formatValue('ai-studio-stage-generate-stream', {
							chars: streamChars
						}).then(t => this._setStatus(t));
					}
				});
				this._setStatus(await document.l10n.formatValue('ai-studio-ready'));
				// The brief is now part of the session's constraints; leaving
				// it in the box would send it a second time on the next Send.
				this._brief.value = '';
				await this._renderList();
			}
			catch (e) {
				if (e.name === 'AbortError') {
					this._setStatus(
						await document.l10n.formatValue('studio-workspace-cancelled')
					);
				}
				else {
					Zotero.logError(e);
					this._setStatus(String(e.message || e), true);
				}
				// Keep stage if a skeleton / last-good attachment already exists
				if (!this._instance) {
					this._showCanvasEmpty(true);
				}
			}
			finally {
				this._busy = false;
				this._generateBtn.disabled = false;
				this._cancelBtn.hidden = true;
				this._session = null;
			}
		}

		/**
		 * The attachments the gallery looks through, or null when there is no
		 * subject yet. A project's designs are its papers' artifacts plus the
		 * ones saved against the project itself.
		 *
		 * @return {Zotero.Item[]|null}
		 */
		_galleryAttachments() {
			if (this._parentItem) {
				return this._parentItem.getAttachments()
					.map(id => Zotero.Items.get(id))
					.filter(Boolean);
			}
			if (!this._collection) {
				return null;
			}
			let out = [];
			for (let item of this._collection.getChildItems(false)) {
				if (item.isAttachment()) {
					out.push(item);
					continue;
				}
				if (!item.isRegularItem()) {
					continue;
				}
				for (let id of item.getAttachments()) {
					let att = Zotero.Items.get(id);
					if (att) {
						out.push(att);
					}
				}
			}
			return out;
		}

		async openArtifact(item) {
			if (!item || this._busy) {
				return;
			}
			this._busy = true;
			this._setStatus(await document.l10n.formatValue('ai-studio-stage-open'));
			try {
				await Ahafrog.AI.Studio.Session.resume({
					item,
					window: this.ownerGlobal,
					attachWorkspace: this
				});
				this._setStatus('');
			}
			catch (e) {
				Zotero.logError(e);
				this._setStatus(String(e.message || e), true);
				this._showCanvasEmpty(true);
			}
			finally {
				this._busy = false;
			}
		}
	}

	customElements.define('studio-workspace', StudioWorkspace);
}
