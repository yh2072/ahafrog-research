general-sentence-separator = { " " }

general-key-control = Control
general-key-shift = Shift
general-key-alt = Alt
general-key-option = Option
general-key-command = Command
option-or-alt =
    { PLATFORM() ->
        [macos] { general-key-option }
        *[other] { general-key-alt }
    }
command-or-control =
    { PLATFORM() ->
        [macos] { general-key-command }
        *[other] { general-key-control }
    }
return-or-enter =
    { PLATFORM() ->
        [macos] Return
        *[other] Enter
    }
delete-or-backspace =
    { PLATFORM() ->
        [macos] Delete
        *[other] Backspace
    }
-os-name =
    { PLATFORM() ->
        [macos] macOS
        [windows] Windows
       *[other] Linux
    }

general-print = Print
general-remove = Remove
general-add = Add
general-remind-me-later = Remind Me Later
general-dont-ask-again = Don’t Ask Again
general-choose-file = Choose File…
general-open-settings = Open Settings
general-settings = Settings…
general-help = Help
general-tag = Tag
general-got-it = Got It
general-done = Done
general-view-troubleshooting-instructions = View Troubleshooting Instructions
general-go-back = Go Back
general-accept = Accept
general-cancel = Cancel
cancel-button =
    .label = { general-cancel }
general-show-in-library = Show in Library
general-restartApp = Restart { -app-name }
general-restartInTroubleshootingMode = Restart in Troubleshooting Mode
general-save = Save
general-clear = Clear
clear-button =
    .label = { general-clear }
general-update = Update
general-back = Back
general-edit = Edit
general-cut = Cut
general-copy = Copy
general-paste = Paste
general-find = Find
general-delete = Delete
general-insert = Insert
general-and = and
general-et-al = et al.
general-previous = Previous
general-next = Next
general-learn-more = Learn More
general-more-information = More Information
general-warning = Warning
general-type-to-continue = Type “{ $text }” to continue.
general-continue = Continue

general-red = Red
general-orange = Orange
general-yellow = Yellow
general-green = Green
general-teal = Teal
general-blue = Blue
general-purple = Purple
general-magenta = Magenta
general-violet = Violet
general-maroon = Maroon
general-gray = Gray
general-black = Black

general-loading = Loading…

db-checking-integrity = Checking database integrity…
db-repairing = Repairing database…

citation-style-label = Citation Style:
language-label = Language:

menu-custom-group-submenu =
    .label = More Options…

menu-file-show-in-finder =
    .label = Show in Finder
menu-file-show-file =
    .label = Show File
menu-file-show-files =
    .label = Show Files
menu-print =
    .label = { general-print }

menu-density =
    .label = Density

add-attachment = Add Attachment
new-note = New Note

menu-add-by-identifier =
    .label = Add by Identifier…

menu-add-attachment =
    .label = { add-attachment }
menu-add-standalone-file-attachment =
    .label = Add File…
menu-add-standalone-linked-file-attachment =
    .label = Add Link to File…
menu-add-child-file-attachment =
    .label = Attach File…
menu-add-child-linked-file-attachment =
    .label = Attach Link to File…
menu-add-child-linked-url-attachment =
    .label = Attach Web Link…

menu-new-note =
    .label = { new-note }
menu-new-standalone-note =
    .label = New Standalone Note
menu-new-item-note =
    .label = New Item Note

menu-restoreToLibrary =
    .label = Restore to Library
menu-deletePermanently =
    .label = Delete Permanently…

menu-tools-plugins =
    .label = Plugins

menu-view-columns-move-left =
    .label = Move Column Left
menu-view-columns-move-right =
    .label = Move Column Right
menu-view-hide-context-annotation-rows =
    .label = Hide Non-Matching Annotations


menu-view-note-font-size =
    .label = Note Font Size

menu-view-note-tab-font-size =
    .label = Note Tab Font Size

menu-show-tabs-menu =
    .label = Show Tabs Menu

menu-edit-copy-annotation =
    .label = { $count ->
        [one] Copy Annotation
        *[other] Copy { $count } Annotations 
    }

main-window-command =
    .label = Library
main-window-key =
    .key = L

zotero-toolbar-tabs-menu =
    .tooltiptext = List all tabs
filter-collections = Filter Collections
zotero-collections-search =
    .placeholder = { filter-collections }
zotero-collections-search-btn =
    .tooltiptext = { filter-collections }
zotero-tabs-menu-filter =
    .placeholder = Search Tabs
zotero-tabs-menu-close-button =
    .title = Close Tab
zotero-toolbar-tabs-scroll-forwards =
    .title = Scroll forwards
zotero-toolbar-tabs-scroll-backwards =
    .title = Scroll backwards

toolbar-add-attachment =
    .tooltiptext = { add-attachment }

recently-read = Recently Read
collections-menu-show-recently-read =
    .label = Show { recently-read }
item-menu-remove-from-recently-read =
    .label = Remove from { recently-read }…
collections-menu-clear-all-last-read =
    .label = Clear All Last Read Dates…
recently-read-clear-all-confirm = All Last Read dates in this library will be erased.

# Item list section headers for a multiple-row collection-tree selection within one library
items-section-collections-selected =
    { $count ->
        [one] { $count } collection selected
       *[other] { $count } collections selected
    }
items-section-searches-selected =
    { $count ->
        [one] { $count } saved search selected
       *[other] { $count } saved searches selected
    }
items-section-sources-selected =
    { $count ->
        [one] { $count } source selected
       *[other] { $count } sources selected
    }
# Item list section headers for a selection spanning multiple libraries, one per library
items-section-library-collections =
    { $count ->
        [one] { $library } ({ $count } collection selected)
       *[other] { $library } ({ $count } collections selected)
    }
items-section-library-searches =
    { $count ->
        [one] { $library } ({ $count } saved search selected)
       *[other] { $library } ({ $count } saved searches selected)
    }
items-section-library-sources =
    { $count ->
        [one] { $library } ({ $count } source selected)
       *[other] { $library } ({ $count } sources selected)
    }
items-section-library-recently-read = { $library } ({ recently-read })
items-section-library = { $library }
collections-menu-rename =
    .label = Rename
edit-saved-search = Edit Saved Search
collections-menu-edit-search =
    .label = Edit Search
collections-menu-duplicate-search =
    .label = Duplicate Search
collections-menu-move-collection =
    .label = Move To
collections-menu-copy-collection =
    .label = Copy To
collections-menu-export =
    .label = Export…
collections-menu-generate-report =
    .label = Generate Report…
collections-menu-create-bibliography =
    .label = Create Bibliography…
collections-menu-unsubscribe =
    .label = Unsubscribe…
collections-menu-delete =
    .label = { $count ->
        [one] Delete Collection…
       *[other] Delete Collections…
    }
collections-menu-delete-with-items =
    .label = { $count ->
        [one] Delete Collection and Items…
       *[other] Delete Collections and Items…
    }
collections-menu-delete-search =
    .label = { $count ->
        [one] Delete Search…
       *[other] Delete Searches…
    }

collections-delete-title =
    { $count ->
        [one] Delete Collection
       *[other] Delete Collections
    }
collections-delete-message =
    { $count ->
        [one] Are you sure you want to delete this collection?
       *[other] Are you sure you want to delete { $count } collections?
    }
collections-delete-keep-items =
    { $count ->
        [one] Items within this collection will not be deleted.
       *[other] Items within these collections will not be deleted.
    }
collections-delete-with-items-title =
    { $count ->
        [one] Delete Collection and Items
       *[other] Delete Collections and Items
    }
collections-delete-with-items-message =
    { $count ->
        [one] Are you sure you want to delete this collection and move all items within it to the Trash?
       *[other] Are you sure you want to delete { $count } collections and move all items within them to the Trash?
    }
collections-delete-search-title =
    { $count ->
        [one] Delete Search
       *[other] Delete Searches
    }
collections-delete-search-message =
    { $count ->
        [one] Are you sure you want to delete this search?
       *[other] Are you sure you want to delete { $count } searches?
    }

item-creator-moveDown =
    .label = Move Down
item-creator-moveToTop =
    .label = Move to Top
item-creator-moveUp =
    .label = Move Up

item-menu-viewAttachment =
    .label = Open { $numAttachments ->
        [one] { $attachmentType ->
            [pdf] PDF
            [epub] EPUB
            [snapshot] Snapshot
            [note] Note
            *[other] Attachment
        }
        *[other] { $attachmentType ->
            [pdf] PDFs
            [epub] EPUBs
            [snapshot] Snapshots
            [note] Notes
            *[other] Attachments
        }
    } {
        $openIn ->
            [tab] in New Tab
            [window] in New Window
            *[other] { "" }
    }

item-menu-studio-deck =
    .label = Studio…
studio-pane-settings = Generation settings
studio-chat-empty = Describe a change, or select Comment / Inspect on the preview.
studio-constraints-summary = Constraints · { $count }
studio-kind-label = Output kind
studio-framework-label = HTML framework
studio-skill-label = Skill
studio-craft-label = Craft pack
studio-prompt-label = Prompt template
studio-ds-label = Design system
studio-export-pptx = Export PPTX
studio-edit-slides = Edit as slides
studio-edit-slides-busy = Making editable slides…
studio-edit-slides-done = Opened as editable slides in the project
studio-edit-slides-no-project = Put this design in a project first: the slides are saved in the project's office folder.
studio-export-html = Export HTML
studio-send-canvas-page = Send to Canvas
studio-send-canvas-sending = Sending to Canvas…
studio-send-canvas-done = Opened in Canvas (page)
item-menu-studio-open =
     .label = Open in Studio
studio-mode-comment = Comment
studio-mode-inspect = Inspect
studio-tweaks = Tweaks
studio-slide-prev = Prev
studio-slide-next = Next
studio-brief-input =
     .placeholder = Add a brief constraint…
studio-brief-add =
     .label = Add
studio-chat-input =
     .placeholder = Tell Studio what to change…
studio-chat-send = Send
studio-chat-cancel = Cancel
studio-workspace-cancel = Cancel
studio-regenerate = Apply / Regenerate
studio-composer-input =
     .placeholder = Comment on the selected element…
studio-composer-submit = Save comment
studio-inspect-font-size = Font size
studio-inspect-line-height = Line height
studio-inspect-color = Color
studio-inspect-commit = Record style
item-menu-add-file =
     .label = File
item-menu-add-linked-file =
     .label = Linked File
item-menu-add-url =
     .label = Web Link
item-menu-change-parent-item =
     .label = Change Parent Item…
item-menu-relate-items =
    .label = Relate Items

view-online = View Online
item-menu-option-view-online =
    .label = {view-online}
item-button-view-online =
    .tooltiptext = {view-online}

file-renaming-file-renamed-to = File renamed to { $filename }

itembox-button-options =
    .tooltiptext = Open context menu
itembox-button-merge =
    .aria-label = Select version of { $field } field

create-parent-intro = Enter a DOI, ISBN, PMID, arXiv ID, or ADS Bibcode to identify this file:

reader-use-dark-mode-for-content =
    .label = Use Dark Mode for Content

update-updates-found-intro-minor = An update for { -app-name } is available:
update-updates-found-desc = It is recommended that you apply this update as soon as possible.

import-window =
    .title = Import

import-where-from = Where do you want to import from?
import-online-intro-title = Introduction

import-source-file =
    .label = A file (BibTeX, RIS, Zotero RDF, etc.)

import-source-folder =
    .label = A folder of PDFs or other files

import-source-online =
    .label = { $targetApp } online import

import-options = Options
import-importing = Importing…

import-create-collection =
    .label = Place imported collections and items into new collection

import-recreate-structure =
    .label = Recreate folder structure as collections

import-fileTypes-header = File Types to Import:

import-fileTypes-pdf = 
    .label = PDFs

import-fileTypes-other = 
    .placeholder = Other files by pattern, comma-separated (e.g., *.jpg,*.png)

import-file-handling = File Handling
import-file-handling-store = 
    .label = Copy files to the { -app-name } storage folder
import-file-handling-link = 
    .label = Link to files in original location
import-fileHandling-description = Linked files cannot be synced by { -app-name }.
import-online-new =
    .label = Download new items only; don’t update previously imported items
import-mendeley-username = Username
import-mendeley-password = Password

general-error = Error
file-interface-import-error = An error occurred while trying to import the selected file. Please ensure that the file is valid and try again.
file-interface-import-complete = Import Complete
file-interface-items-were-imported = { $numItems ->
    [0] No items were imported
    [one] One item was imported
    *[other] { $numItems } items were imported
    }
file-interface-items-were-relinked = { $numRelinked ->
    [0] No items were relinked
    [one] One item was relinked
    *[other] { $numRelinked } items were relinked
    }

import-mendeley-encrypted = The selected Mendeley database cannot be read, likely because it is encrypted. See <a data-l10n-name="mendeley-import-kb">How do I import a Mendeley library into AhaFrog-Research?</a> for more information.
                            
file-interface-import-error-translator = An error occurred importing the selected file with “{ $translator }”. Please ensure that the file is valid and try again.

import-online-intro=In the next step you will be asked to log in to { $targetAppOnline } and grant { -app-name } access. This is necessary to import your { $targetApp } library into { -app-name }.
import-online-intro2={ -app-name } will never see or store your { $targetApp } password.
import-online-form-intro = Please enter your credentials to log in to { $targetAppOnline }. This is necessary to import your { $targetApp } library into { -app-name }.
import-online-wrong-credentials = Login to { $targetApp } failed. Please re-enter credentials and try again.
import-online-blocked-by-plugin = The import cannot continue with { $plugin } installed. Please disable this plugin and try again.
import-online-relink-only =
    .label = Relink Mendeley Desktop citations
import-online-relink-kb = { general-more-information }
import-online-connection-error = { -app-name } could not connect to { $targetApp }. Please check your internet connection and try again.

tab-title-multiple-collections = Multiple

items-table-cell-notes =
    .aria-label = { $count ->
        [one] { $count } Note
        *[other] { $count } Notes
    }

items-column-added-by = Added By
items-column-modified-by = Modified By
items-column-last-read = Last Read

report-error =
    .label = Report Error…

rtfScan-wizard =
    .title = RTF Scan

rtfScan-introPage-description = { -app-name } can automatically extract and reformat citations and insert a bibliography into RTF files. It currently supports citations in variations of the following formats:
rtfScan-introPage-description2 = To get started, select an RTF input file and an output file below:

rtfScan-input-file = Input File:
rtfScan-output-file = Output File:

rtfScan-no-file-selected = No file selected
rtfScan-choose-input-file =
    .label = { general-choose-file }
    .aria-label = Choose Input File
rtfScan-choose-output-file =
    .label = { general-choose-file }
    .aria-label = Choose Output File

rtfScan-intro-page = Introduction

rtfScan-scan-page = Scanning for Citations

rtfScan-scanPage-description = { -app-name } is scanning your document for citations. Please be patient.

rtfScan-citations-page = Verify Cited Items

rtfScan-citations-page-description = Please review the list of recognized citations below to ensure that { -app-name } has selected the corresponding items correctly. Any unmapped or ambiguous citations must be resolved before proceeding to the next step.

rtfScan-style-page = Document Formatting

rtfScan-format-page = Formatting Citations

rtfScan-format-page-description = { -app-name } is processing and formatting your RTF file. Please be patient.

rtfScan-complete-page = RTF Scan Complete

rtfScan-complete-page-description = Your document has now been scanned and processed. Please ensure that it is formatted correctly.
rtfScan-action-find-match =
    .title = Select matching item

rtfScan-action-accept-match =
    .title = Accept this match

runJS-title = Run JavaScript
runJS-editor-label = Code:
runJS-run = Run
runJS-help = { general-help }
runJS-completed = completed successfully
runJS-result = {
    $type ->
        [async] Return value:
        *[other] Result:
}
runJS-run-async = Run as async function

