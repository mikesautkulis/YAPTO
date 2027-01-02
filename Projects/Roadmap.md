# Project Architecture & Roadmap

## Overview

YAPTO uses an offline-first plain-text architecture for Android, PWA, and desktop web workflows. All files live directly inside a user-selected folder as a fast notebook, Daily Notes journal, and `todo.txt` organizer.

| Component                         | Responsibility                                                                                                                                | Status |
| :-------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------- | :----- |
| Storage Engine                    | Direct local folder storage (Android SAF and Browser File System Access) plus `.zip` and `.json` backup and restore                           | Active |
| Workbench UI                      | Flat workbench chrome with **Today**, file tree sidebar, open tabs, status line, **Fast Switcher**, and 8-group **Settings**                  | Active |
| Daily Notes, Calendar & Reminders | Rolling date sections, **Previous Days**, **Review**, `.ics` and Android calendar sync, and `@time` alerts                                    | Active |
| Tasks (`todo.txt`) & Quick Add    | `(A)`–`(Z)` priorities, two-line dates, 3 completion modes with **Undo**, clickable tags, Quick Views, and `done.txt`                         | Active |
| Markdown Tooling                  | Prettier + safe `markdownlint` **Format**, compact `Heading` picker, `[[Wiki-Links]]`, `#tags`, admonitions, and `/assets` paste              | Active |
| CSV/TSV & Code Files              | **Table**, **Raw**, and **Split** CSV/TSV views plus highlighted `.log`, `.json`, `.yaml`, `.yml`, `.toml`, `.ini`, `.sql`, and `.sh` editing | Active |
| Offline Spell Check               | Lazy-loaded offline English checking for prose and `todo.txt` titles with custom dictionary words and tap suggestions                         | Active |
| Templates, Snippets & Snapshots   | Folder-only `/Templates` and `/Templates/Snippets` (`{{cursor}}`), `.yapto/snapshots/` recovery, and `.md`/`.txt` **New Note** defaults       | Active |
| Portable Workspace Settings       | Two-way `.yapto/workspace-settings.json` sync for portable settings, themes, custom tags, **Saved Views**, and dictionary words               | Active |
| Cloud Sync                        | Two-way **GitHub** repository sync with 3-way conflict guards, diff resolution, and Device Flow sign-in fallback                              | Active |
| Theme Engine                      | 20 OLED-ready themes (**Catppuccin** defaults), **Follow System** switch, font scaling, `prefers-reduced-motion`, and `>= 4.5:1` contrast     | Active |

## Completed Capabilities

### Storage, Sync, and Recovery

- [x] Built direct device folder storage (Android SAF and File System Access) with single-pass `ContentResolver` reads and `.zip`/`.json` backups.
- [x] Added two-way **GitHub** sync with Split/Unified/Merged diffs, exact OAuth origin checks, popup close polling, and Device Flow fallback.
- [x] Added Syncthing `.sync-conflict-*` recovery, HTML/PDF exports, and offline `.yapto/snapshots/` diffs.
- [x] Synced portable settings, custom dictionary words, tags, and **Saved Views** in `.yapto/workspace-settings.json` with conflict-safe merges.
- [x] Hardened SAF folder refreshes, root-scoped imports, sync locks, sequential conflict queues, and concurrent-edit merges with unit tests.

### Editor, File Types, and Knowledge Links

