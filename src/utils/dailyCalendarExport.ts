import { AppSettings } from '../types';
import type { NativeInsertCalendarEventInput } from '../services/yaptoNativeBridge';
import { extractDailyDateHeadings } from './dailyNotes';
import { getLocalTodayString, toValidatedIsoDate } from './dateFormatter';
import {
  formatReminderTime24,
  parseLeadingClockTime,
  parseLeadingDateCandidate,
  parseLeadingOffsetToken,
} from './dailyReminders';
import {
  matchBulletAdmonitionLine,
  matchCheckboxBodyAdmonition,
  matchMarkdownCheckboxLine,
} from './markdownCheckboxes';

export interface DraftCalendarEvent {
  title: string;
  dateIso: string;
  isAllDay: boolean;
  startTime24: string;
  endTime24: string;
  location: string;
  description: string;
  hasDetectedTime: boolean;
  hasDetectedDate: boolean;
}

function addMinutesToTime24(time24: string, deltaMinutes: number): string {
  const m = /^(\d{2}):(\d{2})$/.exec(time24);
  if (!m) return '10:00';
  const totalMinutes = Number(m[1]) * 60 + Number(m[2]) + deltaMinutes;
  const clamped = Math.max(0, Math.min(23 * 60 + 59, totalMinutes));
  const hh = Math.floor(clamped / 60);
  const mm = clamped % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function stripMarkdownLinePrefix(line: string): string {
  if (!line) return '';

  // Heading prefix (e.g. "## Heading")
  const headingMatch = line.match(/^\s*#{1,6}\s+(.*)$/);
  if (headingMatch) {
    return headingMatch[1].trim();
  }

  // Blockquote prefix (e.g. "> Quote")
  const quoteMatch = line.match(/^\s*(?:>\s*)+?(.*)$/);
  if (quoteMatch && /^\s*>/.test(line)) {
    return stripMarkdownLinePrefix(quoteMatch[1]);
  }

  // Checkbox task line (including [x], [-], [ ], [/], etc.)
  const checkboxMatch = matchMarkdownCheckboxLine(line);
  if (checkboxMatch) {
    let body = checkboxMatch.body;
    const adm = matchCheckboxBodyAdmonition(body);
    if (adm) {
      body = body.slice(1).replace(/^[ \t]+/, '');
    }
    return body.trim();
  }

  // Bullet admonition line (e.g. "- ! Urgent task")
  const bulletAdm = matchBulletAdmonitionLine(line);
  if (bulletAdm) {
    return bulletAdm.body.trim();
  }

  // Plain bullet or numbered list item
  const listMatch = line.match(/^\s*(?:[-*+]|\d+[.)])\s+(.*)$/);
  if (listMatch) {
    return listMatch[1].trim();
  }

  return line.trim();
}

function parseTrailingEndClock(
  afterStart: string,
  allowCompact24: boolean
): { endTime24: string; consumedLength: number } | null {
  const dashMatch = afterStart.match(/^\s*[-–—]\s*(.*)$/);
  if (!dashMatch) return null;

  const rest = dashMatch[1];
  const parsedEnd = parseLeadingClockTime(rest);
  if (!parsedEnd) return null;

  const matchedRaw = rest.slice(0, parsedEnd.rawLength);
  if (!allowCompact24 && /^\d{4}$/.test(matchedRaw)) {
    return null;
  }

  const afterEnd = rest.slice(parsedEnd.rawLength);
  if (afterEnd.length > 0 && !/^[\s,:;.\-–—)\]]/.test(afterEnd)) {
    return null;
  }

  const dashPrefixLen = dashMatch[0].length - dashMatch[1].length;
  return {
    endTime24: formatReminderTime24(parsedEnd.hours24, parsedEnd.minutes),
    consumedLength: dashPrefixLen + parsedEnd.rawLength,
  };
}

