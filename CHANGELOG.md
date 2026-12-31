# Changelog

All notable changes to **Yet Another PlainText Organizer (YAPTO)** live in this document. Release dates use ISO `YYYY-MM-DD` format, and pre-release APK builds track `v1.0.0-pre.N` on **GitHub Releases**.

## [Unreleased]

### Added

- **Changelog & What's New**: Added root `CHANGELOG.md`, an inline **What's New** highlight card, and an in-app **Changelog** reader inside **Settings → About YAPTO**.
- **Portable Workspace Settings**: Added two-way `.yapto/workspace-settings.json` sync for portable settings, custom dictionary words, tags, and **Saved Views** across desktop, web, and Android folders.
- **Deep Search & History**: Added `tag:`, `path:`, `heading:`, `"phrase"`, and `-exclude` filters with pinned-first **Quick Switcher** ranking. Added 50-step **Back** / **Forward** navigation (`Alt+Left` / `Alt+Right`).
- **Heading Links & Unlinked Mentions**: Enabled `[[Note#Heading]]`, `[[#Heading]]`, and `[Label](Note.md#Heading)` jumps. Added collapsible **Unlinked Mentions** under **Backlinks** with one-tap **Link** conversion.
- **Direct Image Paste & Drop**: Added clipboard image paste and drag-and-drop into `/assets` for Markdown notes with timestamped filenames and `.txt` protection.
- **Offline Spell Check**: Added lazy-loaded English `nspell` spell checking across Markdown, Daily Notes, `.txt`, and `todo.txt` titles. Includes tap suggestions and a custom dictionary.

### Changed

- **Unified Dialog Chrome**: Standardized popup dialogs on shared modal frames, consistent `Escape` closing, inline errors, and `focus-visible` accent outlines.
- **Bundle & Module Cleanup**: Removed unused public screenshots and split large editor, agenda, and Settings modules into focused parts with unit tests.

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
