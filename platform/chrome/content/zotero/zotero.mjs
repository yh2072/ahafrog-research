/*
    ***** BEGIN LICENSE BLOCK *****
    
    Copyright © 2023 Corporation for Digital Scholarship
                     Vienna, Virginia, USA
                     https://www.zotero.org
    
    This file is part of Zotero.
    
    Zotero is free software: you can redistribute it and/or modify
    it under the terms of the GNU Affero General Public License as published by
    the Free Software Foundation, either version 3 of the License, or
    (at your option) any later version.
    
    Zotero is distributed in the hope that it will be useful,
    but WITHOUT ANY WARRANTY; without even the implied warranty of
    MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
    GNU Affero General Public License for more details.
    
    You should have received a copy of the GNU Affero General Public License
    along with Zotero.  If not, see <http://www.gnu.org/licenses/>.
    
    ***** END LICENSE BLOCK *****
*/


const Cc = Components.classes;
const Ci = Components.interfaces;
const Cr = Components.results;
const Cu = Components.utils;

/** XPCOM files to be loaded for all modes **/
const xpcomFilesAll = [
	'zotero',
	'commandLineHandler',
	'intl',
	'prefs',
	'dataDirectory',
	'debug',
	'error',
	'errorReportTarget',
	'utilities/date',
	'utilities/utilities',
	'utilities/utilities_item',
	'utilities/openurl',
	'utilities/xregexp-all',
	'utilities/xregexp-unicode-zotero',
	'utilities_internal',
	'translate/src/utilities_translate',
	'file',
	'http',
	'mimeTypeHandler',
	'pdfWorker/manager',
	'ipc',
	'prompt',
	'profile',
	'progressWindow',
	'proxy',
	'translate/src/translation/translate',
	'translate/src/translator',
	'translate/src/tlds',
	'translation/translate_firefox',
	'isbn',
	'preferencePanes',
	'uiProperties',
];

