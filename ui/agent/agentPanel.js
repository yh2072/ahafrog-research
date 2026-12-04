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
 * The agent panel beside Draw, Documents and Slides: one conversation with a
 * local agent working in the project folder (Ahafrog.Studio.Agent).
 *
 * Laid out like the design workspace's chat -- what the project holds at the
 * top, the conversation in the middle, the prompt at the bottom -- so the
 * three surfaces and Academic Design read as one tool. The user writes the
 * prompt; the panel adds where things are. What the agent writes comes back
 * as result cards whose actions the host surface decides (insert a figure,
 * open a document).
 *
 * @namespace
 */
Ahafrog.AF = Ahafrog.AF || {};

Ahafrog.AF.AgentPanel = new function () {
	let t = (id, args) => Ahafrog.AF.Proposals.t(id, args);
	let make = (...args) => Ahafrog.AF.Proposals.make(...args);

	/**
	 * @param {Element} parent - the box the panel sits in, beside the editor
	 * @param {Object} options
	 * @param {'draw'|'doc'|'slides'} options.kind
	 * @param {String} options.title
	 * @param {String} [options.file] - the file open in the editor
	 * @param {Zotero.Collection} [options.collection] - its project
	 * @param {String} [options.placeholder]
	 * @param {Object[]} [options.suggestions] - [{ label, prompt }]
	 * @param {String[]} [options.exts] - result file types worth showing
	 * @param {Function} options.resultActions - (path) => [{ label, primary?, run }]
	 * @param {Function} [options.onToggle] - (open)
	 */
	this.Panel = function (parent, options) {
		let doc = parent.ownerDocument;
		this.doc = doc;
		this.options = options;
		this.context = null;
		this.conversationId = null;
		this.runId = null;
		this._acquired = false;

		this.root = make(doc, 'aside', 'af-agent');
		this.root.hidden = true;
		this.root.setAttribute('aria-label', options.title);

		let header = make(doc, 'header', 'af-agent-header');
		let titles = make(doc, 'div', 'af-agent-titles');
		titles.append(make(doc, 'h2', 'af-agent-title', options.title));
		this.contextLine = make(doc, 'div', 'af-agent-context');
		titles.append(this.contextLine);
		let close = make(doc, 'button', 'af-agent-close', '×');
		close.title = t('proposal-close');
		close.addEventListener('click', () => this.toggle(false));
		header.append(titles, close);

		this.log = make(doc, 'div', 'af-agent-log');
		this.log.setAttribute('role', 'log');
		this.log.setAttribute('aria-live', 'polite');

		let composer = make(doc, 'div', 'af-agent-composer');
		this.input = make(doc, 'textarea', 'af-agent-input');
		this.input.rows = 3;
		this.input.placeholder = options.placeholder || t('agent-placeholder');
		this.input.addEventListener('keydown', (e) => {
			if (e.key == 'Enter' && (e.metaKey || e.ctrlKey)) {
				e.preventDefault();
				this.send();
			}
		});
		this.input.addEventListener('input', () => this._updateSend());
		let footer = make(doc, 'div', 'af-agent-footer');
		this.agentSelect = make(doc, 'select', 'af-agent-select');
		this.agentSelect.title = t('agent-picker');
		this.agentSelect.addEventListener('change', () => {
			Ahafrog.Studio.Agent.setPreferredAgent(this.agentSelect.value);
		});
		this.sendButton = make(doc, 'button', 'af-agent-send');
		this.sendLabel = make(doc, 'span', 'af-agent-send-label', t('agent-send'));
		this.sendButton.append(make(doc, 'span', 'af-agent-send-icon'), this.sendLabel);
		this.sendButton.addEventListener('click', () => (this.runId ? this.stop() : this.send()));
		footer.append(this.agentSelect, make(doc, 'span', 'af-agent-spacer'), this.sendButton);
		composer.append(this.input, footer);

		this.root.append(header, this.log, composer);
		parent.append(this.root);
		this._renderEmpty();
		this._updateSend();
	};

	let Panel = this.Panel;

	Panel.prototype.isOpen = function () {
		return !this.root.hidden;
	};

	Panel.prototype.toggle = function (show) {
		let open = show === undefined ? this.root.hidden : !!show;
		this.root.hidden = !open;
		this.options.onToggle?.(open);
		if (open) {
			this._ensureReady().catch(e => this._fail(e));
			this.input.focus();
		}
	};

	Panel.prototype.destroy = function () {
		if (this.runId) {
			Ahafrog.Studio.Agent.cancel(this.runId);
		}
		if (this._acquired) {
			Ahafrog.Studio.Agent.release();
			this._acquired = false;
		}
		this.root.remove();
	};

	/**
	 * Start the daemon, list the agents and prepare the folder -- once, when
	 * the panel is first opened, so the first prompt does not wait on it.
	 */
	Panel.prototype._ensureReady = function () {
		if (!this._ready) {
			this._ready = (async () => {
				this._setContext(t('agent-preparing'));
				await Ahafrog.Studio.Agent.acquire();
				this._acquired = true;
				let agents = await Ahafrog.Studio.Agent.agents();
				let preferred = await Ahafrog.Studio.Agent.preferredAgent(agents);
				this.agentSelect.replaceChildren();
				for (let agent of agents) {
					let option = make(this.doc, 'option', '', agent.available
						? agent.name
						: t('agent-unavailable', { name: agent.name }));
					option.value = agent.id;
					option.disabled = !agent.available;
					this.agentSelect.append(option);
				}
				if (preferred) {
					this.agentSelect.value = preferred;
				}
				else {
					throw Object.assign(new Error('no agent'), { userMessage: t('agent-none') });
				}
				let dir = await Ahafrog.Studio.Agent.folderFor({
					file: this.options.file,
					collection: this.options.collection,
					kind: this.options.kind == 'draw' ? 'draw' : 'office',
				});
				// Only the folder for now. Preparing the project -- grounding,
				// and the figure detector over its PDFs -- waits for the first
				// Send: opening a panel beside an editor that is still loading
				// is not the moment for minutes of work
				this.context = { dir, staged: null, projectID: null };
				this._renderContext();
				return this.context;
			})();
			// A failed start can be retried by opening the panel again
			this._ready.catch(() => {
				this._ready = null;
			});
		}
		return this._ready;
	};

	/**
	 * The project ready for a run: the daemon project, grounding and staged
	 * figures. Once per panel; the first Send waits for it.
	 */
	Panel.prototype._ensurePrepared = function () {
		if (!this._prepared) {
			this._prepared = (async () => {
				let { dir } = await this._ensureReady();
				this.context = await Ahafrog.Studio.Agent.prepare({
					dir,
					collection: this.options.collection,
				});
				this._renderContext();
				return this.context;
			})();
			this._prepared.catch(() => {
				this._prepared = null;
			});
		}
		return this._prepared;
	};

	Panel.prototype._setContext = function (text) {
		this.contextLine.replaceChildren(make(this.doc, 'span', 'af-agent-context-text', text));
	};

	Panel.prototype._renderContext = function () {
		let doc = this.doc;
		let { dir, staged } = this.context;
		this.contextLine.replaceChildren();
		let folder = make(doc, 'button', 'af-agent-chip', PathUtils.filename(dir));
		folder.title = dir;
		folder.addEventListener('click', () => Zotero.File.reveal(dir));
		this.contextLine.append(folder);
		if (staged?.papers?.length) {
			this.contextLine.append(make(doc, 'span', 'af-agent-chip af-agent-chip-quiet',
				t('agent-context-papers', { count: staged.papers.length })));
		}
		if (staged?.figures?.length) {
			this.contextLine.append(make(doc, 'span', 'af-agent-chip af-agent-chip-quiet',
				t('agent-context-figures', { count: staged.figures.length })));
		}
	};

	Panel.prototype._renderEmpty = function () {
		let doc = this.doc;
		let empty = make(doc, 'div', 'af-agent-empty');
		let frog = Ahafrog.AF.Mascot?.create(doc, 'idle');
		if (frog) {
			empty.append(frog);
		}
		empty.append(make(doc, 'p', 'af-agent-empty-text', t('agent-empty')));
		let suggestions = this.options.suggestions || [];
		if (suggestions.length) {
			let list = make(doc, 'div', 'af-agent-suggestions');
			list.setAttribute('role', 'list');
			list.prepend(make(doc, 'div', 'af-agent-suggestions-title', t('agent-suggestions-title')));
			for (let s of suggestions) {
				// A starter card, as in Academic Design: what it makes, and the
				// first line of what it will ask
				let b = make(doc, 'button', 'af-agent-suggestion');
				b.append(make(doc, 'span', 'af-agent-suggestion-title', s.label),
					make(doc, 'span', 'af-agent-suggestion-prompt', s.prompt));
				b.addEventListener('click', () => {
					this.input.value = s.prompt;
					this._updateSend();
					this.input.focus();
				});
				list.append(b);
			}
			empty.append(list);
		}
		this.log.replaceChildren(empty);
	};

	/**
	 * Put a request in the prompt box without sending it: the user reads it,
	 * changes it if they want, and sends.
	 */
	Panel.prototype.prefill = function (text, { writeIntoFile = false } = {}) {
		// The open file was made for this request: the result goes into it
		this._writeIntoFile = writeIntoFile;
		this.input.value = text || '';
		this._updateSend();
		this.input.focus();
	};

	Panel.prototype._updateSend = function () {
		let running = !!this.runId;
		this.sendLabel.textContent = running ? t('agent-stop') : t('agent-send');
		this.sendButton.classList.toggle('stop', running);
		this.sendButton.disabled = !running && !this.input.value.trim();
		this.input.disabled = running;
	};

	Panel.prototype._scroll = function () {
		this.log.scrollTop = this.log.scrollHeight;
	};

	Panel.prototype.send = async function () {
		let prompt = this.input.value.trim();
		if (!prompt || this.runId) {
			return;
		}
		let doc = this.doc;
		this.log.querySelector('.af-agent-empty')?.remove();
		this.log.append(make(doc, 'div', 'af-agent-msg af-agent-user', prompt));
		this.input.value = '';

		let turn = make(doc, 'div', 'af-agent-msg af-agent-assistant');
		let steps = make(doc, 'ol', 'af-agent-steps');
		let text = make(doc, 'div', 'af-agent-text');
		let status = make(doc, 'div', 'af-agent-status', t('agent-starting'));
		turn.append(status, steps, text);
		this.log.append(turn);
		this._scroll();

		this.runId = 'pending';
		this._updateSend();
		try {
			status.textContent = t('agent-preparing');
			let context = await this._ensurePrepared();
			let zh = /^zh/i.test(Ahafrog.AF?.I18n?.surfaceLocale?.() || Zotero.locale || '');
			// A document just created for this request is empty: the result
			// belongs in it, not in a second file beside it
			let fileEmpty = !!this._writeIntoFile;
			if (this.options.file && !fileEmpty) {
				try {
					fileEmpty = (await IOUtils.stat(this.options.file)).size == 0;
				}
				catch (e) {}
			}
			let message = this.conversationId
				? prompt
				: Ahafrog.Studio.Agent.brief(this.options.kind,
					Object.assign({ file: this.options.file, fileEmpty, zh }, context))
					+ '\n\n---\n\n' + prompt;
			let before = await Ahafrog.Studio.Agent.snapshot(context.dir);
			let { runId, conversationId } = await Ahafrog.Studio.Agent.start({
				projectID: context.projectID,
				message,
				agentId: this.agentSelect.value || null,
				skillId: Ahafrog.Studio.Agent.skillFor(this.options.kind),
				conversationId: this.conversationId,
			});
			this.runId = runId;
			this.conversationId = conversationId;
			this._updateSend();
			status.textContent = t('agent-working');

			let result = await Ahafrog.Studio.Agent.follow(runId, (event) => {
				if (event.kind == 'text') {
					text.textContent += event.text;
				}
				else if (event.kind == 'tool') {
					let step = make(doc, 'li', 'af-agent-step');
					let what = event.path ? PathUtils.filename(event.path) : event.detail;
					step.append(make(doc, 'span', 'af-agent-step-tool', event.name));
					if (what) {
						step.append(make(doc, 'span', 'af-agent-step-what', what));
					}
					step.title = event.path || event.detail || event.name;
					steps.append(step);
				}
				else if (event.kind == 'error' && event.message) {
					text.append(make(doc, 'div', 'af-agent-error', event.message));
				}
				this._scroll();
			});

			let ok = result.status == 'succeeded';
			status.textContent = ok ? t('agent-done') : t('agent-ended', { status: result.status });
			status.classList.toggle('failed', !ok);
			let files = await Ahafrog.Studio.Agent.results(result.files, before, context.dir, this.options.exts);
			for (let path of files) {
				turn.append(this._resultCard(path));
			}
			if (ok && !files.length && !text.textContent.trim()) {
				text.textContent = t('agent-no-output');
			}
		}
		catch (e) {
			Zotero.logError(e);
			status.textContent = e.userMessage || t('agent-failed');
			status.classList.add('failed');
		}
		finally {
			this.runId = null;
			this._updateSend();
			this._scroll();
		}
	};

	Panel.prototype.stop = async function () {
		if (this.runId && this.runId != 'pending') {
			await Ahafrog.Studio.Agent.cancel(this.runId);
		}
	};

	Panel.prototype._resultCard = function (path) {
		let doc = this.doc;
		let card = make(doc, 'div', 'af-agent-result');
		let name = make(doc, 'button', 'af-agent-result-name', PathUtils.filename(path));
		name.title = path;
		name.addEventListener('click', () => Zotero.File.reveal(path));
		let actions = make(doc, 'div', 'af-agent-result-actions');
		for (let action of this.options.resultActions(path) || []) {
			let b = make(doc, 'button', 'af-agent-action' + (action.primary ? ' primary' : ''), action.label);
			b.addEventListener('click', async () => {
				b.disabled = true;
				try {
					await action.run();
				}
				catch (e) {
					this._fail(e);
				}
				finally {
					b.disabled = false;
				}
			});
			actions.append(b);
		}
		card.append(name, actions);
		return card;
	};

	Panel.prototype._fail = function (e) {
		Zotero.logError(e);
		this._setContext(e.userMessage || t('agent-failed'));
	};
};
