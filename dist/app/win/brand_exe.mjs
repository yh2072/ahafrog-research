#!/usr/bin/env node
// Replace the icon and version strings in a Windows .exe (zotero.exe, updater.exe)
//
// On Windows, build.sh does this with rcedit and ResourceHacker. On a Mac or Linux
// cross-build there's no Windows tool to run, so this does it with resedit, a
// pure-JS PE resource editor (the one electron-builder uses).
//
// resedit isn't a project dependency: point RESEDIT_DIR at a directory with
// resedit and pe-library in its node_modules (npm i resedit@2 pe-library)
//
// Usage: brand_exe.mjs EXE ICO PRODUCT_NAME FILE_DESCRIPTION VERSION

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

let [exePath, icoPath, productName, fileDescription, version] = process.argv.slice(2);
if (!version) {
	console.error('Usage: brand_exe.mjs EXE ICO PRODUCT_NAME FILE_DESCRIPTION VERSION');
	process.exit(1);
}

let base = process.env.RESEDIT_DIR || path.dirname(new URL(import.meta.url).pathname);
let require = createRequire(path.join(base, 'noop.js'));
let ResEdit = await require('resedit/cjs').load();
let PE = await require('pe-library/cjs').load();

let exe = PE.NtExecutable.from(fs.readFileSync(exePath), { ignoreCert: true });
let res = PE.NtExecutableResource.from(exe);

// Swap the image data of every existing icon group, keeping its ID and language:
// Firefox looks the icon up by ID (1 is the window and file icon, 32512 the default)
let icon = ResEdit.Data.IconFile.from(fs.readFileSync(icoPath));
let groups = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
if (!groups.length) {
	throw new Error(`No icon groups in ${exePath}`);
}
for (let group of groups) {
	ResEdit.Resource.IconGroupEntry.replaceIconsForResource(
		res.entries,
		group.id,
		group.lang,
		icon.icons.map(item => item.data)
	);
}

// The binary FileVersion is four integers, so only the leading numeric parts
// count ("10.0.SOURCE.59f1c3b2" -> 10.0.0.0); the strings keep the full version
let numeric = [];
for (let part of version.split('.')) {
	if (!/^\d+$/.test(part) || numeric.length == 4) {
		break;
	}
	numeric.push(Number(part));
}
while (numeric.length < 4) {
	numeric.push(0);
}
for (let info of ResEdit.Resource.VersionInfo.fromEntries(res.entries)) {
	info.setFileVersion(...numeric);
	info.setProductVersion(...numeric);
	for (let lang of info.getAllLanguagesForStringValues()) {
		info.setStringValues(lang, {
			ProductName: productName,
			FileDescription: fileDescription,
			InternalName: productName,
			CompanyName: 'AhaFrog',
			LegalCopyright: '© AhaFrog and the Corporation for Digital Scholarship; available under the AGPLv3 license.',
			LegalTrademarks: '',
			FileVersion: version,
			ProductVersion: version,
		});
	}
	info.outputToResourceEntries(res.entries);
}

res.outputResource(exe);
fs.writeFileSync(exePath, Buffer.from(exe.generate()));
