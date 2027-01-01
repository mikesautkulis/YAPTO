# Project Architecture & Roadmap

## Overview

YAPTO uses an offline-first plain-text architecture for Android, PWA, and desktop web workflows. All notes live directly inside a user-chosen folder as a fast notebook, Daily Notes journal, and `todo.txt` organizer.

| Component                         | Responsibility                                                                                                        | Status |
| :-------------------------------- | :-------------------------------------------------------------------------------------------------------------------- | :----- |
| Storage Engine                    | Direct local folder storage (Android SAF and Browser File System Access) plus `.zip` and `.json` backup and restore   | Active |
| Workbench UI                      | Flat workbench chrome with **Today** agenda tab, file tree sidebar, open tabs, status line, and **Fast Switcher**     | Active |
| Daily Notes, Calendar & Reminders | Rolling date sections, **Previous Days**, **Review**, `.ics` and Android calendar sync, and `@time` alerts            | Active |
| Tasks (`todo.txt`) & Quick Add    | `(A)`–`(Z)` priorities, two-line dates, 3 completion modes with **Undo**, clickable tags, Quick Views, and `done.txt` | Active |
| Markdown Tooling                  | Prettier + safe `markdownlint` **Format**, compact `Heading` picker, `[[Wiki-Links]]`, `#tags`, and admonitions       | Active |
| Templates, Snippets & Snapshots   | Folder-only `/Templates` and `/Templates/Snippets` (`{{cursor}}`), `.yapto/snapshots/` recovery, and `/assets`        | Active |
| Cloud Sync                        | Two-way **GitHub** repository sync with 3-way conflict guards and diff resolution                                     | Active |
| Theme & Settings Engine           | 20 OLED-ready themes (**Catppuccin** defaults), **Follow System** switch, font scaling, and searchable Settings       | Active |

## Completed Phases (Phases 1–4)

- [x] **Core Storage, Sync, and Recovery**
  - Built direct device folder storage (Android SAF and File System Access) with `.zip` and `.json` backups.
  - Added two-way **GitHub** sync with Split/Unified/Merged diffs, Syncthing `.sync-conflict-*` recovery, HTML/PDF exports, and offline `.yapto/snapshots/` diffs.
- [x] **Themes, Contrast, and Syntax Parity**
  - Built 20 dark and light themes (**Catppuccin** defaults) with **Follow System** switching and `>= 4.5:1` contrast.
  - Added borderless flat-tint chips and three-part checkbox colors without link underlines or spellcheck lines.
- [x] **Markdown Editor and Templates**
  - Added Android swipe typing, predictive text, prose-only spell check, and structural fold chevrons (headings, lists, code blocks, quotes, tables).
  - Added lazy code highlighting (**ArcGIS Arcade** offline), **Semantic Line Breaks**, unified **Format**, `/Templates`, `/Templates/Snippets`, and **Fast Switcher** search.
- [x] **Tasks (`todo.txt` and `done.txt`)**
  - Added cursor-free checkboxes (**In place**, **Move to bottom**, **Auto-archive** with `rec:` repeats and **Undo**), two-line dates, and canonical trailing tags.
  - Added bulk **Select** triage, clickable `+project`/`@context` filters, **Quick Views**, **Saved Views**, **To Daily**, **To Todo**, and `x Date` sorting.
- [x] **Android Native, Quick Tile, and CI Releases**
  - Added edge-to-edge safe areas, back-stack dismissal, cleanup-only APK `sw.js`, `LOAD_NO_CACHE`, and `versionCode` WebView cache flushes.
  - Added **Quick Settings Tile** capture, **Share to YAPTO**, notification capture, `48×48` line-art launcher icons, and signed **GitHub Releases** APKs.
- [x] **Daily Notes, Calendars, and Reminders**
  - Added rolling date headings (`done/total`), `.ics` and Android calendar import (`@09:30-10:15` or bullets), and **Send to Calendar**.
  - Added `@time` ranges, stacked `-`/`+` offsets, `AlarmManager` alerts, custom snoozes, quiet hours, **Today**, **Previous Days**, and **Review**.
- [x] **Performance and Architecture**
  - Split `App.tsx` into domain hooks and `workspace/` shell modules, and switched SAF reads to single-pass `ContentResolver` cursors.
  - Scoped editor decorations to `view.visibleRanges`, folded sections older than 14 days, added 6,000-entry LRU caches, and lazy-loaded modules.

## Recent Milestones

### Phase 5: Plain-Text Stability and Polish

