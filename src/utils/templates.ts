import { AppSettings, NoteFile } from '../types';
import { buildStarterCsvContent } from './csv';
import { formatDateTokens, getLocalTodayString } from './dateFormatter';
import { SUPPORTED_NOTE_EXT_REGEX, formatNoteRelativePath, normalizeFolderPath } from './filePaths';

export interface WorkspaceTemplate {
  id: string;
  name: string;
  label: string;
  description: string;
  kind: 'workspace' | 'snippet';
  content: string;
  sourceNoteId: string;
  folderRelativePath: string;
}

interface TemplateExpansionContext {
  title?: string;
  filename?: string;
  folder?: string;
  date?: Date;
  settings: AppSettings;
}

interface ExpandedTemplateResult {
  text: string;
  cursorOffset: number | null;
}

export interface LegacySnippetEntry {
  name: string;
  content: string;
}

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
 * `{{recurring}}`) and extracts the first `{{cursor}}` caret placement offset.
 */
export function expandTemplateWithCursor(
  rawTemplate: string,
  context: TemplateExpansionContext
): ExpandedTemplateResult {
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

  const expanded = rawTemplate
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

  const cursorMatch = expanded.match(/\{\{cursor\}\}/i);
  if (!cursorMatch || typeof cursorMatch.index !== 'number') {
    return { text: expanded, cursorOffset: null };
  }

  const cursorOffset = cursorMatch.index;
  const text = expanded.replace(/\{\{cursor\}\}/gi, '');
  return { text, cursorOffset };
}

/**
 * Expands offline template variables into plain text (stripping any `{{cursor}}` token).
 */
export function applyTemplateVariables(
  rawTemplate: string,
  context: TemplateExpansionContext
): string {
  return expandTemplateWithCursor(rawTemplate, context).text;
}

/**
 * Generates clean starter content for a blank note when no template is picked.
 */
export function buildBlankNoteContent(filenameOrTitle: string): string {
  const trimmed = filenameOrTitle.trim();
  if (/\.csv$/i.test(trimmed)) {
    return buildStarterCsvContent();
  }
  if (/\.tsv$/i.test(trimmed)) {
    return 'Column 1\tColumn 2\tColumn 3\n';
  }
  if (/\.(txt|log|json|yaml|yml|toml|ini|sql|sh)$/i.test(trimmed)) {
    return '';
  }
  const cleanTitle = trimmed.replace(SUPPORTED_NOTE_EXT_REGEX, '').trim() || 'Untitled';
  return `# ${cleanTitle}\n\n`;
}

export function getTemplatesFolderPath(settings: Pick<AppSettings, 'templatesFolderPath'>): string {
  return normalizeFolderPath(settings.templatesFolderPath || '/Templates');
}

export function getSnippetsFolderPath(settings: Pick<AppSettings, 'templatesFolderPath'>): string {
  const templatesFolder = getTemplatesFolderPath(settings);
  return templatesFolder === '/' ? '/Snippets' : `${templatesFolder}/Snippets`;
}

function isInsideFolder(folderPath: string, targetFolder: string): boolean {
  const normPath = normalizeFolderPath(folderPath);
  const normTarget = normalizeFolderPath(targetFolder);
  if (normTarget === '/') return true;
  return normPath === normTarget || normPath.startsWith(`${normTarget}/`);
}

function mapNoteToTemplateEntry(note: NoteFile, kind: 'workspace' | 'snippet'): WorkspaceTemplate {
  const displayName = note.name.replace(/\.(md|markdown|mdown|mkd|txt)$/i, '').trim() || note.name;
  const firstMeaningfulLine =
    note.content
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l.length > 0 && (kind === 'snippet' || !l.startsWith('#'))) || '';
  const relPath = formatNoteRelativePath(note.path, note.name);
  return {
    id: `${kind}:${note.id}`,
    name: displayName,
    label: displayName,
    description: firstMeaningfulLine.slice(0, 72) || relPath,
    kind,
    content: note.content,
    sourceNoteId: note.id,
    folderRelativePath: relPath,
  };
}

