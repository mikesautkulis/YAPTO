# <img src="public/yapto-icon.svg" alt="Yet Another PlainText Organizer (YAPTO) icon" width="32" height="32" align="absmiddle" /> Yet Another PlainText Organizer (YAPTO)

> **AI Summary** — Complete guide for **Yet Another PlainText Organizer (YAPTO)**. Covers **Today**, Markdown, Daily Notes, calendars, `@time` alerts, `todo.txt`, templates, snapshots, quick capture, storage, and GitHub sync.

YAPTO is an offline-first Markdown notebook, Daily Notes journal, and `todo.txt` organizer. It works fast for one-handed phone use and split-pane desktop work. Notes stay as standard plain-text files (`.md`, `.txt`, `.csv`, `.tsv`, `.log`, `.json`, `.yaml`, `.yml`, `.toml`, `.ini`, `.sql`, `.sh`) for Syncthing or GitHub sync.

Read the [Quick Start](Quick-Start.md), [Changelog](CHANGELOG.md), [Roadmap](Projects/Roadmap.md), or [License](LICENSE).

## Philosophy: Everyday Organizer, Not a Second Brain

YAPTO treats notes as ordinary plain-text files rather than a "second brain" graph or property database:

- **Fast daily work**: Capture notes in one tap, log `daily-notes.md` with `@time` alarms, and track `todo.txt`. Store templates in `/Templates` and local backups in `.yapto/snapshots/`.
- **Zero PKM overhead**: YAPTO has no node graphs, YAML queries, or hidden databases. Use `[[Wiki-Links]]`, `#tags`, and **Backlinks** to connect related notes.

## Feature Overview

### Unified Today Agenda

- **Views and Single-Column Order**: Open **Today** from the Bottom Nav, Desktop sidebar, **Fast Switcher**, PWA shortcuts, or **Default Screen on Launch**. **Today** shows sections in one column on mobile and desktop:
  - **Calendar** (from Android calendars or `.ics` files)
  - `@time` **Reminders**
  - **Today's Daily Checklist** (`###` subheadings kept)
  - **Overdue Tasks** and **Due & Surfacing Today** (`due:` or `t:` dates)
  - **Inbox** (active `todo.txt` tasks without priority, not in Overdue or Due Today)
  - **Previous Days**
  - **Completed Today** (always anchored last)
- **7-Day Strip, Order, and Date Range**: Use the 7-day strip below the **Today** header to view counts or jump to any day. Tap a task calendar icon (or drag on desktop) to move `due:` or `t:` dates with **Undo**. Tap **Order** in the header (or open **Settings → Daily → Format & Template**) to reorder the 7 headings. Tap **1D**, **3D**, or **7D** in the header for a temporary range without changing **Default Agenda Horizon**. Tap the date heading to select a start date. On mobile screens under 640px, the date arrows, **Today** jump, and **1D/3D/7D** buttons use 44px touch targets. Empty sections stay hidden.
- **Triage and Inline Editing**: Check off `todo.txt` tasks (**In place**, **Move to bottom**, or **Auto-archive**) with `rec:` repeats. Toggle Daily Notes checkboxes (`[ ]`, `[x]`, `[/]`, `[>]`, `[<]`) and drag items inside their `###` subheading. Tap **Edit** on tasks, **Inbox** tasks, `@time` reminders, or checklist items to edit inline with **Undo**. Tap **Inbox item** (`YYYY-MM-DD`, optional `due:today`) or **Daily item** to add entries. Quick Add and Inbox capture parse `tomorrow`, `next mon`, `in 3d`, and `start fri` into `due:` and `t:` tags. Tap **Keep text** to leave text literal. On mobile screens under 640px, the full-width action bar spaces **Inbox**, **Daily**, **.ics**, and **Order** equally with 14px text and 16px icons.
- **Reminder Timing Menu**: Tap the clock icon on any `@time` row (tap an open menu button again to close it).
  - Toggle or clear **Early alerts (`−`)** (`-5m`, `-15m`, `-30m`, `-1h`, `-1d`, `Clear`).
  - Tap **Postpone (`+`)** (`+5m`, `+15m`, `+30m`, `+1h`, `Tomorrow`).
  - Enter a custom `m`/`h`/`d` amount and tap **`− Early`** or **`+ Postpone`**.
  - Edits update `@time` and `@YYYYMMDD` directly in `daily-notes.md` with **Undo**. Notification **Snooze** stays on fired alerts.
