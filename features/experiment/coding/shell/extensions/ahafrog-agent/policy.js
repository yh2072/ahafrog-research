// Which of the agent's permission requests the chat answers itself.
//
// The researcher's rule: changes to files in the project folder go ahead
// without asking; commands, and anything outside the folder, are asked about
// every time. So a request is answered yes here only when the call does
// nothing but write files (the adapter's editsOf) and every one of those
// files is inside the project folder -- after symlinks, so a link in the
// project that points elsewhere does not carry a write out of it.
//
// No Node modules here: the app's tests load this file as it is. The runner
// passes in how to resolve a path on disk.

'use strict';

// "/a/b/../c/./d" -> "/a/c/d"; relative paths are taken from `base`
function normalize(p, base) {
	let parts = [];
	let full = String(p).startsWith('/') ? String(p) : String(base).replace(/\/+$/, '') + '/' + p;
	for (let part of full.split('/')) {
		if (!part || part == '.') {
			continue;
		}
		if (part == '..') {
			parts.pop();
		}
		else {
			parts.push(part);
		}
	}
	return '/' + parts.join('/');
}

function inside(root, file) {
	return file == root || file.startsWith(root.replace(/\/+$/, '') + '/');
}

/**
 * @param {Object} options
 * @param {String[]|null} options.paths - the files the call writes, or null
 *     when it does anything other than write files
 * @param {String} options.cwd - the project folder
 * @param {Function} [options.realpath] - (path) => the path with symlinks
 *     resolved, for a path that may not exist yet
 * @return {Boolean} true to allow without asking
 */
function autoAllow({ paths, cwd, realpath = p => p }) {
	if (!Array.isArray(paths) || !paths.length || !cwd) {
		return false;
	}
	let root = realpath(normalize(cwd, '/'));
	return paths.every((p) => {
		if (typeof p != 'string' || !p) {
			return false;
		}
		return inside(root, realpath(normalize(p, cwd)));
	});
}

module.exports = { autoAllow, normalize };
