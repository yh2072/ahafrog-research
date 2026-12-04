import { Plugin } from 'prosemirror-state';

/**
 * Block document-changing transactions while read-only.
 *
 * `enable` may be a boolean or a getter so Edit/Preview can flip without
 * rebuilding the whole plugin stack.
 */
export function readOnly(options) {
	return new Plugin({
		filterTransaction(tr) {
			let enable = typeof options.enable === 'function'
				? options.enable()
				: options.enable;
			if (enable && tr.docChanged) {
				return false;
			}
			return true;
		}
	});
}