/** XPCOM files to be loaded only for local translation and DB access **/
const xpcomFilesLocal = [
	'collectionTreeRow',
	'annotations',
	'api',
	'attachments',
	'attachmentReadObserver',
	'browserRequest',
	'cite',
	'citeprocRsBridge',
	'data/library',
	'data/libraries',
	'data/dataObject',
	'data/dataObjects',
	'data/dataObjectUtilities',
	'data/cachedTypes',
	'data/notes',
	'data/item',
	'data/items',
	'data/collection',
	'data/collections',
	'data/feedItem',
	'data/feedItems',
	'data/feed',
	'data/feeds',
	'data/creators',
	'data/group',
	'data/groups',
	'data/itemFields',
	'data/relations',
	'data/search',
	'data/searchConditions',
	'data/searches',
	'data/tags',
	'db',
	'dictionaries',
	'duplicates',
	'editorInstance',
	'feedReader',
	'fileDragDataProvider',
	'fulltext',
	'httpIntegrationClient',
	'id',
	'integration',
	'locale',
	'locateManager',
	'mime',
	'notifier',
	'undoHistory',
	'fileHandlers',
	'osKeyStore',
	'plugins',
	'pluginAPI/menuManager',
	'pluginAPI/itemPaneManager',
	'pluginAPI/itemTreeManager',
	'sdt',
	'reader',
	// Edge voices for the reader's Read Aloud (edge-tts)
	'readAloudEdge',
	'progressQueue',
	'progressQueueDialog',
	'quickCopy',
	'recognizeDocument',
	'report',
	'retractions',
	'router',
	'schema',
	'server/server',
	'server/server_integration',
	'server/server_connector',
	'server/server_connectorIntegration',
	'server/server_localAPI',
	'server/server_ahafrogCoding',
	'server/saveSession',
	'session',
	'streamer',
	'style',
	'sync',
	'sync/syncAPIClient',
	'sync/syncEngine',
	'sync/syncExceptions',
	'sync/syncEventListeners',
	'sync/syncFullTextEngine',
	'sync/syncLocal',
	'sync/syncRunner',
	'sync/syncUtilities',
	'storage',
	'storage/storageEngine',
	'storage/storageLocal',
	'storage/fileChangeWatcher',
	'storage/storageRequest',
	'storage/storageResult',
	'storage/storageUtilities',
	'storage/zfs',
	'storage/webdav',
	'syncedSettings',
	'noteTree/manager',
	// Ahafrog AI (chrome/content/zotero/xpcom/ahafrog/ai/)
	// Provider first: the others reach for it, and prompts/markdown have no
	// dependencies of their own
	// First of all: an app started from inside a Claude Code session carries
	// that session's environment, and would hand it to everything it spawns
	// (packages/ahafrog/environment.js). Cleared before anything can spawn
	'ahafrog/environment',
	// Image bytes for the note/canvas hosts (no AI dependency of its own)
	'ahafrog/noteImages',
	// The one interface language every embedded surface speaks (ui/i18n/i18n.js)
	'ahafrog/i18n',
	// Accent + style choice (ui/theme/appearance.js); no dependencies
	'ahafrog/appearance',
	// The app's look injected into the prebuilt reader (ui/theme/readerTheme.js)
	'ahafrog/readerTheme',
	// In-app dialogs in the app's own look, in place of the system prompt
	'ahafrog/dialog',
	// The frame every embedded editor sits in: tab, bar, iframe (ui/tab/)
	'ahafrog/workTab',
	// 像素小灵蛙: the mascot's moments (empty states, small celebrations)
	'ahafrog/mascot',
	// AI proposals waiting for accept/reject (slides, drawings, canvases),
	// and the SVG sanitizer drawings use (ui/proposals/proposals.js)
	'ahafrog/proposals',
	// The agent panel beside Draw, Documents and Slides (ui/agent/agentPanel.js)
	'ahafrog/agentPanel',
	// What a project can hold and what it can start, in one list. Before
	// projects: its folder layout comes from here (features/library/works.js)
	'ahafrog/works',
	// Before the AI modules: a project is where their output lands
	'ahafrog/projects',
	// A project's documents, drawings and canvases as items in its collection
	'ahafrog/projectWorks',
	// A project's Markdown notes (notes/, papers/<paper>/) as its note items
	'ahafrog/projectNotes',
	// A book's PDF cut into one file per chapter (item menu)
	'ahafrog/chapterSplit',
	// A project's plan (tasks, milestones) in <project>/planner.json
	'ahafrog/planner',
	'ahafrog/home',
	// Finding papers for a project (OpenAlex/Semantic Scholar/Crossref + the
	// model), and its dialog; the AI modules it calls load later and are
	// only reached at run time
	'ahafrog/paperSearch',
	'ahafrog/paperSearchDialog',
	// The built-in browser tab (features/capture/browser/): institution
	// access through LibKey, PDFs saved into the project, selection to
	// paper search; reaches the ledger and SaveFromSearch only at run time
	'ahafrog/browser/webBrowser',
	'ahafrog/browser/libkey',
	'ahafrog/browser/batchDownload',
	'ahafrog/browser/save',
	'ahafrog/browser/readerFind',
	// The library as an MCP server for local agents, at /mcp on the local
	// HTTP server (endpoint registered by the module itself)
	'ahafrog/libraryMcp',
	// Paper agents (Paper2Agent): a paper's code as verified tools, in
	// <project>/code/.ahafrog/agents/; second MCP endpoint /mcp/paper-agents
	'ahafrog/paperAgents',
	// Its item pane section, builder and project view
	'ahafrog/paperAgentsUI',
	// The provenance ledger (packages/ai/ledger.js): who did what, from what.
	// No dependencies; everything below may write to it
	'ahafrog/ai/ledger',
	'ahafrog/ai/ledger/store',
	'ahafrog/ai/ledger/hooks',
	'ahafrog/ai/prompts',
	'ahafrog/ai/markdown',
	'ahafrog/ai/translate',
	'ahafrog/ai/readerPageGeometry',
	'ahafrog/ai/readerTranslateOverlay',
	'ahafrog/ai/translationNote',
	// Running a local agent CLI and reading what it says, for paper agents,
	// the design workspace and the agent panels (packages/ai/agentProcess.js)
	'ahafrog/ai/agentProcess',
	'ahafrog/ai/provider',
	// The model catalog: what each provider lists, and which model holds
	// which role. Writes through to the ai.model / ai.fastModel /
	// ai.embeddingModel prefs the modules below read
	'ahafrog/ai/models',
	// Asking a model for a picture: concept figures and graphical
	// abstracts, never a data plot (those are drawn from numbers)
	'ahafrog/ai/images',
	'ahafrog/ai/routing',
	'ahafrog/ai/context',
	'ahafrog/ai/mainFigures',
	// Preparing papers (text + main figure) on import and in the background,
	// after mainFigures and sdt, which it drives
	'ahafrog/ai/prepare',
	'ahafrog/ai/figureExplain',
	'ahafrog/ai/figureMenu',
	'ahafrog/ai/transformations',
	'ahafrog/ai/chat',
	'ahafrog/ai/embeddings',
	'ahafrog/ai/hippoRAG',
	'ahafrog/ai/retrieval',
	'ahafrog/ai/lookup',
	// Back to the source: the sentence a citation stands for, lit in the PDF
	'ahafrog/ai/evidence',
	'ahafrog/ai/ask',
	'ahafrog/ai/notebook',
	'ahafrog/ai/askPane',
	'ahafrog/ai/scholarSearch',
	// Scientific databases beside the literature; each file below registers
	// its tools with Ahafrog.AI.Connectors
	'ahafrog/ai/connectors',
	'ahafrog/ai/connectors/uniprot',
	'ahafrog/ai/connectors/chembl',
	'ahafrog/ai/connectors/clinicalTrials',
	'ahafrog/ai/connectors/gwas',
	'ahafrog/ai/connectors/ensembl',
	// The other direction of Zotero.LibraryMCP: someone else's MCP server,
	// its tools/list registered in the same table as the five above
	'ahafrog/ai/connectors/mcp',
	'ahafrog/ai/webSearch',
	'ahafrog/ai/saveFromSearch',
	'ahafrog/ai/readerTranslate',
	'ahafrog/ai/readerParaphrase',
	// Exercises on what was just read: quiz, cloze, ordering, flashcards
	'ahafrog/ai/readerPractice',
	'ahafrog/ai/translationView',
	// PDF -> blocks in reading order (packages/pdf-structure), the reflow
	// built on it, and what it adds to the reader's Reading Mode
	'ahafrog/ai/pdfStructure',
	'ahafrog/ai/reflow',
	'ahafrog/ai/readerReadingMode',
	// Artifact Registry -- dual-write coordination across AI products
	'ahafrog/ai/artifacts/id',
	'ahafrog/ai/artifacts/rev',
	'ahafrog/ai/artifacts/registry',
	'ahafrog/ai/artifacts/scan',
	'ahafrog/ai/artifacts',
	'ahafrog/ai/artifacts/context',
	// coding bridge -- Collection ↔ Ahafrog Coding workspace
	'ahafrog/ai/coding/resolveContext',
	'ahafrog/ai/coding/bindings',
	'ahafrog/ai/coding/project',
	'ahafrog/ai/coding/launch',
	'ahafrog/ai/coding/server',
	// Python + Jupyter for the workbench's notebooks, from Open VSX
	'ahafrog/ai/coding/extensions',
	// Agent CLIs already on this machine (Claude Code, Codex, CodeBuddy, ...)
	'ahafrog/ai/coding/agents',
	// Creative Mode's structure for the workbench. Colours come from the
	// shell's own brand theme; this is the ink and the shadows.
	'ahafrog/ai/coding/skin',
	'ahafrog/ai/coding/runs',
	'ahafrog/ai/coding/bridge',
	'ahafrog/ai/coding/runImport',
	'ahafrog/ai/coding/learnBridge',
	// Artifact adapters (need Coding.Bindings + Artifacts.Registry)
	'ahafrog/ai/artifacts/adapters/note',
	'ahafrog/ai/artifacts/adapters/coding',
	'ahafrog/ai/artifacts/adapters/canvas',
	// studio -- constraints has no dependencies of its own, so it leads
	'ahafrog/ai/studio/constraints',
	'ahafrog/ai/studio/collectors',
	'ahafrog/ai/studio/store',
	'ahafrog/ai/studio/catalog',
	'ahafrog/ai/studio/generate',
	'ahafrog/ai/studio/patch',
	'ahafrog/ai/studio/streamPreview',
	'ahafrog/ai/studio/validate',
	'ahafrog/ai/studio/session',
	'ahafrog/ai/studio/export',
	// studioInstance 建立 Ahafrog.Studio 命名空间（new function 会整个替换该属性），
	// 所以它必须排在往上面挂东西的桥之前
	'studioInstance',
	'codingInstance',
	// Studio's surface is the vendored design workspace: a local daemon plus a
	// remote <browser>. Both hang off Ahafrog.Studio, so they follow
	// studioInstance for the same reason the bridges do.
	'studio/bridge/daemon',
	'studioTab',
	'studio/bridge/inject',
	'studio/bridge/skin',
	'studio/bridge/tweaks',
	'studio/bridge/selection',
	'studio/bridge/deck',
	'studio/bridge/preview',
	'studio/bridge/edit',
	'studio/bridge/snapshot',
	'studio/bridge/exportCapture',
	// A local agent run in a project folder: the engine behind the agent panels
	'studio/bridge/agent',
	// Canvas -- Track 2 Page/Edgeless host (separate from Studio)
	'canvasInstance',
	// Presenting a canvas's frames -- drives canvasInstance, so it follows it
	'slides',
	'canvas/store',
	// Canvases as files in a project's canvas/ folder
	'canvas/files',
	// Board specs: the plain-JSON file an agent writes beside a canvas
	'canvas/boards',
	// Third MCP endpoint, /mcp-canvas: an agent laying out a board
	'canvas/mcp',
	// AI proposals on a canvas (summarize, cluster, links, mind map, questions)
	'canvas/canvasAI',
	// Documents, spreadsheets and slides in a project (Univer host)
	'office/office',
	// Tracked changes and AI writing help in documents -- extend Ahafrog.Office
	'office/review',
	'office/officeAI',
	'office/officeWriting',
	'office/officeFormat',
	// AI proposals for slide decks (outline, notes, group report, theme)
	'office/officeSlides',
	// Papers into a deck or a document, from the right-click menus
	'convert',
	// Vector drawings with templates and asset packs (SVG-Edit host)
	'draw/draw',
	// AI proposals beside a drawing (figure, improve selection, caption)
	'draw/drawAI',
	// LaTeX papers: editor, PDF preview, publisher templates (local TeX)
	'latex/latex',
	// ahafrog-note -- ydoc child-attachment store for the block note editor
	'notes/ahafrogStore',
	'uri',
	'users',
	'translation/translate_item',
	'translation/translators',
];

