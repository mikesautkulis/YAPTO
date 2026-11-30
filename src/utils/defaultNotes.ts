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

Modular architecture supporting offline-first Android and desktop web workflows backed directly by a user-chosen folder.

| Component | Responsibility | Status |
| :--- | :--- | :--- |
| Storage Engine | Direct User Folder (SAF / File System Access) | Active |
| Daily Notes | Rolling Daily Notes journal format | Active |
| Markdown Tooling | Prettier Format & markdownlint Fix | Active |
| Cloud Sync | GitHub two-way repository sync | Active |
| Theme Engine | 10 high-contrast and coding themes | Active |

### Completed Milestones

- [x] Export notes to PDF and standalone HTML
- [x] Tag-based fast filter in notebook browser
- [x] Two-way sync with GitHub repositories

See [[Quick-Start]] for keyboard shortcuts and quick capture tips.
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

export function getQuickStartContent(todayHeader?: string): string {
  const header = todayHeader || buildDailyNoteHeader(new Date(), 'YYYY-MM-DD ddd', 2);
  return `# <svg width="30" height="30" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Yet Another PlainText Organizer (YAPTO) icon"><rect width="24" height="24" rx="6" fill="#121316" /><rect x="0.5" y="0.5" width="23" height="23" rx="5.5" stroke="#ffffff" stroke-opacity="0.14" stroke-width="0.9" /><path d="M9.25 6.75H6.75V17.25H9.25" stroke="#e2e8f0" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" /><path d="M14.75 6.75H17.25V17.25H14.75" stroke="#e2e8f0" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" /><line x1="12" y1="7" x2="12" y2="17" stroke="#38bdf8" stroke-width="2.35" stroke-linecap="round" /></svg> Quick Start

Welcome to **Yet Another PlainText Organizer (YAPTO)**. Use this starter note as a quick cheat sheet—edit, rename, or delete it anytime.

## Everyday Basics

- **Plain-Text Folder**: All notes live directly inside the device folder you choose—never hidden in AppData. Manage your folder and core paths in **Settings -> Workspace & Files**.
- **Tasks (\`todo.txt\`)**: Track priorities (\`(A)\`), \`+projects\`, \`@contexts\`, \`due:YYYY-MM-DD\`, thresholds (\`t:\`), hidden items (\`h:1\`), and recurrence (\`rec:+1w\`). Completed items archive to \`done.txt\`.
- **Daily Notes (\`daily-notes.md\`)**: Entries group under rolling date sections like \`${header}\`. Roll unfinished checklist tasks forward into today or into \`todo.txt\` from the Daily Notes strip.
- **Checkboxes & Admonitions**: Track states (\`[ ]\`, \`[x]\`, \`[/]\`, \`[>]\`, \`[<]\`, \`[-]\`) and add inline admonition markers (\`!\` Important, \`*\` Priority, \`?\` Question, \`"\` Quote) right after a bullet or checkbox (e.g. \`- [ ] ! Call client\`).
- **Daily Reminders (\`@time\`)**: Start any line, bullet, or open checkbox in \`daily-notes.md\` with \`@1300\`, \`@13:00\`, \`@1:00PM\`, or an optional leading date (\`@20261129 13:00\`) to schedule notifications with **Mark Done** and **Snooze** actions. Configure snooze and view upcoming alerts in **Settings -> Daily Notes & Reminders**.
- **Links & Tags**: Link notes with \`[[Roadmap]]\` or \`[Roadmap](Projects/Roadmap.md)\`, inspect **Backlinks**, and filter topics with \`#tags\`.
- **Formatting & Linting**: Press \`Ctrl/Cmd+Shift+F\` (or tap **Format**) to format Markdown, and use **Fix** in the helper bar to clean lint warnings.
- **Settings, Quick Capture & Sync**: Search across all 6 Settings categories or reset individual sections anytime. Pin the persistent Quick Add notification or install YAPTO offline under **Settings -> Toolbars, Tasks & Quick Add**, and configure **GitHub** sync or \`.zip\`/\`.json\` backups under **Settings -> Sync & Backups**.
`;
}
