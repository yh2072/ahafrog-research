// Which fonts the document editor offers, and what draws a font this
// machine does not have.
//
// A .docx names fonts as Word knows them -- 宋体, SimHei, Calibri -- and most
// of those are not on a Mac. Univer's own list is a fixed set of macOS names,
// offered whether or not they are installed, so a pick often changed nothing
// on screen, and a Chinese document had none of the faces its author expects.
//
// Ported from GenOffice (Apache-2.0, Copyright 2026 Mainfunc, Inc.): the
// candidate lists per interface language (packages/ui/src/font-list.ts,
// packages/i18n/src/font-names.ts), the stand-in chains for Word's faces
// (apps/docs/src/renderer/text-layout/font-rules/css-chains.ts), availability
// by measuring (apps/docs/src/renderer/font-check.ts), the East Asian name
// test (apps/docs/src/renderer/font-list.ts) and Word's named Chinese sizes
// (apps/docs/src/renderer/font-sizes.ts). Rewritten for Univer: the chains
// become a document's fontFamilyFallbacks, the list goes to its font service.

const LATIN = [
	'Arial', 'Times New Roman', 'Calibri', 'Cambria', 'Georgia', 'Verdana', 'Tahoma',
	'Garamond', 'Trebuchet MS', 'Helvetica', 'Courier New', 'Consolas', 'Impact',
];

const SIMPLIFIED = ['宋体', '黑体', '楷体', '仿宋', '微软雅黑', '等线', '华文中宋', '仿宋_GB2312', '楷体_GB2312'];

// Word's faces -> what can draw them here, nearest first. Keys are lower
// case; a face is listed under each spelling a document may use for it.
const SONG = ['SimSun', 'Songti SC', 'STSong', 'Noto Serif CJK SC', 'Noto Serif SC'];
const HEI = ['SimHei', 'Heiti SC', 'STHeiti', 'PingFang SC', 'Microsoft YaHei', 'Noto Sans CJK SC', 'Noto Sans SC'];
const KAI = ['KaiTi', 'STKaiti', 'Kaiti SC'];
const FANG = ['FangSong', 'STFangsong'];
const YAHEI = ['Microsoft YaHei', 'PingFang SC', 'Heiti SC', 'Noto Sans CJK SC', 'Noto Sans SC'];
const DENG = ['DengXian', 'PingFang SC', 'Microsoft YaHei', 'Noto Sans CJK SC', 'Noto Sans SC'];
const ZHONGSONG = ['STZhongsong', 'Songti SC', 'STSong', 'SimSun'];

const STAND_INS: Record<string, string[]> = {
	'宋体': SONG, 'simsun': ['宋体', ...SONG], '新宋体': SONG, 'nsimsun': SONG,
	'黑体': HEI, 'simhei': ['黑体', ...HEI],
	'楷体': KAI, 'kaiti': ['楷体', ...KAI], '楷体_gb2312': KAI, 'kaiti_gb2312': KAI,
	'仿宋': FANG, 'fangsong': ['仿宋', ...FANG], '仿宋_gb2312': FANG, 'fangsong_gb2312': FANG,
	'微软雅黑': YAHEI, 'microsoft yahei': ['微软雅黑', ...YAHEI],
	'等线': DENG, 'dengxian': ['等线', ...DENG], '等线 light': DENG, 'dengxian light': DENG,
	'华文中宋': ZHONGSONG, 'stzhongsong': ['华文中宋', ...ZHONGSONG],
	'方正小标宋简体': ZHONGSONG,
	'calibri': ['Carlito', 'Helvetica Neue', 'Arial'],
	'calibri light': ['Carlito', 'Helvetica Neue', 'Arial'],
	'aptos': ['Helvetica Neue', 'Arial'],
	'cambria': ['Caladea', 'Georgia', 'Times New Roman'],
	'cambria math': ['STIX Two Math', 'Caladea', 'Georgia'],
	'times new roman': ['Liberation Serif', 'Times'],
	'arial': ['Liberation Sans', 'Helvetica'],
	'courier new': ['Liberation Mono', 'Courier', 'Menlo'],
	'consolas': ['Menlo', 'Courier New'],
	'segoe ui': ['Helvetica Neue', 'Helvetica', 'Arial'],
	'tahoma': ['Verdana', 'Helvetica'],
	'garamond': ['Baskerville', 'Georgia'],
	'palatino linotype': ['Palatino', 'Book Antiqua'],
	'book antiqua': ['Palatino'],
};

