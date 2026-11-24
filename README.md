# <img src="public/yapto-icon.svg" alt="Yet Another PlainText Organizer (YAPTO) icon" width="32" height="32" align="absmiddle" /> Yet Another PlainText Organizer (YAPTO)

> **AI Summary** — Generated overview of **Yet Another PlainText Organizer (YAPTO)**, highlighting its updated plain-text notebook features, customization options, cloud synchronization, PWA capabilities, and persistent notification Quick Add workflows.

Yet Another PlainText Organizer (YAPTO) is an offline-first plain-text Markdown notebook, Daily Notes journal, and `todo.txt` task organizer built for Android-style mobile ergonomics and desktop split-pane productivity. Like Markor, notes live as open, portable `.md` and `.txt` files directly inside a user-chosen folder (zero hidden AppData), with optional two-way sync via GitHub.

## Feature Overview

### Markdown Notebook & Code Quality

- **CodeMirror 6 Editor**: Syntax-highlighted Markdown editing with smart list continuation, cursor-preserving prefix toggles (`H1`–`H6`, bullets, checklists, blockquotes, numbered lists) across both the main editor and Mobile Quick Add bar, indent/outdent controls, and Find & Replace.
- **Formatting & Linting**: Integrated Prettier formatting (`Format`, `Ctrl/Cmd+Shift+F`, optional format-on-save) that protects `[[Wiki-Links]]` and `#tags`, paired with live `markdownlint` diagnostics, an expandable issues drawer, and one-tap `Fix` / `Fix All` auto-remediation.
- **Wiki-Links & Hierarchical Tags**: Insert and follow `[[Note]]` or `[Title](path.md)` links with creation confirmation for missing notes, inspect inbound references in the Backlinks panel, and browse or filter hierarchical `#tags` with autocomplete.
- **Live Preview, Outline & Quick Start**: Switch between edit and rendered preview on mobile or side-by-side split view with synchronized scrolling on desktop, jump via the Table of Contents dropdown, and edit or delete the starter `Quick-Start.md` note freely.

### Daily Notes Journal

- **Rolling Headings & Jump Strip**: Append entries under configurable date headings inside `daily-notes.md` and jump directly between dated sections.
- **Templates, Cleanup & Task Rollover**: Apply custom daily note templates, purge empty date sections, and roll incomplete checklist tasks forward from Daily Notes straight into `todo.txt`.

### `todo.txt` & `done.txt` Task Manager

- **Full `todo.txt` Syntax**: Track priorities (`A`–`Z`), creation/due/threshold dates (`due:`, `t:`), recurring schedules (`rec:` daily, weekly, monthly, weekdays), hidden tasks (`h:1`), cancelled tasks (`status:cancelled`), `+project` tags, and `@context` tags with inline CodeMirror autocomplete.
- **Triage, Filtering & Archiving**: Capture tasks via the Quick Add dock or editor bar, sort across multiple criteria, apply multi-faceted filters (priority, project, context, due state, hidden/cancelled visibility), and archive completed items to `done.txt` or `daily-notes.md`.

### Installable PWA & Persistent Notification Quick Add

- **Offline-First Installable App**: Install YAPTO on Android, iOS, or desktop with the unified dark rounded badge and cyan cursor app icon, offline Workbox caching, a live offline status indicator, and a classic Service Worker bundled for cross-browser compatibility (including Firefox desktop and Android).
- **Equal-Weight `Save Note` & `Save Todo` Single-Line Capture**: Every capture path flattens newlines into a single line and offers **`Save Note`** and **`Save Todo`** side by side with no hidden preselected default:
  - **`Save Note` (`daily-notes.md` rules)**: Inserts under today's formatted heading (creating the heading and configured template block if missing), prefixes a Markdown bullet (`-`) when no list or heading marker is present, and obeys your `top` / `bottom` Daily Notes Quick Add insertion setting.
  - **`Save Todo` (`todo.txt` rules)**: Preserves optional `(A)` priority, prepends today's `YYYY-MM-DD` creation date if omitted, and inserts at `top` or `bottom` of active tasks above completed (`x`) entries.
