// Office host: one Univer editor per tab -- a document, a spreadsheet or a
// slide deck -- driven by chrome over postMessage.
//
// Protocol (all messages carry instanceID):
//   host -> chrome  office:ready
//   chrome -> host  office:load     { kind, title, bytes, journal?, import?: { format, bytes }, accent }
//   host -> chrome  office:save     { bytes }               debounced after each edit
//   host -> chrome  office:journal  { snapshot }            on close, when a save could not finish
//   chrome -> host  office:flush    { token }  -> office:flushed { token }
//   chrome -> host  office:export   { token, format } -> office:exported { token, bytes|null, error }
//   chrome -> host  office:theme    { accent }
//   host -> chrome  office:error    { message }
//   chrome -> host  office:call     { token, method, args } -> office:result { token, value, error }
//                   documents: the review layer's methods (review.ts);
//                   slides: slidesDescribe/slidesApply/slidesShow (slides.ts);
//                   both: setReview { json } -- the revisions part to pack
//   host -> chrome  office:edits    { changes }  the user's own edits, while tracking
//   host -> chrome  office:menu     { action }   an AI item in Univer's context menu
//   host -> chrome  office:loaded                the unit exists; calls work
//
// The working file is a real .docx/.xlsx/.pptx with Univer's snapshot packed
// inside (see package.ts): Office apps open it, and this editor reopens it
// without loss unless another program has changed it since.

import { createUniver } from '@univerjs/presets';
import { DocumentFlavor, LocaleType, mergeLocales, UniverInstanceType } from '@univerjs/core';
import { UniverSheetsCorePreset } from '@univerjs/preset-sheets-core';
import sheetsZhCN from '@univerjs/preset-sheets-core/locales/zh-CN';
import sheetsEnUS from '@univerjs/preset-sheets-core/locales/en-US';
import { UniverSheetsDrawingPreset } from '@univerjs/preset-sheets-drawing';
import sheetsDrawingZhCN from '@univerjs/preset-sheets-drawing/locales/zh-CN';
import sheetsDrawingEnUS from '@univerjs/preset-sheets-drawing/locales/en-US';
import { UniverDocsCorePreset } from '@univerjs/preset-docs-core';
import docsZhCN from '@univerjs/preset-docs-core/locales/zh-CN';
import docsEnUS from '@univerjs/preset-docs-core/locales/en-US';
import { UniverDocsDrawingPreset } from '@univerjs/preset-docs-drawing';
import docsDrawingZhCN from '@univerjs/preset-docs-drawing/locales/zh-CN';
import docsDrawingEnUS from '@univerjs/preset-docs-drawing/locales/en-US';
// The rest of what a spreadsheet and a document are expected to do: each is
// its own Univer preset, kept in the snapshot's resources (see save below)
import { UniverSheetsFilterPreset } from '@univerjs/preset-sheets-filter';
import sheetsFilterZhCN from '@univerjs/preset-sheets-filter/locales/zh-CN';
import sheetsFilterEnUS from '@univerjs/preset-sheets-filter/locales/en-US';
import { UniverSheetsSortPreset } from '@univerjs/preset-sheets-sort';
import sheetsSortZhCN from '@univerjs/preset-sheets-sort/locales/zh-CN';
import sheetsSortEnUS from '@univerjs/preset-sheets-sort/locales/en-US';
import { UniverSheetsConditionalFormattingPreset } from '@univerjs/preset-sheets-conditional-formatting';
import sheetsCFZhCN from '@univerjs/preset-sheets-conditional-formatting/locales/zh-CN';
import sheetsCFEnUS from '@univerjs/preset-sheets-conditional-formatting/locales/en-US';
import { UniverSheetsDataValidationPreset } from '@univerjs/preset-sheets-data-validation';
import sheetsDVZhCN from '@univerjs/preset-sheets-data-validation/locales/zh-CN';
import sheetsDVEnUS from '@univerjs/preset-sheets-data-validation/locales/en-US';
import { UniverSheetsFindReplacePreset } from '@univerjs/preset-sheets-find-replace';
import sheetsFindZhCN from '@univerjs/preset-sheets-find-replace/locales/zh-CN';
import sheetsFindEnUS from '@univerjs/preset-sheets-find-replace/locales/en-US';
import { UniverSheetsHyperLinkPreset } from '@univerjs/preset-sheets-hyper-link';
import sheetsLinkZhCN from '@univerjs/preset-sheets-hyper-link/locales/zh-CN';
import sheetsLinkEnUS from '@univerjs/preset-sheets-hyper-link/locales/en-US';
import { UniverSheetsNotePreset } from '@univerjs/preset-sheets-note';
import sheetsNoteZhCN from '@univerjs/preset-sheets-note/locales/zh-CN';
import sheetsNoteEnUS from '@univerjs/preset-sheets-note/locales/en-US';
import { UniverSheetsThreadCommentPreset } from '@univerjs/preset-sheets-thread-comment';
import sheetsCommentZhCN from '@univerjs/preset-sheets-thread-comment/locales/zh-CN';
import sheetsCommentEnUS from '@univerjs/preset-sheets-thread-comment/locales/en-US';
import { UniverSheetsTablePreset } from '@univerjs/preset-sheets-table';
import sheetsTableZhCN from '@univerjs/preset-sheets-table/locales/zh-CN';
import sheetsTableEnUS from '@univerjs/preset-sheets-table/locales/en-US';
import { UniverDocsHyperLinkPreset } from '@univerjs/preset-docs-hyper-link';
import docsLinkZhCN from '@univerjs/preset-docs-hyper-link/locales/zh-CN';
import docsLinkEnUS from '@univerjs/preset-docs-hyper-link/locales/en-US';
import { UniverDocsThreadCommentPreset } from '@univerjs/preset-docs-thread-comment';
import docsCommentZhCN from '@univerjs/preset-docs-thread-comment/locales/zh-CN';
import docsCommentEnUS from '@univerjs/preset-docs-thread-comment/locales/en-US';
import { ICommandService, IUniverInstanceService, CommandType } from '@univerjs/core';
import { IconManager, IFontService, IMenuManagerService } from '@univerjs/ui';
import { defaultTheme } from '@univerjs/themes';
import { CheckMarkIcon, PrintIcon } from '@univerjs/icons';
import { ICanvasColorService, UniverRenderEnginePlugin } from '@univerjs/engine-render';
import { UniverUIPlugin } from '@univerjs/ui';
import { UniverDocsPlugin } from '@univerjs/docs';
import { UniverDocsUIPlugin } from '@univerjs/docs-ui';
import { UniverDrawingPlugin } from '@univerjs/drawing';
import { UniverSlidesPlugin } from '@univerjs/slides';
import { UniverSlidesUIPlugin } from '@univerjs/slides-ui';
import uiZhCN from '@univerjs/ui/locale/zh-CN';
import docsUIZhCN from '@univerjs/docs-ui/locale/zh-CN';
import slidesUIZhCN from '@univerjs/slides-ui/locale/zh-CN';
import uiEnUS from '@univerjs/ui/locale/en-US';
import docsUIEnUS from '@univerjs/docs-ui/locale/en-US';
import slidesUIEnUS from '@univerjs/slides-ui/locale/en-US';

