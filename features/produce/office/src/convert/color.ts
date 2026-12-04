// Colours as the Office writers want them: six hex digits, no '#'.
//
// Univer stores whatever reached it -- '#1e2430' from our own code, but
// 'rgb(0, 0, 0)' or '#000' from pasted HTML and some of its own pickers. The
// docx writer throws on anything but six hex digits, and one such run used to
// fail the whole save, every time, so nothing after it was ever written.

const NAMED: Record<string, string> = {
	black: '000000', white: 'FFFFFF', red: 'FF0000', green: '008000', blue: '0000FF',
	gray: '808080', grey: '808080', yellow: 'FFFF00', orange: 'FFA500', purple: '800080',
};

/**
 * @return 'RRGGBB', or undefined for a colour that cannot be written (it is
 *     dropped: the text keeps its default colour, and the save goes through)
 */
export function hex6(color?: string | null): string | undefined {
	if (!color) {
		return undefined;
	}
	let c = String(color).trim().toLowerCase();
	let m = /^#?([0-9a-f]{6})([0-9a-f]{2})?$/.exec(c);
	if (m) {
		return m[1].toUpperCase();
	}
	m = /^#?([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(c);
	if (m) {
		return (m[1] + m[1] + m[2] + m[2] + m[3] + m[3]).toUpperCase();
	}
	m = /^rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})/.exec(c);
	if (m) {
		return [m[1], m[2], m[3]]
			.map(n => Math.min(255, Number(n)).toString(16).padStart(2, '0'))
			.join('')
			.toUpperCase();
	}
	return NAMED[c];
}
