import { AppSettings, NoteFile } from '../types';
import { formatDateTokens, getLocalTodayString } from './dateFormatter';
import { formatNoteRelativePath, normalizeFolderPath } from './filePaths';

export interface WorkspaceTemplate {
  id: string;
  name: string;
  label: string;
  description: string;
  kind: 'built-in' | 'workspace';
  content: string;
  sourceNoteId?: string;
}

export interface TemplateExpansionContext {
  title?: string;
  filename?: string;
  folder?: string;
  date?: Date;
  settings: AppSettings;
}

export const BUILT_IN_NOTE_TEMPLATES: WorkspaceTemplate[] = [
  {
    id: 'builtin:blank',
    name: 'Blank Note',
    label: 'Blank Note',
    description: 'Clean markdown heading ready for writing.',
    kind: 'built-in',
    content: '# {{title}}\n\n',
  },
  {
    id: 'builtin:todo',
    name: 'Action Checklist',
    label: 'Action Checklist',
    description: 'Timestamped note with starter task items.',
    kind: 'built-in',
    content: '# {{title}}\n\n_Created {{date}} {{time}}_\n\n- [ ] ',
  },
  {
    id: 'builtin:meeting',
    name: 'Meeting Notes',
    label: 'Meeting Notes',
    description: 'Structured agenda, discussion notes, and follow-up actions.',
    kind: 'built-in',
    content:
      '# {{title}}\n\n- **Date**: {{date}} {{time}}\n- **Attendees**: \n\n## Agenda\n\n- \n\n## Discussion\n\n- \n\n## Action Items\n\n- [ ] ',
  },
  {
    id: 'builtin:project-brief',
    name: 'Project Brief',
    label: 'Project Brief',
    description: 'Goals, milestones, and workspace links for a focused initiative.',
    kind: 'built-in',
    content:
      '# {{title}}\n\n_Started {{date}}_\n\n## Goal\n\n\n## Milestones\n\n- [ ] Define scope\n- [ ] First deliverable\n\n## References\n\n- [[Roadmap]]\n',
  },
  {
    id: 'builtin:daily-entry',
    name: 'Daily Log Section',
    label: 'Daily Log Section',
    description: 'Dated section block with priorities and recurring checklist.',
    kind: 'built-in',
    content: '## {{date}}\n\n### Top Priorities\n\n- [ ] \n\n{{recurring}}',
  },
];

const WEEKDAY_MAP: Record<string, number> = {
  sun: 0,
  sunday: 0,
  mon: 1,
  monday: 1,
  tue: 2,
  tues: 2,
  tuesday: 2,
  wed: 3,
  wednesday: 3,
  thu: 4,
  thur: 4,
  thurs: 4,
  thursday: 4,
  fri: 5,
  friday: 5,
  sat: 6,
  saturday: 6,
};

function ruleMatchesDate(ruleTag: string, date: Date): boolean {
  const clean = ruleTag.trim().toLowerCase();
  if (!clean || clean === 'daily' || clean === 'everyday') return true;

  const dayOfWeek = date.getDay();
  const dayOfMonth = date.getDate();
  const daysInMonth = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();

  const tokens = clean
    .split(/[,;/\s]+/)
    .map((t) => t.trim())
    .filter(Boolean);
  if (tokens.length === 0) return true;

  for (const tok of tokens) {
    if (tok === 'daily' || tok === 'everyday') return true;
    if (tok === 'weekdays' || tok === 'weekday' || tok === 'mon-fri') {
      if (dayOfWeek >= 1 && dayOfWeek <= 5) return true;
      continue;
    }
    if (tok === 'weekend' || tok === 'weekends') {
      if (dayOfWeek === 0 || dayOfWeek === 6) return true;
      continue;
    }
    if (tok in WEEKDAY_MAP) {
      if (WEEKDAY_MAP[tok] === dayOfWeek) return true;
      continue;
    }
    if (tok === 'last' && dayOfMonth === daysInMonth) {
      return true;
    }
    const domMatch = tok.match(/^(\d{1,2})(?:st|nd|rd|th)?$/);
    if (domMatch) {
      const targetDom = Number(domMatch[1]);
      if (targetDom === dayOfMonth) return true;
    }
  }
  return false;
}

