const path = require('path');
const fs = require('fs-extra');
const crypto = require('crypto');
const util = require('util');
const exec = util.promisify(require('child_process').exec);
const colors = require('colors/safe');
const green = colors.green;
const blue = colors.blue;
const yellow = colors.yellow;
const isWindows = /^win/.test(process.platform);

const { ROOT, BUILD_DIR, toBuildAbs } = require('./paths');
const NODE_ENV = process.env.NODE_ENV;


function onError(err) {
	console.log('\u0007'); //🔔
	console.log(colors.red('Error:'), err);
}

function onSuccess(result) {
	var msg = `${green('Success:')} ${blue(`[${result.action}]`)} ${result.count} files processed`;
	if (result.totalCount) {
		msg += ` | ${result.totalCount} checked`;
	}

	msg += ` [${yellow(`${result.processingTime.toFixed(2)}ms`)}]`;

	console.log(msg);
}

function onProgress(sourcefile, outfile, operation) {
	if ('isError' in global && global.isError) {
		return;
	}
	if (NODE_ENV === 'debug' && outfile) {
		console.log(`${colors.blue(`[${operation}]`)} ${sourcefile} -> ${outfile}`);
	}
	else {
		console.log(`${colors.blue(`[${operation}]`)} ${sourcefile}`);
	}
}

async function getSignatures() {
	let signaturesFile = path.resolve(ROOT, '.signatures.json');
	var signatures = {};
	try {
		signatures = await fs.readJson(signaturesFile);
	}
	catch (_) {
		// if signatures files doesn't exist, return empty object instead
	}
	return signatures;
}

async function writeSignatures(signatures) {
	let signaturesFile = path.resolve(ROOT, '.signatures.json');
	NODE_ENV == 'debug' && console.log('writing signatures to .signatures.json');
	await fs.outputJson(signaturesFile, signatures);
}


async function recursivelyRemoveEmptyDirsUp(dirsSeen, invalidDirsCount = 0, removedDirsCount = 0) {
	const newDirsSeen = new Set();
	for (let dir of dirsSeen) {
		try {
			// check if dir from signatures exists in source
			await fs.access(dir, fs.constants.F_OK);
		}
		catch (_) {
			invalidDirsCount++;
			NODE_ENV == 'debug' && console.log(`Dir ${dir} found in signatures but not in src, deleting from build`);
			try {
				await fs.remove(toBuildAbs(dir));
				const parentDir = path.dirname(dir);
				if (!dirsSeen.has(parentDir) && parentDir !== ROOT) {
					newDirsSeen.add(path.dirname(dir));
				}
				removedDirsCount++;
			}
			catch (_) {
				// dir wasn't in the build either
			}
		}
	}
	if (newDirsSeen.size) {
		return recursivelyRemoveEmptyDirsUp(newDirsSeen, invalidDirsCount, removedDirsCount);
	}
	return { invalidDirsCount, removedDirsCount };
}

async function cleanUp(signatures) {
	const t1 = Date.now();
	let dirsSeen = new Set();
	var removedCount = 0, invalidCount = 0;

	for (let f of Object.keys(signatures)) {
		let dir = path.dirname(f);
		dirsSeen.add(dir);
		try {
			// check if file from signatures exists in source
			await fs.access(f, fs.constants.F_OK);
		}
		catch (_) {
			invalidCount++;
			NODE_ENV == 'debug' && console.log(`File ${f} found in signatures but not in src, deleting from build`);
			try {
				await fs.remove(toBuildAbs(f));
				removedCount++;
			}
			catch (_) {
				// file wasn't in the build either
			}
			delete signatures[f];
		}
	}

	const { invalidDirsCount, removedDirsCount } = await recursivelyRemoveEmptyDirsUp(dirsSeen);
	invalidCount += invalidDirsCount;
	removedCount += removedDirsCount;

	const t2 = Date.now();
	return {
		action: 'cleanup',
		count: removedCount,
		totalCount: invalidCount,
		processingTime: t2 - t1
	};
}