- **No-App Inline Capture vs. Isolated Compact Popup**:
  - On supported **Chrome for Android** browsers, **`Save Note`** and **`Save Todo`** inline text-reply fields allow typing and saving straight from the notification shade or lock screen without opening the app—queuing captures in IndexedDB, silently syncing open tabs in the background, and automatically re-pinning the notification.
  - On browsers without inline notification text inputs (**Firefox**, desktop Chromium, Safari/iOS), tapping the pinned notification opens only a lightweight **Compact Quick Capture Popup** (`?quick-capture-popup=1`) instead of launching or focusing the full editor workspace, saving directly to storage, syncing background tabs, and re-pinning automatically.
- **Settings Diagnostics & Frame Recovery**: Displays live **Permission** and **Inline Reply** capability badges (`Supported (No-App Entry)` vs. `Compact Popup on Tap`), surfaces exact browser Service Worker errors with a **Retry** button, and provides an **Embedded Preview Frame** notice with a one-tap **Open in Standalone Tab** link when notification prompts are blocked inside cross-origin iframes.

#### Notification Quick Add Browser Matrix

| Browser / Platform                         | Inline Shade Input (`Save Note` / `Save Todo`)                     | Tapping Notification Body                  | Settings Capability Badge                                     |
| ------------------------------------------ | ------------------------------------------------------------------ | ------------------------------------------ | ------------------------------------------------------------- |
| **Chrome (Android)**                       | Supported (`type: "text"` inline replies save without opening app) | Keeps app closed and re-pins prompt        | `Inline Reply: Supported (No-App Entry)`                      |
| **Firefox (Desktop & Android)**            | Not supported by browser Web Notifications API                     | Opens isolated Compact Quick Capture popup | `Inline Reply: Unsupported by Browser (Compact Popup on Tap)` |
| **Chrome / Edge / Safari (Desktop & iOS)** | Not supported in OS desktop/iOS notification trays                 | Opens isolated Compact Quick Capture popup | `Inline Reply: Unsupported on Desktop (Compact Popup on Tap)` |

### Workspaces, Themes & Portability

- **Mobile & Desktop Shells**: Switch seamlessly between an Android-inspired touch layout (customizable bottom navigation and Quick Add dock) and a desktop workspace with a folder tree sidebar and split Markdown preview.
- **Themes & Helper Bars**: Personalize with 10 dark and light editor themes, configurable font family/size/indentation, and drag-and-drop visibility customization for the Markdown Bar, `todo.txt` Bar, and Bottom Navigation Bar.
- **Zero-AppData User Folder Storage**: Like Markor, YAPTO prompts you to link a real, user-accessible directory on startup—via Android **Storage Access Framework (SAF)** in the APK or the browser **File System Access (`showDirectoryPicker`)** API on Web—reading and writing `.md` and `.txt` files directly without storing note contents in hidden AppData.
- **Exports & Local Backups**: Export notes as standalone HTML, printable PDF, or `.zip` archives; create and restore `.json` snapshots (`Merge` or `Replace`); and open or write `.md`/`.txt` files directly on disk.
- **Two-Way GitHub Sync**: Synchronize notes manually or on an automatic interval with a **GitHub** repository (supporting **OAuth Device Flow**, Personal Access Tokens, or self-hosted Express OAuth), with remote file import, explicit overwrite confirmation, and conflict resolution.

## Key Workflows

1. **Zero-AppData Portable Notebook**: Link your real folder (such as `Documents/YAPTO` or a Syncthing folder) once and edit standard `.md` and `.txt` files directly across Android, desktop, and third-party tools.
2. **Zero-Friction Quick Capture**: Capture single-line notes into `daily-notes.md` or tasks into `todo.txt` via inline notification shade replies on Chrome Android or the lightweight Compact Quick Capture popup on Firefox and desktop browsers.
3. **Daily Capture & Task Rollover**: Collect notes and checklist items under today's rolling heading in `daily-notes.md`, then roll unfinished items straight into `todo.txt` with priorities and due dates.
4. **Clean Plain-Text Authoring & GitHub Sync**: Write structured notes with `[[Wiki-Links]]` and `#tags`, format cleanly with `Format`, fix lint warnings in one tap with `Fix`, and sync changes safely with GitHub after reviewing diffs or conflicts before any remote overwrite.

## Publishing via GitHub (Pages & APK Releases)

YAPTO ships with two GitHub Actions workflows so you can publish both the live web PWA and installable Android `.apk` releases straight from your repository:

### 1. Enable GitHub Pages (Web App & PWA)

