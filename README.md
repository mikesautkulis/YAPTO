# <img src="public/yapto-icon.svg" alt="Yet Another PlainText Organizer (YAPTO) icon" width="32" height="32" align="absmiddle" /> Yet Another PlainText Organizer (YAPTO)

> **AI Summary** — Concise user guide for **Yet Another PlainText Organizer (YAPTO)**, covering its plain-text Markdown notebook, Daily Notes journal with calendar import/export and plaintext `@time` reminders, `todo.txt` task manager with GTD Quick Views, local templates and offline version snapshots, notification quick capture, direct folder storage, and GitHub sync.

Yet Another PlainText Organizer (YAPTO) is an offline-first plain-text Markdown notebook, Daily Notes journal, and `todo.txt` task manager built for fast one-handed phone use and focused desktop split-pane editing. Your notes live directly as standard `.md` and `.txt` files inside a folder you choose—never locked inside hidden app storage—so they stay portable, easy to back up, and ready to sync with Syncthing or GitHub.

## Philosophy: Everyday Organizer, Not a Second Brain

YAPTO is intentionally **not** a "second brain," knowledge-graph workbench, or frontmatter database. It treats notes as ordinary plain-text files you open, jot into, act on, and move on from:

- **Built for daily frictionless work**: Fast launch, single-tap Quick Capture, rolling `daily-notes.md` logging with `@time` alarms, `todo.txt` task tracking, local `/Templates`, and offline `.yapto/snapshots/` safety backups inside your own folder.
- **Zero PKM maintenance overhead**: No visual node graphs, no YAML property schemas or query languages, and no proprietary database lock-in. Lightweight `[[Wiki-Links]]`, `#tags`, Backlinks, and the **Link Health** scanner are there simply to hop between related notes and catch broken links—not to force you to maintain a curated knowledge base.

## Feature Overview

### Markdown Notebook, Templates & Link Health

- **Syntax-Highlighted Editing**: Write cleanly on desktop and mobile—with full Android soft-keyboard swipe typing, predictive text suggestions, smart list continuation, quick prefix toggles (`H1`–`H6`, bullets, checklists, blockquotes, numbered lists) across both the editor bar and Quick Add, indent/outdent and Move Line Up/Down buttons, and Find & Replace. Cursor-scoped helper buttons stay dimmed and inactive until you manually place a cursor (resetting on blur or file switch), preventing accidental edits while keeping **Format**, **Fix**, and Quick Add tools ready.
- **Checkboxes & Inline Admonitions**: Track task states with standard Markdown checkboxes (`[ ]` Unchecked, `[x]` Done, `[/]` In progress, `[>]` Deferred, `[<]` Scheduled, `[-]` Cancelled) and highlight key bullets or tasks using inline admonition markers placed right after a bullet or checkbox:
  - `!` **Important** (`- [ ] ! Renew license`)
  - `*` **Priority** (`- * Focus on release`)
  - `?` **Question** (`- [ ] ? Confirm meeting time`)
  - `"` **Quote** (`- " Keep notes portable`)
- **One-Tap Formatting & Cleanup**: Keep notes tidy with built-in Prettier formatting (**Format**, `Ctrl/Cmd+Shift+F`, or format-on-save) that preserves `[[Wiki-Links]]` and `#tags`, alongside inline `markdownlint` warnings and one-tap **Fix** cleanup.
- **Local Templates & Offline Version History**: Create reusable `.md`/`.txt` starters inside `/Templates` with date/title placeholders, and recover previous edits anytime from automatic offline snapshots saved locally under `.yapto/snapshots/` with line-diff previews.
- **Lightweight Links, Assets & Fast Search**: Hop across files using `[[Note]]` or Markdown links, inspect **Backlinks**, store relative attachments in `/assets`, check for broken references with **Link Health**, filter `#tags`, and search full file contents with highlighted line snippets inside **Quick Switcher**.
- **Preview, Outline & Quick Start**: Switch between Edit and Preview on mobile or read side-by-side on desktop with synchronized scrolling, jump across headings via the Table of Contents, and edit or remove the starter `Quick-Start.md` guide anytime.

### Daily Notes, Calendar & Plaintext Reminders

