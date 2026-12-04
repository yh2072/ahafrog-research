"use strict";

describe("Ahafrog.AI.Coding.Extensions", function () {
	var Extensions, serverDir;

	before(function () {
		Extensions = Ahafrog.AI.Coding.Extensions;
	});

	beforeEach(async function () {
		serverDir = PathUtils.join(await getTempDirectory(), 'server');
		await IOUtils.makeDirectory(serverDir);
	});

	afterEach(function () {
		sinon.restore();
	});

	async function readStatus() {
		return IOUtils.readJSON(Extensions.statusPath(serverDir));
	}

	// The smallest VSIX the server's CLI accepts: a manifest under extension/
	async function fakeVSIX(ext) {
		let [publisher, name] = ext.id.split('.');
		let dir = await getTempDirectory();
		let path = PathUtils.join(dir, ext.id + '.vsix');
		let manifest = PathUtils.join(dir, 'package.json');
		await IOUtils.writeJSON(manifest, {
			name, publisher, version: ext.version, engines: { vscode: '^1.70.0' }
		});
		let zw = Cc['@mozilla.org/zipwriter;1'].createInstance(Ci.nsIZipWriter);
		// PR_RDWR | PR_CREATE_FILE | PR_TRUNCATE
		zw.open(Zotero.File.pathToFile(path), 0x04 | 0x08 | 0x20);
		zw.addEntryFile('extension/package.json', Ci.nsIZipWriter.COMPRESSION_DEFAULT,
			Zotero.File.pathToFile(manifest), false);
		zw.close();
		return path;
	}

	it("should name the server's folder the way the shell does when run from source", async function () {
		let shell = await getTempDirectory();
		await IOUtils.writeJSON(PathUtils.join(shell, 'product.json'), { serverDataFolderName: '.ahafrog-research-server' });
		let dir = await Extensions.serverDataDir(shell);
		assert.equal(PathUtils.filename(dir), '.ahafrog-research-server-dev');
	});

	it("should count an installed extension of any version as present", async function () {
		await IOUtils.makeDirectory(PathUtils.join(serverDir, 'extensions'));
		await IOUtils.writeJSON(PathUtils.join(serverDir, 'extensions', 'extensions.json'), [
			{ identifier: { id: 'ms-python.python' }, version: '2099.1.0' },
		]);
		let missing = (await Extensions.missing(serverDir)).map(e => e.id);
		assert.notInclude(missing, 'ms-python.python');
		assert.include(missing, 'ms-toolsai.jupyter');
	});

	describe("#writeMachineSettings()", function () {
		var path;

		beforeEach(function () {
			path = PathUtils.join(serverDir, 'data', 'Machine', 'settings.json');
			sinon.stub(Extensions, 'findConda').resolves('/opt/anaconda3/bin/conda');
		});

		it("should name conda when there are no machine settings", async function () {
			assert.isTrue(await Extensions.writeMachineSettings(serverDir));
			assert.equal((await IOUtils.readJSON(path))['python.condaPath'], '/opt/anaconda3/bin/conda');
		});

		it("should keep settings changed in the workbench when the file is ours", async function () {
			await Extensions.writeMachineSettings(serverDir);
			let settings = await IOUtils.readJSON(path);
			settings['python.terminal.activateEnvironment'] = false;
			await IOUtils.writeJSON(path, settings);

			await Extensions.writeMachineSettings(serverDir);
			settings = await IOUtils.readJSON(path);
			assert.isFalse(settings['python.terminal.activateEnvironment']);
			assert.equal(settings['python.condaPath'], '/opt/anaconda3/bin/conda');
		});

		it("should leave the researcher's own machine settings alone", async function () {
			await IOUtils.makeDirectory(PathUtils.parent(path), { createAncestors: true });
			let own = '{ "python.condaPath": "/somewhere/conda" }';
			await IOUtils.writeUTF8(path, own);
			assert.isFalse(await Extensions.writeMachineSettings(serverDir));
			assert.equal(await IOUtils.readUTF8(path), own);
		});
	});

	it("should say it is offline instead of leaving the kernel list empty", async function () {
		sinon.stub(Zotero.HTTP, 'download').rejects(new Zotero.HTTP.BrowserOfflineException());
		let ok = await Extensions.ensure({ nodeBin: '/nonexistent', serverMain: '/nonexistent', serverDir });
		assert.isFalse(ok);
		let status = await readStatus();
		assert.equal(status.state, 'failed');
		assert.equal(status.error, 'offline');
	});

	it("should refuse a download that does not match its checksum", async function () {
		sinon.stub(Zotero.HTTP, 'download').callsFake(async (url, path) => {
			await IOUtils.writeUTF8(path, 'not the extension');
		});
		assert.isFalse(await Extensions.ensure({ nodeBin: '/nonexistent', serverMain: '/nonexistent', serverDir }));
		let status = await readStatus();
		assert.equal(status.state, 'failed');
		assert.match(status.error, /checksum/);
		let cache = await IOUtils.getChildren(PathUtils.join(serverDir, 'ahafrog-vsix'));
		assert.lengthOf(cache, 0, 'nothing half-downloaded is kept');
	});

	it("should install with the server's own CLI into its folder", async function () {
		this.timeout(60000);
		let script = Ahafrog.AI.Coding.Server.getServerScriptPath();
		if (!script) {
			this.skip();
		}
		let codingRoot = PathUtils.parent(PathUtils.parent(script));
		let serverMain = PathUtils.join(codingRoot, 'out', 'server-main.js');
		let nodeBin = await Ahafrog.AI.Coding.Server._resolveNode(codingRoot);
		if (!nodeBin || !(await IOUtils.exists(serverMain))) {
			this.skip();
		}
		let vsix = {};
		for (let ext of Extensions.PYTHON_EXTENSIONS) {
			vsix[ext.id] = await fakeVSIX(ext);
		}
		sinon.stub(Extensions, '_fetch').callsFake(async ext => vsix[ext.id]);

		assert.isTrue(await Extensions.ensure({ nodeBin, serverMain, serverDir }));
		assert.lengthOf(await Extensions.missing(serverDir), 0);
		assert.equal((await readStatus()).state, 'ready');

		// Nothing left to do the second time
		Extensions._fetch.resetHistory();
		assert.isTrue(await Extensions.ensure({ nodeBin, serverMain, serverDir }));
		assert.equal(Extensions._fetch.callCount, 0);
	});
});
