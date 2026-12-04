/*
    ***** BEGIN LICENSE BLOCK *****
    
    Copyright © 2023 Corporation for Digital Scholarship
                     Vienna, Virginia, USA
                     https://www.zotero.org
    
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

ChromeUtils.defineESModuleGetters(globalThis, {
	Zotero: "chrome://zotero/content/zotero.mjs",
});

const ZipReader = Components.Constructor(
	"@mozilla.org/libjar/zip-reader;1",
	"nsIZipReader",
	"open"
);

const DC_NS = 'http://purl.org/dc/elements/1.1/';
const OPF_NS = 'http://www.idpf.org/2007/opf';
const OPS_NS = 'http://www.idpf.org/2007/ops';

export class EPUB {
	_zipReader;

	_contentOPF = null;
	
	_contentOPFPath = null;

	/**
	 * @param {String | nsIFile} file
	 */
	constructor(file) {
		this._zipReader = new ZipReader(Zotero.File.pathToFile(file));
	}

	close() {
		this._zipReader.close();
		this._zipReader = null
		Cu.forceGC();
	}

	async* getSectionDocuments() {
		let contentOPFDoc = await this._getContentOPF();
		let manifest = contentOPFDoc.documentElement.querySelector(':scope > manifest');
		let spine = contentOPFDoc.documentElement.querySelector(':scope > spine');
		if (!manifest || !spine) {
			throw new Error('content.opf does not contain <manifest> and <spine>');
		}

		let idToHref = new Map();
		for (let manifestItem of manifest.querySelectorAll(':scope > item')) {
			if (!manifestItem.hasAttribute('id')
					|| !manifestItem.hasAttribute('href')
					|| manifestItem.getAttribute('media-type') !== 'application/xhtml+xml') {
				continue;
			}
			let href = manifestItem.getAttribute('href');
			href = this._resolveRelativeToContentOPF(href);
			idToHref.set(manifestItem.getAttribute('id'), href);
		}

		for (let spineItem of spine.querySelectorAll('itemref')) {
			let id = spineItem.getAttribute('idref');
			let href = idToHref.get(id);
			if (!href || !this._zipReader.hasEntry(href)) {
				Zotero.debug('EPUB: Skipping missing or invalid href in spine: ' + href);
				continue;
			}
			let doc = await this._parseEntryToDocument(href, 'application/xhtml+xml');
			yield {
				href,
				doc
			};
		}
	}

	async getDocumentByReferenceType(referenceType) {
		let contentOPFDoc = await this._getContentOPF();
		let guide = contentOPFDoc.documentElement.querySelector(':scope > guide');
		if (!guide) {
			return null;
		}

		let reference = guide.querySelector(`:scope > reference[type="${referenceType}"]`);
		if (!reference) {
			return null;
		}
		let href = reference.getAttribute('href')
			?.split('#')[0];
		if (!href) {
			return null;
		}
		href = this._resolveRelativeToContentOPF(href);
		if (!this._zipReader.hasEntry(href)) {
			return null;
		}
		return this._parseEntryToDocument(href, 'application/xhtml+xml');
	}

	async getMetadataRDF() {
		let doc = await this._getContentOPF();
		let metadata = doc.documentElement.querySelector(':scope > metadata');
		metadata = metadata.cloneNode(true);

		if (!metadata.getAttribute('xmlns')) {
			metadata.setAttribute('xmlns', doc.documentElement.namespaceURI || '');
		}

		for (let elem of metadata.querySelectorAll('*')) {
			for (let attr of Array.from(elem.attributes)) {
				// Null- and unknown-namespace attributes cause rdf.js to ignore the entire element
				// (Why?)
				if (attr.namespaceURI === null || attr.namespaceURI === OPF_NS) {
					elem.removeAttributeNode(attr);
				}
			}
		}

		// If the metadata doesn't contain a dc:type, add one
		if (!metadata.getElementsByTagNameNS(DC_NS, 'type').length) {
			let dcType = doc.createElementNS(DC_NS, 'type');
			dcType.textContent = 'book';
			metadata.appendChild(dcType);
		}

		return new XMLSerializer().serializeToString(metadata);
	}

	/**
	 * The spine's documents in reading order -- the same ones, in the same
	 * order, as getSectionDocuments() yields.
	 *
	 * @return {Promise<Object[]>} [{ id, href }], href as a path in the ZIP
	 */
	async getSpine() {
		let contentOPFDoc = await this._getContentOPF();
		let idToHref = new Map();
		for (let item of this._manifestItems(contentOPFDoc)) {
			if (item.mediaType === 'application/xhtml+xml') {
				idToHref.set(item.id, item.href);
			}
		}
		let spine = contentOPFDoc.documentElement.querySelector(':scope > spine');
		let out = [];
		for (let spineItem of spine?.querySelectorAll('itemref') || []) {
			let id = spineItem.getAttribute('idref');
			let href = idToHref.get(id);
			if (href && this._zipReader.hasEntry(href)) {
				out.push({ id, href });
			}
		}
		return out;
	}

	/**
	 * The book's table of contents: the EPUB 3 navigation document's toc nav,
	 * else the EPUB 2 NCX.
	 *
	 * @return {Promise<Object[]>} [{ title, href, items }], href as a path in
	 *     the ZIP without its #fragment (null for a heading that links nowhere)
	 */
	async getTableOfContents() {
		let nav = await this._getNavDocument();
		if (nav) {
			let list = this._tocNav(nav.doc)?.querySelector(':scope > ol');
			if (list) {
				return this._navList(list, nav.href);
			}
		}
		let ncx = await this._getNCXDocument();
		if (ncx) {
			let navMap = ncx.doc.getElementsByTagName('navMap')[0];
			if (navMap) {
				return this._ncxPoints(navMap, ncx.href);
			}
		}
		return [];
	}

	/**
	 * Write a new EPUB that holds only some of the spine's documents.
	 *
	 * Everything the kept documents need stays -- stylesheets, fonts, the
	 * images they show, the cover -- and the documents and images only the
	 * rest of the book uses go. The table of contents keeps the entries that
	 * still lead somewhere.
	 *
	 * @param {Integer[]} spineIndexes - into getSpine()
	 * @param {String} outPath
	 * @param {Object} [options]
	 * @param {String} [options.title] - the new book's dc:title
	 * @param {String} [options.identifierSuffix] - appended to the unique
	 *     identifier, so a reading system does not take the part for the whole
	 */
	async extractSections(spineIndexes, outPath, { title, identifierSuffix } = {}) {
		let spine = await this.getSpine();
		let keep = new Set(spineIndexes.filter(i => Number.isInteger(i) && spine[i]).map(i => spine[i].href));
		if (!keep.size) {
			throw new Error('At least one section must remain');
		}
		let removed = new Set(spine.map(s => s.href).filter(href => !keep.has(href)));
		let opf = (await this._getContentOPF()).cloneNode(true);
		let nav = await this._getNavDocument();
		let ncx = await this._getNCXDocument();
		let navHref = nav?.href;
		// The navigation document stays even outside the kept sections: it is
		// the new book's table of contents
		let navOutside = !!navHref && removed.delete(navHref);

		// What the kept documents and the stylesheets point at
		let referenced = new Set();
		let items = this._manifestItems(opf);
		for (let href of keep) {
			let doc = await this._parseEntryToDocument(href, 'application/xhtml+xml');
			for (let elem of doc.querySelectorAll('*')) {
				for (let attr of Array.from(elem.attributes)) {
					if (['src', 'href', 'poster', 'data'].includes(attr.localName)) {
						referenced.add(this._resolve(attr.value, href));
					}
				}
			}
			for (let style of doc.getElementsByTagName('style')) {
				this._cssURLs(style.textContent, href, referenced);
			}
		}
		for (let item of items) {
			if (item.mediaType === 'text/css' && this._zipReader.hasEntry(item.href)) {
				this._cssURLs(await this._readEntry(item.href), item.href, referenced);
			}
		}
		let coverID = opf.querySelector('metadata > meta[name="cover"]')?.getAttribute('content');
		for (let item of items) {
			let isMedia = /^(image|audio|video)\//.test(item.mediaType || '');
			let isCover = item.id === coverID || /\bcover-image\b/.test(item.properties || '');
			if (isMedia && !isCover && !referenced.has(item.href)) {
				removed.add(item.href);
			}
		}

		for (let item of items) {
			if (removed.has(item.href)) {
				item.elem.remove();
			}
		}
		let ids = new Set(this._manifestItems(opf).map(item => item.id));
		for (let itemref of Array.from(opf.querySelectorAll('spine > itemref'))) {
			if (!ids.has(itemref.getAttribute('idref'))
					|| (navOutside && itemref.getAttribute('idref') === spine.find(s => s.href === navHref)?.id)) {
				itemref.remove();
			}
		}
		for (let reference of Array.from(opf.querySelectorAll('guide > reference'))) {
			let href = this._resolve(reference.getAttribute('href') || '', this._contentOPFPath);
			if (removed.has(href)) {
				reference.remove();
			}
		}
		if (title) {
			let dcTitle = opf.getElementsByTagNameNS(DC_NS, 'title')[0];
			if (dcTitle) {
				dcTitle.textContent = title;
			}
		}
		if (identifierSuffix) {
			let uid = opf.documentElement.getAttribute('unique-identifier');
			let identifier = Array.from(opf.getElementsByTagNameNS(DC_NS, 'identifier'))
				.find(elem => !uid || elem.getAttribute('id') === uid);
			if (identifier) {
				identifier.textContent += identifierSuffix;
			}
		}

		let replaced = new Map([[this._contentOPFPath, new XMLSerializer().serializeToString(opf)]]);
		let leads = href => !!href && !removed.has(href);
		if (nav) {
			let doc = nav.doc.cloneNode(true);
			for (let list of doc.getElementsByTagName('nav')) {
				let ol = list.querySelector(':scope > ol');
				if (ol) {
					this._pruneNavList(ol, nav.href, leads);
				}
			}
			replaced.set(nav.href, new XMLSerializer().serializeToString(doc));
		}
		if (ncx) {
			let doc = ncx.doc.cloneNode(true);
			let navMap = doc.getElementsByTagName('navMap')[0];
			if (navMap) {
				this._pruneNCX(navMap, ncx.href, leads);
			}
			replaced.set(ncx.href, new XMLSerializer().serializeToString(doc));
		}

		let zipWriter = Cc['@mozilla.org/zipwriter;1'].createInstance(Ci.nsIZipWriter);
		// Open read-write, create, truncate
		zipWriter.open(Zotero.File.pathToFile(outPath), 0x04 | 0x08 | 0x20);
		try {
			let modTime = Date.now() * 1000;
			// The mimetype entry comes first and is stored, so the file says what it is
			if (this._zipReader.hasEntry('mimetype')) {
				zipWriter.addEntryStream('mimetype', modTime, Ci.nsIZipWriter.COMPRESSION_NONE,
					this._zipReader.getInputStream('mimetype'), false);
			}
			let entries = this._zipReader.findEntries(null);
			while (entries.hasMore()) {
				let entry = entries.getNext();
				if (entry === 'mimetype' || entry.endsWith('/') || removed.has(entry)) {
					continue;
				}
				let stream;
				if (replaced.has(entry)) {
					stream = Cc['@mozilla.org/io/string-input-stream;1'].createInstance(Ci.nsIStringInputStream);
					stream.setUTF8Data(replaced.get(entry));
				}
				else {
					stream = this._zipReader.getInputStream(entry);
				}
				zipWriter.addEntryStream(entry, modTime, Ci.nsIZipWriter.COMPRESSION_DEFAULT, stream, false);
			}
		}
		finally {
			zipWriter.close();
		}
	}

	/**
	 * A document in the book, by its path in the ZIP (as getSpine() gives it).
	 *
	 * @return {Promise<Document>}
	 */
	async getDocument(href) {
		return this._parseEntryToDocument(href, 'application/xhtml+xml');
	}

	_manifestItems(contentOPFDoc) {
		let manifest = contentOPFDoc.documentElement.querySelector(':scope > manifest');
		return Array.from(manifest?.querySelectorAll(':scope > item') || [])
			.filter(elem => elem.hasAttribute('id') && elem.hasAttribute('href'))
			.map(elem => ({
				elem,
				id: elem.getAttribute('id'),
				href: this._resolve(elem.getAttribute('href'), this._contentOPFPath),
				mediaType: elem.getAttribute('media-type'),
				properties: elem.getAttribute('properties'),
			}));
	}

	async _getNavDocument() {
		let item = this._manifestItems(await this._getContentOPF())
			.find(item => /\bnav\b/.test(item.properties || ''));
		if (!item || !this._zipReader.hasEntry(item.href)) {
			return null;
		}
		return { href: item.href, doc: await this._parseEntryToDocument(item.href, 'application/xhtml+xml') };
	}

	async _getNCXDocument() {
		let opf = await this._getContentOPF();
		let tocID = opf.querySelector('spine')?.getAttribute('toc');
		let item = this._manifestItems(opf)
			.find(item => (tocID && item.id === tocID) || item.mediaType === 'application/x-dtbncx+xml');
		if (!item || !this._zipReader.hasEntry(item.href)) {
			return null;
		}
		return { href: item.href, doc: await this._parseEntryToDocument(item.href, 'text/xml') };
	}

	_tocNav(doc) {
		let navs = Array.from(doc.getElementsByTagName('nav'));
		return navs.find(nav => (nav.getAttributeNS(OPS_NS, 'type') || nav.getAttribute('epub:type') || '')
			.split(/\s+/).includes('toc')) || navs[0] || null;
	}

	_navList(ol, base) {
		let out = [];
		for (let li of ol.querySelectorAll(':scope > li')) {
			let label = li.querySelector(':scope > a, :scope > span');
			let href = label?.localName === 'a' && label.getAttribute('href');
			let child = li.querySelector(':scope > ol');
			out.push({
				title: (label?.textContent || '').replace(/\s+/g, ' ').trim(),
				href: href ? this._resolve(href, base) : null,
				items: child ? this._navList(child, base) : [],
			});
		}
		return out;
	}

	_ncxPoints(parent, base) {
		let out = [];
		for (let point of Array.from(parent.children).filter(elem => elem.localName === 'navPoint')) {
			let label = Array.from(point.children).find(elem => elem.localName === 'navLabel');
			let content = Array.from(point.children).find(elem => elem.localName === 'content');
			let src = content?.getAttribute('src');
			out.push({
				title: (label?.textContent || '').replace(/\s+/g, ' ').trim(),
				href: src ? this._resolve(src, base) : null,
				items: this._ncxPoints(point, base),
			});
		}
		return out;
	}

	// Drop the entries that lead nowhere any more; one whose own target is gone
	// but under which something remains stays as a plain label
	_pruneNavList(ol, base, leads) {
		for (let li of Array.from(ol.querySelectorAll(':scope > li'))) {
			let child = li.querySelector(':scope > ol');
			let survivors = child ? this._pruneNavList(child, base, leads) : 0;
			let link = li.querySelector(':scope > a');
			let linked = link && leads(this._resolve(link.getAttribute('href') || '', base));
			if (!linked && !survivors) {
				li.remove();
			}
			else if (link && !linked) {
				let span = link.ownerDocument.createElementNS(link.namespaceURI, 'span');
				span.append(...link.childNodes);
				link.replaceWith(span);
			}
		}
		let left = ol.querySelectorAll(':scope > li').length;
		if (!left && ol.parentNode?.localName === 'li') {
			ol.remove();
		}
		return left;
	}

	_pruneNCX(parent, base, leads) {
		let firstSrc = null;
		for (let point of Array.from(parent.children).filter(elem => elem.localName === 'navPoint')) {
			let childSrc = this._pruneNCX(point, base, leads);
			let content = Array.from(point.children).find(elem => elem.localName === 'content');
			let src = content?.getAttribute('src');
			if (!leads(src ? this._resolve(src, base) : null)) {
				if (!childSrc) {
					point.remove();
					continue;
				}
				// A navPoint must lead somewhere: to what is left under it
				content?.setAttribute('src', childSrc);
				src = childSrc;
			}
			firstSrc = firstSrc || src;
		}
		return firstSrc;
	}

	_cssURLs(css, base, out) {
		for (let match of String(css).matchAll(/url\(\s*(['"]?)([^'")]+)\1\s*\)|@import\s+(['"])([^'"]+)\3/g)) {
			out.add(this._resolve(match[2] || match[4], base));
		}
	}

	// A path in the ZIP for an href in the document at base, without its #fragment
	_resolve(href, base) {
		try {
			return decodeURIComponent(new URL(href, 'zip:/' + base).pathname.substring(1));
		}
		catch {
			return null;
		}
	}

	async _readEntry(entry) {
		let stream = this._zipReader.getInputStream(entry);
		try {
			return await Zotero.File.getContentsAsync(stream);
		}
		finally {
			stream.close();
		}
	}

	/**
	 * @return {Promise<XMLDocument>}
	 */
	async _getContentOPF() {
		if (this._contentOPF) {
			return this._contentOPF;
		}

		if (!this._zipReader.hasEntry('META-INF/container.xml')) {
			throw new Error('EPUB file does not contain container.xml');
		}

		let containerXMLDoc = await this._parseEntryToDocument('META-INF/container.xml', 'text/xml');

		let rootFile = containerXMLDoc.documentElement.querySelector(':scope > rootfiles > rootfile');
		if (!rootFile || !rootFile.hasAttribute('full-path')) {
			throw new Error('container.xml does not contain <rootfile full-path="...">');
		}

		this._contentOPFPath = rootFile.getAttribute('full-path');
		this._contentOPF = await this._parseEntryToDocument(this._contentOPFPath, 'text/xml');
		return this._contentOPF;
	}
	
	_resolveRelativeToContentOPF(path) {
		if (!this._contentOPFPath) {
			throw new Error('content.opf not loaded');
		}
		// Use the URL class with a phony zip: scheme to resolve relative paths in a non-platform-defined way
		return new URL(path, 'zip:/' + this._contentOPFPath).pathname.substring(1);
	}

	async _parseEntryToDocument(entry, type) {
		let parser = new DOMParser();
		let stream = this._zipReader.getInputStream(entry);
		let xml;
		try {
			xml = await Zotero.File.getContentsAsync(stream);
		}
		finally {
			stream.close();
		}
		return parser.parseFromString(xml, type);
	}
}
