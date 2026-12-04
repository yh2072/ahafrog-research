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
 * What the AI proposes, waiting for the user: one list beside a slide deck,
 * a drawing or a canvas, with keep/drop for each proposal -- the same look
 * and the same rules as a document's review panel (xpcom/office/review.js).
 *
 *   - nothing a proposal describes exists in the file until it is accepted;
 *   - accepting runs the surface's own apply step, which may refuse (the
 *     thing it changes is gone or different now): the card is then marked
 *     as conflicting and stays pending;
 *   - rejecting forgets it;
 *   - what was decided stays in a history under the list.
 *
 * A surface keeps its proposals across closing the file by handing
 * serialize() to its own store and passing the result back as `items`.
 *
 * @namespace
 */
Ahafrog.AF = Ahafrog.AF || {};

Ahafrog.AF.Proposals = new function () {
	const HTML = 'http://www.w3.org/1999/xhtml';

	function t(id, args) {
		return Zotero.ftl?.formatValueSync(id, args) || id;
	}
	this.t = t;

	function make(doc, tag, className, text) {
		let node = doc.createElementNS(HTML, tag);
		if (className) {
			node.className = className;
		}
		if (text !== undefined && text !== null) {
			node.textContent = text;
		}
		return node;
	}
	this.make = make;

	let nextLocal = 0;
	function newID() {
		return 'p' + Date.now().toString(36) + (nextLocal++).toString(36)
			+ Math.random().toString(36).slice(2, 5);
	}
	this.newID = newID;

	/**
	 * @param {Element} parent - where the panel goes (beside the surface)
	 * @param {Object} options
	 * @param {String} options.title
	 * @param {Function} options.apply - async (proposal) => Boolean; false
	 *     when it could not be applied as it stands
	 * @param {Function} [options.preview] - (doc, proposal) => Node, the
	 *     card's body; text otherwise
	 * @param {Function} [options.undo] - async (proposal) => Boolean: take an
	 *     accepted proposal back out of the surface. Only the most recent
	 *     accepted one is offered; false when the surface refuses (edited since)
	 * @param {Function} [options.onChange] - (panel) after every change
	 * @param {Function} [options.onSelect] - (proposal) when a card is clicked
	 * @param {Object[]} [options.items] - proposals restored from a store
	 * @param {String} [options.className] - extra class on the root
	 */
	this.Panel = function (parent, options) {
		let doc = parent.ownerDocument;
		this.doc = doc;
		this.options = options;
		this.items = Array.isArray(options.items) ? options.items : [];
		this.root = make(doc, 'div', 'office-review af-proposals' + (options.className ? ' ' + options.className : ''));
		this.root.hidden = true;
		this.root.setAttribute('role', 'complementary');

		let header = make(doc, 'div', 'office-review-header');
		this.titleNode = make(doc, 'span', 'office-review-title', options.title || t('proposal-panel-title'));
		this.count = make(doc, 'span', 'office-review-count');
		let close = make(doc, 'button', 'office-review-close', '×');
		close.title = t('proposal-close');
		close.addEventListener('click', () => this.toggle(false));
		header.append(this.titleNode, this.count, close);

		// The surface's own AI actions go here (ribbon-like, wrapping)
		this.tools = make(doc, 'div', 'af-proposals-tools');

		let actions = make(doc, 'div', 'office-review-actions af-proposals-actions');
		this.acceptAllButton = make(doc, 'button', 'af-btn office-review-accept-all', t('proposal-accept-all'));
		this.rejectAllButton = make(doc, 'button', 'af-btn af-btn-bare office-review-reject-all', t('proposal-reject-all'));
		this.acceptAllButton.addEventListener('click', () => this._guard(() => this.acceptAll()));
		this.rejectAllButton.addEventListener('click', () => this._guard(() => this.rejectAll()));
		actions.append(this.acceptAllButton, this.rejectAllButton);

		this.work = make(doc, 'div', 'office-review-work');
		this.list = make(doc, 'div', 'office-review-list');
		this.history = make(doc, 'details', 'office-review-history');
		this.root.append(header, this.tools, this.work, actions, this.list, this.history);
		parent.append(this.root);
		this.render();
	};

	let Panel = this.Panel;

	Panel.prototype.toggle = function (show) {
		this.root.hidden = show === undefined ? !this.root.hidden : !show;
		this.options.onToggle?.(!this.root.hidden);
	};

	Panel.prototype.isOpen = function () {
		return !this.root.hidden;
	};

	Panel.prototype.pending = function () {
		return this.items.filter(p => p.status == 'pending');
	};

	Panel.prototype.resolved = function () {
		return this.items.filter(p => p.status != 'pending');
	};

	Panel.prototype.get = function (id) {
		return this.items.find(p => p.id == id) || null;
	};

	/**
	 * The list as stored: decided ones trimmed to the last 60.
	 */
	Panel.prototype.serialize = function () {
		let pending = this.pending();
		let resolved = this.resolved().slice(-60).map((p) => {
			// A decided proposal keeps what it was, not the bulk of it
			let { id, kind, title, text, group, status, resolvedAt, createdAt } = p;
			return { id, kind, title, text: String(text || '').slice(0, 200), group, status, resolvedAt, createdAt };
		});
		return [...resolved, ...pending];
	};

	Panel.prototype._guard = async function (fn) {
		try {
			return await fn();
		}
		catch (e) {
			Zotero.logError(e);
			Ahafrog.AF.Mascot?.toast(this.doc.defaultView, { mood: 'sad', message: String(e.userMessage || e.message || e) });
			return null;
		}
	};

	/**
	 * Add proposals (one AI pass). Opens the panel.
	 *
	 * @param {Object[]} proposals - { kind, title?, text?, group?, data? }
	 * @return {Object[]} the stored proposals
	 */
	Panel.prototype.propose = async function (proposals) {
		let out = [];
		for (let p of proposals) {
			let stored = Object.assign({
				id: newID(),
				author: 'ai',
				status: 'pending',
				createdAt: new Date().toISOString(),
			}, p);
			this.items.push(stored);
			out.push(stored);
		}
		this.showWork(null);
		this.toggle(true);
		await this._changed();
		return out;
	};

	Panel.prototype._changed = async function () {
		this.render();
		try {
			await this.options.onChange?.(this);
		}
		catch (e) {
			Zotero.logError(e);
		}
	};

	Panel.prototype._resolve = function (p, status) {
		p.status = status;
		p.resolvedAt = new Date().toISOString();
		delete p.conflict;
	};

	Panel.prototype._celebrateIfDone = function () {
		if (this.pending().length) {
			return;
		}
		Ahafrog.AF.Mascot?.toast(this.doc.defaultView, { mood: 'happy', message: t('proposal-all-done') });
	};

	/**
	 * Keep a proposal: the surface applies it.
	 *
	 * @return {Promise<Boolean>} false when it could not be applied
	 */
	Panel.prototype.accept = async function (id, { quiet = false } = {}) {
		let p = this.get(id);
		if (!p || p.status != 'pending') {
			return false;
		}
		let ok = await this.options.apply(p);
		if (ok === false) {
			p.conflict = true;
			if (!quiet) {
				await this._changed();
			}
			return false;
		}
		this._resolve(p, 'accepted');
		if (!quiet) {
			await this._changed();
			this._celebrateIfDone();
		}
		return true;
	};

	/**
	 * The accepted proposal an undo would take back: the most recent one.
	 */
	Panel.prototype.lastAccepted = function () {
		let accepted = this.items.filter(p => p.status == 'accepted');
		accepted.sort((a, b) => String(a.resolvedAt).localeCompare(String(b.resolvedAt)));
		return accepted[accepted.length - 1] || null;
	};

	/**
	 * Take back the most recent accepted proposal. It goes back to pending --
	 * still there to accept again, not lost.
	 *
	 * @param {String} [id] - must be the most recent accepted one, if given
	 * @return {Promise<Boolean>} false when there is nothing to undo, or the
	 *     surface refused (it was edited since)
	 */
	Panel.prototype.undo = async function (id) {
		let p = this.lastAccepted();
		if (!p || !this.options.undo || (id && p.id != id)) {
			return false;
		}
		let ok = await this.options.undo(p);
		if (!ok) {
			Ahafrog.AF.Mascot?.toast(this.doc.defaultView, { mood: 'sad', message: t('proposal-undo-refused') });
			return false;
		}
		p.status = 'pending';
		delete p.resolvedAt;
		delete p.conflict;
		await this._changed();
		return true;
	};

	/**
	 * Drop a proposal. Nothing was applied, so nothing is undone.
	 */
	Panel.prototype.reject = async function (id, { quiet = false } = {}) {
		let p = this.get(id);
		if (!p || p.status != 'pending') {
			return false;
		}
		this._resolve(p, 'rejected');
		if (!quiet) {
			await this._changed();
			this._celebrateIfDone();
		}
		return true;
	};

	Panel.prototype.acceptAll = function (ids) {
		return this._all('accept', ids);
	};

	Panel.prototype.rejectAll = function (ids) {
		return this._all('reject', ids);
	};

	Panel.prototype._all = async function (method, ids) {
		let targets = ids ? ids.map(id => this.get(id)).filter(Boolean) : this.pending();
		let done = 0;
		// In the order they were proposed: slides land in outline order
		for (let p of targets) {
			if (await this[method](p.id, { quiet: true })) {
				done++;
			}
		}
		await this._changed();
		if (done) {
			this._celebrateIfDone();
		}
		return done;
	};

	Panel.prototype.render = function () {
		let doc = this.doc;
		let pending = this.pending();
		this.count.textContent = pending.length ? String(pending.length) : '';
		this.acceptAllButton.disabled = this.rejectAllButton.disabled = !pending.length;
		this.acceptAllButton.parentNode.hidden = pending.length < 2;
		this.list.replaceChildren();
		if (!pending.length) {
			let empty = make(doc, 'div', 'office-review-empty');
			let frog = Ahafrog.AF.Mascot?.create(doc, 'idle');
			if (frog) {
				empty.append(frog);
			}
			empty.append(make(doc, 'div', '', this.options.empty || t('proposal-empty')));
			this.list.append(empty);
		}
		let groups = new Map();
		for (let p of pending) {
			let key = p.group || '';
			if (!groups.has(key)) {
				groups.set(key, []);
			}
			groups.get(key).push(p);
		}
		for (let [key, items] of groups) {
			let group = make(doc, 'section', 'office-review-group');
			if (key) {
				let head = make(doc, 'div', 'office-review-group-head');
				head.append(make(doc, 'span', 'office-review-group-label', key));
				if (items.length > 1) {
					let keep = make(doc, 'button', 'af-btn af-btn-bare office-review-group-accept', t('proposal-accept'));
					keep.addEventListener('click', () => this._guard(() => this.acceptAll(items.map(p => p.id))));
					let drop = make(doc, 'button', 'af-btn af-btn-bare office-review-group-reject', t('proposal-reject'));
					drop.addEventListener('click', () => this._guard(() => this.rejectAll(items.map(p => p.id))));
					head.append(keep, drop);
				}
				group.append(head);
			}
			for (let p of items) {
				group.append(this._card(p));
			}
			this.list.append(group);
		}
		this._renderHistory();
	};

	Panel.prototype._card = function (p) {
		let doc = this.doc;
		let card = make(doc, 'div', 'office-review-item af-proposal');
		card.dataset.id = p.id;
		card.dataset.author = 'ai';
		card.dataset.kind = p.kind;
		if (p.conflict) {
			card.classList.add('office-review-conflict');
		}
		let meta = make(doc, 'div', 'office-review-meta');
		meta.append(make(doc, 'span', 'office-review-author', t('review-author-ai')));
		if (p.label) {
			meta.append(make(doc, 'span', 'office-review-kind', p.label));
		}
		if (p.title) {
			meta.append(make(doc, 'span', 'office-review-reason af-proposal-title', p.title));
		}
		card.append(meta);
		let body = null;
		try {
			body = this.options.preview?.(doc, p);
		}
		catch (e) {
			Zotero.logError(e);
		}
		if (!body && p.text) {
			body = make(doc, 'div', 'office-review-diff af-proposal-text', p.text);
		}
		if (body) {
			card.append(body);
		}
		if (p.conflict) {
			card.append(make(doc, 'div', 'office-review-conflict-note', p.conflictText || t('proposal-conflict')));
		}
		let buttons = make(doc, 'div', 'office-review-buttons');
		let keep = make(doc, 'button', 'af-btn office-review-accept', t('proposal-accept'));
		keep.addEventListener('click', (e) => {
			e.stopPropagation();
			this._guard(() => this.accept(p.id));
		});
		let drop = make(doc, 'button', 'af-btn af-btn-bare office-review-reject', t('proposal-reject'));
		drop.addEventListener('click', (e) => {
			e.stopPropagation();
			this._guard(() => this.reject(p.id));
		});
		buttons.append(keep, drop);
		card.append(buttons);
		card.addEventListener('click', () => {
			this.root.querySelectorAll('.office-review-item.active').forEach(n => n.classList.remove('active'));
			card.classList.add('active');
			this.options.onSelect?.(p);
		});
		return card;
	};

	Panel.prototype._renderHistory = function () {
		let doc = this.doc;
		let resolved = this.resolved();
		this.history.replaceChildren();
		this.history.hidden = !resolved.length;
		if (!resolved.length) {
			return;
		}
		this.history.append(make(doc, 'summary', '', t('proposal-history', { count: resolved.length })));
		let undoable = this.options.undo ? this.lastAccepted() : null;
		for (let p of resolved.slice(-30).reverse()) {
			let row = make(doc, 'div', 'office-review-history-row');
			row.dataset.status = p.status;
			row.append(
				make(doc, 'span', 'office-review-history-status', t('proposal-status-' + p.status)),
				make(doc, 'span', 'office-review-kind', p.label || ''),
				make(doc, 'span', 'office-review-history-text', String(p.title || p.text || '').slice(0, 60)),
			);
			if (p === undoable) {
				let undo = make(doc, 'button', 'af-btn af-btn-bare office-review-undo', t('proposal-undo'));
				undo.addEventListener('click', (e) => {
					e.stopPropagation();
					this._guard(() => this.undo(p.id));
				});
				row.append(undo);
			}
			this.history.append(row);
		}
	};

	/**
	 * Put something in the work area (a prompt box, a busy frog), replacing
	 * what was there. null clears it.
	 */
	Panel.prototype.showWork = function (node) {
		this.work.replaceChildren();
		if (node) {
			this.work.append(node);
			this.toggle(true);
		}
	};

	Panel.prototype.busy = function (message) {
		let doc = this.doc;
		let box = make(doc, 'div', 'office-review-busy');
		box.setAttribute('role', 'status');
		let frog = Ahafrog.AF.Mascot?.create(doc, 'aha');
		if (frog) {
			box.append(frog);
		}
		box.append(make(doc, 'div', 'office-review-busy-text', message || t('proposal-thinking')));
		this.showWork(box);
		return box;
	};

	/**
	 * A small prompt box in the work area.
	 *
	 * @param {Object} options - { title, placeholder, go, value, chips: [{ label, value }] }
	 * @return {Promise<String|null>} what the user wrote, or null on cancel
	 */
	Panel.prototype.ask = function ({ title, placeholder, go, value = '', chips = [] }) {
		let doc = this.doc;
		return new Promise((resolve) => {
			let box = make(doc, 'div', 'office-ai-create af-proposals-ask');
			box.append(make(doc, 'div', 'office-ai-choices-title', title));
			let input = make(doc, 'textarea', 'office-ai-create-input');
			input.rows = 3;
			input.placeholder = placeholder || '';
			input.value = value;
			box.append(input);
			if (chips.length) {
				let row = make(doc, 'div', 'office-ai-chips');
				for (let chip of chips) {
					let b = make(doc, 'button', 'office-ai-chip', chip.label);
					b.addEventListener('click', () => {
						input.value = chip.value ?? chip.label;
						input.focus();
					});
					row.append(b);
				}
				box.append(row);
			}
			let buttons = make(doc, 'div', 'office-review-buttons');
			let ok = make(doc, 'button', 'af-btn af-proposals-go', go || t('proposal-go'));
			let cancel = make(doc, 'button', 'af-btn af-btn-bare', t('proposal-cancel'));
			let finish = (v) => {
				this.showWork(null);
				resolve(v);
			};
			ok.addEventListener('click', () => {
				let text = input.value.trim();
				if (text) {
					finish(text);
				}
			});
			cancel.addEventListener('click', () => finish(null));
			input.addEventListener('keydown', (e) => {
				if (e.key == 'Enter' && (e.metaKey || e.ctrlKey)) {
					ok.click();
				}
			});
			buttons.append(ok, cancel);
			box.append(buttons);
			this.showWork(box);
			input.focus();
		});
	};

	/**
	 * A row of action buttons at the top of the panel.
	 *
	 * @param {Object[]} actions - [{ id, label, primary?, run }]
	 */
	Panel.prototype.setTools = function (actions) {
		let doc = this.doc;
		this.tools.replaceChildren();
		for (let action of actions) {
			let b = make(doc, 'button', 'office-ribbon-btn af-proposals-tool' + (action.primary ? ' primary' : ''));
			b.dataset.action = action.id;
			b.append(make(doc, 'span', 'office-ribbon-label', action.label));
			b.addEventListener('click', () => action.run());
			this.tools.append(b);
		}
	};

	this.destroy = function (panel) {
		panel?.root?.remove();
	};

	/**
	 * Before and after with only the changed middle struck out and inserted,
	 * as the document review panel shows it.
	 */
	this.diff = function (doc, before, after) {
		before = String(before || '');
		after = String(after || '');
		let box = make(doc, 'div', 'office-review-diff');
		let p = 0;
		while (p < before.length && p < after.length && before[p] == after[p]) {
			p++;
		}
		let s = 0;
		while (s < before.length - p && s < after.length - p
				&& before[before.length - 1 - s] == after[after.length - 1 - s]) {
			s++;
		}
		let lead = before.slice(0, p);
		let tail = before.slice(before.length - s);
		if (lead) {
			box.append(doc.createTextNode(lead.length > 40 ? '…' + lead.slice(-40) : lead));
		}
		let removed = before.slice(p, before.length - s);
		let added = after.slice(p, after.length - s);
		if (removed) {
			box.append(make(doc, 'del', '', removed));
		}
		if (added) {
			box.append(make(doc, 'ins', '', added));
		}
		if (tail) {
			box.append(doc.createTextNode(tail.length > 40 ? tail.slice(0, 40) + '…' : tail));
		}
		return box;
	};
};

