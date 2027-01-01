import { NoteFile, AppSettings, AppTab } from '../types';
import { findTodayDailyHeading } from './dailyNotes';
import { getLocalTodayString, parseCalendarIsoFromHeadingTitle } from './dateFormatter';
import { restoreTodoLineToActive, stripCancelledStatusTag } from './todoStatus';
import {
  isMarkdownBlankLine,
  removeMarkdownLinesCleanly,
  spliceMarkdownLinesCleanly,
} from './markdownPlacement';

/**
 * Normalizes a folder path into canonical leading-slash form without trailing slash.
 * E.g. '' | '/' | ' / ' -> '/', 'Projects/' -> '/Projects', 'work\\2026' -> '/work/2026'
 */
export function normalizeFolderPath(folder?: string): string {
  if (!folder) return '/';
  const cleaned = folder
    .trim()
    .replace(/\\/g, '/')
    .replace(/\/+/g, '/')
    .replace(/^\/+|\/+$/g, '');
  return cleaned ? `/${cleaned}` : '/';
}

/**
 * Combines note folder path and filename into a clean relative path without leading slash.
 * E.g. ('/', 'todo.txt') -> 'todo.txt', ('/Projects', 'Roadmap.md') -> 'Projects/Roadmap.md'
 */
export function formatNoteRelativePath(folder: string | undefined, name: string): string {
  const norm = normalizeFolderPath(folder);
  const cleanName = name.trim();
  return norm === '/' ? cleanName : `${norm.slice(1)}/${cleanName}`;
}

/**
 * Normalizes and extracts directory path and filename from user-provided file paths.
 * E.g., 'tasks/todo.txt' -> { path: '/tasks', name: 'todo.txt' }
 *       '/journal/daily-notes.md' -> { path: '/journal', name: 'daily-notes.md' }
 *       'todo.txt' -> { path: '/', name: 'todo.txt' }
 */
export function parsePathAndName(fullPathOrName: string): { path: string; name: string } {
  const clean = fullPathOrName.trim().replace(/\\/g, '/');
  const lastSlash = clean.lastIndexOf('/');
  if (lastSlash === -1) {
    return { path: '/', name: clean || 'note.md' };
  }
  const folder = clean.substring(0, lastSlash).replace(/^\/+/, '').replace(/\/+$/, '');
  const fileName = clean.substring(lastSlash + 1).trim();
  return {
    path: folder ? `/${folder}` : '/',
    name: fileName || 'note.md',
  };
}

/**
 * Returns the configured full path or name for todo.txt
 */
export function getTodoFilePath(settings: AppSettings): string {
  return (settings.todoFilePath || 'todo.txt').trim();
}

/**
 * Returns the configured full path or name for done.txt
 */
export function getDoneFilePath(settings: AppSettings): string {
  return (settings.doneFilePath || 'done.txt').trim();
}

/**
 * Returns the configured full path or name for daily-notes.md (lowercase default)
 */
export function getDailyNotesFilePath(settings: AppSettings): string {
  const name = settings.dailyNotesFileName || 'daily-notes.md';
  return name === 'Daily-Notes.md' ? 'daily-notes.md' : name.trim();
}

/**
 * Returns true if the note matches a configured target path or default filename.
 */
function noteMatchesTarget(note: NoteFile, targetPathOrName: string): boolean {
  const { path: targetPath, name: targetName } = parsePathAndName(targetPathOrName);
  const noteRel = formatNoteRelativePath(note.path, note.name).toLowerCase();
  const targetRel = formatNoteRelativePath(targetPath, targetName).toLowerCase();
  return noteRel === targetRel || note.name.toLowerCase() === targetName.toLowerCase();
}

export function isDoneArchiveNote(note: NoteFile, settings?: AppSettings): boolean {
  if (note.name.toLowerCase() === 'done.txt') return true;
  if (settings && noteMatchesTarget(note, getDoneFilePath(settings))) return true;
  return false;
}

