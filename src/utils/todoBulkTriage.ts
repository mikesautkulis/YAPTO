import { AppSettings } from '../types';
import { buildDailyNoteHeader, getLocalTodayString } from './dateFormatter';
import { buildDailyTemplateBody, findTodayDailyHeading } from './dailyNotes';
import { isMarkdownBlankLine, spliceMarkdownLinesCleanly } from './markdownPlacement';
import { buildNextRecurringTaskLine } from './recurrence';
import {
  buildCancelledTodoLine,
  isCancelledTodoLine,
  isClosedTodoLine,
  restoreTodoLineToActive,
} from './todoStatus';
import { addTodoTagToLine, normalizeTodoTagName, setTodoDateTagOnLine } from './todoTags';

export type TodoConcealCheck = ((lineText: string) => boolean) | null | undefined;

export function getVisibleTodoLineNumbers(
  docText: string,
  shouldConceal?: TodoConcealCheck
): number[] {
  if (!docText) return [];
  const lines = docText.split('\n');
  const visible: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    if (shouldConceal && shouldConceal(line)) continue;
    visible.push(i + 1);
  }
  return visible;
}

export function extractSelectedTodoRawLines(
  docText: string,
  selectedLineNumbers: Iterable<number>
): string[] {
  const uniqueSorted = Array.from(new Set(selectedLineNumbers))
    .filter((n) => Number.isInteger(n) && n >= 1)
    .sort((a, b) => a - b);
  if (uniqueSorted.length === 0 || !docText) return [];

  const lines = docText.split('\n');
  const extracted: string[] = [];
  for (const lineNo of uniqueSorted) {
    const idx = lineNo - 1;
    if (idx < 0 || idx >= lines.length) continue;
    const trimmed = lines[idx].trim();
    if (trimmed) {
      extracted.push(trimmed);
    }
  }
  return extracted;
}

export function ensureTodoLineCreationDate(line: string, todayStr: string): string {
  const trimmed = line.trim();
  if (!trimmed || isClosedTodoLine(trimmed)) return line;

  const priMatch = trimmed.match(/^\(([A-Za-z])\)\s+/);
  if (priMatch) {
    const rest = trimmed.substring(priMatch[0].length);
    if (!/^\d{4}-\d{2}-\d{2}\b/.test(rest)) {
      return `(${priMatch[1].toUpperCase()}) ${todayStr} ${rest}`;
    }
    return line;
  }

  if (!/^\d{4}-\d{2}-\d{2}\b/.test(trimmed)) {
    return `${todayStr} ${trimmed}`;
  }
  return line;
}

function formatCompletedTodoLine(activeLine: string, todayStr: string): string {
  let working = activeLine.trim();
  let preservedPri = '';
  const priMatch = working.match(/^\(([A-Za-z])\)\s+/);
  if (priMatch) {
    preservedPri = priMatch[1].toUpperCase();
    working = working.substring(priMatch[0].length).trim();
  }
  let completed = working ? `x ${todayStr} ${working}` : `x ${todayStr}`;
  if (preservedPri) {
    completed = `${completed} pri:${preservedPri}`;
  }
  return completed;
}

function insertActiveLinesBeforeClosedSection(lines: string[], activeToInsert: string[]): void {
  if (activeToInsert.length === 0) return;
  const firstClosedIdx = lines.findIndex((l) => isClosedTodoLine(l));
  if (firstClosedIdx !== -1) {
    lines.splice(firstClosedIdx, 0, ...activeToInsert);
    return;
  }
  let endActiveIdx = lines.length;
  while (endActiveIdx > 0 && !lines[endActiveIdx - 1].trim()) {
    endActiveIdx--;
  }
  lines.splice(endActiveIdx, 0, ...activeToInsert);
}

function appendClosedLinesAtBottom(lines: string[], closedToAppend: string[]): void {
  if (closedToAppend.length === 0) return;
  while (lines.length > 0 && !lines[lines.length - 1].trim()) {
    lines.pop();
  }
  lines.push(...closedToAppend);
}