// The app's interface language, sent with office:load (Ahafrog.AF.I18n
// .surfaceLocale()); Chinese only when the app is Chinese, English otherwise
let localeType = LocaleType.EN_US;
const isZh = () => localeType == LocaleType.ZH_CN;

import '@univerjs/preset-sheets-core/lib/index.css';
import '@univerjs/preset-sheets-drawing/lib/index.css';
import '@univerjs/preset-docs-core/lib/index.css';
import '@univerjs/preset-docs-drawing/lib/index.css';
import '@univerjs/preset-sheets-filter/lib/index.css';
import '@univerjs/preset-sheets-sort/lib/index.css';
import '@univerjs/preset-sheets-conditional-formatting/lib/index.css';
import '@univerjs/preset-sheets-data-validation/lib/index.css';
import '@univerjs/preset-sheets-find-replace/lib/index.css';
import '@univerjs/preset-sheets-hyper-link/lib/index.css';
import '@univerjs/preset-sheets-note/lib/index.css';
import '@univerjs/preset-sheets-thread-comment/lib/index.css';
import '@univerjs/preset-sheets-table/lib/index.css';
import '@univerjs/preset-docs-hyper-link/lib/index.css';
import '@univerjs/preset-docs-thread-comment/lib/index.css';
import '@univerjs/slides-ui/lib/index.css';

import { workbookToXlsx, xlsxToWorkbook } from './convert/xlsx';
import { docxToDocument, documentToDocx, emptyDocument, htmlToDocument } from './convert/docx';
import { emptySlides, PAGE, pptxToSlides, slidesToPptx } from './convert/pptx';
import { deckToSlides, richifyDeck } from './convert/deck';
import { pack, unpack } from './package';
import { createReview } from './review';
import { createSlides } from './slides';
import { createFormatter, specFromDocx } from './format';
import { docxToSnapshot } from './convert/docx-import';
import { createTools, countText } from './docs/tools';
import { createMenubar } from './docs/menubar';
import { setLanguage, t } from './docs/strings';
import { canDraw, fallbackMap, fontList, fontNames } from './fonts/catalog';
import { chartSVG } from './sheets/charts';
import { createCharts } from './sheets/chartHost';
import { createChartDialog } from './sheets/chartDialog';
import { pivot } from './sheets/pivot';
import { createPivots } from './sheets/pivotHost';
import { createPivotDialog } from './sheets/pivotDialog';
import { rowsFromSelection } from './sheets/tabular';

type Kind = 'doc' | 'sheet' | 'slides';

const params = new URLSearchParams(location.search);
const instanceID = params.get('instanceID');
const kind = (params.get('kind') || 'doc') as Kind;

function post(type: string, payload: Record<string, any> = {}) {
	// A XUL type=content iframe's parent is itself; chrome listens on our window
	window.postMessage({ type, instanceID, ...payload }, '*');
}

let univer: any = null;
let univerAPI: any = null;
let unitID: string | null = null;
let saveTimer: number | null = null;

/**
 * Save shortly after the last change. Every debounced edit goes through this
 * one timer, so a flush or closing the tab catches all of them.
 */
function saveSoon(delay?: number) {
	if (saveTimer) {
		clearTimeout(saveTimer);
	}
	let now = Date.now();
	firstUnsaved ??= now;
	// A long document takes a noticeable moment to convert, so wait for a
	// longer pause in the typing -- but never let edits sit unsaved for
	// more than MAX_UNSAVED, however long the typing goes on
	delay ??= (currentSize() > 50000 ? 1500 : 600);
	// A save blocks the page for as long as it takes; a big spreadsheet
	// takes seconds, so the pause between saves grows with it, or editing
	// would be one long freeze
	delay = Math.max(delay, lastSaveMs * 3);
	delay = Math.max(0, Math.min(delay, firstUnsaved + Math.max(MAX_UNSAVED, lastSaveMs * 6) - now));
	saveTimer = window.setTimeout(saveWhenIdle, delay);
}

const MAX_UNSAVED = 5000;
// How long the last save took to convert and pack
let lastSaveMs = 0;
// When the oldest edit not yet saved was made
let firstUnsaved: number | null = null;
// An input method is composing: saving now would stall the candidate window
let composing = false;
window.addEventListener('compositionstart', () => composing = true, true);
window.addEventListener('compositionend', () => composing = false, true);

function saveWhenIdle() {
	saveTimer = null;
	if (composing) {
		saveTimer = window.setTimeout(saveWhenIdle, 300);
		return;
	}
	save();
}

