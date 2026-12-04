// The working file is a real .docx / .xlsx / .pptx that Word, Excel,
// PowerPoint, WPS or LibreOffice open directly. The converters in convert/
// carry the common content but not everything Univer knows, so the package
// also carries Univer's own snapshot as one extra part:
//
//   ahafrog/univer.json   { digest, images, snapshot } -- the snapshot's images
//                         replaced by references into:
//   ahafrog/images.bin    each distinct image once, raw bytes, stored
//                         uncompressed; only written when there are images
//   ahafrog/review.json   the document's revisions (chrome's review.js);
//                         only written once there is one
//
// `digest` fingerprints every Office part the converter wrote. On open, a
// matching digest means nobody else has edited the file since we saved it,
// and the snapshot is loaded -- lossless. A different digest means another
// program saved it (Word drops parts it does not know, or rewrites the
// content), so the Office content is the truth and is imported instead.
//
// The part is declared in [Content_Types].xml and linked from _rels/.rels
// with a relationship type of our own; Office ignores both, and without the
// content type Word would call the package corrupt.

import JSZip from 'jszip';

const PART = 'ahafrog/univer.json';
const REL_TYPE = 'https://ahafrog.app/relationships/univer-snapshot';
const REVIEW_PART = 'ahafrog/review.json';
const REVIEW_REL_TYPE = 'https://ahafrog.app/relationships/review';
// The snapshot's images, once each, as raw bytes (see takeImages)
const IMAGES_PART = 'ahafrog/images.bin';
const IMAGES_REL_TYPE = 'https://ahafrog.app/relationships/univer-images';
// What an image's data URL becomes in the stored snapshot
const IMAGE_REF = 'ahafrog-image:';
const DATA_URL = /data:(image\/[\w.+-]+);base64,([A-Za-z0-9+/]+={0,2})/g;
const IMAGE_REF_RE = /ahafrog-image:(\d+)/g;

type ImageIndex = { type: string; offset: number; length: number }[];

/**
 * Lift the data-URL images out of a snapshot's JSON.
 *
 * Univer keeps every image as a base64 data URL, and twice: in `drawings` and
 * again inside the drawing plugin's resource. Left in, that is megabytes of
 * text deflated on every save. Each distinct image is stored once, as bytes,
 * and the JSON keeps a short reference in its place.
 */
function takeImages(json: string) {
	let seen = new Map<string, number>();
	let index: ImageIndex = [];
	let chunks: Uint8Array[] = [];
	let offset = 0;
	let out = json.replace(DATA_URL, (url, type, base64) => {
		let n = seen.get(url);
		if (n === undefined) {
			let bytes = fromBase64(base64);
			n = index.length;
			index.push({ type, offset, length: bytes.length });
			chunks.push(bytes);
			offset += bytes.length;
			seen.set(url, n);
		}
		return IMAGE_REF + n;
	});
	let bytes = new Uint8Array(offset);
	let at = 0;
	for (let c of chunks) {
		bytes.set(c, at);
		at += c.length;
	}
	return { json: out, images: { index, bytes } };
}

/** The reverse of takeImages: each reference back to its data URL. */
function putImages(json: string, index: ImageIndex, blob: Uint8Array) {
	let urls = index.map(({ type, offset, length }) =>
		`data:${type};base64,${toBase64(blob.subarray(offset, offset + length))}`);
	return json.replace(IMAGE_REF_RE, (ref, n) => urls[+n] ?? ref);
}

function fromBase64(base64: string) {
	let binary = atob(base64);
	let bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) {
		bytes[i] = binary.charCodeAt(i);
	}
	return bytes;
}

function toBase64(bytes: Uint8Array) {
	let binary = '';
	// In slices: fromCharCode with a whole image as arguments overflows the stack
	for (let i = 0; i < bytes.length; i += 0x8000) {
		binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000) as any);
	}
	return btoa(binary);
}

