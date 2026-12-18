import { AppSettings } from '../types';
import { formatDateTokens, getLocalTodayString, toValidatedIsoDate } from './dateFormatter';
import { extractDailyDateHeadings } from './dailyNotes';
import { findReminderMatchInLine, parseDailyNoteReminders } from './dailyReminders';
import {
  CheckboxAdmonitionSymbol,
  MarkdownCheckboxMarker,
  matchCheckboxBodyAdmonition,
  matchMarkdownCheckboxLine,
} from './markdownCheckboxes';
import { parseTodoLineMetadata } from './todoFilter';
import { getTodoCompletedDate } from './todoSort';
import { isCancelledTodoLine, isClosedTodoLine } from './todoStatus';

export interface TodayTodoAgendaItem {
  id: string;
  lineNumber: number; // 1-indexed within source file
  source: 'todo' | 'done';
  rawLine: string;
  title: string;
  priority: string | null;
  dueDate: string | null;
  thresholdDate: string | null;
  completedDate: string | null;
  recurrence: string | null;
  projects: string[];
  contexts: string[];
  isOverdue: boolean;
  overdueDays: number;
  isDueToday: boolean;
  isThresholdToday: boolean;
  isDone: boolean;
}

export interface TodayReminderAgendaItem {
  id: string;
  dedupeKey: string;
  lineIndex: number; // 0-indexed in daily-notes.md
  time24: string;
  displayTime: string;
  displayTimeRange: string;
  offsetLabels: string[];
  fireAtMs: number;
  effectiveFireAtMs: number;
  isSnoozed: boolean;
  isPastDue: boolean;
  title: string;
  rawLine: string;
  hasExplicitDate: boolean;
  sectionDateIso: string;
}

export interface TodayDailyChecklistItem {
  id: string;
  lineIndex: number; // 0-indexed in daily-notes.md
  marker: MarkdownCheckboxMarker;
  body: string;
  rawLine: string;
  subheading: string | null;
  admonitionSymbol?: CheckboxAdmonitionSymbol;
  isDone: boolean;
}

export interface TodayAgendaSnapshot {
  todayIso: string;
  formattedTodayHeader: string;
  hasTodayDailySection: boolean;
  todayDailyHeadingLineIndex: number | null;
  overdueTasks: TodayTodoAgendaItem[];
  todayTasks: TodayTodoAgendaItem[];
  reminders: TodayReminderAgendaItem[];
  dailyChecklist: TodayDailyChecklistItem[];
  completedTasks: TodayTodoAgendaItem[];
  completedChecklist: TodayDailyChecklistItem[];
  activeTotalCount: number;
  completedTodayCount: number;
}

const MS_PER_DAY = 1000 * 60 * 60 * 24;

const MAX_AGENDA_ISO_CACHE = 512;
const agendaIsoMidnightCache = new Map<string, number | null>();

function parseIsoMidnightMs(iso: string): number | null {
  const cached = agendaIsoMidnightCache.get(iso);
  if (cached !== undefined) {
    return cached;
  }
  const parts = iso.split('-');
  if (parts.length !== 3) {
    agendaIsoMidnightCache.set(iso, null);
    return null;
  }
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  const ms = toValidatedIsoDate(year, month, day) ? new Date(year, month - 1, day).getTime() : null;
  if (agendaIsoMidnightCache.size >= MAX_AGENDA_ISO_CACHE) {
    const oldestKey = agendaIsoMidnightCache.keys().next().value;
    if (oldestKey !== undefined) {
      agendaIsoMidnightCache.delete(oldestKey);
    }
  }
  agendaIsoMidnightCache.set(iso, ms);
  return ms;
}

function computeOverdueDays(dueIso: string | null, todayMidnightMs: number): number {
  if (!dueIso) return 0;
  const dueMs = parseIsoMidnightMs(dueIso);
  if (dueMs === null || dueMs >= todayMidnightMs) return 0;
  return Math.max(1, Math.round((todayMidnightMs - dueMs) / MS_PER_DAY));
}