const EAST_ASIAN = /[\u2E80-\u9FFF\uF900-\uFAFF\u3040-\u30FF\u31F0-\u31FF\uAC00-\uD7AF]|sim(sun|hei)|nsimsun|kaiti|fangsong|dengxian|yahei|jhenghei|mingliu|songti|heiti|pingfang|hiragino|st(zhongsong|song|kaiti|fangsong|heiti|xihei)|noto (sans|serif) (cjk|sc|tc|jp|kr)|source han|yu (gothic|mincho)|meiryo|ms (p?gothic|p?mincho)|malgun|batang|gulim|dotum/i;

/**
 * Whether a font name is one for Chinese, Japanese or Korean text. Word keeps
 * two fonts on a run -- one for Latin (w:ascii), one for East Asian text
 * (w:eastAsia) -- and this says which of the two a name belongs in.
 */
export function isEastAsianFontName(name: string) {
	return EAST_ASIAN.test(String(name || '').normalize('NFKC'));
}

/** The names in a font value: 'Times New Roman, 宋体' -> both, unquoted */
export function fontNames(ff?: string | null) {
	return String(ff || '').split(',').map(s => s.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean);
}

/**
 * Which font goes in which of Word's slots for a run.
 *
 * A value may name two ('Times New Roman, 宋体', as a file from Word arrives):
 * the first Latin name is the Latin slot, the first East Asian one the East
 * Asian slot. A single East Asian name fills both -- the editor draws all of
 * the run in it, and Word then does too. A single Latin name keeps whatever
 * East Asian font the run had (legacy snapshots carry it apart), as Word does
 * when only the Latin font is changed.
 */
export function fontSlots(ff?: string | null, legacyEastAsia?: string | null) {
	let names = fontNames(ff);
	if (!names.length) {
		return legacyEastAsia ? { eastAsia: legacyEastAsia } : null;
	}
	let latin = names.find(n => !isEastAsianFontName(n));
	let east = names.find(isEastAsianFontName);
	if (latin) {
		return { ascii: latin, eastAsia: east || legacyEastAsia || latin };
	}
	return { ascii: east, eastAsia: east };
}

/** One value for a run from Word's two slots */
export function fontValue(ascii?: string | null, eastAsia?: string | null) {
	if (ascii && eastAsia && ascii != eastAsia && isEastAsianFontName(eastAsia) && !isEastAsianFontName(ascii)) {
		return ascii + ', ' + eastAsia;
	}
	return ascii || eastAsia || undefined;
}

// A family this machine lacks takes the generic fallback's exact metrics.
// document.fonts.check() cannot tell: Gecko answers true for any system name.
const SAMPLE = '永体宋黑Wmg10';
let context: CanvasRenderingContext2D | null | undefined;
let known = new Map<string, boolean>();

