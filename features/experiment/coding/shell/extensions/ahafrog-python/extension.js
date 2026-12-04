/*
    ***** BEGIN LICENSE BLOCK *****

    Copyright © 2026 Ahafrog

    This file is part of AhaFrog-Research, licensed under the GNU Affero
    General Public License, version 3 or later.

    ***** END LICENSE BLOCK *****
*/

// Why a notebook has no kernels yet.
//
// AhaFrog installs Python and Jupyter from Open VSX into this server when the
// Coding tab starts (Zotero.AI.Coding.Extensions), and writes how it went to
// the file named by AHAFROG_PYTHON_SETUP: { state: installing|ready|failed,
// error }. Until Jupyter is here, the workbench's own kernel picker only
// offers the marketplace, which says nothing about a download in progress or
// a machine that is offline -- so a notebook says it here instead.

'use strict';

const vscode = require('vscode');
const fs = require('fs');

const JUPYTER = 'ms-toolsai.jupyter';
const POLL_MS = 2000;

function activate(context) {
	let statusPath = process.env.AHAFROG_PYTHON_SETUP;
	// Not started by AhaFrog: nothing of ours to report on
	if (!statusPath || vscode.extensions.getExtension(JUPYTER)) {
		return;
	}
	let zh = vscode.env.language.startsWith('zh');
	let shown = null;

	let read = () => {
		try {
			return JSON.parse(fs.readFileSync(statusPath, 'utf8'));
		}
		catch (e) {
			return null;
		}
	};

	let report = () => {
		if (vscode.extensions.getExtension(JUPYTER)) {
			if (shown) {
				vscode.window.showInformationMessage(zh
					? 'Python 和 Jupyter 扩展已装好，点 notebook 右上角的“选择内核”即可选用本机的 Python 环境。'
					: 'Python and Jupyter are installed. Use Select Kernel at the top right of the notebook to pick one of your Python environments.');
			}
			stop();
			return;
		}
		let status = read();
		let state = status && status.state;
		// Each state once: the poll would otherwise repeat it
		if (!state || state == shown || state == 'ready') {
			return;
		}
		shown = state;
		if (state == 'installing') {
			vscode.window.showInformationMessage(zh
				? '正在安装 Python 和 Jupyter 扩展（第一次需要下载约 30 MB），装好后就能在“选择内核”里选本机的 Python 环境。'
				: 'Installing the Python and Jupyter extensions (about 30 MB the first time). Your Python environments will then be listed under Select Kernel.');
		}
		else if (state == 'failed') {
			let offline = status.error == 'offline';
			let message = zh
				? (offline
					? '没能下载 Python 和 Jupyter 扩展：连不上网。联网后关掉再打开这个 Coding 标签页，会自动重试。'
					: '没能安装 Python 和 Jupyter 扩展（' + status.error + '）。关掉再打开这个 Coding 标签页会重试。')
				: (offline
					? 'Could not download the Python and Jupyter extensions: no connection. Close and reopen this Coding tab once online to try again.'
					: 'Could not install the Python and Jupyter extensions (' + status.error + '). Close and reopen this Coding tab to try again.');
			vscode.window.showWarningMessage(message);
		}
	};

	// The status file is outside the workspace, where the workbench's file
	// watcher does not look; a poll is enough for a once-per-tab notice
	let timer = setInterval(report, POLL_MS);
	let listener = vscode.extensions.onDidChange(report);
	let stop = () => {
		clearInterval(timer);
		listener.dispose();
	};
	context.subscriptions.push({ dispose: stop });
	report();
}

function deactivate() {}

module.exports = { activate, deactivate };
