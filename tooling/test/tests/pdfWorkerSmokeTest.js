"use strict";

// Does the PDF worker actually run in this build?
//
// This checkout can't compile document-worker (pdf.js is a nested submodule that isn't
// checked out), so js-build/document-worker.js ships a prebuilt worker recovered from an
// older packaged build. That worker was compiled against an older pdfWorker/manager.js,
// and the two are only assumed to still speak the same protocol.
//
// Metadata retrieval on import goes text extraction -> remote recognizer service. These
// tests cover only the first half, on purpose: they answer "is the spliced worker
// working?" without depending on the network.

describe("Zotero.PDFWorker (smoke)", function () {
	var pdfPath;

	before(function () {
		pdfPath = OS.Path.join(getTestDataDirectory().path, 'recognizePDF_test_title.pdf');
	});

	it("should extract text from a PDF", async function () {
		let item = await importFileAttachment('recognizePDF_test_title.pdf');

		let result = await Zotero.PDFWorker.getFullText(item.id, 1);

		assert.isObject(result);
		assert.isString(result.text);
		assert.isAbove(result.text.length, 0, "extracted text should not be empty");
		Zotero.debug(`[pdfworker] extracted ${result.text.length} chars`);
	});

	it("should produce recognizer data for a PDF", async function () {
		// This is what RecognizeDocument feeds the remote service
		// (recognizeDocument.js:340). If it works, any failure to fill in metadata on
		// import is downstream -- the network call, not the worker.
		let item = await importFileAttachment('recognizePDF_test_title.pdf');

		let data = await Zotero.PDFWorker.getRecognizerData(item.id);

		assert.isObject(data);
		Zotero.debug(`[pdfworker] recognizer keys: ${Object.keys(data).join(', ')}`);
		assert.property(data, 'totalPages');
	});

	it("should have the worker file where the manager looks for it", async function () {
		// Guards the splice itself: manager.js points at
		// resource://zotero/document-worker/worker.js
		let exists = await Zotero.HTTP.request(
			'GET', 'resource://zotero/document-worker/worker.js', { responseType: 'text' }
		).then(xmlhttp => xmlhttp.responseText.length > 0).catch(() => false);
		assert.isTrue(exists, "worker.js should be readable at the manager's URL");
	});
});
