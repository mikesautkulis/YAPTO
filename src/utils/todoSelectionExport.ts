import { AppSettings } from '../types';
import { extractDailyDateHeadings } from './dailyNotes';
import { findNearestDailySectionDateIso, stripMarkdownLinePrefix } from './dailyCalendarExport';
import { getLocalTodayString } from './dateFormatter';
import { insertTodoTask } from './quickAddService';
import { isClosedTodoLine } from './todoStatus';
import { addTodoTagToLine, normalizeTodoTagName, setTodoDateTagOnLine } from './todoTags';

export interface DraftTodoItem {
  id: string;
  body: string;
  priority: string;
  creationDate: string;
  hasDetectedSectionDate: boolean;
}

export interface SelectionToTodoDraftBundle {
  items: DraftTodoItem[];
  sourceHasSectionDate: boolean;
  defaultCreationDate: string;
}

const HORIZONTAL_RULE_REGEX = /^\s*(?:[-*_]\s*){3,}$/;

export function normalizeActiveTodoBodyForDedup(line: string): string {
  return line
    .trim()
    .replace(/^\([A-Za-z]\)\s+/, '')
    .replace(/^\d{4}-\d{2}-\d{2}\s+/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function buildActiveTodoDedupSet(todoContent: string): Set<string> {
  const set = new Set<string>();
  if (!todoContent) return set;
  for (const rawLine of todoContent.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed || isClosedTodoLine(trimmed)) continue;
    const norm = normalizeActiveTodoBodyForDedup(trimmed);
    if (norm) set.add(norm);
  }
  return set;
}

export function extractTodoTagSuggestions(todoContent: string): {
  projects: string[];
  contexts: string[];
} {
  const projectMap = new Map<string, string>();
  const contextMap = new Map<string, string>();
  if (!todoContent) {
    return { projects: [], contexts: [] };
  }

  for (const rawLine of todoContent.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    for (const token of trimmed.split(/\s+/)) {
      if (/^\+[A-Za-z0-9_.\-/]+$/.test(token)) {
        const name = token.slice(1);
        const key = name.toLowerCase();
        if (!projectMap.has(key)) projectMap.set(key, name);
      } else if (/^@[A-Za-z0-9_.\-/]+$/.test(token)) {
        const name = token.slice(1);
        const key = name.toLowerCase();
        if (!contextMap.has(key)) contextMap.set(key, name);
      }
    }
  }

  return {
    projects: Array.from(projectMap.values()).sort((a, b) => a.localeCompare(b)),
    contexts: Array.from(contextMap.values()).sort((a, b) => a.localeCompare(b)),
  };
}

/**
 * Parses an editor selection (or single cursor line) into editable todo.txt draft items.
 * - One task per non-empty meaningful line
 * - Strips Markdown checklist/bullet/blockquote/heading prefixes
 * - Preserves existing `(A)` priority and explicit `YYYY-MM-DD` dates
 * - Resolves missing creation dates from the nearest Daily Notes date heading (or today)
 */
export function parseSelectionToDraftTodoItems(
  docContent: string,
  selectedText: string,
  startLineIndex: number,
  settings?: Pick<AppSettings, 'dailyNotesDateFormat'>,
  referenceDate: Date = new Date()
): SelectionToTodoDraftBundle {
  const effectiveSettings = settings ?? { dailyNotesDateFormat: 'YYYY-MM-DD ddd' };
  const dailyHeadings = extractDailyDateHeadings(
    docContent || '',
    effectiveSettings,
    referenceDate
  );
  const dailyHeadingLineSet = new Set(dailyHeadings.map((h) => h.lineIndex));

  const fallbackSection = findNearestDailySectionDateIso(
    docContent,
    startLineIndex,
    effectiveSettings,
    referenceDate
  );

  const rawLines = (selectedText || '').split(/\r?\n/);
  const candidateLines: Array<{ raw: string; lineIndex: number }> = [];

  for (let i = 0; i < rawLines.length; i++) {
    const raw = rawLines[i];
    if (!raw.trim() || HORIZONTAL_RULE_REGEX.test(raw)) continue;
    const lineIndex = startLineIndex + i;
    if (dailyHeadingLineSet.has(lineIndex) && rawLines.length > 1) {
      // Skip Daily Notes section header lines spanned during a multi-line selection
      continue;
    }
    candidateLines.push({ raw, lineIndex });
  }

  const items: DraftTodoItem[] = [];
  let anySectionDate = fallbackSection.foundHeading;
  const todayIso = getLocalTodayString(referenceDate);

  candidateLines.forEach(({ raw, lineIndex }, idx) => {
    const cleaned = stripMarkdownLinePrefix(raw);
    if (!cleaned) return;

    // Avoid converting a lone Daily Notes date header when there is nothing task-like after stripping
    if (dailyHeadingLineSet.has(lineIndex)) {
      return;
    }

    let rest = cleaned;
    let priority = '';
    const priMatch = rest.match(/^\(([A-Za-z])\)\s+/);
    if (priMatch) {
      priority = priMatch[1].toUpperCase();
      rest = rest.slice(priMatch[0].length).trim();
    }

    const sectionInfo = findNearestDailySectionDateIso(
      docContent,
      lineIndex,
      effectiveSettings,
      referenceDate
    );
    if (sectionInfo.foundHeading) {
      anySectionDate = true;
    }

    let creationDate = sectionInfo.dateIso || todayIso;
    const explicitDateMatch = rest.match(/^(\d{4}-\d{2}-\d{2})\s+(.*)$/);
    if (explicitDateMatch) {
      creationDate = explicitDateMatch[1];
      rest = explicitDateMatch[2].trim();
    } else if (/^\d{4}-\d{2}-\d{2}$/.test(rest)) {
      creationDate = rest;
      rest = '';
    }

    if (!rest) return;

    items.push({
      id: `draft-todo-${idx}-${lineIndex}`,
      body: rest,
      priority,
      creationDate,
      hasDetectedSectionDate: sectionInfo.foundHeading,
    });
  });

  return {
    items,
    sourceHasSectionDate: anySectionDate,
    defaultCreationDate: fallbackSection.dateIso || todayIso,
  };
}

export function formatDraftTodoLine(item: DraftTodoItem): string {
  const body = item.body.trim();
  if (!body) return '';

  const parts: string[] = [];
  const pri = item.priority.trim().toUpperCase();
  if (/^[A-Z]$/.test(pri)) {
    parts.push(`(${pri})`);
  }
  const dateStr = item.creationDate.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr) && !/^\d{4}-\d{2}-\d{2}\b/.test(body)) {
    parts.push(dateStr);
  }
  parts.push(body);
  return parts.join(' ');
}