- **Rolling Date Headings & Jump Strip**: Group entries automatically under customizable date headings inside `daily-notes.md` and jump straight to any day or Today from the top strip.
- **Templates, Starters & Tidy Cleanup**: Start auto-created days with a custom template or preferred starter line (`-`, `- [ ]`, spaced bullet, or heading only), collapse empty past entries automatically, or purge unused empty sections in one tap.
- **Flexible Task Rollover**: Choose which checkbox states (`[ ]`, `[>]`, `[/]`, `[<]`) appear in **Roll Over**, choose whether moved items reset to `[ ]` or keep their state, keep past-day records for selected states (defaulting to `[/]`), and ignore or restore tasks from Roll Over or **Settings → Daily Notes & Reminders**.
- **Calendar Import & Send to Calendar**:
  - **Import Events into Daily Notes**: Pull `.ics` calendar files or visible Android device calendars into `daily-notes.md`—supporting timed, recurring, multi-day, and all-day events—with configurable line styles (`- @09:30 Event`, `- [ ] @09:30 Event`, or plain bullets), 24h/12h/compact times, optional subheadings (e.g. `### Schedule`), `[All day]` markers, end times, locations, calendar names, hidden-calendar filters, auto-import for Today, explicit read-error Retry banners, and one-tap recovery notices when active filters hide events.
  - **Send to Calendar (Android)**: Highlight text or place your cursor on any line and trigger **Send to Calendar** (editor toolbar or selection action) to open a pre-filled preview modal—mapping multi-line selections as Title + Description and detecting dates, `@time`/time ranges, and `[All day]` markers—before launching your native Android calendar app.
