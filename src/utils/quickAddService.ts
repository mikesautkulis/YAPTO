import { buildDailyNoteHeader, getLocalTodayString } from './dateFormatter';
import {
  ensureDailyHeadingForDate,
  extractSelectedDailyTasksWithDates,
  findTodayDailyHeading,
} from './dailyNotes';
import { AppSettings } from '../types';
import { isClosedTodoLine } from './todoStatus';
import { isMarkdownBlankLine, spliceMarkdownLinesCleanly } from './markdownPlacement';
import { parseNaturalLanguageTodoDates } from './naturalLanguageDates';

/**
 * Inserts a new task into todo.txt content.
 *
 * Rules:
 * - Prepends today's date YYYY-MM-DD if not already present.
 * - Handles priorities: (A) YYYY-MM-DD <task>
 * - 'bottom': Appends to the bottom of active tasks (right before the first 'x ' completed task, or end of file).
 * - 'top': Inserts at the top of active tasks (line 0).
 */
export function insertTodoTask(
  content: string,
  rawText: string,
  position: 'bottom' | 'top' = 'bottom',
  options?: { parseNaturalDates?: boolean; referenceDate?: Date }
): string {
  const rawTrimmed = rawText.trim();
  if (!rawTrimmed) return content;

  const trimmed = options?.parseNaturalDates
    ? parseNaturalLanguageTodoDates(rawTrimmed, options?.referenceDate).resolvedLine
    : rawTrimmed;

  const todayStr = getLocalTodayString(options?.referenceDate);

  // Format task with priority and creation date
  let formattedTask = '';
  const priMatch = trimmed.match(/^\(([A-Za-z])\)\s+/);
  if (priMatch) {
    const pri = priMatch[1].toUpperCase();
    const rest = trimmed.substring(priMatch[0].length);
    if (rest.match(/^\d{4}-\d{2}-\d{2}/)) {
      formattedTask = `(${pri}) ${rest}`;
    } else {
      formattedTask = `(${pri}) ${todayStr} ${rest}`;
    }
  } else if (trimmed.startsWith('x ') || trimmed === 'x') {
    // Already marked completed
    formattedTask = trimmed;
  } else {
    // Standard active task
    if (trimmed.match(/^\d{4}-\d{2}-\d{2}/)) {
      formattedTask = trimmed;
    } else {
      formattedTask = `${todayStr} ${trimmed}`;
    }
  }

  const lines = content.split('\n');

  if (position === 'top') {
    // Insert at the top (before line 0, or after any initial blank line if desired)
    // If first line is completed task, insert before it
    return [formattedTask, ...lines].join('\n');
  }

  // position === 'bottom'
  // Insert at the bottom of active tasks, which means right before the first completed task line ("x ")
  const firstDoneIdx = lines.findIndex((l) => isClosedTodoLine(l));
  if (firstDoneIdx !== -1) {
    lines.splice(firstDoneIdx, 0, formattedTask);
  } else {
    // If no done tasks, append at the end of the list
    if (lines.length > 0 && lines[lines.length - 1] === '') {
      lines.splice(lines.length - 1, 0, formattedTask);
    } else {
      lines.push(formattedTask);
    }
  }

  return lines.join('\n');
}