function currentSize() {
	try {
		let unit = univer?.__getInjector().get(IUniverInstanceService).getUnit(unitID);
		return unit?.getBody?.()?.dataStream?.length || 0;
	}
	catch (e) {
		return 0;
	}
}
// The save in flight, and whether an edit landed while it ran
let saving: Promise<void> | null = null;
let dirty = false;
// Set when the file could not be read: nothing is written over it
let readOnly = false;
// Documents: the review layer, and the revisions part chrome hands us to pack
let review: ReturnType<typeof createReview> | null = null;
// Slides: describing the deck and applying accepted AI proposals (slides.ts)
let slides: ReturnType<typeof createSlides> | null = null;
let reviewJSON: string | null = null;
let formatter: ReturnType<typeof createFormatter> | null = null;
// Documents: the menu bar (docs/menubar.ts) and what its items do
let tools: ReturnType<typeof createTools> | null = null;
let menubar: ReturnType<typeof createMenubar> | null = null;
let charts: ReturnType<typeof createCharts> | null = null;
let chartDialog: ReturnType<typeof createChartDialog> | null = null;
let pivots: any = null;
let pivotDialog: any = null;
// Words chrome hands us in office:load (context menu, empty-page hint)
let strings: Record<string, string> = {};

/**
 * A primary scale for Univer's theme from the user's accent.
 *
 * Univer paints buttons and selection from primary-500/600 and links from
 * 600/700. The pastels are too light for that, so the deep end comes from
 * the accent's text shade (which the chrome side guarantees reads at 4.5:1)
 * and the light end from its soft tint.
 */
function themeFor(accent: any) {
	if (!accent) {
		return defaultTheme;
	}
	let mix = (a: string, b: string, t: number) => {
		let pa = [1, 3, 5].map(i => parseInt(a.slice(i, i + 2), 16));
		let pb = [1, 3, 5].map(i => parseInt(b.slice(i, i + 2), 16));
		return '#' + pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, '0')).join('');
	};
	let soft = accent.softLight;
	let fill = accent.fill;
	let deep = accent.textLight;
	return {
		...defaultTheme,
		primary: {
			50: mix(soft, '#ffffff', 0.4),
			100: soft,
			200: mix(soft, fill, 0.5),
			300: fill,
			400: mix(fill, deep, 0.35),
			500: mix(fill, deep, 0.6),
			600: deep,
			700: mix(deep, '#000000', 0.15),
			800: mix(deep, '#000000', 0.3),
			900: mix(deep, '#000000', 0.45),
		},
	};
}

function isDark() {
	return window.matchMedia?.('(prefers-color-scheme: dark)').matches;
}

// The app's raised dark surface (--af-surface-raised, dark)
const DARK_PAGE = [0x1e, 0x21, 0x28];

/**
 * Univer's dark mode inverts every colour it draws, so a white page became a
 * pure black sheet -- harsher than anything else in the app. Keep the
 * inversion for everything else, but let pure white (the page, white fills)
 * land on the app's dark surface instead of black.
 */
function softenDarkPage() {
	try {
		let colors: any = univer.__getInjector().get(ICanvasColorService);
		if (!colors || colors.__afDarkPage) {
			return;
		}
		let invert = colors._invertAlgo;
		// A slide is drawn as it will be shown and exported: its own
		// colours, in a dark editor too. Inverted, a light theme's page came
		// out near-black and every palette colour as its opposite
		colors._invertAlgo = kind == 'slides'
			? (rgb: number[]) => rgb.slice()
			: (rgb: number[]) => (rgb[0] >= 250 && rgb[1] >= 250 && rgb[2] >= 250
				? DARK_PAGE.slice()
				: invert(rgb));
		colors._darkModeCache?.clear();
		colors.__afDarkPage = true;
	}
	catch (e) {
		// A Univer without the service keeps its own dark page
	}
}

function start(accent: any) {
	let container = 'app';
	let theme = themeFor(accent);
	if (kind == 'sheet') {
		({ univer, univerAPI } = createUniver({
			locale: localeType,
			locales: { [localeType]: isZh()
				? mergeLocales(sheetsZhCN, sheetsDrawingZhCN, sheetsFilterZhCN, sheetsSortZhCN,
					sheetsCFZhCN, sheetsDVZhCN, sheetsFindZhCN, sheetsLinkZhCN, sheetsNoteZhCN,
					sheetsCommentZhCN, sheetsTableZhCN)
				: mergeLocales(sheetsEnUS, sheetsDrawingEnUS, sheetsFilterEnUS, sheetsSortEnUS,
					sheetsCFEnUS, sheetsDVEnUS, sheetsFindEnUS, sheetsLinkEnUS, sheetsNoteEnUS,
					sheetsCommentEnUS, sheetsTableEnUS) },
			theme,
			darkMode: isDark(),
			presets: [
				UniverSheetsCorePreset({ container, footer: { menus: true } }),
				UniverSheetsDrawingPreset(),
				UniverSheetsFilterPreset(),
				UniverSheetsSortPreset(),
				UniverSheetsConditionalFormattingPreset(),
				UniverSheetsDataValidationPreset(),
				UniverSheetsFindReplacePreset(),
				UniverSheetsHyperLinkPreset(),
				UniverSheetsNotePreset(),
				UniverSheetsThreadCommentPreset(),
				UniverSheetsTablePreset(),
			],
		}));
	}
	else if (kind == 'doc') {
		({ univer, univerAPI } = createUniver({
			locale: localeType,
			locales: { [localeType]: isZh()
				? mergeLocales(docsZhCN, docsDrawingZhCN, docsLinkZhCN, docsCommentZhCN)
				: mergeLocales(docsEnUS, docsDrawingEnUS, docsLinkEnUS, docsCommentEnUS) },
			theme,
			darkMode: isDark(),
			presets: [
				UniverDocsCorePreset({ container }),
				UniverDocsDrawingPreset(),
				UniverDocsHyperLinkPreset(),
				UniverDocsThreadCommentPreset(),
			],
		}));
	}
	else {
		// No open-source slides preset: register the plugins it would hold
		({ univer, univerAPI } = createUniver({
			locale: localeType,
			locales: { [localeType]: isZh()
				? mergeLocales(uiZhCN, docsUIZhCN, slidesUIZhCN)
				: mergeLocales(uiEnUS, docsUIEnUS, slidesUIEnUS) },
			theme,
			darkMode: isDark(),
			presets: [],
			plugins: [
				UniverRenderEnginePlugin,
				[UniverUIPlugin, { container }],
				UniverDocsPlugin,
				UniverDocsUIPlugin,
				UniverDrawingPlugin,
				UniverSlidesPlugin,
				UniverSlidesUIPlugin,
			],
		}));
	}
	offerDrawableFonts();
	// Follow the app's light/dark setting live
	// Installed once; it only acts while dark mode is on, so it also covers a
	// switch to dark later
	softenDarkPage();
	window.matchMedia?.('(prefers-color-scheme: dark)')
		.addEventListener('change', e => univerAPI?.toggleDarkMode?.(e.matches));

	// Every edit is a mutation; save shortly after the last one
	let commands = univer.__getInjector().get(ICommandService);
	commands.onCommandExecuted((command: any) => {
		if (command.type != CommandType.MUTATION) {
			// Univer's open-source slides edit through operations, not
			// mutations, so a slide edit never reached the save below. For a
			// deck, look again after an operation and save only if the content
			// really changed (selection, scroll and the like change nothing).
			if (kind == 'slides' && command.type == CommandType.OPERATION) {
				if (slidesCheckTimer) {
					clearTimeout(slidesCheckTimer);
				}
				slidesCheckTimer = window.setTimeout(saveSlidesIfChanged, 800);
			}
			return;
		}
		if (hint) {
			updateHint();
		}
		saveSoon();
	});
}