1. Push this repository to GitHub (`main` or `master` branch). On **GitHub Free**, ensure the repository is **Public** (GitHub Free does not support GitHub Pages on private repositories; if keeping the repo private, deploy `dist/` via Cloudflare Pages, Netlify, or Vercel—**Build Android APK** still runs on private repos).
2. The **Deploy to GitHub Pages** workflow configures `enablement: true` on `actions/configure-pages@v5` so Pages is enabled automatically on eligible repositories (you can also verify **Settings → Pages → Source: GitHub Actions**).
3. The workflow automatically detects your repository subpath (`/<repo>/` or `/` for custom/user domains), builds the static PWA bundle with subpath-aware manifest/service worker URLs, and publishes it to `https://<username>.github.io/<repo>/`.

### 2. Automated Android `.apk` Builds & Releases

1. Every push to `main` / `master` (or manual run in **Actions → Build Android APK**) auto-increments Android `versionCode` / `versionName` from the CI build number and builds `YAPTO-debug.apk` cleanly on both public and private GitHub repositories (with optional `VITE_GITHUB_CLIENT_ID` wired automatically).
2. Each APK bundles the shared React editor alongside native Android plugins (`YaptoNative`) for **Notification Shade Quick Add** (`RemoteInput` Save Note / Save Todo actions), **Android Share Sheet capture** (`ACTION_SEND`), **Storage Access Framework (SAF) user-folder storage**, and **GitHub OAuth Device Flow**.
3. Download `yapto-android-apk` from the workflow run's **Artifacts** section and install it on your Android device.
4. _(In-Place Debug APK Updates & Signed Releases)_ GitHub Actions runners generate a random temporary debug key by default, which forces an uninstall before updating unless a fixed key is stored. Add `ANDROID_DEBUG_KEYSTORE_BASE64` (Base64 of a debug keystore—see commands in **Setup Guide → APK Signing**) under **Settings → Secrets and variables → Actions** to keep a fixed SHA-1 and update `YAPTO-debug.apk` in place without losing data. Optionally add `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, and `ANDROID_KEY_PASSWORD` to generate a signed `YAPTO-release.apk` on `v*` tags.

### 3. Build Android `.apk` Locally with Android Studio & Gradle

**Prerequisites**: Node.js 20+, Java 21 (JDK), and Android Studio (with Android SDK Platform Tools).

```bash
# 1. Install npm dependencies
npm install

# 2. Build the web app, generate android/, apply native Android overlay, and sync
npm run android:init

# 3. Build a sideloadable Debug APK directly via Gradle
npm run android:apk
# Output: android/app/build/outputs/apk/debug/app-debug.apk

# Or open the project in Android Studio to run on a device or generate a signed Bundle/APK:
npm run android:open
```

> **Folder Storage & GitHub Sync on Web & Android APK**: Inside both the static Web PWA and the standalone `.apk` (`https://localhost`), all Markdown notes, `daily-notes.md`, `todo.txt`, formatting/linting, exports, and backups read and write directly in your linked directory (zero AppData). **GitHub Sync** supports **OAuth Device Flow** directly in the Android APK (set `VITE_GITHUB_CLIENT_ID` or paste any GitHub OAuth App Client ID with Device Flow enabled—no Client Secret required) as well as a 1-click **Create Token** shortcut (`repo` scope) for Personal Access Tokens.

## Open Source & Self-Hosting

- **Zero-Secret Defaults vs. Optional Build Vars & Secrets**:
  - **No secrets needed**: Direct user-folder storage and GitHub Device Flow / PAT sync require **no server secrets** and run even on private Free repositories without GitHub Pages.
  - **Optional public build variables (`vars` / `.env`)**: Set `VITE_GITHUB_CLIENT_ID` (public GitHub OAuth App Client ID with Device Flow enabled) and `VITE_BASE_PATH` (custom base subpath for non-GitHub static hosts) in `.env` or GitHub **Settings → Secrets and variables → Actions → Variables**. Never place `CLIENT_SECRET` values in `VITE_*`.
  - **Optional self-hosted Node Express OAuth**: If you host `server.ts` on a Node platform instead of GitHub Pages, copy `.env.example` to `.env` and add `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` for server-proxied GitHub OAuth. All `.env*` files (except `.env.example`) and `.aistudio/` are ignored by Git.

## License

This project is open source and licensed under the [MIT License](LICENSE).

---

_This document is an AI Summary of Yet Another PlainText Organizer (YAPTO)._
