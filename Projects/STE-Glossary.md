# ASD-STE100 Technical Names and Word Rules

This glossary lists approved **Technical Names**, **Technical Verbs**, and **Disallowed Words** for all project documentation. The automated STE script checks every Markdown document against these tables during `npm run check`.

## Approved Technical Names

Use these exact names without altering capitalization or spelling.

| Technical Name       | Meaning                                                             |
| :------------------- | :------------------------------------------------------------------ |
| YAPTO                | Yet Another PlainText Organizer application                         |
| Today                | Primary daily agenda tab and view                                   |
| Tasks                | Task workspace tab for `todo.txt` and `done.txt`                    |
| Daily Notes          | Rolling journal view backed by `daily-notes.md`                     |
| Notes                | General Markdown and plain-text note editor                         |
| Quick Add            | Docked bar for single-line capture above the keyboard               |
| Quick Capture        | Compact popup or notification entry prompt                          |
| Share to YAPTO       | System share sheet and PWA share target dialog                      |
| Fast Switcher        | Search and command modal for files and actions                      |
| Quick Switcher       | Quick search trigger inside the overflow menu                       |
| Notebook File Drawer | Slide-over file tree panel on mobile                                |
| Previous Days        | Section showing unfinished items from past days                     |
| Completed Today      | Collapsible footer showing items finished today                     |
| Clarify Inbox        | Quick-action priority bar inside the Inbox view                     |
| Quick Views          | Top filter chips (`All`, `Engage`, `Follow-Up`, `Inbox`, `Someday`) |
| Saved Views          | User filter presets saved in the `todo.txt` menu                    |
| Review               | Daily triage and 5-step Weekly checklist modal                      |
| Backlinks            | Panel showing notes that link to the active note                    |
| Semantic Line Breaks | Sentence-per-line Markdown wrap option                              |
| Home Screen Widget   | Android widget showing Today tasks and reminders                    |
| Android SAF          | Android Storage Access Framework for device folders                 |
| AlarmManager         | Android system service for exact reminder alarms                    |
| GitHub Releases      | Release feed hosting pre-built Android APK files                    |
| GitHub Pages         | Static web hosting target for the web app                           |
| Obtainium            | Open-source Android app updater referenced in setup guides          |
| Syncthing            | Peer-to-peer file sync tool for local folders                       |
| ArcGIS Arcade        | Built-in offline syntax grammar for `arcade` code fences            |
| Catppuccin           | Default light (`Latte`) and dark (`Mocha`) themes                   |
| Markdown             | Lightweight text format using `.md` files                           |
| Prettier             | Code and Markdown formatter run by **Format**                       |
| Workbox              | Web service worker library used for PWA offline caching             |

## Approved Technical Verbs

Use these domain verbs only with their listed meanings.

| Technical Verb | Meaning                                                  |
| :------------- | :------------------------------------------------------- |
| archive        | Move completed tasks from `todo.txt` to `done.txt`       |
| backup         | Export workspace files into `.zip` or `.json` files      |
| debounce       | Delay background scheduling until typing stops           |
| deduplicate    | Skip duplicate alerts or duplicate task entries          |
| drag           | Reorder a list row by holding its drag handle            |
| export         | Write notes or events to HTML, PDF, or calendar          |
| fold           | Collapse a section, heading, or list block               |
| format         | Apply Prettier rules and lint fixes to a note            |
| highlight      | Apply syntax colors to tokens in editor or preview       |
| import         | Pull events from `.ics` files or Android calendars       |
| lint           | Check Markdown syntax rules with `markdownlint`          |
| pin            | Attach a widget, icon, or notification to the UI         |
| reopen         | Restore a completed item to an active state              |
| restore        | Load saved notes or tasks from backups or snapshots      |
| scroll         | Move a panel or strip vertically or horizontally         |
| snooze         | Delay a fired reminder notification                      |
| swipe          | Glide across Android soft keys to type words             |
| sync           | Exchange updated files with a GitHub repository          |
| tag            | Attach `@context`, `+project`, or `#tag` labels          |
| tap            | Activate a button, link, or checkbox by touch or pointer |
| toggle         | Switch an option or checkbox between two states          |
| undo           | Revert the last file or list edit                        |
| unfold         | Expand a folded section, heading, or list block          |

## Disallowed and Preferred Words

Do not use words in the **Disallowed** column outside code spans or exact UI names. Use the **Preferred** word instead.

| Disallowed    | Preferred              | Reason                                       |
| :------------ | :--------------------- | :------------------------------------------- |
| anytime       | at any time            | One-word informal adverb                     |
| cleanly       | (omit)                 | Vague filler modifier                        |
| click         | tap                    | Keep one verb for touch and pointer actions  |
| clicking      | tapping                | Keep one verb for touch and pointer actions  |
| display       | show                   | Keep one approved verb for UI output         |
| displays      | shows                  | Keep one approved verb for UI output         |
| ensure        | make sure              | Unapproved STE verb                          |
| ensures       | makes sure             | Unapproved STE verb                          |
| leverage      | use                    | Business jargon                              |
| leverages     | uses                   | Business jargon                              |
| migrate       | move                   | Keep one approved verb for moving items      |
| migrates      | moves                  | Keep one approved verb for moving items      |
| migrating     | moving                 | Keep one approved verb for moving items      |
| pick          | select                 | Keep one approved verb for choices           |
| picks         | selects                | Keep one approved verb for choices           |
| preserve      | keep                   | Keep one approved verb for retaining data    |
| preserves     | keeps                  | Keep one approved verb for retaining data    |
| preserving    | keeping                | Keep one approved verb for retaining data    |
| purge         | remove                 | Unapproved STE synonym                       |
| purges        | removes                | Unapproved STE synonym                       |
| retain        | keep                   | Keep one approved verb for retaining data    |
| retains       | keeps                  | Keep one approved verb for retaining data    |
| seamlessly    | (omit)                 | Vague marketing modifier                     |
| simply        | (omit)                 | Filler adverb                                |
| surface       | show                   | Keep one approved verb for UI output         |
| surfaces      | shows                  | Keep one approved verb for UI output         |
| surfacing     | showing                | Keep one approved verb for UI output         |
| utilize       | use                    | Keep one approved verb for using tools       |
| utilizes      | uses                   | Keep one approved verb for using tools       |
| via           | with                   | Latin preposition replaced by simple English |
| automatically | (omit or "by default") | Long modifier; use direct phrasing           |
| choose        | select                 | Keep one approved verb for choices           |
| chooses       | selects                | Keep one approved verb for choices           |
| choosing      | selecting              | Keep one approved verb for choices           |
| persist       | save                   | Keep one approved verb for saving data       |
| persists      | saves                  | Keep one approved verb for saving data       |
| persisted     | saved                  | Keep one approved verb for saving data       |
| e.g.          | for example            | Avoid Latin abbreviations                    |
| i.e.          | that is                | Avoid Latin abbreviations                    |
| etc.          | and others             | Avoid Latin abbreviations                    |
