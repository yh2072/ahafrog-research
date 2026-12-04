// Registers an "Insert Citation" slash-menu item for the note host. The action
// is supplied by the host (it posts ahafrognote:request-citation, which the
// chrome side turns into Zotero's quickFormat dialog), so this module carries no
// dependency on the host's internals or globals.
import {
  type SlashMenuConfig,
  SlashMenuConfigExtension,
} from '@blocksuite/affine-widget-slash-menu';
import { QuoteIcon } from '@blocksuite/icons/lit';
import type { ExtensionType } from '@blocksuite/store';

export function buildCitationSlashExtension(
  onInsertCitation: () => void
): ExtensionType {
  const config: SlashMenuConfig = {
    items: [
      {
        name: 'Insert Citation',
        description: 'Search your library and insert a citation.',
        icon: QuoteIcon(),
        // Sits with the other "insert a reference" items (the group family the
        // Link/bookmark item uses). Adjust the numeric suffix to re-sort within
        // the group.
        group: '4_Content & Media@3',
        action: () => {
          onInsertCitation();
        },
      },
    ],
  };
  return SlashMenuConfigExtension('ahafrog:citation', config);
}