export function isTodoOrDoneNote(note: NoteFile, settings?: AppSettings): boolean {
  if (
    note.isTodo ||
    note.name.toLowerCase() === 'todo.txt' ||
    note.name.toLowerCase() === 'done.txt'
  ) {
    return true;
  }
  if (settings) {
    return (
      noteMatchesTarget(note, getTodoFilePath(settings)) ||
      noteMatchesTarget(note, getDoneFilePath(settings))
    );
  }
  return false;
}

export const SUPPORTED_NOTE_EXTENSIONS = [
  '.md',
  '.markdown',
  '.mdown',
  '.mkd',
  '.txt',
  '.csv',
  '.tsv',
  '.log',
  '.json',
  '.yaml',
  '.yml',
  '.toml',
  '.ini',
  '.sql',
  '.sh',
] as const;

export const SUPPORTED_NOTE_EXT_REGEX =
  /\.(md|markdown|mdown|mkd|txt|csv|tsv|log|json|yaml|yml|toml|ini|sql|sh)$/i;

const CODE_LANGUAGE_BY_EXT: Record<string, string> = {
  '.log': 'log',
  '.json': 'json',
  '.yaml': 'yaml',
  '.yml': 'yaml',
  '.toml': 'toml',
  '.ini': 'ini',
  '.sql': 'sql',
  '.sh': 'bash',
};

export function normalizeNewNoteFileExtension(raw?: string): '.md' | '.txt' {
  if (!raw) return '.md';
  const cleaned = raw.trim().toLowerCase();
  return cleaned === '.txt' || cleaned === 'txt' ? '.txt' : '.md';
}

export function getNoteCodeLanguageId(note?: NoteFile | null): string | null {
  if (!note) return null;
  const lower = note.name.trim().toLowerCase();
  const dotIdx = lower.lastIndexOf('.');
  if (dotIdx === -1) return null;
  return CODE_LANGUAGE_BY_EXT[lower.slice(dotIdx)] ?? null;
}

export function isHighlightedCodeNote(note?: NoteFile | null): boolean {
  return getNoteCodeLanguageId(note) !== null;
}

export function isPlainTextNote(note?: NoteFile | null, settings?: AppSettings): boolean {
  if (!note) return false;
  if (isTodoOrDoneNote(note, settings)) return false;
  return /\.txt$/i.test(note.name.trim());
}

export function isCsvNote(note?: NoteFile | null): boolean {
  if (!note) return false;
  return /\.(csv|tsv)$/i.test(note.name.trim());
}

export function isNonMarkdownNote(note?: NoteFile | null, settings?: AppSettings): boolean {
  if (!note) return false;
  return (
    isPlainTextNote(note, settings) ||
    isCsvNote(note) ||
    isHighlightedCodeNote(note) ||
    isTodoOrDoneNote(note, settings)
  );
}

/**
 * Finds a note by full path or name match, with case-insensitive fallback and metadata predicate.
 */
function findNoteByTarget(
  notes: NoteFile[],
  targetPathOrName: string,
  fallbackPredicate?: (note: NoteFile) => boolean
): NoteFile | undefined {
  const { path: targetPath, name: targetName } = parsePathAndName(targetPathOrName);
  const targetNameLower = targetName.toLowerCase();

  // 1. Exact match on both path and name
  const exact = notes.find((n) => {
    const notePath = (n.path || '/').replace(/^\/+|\/+$/g, '');
    const cleanTargetPath = targetPath.replace(/^\/+|\/+$/g, '');
    return notePath === cleanTargetPath && n.name === targetName;
  });
  if (exact) return exact;

  // 2. Exact match on name alone
  const nameExact = notes.find((n) => n.name === targetName);
  if (nameExact) return nameExact;

  // 3. Case-insensitive name match
  const nameCaseInsensitive = notes.find((n) => n.name.toLowerCase() === targetNameLower);
  if (nameCaseInsensitive) return nameCaseInsensitive;

  // 4. Fallback predicate (e.g. isTodo, isQuickNote)
  if (fallbackPredicate) {
    const fallback = notes.find(fallbackPredicate);
    if (fallback) return fallback;
  }

  return undefined;
}

