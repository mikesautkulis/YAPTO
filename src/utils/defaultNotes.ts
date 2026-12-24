import { NoteFile } from '../types';
import { buildDailyNoteHeader } from './dateFormatter';

export function createInitialNotes(): NoteFile[] {
  const now = new Date();
  const todayHeader = buildDailyNoteHeader(now, 'YYYY-MM-DD ddd', 2);

  // Yesterday date for journal context
  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const yesterdayHeader = buildDailyNoteHeader(yesterday, 'YYYY-MM-DD ddd', 2);

  const todayDateStr = now.toISOString().split('T')[0];
  const yesterdayDateStr = yesterday.toISOString().split('T')[0];
  const tmrwDateStr = new Date(now.getTime() + 86400000).toISOString().split('T')[0];
  const in4dDateStr = new Date(now.getTime() + 86400000 * 4).toISOString().split('T')[0];
  const in10dDateStr = new Date(now.getTime() + 86400000 * 10).toISOString().split('T')[0];
  const in25dDateStr = new Date(now.getTime() + 86400000 * 25).toISOString().split('T')[0];

  const todoContent = `(A) ${todayDateStr} Review daily priorities and agenda @office +workspace due:${todayDateStr} rec:+1d
(B) ${todayDateStr} Sync markdown notes with GitHub @cloud +workspace due:${tmrwDateStr} rec:+1w
(C) ${yesterdayDateStr} Follow up on yesterday's overdue item @inbox +workspace due:${yesterdayDateStr}
(D) ${todayDateStr} Confirm hardware delivery status with logistics @phone +ops due:${in4dDateStr}
(L) ${todayDateStr} Organize reference snippets in /Templates/Snippets @home +notes
(W) ${todayDateStr} Waiting on teammate feedback for release checklist @email +release t:${in4dDateStr}
(Z) ${todayDateStr} Explore seasonal theme palette ideas +design t:${in25dDateStr}
(E) ${todayDateStr} Verify custom markdown indent spaces (2 spaces vs Tab) +notes due:${in10dDateStr}
(F) ${todayDateStr} Template: Monthly security and backup audit @ops +maintenance rec:+1m h:1
x ${yesterdayDateStr} ${yesterdayDateStr} Configure Android and Desktop notebook folder +workspace
x ${yesterdayDateStr} 2026-10-08 Set up daily-notes.md rolling headers +journal pri:A
`;

  const dailyNotesContent = `${todayHeader}

### Priorities

- [x] Launch YAPTO & review [[Quick-Start]] #setup
- [ ] ! Review sprint backlog and \`todo.txt\` priorities #planning
  - [ ] Confirm blockers before afternoon sync
  - [/] Draft release summary notes
- [ ] * Test **Format** (\`Ctrl/Cmd+Shift+F\`) and **Semantic Line Breaks** #markdown
- [ ] ? Confirm calendar import settings and reminder snooze window
- [>] Deferred low-priority cleanup item
- [-] Skipped optional errand

### Schedule & Notes

@1:00PM -15m Daily check-in and agenda review
@4:30PM Wrap up open tasks and review Today tab
- " Plain-text files stay portable in your chosen folder—never locked in AppData.

${yesterdayHeader}

- [x] Configured rolling date headers and direct folder storage
- [ ] Carry over unfinished follow-up notes with inline **Roll**
- [/] In-progress draft preserved in yesterday's log when rolled over
`;

  const quickStartContent = getQuickStartContent(todayHeader);

  const projectContent = `# Project Architecture & Roadmap

## Overview

Offline-first plain-text architecture supporting Android, PWA, and desktop web workflows backed directly by a user-chosen folder. Designed as a fast everyday notebook, Daily Notes journal, and \`todo.txt\` organizer—not a "second brain" knowledge graph or frontmatter database.

| Component | Responsibility | Status |
| :--- | :--- | :--- |
| Storage Engine | Direct device folder (Android SAF / File System Access) plus \`.zip\` and \`.json\` backup/restore | Active |
| Workbench UI | Flat workbench chrome with **Today** agenda tab, file tree sidebar, open tabs, status line, and fast switcher | Active |
| Daily Notes, Calendar & Reminders | Rolling date sections with inline counts and Roll, multi-state task rollover, \`.ics\`/device calendar import, Android **Send to Calendar**, and \`@time\` alarms | Active |
| Tasks (\`todo.txt\`) & Quick Add | Priorities (\`(A)\`–\`(C)\`, \`(D)\`/\`(L)\`/\`(W)\`/\`(Z)\`), two-line date display, 3 checkbox completion behaviors with Undo, clickable tags, Quick & Saved Views, recurrence, \`done.txt\` | Active |
| Markdown Tooling | Unified Prettier + safe \`markdownlint\` **Format**, compact \`Heading\` picker, lightweight \`[[Wiki-Links]]\`, \`#tags\`, and admonitions | Active |
| Templates, Snippets & Snapshots | Folder-only \`/Templates\` notes, \`/Templates/Snippets\` files with \`{{cursor}}\`, \`.yapto/snapshots/\` recovery, and \`/assets\` attachments | Active |
| Cloud Sync | Two-way GitHub repository synchronization | Active |
| Theme & Settings Engine | 20 Android-first themes with Catppuccin Mocha/Latte defaults, Follow System Light/Dark auto-switch, font scaling, and searchable 6-category Settings | Active |

## Completed Milestones

- [x] Direct device folder storage (Android SAF & Browser File System Access) with zero hidden AppData lock-in
- [x] Flat workbench chrome across all 13 themes with system sans-serif UI font, crisp low-brightness separation, and Follow System Light/Dark switching
- [x] Two-way GitHub repository sync, \`.zip\`/\`.json\` workspace backup/restore, and HTML/PDF note export
- [x] Prettier formatting, inline \`markdownlint\` quick-fix tooling, lightweight \`[[Wiki-Links]]\`, Backlinks, and nested \`#tag\` filters
- [x] Daily Notes flexible task rollover, inline checkbox admonitions (\`!\`, \`*\`, \`?\`, \`"\`), and \`@time\` reminder notifications
- [x] Persistent Quick Add notification capture and consolidated 6-category Settings with native select and checklist drop-downs
- [x] Line-by-line conflict diff viewer (Split, Unified, Merged Preview) with per-hunk picks and Keep Both resolution
- [x] Instant global full-text workspace search in Fast Switcher with highlighted snippets, line jumping, and command palette
- [x] Native Android polish with complete nested back-stack dismissal, edge-to-edge safe areas, and app/PWA quick-launch shortcuts
- [x] Local plain-text templates for new notes, projects, and recurring daily checklists
- [x] Offline local version snapshots inside the workspace folder with line-diff recovery
- [x] Two-way Daily Calendar workflows: \`.ics\` & Android device calendar import into Daily Notes and pre-filled **Send to Calendar** preview intent
- [x] GTD-aligned \`todo.txt\` Quick Views (**Engage**, **Follow-Up**, **Inbox**, **Someday (Z)**) with live counts, distinct \`(L)\`/\`(W)\`/\`(Z)\` badge colors, and optional \`(Z)\` auto-hiding
- [x] Leaner workspace architecture with shared Desktop/Android shell hooks and modularized task action modals
- [x] Soft-keyboard-safe Android Quick Add layout keeping tasks, helper bar, Quick Add dock, and bottom nav cleanly visible above the keyboard
- [x] Rolling \`latest\` Android APK pre-releases on every main-branch push alongside \`v*\` releases and Android Termux keystore instructions in the Setup Guide
- [x] Two-line \`todo.txt\` date display (unboxed creation/completion dates, colored \`due:\`/\`t:\` syntax with relative day hints, tap-to-edit raw expansion) and an undoable Delete helper bar action
- [x] Focus-gated Markdown and \`todo.txt\` helper bars keeping cursor-line actions dimmed and inactive until a cursor is manually placed (resetting on blur or file switch), while keeping file-wide tools and Quick Add active
- [x] Bulk \`todo.txt\` task triage (multi-select complete, cancel, priority, reschedule \`due:\`/\`t:\`, delete, or copy raw task lines to today's Daily Note)
- [x] Reliable Android device calendar import (64-bit timestamp bridge fix, native read error Retry, and one-tap filter recovery notices)
- [x] Rebuilt 20-theme Android-first dark and light catalog (**Catppuccin Mocha/Latte** defaults, **AMOLED Black / Pure White**, **Tokyo Night / Day**, **Gruvbox**, **Material**, plus rebuilt **One**, **Dracula**, **Nord**, **Solarized**, **GitHub**, and **VS Code**) with All/Dark/Light Theme Switcher filters
- [x] Fixed GitHub Pages workflow deployment errors by packaging static build output (\`dist/\`) with \`actions/upload-pages-artifact@v3\` for \`actions/deploy-pages@v4\`
- [x] Restricted Markdown viewer checkbox toggling strictly to the checkbox and its subtle padded hit area so clicking or selecting task text never clears or checks items
- [x] Prioritized runtime speed, memory hygiene, and package-size optimizations (single-pass task summaries, indexed wiki-link lookups, selection-delta editor updates, bounded caches, lazy-loaded modals, and trimmed static bundle assets)
- [x] Added unified fenced code block syntax highlighting across editor, preview (with language headers and **Copy** button), and HTML/PDF exports across **Python**, **SQL**, **JSON**, **JS/TS**, **HTML**, **CSS/SCSS**, **XML/SVG**, **YAML**, and **Bash/Shell**
- [x] Added cursor-free inline task checkboxes to \`todo.txt\` and \`done.txt\` for single-tap completion, adjacent \`rec:\` recurring spawning, archive restoration, and automatic suppression in bulk **Select** mode
- [x] Completed scope audit & toolbar slimming: unified Prettier + safe \`markdownlint\` auto-fixes into one **Format** button, collapsed \`H1\`–\`H6\` into a single \`Heading\` picker, added **Minimal / Standard / Full** helper bar presets, and trimmed non-essential link/grammar bloat
- [x] Upgraded \`todo.txt\` with 3 completion behaviors (**In place**, **Move to bottom**, **Auto-archive**) with **Undo**, clickable \`+project\`/\`@context\` filters, **Save Current** custom views, and a scrollable top Quick View + Saved View chip bar
- [x] Added Daily Notes heading completion counters (\`done/total\`) and a quiet cursor-free inline **Roll** button with **Undo**
- [x] Completed speed, memory, and package-slimming pass (per-language lazy code grammars, deferred linting, lazy Settings section chunks, debounced Daily Notes scans, bounded/workspace-cleared caches, and dead-code/dependency pruning)
- [x] Consolidated redundant UI controls (top-bar-only Fast Switcher, top-bar filename task filtering, single **Done** action in bulk Select mode, lint-focused Issues panel, helper-bar Templates/Assets) and scoped Phone Frame strictly to dev/preview builds
- [x] Completed performance, efficiency, and bundle cleanup (lightweight GFM editor parser with lazy fenced code grammars, on-demand calendar/ICS, GitHub sync, and bulk task triage imports, LRU + \`WeakMap\` \`#tag\` index caching with deferred workspace scans, unified mobile/desktop shell controller hook, and dependency/export pruning)
- [x] Stabilized embedded dev preview frames and slimmed the Service Worker bundle (embedded-frame Service Worker gating and \`/dev-sw.js\` cleanup, synchronous disabled-HMR \`/@vite/client\` transport preventing \`SendBeforeConnectError\`, and Worker-pure \`notificationQuickAddCore.ts\` separated from \`@capacitor/*\` native bridge imports)
- [x] Deduplicated \`@lezer/*\` and \`@codemirror/*\` packages and enforced Vite singleton \`resolve.dedupe\` so syntax-highlight \`NodeProp\` rules share one runtime without \`TreeHighlighter\` errors
- [x] Refined Daily Notes plaintext reminders to require lines starting strictly with \`@\` (e.g. \`@1300\` / \`@1:00PM\`) with no leading list markers or checkboxes
- [x] Removed built-in Markdown templates and starter pack seeding; standardized folder-only \`/Templates\` and \`/Templates/Snippets\` files with a single **Templates** helper bar button, \`{{cursor}}\` caret placement, **Save Selection**, inline file editing/deletion, Blank Note defaults, and lean-check export pruning
- [x] Removed redundant floating highlight buttons (**Add to Calendar** and **Add to todo.txt**) from the Markdown editor viewport while keeping **To Cal** and **To Todo** visible in the Markdown helper bar
- [x] Added **To Cal** and **To Daily** buttons to the \`todo.txt\` helper bar (cleaning \`todo.txt\` metadata into pre-filled Calendar events using \`due:\`/\`t:\` dates and copying raw task lines under Today's Daily Note) and reassessed Next Milestones around native Android capture and unified Today triage
- [x] Added the unified **Today** agenda tab (first slot in the Android Bottom Nav, Desktop sidebar, Launch Settings, Fast Switcher, and PWA shortcuts) combining overdue/\`due:\`/\`t:\` tasks from \`todo.txt\` with Today's \`@time\` reminders and Daily Note checkboxes, supporting 1-tap completion/snooze with multi-file **Undo** and direct line jumping without leaving plain text
- [x] Pulled live Android device calendars and session \`.ics\` schedules into a read-only **Calendar** section inside the **Today** agenda (honoring excluded-calendar and all-day filters, showing quiet **Connect calendar** / **Load .ics** onboarding when unconnected, and adding 1-tap **Save to Daily** and **Copy to ToDo** actions with **Undo**)
- [x] Completed memory and DOM virtualization profiling for multi-thousand-line \`todo.txt\` and \`daily-notes.md\` journals (viewport-scoped Markdown/Daily Notes decorations, automatic folding of historical sections > 14 days old with jump-to-unfold, O(1) incremental \`todo.txt\` subline/checkbox updates, 6,000-entry LRU parsing/date caches, shared cached Daily Notes analysis evicted on workspace switch, allocation-free Agenda scans, and 5,000-line/365-day performance benchmarks)
- [x] Fixed chronological Daily Notes date heading placement and added **Share to YAPTO** across Android Share Sheet and installed PWA Web Share Target (formatting Markdown \`[Title](url)\` links and multi-line notes for **Daily Note** or a **New Note**, and single-line tasks for \`todo.txt\`)
- [x] Streamlined mobile navigation and removed swipe gestures: focused mobile navigation on high-reliability one-tap header folder button for the slide-over File Drawer and direct bottom-bar tab switching, removing swipe gesture listeners and gesture settings across the app
- [x] Debounced \`@time\` daily reminder scheduling during active editor typing (flushing immediately on blur, save, or navigation) and deduplicated web and Android notifications strictly by date and time slot to prevent stacked alerts while editing reminder text
- [x] Staged and wired live Android **Today** Home Screen Widget snapshot syncing (\`syncNativeTodayWidget\`), pending widget completion draining in the app shell, and Settings controls (\`todayWidgetFilter\`, \`todayWidgetMaxItems\`, and 1-tap **Pin Widget**)
- [x] Added custom reminder snooze intervals (\`1\`–\`1440m\`), optional quiet hours (with overnight wraparound timestamp deferral), and native Android exact alarm / browser notification delivery controls
- [x] Added upcoming agenda horizon options (1 / 3 / 7 Days) inside **Today** combining scheduled \`todo.txt\` due/threshold items, \`@time\` reminders, and calendar events
- [x] Enriched calendar event imports and saves with optional event descriptions, attendee summaries, and video-call meeting links gated by Settings toggles
- [x] Added Syncthing \`.sync-conflict-*\` pre-conflict snapshot recovery and automatic redundant sibling cleanup on disk & state
- [x] Added GitHub ahead/behind change status checks with 3-way conflict guards on sync modal open
- [x] Fixed extended Markdown checkbox underlines across PWA, Android APK, and desktop: integrated \`ExtendedTaskList\` parser so all six states (\`[ ]\`, \`[x]\`, \`[/]\`, \`[>]\`, \`[<]\`, \`[-]\`) parse as native \`TaskMarker\` tokens (preventing fallback to CommonMark link parsing), hardened \`.cm-task-marker\` and \`.cm-task-marker-glyph\` with atomic inline isolation (\`display: inline-block\`, \`vertical-align: baseline\`, and \`text-decoration: none !important\`), and tagged all task markers with \`spellcheck="false"\`
- [x] Fixed GitHub Actions Android APK Gradle build failures: aligned \`TodayWidgetStore\` and \`TodayWidgetService\` with \`TodayWidgetProvider\` for reminder completion (\`enqueueToggleAndRemoveFromSnapshot\` with \`reminderKey\`), reminder snoozing (\`enqueueSnoozeAndRemoveFromSnapshot\`), and \`open_item\` row intents, and updated the Android APK CI workflow to provision \`platforms;android-36\` and \`build-tools;36.0.0\` matching Capacitor 8
- [x] Fixed the **GitHub Project** link in Android APKs: injected \`VITE_GITHUB_REPOSITORY\` from \`github.repository\` across Android APK and GitHub Pages CI builds, prioritized the YAPTO build repository over personal notes-sync repos and \`github.com\` fallback, pre-filled **Setup Guide** repository defaults, and routed **About YAPTO**, **README**, and **Setup Guide** external links through the native Capacitor browser bridge on Android
- [x] Modularized app architecture and streamlined UX chrome: decomposed \`App.tsx\` into focused domain hooks (\`useDirectoryLifecycle\`, \`useNoteActions\`, \`useTaskAndDailyWorkflows\`, \`useTodayAgendaActions\`, \`useIncomingCaptureActions\`), unified \`DesktopWorkspace\` and \`AndroidShell\` with shared \`workspace/\` shell modules (\`WorkspaceOverflowMenu\`, \`WorkspaceDocumentModals\`, \`WorkspacePrimaryView\`), decluttered the mobile header and overflow menus, trimmed default **Standard** helper bars (preserving **Full** presets), gated Android-only Today widget Settings controls inside the APK, and pruned unused exports and props
- [x] Hardened CI Android APK and GitHub Pages workflows: added cross-run Gradle package caching (\`gradle/actions/setup-gradle@v4\`) and a CI-only Gradle initialization script prepending Google's Maven Central mirror ahead of upstream Maven Central fallback to eliminate \`HTTP 429\` rate-limit errors, and split GitHub Pages deployment into dependent \`build\` and \`deploy\` jobs using \`configure-pages@v5\`, \`upload-pages-artifact@v4\`, and \`deploy-pages@v4\` with explicit \`github-pages\` artifact binding
- [x] Expanded Daily Notes \`@time\` schedule syntax with optional event time ranges (\`@09:00-10:00\`) and stacked lead-time offsets (\`-15m\`, \`-1h\`, \`-1d\`, \`-1h30m\`, \`-0m\`) strictly anchored to leading \`@\` lines: fires notifications at both advance offsets and exact event start (deduplicating \`-0m\`), cancels sibling Web and Android alarms/snoozes on **Mark Done**, renders time ranges and flat-tint offset badges across **Today**, **Settings**, and previews, and strips offset tokens during **To Cal** exports
- [x] Removed spurious gutter folding chevrons from plain multi-line Markdown \`Paragraph\` blocks (including prose wrapped with **Semantic Line Breaks**) while preserving structural folding across headings (\`H1\`–\`H6\`), indented nested list items, fenced/indented code blocks, blockquotes, HTML blocks, and tables
- [x] Hardened Android APK GitHub Releases publishing: replaced \`softprops/action-gh-release@v2\` with an idempotent \`gh\` CLI retry loop recovering cleanly from transient HTTP 500 partial-creation errors (\`gh release view\` -> \`gh release edit\` + \`gh release upload --clobber\`), and excluded \`v*-pre.*\` tags from tag-push triggers to prevent duplicate competing CI runs
- [x] Fixed checkbox-to-bullet/prefix helper conversions (\`toggleLinePrefixTransform\` and \`setHeadingLevelTransform\`) so converting checkboxes with helper buttons swaps the full \`[marker]\` prefix cleanly while preserving indentation, and updated new Daily Notes days to default to **Heading Only (empty)** with a ready-to-type blank line and one-time settings migration from the legacy bullet default
- [x] Decluttered **Today** and stayed out of the way of PlainText: hid unpopulated **Calendar**, **Daily Checklist**, and **Due Today** placeholders until populated or connected (keeping a compact **Load .ics** action in the Today header when no Calendar section is visible); hid zero-issue \`markdownlint\` badges (\`0\` / \`Lint: 0\`) until issues exist; isolated \`.txt\` notes as pure plain text without \`markdownlint\`, AST highlights, folding, preview panes, TOC, Backlinks, or Markdown helper buttons; pruned unused exports; and eliminated Vite's \`dailyCalendar\` dynamic-import chunk warning
- [x] Completed Phase 5 plain-text stability and sync hardening: kept \`.txt\` project scaffolds, Share Capture labels/placeholders, helper bars (removing Markdown date-heading insertion), and rename/move link rewrites free of Markdown interference; fixed case-insensitive todo/daily detection, root-scoped local disk import matching, and stale tab cleanup on delete; stopped background folder refreshes from falsely marking externally updated files as dirty and guarded unlink errors; added GitHub sync re-entrancy locks, sequential conflict queueing, concurrent-edit-safe live note merges, and fail-loudly blob fetch checks; and backed all fixes with unit tests (noting the upstream \`vite-plugin-pwa\` \`inlineDynamicImports\` deprecation warning remains unpatched)

- [x] Fixed Markdown checkbox status glyph contrast in the code editor: removed \`tags.atom\` mapping from \`TaskMarker\` (preventing inherited keyword syntax coloring from tinting \`[ ]\` brackets and inner glyphs identically) and hardened \`.cm-task-marker\` / \`.cm-task-marker-glyph\` descendant span rules so brackets stay muted while \`x\`, \`/\`, \`>\`, \`<\`, and \`-\` retain contrasting bold color across all 20 themes
- [x] Fixed Vite dev \`Invalid hook call\` crashes on lazy-loaded views (e.g., \`TodoView\`) caused by mismatched React \`?v=\` dependency hashes: added \`react\`, \`react-dom\`, \`react-dom/client\`, \`react/jsx-runtime\`, and \`react/jsx-dev-runtime\` to \`resolve.dedupe\` and \`optimizeDeps.include\`
- [x] Upgraded **Today** agenda with temporary **1D / 3D / 7D** horizon switching (keeping **Settings -> Daily Notes & Reminders -> Default Agenda Horizon** as the initial default only), back/forward stepping matched to the active horizon, a Daily Notes-style calendar date picker popover, multi-day upcoming buckets (calendar events, \`@time\` reminders, \`due:\`/\`t:\` tasks, and Daily Checklists), touch-safe checklist drag handles scoped within each subheading (with **Undo**), and pure React inline Markdown formatting (admonitions, bold, italic, strikethrough, inline code, safe external links, \`[[Wiki-Links]]\`, \`#tags\`, and extended checkbox state glyphs)
- [x] Added inline editing and rescheduling directly on the **Today** tab (keeping **Today** as the tab name) via expandable inline editor panels beneath each row for active \`todo.txt\` tasks (text, priority, due, threshold, \`+projects\`/\`@contexts\` with workspace suggestions), \`@time\` reminders (text, date, start/end range, offsets with snooze reset), and Daily Checklists (text, checkbox state, admonition, cross-day moves preserving chronological headings and \`###\` subheadings)—guarded against stale line overwrites and backed by full **Undo** toasts and unit tests
- [x] Aligned Daily Notes calendar imports with strict leading \`@time\` reminder syntax (\`@09:30-10:15\` using ASCII hyphens, plus **Plain Bullet** \`- 09:30-10:15\`, migrating legacy format values transparently), added an optional **Default Reminder Offset** setting (\`None\` default, \`-5m\`/\`-10m\`/\`-15m\`/\`-30m\`/\`-1h\`/\`-1d\`) applied only to strict \`@time\` lines with offset-aware deduplication, and made calendar event rows in **Today** tappable to open the exact event occurrence inside the Android device calendar app (with day-time fallback and subtle notices for \`.ics\`/web entries)
- [x] Fixed stale web bundles in updated Android APKs: disabled PWA Service Worker registration inside native Android WebView builds, purged legacy \`sw.js\` registrations and \`workbox-*\`/\`yapto-*\` caches on startup with a guarded one-shot reload, cleared Android WebView HTTP disk cache cleanly whenever \`versionCode\` changes (preserving user settings, storage, and folder grants), and added automatic PWA \`controllerchange\` reloads for web updates
- [x] Added optional **Mark Past-Day Item Deferred \`[>]\`** rollover toggle (off by default, synced between **Settings → Daily Notes & Reminders → Rollover** and the **Roll Over** modal) that leaves non-preserved rolled-over items on their original past day marked \`[>]\` while copying them to Today or \`todo.txt\`, preserving \`rolloverPreserveStates\` (e.g. \`[/]\`), nested context/subtrees, original markers when **Keep unchanged** is selected, duplicate suppression, and full **Undo** support
- [x] Fixed Daily Notes task rollover reliability & transparency across Modal -> Today, Modal -> \`todo.txt\`, and inline **Roll**: normalized CRLF (\`\\r\\n\`) line endings before parsing/mutating, fixed subheadings mentioning today's ISO date from falsely blocking Today creation, exposed exact \`removedCount\` / \`deferredCount\` / \`keptCount\` outcomes in toast notifications (keeping the modal open if 0 items moved), fixed hook ordering in \`DailyRolloverModal\`, added truthful \`Move\` / \`Copy\` / \`Roll\` action labels and per-row past-day fate cues, and added inline warnings with one-tap **Apply to all** / **Reset to \`[/]\` only** recovery whenever **Keep Past-Day Record For** overrides **Move (remove)** or **Mark \`[>]\` deferred**
- [x] Updated the Daily Notes inline **Roll** button to open the full **Roll Over** modal scoped to that past day (cursor-free, with a compact **Day** strip and one-tap **Show all days** reset) so task selection, **Today**/\`todo.txt\`, **Moved State**, and **Past Day** options are always available, and aligned inline **Roll** visibility strictly with \`ignoredRolloverTasks\`, \`rolloverLookbackDays\`, duplicate suppression, and checkbox states while preserving \`done/total\` ratios
- [x] Stopped \`todo.txt\` rollover from silently adding kept or \`[>]\` deferred tasks into \`ignoredRolloverTasks\` (keeping the ignore list strictly for manual ignores so eligible tasks no longer disappear from every rollover button), kept **Roll Over Tasks** reachable in the Daily Notes Outline menu whenever ignored items exist at \`0\` pending (\`N ignored\`), and clarified the **Ignored Rollover Tasks** helper copy in Settings for easy one-tap restore/clear
- [x] Replaced the **Today** tab rollover banner with a collapsible **Previous Days** section (collapsed by default, showing count and a **Roll over…** link) that lists \`[ ]\`, \`[/]\`, and \`[>]\` open items from earlier Daily Notes within the lookback window with inline **Done**, **In Progress**, **Cancelled**, and **Deferred** actions—marking empty \`[ ]\` past-day lines \`[>]\` while leaving \`[/]\` and \`[>]\` unchanged, adding the updated entry to Today for **Done** / **In Progress** / **Cancelled**, keeping **Deferred** on the past day only without creating or editing Today (disabled on \`[/]\` and \`[>]\` rows), and backing every update with **Undo** toasts and unit tests
- [x] Matched **Previous Days** status update buttons and leading status badges on the **Today** tab to the exact Daily Notes status selector SVG icons inside faint bordered square frames (resting at toned-down opacity, lifting on hover/focus) with descriptive tooltips and single-row alignment alongside the jump-to-source arrow
- [x] Replaced the legacy **Roll Over** system (modal, Rollover settings panel, inline editor **Roll** buttons, and Outline **Roll Over Tasks** menu item) with a unified Daily Notes workflow: **checkbox + status-caret (\`▾\`)** split controls opening the full 6-status / 4-admonition menu on both Today's Daily Checklist and **Previous Days** rows, **Previous Days** expanded by default below Today/upcoming content and above **Completed Today**, **\`[<]\` Scheduled** migration to \`todo.txt\` via the draft export modal with multi-file **Undo**, a **Review** modal (from **Previous Days** and the Daily Notes Outline menu) for atomic bulk triage, and a single **Previous Days Lookback Window** setting under **Daily Notes & Reminders → Format & Template**
- [x] Hardened Android APK bundle updates to eliminate stuck legacy Service Worker / WebView caches: emitted a self-destructing cleanup-only \`sw.js\` in \`VITE_NATIVE_APK=true\` builds (skipping Workbox \`precacheAndRoute\`, clearing \`workbox-*\`/\`yapto-*\` caches, unregistering itself, and reloading same-origin clients), set \`LOAD_NO_CACHE\` on Android's \`ServiceWorkerController\` (API 24+), added an upgrade-only one-shot \`webView.post(webView::reload)\` after \`webView.clearCache(true)\` on \`versionCode\` changes (preserving user data and folder grants), added a fail-fast CI verification step on Android \`sw.js\`, and surfaced the installed **Build** version, \`versionCode\`, and short commit SHA in **Settings → About** (updating the stale \`Inline Rollover\` label to \`Review Triage\`)
- [x] Upgraded **Previous Days** to full Today/Agenda parity (subheading-scoped drag reordering, checkbox + status-caret split menu, inline **Edit** panel, and jump-to-source arrow), renamed **Task due today** to **Inbox item** adding plain undated tasks directly to \`todo.txt\`, enabled all 6 status options in **Review Incomplete Items** (both bulk footer buttons and per-row \`CheckboxStatusMenu\` menus, allowing \`[>]\` on any selected item and full transitions on \`[<]\` items), and added **Auto-migrate \`[<]\` scheduled items to \`todo.txt\`** under **Settings → Daily Notes & Reminders → Format & Template** to silently format, deduplicate, and append \`[<]\` items anywhere (**Today**, **Previous Days**, **Review**, **Daily Notes editor**, **Markdown preview**) with multi-file **Undo**
- [x] Completed **Lean Check: Code & UI/UX Cleanup** — removed retired Rollover functions, types, editor callbacks, and settings keys (keeping \`rolloverLookbackDays\` and stripping legacy keys on load), removed empty-item gates so **Review** always opens cleanly (showing **All caught up!** when empty), introduced shared \`CheckboxSplitButton\` chrome across **Today**, **Previous Days**, and **Review**, unified **Today** and **Previous Days** checklist row rendering, kept **Edit**/**Jump** controls at \`40px\` width × \`44px\` minimum height, switched Review \`in todo.txt\` metadata to unboxed inline text with a crisp wrapping bulk footer, and updated stale documentation and tests
- [x] Excluded **\`[<]\` Scheduled** items from **Review Incomplete Items** (removing the **Scheduled** filter chip and \`in todo.txt\` row annotation) and from the Daily Notes Outline open count, while keeping \`[<]\` items editable in Daily Notes and **Previous Days** and keeping all 6 target status actions (including **Scheduled**) and **To \`todo.txt\`** available inside **Review**
- [x] Removed the redundant **Spaced (\`"- "\`)** Daily Notes starter option (migrating any stored \`spaced-bullet\` setting to **Heading Only (\`none\`)** on load) and pinned unprioritized \`todo.txt\` **Inbox** tasks to the top when sorting by priority in both ascending and descending order
- [x] Added a built-in **Read Quick Start** viewer alongside **Read Full README** in **Settings → About**, reusing the shared Markdown reader modal so users with existing local folders always have the latest guide without overwriting files on disk

## Next Milestones

### Phase 5: Plain-Text Stability & Polish

- [x] Maintain zero-intrusion \`.txt\` plain-text editing across mobile, desktop, and share capture without unwanted Markdown scaffolding or formatting passes
- [x] Keep **Today** agenda, helper bars, and status chrome quiet until content, connected calendars, or lint issues actually exist
- [x] Keep Android SAF folder loading, GitHub sync conflict checks, and startup performance lean and reliable

### Phase 6: Flow Clarity & Daily GTD Rhythm

- [ ] Unify capture semantics across **Inbox item**, **Quick Capture**, and **Share** (one clear rule for plain undated Inbox vs. dated \`due:today\`, with aligned button wording)
- [ ] Surface quiet tabular GTD counts on **Quick View** chips (**Inbox**, **Engage**, **Follow-Up**) matching the Outline open count
- [ ] Add one-tap **Clarify Inbox** guidance for assigning priorities and optional \`due:\`/\`t:\` dates to unprioritized top-of-list tasks
- [ ] Clarify **Review** end-of-day decision framing (**Finish / Drop**, **Move to Today**, **Send to \`todo.txt\` Inbox**) while keeping all 6 status actions one tap away
- [ ] Trim remaining low-value overlapping settings and add concise 1-line subtitles on **Engage**, **Follow-Up**, and **Someday (Z)** so priority-letter conventions are self-documenting
- [ ] Add a lightweight **Weekly Review** entry point guiding through existing views (*Clear past Daily Notes → Process \`todo.txt\` Inbox → Check Follow-Up \`(D)/(W)\` → Scan Someday \`(Z)\` → Archive completed tasks*) with zero new file formats

See [[Quick-Start]] (or **Settings → About → Read Quick Start**) for keyboard shortcuts, plaintext syntax, and quick capture tips.
`;

  const nowMs = now.getTime();

  return [
    {
      id: 'note-todo-txt',
      name: 'todo.txt',
      path: '/',
      content: todoContent,
      modifiedAt: nowMs,
      createdAt: nowMs - 86400000,
      isTodo: true,
      isDiskFile: true,
      tags: ['tasks', 'todo'],
      syncStatus: 'synced',
    },
    {
      id: 'note-daily-notes',
      name: 'daily-notes.md',
      path: '/',
      content: dailyNotesContent,
      modifiedAt: nowMs,
      createdAt: nowMs - 86400000 * 2,
      isQuickNote: true,
      isDiskFile: true,
      tags: ['journal', 'daily'],
      syncStatus: 'synced',
    },
    {
      id: 'note-quick-start',
      name: 'Quick-Start.md',
      path: '/',
      content: quickStartContent,
      modifiedAt: nowMs - 3600000,
      createdAt: nowMs - 86400000 * 3,
      isBookmarked: true,
      isDiskFile: true,
      tags: ['quickstart', 'docs'],
      syncStatus: 'synced',
    },
    {
      id: 'note-roadmap',
      name: 'Roadmap.md',
      path: '/Projects',
      content: projectContent,
      modifiedAt: nowMs - 7200000,
      createdAt: nowMs - 86400000 * 4,
      isDiskFile: true,
      tags: ['projects'],
      syncStatus: 'synced',
    },
  ];
}

