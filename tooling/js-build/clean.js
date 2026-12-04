'use strict';

const path = require('path');
const fs = require('fs-extra');
const { onError } = require('./utils');
const {
	ROOT, BUILD_DIR, READER_DIR, DOCUMENT_WORKER_DIR, NOTE_EDITOR_DIR
} = require('./paths');

async function getClean(source) {
	await fs.remove(source);
}

module.exports = getClean;

if (require.main === module) {
	(async () => {
		try {
			await getClean(BUILD_DIR);
			await getClean(path.join(ROOT, '.signatures.json'));
			await getClean(path.join(READER_DIR, 'build'));
			await getClean(path.join(DOCUMENT_WORKER_DIR, 'build'));
			await getClean(path.join(NOTE_EDITOR_DIR, 'build'));
		} catch (err) {
			process.exitCode = 1;
			global.isError = true;
			onError(err);
		}
	})();
}
