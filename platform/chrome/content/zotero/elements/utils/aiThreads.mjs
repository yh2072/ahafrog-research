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
 * Conversation switcher, empty state and suggested-question chips, shared by
 * the item-pane chat (<ai-chat-box>) and the project notebook (<ai-notebook>).
 *
 * Only DOM lives here. What a conversation is, where it is stored and how it
 * is named is Ahafrog.AI.Chat / Ahafrog.AI.Sessions; the host element decides
 * what each handler does.
 */

// The row a conversation that has not been saved yet goes by. It becomes a
// note on its first question, and only then gets a real key
export const DRAFT_KEY = 'draft';

// Starter chips used when the model cannot be asked (no endpoint configured)
// or came back with nothing. Generic on purpose -- they fit any paper
const GENERIC_STARTERS = [
	'ai-suggest-generic-contribution',
	'ai-suggest-generic-method',
	'ai-suggest-generic-limits',
	'ai-suggest-generic-related'
];

function _el(doc, tag, className) {
	let el = doc.createElement(tag);
	if (className) {
		el.className = className;
	}
	return el;
}

function _button(doc, className, l10nID) {
	let button = _el(doc, 'button', className);
	button.type = 'button';
	if (l10nID) {
		doc.l10n.setAttributes(button, l10nID);
	}
	return button;
}

// Plain text from data, or a Fluent placeholder when there is none. The
// attribute has to go when data arrives, or Fluent rewrites the text back
function _setText(doc, el, text, fallbackID) {
	if (text) {
		el.removeAttribute('data-l10n-id');
		el.removeAttribute('data-l10n-args');
		el.textContent = text;
	}
	else {
		doc.l10n.setAttributes(el, fallbackID);
	}
}

/**
 * "3 minutes ago", "yesterday", "Oct 12" in the app's language.
 *
 * @param {Date|null} date
 * @return {String}
 */
export function formatWhen(date) {
	if (!date || isNaN(date)) {
		return '';
	}
	let locale = globalThis.Zotero?.locale || undefined;
	let seconds = Math.round((date.getTime() - Date.now()) / 1000);
	let abs = Math.abs(seconds);
	try {
		let rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
		if (abs < 60) {
			return rtf.format(0, 'second');
		}
		if (abs < 3600) {
			return rtf.format(Math.round(seconds / 60), 'minute');
		}
		if (abs < 86400) {
			return rtf.format(Math.round(seconds / 3600), 'hour');
		}
		if (abs < 7 * 86400) {
			return rtf.format(Math.round(seconds / 86400), 'day');
		}
		return date.toLocaleDateString(locale, { month: 'short', day: 'numeric' });
	}
	catch {
		return date.toLocaleDateString();
	}
}

/**
 * List entries for conversation notes.
 *
 * @param {Zotero.Item[]} notes - newest first
 * @return {Object[]} { key, title, updated }
 */
export function entriesFromNotes(notes) {
	let Zotero = globalThis.Zotero;
	return notes.map(note => ({
		key: String(note.id),
		title: Ahafrog.AI.Chat.threadInfo(note).threadTitle,
		updated: Zotero.Date.sqlToDate(note.dateModified, true)
	}));
}

/**
 * The switcher: the current conversation's name, how many there are, a way to
 * start another, and (expanded) the list itself.
 *
 * @param {Document} doc
 * @param {Object} handlers
 * @param {Function} handlers.onNew - ()
 * @param {Function} handlers.onSelect - (key)
 * @param {Function} handlers.onRename - (key, title)
 * @param {Function} handlers.onDelete - (key)
 * @param {Boolean} [handlers.pinned] - the list is always shown (a sidebar),
 *     and the current-conversation toggle is not
 * @return {HTMLElement}
 */
export function createThreadBar(doc, { onNew, onSelect, onRename, onDelete, pinned = false }) {
	let bar = _el(doc, 'div', 'ai-threads');
	bar.classList.toggle('pinned', !!pinned);
	let head = _el(doc, 'div', 'ai-threads-head');

	let toggle = _button(doc, 'ai-threads-toggle');
	toggle.setAttribute('aria-expanded', 'false');
	let current = _el(doc, 'span', 'ai-threads-current');
	let count = _el(doc, 'span', 'ai-threads-count');
	let caret = _el(doc, 'span', 'ai-threads-caret');
	caret.setAttribute('aria-hidden', 'true');
	toggle.append(current, count, caret);
	toggle.addEventListener('click', () => {
		setThreadListOpen(bar, !bar.classList.contains('open'));
	});

	let add = _button(doc, 'ai-threads-new', 'ai-thread-new');
	add.addEventListener('click', () => onNew());

	head.append(toggle, add);

	let list = _el(doc, 'div', 'ai-threads-list');
	list.setAttribute('role', 'listbox');
	list.hidden = true;

	bar.append(head, list);
	bar._handlers = { onSelect, onRename, onDelete };
	if (pinned) {
		setThreadListOpen(bar, true);
	}
	return bar;
}