bibliography-window =
    .title = { -app-name } - Create Citation/Bibliography
bibliography-style-label = { citation-style-label }
bibliography-locale-label = { language-label }
bibliography-displayAs-label = Display citations as:
bibliography-advancedOptions-label = Advanced Options
bibliography-outputMode-label = Output Mode:
bibliography-outputMode-citations =
    .label = {
        $type ->
            [citation] Citations
            [note] Notes
            *[other] Citations
    }
bibliography-outputMode-bibliography =
    .label = Bibliography
bibliography-outputMethod-label = Output Method:
bibliography-outputMethod-saveAsRTF =
    .label = Save as RTF
bibliography-outputMethod-saveAsHTML =
    .label = Save as HTML
bibliography-outputMethod-copyToClipboard =
    .label = Copy to Clipboard
bibliography-outputMethod-print =
    .label = Print
bibliography-manageStyles-label = Manage Styles…

styleEditor-locatorType =
    .aria-label = Locator type
styleEditor-locatorInput = Locator input
styleEditor-citationStyle = { citation-style-label }
styleEditor-locale = { language-label }
styleEditor-editor = 
    .aria-label = Style editor
styleEditor-preview = 
    .aria-label = Preview

publications-intro-page = My Publications

publications-intro = Items you add to My Publications will be shown on your profile page on research.ahafrog.com. If you choose to include attached files, they will be made publicly available under the license you specify. Only add work you yourself have created, and only include files if you have the rights to distribute them and wish to do so.
publications-include-checkbox-files =
    .label = Include files
publications-include-checkbox-notes =
    .label = Include notes

publications-include-adjust-at-any-time = You can adjust what to show at any time from the My Publications collection.
publications-intro-authorship =
    .label = I created this work.
publications-intro-authorship-files =
    .label = I created this work and have the rights to distribute included files.

publications-sharing-page = Choose how your work may be shared

publications-sharing-keep-rights-field = 
    .label = Keep the existing Rights field
publications-sharing-keep-rights-field-where-available = 
    .label = Keep the existing Rights field where available
publications-sharing-text = You can reserve all rights to your work, license it under a Creative Commons license, or dedicate it to the public domain. In all cases, the work will be made publicly available via research.ahafrog.com.
publications-sharing-prompt = Would you like to allow your work to be shared by others?
publications-sharing-reserved =
    .label = No, only publish my work on research.ahafrog.com
publications-sharing-cc =
    .label = Yes, under a Creative Commons license
publications-sharing-cc0 =
    .label = Yes, and place my work in the public domain

publications-license-page = Choose a Creative Commons license
publications-choose-license-text = A Creative Commons license allows others to copy and redistribute your work as long as they give appropriate credit, provide a link to the license, and indicate if changes were made. Additional conditions can be specified below.
publications-choose-license-adaptations-prompt = Allow adaptations of your work to be shared?

publications-choose-license-yes =
    .label = Yes
    .accesskey = Y
publications-choose-license-no =
    .label = No
    .accesskey = N
publications-choose-license-sharealike =
    .label = Yes, as long as others share alike
    .accesskey = S

publications-choose-license-commercial-prompt = Allow commercial uses of your work?
publications-buttons-add-to-my-publications =
    .label = Add to My Publications
publications-buttons-next-sharing =
    .label = Next: Sharing
publications-buttons-next-choose-license =
    .label = Choose a License

licenses-cc-0 = CC0 1.0 Universal Public Domain Dedication
licenses-cc-by = Creative Commons Attribution 4.0 International License
licenses-cc-by-nd = Creative Commons Attribution-NoDerivatives 4.0 International License
licenses-cc-by-sa = Creative Commons Attribution-ShareAlike 4.0 International License
licenses-cc-by-nc = Creative Commons Attribution-NonCommercial 4.0 International License
licenses-cc-by-nc-nd = Creative Commons Attribution-NonCommercial-NoDerivatives 4.0 International License
licenses-cc-by-nc-sa = Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International License
licenses-cc-more-info = Be sure you have read the Creative Commons <a data-l10n-name="license-considerations">Considerations for licensors</a> before placing your work under a CC license. Note that the license you apply cannot be revoked, even if you later choose different terms or cease publishing the work.
licenses-cc0-more-info = Be sure you have read the Creative Commons <a data-l10n-name="license-considerations">CC0 FAQ</a> before applying CC0 to your work. Please note that dedicating your work to the public domain is irreversible, even if you later choose different terms or cease publishing the work.

debug-output-logging-restart-in-troubleshooting-mode-checkbox = { general-restartInTroubleshootingMode }

restart-in-troubleshooting-mode-menuitem =
    .label = Restart in Troubleshooting Mode…
    .accesskey = T
restart-in-troubleshooting-mode-dialog-title = { general-restartInTroubleshootingMode }
restart-in-troubleshooting-mode-dialog-description = { -app-name } will restart with all plugins disabled. Some features may not function correctly while Troubleshooting Mode is enabled.

menu-ui-density =
    .label = Density
menu-ui-density-comfortable =
    .label = Comfortable
menu-ui-density-compact =
    .label = Compact

pane-item-details = Item Details
pane-info = Info
pane-abstract = Abstract
pane-ai-insights = AI Insights
pane-ai-rail = AI
pane-attachments = Attachments
pane-notes = Notes
pane-note-info = Note Info
pane-libraries-collections = Libraries and Collections
pane-tags = Tags
pane-related = Related
pane-attachment-info = Attachment Info
pane-attachment-preview = Preview
pane-attachment-annotations = Annotations

pane-header-attachment-associated =
    .label = Rename associated file

item-details-pane =
    .aria-label = { pane-item-details }
section-info =
    .label = { pane-info }
section-abstract =
    .label = { pane-abstract }
section-ai-insights =
    .label = { $count ->
                 [0] { pane-ai-insights }
                 [one] { $count } Insight
                *[other] { $count } Insights
             }
ai-insights-generating = Generating { $title }…
ai-insights-cancel = Cancel
# Plain text — html:button
ai-insights-follow-up = Ask about this
ai-insights-configure =
    .label = Set Up AI…
ai-insights-manage =
    .label = Manage Transformations…
section-attachments =
    .label = { $count ->
                 [one] { $count } Attachment
                 *[other] { $count } Attachments
             }
section-attachment-preview =
    .label = { pane-attachment-preview }
section-attachments-annotations =
    .label = { $count ->
                 [one] { $count } Annotation
                 *[other] { $count } Annotations
             }
section-attachments-move-to-trash-message = Are you sure you want to move “{ $title }” to the trash?
section-notes =
    .label = { $count ->
                 [one] { $count } Note
                 *[other] { $count } Notes
             }
section-libraries-collections =
    .label = { pane-libraries-collections }
section-tags =
    .label = { $count ->
                 [one] { $count } Tag
                 *[other] { $count } Tags
             }
section-related =
    .label = { $count } Related
section-attachment-info =
    .label = { pane-attachment-info }

section-button-remove =
    .tooltiptext = { general-remove }
section-button-add =
    .tooltiptext = { general-add }
section-button-open =
    .tooltiptext = Open in tab
section-button-expand =
    .dynamic-tooltiptext = Expand section
    .label = Expand { $section } section
section-button-collapse =
    .dynamic-tooltiptext = Collapse section
    .label = Collapse { $section } section
annotations-count =
    { $count ->
        [one] { $count } Annotation
       *[other] { $count } Annotations
    }
section-button-annotations =
    .title = { annotations-count }
    .aria-label = { annotations-count }
attachment-preview =
    .aria-label = { pane-attachment-preview }

sidenav-info =
    .tooltiptext = { pane-info }
sidenav-abstract =
    .tooltiptext = { pane-abstract }
sidenav-ai-insights =
    .tooltiptext = { pane-ai-insights }
sidenav-ai-chat =
    .tooltiptext = { pane-ai-chat }
sidenav-attachments =
    .tooltiptext = { pane-attachments }
sidenav-notes =
    .tooltiptext = { pane-notes }
sidenav-note-info =
    .tooltiptext = { pane-note-info }
sidenav-attachment-info =
    .tooltiptext = { pane-attachment-info }
sidenav-attachment-preview =
    .tooltiptext = { pane-attachment-preview }
sidenav-attachment-annotations =
    .tooltiptext = { pane-attachment-annotations }
sidenav-libraries-collections =
    .tooltiptext = { pane-libraries-collections }
sidenav-tags =
    .tooltiptext = { pane-tags }
sidenav-related =
    .tooltiptext = { pane-related }
sidenav-main-btn-grouping =
    .aria-label = { pane-item-details }
sidenav-reorder-up =
    .label = Move Section Up
sidenav-reorder-down =
    .label = Move Section Down
sidenav-reorder-reset =
    .label = Reset Section Order

toggle-item-pane =
    .tooltiptext = Toggle Item Pane
toggle-ai-rail =
    .tooltiptext = Toggle AI Pane
toggle-context-pane =
    .tooltiptext = Toggle Context Pane

pin-section =
    .label = Pin Section
unpin-section =
    .label = Unpin Section

collapse-other-sections =
    .label = Collapse Other Sections
expand-all-sections =
    .label = Expand All Sections

abstract-field =
    .placeholder = Add abstract…

tag-field =
    .aria-label = { general-tag }

tagselector-search =
    .placeholder = Filter Tags

context-notes-search =
    .placeholder = Search Notes
context-notes-return-button =
    .aria-label = { general-go-back }

new-collection = New Collection…
menu-new-collection =
    .label = { new-collection }
toolbar-new-collection =
    .tooltiptext = { new-collection }

new-collection-dialog =
    .title = New Collection
    .buttonlabelaccept = Create Collection
new-collection-name = Name:
new-collection-create-in = Create in:

show-publications-menuitem =
    .label = Show My Publications

attachment-info-title = Title
attachment-info-filename = Filename
attachment-info-accessed = Accessed
attachment-info-pages = Pages
attachment-info-modified = Modified
attachment-info-index = Indexed
attachment-info-convert-note =
    .label = Migrate to {
        $type ->
            [standalone] Standalone
            [child] Item
            *[unknown] New
    } Note
    .tooltiptext = Adding notes to attachments is no longer supported, but you can edit this note by migrating it to a separate note.

section-note-info =
    .label = { pane-note-info }

note-info-title = Title
note-info-parent-item = Parent Item
note-info-parent-item-button = {
        $hasParentItem ->
            [true] { $parentItemTitle }
            *[false] None
    }
    .title = {
        $hasParentItem ->
            [true] View parent item in library
            *[false] View note item in library
    }
note-info-date-created = Created
note-info-date-modified = Modified
note-info-size = Size
note-info-word-count = Word Count
note-info-character-count = Character Count

item-title-empty-note = Untitled Note

attachment-preview-placeholder = No attachment to preview
attachment-rename-from-parent =
    .tooltiptext = Rename File to Match Parent Item

account-log-in = Log In
account-not-logged-in-text = Log in to your AhaFrog-Research account to sync your data.
account-error-login-session-expired = Your login session has expired. Please try again.


toggle-preview =
    .label = {
        $type ->
            [open] Hide
            [collapsed] Show
            *[unknown] Toggle
    } Attachment Preview

annotation-image-not-available = [Image not available]

quicksearch-mode =
    .aria-label = Quick Search mode
quicksearch-input =
    .aria-label = Quick Search
    .placeholder = { $placeholder }
    .aria-description = { $placeholder }

advanced-search = Advanced Search
menuitem-advanced-search =
    .label = { advanced-search }
quicksearch-advanced-search-button =
    .tooltiptext = { advanced-search }
    .aria-label = { advanced-search }
advanced-search-close =
    .tooltiptext = Close Advanced Search
advanced-search-expand =
    .tooltiptext = Expand Advanced Search
advanced-search-collapse =
    .tooltiptext = Collapse Advanced Search

item-pane-header-view-as =
    .label = View As
item-pane-header-none =
    .label = None
item-pane-header-title =
    .label = Title
item-pane-header-titleCreatorYear =
    .label = Title, Creator, Year
item-pane-header-bibEntry =
    .label = Bibliography Entry
item-pane-header-more-options =
    .label = More Options

item-pane-message-items-selected = { $count ->
                                             [0] No items selected
                                             [one] { $count } item selected
                                            *[other] { $count } items selected
                                    }
item-pane-message-collections-selected = { $count ->
                                             [one] { $count } collection selected
                                            *[other] { $count } collections selected
                                         }
item-pane-message-searches-selected = { $count ->
                                          [one] { $count } search selected
                                         *[other] { $count } searches selected
                                      }
item-pane-message-objects-selected = { $count ->
                                          [one] { $count } object selected
                                         *[other] { $count } objects selected
                                     }

item-pane-message-unselected = { $count ->
    [0] No items in this view
    [one] { $count } item in this view
   *[other] { $count } items in this view
}

item-pane-message-objects-unselected = { $count ->
    [0] No objects in this view
    [one] { $count } object in this view
   *[other] { $count } objects in this view
}

item-pane-duplicates-merge-items =
    .label = { $count ->
         [one] Merge { $count } item
        *[other] Merge { $count } items
     }

locate-library-lookup-no-resolver = You must choose a resolver from the { $pane } pane of the { -app-name } settings.

architecture-win32-warning-message = Switch to 64-bit { -app-name } for the best performance. Your data won’t be affected.
architecture-warning-action = Download 64-bit { -app-name }
architecture-x64-on-arm64-message = { -app-name } is running in emulated mode. A native version of { -app-name } will run more efficiently.
architecture-x64-on-arm64-action = Download { -app-name } for ARM64

first-run-guidance-authorMenu = { -app-name } lets you specify editors and translators too. You can turn an author into an editor or translator by selecting from this menu.

first-run-guidance-readAloud = { -app-name } can now read your documents to you using natural-sounding voices.

advanced-search-remove-btn =
    .tooltiptext = Remove Condition
advanced-search-add-btn =
    .tooltiptext = Add Condition
advanced-search-group-btn =
    .tooltiptext = Add Condition Group
advanced-search-remove-group-btn =
    .tooltiptext = Remove Group
advanced-search-ungroup-btn =
    .tooltiptext = Ungroup Conditions
advanced-search-result-level-menu =
    .aria-label = Result type
advanced-search-result-level-prefix-root =
    .value = Find
advanced-search-join-prefix-root =
    .value = matching
advanced-search-result-level-any =
    .label = any items
advanced-search-result-level-item =
    .label = top-level items
advanced-search-result-level-attachment =
    .label = attachments
advanced-search-result-level-note =
    .label = notes
advanced-search-result-level-annotation =
    .label = annotations
advanced-search-binding-menu =
    .aria-label = Match against the same item
advanced-search-binding-separate =
    .label = separately
advanced-search-binding-same-attachment =
    .label = in the same attachment
advanced-search-binding-same-note =
    .label = in the same note
advanced-search-binding-same-annotation =
    .label = in the same annotation
# Shown before the binding menu so a bound group reads "Match all of the following in the same
# annotation" (the legacy "of the following:" -- with the colon -- is kept for a plain group)
advanced-search-of-the-following =
    .value = of the following
advanced-search-binding-hint-attachment =
    .value = These conditions can match separate attachments.
advanced-search-binding-hint-note =
    .value = These conditions can match separate notes.
advanced-search-binding-hint-annotation =
    .value = These conditions can match separate annotations.
advanced-search-level-warning-mixed = These conditions cannot all match the same item, so this search will never return results. Try matching “{ $matchAny }” of them, or set the result type to “{ $topLevelItems }”.
advanced-search-level-warning-unreachable = This search has a condition that cannot apply to the chosen result type. Set the result type to “{ $topLevelItems }” or remove the incompatible condition.
advanced-search-group-warning-unreachable =
    A condition here cannot be in the same { $entity ->
        [attachment] attachment
        [note] note
       *[annotation] annotation
    }. Match these separately or remove the incompatible condition.
