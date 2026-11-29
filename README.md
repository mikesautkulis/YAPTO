# <img src="public/yapto-icon.svg" alt="Yet Another PlainText Organizer (YAPTO) icon" width="32" height="32" align="absmiddle" /> Yet Another PlainText Organizer (YAPTO)

> **AI Summary** — User guide and overview of **Yet Another PlainText Organizer (YAPTO)**, covering its plain-text Markdown notebook, Daily Notes journal, `todo.txt` task manager, offline app installation, quick capture workflows, and optional folder or GitHub sync.

Yet Another PlainText Organizer (YAPTO) is an offline-first plain-text Markdown notebook, Daily Notes journal, and `todo.txt` task manager designed for comfortable phone use and focused desktop split-pane editing. Your notes live directly as standard `.md` and `.txt` files inside a folder you choose—never locked inside hidden app storage—so they stay portable, easy to back up, and ready to sync with tools like Syncthing or GitHub.

## Feature Overview

### Markdown Notebook & Clean Formatting

- **Syntax-Highlighted Editing**: Write cleanly with smart list continuation, quick prefix toggles (`H1`–`H6`, bullets, checklists, blockquotes, numbered lists) across both the editor bar and Quick Add, indent/outdent buttons, and Find & Replace.
- **One-Tap Formatting & Cleanup**: Keep notes tidy with built-in Markdown formatting (`Format`, `Ctrl/Cmd+Shift+F`, or optional format-on-save) that preserves `[[Wiki-Links]]` and `#tags`, alongside live style warnings and one-tap **Fix** cleanup.
- **Wiki-Links & Hierarchical Tags**: Link ideas together with `[[Note]]` or standard Markdown links (with a prompt to create missing notes), inspect inbound **Backlinks**, and browse or filter nested `#tags` with autocomplete.
- **Preview, Outline & Quick Start**: Switch between Edit and Preview on mobile or read side-by-side on desktop with synchronized scrolling, jump across headings via the Table of Contents, and edit or remove the starter `Quick-Start.md` note anytime.

### Daily Notes Journal

- **Rolling Date Headings & Jump Strip**: Group entries automatically under customizable date headings inside `daily-notes.md` and jump straight to any day or Today from the top strip.
- **Templates, Starter Formats & Tidy Cleanup**: Start auto-created days with a custom template or your preferred starter line (bullet `-`, checkbox `- [ ]`, spaced bullet, or heading only), collapse empty past days automatically, or purge unused empty sections in one tap.
- **Flexible Task Rollover**: Choose which unfinished checkbox states (`[ ]`, `[>]`, `[/]`, and more) appear in **Roll Over**, choose whether moved tasks reset to `[ ]` or keep their status, configure which states keep a historical record on their original day (defaulting to In progress `[/]`), and ignore or restore individual tasks anytime from the popup or Settings.

### `todo.txt` & `done.txt` Task Manager

- **Complete `todo.txt` Support**: Organize tasks with priorities (`A`–`Z`), creation dates, due dates (`due:`), threshold dates (`t:`), repeating schedules (`rec:` daily, weekly, monthly, weekdays), hidden tasks (`h:1`), cancelled items (`status:cancelled`), `+project` tags, and `@context` tags with inline suggestions.
- **Filtering, Defaults & Archiving**: Capture new tasks quickly, sort by priority or dates, set default visibility for hidden (`h:1`) and future threshold (`t:`) tasks in Settings, and archive completed tasks to `done.txt` or directly into today's Daily Note.

### Offline App & Notification Quick Capture

- **Installable Offline App**: Install YAPTO on Android, iOS, or desktop for fast offline access with a clear offline indicator whenever you are disconnected.
- **Side-by-Side `Save Note` & `Save Todo` Capture**: Quick Capture flattens pasted text into a clean single line and lets you pick **`Save Note`** or **`Save Todo`** directly:
  - **`Save Note`**: Adds a line under today's Daily Notes heading (creating the heading and template if needed) using your preferred top or bottom placement.
  - **`Save Todo`**: Keeps optional `(A)` priority, adds today's date automatically if omitted, and inserts at the top or bottom of your active tasks.