/**
 * The font list as this machine can draw it (fonts/catalog.ts): Word's faces
 * first, then the installed ones of Univer's own list. Univer's list is fixed
 * and mostly not installed, and marked a face missing even where another
 * face stands in for it.
 */
function offerDrawableFonts() {
	try {
		let fonts: any = univer.__getInjector().get(IFontService);
		fonts.fonts$.next(fontList(isZh(), fonts.getFonts()));
		fonts.isFontSupported = (family: string) => canDraw(family);
	}
	catch (e: any) {
		post('office:error', { message: 'font list unavailable: ' + (e?.message || e) });
	}
}

/**
 * Tell Univer what draws the fonts this machine lacks -- 宋体 on a Mac, say.
 * Worked out afresh on every open, since the file may have come from another
 * machine; the runs keep the names they were given.
 */
function standInFonts(snapshot: any) {
	let used = new Set<string>();
	let collect = (body: any) => (body?.textRuns || []).forEach((run: any) => fontNames(run.ts?.ff).forEach(n => used.add(n)));
	collect(snapshot.body);
	for (let part of [snapshot.headers, snapshot.footers, snapshot.notes]) {
		Object.values(part || {}).forEach((p: any) => collect(p?.body));
	}
	fontNames(snapshot.documentStyle?.textStyle?.ff).forEach(n => used.add(n));
	snapshot.documentStyle.fontFamilyFallbacks = fallbackMap([...used]);
}

let slidesCheckTimer: number | null = null;
// The deck as last saved, to tell a real slide edit from a selection
let lastSlidesJSON: string | null = null;

function saveSlidesIfChanged() {
	slidesCheckTimer = null;
	let snapshot = currentSnapshot();
	if (!snapshot) {
		return;
	}
	let json = JSON.stringify(snapshot);
	if (json === lastSlidesJSON) {
		return;
	}
	lastSlidesJSON = json;
	save();
}

const UNIT_TYPE: Record<Kind, any> = {
	doc: UniverInstanceType.UNIVER_DOC,
	sheet: UniverInstanceType.UNIVER_SHEET,
	slides: UniverInstanceType.UNIVER_SLIDE,
};

function emptySnapshot(id: string, title: string) {
	if (kind == 'sheet') {
		return {
			id, name: title, appVersion: '1.2.0', locale: localeType, styles: {},
			sheetOrder: ['sheet-1'],
			sheets: { 'sheet-1': { id: 'sheet-1', name: 'Sheet1', cellData: {}, rowCount: 200, columnCount: 26 } },
		};
	}
	if (kind == 'doc') {
		return emptyDocument(id, title);
	}
	return emptySlides(id, title);
}

const FORMAT: Record<string, string> = { doc: 'docx', sheet: 'xlsx', slides: 'pptx' };

async function toOffice(snapshot: any) {
	// A chart is ours, not Excel's: it goes into the .xlsx as a picture where
	// it sits. The live chart comes back from the packed snapshot on reopen
	if (kind == 'sheet') return workbookToXlsx(snapshot, charts ? await charts.exportImages() : []);
	if (kind == 'doc') return documentToDocx(snapshot, { suggestions: suggestionsForWord(), bibliography: bibliographyForWord() });
	return slidesToPptx(snapshot);
}

/** Which paragraphs are the bibliography (chrome's review part keeps it) */
function bibliographyForWord() {
	try {
		return reviewJSON ? JSON.parse(reviewJSON).bibliography || null : null;
	}
	catch (e) {
		return null;
	}
}

// The bibliography a file Word saved marks (docx-import.ts), as paragraph
// ids once they exist; chrome adopts it (importedBibliography)
let importedBibliography: string[] | null = null;

/**
 * Pending revisions, so Word shows them as tracked changes. A revisions
 * part we cannot read only means the .docx goes without them.
 */
function suggestionsForWord() {
	if (!review || !reviewJSON) {
		return undefined;
	}
	try {
		let revisions = JSON.parse(reviewJSON).revisions || [];
		return review.exportSuggestions(revisions, { ai: t('author.ai'), me: t('author.me') });
	}
	catch (e) {
		return undefined;
	}
}

