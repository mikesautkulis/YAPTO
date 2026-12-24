import { AppSettings } from '../types';
import { ensureDailyHeadingForDate, extractDailyDateHeadings } from './dailyNotes';
import { formatDateTokens, getLocalTodayString } from './dateFormatter';
import { DailyReminderOffset, findReminderMatchInLine } from './dailyReminders';
import {
  CheckboxAdmonitionSymbol,
  MarkdownCheckboxMarker,
  matchMarkdownCheckboxLine,
} from './markdownCheckboxes';
import { removeMarkdownLinesCleanly, spliceMarkdownLinesCleanly } from './markdownPlacement';
import { addDaysToIso, parseIsoToLocalDate } from './todayAgenda';

export interface TodoInlineEditDraft {
  title: string;
  priority: string | null; // 'A'-'Z' or null
  dueDate: string | null; // 'YYYY-MM-DD' or null
  thresholdDate: string | null; // 'YYYY-MM-DD' or null
  projects: string[];
  contexts: string[];
}

export interface ReminderInlineEditDraft {
  title: string;
  targetDateIso: string; // 'YYYY-MM-DD'
  startTime24: string; // 'HH:mm'
  endTime24: string | null; // 'HH:mm' or null
  offsets: string[]; // e.g. ['-15m', '-1h']
}

export interface DailyChecklistInlineEditDraft {
  body: string;
  marker: MarkdownCheckboxMarker;
  admonitionSymbol: CheckboxAdmonitionSymbol | null;
  targetIsoDate: string; // 'YYYY-MM-DD'
}

export interface InlineEditResult {
  updatedContent: string;
  changed: boolean;
  error?: string;
}

const PRIORITY_TOKEN_RE = /^\(([A-Za-z])\)$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_24_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const REMINDER_OFFSET_RE = /^[-+](?:0m|(?:\d+d)?(?:\d+h)?(?:\d+m)?)$/i;
const PRESERVED_META_RE = /^(?:rec:\S+|h:1|pri:[A-Za-z]|status:\S+|completed:\d{4}-\d{2}-\d{2})$/i;

export function normalizeTagInputList(raw: string, prefix: '+' | '@'): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const piece of raw.split(/[\s,]+/)) {
    let cleaned = piece.trim();
    if (!cleaned) continue;
    while (cleaned.startsWith(prefix)) {
      cleaned = cleaned.slice(1);
    }
    cleaned = cleaned.replace(/^[@+]+/, '').trim();
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
  }
  return out;
}

function normalizeTagArray(tags: string[], prefix: '+' | '@'): string[] {
  return normalizeTagInputList(tags.join(' '), prefix);
}

/**
 * Updates a single `todo.txt` line from structured inline editor fields while preserving
 * leading indentation, creation date, `rec:` recurrence rules, `h:1` hidden flags, and
 * canonical trailing token order (`@context` -> `+project` -> `due:` -> `t:` -> other meta).
 */