function cleanTodoAgendaTitle(rawLine: string): {
  title: string;
  recurrence: string | null;
} {
  let working = rawLine.trim();
  working = working.replace(/^x\s+\d{4}-\d{2}-\d{2}\s+/i, '');
  working = working.replace(/^\([A-Za-z]\)\s+/, '');
  working = working.replace(/^\d{4}-\d{2}-\d{2}\s+/, '');

  let recurrence: string | null = null;
  const tokens = working.split(/\s+/).filter(Boolean);
  const kept: string[] = [];

  for (const token of tokens) {
    const recMatch = /^rec:(\S+)$/i.exec(token);
    if (recMatch) {
      recurrence = recMatch[1];
      continue;
    }
    if (
      /^(?:due:\d{4}-\d{2}-\d{2}|t:\d{4}-\d{2}-\d{2}|pri:[A-Za-z]|status:\S+|completed:\d{4}-\d{2}-\d{2}|h:1)$/i.test(
        token
      ) ||
      /^[+@]\S+$/.test(token)
    ) {
      continue;
    }
    kept.push(token);
  }

  const cleaned = kept.join(' ').trim();
  return {
    title: cleaned || working,
    recurrence,
  };
}

function comparePriority(a: string | null, b: string | null): number {
  if (a && b) return a.localeCompare(b);
  if (a) return -1;
  if (b) return 1;
  return 0;
}

export type AgendaSnoozeMap = Record<string, { snoozeUntilMs: number }>;

