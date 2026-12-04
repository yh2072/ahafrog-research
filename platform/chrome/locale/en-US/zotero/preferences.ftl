preferences-window =
    .title = { -app-name } Settings

preferences-appearance-title = Appearance and Language

preferences-auto-recognize-files =
    .label = Automatically retrieve metadata for PDFs and ebooks

preferences-file-renaming-title = File Renaming
preferences-file-renaming-intro =
    { -app-name } can automatically rename files based on the details of the parent item (title, author, etc.) and keep the filenames in sync as you make changes. Downloaded files are always initially named based on the parent item.
preferences-file-renaming-configure-button =
    .label = Configure File Renaming…

preferences-attachment-titles-title = Attachment Titles
preferences-attachment-titles-intro = Attachment titles are <label data-l10n-name="wiki-link">different from filenames</label>. To support some workflows, { -app-name } can show filenames instead of attachment titles in the items list.
preferences-attachment-titles-show-filenames =
    .label = Show attachment filenames in the items list

preferences-reader-title = Reader
preferences-reader-open-epubs-using = Open EPUBs using
preferences-reader-open-snapshots-using = Open snapshots using
preferences-reader-open-in-new-window =
    .label = Open files in new windows instead of tabs
preferences-reader-auto-disable-tool =
    .label = Turn off note, text, and image annotation tools after each use
preferences-reader-ebook-font = Ebook font:
preferences-reader-ebook-hyphenate =
    .label = Enable automatic hyphenation

preferences-read-aloud-title = Read Aloud
preferences-read-aloud-highlight-granularity = Highlight current
preferences-read-aloud-highlight-granularity-paragraph =
    .label = paragraph
preferences-read-aloud-highlight-granularity-sentence =
    .label = sentence
preferences-read-aloud-highlight-granularity-word =
    .label = word

preferences-note-title = Notes
preferences-note-open-in-new-window =
    .label = Open notes in new windows instead of tabs

preferences-color-scheme = Color Scheme:
preferences-color-scheme-auto =
    .label = Automatic
preferences-color-scheme-light =
    .label = Light
preferences-color-scheme-dark =
    .label = Dark

preferences-af-accent = Theme Colour:
preferences-af-accent-sky =
    .title = Sky
    .aria-label = Sky
preferences-af-accent-butter =
    .title = Butter
    .aria-label = Butter
preferences-af-accent-pink =
    .title = Pink
    .aria-label = Pink
preferences-af-accent-lavender =
    .title = Lavender
    .aria-label = Lavender
preferences-af-accent-matcha =
    .title = Matcha
    .aria-label = Matcha
preferences-af-accent-tangerine =
    .title = Tangerine
    .aria-label = Tangerine
preferences-af-accent-custom =
    .title = Custom colour…
    .aria-label = Custom colour…
preferences-af-style = Style:
preferences-af-style-pastel =
    .label = Soft
preferences-af-style-poster =
    .label = Poster
preferences-af-style-plain =
    .label = Plain

preferences-item-pane-header = Item Pane Header:
preferences-item-pane-header-style = Header Citation Style:
preferences-item-pane-header-locale = Header Language:
preferences-item-pane-header-missing-style = Missing style: <{ $shortName }>

preferences-locate-library-lookup-intro = Library Lookup can find a resource online using your library’s OpenURL resolver.
preferences-locate-resolver = Resolver:
preferences-locate-base-url = Base URL:

preferences-quickCopy-minus =
    .aria-label = { general-remove }
    .label = { $label }
preferences-quickCopy-plus =
    .aria-label = { general-add }
    .label = { $label }

preferences-styleManager-intro = { -app-name } can generate citations and bibliographies in over 10,000 citation styles. Add styles here to make them available when selecting styles throughout { -app-name }.
preferences-styleManager-get-additional-styles =
    .label = Get Additional Styles…
preferences-styleManager-restore-default =
    .label = Restore Default Styles…
preferences-styleManager-add-from-file =
    .tooltiptext = Add a style from a file
    .label = Add from File…
