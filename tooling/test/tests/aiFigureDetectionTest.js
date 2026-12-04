"use strict";

// "主图" said a paper had no figures when detection had in fact crashed: a
// page needing an SVG filter threw in the DOM-less worker, the empty result
// was cached, and the cache was believed from then on.
describe("Ahafrog.AI.MainFigures detection failures", function () {
	var item, attachment, prepare;
	let MF = () => Ahafrog.AI.MainFigures;

	// A one-page PDF with a luminosity soft mask, which pdf.js draws through a
	// filter
	function softMaskPDF() {
		let stream = (dict, body) => `<< ${dict} /Length ${body.length} >>\nstream\n${body}\nendstream`;
		let objects = [
			'<< /Type /Catalog /Pages 2 0 R >>',
			'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
			'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents 4 0 R '
				+ '/Resources << /ExtGState << /GS1 << /SMask << /S /Luminosity /G 5 0 R >> >> >> >> >>',
			stream('', '/GS1 gs 0 0 0 rg 20 20 160 160 re f'),
			stream('/Type /XObject /Subtype /Form /BBox [0 0 200 200] '
				+ '/Group << /S /Transparency /CS /DeviceGray >>', '1 g 0 0 100 100 re f')
		];
		let out = '%PDF-1.6\n';
		let offsets = [];
		objects.forEach((object, i) => {
			offsets.push(out.length);
			out += `${i + 1} 0 obj\n${object}\nendobj\n`;
		});
		let xref = out.length;
		out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
		out += offsets.map(o => `${String(o).padStart(10, '0')} 00000 n \n`).join('');
		out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
		return out;
	}

	beforeEach(async function () {
		// Importing a file also prepares it in the background, which runs the
		// detector on it and would be joined by the calls below
		prepare = sinon.stub(Ahafrog.AI.Prepare, 'enqueue');
		item = await createDataObject('item');
		attachment = await importFileAttachment('test.pdf', { parentID: item.id });
	});

	afterEach(async function () {
		prepare.restore();
		await item.eraseTx();
	});

	it("renders a page that needs a filter instead of throwing", async function () {
		this.timeout(120000);
		await IOUtils.writeUTF8(await attachment.getFilePathAsync(), softMaskPDF());
		let figures = await Zotero.PDFWorker.detectMainFigures(attachment.id);
		assert.isArray(figures);
	});

	it("does not remember a failed detection as 'no figures'", async function () {
		let error = await getPromiseError(MF().ensure(attachment, {
			detect: async () => {
				throw new Error('worker died');
			}
		}));
		assert.include(String(error), 'worker died');
		assert.isNull(await MF().readManifest(attachment));
		assert.isFalse(await MF().isExtracted(attachment));
	});

	it("looks again at an empty cache that never said it finished", async function () {
		await MF().writeManifest(attachment, {
			version: 4,
			source: await MF().getSourceStat(attachment),
			figures: []
		});
		assert.isFalse(await MF().isExtracted(attachment));

		let calls = 0;
		let detect = async () => {
			calls++;
			return [];
		};
		await MF().ensure(attachment, { detect });
		assert.equal(calls, 1);

		// ...and then believes it
		await MF().ensure(attachment, { detect });
		assert.equal(calls, 1);
		assert.isTrue(await MF().isExtracted(attachment));
	});
});
