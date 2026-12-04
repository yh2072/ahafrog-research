"use strict";
// One source image, three platforms.
//
// The generator had been writing to app/ since before Phase 1 moved it under
// dist/, so AppIcon.icns had never once been produced -- the build said
// "AppIcon.icns missing" on every run and nobody chased it. The Windows branch
// had a quieter version of the same failure: without ImageMagick it skipped the
// icon and said so in passing, so a Windows build shipped whatever was there
// before.

describe("ahafrog application icons", function () {
	var root = null;

	before(function () {
		root = Services.dirsvc.get('CurWorkD', Ci.nsIFile).path;
	});

	var path = function (...parts) {
		return PathUtils.join(root, ...parts);
	};

	var bytes = async function (...parts) {
		return IOUtils.read(path(...parts));
	};

	it("has the brand mark as its single source", async function () {
		let src = await bytes('platform', 'assets', 'icon.png');
		assert.isAbove(src.length, 1000, 'the source icon is missing or empty');
		// PNG magic -- a truncated source would still have a length
		assert.deepEqual(Array.from(src.slice(0, 4)), [0x89, 0x50, 0x4E, 0x47]);
	});

	it("produces the macOS icon the packaged app asks for", async function () {
		assert.isTrue(await IOUtils.exists(path('dist', 'app', 'mac', 'AppIcon.icns')),
			'AppIcon.icns is missing -- the build warns about this and carries on');
		let icns = await bytes('dist', 'app', 'mac', 'AppIcon.icns');
		// 'icns' magic, then the total length as a big-endian u32
		assert.equal(String.fromCharCode(...icns.slice(0, 4)), 'icns');
		let declared = new DataView(icns.buffer, icns.byteOffset).getUint32(4);
		assert.equal(declared, icns.length, 'the icns length header disagrees with the file');
	});

	it("produces every Linux size", async function () {
		for (let size of [32, 64, 128]) {
			let png = await bytes('dist', 'app', 'linux', 'icons', `icon${size}.png`);
			let view = new DataView(png.buffer, png.byteOffset);
			// IHDR is the first chunk: width and height at 16 and 20
			assert.equal(view.getUint32(16), size, `icon${size}.png is not ${size}px wide`);
			assert.equal(view.getUint32(20), size, `icon${size}.png is not ${size}px tall`);
		}
	});

	it("produces a Windows icon without needing ImageMagick", async function () {
		let ico = await bytes('dist', 'app', 'win', 'AhaFrog-Research.ico');
		let view = new DataView(ico.buffer, ico.byteOffset);
		assert.equal(view.getUint16(0, true), 0, 'ICONDIR reserved must be 0');
		assert.equal(view.getUint16(2, true), 1, 'type 1 is an icon');
		let count = view.getUint16(4, true);
		assert.isAtLeast(count, 4, 'too few sizes to look right at every scale');

		// Every entry must point at real PNG bytes whose dimensions match what
		// the directory claims -- a container that merely exists is not enough
		let offset = 6;
		for (let i = 0; i < count; i++) {
			let declaredW = ico[offset] || 256;
			let declaredH = ico[offset + 1] || 256;
			let size = view.getUint32(offset + 8, true);
			let at = view.getUint32(offset + 12, true);
			offset += 16;

			assert.isAtMost(at + size, ico.length,
				`entry ${i} points past the end of the file`);
			let payload = ico.slice(at, at + size);
			assert.deepEqual(Array.from(payload.slice(0, 4)), [0x89, 0x50, 0x4E, 0x47],
				`entry ${i} is not PNG data`);
			let pv = new DataView(payload.buffer, payload.byteOffset);
			assert.equal(pv.getUint32(16), declaredW,
				`entry ${i} says ${declaredW}px wide but the image is not`);
			assert.equal(pv.getUint32(20), declaredH,
				`entry ${i} says ${declaredH}px tall but the image is not`);
		}
	});

	it("keeps the generator pointed at the current layout", async function () {
		let sh = await Zotero.File.getContentsAsync(
			path('platform', 'assets', 'generate-icons.sh'));
		// The bug that hid AppIcon.icns for months: writing to app/ after the
		// reorg had moved it to dist/app/
		assert.notInclude(sh, '"$ROOT/app/',
			'the generator is writing to the pre-reorg app/ path again');
		assert.include(sh, '$ROOT/dist/app/');
		assert.include(sh, 'AhaFrog-Research.app',
			'the staging refresh still names the upstream app');
	});
});

// The in-app icon set, as opposed to the application icon.
//
// "Replace every icon" cannot mean all 785 of them -- most are functional
// glyphs (save, tag, attachment, item types) and turning those into the brand
// mark would destroy the interface rather than unify it. It means the marks
// that stand for the product.
describe("ahafrog in-app branding", function () {
	var root = null;
	var skin = null;

	before(async function () {
		root = Services.dirsvc.get('CurWorkD', Ci.nsIFile).path;
		skin = PathUtils.join(root, 'platform', 'chrome', 'skin', 'default', 'zotero');
	});

	it("carries no Zotero brand mark any more", async function () {
		// These were still on disk long after nothing referenced them, which
		// reads to the next person as "still in use"
		for (let name of ['zotero.svg', 'zotero-z-32px-australis.svg',
			'zotero-z-32px-australis-mac.svg', 'zotero-z-32px-australis-win.svg',
			'zotero-z-32px-australis-unix.svg']) {
			assert.isFalse(await IOUtils.exists(PathUtils.join(skin, name)),
				`${name} is back -- the upstream brand mark should not be shipping`);
		}
	});

	it("shows our mark where a brand mark is shown on purpose", async function () {
		let about = await Zotero.File.getContentsAsync(PathUtils.join(root,
			'platform', 'chrome', 'content', 'zotero', 'about.xhtml'));
		assert.include(about, 'ahafrog-mark.png',
			'the about window is the one place that exists to show the brand');
		assert.notInclude(about, 'skin/zotero.svg');
		assert.isTrue(await IOUtils.exists(PathUtils.join(skin, 'ahafrog-mark.png')));
	});

	it("keeps the functional glyphs functional", async function () {
		// A guard against reading "replace every icon" literally later on
		// The set lives in subdirectories -- counting one level finds seven and
		// says the interface has been gutted when nothing is wrong
		let count = 0;
		let walk = async (dir) => {
			for (let entry of await IOUtils.getChildren(dir)) {
				let info = await IOUtils.stat(entry);
				if (info.type === 'directory') {
					await walk(entry);
				}
				else if (entry.endsWith('.svg')) {
					count++;
				}
			}
		};
		await walk(skin);
		assert.isAbove(count, 500,
			`the icon set has been gutted (${count} glyphs) -- these are glyphs, not branding`);
	});

	it("derives the integration mark from the brand source", async function () {
		// Shown in the Word/LibreOffice citation list, so it is a brand mark
		let png = await IOUtils.read(PathUtils.join(skin, 'zotero-new-z-16px.png'));
		let view = new DataView(png.buffer, png.byteOffset);
		assert.equal(view.getUint32(16), 16, 'the integration mark must stay 16px');
		assert.equal(view.getUint32(20), 16);
	});
});
