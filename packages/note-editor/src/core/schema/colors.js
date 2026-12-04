
// Ahafrog palette for the note editor.
//
// The eight semantic slots are kept exactly as upstream. Colours are stored on
// the mark as a literal hex, so existing notes keep whatever they were saved
// with, and the slot names are what the toolbar and the schema are wired to.
//
// Both lists are derived from the reader's annotation palette
// (chrome/content/zotero/xpcom/annotations.js), so a highlight drawn in a PDF
// and one drawn in a note come from the same eight colours.

// Text sits *on* the page rather than behind it, so the annotation fills are far
// too pale to reuse directly -- every one of them lands under 2.5:1 against the
// page. These keep the annotation hues and darken them until they clear 4.5:1,
// with saturation capped at 0.5 so the result stays in the brand's muted
// register instead of turning into primaries. The cap costs nothing in
// legibility: the closest pair (red/orange) is still 18 ΔE apart.
export const TEXT_COLORS = [
	['red', '#c15145'],
	['orange', '#ad623a'],
	['yellow', '#85742c'],
	['green', '#607e3f'],
	['purple', '#9e56c1'],
	['magenta', '#c34c67'],
	['blue', '#487c8c'],
	['gray', '#7b755d'],
];

// The annotation fills, verbatim, at the 50% alpha the editor expects.
//
// The `80` suffix is not decorative: underline-color.js reconciles a mark stored
// as six-digit hex with this list by slicing to seven characters and appending
// '80', so an entry without it would fail the round trip and the colour would be
// duplicated into the dropdown as a custom swatch.
//
// The alpha does mean a note highlight renders lighter than the same colour in
// the reader. Pre-multiplying to compensate was the alternative and was
// rejected: the dropdown draws its swatches from these values with the alpha
// stripped, so compensating would fix the highlights at the cost of a row of
// fully saturated chips in the toolbar.
export const HIGHLIGHT_COLORS = [
	['red', '#e88a8080'],
	['orange', '#fbb28b80'],
	['yellow', '#f7e28980'],
	['green', '#a8c48a80'],
	['purple', '#dbc0e880'],
	['magenta', '#f0889f80'],
	['blue', '#9bc0cc80'],
	['gray', '#c3bfb080'],
];