/**
 * Evaluates user recurring daily checklist lines for `date`.
 * Supported rule prefixes per line:
 *   - Plain text or `- [ ] Task` -> included every day
 *   - `[weekdays] Standup review` -> Mon–Fri only
 *   - `[mon,wed,fri] Publish notes` -> matching weekdays
 *   - `[weekend] Weekly reset` -> Sat/Sun
 *   - `[1st] Monthly finance review` -> 1st of month (`[15]`, `[last]`, etc.)
 */
export function buildDailyRecurringChecklistLines(date: Date, rawRules?: string): string[] {
  if (!rawRules || !rawRules.trim()) return [];
  const lines = rawRules.split(/\r?\n/);
  const result: string[] = [];

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('//')) continue;

    let body = trimmed;
    const ruleMatch = trimmed.match(/^\[([^\]]+)\]\s*(.+)$/);
    // Ignore standard markdown checkboxes like `[ ]` or `[x]`
    if (ruleMatch && ruleMatch[1].trim().length > 1) {
      const ruleSpec = ruleMatch[1];
      if (!ruleMatchesDate(ruleSpec, date)) {
        continue;
      }
      body = ruleMatch[2].trim();
    }

    if (!body) continue;
    if (/^[-*+]\s+\[[^\]]\]/.test(body) || /^[-*+]\s+/.test(body)) {
      result.push(body);
    } else {
      result.push(`- [ ] ${body}`);
    }
  }

  return result;
}

/**
 * Expands offline template variables (`{{title}}`, `{{filename}}`, `{{folder}}`,
 * `{{date}}`, `{{isoDate}}`, `{{time}}`, `{{datetime}}`, `{{weekday}}`, `{{weekdayShort}}`,
 * `{{recurring}}`) using the active local date/time settings.
 */
export function applyTemplateVariables(
  rawTemplate: string,
  context: TemplateExpansionContext
): string {
  const now = context.date ?? new Date();
  const datePattern = context.settings.dailyNotesDateFormat || 'YYYY-MM-DD ddd';
  const timePattern = context.settings.dailyNotesTimeFormat;

  const isoDate = getLocalTodayString(now);
  const formattedDate = formatDateTokens(now, datePattern);
  const formattedTime = formatDateTokens(now, timePattern);
  const weekday = formatDateTokens(now, 'dddd');
  const weekdayShort = formatDateTokens(now, 'ddd');
  const cleanFilename = (context.filename || context.title || 'Untitled').trim();
  const cleanTitle = (
    context.title ||
    cleanFilename.replace(/\.(md|markdown|mdown|mkd|txt)$/i, '') ||
    'Untitled'
  ).trim();
  const cleanFolder = normalizeFolderPath(context.folder || '/');
  const recurringLines = buildDailyRecurringChecklistLines(
    now,
    context.settings.dailyRecurringChecklist
  );
  const recurringBlock = recurringLines.length > 0 ? recurringLines.join('\n') : '';

  return rawTemplate
    .replace(/\{\{title\}\}/gi, cleanTitle)
    .replace(/\{\{filename\}\}/gi, cleanFilename)
    .replace(/\{\{folder\}\}/gi, cleanFolder)
    .replace(/\{\{isoDate\}\}/gi, isoDate)
    .replace(/\{\{date\}\}/gi, formattedDate)
    .replace(/\{\{time\}\}/gi, formattedTime)
    .replace(/\{\{datetime\}\}/gi, `${formattedDate} ${formattedTime}`.trim())
    .replace(/\{\{weekdayShort\}\}/gi, weekdayShort)
    .replace(/\{\{weekday\}\}/gi, weekday)
    .replace(/\{\{recurring\}\}/gi, recurringBlock);
}

/**
 * Discovers user plain-text templates inside the workspace templates folder (default `/Templates`).
 */
