/*--------------------------------------------------------------------------------------
 *  Copyright 2026 Ahafrog. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/


// register inline diffs
import './editCodeService.js'

// register Sidebar pane, state, actions (keybinds, menus) (Ctrl+L)
import './sidebarActions.js'
import './sidebarPane.js'

// register quick edit (Ctrl+K)
import './quickEditActions.js'


// register Autocomplete
import './autocompleteService.js'

// register Context services
// import './contextGatheringService.js'
// import './contextUserChangesService.js'

// settings pane
import './ahafrogSettingsPane.js'

// register css (tokens → shell → chrome)
import './media/ahafrog-tokens.css'
import './media/ahafrog-workbench-shell.css'
import './media/ahafrog.css'

// update (frontend part, also see platform/)
import './ahafrogUpdateActions.js'

import './convertToLLMMessageWorkbenchContrib.js'

// tools
import './toolsService.js'
import './terminalToolService.js'

// register Thread History
import './chatThreadService.js'

// Zotero ↔ Coding project context + auditable runs
import './projectContextService.js'
import './runRecorderService.js'

// Code walkthrough (chunk viz after assistant turns)
import './codeWalkthroughService.js'

// Repo learning (map + learn walkthroughs)
import './repoLearnService.js'
import './learnMapPane.js'

// ping
import './metricsPollService.js'

// helper services
import './helperServices/consistentItemService.js'

// register selection helper
import './ahafrogSelectionHelperWidget.js'

// register tooltip service
import './tooltipService.js'

// register onboarding service
import './ahafrogOnboardingService.js'

// register misc service
import './miscWokrbenchContrib.js'

// register file service (for explorer context menu)
import './fileService.js'

// register source control management
import './ahafrogSCMService.js'

// ---------- common (unclear if these actually need to be imported, because they're already imported wherever they're used) ----------

// llmMessage
import '../common/sendLLMMessageService.js'

// ahafrogSettings
import '../common/ahafrogSettingsService.js'

// Zotero-managed AI seed (no-op outside Zotero embed)
import './zoteroManagedSettings.contribution.js'

// refreshModel
import '../common/refreshModelService.js'

// metrics
import '../common/metricsService.js'

// updates
import '../common/ahafrogUpdateService.js'

// model service
import '../common/ahafrogModelService.js'