/**
 * The SVG the model writes is drawn into the user's file, so it is cut down
 * to drawing: shapes, text, gradients, markers and in-document references.
 * No scripts, no event handlers, no foreignObject, no links or images that
 * load anything from outside, no CSS that does.
 *
 * @namespace
 */
Ahafrog.AF.SVG = new function () {
	const SVG_NS = 'http://www.w3.org/2000/svg';
	const XLINK_NS = 'http://www.w3.org/1999/xlink';
	const ELEMENTS = new Set([
		'svg', 'g', 'defs', 'title', 'desc', 'symbol', 'use',
		'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon',
		'text', 'tspan', 'textPath',
		'linearGradient', 'radialGradient', 'stop', 'pattern', 'clipPath', 'mask', 'marker',
		'filter', 'feGaussianBlur', 'feOffset', 'feBlend', 'feColorMatrix', 'feFlood',
		'feComposite', 'feMerge', 'feMergeNode', 'feDropShadow', 'image',
	]);
	const ATTRIBUTES = new Set([
		'id', 'class', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry',
		'width', 'height', 'd', 'points', 'transform', 'viewBox', 'preserveAspectRatio',
		'fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width', 'stroke-opacity',
		'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-miterlimit',
		'opacity', 'font-family', 'font-size', 'font-weight', 'font-style', 'text-anchor',
		'dominant-baseline', 'alignment-baseline', 'letter-spacing', 'dx', 'dy', 'rotate',
		'offset', 'stop-color', 'stop-opacity', 'gradientUnits', 'gradientTransform',
		'spreadMethod', 'fx', 'fy', 'patternUnits', 'patternTransform', 'clipPathUnits',
		'maskUnits', 'markerWidth', 'markerHeight', 'refX', 'refY', 'orient', 'markerUnits',
		'marker-start', 'marker-mid', 'marker-end', 'clip-path', 'mask', 'filter',
		'stdDeviation', 'in', 'in2', 'result', 'mode', 'values', 'type', 'operator',
		'flood-color', 'flood-opacity', 'k1', 'k2', 'k3', 'k4', 'style', 'href', 'xmlns',
		'visibility', 'display', 'pathLength', 'startOffset', 'textLength', 'lengthAdjust',
		'vector-effect', 'paint-order',
	]);

	const NEUTRAL_FILL = '#c3ccd9';

	function safeURLValue(value) {
		// url(#id) only: a url() naming anything else loads it
		return !/url\s*\(\s*(?!['"]?#)/i.test(value)
			&& !/expression\s*\(|javascript:|@import/i.test(value);
	}

	function safeHref(tag, value) {
		value = String(value || '').trim();
		if (value.startsWith('#')) {
			return true;
		}
		// Raster images inline only, never SVG (it could carry its own script)
		return tag == 'image' && /^data:image\/(png|jpe?g|gif|webp);base64,[a-z0-9+/=\s]+$/i.test(value);
	}

	function clean(node) {
		for (let child of [...node.children]) {
			let tag = child.localName;
			if (child.namespaceURI != SVG_NS || !ELEMENTS.has(tag)) {
				child.remove();
				continue;
			}
			// A fill taken away for safety leaves SVG's default, black; the
			// preview then disagreed with the editor's grey. Fall back to the
			// palette's quiet neutral instead.
			let lostFill = false;
			for (let attr of [...child.attributes]) {
				let name = attr.localName;
				let value = attr.value;
				let keep = ATTRIBUTES.has(name) && !/^on/i.test(name);
				if (keep && name == 'href') {
					keep = (attr.namespaceURI === null || attr.namespaceURI == XLINK_NS) && safeHref(tag, value);
				}
				if (keep && /url\s*\(|javascript:|expression/i.test(value)) {
					keep = safeURLValue(value);
				}
				if (!keep) {
					if (name == 'fill' || (name == 'style' && /fill\s*:/i.test(value))) {
						lostFill = true;
					}
					child.removeAttributeNode(attr);
				}
			}
			if (lostFill && !child.hasAttribute('fill')) {
				child.setAttribute('fill', NEUTRAL_FILL);
			}
			if ((tag == 'use' || tag == 'image') && !child.hasAttribute('href') && !child.hasAttributeNS(XLINK_NS, 'href')) {
				child.remove();
				continue;
			}
			clean(child);
		}
	}

	/**
	 * @param {String} text - what the model wrote (fences and prose around
	 *     the SVG are dropped)
	 * @return {String|null} a standalone, safe SVG, or null if there was none
	 */
	this.sanitize = function (text) {
		let source = String(text || '');
		let start = source.search(/<svg[\s>]/i);
		let end = source.lastIndexOf('</svg>');
		if (start < 0 || end < start) {
			return null;
		}
		source = source.slice(start, end + 6);
		// Entities and doctypes can pull in outside content
		source = source.replace(/<!DOCTYPE[^>[]*(\[[^\]]*\])?>/gi, '').replace(/<!ENTITY[^>]*>/gi, '');
		let doc = new DOMParser().parseFromString(source, 'image/svg+xml');
		let root = doc.documentElement;
		if (!root || root.localName != 'svg' || root.namespaceURI != SVG_NS
				|| doc.getElementsByTagName('parsererror').length) {
			// Models often forget the namespace; try once with it
			if (!/xmlns=/.test(source)) {
				return this.sanitize(source.replace(/<svg/i, `<svg xmlns="${SVG_NS}"`));
			}
			return null;
		}
		for (let attr of [...root.attributes]) {
			let name = attr.localName;
			if (/^on/i.test(name) || !(ATTRIBUTES.has(name) || attr.prefix == 'xmlns')
					|| /javascript:|url\s*\((?!['"]?#)/i.test(attr.value)) {
				root.removeAttributeNode(attr);
			}
		}
		clean(root);
		// <style> was not kept, and style="" passed the url() test above
		if (!root.getAttribute('viewBox')) {
			let w = parseFloat(root.getAttribute('width')) || 800;
			let h = parseFloat(root.getAttribute('height')) || 500;
			root.setAttribute('viewBox', `0 0 ${w} ${h}`);
		}
		if (!root.children.length) {
			return null;
		}
		return new XMLSerializer().serializeToString(root);
	};
};