/**
 * @param {HTMLElement} bar
 * @param {Boolean} open
 */
export function setThreadListOpen(bar, open) {
	if (bar.classList.contains('pinned')) {
		open = true;
	}
	bar.classList.toggle('open', !!open);
	bar.querySelector('.ai-threads-list').hidden = !open;
	bar.querySelector('.ai-threads-toggle').setAttribute('aria-expanded', String(!!open));
}

/**
 * @param {HTMLElement} bar - from createThreadBar()
 * @param {Object} state
 * @param {Object[]} state.entries - { key, title, updated }, newest first
 * @param {String} state.activeKey
 */
export function renderThreadBar(bar, { entries, activeKey }) {
	let doc = bar.ownerDocument;
	let { onSelect, onRename, onDelete } = bar._handlers;
	let active = entries.find(e => e.key === activeKey);
	_setText(doc, bar.querySelector('.ai-threads-current'),
		active?.title, 'ai-thread-untitled');
	let saved = entries.filter(e => e.key !== DRAFT_KEY).length;
	let count = bar.querySelector('.ai-threads-count');
	count.textContent = saved > 1 ? String(saved) : '';
	count.hidden = saved <= 1;
	bar.dataset.count = String(saved);

	let list = bar.querySelector('.ai-threads-list');
	list.replaceChildren(...entries.map((entry) => {
		let row = _el(doc, 'div', 'ai-thread-row');
		row.dataset.key = entry.key;
		row.setAttribute('role', 'option');
		row.setAttribute('tabindex', '0');
		row.setAttribute('aria-selected', String(entry.key === activeKey));
		row.classList.toggle('active', entry.key === activeKey);

		let title = _el(doc, 'span', 'ai-thread-title');
		_setText(doc, title, entry.title, 'ai-thread-untitled');
		let when = _el(doc, 'span', 'ai-thread-when');
		when.textContent = entry.key === DRAFT_KEY ? '' : formatWhen(entry.updated);
		let del = _button(doc, 'ai-thread-delete');
		doc.l10n.setAttributes(del, 'ai-thread-delete');
		del.textContent = '×';

		row.addEventListener('click', (event) => {
			if (event.target.closest('.ai-thread-delete, .ai-thread-rename-input')) {
				return;
			}
			onSelect(entry.key);
		});
		row.addEventListener('keydown', (event) => {
			if (event.target !== row) {
				return;
			}
			if (event.key === 'Enter') {
				event.preventDefault();
				onSelect(entry.key);
			}
			else if (event.key === 'F2' && entry.key !== DRAFT_KEY) {
				event.preventDefault();
				startRename(row, entry, onRename);
			}
		});
		// A conversation that is not saved yet has nothing to rename -- its
		// name will be its first question
		if (entry.key !== DRAFT_KEY) {
			title.addEventListener('dblclick', (event) => {
				event.stopPropagation();
				startRename(row, entry, onRename);
			});
		}
		del.addEventListener('click', (event) => {
			event.stopPropagation();
			onDelete(entry.key);
		});
		row.append(title, when, del);
		return row;
	}));
}

/**
 * Swap a row's title for an input. Enter or leaving the field keeps the new
 * name, Escape keeps the old one.
 */
export function startRename(row, entry, onRename) {
	let doc = row.ownerDocument;
	let title = row.querySelector('.ai-thread-title');
	if (!title || row.querySelector('.ai-thread-rename-input')) {
		return null;
	}
	let input = _el(doc, 'input', 'ai-thread-rename-input');
	input.type = 'text';
	input.value = entry.title || '';
	title.hidden = true;
	title.after(input);
	let done = false;
	let finish = (keep) => {
		if (done) {
			return;
		}
		done = true;
		let value = input.value.trim();
		input.remove();
		title.hidden = false;
		if (keep && value !== (entry.title || '')) {
			title.textContent = value;
			onRename(entry.key, value);
		}
	};
	input.addEventListener('keydown', (event) => {
		event.stopPropagation();
		if (event.key === 'Enter') {
			event.preventDefault();
			finish(true);
		}
		else if (event.key === 'Escape') {
			event.preventDefault();
			finish(false);
		}
	});
	input.addEventListener('blur', () => finish(true));
	input.addEventListener('click', event => event.stopPropagation());
	input.addEventListener('dblclick', event => event.stopPropagation());
	input.focus();
	input.select();
	return input;
}

/**
 * What an empty conversation shows instead of a blank: the frog and one line
 * on what to do. The starter questions go under it, in the suggestions host.
 *
 * @param {Document} doc
 * @param {String} hintID - Fluent id of the line under the title
 * @return {HTMLElement}
 */
