// Turning recorded image placeholders into real engine image blocks.
//
// The adapter cannot do this: addImageBlocks needs the editor's BlockStdScope,
// while the adapter only has the store. So the adapter records what each image
// was (see blocks.ts image records) and this runs once the editor is mounted.
//
// The placeholder is created first and swapped afterwards on purpose -- the
// note renders immediately and fills in, rather than waiting on a round trip
// to chrome for every image before showing anything.

// Static, not dynamic import: the host is a single bundle, and a dynamic
// import here resolved to a chunk that never arrives -- the promise simply
// never settled, so even the catch never ran and hydration stopped dead with
// no error anywhere
import { addSiblingImageBlocks } from '@blocksuite/affine/blocks/image';

import {
	parseImageRecords, serializeImageRecords, imageRequestFrom, inlineDataFrom,
	type ImageRecord,
} from './adapter/blocks.ts';

const META_KEY = 'imageRecords';

type RequestFn = (payload: any) => Promise<{ bytes?: Uint8Array; mimeType?: string; error?: string }>;

type ImportFn = (payload: { dataURL: string }) => Promise<{ attachmentKey?: string; error?: string }>;

function meta(store: any) {
	return store.spaceDoc.getMap('ahafrog-note-meta');
}

function base64ToBytes(base64: string): Uint8Array {
	let binary = atob(base64);
	let out = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) {
		out[i] = binary.charCodeAt(i);
	}
	return out;
}

function extensionFor(mimeType: string): string {
	let known: Record<string, string> = {
		'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif',
		'image/webp': 'webp', 'image/svg+xml': 'svg',
	};
	return known[mimeType] || 'png';
}

/**
 * Replace every recorded image placeholder with a native image block.
 *
 * Records are re-keyed as blocks are replaced: the new block's id is what
 * export will look up, and losing that mapping would lose the source tag.
 *
 * @param std - the editor's BlockStdScope
 * @param store
 * @param request - asks chrome for bytes; resolves with a reason on failure
 * @param onPlaceholderFailed - label a placeholder whose image never arrived
 */
export async function hydrateImages(
	std: any,
	store: any,
	request: RequestFn,
	onPlaceholderFailed?: (blockId: string, reason: string) => void,
	// Just these placeholders -- a card added to an open canvas -- so images
	// already swapped in are not fetched (and re-swapped) again
	onlyIds?: string[]
): Promise<void> {
	let m = meta(store);
	let records = parseImageRecords(m.get(META_KEY));
	let ids = Object.keys(records);
	if (onlyIds) {
		ids = ids.filter(id => onlyIds.includes(id));
	}
	if (!ids.length) {
		return;
	}

	// Sequential: a note with thirty images should not open thirty requests at
	// once, and each swap mutates the same block tree
	for (let blockId of ids) {
		let record = records[blockId];
		let bytes: Uint8Array | null = null;
		let mimeType = 'image/png';

		let inline = inlineDataFrom(record);
		if (inline) {
			bytes = base64ToBytes(inline.base64);
			mimeType = inline.mimeType;
		}
		else {
			let payload = imageRequestFrom(record);
			if (!payload) {
				continue;
			}
			let reply = await request(payload).catch(e => ({ error: String(e?.message || e) }));
			if (!reply || reply.error || !reply.bytes) {
				onPlaceholderFailed?.(blockId, (reply && reply.error) || 'failed');
				continue;
			}
			bytes = reply.bytes instanceof Uint8Array ? reply.bytes : new Uint8Array(reply.bytes);
			mimeType = reply.mimeType || mimeType;
		}

		let newId: string | null = null;
		try {
			newId = await swapInNativeImage(std, store, blockId, bytes, mimeType, record.caption || '');
		}
		catch (e: any) {
			// Swallowing this cost real debugging time once: a wrong import
			// made every swap fail silently and look like "images just don't
			// appear". Report it, keep the placeholder.
			onPlaceholderFailed?.(blockId, 'swap-failed: ' + String(e?.message || e));
			continue;
		}
		if (!newId) {
			onPlaceholderFailed?.(blockId, 'swap-returned-nothing');
			continue;
		}
		if (newId) {
			// Re-key: export reads the record by the block id it finds
			delete records[blockId];
			records[newId] = record;
			m.set(META_KEY, serializeImageRecords(records));
		}
	}
}

/**
 * Put a native image block where the placeholder is, then remove it.
 *
 * @return the new block's id, or null when the swap could not happen
 */
async function swapInNativeImage(
	std: any,
	store: any,
	placeholderId: string,
	bytes: Uint8Array,
	mimeType: string,
	caption = ''
): Promise<string | null> {
	let placeholder = store.getBlock?.(placeholderId);
	let model = placeholder?.model || placeholder;
	if (!model) {
		return null;
	}

	// Anchored on the placeholder rather than computed from a parent index:
	// the engine re-exports addSiblingImageBlocks (addImageBlocks is internal),
	// and inserting relative to a known block keeps document position exact
	let file = new File([bytes as any], `image.${extensionFor(mimeType)}`, { type: mimeType });
	let ids: string[] = await addSiblingImageBlocks(std, [file], model, 'after');
	if (!ids?.length) {
		return null;
	}

	// Only once the image is really in place -- a failed insert must leave the
	// placeholder rather than blank the block out
	store.deleteBlock(model);
	// The caption the note was saved with, under the image again
	if (caption) {
		let image = store.getBlock?.(ids[0])?.model;
		if (image) {
			store.updateBlock(image, { caption });
		}
	}
	return ids[0];
}

