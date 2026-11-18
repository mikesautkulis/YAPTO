# Yet Another PlainText Organizer (YAPTO)

An offline-first plain-text notebook, Daily Notes journal, and `todo.txt` task organizer built for Android-style mobile ergonomics and desktop split-pane productivity. Notes are stored as standard `.md` and `.txt` files with optional two-way sync across Google Drive, Dropbox, and GitHub.

## Feature Overview

### Markdown Notebook & Code Quality

- **CodeMirror 6 Editor**: Syntax-highlighted Markdown editing with smart list continuation, cursor-preserving prefix toggles (headings `H1`–`H6`, bullets, checklists, blockquotes, numbered lists), indent/outdent controls, and Find & Replace.
- **Formatting & Linting**: Built-in Prettier formatting (`Format` button, `Ctrl/Cmd+Shift+F`, optional format-on-save) that preserves `[[Wiki-Links]]` and `#tags`, paired with `markdownlint` inline diagnostics, an expandable issues drawer, and one-tap `Fix` / `Fix All` auto-remediation.
- **Wiki-Links & Hierarchical Tags**: Insert and follow `[[Note]]` or `[Title](path.md)` links with creation confirmation for missing targets, browse inbound references in the Backlinks panel, and filter or navigate hierarchical `#tags` with autocomplete.
- **Live Preview & Outline**: Toggle between edit and preview on mobile or side-by-side split view with synchronized scrolling on desktop, plus a Table of Contents dropdown.

### Daily Notes Journal

- **Rolling Headings & Jump Strip**: Append entries under configurable date/time section headings and jump directly between dated sections inside `daily-notes.md`.
- **Templates, Cleanup & Task Rollover**: Configure custom daily templates, purge empty date sections, and roll incomplete tasks forward from Daily Notes into `todo.txt`.

### `todo.txt` & `done.txt` Task Manager

- **Full `todo.txt` Syntax**: Manage priorities (`A`–`Z`), creation/due/threshold dates (`due:`, `t:`), recurrence (`rec:` daily, weekly, monthly, weekdays), hidden tasks (`h:1`), cancelled tasks (`status:cancelled`), `+project` tags, and `@context` tags with inline CodeMirror autocomplete.
- **Triage, Filtering & Archiving**: Quick-add tasks from the global dock or dedicated bar, sort across multiple criteria, apply multi-faceted filters (priority, project, context, due status, hidden/cancelled state), and archive completed items to `done.txt` or `daily-notes.md`.

### Workspaces, Customization & Portability

- **Mobile & Desktop Shells**: Switch seamlessly between an Android-inspired shell (customizable bottom navigation and compact Quick Add bar) and a desktop workspace with a folder tree sidebar and split Markdown preview.
- **Themes & Helper Bars**: Choose from 10 dark and light editor themes, adjust font family/size/indentation, and reorder or toggle actions in the Markdown Bar, `todo.txt` Bar, and Bottom Navigation Bar.
- **Export & Local Backups**: Export notes as standalone HTML, printable PDF, or `.zip` archives; create and restore `.json` snapshots (`Merge` or `Replace`); and open local `.md`/`.txt` files directly from disk.
- **Two-Way Cloud Sync**: Synchronize notes manually or on a configurable background interval across **Google Drive** (client-side OAuth into `YAPTO-Notes`), **Dropbox** (OAuth 2.0 App Folder or custom folder path), and **GitHub** (repository sync), complete with remote file import, overwrite confirmation, and side-by-side conflict resolution.

## Architecture Summary

### Client Application (`src/`)

- **Entry & Workspace Orchestration**: `src/App.tsx` coordinates local note state, active file selection, search/filtering, auto-save, Daily Notes rollover, backup restore, and cloud sync state across `src/components/AndroidShell.tsx` and `src/components/DesktopWorkspace.tsx`.
- **Editors & Specialized Views**: CodeMirror 6 integrations live in `src/components/editor/` (`CodeMirrorMarkdown.tsx`, `CodeMirrorTodo.tsx`), alongside `MarkdownEditor.tsx`, `MarkdownPreview.tsx`, `TodoView.tsx`, `FileBrowser.tsx`, and `SettingsView.tsx`.
- **Utilities & Domain Logic (`src/utils/`)**: Pure TypeScript modules handle Markdown formatting/linting (`markdownQuality.ts`), cursor-preserving line transforms (`markdownLineTransform.ts`), `[[Wiki-Links]]` (`wikiLinks.ts`), `#tags` (`markdownTags.ts`), Daily Notes parsing/rollover (`dailyNotes.ts`), `todo.txt` recurrence/filtering/status (`recurrence.ts`, `todoFilter.ts`, `todoHidden.ts`, `todoStatus.ts`), themes (`themePresets.ts`), and ZIP/HTML/JSON exports (`exportUtils.ts`, `backupImport.ts`).
- **Services (`src/services/`)**: `storageService.ts` persists notes and settings in browser storage, while `cloudSyncService.ts` reconciles local files against `googleAuthService.ts` + `googleDriveService.ts`, `dropboxSyncService.ts`, and `githubSyncService.ts`.

### Server & OAuth Proxy (`server.ts`)

- **Express Server**: Runs on port `3000`, mounting Vite middleware during development and serving the built `dist/` bundle in production.
- **3P OAuth & REST Proxies**: Handles server-side OAuth token exchange, refresh, and HTTP-only session cookies (`sameSite: 'none'`, `secure: true`) plus authenticated file endpoints for **GitHub** (`/api/auth/github/*`, `/auth/callback`, `/api/github/*`) and **Dropbox** (`/api/auth/dropbox/*`, `/auth/dropbox/callback`, `/api/dropbox/*`).

## Setup & Development

### Environment Variables

Configure environment variables (see `.env.example`):

- `APP_URL`: Public application URL used to construct OAuth redirect URIs.
- `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET`: Optional GitHub OAuth app credentials (callback path: `/auth/callback`).
- `DROPBOX_CLIENT_ID` / `DROPBOX_CLIENT_SECRET`: Optional Dropbox OAuth app credentials (callback path: `/auth/dropbox/callback`).
- `GEMINI_API_KEY`: Optional server runtime key defined in `.env.example`.

### Scripts

```bash
npm run dev           # Start Express + Vite dev server on port 3000
npm run build         # Build production client bundle with Vite
npm run start         # Run Express server (server.ts)
npm run lint          # Type-check codebase with tsc --noEmit
npm run lint:md       # Lint Markdown files with markdownlint-cli2
npm run format        # Format source, JSON, and Markdown files with Prettier
npm run format:check  # Verify Prettier formatting
```