advanced-search-group-warning-mixed = These conditions cannot all match the same item, so this group will never match. Try matching “{ $matchAny }” of them, or set the result type to “{ $topLevelItems }”.
advanced-search-bind-same-attachment =
    .label = Match the same attachment
advanced-search-bind-same-note =
    .label = Match the same note
advanced-search-bind-same-annotation =
    .label = Match the same annotation
advanced-search-conditions-menu =
    .aria-label = Search condition
    .label = { $label }
advanced-search-operators-menu =
    .aria-label = Operator
    .label = { $label }
advanced-search-condition-input =
    .aria-label = Value
    .label = { $label }

search-operator-isEmpty = is empty
search-operator-isNotEmpty = is not empty

search-conditions-tooltip-fields = Fields:
search-conditions-collection = Collection
search-conditions-savedSearch = Saved Search
search-conditions-itemTypeID = Item Type
search-conditions-tag = Tag
search-conditions-numTags = # of Tags
search-conditions-numNotes = # of Notes
search-conditions-numAttachments = # of Attachments
search-conditions-numAnnotations = # of Annotations
search-conditions-note = Note
search-conditions-childNote = Child Note
search-conditions-creator = Creator
search-conditions-thesisType = Thesis Type
search-conditions-reportType = Report Type
search-conditions-videoRecordingFormat = Video Recording Format
search-conditions-audioFileType = Audio File Type
search-conditions-audioRecordingFormat = Audio Recording Format
search-conditions-letterType = Letter Type
search-conditions-interviewMedium = Interview Medium
search-conditions-manuscriptType = Manuscript Type
search-conditions-presentationType = Presentation Type
search-conditions-mapType = Map Type
search-conditions-artworkMedium = Artwork Medium
search-conditions-dateModified = Date Modified
search-conditions-fulltextContent = Attachment Content
search-conditions-programmingLanguage = Programming Language
search-conditions-fileTypeID = Attachment File Type
search-conditions-attachmentStorageType = Attachment Storage Type
search-conditions-lastRead = Attachment Last Read
search-conditions-annotationText = Annotation Text
search-conditions-annotationComment = Annotation Comment
search-conditions-annotationType = Annotation Type
search-conditions-annotationColor = Annotation Color
search-conditions-annotationAuthor = Annotation Author
search-conditions-anyField = Any Field
search-conditions-titleCreatorYear = Title, Creator, Year

# Submenu headings grouping the attachment- and annotation-level conditions
search-conditions-submenu-attachment = Attachment
search-conditions-submenu-annotation = Annotation

# Labels for conditions shown within the Attachment and Annotation submenus,
# where the submenu heading already supplies the "Attachment"/"Annotation"
# context. The full names above are still shown once a condition is selected.
search-conditions-short-fulltextContent = Content
search-conditions-short-fileTypeID = File Type
search-conditions-short-attachmentStorageType = Storage Type
search-conditions-short-lastRead = Last Read
search-conditions-short-annotationText = Text
search-conditions-short-annotationComment = Comment
search-conditions-short-annotationType = Type
search-conditions-short-annotationColor = Color
search-conditions-short-annotationAuthor = Author

find-pdf-files-added = { $count ->
    [one] { $count } file added
    *[other] { $count } files added
}

select-items-window =
    .title = Select Items
select-items-dialog =
    .buttonlabelaccept = Select
select-items-convertToStandalone =
    .label = Convert to Standalone
select-items-convertToStandaloneAttachment =
    .label = { $count ->
        [one] Convert to Standalone Attachment
        *[other] Convert to Standalone Attachments
}
select-items-convertToStandaloneNote =
    .label = { $count ->
        [one] Convert to Standalone Note
        *[other] Convert to Standalone Notes
}

file-type-webpage = Webpage
file-type-image = Image
file-type-pdf = PDF
file-type-audio = Audio
file-type-video = Video
file-type-presentation = Presentation
file-type-document = Document
file-type-ebook = Ebook

attachment-storage-type-storedFile = Stored File
attachment-storage-type-linkedFile = Linked File
attachment-storage-type-webLink = Web Link

post-upgrade-message = You’ve been upgraded to <span data-l10n-name="post-upgrade-appver">{ -app-name } { $version }</span>! Learn about <a data-l10n-name="new-features-link">what’s new</a>.
post-upgrade-remind-me-later =
    .label = { general-remind-me-later }
post-upgrade-done =
    .label = { general-done }

text-action-paste-and-search =
    .label = Paste and Search
    
mac-word-plugin-install-message = AhaFrog-Research needs access to Word data to install the Word plugin.
mac-word-plugin-install-folder-message = { -app-name } needs access to Word’s startup folder to install the Word plugin.
mac-word-plugin-install-action-button =
    .label = Install Word plugin
mac-word-plugin-install-remind-later-button =
    .label = { general-remind-me-later }
mac-word-plugin-install-dont-ask-again-button =
    .label = { general-dont-ask-again }
mac-word-plugin-install-folder-dialog-title = Install the plugin in the Word startup folder
mac-word-plugin-install-folder-dialog-button = Install
mac-word-plugin-install-wrong-folder-selected = The suggested folder must be selected. Please try again without choosing a different folder.

file-renaming-banner-message = { -app-name } now automatically keeps attachment filenames in sync as you make changes to items.
file-renaming-banner-documentation-link = { general-learn-more }
file-renaming-banner-settings-link = { general-settings }

connector-version-warning = The { -app-name } Connector must be updated to work with this version of { -app-name }.

userjs-pref-warning = Some { -app-name } settings have been overridden using an unsupported method. { -app-name } will revert them and restart.

migrate-extra-fields-progress-message = Migrating new fields from Extra field

fulltext-indexing-progress-title = Indexing
fulltext-indexing-progress-message = Full-text search results may be incomplete until indexing finishes.

search-normalization-progress-message = Indexing items for search
long-tag-fixer-window-title =
    .title = Split Tags
long-tag-fixer-button-dont-split =
    .label = Don’t Split

menu-normalize-attachment-titles =
    .label = Normalize Attachment Titles…
normalize-attachment-titles-title = Normalize Attachment Titles
normalize-attachment-titles-text = { -app-name } automatically renames files on disk using parent item metadata, but it uses separate, simpler titles such as “Full Text PDF”, “Preprint PDF”, or “PDF” for primary attachments to keep the items list cleaner and avoid duplicating information.
    
    In older versions of { -app-name }, as well as when using certain plugins, attachment titles could be changed unnecessarily to match the filenames.
    
    Would you like to update the selected attachments to use simpler titles? Only primary attachments with titles that match the filename will be changed.

banner-close-button =
    .aria-label = Dismiss notification

plugins-blocked-plugin =
    .message = This plugin has been disabled by { -app-name }.

data-dir-unsupported-storage = This can happen if the { -app-name } data directory is in a cloud storage folder (OneDrive, Dropbox, etc.) or on a network share.

login-manager-reset = { -app-name } was unable to read your saved login information, so it has been reset. Please log in again in the { preferences-pane-account } pane of the { -app-name } settings.

os-keystore-save-failed =
    { PLATFORM() ->
        [macos] { -app-name } couldn’t access the { -os-name } Keychain to securely save your credentials. Make sure your Keychain is accessible and try again.
        [windows] { -app-name } couldn’t securely save your credentials. Try again or restart { -app-name }.
       *[other] { -app-name } couldn’t access your { -os-name } keyring to securely save your credentials. Make sure a keyring service is running and try again.
    }

os-keystore-migrate-failed =
    { PLATFORM() ->
        [macos] { -app-name } couldn’t access the { -os-name } Keychain to encrypt your stored credentials. Your credentials remain stored unencrypted on disk. Make sure your Keychain is accessible and restart { -app-name }.
        [windows] { -app-name } couldn’t encrypt your stored credentials. Your credentials remain stored unencrypted on disk. Restart { -app-name } and try again.
       *[other] { -app-name } couldn’t access your { -os-name } keyring to encrypt your stored credentials. Your credentials remain stored unencrypted on disk. Make sure a keyring service is running and restart { -app-name }.
    }

search-button =
    .label = Search
save-search-new-button =
    .label = Save Search…
save-search-edit-button =
    .label = Save

save-search-name-title = Save Search
save-search-name-message = Enter a name for the saved search:

saved-search-close-confirmation-title = Editing Saved Search
saved-search-close-confirmation-body = Do you want to save changes you made to this saved search?

item-pane-batch-editing-prompt =
    .aria-label = Batch editing

item-pane-batch-editing-enable =
    .label = Edit Multiple Items…

item-pane-batch-editing-multiple-values-placeholder = Multiple

item-pane-batch-editing-clear-values = Clear all values

item-pane-batch-editing-header = { $count ->
    [one] Editing { $count } item
   *[other] Editing { $count } items
}

item-pane-batch-editing-done =
    .label = { general-done }

undo-action-edit-metadata = { $count ->
    [one] Edit Metadata
   *[other] Edit Metadata for { $count } Items
}
undo-action-edit-field = { $count ->
    [one] Edit of “{ $field }”
   *[other] Edit of “{ $field }” for { $count } Items
}
undo-action-normalize-attachment-titles = Normalize Attachment Title
undo-action-trash = { $count ->
    [one] Trash Item
   *[other] Trash { $count } Items
}
undo-action-restore-items = { $count ->
    [one] Restore Item
   *[other] Restore { $count } Items
}
undo-action-trash-collection = { $count ->
    [one] Trash Collection
   *[other] Trash { $count } Collections
}
undo-action-trash-search = { $count ->
    [one] Trash Saved Search
   *[other] Trash { $count } Saved Searches
}
undo-action-restore-collection = { $count ->
    [one] Restore Collection
   *[other] Restore { $count } Collections
}
undo-action-restore-objects = { $count ->
    [one] Restore Object
   *[other] Restore { $count } Objects
}
undo-action-add-to-collection = { $count ->
    [one] Add to Collection
   *[other] Add { $count } Items to Collection
}
undo-action-remove-from-collection = { $count ->
    [one] Remove from Collection
   *[other] Remove { $count } Items from Collection
}
undo-action-move-to-collection = { $count ->
    [one] Move to Collection
   *[other] Move { $count } Items to Collection
}
undo-action-rename-collection = Rename Collection
undo-action-move-collection = Move Collection
undo-action-add-tag = { $count ->
    [one] Add Tag
   *[other] Add Tag to { $count } Items
}
undo-action-change-tag = Change Tag
undo-action-split-tag = Split Tag
undo-action-remove-tag = { $count ->
    [one] Remove Tag
   *[other] Remove Tag from { $count } Items
}
undo-action-remove-tags-from-item = { $count ->
    [one] Remove Tag
   *[other] Remove { $count } Tags
}
undo-action-remove-all-tags = Remove All Tags
undo-action-edit-note = Edit Note
undo-action-add-creator = Add Creator
undo-action-remove-creator = Remove Creator
undo-action-edit-creator = Edit Creator
undo-action-reorder-creator = Reorder Creator
undo-action-change-type = Change Item Type
undo-action-change-parent-item = { $count ->
    [one] Change Parent Item
   *[other] Change Parent for { $count } Items
}
undo-action-convert-to-standalone = { $count ->
    [one] Convert to Standalone
   *[other] Convert { $count } Items to Standalone
}
undo-action-add-related = Add Related
undo-action-remove-related = Remove Related
undo-action-merge-items = { $count ->
    [one] Merge Item
   *[other] Merge { $count } Items
}
menu-edit-undo-action = Undo { $action }
menu-edit-redo-action = Redo { $action }

collections-menu-open-ai-notebook =
    .label = Open AI Notebook
collections-menu-open-coding =
    .label = Open in Coding…
collections-menu-reset-coding-binding =
    .label = Reset Coding Folder Binding
coding-bridge-choose-folder = Choose Coding workspace folder
coding-bridge-launch-failed = Could not launch Ahafrog Coding. Set the coding binary path in preferences.
ai-notebook-sources = Sources
ai-notebook-figures = Figures
ai-translate = Translate
ai-translate-document = Translate document
ai-translate-in-place = Translate in place
ai-translate-in-place-off = Show original
ai-translation-save-note = Save to note
ai-translation-saved-note = Saved to note
ai-translation-bilingual = Show original
ai-translation-starting = Preparing translation…
ai-translation-no-text = This document has no text layer — it may be a scan. Run OCR first.
ai-translation-progress = Translating… { $done } of { $total }
ai-translation-segment-failed = This block could not be translated.
ai-translating = Translating…
ai-translation-truncated = Only the first part of the selection was translated.
ai-reflow-converting = Analyzing document structure…
ai-reflow-toolbar = Translation and export
ai-reflow-outline = Outline
ai-reflow-mode-source = Original
ai-reflow-mode-translation = Translation
ai-reflow-mode-bilingual = Side by side
ai-reflow-translate = Translate
ai-reflow-translate-block = Translate
ai-reflow-copy-markdown = Copy Markdown
ai-reflow-copied = Markdown copied
ai-reflow-rebuild = Reconvert
ai-reflow-page-title =
    .title = Back to page { $page } in the PDF
ai-reflow-figure =
    .alt = Figure { $number }
ai-reflow-figure-on-page = Figure on page { $page }
ai-main-figures-progress = Extracting main figures… { $done }/{ $total }
ai-notebook-figures-none = No main figures found in these papers.
ai-notebook-figures-failed = Could not extract main figures.
ai-notebook-synthesise = Synthesise
ai-notebook-synthesising = Reading every paper in this collection…
ai-notebook-input =
    .placeholder = Ask a question about these sources…
# Plain text (not .label) — these bind to html:button textContent.
ai-notebook-send = Send
ai-notebook-cancel = Stop
ai-notebook-not-configured = No AI endpoint is configured. Set one up in Settings → AI.
ai-notebook-context-truncated = Your question was answered from part of this collection -- it is larger than the token budget. Raise the budget in Settings → AI to include more.
ai-main-figures-extracting = Extracting main figures…

menu-tools-ai-notebook =
    .label = AI Notebook…
menu-tools-ai-notebook-title = AI Notebook
menu-tools-ai-notebook-no-collection = Select a collection first. A notebook is grounded in the items of one collection and its subcollections.

pane-ai-chat = Ask This Paper
section-ai-chat =
    .label = { pane-ai-chat }
pane-ai-studio = Studio
section-ai-studio =
    .label = { pane-ai-studio }
sidenav-ai-studio =
    .tooltiptext = { pane-ai-studio }
pane-ai-artifacts = Artifacts
section-ai-artifacts =
    .label = { pane-ai-artifacts }
sidenav-ai-artifacts =
    .tooltiptext = { pane-ai-artifacts }
ai-artifacts-empty = No registered artifacts yet. AI notes, Studio pages, and Canvas will appear here.
ai-artifacts-add-to-chat = Add to Chat
ai-artifacts-open-in-coding = Open in Coding
ai-artifacts-sync-from-coding = Sync from Coding
ai-artifacts-no-coding-binding = Bind a Coding workspace to a collection of this item first.
ai-artifacts-send-edgeless = Send to Canvas
ai-artifacts-send-page = Send to Canvas (Page)
ai-artifacts-conflict-keep-zotero = Keep { -app-name }
ai-artifacts-conflict-keep-coding = Keep Coding
ai-artifacts-conflict-keep-both = Keep both
pane-ai-coding = Coding
section-ai-coding =
    .label = { pane-ai-coding }
sidenav-ai-coding =
    .tooltiptext = { pane-ai-coding }