import { CommandLineOptions } from "chrome://zotero/content/modules/commandLineOptions.mjs";

var instanceID = (new Date()).getTime();
var isFirstLoadThisSession = true;
var zContext = null;
var initCallbacks = [];

// Cu.import('resource://zotero/require.js');
// Not using Cu.import here since we don't want the require module to be cached
// for includes within ZoteroPane or other code, where we want the window instance available to modules.
Components.classes["@mozilla.org/moz/jssubscript-loader;1"]
	.getService(Components.interfaces.mozIJSSubScriptLoader)
	.loadSubScript('resource://zotero/require.js');

var ZoteroContext = function () {}
ZoteroContext.prototype = {
	/**
	 * Shuts down Zotero, calls a callback (that may return a promise),
	 * then reinitializes Zotero. Returns a promise that is resolved
	 * when this process completes.
	 */
	reinit: function (cb, options = {}) {
		Services.obs.notifyObservers(zContext.Zotero, "zotero-before-reload");
		return zContext.Zotero.shutdown().then(function () {
			// Unregister custom protocol handler
			Services.io.unregisterProtocolHandler('zotero');
			
			return cb ? cb() : false;
		}).finally(function () {
			makeZoteroContext();
			var o = {};
			Object.assign(o, CommandLineOptions);
			Object.assign(o, options);
			return zContext.Zotero.init(o);
		});
	}
};

