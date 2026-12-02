# <img src="public/yapto-icon.svg" alt="Yet Another PlainText Organizer (YAPTO) icon" width="32" height="32" align="absmiddle" /> Yet Another PlainText Organizer (YAPTO)

> **AI Summary** — Concise user guide for **Yet Another PlainText Organizer (YAPTO)**, covering its plain-text Markdown notebook, Daily Notes journal with plaintext `@time` reminders, `todo.txt` task manager, local templates and offline version snapshots, notification quick capture, direct folder storage, and GitHub sync.

Yet Another PlainText Organizer (YAPTO) is an offline-first plain-text Markdown notebook, Daily Notes journal, and `todo.txt` task manager built for fast one-handed phone use and focused desktop split-pane editing. Your notes live directly as standard `.md` and `.txt` files inside a folder you choose—never locked inside hidden app storage—so they stay portable, easy to back up, and ready to sync with Syncthing or GitHub.

## Philosophy: Everyday Organizer, Not a Second Brain

YAPTO is intentionally **not** a "second brain," knowledge-graph workbench, or frontmatter database. It treats notes as ordinary plain-text files you open, jot into, act on, and move on from:

- **Built for daily frictionless work**: Fast launch, single-tap Quick Capture, rolling `daily-notes.md` logging with `@time` alarms, `todo.txt` task tracking, local `/Templates`, and offline `.yapto/snapshots/` safety backups inside your own folder.
- **Zero PKM maintenance overhead**: No visual node graphs, no YAML property schemas or query languages, and no proprietary database lock-in. Lightweight `[[Wiki-Links]]`, `#tags`, Backlinks, and the **Link Health** scanner are there simply to hop between related notes and catch broken links—not to force you to maintain a curated knowledge base.

## Feature Overview

### Markdown Notebook, Templates & Link Health

- **Syntax-Highlighted Editing**: Write cleanly with smart list continuation, quick prefix toggles (`H1`–`H6`, bullets, checklists, blockquotes, numbered lists) across both the editor bar and Quick Add, indent/outdent buttons, and Find & Replace.
- **Checkboxes & Inline Admonitions**: Track task states with standard Markdown checkboxes (`[ ]` Unchecked, `[x]` Done, `[/]` In progress, `[>]` Deferred, `[<]` Scheduled, `[-]` Cancelled) and highlight key bullets or tasks using inline admonition markers placed right after a bullet or checkbox:
  - `!` **Important** (`- [ ] ! Renew license`)
  - `*` **Priority** (`- * Focus on release`)
  - `?` **Question** (`- [ ] ? Confirm meeting time`)
  - `"` **Quote** (`- " Keep notes portable`)
- **One-Tap Formatting & Cleanup**: Keep notes tidy with built-in Prettier formatting (**Format**, `Ctrl/Cmd+Shift+F`, or format-on-save) that preserves `[[Wiki-Links]]` and `#tags`, alongside inline `markdownlint` warnings and one-tap **Fix** cleanup.
- **Local Templates & Offline Version History**: Create reusable `.md`/`.txt` starters inside `/Templates` with date/title placeholders, and recover previous edits anytime from automatic offline snapshots saved locally under `.yapto/snapshots/` with line-diff previews.
- **Lightweight Links, Assets & Fast Search**: Hop across files using `[[Note]]` or Markdown links, inspect **Backlinks**, store relative attachments in `/assets`, check for broken references with **Link Health**, filter `#tags`, and search full file contents with highlighted line snippets inside **Quick Switcher**.
- **Preview, Outline & Quick Start**: Switch between Edit and Preview on mobile or read side-by-side on desktop with synchronized scrolling, jump across headings via the Table of Contents, and edit or remove the starter `Quick-Start.md` guide anytime.

### Daily Notes Journal & Plaintext Reminders