ai-coding-project-label = Project
ai-coding-binding-label = Workspace
# Plain text (not .label) — these bind to html:button textContent.
ai-coding-open-external = Open externally…
ai-coding-rebind = Change folder…
ai-coding-reset = Reset binding
ai-coding-no-collection = Select a collection
ai-coding-unbound = Not bound
ai-coding-pick-placeholder = Choose a collection…
ai-coding-opened = Opened Coding tab
# Plain text (not .label) — these bind to html:button textContent.
coding-context-collapse = Hide context
coding-context-expand = Show context
coding-context-strip-open = Context
coding-agent-open-in = Open in { $name }
coding-context-ai-managed = AI: { $model } · { -app-name }
coding-context-ai-unconfigured = AI not configured — set it up in { -app-name } settings
coding-context-project = Project
coding-context-literature = Literature
coding-context-runs = Runs
coding-context-actions = Actions
coding-context-server-running = Server running on port { $port }
coding-context-server-error = Server failed to start
coding-context-retry = Retry server
coding-context-rebind = Rebind folder…
coding-context-export-run = Export run to { -app-name }
coding-context-open-external = Open in external Coding
coding-context-reset-binding = Reset folder binding
coding-context-no-runs = No agent runs yet
coding-context-export-disabled = Select a completed run to export
ai-studio-generate =
    .label = Generate in Studio…
# Plain text — html:button in the artifact list.
ai-studio-open = Open
ai-studio-not-configured = No AI endpoint is configured. Set one up in Settings → AI.
ai-studio-generating = Starting Studio…
ai-studio-ready = Opened in Studio
ai-studio-stage-skill = Loading skill…
ai-studio-stage-context = Reading item…
ai-studio-stage-generate = Generating…
ai-studio-stage-generate-stream = Generating… ({ $chars } characters)
ai-studio-stage-save = Saving…
ai-studio-stage-open = Opening…
menu-tools-ai-studio =
    .label = Open Studio…
menu-tools-ai-studio-title = Studio
menu-tools-ai-studio-no-item = Select a regular library item first. Studio opens as a tab for that item.
studio-workspace-tab-title = studio · { $title }
studio-workspace-title = studio
studio-workspace-ds-none = none — freeform
studio-workspace-ds-hint = pick a design system only if you want its tokens injected.
studio-workspace-advanced = more options
studio-workspace-privacy = saved as an attachment on this item — just for you.
studio-workspace-cannot-edit = this item’s library isn’t editable, so Studio can’t save here.
studio-workspace-generate = create
studio-workspace-back = back to Studio
studio-workspace-artifacts = designs
studio-workspace-artifacts-empty = No designs yet — pick a type and skill, then create.
studio-workspace-open-artifact = open
studio-workspace-output-label = output type
studio-workspace-stage-hint = saved as attachments on this item

# The studio canvas: the stage is the surface, and what it holds is the work.
# "studio" stays lowercase -- it is the name of the surface, not a sentence.
studio-workspace-canvas-title = studio
studio-workspace-new-sketch = New sketch
studio-workspace-new-browser = New Browser
studio-workspace-create-document = Create document
studio-workspace-upload = Upload
studio-workspace-canvas-empty = Creations will appear here
studio-workspace-drop-title = DROP FILES HERE
studio-workspace-drop-body = Images, docs, references, or folders — the agent will use them as context.

# The composer: the rail is a place to say what you want, not a form to fill.
studio-workspace-brief =
    .placeholder = Make a ~12-slide lab-meeting presentation from this project's papers…
studio-workspace-send = Send
studio-workspace-more = +
studio-workspace-cancelled = Cancelled
studio-mode-tab-prototype = prototype
studio-mode-tab-deck = slide deck
studio-mode-tab-design = design
studio-mode-tab-image = image
studio-mode-tab-other = other

pane-canvas = Canvas
section-canvas =
    .label = { pane-canvas }
sidenav-canvas =
    .tooltiptext = { pane-canvas }

ai-chat-input =
    .placeholder = Ask about this document…
# Plain text (not .label) — these bind to html:button textContent.
ai-chat-send = Send
ai-chat-cancel = Stop
ai-chat-generating = Generating…
# How many things an answer looked up before writing itself.
ai-lookups-summary =
    { $count ->
        [one] Looked up 1 thing
       *[other] Looked up { $count } things
    }

ai-tool-proposal-title = Run the paper's tool: { $tool }
ai-tool-proposal-run = Run
ai-tool-proposal-decline = Not now
ai-tool-proposal-running = Running…
ai-tool-proposal-done = Ran · run { $run }
ai-tool-proposal-failed = The tool failed: { $error }
ai-tool-proposal-declined = Not run

# Provenance: where an answer, note or item came from (elements/utils/aiProvenance.mjs)
ai-provenance-show = Sources
section-ai-provenance =
    .label = Provenance
ai-provenance-origin = Where it came from
ai-provenance-uses = What it was used for
ai-provenance-loading = Reading provenance…
ai-provenance-failed = Couldn’t read provenance
ai-provenance-none = No provenance recorded (it may predate the ledger)
ai-provenance-count-human = Human { $count }
ai-provenance-count-ai = AI { $count }
ai-provenance-count-source = Data { $count }
ai-provenance-actor-human =
    { $name ->
        [local] You
       *[other] { $name }
    }
ai-provenance-actor-ai = AI · { $name }
ai-provenance-actor-source = { $name }
ai-provenance-action-import = imported
ai-provenance-action-ask = asked
ai-provenance-action-answer = answered
ai-provenance-action-lookup = looked up
ai-provenance-action-edit = edited
ai-provenance-action-decide = decided
ai-provenance-action-cites = cites
ai-provenance-action-review = reviewed
ai-provenance-action-screen = screened
ai-provenance-action-run = ran
ai-provenance-action-create = created
ai-provenance-action-export = exported
ai-provenance-ref-gone = { $name } (deleted)
ai-provenance-ref-step = Step { $n }
ai-provenance-refs-more = { $count } more

# Decision queue: a person judging AI proposals (elements/utils/aiDecisions.mjs)
ai-decisions-handled = { $count } the AI is confident about (folded)
ai-decisions-accept-all = Accept all ({ $count })
ai-decision-accept = Accept (A)
ai-decision-reject = Reject (R)
ai-decision-modify = Modify (E)
ai-decision-reason =
    .placeholder = Your reason, then Enter
ai-decision-done-accept = Accepted
ai-decision-done-reject = Rejected
ai-decision-done-modify = Modified
ai-chat-not-configured = No AI endpoint is configured. Set one up in Settings → AI.
ai-chat-context-chip = Context: { $title }
ai-chat-context-chip-dismiss =
    .aria-label = Dismiss context

ai-notebook-mode-chat = Read
ai-notebook-mode-ask = Search
ai-notebook-ask-planning = Working out what to search for…
ai-notebook-ask-searching = Searching { $searches ->
        [one] one angle
       *[other] { $searches } angles
    }…
ai-notebook-ask-answering = Putting the answer together…
ai-notebook-ask-figures = Preparing main figures…

## AI Ask pane

view-ai-pane =
    .label = AI Ask Pane
ai-ask-pane-empty = Start a conversation to ask about your library.
ai-ask-pane-new = New conversation
ai-ask-pane-send = Ask
ai-ask-pane-pick = Pick a conversation…
ai-ask-web-mode = Search the literature
ai-ask-save-to-library = Save to library
ai-ask-saved-to-library = Saved
ai-ask-save-answer = Save answer
ai-ask-answer-saved = Saved
ai-ask-about-selection = Ask about selection
ai-ask-scope-library = Whole library
ai-ask-scope-untitled = Untitled conversation
ai-ask-scope-n-items =
    { $items ->
        [one] one item
       *[other] { $items } items
    }
ai-ask-scope-notice = Metadata and abstracts only

## Figure walkthroughs

ai-figure-walkthrough = Walk me through this figure
ai-figure-generating = Reading the figure…
ai-figure-failed = Couldn't read this figure. Try again.
ai-figure-close = Close
ai-figures-section = Figures
ai-figures-none = No figures found in this item yet.
ai-figures-not-yet = Figures have not been extracted from this item yet.
ai-figures-extract = Extract figures
section-ai-figures =
    .label = Figures

# Slides -- presenting the frames drawn on an item's canvas
slides-title = Slides
slides-present = Present slides
slides-no-frames = This canvas has no frames yet. Draw one with the Frame tool in the canvas toolbar and it becomes a slide.
slides-not-ready = The canvas is still loading. Try again in a moment.

# Notebook -> canvas: a figure taken out of a paper to compare with the others
# Value form carries the visible label; .title is the hover explanation
ai-notebook-figure-to-canvas = Send to canvas
    .title = Put this figure on the notebook’s canvas, beside figures from other papers
ai-notebook-canvas-unavailable = Could not create a canvas for this notebook.
ai-notebook-runs = Agent runs
ai-notebook-open-coding = Open Coding on this collection
# Value form, not .label -- an html:button renders an empty label from the
# attribute form. The same trap the ai-notebook buttons hit.
slides-present-count = Present slides ({ $count })
    .title = Present the { $count } frames on this canvas
slides-present-empty = No frames yet
    .title = Draw one with the Frame tool in the canvas toolbar and it becomes a slide
studio-starting = Starting Studio…
studio-unavailable = Studio is not installed.
studio-extracting-figures = Extracting main figures… { $done }/{ $total }
menu-tools-design-studio =
    .label = Studio
ai-notebook-designs = Studio
ai-notebook-open-studio = Open Studio
ai-notebook-keep-design = Save to library
    .title = Save this design as an attachment in the notebook’s collection
ai-notebook-keep-design-failed = Could not save this design.
menu-tools-design-studio-item =
    .label = Design the selected item
menu-tools-design-studio-no-item = Select a regular item first. Studio starts from its title and abstract.
menu-tools-studio-deck =
    .label = Build academic slides (with main figures)
studio-deck-no-scope = Select a paper, or a collection. The slides are built from their text and their main figures.

## Home screen -- projects and what you can do in one

home-kicker = AHAFROG
home-title = Your research, in one place
home-lede = A project is a folder: papers, notes, canvases, designs, code and data all live in it, somewhere on disk you choose.
home-projects = Projects
home-new-project = New project
home-new-project-prompt = Name this project. A folder with the same name is created in your workspace.
home-new-project-default = New project
home-no-projects = No projects yet. Create one, or turn a collection you already have into a project.
home-setup-kicker = Start here
home-setup-title = Choose a folder for your research
home-setup-body = Every project is created inside this folder. If you skip this, projects go in Documents/AhaFrog Projects.
home-setup-choose = Choose folder…
home-capabilities = What you can do
home-cap-library = Papers
home-cap-library-body = Collect, search, cite. Papers are real files in the project’s papers/ folder.
home-cap-notes = Writing and notes
home-cap-notes-body = A block editor that inserts citations and jumps back to the library.
home-cap-brainstorm = Brainstorming
home-cap-brainstorm-body = An endless canvas: put figures, snippets and ideas side by side.
home-cap-design = Academic design and talks
home-cap-design-body = Studio: figures, posters and slides.
home-cap-reports = Reports
home-cap-reports-body = Read a whole collection and write it up, with citations.
home-cap-data = Data analysis and visualization
home-cap-data-body = Run agents on the project’s code and data.
home-capabilities-in = In “{ $project }”
home-need-project = Pick a project on the left first — these all act on a project.
home-canvas-failed = Could not create a canvas for this project.
home-studio-unavailable = Studio is not installed.
home-no-report-templates = No report template works on a whole collection yet. Add one in Settings → AI.
home-report-running = Reading the { $count } papers in this project and writing the report. This can take a minute or two…
home-adopt-papers = Move papers into the project folder
home-adopt-confirm = This moves the attachments in “{ $project }” out of the { -app-name } storage folder and into the project’s papers/ folder. Annotations and citations are kept. Moving files cannot be undone. Continue?
home-adopt-progress = Moving { $done } of { $total }…
home-adopt-done = Moved { $moved }, skipped { $skipped }, failed { $failed }.
home-reveal-folder = Show in Finder
home-new-subproject = New subproject
home-new-subproject-default = New subproject
home-new-subproject-prompt = Name the subproject. It becomes a subcollection of “{ $project }”, with its own folder inside the project.
home-pick-project = Pick a project on the left
home-new-canvas-default = Untitled canvas
home-paper-count = { $count ->
    [one] { $count } paper
   *[other] { $count } papers
}
home-shelf-canvas = Canvases · { $count }
home-shelf-canvas-new = New canvas
home-shelf-canvas-empty = No canvases yet. Each one is a file in the project’s canvas/ folder.
home-shelf-studio = Designs · { $count }
home-shelf-studio-new = Open Studio
home-shelf-studio-empty = Nothing designed yet. Studio reads this project’s papers and notes.
home-shelf-notes = Notes · { $count }
home-shelf-notes-new = New note
home-shelf-notes-empty = No notes in notes/ yet.
home-shelf-code = Code · { $count }
home-shelf-code-new = Open in Coding
home-shelf-code-empty = Coding opens in this project’s code/ folder.
home-shelf-data = Data · { $count }
home-shelf-data-empty = Put datasets in data/; Studio and Coding can read them.
home-shelf-subprojects = Subprojects · { $count }
home-shelf-subprojects-new = New subproject
home-shelf-subprojects-empty = No subprojects. A subcollection of this project becomes one.

# The note editor's "Ask your library" slash command
note-ask-title = Ask your library
note-ask-prompt = What do you want to know? The answer will be written into this note, with citations to the papers it came from.
note-ask-working = Reading your library…
note-ask-no-scope = Open a project, or select a collection, so there is something to read.

# Folder-level surfaces. A canvas, a design workspace and a coding workspace all
# work on a body of literature, not on one paper -- the per-item entries stay,
# but this is where each of them belongs first. The .label form, not a bare
# value: these are XUL menuitems, and a bare value renders as an empty row.
collections-menu-open-canvas =
    .label = Open Canvas
collections-menu-open-studio =
    .label = Open in Studio…

# The folder-level surfaces on the items toolbar. Icon-only, like the rest of
# this toolbar: three text labels did not fit and truncated to single letters.
toolbar-collection-canvas =
    .tooltiptext = Canvas for this folder
toolbar-collection-studio =
    .tooltiptext = Design this folder in Studio
toolbar-collection-coding =
    .tooltiptext = Open this folder in Coding
home-shelf-office = Documents · { $count }
home-shelf-office-empty = Word documents, spreadsheets and slides live in the project’s office/ folder. Import keeps your original file untouched.
home-shelf-office-doc = New document
home-shelf-office-sheet = New spreadsheet
home-shelf-office-slides = New slides
home-shelf-office-import = Import Word / Excel / PowerPoint…
office-kind-doc = Document
office-kind-sheet = Spreadsheet
office-kind-slides = Slides
office-new-doc-default = Untitled document
office-new-sheet-default = Untitled spreadsheet
office-new-slides-default = Untitled slides
office-import-title = Import an Office file
office-import-unsupported = Only .docx, .xlsx and .pptx files can be imported.
office-import-protected = “{ $name }” is password-protected or in the old .doc / .xls / .ppt format. Remove the password, or save it as .docx / .xlsx / .pptx in Office, then import it again.
office-import-invalid = “{ $name }” isn’t a readable .{ $format } file. It may be damaged, or have the wrong extension.
office-export = Export as .{ $format }
office-open-external = { $format ->
    [docx] Open in Word
    [xlsx] Open in Excel
   *[other] Open in PowerPoint
}
office-changed-elsewhere = Changed in another app -- click to reload (edits here since then are dropped)
home-shelf-draw = Drawings · { $count }
home-shelf-draw-new = New drawing
home-shelf-draw-empty = Figures, posters and diagrams as .svg in the project’s draw/ folder, with templates and icon packs.
draw-new-default = Untitled drawing
draw-export = Export .{ $format }
home-note-untitled = Untitled note
home-other-collections = OTHER COLLECTIONS
home-make-project = Make project
home-view-work = Workbench
home-view-plan = Planner
planner-milestones = Milestones
planner-add-milestone = Add milestone
planner-milestone-title = Milestone name
planner-milestone-date = Date (YYYY-MM-DD)
planner-no-milestones = No milestones yet — add submission dates, meetings, deadlines.
planner-col-todo = To do
planner-col-doing = In progress
planner-col-done = Done
planner-add-task =
    .placeholder = + Add a task, press Enter
