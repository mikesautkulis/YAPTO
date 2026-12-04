import { TodoFilterState, TodoSortDirection, TodoSortFactor } from '../types';
import { getLocalTodayString } from './dateFormatter';
import { extractTodoLineDates, TodoLineDateExtraction } from './todoDates';
import { doesTodoLineMatchFilter, ParsedTodoLine, parseTodoLineMetadata } from './todoFilter';
import { buildNextRecurringTaskLine } from './recurrence';
import {
  buildCancelledTodoLine,
  isClosedTodoLine,
  restoreTodoLineToActive,
  stripCancelledStatusTag,
} from './todoStatus';

export interface StructuredTodoTask {
  lineNumber: number; // 1-indexed
  raw: string;
  meta: ParsedTodoLine;
  cleanDescription: string;
  dateExtraction: TodoLineDateExtraction;
}

/**
 * Extracts a readable task description by stripping leading completion/priority/creation dates
 * and trailing metadata tags (due:, t:, rec:, h:1, status:, pri:).
 */
export function extractCleanTaskDescription(rawLine: string): string {
  let working = rawLine.trim();
  if (!working) return '';

  // 1. Strip leading `x ` and optional completion + creation dates
  if (working.startsWith('x ') || working === 'x') {
    working = working.replace(/^x(?:\s+\d{4}-\d{2}-\d{2})?(?:\s+\d{4}-\d{2}-\d{2})?\s*/i, '');
  } else {
    // Strip leading priority `(A) `
    working = working.replace(/^\([A-Za-z]\)\s*/, '');
    // Strip leading creation date `YYYY-MM-DD `
    working = working.replace(/^\d{4}-\d{2}-\d{2}\s*/, '');
  }

  // 2. Strip trailing / inline metadata tags
  working = working.replace(/(?:^|\s)due:\d{4}-\d{2}-\d{2}(?=\s|$)/g, ' ');
  working = working.replace(/(?:^|\s)t:\d{4}-\d{2}-\d{2}(?=\s|$)/g, ' ');
  working = working.replace(/(?:^|\s)rec:\+?\d+[dbwmyDBWMY](?=\s|$)/g, ' ');
  working = working.replace(/(?:^|\s)h:1(?=\s|$)/g, ' ');
  working = working.replace(/(?:^|\s)pri:[A-Za-z](?=\s|$)/g, ' ');
  working = stripCancelledStatusTag(working);

  return working.replace(/\s{2,}/g, ' ').trim();
}

export interface BuildTodoLineOptions {
  description: string;
  priority?: string | null;
  creationDate?: string | null;
  dueDate?: string | null;
  thresholdDate?: string | null;
  recurrence?: string | null;
  projects?: string[];
  contexts?: string[];
  isHidden?: boolean;
  status?: 'active' | 'completed' | 'cancelled';
  todayStr?: string;
}

/**
 * Formats a canonical todo.txt line from structured fields.
 */
