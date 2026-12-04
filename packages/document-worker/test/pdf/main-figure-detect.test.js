import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
	decodeYoloOutput,
	iou,
	nms,
	letterboxToTensor,
	IMGSZ,
} from '../../src/pdf/structure/model/main-figure/detect.js';

describe('main-figure detect helpers', () => {
	it('letterboxToTensor packs NCHW float32 of size 640', () => {
		let data = new Uint8ClampedArray(4 * 4 * 4);
		for (let i = 0; i < data.length; i++) {
			data[i] = i % 256;
		}
		let { tensor, meta } = letterboxToTensor({ data, width: 4, height: 4 });
		assert.equal(tensor.length, 1 * 3 * IMGSZ * IMGSZ);
		assert.equal(meta.imgsz, IMGSZ);
		assert.ok(meta.ratio > 0);
	});

	it('decodeYoloOutput filters by conf and maps back through letterbox', () => {
		let num = 4;
		let output = new Float32Array(5 * num);
		// one strong detection centered in letterbox space
		output[0] = 320; // cx
		output[1 * num] = 320; // cy
		output[2 * num] = 100; // w
		output[3 * num] = 80; // h
		output[4 * num] = 0.95; // score
		// weak one
		output[1] = 10;
		output[1 * num + 1] = 10;
		output[2 * num + 1] = 10;
		output[3 * num + 1] = 10;
		output[4 * num + 1] = 0.1;

		let meta = { ratio: 1, padX: 0, padY: 0, width: 640, height: 640, imgsz: 640 };
		let hits = decodeYoloOutput(output, meta, 0.9);
		assert.equal(hits.length, 1);
		assert.ok(hits[0].conf >= 0.9);
		assert.equal(hits[0].box.length, 4);
	});

	it('nms suppresses overlapping boxes', () => {
		let dets = [
			{ box: [0, 0, 100, 100], conf: 0.99 },
			{ box: [10, 10, 110, 110], conf: 0.95 },
			{ box: [200, 200, 250, 250], conf: 0.92 },
		];
		assert.ok(iou(dets[0].box, dets[1].box) > 0.45);
		let kept = nms(dets, 0.45);
		assert.equal(kept.length, 2);
		assert.equal(kept[0].conf, 0.99);
	});
});