/**
 * Discovers user plain-text full-note templates inside `/Templates` (excluding `/Templates/Snippets`).
 */
export function getWorkspaceTemplates(
  notes: NoteFile[],
  settings: AppSettings
): WorkspaceTemplate[] {
  const templatesFolder = getTemplatesFolderPath(settings);
  const snippetsFolder = getSnippetsFolderPath(settings);

  return notes
    .filter(
      (note) =>
        isInsideFolder(note.path, templatesFolder) && !isInsideFolder(note.path, snippetsFolder)
    )
    .map((note) => mapNoteToTemplateEntry(note, 'workspace'))
    .sort((a, b) => a.label.localeCompare(b.label));
}

/**
 * Discovers reusable inline snippets stored as individual `.md`/`.txt` files inside `/Templates/Snippets`.
 */
export function getWorkspaceSnippets(
  notes: NoteFile[],
  settings: AppSettings
): WorkspaceTemplate[] {
  const snippetsFolder = getSnippetsFolderPath(settings);

  return notes
    .filter((note) => isInsideFolder(note.path, snippetsFolder))
    .map((note) => mapNoteToTemplateEntry(note, 'snippet'))
    .sort((a, b) => a.label.localeCompare(b.label));
}

/**
 * Combines `/Templates` full-note templates and `/Templates/Snippets` block files.
 */
export function getAllUserTemplatesAndSnippets(
  notes: NoteFile[],
  settings: AppSettings
): WorkspaceTemplate[] {
  return [...getWorkspaceTemplates(notes, settings), ...getWorkspaceSnippets(notes, settings)];
}

/**
 * Converts any legacy settings-stored snippets into `/Templates/Snippets` file specs without overwriting existing notes.
 */
export function buildMigratedSnippetFiles(
  legacySnippets: LegacySnippetEntry[],
  existingNotes: NoteFile[],
  settings: AppSettings
): Array<{ name: string; path: string; content: string }> {
  if (!Array.isArray(legacySnippets) || legacySnippets.length === 0) return [];
  const snippetsFolder = getSnippetsFolderPath(settings);
  const existingPaths = new Set(
    existingNotes.map((n) => formatNoteRelativePath(n.path, n.name).toLowerCase())
  );
  const out: Array<{ name: string; path: string; content: string }> = [];

  for (const snippet of legacySnippets) {
    const cleanName = snippet.name?.trim();
    if (!cleanName || typeof snippet.content !== 'string' || !snippet.content.trim()) continue;
    const fileName = buildTemplateFileName(cleanName, settings);
    const rel = formatNoteRelativePath(snippetsFolder, fileName).toLowerCase();
    if (existingPaths.has(rel)) continue;
    existingPaths.add(rel);
    out.push({ name: fileName, path: snippetsFolder, content: snippet.content });
  }

  return out;
}

/**
 * Builds a clean filename inside the configured templates folder for a saved selection/template.
 */
export function buildTemplateFileName(rawName: string, settings: AppSettings): string {
  const cleaned = rawName
    .trim()
    .replace(/[/\\:*?"<>|]+/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
  const base = cleaned || 'Template';
  if (SUPPORTED_NOTE_EXT_REGEX.test(base)) {
    return base;
  }
  const ext = settings.newNoteFileExtension === '.txt' ? '.txt' : '.md';
  return `${base}${ext}`;
}

function sanitizeProjectFolderSegment(name: string): string {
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

  if (ext === '.txt') {
    return [
      {
        name: overviewFile,
        path: projectFolder,
        content: `${cleanName} — Overview

Created ${dateStr}

Objective
Define the core outcome and offline workspace scope for ${cleanName}.

Workspace Files
Tasks
Notes
Roadmap

Milestones
Outline initial scope and deliverables
Review progress in daily notes
`,
      },
      {
        name: tasksFile,
        path: projectFolder,
        content: `${cleanName} — Tasks

Next Up
Kick off ${cleanName}

Backlog
Gather references into Notes
`,
      },
      {
        name: notesFile,
        path: projectFolder,
        content: `${cleanName} — Scratchpad & Notes

${dateStr}

`,
      },
    ];
  }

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