export function getWorkspaceTemplates(
  notes: NoteFile[],
  settings: AppSettings
): WorkspaceTemplate[] {
  const templatesFolder = normalizeFolderPath(settings.templatesFolderPath || '/Templates');
  const prefix = templatesFolder === '/' ? '/' : `${templatesFolder}/`;

  return notes
    .filter((note) => {
      const normPath = normalizeFolderPath(note.path);
      return normPath === templatesFolder || normPath.startsWith(prefix);
    })
    .map((note) => {
      const displayName =
        note.name.replace(/\.(md|markdown|mdown|mkd|txt)$/i, '').trim() || note.name;
      const firstMeaningfulLine =
        note.content
          .split(/\r?\n/)
          .map((l) => l.trim())
          .find((l) => l.length > 0 && !l.startsWith('#')) || '';
      return {
        id: `workspace:${note.id}`,
        name: displayName,
        label: displayName,
        description:
          firstMeaningfulLine.slice(0, 72) || formatNoteRelativePath(note.path, note.name),
        kind: 'workspace' as const,
        content: note.content,
        sourceNoteId: note.id,
      };
    })
    .sort((a, b) => a.label.localeCompare(b.label));
}

export function sanitizeProjectFolderSegment(name: string): string {
  return name
    .trim()
    .replace(/[/\\:*?"<>|]+/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildProjectScaffoldNotes(
  rawProjectName: string,
  parentFolder: string,
  settings: AppSettings
): Array<{ name: string; path: string; content: string }> {
  const cleanName = sanitizeProjectFolderSegment(rawProjectName) || 'New Project';
  const normParent = normalizeFolderPath(parentFolder || '/Projects');
  const projectFolder = normParent === '/' ? `/${cleanName}` : `${normParent}/${cleanName}`;
  const now = new Date();
  const dateStr = formatDateTokens(now, settings.dailyNotesDateFormat || 'YYYY-MM-DD ddd');

  const ext = settings.newNoteFileExtension === '.txt' ? '.txt' : '.md';
  const overviewFile = `Overview${ext}`;
  const tasksFile = `Tasks${ext}`;
  const notesFile = `Notes${ext}`;

  return [
    {
      name: overviewFile,
      path: projectFolder,
      content: `# ${cleanName} — Overview

_Created ${dateStr}_

## Objective

- Define the core outcome and offline workspace scope for **${cleanName}**.

## Workspace Links

- [[Tasks]]
- [[Notes]]
- [[Roadmap]]

## Milestones

- [ ] Outline initial scope and deliverables
- [ ] Review progress in daily notes
`,
    },
    {
      name: tasksFile,
      path: projectFolder,
      content: `# ${cleanName} — Tasks

_Back to [[Overview]]_

## Next Up

- [ ] Kick off ${cleanName}

## Backlog

- [ ] Gather references into [[Notes]]
`,
    },
    {
      name: notesFile,
      path: projectFolder,
      content: `# ${cleanName} — Scratchpad & Notes

_Project hub: [[Overview]] | Tasks: [[Tasks]]_

## ${dateStr}

- 
`,
    },
  ];
}

export function buildStarterTemplateNotes(
  settings: AppSettings
): Array<{ name: string; path: string; content: string }> {
  const templatesFolder = normalizeFolderPath(settings.templatesFolderPath || '/Templates');
  const ext = settings.newNoteFileExtension === '.txt' ? '.txt' : '.md';

  return [
    {
      name: `Meeting Notes${ext}`,
      path: templatesFolder,
      content: `# {{title}}

- **Date**: {{datetime}}
- **Folder**: {{folder}}
- **Participants**: 

## Agenda

- 

## Key Decisions

- 

## Follow-up Actions

- [ ] 
`,
    },
    {
      name: `Project Brief${ext}`,
      path: templatesFolder,
      content: `# {{title}}

_Started on {{date}}_

## Problem & Goal

## Deliverables

- [ ] Milestone 1
- [ ] Milestone 2

## Related Notes

- [[Roadmap]]
`,
    },
    {
      name: `Weekly Review${ext}`,
      path: templatesFolder,
      content: `# Weekly Review ({{isoDate}})

## Wins This Week

- 

## Open Loops & Rollover Check

- [ ] Review open tasks in [[todo]]
- [ ] Tidy completed entries in [[daily-notes]]

## Focus for Next Week

- [ ] 
`,
    },
  ];
}