- **Calendar, Previous Days, and Review**: Tap Android calendar rows to open events in your device calendar (`.ics` entries show a notice). Copy events to `daily-notes.md` (`Daily`) or `todo.txt` (`ToDo`) with **Undo**. **Previous Days** supports subheading drag reorder, inline **Edit**, source jumps, and the checkbox + `▾` split menu. Marking `[<]` **Scheduled** opens the `todo.txt` export dialog, or moves silently when **Auto-migrate `[<]` scheduled items to `todo.txt`** runs. Tap **Review** for **Daily** triage (**Finish**, **Keep**, **Move**; excludes `[<]`) or the **Weekly** checklist.

### Markdown Notebook, Templates, and Formatting

- **Editing and Pure `.txt` Isolation**: Type with Android swipe typing, predictive text, built-in offline spell check, fold chevrons, and Find & Replace. Standard `.txt` files (outside `todo.txt` and `done.txt`) skip `markdownlint`, syntax colors, folding, preview panes, TOC, Backlinks, and Markdown buttons. Line tools stay dim until you place a cursor.
- **Offline Spell Check and Custom Dictionary**: Check English spelling offline in Markdown, Daily Notes, `.txt` files, and `todo.txt` task titles. Code blocks, links, URLs, `@time` lines, and tags stay skipped. Tap any underlined word to select suggestions, run **Add to dictionary**, or tap **Ignore in note**. Toggle **Offline Spell Check**, toggle **Check `todo.txt` Task Titles**, and edit saved words under **Settings → Editor**.
- **Supported Fenced Code and File Languages**: Offline colors cover **ArcGIS Arcade**, **CSV**, **TSV**, and **Log** (`.log`). Lazy grammars cover **Python**, **SQL** (`.sql`), **JSON** (`.json`), **JS/TS**, **HTML**, **CSS/SCSS**, and **XML/SVG**. They also cover **YAML** (`.yaml`, `.yml`), **TOML** (`.toml`), **INI** (`.ini`, `.cfg`, `.conf`, `.properties`, `.env`), and **Bash/Shell** (`.sh`). Preview blocks show language headers and **Copy** buttons. Opening `.log`, `.json`, `.yaml`, `.yml`, `.toml`, `.ini`, `.sql`, or `.sh` opens a highlighted editor with **Undo**, **Redo**, **Find & Replace**, and cursor status. Colors stay off for large files, with a one-tap toggle.
- **Slash Commands and Table Helpers**: Type `/` at line start or after a space in Markdown notes to insert headings, checklists, admonitions, tables, dates, or templates. Inside Markdown tables, press `Tab` or `Shift+Tab` to move across cells or add a row. Use the `/` menu inside a table to insert a row below or cycle column alignment. Slash commands skip code blocks, `.txt`, CSV/TSV, and code files.
- **CSV and TSV Table Editor**: Open `.csv` and `.tsv` files in **Table**, **Raw**, or desktop **Split** view. Edit cells inline, and add or delete rows and columns with **Undo**. Select delimiters (comma, semicolon, tab), toggle header row, search, and sort numbers or text. Large tables page 200 rows at a time with **Show more** and **Show all** while search and sort inspect all rows. Raw `.csv`/`.tsv` files and fenced `csv`/`tsv` blocks use 8 **Rainbow** column colors by default. Set **CSV Highlight Mode** and **CSV Color Palette** (**Rainbow** or **Theme Syntax**) in **Settings → Editor**. Export `.csv` or copy a Markdown table. Default **New Note** extensions offer only `.md` and `.txt`. Type an explicit extension (such as `budget.csv` or `audit.log`) in **New File** to create other types.
- **Checkboxes and Admonitions**: Track `[ ]`, `[x]`, `[/]`, `[>]`, `[<]`, and `[-]` states with bold glyphs and zero underlines or spellcheck lines. In preview and HTML/PDF exports, checkboxes use a `1.15rem` square (`4px` corners). Tap the checkbox area to toggle `[ ]` and `[x]` without clearing text selection. Add inline admonitions after bullets or checkboxes: `!` (**Important**), `*` (**Priority**), `?` (**Question**), and `"` (**Quote**).
- **One-Tap Format and Quiet Lint**: Press `Ctrl/Cmd+Shift+F` or tap **Format** to run `markdownlint` fixes, Prettier, and optional **Semantic Line Breaks**. Formatting keeps `[[Wiki-Links]]` and `#tags` intact. Lint badges hide when warnings equal zero.
- **Templates, Snippets, Links, and Snapshots**: New notes start blank unless you select a `.md` or `.txt` file from `/Templates`. Tap **Templates** to insert `/Templates` or `/Templates/Snippets` files and capture text with **Save Selection**. Connect sections with `[[Note#Heading]]`, `[[#Heading]]`, or `[Label](Note.md#Heading)`. Enable **Show Unlinked Mentions** in **Settings → Editor** to list plain mentions under **Backlinks** and convert matches with **Link**. Step through history with **Back** (`Alt+Left`) and **Forward** (`Alt+Right`). Paste clipboard images or drop files into `/assets` in Markdown notes with timestamped filenames (`img-YYYYMMDD-HHmmss.png`). Recover edits from `.yapto/snapshots/`. Search **Quick Switcher** with `tag:`, `path:`, `heading:`, `"phrase"`, and `-exclude`, with pinned notes shown first. Desktop opens `.md` files in Source mode and cycles **Source → Preview → Split → Source** with `2rem` nested list indents.