export function findTodoNote(notes: NoteFile[], settings: AppSettings): NoteFile | undefined {
  const target = getTodoFilePath(settings);
  return findNoteByTarget(notes, target, (n) => n.isTodo || n.name.toLowerCase() === 'todo.txt');
}

export function findDoneNote(notes: NoteFile[], settings: AppSettings): NoteFile | undefined {
  const target = getDoneFilePath(settings);
  return findNoteByTarget(notes, target, (n) => n.name.toLowerCase() === 'done.txt');
}

export function findDailyNotesNote(notes: NoteFile[], settings: AppSettings): NoteFile | undefined {
  const target = getDailyNotesFilePath(settings);
  return findNoteByTarget(
    notes,
    target,
    (n) => n.isQuickNote || n.name.toLowerCase() === 'daily-notes.md' || n.name === 'Daily-Notes.md'
  );
}

export function resolveNoteTab(note: NoteFile | undefined, cfg: AppSettings): AppTab {
  if (!note) return 'editor';
  const todoPath = getTodoFilePath(cfg);
  const donePath = getDoneFilePath(cfg);
  const dailyPath = getDailyNotesFilePath(cfg);
  const isTodo = note.name === todoPath || note.name.toLowerCase() === 'todo.txt' || note.isTodo;
  const isDone = note.name === donePath || note.name.toLowerCase() === 'done.txt';
  const isDaily =
    note.name.toLowerCase() === dailyPath.toLowerCase() ||
    note.name.toLowerCase() === 'daily-notes.md' ||
    note.isQuickNote;
  if (isTodo) return 'todo';
  if (isDone) return 'done';
  if (isDaily) return 'daily-notes';
  return 'editor';
}

/**
 * Normalizes a completed task (whether raw todo.txt done syntax `x [YYYY-MM-DD] ... pri:A h:1`
 * or Markdown checklist `- [x] ...`) into its core comparable task text.
 */
