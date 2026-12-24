import { AppSettings } from '../types';
import { MONTH_NAME_TO_NUMBER, formatDateTokens, toValidatedIsoDate } from './dateFormatter';
import { extractDailyDateHeadings } from './dailyNotes';
import {
  CheckboxAdmonitionSymbol,
  MarkdownCheckboxMarker,
  matchMarkdownCheckboxLine,
} from './markdownCheckboxes';

export type ReminderPrefixKind = 'checkbox' | 'bullet' | 'plain';

export type DailyReminderOffsetDirection = 'before' | 'after';

export interface DailyReminderOffset {
  rawToken: string; // e.g. "-15m", "+15m", "-1h", "-1h30m", "-0m"
  offsetMinutes: number; // >= 0 magnitude
  direction?: DailyReminderOffsetDirection; // defaults to 'before' for legacy callers
}

export interface ParsedReminderScheduleMatch {
  targetDateIso: string;
  hasExplicitDate: boolean;
  explicitDateIso: string | null;
  hours24: number;
  minutes: number;
  time24: string;
  displayTime: string;
  endTime24?: string;
  endDisplayTime?: string;
  displayTimeRange: string;
  offsets: DailyReminderOffset[];
  offsetLabels: string[];
  rawScheduleText: string;
  tokenFromOffset: number;
  tokenCoreToOffset: number;
  tokenToOffset: number;
  title: string;
}

export interface ParsedDailyReminder {
  id: string;
  dedupeKey: string;
  lineIndex: number;
  sectionDateIso: string;
  targetDateIso: string;
  hasExplicitDate: boolean;
  hours24: number;
  minutes: number;
  time24: string;
  displayTime: string;
  endTime24?: string;
  endDisplayTime?: string;
  displayTimeRange: string;
  offsets: DailyReminderOffset[];
  offsetLabels: string[];
  fireAtMs: number;
  rawScheduleText: string;
  tokenFromOffset: number;
  tokenToOffset: number;
  title: string;
  rawLine: string;
  prefixKind: ReminderPrefixKind;
  checkboxMarker?: MarkdownCheckboxMarker;
  admonitionSymbol?: CheckboxAdmonitionSymbol;
}

export interface ExpandedDailyReminderTrigger extends ParsedDailyReminder {
  baseDedupeKey: string;
  triggerDateIso: string;
  triggerOffsetMinutes: number;
  triggerOffsetLabel: string | null;
  isAdvanceOffsetTrigger: boolean;
}

interface ParsedDateCandidate {
  isoDate: string;
  rawLength: number;
}

interface ParsedClockTime {
  hours24: number;
  minutes: number;
  rawLength: number;
}

const MAX_OFFSET_MINUTES = 365 * 24 * 60;

function stripReminderOffsetKeySuffix(dedupeKey?: string | null): string {
  if (!dedupeKey) return '';
  const idx = dedupeKey.indexOf('|off-');
  return idx >= 0 ? dedupeKey.slice(0, idx) : dedupeKey;
}

export function isSiblingReminderDedupeKey(a?: string | null, b?: string | null): boolean {
  const baseA = stripReminderOffsetKeySuffix(a);
  const baseB = stripReminderOffsetKeySuffix(b);
  return Boolean(baseA && baseB && baseA === baseB);
}

function prefersDayFirst(preferredPattern?: string): boolean {
  if (!preferredPattern) return false;
  const beforeYear = preferredPattern.split('YYYY')[0] || preferredPattern;
  return /\bDD?\b.*\bMM?\b/i.test(beforeYear);
}

