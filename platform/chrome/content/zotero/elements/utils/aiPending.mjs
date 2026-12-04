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
 * Shared preparing / streaming chrome for AI conversation surfaces.
 *
 * Chat, Notebook, and Insights all need the same waiting-state bubble so the
 * three surfaces do not drift into looking like different features.
 */

function _chrome(doc, stageLabel) {
	let chrome = doc.createElement('div');
	chrome.className = 'ai-pending-chrome';
	// The frog thinks while the model does: aha is thinking -> squint -> the
	// bulb -> a leap, on a loop. It goes when the answer starts streaming in,
	// because the streaming text replaces this chrome. The spinner stays as
	// the fallback where the mascot is not loaded.
	let mascot = doc.defaultView?.Zotero?.AF?.Mascot;
	let spinner = mascot
		? mascot.create(doc, 'aha')
		: doc.createElement('span');
	spinner.classList.add('ai-pending-spinner');
	if (mascot) {
		spinner.classList.add('ai-pending-frog');
	}
	spinner.setAttribute('aria-hidden', 'true');
	let dots = doc.createElement('span');
	dots.className = 'ai-pending-dots';
	dots.setAttribute('aria-hidden', 'true');
	for (let i = 0; i < 3; i++) {
		let d = doc.createElement('span');
		d.className = 'ai-pending-dot';
		dots.append(d);
	}
	let stage = doc.createElement('span');
	stage.className = 'ai-pending-stage';
	if (stageLabel) {
		stage.textContent = stageLabel;
	}
	chrome.append(spinner, dots, stage);
	return chrome;
}

/**
 * @param {Document} doc
 * @param {Object} [options]
 * @param {String} [options.stageLabel]
 * @return {HTMLElement}
 */
export function createPendingBubble(doc, { stageLabel } = {}) {
	let el = doc.createElement('div');
	el.className = 'ai-message assistant pending';
	el.append(_chrome(doc, stageLabel || ''));
	return el;
}

/**
 * Show (or restore) preparing chrome with a stage label.
 *
 * @param {HTMLElement} el
 * @param {String} label
 */
export function setPendingStage(el, label) {
	el.classList.add('pending');
	let stream = el.querySelector('.ai-pending-stream');
	if (stream) {
		stream.remove();
	}
	let chrome = el.querySelector('.ai-pending-chrome');
	if (!chrome) {
		chrome = _chrome(el.ownerDocument, label || '');
		el.replaceChildren(chrome);
	}
	else {
		chrome.querySelector('.ai-pending-stage').textContent = label || '';
	}
}

/**
 * Replace preparing chrome with streamed plain text (full text each call).
 *
 * @param {HTMLElement} el
 * @param {String} text
 */
export function setPendingStreaming(el, text) {
	el.classList.add('pending');
	let chrome = el.querySelector('.ai-pending-chrome');
	if (chrome) {
		chrome.remove();
	}
	let stream = el.querySelector('.ai-pending-stream');
	if (!stream) {
		stream = el.ownerDocument.createElement('div');
		stream.className = 'ai-pending-stream';
		el.replaceChildren(stream);
	}
	stream.textContent = text || '';
}

/**
 * Append a token delta to the stream (creates stream mode if needed).
 *
 * @param {HTMLElement} el
 * @param {String} delta
 */
export function appendPendingStream(el, delta) {
	let stream = el.querySelector('.ai-pending-stream');
	if (!stream) {
		setPendingStreaming(el, delta || '');
		return;
	}
	stream.textContent += delta || '';
}