export function applyTagToDraftBody(body: string, prefix: '+' | '@', rawTagName: string): string {
  const cleanName = normalizeTodoTagName(rawTagName);
  if (!cleanName) return body;
  return addTodoTagToLine(body.trim(), prefix, cleanName).line;
}

export function applyDateTagToDraftBody(
  body: string,
  tagKey: 'due' | 't',
  dateIso: string
): string {
  return setTodoDateTagOnLine(body.trim(), tagKey, dateIso.trim()).line;
}

export function commitDraftTodosToContent(
  todoContent: string,
  candidateLines: string[],
  position: 'top' | 'bottom' = 'top'
): {
  updatedTodoContent: string;
  addedCount: number;
  skippedCount: number;
  addedLines: string[];
} {
  const existingActive = buildActiveTodoDedupSet(todoContent);
  const addedLines: string[] = [];
  let skippedCount = 0;

  for (const rawLine of candidateLines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    const norm = normalizeActiveTodoBodyForDedup(trimmed);
    if (norm && existingActive.has(norm)) {
      skippedCount++;
      continue;
    }
    if (norm) {
      existingActive.add(norm);
    }
    addedLines.push(trimmed);
  }

  if (addedLines.length === 0) {
    return {
      updatedTodoContent: todoContent,
      addedCount: 0,
      skippedCount,
      addedLines: [],
    };
  }

  let nextTodoContent = todoContent;
  const ordered = position === 'top' ? [...addedLines].reverse() : addedLines;
  for (const line of ordered) {
    nextTodoContent = insertTodoTask(nextTodoContent, line, position);
  }

  return {
    updatedTodoContent: nextTodoContent,
    addedCount: addedLines.length,
    skippedCount,
    addedLines,
  };
}