async function fromImport(format: string, bytes: Uint8Array, id: string, title: string) {
	if (format == 'xlsx') return xlsxToWorkbook(bytes, id, title);
	if (format == 'docx') return (await docxToDocument(bytes, id, title)).snapshot;
	if (format == 'pptx') return pptxToSlides(bytes, id, title);
	if (format == 'html') return htmlToDocument(new TextDecoder().decode(bytes), id, title);
	// A design page read box by box (Studio's editable export, deck.ts)
	if (format == 'deck') return deckToSlides(JSON.parse(new TextDecoder().decode(bytes)), id, title, () => emptySlides(id, title));
	throw new Error('cannot import ' + format);
}

function currentSnapshot() {
	if (!univer || !unitID) {
		return null;
	}
	let unit = univer.__getInjector().get(IUniverInstanceService).getUnit(unitID);
	if (!unit) {
		return null;
	}
	// save() includes resources -- drawings, filters, comments, links -- that
	// getSnapshot() leaves out
	if (kind == 'sheet' && univerAPI.getActiveWorkbook) {
		return univerAPI.getActiveWorkbook()?.save() || unit.getSnapshot();
	}
	if (kind == 'doc' && univerAPI.getActiveDocument) {
		return univerAPI.getActiveDocument()?.save() || unit.getSnapshot();
	}
	return unit.getSnapshot();
}

/**
 * Convert and pack the current state, one save at a time: converting takes
 * long enough that two overlapping saves could otherwise land out of order.
 */
function save(): Promise<void> {
	saveTimer = null;
	if (readOnly) {
		return Promise.resolve();
	}
	if (saving) {
		dirty = true;
		return saving;
	}
	saving = (async () => {
		do {
			dirty = false;
			firstUnsaved = null;
			let snapshot = currentSnapshot();
			if (!snapshot) {
				break;
			}
			try {
				let started = Date.now();
				let bytes = await pack(await toOffice(snapshot), snapshot, reviewJSON);
				lastSaveMs = Date.now() - started;
				post('office:save', { bytes });
			}
			catch (e: any) {
				post('office:error', { message: 'save failed: ' + (e?.message || e) });
				// The .docx could not be written, but the work must not be lost:
				// chrome keeps the snapshot as the journal, which the next open
				// prefers over an older file
				try {
					post('office:journal', { snapshot: JSON.stringify(snapshot) });
				}
				catch (err) {
					// Nothing more to do here
				}
			}
		} while (dirty);
	})().finally(() => {
		saving = null;
	});
	return saving;
}

async function onLoad(data: any) {
	let title = data.title || '';
	reviewJSON = data.review || null;
	strings = data.strings || {};
	localeType = /^zh/i.test(data.locale || '') ? LocaleType.ZH_CN : LocaleType.EN_US;
	setLanguage(isZh());
	document.documentElement.lang = isZh() ? 'zh-CN' : 'en';
	let id = 'af-' + (instanceID || '0');
	let snapshot: any = null;
	// Saved now, so the file on disk is never left as the empty placeholder,
	// an un-packed import, or older than the journal
	let writeNow = true;
	try {
		if (data.journal) {
			// Edits from a close that could not finish converting
			snapshot = JSON.parse(data.journal);
		}
		else if (data.import) {
			// HTML, or an old-format working file being moved to Office format
			snapshot = data.import.format == 'snapshot'
				? JSON.parse(new TextDecoder().decode(new Uint8Array(data.import.bytes)))
				: await fromImport(data.import.format, new Uint8Array(data.import.bytes), id, title);
		}
		else if (data.bytes?.length) {
			let bytes = new Uint8Array(data.bytes);
			snapshot = await unpack(bytes);
			if (snapshot) {
				writeNow = false;
			}
			else {
				// Saved by Word, Excel, WPS... or a file the user dropped in
				snapshot = await fromImport(FORMAT[kind], bytes, id, title);
			}
		}
	}
	catch (e: any) {
		post('office:error', { message: 'could not read the file: ' + (e?.message || e) });
		// Never overwrite a file we could not read
		writeNow = false;
		readOnly = true;
	}
	snapshot ||= emptySnapshot(id, title);
	// Documents saved before pages were turned on get them too
	if (kind == 'doc') {
		snapshot.documentStyle ||= {};
		snapshot.documentStyle.documentFlavor ||= DocumentFlavor.TRADITIONAL;
		standInFonts(snapshot);
	}
	if (kind == 'slides' && !snapshot.pageSize) {
		snapshot.pageSize = PAGE;
	}
	if (kind == 'slides') {
		// Plain text boxes as rich ones, drawn where they will export
		richifyDeck(snapshot);
	}
	start(data.accent);
	unitID = snapshot.id;
	if (kind == 'doc') {
		review = createReview(univer, univerAPI, snapshot.id, post);
		// Revisions are anchored by paragraph id; Word's paragraphs have none
		review.ensureIDs(snapshot);
		let span = snapshot.documentStyle?.ahafrog?.bibliography;
		if (span) {
			importedBibliography = (snapshot.body?.paragraphs || [])
				// A paragraph's mark sits at its end: the last one's is the span's end
				.filter((p: any) => p.startIndex >= span.start && p.startIndex <= span.end)
				.map((p: any) => p.paragraphId);
			delete snapshot.documentStyle.ahafrog.bibliography;
		}
	}
	univer.createUnit(UNIT_TYPE[kind], snapshot);
	if (readOnly && kind == 'sheet') {
		// Nothing typed here would be saved, so nothing can be typed
		try {
			univerAPI.getActiveWorkbook()?.setEditable(false);
		}
		catch (e) {
			// An older Univer without it: the error toast still says so
		}
	}
	if (kind == 'slides') {
		// What opening the deck looks like, so selecting a slide is not a change
		setTimeout(() => {
			let loaded = currentSnapshot();
			lastSlidesJSON = loaded ? JSON.stringify(loaded) : null;
		}, 0);
	}
	if (kind == 'slides') {
		slides = createSlides(univer, () => unitID, () => save(), post, strings, saveSoon, (id) => {
			unitID = id;
		});
	}
	if (kind == 'sheet') {
		// Registered before the first paint so a reopened sheet's charts find
		// their component instead of coming back as an empty box
		charts = createCharts({ univerAPI, saveSoon: () => saveSoon() });
		charts.register();
		chartDialog = createChartDialog(charts, isZh, (message) => post('office:error', { message }));
		pivots = createPivots({ univerAPI, saveSoon: () => saveSoon(), isZh });
		// A pivot already in the file rebuilds itself from the records as
		// they are now, so reopening never shows last week's numbers
		pivots.watch();
		pivotDialog = createPivotDialog(pivots, isZh, (message) => post('office:error', { message }));
	}
	if (kind == 'sheet') {
		addChartMenu();
		addPivotMenu();
	}
	if (kind == 'doc') {
		formatter = createFormatter(univer, snapshot.id);
		tools = createTools({ univer, univerAPI, unitID: snapshot.id, post, review, saveSoon: () => saveSoon(), isZh });
		menubar = createMenubar(tools, { post, strings });
		addRibbonButtons();
		review?.installCitationChip({ open: strings['cite-open'] });
		addContextMenu();
		addShortcuts();
		updateHint();
	}
	// Chrome can call into the document from here on
	post('office:loaded');
	document.getElementById('skeleton')?.remove();
	if (writeNow) {
		save();
	}
}

