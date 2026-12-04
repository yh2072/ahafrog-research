// Pure fingerprint + source-decision logic (no engine imports, Node-testable).
// The ydoc stamps the fingerprint of the HTML it was last exported from. On
// open we compare that against the incoming note HTML: match => the HTML is
// unchanged since the ydoc saved, so trust the richer ydoc; mismatch => the
// HTML was edited elsewhere, so re-import from HTML (conflict recovery).

export function fingerprintHtml(html: string): string {
	// FNV-1a over the whitespace-normalized string -- deterministic, cheap.
	let s = (html || '').replace(/\s+/g, ' ').trim();
	let h = 0x811c9dc5;
	for (let i = 0; i < s.length; i++) {
		h ^= s.charCodeAt(i);
		h = Math.imul(h, 0x01000193);
	}
	return (h >>> 0).toString(16);
}

// Decide whether to load the ydoc or re-import from HTML.
// hasYdoc: was a non-empty ydoc supplied and did it decode to a valid doc.
export function decideSource(incomingHtml: string, storedFingerprint: string | null, hasYdoc: boolean): 'ydoc' | 'html' {
	if (!hasYdoc) {
		return 'html';
	}
	if (storedFingerprint && storedFingerprint === fingerprintHtml(incomingHtml)) {
		return 'ydoc';
	}
	return 'html';
}
