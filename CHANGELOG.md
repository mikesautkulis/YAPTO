# Changelog

All notable changes to **Yet Another PlainText Organizer (YAPTO)** live in this document. Release dates use ISO `YYYY-MM-DD` format, and pre-release APK builds track `v1.0.0-pre.N` on **GitHub Releases**.

## [Unreleased]

### Added

- **Code & Log Find, Replace, and Undo**: Added top-bar **Undo**, **Redo**, **Find & Replace**, and cursor status for `.log`, `.json`, `.yaml`, `.yml`, `.toml`, `.ini`, `.sql`, and `.sh`.
- **Slash Commands & Markdown Table Helpers**: Added `/` menu insertions (headings, checklists, admonitions, tables, dates, templates) in Markdown notes. Added `Tab`/`Shift+Tab` table cell jumps, row insertion, and column alignment cycling.
- **Large-File Performance Guards**: Added 200-row table paging (**Show more** / **Show all**) for CSV/TSV files and pauseable syntax colors for large code and log files.
- **Plain-Text File Types & Highlighting**: Added `.tsv`, `.log`, `.json`, `.yaml`, `.yml`, `.toml`, `.ini`, `.sql`, and `.sh` across folders, backups, sync, and **New File**. Added offline **Log** plus lazy **TOML** and **INI** grammars for standalone files and fenced code blocks. Removed `.csv` from default **New Note** extensions so only `.md` and `.txt` appear.
- **CSV Files & Syntax Colors**: Added `.csv` file support in folders, backups, **GitHub** sync, and **New File**. Added **Table**, **Raw**, and desktop **Split** views with editing, row/column tools, delimiter choice, search, and sorting. Includes **Export**, **Copy MD**, **CSV Highlight Mode**, and **CSV Color Palette** (**Rainbow** 8-color default or **Theme Syntax**).
- **Android Quick Settings Tile**: Added a native `Quick Add` tile that unlocks the device and opens compact note or inbox capture. Added an **Add Quick Settings Tile** button and 3-step guide in **Settings → Capture**.
- **Natural-Language Task Dates**: Resolved phrases such as `tomorrow`, `next mon`, `in 3d`, and `start ...` into `due:` and `t:` tags across Quick Add and Inbox capture. Includes a live preview and **Keep text** toggle.
- **Interactive 7-Day Today Strip**: Added a rolling 7-day strip inside **Today** showing daily open counts and day navigation. Supports one-tap or drag rescheduling (`due:` or `t:`) with **Undo**.
- **Changelog & What's New**: Added root `CHANGELOG.md`, an inline **What's New** highlight card, and **Full Changelog** inside **Settings → About**.
- **Portable Workspace Settings**: Added two-way `.yapto/workspace-settings.json` sync for portable settings, custom dictionary words, tags, and **Saved Views** across desktop, web, and Android folders.
- **Deep Search & History**: Added `tag:`, `path:`, `heading:`, `"phrase"`, and `-exclude` filters with pinned-first **Quick Switcher** ranking. Added 50-step **Back** / **Forward** navigation (`Alt+Left` / `Alt+Right`).
- **Heading Links & Unlinked Mentions**: Enabled `[[Note#Heading]]`, `[[#Heading]]`, and `[Label](Note.md#Heading)` jumps. Added collapsible **Unlinked Mentions** under **Backlinks** with one-tap **Link** conversion.
- **Direct Image Paste & Drop**: Added clipboard image paste and drag-and-drop into `/assets` for Markdown notes with timestamped filenames and `.txt` protection.
- **Offline Spell Check**: Added lazy-loaded English `nspell` spell checking across Markdown, Daily Notes, `.txt`, and `todo.txt` titles. Includes tap suggestions and a custom dictionary.

### Changed