export function updateTodoLineFields(
  rawLine: string,
  draft: TodoInlineEditDraft
): { line: string; changed: boolean; error?: string } {
  const cleanTitle = draft.title.replace(/\s+/g, ' ').trim();
  if (!cleanTitle) {
    return { line: rawLine, changed: false, error: 'Task text cannot be empty.' };
  }

  const dueDate = draft.dueDate?.trim() || null;
  if (dueDate && (!ISO_DATE_RE.test(dueDate) || !parseIsoToLocalDate(dueDate))) {
    return { line: rawLine, changed: false, error: 'Invalid due date.' };
  }

  const thresholdDate = draft.thresholdDate?.trim() || null;
  if (thresholdDate && (!ISO_DATE_RE.test(thresholdDate) || !parseIsoToLocalDate(thresholdDate))) {
    return { line: rawLine, changed: false, error: 'Invalid threshold date.' };
  }

  let priority: string | null = null;
  if (draft.priority && draft.priority.trim()) {
    const p = draft.priority.trim().toUpperCase();
    if (!/^[A-Z]$/.test(p)) {
      return { line: rawLine, changed: false, error: 'Priority must be A–Z.' };
    }
    priority = p;
  }

  const leadingWs = rawLine.match(/^\s*/)?.[0] ?? '';
  const trimmed = rawLine.trim();
  const tokens = trimmed.split(/\s+/).filter(Boolean);

  // Extract header creation date if present
  let idx = 0;
  if (idx < tokens.length && PRIORITY_TOKEN_RE.test(tokens[idx])) {
    idx++;
  }
  let creationDate: string | null = null;
  if (idx < tokens.length && ISO_DATE_RE.test(tokens[idx])) {
    creationDate = tokens[idx];
    idx++;
  }

  // Preserve non-editable metadata tokens (`rec:`, `h:1`, `pri:`, `status:`, `completed:`)
  const preservedMeta: string[] = [];
  const seenMeta = new Set<string>();
  for (; idx < tokens.length; idx++) {
    const tok = tokens[idx];
    if (PRESERVED_META_RE.test(tok)) {
      const key = tok.toLowerCase();
      if (!seenMeta.has(key)) {
        seenMeta.add(key);
        preservedMeta.push(tok);
      }
    }
  }

  // Also strip any raw @context/+project/due:/t: accidentally typed in title and merge cleanly
  const titleTokens = cleanTitle.split(/\s+/).filter(Boolean);
  const inlineContexts: string[] = [];
  const inlineProjects: string[] = [];
  const keptTitleTokens: string[] = [];

  for (const tok of titleTokens) {
    if (/^@\S+$/.test(tok)) {
      inlineContexts.push(tok.slice(1));
    } else if (/^\+\S+$/.test(tok)) {
      inlineProjects.push(tok.slice(1));
    } else if (/^(?:due:\d{4}-\d{2}-\d{2}|t:\d{4}-\d{2}-\d{2})$/i.test(tok)) {
      // Ignore duplicate inline date tags — explicit draft fields win
      continue;
    } else if (PRESERVED_META_RE.test(tok)) {
      const key = tok.toLowerCase();
      if (!seenMeta.has(key)) {
        seenMeta.add(key);
        preservedMeta.push(tok);
      }
    } else {
      keptTitleTokens.push(tok);
    }
  }

  const finalTitle = keptTitleTokens.join(' ').trim();
  if (!finalTitle) {
    return { line: rawLine, changed: false, error: 'Task text cannot be empty.' };
  }

  const contexts = normalizeTagArray([...draft.contexts, ...inlineContexts], '@');
  const projects = normalizeTagArray([...draft.projects, ...inlineProjects], '+');

  const outTokens: string[] = [];
  if (priority) outTokens.push(`(${priority})`);
  if (creationDate) outTokens.push(creationDate);
  outTokens.push(finalTitle);
  for (const c of contexts) outTokens.push(`@${c}`);
  for (const p of projects) outTokens.push(`+${p}`);
  if (dueDate) outTokens.push(`due:${dueDate}`);
  if (thresholdDate) outTokens.push(`t:${thresholdDate}`);
  for (const m of preservedMeta) outTokens.push(m);

  const nextLine = `${leadingWs}${outTokens.join(' ')}`;
  return { line: nextLine, changed: nextLine !== rawLine };
}

/**
 * Updates a line inside `todo.txt` using a 1-indexed `lineNumber`, guarded against stale overwrites.
 */
export function updateTodoLineInContent(
  todoContent: string,
  lineNumber: number,
  expectedRawLine: string,
  draft: TodoInlineEditDraft
): InlineEditResult {
  if (!todoContent) {
    return { updatedContent: todoContent, changed: false, error: 'todo.txt is empty.' };
  }
  const lineEnding = todoContent.includes('\r\n') ? '\r\n' : '\n';
  const lines = todoContent.split(/\r?\n/);
  const idx = lineNumber - 1;
  if (idx < 0 || idx >= lines.length) {
    return {
      updatedContent: todoContent,
      changed: false,
      error: 'Task line no longer exists. Please reopen the editor.',
    };
  }
  if (lines[idx] !== expectedRawLine) {
    return {
      updatedContent: todoContent,
      changed: false,
      error: 'Task changed in todo.txt. Please review and try again.',
    };
  }

  const res = updateTodoLineFields(lines[idx], draft);
  if (res.error) {
    return { updatedContent: todoContent, changed: false, error: res.error };
  }
  if (!res.changed) {
    return { updatedContent: todoContent, changed: false };
  }

  lines[idx] = res.line;
  return { updatedContent: lines.join(lineEnding), changed: true };
}