ChromeUtils.defineESModuleGetters(ZoteroContext.prototype, {
	setTimeout: "resource://gre/modules/Timer.sys.mjs",
	clearTimeout: "resource://gre/modules/Timer.sys.mjs",
	setInterval: "resource://gre/modules/Timer.sys.mjs",
	clearInterval: "resource://gre/modules/Timer.sys.mjs",
	requestIdleCallback: "resource://gre/modules/Timer.sys.mjs",
	cancelIdleCallback: "resource://gre/modules/Timer.sys.mjs",
});

/**
 * The class from which the Zotero global XPCOM context is constructed
 *
 * @constructor
 * This runs when ZoteroService is first requested to load all applicable scripts and initialize
 * Zotero. Calls to other XPCOM components must be in here rather than in top-level code, as other
 * components may not have yet been initialized.
 */
function makeZoteroContext() {
	var subscriptLoader = Cc["@mozilla.org/moz/jssubscript-loader;1"].getService(Ci.mozIJSSubScriptLoader);
	
	if(zContext) {
		// Swap out old zContext
		var oldzContext = zContext;
		// Create new zContext
		zContext = new ZoteroContext();
		// Swap in old Zotero object, so that references don't break, but empty it
		zContext.Zotero = oldzContext.Zotero;
		for(var key in zContext.Zotero) delete zContext.Zotero[key];
		// AhaFrog's own namespaces (ahafrog/namespace.js). Swapped in and
		// emptied the same way, so references held across a reinit stay valid
		zContext.Ahafrog = oldzContext.Ahafrog;
		for(var key in zContext.Ahafrog) delete zContext.Ahafrog[key];
	} else {
		zContext = new ZoteroContext();
		zContext.Zotero = function () {};
		zContext.Ahafrog = function () {};

		// Override Date prototype to follow Zotero configured locale (#3880).
		// Patch this module scope, every open chrome window, and each chrome
		// window opened in the future. Each require loader sandbox is patched
		// separately in require.js.
		let dateOverridesURL = "chrome://zotero/content/dateOverrides.js";
		subscriptLoader.loadSubScript(dateOverridesURL);
		for (let win of Services.wm.getEnumerator(null)) {
			subscriptLoader.loadSubScript(dateOverridesURL, win);
		}
		Services.ww.registerNotification({
			observe(subject, topic) {
				if (topic !== 'domwindowopened') {
					return;
				}
				subject.addEventListener('load', () => {
					subscriptLoader.loadSubScript(dateOverridesURL, subject);
				}, { once: true });
			}
		});
	}
	
	// Load zotero.js first
	subscriptLoader.loadSubScript("chrome://zotero/content/xpcom/" + xpcomFilesAll[0] + ".js", zContext, 'utf-8');
	
	// Then the Ahafrog <-> Zotero namespace bridge, before any AhaFrog module
	// loads: it decides which names answer to both objects, and a module that
	// loaded first would have written onto a plain property instead
	subscriptLoader.loadSubScript("chrome://zotero/content/xpcom/ahafrog/namespace.js", zContext, 'utf-8');
	
	// Load CiteProc into Zotero.CiteProc namespace
	zContext.Zotero.CiteProc = {"Zotero":zContext.Zotero};
	subscriptLoader.loadSubScript("chrome://zotero/content/xpcom/citeproc.js", zContext.Zotero.CiteProc, 'utf-8');
	
	// Load XRegExp object into Zotero.XRegExp
	const xregexpFiles = [
		/**Core functions**/
		'xregexp-all',
		'xregexp-unicode-zotero'				//adds support for some Unicode categories used in Zotero
	];
	for (var i=0; i<xregexpFiles.length; i++) {
		subscriptLoader.loadSubScript("chrome://zotero/content/xpcom/utilities/" + xregexpFiles[i] + ".js", zContext, 'utf-8');
	}
	
	// Load remaining xpcomFiles
	for (var i=1; i<xpcomFilesAll.length; i++) {
		try {
			subscriptLoader.loadSubScript("chrome://zotero/content/xpcom/" + xpcomFilesAll[i] + ".js", zContext, 'utf-8');
		}
		catch (e) {
			Components.utils.reportError("Error loading " + xpcomFilesAll[i] + ".js");
			throw (e);
		}
	}
	
	// Load xpcomFiles for specific mode
	for (let xpcomFile of xpcomFilesLocal) {
		try {
			subscriptLoader.loadSubScript("chrome://zotero/content/xpcom/" + xpcomFile + ".js", zContext, "utf-8");
		}
		catch (e) {
			dump("Error loading " + xpcomFile + ".js\n\n");
			dump(e + "\n\n");
			Components.utils.reportError("Error loading " + xpcomFile + ".js");
			// AhaFrog's own modules are features, not the database or sync: one
			// that fails to load (a half-written build, a bug in a new feature)
			// costs that feature, never the whole app. Twice a module listed
			// here before its file was packaged left Zotero unable to start,
			// and every note, tab and test with it.
			if (xpcomFile.startsWith('ahafrog/')) {
				Components.utils.reportError(e);
				continue;
			}
			throw (e);
		}
	}
	
	// Load platform-specific FileChangeWatcher backend
	{
		let os = Services.appinfo.OS;
		let backendFile = os == "Darwin" ? "storage/fileChangeWatcher_fsevents"
			: os == "WINNT" ? "storage/fileChangeWatcher_rdcw"
			: os == "Linux" ? "storage/fileChangeWatcher_inotify"
			: null;
		if (backendFile) {
			try {
				subscriptLoader.loadSubScript(
					"chrome://zotero/content/xpcom/" + backendFile + ".js", zContext, "utf-8"
				);
			}
			catch (e) {
				dump("Error loading " + backendFile + ".js\n\n");
				dump(e + "\n\n");
				Components.utils.reportError("Error loading " + backendFile + ".js");
			}
		}
	}

	// Load RDF files into Zotero.RDF.AJAW namespace (easier than modifying all of the references)
	const rdfXpcomFiles = [
		'rdf/init',
		'rdf/uri',
		'rdf/term',
		'rdf/identity',
		'rdf/n3parser',
		'rdf/rdfparser',
		'rdf/serialize'
	];
	zContext.Zotero.RDF = {Zotero:zContext.Zotero};
	for (var i=0; i<rdfXpcomFiles.length; i++) {
		subscriptLoader.loadSubScript("chrome://zotero/content/xpcom/translate/src/" + rdfXpcomFiles[i] + ".js", zContext.Zotero.RDF, 'utf-8');
	}
	
	subscriptLoader.loadSubScript("chrome://zotero/content/xpcom/standalone.js", zContext);
	
	// add connector-related properties
	zContext.Zotero.instanceID = instanceID;
	zContext.Zotero.__defineGetter__("isFirstLoadThisSession", function () { return isFirstLoadThisSession; });
};