export function buildTodoLine(options: BuildTodoLineOptions): string {
  const todayStr = options.todayStr || getLocalTodayString();
  const status = options.status || 'active';

  // Base description
  let desc = (options.description || '').trim();

  // Ensure projects are appended if not already present
  const existingProjects = new Set(
    (desc.match(/(?:^|\s)\+([\w-]+)/g) || []).map((m) => m.trim().slice(1))
  );
  if (options.projects) {
    for (const p of options.projects) {
      const cleanP = p.trim().replace(/^\+/, '');
      if (cleanP && !existingProjects.has(cleanP)) {
        desc = `${desc} +${cleanP}`;
        existingProjects.add(cleanP);
      }
    }
  }

  // Ensure contexts are appended if not already present
  const existingContexts = new Set(
    (desc.match(/(?:^|\s)@([\w-]+)/g) || []).map((m) => m.trim().slice(1))
  );
  if (options.contexts) {
    for (const c of options.contexts) {
      const cleanC = c.trim().replace(/^@/, '');
      if (cleanC && !existingContexts.has(cleanC)) {
        desc = `${desc} @${cleanC}`;
        existingContexts.add(cleanC);
      }
    }
  }

  // Tags
  if (options.dueDate) {
    const cleanDue = options.dueDate.trim().replace(/^due:/i, '');
    if (/^\d{4}-\d{2}-\d{2}$/.test(cleanDue) && !/(?:^|\s)due:/.test(desc)) {
      desc = `${desc} due:${cleanDue}`;
    }
  }

  if (options.thresholdDate) {
    const cleanT = options.thresholdDate.trim().replace(/^t:/i, '');
    if (/^\d{4}-\d{2}-\d{2}$/.test(cleanT) && !/(?:^|\s)t:/.test(desc)) {
      desc = `${desc} t:${cleanT}`;
    }
  }

  if (options.recurrence) {
    const cleanRec = options.recurrence.trim().replace(/^rec:/i, '');
    if (cleanRec && !/(?:^|\s)rec:/.test(desc)) {
      desc = `${desc} rec:${cleanRec}`;
    }
  }

  if (options.isHidden && !/(?:^|\s)h:1(?=\s|$)/.test(desc)) {
    desc = `${desc} h:1`;
  }

  desc = desc.replace(/\s{2,}/g, ' ').trim();

  const pri = options.priority ? options.priority.trim().toUpperCase() : null;
  const created = options.creationDate ? options.creationDate.trim() : null;

  if (status === 'completed') {
    const parts = ['x', todayStr];
    if (created) parts.push(created);
    if (desc) parts.push(desc);
    if (pri) parts.push(`pri:${pri}`);
    return parts.join(' ').trim();
  }

  if (status === 'cancelled') {
    const activeLine = buildTodoLine({ ...options, status: 'active' });
    return buildCancelledTodoLine(activeLine, todayStr);
  }

  // Active task
  const parts: string[] = [];
  if (pri && /^[A-Z]$/.test(pri)) {
    parts.push(`(${pri})`);
  }
  if (created && /^\d{4}-\d{2}-\d{2}$/.test(created)) {
    parts.push(created);
  }
  if (desc) {
    parts.push(desc);
  }

  return parts.join(' ').trim();
}

/**
 * Parses raw todo.txt document content into structured tasks matching the active filter and sort.
 */
export function parseStructuredTodoTasks(
  docText: string,
  filter?: TodoFilterState,
  sortFactor: TodoSortFactor = 'priority',
  sortDirection: TodoSortDirection = 'asc',
  hideSomedayZ: boolean = false
): StructuredTodoTask[] {
  if (!docText) return [];

  const lines = docText.split('\n');
  const tasks: StructuredTodoTask[] = [];

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const trimmed = raw.trim();
    if (!trimmed) continue;

    const meta = parseTodoLineMetadata(trimmed);

    // Apply concealment / filter
    if (filter && !doesTodoLineMatchFilter(trimmed, filter)) {
      continue;
    }

    // Hide someday (Z) tasks when active and uncompleted unless explicitly filtered
    if (
      hideSomedayZ &&
      meta.priority === 'Z' &&
      !meta.isDone &&
      !meta.isCancelled &&
      (!filter || filter.priorityMode === 'all')
    ) {
      continue;
    }

    const cleanDescription = extractCleanTaskDescription(trimmed);
    const dateExtraction = extractTodoLineDates(trimmed);

    tasks.push({
      lineNumber: i + 1,
      raw: trimmed,
      meta,
      cleanDescription,
      dateExtraction,
    });
  }

  return sortStructuredTodoTasks(tasks, sortFactor, sortDirection);
}

/**
 * Sorts structured tasks according to factor and direction.
 */
