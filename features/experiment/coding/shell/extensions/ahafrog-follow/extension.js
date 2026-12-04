/*
    ***** BEGIN LICENSE BLOCK *****

    Copyright © 2026 Ahafrog

    This file is part of AhaFrog-Research, licensed under the GNU Affero
    General Public License, version 3 or later.

    ***** END LICENSE BLOCK *****
*/

// The library's selection, followed in the explorer -- and, below, Office
// files opened in the app.
//
// AhaFrog writes <workspace>/.ahafrog/follow.json -- { path, at } -- whenever
// its project files pane moves to another folder: the project, or one paper's
// folder in papers/ (Zotero.AI.Coding.Bridge.follow). This reveals that folder
// here, so the explorer and the pane show the same place. A file rather than a
// message because the workbench runs in its own server process with no channel
// back to the app; the file is in the folder both already share.

'use strict';

const vscode = require('vscode');
const fs = require('fs');
const path = require('path');

function activate(context) {
	let last = 0;
	let reveal = async (folder) => {
		let file = path.join(folder.uri.fsPath, '.ahafrog', 'follow.json');
		let data;
		try {
			data = JSON.parse(await fs.promises.readFile(file, 'utf8'));
		}
		catch (e) {
			return;
		}
		// Written again with the same stamp: nothing moved
		if (!data || !data.path || data.at == last) {
			return;
		}
		last = data.at;
		let target = path.resolve(data.path);
		let root = path.resolve(folder.uri.fsPath);
		// Only inside this workspace: a path elsewhere is not ours to open
		if (target != root && !target.startsWith(root + path.sep)) {
			return;
		}
		try {
			if (target == root) {
				// The project itself: fold back to its top level
				await vscode.commands.executeCommand('workbench.files.action.collapseExplorerFolders');
				return;
			}
			// Select the paper's folder, then open it: reveal only selects,
			// and a closed folder does not show what is in it
			await vscode.commands.executeCommand('revealInExplorer', vscode.Uri.file(target));
			await vscode.commands.executeCommand('list.expand');
		}
		catch (e) {
			console.error('ahafrog-follow: ' + e);
		}
	};
	for (let folder of vscode.workspace.workspaceFolders || []) {
		let watcher = vscode.workspace.createFileSystemWatcher(
			new vscode.RelativePattern(folder, '.ahafrog/follow.json'));
		watcher.onDidChange(() => reveal(folder));
		watcher.onDidCreate(() => reveal(folder));
		context.subscriptions.push(watcher);
	}

	context.subscriptions.push(vscode.window.registerCustomEditorProvider(
		'ahafrog.officeFile', new OfficeFileEditor(), { supportsMultipleEditorsPerDocument: true }));

	// Office tabs the workbench restored, or opened before this extension
	// was up, never reach resolveCustomEditor and sit empty: hand those over
	// now as well
	for (let group of vscode.window.tabGroups.all) {
		for (let tab of group.tabs) {
			if (tab.input instanceof vscode.TabInputCustom && tab.input.viewType == 'ahafrog.officeFile') {
				let uri = tab.input.uri;
				openInApp(uri.fsPath).then(opened => opened && closeTabsFor(uri));
			}
		}
	}

	context.subscriptions.push(vscode.commands.registerCommand('ahafrog.chatDrop', chatDrop));
	context.subscriptions.push(vscode.commands.registerCommand('ahafrog.revealInApp', revealInApp));
	context.subscriptions.push(vscode.commands.registerCommand('ahafrog.trashInApp', trashInApp));
}

// Word, Excel and PowerPoint files, opened in AhaFrog's own editors, and
// PDFs: a paper's in the reader, any other in the system's viewer.
//
// The workbench can only show a .docx as "binary". The app has a real editor
// for each of these (Zotero.Office), so the file is handed to it over the
// app's local server -- /ahafrog/coding/openFile, with the token from the
// .mcp.json AhaFrog wrote into this workspace -- and this tab says where it
// went, with a button to bring it back.

function appEndpoint(folder, route = '/ahafrog/coding/openFile') {
	let config;
	try {
		config = JSON.parse(fs.readFileSync(path.join(folder, '.mcp.json'), 'utf8'));
	}
	catch (e) {
		return null;
	}
	let server = config.mcpServers && config.mcpServers['ahafrog-library'];
	if (!server || !server.url) {
		return null;
	}
	let url = new URL(server.url);
	url.pathname = route;
	return { url: url.toString(), headers: server.headers || {} };
}

async function openInApp(file) {
	let folder = vscode.workspace.getWorkspaceFolder(vscode.Uri.file(file));
	let endpoint = folder && appEndpoint(folder.uri.fsPath);
	if (!endpoint) {
		return false;
	}
	try {
		let response = await fetch(endpoint.url, {
			method: 'POST',
			headers: Object.assign({ 'Content-Type': 'application/json' }, endpoint.headers),
			body: JSON.stringify({ path: file }),
		});
		return response.ok;
	}
	catch (e) {
		console.error('ahafrog-follow: ' + e);
		return false;
	}
}

