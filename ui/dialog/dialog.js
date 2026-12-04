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
 * Asking the user something, in the app's own look.
 *
 * The system prompt (Services.prompt) draws a platform alert: a blue "?"
 * icon, a scrolling message box, and button labels in the OS language. It
 * looked like a different program, and a milestone took two of them in a
 * row. This is an HTML <dialog> in the window's top layer instead, styled by
 * the design tokens (platform/scss/elements/_afDialog.scss), with as many
 * fields as the question needs.
 *
 * @namespace
 */
Ahafrog.AF = Ahafrog.AF || {};

Ahafrog.AF.Dialog = new function () {
	const HTML = 'http://www.w3.org/1999/xhtml';

	/**
	 * @param {Window} win
	 * @param {Object} options
	 * @param {String} options.title
	 * @param {String} [options.message]
	 * @param {Node} [options.content] - shown under the message, as given
	 * @param {Object[]} [options.fields] - [{ id, label, value, type: 'text'|'date', placeholder,
	 *     suggest }]; suggest(text) resolves to [{ label, value }] shown under the field
	 * @param {String} [options.accept] - label for the confirming button
	 * @param {String} [options.cancel]
	 * @param {Boolean} [options.danger] - the confirming button undoes nothing easily
	 * @return {Promise<Object|null>} { [id]: value } for each field ({} with no
	 *     fields), or null when cancelled
	 */
	this.show = async function (win, {
		title,
		message = '',
		content = null,
		fields = [],
		accept,
		cancel,
		danger = false,
	}) {
		let doc = win.document;
		accept = accept || await doc.l10n.formatValue('af-dialog-ok');
		if (cancel !== false) {
			cancel = cancel || await doc.l10n.formatValue('af-dialog-cancel');
		}
		let make = (tag, className, text) => {
			let node = doc.createElementNS(HTML, tag);
			if (className) {
				node.className = className;
			}
			if (text) {
				node.textContent = text;
			}
			return node;
		};

		let dialog = make('dialog', 'af-dialog');
		let form = make('form', 'af-dialog-card');
		form.method = 'dialog';
		form.append(make('h2', 'af-dialog-title', title));
		if (message) {
			form.append(make('p', 'af-dialog-message', message));
		}
		if (content) {
			form.append(content);
		}
		let inputs = [];
		for (let field of fields) {
			let label = make('label', 'af-dialog-field');
			if (field.label) {
				label.append(make('span', 'af-dialog-label', field.label));
			}
			let input = make('input', 'af-dialog-input');
			input.type = field.type || 'text';
			input.value = field.value ?? '';
			if (field.placeholder) {
				input.placeholder = field.placeholder;
			}
			input.dataset.id = field.id;
			label.append(input);
			form.append(label);
			inputs.push(input);
			if (field.suggest) {
				form.append(_suggestions(input, field.suggest, make));
			}
		}
		let buttons = make('div', 'af-dialog-buttons');
		// cancel: false -- an alert, with only the one button
		let cancelBtn = make('button', 'af-dialog-btn af-dialog-cancel', cancel || '');
		cancelBtn.type = 'button';
		cancelBtn.hidden = cancel === false;
		let acceptBtn = make('button', 'af-dialog-btn af-dialog-accept', accept);
		acceptBtn.type = 'submit';
		if (danger) {
			acceptBtn.classList.add('af-dialog-danger');
		}
		buttons.append(cancelBtn, acceptBtn);
		form.append(buttons);
		dialog.append(form);
		doc.documentElement.append(dialog);

		return new Promise((resolve) => {
			let done = (result) => {
				if (dialog.open) {
					dialog.close();
				}
				dialog.remove();
				resolve(result);
			};
			form.addEventListener('submit', (event) => {
				event.preventDefault();
				let values = {};
				for (let input of inputs) {
					values[input.dataset.id] = input.value;
				}
				done(values);
			});
			cancelBtn.addEventListener('click', () => done(null));
			// Esc
			dialog.addEventListener('cancel', (event) => {
				event.preventDefault();
				done(null);
			});
			// A click on the backdrop lands on the dialog itself, outside the card
			dialog.addEventListener('click', (event) => {
				if (event.target === dialog) {
					done(null);
				}
			});
			dialog.showModal();
			let first = inputs[0];
			if (first) {
				first.focus();
				first.select();
			}
			else {
				acceptBtn.focus();
			}
		});
	};

	/**
	 * Choices under a field as the user types (field.suggest(text) resolves
	 * to [{ label, value }]); picking one puts its value in the field.
	 */
	function _suggestions(input, suggest, make) {
		let list = make('div', 'af-dialog-suggest');
		let latest = 0;
		input.addEventListener('input', async () => {
			let mine = ++latest;
			let choices = [];
			try {
				choices = await suggest(input.value) || [];
			}
			catch (e) {
				Zotero.logError(e);
			}
			if (mine != latest) {
				return;
			}
			list.replaceChildren(...choices.slice(0, 6).map((choice) => {
				let item = make('button', 'af-dialog-suggest-item', choice.label);
				item.type = 'button';
				item.addEventListener('click', () => {
					input.value = choice.value;
					list.replaceChildren();
					input.focus();
				});
				return item;
			}));
		});
		return list;
	}

	const COMMON_DIALOG = 'chrome://global/content/commonDialog.xhtml';

	/**
	 * The rest of the app's questions go through Services.prompt -- delete
	 * confirmations, alerts -- and synchronously, so they
	 * cannot become the <dialog> above without rewriting every caller. They
	 * all render in one window, Gecko's commonDialog.xhtml, so that window is
	 * dressed instead: the platform icon goes, the Accept button is marked so
	 * the stylesheet can colour it (platform/scss/elements/_afCommonDialog.scss),
	 * and the toolkit's English "OK"/"Cancel" become the app's own words.
	 *
	 * Called by Ahafrog.AF.Appearance for every chrome document it sees.
	 *
	 * @param {Document} doc
	 */
	this.dressCommonDialog = function (doc) {
		// Every chrome window built on a XUL <dialog> -- the prompt window
		// above, and Zotero's own small dialogs (create parent, rename file,
		// ...) -- gets the same dressing
		let win = doc.defaultView;
		// Documents without a window (data documents, some about: pages) pass
		// through the same observer; nothing to dress there
		if (!win) {
			return;
		}
		win.addEventListener('load', () => win.setTimeout(() => {
			let dialog = doc.querySelector(':root > dialog, :root > window > dialog, dialog');
			if (!dialog?.getButton || dialog.namespaceURI == HTML) {
				return;
			}
			doc.documentElement.classList.add('af-dialog-window');
			if (doc.documentURI == COMMON_DIALOG) {
				doc.documentElement.classList.add('af-common-dialog');
			}
			let words = {
				accept: [['OK', 'Ok'], 'af-dialog-ok'],
				cancel: [['Cancel'], 'af-dialog-cancel'],
			};
			for (let [type, [english, id]] of Object.entries(words)) {
				let button = dialog.getButton(type);
				if (!button) {
					continue;
				}
				button.setAttribute('part', 'dialog-button dialog-button-' + type);
				// Only the toolkit's stock labels: a dialog's own label ("创建分类",
				// "Delete") is already the right word
				if (english.includes(button.label)) {
					let word = Zotero.ftl?.formatValueSync(id);
					if (word) {
						button.label = word;
					}
				}
			}
			// The window was sized to the undressed dialog; the taller fields and
			// the accent edge pushed its OK and Cancel buttons out of sight
			win.requestAnimationFrame(() => win.sizeToContent());
		}, 0), { once: true });
	};

	/**
	 * Give a page of ours (Draw, Office) the app's dialogs for alert(),
	 * confirm() and prompt().
	 *
	 * Left alone, those open Gecko's content prompt, titled "The page at
	 * resource://zotero says:" -- an internal address, in English, on top of
	 * the app. The editors inside these pages (SVG-Edit, Univer) call them
	 * synchronously (`name = prompt(...)`), so the replacement has to answer
	 * synchronously too: it shows the <dialog> above and spins the event loop
	 * until the user answers, which is what Gecko's own modal prompts do.
	 *
	 * Only for same-process pages: a remote browser's window is not
	 * reachable from here.
	 *
	 * @param {Window} page - the page's window (an iframe's contentWindow)
	 * @param {Window} win - the chrome window the dialog opens in
	 */
	this.adoptPagePrompts = function (page, win) {
		let wait = (promise) => {
			let done = false;
			let value = null;
			promise.then(
				(v) => {
					value = v;
					done = true;
				},
				(e) => {
					Zotero.logError(e);
					done = true;
				}
			);
			Services.tm.spinEventLoopUntil('Ahafrog.AF.Dialog page prompt', () => done || win.closed);
			return value;
		};
		// A short question is the title, as in a macOS alert; a long message
		// goes under the app's name instead
		let words = (message) => {
			let text = String(message ?? '').trim();
			return text.length <= 90
				? { title: text || Zotero.appName, message: '' }
				: { title: Zotero.appName, message: text };
		};
		try {
			Cu.exportFunction((message) => {
				wait(this.show(win, Object.assign(words(message), { cancel: false })));
			}, page, { defineAs: 'alert' });
			Cu.exportFunction(message => !!wait(this.show(win, words(message))), page, { defineAs: 'confirm' });
			Cu.exportFunction((message, value) => {
				let result = wait(this.show(win, Object.assign(words(message), {
					fields: [{ id: 'value', value: value === null || value === undefined ? '' : String(value) }],
				})));
				return result ? result.value : null;
			}, page, { defineAs: 'prompt' });
		}
		catch (e) {
			// The page keeps the platform prompts; not worth failing its load
			Zotero.logError(e);
		}
	};

	/**
	 * One text answer, or null.
	 */
	this.prompt = async function (win, { title, message, value = '', placeholder, accept }) {
		let result = await this.show(win, {
			title,
			message,
			accept,
			fields: [{ id: 'value', value, placeholder }],
		});
		let text = result?.value?.trim();
		return text || null;
	};

	/**
	 * Yes or no.
	 */
	this.confirm = async function (win, { title, message, accept, danger }) {
		return !!(await this.show(win, { title, message, accept, danger }));
	};
};