async function getFileSignature(file) {
	let stats = await fs.stat(file);
	return {
		mode: stats.mode,
		mtime: stats.mtimeMs || stats.mtime.getTime(),
		isDirectory: stats.isDirectory(),
		isFile: stats.isFile()
	};
}

// Directories that never contribute to a module's source signature
const MODULE_SIGNATURE_IGNORED_DIRS = new Set([
	'node_modules', 'build', 'dist', 'tmp', '.git', 'coverage'
]);

/**
 * Recursively list a built-from-source module's own files, skipping dependency and
 * output directories. Returns paths relative to `modulePath`, sorted, so the result is
 * stable across runs and platforms.
 *
 * @param {string} modulePath -- absolute path to the module directory
 * @return {Promise<string[]>}
 */
async function listModuleSourceFiles(modulePath) {
	const found = [];
	async function walk(dir) {
		const entries = await fs.readdir(dir, { withFileTypes: true });
		for (const entry of entries) {
			if (entry.isDirectory()) {
				if (!MODULE_SIGNATURE_IGNORED_DIRS.has(entry.name)) {
					await walk(path.join(dir, entry.name));
				}
			}
			else if (entry.isFile()) {
				found.push(path.relative(modulePath, path.join(dir, entry.name)));
			}
		}
	}
	await walk(modulePath);
	return found.sort();
}

/**
 * Compute a cache key for a module that is built from source (note-editor, reader,
 * document-worker).
 *
 * Upstream Zotero used the module's git commit hash for this. This checkout has no git
 * metadata, so the key has to come from the source tree itself. The caller compares the
 * returned value against the previously stored one with `!==` and rebuilds when they
 * differ, so any string that changes whenever the module's sources change will work.
 *
 * Available: `listModuleSourceFiles(modulePath)` above, `getFileSignature(file)` (mode +
 * mtime + type), `fs` (fs-extra), `path`, and `require('crypto')` for hashing.
 *
 * @param {string} modulePath -- absolute path to the module directory
 * @return {Promise<string>}
 */
async function getModuleSignature(modulePath) {
	let files = await listModuleSourceFiles(modulePath);
	let hash = crypto.createHash('sha256');
	for (let file of files) {
		let stats = await fs.stat(path.join(modulePath, file));
		// Normalize the separator so a checkout signs the same way on Windows as on
		// POSIX, and use NUL as the field separator since paths can't contain it
		let key = file.split(path.sep).join('/');
		hash.update(`${key}\0${stats.mtimeMs}\0${stats.size}\n`);
	}
	return hash.digest('hex');
}

/**
 * Report which of a module's own nested submodules aren't checked out.
 *
 * These directories exist but are empty in a working copy assembled from GitHub zip
 * downloads, which don't carry submodule contents. Building the module would fail with
 * unresolved imports, so callers skip it instead and produce an app without that
 * component rather than no app at all.
 *
 * @param {string} modulePath -- absolute path to the module directory
 * @param {string[]} relativePaths -- submodule paths relative to modulePath
 * @return {Promise<string[]>} the subset of relativePaths that are missing or empty
 */
async function findEmptySubmodules(modulePath, relativePaths) {
	let empty = [];
	for (let relativePath of relativePaths) {
		let entries = await fs.readdir(path.join(modulePath, relativePath)).catch(() => []);
		if (!entries.length) {
			empty.push(relativePath);
		}
	}
	return empty;
}

// npm ci and webpack are chatty; the default 1MB exec buffer overflows on a cold build
const MODULE_EXEC_MAX_BUFFER = 64 * 1024 * 1024;

/**
 * Run a command inside a built-from-source module.
 *
 * @param {string} command
 * @param {string} modulePath -- absolute path to the module directory
 */
async function execInModule(command, modulePath) {
	return exec(command, { cwd: modulePath, maxBuffer: MODULE_EXEC_MAX_BUFFER });
}

/**
 * Install a module's dependencies, skipping the install when node_modules is already
 * present and the lockfile hasn't moved since it was installed.
 *
 * The build signature alone can't drive this: editing a source file must trigger a
 * rebuild but not a reinstall, while touching package-lock.json must trigger both.
 *
 * @param {string} modulePath -- absolute path to the module directory
 * @param {string|null} lastLockSignature -- value returned by the previous install
 * @return {Promise<string|null>} signature to store for the next run
 */