preferences-styleManager-remove = Press { delete-or-backspace } to remove this style.
preferences-citation-dialog = Citation Dialog
preferences-citation-dialog-mode = Citation Dialog Mode:
preferences-citation-dialog-mode-last-used =
    .label = Last Used
preferences-citation-dialog-mode-list =
    .label = List Mode
preferences-citation-dialog-mode-library =
    .label = Library Mode

preferences-advanced-enable-local-api =
    .label = Allow other applications on this computer to communicate with { -app-name }
preferences-advanced-local-api-available = Available at <code data-l10n-name="url">{ $url }</span>
preferences-advanced-server-disabled = The { -app-name } HTTP server is disabled.
preferences-advanced-server-enable-and-restart =
    .label = Enable and Restart
preferences-advanced-language-and-region-title = Language and Region
preferences-advanced-enable-bidi-ui =
    .label = Enable bidirectional text editing utilities
preferences-advanced-data-dir =
    .value = Data Directory:
preferences-advanced-reset-data-dir =
    .label = Revert to Default Location…
preferences-advanced-custom-data-dir =
    .label = Use Custom Location…
preferences-advanced-default-data-dir =
    .value = (Default: { $directory })
    .aria-label = Default location

preferences-pane-account = Account
preferences-pane-ai = AI

-preferences-sync-data-syncing = Data Syncing
preferences-sync-data-syncing-groupbox =
    .aria-label = { -preferences-sync-data-syncing }
preferences-sync-data-syncing-heading = { -preferences-sync-data-syncing }
preferences-sync-data-syncing-description = Log in with your { -app-name } account to sync your data between devices, collaborate with others, and more.
preferences-sync-settings-heading = Sync
preferences-sync-settings-intro = { -app-name } can sync your library data and files across devices. <label data-l10n-name="sync-link">Learn more</label>
preferences-sync-reset-heading = Sync Reset
preferences-sync-fileSyncing-groups =
    .label = Sync attachment files in group libraries using { -app-name } Storage
preferences-sync-fileSyncing-tos = By using { -app-name } Storage, you agree to become bound by its <label data-l10n-name="terms-link">terms and conditions</label>.
preferences-account-log-out =
    .label = Log Out…

preferences-sync-reset-restore-to-server-body = { -app-name } will replace “{ $libraryName }” on { $domain } with data from this computer.
preferences-sync-reset-restore-to-server-deleted-items-text = { $remoteItemsDeletedCount } { $remoteItemsDeletedCount ->
        [one] item
        *[other] items
    } in the online library will be permanently deleted.
preferences-sync-reset-restore-to-server-remaining-items-text = { general-sentence-separator }{ $localItemsCount ->
        [0] The library on this computer and the online library will be empty.
        [one] 1 item will remain on this computer and in the online library.
        *[other] { $localItemsCount } items will remain on this computer and in the online library.
    }
preferences-sync-reset-restore-to-server-checkbox-label = { $remoteItemsDeletedCount ->
        [one] Delete 1 item
        *[other] Delete { $remoteItemsDeletedCount } items
    }
preferences-sync-reset-restore-to-server-confirmation-text = delete online library
preferences-sync-reset-restore-to-server-yes = Replace Data in Online Library

preferences-account-log-in =
    .label = Log In
preferences-account-waiting-for-login =
    .value = Waiting for login…
preferences-account-cancel-button =
    .label = { general-cancel }

preferences-account-logged-out-status =
    .value = (logged out)

preferences-account-email-label =
    .value = Email:

preferences-account-switch-accounts =
    .label = Switch Accounts…
preferences-account-switch-text =
    Switching to a different account will remove all { -app-name } data on this computer. Before continuing, make sure all data and files you wish to keep have been synced with the “{ $username }” account or you have a backup of your { -app-name } data directory.
preferences-account-switch-confirmation-text = remove local data
preferences-account-switch-accept = Remove Data and Restart

fulltext-index-status-indexing = Indexing { $indexed } of { $total }…
fulltext-index-status-complete = Search index is up to date
fulltext-stats-attachments-indexed = Attachments indexed:
fulltext-stats-partially-indexed = Partially indexed:
fulltext-stats-not-available = Full-text content or file not available:
fulltext-stats-notes-indexed = Notes indexed:

