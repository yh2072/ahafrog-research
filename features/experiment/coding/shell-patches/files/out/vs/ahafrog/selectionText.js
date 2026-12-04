/*---------------------------------------------------------------------------------------------
 *  AhaFrog Research: what a chat selection says about a file that is not text.
 *
 *  Void reads every File or Folder selection as UTF-8 and pastes it into the message
 *  (prompts.js, readFile). For a paper's PDF -- the thing a researcher most often drops into
 *  the chat (chatDrop.js) -- that is megabytes of noise. A PDF is sent as the text AhaFrog
 *  already extracted from it, which sits beside it: papers/<Author-Year-Title>/.ahafrog/text.txt
 *  in a project (Zotero.Projects.paperCache), or .zotero-ft-cache in the library's storage
 *  folder. Any other binary file is named, with its size, and not pasted.
 *--------------------------------------------------------------------------------------------*/
import { URI } from '../base/common/uri.js';

// What a text file never has in its first few kilobytes
function looksBinary(bytes) {
	let n = Math.min(bytes.length, 8000);
	for (let i = 0; i < n; i++) {
		if (bytes[i] === 0) {
			return true;
		}
	}
	// %PDF- with no NUL early on still is not text
	return bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;
}

async function extractedText(fileService, uri) {
	let dir = URI.joinPath(uri, '..');
	for (let candidate of [URI.joinPath(dir, '.ahafrog', 'text.txt'), URI.joinPath(dir, '.zotero-ft-cache')]) {
		try {
			let text = (await fileService.readFile(candidate)).value.toString();
			if (text.trim()) {
				return text;
			}
		}
		catch (e) {}
	}
	return null;
}

/**
 * The text a selection carries for a file Void has just read.
 *
 * @param {IFileService} fileService
 * @param {URI} uri
 * @param {VSBuffer} buffer - the file's bytes
 * @return {Promise<String>}
 */
export async function afSelectionText(fileService, uri, buffer) {
	let bytes = buffer.buffer;
	if (!looksBinary(bytes)) {
		return buffer.toString();
	}
	let name = uri.path.split('/').pop() || '';
	if (/\.pdf$/i.test(name)) {
		let text = await extractedText(fileService, uri);
		if (text) {
			return `[The text of this PDF, as extracted by AhaFrog]\n${text}`;
		}
		return `[A PDF (${bytes.length} bytes) whose text has not been extracted yet. `
			+ `It is not pasted here; read it with a tool if you need its contents.]`;
	}
	return `[A binary file (${bytes.length} bytes), not pasted as text. `
		+ `Open or convert it with a tool if you need its contents.]`;
}