export function parseLeadingDateCandidate(
  input: string,
  fallbackYear: number,
  preferredDatePattern?: string
): ParsedDateCandidate | null {
  if (!input) return null;

  // 1. Compact 8-digit YYYYMMDD (e.g. 20261129)
  const compactMatch = input.match(/^(\d{4})(\d{2})(\d{2})(?=$|[\s,@Tt])/);
  if (compactMatch) {
    const iso = toValidatedIsoDate(
      Number(compactMatch[1]),
      Number(compactMatch[2]),
      Number(compactMatch[3])
    );
    return iso ? { isoDate: iso, rawLength: compactMatch[0].length } : null;
  }

  // 2. ISO / YMD delimited (e.g. 2026-11-29, 2026/11/29, 2026.11.29)
  const ymdMatch = input.match(/^(\d{4})([-/.])(\d{1,2})\2(\d{1,2})(?=$|[\s,@Tt])/);
  if (ymdMatch) {
    const iso = toValidatedIsoDate(Number(ymdMatch[1]), Number(ymdMatch[3]), Number(ymdMatch[4]));
    return iso ? { isoDate: iso, rawLength: ymdMatch[0].length } : null;
  }

  // 3. Regional numeric (MM/DD/YYYY, DD/MM/YYYY, MM-DD-YYYY, DD.MM.YY, etc.)
  const regionalMatch = input.match(/^(\d{1,2})([-/.])(\d{1,2})\2(\d{4}|\d{2})(?=$|[\s,@Tt])/);
  if (regionalMatch) {
    const first = Number(regionalMatch[1]);
    const second = Number(regionalMatch[3]);
    const rawYear = regionalMatch[4];
    const year = rawYear.length === 2 ? 2000 + Number(rawYear) : Number(rawYear);
    const dayFirst = prefersDayFirst(preferredDatePattern);

    let month: number;
    let day: number;
    if (first > 12 && second <= 12) {
      day = first;
      month = second;
    } else if (second > 12 && first <= 12) {
      month = first;
      day = second;
    } else if (dayFirst) {
      day = first;
      month = second;
    } else {
      month = first;
      day = second;
    }

    const iso = toValidatedIsoDate(year, month, day);
    return iso ? { isoDate: iso, rawLength: regionalMatch[0].length } : null;
  }

  // 4. Month-first English month name (e.g. "Nov 29, 2026", "November 29 2026", "Dec 5")
  const monthFirstMatch = input.match(
    /^(January|February|March|April|May|June|July|August|September|Sept|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:(?:,\s*|\s+)(\d{4}))?(?=$|[\s,@Tt])/i
  );
  if (monthFirstMatch) {
    const month = MONTH_NAME_TO_NUMBER[monthFirstMatch[1].toLowerCase()];
    const day = Number(monthFirstMatch[2]);
    const year = monthFirstMatch[3] ? Number(monthFirstMatch[3]) : fallbackYear;
    const iso = month ? toValidatedIsoDate(year, month, day) : null;
    return iso ? { isoDate: iso, rawLength: monthFirstMatch[0].length } : null;
  }

  // 5. Day-first English month name (e.g. "29 Nov 2026", "5 December, 2026", "29 Nov")
  const dayFirstMatch = input.match(
    /^(\d{1,2})(?:st|nd|rd|th)?\s+(January|February|March|April|May|June|July|August|September|Sept|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\.?(?:(?:,\s*|\s+)(\d{4}))?(?=$|[\s,@Tt])/i
  );
  if (dayFirstMatch) {
    const day = Number(dayFirstMatch[1]);
    const month = MONTH_NAME_TO_NUMBER[dayFirstMatch[2].toLowerCase()];
    const year = dayFirstMatch[3] ? Number(dayFirstMatch[3]) : fallbackYear;
    const iso = month ? toValidatedIsoDate(year, month, day) : null;
    return iso ? { isoDate: iso, rawLength: dayFirstMatch[0].length } : null;
  }

  return null;
}

export function parseLeadingClockTime(input: string): ParsedClockTime | null {
  if (!input) return null;

  // 1. 12-hour AM/PM (e.g. "1:00PM", "1:00 PM", "9:30am", "1PM")
  const ampmMatch = input.match(/^(?:(\d{1,2}):([0-5]\d)|(\d{1,2}))\s*(AM|PM)(?=$|[^A-Za-z0-9])/i);
  if (ampmMatch) {
    const rawHour = Number(ampmMatch[1] ?? ampmMatch[3]);
    const minutes = ampmMatch[2] ? Number(ampmMatch[2]) : 0;
    const meridiem = ampmMatch[4].toUpperCase();
    if (rawHour < 1 || rawHour > 12 || minutes < 0 || minutes > 59) {
      return null;
    }
    let hours24 = rawHour;
    if (meridiem === 'AM') {
      hours24 = rawHour === 12 ? 0 : rawHour;
    } else {
      hours24 = rawHour === 12 ? 12 : rawHour + 12;
    }
    return { hours24, minutes, rawLength: ampmMatch[0].length };
  }

  // 2. Colon 24-hour (e.g. "13:00", "9:05", "0:30")
  const colon24Match = input.match(/^(\d{1,2}):([0-5]\d)(?=$|[^A-Za-z0-9:])/);
  if (colon24Match) {
    const hours24 = Number(colon24Match[1]);
    const minutes = Number(colon24Match[2]);
    if (hours24 < 0 || hours24 > 23 || minutes < 0 || minutes > 59) {
      return null;
    }
    return { hours24, minutes, rawLength: colon24Match[0].length };
  }

  // 3. Compact 4-digit 24-hour (e.g. "1300", "0830", "0005")
  const compact24Match = input.match(/^(\d{2})(\d{2})(?=$|[^A-Za-z0-9])/);
  if (compact24Match) {
    const hours24 = Number(compact24Match[1]);
    const minutes = Number(compact24Match[2]);
    if (hours24 < 0 || hours24 > 23 || minutes < 0 || minutes > 59) {
      return null;
    }
    return { hours24, minutes, rawLength: compact24Match[0].length };
  }

  return null;
}

export function formatReminderOffsetDuration(minutes: number): string {
  const clamped = Math.max(0, Math.round(minutes));
  if (clamped === 0) return '0m';
  const days = Math.floor(clamped / 1440);
  const hours = Math.floor((clamped % 1440) / 60);
  const mins = clamped % 60;
  let out = '';
  if (days > 0) out += `${days}d`;
  if (hours > 0) out += `${hours}h`;
  if (mins > 0) out += `${mins}m`;
  return out || '0m';
}

export function formatReminderOffsetToken(
  minutes: number,
  direction: DailyReminderOffsetDirection
): string {
  const prefix = direction === 'after' ? '+' : '-';
  return `${prefix}${formatReminderOffsetDuration(minutes)}`;
}

export function parseLeadingOffsetToken(input: string): {
  rawToken: string;
  offsetMinutes: number;
  direction: DailyReminderOffsetDirection;
  consumedLength: number;
} | null {
  if (!input) return null;
  const match = input.match(
    /^([ \t]+)([-+](?:(\d+)d)?(?:(\d+)h)?(?:(\d+)m)?)(?=$|[\s,:;.\-–—)\]])/i
  );
  if (!match) return null;

  const days = match[3] ? Number(match[3]) : 0;
  const hours = match[4] ? Number(match[4]) : 0;
  const mins = match[5] ? Number(match[5]) : 0;
  if (!match[3] && !match[4] && !match[5]) return null;

  const offsetMinutes = days * 24 * 60 + hours * 60 + mins;
  if (!Number.isFinite(offsetMinutes) || offsetMinutes < 0 || offsetMinutes > MAX_OFFSET_MINUTES) {
    return null;
  }

  const rawToken = match[2].toLowerCase();
  const direction: DailyReminderOffsetDirection = rawToken.startsWith('+') ? 'after' : 'before';

  return {
    rawToken,
    offsetMinutes,
    direction,
    consumedLength: match[1].length + match[2].length,
  };
}