planner-designs = Designs · { $count }
planner-open-studio = Continue in Studio
planner-no-designs = Posters, figures and slides made in Studio for this project appear here.
project-panel-is-project = Project · everything below acts on the whole collection
project-panel-not-yet = Acting on the whole collection; the first action gives it a project folder
project-panel-ask = Ask the whole project
project-panel-plan = Planner
project-panel-note = New note
project-panel-canvas = New canvas
project-panel-draw = New drawing
project-panel-doc = New document
project-panel-studio = New design
project-panel-coding = Code
menu-tools-home =
    .label = Projects Home
toolbar-home =
    .tooltiptext = Projects Home (⇧⌘H)
home-tab-title = Projects
af-dialog-ok = OK
af-dialog-cancel = Cancel
af-frog-task-done = One more done.
af-frog-all-done = Everything on the board is done. Take a breath!
af-frog-milestone-done = Milestone reached: { $title }
af-frog-project-made = “{ $name }” is ready. Let’s begin!
af-frog-subproject-made = Subproject “{ $name }” is ready.
coding-loading = Starting the coding workbench…
canvas-loading = Opening the canvas…
af-frog-oops = That didn’t work. The details are above.
af-frog-office-open-failed = This file couldn’t be opened here. The file itself is unchanged.
af-frog-office-save-failed = Couldn’t save just now. Your edits are still here; try again in a moment.
tab-rename-title = Rename
tab-rename-failed = Couldn’t rename
tab-rename-exists = A file named “{ $name }” is already here.

## AI conversations: several per paper / project, and suggested questions

ai-thread-new = + New chat
ai-thread-untitled = New conversation
ai-thread-delete =
    .title = Delete conversation
    .aria-label = Delete conversation
ai-thread-delete-title = Delete this conversation?
ai-thread-delete-message = “{ $title }” goes to the Trash, where it can still be restored.
ai-thread-delete-accept = Delete
ai-thread-empty-title = Ask anything
ai-thread-empty-hint-paper = Questions about this paper are answered from its full text, with citations back to the page.
ai-thread-empty-hint-project = Questions are answered from every source in this project, with citations.
ai-suggest-starters-label = You could ask
ai-suggest-followups-label = Ask next
ai-suggest-loading-starters = Thinking of questions for this…
ai-suggest-loading-followups = Thinking of what to ask next…
ai-suggest-generic-contribution = What is the main contribution, in one paragraph?
ai-suggest-generic-method = What method and data does it use?
ai-suggest-generic-limits = What are the main limitations?
ai-suggest-generic-related = How does it differ from related work?

## Documents: AI writing help and tracked review (office-ai-, review-)
office-ai-menu = AI
office-ai-rewrite = Rewrite selection (3 versions)…
office-ai-paraphrase = Paraphrase selected paragraphs
office-ai-grammar = Check grammar and style
office-ai-insert-citation = Insert citation…
office-ai-suggest-citations = Suggest papers for the selected claim
office-ai-bibliography = Insert / update bibliography
office-ai-rewrite-title = How should it change?
office-ai-rewrite-placeholder = e.g. more formal, shorter, clearer argument…
office-ai-rewrite-go = Get 3 versions
office-ai-thinking = The frog is thinking…
office-ai-progress = Working… { $done } / { $total }
office-ai-choose = Pick one. The document is not changed until you accept it.
office-ai-use-version = Use this
office-ai-cancel = Cancel
office-ai-version-label = Version { $n }
office-ai-no-selection = Select some text first
office-ai-not-configured = No AI model is set up yet. Add one in Settings → AI.
office-ai-failed = The AI did not return anything usable
office-ai-nothing-found = Nothing to change
review-panel-title = Review
review-toggle = Review { $count }
review-track = Track my changes
review-accept = Accept
review-reject = Reject
review-accept-all = Accept all
review-reject-all = Reject all
review-empty = No pending changes
review-paragraph = Paragraph { $n }
review-paragraph-unknown = Elsewhere
review-author-ai = AI
review-author-me = Me
review-kind-edit = My edit
review-author-compare = Other version
review-kind-compare = Compared
office-docs-compare-title = Compare with a Word document
office-docs-compare-same = The two documents have the same text
office-docs-dictionary-busy = Looking up “{ $word }”…
review-kind-rewrite = Rewrite
review-kind-paraphrase = Paraphrase
review-kind-grammar = Grammar
review-kind-citation = Citation
review-kind-cite-suggest = Suggested citation
review-history = Resolved ({ $count })
review-status-accepted = Accepted
review-status-rejected = Rejected
review-conflict = The text has changed since; this cannot be applied as is
review-close = Close
office-cite-title = Insert citation
office-cite-search = Search this project's papers…
office-cite-insert = Insert
office-cite-none = No matching papers in this project
office-cite-suggest-title = Suggested papers
office-cite-add = Add as pending citation
office-cite-done = Done
office-cite-open = View in source
office-cite-source-missing = This citation’s paper is no longer in the library.
office-cite-sentence-missing = The passage this citation stands for could not be found in the paper.
office-cite-no-suggestions = No paper in this project clearly supports this
office-cite-bibliography-heading = References

## Reader: AI paraphrase of a selected passage (features/understand/readerParaphrase.js)
reader-af-paraphrase = Paraphrase
reader-af-paraphrase-title = AI paraphrase
reader-af-paraphrase-original = Original
reader-af-paraphrase-rewrite = Paraphrase
reader-af-paraphrase-working = Rewriting…
reader-af-paraphrase-truncated = Only the first part of a long selection was rewritten.
reader-af-paraphrase-review = Check the paraphrase against the original. Nothing is inserted anywhere until you choose.
reader-af-paraphrase-copy = Copy with citation
reader-af-paraphrase-copied = Copied with its citation. Paste it into Word or any document.
reader-af-paraphrase-insert = Insert into document
reader-af-paraphrase-pick-doc = Paste into which document of “{ $project }”?
reader-af-paraphrase-new-doc = New document
reader-af-paraphrase-doc-title = Paraphrases
reader-af-paraphrase-no-project = This paper is not in a project, so there is no document to open. The paraphrase is copied: paste it wherever you are writing.
reader-af-paraphrase-paste-hint = Copied. Press { $shortcut } in the document to paste the paraphrase and its citation.
reader-af-paraphrase-note = Add to note
reader-af-paraphrase-noted = Added to this paper’s paraphrase note.
reader-af-paraphrase-note-title = Paraphrases
reader-af-paraphrase-retry = Rewrite again
reader-af-paraphrase-close = Close
reader-af-paraphrase-error = Couldn’t paraphrase: { $message }
reader-af-practice = Practice
reader-af-find-papers = Find papers
reader-af-open-paper = Open paper
reader-af-practice-paper = Practice This Paper
reader-af-practice-paragraph = Practice This Paragraph
reader-af-practice-title = Practice
reader-af-practice-close = Close
reader-af-practice-drag-hint = Drag to move · double-click to reset
reader-af-practice-scope-passage = Selected passage
reader-af-practice-scope-passage-page = Passage, p. { $page }
reader-af-practice-scope-paper = Whole paper
reader-af-practice-working = Writing exercises for this passage…
reader-af-practice-working-paper = Reading the paper and writing exercises…
reader-af-practice-truncated = Only the first part of a long selection is used.
reader-af-practice-error = Couldn’t make exercises: { $message }
reader-af-practice-error-empty = The reply had no usable exercises. Try again.
reader-af-practice-error-no-text = No text could be read from this document.
reader-af-practice-retry = Try Again
reader-af-practice-kind-mcq = Choose the answer
reader-af-practice-kind-truefalse = True or false?
reader-af-practice-kind-cloze = Fill in the blanks
reader-af-practice-kind-order = Put in order
reader-af-practice-kind-flashcard = Flashcard
reader-af-practice-again = Try this one again
reader-af-practice-true = True
reader-af-practice-false = False
reader-af-practice-blank = Blank { $number }
reader-af-practice-order-hint = Tap the items below in the right order
reader-af-practice-flip = Show the answer
reader-af-practice-flip-hint = Click the card or press Space to turn it over
reader-af-practice-knew = I Knew It
reader-af-practice-learning = Still Learning
reader-af-practice-check = Check
reader-af-practice-continue = Continue
reader-af-practice-right = Correct!
reader-af-practice-wrong = Not quite
reader-af-practice-solution = Answer: { $answer }
reader-af-practice-answer = Answer
reader-af-practice-done = Round complete
reader-af-practice-stat-accuracy = First-try accuracy
reader-af-practice-stat-count = Exercises
reader-af-practice-save = Save to Notes
reader-af-practice-saved = Saved to the paper’s notes
reader-af-practice-paper-button = Practice Whole Paper
reader-af-practice-more = New Round
reader-af-practice-note-title = Practice
reader-af-practice-flashcards = Flashcards

## Paper-search agent (features/library/ui/paperSearchDialog.js)
paper-search-action = Find papers
project-panel-find-papers = Find papers
paper-search-title = Find papers
paper-search-for = For “{ $project }”
paper-search-close =
    .title = Close
paper-search-need-label = What are you looking for?
paper-search-need-placeholder =
    .placeholder = In your own words, e.g. how sleep affects creativity, ideally experiments from the last five years
paper-search-auto = Tick the { $count } most relevant for me (you still confirm)
paper-search-next = Suggest searches
paper-search-queries-label = Searches to run (edit freely)
paper-search-add-query = + Add a search
paper-search-remove-query =
    .title = Remove this search
paper-search-back = Back
paper-search-run = Search
paper-search-thinking = Working out what to search for…
paper-search-no-model = No AI model is set up, so your description is searched as written and results are not ranked.
paper-search-searching = Searching OpenAlex, Semantic Scholar and Crossref…
paper-search-ranking = Picking out the most relevant…
paper-search-results = { $count ->
    [one] One paper found
   *[other] { $count } papers found
}
paper-search-none = Nothing came up. Try describing it another way, or edit the searches.
paper-search-sources-failed = Some sources didn’t answer this time: { $sources }
paper-search-unranked = Not ranked by relevance (no AI model); shown in search order.
paper-search-in-library = In library
paper-search-open-access = Open access
paper-search-citations = Cited { $count }
paper-search-abstract = Abstract
paper-search-no-abstract = No abstract
paper-search-target = Import into
paper-search-new-sub = New subproject…
paper-search-new-sub-title = New subproject
paper-search-new-sub-prompt = A subproject inside “{ $parent }”. Name:
paper-search-pdf = Fetch open-access PDFs
paper-search-import = { $count ->
    [0] Import
    [one] Import 1 paper
   *[other] Import { $count } papers
}
paper-search-importing = Importing { $done } of { $total }…
paper-search-imported = { $count ->
    [one] 1 paper is now in “{ $target }”
   *[other] { $count } papers are now in “{ $target }”
}
paper-search-import-failed = { $count ->
    [one] The paper couldn’t be imported.
   *[other] { $count } papers couldn’t be imported.
}
paper-search-sources-rate-limited = Asked too often, so these sources paused us: { $sources }. Wait a minute and search again.
paper-search-import-partial = { $count } imported; { $failed } still ticked couldn’t be. Import again to retry them.
paper-search-retracted-hidden = { $count ->
    [one] 1 retracted paper hidden.
   *[other] { $count } retracted papers hidden.
}
paper-search-sources-bad-key = The API key was refused by: { $sources }. Check it in Settings › AI › Find papers.
paper-search-preprint = Preprint
    .title = Not peer reviewed
paper-search-title-match = { $kind ->
    [near] Title nearly matches
   *[exact] Title match
}
    .title = Its title is the one you typed, so it comes first, whatever the filters say
paper-search-title-none = No paper titled “{ $title }” was found. The results below are a keyword search.
paper-search-filters-button = Filters
paper-search-filters-none = No filters
paper-search-filters-scope = Changes here apply to this search only. Defaults are in Settings › AI › Find papers.
paper-search-filters-reset = Use my defaults
paper-search-filters-done = Done
paper-search-filters-apply = Search again with these filters
paper-search-filter-general = General
paper-search-filter-years = Publication year
paper-search-filter-years-any = Any time
paper-search-filter-years-last2 = Last 2 years
paper-search-filter-years-last5 = Last 5 years
paper-search-filter-years-last10 = Last 10 years
paper-search-filter-years-custom = Custom range
paper-search-filter-year-from =
    .placeholder = From
paper-search-filter-year-to =
    .placeholder = To
paper-search-filter-year-dash = –
paper-search-filter-sort = Sort by
paper-search-filter-sort-relevance = Relevance
paper-search-filter-sort-date = Date, newest first
paper-search-filter-type = Type
paper-search-filter-type-any = Any type
paper-search-filter-type-review = Review articles
paper-search-filter-rank = Journal rank (estimated)
paper-search-filter-rank-any = Any
paper-search-filter-rank-1 = Q1
paper-search-filter-rank-2 = Q1–Q2
paper-search-filter-rank-3 = Q1–Q3
paper-search-filter-rank-note = An estimate from the journal’s two-year mean citations in OpenAlex, on one scale for every field — not a JCR or SJR quartile. Papers whose journal OpenAlex doesn’t know are kept and marked.
paper-search-filter-min-citations = Minimum citations
paper-search-filter-exclude-preprints = Exclude preprints
paper-search-filter-open-access = Open access only
paper-search-filter-citations = Include citations (records with no abstract, DOI or PDF)
paper-search-filter-patents = Include patents
paper-search-filter-methods = Methodology
paper-search-filter-methods-note = Judged by the AI model from each abstract when it ranks the results, and shown on each paper. Never a hard filter: abstracts often don’t say.
paper-search-filter-design = Study design
paper-search-design-randomized-controlled-trial = Randomized controlled trial
paper-search-design-clinical-trial = Clinical trial
paper-search-design-meta-analysis = Meta-analysis
paper-search-design-systematic-review = Systematic review
paper-search-design-observational-study = Observational study
paper-search-design-case-report = Case report
paper-search-design-study-protocol = Study protocol
paper-search-filter-sample = Minimum sample size
paper-search-filter-duration = Study duration
paper-search-filter-duration-placeholder =
    .placeholder = e.g. at least 6 months
paper-search-filter-sources = Sources
paper-search-filter-journals = Journals
paper-search-filter-journals-placeholder =
    .placeholder = Separate with semicolons
paper-search-filter-publishers = Publishers
paper-search-filter-fields = Fields of study
paper-search-filter-fields-placeholder =
    .placeholder = In English, e.g. Psychology, Neuroscience
paper-search-filter-countries = Countries
paper-search-filter-countries-placeholder =
    .placeholder = Two-letter codes, e.g. CN, US
paper-search-chip-since = Since { $year }
paper-search-chip-until = Until { $year }
paper-search-chip-range = { $from }–{ $to }
paper-search-chip-sort = Newest first
paper-search-chip-type = Reviews only
paper-search-chip-rank = { $rank ->
    [1] Q1
   *[other] Q1–Q{ $rank }
} (estimated)
paper-search-chip-citations = Cited ≥ { $count }
paper-search-chip-excludePreprints = No preprints
paper-search-chip-openAccessOnly = Open access
paper-search-chip-includePatents = Patents
paper-search-chip-includeCitations = No bare citations
paper-search-chip-methods = Methodology (AI judges)
paper-search-chip-list = { $names }
paper-search-chip-remove =
    .title = Remove (this search only)
