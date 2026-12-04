// These are DEFAULT prefs for the install.
//
// Add new user-adjustable hidden preferences to
// http://www.zotero.org/documentation/hidden_prefs

pref("extensions.zotero.firstRun2", true);
pref("extensions.zotero.undoHistory.steps", 100);

pref("extensions.zotero.saveRelativeAttachmentPath", false);
pref("extensions.zotero.baseAttachmentPath", "");
pref("extensions.zotero.useDataDir", false);
pref("extensions.zotero.dataDir", "");
pref("extensions.zotero.warnOnUnsafeDataDir", true);
pref("extensions.zotero.debug.log",false);
pref("extensions.zotero.debug.log.slowTime", 250);
pref("extensions.zotero.debug.stackTrace", false);
pref("extensions.zotero.debug.store",false);
pref("extensions.zotero.debug.store.limit",500000);
pref("extensions.zotero.debug.store.submitSize",10000000);
pref("extensions.zotero.debug.store.submitLineLength",10000);
pref("extensions.zotero.debug.level",5);
pref("extensions.zotero.automaticScraperUpdates",true);
pref("extensions.zotero.triggerProxyAuthentication", true);
// Proxy auth URLs should respond successfully to HEAD requests over HTTP and HTTPS (in case of forced HTTPS requests)
pref("extensions.zotero.proxyAuthenticationURLs", "https://www.acm.org,https://www.ebscohost.com,https://www.sciencedirect.com,https://ieeexplore.ieee.org,https://www.jstor.org,http://www.ovid.com,https://link.springer.com,https://www.tandfonline.com");
pref("extensions.zotero.openURL.resolver","");
pref("extensions.zotero.automaticSnapshots",true);
pref("extensions.zotero.downloadAssociatedFiles",true);
pref("extensions.zotero.findPDFs.resolvers", '[]');
pref("extensions.zotero.reportTranslationFailure",true);
pref("extensions.zotero.automaticTags",true);
pref("extensions.zotero.hideContextAnnotationRows", true);
pref("extensions.zotero.fontSize", "1.00");
pref("extensions.zotero.layout", "standard");
pref("extensions.zotero.recursiveCollections", false);
pref("extensions.zotero.autoRecognizeFiles", true);
pref("extensions.zotero.autoRenameFiles", true);
pref("extensions.zotero.autoRenameFiles.linked", false);
pref("extensions.zotero.autoRenameFiles.fileTypes", "application/pdf,application/epub+zip");
pref("extensions.zotero.autoRenameFiles.onMetadataChange", true);
pref("extensions.zotero.autoRenameFiles.done", true);
pref("extensions.zotero.autoRenameFiles.bannerShown", true);
pref("extensions.zotero.showAttachmentFilenames", false);
pref("extensions.zotero.capitalizeTitles", false);
pref("extensions.zotero.launchNonNativeFiles", false);
pref("extensions.zotero.naturalSorting", true);
pref("extensions.zotero.sortNotesChronologically", false);
pref("extensions.zotero.sortNotesChronologically.reader", true);
pref("extensions.zotero.sortAttachmentsChronologically", false);
pref("extensions.zotero.showTrashWhenEmpty", true);
pref("extensions.zotero.trashAutoEmptyDays", 30);
pref("extensions.zotero.viewOnDoubleClick", true);
pref("extensions.zotero.firstRunGuidance", true);
pref("extensions.zotero.firstRunGuidanceShown.readAloud", true);
pref("extensions.zotero.showPostUpgradeBanner", true);
pref("extensions.zotero.showConnectorVersionWarning", true);

pref("extensions.zotero.groups.copyChildLinks", true);
pref("extensions.zotero.groups.copyChildFileAttachments", true);
pref("extensions.zotero.groups.copyAnnotations", true);
pref("extensions.zotero.groups.copyChildNotes", true);
pref("extensions.zotero.groups.copyTags", true);

pref("extensions.zotero.feeds.sortAscending", false);
pref("extensions.zotero.feeds.defaultTTL", 1);
pref("extensions.zotero.feeds.defaultCleanupReadAfter", 3);
pref("extensions.zotero.feeds.defaultCleanupUnreadAfter", 30);

pref("extensions.zotero.backup.numBackups", 2);
pref("extensions.zotero.backup.interval", 1440);