function getQuickStartContent(todayHeader?: string): string {
  const header = todayHeader || buildDailyNoteHeader(new Date(), 'YYYY-MM-DD ddd', 2);
  return `# Quick Start

Welcome to **Yet Another PlainText Organizer (YAPTO)**—a daily-driver plain-text Markdown notebook, Daily Notes journal, and \`todo.txt\` GTD task organizer built around real files on disk, not a heavy "second brain" PKM suite. You can always open the latest version of this guide under **Settings -> About -> Read Quick Start** (starter copies of \`Quick-Start.md\` are only written automatically into a newly linked **empty** folder and are never overwritten—edit, rename, or delete your local copy anytime).

## Daily & Weekly Rhythm

- **Capture**: Drop fleeting thoughts into **Today -> Inbox item** (plain undated task at the top of \`todo.txt\`), **Quick Capture**, or **Share to YAPTO**—and log time-bound events or reflections inside \`daily-notes.md\`.
- **Clarify (\`todo.txt\`)**: Unprioritized items stay at the top when sorting by priority so your **Inbox** is never buried. Assign priorities (\`(A)–(C)\` **Engage**, \`(D)/(W)\` **Follow-Up**, \`(L)\` Later, \`(Z)\` **Someday/Maybe**) plus optional \`due:\`/\`t:\` dates.
- **Work (\`Today\`)**: Focus on today's calendar, \`@time\` reminders, due/threshold \`todo.txt\` items, and today's Daily Note checkboxes in one calm view.
- **Review**: End the day by clearing \`[ ]\`, \`[/]\`, and \`[>]\` past items in **Previous Days** or **Review** until it shows **All caught up!** (\`[<]\` scheduled items bridge to \`todo.txt\` and never clutter Review). Once a week, scan **Follow-Up**, revisit **Someday (Z)**, and archive completed tasks to \`done.txt\`.

## Everyday Basics

- **Unified Today Agenda**: Tap the **Today** sun tab in the Bottom Nav (or Desktop sidebar / **Fast Switcher** / **Settings -> Workspace & Files -> Default Screen on Launch**) to see your overdue and \`due:\`/\`t:\` tasks from \`todo.txt\`, \`@time\` reminders, Daily Notes checkboxes, and live **Calendar** events (once connected or loaded via **Load .ics**). Tap any Android device calendar row to jump straight to that event in your device calendar (keeping **Daily** and **ToDo** separate; \`.ics\` and web entries show a subtle notice). Toggle **1D / 3D / 7D** right in the Today header to temporarily switch views without changing **Default Agenda Horizon** in Settings, step back/forward by the active horizon, or click the date heading to open the calendar picker. Use **Inbox item** to add a plain undated task directly to \`todo.txt\` or **Daily item** to log to Today. **Previous Days** rows (expanded by default below Today content and upcoming days, right above **Completed Today**) match Today rows with drag reordering within each past day's \`###\` subheading, checkbox + status-caret (\`▾\`) split controls (all 6 statuses + \`!\`, \`*\`, \`?\`, \`"\`), inline **Edit**, and jump-to-source arrows. Marking **\`[<]\` Scheduled** opens the \`todo.txt\` draft export dialog—or silently auto-migrates with duplicate skipping and multi-file **Undo** everywhere (Today, Previous Days, Review, editor, and preview) when **Auto-migrate \`[<]\` scheduled items to \`todo.txt\`** is enabled under **Settings -> Daily Notes & Reminders -> Format & Template**. Tap **Review** (in **Previous Days** or Daily Notes Outline) to mass-triage with all 6 enabled bulk status buttons, per-row status-caret menus, and **To \`todo.txt\`**. Daily Checklist items render inline formatting (**bold**, *italic*, ~~strike~~, \`code\`, links, \`[[Wiki-Links]]\`, \`#tags\`, and admonition badges). Tap the edit button on active tasks (text, priority, due, threshold, tags), \`@time\` reminders (date, time/end range, offsets), or Daily Checklist items (text, state, admonition, move to another day preserving \`###\` subheadings) to reschedule or edit inline—with stale-line guards and **Undo** on every change. Unpopulated **Calendar**, **Daily Checklist**, and **Due Today** sections stay hidden until they have items.
- **Plain-Text Folder & Pure \`.txt\` Notes**: All notes live directly inside the device folder you choose—never hidden in AppData. Standard \`.txt\` notes (outside \`todo.txt\`/\`done.txt\`) open blank, scaffold cleanly as plain text, stay skipped by automatic link rewrites on rename/move, match Share Capture prompts to \`.txt\`, and run with zero \`markdownlint\`, syntax highlighting, folding, Backlinks, preview panes, date-heading buttons, or Markdown-only toolbar clutter, while \`.md\` files keep full Markdown tooling. Manage your folder, \`/Templates\`, \`.yapto/snapshots/\` version history, and core paths in **Settings -> Workspace & Files**—backed by single-pass Android SAF loading, viewport-scoped rendering, incremental \`todo.txt\` updates, automatic historical Daily Notes folding (> 14 days old), lazy-loaded code grammars and Settings sections, and 6,000-entry LRU caches cleared on folder switch.
- **Tasks (\`todo.txt\`), Clickable Tags & Quick Views**: Track priorities (\`(A)\`–\`(C)\` focus, \`(D)\` Delegated, \`(L)\` Later, \`(W)\` Waiting, \`(Z)\` Someday/Maybe), \`+projects\`, \`@contexts\`, \`due:YYYY-MM-DD\`, thresholds (\`t:\`), hidden items (\`h:1\`), and recurrence (\`rec:+1w\`). Tap the inline checkbox at the start of any task cursor-free—configuring **In place**, **Move to bottom**, or **Auto-archive to \`done.txt\`** in **Settings -> Toolbars, Tasks & Quick Add** (each toggle spawns any next \`rec:\` task with an **Undo** banner; \`done.txt\` clicks restore straight back to \`todo.txt\`). Tap any \`+project\` or \`@context\` token directly in an unfocused task line to toggle that tag filter, or switch using the top chip strip (**All**, **Engage**, **Follow-Up**, **Inbox**, **Someday (Z)**) and custom **Saved Views** (tap \`todo.txt\` in the top bar -> **Filter**). Creation/completion dates and colored \`due:\`/\`t:\` tokens render on a clean second line until you tap to edit; optional task-line buttons (including **To Cal** via the **Full** preset) stay customizable in Settings and dimmed until you place a cursor while **To Daily**, **Sort** (\`x Date\`, and priority sort keeping unprioritized **Inbox** tasks at the top), **Archive**, **Select** bulk triage, and Quick Add stay ready.
- **Daily Notes, Progress & Calendar (\`daily-notes.md\`)**: Entries group under rolling date sections like \`${header}\` with quiet inline checklist counters (\`done/total\`) beside each heading. New days start clean with just the date heading and a ready-to-type blank line (no leading \`-\` unless you opt into a starter or template in **Settings -> Daily Notes & Reminders**). Clicking any empty calendar day inserts its date heading chronologically matching your journal order and places your cursor on the blank line underneath. Use **Review Incomplete Items** in the Outline menu (or **Review** on the **Today** tab—always openable, showing an **All caught up!** state when empty) to mass-triage open, in-progress, and deferred items from earlier days across all 6 statuses within your **Previous Days Lookback Window** (\`[<]\` scheduled items are excluded from **Review** and the Outline open count), enable **Auto-migrate \`[<]\` scheduled items to \`todo.txt\`** to send scheduled items automatically with duplicate skipping and **Undo**, import \`.ics\` or visible Android device calendar events (emitting strict \`@09:30-10:15\` reminder lines with an optional default advance offset or plain \`- 09:30-10:15\` bullets), or tap **To Cal** / **To Todo** in the Markdown helper bar.
- **Checkboxes & Admonitions**: Track standard and extended task states (\`[ ]\`, \`[x]\`, \`[/]\`, \`[>]\`, \`[<]\`, \`[-]\`) with zero underlines or spellcheck squiggles across editor, PWA, APK, and desktop. In Markdown preview, tap directly on the checkbox or its padded hit area to toggle \`[ ]\`/\`[x]\` without clicking task text, and add inline admonition markers (\`!\` Important, \`*\` Priority, \`?\` Question, \`"\` Quote) right after a bullet or checkbox (e.g. \`- [ ] ! Call client\`).
- **Daily Reminders (\`@time\`)**: Start lines strictly with \`@\` in \`daily-notes.md\` (with no leading bullets or checkboxes) using \`@1300\`, \`@13:00\`, \`@1:00PM\`, optional end ranges (\`@09:00-10:00\`), optional dates (\`@20261129 13:00\`), and lead-time offsets (\`@12:34 -15m\`, \`@09:00-10:00 -1h -15m -0m\`, \`-1d\`, \`-1h30m\`). Offsets fire both ahead of time (\`In 15m · ...\`) and at exact event start (\`-0m\` deduplicates cleanly), show time ranges plus offset badges in **Today** and **Settings**, strip cleanly on **To Cal**, debounce while typing, and share **Mark Done** cancellation across sibling alarms. Configure snooze and inspect upcoming alerts in **Settings -> Daily Notes & Reminders**.
- **Folder-Only Templates & Snippets**: New notes open cleanly as blank notes by default with optional selection from any \`.md\` or \`.txt\` file placed directly in \`/Templates\` (excluding \`/Templates/Snippets\`). Tap **Templates** on the Markdown helper bar to insert \`/Templates\` notes or reusable snippets in \`/Templates/Snippets\`, create/edit/delete files directly inside the modal, capture highlights via **Save Selection**, and use \`{{cursor}}\` alongside \`{{date}}\`/\`{{time}}\`/\`{{title}}\` for instant caret placement.
- **Links, Assets & Search**: Hop between files with \`[[Roadmap]]\` or \`[Roadmap](Projects/Roadmap.md)\`, view Backlinks, store relative images/files under \`/assets\`, filter \`#tags\`, and search full note contents with **Quick Switcher**.
- **Formatting, Code Blocks & Semantic Line Breaks**: Both Markdown notes and \`todo.txt\` support Android soft-keyboard swipe typing, predictive text suggestions, clean structural gutter fold chevrons (for headings, nested lists, code blocks, blockquotes, and tables, without cluttering plain multi-line paragraphs), and a compact \`Heading\` (\`H#\`) picker (start with the streamlined **Standard** helper bar or switch between **Minimal**, **Standard**, and **Full** helper presets in **Settings -> Toolbars, Tasks & Quick Add** for **Indent/Outdent**, **Move Line Up/Down**, and **To Cal**; tapping Bullet, Numbered, Quote, or Heading on a checkbox line swaps the \`[ ]\` prefix cleanly while preserving indentation). Native spell check focuses strictly on prose while skipping code blocks, \`#tags\`, links, and URLs, and \`markdownlint\` status badges stay hidden whenever a note has zero issues. Fenced code blocks (\`\`\`arcade\`, \`\`\`python\`, \`\`\`sql\`, \`\`\`json\`, \`\`\`js\`, \`\`\`ts\`, \`\`\`html\`, \`\`\`css\`, \`\`\`xml\`, \`\`\`yaml\`, \`\`\`bash\`) highlight live across editor, preview (with language headers and **Copy**), and HTML/PDF exports, with **ArcGIS Arcade** built in offline. Press \`Ctrl/Cmd+Shift+F\` (or tap **Format**) to run safe lint auto-fixes, Prettier, and optional **Semantic Line Breaks** in one pass.
- **Settings, Navigation, Quick Capture & Sync**: Search across all 6 Settings categories or reset individual sections anytime, and switch manually or with **Follow System** (defaulting to **Catppuccin Latte** / **Catppuccin Mocha**) across 20 Android-first themes and optional Android **App Launcher Icon** variants (**Default Badge**, **Line-Art Auto**, **Line-Art Light**, **Line-Art Dark** plus **Pin Icon to Home Screen**) under **Settings -> Editor & Appearance**. On mobile, tap the top-left folder button to open the Notebook File Drawer (tap outside or press Back to dismiss), find **Fast Switcher**, **Version Snapshots**, **Export**, and **Desktop View** inside the overflow menu, switch primary views (**Today**, **Tasks**, **Daily Notes**, **Notes**) with one tap in the bottom bar, tap \`+\` for Quick Add right above your keyboard, pin the Quick Add notification or Android **Today** Home Screen Widget (shown automatically inside the APK for completing tasks, snoozing \`@time\` reminders, or jumping to source lines), send text or links via **Share to YAPTO** (Android Share Sheet & PWA), update cleanly in place via cached, mirror-backed, retry-hardened **GitHub Releases** APKs built on Java 21 and Android SDK 36 (with SHA-256 verification under **Setup Guide -> App Updater**, a self-destructing cleanup-only \`sw.js\` with zero Workbox precaching, \`LOAD_NO_CACHE\` Service Worker checks, automatic WebView cache flush plus one-shot reload on \`versionCode\` upgrades keeping folders and preferences intact, and installed **Build** version/code/commit SHA plus **GitHub** project link under **About YAPTO**), and host or sync via two-stage **GitHub Pages** deployments, **GitHub** repository sync (with overlap guards, queued conflict resolution, concurrent-edit protection, and fail-fast download checks), or \`.zip\`/\`.json\` backups under **Settings -> Sync & Backups**.
`;
}