export function sortStructuredTodoTasks(
  tasks: StructuredTodoTask[],
  factor: TodoSortFactor,
  direction: TodoSortDirection = 'asc'
): StructuredTodoTask[] {
  const mult = direction === 'desc' ? -1 : 1;

  return [...tasks].sort((a, b) => {
    // Keep completed / cancelled tasks grouped at bottom for active sorts unless sorting by creation
    if (factor !== 'creation') {
      const aClosed = a.meta.isDone || a.meta.isCancelled;
      const bClosed = b.meta.isDone || b.meta.isCancelled;
      if (aClosed !== bClosed) {
        return aClosed ? 1 : -1;
      }
    }

    let cmp = 0;
    switch (factor) {
      case 'priority': {
        const pA = a.meta.priority || 'ZZZ';
        const pB = b.meta.priority || 'ZZZ';
        cmp = pA.localeCompare(pB);
        break;
      }
      case 'due': {
        const dA = a.meta.dueDate || '9999-99-99';
        const dB = b.meta.dueDate || '9999-99-99';
        cmp = dA.localeCompare(dB);
        break;
      }
      case 'threshold': {
        const tA = a.meta.thresholdDate || '9999-99-99';
        const tB = b.meta.thresholdDate || '9999-99-99';
        cmp = tA.localeCompare(tB);
        break;
      }
      case 'creation': {
        const cA = a.meta.creationDate || '0000-00-00';
        const cB = b.meta.creationDate || '0000-00-00';
        cmp = cA.localeCompare(cB);
        break;
      }
      case 'project': {
        const projA = a.meta.projects[0] || 'zzz';
        const projB = b.meta.projects[0] || 'zzz';
        cmp = projA.localeCompare(projB);
        break;
      }
      case 'context': {
        const ctxA = a.meta.contexts[0] || 'zzz';
        const ctxB = b.meta.contexts[0] || 'zzz';
        cmp = ctxA.localeCompare(ctxB);
        break;
      }
      case 'alpha':
      default: {
        cmp = a.cleanDescription.localeCompare(b.cleanDescription, undefined, {
          sensitivity: 'base',
        });
        break;
      }
    }

    if (cmp !== 0) return cmp * mult;

    // Secondary fallback: compare line numbers for stability
    return (a.lineNumber - b.lineNumber) * mult;
  });
}

/**
 * Toggles a single task line completion in a document.
 * Spawns recurring next-instance task if active task carried `rec:`.
 */
export function toggleTaskCompletionInDocument(
  docText: string,
  lineNumber: number,
  todayStr: string = getLocalTodayString()
): { nextContent: string; spawnedRecurrenceLine?: string; isNowCompleted: boolean } {
  if (!docText) return { nextContent: '', isNowCompleted: false };

  const lines = docText.split('\n');
  const index = lineNumber - 1;
  if (index < 0 || index >= lines.length) {
    return { nextContent: docText, isNowCompleted: false };
  }

  const current = lines[index].trim();
  if (!current) return { nextContent: docText, isNowCompleted: false };

  const isClosed = isClosedTodoLine(current);
  let spawnedRecurrenceLine: string | undefined;

  if (isClosed) {
    // Restore to active
    lines[index] = restoreTodoLineToActive(current);
    return {
      nextContent: lines.join('\n'),
      isNowCompleted: false,
    };
  }

  // Complete active line
  let working = current;
  let preservedPri = '';
  const priMatch = working.match(/^\(([A-Za-z])\)\s+/);
  if (priMatch) {
    preservedPri = priMatch[1].toUpperCase();
    working = working.substring(priMatch[0].length).trim();
  }

  // Check recurrence before converting to x
  const nextRecurring = buildNextRecurringTaskLine(current, todayStr);
  if (nextRecurring) {
    spawnedRecurrenceLine = nextRecurring;
  }

  let completedLine = working ? `x ${todayStr} ${working}` : `x ${todayStr}`;
  if (preservedPri) {
    completedLine = `${completedLine} pri:${preservedPri}`;
  }

  lines[index] = completedLine;

  if (spawnedRecurrenceLine) {
    lines.splice(index, 0, spawnedRecurrenceLine);
  }

  return {
    nextContent: lines.join('\n'),
    spawnedRecurrenceLine,
    isNowCompleted: true,
  };
}

/**
 * Replaces a specific 1-indexed line in a document.
 */
export function updateTaskInDocument(
  docText: string,
  lineNumber: number,
  newRawLine: string
): string {
  if (!docText) return newRawLine;
  const lines = docText.split('\n');
  const index = lineNumber - 1;
  if (index < 0 || index >= lines.length) return docText;
  lines[index] = newRawLine.trim();
  return lines.join('\n');
}

/**
 * Deletes a specific 1-indexed line from a document.
 */
export function deleteTaskInDocument(docText: string, lineNumber: number): string {
  if (!docText) return '';
  const lines = docText.split('\n');
  const index = lineNumber - 1;
  if (index < 0 || index >= lines.length) return docText;
  lines.splice(index, 1);
  return lines.join('\n');
}
