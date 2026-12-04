/*
    ***** BEGIN LICENSE BLOCK *****

    Copyright © 2026 Ahafrog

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

/**
 * Chunk-level retrieval over a document's text.
 *
 * This is what makes a question over a whole library possible. Stuffing full
 * text into the prompt works for a handful of papers and stops working at
 * thirty; retrieval replaces "send everything" with "send the parts that
 * matter".
 *
 * Vectors live in per-item cache files beside the attachment, the same place and
 * for the same reasons as Ahafrog.SDT's structured-text packs: they are derived
 * data, they are regenerable from the document, they are large, and they are
 * worthless on another machine running a different embedding model. Putting them
 * in the database would mean a schema migration and a sync story for data that
 * wants neither.
 *
 * Only attachments are indexed. An item with nothing but an abstract is already
 * small enough to include whole, and retrieval exists for documents that aren't.
 *
 * @namespace
 */
Ahafrog.AI = Ahafrog.AI || {};

Ahafrog.AI.Embeddings = new function () {
	const CACHE_FILE_NAME = '.zotero-ai-embeddings';

	// 'ZAEM' -- checked on read so a truncated or unrelated file is rejected
	// rather than parsed into nonsense
	const MAGIC = 0x5a41454d;
	const FORMAT_VERSION = 1;

	// Chunk size is a retrieval trade-off rather than a model limit: too small
	// and a chunk loses the context that makes it interpretable, too large and a
	// match drags in paragraphs about something else. ~1200 characters lands
	// around a paragraph or two in English and rather more in Chinese, which is
	// the right unit to hand back as evidence.
	const CHUNK_CHARS = 1200;
	// Overlap so a claim spanning a boundary is retrievable from either side
	const CHUNK_OVERLAP = 200;

	// Call-site batching; Provider.embed further splits to provider-safe sizes
	const BATCH_SIZE = 32;

	var _generating = new Map();

	/**
	 * Split text into overlapping chunks, preferring to break at paragraph then
	 * sentence boundaries so a chunk reads as something rather than as a slice.
	 *
	 * @param {String} text
	 * @param {Object[]} [pages] - [{ number, text }] when structured text was
	 *     available, so a chunk can carry the page it came from
	 * @return {Object[]} [{ text, page }]
	 */
	function chunk(text, pages) {
		if (pages && pages.length) {
			let chunks = [];
			for (let page of pages) {
				for (let piece of _split(page.text)) {
					chunks.push({ text: piece, page: page.number });
				}
			}
			return chunks;
		}
		return _split(text).map(piece => ({ text: piece, page: null }));
	}
	this.chunk = chunk;

	function _split(text) {
		text = (text || '').trim();
		if (!text) {
			return [];
		}
		if (text.length <= CHUNK_CHARS) {
			return [text];
		}

		let chunks = [];
		let start = 0;
		while (start < text.length) {
			let end = Math.min(start + CHUNK_CHARS, text.length);
			if (end < text.length) {
				// Walk back to a boundary, but not so far that the chunk collapses
				let limit = start + Math.floor(CHUNK_CHARS / 2);
				let split = _lastBoundary(text, start, end, limit);
				if (split > start) {
					end = split;
				}
			}
			let piece = text.slice(start, end).trim();
			if (piece) {
				chunks.push(piece);
			}
			if (end >= text.length) {
				break;
			}
			start = Math.max(end - CHUNK_OVERLAP, start + 1);
		}
		return chunks;
	}

	/**
	 * The latest paragraph or sentence break in [limit, end), or -1.
	 *
	 * Sentence terminators include the CJK forms, since a Chinese paper split on
	 * ASCII punctuation alone would never find a boundary and would be cut
	 * mid-sentence every time.
	 */
	function _lastBoundary(text, start, end, limit) {
		let window = text.slice(limit, end);
		let paragraph = window.lastIndexOf('\n\n');
		if (paragraph !== -1) {
			return limit + paragraph + 2;
		}
		let sentence = -1;
		for (let mark of ['. ', '。', '！', '？', '\n', '! ', '? ']) {
			sentence = Math.max(sentence, window.lastIndexOf(mark));
		}
		return sentence === -1 ? -1 : limit + sentence + 1;
	}

	/**
	 * Build or refresh the index for an attachment.
	 *
	 * @param {Integer} attachmentID
	 * @param {Object} [options]
	 * @param {Function} [options.onProgress] - (done, total) over chunks
	 * @param {AbortSignal} [options.signal]
	 * @return {Promise<Object>} { ok, chunks } or { ok: false, reason }
	 */
	this.ensure = async function (attachmentID, options = {}) {
		// Two callers asking for the same item share one generation rather than
		// paying for the embeddings twice and racing on the cache file
		if (_generating.has(attachmentID)) {
			return _generating.get(attachmentID);
		}
		let promise = _generate(attachmentID, options)
			.finally(() => _generating.delete(attachmentID));
		_generating.set(attachmentID, promise);
		return promise;
	};

	/**
	 * A question as a unit vector, comparable with the ones an index holds.
	 *
	 * @param {String} query
	 * @param {Object} [options]
	 * @param {AbortSignal} [options.signal]
	 * @return {Promise<Float32Array>}
	 */
	this.embedQuery = async function (query, { signal } = {}) {
		let [vector] = await Ahafrog.AI.Provider.embed([query], { signal });
		return _normalize(vector);
	};

	/** Similarity of two unit vectors. */
	this.similarity = (a, b) => _dot(a, b);

	/**
	 * An attachment's index if one is already built for the current model, and
	 * nothing otherwise -- never a request. For callers that want vectors when
	 * they are free and must not make a person wait for them when they are not.
	 *
	 * @param {Integer} attachmentID
	 * @return {Promise<Object[]|null>} [{ text, page, vector }], or null
	 */
	this.peek = async function (attachmentID) {
		let attachment = await Zotero.Items.getAsync(attachmentID);
		if (!attachment || !attachment.isAttachment()) {
			return null;
		}
		let text = await Ahafrog.AI.Context.getAttachmentText(attachment);
		if (!text.text.trim()) {
			return null;
		}
		let cached = await _read(attachment);
		if (cached
				&& cached.sourceHash === _hash(text.text)
				&& cached.model === Ahafrog.AI.Provider.embeddingModel()) {
			return cached.chunks;
		}
		return null;
	};

	async function _generate(attachmentID, options) {
		let attachment = await Zotero.Items.getAsync(attachmentID);
		if (!attachment || !attachment.isAttachment()) {
			return { ok: false, reason: 'unavailable' };
		}

		let model = Ahafrog.AI.Provider.embeddingModel();
		let text = await Ahafrog.AI.Context.getAttachmentText(attachment);
		if (!text.text.trim()) {
			return { ok: false, reason: 'no-text' };
		}

		let sourceHash = _hash(text.text);
		let cached = await _read(attachment);
		if (cached && cached.sourceHash === sourceHash && cached.model === model) {
			return { ok: true, chunks: cached.chunks };
		}

		let chunks = chunk(text.text, text.pages);
		if (!chunks.length) {
			return { ok: false, reason: 'no-text' };
		}

		let vectors = [];
		for (let i = 0; i < chunks.length; i += BATCH_SIZE) {
			let batch = chunks.slice(i, i + BATCH_SIZE);
			vectors.push(...await Ahafrog.AI.Provider.embed(
				batch.map(c => c.text),
				{ signal: options.signal }
			));
			if (options.onProgress) {
				options.onProgress(Math.min(i + BATCH_SIZE, chunks.length), chunks.length);
			}
		}

		// Normalize once at write time, so retrieval is a dot product rather than
		// a cosine with two magnitudes recomputed per comparison
		vectors = vectors.map(_normalize);

		let indexed = chunks.map((c, i) => ({ ...c, vector: vectors[i] }));
		await _write(attachment, { model, sourceHash, chunks: indexed });
		return { ok: true, chunks: indexed };
	}

	/**
	 * Rank chunks across a set of items against a question.
	 *
	 * @param {Integer[]} itemIDs - regular items; their best attachments are used
	 * @param {String} query
	 * @param {Object} [options]
	 * @param {Integer} [options.limit]
	 * @param {Function} [options.onProgress] - (done, total) over items indexed
	 * @param {AbortSignal} [options.signal]
	 * @return {Promise<Object[]>} [{ itemID, text, page, score }], best first
	 */
	this.search = async function (itemIDs, query, options = {}) {
		let { limit = 20, onProgress, signal } = options;

		let [queryVector] = await Ahafrog.AI.Provider.embed([query], { signal });
		queryVector = _normalize(queryVector);

		let hits = [];
		let done = 0;
		for (let itemID of itemIDs) {
			let item = Zotero.Items.get(itemID);
			let attachment = item && item.isRegularItem()
				? await item.getBestAttachment()
				: null;
			if (attachment) {
				let result = await this.ensure(attachment.id, { signal });
				if (result.ok) {
					for (let entry of result.chunks) {
						hits.push({
							itemID,
							text: entry.text,
							page: entry.page,
							score: _dot(queryVector, entry.vector)
						});
					}
				}
			}
			if (onProgress) {
				onProgress(++done, itemIDs.length);
			}
		}

		hits.sort((a, b) => b.score - a.score);
		return hits.slice(0, limit);
	};

	/**
	 * Drop an item's index, so the next search rebuilds it.
	 *
	 * @param {Integer} attachmentID
	 */
	this.clear = async function (attachmentID) {
		let attachment = await Zotero.Items.getAsync(attachmentID);
		if (!attachment) {
			return;
		}
		try {
			await IOUtils.remove(_cachePath(attachment));
		}
		catch (e) {
			if (e.name !== 'NotFoundError') {
				Zotero.logError(e);
			}
		}
	};

	function _cachePath(attachment) {
		return PathUtils.join(
			Zotero.Attachments.getStorageDirectory(attachment).path,
			CACHE_FILE_NAME
		);
	}

	function _normalize(vector) {
		let sum = 0;
		for (let value of vector) {
			sum += value * value;
		}
		let length = Math.sqrt(sum) || 1;
		let out = new Float32Array(vector.length);
		for (let i = 0; i < vector.length; i++) {
			out[i] = vector[i] / length;
		}
		return out;
	}

	function _dot(a, b) {
		if (a.length !== b.length) {
			return -1;
		}
		let sum = 0;
		for (let i = 0; i < a.length; i++) {
			sum += a[i] * b[i];
		}
		return sum;
	}

	/**
	 * A cheap content hash, only ever compared against itself.
	 *
	 * FNV-1a rather than a real digest: this decides whether to spend money
	 * re-embedding, not whether to trust anything, and a cryptographic hash of a
	 * megabyte of text on every open would cost more than it saves.
	 */
	function _hash(text) {
		let hash = 0x811c9dc5;
		for (let i = 0; i < text.length; i++) {
			hash ^= text.charCodeAt(i);
			hash = Math.imul(hash, 0x01000193);
		}
		return (hash >>> 0).toString(16) + ':' + text.length;
	}

	/**
	 * Write the pack: a JSON header describing the chunks, then the vectors as
	 * one contiguous Float32 block.
	 *
	 * The vectors are kept out of the JSON deliberately -- a thousand floats
	 * serialized as decimal text is several times the size of the same floats as
	 * bytes, and every one of them would be reparsed on read.
	 */
	async function _write(attachment, { model, sourceHash, chunks }) {
		let dims = chunks[0].vector.length;
		let header = JSON.stringify({
			model,
			sourceHash,
			dims,
			chunks: chunks.map(c => ({ text: c.text, page: c.page }))
		});
		let headerBytes = new TextEncoder().encode(header);

		let bytes = new Uint8Array(12 + headerBytes.length + chunks.length * dims * 4);
		let view = new DataView(bytes.buffer);
		view.setUint32(0, MAGIC);
		view.setUint32(4, FORMAT_VERSION);
		view.setUint32(8, headerBytes.length);
		bytes.set(headerBytes, 12);

		// Written a float at a time, explicitly little-endian, rather than by
		// copying the Float32Array's bytes: that copy would inherit the platform's
		// endianness while the reader always decodes little-endian, so a cache
		// written on a big-endian machine would read back as noise
		let offset = 12 + headerBytes.length;
		for (let entry of chunks) {
			for (let i = 0; i < dims; i++) {
				view.setFloat32(offset + i * 4, entry.vector[i], true);
			}
			offset += dims * 4;
		}

		let path = _cachePath(attachment);
		await Zotero.File.createDirectoryIfMissingAsync(PathUtils.parent(path));
		await IOUtils.write(path, bytes, { tmpPath: `${path}.tmp` });
	}

	async function _read(attachment) {
		let bytes;
		try {
			bytes = await IOUtils.read(_cachePath(attachment));
		}
		catch (e) {
			if (e.name !== 'NotFoundError') {
				Zotero.logError(e);
			}
			return null;
		}

		try {
			let view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
			if (bytes.byteLength < 12
					|| view.getUint32(0) !== MAGIC
					|| view.getUint32(4) !== FORMAT_VERSION) {
				return null;
			}
			let headerLength = view.getUint32(8);
			let header = JSON.parse(
				new TextDecoder().decode(bytes.subarray(12, 12 + headerLength))
			);

			let offset = 12 + headerLength;
			let chunks = header.chunks.map((c) => {
				let vector = new Float32Array(header.dims);
				for (let i = 0; i < header.dims; i++) {
					vector[i] = view.getFloat32(offset + i * 4, true);
				}
				offset += header.dims * 4;
				return { text: c.text, page: c.page, vector };
			});
			return { model: header.model, sourceHash: header.sourceHash, chunks };
		}
		catch (e) {
			// A truncated or hand-edited cache is regenerable, so losing it costs
			// only the re-embedding
			Zotero.debug('AI: embedding cache unreadable; it will be rebuilt', 2);
			Zotero.logError(e);
			return null;
		}
	}
};
