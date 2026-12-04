"use strict";

// shell/out is ignored by git and rewritten by a rebuild; AhaFrog's changes to
// it are recorded in features/experiment/coding/shell-patches and put back by
// scripts/apply-shell-patches.mjs. This fails when out/ and that record
// disagree -- a patch made in out/ and not recorded, or one a rebuild wiped.
describe("Coding shell patches", function () {
	const CODING = 'features/experiment/coding';
	var manifest;

	var root = () => Services.dirsvc.get('CurWorkD', Ci.nsIFile).path;
	var path = rel => PathUtils.join(root(), ...rel.split('/'));
	var read = rel => Zotero.File.getContentsAsync(path(rel));

	before(async function () {
		manifest = JSON.parse(await read(CODING + '/shell-patches/patches.json'));
	});

	it("records every file of ours under out/vs/ahafrog", async function () {
		let dir = path(CODING + '/shell/out/vs/ahafrog');
		let found = [];
		let walk = async (d, prefix) => {
			for (let child of await IOUtils.getChildren(d)) {
				let name = PathUtils.filename(child);
				if (name.startsWith('.')) {
					continue;
				}
				if ((await IOUtils.stat(child)).type == 'directory') {
					await walk(child, prefix + name + '/');
				}
				else {
					found.push(prefix + name);
				}
			}
		};
		await walk(dir, 'out/vs/ahafrog/');
		assert.sameMembers(manifest.owned, found);
	});

	it("matches out/ file for file", async function () {
		for (let rel of [...manifest.owned, ...manifest.snapshots]) {
			let recorded = await IOUtils.read(path(CODING + '/shell-patches/files/' + rel));
			let current = await IOUtils.read(path(CODING + '/shell/' + rel));
			assert.isTrue(recorded.length == current.length && recorded.every((b, i) => b == current[i]), rel);
		}
	});

	it("has every edit in place, each placeable on the file as built", async function () {
		assert.isAbove(manifest.edits.length, 0);
		for (let edit of manifest.edits) {
			let text = await read(CODING + '/shell/' + edit.file);
			assert.equal(text.split(edit.replace).length - 1, 1, `${edit.file}: ${edit.why}`);
			// What the edit would be applied to: this file with the edit undone
			let built = text.replace(edit.replace, edit.find);
			assert.equal(built.split(edit.find).length - 1, 1, `${edit.file}: find is ambiguous`);
		}
	});

	// The model API key reaches the coding server in its environment, and
	// every process the server spawns would inherit it -- the pty host behind
	// the integrated terminal among them, where `env | grep AHAFROG` would
	// print it. The shell takes the key out of process.env while it starts up;
	// these are the things that have to stay true for that to work.
	it("takes the AI key out of the environment a terminal would inherit", async function () {
		let rel = 'out/vs/workbench/contrib/void/node/sendLLMMessageChannel.js';
		assert.include(manifest.snapshots, rel);
		let text = await read(CODING + '/shell/' + rel);
		assert.include(text, 'delete process.env.AHAFROG_AI_API_KEY;',
			'the key is left in the environment for children to inherit');
		// Touched exactly twice: read once at module scope, deleted once. A
		// third mention would mean something reads it per request, which only
		// works if the key stays in the environment
		assert.equal(text.split('process.env.AHAFROG_AI_API_KEY').length - 1, 2,
			'the key should be read once and deleted once, nothing more');

		// And the premise the timing rests on. A static import runs the module
		// body as the server starts, before a terminal can exist; made lazy,
		// the delete would happen too late to matter
		let services = await read(CODING + '/shell/out/vs/server/node/serverServices.js');
		assert.match(services,
			/^import \{ LLMMessageChannel \} from '[^']*sendLLMMessageChannel\.js';$/m,
			'a lazy import would run the delete too late to matter');
	});

	it("keeps the chat's agent hand-overs among them", function () {
		let files = new Set(manifest.edits.map(e => e.file));
		for (let rel of [
			'out/vs/workbench/contrib/void/browser/chatThreadService.js',
			'out/vs/workbench/contrib/void/browser/toolsService.js',
			'out/vs/workbench/contrib/void/browser/react/out/sidebar-tsx/index.js',
		]) {
			assert.isTrue(files.has(rel), rel);
		}
		assert.include(manifest.snapshots, 'out/vs/server/node/webClientServer.js');
		assert.include(manifest.owned, 'out/vs/ahafrog/agentChat.js');
	});
});
