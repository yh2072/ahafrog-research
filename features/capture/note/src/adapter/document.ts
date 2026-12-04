// Document-level container handling. A Zotero note is wrapped in
// <div data-citation-items="..." data-schema-version="N">...</div>, and
// AI-generated notes in <div data-schema-version="N" data-ai-conversation="...">
// (chat) or data-ahafrog-insight="..." (transformations). Every attribute on
// the container is Zotero-owned state and must round-trip verbatim; the
// adapter carries the full attribute list across import/export untouched, so
// wrappers it has never heard of survive too.

export interface DocMeta {
	citationItems: string | null;
	schemaVersion: string | null;
	// [name, value] for every container attribute, in source order. Null when
	// the note had no container (or the meta predates this field).
	attrs?: [string, string][] | null;
}

export function unwrapDocument(html: string, doc?: Document): { inner: string; meta: DocMeta } {
	let d = doc || (typeof document !== 'undefined' ? document : null);
	if (!d) {
		throw new Error('unwrapDocument needs a document');
	}
	let root = d.createElement('div');
	root.innerHTML = html || '';
	let container = root.querySelector('[data-citation-items], [data-schema-version]');
	if (container && container.parentNode === root && root.children.length === 1) {
		return {
			inner: container.innerHTML,
			meta: {
				citationItems: container.getAttribute('data-citation-items'),
				schemaVersion: container.getAttribute('data-schema-version'),
				attrs: container.getAttributeNames()
					.map(name => [name, container.getAttribute(name) || '']),
			},
		};
	}
	return { inner: html || '', meta: { citationItems: null, schemaVersion: null, attrs: null } };
}

export function wrapDocument(inner: string, meta: DocMeta): string {
	if (meta && meta.attrs && meta.attrs.length) {
		let attrs = meta.attrs
			.map(([name, value]) => `${name}="${escapeAttr(value)}"`)
			.join(' ');
		return `<div ${attrs}>${inner}</div>`;
	}
	// Metas persisted before attrs existed carry only the two known attributes
	if (meta && meta.citationItems != null) {
		let sv = meta.schemaVersion != null ? meta.schemaVersion : '9';
		return `<div data-citation-items="${meta.citationItems}" data-schema-version="${sv}">${inner}</div>`;
	}
	return inner;
}

function escapeAttr(s: string): string {
	return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
