import { lightCssVariablesV2, darkCssVariablesV2 } from '@toeverything/theme/v2';
import { writeFileSync } from 'fs';

function block(selector, vars) {
	let lines = Object.entries(vars).map(([k, v]) => `\t${k}: ${v};`);
	return `${selector} {\n${lines.join('\n')}\n}`;
}

let out = `/* GENERATED -- do not edit by hand.
 * Regenerate: node scripts/gen-affine-v2-defaults.mjs
 *
 * The engine's V2 design tokens (--affine-v2-*), in full. Every popover the
 * engine draws -- the slash menu, the colour picker, the format bar -- takes
 * its background and border from these. Defining only the handful we
 * recognised left the rest unset, so those panels rendered transparent and
 * the note's own text showed through them.
 *
 * ahafrog-note-bridge.css loads AFTER this file and overrides the tokens we
 * brand; everything else keeps the engine's own value.
 */

${block(':root', lightCssVariablesV2)}

${block('[data-theme="dark"], :root[data-app-theme="dark"]', darkCssVariablesV2)}

@media (prefers-color-scheme: dark) {
${block('\t:root:not([data-theme="light"]):not([data-app-theme="light"])', darkCssVariablesV2).split('\n').map(l => '\t' + l).join('\n').replace(/^\t\t/, '\t')}
}
`;
writeFileSync(process.argv[2], out);
console.log('wrote', process.argv[2], Object.keys(lightCssVariablesV2).length, 'vars');
