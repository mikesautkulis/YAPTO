import { buildDailyNoteHeader, getLocalTodayString } from './dateFormatter';
import {
  buildDailyTemplateBody,
  extractSelectedDailyTasksWithDates,
  findTodayDailyHeading,
} from './dailyNotes';
import { AppSettings } from '../types';
import { isClosedTodoLine } from './todoStatus';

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
  position: 'bottom' | 'top' = 'bottom'
): string {
  const trimmed = rawText.trim();
  if (!trimmed) return content;

  const todayStr = getLocalTodayString();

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

/**
 * Inserts a new entry into daily-notes.md under today's heading.
 *
 * Rules:
 * - Finds today's heading (e.g. "## 2026-11-08 Sun").
 * - If heading not present, creates it according to settings.
 * - 'top': Inserts immediately below today's heading.
 * - 'bottom': Inserts at the end of today's section (before the next equal/higher heading or EOF).
 */
export function insertDailyNoteEntry(
  content: string,
  rawText: string,
  settings: AppSettings,
  position: 'top' | 'bottom' = 'top'
): string {
  const trimmed = rawText.trim();
  if (!trimmed) return content;

  // Format line: if not starting with list prefix or heading, prefix with "- "
  const formattedLine = /^([-*+]|\d+[.)]|#{1,6})\s/.test(trimmed) ? trimmed : `- ${trimmed}`;

  const now = new Date();
  const todayHeader = buildDailyNoteHeader(
    now,
    settings.dailyNotesDateFormat || 'YYYY-MM-DD ddd',
    settings.dailyNotesHeaderLevel || 2
  );

  const lines = content.split('\n');
  const existingToday = findTodayDailyHeading(content, settings, now);
  let headerIndex = existingToday ? existingToday.lineIndex : -1;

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
    const todayYmd = getLocalTodayString(now);
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].includes(todayYmd) && lines[i].trim().startsWith('#')) {
        headerIndex = i;
        break;
      }
    }
  }

  if (headerIndex === -1) {
    const bodyPrefix = buildDailyTemplateBody(now, settings, '').trimEnd();
    const entryBlock = bodyPrefix
      ? `${todayHeader}\n${bodyPrefix}\n${formattedLine}`
      : `${todayHeader}\n${formattedLine}`;
    // Today's header does not exist in document yet
    if (settings.dailyNotesInsertPosition === 'append') {
      const trimmedEnd = content.trimEnd();
      const prefix = trimmedEnd ? `${trimmedEnd}\n\n` : '';
      return `${prefix}${entryBlock}\n`;
    } else {
      // prepend at top of daily notes file
      const trimmedStart = content.trimStart();
      const suffix = trimmedStart ? `\n\n${trimmedStart}` : '\n';
      return `${entryBlock}${suffix}`;
    }
  }

  // Header found!
  if (position === 'top') {
    // Insert immediately below the header line
    lines.splice(headerIndex + 1, 0, formattedLine);
    return lines.join('\n');
  }

  // position === 'bottom': find where today's section ends
  // Today's section ends at the next heading of equal or higher level (e.g. ## or #), or EOF
  const headerLevelMatch = lines[headerIndex].match(/^(#{1,6})\s/);
  const headerLevel = headerLevelMatch ? headerLevelMatch[1].length : 2;

  let sectionEndIndex = lines.length;
  for (let i = headerIndex + 1; i < lines.length; i++) {
    const match = lines[i].match(/^(#{1,6})\s/);
    if (match && match[1].length <= headerLevel) {
      sectionEndIndex = i;
      break;
    }
  }

  // Insert before sectionEndIndex
  // If the preceding line is empty, insert before the empty line, or right before the next section
  let targetIndex = sectionEndIndex;
  while (targetIndex > headerIndex + 1 && lines[targetIndex - 1].trim() === '') {
    targetIndex--;
  }

  lines.splice(targetIndex, 0, formattedLine);
  return lines.join('\n');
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

  if (position === 'bottom') {
    const trimmedEnd = content.trimEnd();
    return trimmedEnd ? `${trimmedEnd}\n${trimmed}\n` : `${trimmed}\n`;
  }

  // position === 'top'
  const lines = content.split('\n');

  // If file begins with YAML frontmatter (--- ... ---), insert after frontmatter
  if (lines.length > 0 && lines[0].trim() === '---') {
    const closingIdx = lines.slice(1).findIndex((l) => l.trim() === '---');
    if (closingIdx !== -1) {
      const insertAt = closingIdx + 2;
      lines.splice(insertAt, 0, trimmed);
      return lines.join('\n');
    }
  }

  // Otherwise, prepend at top
  const trimmedStart = content.trimStart();
  return trimmedStart ? `${trimmed}\n\n${trimmedStart}` : `${trimmed}\n`;
}

/**
 * Formats a daily-note checklist item into todo.txt syntax,
 * preserving its original daily-note section date as the creation date.
 */
export function formatDailyTaskForTodo(displayText: string, sourceIsoDate: string | null): string {
  const cleaned = displayText
    .trim()
    .replace(/^[-*+]\s+\[\s*[xX ]?\s*\]\s+/, '')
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
  selectedLineIndices: number[]
): { updatedDailyContent: string; updatedTodoContent: string; movedCount: number } {
  const { updatedDailyContent, tasks } = extractSelectedDailyTasksWithDates(
    dailyContent,
    settings,
    selectedLineIndices
  );

  if (tasks.length === 0) {
    return {
      updatedDailyContent: dailyContent,
      updatedTodoContent: todoContent,
      movedCount: 0,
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
  };
}
