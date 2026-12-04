// list of folders from where .js files are compiled and non-js files are symlinked
const dirs = [
	'platform/chrome',
	'components',
	'platform/defaults',
	'tooling/test',
	'tooling/test/resource/chai',
	'tooling/test/resource/mocha'
];

// list of folders that are symlinked
const symlinkDirs = [
	'platform/chrome/content/zotero/xpcom/rdf',
	'platform/chrome/content/zotero/xpcom/translate/src',
	'packages/styles',
	'packages/translators',
];

// list of folders which are copied to the build folder
const copyDirs = [
	'tooling/test/tests/data'	// browser follows symlinks when loading test data
						// triggering false-positive test results with mismatched URIs
];

// list of files from root folder to symlink
const symlinkFiles = [
	'platform/chrome.manifest',
	// react-virtualized needs to be patched by babel-worker.js, so symlink all files in resource/ except for
	// those. Babel transpilation is still disabled in .babelrc.
	'platform/resource/**/*',
	'!platform/resource/react-virtualized.js',
	// Only include dist directory of singleFile
	// Also do a little bit of manipulation similar to react-virtualized
	'!platform/resource/SingleFile/**/*',
	'platform/resource/SingleFile/lib/**/*',
	'!platform/resource/SingleFile/lib/single-file.js',
	// We only need a couple Ace Editor files
	'!platform/resource/ace/**/*',
	'platform/resource/ace/ace.js',
	// Enable for autocomplete
	//'platform/resource/ace/ext-language_tools.js',
	'platform/resource/ace/ext-searchbox.js',
	'platform/resource/ace/keybinding-emacs.js',
	'platform/resource/ace/keybinding-vim.js',
	'platform/resource/ace/mode-javascript.js',
	'platform/resource/ace/theme-chrome.js',
	'platform/resource/ace/theme-monokai.js',
	'platform/resource/ace/worker-javascript.js',
	// Feed *.idl files are for documentation only
	'!platform/resource/feeds/*.idl',
	'!platform/chrome/skin/default/zotero/**/*.scss',
	'!platform/resource/citeproc_rs_wasm.js',
	'platform/resource/vs/**/*',
	// Patched in babel-worker.js
	'!platform/resource/vs/language/typescript/tsWorker.js',
	'!platform/resource/monacopilot.mjs',
	'!platform/resource/monacopilot-core.mjs',
	'version',
];


// these files will be browserified during the build
const browserifyConfigs = [
	{
		src: 'node_modules/react-select/dist/react-select.cjs.prod.js',
		dest: 'platform/resource/react-select.js',
		config: {
			standalone: 'react-select'
		}
	},
	{
		src: 'node_modules/url/url.js',
		dest: 'platform/resource/url.js',
		config: {
			standalone: 'url'
		}
	},
	{
		src: 'node_modules/sinon/lib/sinon.js',
		dest: 'tooling/test/resource/sinon.js',
		config: {
			standalone: 'sinon'
		}
	},
];

// exclude mask used for js, copy, symlink and sass tasks
const ignoreMask = [
	'**/#*',
	'platform/resource/schema/global/README.md',
	'platform/resource/schema/global/schema.json.gz',
	'platform/resource/schema/global/scripts/*',
	'platform/chrome/content/zotero/xpcom/translate/example/**/*',
	'platform/chrome/content/zotero/xpcom/translate/README.md',
	'platform/chrome/content/zotero/xpcom/utilities/node_modules/**/*',
	'platform/chrome/content/zotero/xpcom/utilities/test/**/*',
];

const jsFiles = [
	`{${dirs.join(',')}}/**/*.js`,
	`{${dirs.join(',')}}/**/*.jsx`,
	`!{${symlinkDirs.concat(copyDirs).join(',')}}/**/*.js`,
	`!{${symlinkDirs.concat(copyDirs).join(',')}}/**/*.jsx`,
	// Special handling for react-virtualized and others -- see note above
	'platform/resource/react-virtualized.js',
	'platform/resource/SingleFile/lib/single-file.js',
	'platform/resource/citeproc_rs_wasm.js',
	'platform/resource/vs/language/typescript/tsWorker.js',
	'platform/resource/monacopilot.mjs',
	'platform/resource/monacopilot-core.mjs',
];

const scssFiles = [
	'platform/scss/**/*.scss',
	'platform/chrome/skin/default/zotero/**/*.scss'
];

const ftlFileBaseNames = [
	'zotero',
	'preferences',
	'scaffold',
	'reader',
	'integration',
	'note-editor',
	'schema',
	'fileRenaming',
];

const buildsURL = 'https://zotero-download.s3.amazonaws.com/ci/';

module.exports = {
	dirs,
	symlinkDirs,
	copyDirs,
	symlinkFiles,
	browserifyConfigs,
	jsFiles,
	scssFiles,
	ignoreMask,
	ftlFileBaseNames,
	buildsURL,
};
