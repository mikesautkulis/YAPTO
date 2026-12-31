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
  endTime24?: string;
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
  targetDateIso: string;
}

export interface TodayDailyChecklistItem {
  id: string;
  lineIndex: number; // 0-indexed in daily-notes.md
  dayIsoDate: string;
  marker: MarkdownCheckboxMarker;
  body: string;
  rawLine: string;
  subheading: string | null;
  admonitionSymbol?: CheckboxAdmonitionSymbol;
  isDone: boolean;
}

export interface TodayDayAgenda {
  isoDate: string;
  formattedHeader: string;
  shortLabel: string;
  isRealToday: boolean;
  isAnchorDay: boolean;
  hasDailySection: boolean;
  dailyHeadingLineIndex: number | null;
  tasks: TodayTodoAgendaItem[];
  reminders: TodayReminderAgendaItem[];
  dailyChecklist: TodayDailyChecklistItem[];
  completedChecklist: TodayDailyChecklistItem[];
}

export interface TodayAgendaSnapshot {
  todayIso: string;
  realTodayIso: string;
  anchorIso: string;
  horizonDays: 1 | 3 | 7;
  isViewingRealToday: boolean;
  formattedTodayHeader: string;
  hasTodayDailySection: boolean;
  todayDailyHeadingLineIndex: number | null;
  overdueTasks: TodayTodoAgendaItem[];
  todayTasks: TodayTodoAgendaItem[];
  inboxTasks: TodayTodoAgendaItem[];
  reminders: TodayReminderAgendaItem[];
  dailyChecklist: TodayDailyChecklistItem[];
  completedTasks: TodayTodoAgendaItem[];
  completedChecklist: TodayDailyChecklistItem[];
  days: TodayDayAgenda[];
  activeTotalCount: number;
  completedTodayCount: number;
}

const MS_PER_DAY = 1000 * 60 * 60 * 24;

const MAX_AGENDA_ISO_CACHE = 512;
const agendaIsoMidnightCache = new Map<string, number | null>();

export function parseIsoToLocalDate(iso: string): Date | null {
  const parts = iso.split('-');
  if (parts.length !== 3) return null;
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  if (!toValidatedIsoDate(year, month, day)) return null;
  return new Date(year, month - 1, day);
}

export function addDaysToIso(iso: string, deltaDays: number): string {
  const base = parseIsoToLocalDate(iso) ?? new Date();
  const next = new Date(base.getFullYear(), base.getMonth(), base.getDate() + deltaDays);
  return getLocalTodayString(next);
}