- **Unlinked Mentions Setting**: Added **Show Unlinked Mentions** (off by default) under **Settings → Editor → View & Cursor** so Backlinks hides unlinked scans until enabled.
- **Settings Subheadings and Dense Layout**: Split **Capture** into **Notification Tray Capture**, **Android Tile & Home Shortcuts**, and **Install App (PWA)**. Added missing subheadings in **Tasks**, **Daily**, and **Files**, widened the desktop pane with multi-column grids, compacted toolbar lists, and synced Settings search labels.
- **Startup, Editor Speed, and Cache Size**: Isolated bundler preloads and kept heavy tools lazy so startup loads faster and the install cache stays small. Scoped slash menus, table jumps, spell check tags, and debounced saves to active lines or visible ranges.
- **Roadmap Scope & Test Hygiene**: Removed superseded **Next** roadmap items, removed duplicate test blocks, and extracted focused editor theme and helper modules.
- **Settings Navigation Flow**: Reorganized Settings into eight focused groups (**Look**, **Editor**, **Tasks**, **Daily**, **Capture**, **Sync**, **Files**, **About**). Added a phone drill-down list, desktop sidebar, live status summaries, and legacy aliases.
- **Bottom Bar Quick Add**: Matched the closed **Quick Add** button to inactive navigation tabs; solid accent fill shows only while open.
- **Unified Dialog Chrome**: Standardized popup dialogs on shared modal frames, consistent `Escape` closing, inline errors, and `focus-visible` accent outlines.
- **Bundle & Module Cleanup**: Removed unused public screenshots and split large editor, agenda, and Settings modules into focused parts with unit tests.

### Removed

- **Android Home Screen Widget**: Removed the old widget, snapshot sync bridge, XML layouts, and obsolete widget Settings options. Old JSON backup keys stay ignored safely on load.

## [1.0.0] — Milestone Baseline

### Added

- **Unified Today Agenda & Review**: Added a single-column **Today** screen with **Calendar**, `@time` **Reminders**, checklists, **Overdue Tasks**, **Due & Surfacing Today**, **Inbox**, **Previous Days**, and **Completed Today**. Added **Order**, **1D/3D/7D** ranges, clock menus (`− Early`, `+ Postpone`), **Clarify Inbox**, and **Review**.
- **Reminders & Calendars**: Added `@1300`, `@13:00`, `@1:00PM`, ranges, signed offsets, `AlarmManager` alerts, and **Snooze**. Added `.ics` and Android calendar **Import** plus **Send to Calendar**.
- **Tasks (`todo.txt` & `done.txt`)**: Added `(A)`–`(Z)` priorities, `due:`, `t:`, `rec:`, `h:1`, and two-line dates. Added cursor-free checkboxes (**In place**, **Move to bottom**, **Auto-archive**), **Quick Views**, **Saved Views**, **Select**, **To Daily**, and **To Todo**.
- **Markdown Notebook & Templates**: Added CodeMirror editing, swipe typing support, folding, `2rem` nested list indents, and inline admonitions. Added `/Templates`, `/Templates/Snippets`, **ArcGIS Arcade**, 10 lazy grammars, **Format**, and **Semantic Line Breaks**.
- **Storage, Snapshots & GitHub Sync**: Added Android SAF and Browser folder links, **GitHub** two-way sync diffs, and Device Flow sign-in. Added `.yapto/snapshots/`, `.zip`/`.json` backups, and HTML/PDF **Export**.
- **PWA, Widget & Launcher Icons**: Added offline PWA `+` Quick Add, lock-screen capture, **Share to YAPTO**, and the **Home Screen Widget**. Added adaptive line-art icons and signed **Obtainium** APK releases.
- **Themes & Accessible Controls**: Added 20 dark and light themes (**Catppuccin** defaults), **Follow System**, and `>= 4.5:1` contrast. Added searchable Settings, `prefers-reduced-motion`, and 44px mobile touch targets.

### Changed

- **Pure `.txt` Isolation**: Kept standard `.txt` notes free of Markdown syntax colors, folding, linting, preview panes, TOC, Backlinks, and Markdown toolbar buttons.
- **Desktop Reading Default**: Opened Markdown files in Source mode on desktop with clean `Source → Preview → Split → Source` cycling.
- **Incremental Performance**: Scoped editor decorations to visible lines, folded Daily Notes past 14 days, and added LRU caches. Moved heavy panels to on-demand bundles.

### Fixed

- **Android SAF & Sync Safety**: Hardened SAF folder refreshes, root-scoped template imports, **GitHub** sync locks, and sequential conflict queues. Added cleanup-only APK service workers (`LOAD_NO_CACHE`) across app upgrades.
- **Menu Retap & Focus Behavior**: Fixed retap-to-close on **Reminder Timing**, **Order**, checkbox status, and heading menus. Expanded unit test coverage across links, search, OAuth, and tasks.
