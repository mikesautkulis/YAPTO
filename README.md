# <img src="public/yapto-icon.svg" alt="Yet Another PlainText Organizer (YAPTO) icon" width="32" height="32" align="absmiddle" /> Yet Another PlainText Organizer (YAPTO)

> **AI Summary** — Generated overview of **Yet Another PlainText Organizer (YAPTO)**, highlighting its updated plain-text notebook features, customization options, cloud synchronization, and day-to-day workflows.

Yet Another PlainText Organizer (YAPTO) is an offline-first plain-text Markdown notebook, Daily Notes journal, and `todo.txt` task organizer built for Android-style mobile ergonomics and desktop split-pane productivity. Everything is stored in open, portable `.md` and `.txt` files with optional two-way sync across Google Drive, Dropbox, and GitHub.

## Feature Overview

### Markdown Notebook & Code Quality

- **CodeMirror 6 Editor**: Syntax-highlighted Markdown editing with smart list continuation, cursor-preserving prefix toggles (`H1`–`H6`, bullets, checklists, blockquotes, numbered lists) across both the main editor and Mobile Quick Add bar, indent/outdent controls, and Find & Replace.
- **Formatting & Linting**: Integrated Prettier formatting (`Format`, `Ctrl/Cmd+Shift+F`, optional format-on-save) that protects `[[Wiki-Links]]` and `#tags`, paired with live `markdownlint` diagnostics, an expandable issues drawer, and one-tap `Fix` / `Fix All` auto-remediation.
- **Wiki-Links & Hierarchical Tags**: Insert and follow `[[Note]]` or `[Title](path.md)` links with creation confirmation for missing notes, inspect inbound references in the Backlinks panel, and browse or filter hierarchical `#tags` with autocomplete.
- **Live Preview & Outline**: Switch between edit and rendered preview on mobile or side-by-side split view with synchronized scrolling on desktop, plus a Table of Contents outline dropdown.

### Daily Notes Journal

- **Rolling Headings & Jump Strip**: Append timestamped journal entries under configurable date headings inside `daily-notes.md` and jump directly between dated entries.
- **Templates, Cleanup & Task Rollover**: Apply custom daily note templates, purge empty date sections, and roll incomplete tasks forward from Daily Notes straight into `todo.txt`.

### `todo.txt` & `done.txt` Task Manager

- **Full `todo.txt` Syntax**: Track priorities (`A`–`Z`), creation/due/threshold dates (`due:`, `t:`), recurring schedules (`rec:` daily, weekly, monthly, weekdays), hidden tasks (`h:1`), cancelled tasks (`status:cancelled`), `+project` tags, and `@context` tags with inline CodeMirror autocomplete.
- **Triage, Filtering & Archiving**: Capture tasks via the Quick Add dock or editor bar, sort across multiple criteria, apply multi-faceted filters (priority, project, context, due state, hidden/cancelled visibility), and archive completed items to `done.txt` or `daily-notes.md`.

### Workspaces, Themes & Portability

- **Mobile & Desktop Shells**: Switch seamlessly between an Android-inspired touch layout (customizable bottom navigation and Quick Add dock) and a desktop workspace with a folder tree sidebar and split Markdown preview.
- **Installable PWA & Lock-Screen Quick Add**: Install YAPTO on Android, iOS, or desktop with offline Service Worker caching, and optionally pin a persistent Quick Add notification featuring **`Save Todo`** (`todo.txt`) and **`Save Note`** (today's `daily-notes.md`) inline-reply actions plus single-line Quick Capture.
- **Themes & Helper Bars**: Personalize with 10 dark and light editor themes, configurable font family/size/indentation, and drag-and-drop visibility customization for the Markdown Bar, `todo.txt` Bar, and Bottom Navigation Bar.
- **Exports & Local Backups**: Export notes as standalone HTML, printable PDF, or `.zip` archives; create and restore `.json` snapshots (`Merge` or `Replace`); and open local `.md`/`.txt` files directly from disk.
- **Two-Way Cloud Sync**: Synchronize notes manually or on an automatic interval across **Google Drive** (`YAPTO-Notes`, with popup error diagnostics and one-click standalone-tab sign-in recovery), **Dropbox** (App Folder or custom path), and **GitHub** repositories, with remote file import, explicit overwrite confirmation, and conflict resolution.

## Key Workflows

1. **Daily Capture & Task Rollover**: Capture quick notes and checklist items under today's rolling heading in `daily-notes.md`, then roll any unfinished items straight into `todo.txt` with priorities and due dates.
2. **Clean Plain-Text Authoring**: Write structured notes with `[[Wiki-Links]]` and `#tags`, format cleanly with `Format`, and resolve style warnings in one tap with `Fix` in the Markdown helper bar.
3. **Cross-Device Sync Without Lock-In**: Edit offline at full speed in standard `.md` and `.txt` files, sync changes safely across Google Drive, Dropbox, or GitHub, and review diffs or conflicts before overwriting any remote file.

---

_This document is an AI Summary of Yet Another PlainText Organizer (YAPTO)._