function parseScheduleFromBody(
  body: string,
  fallbackDateIso: string,
  preferredDatePattern?: string
): {
  cleanedTitle: string;
  dateIso: string;
  hasDetectedDate: boolean;
  hasDetectedTime: boolean;
  isAllDay: boolean;
  startTime24: string;
  endTime24: string;
} {
  const trimmed = body.trim();
  const fallbackYear = Number(fallbackDateIso.slice(0, 4)) || new Date().getFullYear();

  // Handle "[All day] Title"
  const allDayMatch = trimmed.match(/^\[all\s+day\]\s*(.*)$/i);
  if (allDayMatch) {
    return {
      cleanedTitle: allDayMatch[1].trim(),
      dateIso: fallbackDateIso,
      hasDetectedDate: false,
      hasDetectedTime: false,
      isAllDay: true,
      startTime24: '09:00',
      endTime24: '10:00',
    };
  }

  let explicitDateIso: string | null = null;
  let startClock: { hours24: number; minutes: number; rawLength: number } | null = null;
  let scheduleRawLength = 0;
  let usedAtPrefix = false;

  if (trimmed.startsWith('@')) {
    usedAtPrefix = true;
    const afterAt = trimmed.slice(1);
    const dateCandidate = parseLeadingDateCandidate(afterAt, fallbackYear, preferredDatePattern);
    if (dateCandidate) {
      const afterDate = afterAt.slice(dateCandidate.rawLength);
      const sepMatch = afterDate.match(/^(?:[ \t]*,[ \t]*@?[ \t]*|[ \t]+@?[ \t]*|[Tt]@?|@)/);
      if (sepMatch) {
        const timeSlice = afterDate.slice(sepMatch[0].length);
        const parsedTime = parseLeadingClockTime(timeSlice);
        if (parsedTime) {
          explicitDateIso = dateCandidate.isoDate;
          startClock = parsedTime;
          scheduleRawLength =
            1 + dateCandidate.rawLength + sepMatch[0].length + parsedTime.rawLength;
        }
      } else if (afterDate.length === 0 || /^[\s,:;.\-–—)\]]/.test(afterDate)) {
        // Pure @YYYY-MM-DD without time
        explicitDateIso = dateCandidate.isoDate;
        scheduleRawLength = 1 + dateCandidate.rawLength;
      }
    } else {
      const parsedTime = parseLeadingClockTime(afterAt);
      if (parsedTime) {
        startClock = parsedTime;
        scheduleRawLength = 1 + parsedTime.rawLength;
      }
    }
  } else {
    // Check leading "<date> @<time>" or "<date> <time>"
    const dateCandidate = parseLeadingDateCandidate(trimmed, fallbackYear, preferredDatePattern);
    if (dateCandidate) {
      const afterDate = trimmed.slice(dateCandidate.rawLength);
      const sepMatch = afterDate.match(/^(?:[ \t]*,[ \t]*|[ \t]+|[Tt])@/);
      if (sepMatch) {
        const timeSlice = afterDate.slice(sepMatch[0].length);
        const parsedTime = parseLeadingClockTime(timeSlice);
        if (parsedTime) {
          explicitDateIso = dateCandidate.isoDate;
          startClock = parsedTime;
          scheduleRawLength = dateCandidate.rawLength + sepMatch[0].length + parsedTime.rawLength;
          usedAtPrefix = true;
        }
      }
    }

    // Also accept un-prefixed leading clock time with ":" or AM/PM (e.g. "09:30–10:30 Standup" or "1:00PM Call")
    if (!startClock) {
      const parsedTime = parseLeadingClockTime(trimmed);
      if (parsedTime) {
        const matchedRaw = trimmed.slice(0, parsedTime.rawLength);
        const isUnambiguousTime = matchedRaw.includes(':') || /(?:am|pm)$/i.test(matchedRaw);
        const afterTime = trimmed.slice(parsedTime.rawLength);
        const hasEndRange = parseTrailingEndClock(afterTime, true) !== null;
        if (isUnambiguousTime || hasEndRange) {
          startClock = parsedTime;
          scheduleRawLength = parsedTime.rawLength;
        }
      }
    }
  }

  if (startClock && scheduleRawLength > 0) {
    let trailing = trimmed.slice(scheduleRawLength);
    if (trailing.length === 0 || /^[\s,:;.\-–—)\]]/.test(trailing)) {
      const startTime24 = formatReminderTime24(startClock.hours24, startClock.minutes);
      let endTime24 = addMinutesToTime24(startTime24, 60);

      const endRange = parseTrailingEndClock(trailing, usedAtPrefix || trailing.includes(':'));
      if (endRange) {
        if (endRange.endTime24 > startTime24) {
          endTime24 = endRange.endTime24;
        }
        trailing = trailing.slice(endRange.consumedLength);
      }

      if (usedAtPrefix) {
        while (trailing.length > 0) {
          const offsetMatch = parseLeadingOffsetToken(trailing);
          if (!offsetMatch) break;
          trailing = trailing.slice(offsetMatch.consumedLength);
        }
      }

      const cleanedTitle = trailing.replace(/^[\s,:;\-–—]+/, '').trim();
      return {
        cleanedTitle,
        dateIso: explicitDateIso ?? fallbackDateIso,
        hasDetectedDate: Boolean(explicitDateIso),
        hasDetectedTime: true,
        isAllDay: false,
        startTime24,
        endTime24,
      };
    }
  }

  if (explicitDateIso && scheduleRawLength > 0) {
    const trailing = trimmed.slice(scheduleRawLength);
    const cleanedTitle = trailing.replace(/^[\s,:;\-–—]+/, '').trim();
    return {
      cleanedTitle,
      dateIso: explicitDateIso,
      hasDetectedDate: true,
      hasDetectedTime: false,
      isAllDay: false,
      startTime24: '09:00',
      endTime24: '10:00',
    };
  }

  return {
    cleanedTitle: trimmed,
    dateIso: fallbackDateIso,
    hasDetectedDate: false,
    hasDetectedTime: false,
    isAllDay: false,
    startTime24: '09:00',
    endTime24: '10:00',
  };
}