export function isInstalled(family: string) {
	let key = family.toLowerCase();
	let hit = known.get(key);
	if (hit !== undefined) {
		return hit;
	}
	if (context === undefined) {
		try {
			context = document.createElement('canvas').getContext('2d');
		}
		catch (e) {
			context = null;
		}
	}
	if (!context) {
		// Cannot measure: offering a name that may be missing beats hiding one that is there
		return true;
	}
	let cx = context;
	let quoted = '"' + family.replace(/["\\]/g, '') + '"';
	let width = (stack: string) => {
		cx.font = '16px ' + stack;
		return cx.measureText(SAMPLE).width;
	};
	let installed = width(quoted + ', monospace') !== width('monospace')
		|| width(quoted + ', sans-serif') !== width('sans-serif');
	known.set(key, installed);
	return installed;
}

/** The installed face that draws a font this machine lacks, if any */
export function standInFor(family: string) {
	if (isInstalled(family)) {
		return null;
	}
	return (STAND_INS[family.toLowerCase()] || []).find(isInstalled) || null;
}

/** Whether a pick of this font will show: it is installed, or something stands in */
export function canDraw(family: string) {
	return isInstalled(family) || !!standInFor(family);
}

/**
 * A document's fontFamilyFallbacks: each of Word's faces missing here -> the
 * installed face that draws it. Only for display; the document keeps the
 * name it was given, so Word and a machine that has the font see no change.
 *
 * @param used - Fonts the document names, to cover spellings the table has
 *     under another case
 */
export function fallbackMap(used: string[] = []) {
	let map: Record<string, string> = {};
	let add = (name: string) => {
		let standIn = standInFor(name);
		if (standIn) {
			map[name] = standIn;
		}
	};
	// The lookup is by the exact name a run carries, so each face goes in
	// under the spellings documents use: as keyed, Capitalised, and as the
	// chains themselves spell the Windows names (SimSun, KaiTi, DengXian)
	for (let key of Object.keys(STAND_INS)) {
		add(key);
		add(key.replace(/(^|[\s_])([a-z])/g, (m, gap, letter) => gap + letter.toUpperCase()));
	}
	[...Object.values(STAND_INS).flat(), ...LATIN, ...SIMPLIFIED, ...used].forEach(add);
	return map;
}

/**
 * The font list: Word's faces first -- Chinese ones first in a Chinese
 * interface -- then whatever else of the editor's own list is installed.
 * Nothing is offered that would not change the text on screen.
 *
 * @param others - The editor's own list ({ value, label }), filtered here
 */
export function fontList(zh: boolean, others: { value: string; label: string; category?: string }[] = []) {
	let word = (zh ? [...SIMPLIFIED, ...LATIN] : [...LATIN, ...SIMPLIFIED]).filter(canDraw);
	let seen = new Set(word.map(n => n.toLowerCase()));
	let rest = others.filter((font) => {
		let key = String(font.value).toLowerCase();
		if (seen.has(key) || !isInstalled(font.value)) {
			return false;
		}
		seen.add(key);
		return true;
	});
	return [...word.map(name => ({ value: name, label: name })), ...rest];
}

// Word's Chinese size names (初号 ... 八号), largest first
const NAMED_SIZES: [string, number][] = [
	['初号', 42], ['小初', 36], ['一号', 26], ['小一', 24], ['二号', 22], ['小二', 18], ['三号', 16], ['小三', 15],
	['四号', 14], ['小四', 12], ['五号', 10.5], ['小五', 9], ['六号', 7.5], ['小六', 6.5], ['七号', 5.5], ['八号', 5],
];

export function namedFontSizes() {
	return NAMED_SIZES.map(([name, pt]) => ({ name, pt }));
}

const SIZES_CJK = [5, 5.5, 6.5, 7.5, 8, 9, 10, 10.5, 11, 12, 14, 16, 18, 20, 22, 24, 26, 28, 36, 48, 72];
const SIZES_LATIN = [8, 9, 10, 11, 12, 14, 16, 18, 20, 22, 24, 26, 28, 36, 48, 72];
const SIZE_MIN = 1;
const SIZE_MAX = 1638;

/**
 * The next size up or down, as Word steps: along the list for the interface
 * language; past its top by tens (80, 90, ...), below its bottom a point at
 * a time.
 */
export function stepFontSize(base: number, direction: 1 | -1, zh: boolean) {
	let list = zh ? SIZES_CJK : SIZES_LATIN;
	let min = list[0];
	let max = list[list.length - 1];
	if (direction == 1) {
		if (base >= max) {
			return Math.min(SIZE_MAX, base < 80 ? 80 : Math.floor(base / 10) * 10 + 10);
		}
		if (base < min) {
			return Math.min(min, Math.floor(base) + 1);
		}
		return list.find(s => s > base) ?? max;
	}
	if (base > max) {
		return base > 80 ? Math.ceil(base / 10) * 10 - 10 : max;
	}
	if (base <= min) {
		return Math.max(SIZE_MIN, Math.ceil(base) - 1);
	}
	return [...list].reverse().find(s => s < base) ?? min;
}