function finalizeLinesWithOriginalTrailingNewline(
  lines: string[],
  hadTrailingNewline: boolean
): string {
  const joined = lines.join('\n');
  if (!joined.trim() && lines.every((l) => !l.trim())) {
    return '';
  }
  return hadTrailingNewline ? `${joined}\n` : joined;
}

export function bulkCompleteTodoLines(
  docText: string,
  selectedLineNumbers: Iterable<number>,
  todayStr: string = getLocalTodayString()
): { updatedContent: string; changedCount: number; spawnedCount: number } {
  const selectedSet = new Set(selectedLineNumbers);
  if (selectedSet.size === 0 || !docText) {
    return { updatedContent: docText, changedCount: 0, spawnedCount: 0 };
  }

  const hadTrailingNewline = docText.endsWith('\n');
  const rawLines = docText.split('\n');
  const lines = hadTrailingNewline ? rawLines.slice(0, -1) : [...rawLines];

  const keptLines: string[] = [];
  const restoredLines: string[] = [];
  const newlyCompletedLines: string[] = [];
  let changedCount = 0;
  let spawnedCount = 0;

  for (let i = 0; i < lines.length; i++) {
    const lineNo = i + 1;
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!selectedSet.has(lineNo) || !trimmed) {
      keptLines.push(rawLine);
      continue;
    }

    changedCount++;
    if (isClosedTodoLine(trimmed)) {
      const restored = restoreTodoLineToActive(trimmed);
      if (restored) {
        restoredLines.push(restored);
      }
    } else {
      const nextRecurring = buildNextRecurringTaskLine(trimmed, todayStr);
      if (nextRecurring) {
        keptLines.push(nextRecurring);
        spawnedCount++;
      }
      newlyCompletedLines.push(formatCompletedTodoLine(trimmed, todayStr));
    }
  }

  if (changedCount === 0) {
    return { updatedContent: docText, changedCount: 0, spawnedCount: 0 };
  }

  insertActiveLinesBeforeClosedSection(keptLines, restoredLines);
  appendClosedLinesAtBottom(keptLines, newlyCompletedLines);

  return {
    updatedContent: finalizeLinesWithOriginalTrailingNewline(keptLines, hadTrailingNewline),
    changedCount,
    spawnedCount,
  };
}

export function bulkCancelTodoLines(
  docText: string,
  selectedLineNumbers: Iterable<number>,
  todayStr: string = getLocalTodayString()
): { updatedContent: string; changedCount: number } {
  const selectedSet = new Set(selectedLineNumbers);
  if (selectedSet.size === 0 || !docText) {
    return { updatedContent: docText, changedCount: 0 };
  }

  const hadTrailingNewline = docText.endsWith('\n');
  const rawLines = docText.split('\n');
  const lines = hadTrailingNewline ? rawLines.slice(0, -1) : [...rawLines];

  const keptLines: string[] = [];
  const restoredLines: string[] = [];
  const newlyCancelledLines: string[] = [];
  let changedCount = 0;

  for (let i = 0; i < lines.length; i++) {
    const lineNo = i + 1;
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!selectedSet.has(lineNo) || !trimmed) {
      keptLines.push(rawLine);
      continue;
    }

    changedCount++;
    if (isCancelledTodoLine(trimmed)) {
      const restored = restoreTodoLineToActive(trimmed);
      if (restored) {
        restoredLines.push(restored);
      }
    } else if (trimmed.startsWith('x ') || trimmed === 'x') {
      keptLines.push(buildCancelledTodoLine(trimmed, todayStr));
    } else {
      const cancelled = buildCancelledTodoLine(trimmed, todayStr);
      if (cancelled) {
        newlyCancelledLines.push(cancelled);
      }
    }
  }

  if (changedCount === 0) {
    return { updatedContent: docText, changedCount: 0 };
  }

  insertActiveLinesBeforeClosedSection(keptLines, restoredLines);
  appendClosedLinesAtBottom(keptLines, newlyCancelledLines);

  return {
    updatedContent: finalizeLinesWithOriginalTrailingNewline(keptLines, hadTrailingNewline),
    changedCount,
  };
}

