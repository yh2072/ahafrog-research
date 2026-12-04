/*---------------------------------------------------------------------------------------------
 *  AhaFrog Research: Reveal in Finder, and delete to the Trash, in the Coding explorer.
 *
 *  The workbench is a web page on a local server, so the desktop app's own versions of these
 *  are not there: no "Reveal in Finder" (revealFileInOS is registered by the Electron
 *  workbench only), and the server's file system has no Trash, so the explorer offered only
 *  "Delete Permanently" -- for a researcher's own files.
 *
 *  Both go to AhaFrog instead, which has the Mac at hand: the ahafrog-follow extension takes
 *  the path to the app's local server (/ahafrog/coding/reveal, /ahafrog/coding/trash), and
 *  the app reveals it (nsIFile.reveal) or moves it to the Trash (Zotero.Projects.moveToTrash,
 *  as its project files pane does) -- only for a path inside the project.
 *
 *  Delete keeps the workbench's own menu item, keys and confirmation: the remote file
 *  system is told it has a Trash, and a delete to the Trash is the app's. A permanent delete
 *  is no longer offered in the menu.
 *--------------------------------------------------------------------------------------------*/
import { localize } from '../nls.js';
import { basename } from '../base/common/resources.js';
import { CommandsRegistry, ICommandService } from '../platform/commands/common/commands.js';
import { MenuId, MenuRegistry } from '../platform/actions/common/actions.js';
import { IFileService } from '../platform/files/common/files.js';
import { INotificationService } from '../platform/notification/common/notification.js';
import { registerWorkbenchContribution2 } from '../workbench/common/contributions.js';

const REVEAL_ID = 'ahafrog.revealInFinder';
const REMOTE = 'vscode-remote';

CommandsRegistry.registerCommand(REVEAL_ID, async (accessor, resource) => {
	let commands = accessor.get(ICommandService);
	let notifications = accessor.get(INotificationService);
	if (!resource || typeof resource.path !== 'string') {
		return;
	}
	let shown = false;
	try {
		shown = await commands.executeCommand('ahafrog.revealInApp', { path: resource.path });
	}
	catch (e) {
		shown = false;
	}
	if (!shown) {
		notifications.warn(localize('ahafrogRevealFailed', "Could not show {0} in Finder. Is AhaFrog Research running?", basename(resource)));
	}
});

// Beside "Open in Integrated Terminal" (navigation 31), for files and folders alike
MenuRegistry.appendMenuItem(MenuId.ExplorerContext, {
	group: 'navigation',
	order: 32,
	command: { id: REVEAL_ID, title: localize('ahafrogRevealInFinder', "Reveal in Finder") },
});

/**
 * Give the remote file system a Trash that is the app's.
 */
function hookTrash(fileService, commands) {
	let provider = fileService.getProvider(REMOTE);
	if (!provider || provider.__afTrash || !provider.extraCapabilities) {
		return;
	}
	provider.__afTrash = true;
	// The capabilities are worked out once from these and cached; clear the
	// cache so the next read includes the Trash
	provider.extraCapabilities.trash = true;
	provider._capabilities = 0;
	let remove = provider.delete.bind(provider);
	provider.delete = async (resource, opts) => {
		if (!opts || !opts.useTrash) {
			return remove(resource, opts);
		}
		let result = await commands.executeCommand('ahafrog.trashInApp', { path: resource.path });
		if (!result || !result.ok) {
			throw new Error(localize('ahafrogTrashFailed', "Could not move {0} to the Trash. Is AhaFrog Research running?", basename(resource)));
		}
	};
}

class AhafrogFileActionsContribution {
	static { this.ID = 'workbench.contrib.ahafrogFileActions'; }
	constructor(fileService, commands) {
		hookTrash(fileService, commands);
		fileService.onDidChangeFileSystemProviderRegistrations((e) => {
			if (e.added && e.scheme === REMOTE) {
				hookTrash(fileService, commands);
			}
		});
	}
}
IFileService(AhafrogFileActionsContribution, undefined, 0);
ICommandService(AhafrogFileActionsContribution, undefined, 1);
registerWorkbenchContribution2(AhafrogFileActionsContribution.ID, AhafrogFileActionsContribution, 1 /* WorkbenchPhase.BlockStartup */);
