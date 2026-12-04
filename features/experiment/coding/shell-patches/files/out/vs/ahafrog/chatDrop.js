/*---------------------------------------------------------------------------------------------
 *  AhaFrog Research: drop files into the chat, and the agent has them as context.
 *
 *  The same thing Studio's composer does, in Void's chat panel: whatever is dropped on it
 *  becomes a selection chip -- the "@" reference Void already sends with the message
 *  (chatThreadService.addNewStagingSelection, a File or a Folder).
 *
 *  Three places a drag comes from, and what each one carries into this page:
 *  - the workbench's own explorer: its resources (ResourceURLs / CodeEditors), already URIs;
 *  - the app's project files pane: `ahafrog/paths`, the absolute paths (projectFilesPane.js);
 *  - the app's item list: `zotero/item`, item IDs, which only the app can turn into files.
 *    The ahafrog-follow extension asks the app (/ahafrog/coding/chatDrop) for each item's
 *    folder in the project, papers/<Author-Year-Title>/, or its PDF;
 *  - Finder: File objects with no path, since a page is never told where a file lives.
 *    The app is, though: it saw the same drop land on the workbench's <browser> and kept
 *    the paths (codingInstance.js -> Bridge.noteDrop), so it is asked first. A file it
 *    cannot place is copied into the workspace, .ahafrog/dropped/, and referenced there.
 *
 *  Mounted by the sidebar bundle next to afTranslateTree (mountFnGenerator); `services`
 *  is that bundle's accessor, a name -> service lookup.
 *--------------------------------------------------------------------------------------------*/
import { URI } from '../base/common/uri.js';
import { VSBuffer } from '../base/common/buffer.js';
import { extractEditorsDropData } from '../platform/dnd/browser/dnd.js';
import { afIsChinese } from './i18n.js';

// Types that mean "files are coming", as opposed to text dragged within the
// page. Lower case: setData() lowercases the type it is given
const FILE_TYPES = [
	'resourceurls', 'codeeditors', 'codefiles', 'application/vnd.code.uri-list',
	'files', 'application/x-moz-file', 'text/uri-list', 'zotero/item', 'ahafrog/paths',
];

function carriesFiles(dataTransfer) {
	let types = Array.from(dataTransfer?.types || []);
	return types.some(type => FILE_TYPES.includes(String(type).toLowerCase()));
}

function hint() {
	return afIsChinese()
		? '拖到这里：文件、文件夹、文献或图片，智能体都会用作上下文'
		: 'Drop files, folders, papers or images here — the agent will use them as context';
}

/**
 * Everything a drop carries, read while the event is live: a DataTransfer is
 * emptied once the handler returns, and the work after it is async.
 */
function snapshot(dataTransfer) {
	let get = (type) => {
		try {
			return dataTransfer.getData(type) || '';
		}
		catch (e) {
			return '';
		}
	};
	let resources = [];
	try {
		resources = extractEditorsDropData({ dataTransfer })
			.map(editor => editor.resource)
			.filter(Boolean);
	}
	catch (e) {}
	let paths = [];
	try {
		paths = JSON.parse(get('ahafrog/paths') || '[]');
	}
	catch (e) {}
	// file:// links from anywhere else that offers them
	if (!resources.length && !paths.length) {
		for (let line of get('text/uri-list').split(/\r?\n/)) {
			if (/^file:\/\//i.test(line.trim())) {
				paths.push(URI.parse(line.trim()).fsPath);
			}
		}
	}
	let itemIDs = get('zotero/item').split(',').map(Number).filter(Boolean);
	let files = [];
	let items = dataTransfer.items ? Array.from(dataTransfer.items) : [];
	for (let i = 0; i < (dataTransfer.files?.length || 0); i++) {
		let file = dataTransfer.files[i];
		let entry = items.filter(item => item.kind == 'file')[i]?.webkitGetAsEntry?.();
		files.push({ file, isDirectory: !!entry?.isDirectory });
	}
	return { resources, paths, itemIDs, files };
}

export function afChatDrop(root, services) {
	if (!root || root.__afChatDrop) {
		return;
	}
	root.__afChatDrop = true;
	if (getComputedStyle(root).position == 'static') {
		root.style.position = 'relative';
	}

	let overlay = document.createElement('div');
	overlay.className = 'ahafrog-chat-drop';
	overlay.setAttribute('aria-hidden', 'true');
	overlay.style.cssText = `
		position: absolute; inset: 6px; z-index: 50; display: none;
		align-items: center; justify-content: center; text-align: center;
		padding: 16px; box-sizing: border-box; pointer-events: none;
		border: 1.5px dashed var(--vscode-focusBorder, #4b8bf5); border-radius: 10px;
		background: color-mix(in srgb, var(--vscode-sideBar-background, #fff) 82%, transparent);
		color: var(--vscode-foreground, #333); font-size: 13px; line-height: 1.5;
	`;
	let depth = 0;
	let show = (on) => {
		if (on) {
			overlay.textContent = hint();
			// Put back each time: React clears the root when it first renders
			if (overlay.parentNode != root) {
				root.appendChild(overlay);
			}
		}
		overlay.style.display = on ? 'flex' : 'none';
	};

	root.addEventListener('dragenter', (e) => {
		if (!carriesFiles(e.dataTransfer)) {
			return;
		}
		e.preventDefault();
		depth++;
		show(true);
	}, true);
	root.addEventListener('dragover', (e) => {
		if (!carriesFiles(e.dataTransfer)) {
			return;
		}
		// Ours, not the textarea's: it would paste the path as text
		e.preventDefault();
		e.stopPropagation();
		e.dataTransfer.dropEffect = 'copy';
		show(true);
	}, true);
	root.addEventListener('dragleave', (e) => {
		if (!carriesFiles(e.dataTransfer)) {
			return;
		}
		depth = Math.max(0, depth - 1);
		if (!depth || !root.contains(e.relatedTarget)) {
			depth = 0;
			show(false);
		}
	}, true);
	root.addEventListener('drop', (e) => {
		depth = 0;
		show(false);
		if (!carriesFiles(e.dataTransfer)) {
			return;
		}
		e.preventDefault();
		e.stopPropagation();
		let dropped = snapshot(e.dataTransfer);
		attach(dropped, services).catch((err) => {
			console.error('ahafrog chat drop:', err);
			notify(services, (afIsChinese() ? '没能添加拖入的文件：' : 'Could not add the dropped files: ') + (err?.message || err));
		});
	}, true);
}