- [x] Isolated `.txt` notes from Markdown scaffolding, syntax colors, folding, linting, preview panes, and Markdown buttons.
- [x] Hid empty **Today** sections, helper bars, and zero-issue lint badges until items, calendars, or warnings exist.
- [x] Hardened Android SAF refreshes, root-scoped imports, GitHub sync locks, sequential conflict queues, and concurrent-edit merges with unit tests.

### Phase 6: Flow Clarity and Daily GTD Rhythm

- [x] Unified capture rules across **Inbox item**, **Quick Capture**, and **Share to YAPTO** (`YYYY-MM-DD` dates, optional `due:today`, **`Save to Inbox`**).
- [x] Added **Quick View** counts (`computeQuickViewCounts`), hints, and the cursor-free **Clarify Inbox** bar (`A`–`Z`, `due:today`, `t:today`).
- [x] Rebuilt **Review** with **Daily** groups (**Finish**, **Keep**, **Move**; excludes `[<]`) and a 5-step **Weekly** checklist.
- [x] Enabled **Auto-migrate `[<]` scheduled items to `todo.txt`** with duplicate checks and **Undo**.
- [x] Set desktop Markdown files to open in Source mode (**Source → Preview → Split → Source**).
- [x] Scaled nested list indents to `2rem` in preview/exports and unified checkboxes at `1.15rem`.
- [x] Fixed live `@time` highlighting order, added **Today → Inbox**, and converted **Today** into one column with **Order** and Settings controls.
- [x] **Today Reminder Timing Menu and Menu Retap Fix**
  - Mirrored **Early alerts (`−`)** (`-5m`, `-15m`, `-30m`, `-1h`, `-1d`) and **Postpone (`+`)** (`+5m`, `+15m`, `+30m`, `+1h`, `Tomorrow`) grids.
  - Removed separate date and time inputs and added a **Custom offset** bar (`1–999`, `m`/`h`/`d`, **`− Early`**, **`+ Postpone`**) with **Undo**.
  - Fixed retap-to-close on **Reminder Timing**, **Today Section Order**, **Checkbox Status & Admonition**, and **Heading Level** menus.
- [x] Expanded mobile **Today** buttons (**Inbox**, **Daily**, **.ics**, **Order**) to equal full-width targets with 14px text and 16px icons under 640px.
- [x] **Mobile Touch Targets, Accessibility, and Today Modular Split**
  - Raised mobile **Today** date arrows, **Today** jump, and **1D/3D/7D** controls to 44px targets with truncation safety for large system fonts.
  - Added `prefers-reduced-motion` rules, unified 2px accent focus outlines, and deduplicated preview `text-size-adjust` stylesheet rules.
  - Raised mobile touch targets in the Daily Notes jump strip, tag navigator, and Android top bar.
  - Split **Today** view into focused header bar and row renderer modules to keep maintenance simple and safe.

- [x] **Code Modularization, OAuth Hardening, and Targeted Unit Tests**
  - Hardened **GitHub** browser OAuth with exact origin checks, popup close polling, and a timeout.
  - Added a one-tap Device Flow fallback when strict mobile browsers block or close the popup.
  - Split `CodeMirrorMarkdown`, `dailyNotes`, `TodoView`, `MarkdownEditor`, and `DesktopWorkspace` into focused submodules while keeping all public APIs intact.
  - Added targeted unit tests for OAuth origin checks, editor range helpers, daily notes logic, and workspace tree building.

- [x] **Codebase Tidy, Dialog Unification, and Expanded Tests**
  - Removed unused asset screenshots and stale lockfiles from the bundle.
  - Standardized popup dialogs with shared `ModalShell` frames, `Escape` closing, inline errors, and `focus-visible` accent rings.
  - Split `TodayView`, `useTodayAgendaActions`, `CodeMirrorTodo`, and Settings toolbar controls into focused submodules.
  - Added unit tests for error helpers, filename formats, Markdown placement rules, **Today** section order, and search matching.

- [x] **Built-In Offline Spell Check and Custom Dictionary**
  - Added lazy-loaded offline `nspell` English checking with red wavy underlines while keeping swipe typing active on Android and mobile browsers.
  - Checked prose in Markdown, Daily Notes, `.txt` notes, and `todo.txt` task titles, while skipping code, links, URLs, and tags.
  - Added a tap suggestion menu with replacements, **Add to dictionary**, **Ignore in note**, Settings switches, and custom dictionary management.
  - Added unit tests covering syntax exclusions, normalization, dictionary lookups, and spelling suggestions.