export function createEmptyState(doc, hintID) {
	let box = _el(doc, 'div', 'ai-thread-empty');
	let mascot = doc.defaultView?.Zotero?.AF?.Mascot;
	if (mascot) {
		let frog = mascot.create(doc, 'idle');
		frog.classList.add('ai-thread-empty-frog');
		frog.setAttribute('aria-hidden', 'true');
		box.append(frog);
	}
	let title = _el(doc, 'div', 'ai-thread-empty-title');
	doc.l10n.setAttributes(title, 'ai-thread-empty-title');
	let hint = _el(doc, 'div', 'ai-thread-empty-hint');
	doc.l10n.setAttributes(hint, hintID);
	box.append(title, hint);
	return box;
}

/**
 * Draw the suggestion chips.
 *
 * @param {HTMLElement} host
 * @param {Object} state
 * @param {'starters'|'followups'} state.kind
 * @param {String[]} [state.questions] - from the model; empty starters fall
 *     back to the generic ones
 * @param {Boolean} [state.loading]
 * @param {Function} state.onPick - (question)
 */
export function renderSuggestions(host, { kind, questions = [], loading = false, onPick }) {
	let doc = host.ownerDocument;
	host.replaceChildren();
	host.dataset.kind = kind || '';
	host.hidden = !kind;
	if (!kind) {
		return;
	}
	let label = _el(doc, 'div', 'ai-suggest-label');
	let chips = _el(doc, 'div', 'ai-suggest-chips');
	host.append(label, chips);

	if (loading) {
		host.classList.add('loading');
		doc.l10n.setAttributes(label, kind === 'starters'
			? 'ai-suggest-loading-starters'
			: 'ai-suggest-loading-followups');
		for (let i = 0; i < (kind === 'starters' ? 3 : 2); i++) {
			chips.append(_el(doc, 'span', 'ai-suggest-chip ai-suggest-skeleton'));
		}
		return;
	}
	host.classList.remove('loading');

	let generic = !questions.length && kind === 'starters';
	if (!questions.length && !generic) {
		host.replaceChildren();
		host.hidden = true;
		return;
	}
	doc.l10n.setAttributes(label, kind === 'starters'
		? 'ai-suggest-starters-label'
		: 'ai-suggest-followups-label');

	let make = (text, l10nID) => {
		let chip = _button(doc, 'ai-suggest-chip');
		if (l10nID) {
			doc.l10n.setAttributes(chip, l10nID);
		}
		else {
			chip.textContent = text;
			chip.title = text;
		}
		chip.addEventListener('click', () => {
			// Read at click time: a Fluent-filled chip has its text only once
			// translation has run
			onPick(chip.textContent.trim());
		});
		return chip;
	};
	if (generic) {
		chips.append(...GENERIC_STARTERS.map(id => make(null, id)));
	}
	else {
		chips.append(...questions.map(q => make(q)));
	}
}

/**
 * Put a picked question in the composer, and leave sending to the user.
 *
 * @param {HTMLTextAreaElement} input
 * @param {String} question
 */
export function fillComposer(input, question) {
	if (!question || input.disabled) {
		return;
	}
	input.value = question;
	input.focus();
	input.setSelectionRange(question.length, question.length);
	input.dispatchEvent(new input.ownerGlobal.Event('input', { bubbles: true }));
}

/**
 * A failed answer: the sad frog, what went wrong, and a way to try again.
 *
 * @param {HTMLElement} host - the surface's status line
 * @param {Object} options
 * @param {String} options.message
 * @param {Function} [options.onRetry]
 */
export function renderFailure(host, { message, onRetry }) {
	let doc = host.ownerDocument;
	host.replaceChildren();
	host.classList.add('ai-failure');
	let mascot = doc.defaultView?.Zotero?.AF?.Mascot;
	if (mascot) {
		let wrap = _el(doc, 'span', 'ai-failure-frog');
		wrap.setAttribute('aria-hidden', 'true');
		wrap.append(mascot.create(doc, 'sad'));
		host.append(wrap);
	}
	let text = _el(doc, 'span', 'ai-failure-text');
	text.textContent = message || '';
	host.append(text);
	if (onRetry) {
		let retry = _button(doc, 'ai-failure-retry', 'ai-thread-retry');
		retry.addEventListener('click', () => onRetry());
		host.append(retry);
	}
	host.hidden = false;
}

/**
 * Undo renderFailure(), for a status line that also shows plain text.
 *
 * @param {HTMLElement} host
 */
export function clearFailure(host) {
	if (host.classList.contains('ai-failure')) {
		host.classList.remove('ai-failure');
		host.replaceChildren();
	}
}
