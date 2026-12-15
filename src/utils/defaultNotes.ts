import { NoteFile } from '../types';
import { buildDailyNoteHeader } from './dateFormatter';

export function createInitialNotes(): NoteFile[] {
  const now = new Date();
  const todayHeader = buildDailyNoteHeader(now, 'YYYY-MM-DD ddd', 2);

  // Yesterday date for journal context
  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const yesterdayHeader = buildDailyNoteHeader(yesterday, 'YYYY-MM-DD ddd', 2);

  const todayDateStr = now.toISOString().split('T')[0];
  const tmrwDateStr = new Date(now.getTime() + 86400000).toISOString().split('T')[0];
  const in4dDateStr = new Date(now.getTime() + 86400000 * 4).toISOString().split('T')[0];
  const in10dDateStr = new Date(now.getTime() + 86400000 * 10).toISOString().split('T')[0];
  const in25dDateStr = new Date(now.getTime() + 86400000 * 25).toISOString().split('T')[0];

  const todoContent = `(A) ${todayDateStr} Review daily priorities and agenda +workspace @office due:${todayDateStr} rec:+1d
(B) ${todayDateStr} Sync markdown notes with GitHub @cloud due:${tmrwDateStr} rec:+1w
(C) ${todayDateStr} Test threshold date support +notes t:${in4dDateStr}
(D) ${todayDateStr} Verify custom markdown indent spaces (2 spaces vs Tab) due:${in10dDateStr}
(E) ${todayDateStr} Try the new color themes +design t:${in25dDateStr}
(F) ${todayDateStr} Test cursor-to-top setting when opening files @tasks
(G) ${todayDateStr} Template: Monthly security and backup audit @ops h:1
x 2026-10-09 Setup daily-notes.md with Daily Notes rolling headers pri:A
x 2026-10-08 Configure Android and Desktop web layout pri:B
`;

  const dailyNotesContent = `${todayHeader}

- [x] Launch Android & Desktop app
- [ ] ! Review sprint backlog and todo.txt tasks
- [ ] @1:00PM Daily check-in and agenda review
- [ ] Test cross-device synchronization with GitHub
- Working on notes formatting and custom indent configurations.

${yesterdayHeader}

- Completed daily standup and reviewed feature requirements.
- Configured Daily Notes journal formatting rules.
- Set up direct notebook directory storage.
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

## Next Milestones

- [x] Android Share-to-YAPTO text and link capture into \`todo.txt\`, Today's Daily Note, or a new note
- [x] Android Home Screen Widget for Today & Quick Capture displaying active \`todo.txt\` tasks and Daily Notes checklist items with 1-tap completion, Quick Add, and theme-token synchronization
- [x] Streamline mobile navigation (tap-to-open top-bar drawer button, direct tab switching, and clean gesture-free task interactions)

See [[Quick-Start]] for keyboard shortcuts, plaintext syntax, and quick capture tips.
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

Welcome to **Yet Another PlainText Organizer (YAPTO)**—an everyday plain-text notebook, Daily Notes journal, and \`todo.txt\` task organizer, not a heavy "second brain" PKM suite. Use this starter note as a quick cheat sheet—edit, rename, or delete it anytime.

## Everyday Basics

- **Unified Today Agenda**: Tap the **Today** sun tab in the Bottom Nav (or Desktop sidebar / **Fast Switcher** / **Settings -> Workspace & Files -> Default Screen on Launch**) to see your live **Calendar** schedule (Android device calendars or quiet **Load .ics** imports without auto-editing files), overdue and \`due:\`/\`t:\` tasks from \`todo.txt\`, Today's \`@time\` reminders, and Today's Daily Notes checkboxes in one view without leaving plain text. Check off tasks, mark or snooze reminders, reopen items under **Completed Today**, or save/copy calendar events into Today's Daily Note or \`todo.txt\` directly with multi-file **Undo**, add a task due today or Daily item in one tap, or tap any arrow icon to jump straight to that line in \`todo.txt\`, \`done.txt\`, or \`daily-notes.md\`.
- **Plain-Text Folder**: All notes live directly inside the device folder you choose—never hidden in AppData. Manage your folder, \`/Templates\`, local \`.yapto/snapshots/\` version history, and core paths in **Settings -> Workspace & Files**—backed by viewport-scoped Markdown/Daily Notes rendering, incremental \`todo.txt\` line/checkbox updates tuned for multi-thousand-line files, a deduplicated lightweight GFM editor parser, indexed link and \`#tag\` lookups, single-pass task summaries, debounced shared Daily Notes analysis, Worker-pure Service Worker Quick Add helpers with embedded-frame registration isolation, 6,000-entry LRU-bounded parsing/date caches (cleared on workspace switch), and on-demand lazy-loaded code grammars, calendar imports, GitHub sync, bulk task triage, linters, formatter, and Settings sections for fast performance and a lean install footprint.
- **Tasks (\`todo.txt\`), Clickable Tags & Quick Views**: Track priorities (\`(A)\`–\`(C)\` focus, \`(D)\` Delegated, \`(L)\` Later, \`(W)\` Waiting, \`(Z)\` Someday/Maybe), \`+projects\`, \`@contexts\`, \`due:YYYY-MM-DD\`, thresholds (\`t:\`), hidden items (\`h:1\`), and recurrence (\`rec:+1w\`). Tap the inline checkbox at the start of any task without opening the keyboard—configuring **In place**, **Move to bottom**, or **Auto-archive to \`done.txt\`** in **Settings -> Toolbars, Tasks & Quick Add** (each toggle spawns any next \`rec:\` task and includes an **Undo** banner; \`done.txt\` clicks restore straight back to \`todo.txt\`). Tap any \`+project\` or \`@context\` token directly in an unfocused task line to toggle that tag filter cursor-free, or switch in one tap using the scrollable chip strip (**All**, **Engage**, **Follow-Up**, **Inbox**, **Someday (Z)**) and custom **Saved Views** created via **Save Current** by tapping \`todo.txt\` in the top bar. Creation/completion dates and colored \`due:\`/\`t:\` tokens (with relative hints) render cleanly on a second line beneath each task until you tap to edit raw text, and task-line helper buttons (including **To Cal** to pre-fill a Calendar event using \`due:\`/\`t:\` dates and **To Daily** to copy raw task lines under Today's Daily Note) stay dimmed until you tap into a task while **Sort**, **Archive**, **Select**, and Quick Add stay active.
- **Daily Notes, Progress & Calendar (\`daily-notes.md\`)**: Entries group under rolling date sections like \`${header}\` with quiet inline checklist counters (\`done/total\`) beside each heading, automatically folding historical entries older than 14 days on open (and expanding immediately when jumping via the strip or search) so multi-year journals stay responsive. Clicking any empty calendar day inserts its new date heading in chronological position matching your journal order. Tap the inline **Roll** button beside any past date heading to move unfinished tasks straight to Today cursor-free (with **Undo**), open the full **Roll Over** modal, import \`.ics\` or visible Android device calendar events, or tap **To Cal** (**Send to Calendar**) or **To Todo** (**Add to todo.txt**) in the Markdown helper bar to review and copy tasks into \`todo.txt\` while keeping your note untouched.
- **Checkboxes & Admonitions**: Track states (\`[ ]\`, \`[x]\`, \`[/]\`, \`[>]\`, \`[<]\`, \`[-]\`)—in Markdown preview, tap directly on the checkbox (or its subtle padded hit area) to toggle \`[ ]\`/\`[x]\` without clicking task text triggering changes—and add inline admonition markers (\`!\` Important, \`*\` Priority, \`?\` Question, \`"\` Quote) right after a bullet or checkbox (e.g. \`- [ ] ! Call client\`).
- **Daily Reminders (\`@time\`)**: Start lines strictly with \`@\` in \`daily-notes.md\` (e.g. \`@1300\`, \`@13:00\`, \`@1:00PM\`, or an optional leading date like \`@20261129 13:00\` with no leading bullets or checkboxes) to schedule notifications with **Mark Done** and **Snooze** actions. Active typing is debounced and reminders deduplicate by date and time slot so editing a reminder line never triggers duplicate stacked alerts. Configure snooze and view upcoming alerts in **Settings -> Daily Notes & Reminders**.
- **Templates & Snippets (\`/Templates\`)**: New notes open cleanly as blank notes by default with optional selection from any \`.md\` or \`.txt\` file in \`/Templates\`. Tap **Templates** on the Markdown helper bar to insert \`/Templates\` files or reusable snippets saved as individual files in \`/Templates/Snippets\`, save highlighted text via **Save Selection**, edit or delete template files in place, and use \`{{cursor}}\` alongside \`{{date}}\`/\`{{time}}\`/\`{{title}}\` for instant caret placement.
- **Links, Assets & Search**: Hop between files with \`[[Roadmap]]\` or \`[Roadmap](Projects/Roadmap.md)\`, view Backlinks, store relative images/files under \`/assets\`, filter \`#tags\`, and search full note contents with **Quick Switcher**.
- **Formatting, Code Blocks & Helper Presets**: Both Markdown notes and \`todo.txt\` support Android soft-keyboard swipe typing, predictive text suggestions, clean gutter fold chevrons on headings, blocks, and nested list items, a unified \`Heading\` (\`H#\`) picker, and one-tap **Move Line Up/Down** reordering (choose **Minimal**, **Standard**, or **Full** helper bar presets in **Settings -> Toolbars, Tasks & Quick Add**). Fenced code blocks (\`\`\`python\`, \`\`\`sql\`, \`\`\`json\`, \`\`\`js\`, \`\`\`ts\`, \`\`\`html\`, \`\`\`css\`, \`\`\`xml\`, \`\`\`yaml\`, \`\`\`bash\`) highlight live in both editor and preview (with language headers and a one-tap **Copy** button) as well as HTML/PDF exports. Press \`Ctrl/Cmd+Shift+F\` (or tap **Format**) to auto-fix lint issues and format Markdown in one pass. Cursor-scoped formatting buttons stay dimmed until you tap into the note, while **Format** and Quick Add stay active.
- **Settings, Navigation, Quick Capture & Sync**: Search across all 6 Settings categories or reset individual sections anytime, and switch manually or with **Follow System (Light/Dark)** (defaulting to **Catppuccin Latte** / **Catppuccin Mocha**) across 20 Android-first themes tuned for OLED displays, low-light screens, and daylight glare under **Settings -> Editor & Appearance**. On mobile, tap the folder menu button in the top app bar to open the Notebook File Drawer (tap outside or press Back to dismiss), tap primary bottom-bar views (**Today**, **Tasks**, **Daily Notes**, **Notes**) to switch tabs cleanly, tap \`+\` in the bottom bar to use Quick Add right above your keyboard, pin the persistent Quick Add notification, share text or links straight from the Android Share Sheet or installed PWA share target (**Share to YAPTO** formats \`[Title](url)\` links and multi-line notes into **Daily Note**, a **New Note**, or single-line \`todo.txt\` tasks), install YAPTO offline or update via versioned pre-release APKs on **GitHub Releases** (with open-source package updaters like Obtainium—if an updater reports a certificate mismatch, compare **Signing SHA-256 (Obtainium)** in **Setup Guide -> App Updater** against **Verified APK SHA-256** in the GitHub Release notes, confirm \`ANDROID_DEBUG_KEYSTORE_BASE64\` is saved under **Repository secrets**, and do a one-time clean reinstall and Obtainium hash refresh over any older build without mixing \`-release.apk\` tracks), and configure **GitHub** sync, keystore secrets (via Desktop or **Android Termux**), or \`.zip\`/\`.json\` backups under **Settings -> Sync & Backups**.
`;
}
