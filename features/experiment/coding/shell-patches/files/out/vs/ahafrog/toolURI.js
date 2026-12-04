/*---------------------------------------------------------------------------------------------
 *  AhaFrog Research: the paths the chat agent's tools are given, as the workbench can open them.
 *
 *  Void tells the model where the project is by its fsPath (/Users/.../project) and turns the
 *  paths the model sends back into file:// URIs (toolsService.js, validateURI). That is right
 *  in Void's desktop app. In the Coding tab the workbench is a web page and the project is on
 *  the server, under vscode-remote://; a file:// URI goes to the browser's own file system,
 *  which has nothing in it, so every directory and file tool failed with "No file system
 *  handle registered". A path is put back under the workspace folder's scheme and authority.
 *  A relative path, which models also send, is taken from the first workspace folder.
 *--------------------------------------------------------------------------------------------*/
import { URI } from '../base/common/uri.js';

let workspace = null;

export function afSetToolWorkspace(workspaceContextService) {
	workspace = workspaceContextService;
}

export function afToolURI(uriStr, uri) {
	let folder = workspace?.getWorkspace().folders[0]?.uri;
	if (!folder || uri.scheme !== 'file') {
		return uri;
	}
	let path = uri.path;
	if (!/^\s*(\/|~|[a-zA-Z]:[\\/]|file:)/.test(uriStr)) {
		path = URI.joinPath(folder, uriStr.trim()).path;
	}
	if (folder.scheme === 'file') {
		return path === uri.path ? uri : uri.with({ path });
	}
	return folder.with({ path });
}
