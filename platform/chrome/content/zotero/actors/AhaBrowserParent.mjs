/* global JSWindowActorParent */
ChromeUtils.defineESModuleGetters(globalThis, {
	Zotero: "chrome://zotero/content/zotero.mjs",
	// This actor runs in its own module global, so AhaFrog's namespaces have
	// to be asked for by name here rather than inherited from a window
	Ahafrog: "chrome://zotero/content/zotero.mjs"
});

/*
	Hands what the page reported (AhaBrowserChild.mjs) to the browser tab
	that shows it.
*/
export class AhaBrowserParent extends JSWindowActorParent {
	receiveMessage({ name, data }) {
		let browser = this.browsingContext?.top?.embedderElement;
		if (!browser || !Ahafrog.WebBrowser) {
			return;
		}
		Ahafrog.WebBrowser.onPageMessage(browser, name, data);
	}
}