- **Rolling Date Headings & Jump Strip**: Group entries automatically under customizable date headings inside `daily-notes.md` and jump straight to any day or Today from the top strip.
- **Templates, Starters & Tidy Cleanup**: Start auto-created days with a custom template or preferred starter line (`-`, `- [ ]`, spaced bullet, or heading only), collapse empty past entries automatically, or purge unused empty sections in one tap.
- **Flexible Task Rollover**: Choose which checkbox states (`[ ]`, `[>]`, `[/]`, `[<]`) appear in **Roll Over**, choose whether moved items reset to `[ ]` or keep their state, keep past-day records for selected states (defaulting to `[/]`), and ignore or restore tasks from Roll Over or **Settings → Daily Notes & Reminders**.
- **Plaintext Daily Reminders (`@time`)**: Add time tokens directly inside `daily-notes.md`—on plain lines, bullets, open checkboxes (`- [ ]`), or admonition lines—to schedule automatic reminders (completed `[x]` and cancelled `[-]` items are skipped):
  - **Supported Time Formats**: `@1300`, `@13:00`, or `@1:00PM` (schedules on that line's section date), plus optional leading dates (`@20261129 13:00` or `Nov 29, 2026 @9:00 Call`) for future reminders.
  - **Delivery & Notification Actions**: On the Android app, reminders fire via exact `AlarmManager` alarms even when YAPTO is closed; on desktop/mobile web and PWAs, reminders check and fire while a window is open. Fired notifications let you tap to open Daily Notes at that line, **Mark Done**, or **Snooze** (`5m`, `10m`, `15m`, or `30m`).
  - **Live Schedule Preview**: Inspect upcoming and snoozed reminders under **Settings → Daily Notes & Reminders → Reminders** and jump directly to any reminder line.

### `todo.txt` & `done.txt` Task Manager

- **Complete `todo.txt` Support**: Organize tasks with priorities (`A`–`Z`), creation dates, due dates (`due:`), threshold dates (`t:`), repeating schedules (`rec:` daily, weekly, monthly, weekdays), hidden tasks (`h:1`), cancelled items (`status:cancelled`), `+project` tags, and `@context` tags with autocomplete.
- **Filtering, Defaults & Archiving**: Capture tasks quickly, sort by priority or dates, set default visibility for hidden (`h:1`) and future threshold (`t:`) tasks under **Settings → Toolbars, Tasks & Quick Add**, and archive completed tasks to `done.txt` or today's Daily Note.

### Offline App & Notification Quick Capture

- **Installable Offline App (PWA & Android)**: Install YAPTO on Android, iOS, or desktop for offline access with a clear offline indicator whenever disconnected.
- **Side-by-Side `Save Note` & `Save Todo` Capture**: Quick Capture flattens pasted text into a clean single line and lets you pick **`Save Note`** (appends or prepends under today's Daily Notes heading) or **`Save Todo`** (keeps optional `(A)` priority and adds today's date if omitted).
- **Notification Tray Capture by Platform**:

| Browser / Platform                          | Typing Inside Notification Shade (`Save Note` / `Save Todo`) | Tapping Notification Body          | Settings Status Display               |
| ------------------------------------------- | ------------------------------------------------------------ | ---------------------------------- | ------------------------------------- |
| **Android App (Native)**                    | Supported directly from shade and lock screen                | Keeps app closed and refreshes pin | `Inline Reply: Native Shade`          |
| **Chrome (Android Web/PWA)**                | Supported directly from shade without opening the app        | Keeps app closed and refreshes pin | `Inline Reply: Supported`             |
| **Firefox / Edge / Safari (Desktop & iOS)** | Not supported by browser tray                                | Opens Compact Quick Capture popup  | `Inline Reply: Opens Compact Capture` |

### Consolidated Settings, Themes & Portability

- **Organized 6-Category Settings**: Quickly find any preference using the instant **Search settings** bar (auto-expands matching categories and switches directly to matching sub-tabs), toggle **Expand All / Collapse All**, or safely restore defaults per section without affecting linked folders or GitHub sync:
  1. **Workspace & Files**: Device folder link, relative core file paths (`todo.txt`, `done.txt`, `daily-notes.md`), new-note naming rules, local templates & snapshot retention, and launch screen.
  2. **Editor & Appearance**: 10 light/dark themes, font size (`10–36px`) and family, Edit/Preview default, cursor position, indent width, Prettier format-on-save, and `markdownlint`.
  3. **Daily Notes & Reminders**: Segmented tabs for **Format & Template**, **Rollover**, and **Reminders**.
  4. **Toolbars, Tasks & Quick Add**: Segmented editor for Markdown, `todo.txt`, and Bottom Nav bars, streamlined `+Projects` & `@Contexts` editors, `h:1`/`t:` visibility defaults, Quick Add placement, tray pinning, and PWA install.
  5. **Sync & Backups**: Two-way **GitHub** repository sync with a line-by-line conflict diff viewer (Split, Unified, Merged Preview, per-hunk picks, and Keep Both), plus local `.zip` and `.json` export/restore.
  6. **About YAPTO**: Quick summary of supported plain-text formats and extensions.
- **Real Folder Storage (Zero Hidden AppData)**: Link a local folder (such as `Documents/YAPTO` or a Syncthing folder) so YAPTO reads and writes standard `.md` and `.txt` files directly on disk.

## Everyday Workflows

1. **Portable Folder & Syncthing Setup**: Link a real folder on your phone or computer once to keep standard `.md` and `.txt` files synced across devices with Syncthing or editable in any plain-text tool.
2. **Instant Capture & Reminders**: Pin the persistent Quick Add notification or use the Quick Add bar to add tasks to `todo.txt`, and prefix lines in `daily-notes.md` with `@1300` or `@1:00PM` when you want timed reminders.
3. **Daily Review & Rollover**: Track tasks with `[ ]`, `[/]`, and `[>]` states plus `!`/`*`/`?`/`"` admonitions, then carry unfinished items forward with Roll Over.
4. **Tidy Notes, Templates & Safe Recovery**: Start recurring notes from `/Templates`, keep links healthy without heavy PKM ceremony, restore earlier edits from `.yapto/snapshots/`, export HTML/PDF or `.zip`/`.json` backups, or enable **GitHub** sync.

## Getting Started

1. **Link Your Notebook Folder**: When prompted (or from **Settings → Workspace & Files**), pick the folder where your notes live—such as `Documents/YAPTO` or a Syncthing directory.
2. **Customize Daily Notes & Toolbars**: Open **Settings → Daily Notes & Reminders** to set your date heading, rollover rules, and reminder snooze interval, then tailor helper bars and `+projects`/`@contexts` under **Settings → Toolbars, Tasks & Quick Add**.
3. **Install or Sync (Optional)**: Install YAPTO offline from your browser menu (or install the Android app), and connect **GitHub Sync** or download backups under **Settings → Sync & Backups**.

## License

This project is open source and licensed under the [MIT License](LICENSE).

---

_This document is an AI Summary of Yet Another PlainText Organizer (YAPTO)._