function formatReminderClockDisplay(hours24: number, minutes: number): string {
  const probe = new Date(2026, 0, 1, hours24, minutes, 0, 0);
  const ampm = formatDateTokens(probe, 'hh:mm A').replace(/^0/, '');
  return ampm;
}

export function formatReminderTime24(hours24: number, minutes: number): string {
  return `${String(hours24).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

function parseIsoToLocalTimestamp(isoDate: string, hours24: number, minutes: number): number {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(y, m - 1, d, hours24, minutes, 0, 0).getTime();
}

function toLocalIsoDateFromMs(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Parses a strict leading `@time` event/reminder line:
 * `@HH:MM[-HH:MM] [-15m ...] Description` (also supporting `@1300`, `@1:00PM`, and `@YYYY-MM-DD HH:MM`).
 */
export function findReminderMatchInLine(
  line: string,
  sectionDateIso: string,
  preferredDatePattern?: string
):
  | (ParsedReminderScheduleMatch & {
      prefixKind: ReminderPrefixKind;
      checkboxMarker?: MarkdownCheckboxMarker;
      admonitionSymbol?: CheckboxAdmonitionSymbol;
    })
  | null {
  if (!line || !line.trim()) return null;

  const indentMatch = line.match(/^(\s*)(.*)$/);
  const indent = indentMatch ? indentMatch[1] : '';
  const rest = indentMatch ? indentMatch[2] : line;

  if (!rest.startsWith('@')) return null;

  const fallbackYear = Number(sectionDateIso.slice(0, 4)) || new Date().getFullYear();

  let explicitDateIso: string | null = null;
  let clock: ParsedClockTime | null = null;
  let scheduleRawLength = 0;

  const afterAt = rest.slice(1);
  const dateCandidate = parseLeadingDateCandidate(afterAt, fallbackYear, preferredDatePattern);
  if (dateCandidate) {
    const afterDate = afterAt.slice(dateCandidate.rawLength);
    const sepMatch = afterDate.match(/^(?:[ \t]*,[ \t]*@?[ \t]*|[ \t]+@?[ \t]*|[Tt]@?|@)/);
    if (sepMatch) {
      const timeSlice = afterDate.slice(sepMatch[0].length);
      const parsedTime = parseLeadingClockTime(timeSlice);
      if (parsedTime) {
        explicitDateIso = dateCandidate.isoDate;
        clock = parsedTime;
        scheduleRawLength = 1 + dateCandidate.rawLength + sepMatch[0].length + parsedTime.rawLength;
      }
    }
  } else {
    // Pure @time (must NOT start like an unseparated 8-digit date e.g. @20260230)
    const parsedTime = parseLeadingClockTime(afterAt);
    if (parsedTime) {
      clock = parsedTime;
      scheduleRawLength = 1 + parsedTime.rawLength;
    }
  }

  if (!clock || scheduleRawLength <= 0) {
    return null;
  }

  const afterStartClock = rest.slice(scheduleRawLength);
  // Require boundary after schedule token so "@1300abc" does not trigger unless followed by whitespace or punctuation
  if (afterStartClock.length > 0 && !/^(?:[\s,:;.\-–—)\]]|$)/.test(afterStartClock)) {
    return null;
  }

  let endTime24: string | undefined;
  let endDisplayTime: string | undefined;
  const rangeDashMatch = afterStartClock.match(/^(\s*[-–—]\s*)(.*)$/);
  if (rangeDashMatch) {
    const parsedEndClock = parseLeadingClockTime(rangeDashMatch[2]);
    if (parsedEndClock) {
      const afterEndClock = rangeDashMatch[2].slice(parsedEndClock.rawLength);
      if (afterEndClock.length === 0 || /^[\s,:;.\-–—)\]]/.test(afterEndClock)) {
        endTime24 = formatReminderTime24(parsedEndClock.hours24, parsedEndClock.minutes);
        endDisplayTime = formatReminderClockDisplay(parsedEndClock.hours24, parsedEndClock.minutes);
        scheduleRawLength += rangeDashMatch[1].length + parsedEndClock.rawLength;
      }
    }
  }

  // Greedily parse zero or more signed offsets like "-1h -15m +15m -0m"
  const scheduleCoreLength = scheduleRawLength;
  const offsets: DailyReminderOffset[] = [];
  const seenOffsetKeys = new Set<string>();
  while (scheduleRawLength < rest.length) {
    const offsetMatch = parseLeadingOffsetToken(rest.slice(scheduleRawLength));
    if (!offsetMatch) break;
    scheduleRawLength += offsetMatch.consumedLength;
    const dedupeKey =
      offsetMatch.offsetMinutes === 0
        ? '0'
        : `${offsetMatch.direction}:${offsetMatch.offsetMinutes}`;
    if (!seenOffsetKeys.has(dedupeKey)) {
      seenOffsetKeys.add(dedupeKey);
      offsets.push({
        rawToken: offsetMatch.rawToken,
        offsetMinutes: offsetMatch.offsetMinutes,
        direction: offsetMatch.direction,
      });
    }
  }

  const targetDateIso = explicitDateIso ?? sectionDateIso;
  const time24 = formatReminderTime24(clock.hours24, clock.minutes);
  const displayTime = formatReminderClockDisplay(clock.hours24, clock.minutes);
  const displayTimeRange =
    endDisplayTime && endDisplayTime !== displayTime
      ? `${displayTime}–${endDisplayTime}`
      : displayTime;
  const rawScheduleText = rest.slice(0, scheduleRawLength);
  const cleanedTitle = rest
    .slice(scheduleRawLength)
    .replace(/^[\s,:;\-–—]+/, '')
    .trim();
  const offsetLabels = offsets.filter((o) => o.offsetMinutes > 0).map((o) => o.rawToken);

  return {
    targetDateIso,
    hasExplicitDate: Boolean(explicitDateIso),
    explicitDateIso,
    hours24: clock.hours24,
    minutes: clock.minutes,
    time24,
    displayTime,
    ...(endTime24 ? { endTime24 } : {}),
    ...(endDisplayTime ? { endDisplayTime } : {}),
    displayTimeRange,
    offsets,
    offsetLabels,
    rawScheduleText,
    tokenFromOffset: indent.length,
    tokenCoreToOffset: indent.length + scheduleCoreLength,
    tokenToOffset: indent.length + scheduleRawLength,
    title: cleanedTitle || `Reminder (${displayTimeRange})`,
    prefixKind: 'plain',
  };
}

/**
 * Extracts all scheduled plaintext reminders/events from `daily-notes.md` under daily headings.
 */
export function parseDailyNoteReminders(
  content: string,
  settings?: Pick<AppSettings, 'dailyNotesDateFormat'>,
  referenceDate: Date = new Date()
): ParsedDailyReminder[] {
  if (!content || !content.trim()) return [];

  const effectiveSettings = settings ?? { dailyNotesDateFormat: 'YYYY-MM-DD ddd' };
  const headings = extractDailyDateHeadings(content, effectiveSettings, referenceDate);
  if (headings.length === 0) return [];

  const headingByLine = new Map(headings.map((h) => [h.lineIndex, h]));
  const lines = content.split(/\r?\n/);
  const reminders: ParsedDailyReminder[] = [];
  const slotCounts = new Map<string, number>();

  let activeSectionDateIso: string | null = null;
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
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

    const headingHere = headingByLine.get(i);
    if (headingHere) {
      activeSectionDateIso = headingHere.isoDate;
      continue;
    }

    if (!activeSectionDateIso) continue;

    const match = findReminderMatchInLine(
      line,
      activeSectionDateIso,
      settings?.dailyNotesDateFormat
    );
    if (!match) continue;

    const fireAtMs = parseIsoToLocalTimestamp(match.targetDateIso, match.hours24, match.minutes);
    if (!Number.isFinite(fireAtMs)) continue;

    const slotPrefix = `${match.targetDateIso}|${match.time24}`;
    const slotIndex = slotCounts.get(slotPrefix) ?? 0;
    slotCounts.set(slotPrefix, slotIndex + 1);
    const dedupeKey = `${slotPrefix}|slot-${slotIndex}`;
    const id = `rem-${dedupeKey}-L${i}`;

    reminders.push({
      id,
      dedupeKey,
      lineIndex: i,
      sectionDateIso: activeSectionDateIso,
      targetDateIso: match.targetDateIso,
      hasExplicitDate: match.hasExplicitDate,
      hours24: match.hours24,
      minutes: match.minutes,
      time24: match.time24,
      displayTime: match.displayTime,
      ...(match.endTime24 ? { endTime24: match.endTime24 } : {}),
      ...(match.endDisplayTime ? { endDisplayTime: match.endDisplayTime } : {}),
      displayTimeRange: match.displayTimeRange,
      offsets: match.offsets,
      offsetLabels: match.offsetLabels,
      fireAtMs,
      rawScheduleText: match.rawScheduleText,
      tokenFromOffset: match.tokenFromOffset,
      tokenToOffset: match.tokenToOffset,
      title: match.title,
      rawLine: line,
      prefixKind: match.prefixKind,
      checkboxMarker: match.checkboxMarker,
      admonitionSymbol: match.admonitionSymbol,
    });
  }

  return reminders.sort((a, b) => a.fireAtMs - b.fireAtMs || a.lineIndex - b.lineIndex);
}

/**
 * Returns parsed reminders ordered strictly by document line and offset for editor decoration builders.
 */
export function sortRemindersByDocumentOrder(
  reminders: ParsedDailyReminder[]
): ParsedDailyReminder[] {
  return [...reminders].sort(
    (a, b) => a.lineIndex - b.lineIndex || a.tokenFromOffset - b.tokenFromOffset
  );
}

/**
 * Expands each parsed event/reminder into concrete notification triggers:
 * advance triggers for non-zero `-` offsets (earliest first), the exact event trigger,
 * and follow-up triggers for non-zero `+` offsets.
 * `-0m` / `+0m` deduplicate cleanly with the exact event trigger so they never double-fire.
 */
export function expandDailyReminderTriggers(
  reminders: ParsedDailyReminder[]
): ExpandedDailyReminderTrigger[] {
  const triggers: ExpandedDailyReminderTrigger[] = [];

  for (const rem of reminders) {
    const nonZeroOffsets = rem.offsets.filter((o) => o.offsetMinutes > 0);
    const advanceOffsets = nonZeroOffsets
      .filter((o) => o.direction !== 'after' && !o.rawToken.startsWith('+'))
      .sort((a, b) => b.offsetMinutes - a.offsetMinutes);
    const followUpOffsets = nonZeroOffsets
      .filter((o) => o.direction === 'after' || o.rawToken.startsWith('+'))
      .sort((a, b) => a.offsetMinutes - b.offsetMinutes);

    for (const offset of advanceOffsets) {
      const triggerAtMs = rem.fireAtMs - offset.offsetMinutes * 60_000;
      if (!Number.isFinite(triggerAtMs)) continue;
      const offsetSuffix = offset.rawToken.replace(/^[-+]/, '');
      triggers.push({
        ...rem,
        id: `${rem.id}|off-${offsetSuffix}`,
        dedupeKey: `${rem.dedupeKey}|off-${offsetSuffix}`,
        baseDedupeKey: rem.dedupeKey,
        triggerDateIso: toLocalIsoDateFromMs(triggerAtMs),
        displayTime: `In ${offsetSuffix} · ${rem.displayTimeRange}`,
        fireAtMs: triggerAtMs,
        triggerOffsetMinutes: offset.offsetMinutes,
        triggerOffsetLabel: offset.rawToken,
        isAdvanceOffsetTrigger: true,
      });
    }

    triggers.push({
      ...rem,
      baseDedupeKey: rem.dedupeKey,
      triggerDateIso: rem.targetDateIso,
      displayTime: rem.displayTimeRange,
      triggerOffsetMinutes: 0,
      triggerOffsetLabel: null,
      isAdvanceOffsetTrigger: false,
    });

    for (const offset of followUpOffsets) {
      const triggerAtMs = rem.fireAtMs + offset.offsetMinutes * 60_000;
      if (!Number.isFinite(triggerAtMs)) continue;
      const offsetSuffix = offset.rawToken.replace(/^[-+]/, '');
      triggers.push({
        ...rem,
        id: `${rem.id}|off-plus-${offsetSuffix}`,
        dedupeKey: `${rem.dedupeKey}|off-plus-${offsetSuffix}`,
        baseDedupeKey: rem.dedupeKey,
        triggerDateIso: toLocalIsoDateFromMs(triggerAtMs),
        displayTime: `After ${offsetSuffix} · ${rem.displayTimeRange}`,
        fireAtMs: triggerAtMs,
        triggerOffsetMinutes: -offset.offsetMinutes,
        triggerOffsetLabel: offset.rawToken,
        isAdvanceOffsetTrigger: false,
      });
    }
  }

  return triggers.sort(
    (a, b) =>
      a.fireAtMs - b.fireAtMs ||
      a.lineIndex - b.lineIndex ||
      b.triggerOffsetMinutes - a.triggerOffsetMinutes
  );
}

/**
 * Converts a reminder line inside `daily-notes.md` to completed `- [x] `, preserving
 * indentation, bullet/list prefix, admonition, optional date/@time, offsets, and body text.
 */
export function markDailyReminderLineDoneInContent(
  content: string,
  target: {
    lineIndex?: number;
    dedupeKey?: string;
    targetDateIso?: string;
    time24?: string;
    settings?: Pick<AppSettings, 'dailyNotesDateFormat'>;
  }
): { updatedContent: string; changed: boolean; matchedLineIndex: number } {
  if (!content) {
    return { updatedContent: content, changed: false, matchedLineIndex: -1 };
  }

  const lineEnding = content.includes('\r\n') ? '\r\n' : '\n';
  const lines = content.split(/\r?\n/);
  const parsedReminders = parseDailyNoteReminders(content, target.settings);
  const targetBaseDedupeKey = stripReminderOffsetKeySuffix(target.dedupeKey);

  let chosen: ParsedDailyReminder | undefined;

  if (
    typeof target.lineIndex === 'number' &&
    target.lineIndex >= 0 &&
    target.lineIndex < lines.length
  ) {
    const atLine = parsedReminders.find((r) => r.lineIndex === target.lineIndex);
    if (
      atLine &&
      (!targetBaseDedupeKey || atLine.dedupeKey === targetBaseDedupeKey) &&
      (!target.time24 || atLine.time24 === target.time24)
    ) {
      chosen = atLine;
    }
  }

  if (!chosen && targetBaseDedupeKey) {
    chosen = parsedReminders.find((r) => r.dedupeKey === targetBaseDedupeKey);
  }

  if (!chosen && target.targetDateIso && target.time24) {
    chosen = parsedReminders.find(
      (r) => r.targetDateIso === target.targetDateIso && r.time24 === target.time24
    );
  }

  if (!chosen) {
    return { updatedContent: content, changed: false, matchedLineIndex: -1 };
  }

  const line = lines[chosen.lineIndex];
  const parsedCheckbox = matchMarkdownCheckboxLine(line);
  if (parsedCheckbox) {
    if (parsedCheckbox.marker === 'x') {
      return { updatedContent: content, changed: false, matchedLineIndex: chosen.lineIndex };
    }
    const sep = parsedCheckbox.separator || (parsedCheckbox.body ? ' ' : '');
    lines[chosen.lineIndex] =
      `${parsedCheckbox.indent}${parsedCheckbox.listPrefix}[x]${sep}${parsedCheckbox.body}`;
    return {
      updatedContent: lines.join(lineEnding),
      changed: true,
      matchedLineIndex: chosen.lineIndex,
    };
  }

  const bulletMatch = line.match(/^(\s*)((?:[-*+]|\d+[.)])\s+)(.*)$/);
  if (bulletMatch) {
    lines[chosen.lineIndex] = `${bulletMatch[1]}${bulletMatch[2]}[x] ${bulletMatch[3]}`;
    return {
      updatedContent: lines.join(lineEnding),
      changed: true,
      matchedLineIndex: chosen.lineIndex,
    };
  }

  const indentMatch = line.match(/^(\s*)(.*)$/);
  const indent = indentMatch ? indentMatch[1] : '';
  const body = indentMatch ? indentMatch[2] : line;
  lines[chosen.lineIndex] = `${indent}- [x] ${body}`;
  return {
    updatedContent: lines.join(lineEnding),
    changed: true,
    matchedLineIndex: chosen.lineIndex,
  };
}

/**
 * Post-processes rendered Markdown HTML in Daily Notes to highlight valid leading reminder tokens.
 * Splits HTML on tags so attributes and element names are never modified.
 */
export function transformDailyReminderHtml(
  html: string,
  content: string,
  settings?: Pick<AppSettings, 'dailyNotesDateFormat'>
): string {
  if (!html || !content) return html;
  const reminders = parseDailyNoteReminders(content, settings);
  if (reminders.length === 0) return html;

  const tokenInfoMap = new Map<string, ParsedDailyReminder>();
  for (const rem of reminders) {
    if (!tokenInfoMap.has(rem.rawScheduleText)) {
      tokenInfoMap.set(rem.rawScheduleText, rem);
    }
  }

  // Sort longest token first so "@09:00-10:00 -15m" matches before "@09:00"
  const sortedTokens = Array.from(tokenInfoMap.keys()).sort((a, b) => b.length - a.length);
  const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const combinedRegex = new RegExp(
    `(^|[\\s>])(${sortedTokens.map(escapeRegExp).join('|')})(?=$|[\\s,:;.\\-–—)\\]<])`,
    'g'
  );

  // Process only text segments outside HTML tags and outside <code>/<pre> blocks
  const parts = html.split(/(<[^>]+>)/g);
  let insideCodeDepth = 0;

  return parts
    .map((part) => {
      if (!part) return part;
      if (part.startsWith('<')) {
        if (/^<(code|pre)\b/i.test(part)) insideCodeDepth++;
        else if (/^<\/(code|pre)>/i.test(part)) insideCodeDepth = Math.max(0, insideCodeDepth - 1);
        return part;
      }
      if (insideCodeDepth > 0) return part;

      return part.replace(combinedRegex, (_full, lead: string, token: string) => {
        const meta = tokenInfoMap.get(token);
        if (!meta) return _full;
        const offsetNote =
          meta.offsetLabels.length > 0 ? ` · alerts ${meta.offsetLabels.join(' ')}` : '';
        const tooltip =
          `Reminder · ${meta.targetDateIso} ${meta.displayTimeRange}${offsetNote}`.replace(
            /"/g,
            '&quot;'
          );
        return `${lead}<span class="daily-reminder-token" title="${tooltip}">${token}</span>`;
      });
    })
    .join('');
}

function parseTimeHHMM(timeStr?: string): { hours: number; minutes: number } | null {
  if (!timeStr) return null;
  const m = timeStr.trim().match(/^(\d{1,2}):([0-5]\d)$/);
  if (!m) return null;
  const h = Number.parseInt(m[1], 10);
  const min = Number.parseInt(m[2], 10);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return { hours: h, minutes: min };
}

export function deferTimestampPastQuietHours(
  timestampMs: number,
  quietEnabled?: boolean,
  quietStart?: string,
  quietEnd?: string
): number {
  if (!quietEnabled || !quietStart || !quietEnd) return timestampMs;
  const start = parseTimeHHMM(quietStart);
  const end = parseTimeHHMM(quietEnd);
  if (!start || !end) return timestampMs;

  const dt = new Date(timestampMs);
  const minutesOfDay = dt.getHours() * 60 + dt.getMinutes();
  const startMin = start.hours * 60 + start.minutes;
  const endMin = end.hours * 60 + end.minutes;

  const inQuiet =
    startMin < endMin
      ? minutesOfDay >= startMin && minutesOfDay < endMin
      : minutesOfDay >= startMin || minutesOfDay < endMin;

  if (!inQuiet) return timestampMs;

  const target = new Date(dt);
  target.setHours(end.hours, end.minutes, 0, 0);
  if (startMin > endMin && minutesOfDay >= startMin) {
    target.setDate(target.getDate() + 1);
  } else if (target.getTime() <= timestampMs) {
    target.setDate(target.getDate() + 1);
  }
  return target.getTime();
}