- [x] **Portable Settings Sync, Search Operators, Heading Links, and Image Paste**
  - Synced portable settings, custom dictionary words, tags, and **Saved Views** in `.yapto/workspace-settings.json` with conflict-safe merges across folder refreshes.
  - Added `tag:`, `path:`, `heading:`, `"phrase"`, and `-exclude` search operators, pinned-first **Quick Switcher** ranking, and a 50-step **Back** / **Forward** history stack (`Alt+Left` / `Alt+Right`).
  - Enabled `[[Note#Heading]]`, `[[#Heading]]`, and `[Label](Note.md#Heading)` heading jumps plus collapsible **Unlinked Mentions** with one-tap **Link** conversion.
  - Added clipboard image paste and drag-and-drop into `/assets` with timestamped filenames and `.txt` safety guards.
  - Added unit tests for portable settings merging, navigation history bounds, search operators, heading resolution, unlinked mentions, and attachment filenames.

- [x] **Changelog and In-App What's New Viewer**
  - Added root `CHANGELOG.md` and top documentation links in `README.md` with Prettier, `markdownlint`, and ASD-STE100 validation.
  - Added an inline **What's New** highlight card with a single **Full Changelog** trigger inside **Settings → About YAPTO** parsed from `CHANGELOG.md`.
  - Added unit tests covering changelog parsing, `Unreleased` fallback behavior, and highlight limits.

- [x] **Phase 3: Natural-Language Dates and 7-Day Task Planning**
  - Added natural date parsing (`tomorrow`, `next mon`, `in 3d`, `this weekend`, `eom`, `jan 15`) into `due:` tags across Quick Add and Inbox capture. Mapped `start` phrases to `t:` with a **Keep text** toggle.
  - Added an interactive 7-day strip inside **Today** showing active daily counts, day selection, and one-tap or drag rescheduling for `due:` and `t:` dates with **Undo**.
  - Added unit tests covering natural-language date safety guards, Quick Add opt-outs, 7-day strip counts, and task rescheduling.

- [x] **Phase 4: Quick Settings Tile and Widget Removal**
  - Removed the Android widget code, XML layouts, background snapshot sync, and obsolete Settings controls.
  - Added a native Android **Quick Settings Tile** (`Quick Add`) that unlocks the device and opens compact note or inbox capture.
  - Added an **Add Quick Settings Tile** button (`StatusBarManager.requestAddTileService` on Android 13+) and a 3-step manual guide in Settings.

- [x] **CSV Table Editor and Syntax Colors**
  - Added `.csv` file support across local folders, `.zip`/`.json` backups, two-way **GitHub** sync, and **New File** creation.
  - Added **Table**, **Raw**, and desktop **Split** views with delimiter choice, header toggle, search, and numeric sorting. Added row and column actions with **Undo**, CSV export, and Markdown table copy.
  - Added **CSV Highlight Mode** (**Columns & Header**, **Columns Only**, **Header Only**) for raw `.csv` files and fenced `csv`/`tsv` blocks. Added **CSV Color Palette** (**Rainbow** 8-color default or **Theme Syntax** 6-color).
  - Matched the closed **Quick Add** bottom bar button to inactive tabs so only active screens highlight.
  - Added unit tests covering CSV parsing, serialization, sorting, Markdown export, rainbow and theme palettes, and isolation guards.

- [x] **Settings Flow Redesign**
  - Replaced nested accordions with eight focused groups (**Look**, **Editor**, **Tasks**, **Daily**, **Capture**, **Sync**, **Files**, **About**).
  - Added a drill-down category list on phones with device back navigation and a persistent sidebar on desktop.
  - Moved helper bar editors next to their related features and kept live status summaries on each category row.
  - Added unit tests covering the eight categories, legacy deep-link aliases, and sub-section search matching.

- [x] **Plain-Text File Types and Syntax Highlighting**
  - Expanded folder, backup, sync, and **New File** support to `.tsv`, `.log`, `.json`, `.yaml`, `.yml`, `.toml`, `.ini`, `.sql`, and `.sh`.
  - Restricted default **New Note** extensions to `.md` and `.txt`, and normalized legacy `.csv` defaults back to `.md`.
  - Added offline **Log** and lazy **TOML** and **INI** grammars for both standalone files and Markdown fenced code blocks.
  - Added unit tests covering extension guards, blank starters, backup preservation, and syntax token output.

### Upcoming Roadmap

- [ ] **Phase 2: Lightweight Editor Commands and Table Helpers**
  - Add a `/` command menu for headings, checklists, callouts, templates, and date chips.
  - Add compact Markdown table insertion and cell navigation helpers.

See [[Quick-Start]] (or **Settings → About → Read Quick Start**) for everyday syntax and shortcuts.
