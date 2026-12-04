import { documentIsReady } from "chrome://zotero/content/actors/actorUtils.mjs";

export class PageDataChild extends JSWindowActorChild {
	async receiveMessage(message) {
		// Special case for loadURI: don't wait for document to be ready,
		// since we haven't loaded anything yet
		if (message.name === "loadURI") {
			return this.loadURI(message.data.uri);
		}
		
		let document = this.document;
		
		// Wait for 'interactive' or 'complete'
		await documentIsReady(document, { allowInteractiveAfter: 0 });
		
		switch (message.name) {
			case "characterSet":
				return document.characterSet;
			
			case "title":
				return document.title;
			
			case "bodyText":
				return document.documentElement.innerText;
			
			case "cookie":
				return document.cookie;
			
			case "documentHTML":
				return new XMLSerializer().serializeToString(document);
			
			case "querySelectorMatches":
				return !!document.querySelector(message.data.selector);

			// Write this page's localStorage (Design Studio's language pick, see
			// studioTab.js pinLanguage). Returns whether anything changed, so
			// the caller reloads only when the page started with another value.
			case "setLocalStorage": {
				let storage = this.contentWindow.localStorage;
				let changed = false;
				for (let [key, value] of Object.entries(message.data.items || {})) {
					if (storage.getItem(key) !== value) {
						storage.setItem(key, value);
						changed = true;
					}
				}
				return changed;
			}

			// Read this page's localStorage (Design Studio's settings, so
			// studioTab.js can change one field of its config, not all of it)
			case "getLocalStorage": {
				let storage = this.contentWindow.localStorage;
				let out = {};
				for (let key of message.data.keys || []) {
					out[key] = storage.getItem(key);
				}
				return out;
			}

			// Whether a style actually reached this document, which for an
			// out-of-process page is otherwise unanswerable from chrome: a user
			// sheet registered with nsIStyleSheetService is applied by the style
			// system inside *this* process, so chrome can see that it registered
			// the sheet but never that anything took the colour. Asking the
			// document for the resolved value is the only honest check.
			case "computedStyle": {
				let el = document.querySelector(message.data.selector);
				if (!el) {
					return null;
				}
				let style = this.contentWindow.getComputedStyle(el);
				let out = {};
				for (let property of message.data.properties) {
					out[property] = style.getPropertyValue(property);
				}
				return out;
			}

			case "channelInfo": {
				let docShell = this.contentWindow.docShell;
				try {
					let channel = (docShell.currentDocumentChannel || docShell.failedChannel)
						?.QueryInterface(Ci.nsIHttpChannel);
					if (channel) {
						return {
							responseStatus: channel.responseStatus,
							responseStatusText: channel.responseStatusText
						};
					}
				}
				catch (e) {}
				return null;
			}
		}
	}
	
	loadURI(uri) {
		// https://searchfox.org/mozilla-central/rev/e69f323af80c357d287fb6314745e75c62eab92a/toolkit/actors/BackgroundThumbnailsChild.sys.mjs#44-85
		let docShell = this.docShell.QueryInterface(Ci.nsIWebNavigation);
		// Don't allow downloads/external apps
		docShell.allowContentRetargeting = false;

		// Get the document to force a content viewer to be created, otherwise
		// the first load can fail.
		if (!this.document) {
			return false;
		}
		
		let loadURIOptions = {
			triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
		};
		
		try {
			docShell.loadURI(
				Services.io.newURI(uri),
				loadURIOptions
			);
			return true;
		}
		catch (e) {
			return false;
		}
	}
}
