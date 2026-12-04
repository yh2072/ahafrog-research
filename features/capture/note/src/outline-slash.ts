// "/" then 大纲 / Outline: shows or hides the note's outline panel
// (outline.ts). Like the citation item, the action is the host's.
import {
  type SlashMenuConfig,
  SlashMenuConfigExtension,
} from '@blocksuite/affine-widget-slash-menu';
import { TocIcon } from '@blocksuite/icons/lit';
import type { ExtensionType } from '@blocksuite/store';

export function buildOutlineSlashExtension(onToggle: () => void): ExtensionType {
  const config: SlashMenuConfig = {
    items: [
      {
        name: 'Outline',
        description: "Show the note's headings beside it; click one to jump there.",
        icon: TocIcon(),
        group: '4_Content & Media@5',
        action: () => {
          onToggle();
        },
      },
    ],
  };
  return SlashMenuConfigExtension('ahafrog:outline', config);
}
