// A Word document's theme (word/theme/theme1.xml): the fonts and colours
// that runs point at by role -- "the body font", "accent 1" -- instead of by
// name.
//
// Ported from GenOffice's docx-engine (packages/docx-engine/src/theme.ts,
// Apache-2.0, Copyright 2026 Mainfunc, Inc.), reading only: the editor keeps
// the resolved font and colour on the run and writes those back.

export interface Theme {
	major: { latin?: string; eastAsia?: string };
	minor: { latin?: string; eastAsia?: string };
	colors: Record<string, string>;
}

// What Word resolves against when a document ships no theme part
const OFFICE_COLORS: Record<string, string> = {
	dk1: '000000', lt1: 'FFFFFF', dk2: '44546A', lt2: 'E7E6E6',
	accent1: '4472C4', accent2: 'ED7D31', accent3: 'A5A5A5', accent4: 'FFC000',
	accent5: '5B9BD5', accent6: '70AD47', hlink: '0563C1', folHlink: '954F72',
};

// w:themeColor -> the colour scheme's slot (the default colour mapping)
const COLOR_SLOTS: Record<string, string> = {
	dark1: 'dk1', text1: 'dk1', light1: 'lt1', background1: 'lt1',
	dark2: 'dk2', text2: 'dk2', light2: 'lt2', background2: 'lt2',
	accent1: 'accent1', accent2: 'accent2', accent3: 'accent3',
	accent4: 'accent4', accent5: 'accent5', accent6: 'accent6',
	hyperlink: 'hlink', followedHyperlink: 'folHlink',
};

function section(xml: string, tag: string) {
	return new RegExp(`<${tag}(?:\\s[^>]*)?>[\\s\\S]*?</${tag}>`).exec(xml)?.[0] || '';
}

function fontsOf(xml: string, tag: string) {
	let part = section(xml, tag);
	let face = (kind: string) => new RegExp(`<a:${kind} typeface="([^"]*)"`).exec(part)?.[1] || undefined;
	// The East Asian face is usually left empty, with one face per script
	// below it: Simplified Chinese first, then the others
	let script = (name: string) => new RegExp(`<a:font script="${name}" typeface="([^"]+)"`).exec(part)?.[1];
	return {
		latin: face('latin'),
		eastAsia: face('ea') || script('Hans') || script('Hant') || script('Jpan') || script('Hang'),
	};
}

export function readTheme(xml: string): Theme {
	let colors = { ...OFFICE_COLORS };
	let scheme = section(xml, 'a:clrScheme');
	for (let slot of Object.keys(OFFICE_COLORS)) {
		let m = new RegExp(`<a:${slot}>\\s*<a:(?:srgbClr val|sysClr[^>]*? lastClr)="([0-9A-Fa-f]{6})"`).exec(scheme);
		if (m) {
			colors[slot] = m[1].toUpperCase();
		}
	}
	return { major: fontsOf(xml, 'a:majorFont'), minor: fontsOf(xml, 'a:minorFont'), colors };
}

/**
 * @param role - w:asciiTheme / w:eastAsiaTheme: minorHAnsi, majorEastAsia...
 */
export function themeFont(theme: Theme, role: string | null) {
	if (!role) {
		return undefined;
	}
	let group = /^major/.test(role) ? theme.major : theme.minor;
	if (/EastAsia$/.test(role)) {
		return group.eastAsia;
	}
	// Complex-script (Bidi) roles have no face the editor draws apart
	return /Bidi$/.test(role) ? undefined : group.latin;
}

/**
 * A w:themeColor reference, with its tint or shade (hex 00-FF), as RRGGBB.
 * Word scales the lightness: shade L*s, tint L*t + (1-t).
 */
export function themeColor(theme: Theme, name: string, tint?: string | null, shade?: string | null) {
	let base = theme.colors[COLOR_SLOTS[name]];
	if (!base) {
		return null;
	}
	let factor = (hex?: string | null) => {
		let v = hex ? parseInt(hex, 16) : NaN;
		return Number.isFinite(v) ? Math.max(0, Math.min(255, v)) / 255 : null;
	};
	let s = factor(shade);
	let t = factor(tint);
	if (s === null && t === null) {
		return base;
	}
	let [h, sat, l] = rgbToHsl([0, 2, 4].map(i => parseInt(base.slice(i, i + 2), 16) / 255));
	if (s !== null) l *= s;
	if (t !== null) l = l * t + (1 - t);
	return hslToRgb(h, sat, l)
		.map(c => Math.round(c * 255).toString(16).padStart(2, '0').toUpperCase())
		.join('');
}

function rgbToHsl([r, g, b]: number[]) {
	let max = Math.max(r, g, b);
	let min = Math.min(r, g, b);
	let l = (max + min) / 2;
	let d = max - min;
	if (d === 0) {
		return [0, 0, l];
	}
	let s = d / (1 - Math.abs(2 * l - 1));
	let h: number;
	if (max === r) h = ((g - b) / d + 6) % 6;
	else if (max === g) h = (b - r) / d + 2;
	else h = (r - g) / d + 4;
	return [h / 6, s, l];
}

function hslToRgb(h: number, s: number, l: number) {
	if (s === 0) {
		return [l, l, l];
	}
	let q = l < 0.5 ? l * (1 + s) : l + s - l * s;
	let p = 2 * l - q;
	let channel = (t0: number) => {
		let t = ((t0 % 1) + 1) % 1;
		if (t < 1 / 6) return p + (q - p) * 6 * t;
		if (t < 1 / 2) return q;
		if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
		return p;
	};
	return [channel(h + 1 / 3), channel(h), channel(h - 1 / 3)];
}