/**
 * AI items in Univer's own right-click menu. Chrome runs them: the host only
 * says which was picked.
 */
function addContextMenu() {
	let items: [string, string][] = [
		['create', strings.create || 'AI'],
		['rewrite', strings.rewrite || 'AI'],
		['polish', strings.polish || 'AI'],
		['proofread', strings.proofread || 'AI'],
		['suggest-citations', strings['suggest-citations'] || 'AI'],
		['insert-citation', strings['insert-citation'] || 'Cite'],
	];
	try {
		items.forEach(([action, title], i) => {
			univerAPI.createMenu({
				id: 'ahafrog.ai.' + action,
				title,
				order: i,
				action: () => post('office:menu', { action }),
			}).appendTo(['contextMenu.mainArea', 'contextMenu.others']);
		});
	}
	catch (e: any) {
		post('office:error', { message: 'context menu unavailable: ' + (e?.message || e) });
	}
}

/**
 * What Google Docs' toolbar has and Univer's lacks, beside Univer's own
 * buttons: print, spelling, line spacing and the two indents. Each runs
 * the menu bar's item of the same name.
 */
function addRibbonButtons() {
	let items: [string, string, string][] = [
		['print', 'AfPrintIcon', t('file.print')],
		['spelling', 'AfSpellingIcon', t('tools.spelling')],
		['spacing-custom', 'ParagraphSettingIcon', t('format.spacing')],
		['indent-less', 'LineIndentDecreaseIcon', t('format.indent.less')],
		['indent-more', 'LineIndentIncreaseIcon', t('format.indent.more')],
	];
	try {
		// Icons Univer's own menus do not use, so it has not registered them
		univer.__getInjector().get(IconManager).register({ AfPrintIcon: PrintIcon, AfSpellingIcon: CheckMarkIcon });
		items.forEach(([id, icon, title], i) => {
			univerAPI.createMenu({
				id: 'ahafrog.docs.' + id,
				title,
				tooltip: title,
				icon,
				order: 100 + i,
				action: () => menubar?.runByID(id),
			}).appendTo('ribbon.start.others');
		});
	}
	catch (e: any) {
		post('office:error', { message: 'toolbar buttons unavailable: ' + (e?.message || e) });
	}
}

/**
 * Chart, on the ribbon and on the right-click menu.
 *
 * Univer 1.2's open presets have no chart at all, so the whole menu is ours.
 * One item, not a menu of kinds: the kind is the least of what a research
 * chart needs set, and a menu of kinds leaves the error column unreachable.
 * It sits on the context menu too because the gesture is "these cells, as a
 * chart", and the cells are already under the pointer.
 */
function addChartMenu() {
	let title = isZh() ? '图表…' : 'Chart\u2026';
	try {
		univerAPI.createMenu({
			id: 'ahafrog.sheets.chart',
			title,
			tooltip: title,
			order: 100,
			action: () => chartDialog!.open(),
		}).appendTo(['ribbon.start.others', 'contextMenu.others']);
	}
	catch (e: any) {
		post('office:error', { message: 'chart menu unavailable: ' + (e?.message || e) });
	}
}

/**
 * Pivot table, on the ribbon and on the right-click menu.
 *
 * Beside the chart item, and for the same reason: Univer 1.2's open presets
 * have no pivot, and the gesture is "these records, summarised", with the
 * records already under the pointer.
 */
function addPivotMenu() {
	let title = isZh() ? '数据透视表…' : 'Pivot table…';
	try {
		univerAPI.createMenu({
			id: 'ahafrog.sheets.pivot',
			title,
			tooltip: title,
			order: 101,
			action: () => pivotDialog!.open(),
		}).appendTo(['ribbon.start.others', 'contextMenu.others']);
	}
	catch (e: any) {
		post('office:error', { message: 'pivot menu unavailable: ' + (e?.message || e) });
	}
}

/**
 * The AI writing box: ⌘J / Ctrl+J, or Control pressed twice (as WPS does).
 */
function addShortcuts() {
	let lastControl = 0;
	window.addEventListener('keydown', (e) => {
		if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() == 'j') {
			e.preventDefault();
			e.stopPropagation();
			post('office:menu', { action: 'create' });
		}
	}, true);
	window.addEventListener('keyup', (e) => {
		if (e.key != 'Control') {
			lastControl = 0;
			return;
		}
		let now = Date.now();
		if (now - lastControl < 400) {
			lastControl = 0;
			post('office:menu', { action: 'create' });
		}
		else {
			lastControl = now;
		}
	}, true);
	window.addEventListener('keydown', (e) => {
		if (e.key != 'Control') {
			lastControl = 0;
		}
	}, true);
}

