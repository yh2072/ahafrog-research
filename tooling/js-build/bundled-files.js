'use strict';

/**
 * Prepare bundled translators/styles layout for omni.ja:
 * - translators.json index at build root (required by schema.js)
 * - deleted.txt at build root (same as dist/app prepare_build)
 *
 * Source lives in packages/{translators,styles}; toBuildRel maps those to
 * translators/ and styles/ under dist/build.
 */

const fs = require('fs-extra');
const path = require('path');
const { ROOT, BUILD_DIR, TRANSLATORS_DIR } = require('./paths');
const { onSuccess, onError } = require('./utils');

async function prepareBundledFiles() {
	const t1 = Date.now();
	const translatorsSrc = TRANSLATORS_DIR;
	const outJson = path.join(BUILD_DIR, 'translators.json');
	const outDeleted = path.join(BUILD_DIR, 'deleted.txt');

	await fs.ensureDir(BUILD_DIR);

	let index = {};
	let count = 0;
	if (await fs.pathExists(translatorsSrc)) {
		let files = (await fs.readdir(translatorsSrc))
			.filter(fn => fn.endsWith('.js'))
			.sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));

		for (let fn of files) {
			let contents = await fs.readFile(path.join(translatorsSrc, fn), 'utf8');
			let m = contents.match(/^\s*{[\S\s]*?}\s*?[\r\n]/);
			if (!m) {
				throw new Error(`Metadata block not found in ${fn}`);
			}
			let metadata = JSON.parse(m[0]);
			index[metadata.translatorID] = {
				fileName: fn,
				label: metadata.label,
				lastUpdated: metadata.lastUpdated
			};
			count++;
		}

		let deletedSrc = path.join(translatorsSrc, 'deleted.txt');
		if (await fs.pathExists(deletedSrc)) {
			await fs.copy(deletedSrc, outDeleted);
		}
	}

	await fs.writeJson(outJson, index, { spaces: '\t' });

	return {
		action: 'bundled-files',
		count: count + 1,
		totalCount: count + 1,
		processingTime: Date.now() - t1
	};
}

module.exports = prepareBundledFiles;

if (require.main === module) {
	(async () => {
		try {
			onSuccess(await prepareBundledFiles());
		}
		catch (err) {
			process.exitCode = 1;
			onError(err);
		}
	})();
}
