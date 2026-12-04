'use strict';

const path = require('path');

const ROOT = path.resolve(__dirname, '../..');
const BUILD_DIR = path.join(ROOT, 'dist', 'build');

function toBuildRel(repoRelPath) {
	let p = String(repoRelPath).replace(/\\/g, '/');
	if (p.startsWith('platform/')) {
		return p.slice('platform/'.length);
	}
	// Runtime omni.ja expects translators/ and styles/ at the archive root
	// (see schema.js updateBundledFiles), not under packages/.
	if (p === 'packages/translators' || p.startsWith('packages/translators/')) {
		return 'translators' + p.slice('packages/translators'.length);
	}
	if (p === 'packages/styles' || p.startsWith('packages/styles/')) {
		return 'styles' + p.slice('packages/styles'.length);
	}
	return p;
}

function toBuildAbs(repoRelPath) {
	return path.join(BUILD_DIR, toBuildRel(repoRelPath));
}

module.exports = {
	ROOT,
	BUILD_DIR,
	APP_DIR: path.join(ROOT, 'dist', 'app'),
	READER_DIR: path.join(ROOT, 'packages', 'reader'),
	DOCUMENT_WORKER_DIR: path.join(ROOT, 'packages', 'document-worker'),
	NOTE_EDITOR_DIR: path.join(ROOT, 'packages', 'note-editor'),
	BLOCK_ENGINE_DIR: path.join(ROOT, 'packages', 'block-engine'),
	// The note and canvas hosts are npm workspaces of this one directory, so
	// their dependencies (esbuild, blocksuite, lit, ...) are installed here and
	// not in either host -- neither host's own package.json declares any.
	CAPTURE_DIR: path.join(ROOT, 'features', 'capture'),
	AHAFROG_NOTE_HOST_DIR: path.join(ROOT, 'features', 'capture', 'note'),
	CANVAS_HOST_DIR: path.join(ROOT, 'features', 'capture', 'canvas'),
	OFFICE_HOST_DIR: path.join(ROOT, 'features', 'produce', 'office'),
	DRAW_HOST_DIR: path.join(ROOT, 'features', 'produce', 'draw'),
	LATEX_HOST_DIR: path.join(ROOT, 'features', 'produce', 'latex'),
	STYLES_DIR: path.join(ROOT, 'packages', 'styles'),
	TRANSLATORS_DIR: path.join(ROOT, 'packages', 'translators'),
	toBuildRel,
	toBuildAbs,
};