function findDailySectionForLine(
  dailyContent: string,
  lineIndex: number,
  settings: Pick<AppSettings, 'dailyNotesDateFormat'>,
  referenceDate: Date
): { dayIsoDate: string | null; subheading: string | null } {
  const headings = extractDailyDateHeadings(dailyContent, settings, referenceDate);
  const lines = dailyContent.split(/\r?\n/);

  for (let hIdx = 0; hIdx < headings.length; hIdx++) {
    const heading = headings[hIdx];
    const nextHeadingLine =
      hIdx + 1 < headings.length ? headings[hIdx + 1].lineIndex : lines.length;
    if (lineIndex <= heading.lineIndex || lineIndex >= nextHeadingLine) continue;

    let currentSubheading: string | null = null;
    for (let i = heading.lineIndex + 1; i < lineIndex; i++) {
      const subMatch = lines[i].trim().match(/^#{3,6}\s+(.+)$/);
      if (subMatch) {
        currentSubheading = subMatch[1].trim();
      }
    }
    return { dayIsoDate: heading.isoDate, subheading: currentSubheading };
  }

  return { dayIsoDate: null, subheading: null };
}

function time24ToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/**
 * Rewrites a `@time` reminder line in `daily-notes.md`, omitting the explicit date token
 * when it matches the line's section heading date and preserving indentation & CRLF.
 */
export function updateReminderLineInContent(
  dailyContent: string,
  lineIndex: number,
  expectedRawLine: string,
  draft: ReminderInlineEditDraft,
  settings: Pick<AppSettings, 'dailyNotesDateFormat'>,
  referenceDate: Date = new Date()
): InlineEditResult {
  if (!dailyContent) {
    return { updatedContent: dailyContent, changed: false, error: 'daily-notes.md is empty.' };
  }
  const lineEnding = dailyContent.includes('\r\n') ? '\r\n' : '\n';
  const lines = dailyContent.split(/\r?\n/);
  if (lineIndex < 0 || lineIndex >= lines.length) {
    return {
      updatedContent: dailyContent,
      changed: false,
      error: 'Reminder line no longer exists.',
    };
  }
  if (lines[lineIndex] !== expectedRawLine) {
    return {
      updatedContent: dailyContent,
      changed: false,
      error: 'Reminder changed in Daily Notes. Please review and try again.',
    };
  }

  const cleanTitle = draft.title.replace(/\s+/g, ' ').trim();
  if (!cleanTitle) {
    return {
      updatedContent: dailyContent,
      changed: false,
      error: 'Reminder text cannot be empty.',
    };
  }
  if (!ISO_DATE_RE.test(draft.targetDateIso) || !parseIsoToLocalDate(draft.targetDateIso)) {
    return { updatedContent: dailyContent, changed: false, error: 'Invalid reminder date.' };
  }
  if (!TIME_24_RE.test(draft.startTime24)) {
    return { updatedContent: dailyContent, changed: false, error: 'Invalid start time.' };
  }

  const endTime24 = draft.endTime24?.trim() || null;
  if (endTime24) {
    if (!TIME_24_RE.test(endTime24)) {
      return { updatedContent: dailyContent, changed: false, error: 'Invalid end time.' };
    }
    if (time24ToMinutes(endTime24) <= time24ToMinutes(draft.startTime24)) {
      return {
        updatedContent: dailyContent,
        changed: false,
        error: 'End time must be after start time.',
      };
    }
  }

  const seenOffsets = new Set<string>();
  const validOffsets: string[] = [];
  for (const rawOffset of draft.offsets) {
    const cleaned = rawOffset.trim().toLowerCase();
    if (!cleaned || cleaned === '-' || cleaned === '+' || !REMINDER_OFFSET_RE.test(cleaned))
      continue;
    if (seenOffsets.has(cleaned)) continue;
    seenOffsets.add(cleaned);
    validOffsets.push(cleaned);
  }

  const indent = lines[lineIndex].match(/^\s*/)?.[0] ?? '';
  const { dayIsoDate: sectionDateIso } = findDailySectionForLine(
    dailyContent,
    lineIndex,
    settings,
    referenceDate
  );

  const needsExplicitDate = sectionDateIso !== draft.targetDateIso;
  const datePart = needsExplicitDate ? `${draft.targetDateIso.replace(/-/g, '')} ` : '';
  const timePart = endTime24 ? `${draft.startTime24}-${endTime24}` : draft.startTime24;
  const offsetPart = validOffsets.length > 0 ? ` ${validOffsets.join(' ')}` : '';
  const nextLine = `${indent}@${datePart}${timePart}${offsetPart} ${cleanTitle}`;

  if (nextLine === lines[lineIndex]) {
    return { updatedContent: dailyContent, changed: false };
  }

  lines[lineIndex] = nextLine;
  return { updatedContent: lines.join(lineEnding), changed: true };
}

export const REMINDER_ADVANCE_PRESETS = ['-5m', '-15m', '-30m', '-1h', '-1d'] as const;

export type ReminderPostponePreset = '5m' | '15m' | '30m' | '1h' | 'tomorrow';

export const REMINDER_POSTPONE_PRESETS: ReadonlyArray<{
  id: ReminderPostponePreset;
  label: string;
}> = [
  { id: '5m', label: '+5m' },
  { id: '15m', label: '+15m' },
  { id: '30m', label: '+30m' },
  { id: '1h', label: '+1h' },
  { id: 'tomorrow', label: 'Tomorrow' },
];

export type ReminderTimingAdjustment =
  | { kind: 'toggle-offset'; token: string }
  | { kind: 'clear-offsets' }
  | { kind: 'postpone'; preset: ReminderPostponePreset }
  | { kind: 'set-time'; targetDateIso: string; startTime24: string };

export interface PostponedReminderTarget {
  targetDateIso: string;
  startTime24: string;
  endTime24: string | null;
  previewLabel: string;
}

function formatClock24(hours: number, minutes: number): string {
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

function parseAdvanceOffsetMinutes(rawToken: string): number | null {
  const cleaned = rawToken.trim().toLowerCase();
  const match = cleaned.match(/^-((?:(\d+)d)?(?:(\d+)h)?(?:(\d+)m)?)$/);
  if (!match || !match[1]) return null;
  const days = match[2] ? Number(match[2]) : 0;
  const hours = match[3] ? Number(match[3]) : 0;
  const mins = match[4] ? Number(match[4]) : 0;
  const total = days * 1440 + hours * 60 + mins;
  return Number.isFinite(total) && total > 0 ? total : null;
}

function buildReminderTargetResult(
  nextStart: Date,
  durationMinutes: number,
  originalTargetDateIso: string,
  referenceDate: Date
): PostponedReminderTarget {
  const nextTargetDateIso = getLocalTodayString(nextStart);
  const nextHours = nextStart.getHours();
  const nextMinutes = nextStart.getMinutes();
  const startTime24 = formatClock24(nextHours, nextMinutes);

  let endTime24: string | null = null;
  if (durationMinutes > 0) {
    const startTotal = nextHours * 60 + nextMinutes;
    const endTotal = Math.min(23 * 60 + 59, startTotal + durationMinutes);
    if (endTotal > startTotal) {
      endTime24 = formatClock24(Math.floor(endTotal / 60), endTotal % 60);
    }
  }

  const clockLabel = formatDateTokens(nextStart, 'hh:mm A').replace(/^0/, '');
  const realTodayIso = getLocalTodayString(referenceDate);
  const realTomorrowIso = addDaysToIso(realTodayIso, 1);
  let previewLabel = clockLabel;
  if (nextTargetDateIso !== originalTargetDateIso) {
    if (nextTargetDateIso === realTodayIso) {
      previewLabel = `Today ${clockLabel}`;
    } else if (nextTargetDateIso === realTomorrowIso) {
      previewLabel = `Tomorrow ${clockLabel}`;
    } else {
      previewLabel = `${formatDateTokens(nextStart, 'MMM D')} ${clockLabel}`;
    }
  }

  return {
    targetDateIso: nextTargetDateIso,
    startTime24,
    endTime24,
    previewLabel,
  };
}

function getReminderRangeDurationMinutes(
  hours24: number,
  minutes: number,
  endTime24?: string
): number {
  if (!endTime24 || !TIME_24_RE.test(endTime24)) return 0;
  const startMin = hours24 * 60 + minutes;
  const endMin = time24ToMinutes(endTime24);
  return endMin > startMin ? endMin - startMin : 0;
}

/**
 * Computes the visible postponed schedule (`@time` and destination `YYYY-MM-DD` / range end)
 * for a reminder. Past-due reminders postpone from the current minute so `+5m`/`+15m` always
 * fire in the future; upcoming reminders shift from their scheduled start time.
 */
export function computePostponedReminderTarget(
  params: {
    targetDateIso: string;
    hours24: number;
    minutes: number;
    endTime24?: string;
  },
  preset: ReminderPostponePreset,
  referenceDate: Date = new Date()
): PostponedReminderTarget {
  const baseDate = parseIsoToLocalDate(params.targetDateIso) ?? referenceDate;
  const scheduledStart = new Date(
    baseDate.getFullYear(),
    baseDate.getMonth(),
    baseDate.getDate(),
    params.hours24,
    params.minutes,
    0,
    0
  );
  const durationMinutes = getReminderRangeDurationMinutes(
    params.hours24,
    params.minutes,
    params.endTime24
  );

  let nextStart: Date;
  if (preset === 'tomorrow') {
    const realTodayMidnight = new Date(
      referenceDate.getFullYear(),
      referenceDate.getMonth(),
      referenceDate.getDate()
    ).getTime();
    const scheduledMidnight = new Date(
      baseDate.getFullYear(),
      baseDate.getMonth(),
      baseDate.getDate()
    ).getTime();
    const anchorDay = new Date(Math.max(realTodayMidnight, scheduledMidnight));
    nextStart = new Date(
      anchorDay.getFullYear(),
      anchorDay.getMonth(),
      anchorDay.getDate() + 1,
      params.hours24,
      params.minutes,
      0,
      0
    );
  } else {
    const deltaMap: Record<Exclude<ReminderPostponePreset, 'tomorrow'>, number> = {
      '5m': 5,
      '15m': 15,
      '30m': 30,
      '1h': 60,
    };
    const nowMinuteMs = new Date(
      referenceDate.getFullYear(),
      referenceDate.getMonth(),
      referenceDate.getDate(),
      referenceDate.getHours(),
      referenceDate.getMinutes(),
      0,
      0
    ).getTime();
    const anchorMs = Math.max(scheduledStart.getTime(), nowMinuteMs);
    nextStart = new Date(anchorMs + deltaMap[preset] * 60_000);
  }

  return buildReminderTargetResult(nextStart, durationMinutes, params.targetDateIso, referenceDate);
}

/**
 * Computes a custom rescheduled reminder target from explicit `YYYY-MM-DD` and `HH:mm` inputs,
 * preserving any original time-range duration and clamping same-day end before `23:59`.
 */
export function computeCustomReminderTarget(
  params: {
    targetDateIso: string;
    hours24: number;
    minutes: number;
    endTime24?: string;
  },
  nextDateIso: string,
  nextStartTime24: string,
  referenceDate: Date = new Date()
): PostponedReminderTarget | null {
  const cleanDate = nextDateIso.trim();
  const cleanTime = nextStartTime24.trim();
  if (!ISO_DATE_RE.test(cleanDate) || !TIME_24_RE.test(cleanTime)) return null;
  const parsedDate = parseIsoToLocalDate(cleanDate);
  if (!parsedDate) return null;

  const [nextH, nextM] = cleanTime.split(':').map(Number);
  const nextStart = new Date(
    parsedDate.getFullYear(),
    parsedDate.getMonth(),
    parsedDate.getDate(),
    nextH,
    nextM,
    0,
    0
  );
  const durationMinutes = getReminderRangeDurationMinutes(
    params.hours24,
    params.minutes,
    params.endTime24
  );

  return buildReminderTargetResult(nextStart, durationMinutes, params.targetDateIso, referenceDate);
}

/**
 * Adjusts reminder timing directly in `daily-notes.md`: toggles advance (`-`) offsets,
 * clears advance offsets, or postpones/reschedules the reminder visibly (`@HH:mm` / `@YYYYMMDD`).
 */
export function adjustReminderTimingInContent(
  dailyContent: string,
  lineIndex: number,
  expectedRawLine: string,
  adjustment: ReminderTimingAdjustment,
  settings: Pick<AppSettings, 'dailyNotesDateFormat'>,
  referenceDate: Date = new Date()
): InlineEditResult & {
  action: 'added' | 'removed' | 'cleared' | 'postponed' | 'rescheduled' | 'none';
  token: string;
  summary: string;
} {
  if (!dailyContent) {
    return {
      updatedContent: dailyContent,
      changed: false,
      action: 'none',
      token: '',
      summary: '',
      error: 'daily-notes.md is empty.',
    };
  }
  const lineEnding = dailyContent.includes('\r\n') ? '\r\n' : '\n';
  const lines = dailyContent.split(/\r?\n/);
  if (lineIndex < 0 || lineIndex >= lines.length) {
    return {
      updatedContent: dailyContent,
      changed: false,
      action: 'none',
      token: '',
      summary: '',
      error: 'Reminder line no longer exists.',
    };
  }
  if (lines[lineIndex] !== expectedRawLine) {
    return {
      updatedContent: dailyContent,
      changed: false,
      action: 'none',
      token: '',
      summary: '',
      error: 'Reminder changed in Daily Notes. Please review and try again.',
    };
  }

  const { dayIsoDate: sectionDateIso } = findDailySectionForLine(
    dailyContent,
    lineIndex,
    settings,
    referenceDate
  );
  if (!sectionDateIso) {
    return {
      updatedContent: dailyContent,
      changed: false,
      action: 'none',
      token: '',
      summary: '',
      error: 'Could not locate Daily Notes date section for this reminder.',
    };
  }

  const match = findReminderMatchInLine(
    lines[lineIndex],
    sectionDateIso,
    settings.dailyNotesDateFormat
  );
  if (!match) {
    return {
      updatedContent: dailyContent,
      changed: false,
      action: 'none',
      token: '',
      summary: '',
      error: 'Selected line is not a valid @time reminder.',
    };
  }

  const line = lines[lineIndex];
  const beforeSchedule = line.slice(0, match.tokenFromOffset);
  const coreSchedule = line.slice(match.tokenFromOffset, match.tokenCoreToOffset);
  const afterSchedule = line.slice(match.tokenToOffset);

  if (adjustment.kind === 'postpone' || adjustment.kind === 'set-time') {
    const nextTarget =
      adjustment.kind === 'postpone'
        ? computePostponedReminderTarget(
            {
              targetDateIso: match.targetDateIso,
              hours24: match.hours24,
              minutes: match.minutes,
              endTime24: match.endTime24,
            },
            adjustment.preset,
            referenceDate
          )
        : computeCustomReminderTarget(
            {
              targetDateIso: match.targetDateIso,
              hours24: match.hours24,
              minutes: match.minutes,
              endTime24: match.endTime24,
            },
            adjustment.targetDateIso,
            adjustment.startTime24,
            referenceDate
          );

    if (!nextTarget) {
      return {
        updatedContent: dailyContent,
        changed: false,
        action: 'none',
        token: '',
        summary: '',
        error: 'Invalid reminder date or time.',
      };
    }

    const datePart =
      nextTarget.targetDateIso !== sectionDateIso
        ? `${nextTarget.targetDateIso.replace(/-/g, '')} `
        : '';
    const timePart = nextTarget.endTime24
      ? `${nextTarget.startTime24}-${nextTarget.endTime24}`
      : nextTarget.startTime24;
    const offsetPart =
      match.offsets.length > 0 ? ` ${match.offsets.map((o) => o.rawToken).join(' ')}` : '';
    const nextLine = `${beforeSchedule}@${datePart}${timePart}${offsetPart}${afterSchedule}`;
    if (nextLine === line) {
      return {
        updatedContent: dailyContent,
        changed: false,
        action: 'none',
        token: '',
        summary: '',
      };
    }
    lines[lineIndex] = nextLine;
    const isCustom = adjustment.kind === 'set-time';
    return {
      updatedContent: lines.join(lineEnding),
      changed: true,
      action: isCustom ? 'rescheduled' : 'postponed',
      token: nextTarget.previewLabel,
      summary: `${isCustom ? 'Rescheduled' : 'Postponed'} "${match.title}" to ${nextTarget.previewLabel}`,
    };
  }

  if (adjustment.kind === 'clear-offsets') {
    const remainingOffsets = match.offsets.filter(
      (o) => o.direction === 'after' || o.rawToken.startsWith('+')
    );
    if (remainingOffsets.length === match.offsets.length) {
      return {
        updatedContent: dailyContent,
        changed: false,
        action: 'none',
        token: '',
        summary: '',
      };
    }
    const offsetPart =
      remainingOffsets.length > 0 ? ` ${remainingOffsets.map((o) => o.rawToken).join(' ')}` : '';
    const nextLine = `${beforeSchedule}${coreSchedule}${offsetPart}${afterSchedule}`;
    lines[lineIndex] = nextLine;
    return {
      updatedContent: lines.join(lineEnding),
      changed: nextLine !== line,
      action: 'cleared',
      token: '',
      summary: `Cleared early alerts on "${match.title}"`,
    };
  }

  // adjustment.kind === 'toggle-offset'
  const normalizedToken = adjustment.token.trim().toLowerCase();
  const offsetMinutes = parseAdvanceOffsetMinutes(normalizedToken);
  if (offsetMinutes === null) {
    return {
      updatedContent: dailyContent,
      changed: false,
      action: 'none',
      token: adjustment.token,
      summary: '',
      error: 'Invalid advance alert offset.',
    };
  }

  const isTargetAdvance = (o: DailyReminderOffset) =>
    o.direction !== 'after' &&
    !o.rawToken.startsWith('+') &&
    (o.rawToken.toLowerCase() === normalizedToken || o.offsetMinutes === offsetMinutes);

  const hasExisting = match.offsets.some(isTargetAdvance);
  let nextOffsets: DailyReminderOffset[];
  let action: 'added' | 'removed';

  if (hasExisting) {
    nextOffsets = match.offsets.filter((o) => !isTargetAdvance(o));
    action = 'removed';
  } else {
    const added: DailyReminderOffset = {
      rawToken: normalizedToken,
      offsetMinutes,
      direction: 'before',
    };
    const beforeOffsets = match.offsets.filter(
      (o) => o.direction !== 'after' && !o.rawToken.startsWith('+')
    );
    const afterOffsets = match.offsets.filter(
      (o) => o.direction === 'after' || o.rawToken.startsWith('+')
    );
    nextOffsets = [...beforeOffsets, added, ...afterOffsets];
    action = 'added';
  }

  const offsetPart =
    nextOffsets.length > 0 ? ` ${nextOffsets.map((o) => o.rawToken).join(' ')}` : '';
  const nextLine = `${beforeSchedule}${coreSchedule}${offsetPart}${afterSchedule}`;
  if (nextLine === line) {
    return {
      updatedContent: dailyContent,
      changed: false,
      action: 'none',
      token: normalizedToken,
      summary: '',
    };
  }

  lines[lineIndex] = nextLine;
  return {
    updatedContent: lines.join(lineEnding),
    changed: true,
    action,
    token: normalizedToken,
    summary:
      action === 'removed'
        ? `Removed ${normalizedToken} from "${match.title}"`
        : `Added ${normalizedToken} to "${match.title}"`,
  };
}

/**
 * Updates a Daily Notes checklist item's text, checkbox state, and admonition symbol.
 * When `targetIsoDate` differs from its current day section, relocates the line cleanly
 * under the target date heading (creating the heading chronologically if missing and
 * matching its `###` subheading when present).
 */
export function updateDailyChecklistLineInContent(
  dailyContent: string,
  lineIndex: number,
  expectedRawLine: string,
  draft: DailyChecklistInlineEditDraft,
  settings: AppSettings,
  referenceDate: Date = new Date()
): InlineEditResult & { movedToDateIso: string | null } {
  if (!dailyContent) {
    return {
      updatedContent: dailyContent,
      changed: false,
      movedToDateIso: null,
      error: 'daily-notes.md is empty.',
    };
  }
  const lineEnding = dailyContent.includes('\r\n') ? '\r\n' : '\n';
  const lines = dailyContent.split(/\r?\n/);
  if (lineIndex < 0 || lineIndex >= lines.length) {
    return {
      updatedContent: dailyContent,
      changed: false,
      movedToDateIso: null,
      error: 'Checklist item no longer exists.',
    };
  }
  if (lines[lineIndex] !== expectedRawLine) {
    return {
      updatedContent: dailyContent,
      changed: false,
      movedToDateIso: null,
      error: 'Item changed in Daily Notes. Please review and try again.',
    };
  }

  const parsed = matchMarkdownCheckboxLine(lines[lineIndex]);
  if (!parsed) {
    return {
      updatedContent: dailyContent,
      changed: false,
      movedToDateIso: null,
      error: 'Selected line is not a checklist item.',
    };
  }

  const cleanBody = draft.body.replace(/\r?\n/g, ' ').trim();
  if (!cleanBody) {
    return {
      updatedContent: dailyContent,
      changed: false,
      movedToDateIso: null,
      error: 'Checklist text cannot be empty.',
    };
  }

  if (!ISO_DATE_RE.test(draft.targetIsoDate) || !parseIsoToLocalDate(draft.targetIsoDate)) {
    return {
      updatedContent: dailyContent,
      changed: false,
      movedToDateIso: null,
      error: 'Invalid target date.',
    };
  }

  const sep = parsed.separator || ' ';
  const admonitionPart = draft.admonitionSymbol ? `${draft.admonitionSymbol} ` : '';
  const updatedLine = `${parsed.indent}${parsed.listPrefix}[${draft.marker}]${sep}${admonitionPart}${cleanBody}`;

  const { dayIsoDate: sourceDateIso, subheading: sourceSubheading } = findDailySectionForLine(
    dailyContent,
    lineIndex,
    settings,
    referenceDate
  );

  // Same day (or no date heading context): update cleanly in place
  if (!sourceDateIso || sourceDateIso === draft.targetIsoDate) {
    if (updatedLine === lines[lineIndex]) {
      return { updatedContent: dailyContent, changed: false, movedToDateIso: null };
    }
    lines[lineIndex] = updatedLine;
    return {
      updatedContent: lines.join(lineEnding),
      changed: true,
      movedToDateIso: null,
    };
  }

  // Moving to another day: remove cleanly from source, ensure target heading exists, splice cleanly
  const withoutSourceLines = removeMarkdownLinesCleanly(lines, new Set([lineIndex]));
  const withoutSourceLf = withoutSourceLines.join('\n');

  const ensured = ensureDailyHeadingForDate(withoutSourceLf, draft.targetIsoDate, settings);
  const targetLines = ensured.updatedContent.split('\n');
  // Strip single trailing empty element only during indexing if document ends with newline
  const hadTrailingNewline = ensured.updatedContent.endsWith('\n');
  const workingLines = hadTrailingNewline ? targetLines.slice(0, -1) : targetLines;

  const targetHeadings = extractDailyDateHeadings(workingLines.join('\n'), settings, referenceDate);
  const targetHeadingIdx = targetHeadings.findIndex((h) => h.isoDate === draft.targetIsoDate);
  if (targetHeadingIdx === -1) {
    return {
      updatedContent: dailyContent,
      changed: false,
      movedToDateIso: null,
      error: `Could not locate Daily Notes section for ${draft.targetIsoDate}.`,
    };
  }

  const targetHeading = targetHeadings[targetHeadingIdx];
  const sectionEndLine =
    targetHeadingIdx + 1 < targetHeadings.length
      ? targetHeadings[targetHeadingIdx + 1].lineIndex
      : workingLines.length;

  let insertAt = sectionEndLine;
  let insertLines: string[] = [updatedLine];

  if (sourceSubheading) {
    const targetSubLower = sourceSubheading.toLowerCase();
    let matchedSubLine = -1;
    let matchedSubEnd = sectionEndLine;

    for (let i = targetHeading.lineIndex + 1; i < sectionEndLine; i++) {
      const m = workingLines[i].trim().match(/^#{3,6}\s+(.+)$/);
      if (!m) continue;
      if (matchedSubLine !== -1) {
        matchedSubEnd = i;
        break;
      }
      if (m[1].trim().toLowerCase() === targetSubLower) {
        matchedSubLine = i;
      }
    }

    if (matchedSubLine !== -1) {
      insertAt = matchedSubEnd;
      insertLines = [updatedLine];
    } else {
      insertAt = sectionEndLine;
      insertLines = [`### ${sourceSubheading}`, '', updatedLine];
    }
  } else {
    // Insert after the day heading or existing top-level items before any subheading
    let firstSubIdx = sectionEndLine;
    for (let i = targetHeading.lineIndex + 1; i < sectionEndLine; i++) {
      if (/^#{3,6}\s+/.test(workingLines[i].trim())) {
        firstSubIdx = i;
        break;
      }
    }
    insertAt = firstSubIdx;
    insertLines = [updatedLine];
  }

  const spliced = spliceMarkdownLinesCleanly(workingLines, insertAt, insertLines);
  const finalContent = (
    hadTrailingNewline ? `${spliced.join('\n')}\n` : spliced.join('\n')
  ).replace(/\n/g, lineEnding);

  return {
    updatedContent: finalContent,
    changed: finalContent !== dailyContent,
    movedToDateIso: draft.targetIsoDate,
  };
}
