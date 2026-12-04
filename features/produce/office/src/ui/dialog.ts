// The small panels the editor puts over the page -- find and replace, caption,
// chart options.
//
// Not Univer's dialog service: these are the editor's own, they keep the
// focus rules and the Escape handling in one place, and the styles are in
// styles.css beside everything else. Documents grew them first; charts need
// the same thing, so they live here rather than inside the document's menu
// bar.

export interface DialogOptions {
	modal?: boolean;
	className?: string;
}

export interface Dialogs {
	dialog: (title: string, build: (box: HTMLElement, close: () => void) => void, options?: DialogOptions) => HTMLElement;
	field: (labelText: string, input: HTMLElement) => HTMLElement;
	button: (text: string, onClick: () => void, primary?: boolean) => HTMLButtonElement;
}

/**
 * @param closeLabel the title of the × button, in the editor's language
 */
export function makeDialog(closeLabel: () => string): Dialogs {
	function dialog(title: string, build: (box: HTMLElement, close: () => void) => void,
			{ modal = false, className = '' }: DialogOptions = {}): HTMLElement {
		// One of each kind at a time: opening it again replaces it rather
		// than stacking a second copy behind the first
		document.querySelector('.af-dialog.' + (className || 'af-dialog-any'))?.remove();
		let box = document.createElement('div');
		box.className = 'af-dialog ' + (className || 'af-dialog-any') + (modal ? ' af-dialog-modal' : '');
		box.setAttribute('role', 'dialog');
		let head = document.createElement('div');
		head.className = 'af-dialog-head';
		let h = document.createElement('span');
		h.textContent = title;
		let x = document.createElement('button');
		x.className = 'af-dialog-x';
		x.textContent = '×';
		x.title = closeLabel();
		let close = () => box.remove();
		x.addEventListener('click', close);
		head.append(h, x);
		box.append(head);
		box.addEventListener('keydown', (e) => {
			if (e.key == 'Escape') {
				e.preventDefault();
				close();
			}
		});
		build(box, close);
		document.body.append(box);
		(box.querySelector('input, textarea, button:not(.af-dialog-x)') as HTMLElement | null)?.focus();
		return box;
	}

	function field(labelText: string, input: HTMLElement): HTMLElement {
		let label = document.createElement('label');
		label.className = 'af-dialog-field';
		let span = document.createElement('span');
		span.textContent = labelText;
		label.append(span, input);
		return label;
	}

	function button(text: string, onClick: () => void, primary = false): HTMLButtonElement {
		let b = document.createElement('button');
		b.className = 'af-dialog-btn' + (primary ? ' primary' : '');
		b.textContent = text;
		b.addEventListener('click', onClick);
		return b;
	}

	return { dialog, field, button };
}

/** A <select> of value/label pairs, already set to `value`. */
export function select(options: [string, string][], value?: string): HTMLSelectElement {
	let el = document.createElement('select');
	for (let [id, label] of options) {
		let option = document.createElement('option');
		option.value = id;
		option.textContent = label;
		el.append(option);
	}
	if (value != null) {
		el.value = value;
	}
	return el;
}

/** A text box that takes Enter as the dialog's OK. */
export function textBox(value: string, onEnter: () => void): HTMLInputElement {
	let input = document.createElement('input');
	input.type = 'text';
	input.value = value;
	input.addEventListener('keydown', (e) => {
		if (e.key == 'Enter') {
			onEnter();
		}
	});
	return input;
}

export function checkBox(checked: boolean): HTMLInputElement {
	let input = document.createElement('input');
	input.type = 'checkbox';
	input.checked = checked;
	return input;
}

/** Checkbox fields, laid out as box-then-label rather than label-above-box. */
export function checks(...parts: HTMLElement[]): HTMLElement {
	let el = document.createElement('div');
	el.className = 'af-dialog-checks';
	el.append(...parts);
	return el;
}

export function row(...parts: HTMLElement[]): HTMLElement {
	let el = document.createElement('div');
	el.className = 'af-dialog-row';
	el.append(...parts);
	return el;
}