pref("extensions.zotero.vacuum.interval", 14);  // days
pref("extensions.zotero.vacuum.freelistThreshold", 10);  // percentage of free pages to trigger

pref("extensions.zotero.lastCreatorFieldMode",0);
pref("extensions.zotero.lastAbstractExpand", true);
pref("extensions.zotero.lastRenameAssociatedFile", false);
pref("extensions.zotero.lastLongTagMode", 0);
pref("extensions.zotero.lastLongTagDelimiter", ";");

pref("extensions.zotero.fallbackSort", "firstCreator,date,title,dateAdded");
pref("extensions.zotero.sortCreatorAsString", false);

pref("extensions.zotero.uiDensity", "comfortable");

pref("extensions.zotero.itemPaneHeader", "title");
pref("extensions.zotero.itemPaneHeader.bibEntry.style", "http://www.zotero.org/styles/apa");
pref("extensions.zotero.itemPaneHeader.bibEntry.locale", "");

//Tag Selector
pref("extensions.zotero.tagSelector.showAutomatic", true);
pref("extensions.zotero.tagSelector.displayAllTags", false);

pref("extensions.zotero.browserRequest.onLoadTimeout", 3000);
pref("extensions.zotero.browserRequest.timeout", 60000);

// Keyboard shortcuts
pref("extensions.zotero.keys.saveToZotero", "S");
pref("extensions.zotero.keys.newItem", "N");
pref("extensions.zotero.keys.newNote", "O");
pref("extensions.zotero.keys.library", "L");
pref("extensions.zotero.keys.quicksearch", "K");
pref("extensions.zotero.keys.copySelectedItemCitationsToClipboard", "A");
pref("extensions.zotero.keys.copySelectedItemsToClipboard", "C");
pref("extensions.zotero.keys.sync", "Y");
pref("extensions.zotero.keys.toggleAllRead", "R");
pref("extensions.zotero.keys.toggleRead", "`");
pref("extensions.zotero.keys.showTabsMenu", ";");

pref("extensions.zotero.search.quicksearch-mode", "fields");

// Fulltext indexing
pref("extensions.zotero.fulltext.textMaxLength", 500000);
pref("extensions.zotero.fulltext.pdfMaxPages", 100);
pref("extensions.zotero.search.useLeftBound", true);

// Notes
pref("extensions.zotero.note.fontFamily", "-apple-system, BlinkMacSystemFont, \"Segoe UI\", \"Helvetica Neue\", Helvetica, Arial, sans-serif");
pref("extensions.zotero.note.fontSize", "14");
pref("extensions.zotero.note.tabFontSize", "16");
pref("extensions.zotero.note.css", "");
pref("extensions.zotero.note.smartQuotes", true);
// Note editor engine: "ahafrog-note" (block engine) or "legacy" (ProseMirror).
// Default stays legacy until the block engine's own coverage is solid; flip to
// "ahafrog-note" in the final phase.
pref("extensions.zotero.note.engine", "ahafrog-note");

// Reports
pref("extensions.zotero.report.includeAllChildItems", true);
pref("extensions.zotero.report.combineChildItems", true);

// Export and citation settings
pref("extensions.zotero.export.lastTranslator", "14763d24-8ba0-45df-8f52-b8d1108e7ac9");
pref("extensions.zotero.export.translatorSettings", "true,false");
pref("extensions.zotero.export.lastNoteTranslator", "1412e9e2-51e1-42ec-aa35-e036a895534b");
pref("extensions.zotero.export.noteTranslatorSettings", "");
pref("extensions.zotero.export.lastStyle", "http://www.zotero.org/styles/chicago-shortened-notes-bibliography");
pref("extensions.zotero.export.bibliographySettings", "save-as-rtf");
pref("extensions.zotero.export.displayCharsetOption", true);
pref("extensions.zotero.export.citePaperJournalArticleURL", false);
pref("extensions.zotero.cite.automaticJournalAbbreviations", true);
pref("extensions.zotero.cite.useCiteprocRs", false);
pref("extensions.zotero.import.createNewCollection.fromFileOpenHandler", true);
pref("extensions.zotero.rtfScan.lastInputFile", "");
pref("extensions.zotero.rtfScan.lastOutputFile", "");