// One install per directory per process. build.js runs every module task in a
// single Promise.all, and two of them (the note host and the canvas host) share
// one dependency tree at features/capture -- so without this they would both
// start `npm ci` in the same directory at the same time, which deletes and
// repopulates node_modules underneath each other.
//
// Deduped on the path rather than serialized: the second caller wants the same
// install, not a second one. If the first caller found the tree already current
// and skipped, the second gets that answer too -- correct, because they are
// asking about the same lockfile, and the first caller verified it.
//
// Only held while in flight. Both callers are inside the same Promise.all, so
// the second always arrives before the first settles and still shares it; but
// dropping it afterwards means watch.js, which lives for hours and runs these
// tasks again on every change, can still notice a lockfile edited meanwhile.
const inFlightInstalls = new Map();

async function installModuleDeps(modulePath, lastLockSignature) {
	let key = path.resolve(modulePath);
	let pending = inFlightInstalls.get(key);
	if (!pending) {
		pending = _installModuleDeps(modulePath, lastLockSignature)
			.finally(() => inFlightInstalls.delete(key));
		inFlightInstalls.set(key, pending);
	}
	return pending;
}

/**
 * Cheap identity of a directory's package-lock.json, or null if it has none.
 *
 * Exported so a module whose dependencies are installed somewhere else -- the
 * capture hosts, whose tree is at features/capture -- can fold that other
 * directory's lockfile into its own build signature. getModuleSignature() only
 * walks the module itself, so without this a lockfile change alone would
 * neither rebuild nor reinstall.
 *
 * @param {string} modulePath -- absolute path to the directory holding the lockfile
 * @return {Promise<string|null>}
 */
async function lockFileSignature(modulePath) {
	let lockFile = path.join(modulePath, 'package-lock.json');
	if (!(await fs.pathExists(lockFile))) {
		return null;
	}
	let stats = await fs.stat(lockFile);
	return `${stats.mtimeMs}-${stats.size}`;
}

async function _installModuleDeps(modulePath, lastLockSignature) {
	let lockSignature = await lockFileSignature(modulePath);
	let hasDeps = await fs.pathExists(path.join(modulePath, 'node_modules'));
	if (!hasDeps || lockSignature !== lastLockSignature) {
		await execInModule('npm ci', modulePath);
	}
	return lockSignature;
}

function compareSignatures(a, b) {
	return typeof a === 'object'
	&& typeof b === 'object'
	&& a !== null
	&& b !== null
	&& ['mode', 'mtime', 'isDirectory', 'isFile'].reduce((acc, k) => {
		return acc ? k in a && k in b && a[k] == b[k] : false;
	}, true);
}

function getPathRelativeTo(f, dirName) {
	return path.relative(path.join(ROOT, dirName), path.join(ROOT, f));
}

const formatDirsForMatcher = (dirs) => {
	return dirs.length > 1 ? `{${dirs.join(',')}}` : dirs[0];
};

function comparePaths(actualPath, testedPath) {
	// compare paths after normalizing os-specific path separator
	return path.normalize(actualPath) === path.normalize(testedPath);
}

function debounce(func, timeout = 200) {
	let timer;
	return (...args) => {
		clearTimeout(timer);
		timer = setTimeout(() => func.apply(this, args), timeout);
	};
}

const envCheckTrue = env => !!(env && (parseInt(env) || env === true || env === "true"));


module.exports = {
	ROOT,
	cleanUp,
	comparePaths,
	compareSignatures,
	debounce,
	envCheckTrue,
	execInModule,
	findEmptySubmodules,
	formatDirsForMatcher,
	getFileSignature,
	getModuleSignature,
	getPathRelativeTo,
	getSignatures,
	installModuleDeps,
	listModuleSourceFiles,
	lockFileSignature,
	isWindows,
	onError,
	onProgress,
	onSuccess,
	writeSignatures,
};