- **Plaintext Daily Reminders (`@time`)**: Add time tokens directly inside `daily-notes.md`—on plain lines, bullets, open checkboxes (`- [ ]`), or admonition lines—to schedule automatic reminders (completed `[x]` and cancelled `[-]` items are skipped):
  - **Supported Time Formats**: `@1300`, `@13:00`, or `@1:00PM` (schedules on that line's section date), plus optional leading dates (`@20261129 13:00` or `Nov 29, 2026 @9:00 Call`) for future reminders.
  - **Delivery & Notification Actions**: On the Android app, reminders fire via exact `AlarmManager` alarms even when YAPTO is closed; on desktop/mobile web and PWAs, reminders check and fire while a window is open. Fired notifications let you tap to open Daily Notes at that line, **Mark Done**, or **Snooze** (`5m`, `10m`, `15m`, or `30m`).
  - **Live Schedule Preview**: Inspect upcoming and snoozed reminders under **Settings → Daily Notes & Reminders → Reminders** and jump directly to any reminder line.

### `todo.txt` & `done.txt` Task Manager

- **Complete `todo.txt` & GTD Conventions**: Organize tasks with standard `A`–`Z` priorities—including focus tiers (`(A)`–`(C)`), `(D)` Delegated, `(L)` Later, `(W)` Waiting, and `(Z)` Someday/Maybe with distinct theme-aware badge colors and a fast priority picker row—alongside creation dates, due dates (`due:`), threshold dates (`t:`), repeating schedules (`rec:` daily, weekly, monthly, weekdays), hidden tasks (`h:1`), cancelled items (`status:cancelled`), `+project` tags, and `@context` tags with autocomplete.
- **Two-Line Date Display, Helper Bar & Bulk Triage**: Keep task descriptions clean with a compact second row that moves creation/completion dates and colored `due:`/`t:` syntax tokens (with relative day hints like `(today)` or `(in 4d)`) underneath each task while keeping `rec:` inline—and tap any task line to expand it back to raw `todo.txt` syntax while editing. Use the customizable todo helper bar for one-tap completion, cancellation, priority, dates, recurrence, line reordering, archiving, and immediate undoable **Delete**; task-line buttons stay dimmed until you tap to place a cursor (resetting on blur or file switch), while **Sort**, **Archive**, and Quick Add-compatible actions stay active. Tap **Select** in the todo bar to toggle keyboard-free multi-select triage across visible tasks—batch-complete, cancel, assign priority or `due:`/`t:` dates, undoably delete, or copy selected raw `todo.txt` lines directly under today's Daily Note heading while keeping them in `todo.txt`.
- **Quick Views, Filtering & Archiving**: Switch cleanly between GTD-ready presets (**Engage** for `(A)`–`(C)` with actionable `t:`, **Follow-Up** for `(D)` and `(W)`, **Inbox** for unprioritized active tasks, and **Someday (Z)**) with live item counts beside each preset. Set default visibility for hidden (`h:1`), future threshold (`t:`), and Someday/Maybe (`(Z)`) tasks under **Settings → Toolbars, Tasks & Quick Add**, sort by priority or dates, and archive completed tasks to `done.txt` or today's Daily Note.

### Offline App, Quick Capture & Android APK Releases

- **Installable Offline App (PWA & Android)**: Install YAPTO on Android, iOS, or desktop for offline access with a clear offline indicator whenever disconnected, and use the docked `+` Quick Add bar right above the soft keyboard without losing sight of your task list, helper bar, or bottom navigation. On Android, the app uses the classic full-color YAPTO `[ | ]` adaptive badge icon (`#121316` dark plate with `#e2e8f0` white brackets and `#38bdf8` cyan cursor) as its default across adaptive layers, density mipmap fallbacks, and orphan alias recovery—never substituting a monochrome or line-art default—while **Settings → Editor & Appearance → App Launcher Icon** lets you switch anytime to true transparent non-adaptive minimalist line-art variants (**Line-Art Auto (Day/Night)**, **Line-Art Light**, or **Line-Art Dark**) scaled to the full `66dp` safe zone in original square proportions, plus a **Pin Icon to Home Screen** shortcut button since switching launcher aliases clears saved favorites on Android launchers.
- **Automated Android APK Pre-Releases & Package Updater Integration**: Every push to `main` or `master` automatically builds and tags a unique versioned pre-release on **GitHub Releases** (`v1.0.0-pre.N`) carrying a versioned APK (`YAPTO-v1.0.0-pre.N.apk`), auto-prunes older pre-releases, and works seamlessly with open-source package updaters (such as Obtainium) for automated in-place phone updates. Built on Java 21 and Capacitor 8, the pipeline decodes and validates `ANDROID_DEBUG_KEYSTORE_BASE64` (`alias: androiddebugkey`, `storepass: android`), binds Gradle's `signingConfigs.debug` directly to that keystore, verifies the built APK's actual SHA-256 certificate via `apksigner`, and fails the build immediately if the secret is missing or invalid so mismatched APKs are never published. Use the **Setup Guide → App Updater** tab for 1-tap copyable configuration, and store the persistent keystore in `ANDROID_DEBUG_KEYSTORE_BASE64` (supporting macOS/Linux, PowerShell, and **Android Termux**) so CI APKs install cleanly in place without uninstalling first.
- **Troubleshooting Signing Certificate Mismatches**: If Obtainium reports a signing certificate mismatch, compare **Signing SHA-256 (Obtainium)** in **Settings → Sync & Backups → Setup Guide → App Updater** with **Verified APK SHA-256 (Obtainium)** in the latest **GitHub Releases** notes:
  - Ensure `ANDROID_DEBUG_KEYSTORE_BASE64` is saved under **Settings → Secrets and variables → Actions → Repository secrets** (not Environment secrets or Variables) with alias `androiddebugkey` and password `android`.
  - If the installed app on your phone shows an older **Signing SHA-256** (for example from an earlier ephemeral build) that differs from the **Verified APK SHA-256** in GitHub Releases, back up Settings if needed (your linked folder notes remain on disk), uninstall YAPTO once, remove/re-add or clear the cached hash in Obtainium, and install the new release cleanly—all subsequent builds will match and update in place.
  - Keep pre-release APKs (`ANDROID_DEBUG_KEYSTORE_BASE64`) separate from `-release.apk` assets (`ANDROID_KEYSTORE_BASE64`) on tagged `v*` releases, and refresh Obtainium so it does not retry a cached older pre-release.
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
  2. **Editor & Appearance**: Switch manually or enable **Follow System (Light/Dark)** auto-switching with separate **Daytime (Light)** (default **Catppuccin Latte**) and **Low-Light (Dark)** (default **Catppuccin Mocha**) picks across 20 Android-first themes rebuilt for OLED displays, low-brightness clarity, and glare resistance (**Catppuccin Mocha/Latte**, **AMOLED Black** `#000000` / **Pure White**, **Tokyo Night / Day**, **Gruvbox Dark / Light**, **Material Darker / Lighter**, **One Dark / Light**, **Dracula**, **Nord**, **Solarized Dark / Light**, **GitHub Dark / Light**, and **VS Code Dark+ / Light+**) with **All / Dark / Light** filters in the Theme Switcher and strict `>= 4.5:1` contrast across all syntax, muted labels, and light/dark `todo.txt` tokens—using subtle borderless flat-tint chips strictly for inline code, `#hashtags`, inline admonitions (`!`, `*`, `?`, `"`), and `@time` daily reminders while keeping headings, bullets, links, and task checkboxes (`-` in list-marker tone, `[` `]` brackets in muted secondary tone with zero underlines across all six states, and unified contrasting gold/amber inner glyphs) pill-free and un-dimmed—alongside matching reading-mode Markdown preview and HTML export styling, contrast-verified button foregrounds, Android WebView color-scheme sync, font size (`10–36px`) and family, Edit/Preview default, cursor position, indent width, Prettier format-on-save, and `markdownlint`.
  3. **Daily Notes & Reminders**: Segmented tabs for **Format & Template**, **Calendar**, **Rollover**, and **Reminders**.
  4. **Toolbars, Tasks & Quick Add**: Segmented editor for Markdown, `todo.txt`, and Bottom Nav bars, streamlined `+Projects` & `@Contexts` editors, `h:1`/`t:`/`(Z)` visibility defaults, Quick Add placement, tray pinning, and PWA install.
  5. **Sync & Backups**: Two-way **GitHub** repository sync with a line-by-line conflict diff viewer (Split, Unified, Merged Preview, per-hunk picks, and Keep Both), guided **Setup Wizard** (for OAuth, GitHub Pages, App Updater package integration, and Android Termux/Desktop APK signing secrets), plus local `.zip` and `.json` export/restore.
  6. **About YAPTO**: Quick summary of supported plain-text formats and extensions.
- **Real Folder Storage (Zero Hidden AppData) & Fast Startup**: Link a local folder (such as `Documents/YAPTO` or a Syncthing folder) so YAPTO reads and writes standard `.md` and `.txt` files directly on disk. Native Android launches load notes and `/assets` in a single background `ContentResolver` pass with post-update storage-provider retry resilience, a quiet startup check threshold (with one-tap **Retry Folder Check** if Android storage is slow to wake up), deduplicated app-resume refreshes, lightweight live link-health badge counting, and on-demand loading for heavy editors and linters.

## Everyday Workflows

1. **Portable Folder & Syncthing Setup**: Link a real folder on your phone or computer once to keep standard `.md` and `.txt` files synced across devices with Syncthing or editable in any plain-text tool.
2. **Instant Capture & Reminders**: Pin the persistent Quick Add notification or tap `+` to open the docked Quick Add bar right above your keyboard, drop tasks into `todo.txt` (Inbox) or `daily-notes.md`, prefix lines with `@1300` or `@1:00PM` for timed reminders, and send time-specific events to your Android calendar.
3. **Daily Review, Quick Views & Rollover**: Track journal items with `[ ]`, `[/]`, and `[>]` states plus `!`/`*`/`?`/`"` admonitions, import today's calendar schedule, roll unfinished items forward, and triage `todo.txt` via **Engage**, **Follow-Up**, **Inbox**, and **Someday (Z)** views.
4. **Tidy Notes, Templates & Safe Recovery**: Start recurring notes from `/Templates`, keep links healthy without heavy PKM ceremony, restore earlier edits from `.yapto/snapshots/`, export HTML/PDF or `.zip`/`.json` backups, or enable **GitHub** sync.

## Getting Started

1. **Link Your Notebook Folder**: When prompted (or from **Settings → Workspace & Files**), pick the folder where your notes live—such as `Documents/YAPTO` or a Syncthing directory.
2. **Customize Daily Notes & Toolbars**: Open **Settings → Daily Notes & Reminders** to set your date heading, rollover rules, and reminder snooze interval, then tailor helper bars and `+projects`/`@contexts` under **Settings → Toolbars, Tasks & Quick Add**.
3. **Install or Sync (Optional)**: Install YAPTO offline from your browser menu, configure automated updates via an open-source package updater or download the latest Android APK from **GitHub Releases**, and connect **GitHub Sync** or download backups under **Settings → Sync & Backups**.

## License

This project is open source and licensed under the [MIT License](LICENSE).

---

_This document is an AI Summary of Yet Another PlainText Organizer (YAPTO)._