function parseIsoMidnightMs(iso: string): number | null {
  const cached = agendaIsoMidnightCache.get(iso);
  if (cached !== undefined) {
    return cached;
  }
  const dt = parseIsoToLocalDate(iso);
  const ms = dt ? dt.getTime() : null;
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

function formatDayShortLabel(
  isoDate: string,
  realTodayIso: string,
  tomorrowIso: string,
  yesterdayIso: string
): string {
  if (isoDate === realTodayIso) return 'Today';
  if (isoDate === tomorrowIso) return 'Tomorrow';
  if (isoDate === yesterdayIso) return 'Yesterday';
  const dt = parseIsoToLocalDate(isoDate);
  if (!dt) return isoDate;
  return dt.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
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
    anchorIsoDate?: string;
    horizonDays?: 1 | 3 | 7;
  }
): TodayAgendaSnapshot {
  const referenceDate = options?.referenceDate ?? new Date();
  const realTodayIso = getLocalTodayString(referenceDate);
  const tomorrowIso = addDaysToIso(realTodayIso, 1);
  const yesterdayIso = addDaysToIso(realTodayIso, -1);
  const parsedAnchor =
    options?.anchorIsoDate && parseIsoToLocalDate(options.anchorIsoDate)
      ? options.anchorIsoDate
      : null;
  const anchorIso = parsedAnchor ?? realTodayIso;
  const horizonDays: 1 | 3 | 7 =
    options?.horizonDays === 3 || options?.horizonDays === 7 ? options.horizonDays : 1;
  const isViewingRealToday = anchorIso === realTodayIso;

  const dayIsoList: string[] = [];
  for (let offset = 0; offset < horizonDays; offset++) {
    dayIsoList.push(addDaysToIso(anchorIso, offset));
  }
  const dayIsoSet = new Set(dayIsoList);
  const rangeIncludesRealToday = dayIsoSet.has(realTodayIso);

  const realTodayMidnightMs =
    parseIsoMidnightMs(realTodayIso) ??
    new Date(
      referenceDate.getFullYear(),
      referenceDate.getMonth(),
      referenceDate.getDate()
    ).getTime();

  const dateFormatPattern = settings.dailyNotesDateFormat || 'YYYY-MM-DD ddd';
  const anchorDateObj = parseIsoToLocalDate(anchorIso) ?? referenceDate;
  const formattedTodayHeader = formatDateTokens(anchorDateObj, dateFormatPattern);
  const snoozeMap = options?.snoozeMap ?? {};
  const nowMs = referenceDate.getTime();

  const overdueTasks: TodayTodoAgendaItem[] = [];
  const tasksByDate = new Map<string, TodayTodoAgendaItem[]>();
  for (const iso of dayIsoList) {
    tasksByDate.set(iso, []);
  }
  const candidateInboxTasks: TodayTodoAgendaItem[] = [];
  const placedTodoLineNumbers = new Set<number>();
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
            if (completedDate === anchorIso) {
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
              let parsedTitleRecurrence: { title: string; recurrence: string | null } | null = null;
              const getTitleRecurrence = () => {
                if (!parsedTitleRecurrence) {
                  parsedTitleRecurrence = cleanTodoAgendaTitle(trimmed);
                }
                return parsedTitleRecurrence;
              };

              const isOverdue = Boolean(meta.dueDate && meta.dueDate < realTodayIso);
              if (isOverdue && rangeIncludesRealToday) {
                const { title, recurrence } = getTitleRecurrence();
                placedTodoLineNumbers.add(lineNumber);
                overdueTasks.push({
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
                  isOverdue: true,
                  overdueDays: computeOverdueDays(meta.dueDate, realTodayMidnightMs),
                  isDueToday: false,
                  isThresholdToday: false,
                  isDone: false,
                });
              }

              // Bucket due/threshold tasks into every matching visible day (avoid duplicating overdue on same day)
              const matchedDueIso =
                meta.dueDate && dayIsoSet.has(meta.dueDate) ? meta.dueDate : null;
              const matchedThrIso =
                meta.thresholdDate && dayIsoSet.has(meta.thresholdDate) ? meta.thresholdDate : null;

              if (matchedDueIso || matchedThrIso) {
                const { title, recurrence } = getTitleRecurrence();
                const pushForDay = (dayIso: string, dueFlag: boolean, thrFlag: boolean) => {
                  const bucket = tasksByDate.get(dayIso);
                  if (!bucket) return;
                  placedTodoLineNumbers.add(lineNumber);
                  bucket.push({
                    id:
                      dayIso === anchorIso ? `todo-${lineNumber}` : `todo-${lineNumber}-${dayIso}`,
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
                    isOverdue: false,
                    overdueDays: 0,
                    isDueToday: dueFlag,
                    isThresholdToday: thrFlag,
                    isDone: false,
                  });
                };

                if (matchedDueIso && matchedDueIso === matchedThrIso) {
                  pushForDay(matchedDueIso, true, true);
                } else {
                  if (matchedDueIso) pushForDay(matchedDueIso, true, false);
                  if (matchedThrIso && !(isOverdue && rangeIncludesRealToday)) {
                    pushForDay(matchedThrIso, false, true);
                  }
                }
              }

              if (meta.priority === null) {
                const { title, recurrence } = getTitleRecurrence();
                candidateInboxTasks.push({
                  id: `todo-inbox-${lineNumber}`,
                  lineNumber,
                  source: 'todo',
                  rawLine,
                  title,
                  priority: null,
                  dueDate: meta.dueDate,
                  thresholdDate: meta.thresholdDate,
                  completedDate: null,
                  recurrence,
                  projects: meta.projects,
                  contexts: meta.contexts,
                  isOverdue: false,
                  overdueDays: 0,
                  isDueToday: false,
                  isThresholdToday: false,
                  isDone: false,
                });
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

  const inboxTasks = candidateInboxTasks.filter((t) => !placedTodoLineNumbers.has(t.lineNumber));

  // Also include tasks completed & auto-archived into done.txt on the anchor date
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
        if (completedDate === anchorIso) {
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

  for (const list of tasksByDate.values()) {
    list.sort(
      (a, b) =>
        Number(b.isDueToday) - Number(a.isDueToday) ||
        comparePriority(a.priority, b.priority) ||
        a.lineNumber - b.lineNumber
    );
  }

  // Daily Notes checklists per day + Reminders
  const dailyHeadings = extractDailyDateHeadings(dailyContent, settings, referenceDate);
  const dailyLines = dailyContent ? dailyContent.split(/\r?\n/) : [];
  const parsedReminders = parseDailyNoteReminders(dailyContent, settings, referenceDate);

  const checklistByDate = new Map<string, TodayDailyChecklistItem[]>();
  const completedChecklistByDate = new Map<string, TodayDailyChecklistItem[]>();
  const headingByDate = new Map<string, { lineIndex: number }>();

  for (let hIdx = 0; hIdx < dailyHeadings.length; hIdx++) {
    const heading = dailyHeadings[hIdx];
    if (!heading.isoDate || !dayIsoSet.has(heading.isoDate)) continue;
    if (headingByDate.has(heading.isoDate)) continue;

    headingByDate.set(heading.isoDate, { lineIndex: heading.lineIndex });

    const nextHeadingLine =
      hIdx + 1 < dailyHeadings.length ? dailyHeadings[hIdx + 1].lineIndex : dailyLines.length;

    const activeItems: TodayDailyChecklistItem[] = [];
    const doneItems: TodayDailyChecklistItem[] = [];

    let currentSubheading: string | null = null;
    let inFence = false;
    let fenceChar = '';
    let fenceLen = 0;

    for (let idx = heading.lineIndex + 1; idx < nextHeadingLine; idx++) {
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
      if (checkboxMatch.marker === '-') continue;

      const trimmedBody = checkboxMatch.body.trim();
      const admonitionMatch = matchCheckboxBodyAdmonition(trimmedBody);
      const displayBody = admonitionMatch
        ? trimmedBody.slice(admonitionMatch.symbol.length).trim()
        : trimmedBody;
      if (!displayBody) continue;

      const item: TodayDailyChecklistItem = {
        id: `daily-chk-${idx}`,
        lineIndex: idx,
        dayIsoDate: heading.isoDate,
        marker: checkboxMatch.marker,
        body: displayBody,
        rawLine: line,
        subheading: currentSubheading,
        admonitionSymbol: admonitionMatch?.symbol,
        isDone: checkboxMatch.marker === 'x',
      };

      if (item.isDone) {
        doneItems.push(item);
      } else {
        activeItems.push(item);
      }
    }

    checklistByDate.set(heading.isoDate, activeItems);
    completedChecklistByDate.set(heading.isoDate, doneItems);
  }

  const remindersByDate = new Map<string, TodayReminderAgendaItem[]>();
  for (const iso of dayIsoList) {
    remindersByDate.set(iso, []);
  }
  for (const rem of parsedReminders) {
    const bucket = remindersByDate.get(rem.targetDateIso);
    if (!bucket) continue;
    const snoozeEntry = snoozeMap[rem.dedupeKey];
    const isSnoozed = Boolean(snoozeEntry && snoozeEntry.snoozeUntilMs > rem.fireAtMs);
    const effectiveFireAtMs = isSnoozed ? snoozeEntry.snoozeUntilMs : rem.fireAtMs;
    bucket.push({
      id: rem.id,
      dedupeKey: rem.dedupeKey,
      lineIndex: rem.lineIndex,
      time24: rem.time24,
      ...(rem.endTime24 ? { endTime24: rem.endTime24 } : {}),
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
      targetDateIso: rem.targetDateIso,
    });
  }
  for (const list of remindersByDate.values()) {
    list.sort((a, b) => a.effectiveFireAtMs - b.effectiveFireAtMs || a.lineIndex - b.lineIndex);
  }

  const days: TodayDayAgenda[] = dayIsoList.map((isoDate, idx) => {
    const dayDateObj = parseIsoToLocalDate(isoDate) ?? anchorDateObj;
    const headingInfo = headingByDate.get(isoDate) ?? null;
    return {
      isoDate,
      formattedHeader: formatDateTokens(dayDateObj, dateFormatPattern),
      shortLabel: formatDayShortLabel(isoDate, realTodayIso, tomorrowIso, yesterdayIso),
      isRealToday: isoDate === realTodayIso,
      isAnchorDay: idx === 0,
      hasDailySection: Boolean(headingInfo),
      dailyHeadingLineIndex: headingInfo ? headingInfo.lineIndex : null,
      tasks: tasksByDate.get(isoDate) ?? [],
      reminders: remindersByDate.get(isoDate) ?? [],
      dailyChecklist: checklistByDate.get(isoDate) ?? [],
      completedChecklist: completedChecklistByDate.get(isoDate) ?? [],
    };
  });

  const anchorDay = days[0];
  const todayTasks = anchorDay.tasks;
  const reminders = anchorDay.reminders;
  const dailyChecklist = anchorDay.dailyChecklist;
  const completedChecklist = anchorDay.completedChecklist;

  let activeTotalCount = overdueTasks.length;
  for (const day of days) {
    activeTotalCount += day.tasks.length + day.reminders.length + day.dailyChecklist.length;
  }
  const completedTodayCount = completedTasks.length + completedChecklist.length;

  return {
    todayIso: anchorIso,
    realTodayIso,
    anchorIso,
    horizonDays,
    isViewingRealToday,
    formattedTodayHeader,
    hasTodayDailySection: anchorDay.hasDailySection,
    todayDailyHeadingLineIndex: anchorDay.dailyHeadingLineIndex,
    overdueTasks,
    todayTasks,
    inboxTasks,
    reminders,
    dailyChecklist,
    completedTasks,
    completedChecklist,
    days,
    activeTotalCount,
    completedTodayCount,
  };
}

/**
 * Reorders an active Daily Notes checklist item inside its own `(dayIsoDate, subheading)` group.
 * Refuses cross-day, cross-subheading, completed, or cancelled moves and preserves CRLF line endings.
 */
export function reorderDailyChecklistItemWithinSubheading(
  dailyContent: string,
  sourceLineIndex: number,
  targetLineIndex: number,
  settings?: Pick<AppSettings, 'dailyNotesDateFormat'>,
  referenceDate: Date = new Date()
): { updatedContent: string; changed: boolean } {
  if (!dailyContent || sourceLineIndex === targetLineIndex) {
    return { updatedContent: dailyContent, changed: false };
  }

  const lineEnding = dailyContent.includes('\r\n') ? '\r\n' : '\n';
  const lines = dailyContent.split(/\r?\n/);
  if (
    sourceLineIndex < 0 ||
    sourceLineIndex >= lines.length ||
    targetLineIndex < 0 ||
    targetLineIndex >= lines.length
  ) {
    return { updatedContent: dailyContent, changed: false };
  }

  const effectiveSettings = settings ?? { dailyNotesDateFormat: 'YYYY-MM-DD ddd' };
  const dailyHeadings = extractDailyDateHeadings(dailyContent, effectiveSettings, referenceDate);
  if (dailyHeadings.length === 0) {
    return { updatedContent: dailyContent, changed: false };
  }

  interface LineChecklistScope {
    dayIsoDate: string;
    subheading: string | null;
  }

  let sourceScope: LineChecklistScope | null = null;
  let targetScope: LineChecklistScope | null = null;

  for (let hIdx = 0; hIdx < dailyHeadings.length; hIdx++) {
    const heading = dailyHeadings[hIdx];
    const dayKey = heading.isoDate || `__heading_${heading.lineIndex}`;
    const nextHeadingLine =
      hIdx + 1 < dailyHeadings.length ? dailyHeadings[hIdx + 1].lineIndex : lines.length;

    let currentSubheading: string | null = null;
    let inFence = false;
    let fenceChar = '';
    let fenceLen = 0;

    for (let idx = heading.lineIndex + 1; idx < nextHeadingLine; idx++) {
      const line = lines[idx];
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

      if (idx !== sourceLineIndex && idx !== targetLineIndex) continue;

      const checkboxMatch = matchMarkdownCheckboxLine(line);
      if (!checkboxMatch) continue;
      if (checkboxMatch.marker === 'x' || checkboxMatch.marker === '-') continue;
      const trimmedBody = checkboxMatch.body.trim();
      const admonitionMatch = matchCheckboxBodyAdmonition(trimmedBody);
      const displayBody = admonitionMatch
        ? trimmedBody.slice(admonitionMatch.symbol.length).trim()
        : trimmedBody;
      if (!displayBody) continue;

      const scope: LineChecklistScope = { dayIsoDate: dayKey, subheading: currentSubheading };
      if (idx === sourceLineIndex) sourceScope = scope;
      if (idx === targetLineIndex) targetScope = scope;
    }
  }

  if (!sourceScope || !targetScope) {
    return { updatedContent: dailyContent, changed: false };
  }
  if (
    sourceScope.dayIsoDate !== targetScope.dayIsoDate ||
    sourceScope.subheading !== targetScope.subheading
  ) {
    return { updatedContent: dailyContent, changed: false };
  }

  const nextLines = [...lines];
  const [movedLine] = nextLines.splice(sourceLineIndex, 1);
  nextLines.splice(targetLineIndex, 0, movedLine);

  return { updatedContent: nextLines.join(lineEnding), changed: true };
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

export interface TodayWeekStripDaySummary {
  isoDate: string;
  weekdayShort: string;
  dayNumber: number;
  isRealToday: boolean;
  isSelectedAnchor: boolean;
  overdueCount: number;
  dueCount: number;
  thresholdCount: number;
  reminderCount: number;
  checklistCount: number;
  totalActiveCount: number;
}

export interface TodayWeekStripSnapshot {
  stripStartIso: string;
  realTodayIso: string;
  selectedAnchorIso: string;
  days: TodayWeekStripDaySummary[];
}

/**
 * Computes a 7-day rolling agenda summary strip using the exact visibility and
 * parsing rules of `buildTodayAgenda`. Anchors the strip on `realTodayIso` whenever
 * `anchorIsoDate` is within the next 7 days so tapping days does not shift cells
 * under the user's cursor; shifts automatically when stepping outside that window.
 */
export function buildSevenDayPlanningStrip(
  todoContent: string,
  doneContent: string,
  dailyContent: string,
  settings: Pick<AppSettings, 'dailyNotesDateFormat' | 'showHiddenTasks' | 'hideSomedayZTasks'>,
  options?: {
    snoozeMap?: AgendaSnoozeMap;
    referenceDate?: Date;
    anchorIsoDate?: string;
    stripStartIso?: string;
  }
): TodayWeekStripSnapshot {
  const referenceDate = options?.referenceDate ?? new Date();
  const realTodayIso = getLocalTodayString(referenceDate);
  const parsedAnchor =
    options?.anchorIsoDate && parseIsoToLocalDate(options.anchorIsoDate)
      ? options.anchorIsoDate
      : realTodayIso;
  const rollingEndIso = addDaysToIso(realTodayIso, 6);

  const explicitStart =
    options?.stripStartIso && parseIsoToLocalDate(options.stripStartIso)
      ? options.stripStartIso
      : null;
  const stripStartIso =
    explicitStart ??
    (parsedAnchor >= realTodayIso && parsedAnchor <= rollingEndIso ? realTodayIso : parsedAnchor);

  const weekAgenda = buildTodayAgenda(todoContent, doneContent, dailyContent, settings, {
    snoozeMap: options?.snoozeMap,
    referenceDate,
    anchorIsoDate: stripStartIso,
    horizonDays: 7,
  });

  const days: TodayWeekStripDaySummary[] = weekAgenda.days.map((day) => {
    const dt = parseIsoToLocalDate(day.isoDate) ?? referenceDate;
    const dueCount = day.tasks.filter((t) => t.isDueToday).length;
    const thresholdCount = day.tasks.filter((t) => t.isThresholdToday && !t.isDueToday).length;
    const overdueCount = day.isRealToday ? weekAgenda.overdueTasks.length : 0;
    const reminderCount = day.reminders.length;
    const checklistCount = day.dailyChecklist.length;
    const totalActiveCount =
      overdueCount + dueCount + thresholdCount + reminderCount + checklistCount;

    return {
      isoDate: day.isoDate,
      weekdayShort: dt.toLocaleDateString(undefined, { weekday: 'short' }),
      dayNumber: dt.getDate(),
      isRealToday: day.isRealToday,
      isSelectedAnchor: day.isoDate === parsedAnchor,
      overdueCount,
      dueCount,
      thresholdCount,
      reminderCount,
      checklistCount,
      totalActiveCount,
    };
  });

  return {
    stripStartIso,
    realTodayIso,
    selectedAnchorIso: parsedAnchor,
    days,
  };
}