pref("extensions.zotero.export.quickCopy.setting", "bibliography=http://www.zotero.org/styles/chicago-shortened-notes-bibliography");
pref("extensions.zotero.export.quickCopy.dragLimit", 50);

pref("extensions.zotero.export.noteQuickCopy.setting", '{"mode":"export","id":"a45eca67-1ee8-45e5-b4c6-23fb8a852873","markdownOptions":{"includeAppLinks":true},"htmlOptions":{"includeAppLinks":false}}');

// Integration settings
pref("extensions.zotero.integration.port", 50001);
pref("extensions.zotero.integration.autoRegenerate", -1);	// -1 = ask; 0 = no; 1 = yes
pref("extensions.zotero.integration.useClassicAddCitationDialog", false);
pref("extensions.zotero.integration.keepAddCitationDialogRaised", false);
pref("extensions.zotero.integration.upgradeTemplateDelayedOn", 0);
pref("extensions.zotero.integration.dontPromptMendeleyImport", false);
pref("extensions.zotero.integration.citationDialogMode", "last-used");
pref("extensions.zotero.integration.citationDialogShowLocatorTip", true);
pref("extensions.zotero.integration.annotationDialogIncludeComments", true);
pref("extensions.zotero.integration.citationPreviewShown", true);

// Connector settings
pref("extensions.zotero.httpServer.enabled", true);
// This app's own port, so two reference managers never fight over one.
pref("extensions.zotero.httpServer.port", 23219);
// Zotero's port, bound as well but only when free: the browser connector
// is their extension and looks only here, so taking it when nothing else
// holds it keeps saving from the browser working without ever competing.
// 0 switches it off.
pref("extensions.zotero.httpServer.compatPort", 23119);	// ascii "ZO"
pref("extensions.zotero.httpServer.localAPI.enabled", false);

// Zeroconf
pref("extensions.zotero.zeroconf.server.enabled", false);

// Streaming server
pref("extensions.zotero.streaming.enabled", true);

// Sync
pref("extensions.zotero.sync.autoSync", true);
pref("extensions.zotero.sync.server.username", "");
pref("extensions.zotero.sync.server.compressData", true);
pref("extensions.zotero.sync.storage.enabled", true);
pref("extensions.zotero.sync.storage.protocol", "zotero");
pref("extensions.zotero.sync.storage.verified", false);
pref("extensions.zotero.sync.storage.scheme", "https");
pref("extensions.zotero.sync.storage.url", "");
pref("extensions.zotero.sync.storage.username", "");
pref("extensions.zotero.sync.storage.maxDownloads", 4);
pref("extensions.zotero.sync.storage.maxUploads", 2);
pref("extensions.zotero.sync.storage.deleteDelayDays", 30);
pref("extensions.zotero.sync.storage.groups.enabled", true);
pref("extensions.zotero.sync.storage.downloadMode.personal", "on-sync");
pref("extensions.zotero.sync.storage.downloadMode.groups", "on-sync");
pref("extensions.zotero.sync.fulltext.enabled", true);
pref("extensions.zotero.sync.reminder.setUp.enabled", true);
pref("extensions.zotero.sync.reminder.setUp.lastDisplayed", 0);
pref("extensions.zotero.sync.reminder.autoSync.enabled", true);
pref("extensions.zotero.sync.reminder.autoSync.lastDisplayed", 0);

// Proxy
pref("extensions.zotero.proxies.autoRecognize", true);
pref("extensions.zotero.proxies.transparent", true);
pref("extensions.zotero.proxies.disableByDomain", false);
pref("extensions.zotero.proxies.disableByDomainString", ".edu");
pref("extensions.zotero.proxies.showRedirectNotification", true);

// Data layer purging
pref("extensions.zotero.purge.creators", false);
pref("extensions.zotero.purge.fulltext", false);
pref("extensions.zotero.purge.items", false);
pref("extensions.zotero.purge.tags", false);

// Zotero pane persistent data
pref("extensions.zotero.pane.persist", "");
pref("extensions.zotero.showAttachmentPreview", true);

pref("extensions.zotero.fileHandler.pdf", "");
pref("extensions.zotero.fileHandler.epub", "");
pref("extensions.zotero.fileHandler.snapshot", "");
pref("extensions.zotero.openReaderInNewWindow", false);

