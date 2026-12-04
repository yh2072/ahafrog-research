/**
 * PDF → page canvas → YOLO main-figure detect → crop PNG bytes.
 */

import { openRenderablePdfDocument } from '../../../renderer.js';
import { canvasToPNGArrayBuffer, createCanvas } from '../../../render-runtime.js';
import { detectMainFiguresInImage, DEFAULT_CONF } from './detect.js';

const DEFAULT_DPI = 150;
const MAX_CANVAS_PIXELS = 16777216;

/**
 * @param {ArrayBuffer} buf
 * @param {String} password
 * @param {Function} dataProvider
 * @param {Object} [options]
 * @param {Number} [options.conf]
 * @param {Number} [options.dpi]
 * @param {Function} [options.nativeONNXRun]
 * @param {Function} [options.onProgress] - (0..100)
 * @return {Promise<{ figures: Object[] }>}
 *   figures: [{ page (1-based), box, conf, bytes: ArrayBuffer }]
 */
export async function detectMainFigures(buf, password, dataProvider, options = {}) {
	let conf = options.conf ?? DEFAULT_CONF;
	let dpi = options.dpi ?? DEFAULT_DPI;
	let scale = dpi / 72;
	let onProgress = typeof options.onProgress === 'function' ? options.onProgress : () => {};

	let useNativeONNX = typeof options.nativeONNXRun === 'function';
	let onnxRuntimeProvider = useNativeONNX
		? { type: 'native', run: options.nativeONNXRun }
		: () => dataProvider('onnx/ort-wasm-simd-threaded.wasm');
	let modelProvider = async (name) => {
		let path = name.includes('/') ? name : name + '/model.onnx';
		if (useNativeONNX && path.endsWith('.onnx')) {
			return { nativeONNXModel: path };
		}
		return dataProvider(path);
	};

	let renderable = await openRenderablePdfDocument(buf, password, dataProvider, options);
	let pdfDocument = renderable.pdfDocument;
	let figures = [];

	try {
		let numPages = pdfDocument.numPages;
		for (let pageIndex = 0; pageIndex < numPages; pageIndex++) {
			if (options.signal?.aborted) {
				let err = new Error('Aborted');
				err.name = 'AbortError';
				throw err;
			}
			onProgress(Math.round((pageIndex / Math.max(1, numPages)) * 100));

			let page = await pdfDocument.getPage(pageIndex + 1);
			let baseViewport = page.getViewport({ scale: 1 });
			let widthPt = baseViewport.width;
			let heightPt = baseViewport.height;
			let maxScale = Math.sqrt(MAX_CANVAS_PIXELS / (widthPt * heightPt));
			let pageScale = Math.min(scale, maxScale);
			let viewport = page.getViewport({ scale: pageScale });

			let canvas = await createCanvas(viewport.width, viewport.height);
			let ctx = canvas.getContext('2d', { alpha: false });
			await page.render({ canvasContext: ctx, viewport }).promise;

			let imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
			let dets = await detectMainFiguresInImage(
				imageData,
				onnxRuntimeProvider,
				modelProvider,
				conf
			);

			for (let det of dets) {
				let [x1, y1, x2, y2] = det.box.map(n => Math.round(n));
				x1 = Math.max(0, Math.min(canvas.width - 1, x1));
				y1 = Math.max(0, Math.min(canvas.height - 1, y1));
				x2 = Math.max(x1 + 1, Math.min(canvas.width, x2));
				y2 = Math.max(y1 + 1, Math.min(canvas.height, y2));
				let cw = x2 - x1;
				let ch = y2 - y1;
				let crop = await createCanvas(cw, ch);
				let cctx = crop.getContext('2d', { alpha: false });
				cctx.drawImage(canvas, x1, y1, cw, ch, 0, 0, cw, ch);
				let png = await canvasToPNGArrayBuffer(crop);
				figures.push({
					page: pageIndex + 1,
					box: [x1, y1, x2, y2],
					conf: det.conf,
					bytes: png
				});
			}
		}
		onProgress(100);
	}
	finally {
		await renderable.cleanup();
	}

	return { figures };
}