/**
 * The record for a placeholder, for callers that need to relabel it.
 */
export function recordFor(store: any, blockId: string): ImageRecord | null {
	return parseImageRecords(meta(store).get(META_KEY))[blockId] || null;
}

// --- Capturing images the user just inserted -------------------------------
//
// The other direction from hydrateImages. An image the user pastes or drops
// becomes a native affine:image block whose bytes live in the workspace blob
// store -- which is in memory, and which nothing persists. The ydoc keeps only
// the sourceId, so on reopen that id points at nothing.
//
// Worse, exportHtml has no case for a native affine:image (it is not in the
// adapter's NATIVE set and has no record), so the block does not reach the
// note HTML at all -- and because the HTML is then byte-identical to before,
// flushSave's unchanged-guard skips the save entirely and even the ydoc is
// never written.
//
// So every new image has to become a Zotero embedded-image attachment before
// the save. Once it has a record it is indistinguishable from an image that
// arrived via HTML: export writes <img data-attachment-key="...">, and the
// next open hydrates it back through the path above.

/**
 * Import every native image block that has no record yet, and record it.
 *
 * Must complete *before* the note HTML is written: an attachment the exported
 * HTML does not reference is erased by Zotero.Notes.removeUnusedEmbeddedImages
 * when the editor closes, so importing without recording is worse than not
 * importing at all.
 *
 * @param store
 * @param importImage - hands bytes to chrome, resolves with an attachment key
 * @param onFailed - an image whose bytes could not be persisted
 * @return whether any record was added (i.e. whether the HTML will now differ)
 */
export async function captureNewImages(
	store: any,
	importImage: ImportFn,
	onFailed?: (blockId: string, reason: string) => void
): Promise<boolean> {
	let m = meta(store);
	let records = parseImageRecords(m.get(META_KEY));
	let models: any[] = store.getModelsByFlavour?.('affine:image') || [];
	let changed = false;

	// Sequential for the same reason hydration is: each import is a round trip
	// to chrome that writes an attachment, and a paste of ten images should not
	// open ten transactions at once
	for (let model of models) {
		if (records[model.id]) {
			continue;
		}
		let sourceId = model.props?.sourceId;
		if (!sourceId) {
			// A block still uploading has no sourceId yet; it will be caught by
			// the next save rather than recorded half-formed
			continue;
		}
		let blob = await store.blobSync?.get(sourceId).catch(() => null);
		if (!blob) {
			onFailed?.(model.id, 'blob-missing for sourceId ' + sourceId);
			continue;
		}
		let dataURL: string;
		try {
			dataURL = await blobToDataURL(blob);
		}
		catch (e: any) {
			onFailed?.(model.id, 'encode-failed: ' + String(e?.message || e));
			continue;
		}
		let reply = await importImage({ dataURL })
			.catch(e => ({ error: String(e?.message || e) }));
		if (!reply || reply.error || !reply.attachmentKey) {
			onFailed?.(model.id, (reply && reply.error) || 'import-failed');
			continue;
		}
		records[model.id] = recordForAttachment(reply.attachmentKey, model);
		changed = true;
	}

	if (changed) {
		m.set(META_KEY, serializeImageRecords(records));
	}
	return changed;
}

/**
 * The source tag to export for a freshly imported image, in the shape the rest
 * of Zotero reads: `<img data-attachment-key=... width=... height=...>`.
 *
 * Bare, not wrapped in a <p>: that is how editorInstance and the legacy editor
 * write embedded images, and the wrap would round-trip back as a real
 * paragraph on the next import.
 */
function recordForAttachment(attachmentKey: string, model: any): ImageRecord {
	let attrs: [string, string][] = [['data-attachment-key', attachmentKey]];
	// Only when the engine actually measured the image -- the schema defaults
	// both to 0, and width="0" would render it invisible everywhere else
	let width = Number(model.props?.width) || 0;
	let height = Number(model.props?.height) || 0;
	if (width > 0 && height > 0) {
		attrs.push(['width', String(Math.round(width))]);
		attrs.push(['height', String(Math.round(height))]);
	}
	return { attrs, wrap: null, caption: model.props?.caption || '' };
}

/**
 * Chrome's _importImage takes a data: URL, so the blob is encoded rather than
 * transferred. Chunked because String.fromCharCode over a multi-megabyte array
 * in one call overflows the argument stack.
 */
async function blobToDataURL(blob: Blob): Promise<string> {
	let bytes = new Uint8Array(await blob.arrayBuffer());
	let binary = '';
	const CHUNK = 0x8000;
	for (let i = 0; i < bytes.length; i += CHUNK) {
		binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
	}
	return `data:${blob.type || 'image/png'};base64,${btoa(binary)}`;
}
