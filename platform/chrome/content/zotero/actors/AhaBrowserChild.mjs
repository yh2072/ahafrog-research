/* global JSWindowActorChild */
/*
	The built-in browser tab's eyes on the page (features/capture/browser/
	webBrowser.js): the DOI and PDF link the page declares about itself, and
	the text the user selects. Reports only; the parent decides what to do.

	Registered for the "ahafrogBrowser" message manager group, so it runs in
	the browser tab and nowhere else -- not in the reader, not in snapshots.
*/

// Where publishers and repositories put the article's DOI. Highwire's
// citation_* tags are what Google Scholar reads, so nearly every journal
// has them; the rest cover Dublin Core and PRISM sites.
const DOI_META = [
	'citation_doi',
	'prism.doi',
	'bepress_citation_doi',
	'dc.identifier.doi',
	'dc.identifier',
	'dcterms.identifier',
];
const PDF_META = ['citation_pdf_url', 'bepress_citation_pdf_url', 'eprints.document_url'];

export class AhaBrowserChild extends JSWindowActorChild {
	_lastSelection = '';

	_onScroll = () => {
		if (this._lastSelection) {
			this._lastSelection = '';
			try {
				this.sendAsyncMessage('selection', { text: '' });
			}
			catch {
				// The page is going away; so is the chip
			}
		}
	};

	handleEvent(event) {
		switch (event.type) {
			case 'DOMContentLoaded':
			case 'pageshow':
				if (event.target === this.document) {
					this._sendPageInfo();
				}
				break;
			case 'click':
			case 'auxclick':
				this._onClick(event);
				break;
			case 'mouseup':
			case 'keyup':
				// The selection settles after the event that made it
				this.contentWindow?.setTimeout(() => this._sendSelection(), 0);
				break;
		}
	}

	/**
	 * A link clicked to open in a new tab (middle click, or ⌘ / Ctrl), or one
	 * only an app outside can open. Gecko follows only a plain click itself;
	 * the rest Firefox does in its ClickHandler actor, which this app does
	 * not have. Heard in the system group, after the page's own handlers (a
	 * page that took the click with preventDefault has done what it wanted),
	 * and on the way down, before the link's own default follows it.
	 */
	_onClick(event) {
		if (event.defaultPrevented || !event.isTrusted) {
			return;
		}
		// A middle click comes as auxclick, a left one as click
		let button = event.type == 'auxclick' ? 1 : 0;
		if (event.button != button) {
			return;
		}
		let link = this._linkFor(event);
		if (!link) {
			return;
		}
		let mac = Services.appinfo.OS == 'Darwin';
		let accel = mac ? event.metaKey : event.ctrlKey;
		let newTab = event.button == 1 || accel;
		// mailto: and the like: Gecko would ask in a window of its own
		// whether the site may open the app; a click on the link is that ask
		let external = this._isExternal(link.href);
		if (!newTab && !external) {
			return;
		}
		event.preventDefault();
		let rel = ' ' + (link.getAttribute('rel') || '').toLowerCase() + ' ';
		this.sendAsyncMessage('openLink', {
			url: link.href,
			noReferrer: rel.includes(' noreferrer '),
			// Firefox opens these behind the current tab; Shift brings it forward
			background: !event.shiftKey,
		});
	}

	_isExternal(href) {
		try {
			let scheme = new URL(href).protocol.slice(0, -1);
			return Services.io.getProtocolHandler(scheme) instanceof Ci.nsIExternalProtocolHandler;
		}
		catch {
			return false;
		}
	}

	// The <a> or <area> a click landed in, through shadow roots
	_linkFor(event) {
		for (let node of event.composedPath()) {
			if (!node.localName) {
				continue;
			}
			if ((node.localName == 'a' || node.localName == 'area') && node.namespaceURI != 'http://www.w3.org/2000/svg') {
				if (node.hasAttribute('href') && node.href) {
					return { href: node.href, getAttribute: name => node.getAttribute(name) };
				}
			}
			else if (node.localName == 'a' && node.href?.baseVal) {
				let href = new URL(node.href.baseVal, node.baseURI).href;
				return { href, getAttribute: name => node.getAttribute(name) };
			}
		}
		return null;
	}

	_meta(names) {
		let doc = this.document;
		for (let name of names) {
			for (let node of doc.querySelectorAll('meta[name], meta[property]')) {
				let key = (node.getAttribute('name') || node.getAttribute('property') || '').toLowerCase();
				let content = node.getAttribute('content');
				if (key != name || !content) {
					continue;
				}
				// A Dublin Core identifier may be an ISSN or a handle; only
				// a DOI-shaped one counts
				let generic = name == 'dc.identifier' || name == 'dcterms.identifier';
				if (!generic || /10\.\d{4,9}\//.test(content)) {
					return content.trim();
				}
			}
		}
		return null;
	}

	_sendPageInfo() {
		let doc = this.document;
		if (!doc || !/^https?:$/.test(doc.location?.protocol || '')) {
			return;
		}
		let pdfURL = this._meta(PDF_META);
		if (pdfURL) {
			try {
				pdfURL = new URL(pdfURL, doc.baseURI).href;
			}
			catch {
				pdfURL = null;
			}
		}
		this.sendAsyncMessage('pageInfo', {
			url: doc.documentURI,
			doi: this._meta(DOI_META),
			pdfURL,
			title: doc.title || '',
		});
	}

	_sendSelection() {
		let win = this.contentWindow;
		let selection = win?.getSelection();
		let text = selection ? selection.toString().trim() : '';
		if (!text) {
			if (this._lastSelection) {
				this._lastSelection = '';
				this.sendAsyncMessage('selection', { text: '' });
			}
			return;
		}
		if (text == this._lastSelection) {
			return;
		}
		this._lastSelection = text;
		// The parent's chip sits where the selection was; once the page
		// scrolls it would float over something else, so it goes
		win.addEventListener('scroll', this._onScroll, { capture: true, passive: true, once: true });
		let box = selection.getRangeAt(0).getBoundingClientRect();
		this.sendAsyncMessage('selection', {
			text,
			rect: { left: box.left, top: box.top, right: box.right, bottom: box.bottom },
		});
	}
}