// Changes that do not touch the content: the type map and root links are
// where our own part is declared, so they differ by construction
const NOT_CONTENT = new Set(['[Content_Types].xml', '_rels/.rels']);

async function digestOf(zip: JSZip) {
	let names = Object.keys(zip.files)
		.filter(n => !zip.files[n].dir && !n.startsWith('ahafrog/') && !NOT_CONTENT.has(n))
		.sort();
	let parts: Uint8Array[] = [];
	let enc = new TextEncoder();
	for (let name of names) {
		parts.push(enc.encode(name + '\0'));
		parts.push(await zip.files[name].async('uint8array'));
	}
	let total = parts.reduce((n, p) => n + p.length, 0);
	let all = new Uint8Array(total);
	let at = 0;
	for (let p of parts) {
		all.set(p, at);
		at += p.length;
	}
	let hash = new Uint8Array(await crypto.subtle.digest('SHA-256', all));
	return Array.from(hash, b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Add the snapshot to converter output.
 *
 * @param office - bytes from documentToDocx / workbookToXlsx / slidesToPptx
 * @return a package Office opens, carrying the snapshot
 */
export async function pack(office: Uint8Array, snapshot: unknown, review?: string | null) {
	let zip = await JSZip.loadAsync(office);
	let digest = await digestOf(zip);
	let { json, images } = takeImages(JSON.stringify(snapshot));
	zip.file(PART, `{"digest":${JSON.stringify(digest)},"images":${JSON.stringify(images.index)},"snapshot":${json}}`,
		{ createFolders: false });
	let parts: [string, string, string, string][] = [
		[PART, 'application/vnd.ahafrog.univer+json', 'rIdAhafrogUniver', REL_TYPE],
	];
	if (images.bytes.length) {
		// Already-compressed image data: deflating it again costs most of a
		// save and saves almost nothing
		zip.file(IMAGES_PART, images.bytes, { createFolders: false, compression: 'STORE' });
		parts.push([IMAGES_PART, 'application/octet-stream', 'rIdAhafrogImages', IMAGES_REL_TYPE]);
	}
	if (review) {
		// Outside the digest like the snapshot: accepting a revision in this
		// editor is not "edited elsewhere"
		zip.file(REVIEW_PART, review, { createFolders: false });
		parts.push([REVIEW_PART, 'application/vnd.ahafrog.review+json', 'rIdAhafrogReview', REVIEW_REL_TYPE]);
	}

	let types = await zip.file('[Content_Types].xml')!.async('string');
	let rels = await zip.file('_rels/.rels')?.async('string');
	for (let [name, type, id, relType] of parts) {
		if (!types.includes('/' + name)) {
			types = types.replace('</Types>',
				`<Override PartName="/${name}" ContentType="${type}"/></Types>`);
		}
		if (rels && !rels.includes(relType)) {
			rels = rels.replace('</Relationships>',
				`<Relationship Id="${id}" Type="${relType}" Target="${name}"/></Relationships>`);
		}
	}
	zip.file('[Content_Types].xml', types);
	if (rels) {
		zip.file('_rels/.rels', rels);
	}
	return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

/**
 * The snapshot in a package, if the package is still the one we wrote.
 *
 * @return the snapshot, or null when the file has none or was edited elsewhere
 */
export async function unpack(bytes: Uint8Array) {
	let zip: JSZip;
	try {
		zip = await JSZip.loadAsync(bytes);
	}
	catch (e) {
		return null;
	}
	let part = zip.file(PART);
	if (!part) {
		return null;
	}
	try {
		let text = await part.async('string');
		let { digest, images } = JSON.parse(text);
		if (digest !== await digestOf(zip)) {
			return null;
		}
		if (images?.length) {
			let blob = await zip.file(IMAGES_PART)?.async('uint8array');
			if (!blob) {
				return null;
			}
			text = putImages(text, images, blob);
		}
		return JSON.parse(text).snapshot;
	}
	catch (e) {
		return null;
	}
}