/**
 * The class representing the Zotero service, and affiliated XPCOM goop
 */
try {
	var start = Date.now();
	
	if(isFirstLoadThisSession) {
		makeZoteroContext(false);
		zContext.Zotero.init(CommandLineOptions)
		.catch(function (e) {
			dump(e + "\n\n");
			Components.utils.reportError(e);
			if (!zContext.Zotero.startupError) {
				zContext.Zotero.startupError = e.stack || e;
			}
		})
		.then(async function () {
			if (zContext.Zotero.startupErrorHandler || zContext.Zotero.startupError) {
				if (zContext.Zotero.startupErrorHandler) {
					await zContext.Zotero.startupErrorHandler();
				}
				else if (zContext.Zotero.startupError) {
					// Try to repair the DB on the next startup, in case it helps resolve
					// the error
					try {
						zContext.Zotero.Schema.setIntegrityCheckRequired(true);
					}
					catch (e) {}
					
					try {
						zContext.Zotero.startupError =
							zContext.Zotero.Utilities.Internal.filterStack(
								zContext.Zotero.startupError
							);
					}
					catch (e) {}
					
					let ps = Services.prompt;
					let buttonFlags = (ps.BUTTON_POS_0) * (ps.BUTTON_TITLE_IS_STRING)
						+ (ps.BUTTON_POS_1) * (ps.BUTTON_TITLE_IS_STRING);
					// Get the stringbundle manually
					let errorStr = "Error";
					let quitStr = "Quit";
					let checkForUpdateStr = "Check for Update";
					try {
						let src = 'chrome://zotero/locale/zotero.properties';
						let stringBundleService = Components.classes["@mozilla.org/intl/stringbundle;1"]
							.getService(Components.interfaces.nsIStringBundleService);
						let stringBundle = stringBundleService.createBundle(src);
						errorStr = stringBundle.GetStringFromName('general.error');
						checkForUpdateStr = stringBundle.GetStringFromName('general.checkForUpdate');
						quitStr = stringBundle.GetStringFromName('general.quit');
					}
					catch (e) {}
					let index = ps.confirmEx(
						null,
						errorStr,
						zContext.Zotero.startupError,
						buttonFlags,
						checkForUpdateStr,
						quitStr,
						null,
						null,
						{}
					);
					if (index == 0) {
						Components.classes["@mozilla.org/embedcomp/window-watcher;1"]
							.getService(Components.interfaces.nsIWindowWatcher)
							.openWindow(null, 'chrome://zotero/content/update/updates.xhtml',
								'updateChecker', 'chrome,centerscreen,modal', null);
					}
				}
				zContext.Zotero.Utilities.Internal.quitZotero();
			}
		});
		
		let cb;
		while (cb = initCallbacks.shift()) {
			cb(zContext.Zotero);
		}
	}
	else {
		zContext.Zotero.debug("Already initialized");
	}
	//this.wrappedJSObject = zContext.Zotero;
}
catch (e) {
	var msg = e instanceof Error
		? e.name + ': ' + e.message + '\n' + e.fileName + ':' + e.lineNumber + '\n' + e.stack
		: '' + e;
	dump(msg + '\n');
	Components.utils.reportError(e);
	throw e;
}

function addInitCallback(callback) {
	if (zContext && zContext.Zotero) {
		callback(zContext.Zotero);
	}
	else {
		initCallbacks.push(callback);
	}
}

/**
 * Determine whether Zotero Standalone is running
 */
function isStandalone() {
	return true;
}

function getOS() {
	return Services.appinfo.OS;
}

function isMac() {
	return getOS() == "Darwin";
}

function isWin() {
	return getOS() == "WINNT";
}

function isLinux() {
	return getOS() == "Linux";
}


export const Zotero = zContext.Zotero;
// AhaFrog's own namespaces. The same objects Zotero.* still points at --
// see packages/ahafrog/namespace.js
export const Ahafrog = zContext.Ahafrog;