pref("extensions.zotero.openNoteInNewWindow", false);

// File/URL opening executable if launch() fails
pref("extensions.zotero.fallbackLauncher.unix", "/usr/bin/xdg-open");
pref("extensions.zotero.fallbackLauncher.windows", "");

//Translators
pref("extensions.zotero.translators.attachSupplementary", false);
pref("extensions.zotero.translators.supplementaryAsLink", false);
pref("extensions.zotero.translators.RIS.import.ignoreUnknown", true);
pref("extensions.zotero.translators.RIS.import.keepID", false);

// Retracted Items
pref("extensions.zotero.retractions.enabled", true);
pref("extensions.zotero.retractions.recentItems", "[]");

// Annotations
pref("extensions.zotero.annotations.noteTemplates.title", "<h1>{{title}}<br/>({{date}})</h1>");
pref("extensions.zotero.annotations.noteTemplates.highlight", "<p>{{highlight}} {{citation}} {{comment}}</p>");
pref("extensions.zotero.annotations.noteTemplates.note", "<p>{{citation}} {{comment}}</p>");

// Scaffold
pref("extensions.zotero.scaffold.eslint.enabled", true);

// Tabs
pref("extensions.zotero.tabs.title.reader", "titleCreatorYear");

// Reader
pref("extensions.zotero.reader.textSelectionAnnotationMode", "highlight");
pref("extensions.zotero.reader.lightTheme", "");
pref("extensions.zotero.reader.darkTheme", "dark");
pref("extensions.zotero.reader.ebookFontFamily", "Georgia, serif");
pref("extensions.zotero.reader.ebookHyphenate", true);
pref("extensions.zotero.reader.autoDisableTool.note", true);
pref("extensions.zotero.reader.autoDisableTool.text", true);
pref("extensions.zotero.reader.autoDisableTool.image", true);
pref("extensions.zotero.reader.lastSidebarTab", "annotations");
pref("extensions.zotero.reader.readAloud.highlightGranularity", "sentence");