preferences-ai-service-title = Service
preferences-ai-channel-ahafrog =
    .label = Use the Ahafrog service
preferences-ai-channel-custom =
    .label = Use my own endpoint
preferences-ai-ahafrog-unavailable = The Ahafrog service isn't available yet. Choose “Use my own endpoint” to connect an OpenAI-compatible provider in the meantime.
preferences-ai-base-url = Endpoint:
preferences-ai-model = Model:
preferences-ai-api-key = API key:
preferences-ai-api-key-save =
    .label = Save
preferences-ai-api-key-clear =
    .label = Clear
preferences-ai-api-key-set = A key is saved
preferences-ai-api-key-storage =
    The key is encrypted with a secret held in your operating system's keychain, not written in { -app-name }'s settings file, and is never synced.
    On a Mac, the first time the app reads it after an install or update, macOS asks for your login password and says { -app-name } wants to use "{ -app-name } Encrypted Storage". That is this key being unlocked, nothing else is read. Choose Always Allow once; choosing Deny makes the key look missing.
preferences-ai-test =
    .label = Test Connection
preferences-ai-test-running = Testing…
preferences-ai-test-ok = The endpoint responded.

preferences-ai-transformations-title = Transformations
preferences-ai-transformations-intro = A transformation is an instruction { -app-name } applies to one item at a time. The result is saved as a child note, so it syncs, can be searched and cited, and can be edited like any other note.
preferences-ai-transformation-title = Name:
preferences-ai-transformation-save =
    .label = Save
preferences-ai-transformation-revert =
    .label = Revert to Default
preferences-ai-transformation-add =
    .label = Add
preferences-ai-transformation-remove =
    .label = Remove
preferences-ai-transformation-new = New Transformation
preferences-ai-transformation-remove-title = Remove Transformation
preferences-ai-transformation-remove-message = Remove “{ $title }”? Insights it has already generated are kept.
preferences-ai-transformations-reset =
    .label = Reset All
preferences-ai-transformations-reset-title = Reset Transformations
preferences-ai-transformations-reset-message = Discard your changes and restore the transformations { -app-name } ships with? Insights already generated are kept.

preferences-ai-context-title = Context
preferences-ai-context-budget = Token budget:
preferences-ai-context-budget-description = How much of your selection to send at once. When a selection exceeds this, every item keeps its abstract, notes and previously generated insights, and the remaining room is shared among their full texts.

preferences-ai-coding-title = Coding
preferences-ai-coding-server = Coding server launcher:
preferences-ai-coding-server-description = Path to the coding shell launcher (code-server.sh). Leave empty to auto-detect in a development checkout; set this when running a packaged app whose profile is not inside the repository.

preferences-ai-direct-title = Direct model (API)
preferences-ai-direct-intro = Connect straight to a model provider with your own API key. This is the fastest way to ask about a paper or rewrite text.
preferences-ai-provider = Provider:
preferences-ai-provider-openai =
    .label = OpenAI
preferences-ai-provider-anthropic =
    .label = Anthropic (Claude)
preferences-ai-provider-deepseek =
    .label = DeepSeek
preferences-ai-provider-dashscope =
    .label = Qwen (DashScope)
preferences-ai-provider-moonshot =
    .label = Kimi (Moonshot)
preferences-ai-provider-zhipu =
    .label = Zhipu GLM
preferences-ai-provider-openrouter =
    .label = OpenRouter
preferences-ai-provider-ollama =
    .label = Ollama (on this computer, no key)
preferences-ai-provider-custom =
    .label = Custom (OpenAI-compatible)
preferences-ai-get-key =
    .value = Get a key
preferences-ai-models-title = Models
preferences-ai-models-intro = Choose Fetch to ask this provider what it offers, instead of typing a model name and hoping it is spelled right. Then tick the models you want and give each one a job. A newly fetched model arrives switched off, and fetching again keeps everything you set here.
preferences-ai-models-fetch =
    .label = Fetch