- [x] Built Markdown editing with swipe typing, predictive text, structural fold chevrons, `2rem` nested list indents, and `1.15rem` checkboxes.
- [x] Isolated standard `.txt` notes from Markdown syntax colors, folding, linting, preview panes, TOC, Backlinks, and Markdown buttons.
- [x] Added offline **ArcGIS Arcade**, **CSV**, **TSV**, and **Log** grammars plus lazy **Python**, **SQL**, **JSON**, **JS/TS**, **HTML**, **CSS**, **XML/SVG**, **YAML**, **TOML**, **INI**, and **Bash/Shell**.
- [x] Added `.csv` and `.tsv` **Table**, **Raw**, and desktop **Split** views with editing, row/column tools, delimiters, search, numeric sorting, CSV export, and Markdown table copy.
- [x] Added 8-color **Rainbow** and 6-color **Theme Syntax** CSV palettes with **CSV Highlight Mode** options.
- [x] Expanded folder, backup, sync, and **New File** support to `.tsv`, `.log`, `.json`, `.yaml`, `.yml`, `.toml`, `.ini`, `.sql`, and `.sh`. Default **New Note** extensions stay at `.md` and `.txt`.
- [x] Added lazy offline `nspell` English spell check across Markdown, Daily Notes, `.txt`, and `todo.txt` titles with tap suggestions and custom dictionary controls.
- [x] Added **Format** (Prettier, safe `markdownlint` fixes, **Semantic Line Breaks**), `/Templates`, `/Templates/Snippets`, and clipboard/drop image saves into `/assets`.
- [x] Added `[[Note#Heading]]`, `[[#Heading]]`, and `[Label](Note.md#Heading)` jumps, `tag:`/`path:`/`heading:`/`"phrase"`/`-exclude` search, and 50-step **Back**/**Forward** history. Added optional **Unlinked Mentions** (off by default) with one-tap **Link**.

### Daily Notes, Today Agenda, and Tasks

- [x] Built single-column **Today** with **Calendar**, `@time` **Reminders**, Daily checklist, **Overdue Tasks**, **Due & Surfacing Today**, **Inbox**, **Previous Days**, and **Completed Today**.
- [x] Added rolling 7-day strip counts, day jumps, one-tap and drag rescheduling (`due:`/`t:`), **Order**, and **1D/3D/7D** date ranges.
- [x] Added **Reminder Timing** menus (`− Early`, `+ Postpone`, custom offsets) with `AlarmManager` alerts, quiet hours, snoozes, `.ics`/Android calendar import, and **Send to Calendar**.
- [x] Built `todo.txt` and `done.txt` with `(A)`–`(Z)` priorities, two-line dates, and cursor-free checkboxes (**In place**, **Move to bottom**, **Auto-archive** with `rec:` repeats). Added bulk **Select**, **Quick Views**, **Saved Views**, **Clarify Inbox**, **To Daily**, and **To Todo**.
- [x] Added natural-language date parsing (`tomorrow`, `next mon`, `in 3d`, `start fri`, `eom`) with live previews and **Keep text** toggles across Quick Add and Inbox capture.
- [x] Rebuilt **Review** with **Daily** triage (**Finish**, **Keep**, **Move**; excludes `[<]`), a 5-step **Weekly** checklist, and automatic `[<]` migration to `todo.txt`.

### Themes, Settings, Android, and Quality

- [x] Rebuilt Settings into eight focused groups (**Look**, **Editor**, **Tasks**, **Daily**, **Capture**, **Sync**, **Files**, **About**). Added phone drill-down navigation, a desktop sidebar, live status summaries, and legacy aliases.
- [x] Built 20 dark and light themes (**Catppuccin** defaults), **Follow System**, borderless chips, `prefers-reduced-motion`, 2px accent focus outlines, and 44px mobile touch targets.
- [x] Standardized popup dialogs on shared modal frames with `Escape` closing, inline errors, and retap-to-close menus.
- [x] Added native Android **Quick Settings Tile** (`Quick Add`), **Share to YAPTO**, notification capture, `48×48` line-art icons, cleanup-only APK `sw.js`, and signed **GitHub Releases** APKs. Removed the old home screen widget.
- [x] Matched the closed **Quick Add** bottom bar button to inactive tabs so only active screens highlight.
- [x] Added root `CHANGELOG.md`, in-app **What's New** highlights, **Full Changelog**, Prettier, `markdownlint`, and ASD-STE100 checks.
- [x] Split large editor, agenda, task, Settings, and workspace modules into focused units with unit tests. Added visible-range decorations, 14-day Daily Notes folding, and 6,000-entry LRU caches.

- [x] Added top-bar **Undo**, **Redo**, **Find & Replace**, and desktop cursor `Ln:Col` status for `.log`, `.json`, `.yaml`, `.yml`, `.toml`, `.ini`, `.sql`, and `.sh` files.
- [x] Added `/` slash commands (headings, checklists, admonitions, tables, dates, templates) in Markdown and Daily Notes.
- [x] Added Markdown table `Tab`/`Shift+Tab` cell navigation, auto-append row, column alignment cycling, and row insertion.
- [x] Added bounded row paging (**Show more** / **Show all**) for CSV/TSV tables and pauseable syntax colors for large code and log files.
- [x] Removed duplicate test blocks and extracted focused theme, slash-command, table, and large-file guard modules with unit tests.
- [x] Isolated startup chunks from eager linter and grammar preloads, scoped typing checks to active lines, and trimmed install precache size.
- [x] Aligned Settings subheadings across all eight categories, separated Capture tray, tile, and PWA groups, added dense desktop grids, and compacted toolbar editors.

## Upcoming Roadmap

### Later

- [ ] **Ongoing Module Splits and Device Checks**
  - Continue splitting the largest editor, workspace, file browser, storage, task, and agenda modules into smaller units.
  - Run periodic real-device mobile keyboard and viewport checks as new views ship.

See [[Quick-Start]] (or **Settings → About → Read Quick Start**) for everyday syntax and shortcuts.