class OfficeFileEditor {
	openCustomDocument(uri) {
		return { uri, dispose() {} };
	}

	// Nothing is drawn in the tab: the workbench's webviews load from a CDN
	// the app may not reach, and the file is in the app's own tab by then.
	// Opened, the placeholder tab closes; not opened, a native notice says so.
	//
	// Not awaited, and the tab closed through the tab API rather than by
	// disposing the panel: the workbench is still setting the editor up when
	// this returns, and a panel disposed under it failed the open with
	// "OverlayWebview has been disposed"
	resolveCustomEditor(document, panel) {
		let file = document.uri.fsPath;
		let zh = vscode.env.language.startsWith('zh');
		panel.webview.html = '<!doctype html><meta charset="utf-8">';
		let attempt = async () => {
			let opened = await openInApp(file);
			// The empty tab goes either way: left open, a second click on the
			// file only brings it forward and never asks the app again
			closeTabsFor(document.uri);
			if (opened) {
				return;
			}
			let again = zh ? '再次打开' : 'Try again';
			let choice = await vscode.window.showWarningMessage(
				(zh ? '无法在 AhaFrog 中打开 ' : 'Could not open ') + path.basename(file)
					+ (zh ? '，请确认 AhaFrog 正在运行。' : ' in AhaFrog. Is the app running?'),
				again);
			if (choice == again) {
				await attempt();
			}
		};
		setTimeout(() => attempt().catch(e => console.error('ahafrog-follow: ' + e)), 0);
	}
}

// Close the placeholder tabs this editor opened for a file, once the
// workbench has finished opening them
function closeTabsFor(uri) {
	let tabs = [];
	for (let group of vscode.window.tabGroups.all) {
		for (let tab of group.tabs) {
			let input = tab.input;
			if (input instanceof vscode.TabInputCustom
					&& input.viewType == 'ahafrog.officeFile'
					&& input.uri.toString() == uri.toString()) {
				tabs.push(tab);
			}
		}
	}
	if (tabs.length) {
		vscode.window.tabGroups.close(tabs).then(null, e => console.error('ahafrog-follow: ' + e));
	}
}

// What was dropped on the chat, asked of the app.
//
// The chat panel (vs/ahafrog/chatDrop.js in the workbench) gets item IDs from
// the library's item list and nameless File objects from Finder; only the app
// can turn those into paths. The page cannot reach the app's server itself --
// it would be a web page calling it, which the endpoint refuses -- so it runs
// this command, and the extension host, which has the token, asks.
//
// Returns { paths, missing } or null when the app could not be asked.
async function chatDrop(request) {
	let workspace = request && request.workspace;
	let folder = workspace && vscode.workspace.getWorkspaceFolder(vscode.Uri.file(workspace));
	folder = folder || (vscode.workspace.workspaceFolders || [])[0];
	let endpoint = folder && appEndpoint(folder.uri.fsPath, '/ahafrog/coding/chatDrop');
	if (!endpoint) {
		return null;
	}
	try {
		let response = await fetch(endpoint.url, {
			method: 'POST',
			headers: Object.assign({ 'Content-Type': 'application/json' }, endpoint.headers),
			body: JSON.stringify({
				workspace: folder.uri.fsPath,
				itemIDs: request.itemIDs || [],
				files: request.files || [],
			}),
		});
		return response.ok ? await response.json() : null;
	}
	catch (e) {
		console.error('ahafrog-follow: ' + e);
		return null;
	}
}

// The explorer's Reveal in Finder and its delete to the Trash
// (vs/ahafrog/fileActions.js in the workbench): the app does both, on the Mac
// side of things, for a path inside the project only.
async function askApp(route, file) {
	let folder = file && vscode.workspace.getWorkspaceFolder(vscode.Uri.file(file));
	folder = folder || (vscode.workspace.workspaceFolders || [])[0];
	let endpoint = folder && appEndpoint(folder.uri.fsPath, route);
	if (!endpoint) {
		return null;
	}
	try {
		let response = await fetch(endpoint.url, {
			method: 'POST',
			headers: Object.assign({ 'Content-Type': 'application/json' }, endpoint.headers),
			body: JSON.stringify({ path: file }),
		});
		return response.ok ? await response.json() : null;
	}
	catch (e) {
		console.error('ahafrog-follow: ' + e);
		return null;
	}
}

async function revealInApp(request) {
	let result = await askApp('/ahafrog/coding/reveal', request && request.path);
	return !!(result && result.revealed);
}

async function trashInApp(request) {
	let result = await askApp('/ahafrog/coding/trash', request && request.path);
	return { ok: !!(result && result.trashed) };
}

function deactivate() {}

module.exports = { activate, deactivate };
