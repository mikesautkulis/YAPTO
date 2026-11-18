import { NoteFile } from '../types';
import { buildDailyNoteHeader, buildTimestampEntry } from './dateFormatter';

export function createInitialNotes(): NoteFile[] {
  const now = new Date();
  const todayHeader = buildDailyNoteHeader(now, 'YYYY-MM-DD ddd', 2);
  const todayTime = buildTimestampEntry(now, undefined, 3);

  // Yesterday date for journal context
  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const yesterdayHeader = buildDailyNoteHeader(yesterday, 'YYYY-MM-DD ddd', 2);
  const yesterdayTime = buildTimestampEntry(yesterday, undefined, 3);

  const todayDateStr = now.toISOString().split('T')[0];
  const tmrwDateStr = new Date(now.getTime() + 86400000).toISOString().split('T')[0];
  const in4dDateStr = new Date(now.getTime() + 86400000 * 4).toISOString().split('T')[0];
  const in10dDateStr = new Date(now.getTime() + 86400000 * 10).toISOString().split('T')[0];
  const in25dDateStr = new Date(now.getTime() + 86400000 * 25).toISOString().split('T')[0];

  const todoContent = `(A) ${todayDateStr} Review daily priorities and agenda +workspace @office due:${todayDateStr} rec:+1d
(B) ${todayDateStr} Sync markdown notes with Google Drive and Dropbox @cloud due:${tmrwDateStr} rec:+1w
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
- [ ] Review sprint backlog and todo.txt tasks
- [ ] Test cross-device synchronization with Dropbox, Google Drive, and GitHub
- Working on notes formatting and custom indent configurations.

${yesterdayHeader}

- Completed daily standup and reviewed feature requirements.
- Configured Daily Notes journal formatting rules.
- Set up local file access and offline persistence.
`;

  const welcomeContent = getCanonicalWelcomeContent(todayHeader);

  const projectContent = `# Project Architecture & Roadmap

## Overview

Modular architecture supporting offline-first Android and desktop web workflows.

| Component | Responsibility | Status |
| :--- | :--- | :--- |
| Storage Engine | IndexedDB + LocalStorage | Active |
| Daily Notes | Rolling Daily Notes journal format | Active |
| Markdown Tooling | Prettier Format & markdownlint Fix | Active |
| Cloud Sync | Google Drive, Dropbox & GitHub two-way sync | Active |
| Theme Engine | 10 high-contrast and coding themes | Active |

### Completed Milestones

- [x] Export notes to PDF and standalone HTML
- [x] Tag-based fast filter in notebook browser
- [x] Two-way sync across Google Drive, Dropbox, and GitHub

See [[Welcome]] for feature guide and setup instructions.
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
      tags: ['journal', 'daily'],
      syncStatus: 'synced',
    },
    {
      id: 'note-welcome',
      name: 'Welcome.md',
      path: '/',
      content: welcomeContent,
      modifiedAt: nowMs - 3600000,
      createdAt: nowMs - 86400000 * 3,
      isBookmarked: true,
      tags: ['docs', 'guide'],
      syncStatus: 'synced',
    },
    {
      id: 'note-roadmap',
      name: 'Roadmap.md',
      path: '/Projects',
      content: projectContent,
      modifiedAt: nowMs - 7200000,
      createdAt: nowMs - 86400000 * 4,
      tags: ['projects'],
      syncStatus: 'synced',
    },
  ];
}

export function getCanonicalWelcomeContent(todayHeader?: string): string {
  const header = todayHeader || buildDailyNoteHeader(new Date(), 'YYYY-MM-DD ddd', 2);
  return `# Welcome to Yet Another PlainText Organizer (YAPTO)

<svg width="40" height="40" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="YAPTO plain-text bracket and cursor icon"><rect x="1.75" y="1.75" width="20.5" height="20.5" rx="5.25" stroke="currentColor" stroke-width="1.5" stroke-opacity="0.32" /><path d="M9.25 6.75H6.75V17.25H9.25" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" /><path d="M14.75 6.75H17.25V17.25H14.75" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" /><line x1="12" y1="7" x2="12" y2="17" stroke="var(--preview-accent, #38bdf8)" stroke-width="2.35" stroke-linecap="round" /></svg>

**Yet Another PlainText Organizer (YAPTO)** is an offline-first Markdown notebook, Daily Notes journal, and \`todo.txt\` task manager built around plain text. No proprietary databases, no vendor lock-in—everything lives in portable \`.md\` and \`.txt\` files.

## Core Workflows

### 1. \`todo.txt\` & \`done.txt\` Task Management

- **Priorities & Contexts**: Use \`(A)\`–\`(Z)\`, \`+project\`, and \`@context\` tags with real-time syntax highlighting, autocomplete, sorting, and interactive filtering.
- **Quick Add Bar**: Capture new tasks or daily notes rapidly from the Mobile Quick Add dock with priority, date, and cursor-smart list prefix insertion.
- **Urgency Date Tiers**: Color-coded proximity tiers for \`due:YYYY-MM-DD\` and threshold \`t:YYYY-MM-DD\` tags.
- **Recurring Tasks (\`rec:\`)**: Add \`rec:+1w\` (strict schedule) or \`rec:1d\` (relative to completion) to automatically spawn the next occurrence when checked off.
- **Cancelled / Won't-Do Tasks (\`status:cancelled\`)**: Mark tasks as won't-do from the helper bar using standard \`x\` prefix + \`status:cancelled\`—skipping recurrence generation, highlighted cleanly, filterable by status, and archived alongside done items.
- **Hidden Tasks (\`h:1\`)**: Tag quiet templates or someday items with \`h:1\` to conceal them from view, and toggle visibility anytime from the top bar.
- **One-Tap Archiving & Clean \`done.txt\` Archive**: Archive closed tasks to \`done.txt\` (and optionally to that day's note). Archived items in \`done.txt\` remain crisp without dimming or strikethrough and can be restored anytime.
- **Multi-Criteria Filtering**: Tap the \`todo.txt\` or \`done.txt\` header bar to filter by status (\`active\`, \`completed\`, \`cancelled\`), priority, \`+project\`, \`@context\`, due date urgency, threshold, or hidden state.

### 2. Daily Notes Integration

- Tapping **Daily Notes** opens \`daily-notes.md\` with rolling date sections like \`${header}\` and a jump strip for moving between entries.
- Use **Rollover Tasks** from the outline sheet to bring unfinished checklist items forward or move selected items directly into \`todo.txt\`.
- Customize date/time formats, heading level, templates, empty-section cleanup, and prepend/append placement in **Settings**.

### 3. Notebook Organization, \`#Tags\`, Wiki-Links & Markdown Tooling

- Create folders, rename notes, and move documents between folders directly inside the **Notebook / Files** browser.
- **Smart Cursor Placement**: Adding bullets, checkboxes, numbered lists, headings (\`H1\`–\`H6\`), blockquotes, or indent/outdent in the editor or Quick Add bar places the cursor cleanly after the inserted syntax while preserving leading indentation.
- **Formatting & Linting (\`Format\` / \`Fix\`)**: Format Markdown with **Prettier** (\`Format\` button or \`Ctrl/Cmd+Shift+F\`, keeping \`[[Wiki-Links]]\` and \`#tags\` intact), inspect live \`markdownlint\` issues, and auto-repair fixable warnings in one tap with \`Fix\`.
- Organize notes with plain-text \`#tags\` (like \`#work/q4\`) or YAML frontmatter \`tags:\` arrays with theme-tinted highlighting, live \`#\` autocomplete, a helper bar Tag Picker (\`#\`), clickable in-document \`#tag\` navigation, and a browsable **Tags** index with global rename and delete.
- Link notes using \`[[Roadmap]]\`, \`[[Roadmap|Project Architecture & Roadmap]]\`, or portable relative Markdown links like \`[Architecture](../Projects/Roadmap.md)\`.
- Incoming links of both formats appear in the collapsed **Linked Mentions** footer, and renaming or moving a note automatically updates references across your workspace.

### 4. Customization, Cloud Sync & Portable Backup / Exports

- Switch between the **Android** touch shell and **Desktop** split-pane preview workspace with Table of Contents outline, and pick from 10 dark and light themes including **Atom One Dark**, **Material 3 Dark/Light**, **Pure Black AMOLED**, **Dracula**, **Monokai**, **Nord**, **GitHub Light**, **Sepia Paper**, and **Solarized Light**.
- Customize visible buttons and drag-and-drop order for the **Markdown Bar**, **todo.txt Bar**, and **Bottom Navigation Bar** in **Settings**.
- Sync notes two-way via **Google Drive** (with standalone-tab sign-in recovery if popups are restricted in an embedded frame), **Dropbox** (App Folder or custom folder path), or **GitHub** (including one-click **Populate README** with preview and overwrite confirmation).
- Export standalone HTML or Print/PDF reports (including \`todo.txt\` and \`done.txt\`), and back up or restore your workspace via \`.zip\` or \`.json\` in **Settings**.
`;
}