// AI
// 'ahafrog' uses the hosted service; 'custom' points at the user's own
// OpenAI-compatible endpoint. The API key is deliberately absent from this file
// -- it goes through the OS keystore, since prefs are plaintext on disk
pref("extensions.zotero.ai.channel", "ahafrog");
pref("extensions.zotero.ai.baseURL", "");
pref("extensions.zotero.ai.model", "gpt-4o-mini");
pref("extensions.zotero.ai.contextBudget", 100000);
// Look up scientific databases (UniProt, ChEMBL, ...) beside the papers when
// answering. Off sends nothing to them and skips the planning call
pref("extensions.zotero.ai.connectors.enabled", true);
// JSON: [{ id, slug, name, url, enabled }]; each server's token is in the
// login manager, not here
pref("extensions.zotero.ai.connectors.mcpServers", "");
// 找论文: default filters (Settings > AI > Find papers). The dialog shows them
// as chips and may change them for one search. See FILTER_DEFAULTS in
// features/library/paperSearch.js; lists are "; "- or ", "-separated
pref("extensions.zotero.paperSearch.years", "any");
pref("extensions.zotero.paperSearch.yearFrom", 0);
pref("extensions.zotero.paperSearch.yearTo", 0);
pref("extensions.zotero.paperSearch.sort", "relevance");
pref("extensions.zotero.paperSearch.type", "any");
pref("extensions.zotero.paperSearch.journalRank", 0);
pref("extensions.zotero.paperSearch.minCitations", 0);
pref("extensions.zotero.paperSearch.excludePreprints", false);
pref("extensions.zotero.paperSearch.openAccessOnly", false);
pref("extensions.zotero.paperSearch.includePatents", false);
pref("extensions.zotero.paperSearch.includeCitations", true);
pref("extensions.zotero.paperSearch.studyDesigns", "");
pref("extensions.zotero.paperSearch.minSampleSize", 0);
pref("extensions.zotero.paperSearch.minDuration", "");
pref("extensions.zotero.paperSearch.journals", "");
pref("extensions.zotero.paperSearch.publishers", "");
pref("extensions.zotero.paperSearch.fields", "");
pref("extensions.zotero.paperSearch.countries", "");
pref("extensions.zotero.ai.embeddingModel", "text-embedding-3-small");
pref("extensions.zotero.ai.hipporag.enabled", true);
pref("extensions.zotero.ai.hipporag.stuffMaxItems", 8);
pref("extensions.zotero.ai.hipporag.linkingTopK", 30);
// The library's own graph -- authors, tags, collections, related items -- as
// hub nodes beside the entities an LLM extracts. Free to read and more
// reliable than inference; off switches it back to extraction alone
pref("extensions.zotero.ai.hipporag.libraryLinks", true);
// Stored as percent integers (50 → 0.5) so prefs stay int-typed
pref("extensions.zotero.ai.hipporag.damping", 50);
pref("extensions.zotero.ai.hipporag.synonymyThreshold", 80);
// When true, Coding run imports also create an AI/Run summary note under the
// first regular item in the collection (and register Artifact Registry edges).
pref("extensions.zotero.ai.artifacts.autoImportRuns", false);
// Path to the coding shell launcher (code-server.sh). Empty = auto-detect
// (dev checkout / AHAFROG_CODING_SERVER env); set for a packaged app whose
// profile is not inside the repo. See features/experiment/coding/bridge/server.js.
pref("extensions.zotero.ahafrog.codingServer", "");
// The checkout a directory build was made from, written into the build's
// prefs by dist/app/build.sh, so a copy moved out of the repo finds its Coding
// shell. Empty in source builds and in every packaged (dmg) build.
pref("extensions.zotero.ahafrog.coding.checkout", "");
// Where the user keeps their research. One folder holding every project; each
// project is a subfolder with papers/, notes/, canvas/, studio/, code/ inside.
// Empty until the user chooses -- and deliberately NOT synced, since an
// absolute path means nothing on their other machine (which project owns which
// folder is synced instead, as the ahafrogProjects setting).
pref("extensions.zotero.ahafrog.workspaceRoot", "");
// Land on the home screen instead of the library. Off puts the old
// library-first startup back, for anyone who wants the reference manager.
pref("extensions.zotero.ahafrog.homeOnStartup", true);
// Where diagnostic reports go. Empty -- the default -- means they are written
// to a file in the data directory and nothing leaves the machine. Upstream
// posts them to its own server, which for this fork would ship our users'
// debug logs (item titles, paths, SQL, sync state) to a third party who does
// not ship this code. Set a URL to post there instead.
// See chrome/content/zotero/xpcom/errorReportTarget.js.
pref("extensions.zotero.ahafrog.errorReportURL", "");
// Our own discussion forum, if we run one. Empty -- the default -- hides the
// Help > Discussion Forums entry rather than sending users to the upstream
// project's community to ask about features it does not ship.
pref("extensions.zotero.ahafrog.forumsURL", "");

// Draw context menus ourselves instead of handing them to macOS. Firefox
// defaults this on, and a native menu is drawn by the OS -- so every menupopup
// rule in the theme (cream ground, ink edge, our radius and shadow) silently
// applied to nothing on right-click, while menulists and panels, which stay
// XUL, picked them up. The result was one app with two menu styles depending on
// how the menu was opened.
//
// The cost is real and accepted: native menus get the system font, native
// submenu timing and the OS's own accessibility handling. We take that back in
// exchange for menus that look like the rest of the product.
pref("widget.macos.native-context-menus", false);

// Prepare each imported paper -- structured text and main figure -- as it
// arrives, and fill in older ones in the background. Both were lazy before, so
// the first time a folder was opened in Studio or Coding it paid for every
// paper in it at once, a vision model page at a time. Off puts that cost back
// where the user will feel it.
pref("extensions.zotero.ahafrog.prepareOnImport", true);

// Set color scheme to auto by default
pref("browser.theme.toolbar-theme", 2);

// Need to enable -moz-context-properties for SVG context properties to work
pref("svg.context-properties.content.enabled", true);

// Built-in browser (features/capture/browser/): the LibKey library number
// behind "通过机构获取 PDF", and whether PDFs it opens go into the project
pref("extensions.zotero.ahafrog.browser.libkey.libraryID", "");
pref("extensions.zotero.ahafrog.browser.libkey.libraryName", "");
pref("extensions.zotero.ahafrog.browser.autoSavePDF", true);
pref("extensions.zotero.ahafrog.browser.openScholarlyLinks", true);