export function findNearestDailySectionDateIso(
  docContent: string,
  lineIndex: number,
  settings?: Pick<AppSettings, 'dailyNotesDateFormat'>,
  referenceDate: Date = new Date()
): { dateIso: string; foundHeading: boolean } {
  const fallbackIso = getLocalTodayString(referenceDate);
  if (!docContent || !docContent.trim()) {
    return { dateIso: fallbackIso, foundHeading: false };
  }

  const effectiveSettings = settings ?? { dailyNotesDateFormat: 'YYYY-MM-DD ddd' };
  const headings = extractDailyDateHeadings(docContent, effectiveSettings, referenceDate);
  if (headings.length === 0) {
    return { dateIso: fallbackIso, foundHeading: false };
  }

  let matchedIso: string | null = null;
  for (const h of headings) {
    if (h.lineIndex <= lineIndex && h.isoDate) {
      matchedIso = h.isoDate;
    } else if (h.lineIndex > lineIndex) {
      break;
    }
  }

  if (matchedIso) {
    return { dateIso: matchedIso, foundHeading: true };
  }
  return { dateIso: fallbackIso, foundHeading: false };
}

/**
 * Converts an editor selection or current line into a pre-filled DraftCalendarEvent.
 * Multi-line selections use the first non-empty line as title and remaining lines as description.
 */
export function parseDailyNoteSelectionToDraftEvent(
  docContent: string,
  selectedText: string,
  startLineIndex: number,
  settings?: Pick<AppSettings, 'dailyNotesDateFormat'>,
  referenceDate: Date = new Date()
): DraftCalendarEvent {
  const nearestSection = findNearestDailySectionDateIso(
    docContent,
    startLineIndex,
    settings,
    referenceDate
  );

  const rawLines = (selectedText || '').split(/\r?\n/);
  const firstNonEmptyIdx = rawLines.findIndex((line) => line.trim().length > 0);

  if (firstNonEmptyIdx === -1) {
    return {
      title: '',
      dateIso: nearestSection.dateIso,
      isAllDay: false,
      startTime24: '09:00',
      endTime24: '10:00',
      location: '',
      description: '',
      hasDetectedTime: false,
      hasDetectedDate: nearestSection.foundHeading,
    };
  }

  const firstLineRaw = rawLines[firstNonEmptyIdx];
  const remainingLines = rawLines.slice(firstNonEmptyIdx + 1);
  const description = remainingLines.join('\n').trim();

  const strippedFirstLine = stripMarkdownLinePrefix(firstLineRaw);
  const parsed = parseScheduleFromBody(
    strippedFirstLine,
    nearestSection.dateIso,
    settings?.dailyNotesDateFormat
  );

  return {
    title: parsed.cleanedTitle || strippedFirstLine,
    dateIso: parsed.dateIso,
    isAllDay: parsed.isAllDay,
    startTime24: parsed.startTime24,
    endTime24: parsed.endTime24,
    location: '',
    description,
    hasDetectedTime: parsed.hasDetectedTime,
    hasDetectedDate: parsed.hasDetectedDate || nearestSection.foundHeading,
  };
}

function validateTodoIsoToken(iso: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return null;
  return toValidatedIsoDate(Number(m[1]), Number(m[2]), Number(m[3]));
}

function stripTodoSyntaxForCalendarTitle(rawLine: string): {
  cleanedBody: string;
  dueIso: string | null;
  thresholdIso: string | null;
} {
  let working = rawLine.trim();

  // Strip optional completed prefix (`x YYYY-MM-DD `)
  working = working.replace(/^x\s+\d{4}-\d{2}-\d{2}\s+/i, '');
  // Strip optional `(A)`-`(Z)` priority token
  working = working.replace(/^\([A-Za-z]\)\s+/, '');
  // Strip optional leading creation date `YYYY-MM-DD `
  working = working.replace(/^\d{4}-\d{2}-\d{2}\s+/, '');

  let dueIso: string | null = null;
  let thresholdIso: string | null = null;

  const tokens = working.split(/\s+/).filter(Boolean);
  const keptTokens: string[] = [];

  for (const token of tokens) {
    const dueMatch = /^due:(\d{4}-\d{2}-\d{2})$/i.exec(token);
    if (dueMatch) {
      const valid = validateTodoIsoToken(dueMatch[1]);
      if (valid && !dueIso) dueIso = valid;
      continue;
    }
    const thresholdMatch = /^t:(\d{4}-\d{2}-\d{2})$/i.exec(token);
    if (thresholdMatch) {
      const valid = validateTodoIsoToken(thresholdMatch[1]);
      if (valid && !thresholdIso) thresholdIso = valid;
      continue;
    }
    if (
      /^(?:rec:\S+|pri:[A-Za-z]|status:\S+|completed:\d{4}-\d{2}-\d{2}|h:1)$/i.test(token) ||
      /^\+\S+$/.test(token)
    ) {
      continue;
    }
    // Strip @context tags while preserving @time tokens such as @09:30, @1300, @1:00PM
    if (
      token.startsWith('@') &&
      token.length > 1 &&
      !/^@(?:\d{1,2}:\d{2}(?:am|pm)?|\d{4}|\d{1,2}(?:am|pm))$/i.test(token)
    ) {
      continue;
    }
    keptTokens.push(token);
  }

  return {
    cleanedBody: keptTokens.join(' ').trim(),
    dueIso,
    thresholdIso,
  };
}