export function bulkSetPriorityOnTodoLines(
  docText: string,
  selectedLineNumbers: Iterable<number>,
  letter: string,
  todayStr: string = getLocalTodayString()
): { updatedContent: string; changedCount: number } {
  const selectedSet = new Set(selectedLineNumbers);
  if (selectedSet.size === 0 || !docText) {
    return { updatedContent: docText, changedCount: 0 };
  }

  const normalizedLetter = letter.trim().toUpperCase();
  const validLetter = /^[A-Z]$/.test(normalizedLetter) ? normalizedLetter : '';

  const hadTrailingNewline = docText.endsWith('\n');
  const rawLines = docText.split('\n');
  const lines = hadTrailingNewline ? rawLines.slice(0, -1) : [...rawLines];
  let changedCount = 0;

  const updatedLines = lines.map((rawLine, idx) => {
    const lineNo = idx + 1;
    const trimmed = rawLine.trim();
    if (!selectedSet.has(lineNo) || !trimmed) return rawLine;

    let nextLine: string;
    if (trimmed.startsWith('x ') || trimmed === 'x' || isClosedTodoLine(trimmed)) {
      const base = trimmed
        .replace(/(?:^|\s)pri:[A-Za-z](?=\s|$)/g, ' ')
        .replace(/\s{2,}/g, ' ')
        .trim();
      nextLine = validLetter ? `${base} pri:${validLetter}` : base;
    } else {
      const withoutPri = trimmed.replace(/^\([A-Za-z]\)\s*/, '').trim();
      if (/^\d{4}-\d{2}-\d{2}\b/.test(withoutPri)) {
        nextLine = validLetter ? `(${validLetter}) ${withoutPri}` : withoutPri;
      } else {
        nextLine = validLetter
          ? `(${validLetter}) ${todayStr} ${withoutPri}`.trim()
          : `${todayStr} ${withoutPri}`.trim();
      }
    }

    if (nextLine !== rawLine) {
      changedCount++;
    }
    return nextLine;
  });

  if (changedCount === 0) {
    return { updatedContent: docText, changedCount: 0 };
  }

  return {
    updatedContent: finalizeLinesWithOriginalTrailingNewline(updatedLines, hadTrailingNewline),
    changedCount,
  };
}

export function bulkSetDateTagOnTodoLines(
  docText: string,
  selectedLineNumbers: Iterable<number>,
  tagKey: 'due' | 't',
  dateVal: string
): { updatedContent: string; changedCount: number } {
  const selectedSet = new Set(selectedLineNumbers);
  if (selectedSet.size === 0 || !docText) {
    return { updatedContent: docText, changedCount: 0 };
  }

  const hadTrailingNewline = docText.endsWith('\n');
  const rawLines = docText.split('\n');
  const lines = hadTrailingNewline ? rawLines.slice(0, -1) : [...rawLines];
  let changedCount = 0;

  const updatedLines = lines.map((rawLine, idx) => {
    const lineNo = idx + 1;
    const trimmed = rawLine.trim();
    if (!selectedSet.has(lineNo) || !trimmed) return rawLine;

    const res = setTodoDateTagOnLine(trimmed, tagKey, dateVal);
    if (res.line !== rawLine) {
      changedCount++;
    }
    return res.line;
  });

  if (changedCount === 0) {
    return { updatedContent: docText, changedCount: 0 };
  }

  return {
    updatedContent: finalizeLinesWithOriginalTrailingNewline(updatedLines, hadTrailingNewline),
    changedCount,
  };
}