paper-search-filtered-out = { $count ->
    [one] 1 result didn’t meet the filters and was left out.
   *[other] { $count } results didn’t meet the filters and were left out.
}
paper-search-unchecked = { $count ->
    [one] 1 result comes from a source that can’t check every filter; what wasn’t checked is marked on it.
   *[other] { $count } results come from sources that can’t check every filter; what wasn’t checked is marked on each.
}
paper-search-rank-estimated = Journal rank is an estimate (OpenAlex two-year mean citations), not an official quartile.
paper-search-methods-ai = Methodology was judged by the AI model from the abstracts; see the mark on each paper.
paper-search-methods-no-model = The methodology filter needs an AI model, so it wasn’t applied this time.
paper-search-patents-unsupported = None of the sources index patents, so “Include patents” changes nothing.
paper-search-unresolved = Not found in OpenAlex, so matched by name only: { $names }
paper-search-unchecked-badge = Not checked: { $what }
paper-search-quartile-badge = Q{ $quartile } (est.)
    .title = Estimated from the journal’s two-year mean citations in OpenAlex
paper-search-method-yes = Method fits (AI)
paper-search-method-no = Method doesn’t fit (AI)
paper-search-method-unclear = Method unclear (AI)
paper-search-cited-by = Cited by { $count }
paper-search-related = Related
paper-search-versions = { $count ->
    [0] Versions
    [one] 1 version
   *[other] All { $count } versions
}
paper-search-back-to-results = ← Back to results
paper-search-drill-citedBy = Citing “{ $title }”: { $total } in all, { $shown } shown
paper-search-drill-related = Related to “{ $title }”
paper-search-drill-versions = Versions of “{ $title }”
paper-search-drill-loading = Asking OpenAlex…
paper-search-drill-not-found = OpenAlex doesn’t have this paper, so there’s nothing to show.
paper-search-drill-none = Nothing here that meets the filters.
paper-search-version-label = { $version ->
    [publishedVersion] Published
    [acceptedVersion] Accepted manuscript
    [submittedVersion] Preprint
   *[other] Other record
}
tab-menu-rename =
    .label = Rename…
tab-menu-pin =
    .label = Pin Tab
tab-menu-unpin =
    .label = Unpin Tab
tab-menu-reveal =
    .label = Show in Finder
tab-menu-close-left =
    .label = Close Tabs to the Left
tab-menu-close-right =
    .label = Close Tabs to the Right

## LaTeX papers (xpcom/latex/latex.js + features/produce/latex host)

home-shelf-latex = Papers · { $count }
home-shelf-latex-new = New paper
home-shelf-latex-empty = LaTeX papers live in the project’s latex/ folder, one folder each, compiled with the TeX on this Mac. Start from a publisher template.
project-panel-latex = New paper
latex-compile = Compile
latex-compiling = Compiling…
latex-auto = Auto
latex-auto-fix = Auto-fix
latex-auto-fix-title = When a compile fails, ask the model for the fix straight away. Nothing is changed until you accept it.
latex-engine = TeX engine
latex-files = Files
latex-new-file = New file
latex-new-file-placeholder = name.tex, then Enter
latex-add-figure = Add figure
latex-add-style = Add a style file you downloaded
latex-upload = Upload files or a zip
latex-uploaded = Files added:
latex-upload-renamed = Kept both, new copy named:
latex-upload-skipped = Not imported:
latex-upload-nothing = Those files are already in the paper
latex-gallery-upload = Upload a zip or files…
latex-upload-pick = Choose a zip or files
latex-upload-filter = LaTeX project files
latex-upload-no-tex = No .tex file with a \documentclass at the top level, so there is nothing to compile.
latex-upload-too-big = That is too much to import (over 5,000 files or 500 MB).
latex-style-none-in-zip = No style, class or bibliography-style file in { $name }
latex-style-pick = Choose the style files you downloaded
latex-style-filter = LaTeX style files
latex-style-added = Style file added, and the preamble points at it
latex-style-copied = Style file copied into the paper
latex-style-wrong-kind = { $name } is not a style, class or bibliography-style file
latex-style-fetch-failed = Could not get the style files from { $venue }. Download them yourself and use “Use my own style file”.
latex-preview = Preview
latex-issues = Issues
latex-ai = AI suggestions
latex-no-issues = No errors or warnings.
latex-no-pdf = Compile to see the PDF here.
latex-cite = Cite
latex-refresh-refs = References
latex-refs-updated = References updated from the project
latex-cite-search = Search author, title, year or key
latex-cite-empty = No references yet: add items to the project, then refresh.
latex-ai-menu = AI
latex-ai-improve = Improve writing
latex-ai-paraphrase = Paraphrase
latex-ai-shorten = Shorten
latex-ai-translate-en = Translate to English
latex-ai-translate-zh = Translate to Chinese
latex-ai-instruct = Your instruction → 3 versions
latex-ai-caption = Write figure caption
latex-ai-fix = Fix with AI
latex-ai-instruction-placeholder = e.g. make it more formal, add a transition…
latex-ai-go = Write 3 versions
latex-ai-need-selection = Select some text, or put the cursor in a paragraph.
latex-ai-need-figure = Put the cursor inside a figure environment.
latex-ai-thinking = Writing a proposal…
latex-ai-accept = Accept
latex-ai-reject = Reject
latex-ai-accept-all = Accept all
latex-ai-reject-all = Reject all
latex-ai-choose = Review this version
latex-ai-stale = The text changed after this was proposed, so it can no longer be applied.
latex-ai-empty = AI changes appear here as proposals. Your file changes only when you accept a change.
latex-ai-undo-hint = ⌘Z in the editor undoes an accepted change.
latex-ai-no-change = The AI proposed no changes.
latex-ai-version = Version
latex-ai-dismiss = Dismiss
latex-ai-error = The AI request failed
latex-ai-original = Original
latex-no-tex = No TeX installation found. Install MacTeX (tug.org/mactex) or TeX Live, then reopen this tab.
latex-compile-ok = Compiled
latex-compile-failed = Compile failed
latex-compile-timeout = Compile stopped: it ran too long
latex-first-compile-toast = Your paper compiled!
latex-errors = Error
latex-warnings = Warning
latex-typesetting = Layout
latex-saved = Saved
latex-saving = Saving…
latex-full-log = Full log
latex-zoom-in = Zoom in
latex-zoom-out = Zoom out
latex-fit-width = Fit width
latex-synctex-hint = Double-click the PDF to jump to the source
latex-gallery-title = New paper
latex-gallery-sub = Start from a publisher template. LaTeX papers go in the project’s latex/ folder; Word papers open in Documents.
latex-gallery-name = Paper name
latex-gallery-latex = LaTeX templates
latex-gallery-word = Word templates
latex-gallery-word-note = Our own styled starters for each venue. Before submitting, check the publisher’s official template (link on each card).
latex-gallery-create = Create LaTeX paper
latex-gallery-create-word = Create Word paper
latex-gallery-official = Official template
latex-gallery-hidden = Hidden: templates whose class is not in your TeX installation
latex-gallery-create-fetch = Download style file & create
latex-gallery-own-style = Use my own style file…
latex-gallery-venue-note = A conference publishes its style file itself, under no licence, so none of them is shipped with the app. Pick a venue and its style file is downloaded into the paper folder, or point at the copy you already have.
latex-gallery-license = Class licence:
latex-gallery-source = Source
latex-new-default = Untitled paper
latex-not-text = Opens in its own app
latex-tpl-neurips = NeurIPS, two columns of body text in one column. Anonymous and line numbered until you add [final]. The style file comes from neurips.cc.
latex-tpl-icml = ICML, two columns, with the impact statement the venue requires. Anonymous until you add [accepted]. The style file comes from icml.cc.
latex-tpl-iclr = ICLR, single column. Authors stay hidden until you uncomment \iclrfinalcopy. The style file comes from the venue's template repository.
latex-tpl-acl = ACL, EMNLP, NAACL, EACL and Findings share one style file, with the limitations section they require. The style file comes from acl-org.
latex-tpl-aaai = AAAI, two columns. Its style file may not be modified and does not work with hyperref. The Author Kit comes from aaai.org.
latex-tpl-colm = COLM (Conference on Language Modeling), single column and line numbered. Anonymous until you swap [submission] for [final]. The style file comes from the venue's template repository.
latex-tpl-arxiv = Single column preprint with a running preprint header. Nothing outside TeX Live.
latex-tpl-elsarticle = Elsevier journals, single column preprint with numbered references.
latex-tpl-cas-dc = Elsevier's current typeset format, two columns. elsarticle is the preprint one.
latex-tpl-ieee-conference = IEEE conference proceedings, two columns.
latex-tpl-ieee-journal = IEEE Transactions and journals, two columns.
latex-tpl-acmart = ACM conferences (sigconf), two columns.
latex-tpl-llncs = Springer Lecture Notes in Computer Science.
latex-tpl-jmlr = JMLR; the [wcp] class option turns it into a PMLR volume.
latex-tpl-oup = Oxford University Press journals: Bioinformatics, NAR, and the rest.
latex-tpl-nature = Nature manuscript layout: double spaced, superscript citations, Methods at the end. A community class, not Nature's own.
latex-tpl-achemso = ACS journals; set journal= to JACS, Nano Letters, and so on.
latex-tpl-apa7 = APA 7 manuscript with biblatex-apa references (Biber).
latex-tpl-revtex = APS (Physical Review) and AIP journals.
latex-tpl-aastex = AAS journals: ApJ, AJ, ApJL, ApJS, PSJ.
latex-tpl-mnras = Monthly Notices of the Royal Astronomical Society, two columns.
latex-tpl-amsart = AMS mathematics journals, with theorem environments set up.
latex-tpl-article = No publisher style: a clean article to write in before you pick a venue.
latex-tpl-ctexart = Chinese journal article, GB/T 7714 references. XeLaTeX.
latex-tpl-ctexthesis = Chinese thesis: cover, bilingual abstract, chapters. XeLaTeX.
latex-synctex-forward = Show in PDF
latex-synctex-miss = Compile first: this line has no place in the PDF yet
latex-hint-label = Tip:
latex-issue-inside = raised in
latex-ai-unknown-cite = Cites keys that are in no .bib of this paper (likely made up -- check before accepting):
latex-hint-undefined-cs = LaTeX does not know this command: check its spelling, or load the package that defines it with \usepackage in the preamble.
latex-hint-undefined-cs-named = LaTeX does not know { $cmd }: check its spelling, or load the package that defines it with \usepackage in the preamble.
latex-hint-unicode = pdfLaTeX cannot typeset “{ $char }”. For Chinese text, switch the TeX engine to XeLaTeX and add \usepackage[UTF8]{"{"}ctex{"}"}; for other symbols, use their LaTeX command.
latex-hint-missing-dollar = A math symbol (_, ^, \alpha…) is outside math mode: put it between $…$, or write a literal underscore as \_.
latex-hint-file-not-found = { $file } cannot be found. For a package, install it with the TeX Live Utility (or tlmgr install); for your own file, check the path and the extension.
latex-hint-env-undefined = There is no environment “{ $env }”: check its spelling, or load the package that defines it.
latex-hint-begin-end = \begin{"{"}{ $begin }{"}"} is closed by \end{"{"}{ $end }{"}"}: an \end is missing or misspelled before this point.
latex-hint-ampersand = & only separates columns in a table or an alignment; in running text write \&.
latex-hint-braces = The braces do not pair up: a {"{"} or {"}"} is missing or extra near this line.
latex-hint-runaway = A command's argument never closes (usually a missing {"}"}), so TeX read on to the end of the paragraph or file.
latex-hint-no-line = \\ is used where there is no line to end: remove it, and leave a blank line to start a new paragraph.
latex-hint-citation = No .bib of this paper has the key “{ $key }”: check its spelling, or add the item to the project (refs.bib follows it).
latex-hint-reference = There is no \label{"{"}{ $key }{"}"}: check its spelling; a label you just added needs one more compile.
latex-hint-bib-missing = The bibliography file { $file } cannot be found: check the names in \bibliography or \addbibresource.
latex-hint-font = The font “{ $font }” is not installed on this computer: choose an installed font, or remove that font setting.
latex-hint-capacity = TeX ran out of memory, almost always a macro that calls itself: look at your most recent change.
home-filter-projects =
    .placeholder = Filter projects
home-filter-none = No matching projects
home-open-library = Open in library
home-project-more = More project actions
home-meta-works = { $count ->
    [0] No works yet
    [one] 1 work
   *[other] { $count } works
}
home-meta-subprojects = { $count ->
    [one] 1 subproject
   *[other] { $count } subprojects
}
home-meta-modified = Updated { $date }
home-create-note = Note
home-create-note-tip = A note in the block editor, with citations that jump back to the library.
home-create-doc = Document
home-create-doc-tip = A Word document in the project’s office/ folder.
home-create-canvas = Canvas
home-create-canvas-tip = An endless canvas: put figures, snippets and ideas side by side.
home-create-draw = Drawing
home-create-draw-tip = Figures, posters and diagrams as .svg, with templates and icon packs.
home-create-latex = Write paper
home-create-latex-tip = A LaTeX paper from a template, built with your local TeX.
home-create-find-papers-tip = Search for papers and import them into this project.
home-create-studio = Design
home-create-studio-tip = Studio: figures, posters and slides from this project’s papers and notes.
home-create-code = Code
home-create-code-tip = Coding, opened in this project’s code/ folder, with your local agents.
home-create-more = More
home-create-more-tip = Spreadsheets, slides, importing Office files, project reports
home-create-sheet = Spreadsheet
home-create-slides = Slides
home-create-import = Import Word / Excel / PowerPoint…
home-create-report = Project report
home-works-title = Works · { $count }
home-works-all = Show all { $count }
home-works-fewer = Show fewer
home-kind-all = All
home-kind-notes = Note
home-kind-office = Document
home-kind-canvas = Canvas
home-kind-draw = Drawing
home-kind-latex = LaTeX
home-kind-studio = Design
home-kind-code = Code
home-kind-data = Data
home-start-title = Start here
home-start-body = Nothing has been made in this project yet. Start something with the buttons above, or find papers to bring in.

## AI notebook layout (sources, conversations, read vs search)

ai-thread-notebook-conversations = Conversations
ai-thread-notebook-more = More
    .title = More actions for this project
ai-thread-notebook-scope = { $included } of { $total } sources in use
ai-thread-notebook-select-all = Use all
ai-thread-notebook-select-none = Use none
ai-thread-notebook-include =
    .title = Use this source when answering