preferences-ai-models-fetching = Asking the endpoint…
preferences-ai-models-fetched =
    { $count ->
        [one] 1 model from the endpoint, { $when }
       *[other] { $count } models from the endpoint, { $when }
    }
preferences-ai-models-builtin =
    { $count ->
        [one] 1 suggestion built into { -app-name } — choose Fetch for this endpoint's own list
       *[other] { $count } suggestions built into { -app-name } — choose Fetch for this endpoint's own list
    }
preferences-ai-models-error-no-endpoint = No endpoint to ask. Fill in the address above first.
preferences-ai-models-error-bad-key = The endpoint rejected the API key, so it won't say what models it has. Check the key above. { $detail }
preferences-ai-models-error-not-supported = This endpoint doesn't offer a model list. Add the model names you use below; they work the same once added.
preferences-ai-models-error-unreachable = Couldn't reach the endpoint. Check the address above, and that the service is running. { $detail }
preferences-ai-models-error-rate-limited = The endpoint is rate-limiting requests. Wait a moment and try again.
preferences-ai-models-error-bad-response = The endpoint answered, but not with a list of models. { $detail }
preferences-ai-models-error-failed = Couldn't get the model list. { $detail }
preferences-ai-models-filter = Filter models
preferences-ai-models-mine-only =
    .label = Only the ones I've switched on
preferences-ai-models-more =
    { $count ->
        [one] 1 more — narrow the filter to see it
       *[other] { $count } more — narrow the filter to see them
    }
preferences-ai-models-in-use = In use — { $summary }
preferences-ai-models-unset = none
preferences-ai-model-name = Show as:
preferences-ai-model-roles = What this model is for
preferences-ai-model-role-language =
    .label = Main model — documents, LaTeX, anything that can take its time
preferences-ai-model-role-fast =
    .label = Fast model — follow-up questions, suggested questions, quick back-and-forth
preferences-ai-model-role-embedding =
    .label = Embeddings — library-wide search
preferences-ai-model-role-image =
    .label = Images — concept figures and graphical abstracts
preferences-ai-model-role-short-language = main
preferences-ai-model-role-short-fast = fast
preferences-ai-model-role-short-embedding = embeddings
preferences-ai-model-role-short-image = images
preferences-ai-model-role-short-other = other
preferences-ai-model-unlisted = This endpoint doesn't list this model. It still works if the endpoint accepts the name.
preferences-ai-model-suggested = Looks like a { $role } model, going by the name.
preferences-ai-model-add =
    .label = Add
preferences-ai-model-add-placeholder = Add a model by name
preferences-ai-model-remove =
    .label = Remove
preferences-ai-image-title = Image requests
preferences-ai-image-intro = How an image request is sent. { -app-name } works the protocol out from the model name and the endpoint; set it by hand when a relay needs the other one. Leave the endpoint empty to share the one above.
preferences-ai-image-protocol = Protocol:
preferences-ai-image-protocol-auto =
    .label = Work it out
preferences-ai-image-protocol-openai =
    .label = OpenAI Images
preferences-ai-image-protocol-gemini =
    .label = Gemini generateContent
preferences-ai-image-size = Size:
preferences-ai-image-base-url = Image endpoint:
preferences-ai-test-result = { $model }: connected · first token { $ttft } ms · done in { $total } ms
preferences-ai-routes-title = Default mode per feature
preferences-ai-routes-intro = “Chat (API)” sends a request straight to the model above. “Local agent” runs a coding agent installed on this computer (Claude Code, Codex, …) with your own account, which can read and write files and run code, but takes longer to answer.
preferences-ai-routes-col-feature = Feature
preferences-ai-routes-col-mode = Mode
preferences-ai-routes-col-agent = Local agent
preferences-ai-route-chat = Ask this paper
preferences-ai-route-notebook = AI notebook
preferences-ai-route-office = Documents (Word)
preferences-ai-route-latex = LaTeX paper
preferences-ai-route-coding = Coding
preferences-ai-route-studio = Design Studio
preferences-ai-route-paper2agent = Paper agent (Paper2Agent)
preferences-ai-mode-api =
    .label = Chat (API)