export function bulkAddTagOnTodoLines(
  docText: string,
  selectedLineNumbers: Iterable<number>,
  tagPrefix: '+' | '@',
  tagName: string
): { updatedContent: string; changedCount: number; skippedCount: number } {
  const cleanName = normalizeTodoTagName(tagName);
  const selectedSet = new Set(selectedLineNumbers);
  if (selectedSet.size === 0 || !docText || !cleanName) {
    return { updatedContent: docText, changedCount: 0, skippedCount: 0 };
  }

  const hadTrailingNewline = docText.endsWith('\n');
  const rawLines = docText.split('\n');
  const lines = hadTrailingNewline ? rawLines.slice(0, -1) : [...rawLines];
  let changedCount = 0;
  let skippedCount = 0;

  const updatedLines = lines.map((rawLine, idx) => {
    const lineNo = idx + 1;
    const trimmed = rawLine.trim();
    if (!selectedSet.has(lineNo) || !trimmed) return rawLine;

    const res = addTodoTagToLine(trimmed, tagPrefix, cleanName);
    if (res.duplicateSkipped) {
      skippedCount++;
    }
    if (res.line !== rawLine) {
      changedCount++;
    }
    return res.line;
  });

  if (changedCount === 0) {
    return { updatedContent: docText, changedCount: 0, skippedCount };
  }

  return {
    updatedContent: finalizeLinesWithOriginalTrailingNewline(updatedLines, hadTrailingNewline),
    changedCount,
    skippedCount,
  };
}

export function bulkDeleteTodoLines(
  docText: string,
  selectedLineNumbers: Iterable<number>
): { updatedContent: string; deletedCount: number } {
  const selectedSet = new Set(selectedLineNumbers);
  if (selectedSet.size === 0 || !docText) {
    return { updatedContent: docText, deletedCount: 0 };
  }

  const hadTrailingNewline = docText.endsWith('\n');
  const rawLines = docText.split('\n');
  const lines = hadTrailingNewline ? rawLines.slice(0, -1) : [...rawLines];
  const keptLines: string[] = [];
  let deletedCount = 0;

  for (let i = 0; i < lines.length; i++) {
    const lineNo = i + 1;
    const rawLine = lines[i];
    if (selectedSet.has(lineNo) && rawLine.trim()) {
      deletedCount++;
      continue;
    }
    keptLines.push(rawLine);
  }

  if (deletedCount === 0) {
    return { updatedContent: docText, deletedCount: 0 };
  }

  while (keptLines.length > 0 && !keptLines[keptLines.length - 1].trim()) {
    keptLines.pop();
  }

  if (keptLines.length === 0) {
    return { updatedContent: '', deletedCount };
  }

  return {
    updatedContent: finalizeLinesWithOriginalTrailingNewline(keptLines, hadTrailingNewline),
    deletedCount,
  };
}

/**
 * Inserts raw `todo.txt` lines verbatim under today's heading in `daily-notes.md`,
 * creating today's heading according to settings if absent, without converting lines
 * into `- ` bullets or Markdown checkboxes.
 */