export function buildTodayAgenda(
  todoContent: string,
  doneContent: string,
  dailyContent: string,
  settings: Pick<AppSettings, 'dailyNotesDateFormat' | 'showHiddenTasks' | 'hideSomedayZTasks'>,
  options?: {
    snoozeMap?: AgendaSnoozeMap;
    referenceDate?: Date;
  }
): TodayAgendaSnapshot {
  const referenceDate = options?.referenceDate ?? new Date();
  const todayIso = getLocalTodayString(referenceDate);
  const todayMidnightMs =
    parseIsoMidnightMs(todayIso) ??
    new Date(
      referenceDate.getFullYear(),
      referenceDate.getMonth(),
      referenceDate.getDate()
    ).getTime();
  const formattedTodayHeader = formatDateTokens(
    referenceDate,
    settings.dailyNotesDateFormat || 'YYYY-MM-DD ddd'
  );
  const snoozeMap = options?.snoozeMap ?? {};
  const nowMs = referenceDate.getTime();

  const overdueTasks: TodayTodoAgendaItem[] = [];
  const todayTasks: TodayTodoAgendaItem[] = [];
  const completedTasks: TodayTodoAgendaItem[] = [];

  if (todoContent) {
    let lineStart = 0;
    let lineNumber = 1;
    const len = todoContent.length;
    while (lineStart <= len) {
      const nlIdx = todoContent.indexOf('\n', lineStart);
      let lineEnd = nlIdx === -1 ? len : nlIdx;
      if (lineEnd > lineStart && todoContent.charCodeAt(lineEnd - 1) === 13) {
        lineEnd--;
      }
      const rawLine = todoContent.slice(lineStart, lineEnd);
      const trimmed = rawLine.trim();

      if (trimmed) {
        const isDone = isClosedTodoLine(trimmed);
        const isCancelled = isCancelledTodoLine(trimmed);

        if (!isCancelled) {
          if (isDone) {
            const completedDate = getTodoCompletedDate(trimmed);
            if (completedDate === todayIso) {
              const meta = parseTodoLineMetadata(trimmed);
              const { title, recurrence } = cleanTodoAgendaTitle(trimmed);
              completedTasks.push({
                id: `todo-done-${lineNumber}`,
                lineNumber,
                source: 'todo',
                rawLine,
                title,
                priority: meta.priority,
                dueDate: meta.dueDate,
                thresholdDate: meta.thresholdDate,
                completedDate,
                recurrence,
                projects: meta.projects,
                contexts: meta.contexts,
                isOverdue: false,
                overdueDays: 0,
                isDueToday: false,
                isThresholdToday: false,
                isDone: true,
              });
            }
          } else {
            const meta = parseTodoLineMetadata(trimmed);
            if (
              (settings.showHiddenTasks || !meta.isHidden) &&
              !(settings.hideSomedayZTasks && meta.priority === 'Z' && !meta.dueDate)
            ) {
              const isOverdue = Boolean(meta.dueDate && meta.dueDate < todayIso);
              const isDueToday = meta.dueDate === todayIso;
              const isThresholdToday = meta.thresholdDate === todayIso;

              if (isOverdue || isDueToday || isThresholdToday) {
                const { title, recurrence } = cleanTodoAgendaTitle(trimmed);
                const item: TodayTodoAgendaItem = {
                  id: `todo-${lineNumber}`,
                  lineNumber,
                  source: 'todo',
                  rawLine,
                  title,
                  priority: meta.priority,
                  dueDate: meta.dueDate,
                  thresholdDate: meta.thresholdDate,
                  completedDate: null,
                  recurrence,
                  projects: meta.projects,
                  contexts: meta.contexts,
                  isOverdue,
                  overdueDays: isOverdue ? computeOverdueDays(meta.dueDate, todayMidnightMs) : 0,
                  isDueToday,
                  isThresholdToday,
                  isDone: false,
                };

                if (isOverdue) {
                  overdueTasks.push(item);
                } else {
                  todayTasks.push(item);
                }
              }
            }
          }
        }
      }

      if (nlIdx === -1) break;
      lineStart = nlIdx + 1;
      lineNumber++;
    }
  }

  // Also include tasks completed & auto-archived into done.txt today
  if (doneContent) {
    let lineStart = 0;
    let lineNumber = 1;
    const len = doneContent.length;
    while (lineStart <= len) {
      const nlIdx = doneContent.indexOf('\n', lineStart);
      let lineEnd = nlIdx === -1 ? len : nlIdx;
      if (lineEnd > lineStart && doneContent.charCodeAt(lineEnd - 1) === 13) {
        lineEnd--;
      }
      const rawLine = doneContent.slice(lineStart, lineEnd);
      const trimmed = rawLine.trim();

      if (trimmed && isClosedTodoLine(trimmed) && !isCancelledTodoLine(trimmed)) {
        const completedDate = getTodoCompletedDate(trimmed);
        if (completedDate === todayIso) {
          const meta = parseTodoLineMetadata(trimmed);
          const { title, recurrence } = cleanTodoAgendaTitle(trimmed);
          completedTasks.push({
            id: `done-archive-${lineNumber}`,
            lineNumber,
            source: 'done',
            rawLine,
            title,
            priority: meta.priority,
            dueDate: meta.dueDate,
            thresholdDate: meta.thresholdDate,
            completedDate,
            recurrence,
            projects: meta.projects,
            contexts: meta.contexts,
            isOverdue: false,
            overdueDays: 0,
            isDueToday: false,
            isThresholdToday: false,
            isDone: true,
          });
        }
      }

      if (nlIdx === -1) break;
      lineStart = nlIdx + 1;
      lineNumber++;
    }
  }

  overdueTasks.sort(
    (a, b) =>
      (a.dueDate || '').localeCompare(b.dueDate || '') ||
      comparePriority(a.priority, b.priority) ||
      a.lineNumber - b.lineNumber
  );

  todayTasks.sort(
    (a, b) =>
      Number(b.isDueToday) - Number(a.isDueToday) ||
      comparePriority(a.priority, b.priority) ||
      a.lineNumber - b.lineNumber
  );

  // Daily Notes Today section + Reminders
  const dailyHeadings = extractDailyDateHeadings(dailyContent, settings, referenceDate);
  const todayHeadingIdxInArr = dailyHeadings.findIndex((h) => h.isToday);
  const todayHeading = todayHeadingIdxInArr !== -1 ? dailyHeadings[todayHeadingIdxInArr] : null;
  const dailyLines = dailyContent ? dailyContent.split(/\r?\n/) : [];

  const dailyChecklist: TodayDailyChecklistItem[] = [];
  const completedChecklist: TodayDailyChecklistItem[] = [];

  if (todayHeading) {
    const nextHeadingLine =
      todayHeadingIdxInArr + 1 < dailyHeadings.length
        ? dailyHeadings[todayHeadingIdxInArr + 1].lineIndex
        : dailyLines.length;

    let currentSubheading: string | null = null;
    let inFence = false;
    let fenceChar = '';
    let fenceLen = 0;

    for (let idx = todayHeading.lineIndex + 1; idx < nextHeadingLine; idx++) {
      const line = dailyLines[idx];
      const trimmedStart = line.trimStart();

      if (!inFence) {
        const fenceOpen = trimmedStart.match(/^(`{3,}|~{3,})(.*)$/);
        if (fenceOpen) {
          const marker = fenceOpen[1];
          const info = fenceOpen[2] || '';
          if (!(marker[0] === '`' && info.includes('`'))) {
            inFence = true;
            fenceChar = marker[0];
            fenceLen = marker.length;
            continue;
          }
        }
      } else {
        const closeRe = fenceChar === '`' ? /^\s{0,3}(`{3,})\s*$/ : /^\s{0,3}(~{3,})\s*$/;
        const closeMatch = line.match(closeRe);
        if (closeMatch && closeMatch[1].length >= fenceLen) {
          inFence = false;
          fenceChar = '';
          fenceLen = 0;
        }
        continue;
      }

      const subHeadingMatch = line.trim().match(/^#{3,6}\s+(.+)$/);
      if (subHeadingMatch) {
        currentSubheading = subHeadingMatch[1].trim();
        continue;
      }

      const checkboxMatch = matchMarkdownCheckboxLine(line);
      if (!checkboxMatch) continue;
      if (!checkboxMatch.body.trim()) continue;
      if (checkboxMatch.marker === '-') continue; // Skip cancelled items from active Today list

      const trimmedBody = checkboxMatch.body.trim();
      const admonitionMatch = matchCheckboxBodyAdmonition(trimmedBody);
      const displayBody = admonitionMatch
        ? trimmedBody.slice(admonitionMatch.symbol.length).trim()
        : trimmedBody;
      if (!displayBody) continue;

      const item: TodayDailyChecklistItem = {
        id: `daily-chk-${idx}`,
        lineIndex: idx,
        marker: checkboxMatch.marker,
        body: displayBody,
        rawLine: line,
        subheading: currentSubheading,
        admonitionSymbol: admonitionMatch?.symbol,
        isDone: checkboxMatch.marker === 'x',
      };

      if (item.isDone) {
        completedChecklist.push(item);
      } else {
        dailyChecklist.push(item);
      }
    }
  }

  const parsedReminders = parseDailyNoteReminders(dailyContent, settings, referenceDate);
  const reminders: TodayReminderAgendaItem[] = parsedReminders
    .filter((rem) => rem.targetDateIso === todayIso)
    .map((rem) => {
      const snoozeEntry = snoozeMap[rem.dedupeKey];
      const isSnoozed = Boolean(snoozeEntry && snoozeEntry.snoozeUntilMs > rem.fireAtMs);
      const effectiveFireAtMs = isSnoozed ? snoozeEntry.snoozeUntilMs : rem.fireAtMs;
      return {
        id: rem.id,
        dedupeKey: rem.dedupeKey,
        lineIndex: rem.lineIndex,
        time24: rem.time24,
        displayTime: rem.displayTime,
        displayTimeRange: rem.displayTimeRange,
        offsetLabels: rem.offsetLabels,
        fireAtMs: rem.fireAtMs,
        effectiveFireAtMs,
        isSnoozed,
        isPastDue: effectiveFireAtMs <= nowMs,
        title: rem.title,
        rawLine: rem.rawLine,
        hasExplicitDate: rem.hasExplicitDate,
        sectionDateIso: rem.sectionDateIso,
      };
    })
    .sort((a, b) => a.effectiveFireAtMs - b.effectiveFireAtMs || a.lineIndex - b.lineIndex);

  const activeTotalCount =
    overdueTasks.length + todayTasks.length + reminders.length + dailyChecklist.length;
  const completedTodayCount = completedTasks.length + completedChecklist.length;

  return {
    todayIso,
    formattedTodayHeader,
    hasTodayDailySection: Boolean(todayHeading),
    todayDailyHeadingLineIndex: todayHeading ? todayHeading.lineIndex : null,
    overdueTasks,
    todayTasks,
    reminders,
    dailyChecklist,
    completedTasks,
    completedChecklist,
    activeTotalCount,
    completedTodayCount,
  };
}

/**
 * Toggles `[ ]` <-> `[x]` on a Daily Notes checklist item at `lineIndex`.
 * When reopening a completed reminder line (`- [x] @1300 ...`), restores the pure
 * leading `@time` format so its reminder alarm reactivates cleanly.
 */
export function toggleDailyChecklistMarkerAtLine(
  dailyContent: string,
  lineIndex: number,
  settings?: Pick<AppSettings, 'dailyNotesDateFormat'>,
  referenceDate: Date = new Date()
): { updatedContent: string; nextIsDone: boolean; changed: boolean } {
  if (!dailyContent) {
    return { updatedContent: dailyContent, nextIsDone: false, changed: false };
  }
  const lineEnding = dailyContent.includes('\r\n') ? '\r\n' : '\n';
  const lines = dailyContent.split(/\r?\n/);
  if (lineIndex < 0 || lineIndex >= lines.length) {
    return { updatedContent: dailyContent, nextIsDone: false, changed: false };
  }

  const line = lines[lineIndex];
  const parsed = matchMarkdownCheckboxLine(line);
  if (!parsed) {
    return { updatedContent: dailyContent, nextIsDone: false, changed: false };
  }

  if (parsed.marker === 'x') {
    const trimmedBody = parsed.body.trimStart();
    if (trimmedBody.startsWith('@')) {
      const todayIso = getLocalTodayString(referenceDate);
      const reminderMatch = findReminderMatchInLine(
        trimmedBody,
        todayIso,
        settings?.dailyNotesDateFormat
      );
      if (reminderMatch) {
        lines[lineIndex] = `${parsed.indent}${trimmedBody}`;
        return {
          updatedContent: lines.join(lineEnding),
          nextIsDone: false,
          changed: true,
        };
      }
    }
    const sep = parsed.separator || (parsed.body ? ' ' : '');
    lines[lineIndex] = `${parsed.indent}${parsed.listPrefix}[ ]${sep}${parsed.body}`;
    return {
      updatedContent: lines.join(lineEnding),
      nextIsDone: false,
      changed: true,
    };
  }

  const sep = parsed.separator || (parsed.body ? ' ' : '');
  lines[lineIndex] = `${parsed.indent}${parsed.listPrefix}[x]${sep}${parsed.body}`;
  return {
    updatedContent: lines.join(lineEnding),
    nextIsDone: true,
    changed: true,
  };
}

export interface TodayCalendarVisibilityInput {
  visibleEventCount: number;
  hasConnectedCalendarSource: boolean;
  hasHiddenByFilter: boolean;
  calendarStatus:
    | 'idle'
    | 'loading'
    | 'ready'
    | 'permission-required'
    | 'permission-denied'
    | 'web-no-ics'
    | 'error';
}

export function shouldShowTodayCalendarSection(input: TodayCalendarVisibilityInput): boolean {
  if (input.visibleEventCount > 0) return true;
  if (!input.hasConnectedCalendarSource) return false;
  return input.hasHiddenByFilter || input.calendarStatus === 'error';
}