function notify(services, message) {
	try {
		services('INotificationService').warn(message);
	}
	catch (e) {}
}

function workspaceFolder(services) {
	return services('IWorkspaceContextService').getWorkspace().folders[0] || null;
}

// A path on the machine the workbench's files are served from, as a URI that
// file service reads: the workspace's own scheme (vscode-remote://...), not file://
function toURI(folder, path) {
	return folder.uri.with({ path: URI.file(path).path });
}

async function attach(dropped, services) {
	let folder = workspaceFolder(services);
	let uris = [...dropped.resources];
	let files = dropped.files;

	if (folder) {
		for (let path of dropped.paths) {
			uris.push(toURI(folder, path));
		}
		// Items and Finder files: the app knows where they are. The explorer's
		// own resources never need it
		if (dropped.itemIDs.length || (files.length && !uris.length)) {
			let answer = await fromApp(services, folder, dropped);
			for (let path of answer?.paths || []) {
				uris.push(toURI(folder, path));
			}
			if (answer?.paths?.length && files.length) {
				// The app placed the Finder files: nothing to copy
				files = [];
			}
			if (dropped.itemIDs.length && !answer) {
				notify(services, afIsChinese()
					? '没能从 AhaFrog 取到这些文献的文件，请确认 App 正在运行。'
					: 'Could not get these papers\' files from AhaFrog. Is the app running?');
			}
			else if (answer && answer.missing) {
				notify(services, afIsChinese()
					? `${answer.missing} 篇文献在项目里还没有文件夹或 PDF，没有添加。`
					: `${answer.missing} of the papers have no folder or PDF in the project yet, so they were not added.`);
			}
		}
		for (let { file, isDirectory } of files) {
			if (isDirectory) {
				notify(services, afIsChinese()
					? `文件夹“${file.name}”请从项目文件或资源管理器拖入。`
					: `Drag the folder "${file.name}" in from the project files or the explorer.`);
				continue;
			}
			uris.push(await copyIn(services, folder, file));
		}
	}

	let fileService = services('IFileService');
	let languageService = services('ILanguageService');
	let chat = services('IChatThreadService');
	let added = 0;
	let seen = new Set();
	for (let uri of uris) {
		if (seen.has(uri.toString())) {
			continue;
		}
		seen.add(uri.toString());
		let stat;
		try {
			stat = await fileService.stat(uri);
		}
		catch (e) {
			continue;
		}
		if (stat.isDirectory) {
			chat.addNewStagingSelection({ type: 'Folder', uri, language: undefined, state: undefined });
		}
		else {
			chat.addNewStagingSelection({
				type: 'File',
				uri,
				language: languageService.guessLanguageIdByFilepathOrFirstLine(uri) || '',
				state: { wasAddedAsCurrentFile: false },
			});
		}
		added++;
	}
	if (added) {
		await chat.focusCurrentChat?.();
	}
}

/**
 * Ask the app, through the ahafrog-follow extension, for the files behind a
 * drop: the dragged items' folders or PDFs, and the paths of Finder files.
 * Null when it cannot be asked (extension not up, app not running).
 */
async function fromApp(services, folder, dropped) {
	try {
		return await services('ICommandService').executeCommand('ahafrog.chatDrop', {
			workspace: folder.uri.path,
			itemIDs: dropped.itemIDs,
			files: dropped.files.map(({ file }) => ({ name: file.name, size: file.size })),
		}) || null;
	}
	catch (e) {
		console.error('ahafrog chat drop: the app could not be asked', e);
		return null;
	}
}

// A file the page has only the bytes of goes into the workspace, so the agent
// can read it like any other
async function copyIn(services, folder, file) {
	let fileService = services('IFileService');
	let dir = URI.joinPath(folder.uri, '.ahafrog', 'dropped');
	let dot = file.name.lastIndexOf('.');
	let base = dot > 0 ? file.name.slice(0, dot) : file.name;
	let ext = dot > 0 ? file.name.slice(dot) : '';
	let target = URI.joinPath(dir, file.name);
	for (let n = 2; await fileService.exists(target); n++) {
		target = URI.joinPath(dir, `${base} (${n})${ext}`);
	}
	let bytes = new Uint8Array(await file.arrayBuffer());
	await fileService.writeFile(target, VSBuffer.wrap(bytes));
	return target;
}
