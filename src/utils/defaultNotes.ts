import { NoteFile } from '../types';
import { buildDailyNoteHeader } from './dateFormatter';

export interface InitialNotesOverrides {
  quickStartContent?: string;
  roadmapContent?: string;
}

const FALLBACK_QUICK_START = `# Quick Start

Open **Settings -> About -> Read Quick Start** anytime for the latest guide.
`;

const FALLBACK_ROADMAP = `# Project Architecture & Roadmap

See [[Quick-Start]] for everyday plain-text GTD and journaling workflows.
`;

export function createInitialNotes(overrides: InitialNotesOverrides = {}): NoteFile[] {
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
- [ ] Clear unfinished follow-up notes in **Previous Days** or **Review**
- [/] In-progress draft kept visible in **Previous Days**
`;

  const quickStartContent = overrides.quickStartContent ?? FALLBACK_QUICK_START;
  const projectContent = overrides.roadmapContent ?? FALLBACK_ROADMAP;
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
