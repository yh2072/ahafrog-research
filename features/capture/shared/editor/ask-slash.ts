// Registers an "Ask your library" slash-menu item. Shared by both hosts --
// the note editor and the canvas -- because it is one command in the product
// and a second copy would drift in wording, grouping or icon.
//
// Original note-host wording: Like the
// citation item next to it, the action is supplied by the host (it posts
// ahafrognote:request-ask, which the chrome side turns into a Ahafrog.AI.Ask run
// scoped to the current project), so this module carries no dependency on the
// host's internals, on the AI, or on the library.
//
// It sits in the same group as Insert Citation on purpose: from the writer's
// point of view both answer "bring something from my library into this note",
// and separating them would make the AI feel like a different product bolted on.
import {
  type SlashMenuConfig,
  SlashMenuConfigExtension,
} from '@blocksuite/affine-widget-slash-menu';
import { AiIcon } from '@blocksuite/icons/lit';
import type { ExtensionType } from '@blocksuite/store';

export function buildAskSlashExtension(onAsk: () => void): ExtensionType {
  const config: SlashMenuConfig = {
    items: [
      {
        name: 'Ask your library',
        description:
          'Answer from the papers in this project, with citations.',
        icon: AiIcon(),
        group: '4_Content & Media@4',
        action: () => {
          onAsk();
        },
      },
    ],
  };
  return SlashMenuConfigExtension('ahafrog:ask', config);
}