### Daily Notes, Calendar, and Plaintext Reminders

- **Rolling Headings and Review**: Entries group under date headings in `daily-notes.md` with `done/total` counters and a quick jump strip. New days start with only the heading and a blank line by default. Sections older than 14 days fold by default and unfold on jump or search. Set the lookback range with **Previous Days Lookback Window**.
- **Calendar Import and Export**: Import `.ics` files or Android calendars as `@09:30-10:15` reminders (with optional **Default Reminder Offset**) or `- 09:30-10:15` bullets. Tap **To Todo** in any note to prioritize, tag (`@context` → `+project` → `due:` → `t:`), and copy lines to `todo.txt`. Or enable **To Cal** in Settings to send events to your Android calendar.
- **Plaintext `@time` Reminders**: Start lines strictly with `@` using `@1300`, `@13:00`, `@1:00PM`, ranges (`@09:00-10:00`), or optional dates (`@20261129 13:00`). Add signed offsets (`-15m`, `+15m`, `-1h`, `-1d`, `-1h30m`, `-0m`). Android fires exact `AlarmManager` alerts when closed; web/PWAs fire while open. Scheduling debounces while typing and deduplicates by slot and offset. Fired alerts offer open, **Mark Done** (canceling sibling alerts), and **Snooze** (`5m`–`30m`).

### `todo.txt` and `done.txt` Task Manager

- **GTD Conventions**: Track `(A)`–`(Z)` priorities such as `(D)` Delegated, `(L)` Later, `(W)` Waiting, and `(Z)` Someday/Maybe. Use creation dates, `due:`, `t:`, `rec:`, `h:1`, `status:cancelled`, `+projects`, and `@contexts`.
- **Cursor-Free Checkboxes**: Tap checkboxes without opening the keyboard using **In place**, **Move to bottom**, or **Auto-archive** to `done.txt`. Each toggle spawns `rec:` repeats with **Undo**. Tapping a task in `done.txt` restores it to `todo.txt`.
- **Two-Line Display, Toolbars, and Views**: Creation dates and colored `due:`/`t:` tags move to a second line until edited. Added tags keep `@context` → `+project` → `due:` → `t:` order. Select **Minimal**, **Standard**, or **Full** helper presets, copy lines with **To Daily**, and use **Select** for bulk edits. Switch **All**, **Engage**, **Follow-Up**, **Inbox**, and **Someday (Z)** chips or create **Saved Views**. In **Inbox**, tap **Clarify Inbox** (`A`–`Z`, `due:today`, `t:today`) cursor-free. Tap any `+project` or `@context` in an unfocused row to filter. Priority sort pins unprioritized **Inbox** tasks first in both directions.

### Offline App, Quick Capture, and Android APK Releases

- **PWA and Android Launcher**: Install YAPTO offline with a keyboard-safe `+` Quick Add dock. Web PWAs reload on worker updates. Android APKs ship a cleanup-only `sw.js`, set `LOAD_NO_CACHE`, and clear stale WebView caches on `versionCode` upgrades. Switch between the `#121316` `[ | ]` badge and transparent icons (**Line-Art Auto**, **Line-Art Light**, **Line-Art Dark**) plus **Pin Icon to Home Screen** in **Settings → Look**.
- **Automated APK Releases and Certificate Fixes**: Pushes to `main` or `master` publish `YAPTO-v1.0.0-pre.N.apk` on **GitHub Releases**. Builds use Java 21, Capacitor 8, Android SDK 36, the **Quick Settings Tile**, and `apksigner` SHA-256 checks for Obtainium under **Setup Guide → App Updater**. If Obtainium reports a certificate mismatch:
  - Compare **Signing SHA-256 (Obtainium)** in Settings with **Verified APK SHA-256 (Obtainium)** in **GitHub Releases**.
  - Store `ANDROID_DEBUG_KEYSTORE_BASE64` under **Repository secrets** with alias `androiddebugkey` and password `android`.
  - Uninstall any older build with a different SHA-256 once, clear the cached hash in Obtainium, and install the new release.
- **Quick Capture, Quick Tile, and Share to YAPTO**: Capture single-line notes with **`Save Note`** or **`Save to Inbox`** (`YYYY-MM-DD`, optional `due:today`). On Android, add the **Quick Add** **Quick Settings Tile** from Settings or the shade editor to unlock and open compact capture. Capture forms parse natural dates with a **Keep text** toggle. Share text and URLs from Android Share Sheet or installed PWAs.