/**
 * Converts one or more todo.txt task lines into a pre-filled DraftCalendarEvent.
 * Strips priority, creation date, and todo.txt metadata tokens into a clean title
 * and schedules on `due:` first, then `t:`, falling back to Today.
 */
export function parseTodoLinesToDraftEvent(
  rawLines: string[],
  settings?: Pick<AppSettings, 'dailyNotesDateFormat'>,
  referenceDate: Date = new Date()
): DraftCalendarEvent {
  const nonEmptyLines = rawLines.map((l) => l.trim()).filter((l) => l.length > 0);
  const fallbackIso = getLocalTodayString(referenceDate);

  if (nonEmptyLines.length === 0) {
    return {
      title: '',
      dateIso: fallbackIso,
      isAllDay: false,
      startTime24: '09:00',
      endTime24: '10:00',
      location: '',
      description: '',
      hasDetectedTime: false,
      hasDetectedDate: false,
    };
  }

  const firstLineRaw = nonEmptyLines[0];
  const description = nonEmptyLines.slice(1).join('\n').trim();
  const { cleanedBody, dueIso, thresholdIso } = stripTodoSyntaxForCalendarTitle(firstLineRaw);
  const targetDateIso = dueIso || thresholdIso || fallbackIso;
  const parsed = parseScheduleFromBody(
    cleanedBody || firstLineRaw,
    targetDateIso,
    settings?.dailyNotesDateFormat
  );

  return {
    title: parsed.cleanedTitle || cleanedBody || firstLineRaw,
    dateIso: parsed.dateIso,
    isAllDay: parsed.isAllDay,
    startTime24: parsed.startTime24,
    endTime24: parsed.endTime24,
    location: '',
    description,
    hasDetectedTime: parsed.hasDetectedTime,
    hasDetectedDate: parsed.hasDetectedDate || Boolean(dueIso || thresholdIso),
  };
}

/**
 * Converts a user-confirmed DraftCalendarEvent into epoch timestamps for Android CalendarContract.
 */
export function buildNativeInsertCalendarPayload(
  draft: DraftCalendarEvent
): NativeInsertCalendarEventInput {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(draft.dateIso.trim());
  const now = new Date();
  const year = dateMatch ? Number(dateMatch[1]) : now.getFullYear();
  const month = dateMatch ? Number(dateMatch[2]) : now.getMonth() + 1;
  const day = dateMatch ? Number(dateMatch[3]) : now.getDate();

  if (draft.isAllDay) {
    const startMs = Date.UTC(year, month - 1, day, 0, 0, 0, 0);
    const endMs = Date.UTC(year, month - 1, day + 1, 0, 0, 0, 0);
    return {
      title: draft.title.trim() || 'Untitled event',
      description: draft.description.trim(),
      location: draft.location.trim(),
      startMs,
      endMs,
      isAllDay: true,
    };
  }

  const startMatch = /^(\d{1,2}):(\d{2})$/.exec(draft.startTime24.trim());
  const endMatch = /^(\d{1,2}):(\d{2})$/.exec(draft.endTime24.trim());
  const startH = startMatch ? Number(startMatch[1]) : 9;
  const startM = startMatch ? Number(startMatch[2]) : 0;
  const endH = endMatch ? Number(endMatch[1]) : Math.min(23, startH + 1);
  const endM = endMatch ? Number(endMatch[2]) : startM;

  const startMs = new Date(year, month - 1, day, startH, startM, 0, 0).getTime();
  let endMs = new Date(year, month - 1, day, endH, endM, 0, 0).getTime();
  if (endMs <= startMs) {
    endMs = startMs + 60 * 60 * 1000;
  }

  return {
    title: draft.title.trim() || 'Untitled event',
    description: draft.description.trim(),
    location: draft.location.trim(),
    startMs,
    endMs,
    isAllDay: false,
  };
}