function normalizeCompletedTaskCore(rawOrMarkdownLine: string): string {
  let working = rawOrMarkdownLine.trim();
  if (!working) return '';

  // Strip Markdown list/checkbox prefix if present (- [x] , * [X] , - [-] , etc.)
  working = working.replace(/^[-*+]\s+\[[ xX\-><\?/!*"]\]\s+/, '');

  // Strip todo.txt completion prefix `x [YYYY-MM-DD] `
  if (/^x(?:\s|$)/i.test(working)) {
    working = working.replace(/^x(?:\s+\d{4}-\d{2}-\d{2})?\s*/i, '');
  }

  // Strip trailing/inline archive-only metadata tokens (`pri:X`, `h:1`, `status:cancelled`) and leading `(X)`
  working = stripCancelledStatusTag(working)
    .replace(/^\([A-Za-z]\)\s+/, '')
    .replace(/(?:^|\s)pri:[A-Za-z](?=\s|$)/g, ' ')
    .replace(/(?:^|\s)h:1(?=\s|$)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return working;
}

/**
 * Converts a completed or cancelled line from done.txt (`x [YYYY-MM-DD] ... [status:cancelled] pri:A`)
 * back into an active todo.txt task (`(A) ...`), preserving creation date, tags, and h:1.
 */
export function restoreDoneLineToActive(rawLine: string): string {
  return restoreTodoLineToActive(rawLine);
}

/**
 * Appends archived completed task lines verbatim in `todo.txt` format under
 * `### Completed Tasks` in today's date section of daily-notes.md, deduplicating
 * existing entries and keeping surrounding blank-line spacing tidy.
 */
export function appendCompletedTasksToDailyNoteContent(
  dailyContent: string,
  rawTasks: string[],
  todayHeader: string,
  settings?: AppSettings
): string {
  if (rawTasks.length === 0) return dailyContent;

  const verbatimCandidates = rawTasks.map((t) => t.trim()).filter(Boolean);
  if (verbatimCandidates.length === 0) return dailyContent;

  const uniqueCandidates: string[] = [];
  const seenVerbatim = new Set<string>();
  const seenCores = new Set<string>();
  for (const item of verbatimCandidates) {
    const core = normalizeCompletedTaskCore(item);
    if (!seenVerbatim.has(item) && (!core || !seenCores.has(core))) {
      seenVerbatim.add(item);
      if (core) seenCores.add(core);
      uniqueCandidates.push(item);
    }
  }

  const completedHeading = '### Completed Tasks';
  const lines = dailyContent.split('\n');
  let todayIndex = -1;
  const headerClean = todayHeader.replace(/\s+/g, ' ').trim().toLowerCase();
  const todayIso = getLocalTodayString();

  if (settings) {
    const matchedHeading = findTodayDailyHeading(dailyContent, settings);
    if (matchedHeading) {
      todayIndex = matchedHeading.lineIndex;
    }
  }

  if (todayIndex === -1) {
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].replace(/\s+/g, ' ').trim().toLowerCase() === headerClean) {
        todayIndex = i;
        break;
      }
    }
  }

  if (todayIndex === -1) {
    for (let i = 0; i < lines.length; i++) {
      const hMatch = lines[i].trim().match(/^#{1,6}\s+(.+)$/);
      if (!hMatch) continue;
      if (
        parseCalendarIsoFromHeadingTitle(hMatch[1], settings?.dailyNotesDateFormat) === todayIso
      ) {
        todayIndex = i;
        break;
      }
    }
  }

  // If today's header is missing, insert today's header with the completed tasks section
  if (todayIndex === -1) {
    const newSection = `${todayHeader}\n\n${completedHeading}\n\n${uniqueCandidates.join('\n')}`;
    const trimmedExisting = dailyContent.trim();
    if (settings?.dailyNotesInsertPosition === 'append') {
      return trimmedExisting ? `${trimmedExisting}\n\n${newSection}\n` : `${newSection}\n`;
    }
    return trimmedExisting ? `${newSection}\n\n${trimmedExisting}\n` : `${newSection}\n`;
  }

  const hadTrailingNewline = dailyContent.endsWith('\n');
  const workingLines = hadTrailingNewline ? lines.slice(0, -1) : [...lines];

  // Find where today's date section ends (at the next date heading or equal/higher heading or EOF)
  const todayLevelMatch = workingLines[todayIndex].trim().match(/^(#{1,6})\s+/);
  const todayLevel = todayLevelMatch ? todayLevelMatch[1].length : 2;
  let nextSectionIndex = workingLines.length;
  for (let i = todayIndex + 1; i < workingLines.length; i++) {
    const hMatch = workingLines[i].trim().match(/^(#{1,6})\s+(.+)$/);
    if (!hMatch) continue;
    const level = hMatch[1].length;
    const isDateHeading =
      parseCalendarIsoFromHeadingTitle(hMatch[2], settings?.dailyNotesDateFormat) !== null;
    if (isDateHeading || level <= todayLevel) {
      nextSectionIndex = i;
      break;
    }
  }

  // Check if "### Completed Tasks" already exists within today's section
  let completedTasksIndex = -1;
  for (let i = todayIndex + 1; i < nextSectionIndex; i++) {
    if (workingLines[i].trim().toLowerCase() === completedHeading.toLowerCase()) {
      completedTasksIndex = i;
      break;
    }
  }

  let updatedLines: string[];
  if (completedTasksIndex !== -1) {
    let subSectionEnd = nextSectionIndex;
    for (let i = completedTasksIndex + 1; i < nextSectionIndex; i++) {
      if (workingLines[i].trim().startsWith('#')) {
        subSectionEnd = i;
        break;
      }
    }

    const existingSlice = workingLines.slice(completedTasksIndex + 1, subSectionEnd);
    const existingVerbatim = new Set(existingSlice.map((l) => l.trim()).filter(Boolean));
    const existingCores = new Set(
      existingSlice.map((l) => normalizeCompletedTaskCore(l)).filter(Boolean)
    );
    const toInsert = uniqueCandidates.filter((item) => {
      if (existingVerbatim.has(item)) return false;
      const core = normalizeCompletedTaskCore(item);
      return !core || !existingCores.has(core);
    });
    if (toInsert.length === 0) return dailyContent;

    let insertAt = subSectionEnd;
    while (insertAt > completedTasksIndex + 1 && isMarkdownBlankLine(workingLines[insertAt - 1])) {
      insertAt--;
    }
    updatedLines = spliceMarkdownLinesCleanly(workingLines, insertAt, toInsert);
  } else {
    let insertAt = nextSectionIndex;
    while (insertAt > todayIndex + 1 && isMarkdownBlankLine(workingLines[insertAt - 1])) {
      insertAt--;
    }
    updatedLines = spliceMarkdownLinesCleanly(workingLines, insertAt, [
      completedHeading,
      '',
      ...uniqueCandidates,
    ]);
  }

  const joined = updatedLines.join('\n');
  return joined ? `${joined}\n` : '';
}

/**
 * Scans all date sections in daily-notes.md under `### Completed Tasks`, removes any
 * entry matching `rawDoneLine` (cleaned `- [x]` or legacy raw `x ...`), prunes any
 * `### Completed Tasks` heading left empty, and collapses redundant blank lines around the removal.
 */
export function removeCompletedTaskFromDailyNoteContent(
  dailyContent: string,
  rawDoneLine: string
): string {
  if (!dailyContent.trim()) return dailyContent;
  const targetVerbatim = rawDoneLine.trim();
  const targetCore = normalizeCompletedTaskCore(rawDoneLine);
  if (!targetVerbatim && !targetCore) return dailyContent;

  const hadTrailingNewline = dailyContent.endsWith('\n');
  const rawLines = dailyContent.split('\n');
  const workingLines = hadTrailingNewline ? rawLines.slice(0, -1) : [...rawLines];
  const completedHeadingRegex = /^###\s+Completed Tasks\s*$/i;
  const anyHeadingRegex = /^\s*#{1,6}\s/;

  let inCompletedSection = false;
  const removeIndices = new Set<number>();

  for (let i = 0; i < workingLines.length; i++) {
    const trimmed = workingLines[i].trim();
    if (completedHeadingRegex.test(trimmed)) {
      inCompletedSection = true;
      continue;
    }
    if (anyHeadingRegex.test(trimmed)) {
      inCompletedSection = false;
      continue;
    }

    if (inCompletedSection && trimmed.length > 0) {
      const lineCore = normalizeCompletedTaskCore(workingLines[i]);
      if (trimmed === targetVerbatim || (targetCore && lineCore === targetCore)) {
        removeIndices.add(i);
      }
    }
  }

  if (removeIndices.size === 0) return dailyContent;

  // Prune any `### Completed Tasks` heading whose section now has no remaining non-empty content
  for (let i = 0; i < workingLines.length; i++) {
    if (completedHeadingRegex.test(workingLines[i].trim())) {
      let hasItems = false;
      for (let j = i + 1; j < workingLines.length; j++) {
        if (removeIndices.has(j)) continue;
        const nextTrimmed = workingLines[j].trim();
        if (anyHeadingRegex.test(nextTrimmed)) break;
        if (nextTrimmed.length > 0) {
          hasItems = true;
          break;
        }
      }
      if (!hasItems) {
        removeIndices.add(i);
      }
    }
  }

  const remainingLines = removeMarkdownLinesCleanly(workingLines, removeIndices);
  while (remainingLines.length > 0 && isMarkdownBlankLine(remainingLines[0])) {
    remainingLines.shift();
  }

  const joined = remainingLines.join('\n');
  return joined ? `${joined}\n` : '';
}