/**
 * An empty document says how to call the AI writing box.
 */
let hint: HTMLElement | null = null;
function updateHint() {
	if (kind != 'doc' || !strings.hint) {
		return;
	}
	// Anything but paragraph and section marks (an image, a table, a space
	// typed on purpose): one regex pass that stops at the first, not a split
	// of every paragraph on each keystroke of a long document
	let unit = univer?.__getInjector().get(IUniverInstanceService).getUnit(unitID);
	let text = /[^\r\n]/.test(unit?.getBody()?.dataStream || '');
	if (!hint) {
		hint = document.createElement('div');
		hint.className = 'office-hint';
		hint.textContent = strings.hint;
		document.body.append(hint);
	}
	hint.hidden = !!text;
}

async function onCall(data: any) {
	try {
		let value: any;
		if (data.method == 'setReview') {
			reviewJSON = data.args?.json || null;
			// Written now: a revision is a decision the user is waiting on
			if (saveTimer) {
				clearTimeout(saveTimer);
				saveTimer = null;
			}
			await save();
			value = true;
		}
		else if (data.method == 'runCommand') {
			// Run a Univer command as the UI would (tests: slide edits arrive as
			// operations, which the save path has to notice)
			value = await univer.__getInjector().get(ICommandService)
				.executeCommand(data.args?.id, { unitId: unitID, ...(data.args?.params || {}) });
		}
		else if (data.method == 'contextMenuIDs') {
			// Which items the right-click menu holds (tests)
			let ids: string[] = [];
			let walk = (nodes: any[]) => nodes?.forEach((n: any) => {
				ids.push(n.key);
				walk(n.children);
			});
			walk(univer.__getInjector().get(IMenuManagerService).getMenuByPositionKey('contextMenu.mainArea'));
			value = ids;
		}
		else if (data.method == 'fonts') {
			// The font list, what it cannot draw, and the stand-ins (tests)
			let listed = univer.__getInjector().get(IFontService).getFonts().map((f: any) => f.value);
			let unit = univer.__getInjector().get(IUniverInstanceService).getUnit(unitID);
			value = {
				listed,
				undrawable: listed.filter((f: string) => !canDraw(f)),
				standIns: unit?.getSnapshot()?.documentStyle?.fontFamilyFallbacks || {},
			};
		}
		else if (data.method == 'docsAction') {
			// A menu bar item by id (tests, and chrome)
			value = await menubar!.runByID(data.args.id);
		}
		else if (data.method == 'importedBibliography') {
			value = importedBibliography;
			importedBibliography = null;
		}
		else if (data.method == 'docsMenuIDs') {
			value = menubar!.ids();
		}
		else if (data.method == 'setMode') {
			menubar!.setMode(data.args.mode);
			value = tools!.mode();
		}
		else if (data.method == 'paste') {
			// The clipboard, read by chrome for Edit > Paste
			value = await tools!.paste(data.args || {});
		}
		else if (data.method == 'tableRows') {
			// Text as rows: a selected table, or a block pasted out of a
			// spreadsheet. What the chart dialog reads
			value = rowsFromSelection(data.args.text || '');
		}
		else if (data.method == 'selectedRows') {
			value = tools!.selectedRows();
		}
		else if (data.method == 'insertFootnote') {
			value = await tools!.insertFootnote(data.args.text);
		}
		else if (data.method == 'footnotes') {
			value = tools!.footnotes();
		}
		else if (data.method == 'insertCaption') {
			value = await tools!.insertCaption(data.args.kind, data.args.text || '');
		}
		else if (data.method == 'captions') {
			value = tools!.captions();
		}
		else if (data.method == 'insertCrossReference') {
			value = await tools!.insertCrossReference(data.args.captionId);
		}
		else if (data.method == 'crossReferences') {
			value = tools!.crossReferences();
		}
		else if (data.method == 'insertCaptionList') {
			value = await tools!.insertCaptionList(data.args.kind);
		}
		else if (data.method == 'captionLists') {
			value = tools!.captionLists();
		}
		else if (data.method == 'renumberCaptions') {
			value = await tools!.renumberCaptions();
		}
		else if (data.method == 'removeRange') {
			// Deleting a caption or a bookmark without deleting its text
			value = await tools!.removeRange(data.args.rangeId);
		}
		else if (data.method == 'wordCount') {
			value = { ...countText(String(tools!.body().dataStream || '')), pages: tools!.pageCount() };
		}
		else if (data.method == 'find') {
			value = tools!.matches(data.args.query, data.args);
		}
		else if (data.method == 'replaceAll') {
			value = tools!.replaceAll(data.args.query, data.args.replacement, data.args);
		}
		else if (data.method == 'docxParagraphs') {
			// Another .docx's paragraphs (Tools > Compare documents)
			let other = await docxToSnapshot(new Uint8Array(data.args.bytes), 'compare', '');
			// Split as review.ts paragraphs() splits this one, so the two line up:
			// paragraphs holding tables or images are blocks, not prose
			let stream: string = other.body.dataStream;
			let at = 0;
			value = other.body.paragraphs.map((p: any) => {
				let raw = stream.slice(at, p.startIndex).replace(/^\n+/, '');
				at = p.startIndex + 1;
				return { text: raw, block: /[\x00-\x08\x0a-\x1f]/.test(raw) };
			});
		}
		else if (data.method == 'formatDescribe') {
			value = formatter!.describe();
		}
		else if (data.method == 'formatApply') {
			value = formatter!.apply(data.args.spec);
			save();
		}
		else if (data.method == 'formatRestore') {
			value = formatter!.restore(data.args.before);
			save();
		}
		else if (data.method == 'insertChart') {
			value = charts!.insert(data.args.spec, data.args.range);
		}
		else if (data.method == 'charts') {
			value = charts!.list();
		}
		else if (data.method == 'updateChart') {
			value = charts!.update(data.args.id, data.args.spec || {});
		}
		else if (data.method == 'removeChart') {
			value = charts!.remove(data.args.id);
		}
		else if (data.method == 'chartImage') {
			// What a chart is showing right now -- for export, and for tests
			value = charts!.svgOf(data.args.id, data.args.width, data.args.height);
		}
		else if (data.method == 'selectRange') {
			// Select a block of cells as a click-drag would (chrome, tests)
			let ws = univerAPI.getActiveWorkbook()?.getActiveSheet();
			let r = data.args.range;
			ws?.setActiveRange(ws.getRange(r.startRow, r.startColumn,
				r.endRow - r.startRow + 1, r.endColumn - r.startColumn + 1));
			value = ws?.getActiveRange?.()?.getRange?.() || null;
		}
		else if (data.method == 'pivotOf') {
			// Rows in, table out, no sheet involved -- the same way chartSVG
			// lets the drawing be checked without a canvas
			value = pivot(data.args.rows || [], data.args.spec, isZh());
		}
		else if (data.method == 'createPivot') {
			value = pivots!.create(data.args.spec, data.args.source);
		}
		else if (data.method == 'pivotWakeups') {
			value = pivots!.wakeups();
		}
		else if (data.method == 'pivots') {
			value = pivots!.list();
		}
		else if (data.method == 'pivotTable') {
			// The table as it stands, without reading the sheet it is on:
			// what the pivot says the records add up to
			let place = pivots!.get(data.args.sheetId);
			value = place ? pivots!.tableOf(place) : null;
		}
		else if (data.method == 'refreshPivot') {
			value = data.args.sheetId ? pivots!.refresh(data.args.sheetId) : pivots!.refreshAll();
		}
		else if (data.method == 'updatePivot') {
			value = pivots!.update(data.args.sheetId, data.args.spec || {});
		}
		else if (data.method == 'removePivot') {
			value = pivots!.remove(data.args.sheetId);
		}
		else if (data.method == 'pivotFields') {
			value = pivots!.fieldNames(data.args.source, data.args.headerRow !== false);
		}
		else if (data.method == 'openPivotDialog') {
			pivotDialog!.open();
			value = true;
		}
		else if (data.method == 'sheetValues') {
			// What is actually written on a sheet, for the tests
			let wb = univerAPI.getActiveWorkbook?.();
			let ws = data.args.sheetId ? wb?.getSheetBySheetId?.(data.args.sheetId) : wb?.getActiveSheet?.();
			value = ws
				? ws.getRange(0, 0, data.args.rows || 20, data.args.columns || 12).getValues()
				: null;
		}
		else if (data.method == 'openChartDialog') {
			// The options panel, from chrome or from a test
			chartDialog!.open();
			value = true;
		}
		else if (data.method == 'chartPng') {
			// The chart as pixels, for export and for dropping into a paper
			value = await charts!.pngOf(data.args.id, data.args || {});
		}
		else if (data.method == 'chartSVG') {
			// A block of cells as an SVG chart. Pure -- no grid, no renderer, so
			// the same call serves the float DOM, the exporter and the tests
			value = chartSVG(data.args.spec || { type: 'column' }, data.args.rows || []);
		}
		else if (data.method == 'formatSpecFromDocx') {
			let spec = await specFromDocx(new Uint8Array(data.args.bytes));
			let h = spec.headings?.['1'] || null;
			value = { spec, look: { body: spec.body, heading: h ? { ...spec.body, ...h } : null, margins: spec.margins } };
		}
		else {
			let fn = review?.methods[data.method] || slides?.methods[data.method];
			if (!fn) {
				throw new Error('no such method: ' + data.method);
			}
			value = await fn(data.args || {});
		}
		post('office:result', { token: data.token, value });
	}
	catch (e: any) {
		post('office:result', { token: data.token, error: String(e?.message || e) });
	}
}

