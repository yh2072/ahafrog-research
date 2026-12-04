# features/understand

**Job:** Help the user read what this item means (Insights, follow-up chat, notebook, rail).

## Layout

| Path | Role |
|------|------|
| `*.js` (ask/chat/…) | Product XPCOM (symlinked into `platform/chrome/.../xpcom/ahafrog/ai/`) |
| `ui/` | Item-pane custom elements |

## UI elements (`ui/`)

| File | Custom element | `chrome://` registration |
|------|----------------|--------------------------|
| `aiInsightsBox.js` | `ai-insights-box` | `customElements.js` |
| `aiChatBox.js` | `ai-chat-box` | same |
| `aiItemRail.js` | `ai-item-rail` | same |
| `aiNotebook.js` | `ai-notebook` | same |
| `aiTranslationView.js` | `ai-translation-view` (fallback reflow tab; old name kept for session restore) | same |

## Reflow

The reader's own **Reading Mode** is the one-column view. `readerReadingMode.js` (`Zotero.AI.ReadingMode`) adds a slim bar to its page -- original / translation / side by side, translate (into the interface language), copy Markdown, save to note, reconvert -- plus the PDF's bookmarks as the outline, heading levels, and numbered figures moved after their first mention. The data comes from `reflow.js` (`Zotero.AI.Reflow`) over `packages/pdf-structure/` (`Zotero.PDFStructure`), cached in `.zotero-ai-reflow.json` beside the attachment. `aiTranslationView.js` is the fallback reflow tab (no UI entry; session restore and the retired in-place overlay only). In-place translation over the PDF (`readerTranslateOverlay.js`) is retired behind the pref `ai.reader.inPlaceTranslation`.

Shared AI primitives live in `packages/ai/`. Do not import other `features/*` trees.