ai-thread-notebook-no-sources = No papers in this project yet. Add some from the library, then ask about them here.
ai-thread-notebook-none-selected = Every source is switched off. Tick at least one on the left to ask about it.
ai-thread-notebook-mode-read = Read all sources
ai-thread-notebook-mode-search = Search passages
ai-thread-notebook-mode-read-hint = Reads every source whole: best for comparing and summarising, but a large project may not fit.
ai-thread-notebook-mode-search-hint = Finds the passages that match the question: best for details in many papers, but can miss context.
ai-thread-notebook-cap-read = Compare papers, find where they agree and disagree, summarise a theme.
ai-thread-notebook-cap-search = Find which paper and page says something, across many sources.
ai-thread-notebook-cap-synthesis = Write a literature review of the whole project into a note.
ai-thread-notebook-synthesis-label = Write up:
office-ai-action-create = AI Write
office-ai-action-smart-edit = Smart edit
office-ai-action-continue = Continue
office-ai-action-proofread = Proofread
office-ai-action-rewrite3 = 3 versions
office-ai-action-translate = Parallel translate
office-ai-action-summarize = Summarize
office-ai-action-chat = Chat with doc
office-ai-action-format = AI formatting
office-ai-action-cite-menu = Cite
office-ai-action-polish = Polish
office-ai-action-shorten = Shorten
office-ai-action-expand = Expand
office-ai-action-rework = Rewrite
office-ai-action-synonyms = Replace with synonyms
office-ai-action-academic = Make academic
office-ai-action-formal = Make formal
office-ai-action-paraphrase = Paraphrase
office-ai-action-insert-citation = Insert citation…
office-ai-action-suggest-citations = Suggest papers for the claim
office-ai-action-bibliography = Insert / update bibliography
office-ai-action-restyle-citations = Unify citation style
office-cite-style-menu = Citation style
office-cite-style-ieee = IEEE: numbered [1]
office-cite-style-apa = APA: (Author, year)
office-cite-style-chicago-author-date = Chicago: (Author year)
office-cite-style-chicago-notes = Chicago: footnotes
office-cite-restyled = { $count ->
    [one] One citation to restyle -- review it in the margin
   *[other] { $count } citations to restyle -- review them in the margin
}
office-cite-restyled-none = Every citation already matches the document's style
office-ai-more = More
office-ai-hint = Press Control twice or ⌘J to write with AI
office-ai-empty-document = Write something first, or use AI Write
office-ai-summary-title = Summary
office-ai-insert-pending = Insert (pending review)
office-ai-create-placeholder = Describe what to write, or pick a scenario below
office-ai-create-go = Write
office-ai-create-empty = Pick a scenario or describe what to write
office-ai-favorites = My favourites
office-ai-scenarios = Academic scenarios
office-ai-my-instructions = My instructions
office-ai-manage = Manage instructions
office-ai-favorite = Favourite
office-ai-instruction-title = Name
office-ai-instruction-prompt = What the AI should do
office-ai-remove = Remove
office-ai-new-instruction = New instruction
office-ai-chat-placeholder = Ask about this document or the project's papers
office-ai-chat-send = Ask
office-ai-chat-empty = Ask anything about this document and the papers in its project
office-ai-scenario-abstract = Abstract
office-ai-scenario-introduction = Introduction
office-ai-scenario-review = Literature review
office-ai-scenario-methods = Methods
office-ai-scenario-results = Results
office-ai-scenario-discussion = Discussion
office-ai-scenario-conclusion = Conclusion
office-ai-scenario-outline = Paper outline
office-ai-scenario-proposal = Thesis proposal
office-ai-scenario-grant = Grant application
office-ai-scenario-grant-nsfc-basis = NSFC: rationale
office-ai-scenario-grant-nsfc-content = NSFC: aims and key questions
office-ai-scenario-grant-nsfc-plan = NSFC: plan and feasibility
office-ai-scenario-grant-nsfc-innovation = NSFC: innovation
office-ai-scenario-grant-nsf-summary = NSF: project summary
office-ai-scenario-grant-nsf-description = NSF: project description
office-ai-scenario-response = Response to reviewers
office-ai-scenario-cover-letter = Cover letter
office-ai-scenario-talk = Conference talk script
office-ai-scenario-lab-meeting = Lab meeting report
review-whole-document = Whole document
review-kind-polish = Polish
review-kind-shorten = Shorten
review-kind-expand = Expand
review-kind-rework = Rewrite
review-kind-synonyms = Synonyms
review-kind-academic = Academic
review-kind-formal = Formal
review-kind-continue = Continued
review-kind-translate = Translation
review-kind-summary = Summary
review-kind-chat = From chat
review-kind-create = AI Write
review-kind-format = Formatting
review-kind-cite-style = Citation style
office-format-original = Original look
office-format-reason = Fonts, spacing, headings and margins
office-format-sample-named = Like { $name }
office-format-before = Now
office-format-after = After
office-format-detect-headings = Let AI find headings written as plain text
office-format-apply = Apply (can be rejected in Review)
office-format-apa = APA 7
office-format-apa-field = Psychology, social sciences, business
office-format-chicago = Chicago
office-format-chicago-field = History, arts, humanities
office-format-ieee = IEEE
office-format-ieee-field = Engineering, computer science
office-format-mla = MLA
office-format-mla-field = Languages and literature
office-format-gbt7714 = GB/T 7714
office-format-gbt7714-field = Chinese theses and journals
office-format-nature = Nature
office-format-nature-field = Natural sciences
office-format-sample = Match a sample
office-format-sample-field = Use the look of a .docx you have
office-format-sample-heading = Heading
office-format-sample-body = Body text of the document appears here.

## One interface language everywhere (ui/i18n/i18n.js)
coding-tab-title = Coding · { $name }
coding-fallback-blank = The workbench did not render inside { -app-name }. Open it in your browser or in external Coding.
coding-fallback-open-browser = Open workbench in browser
coding-fallback-open-external = Open external Coding
coding-fallback-retry = Start again
coding-fallback-retry-hint = “Start again” looks for the coding workbench’s server, starts it, and reopens this project.
coding-fallback-no-shell = The coding workbench could not start: its program was not found. It is not inside the installed { -app-name } but in the source checkout, under features/experiment/coding/shell. Click “Locate…” and choose that folder (or the checkout); it will be remembered.
coding-fallback-shell-moved = The coding workbench could not start: its program is no longer at { $path }. It may have moved. Click “Locate…” and choose its folder again.
coding-fallback-locate = Locate…
coding-fallback-locate-title = Choose the source checkout, or its features/experiment/coding/shell folder
coding-fallback-locate-wrong = That folder does not hold the coding workbench (scripts/code-server.sh). Choose the source checkout or its features/experiment/coding/shell folder.
coding-restarting = The coding workbench stopped unexpectedly. Starting it again…
coding-close-unsaved-title = Unsaved changes
coding-close-unsaved-message = Some files in this coding workbench have changes that are not saved. If you close it now, those changes are lost.
coding-close-unsaved-close = Close Without Saving
canvas-tab-title = Canvas — { $title }
canvas-tab-untitled = Canvas

ai-thread-retry = Try again
review-all-done = All changes reviewed

## Paper agents (Paper2Agent): features/library/ui/paperAgentsUI.js
paper-agent-section =
    .label = Paper agent
paper-agent-sidenav =
    .tooltiptext = Paper agent
project-panel-paper-agents = Paper agents
paper-agent-badge = Reproducible { $passed }/{ $total }
paper-agent-badge-unverified = Not verified yet
paper-agent-no-project = Put this paper in a project to make it an agent: its code is set up in the project's code folder.
paper-agent-empty = Turn this paper into an agent: its released code becomes tools, each checked against the numbers the paper reports.
paper-agent-build = Make paper agent
paper-agent-continue = Continue building
paper-agent-open-builder = Open builder
paper-agent-reverify = Verify again
paper-agent-verify = Run reproduction tests
paper-agent-open-folder = Open folder
paper-agent-last-verified = Verified { $time }
paper-agent-built-by = Built by { $agent }
paper-agent-stage-new = Not started
paper-agent-stage-links = Links found
paper-agent-stage-results = Results extracted
paper-agent-stage-built = Built, not verified
paper-agent-stage-tested = Verified
paper-agent-tool-pass = Reproduced
paper-agent-tool-fail = Did not reproduce
paper-agent-tool-untested = Untested
paper-agent-tool-exposed = Exposed
paper-agent-test-pass = Pass
paper-agent-test-fail = Fail
paper-agent-test-error = Error
paper-agent-test-untested = Not run
paper-agent-try = Try a tool
paper-agent-try-run = Run
paper-agent-close =
    .title = Close
paper-agent-builder-title = Paper agent
paper-agent-step-links = Code and data links
paper-agent-step-results = Reported results (the answer key)
paper-agent-step-build = Build with the local agent
paper-agent-step-verify = Reproduction tests
paper-agent-step-expose = Expose tools
paper-agent-state-todo = To do
paper-agent-state-done = Done
paper-agent-state-running = Running
paper-agent-links-hint = Links found in the paper's text, those under "Code/Data availability" first. Untick what is not the paper's own code or data; add any that are missing.
paper-agent-find-links = Find links
paper-agent-find-links-again = Look again
paper-agent-add-link = Add link
paper-agent-confirm-links = Confirm links
paper-agent-no-links = No code or data links found in the text. Add them by hand if you know them.
paper-agent-link-in-section = Availability section
paper-agent-kind-code = Code
paper-agent-kind-data = Data
paper-agent-results-hint = The numbers the paper reports, which the tests must reproduce. Check each one against the paper; tolerance is in % (or ±absolute).
paper-agent-extract = Extract results
paper-agent-extract-again = Extract again
paper-agent-add-result = Add result
paper-agent-confirm-results = Confirm results
paper-agent-result-claim =
    .placeholder = What is measured
paper-agent-result-value =
    .placeholder = Value
paper-agent-result-unit =
    .placeholder = Unit
paper-agent-result-tolerance =
    .placeholder = Tol. %
paper-agent-result-where =
    .placeholder = Fig./Table, page
paper-agent-build-hint = Your local coding agent works only inside this paper's folder in the project's code folder: it clones the code, makes an isolated environment (never system-wide), wraps the main analyses as tools and writes reproduction tests. Every step is logged.
paper-agent-start-build = Start build
paper-agent-rebuild = Build again
paper-agent-stop = Stop
paper-agent-built-summary = { $tools } tools, { $tests } tests -- built by { $agent }, { $time }
paper-agent-verify-hint = Runs each tool with its test inputs and compares the output with the paper's numbers.
paper-agent-expose-hint = Only tools whose tests pass can be exposed. Exposed tools can be called from chat, from cross-paper analysis and by local agents over MCP.
paper-agent-expose = Expose selected tools
paper-agent-confirm-build-title = Run { $agent } on this paper?
paper-agent-confirm-build-message = { $agent } will clone the paper's code, download the data it needs, install an isolated environment in this paper's folder and run code there. Nothing is installed system-wide. You can stop it at any time.
paper-agent-confirm-build-accept = Start
paper-agent-confirm-verify-title = Run the reproduction tests?
paper-agent-confirm-verify-message = { $count } tests will run the agent's code on this computer, inside the paper's folder.
paper-agent-confirm-verify-accept = Run tests
paper-agent-confirm-run-title = Run these tool calls?
paper-agent-confirm-run-message = { $count } verified tools will run on this computer. Each run is logged with its inputs and output.
paper-agent-confirm-run-accept = Run
paper-agent-finding-links = Reading the paper for code and data links…
paper-agent-extracting = Reading the paper for its reported numbers…
paper-agent-building = { $agent } is building the agent…
paper-agent-built = Built: { $tools } tools, { $tests } tests. Run the tests next.
paper-agent-build-stopped = Stopped. { $tools } tools, { $tests } tests so far.
paper-agent-verifying = Running reproduction tests…
paper-agent-verifying-n = Running test { $n } of { $total }…
paper-agent-exposed-n =
    { $count ->
        [one] 1 tool exposed
       *[other] { $count } tools exposed
    }
paper-agent-no-agent = No local coding agent found (Claude Code, Codex, …). Install one, or pick one in Settings → AI.
paper-agent-error = Something went wrong: { $message }
paper-agent-project-title = Paper agents
paper-agent-project-sub = In { $project }
paper-agent-project-empty = No paper in this project has an agent yet. Open a paper and use "Make paper agent" in its item pane.
paper-agent-exposed-count =
    { $count ->
        [one] 1 tool exposed
       *[other] { $count } tools exposed
    }
paper-agent-cross = Cross-paper analysis
paper-agent-question-label = Your question or hypothesis
paper-agent-question-placeholder =
    .placeholder = e.g. Does the effect in paper A hold on the data from paper B?
paper-agent-plan = Plan
paper-agent-plan-head = Proposed tool calls
paper-agent-plan-hint = Nothing has run yet. Untick calls you do not want and edit their arguments, then approve.
paper-agent-plan-empty = The model proposed no calls for these tools.
paper-agent-planning = Planning which tools to call…
paper-agent-run-plan = Approve and run
paper-agent-running = Running…
paper-agent-running-n = Running call { $n } of { $total }…
paper-agent-ran = { $ok } of { $total } calls succeeded
paper-agent-result-head = Results
paper-agent-run-id = run { $id }
paper-agent-save-hypothesis = Save as hypothesis
paper-agent-show-canvas = Show on canvas
paper-agent-hypothesis-saved = Saved to the Planner: { $title }
paper-agent-check-quote-missing = Quote not found in the paper's text -- check against the PDF
paper-agent-check-quote-none = No quote from the paper -- check against the PDF
paper-agent-check-value-missing = This number does not appear in the paper's text
paper-agent-results-unchecked = { $count ->
    [one] 1 result could not be found in the paper's text. Check it against the PDF before confirming.
   *[other] { $count } results could not be found in the paper's text. Check them against the PDF before confirming.
}
paper-agent-built-dropped = Built: { $tools } tools, { $tests } tests. { $dropped } expected values did not name a confirmed result and were dropped. Run the tests next.
paper-agent-summary-no-runs = No tool run succeeded, so there is nothing to summarise. Check the errors below.
paper-agent-summary-unknown-citations = The summary cites { $tags }, which is not a paper in this analysis. Do not rely on those sentences.
paper-agent-locate = Find in PDF
    .title = Open the PDF at this result's sentence, to check the number and the page against the paper
paper-agent-return = Back to the paper agent