async function onExport(data: any) {
	let snapshot = currentSnapshot();
	try {
		let bytes: Uint8Array;
		if (data.format == 'json') {
			bytes = new TextEncoder().encode(JSON.stringify(snapshot, null, '\t'));
		}
		else bytes = await toOffice(snapshot);
		post('office:exported', { token: data.token, bytes });
	}
	catch (e: any) {
		post('office:exported', { token: data.token, bytes: null, error: String(e?.message || e) });
	}
}

window.addEventListener('message', (e) => {
	let data = e.data;
	if (!data || String(data.instanceID) !== String(instanceID)) {
		return;
	}
	if (data.type == 'office:load') {
		onLoad(data).catch(err => post('office:error', { message: String(err?.message || err) }));
	}
	else if (data.type == 'office:flush') {
		if (saveTimer) {
			clearTimeout(saveTimer);
			save();
		}
		Promise.resolve(saving).then(() => post('office:flushed', { token: data.token }));
	}
	else if (data.type == 'office:export') {
		onExport(data);
	}
	else if (data.type == 'office:call') {
		onCall(data);
	}
	else if (data.type == 'office:theme') {
		univerAPI?.setTheme?.(themeFor(data.accent));
	}
});

// Losing the last half-second of typing on close is the bug every editor
// host here has had once; flush on the way out
//
// Converting is asynchronous and the page is going away, so what is left is
// handed over as a snapshot; chrome keeps it as a journal and the next open
// finishes the save.
window.addEventListener('pagehide', () => {
	if (saveTimer || saving) {
		if (saveTimer) {
			clearTimeout(saveTimer);
		}
		let snapshot = currentSnapshot();
		if (snapshot && !readOnly) {
			post('office:journal', { snapshot: JSON.stringify(snapshot) });
		}
	}
});

// setTimeout, never requestAnimationFrame: an unpainted XUL iframe never
// fires rAF (see the loader-rAF note)
setTimeout(() => post('office:ready'), 0);