- **Shade Replies vs. Compact Popup**:
  - On supported **Chrome for Android** devices (and the installable Android app), you can type and save notes or tasks straight from the notification shade or lock screen without opening the full editor, and Android users can also send text directly from the system Share menu.
  - On browsers without inline notification text boxes (**Firefox**, desktop browsers, Safari/iOS), tapping the pinned notification opens a lightweight **Compact Quick Capture** popup so you can jot down a note or task without launching the full workspace.
- **Guided Notification Setup**: Settings displays live permission and inline-reply support status along with simple **Retry** and standalone-tab recovery options whenever a browser restricts notifications.

#### Quick Capture Behavior by Browser

| Browser / Platform                         | Typing Inside Notification Shade (`Save Note` / `Save Todo`) | Tapping Notification Body          | Settings Status Display                                       |
| ------------------------------------------ | ------------------------------------------------------------ | ---------------------------------- | ------------------------------------------------------------- |
| **Chrome (Android) & Android App**         | Supported directly from shade without opening the app        | Keeps app closed and refreshes pin | `Inline Reply: Supported (No-App Entry)`                      |
| **Firefox (Desktop & Android)**            | Not supported by browser                                     | Opens Compact Quick Capture popup  | `Inline Reply: Unsupported by Browser (Compact Popup on Tap)` |
| **Chrome / Edge / Safari (Desktop & iOS)** | Not supported by desktop or iOS notification trays           | Opens Compact Quick Capture popup  | `Inline Reply: Unsupported on Desktop (Compact Popup on Tap)` |

### Workspaces, Themes & Portability

- **Mobile & Desktop Layouts**: Switch automatically or manually between a phone-friendly touch layout (with customizable bottom navigation) and a desktop split workspace with a folder tree sidebar.
- **Themes & Customizable Bars**: Pick from 10 light and dark themes, adjust font size, font family, and indentation, and reorder or hide buttons across the Markdown bar, `todo.txt` bar, and bottom navigation.
- **Real Folder Storage (Zero Hidden Storage)**: Link a folder on your device (such as `Documents/YAPTO` or a Syncthing folder) so YAPTO reads and writes plain `.md` and `.txt` files directly—even if you customize where `todo.txt`, `done.txt`, and `daily-notes.md` live inside that folder.
- **Exports, Backups & GitHub Sync**: Export individual notes as HTML or PDF, download all notes as a `.zip` archive or `.json` backup snapshot (with Merge or Replace restore), or connect optional two-way **GitHub** sync with conflict review before overwriting files.

## Everyday Workflows

1. **Portable Folder & Syncthing Setup**: Link a real folder on your phone or computer once to keep standard `.md` and `.txt` files synced across devices with Syncthing or editable in any plain-text tool.
2. **Instant Capture**: Pin the persistent Quick Add notification or use the in-app Quick Add bar to drop ideas straight into `daily-notes.md` or tasks into `todo.txt`.
3. **Daily Review & Rollover**: Jot down checklist items under today's heading, keep `[/]` in-progress records on past days while carrying tasks forward, and send longer-term items into `todo.txt`.
4. **Clean Notes & Backups**: Organize knowledge with `[[Wiki-Links]]` and `#tags`, format notes cleanly with one tap, and keep peace of mind with local `.zip` / `.json` backups or GitHub sync.

## Getting Started

1. **Link Your Notebook Folder**: When prompted (or from **Settings → Notebook Folder & Document Paths**), pick the folder where your notes should live, such as `Documents/YAPTO` or a Syncthing-synced directory.
2. **Customize Your Defaults**: Visit **Settings** to pick a theme, set up your Daily Notes format and rollover states, adjust `todo.txt` defaults, and reorder your helper bar buttons.
3. **Install or Sync (Optional)**: Install YAPTO to your home screen or desktop from your browser menu (or install the Android app), and optionally enable **GitHub Sync** or **Notification Quick Add** in Settings.

## License

This project is open source and licensed under the [MIT License](LICENSE).

---

_This document is an AI Summary of Yet Another PlainText Organizer (YAPTO)._