export function insertRawTodoLinesIntoDailyNote(
  dailyContent: string,
  rawTodoLines: string[],
  settings: AppSettings,
  referenceDate: Date = new Date()
): { updatedContent: string; addedCount: number } {
  const cleanedLines = rawTodoLines.map((l) => l.trim()).filter((l) => l.length > 0);
  if (cleanedLines.length === 0) {
    return { updatedContent: dailyContent, addedCount: 0 };
  }

  const position = settings.quickAddDailyNotesPosition ?? 'top';
  const todayHeader = buildDailyNoteHeader(
    referenceDate,
    settings.dailyNotesDateFormat || 'YYYY-MM-DD ddd',
    settings.dailyNotesHeaderLevel || 2
  );

  const lines = dailyContent ? dailyContent.split('\n') : [];
  const existingToday = findTodayDailyHeading(dailyContent, settings, referenceDate);
  let headerIndex = existingToday ? existingToday.lineIndex : -1;

  if (headerIndex === -1) {
    const normalizedTodayHeader = todayHeader.replace(/\s+/g, ' ').trim().toLowerCase();
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].replace(/\s+/g, ' ').trim().toLowerCase() === normalizedTodayHeader) {
        headerIndex = i;
        break;
      }
    }
  }

  if (headerIndex === -1) {
    const todayYmd = getLocalTodayString(referenceDate);
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].includes(todayYmd) && lines[i].trim().startsWith('#')) {
        headerIndex = i;
        break;
      }
    }
  }

  if (headerIndex === -1) {
    const bodyPrefix = buildDailyTemplateBody(referenceDate, settings, '').trimEnd();
    let prefixLines = bodyPrefix ? bodyPrefix.split('\n') : [];
    // If today's fresh template body is only a single empty starter bullet, replace it cleanly
    if (
      prefixLines.length > 0 &&
      /^[-*+](?:\s+\[\s*\])?\s*$/.test(prefixLines[prefixLines.length - 1].trim())
    ) {
      prefixLines = prefixLines.slice(0, -1);
      while (prefixLines.length > 0 && isMarkdownBlankLine(prefixLines[prefixLines.length - 1])) {
        prefixLines.pop();
      }
    }

    let todayBlockLines = [todayHeader];
    if (prefixLines.length > 0) {
      todayBlockLines = spliceMarkdownLinesCleanly(
        todayBlockLines,
        todayBlockLines.length,
        prefixLines
      );
    }
    todayBlockLines = spliceMarkdownLinesCleanly(
      todayBlockLines,
      todayBlockLines.length,
      cleanedLines
    );
    const entryBlock = todayBlockLines.join('\n');

    if (settings.dailyNotesInsertPosition === 'append') {
      const trimmedEnd = dailyContent.trimEnd();
      const prefix = trimmedEnd ? `${trimmedEnd}\n\n` : '';
      return {
        updatedContent: `${prefix}${entryBlock}\n`,
        addedCount: cleanedLines.length,
      };
    }

    const trimmedStart = dailyContent.trimStart();
    if (!trimmedStart) {
      return {
        updatedContent: `${entryBlock}\n`,
        addedCount: cleanedLines.length,
      };
    }
    const normalizedStart = trimmedStart.endsWith('\n') ? trimmedStart : `${trimmedStart}\n`;
    return {
      updatedContent: `${entryBlock}\n\n${normalizedStart}`,
      addedCount: cleanedLines.length,
    };
  }

  const hadTrailingNewline = dailyContent.endsWith('\n');
  const workingLines = hadTrailingNewline ? lines.slice(0, -1) : [...lines];

  const headerLevelMatch = workingLines[headerIndex].match(/^(#{1,6})\s/);
  const headerLevel = headerLevelMatch ? headerLevelMatch[1].length : 2;

  let sectionEndIndex = workingLines.length;
  for (let i = headerIndex + 1; i < workingLines.length; i++) {
    const match = workingLines[i].match(/^(#{1,6})\s/);
    if (match && match[1].length <= headerLevel) {
      sectionEndIndex = i;
      break;
    }
  }

  // If Today's section currently only holds an empty starter bullet, replace it cleanly
  let checkStart = headerIndex + 1;
  while (checkStart < sectionEndIndex && isMarkdownBlankLine(workingLines[checkStart])) {
    checkStart++;
  }
  if (
    checkStart < sectionEndIndex &&
    /^[-*+](?:\s+\[\s*\])?\s*$/.test(workingLines[checkStart].trim()) &&
    workingLines.slice(checkStart + 1, sectionEndIndex).every((l) => isMarkdownBlankLine(l))
  ) {
    workingLines.splice(checkStart, 1);
    sectionEndIndex--;
  }

  if (position === 'top') {
    let insertAt = headerIndex + 1;
    while (insertAt < sectionEndIndex && isMarkdownBlankLine(workingLines[insertAt])) {
      insertAt++;
    }
    if (
      insertAt < sectionEndIndex &&
      /^#{3,6}\s+\d{1,2}:\d{2}/.test(workingLines[insertAt].trim())
    ) {
      insertAt++;
      while (insertAt < sectionEndIndex && isMarkdownBlankLine(workingLines[insertAt])) {
        insertAt++;
      }
    }
    const updated = spliceMarkdownLinesCleanly(workingLines, insertAt, cleanedLines);
    return {
      updatedContent: `${updated.join('\n')}\n`,
      addedCount: cleanedLines.length,
    };
  }

  let targetIndex = sectionEndIndex;
  while (targetIndex > headerIndex + 1 && isMarkdownBlankLine(workingLines[targetIndex - 1])) {
    targetIndex--;
  }

  const updated = spliceMarkdownLinesCleanly(workingLines, targetIndex, cleanedLines);
  return {
    updatedContent: `${updated.join('\n')}\n`,
    addedCount: cleanedLines.length,
  };
}
