// Normally you'd want to put these exports in the files that register them, but if you do that you'll get an import order error if you import them in certain cases.
// (importing them runs the whole file to get the ID, causing an import error). I guess it's best practice to separate out IDs, pretty annoying...

export const AHAFROG_CTRL_L_ACTION_ID = 'ahafrog.ctrlLAction'

export const AHAFROG_CTRL_K_ACTION_ID = 'ahafrog.ctrlKAction'

export const AHAFROG_EXPORT_RUN_TO_ZOTERO_ACTION_ID = 'ahafrog.exportRunToZotero'

export const AHAFROG_ACCEPT_DIFF_ACTION_ID = 'ahafrog.acceptDiff'

export const AHAFROG_REJECT_DIFF_ACTION_ID = 'ahafrog.rejectDiff'

export const AHAFROG_GOTO_NEXT_DIFF_ACTION_ID = 'ahafrog.goToNextDiff'

export const AHAFROG_GOTO_PREV_DIFF_ACTION_ID = 'ahafrog.goToPrevDiff'

export const AHAFROG_GOTO_NEXT_URI_ACTION_ID = 'ahafrog.goToNextUri'

export const AHAFROG_GOTO_PREV_URI_ACTION_ID = 'ahafrog.goToPrevUri'

export const AHAFROG_ACCEPT_FILE_ACTION_ID = 'ahafrog.acceptFile'

export const AHAFROG_REJECT_FILE_ACTION_ID = 'ahafrog.rejectFile'

export const AHAFROG_ACCEPT_ALL_DIFFS_ACTION_ID = 'ahafrog.acceptAllDiffs'

export const AHAFROG_REJECT_ALL_DIFFS_ACTION_ID = 'ahafrog.rejectAllDiffs'