preferences-ai-mode-agent =
    .label = Local agent
preferences-ai-agent-auto =
    .label = First one found
preferences-ai-agent-off =
    .label = Off
preferences-ai-agents-detecting = Looking for local agents…
preferences-ai-agents-found =
    { $count ->
        [one] Found 1 local agent: { $names }
       *[other] Found { $count } local agents: { $names }
    }
preferences-ai-agents-none = No local agent found. Install Claude Code, Codex or another agent CLI, then look again.
preferences-ai-agents-redetect =
    .label = Look Again
preferences-ai-speed-title = Follow-up speed
preferences-ai-paper-search-title = Find papers
preferences-ai-paper-search-intro = The filters Find papers starts with. The dialog shows them and lets you change them for one search without changing these.
preferences-ai-paper-search-reset =
    .label = Reset filters
preferences-ai-paper-search-keys-title = Source API keys (optional)
preferences-ai-paper-search-keys-intro = Without a key each source is used anonymously, sharing one rate limit with everyone else — Semantic Scholar often refuses then. A key gets your own limit. Keys are encrypted with your system keychain, like the model key above.
preferences-ai-connectors-title = Scientific databases
preferences-ai-connectors-enabled =
    .label = Look up scientific databases when answering
preferences-ai-connectors-description = UniProt, ChEMBL, ClinicalTrials.gov, GWAS Catalog and Ensembl. Genes, drugs, diseases and other terms from your question are sent to these public databases, and one extra model call decides which to ask. Answers cite what they return as [record:N].
preferences-ai-mcp-title = MCP servers
preferences-ai-mcp-intro = An MCP server adds its own tools to the databases above, in the same place — PubMed, bioRxiv, Open Targets and the rest all have one. Answers cite what a tool returns as [record:N], exactly like a ChEMBL record. A server's tool descriptions and results are treated as data, never as instructions. Tokens are encrypted with your system keychain and are never written into a coding project.
preferences-ai-mcp-url = Server URL:
preferences-ai-mcp-token = Token (optional):
preferences-ai-mcp-test =
    .label = Test
preferences-ai-mcp-add =
    .label = Add server
preferences-ai-mcp-testing = Connecting…
preferences-ai-mcp-test-result = { $name } speaks MCP { $version } and offers { $count } tools: { $names }
preferences-ai-mcp-none = No MCP server added.
preferences-ai-mcp-use =
    .label = Use
preferences-ai-mcp-remove =
    .label = Remove
preferences-ai-mcp-off = Not in use.
preferences-ai-mcp-checking = Asking what it offers…
preferences-ai-mcp-tools =
    { $count ->
        [one] 1 tool: { $names }
       *[other] { $count } tools: { $names }
    }
preferences-ai-mcp-unreachable = No tools available: { $reason }
preferences-ai-chat-budget = Chat context (tokens):
preferences-ai-chat-budget-description = How much of a paper a chat turn sends. The first question gets the whole paper if it fits; later questions get the passages that match them. Smaller is faster. Empty means 12000 (about 48,000 characters).
preferences-ai-chat-full-text =
    .label = Send the whole paper on every turn (slower, uses the token budget below)

preferences-af-font = Font:
preferences-af-font-wenkai =
    .label = LXGW WenKai (文楷)
preferences-af-font-rounded =
    .label = Rounded (圆体)
preferences-af-font-system =
    .label = System (PingFang)
preferences-af-font-kaiti =
    .label = Kaiti (楷体)
preferences-af-font-songti =
    .label = Songti (宋体)

## Built-in browser

preferences-browser-title = Browser and institution access
preferences-browser-libkey-library = LibKey library number:
preferences-browser-libkey-description = The number of your library in LibKey, used by “Get PDF via institution” in the browser tab. It is filled in when you sign in through your school in the browser tab, or press “Institution” there to search for your school by name; the optional API token is set there too.
preferences-browser-autosave =
    .label = Save PDFs opened in the browser into the current project
preferences-browser-scholarly-links =
    .label = Open links to papers (DOI, publishers, preprints) in the built-in browser
