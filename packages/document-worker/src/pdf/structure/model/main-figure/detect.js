/**
 * YOLOv8 main-figure ONNX detect.
 *
 * Model I/O (main-figure-best.onnx / Ultralytics export):
 *   IN  images  [1, 3, 640, 640] float32
 *   OUT output0 [1, 5, 8400] float32  -- cx, cy, w, h, class_score
 */

import { onnxMutex, getRuntime } from '../onnx/runtime.js';

export const IMGSZ = 640;
export const DEFAULT_CONF = 0.9;
export const DEFAULT_IOU = 0.45;

let sessionPromise = null;

/**
 * Letterbox an ImageData-like { data, width, height } into a 640×640 NCHW float32 tensor.
 *
 * @return {{ tensor: Float32Array, meta: { ratio: number, padX: number, padY: number, width: number, height: number } }}
 */
export function letterboxToTensor(imageData, imgsz = IMGSZ) {
	let width = imageData.width;
	let height = imageData.height;
	let ratio = Math.min(imgsz / width, imgsz / height);
	let newW = Math.round(width * ratio);
	let newH = Math.round(height * ratio);
	let padX = (imgsz - newW) / 2;
	let padY = (imgsz - newH) / 2;

	// Resize via nearest-neighbor into a temp RGBA buffer, then pack NCHW RGB /255
	let resized = resizeNearest(imageData, newW, newH);
	let tensor = new Float32Array(1 * 3 * imgsz * imgsz);
	// Fill with 114/255 like Ultralytics default pad
	let pad = 114 / 255;
	tensor.fill(pad);

	for (let y = 0; y < newH; y++) {
		for (let x = 0; x < newW; x++) {
			let src = (y * newW + x) * 4;
			let dx = Math.floor(x + padX);
			let dy = Math.floor(y + padY);
			let dst = dy * imgsz + dx;
			tensor[dst] = resized[src] / 255;
			tensor[imgsz * imgsz + dst] = resized[src + 1] / 255;
			tensor[2 * imgsz * imgsz + dst] = resized[src + 2] / 255;
		}
	}

	return {
		tensor,
		meta: { ratio, padX, padY, width, height, imgsz }
	};
}

function resizeNearest(imageData, newW, newH) {
	let { data, width, height } = imageData;
	let out = new Uint8ClampedArray(newW * newH * 4);
	let xRatio = width / newW;
	let yRatio = height / newH;
	for (let y = 0; y < newH; y++) {
		let sy = Math.min(height - 1, Math.floor(y * yRatio));
		for (let x = 0; x < newW; x++) {
			let sx = Math.min(width - 1, Math.floor(x * xRatio));
			let si = (sy * width + sx) * 4;
			let di = (y * newW + x) * 4;
			out[di] = data[si];
			out[di + 1] = data[si + 1];
			out[di + 2] = data[si + 2];
			out[di + 3] = data[si + 3];
		}
	}
	return out;
}

/**
 * Decode YOLOv8 output0 [1, 5, N] into boxes in original image pixel space.
 *
 * @param {Float32Array|number[]} output
 * @param {{ ratio: number, padX: number, padY: number, width: number, height: number, imgsz: number }} meta
 * @param {number} conf
 * @return {{ box: [number, number, number, number], conf: number }[]}
 */
export function decodeYoloOutput(output, meta, conf = DEFAULT_CONF) {
	let channels = 5;
	let num = Math.floor(output.length / channels);
	let hits = [];
	for (let i = 0; i < num; i++) {
		let score = output[4 * num + i];
		if (score < conf) {
			continue;
		}
		let cx = output[0 * num + i];
		let cy = output[1 * num + i];
		let w = output[2 * num + i];
		let h = output[3 * num + i];
		let x1 = (cx - w / 2 - meta.padX) / meta.ratio;
		let y1 = (cy - h / 2 - meta.padY) / meta.ratio;
		let x2 = (cx + w / 2 - meta.padX) / meta.ratio;
		let y2 = (cy + h / 2 - meta.padY) / meta.ratio;
		x1 = Math.max(0, Math.min(meta.width, x1));
		y1 = Math.max(0, Math.min(meta.height, y1));
		x2 = Math.max(0, Math.min(meta.width, x2));
		y2 = Math.max(0, Math.min(meta.height, y2));
		if (x2 - x1 < 2 || y2 - y1 < 2) {
			continue;
		}
		hits.push({ box: [x1, y1, x2, y2], conf: score });
	}
	return nms(hits, DEFAULT_IOU);
}

export function iou(a, b) {
	let x1 = Math.max(a[0], b[0]);
	let y1 = Math.max(a[1], b[1]);
	let x2 = Math.min(a[2], b[2]);
	let y2 = Math.min(a[3], b[3]);
	let inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
	let areaA = Math.max(0, a[2] - a[0]) * Math.max(0, a[3] - a[1]);
	let areaB = Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]);
	let union = areaA + areaB - inter;
	return union > 0 ? inter / union : 0;
}

export function nms(dets, iouThresh = DEFAULT_IOU) {
	let sorted = dets.slice().sort((a, b) => b.conf - a.conf);
	let keep = [];
	while (sorted.length) {
		let best = sorted.shift();
		keep.push(best);
		sorted = sorted.filter(d => iou(best.box, d.box) < iouThresh);
	}
	return keep;
}

async function getSession(onnxRuntimeProvider, modelProvider) {
	if (!sessionPromise) {
		sessionPromise = (async () => {
			let ort = await getRuntime(onnxRuntimeProvider);
			let modelBytes = await modelProvider('main-figure/model.onnx');
			return onnxMutex.runExclusive(async () => {
				return ort.InferenceSession.create(modelBytes, {
					executionProviders: ['wasm'],
					graphOptimizationLevel: 'all',
				});
			});
		})();
		// A load that failed must not be the answer for the rest of the session
		sessionPromise.catch(() => {
			sessionPromise = null;
		});
	}
	return sessionPromise;
}

/**
 * Run detect on one page ImageData.
 *
 * @param {ImageData|{ data: Uint8ClampedArray, width: number, height: number }} imageData
 * @param {Object} onnxRuntimeProvider
 * @param {Function} modelProvider
 * @param {number} [conf]
 * @return {Promise<{ box: number[], conf: number }[]>}
 */
export async function detectMainFiguresInImage(
	imageData,
	onnxRuntimeProvider,
	modelProvider,
	conf = DEFAULT_CONF
) {
	let { tensor, meta } = letterboxToTensor(imageData);
	let ort = await getRuntime(onnxRuntimeProvider);
	let session = await getSession(onnxRuntimeProvider, modelProvider);
	let inputName = session.inputNames[0];
	let feeds = {
		[inputName]: new ort.Tensor('float32', tensor, [1, 3, meta.imgsz, meta.imgsz])
	};
	let results = await onnxMutex.runExclusive(() => session.run(feeds));
	let outName = session.outputNames[0];
	let out = results[outName];
	let data = out.data;
	return decodeYoloOutput(data, meta, conf);
}

/** @private test helper */
export function _resetSessionForTests() {
	sessionPromise = null;
}