function buildDailyEntryLines(rawText: string): string[] {
  const normalized = rawText.replace(/\r\n?/g, '\n').trim();
  if (!normalized) return [];
  const rawLines = normalized.split('\n');
  if (rawLines.length === 1) {
    const line = rawLines[0].trim();
    return [/^([-*+]|\d+[.)]|#{1,6})\s/.test(line) ? line : `- ${line}`];
  }
  const firstTrimmed = rawLines[0].trimStart();
  if (!/^([-*+]|\d+[.)]|#{1,6}|>|```|~~~)\s?/.test(firstTrimmed)) {
    const rest = rawLines.slice(1).map((line) => (line.trim() === '' ? '' : `  ${line}`));
    return [`- ${firstTrimmed}`, ...rest];
  }
  return rawLines;
}

/**
 * Inserts a new entry (single-line or multi-line) into daily-notes.md under today's heading.
 *
 * Rules:
 * - Finds today's heading (e.g. "## 2026-11-08 Sun").
 * - If heading not present, creates it chronologically according to journal order/settings.
 * - 'top': Inserts immediately below today's heading.
 * - 'bottom': Inserts at the end of today's section (before the next equal/higher heading or EOF).
 */
export function insertDailyNoteEntry(
  content: string,
  rawText: string,
  settings: AppSettings,
  position: 'top' | 'bottom' = 'top'
): string {
  const entryLines = buildDailyEntryLines(rawText);
  if (entryLines.length === 0) return content;

  const now = new Date();
  const todayYmd = getLocalTodayString(now);
  const todayHeader = buildDailyNoteHeader(
    now,
    settings.dailyNotesDateFormat || 'YYYY-MM-DD ddd',
    settings.dailyNotesHeaderLevel || 2
  );

  let baseContent = content;
  let existingToday = findTodayDailyHeading(baseContent, settings, now);
  let headerIndex = existingToday ? existingToday.lineIndex : -1;
  let lines = baseContent.split('\n');

  // Fallback: exact formatted heading match
  if (headerIndex === -1) {
    const normalizedTodayHeader = todayHeader.replace(/\s+/g, ' ').trim().toLowerCase();
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].replace(/\s+/g, ' ').trim().toLowerCase() === normalizedTodayHeader) {
        headerIndex = i;
        break;
      }
    }
  }

  // Fallback: check if header with today's ISO date exists even if day-of-week differs
  if (headerIndex === -1) {
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].includes(todayYmd) && lines[i].trim().startsWith('#')) {
        headerIndex = i;
        break;
      }
    }
  }

  if (headerIndex === -1) {
    const ensured = ensureDailyHeadingForDate(baseContent, todayYmd, settings);
    baseContent = ensured.updatedContent;
    lines = baseContent.split('\n');
    existingToday = findTodayDailyHeading(baseContent, settings, now);
    headerIndex = existingToday
      ? existingToday.lineIndex
      : typeof ensured.insertedAtLineIndex === 'number'
        ? ensured.insertedAtLineIndex
        : 0;
  }

  const hadTrailingNewline = baseContent.endsWith('\n');
  const workingLines = hadTrailingNewline ? lines.slice(0, -1) : [...lines];

  // Today's section ends at the next heading of equal or higher level (e.g. ## or #), or EOF
  const headerLevelMatch = workingLines[headerIndex]?.match(/^(#{1,6})\s/);
  const headerLevel = headerLevelMatch ? headerLevelMatch[1].length : 2;

  let sectionEndIndex = workingLines.length;
  for (let i = headerIndex + 1; i < workingLines.length; i++) {
    const match = workingLines[i].match(/^(#{1,6})\s/);
    if (match && match[1].length <= headerLevel) {
      sectionEndIndex = i;
      break;
    }
  }

  if (position === 'top') {
    let insertAt = headerIndex + 1;
    while (insertAt < sectionEndIndex && isMarkdownBlankLine(workingLines[insertAt])) {
      insertAt++;
    }
    // Skip immediate timestamp subheading if present at top of Today's section
    if (
      insertAt < sectionEndIndex &&
      /^#{3,6}\s+\d{1,2}:\d{2}/.test(workingLines[insertAt].trim())
    ) {
      insertAt++;
      while (insertAt < sectionEndIndex && isMarkdownBlankLine(workingLines[insertAt])) {
        insertAt++;
      }
    }
    const updated = spliceMarkdownLinesCleanly(workingLines, insertAt, entryLines);
    return `${updated.join('\n')}\n`;
  }

  // position === 'bottom': insert at end of today's section before trailing blank lines
  let targetIndex = sectionEndIndex;
  while (targetIndex > headerIndex + 1 && isMarkdownBlankLine(workingLines[targetIndex - 1])) {
    targetIndex--;
  }

  const updated = spliceMarkdownLinesCleanly(workingLines, targetIndex, entryLines);
  return `${updated.join('\n')}\n`;
}

/**
 * Inserts a new line into a standard Markdown document.
 *
 * Rules:
 * - 'bottom': Appends to the bottom of the document.
 * - 'top': Prepends to the top of the document (after frontmatter if present).
 */
export function insertMarkdownLine(
  content: string,
  rawText: string,
  position: 'bottom' | 'top' = 'bottom'
): string {
  const trimmed = rawText.trim();
  if (!trimmed) return content;

  const hadTrailingNewline = content.endsWith('\n');
  const rawLines = content ? content.split('\n') : [];
  const workingLines = hadTrailingNewline ? rawLines.slice(0, -1) : rawLines;

  if (position === 'bottom') {
    let targetIndex = workingLines.length;
    while (targetIndex > 0 && isMarkdownBlankLine(workingLines[targetIndex - 1])) {
      targetIndex--;
    }
    const updated = spliceMarkdownLinesCleanly(workingLines, targetIndex, [trimmed]);
    return `${updated.join('\n')}\n`;
  }

  // position === 'top'
  let insertAt = 0;

  // If file begins with YAML frontmatter (--- ... ---), insert after frontmatter
  if (workingLines.length > 0 && workingLines[0].trim() === '---') {
    const closingIdx = workingLines.slice(1).findIndex((l) => l.trim() === '---');
    if (closingIdx !== -1) {
      insertAt = closingIdx + 2;
    }
  }

  while (insertAt < workingLines.length && isMarkdownBlankLine(workingLines[insertAt])) {
    insertAt++;
  }

  const updated = spliceMarkdownLinesCleanly(workingLines, insertAt, [trimmed]);
  return `${updated.join('\n')}\n`;
}

/**
 * Formats a daily-note checklist item into todo.txt syntax,
 * preserving its original daily-note section date as the creation date.
 */
function formatDailyTaskForTodo(displayText: string, sourceIsoDate: string | null): string {
  const cleaned = displayText
    .trim()
    .replace(/^[-*+]\s+\[[ xX\-><\?/!*"]\]\s+/, '')
    .trim();
  if (!cleaned) return '';

  const creationDate = sourceIsoDate || getLocalTodayString();
  const priMatch = cleaned.match(/^\(([A-Za-z])\)\s+/);
  if (priMatch) {
    const pri = priMatch[1].toUpperCase();
    const rest = cleaned.slice(priMatch[0].length).trim();
    if (/^\d{4}-\d{2}-\d{2}\b/.test(rest)) {
      return `(${pri}) ${rest}`;
    }
    return `(${pri}) ${creationDate} ${rest}`;
  }

  if (/^\d{4}-\d{2}-\d{2}\b/.test(cleaned)) {
    return cleaned;
  }

  return `${creationDate} ${cleaned}`;
}

function normalizeActiveTodoBody(line: string): string {
  return line
    .trim()
    .replace(/^\([A-Za-z]\)\s+/, '')
    .replace(/^\d{4}-\d{2}-\d{2}\s+/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * Moves selected unchecked tasks from daily-notes.md into todo.txt,
 * preserving original daily-note dates as creation dates and respecting Quick Add position.
 */
export function moveSelectedDailyTasksToTodo(
  dailyContent: string,
  todoContent: string,
  settings: AppSettings,
  selectedLineIndices: number[],
  referenceDate: Date = new Date()
): {
  updatedDailyContent: string;
  updatedTodoContent: string;
  movedCount: number;
  removedCount: number;
  deferredCount: number;
  keptCount: number;
  preservedSignatures: string[];
} {
  const {
    updatedDailyContent,
    tasks,
    preservedSignatures,
    removedCount,
    deferredCount,
    keptCount,
  } = extractSelectedDailyTasksWithDates(
    dailyContent,
    settings,
    selectedLineIndices,
    referenceDate
  );

  if (tasks.length === 0) {
    return {
      updatedDailyContent: dailyContent,
      updatedTodoContent: todoContent,
      movedCount: 0,
      removedCount: 0,
      deferredCount: 0,
      keptCount: 0,
      preservedSignatures: [],
    };
  }

  const existingActiveBodies = new Set(
    (todoContent ? todoContent.split('\n') : [])
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && !isClosedTodoLine(l))
      .map((l) => normalizeActiveTodoBody(l))
      .filter(Boolean)
  );

  const tasksToInsert: string[] = [];
  for (const item of tasks) {
    const formatted = formatDailyTaskForTodo(item.displayText, item.sourceIsoDate);
    if (!formatted) continue;
    const normBody = normalizeActiveTodoBody(formatted);
    if (normBody && !existingActiveBodies.has(normBody)) {
      existingActiveBodies.add(normBody);
      tasksToInsert.push(formatted);
    }
  }

  const position = settings.quickAddTodoPosition ?? 'top';
  let nextTodoContent = todoContent;
  const ordered = position === 'top' ? [...tasksToInsert].reverse() : tasksToInsert;
  for (const taskLine of ordered) {
    nextTodoContent = insertTodoTask(nextTodoContent, taskLine, position);
  }

  return {
    updatedDailyContent,
    updatedTodoContent: nextTodoContent,
    movedCount: tasks.length,
    removedCount,
    deferredCount,
    keptCount,
    preservedSignatures,
  };
}

/**
 * Returns placeholder copy for GlobalQuickAddBar, omitting the desktop
 * "(Esc to close)" hint on mobile/touch devices so it fits cleanly above the keyboard.
 */
export function getQuickAddPlaceholder(
  targetType: 'todo' | 'daily' | 'markdown',
  targetFileName: string,
  compactMobile: boolean
): string {
  if (compactMobile) {
    if (targetType === 'todo') {
      return 'Add task (e.g. Call doctor @phone)...';
    }
    if (targetType === 'daily') {
      return "Add to today's daily log...";
    }
    return `Add to ${targetFileName}...`;
  }

  if (targetType === 'todo') {
    return 'Quick add task (e.g. Call doctor @phone)... (Esc to close)';
  }
  if (targetType === 'daily') {
    return "Add to today's daily log... (Esc to close)";
  }
  return `Add line to ${targetFileName}... (Esc to close)`;
}