| Browser / Platform                          | Typing Inside Notification Shade (`Save Note` / `Save to Inbox`) | Tapping Notification Body          | Settings Status                       |
| :------------------------------------------ | :--------------------------------------------------------------- | :--------------------------------- | :------------------------------------ |
| **Android App (Native)**                    | Supported directly from shade and lock screen                    | Keeps app closed and refreshes pin | `Inline Reply: Native Shade`          |
| **Chrome (Android Web/PWA)**                | Supported directly from shade without opening the app            | Keeps app closed and refreshes pin | `Inline Reply: Supported`             |
| **Firefox / Edge / Safari (Desktop & iOS)** | Not supported by browser tray                                    | Opens Compact Quick Capture popup  | `Inline Reply: Opens Compact Capture` |

### Consolidated Settings, Themes, and Portability

Search preferences with **Search settings**, or reset one group at a time. Phones show a compact list, and desktop screens widen to multi-column grids with aligned subheadings:

| Settings Group | Key Controls                                                                                                                                                               |
| :------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Look**       | 20 themes (**Catppuccin** defaults), **Follow System**, launcher icons, font size (`10–36px`), font family, and **Mobile Bottom Nav**                                      |
| **Editor**     | Default view, cursor position, indent width, **Show Unlinked Mentions**, CSV highlight mode and palette, Prettier, **Semantic Line Breaks**, spell check, and Markdown bar |
| **Tasks**      | **Tags (`+Projects` & `@Contexts`)**, **Default List Visibility** (`h:1`, `t:`, `(Z)`), **Completion & Display Mode**, and **Task Helper Bar**                             |
| **Daily**      | **Format & Template** (date rules, templates, order), **Calendar Events**, and **Reminders** (quiet hours, formats, scheduled list)                                        |
| **Capture**    | **Quick Add (+) Behavior**, **Notification Tray Capture**, **Android Tile & Home Shortcuts**, and **Install App (PWA)**                                                    |
| **Sync**       | **GitHub Repository Sync** with diffs and Setup Wizard, plus **Local Export & Restore** (`.zip`/`.json`); checks origins and offers Device Flow sign-in                    |
| **Files**      | **Notebook Folder (Local Disk)**, **Core Document Paths**, **New Note Creation (+)**, **Offline Templates, Assets & Snapshots**, and **Startup Launch Screen**             |
| **About**      | Installed **Build** info, **What's New** highlights, **Full Changelog**, [Quick Start](Quick-Start.md), **Read Full README**, and **GitHub** link                          |

- **Portable Folder Settings and Direct Speed**: YAPTO writes portable preferences, themes, **Saved Views**, custom tags, and dictionary words to `.yapto/workspace-settings.json` for folder sync. Device layout mode, local tokens, and notification pins stay device-local. Android reads folders in one `ContentResolver` pass. Editors virtualize visible ranges, scope typing checks to active lines, and debounce full-text saves. Heavy tooling loads and caches on first use, and 6,000-entry LRU caches clear on folder switch.

## Everyday Workflows

1. **Link Folder**: Select a local or Syncthing folder. Supported files include `.md`, `.txt`, tables, logs, configs, `.sql`, and `.sh`.
2. **Capture & Remind**: Use Quick Add, notification capture, **Share to YAPTO**, and `@time` lines.
3. **Run Your Day**: Clarify `todo.txt` **Inbox**, work down **Today** in your order, and run **Review**.
4. **Stay Tidy**: Format in one tap, insert `/Templates`, restore from `.yapto/snapshots/`, or sync with **GitHub**.

## Getting Started

Use the concise [Quick Start](Quick-Start.md) guide, or run these four steps:

1. **Link Your Folder**: Select your notes folder when prompted or in **Settings → Files**.
2. **Set Daily Preferences**: Set your date heading, **Today Tab Section Order**, and lookback window in **Settings → Daily**.
3. **Adjust Toolbars**: Customize helper bars in **Settings → Editor**, **Settings → Tasks**, and **Settings → Look**.
4. **Install or Sync (Optional)**: Install the PWA or Android APK, and enable **GitHub Sync** or backups in **Settings → Sync**. If a mobile browser blocks the sign-in popup, use the Device Flow fallback.

## Changelog and What's New

Read recent updates in the [Changelog](CHANGELOG.md), check planned work on the [Roadmap](Projects/Roadmap.md), or tap **Full Changelog** in **Settings → About**.

## License

This project uses the [MIT License](LICENSE).

---

_This document is an AI Summary of Yet Another PlainText Organizer (YAPTO)._