## AI proposals in slides, drawings and canvases (ui/proposals/proposals.js)
proposal-panel-title = AI proposals
proposal-close = Close
proposal-accept = Accept
proposal-reject = Reject
slides-notes-label = Speaker notes
slides-notes-placeholder = What to say on this slide. Saved into the .pptx as PowerPoint's notes
proposal-undo = Undo
proposal-undo-refused = Can't undo: it has been edited since. Change it back by hand, or ask for a new suggestion
proposal-accept-all = Accept all
proposal-reject-all = Reject all
proposal-empty = Nothing waiting. Proposals appear here and change nothing until you accept them.
proposal-history = Decided ({ $count })
proposal-status-accepted = Accepted
proposal-status-rejected = Rejected
proposal-conflict = What this changes is gone or different now; it cannot be applied as is
proposal-all-done = All proposals decided
proposal-thinking = The frog is thinking…
proposal-go = Go
proposal-cancel = Cancel
proposal-insert-pick-doc = Insert into which document of “{ $project }”? It arrives as a change to accept in the document’s Review panel.
proposal-insert-proposed = Waiting in the document’s Review panel. Accept it there to insert it.
review-kind-insert = Insertion
slides-ai-panel-title = AI proposals
slides-ai-empty = Nothing waiting. New slides, rewrites and notes appear here and change the deck only when you accept them.
slides-ai-toggle = Proposals { $count }
slides-ai-action-outline = Outline → slides
slides-ai-action-polish = Polish
slides-ai-action-shorten = Shorten
slides-ai-action-notes = Speaker notes
slides-ai-action-report = Group meeting from papers
slides-ai-action-theme = Unify style
slides-ai-outline-title = What is the talk about?
slides-ai-outline-placeholder = e.g. A 10-minute talk on sleep and memory consolidation for a journal club
slides-ai-outline-go = Propose slides
slides-ai-source-prompt = From my description
slides-ai-source-papers = From the project’s papers
slides-ai-source-doc = From the document “{ $title }”
slides-ai-count = Number of slides
slides-ai-default-prompt = Present this material as a research talk.
slides-ai-references = References
slides-ai-kind-new = New slide
slides-ai-kind-polish = Polish
slides-ai-kind-shorten = Shorten
slides-ai-kind-notes = Speaker notes
slides-ai-kind-theme = Style
slides-ai-group-outline = Outline
slides-ai-group-report = Group meeting report
slides-ai-group-slide = Slide { $n }
slides-ai-notes-label = Notes:
slides-ai-no-text = This slide has no text to work on
slides-ai-no-project = This deck is not in a project, so there are no papers to use
slides-ai-no-papers = The project has no papers yet
slides-ai-report-title = Topic of the group meeting
slides-ai-report-placeholder = e.g. What the last three papers say about replay during sleep
slides-ai-report-go = Propose the talk
slides-ai-theme-title = Pick a style for the whole deck
slides-ai-theme-sample = Title
slides-ai-theme-sky = Sky
slides-ai-theme-butter = Butter
slides-ai-theme-pink = Pink
slides-ai-theme-lavender = Lavender
slides-ai-theme-matcha = Matcha
slides-ai-theme-tangerine = Tangerine
slides-ai-theme-night = Night
slides-ai-unsupported = Not in the sources given: { $figures }. Check these figures against the papers before accepting.
slides-ai-unknown-cites = Removed { $cites }: the model cited papers it was not given.
slides-ai-uncited = No paper is cited on this slide. Accept it only if it is your own point.
slides-export-pdf = Export PDF
slides-pdf-empty = The deck has no slides to export.
slides-pdf-failed = Could not make the PDF.
draw-ai-panel-title = AI drawing
draw-ai-empty = Nothing waiting. A proposed figure shows as a dashed ghost over the page and goes into the drawing only when you accept it.
draw-ai-toggle = AI { $count }
draw-ai-action-figure = Describe a figure
draw-ai-action-improve = Improve selection
draw-ai-action-caption = Caption
draw-ai-figure-title = Describe the figure
draw-ai-figure-placeholder = e.g. Flowchart of the experiment: recruit → randomise → sleep / wake → memory test
draw-ai-figure-go = Propose a figure
draw-ai-chip-schematic = Schematic
draw-ai-chip-schematic-prompt = A schematic of the mechanism: the main components as labelled shapes, arrows for how they act on each other.
draw-ai-chip-flowchart = Flowchart
draw-ai-chip-flowchart-prompt = A flowchart of the study design, step by step from left to right.
draw-ai-chip-abstract = Graphical abstract
draw-ai-chip-abstract-prompt = A graphical abstract: the question on the left, the method in the middle, the main finding on the right.
draw-ai-chip-timeline = Timeline
draw-ai-chip-timeline-prompt = A timeline of the procedure with the time points marked.
draw-ai-improve-title = How should the selection change?
draw-ai-improve-placeholder = e.g. align the boxes, use the palette, clearer labels
draw-ai-improve-default = Align it, recolour it to the palette and make the labels clearer
draw-ai-improve-go = Propose
draw-ai-kind-figure = Figure
draw-ai-kind-improve = Improved selection
draw-ai-kind-caption = Caption
draw-ai-no-svg = The AI did not return a drawing
draw-ai-no-selection = Select an element of the drawing first
draw-ai-empty-drawing = Draw something first
draw-ai-check-unsupported = Not found in its sources -- check before use: { $numbers }
draw-ai-check-no-sources = No sources listed: its labels and numbers cannot be traced. Check them before use.
draw-ai-check-unknown-sources = Cites items that are not in the library: { $keys }
draw-ai-check-sources = Sources: { $sources }
draw-save-failed-title = The drawing was not saved
draw-save-failed = Could not write { $path }. Until this is fixed, new changes are not saved to disk.
canvas-ai-panel-title = AI on the canvas
canvas-ai-empty = Nothing waiting. Proposed notes, groups and links are listed here and reach the board only when you accept them.
canvas-ai-action-summarize = Summarize selection
canvas-ai-action-cluster = Group notes
canvas-ai-action-links = Propose links
canvas-ai-action-mindmap = Mind map of the papers
canvas-ai-action-questions = Research questions
canvas-ai-kind-summary = Summary
canvas-ai-kind-group = Group
canvas-ai-kind-link = Link
canvas-ai-kind-branch = Mind-map branch
canvas-ai-kind-question = Research question
canvas-ai-select-notes = Select the notes to summarize first
canvas-ai-need-notes = Put a few notes with text on the canvas first
canvas-ai-no-project = This canvas is not in a project, so there are no papers to use
canvas-ai-no-papers = The project has no papers yet
ai-figures-label = Figure { $number } · p.{ $page }
ai-figure-title = Figure { $number }
home-create-paper-agents-tip = Turn papers with code into tested tools you can run, and ask across papers.

ai-convert-menu =
    .label = AI
ai-convert-to-pptx =
    .label = Convert to Presentation (PPTX)…
ai-convert-to-docx =
    .label = Convert to Word Report (DOCX)
ai-convert-to-review =
    .label = Write Literature Review (DOCX)
ai-convert-writing = Writing the document…
ai-convert-no-papers = There are no papers here to convert.
ai-convert-no-collection = Put these papers in a collection first -- the document is saved in that collection’s project folder.
ai-convert-failed = Conversion failed

## Agent panel beside Draw, Documents and Slides (ui/agent/agentPanel.js)
agent-toggle = AI Assistant
agent-title-draw = AI Drawing
agent-title-doc = AI Writing
agent-title-slides = AI Slides
agent-placeholder = Describe what you want…
agent-placeholder-draw = Describe the figure: what it shows, which papers or figures to draw from…
agent-placeholder-doc = Describe the document: its purpose, sections, which papers to use…
agent-placeholder-slides = Describe the talk: audience, length, which figures to show…
agent-picker = Agent
agent-send = Send
agent-stop = Stop
agent-preparing = Preparing the project…
agent-unavailable = { $name } (not installed)
agent-none = No local agent found. Install Claude Code, Codex or OpenCode, then open this panel again.
agent-context-papers = { $count ->
    [one] 1 paper
   *[other] { $count } papers
}
agent-context-figures = { $count ->
    [one] 1 main figure
   *[other] { $count } main figures
}
agent-empty = The agent works in this project's folder, with its papers and their main figures. Write what you want, or start from a suggestion.
agent-starting = Starting…
agent-working = Working…
agent-done = Done
agent-ended = Ended ({ $status })
agent-no-output = The agent finished without writing a file.
agent-failed = The agent could not run. Check the agent in Settings → AI.
agent-step-file = { $tool } · { $file }
agent-action-insert = Insert into drawing
agent-action-open = Open
agent-action-reveal = Show in Finder
agent-suggest-doc-review = Literature review
agent-suggest-doc-review-prompt = Write a literature review of the project's papers: themes across papers, where they agree and disagree, gaps, and a conclusion. Include the most informative main figures with captions.
agent-suggest-doc-report = Paper report
agent-suggest-doc-report-prompt = Write a structured report on each paper: question, method, key results with numbers, limitations, then a short synthesis.
agent-suggest-doc-methods = Methods comparison
agent-suggest-doc-methods-prompt = Compare the methods used across the project's papers in a table (data, model, measures, sample size), then discuss trade-offs.
agent-suggest-slides-talk = Journal-club talk
agent-suggest-slides-talk-prompt = Build a 10–12 slide journal-club talk from the project's papers: motivation, methods, results built around the main figures, takeaways, open questions.
agent-suggest-slides-figures = Figure walkthrough
agent-suggest-slides-figures-prompt = One slide per main figure: the figure large, a one-line takeaway, and the source paper.
agent-suggest-slides-poster = Conference poster
agent-suggest-slides-poster-prompt = Design a single-slide conference poster (A0 portrait) summarising the project, built around its strongest main figures.

toolbar-collection-docx =
    .tooltiptext = Word document from the selected papers (or this folder), written by the AI assistant
toolbar-collection-pptx =
    .tooltiptext = Slide deck from the selected papers (or this folder), with their main figures
toolbar-project-page =
    .tooltiptext = Project page for this folder
sidenav-convert-docx =
    .tooltiptext = Word document from this paper
sidenav-convert-pptx =
    .tooltiptext = Slide deck from this paper
agent-convert-papers = Use only these papers:

ai-synthesis-literature-review = Literature review
ai-synthesis-research-gaps = Research gaps
ai-synthesis-summary = Summary
ai-synthesis-key-insights = Key insights
ai-synthesis-outline = Structural outline
ai-synthesis-methodology-critique = Methodological critique

ai-figure-zoom-in =
    .title = Zoom in (+)
ai-figure-zoom-out =
    .title = Zoom out (−)
ai-figure-zoom-fit = Fit
    .title = Show the whole figure (0)
ai-figure-zoom-fit-tip =
    .title = Show the whole figure
ai-figure-steps-toggle = All steps
    .title = Show every step as a list beside the figure
ai-figure-step-prev =
    .title = Previous step (←)
ai-figure-step-next =
    .title = Next step (→)
ai-figure-pins-toggle = Pins
    .title = Show or hide the numbered pins on the figure (H)
agent-suggestions-title = Start from

## The project files pane under the item list (projectFilesPane.js)
project-files-up = ↑
    .title = Up one folder
project-files-refresh = ↻
    .title = Refresh
project-files-reveal = Show in Finder
    .title = Show this folder in Finder
project-files-no-project = Select a project to see its folder
project-files-not-project = “{ $name }” has no project folder yet
project-files-make-project = Make it a project
project-files-empty = Nothing here yet
project-files-elsewhere = in { $folder }

## Built-in browser (features/capture/browser/)

web-browser-action = Browser
home-create-browser-tip = Browse journals with your institution's access; PDFs you open are saved into this project.
web-browser-tab-title = Browser
web-browser-back = ←
    .title = Back
web-browser-forward = →
    .title = Forward
web-browser-reload = ↻
    .title = Reload
web-browser-stop = ✕
    .title = Stop
web-browser-url-placeholder =
    .placeholder = Address, DOI, or search Google Scholar
web-browser-get-pdf = Get PDF via institution
    .title = Find this article's full text through your library (LibKey)
web-browser-save-pdf = Save PDF
    .title = Save the PDF this page links to into the project
web-browser-institution = Institution
web-browser-batch-start = Batch download
web-browser-batch-stop = Stop batch
web-browser-batch-status = Batch download: { $message }
web-browser-batch-no-project = Open this tab from a project first.
    .title = Choose your institution for LibKey
web-browser-saving-to = Saving to “{ $project }”
web-browser-saving-to-library = Saving to My Library
web-browser-find-related = Find related papers
web-browser-need-project = Choose a project first, then the papers found can go into it.
web-browser-open-reader = Open
web-browser-retry = Try again
web-browser-change = Change
web-browser-status-institution-found = Recognized your institution: { $name }. “Get PDF via institution” now uses it.
web-browser-status-institution-unknown = No single school matches “{ $text }”. Type the name and pick it from the list, or enter the LibKey number.
web-browser-dismiss = Dismiss
web-browser-status-resolving = Looking up { $doi } at your library…
web-browser-status-no-access = No institution is set, so { $doi } cannot be looked up.
web-browser-status-saving = Saving the PDF…
web-browser-status-saved = Saved “{ $title }” to “{ $project }”
web-browser-my-library = My Library
web-browser-status-existed = “{ $title }” already has this PDF
web-browser-status-failed = Could not save the PDF: { $message }
web-browser-status-institution-set = Institution set: { $name }. “Get PDF via institution” now uses it.
web-browser-institution-title = Your institution
web-browser-institution-message = LibKey finds the full text your library provides. Type your school’s name and pick it from the list, or enter its LibKey number. Leave it empty and the school is recognized the first time you sign in through it in the browser tab. The API token is optional; your library can request one from Third Iron.
web-browser-institution-id = School
web-browser-institution-id-placeholder = e.g. Example University, or a LibKey number
web-browser-institution-token = API token (optional)

## The project files pane's context menu (projectFilesPane.js)
project-files-menu-new-file =
    .label = New File…
project-files-menu-new-folder =
    .label = New Folder…
project-files-menu-open =
    .label = Open
project-files-menu-open-system =
    .label = Open with Default App
project-files-menu-reveal =
    .label = Show in Finder
project-files-menu-cut =
    .label = Cut
project-files-menu-copy =
    .label = Copy
project-files-menu-paste =
    .label = Paste
project-files-menu-copy-path =
    .label = Copy Path
project-files-menu-copy-relative-path =
    .label = Copy Relative Path
project-files-menu-rename =
    .label = Rename…
project-files-menu-trash =
    .label = Move to Trash
project-files-new-file-title = New File
project-files-new-file-label = Name of the new file:
project-files-new-folder-title = New Folder
project-files-new-folder-label = Name of the new folder:
project-files-rename-title = Rename
project-files-rename-label = New name:
project-files-trash-title = Move to Trash
project-files-trash-confirm = Move “{ $name }” to the Trash?
project-files-trash-linked = “{ $name }” is a file in your library. Its item will show the file as missing until you put it back. Move it to the Trash?
project-files-exists = “{ $name }” is already there.

## Project page: work menu, planner keyboard, reports (homeView.js)
home-work-trash-note =
    .label = Move to Trash
home-work-trash-note-title = Delete note
home-work-trash-note-confirm = Move the note “{ $name }” to the Trash? You can restore it from there.
home-work-close-tab-first = This work is open in a tab. Close its tab first, then rename or delete it.
planner-remove =
    .aria-label = Remove “{ $title }”
    .title = Remove
planner-task-card =
    .aria-label = { $title }. Left and right arrows move it to the next column; Delete removes it.
home-report-busy = A report is still being written. Wait for it to finish.
home-report-empty = This project has no papers yet. Add a few, then make a report.
home-report-saved = The report is saved as a note, with an HTML copy in the project's reports/{ $file }
ai-synthesis-title-literature-review = Literature review
ai-synthesis-title-research-gaps = Research gaps
ai-synthesis-coverage-full = Based on { $used } of the { $total } papers in the project (full text). Written by AI on { $date }; check the citations.
ai-synthesis-coverage-mixed = Based on { $used } of the { $total } papers in the project (too long together for full text, so each got a share: { $depth }). Written by AI on { $date }; check the citations.
ai-synthesis-depth-full = { $count } in full
ai-synthesis-depth-excerpt = { $count } from their opening and conclusion
ai-synthesis-depth-abstract = { $count } from metadata and abstract only
ai-synthesis-unresolved = Note: { $count } citation(s) do not match any paper in the project and are left as written. Check: { $ids }
ai-synthesis-references = References
home-show-papers = Show papers
ahafrog-note-kept-version-title = { $title } (version written elsewhere)
ahafrog-note-kept-version-notice = This version was written into the note while you were editing it. Your edits were kept in the note; this version is saved here so nothing is lost.
ai-synthesis-cut-off = The report reached the model’s length limit for one reply and stops here. Try fewer papers, or a model with a larger output limit.
home-include-subprojects = Include subprojects in counts and reports
home-paper-count-with-subs = { $count ->
    [one] { $count } paper, with subprojects
   *[other] { $count } papers, with subprojects
}
item-menu-split-chapters =
    .label = Split into Chapters
chapter-split-title = Split into Chapters
chapter-split-front-matter = Front matter
chapter-split-no-file = This item has no PDF or EPUB file to split.
chapter-split-no-chapters = This book has no usable chapter information: its PDF has no bookmarks, and no chapter opening pages could be recognized. Nothing was split.
chapter-split-failed = The book could not be split
chapter-split-busy = This book is still being split. Wait for it to finish.
chapter-split-preview-title = Split “{ $title }” into chapters?
chapter-split-preview-from-outline = { $count } chapters, from the PDF’s bookmarks. Each becomes its own PDF under the book.
chapter-split-preview-from-headings = The PDF has no bookmarks. { $count } chapters were found from their opening pages; check them before splitting. Each becomes its own PDF under the book.
chapter-split-preview-pages = { $first }–{ $last } · { $count ->
        [one] 1 page
       *[other] { $count } pages
    }
chapter-split-preview-pages-done = { $first }–{ $last } · already split
chapter-split-accept = Split
chapter-split-done = { $count ->
        [one] 1 chapter added
       *[other] { $count } chapters added
    }
chapter-split-provenance = From “{ $book }”, pages { $first }–{ $last } (PDF pages { $start }–{ $end }).
chapter-split-no-chapters-epub = This book has no usable chapter information: its EPUB has no table of contents that divides it, and no chapter headings could be recognized. Nothing was split.
chapter-split-epub-preview-from-outline = { $count } chapters, from the EPUB’s table of contents. Each becomes its own EPUB under the book.
chapter-split-epub-preview-from-headings = The EPUB has no usable table of contents. { $count } chapters were found from their headings; check them before splitting. Each becomes its own EPUB under the book.
chapter-split-preview-sections = { $count ->
        [one] 1 section
       *[other] { $count } sections
    }
chapter-split-preview-sections-done = already split
chapter-split-provenance-epub = From “{ $book }”, EPUB sections { $start }–{ $end }.
