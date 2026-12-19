import {
  AppSettings,
  CalendarEventItem,
  DailyCalendarLineStyle,
  DailyCalendarTimeStyle,
} from '../types';
import {
  ensureDailyHeadingForDate,
  extractDailyDateHeadings,
  findDailyHeadingForIsoDate,
} from './dailyNotes';
import { isMarkdownBlankLine, spliceMarkdownLinesCleanly } from './markdownPlacement';

function sanitizeCalendarLineText(raw?: string | null): string {
  if (!raw) return '';
  return raw
    .replace(/[\r\n\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function formatCalendarTimeToken(
  date: Date,
  timeStyle: DailyCalendarTimeStyle = '24h'
): string {
  const hours24 = date.getHours();
  const minutes = date.getMinutes();
  const mm = String(minutes).padStart(2, '0');

  if (timeStyle === 'compact24h') {
    return `${String(hours24).padStart(2, '0')}${mm}`;
  }
  if (timeStyle === '12h') {
    const h12 = hours24 % 12 || 12;
    const ampm = hours24 >= 12 ? 'PM' : 'AM';
    return `${h12}:${mm}${ampm}`;
  }
  return `${String(hours24).padStart(2, '0')}:${mm}`;
}

export function sortCalendarEvents(events: CalendarEventItem[]): CalendarEventItem[] {
  return [...events].sort((a, b) => {
    if (a.isAllDay !== b.isAllDay) {
      return a.isAllDay ? -1 : 1;
    }
    if (!a.isAllDay && a.startMs !== b.startMs) {
      return a.startMs - b.startMs;
    }
    if (!a.isAllDay && a.endMs !== b.endMs) {
      return a.endMs - b.endMs;
    }
    return a.title.localeCompare(b.title);
  });
}

const REMINDER_OFFSET_TOKEN_RE = /^-(?:0m|(?:\d+d)?(?:\d+h)?(?:\d+m)?)$/i;

export function normalizeDailyCalendarLineStyle(raw?: string | null): DailyCalendarLineStyle {
  return raw === 'plain-bullet' ? 'plain-bullet' : 'reminder';
}

export function normalizeDailyCalendarReminderOffset(raw?: string | null): string {
  const cleaned = (raw ?? '').trim().toLowerCase();
  if (!cleaned || cleaned === '-' || !REMINDER_OFFSET_TOKEN_RE.test(cleaned)) {
    return '';
  }
  return cleaned;
}

export function formatCalendarEventLine(
  event: CalendarEventItem,
  settings: Pick<
    AppSettings,
    | 'dailyCalendarLineStyle'
    | 'dailyCalendarDefaultReminderOffset'
    | 'dailyCalendarTimeStyle'
    | 'dailyCalendarIncludeEndTime'
    | 'dailyCalendarIncludeLocation'
    | 'dailyCalendarIncludeCalendarName'
    | 'dailyCalendarIncludeDescription'
    | 'dailyCalendarIncludeAttendees'
    | 'dailyCalendarIncludeMeetingLinks'
  >
): string {
  const lineStyle = normalizeDailyCalendarLineStyle(settings.dailyCalendarLineStyle);
  const defaultOffset = normalizeDailyCalendarReminderOffset(
    settings.dailyCalendarDefaultReminderOffset
  );
  const timeStyle: DailyCalendarTimeStyle = settings.dailyCalendarTimeStyle ?? '24h';
  const includeEndTime = settings.dailyCalendarIncludeEndTime ?? true;
  const includeLocation = settings.dailyCalendarIncludeLocation ?? false;
  const includeCalendarName = settings.dailyCalendarIncludeCalendarName ?? false;

  const includeDescription = settings.dailyCalendarIncludeDescription ?? false;
  const includeAttendees = settings.dailyCalendarIncludeAttendees ?? false;
  const includeMeetingLinks = settings.dailyCalendarIncludeMeetingLinks ?? false;

  const cleanTitle = sanitizeCalendarLineText(event.title) || '(Untitled event)';
  const cleanLocation = includeLocation ? sanitizeCalendarLineText(event.location) : '';
  const cleanCalName = includeCalendarName ? sanitizeCalendarLineText(event.calendarName) : '';

  const suffixParts: string[] = [];
  if (cleanLocation) {
    suffixParts.push(`(${cleanLocation})`);
  }
  if (cleanCalName) {
    suffixParts.push(`[${cleanCalName}]`);
  }
  const suffix = suffixParts.length > 0 ? ` ${suffixParts.join(' ')}` : '';

  let primaryLine = '';
  if (event.isAllDay) {
    primaryLine = `- [All day] ${cleanTitle}${suffix}`;
  } else {
    const startStr = formatCalendarTimeToken(new Date(event.startMs), timeStyle);
    let timeRangeStr = startStr;
    if (includeEndTime && event.endMs > event.startMs) {
      const endStr = formatCalendarTimeToken(new Date(event.endMs), timeStyle);
      if (endStr && endStr !== startStr) {
        timeRangeStr = `${startStr}-${endStr}`;
      }
    }

    if (lineStyle === 'plain-bullet') {
      primaryLine = `- ${timeRangeStr} ${cleanTitle}${suffix}`;
    } else {
      const offsetPart = defaultOffset ? ` ${defaultOffset}` : '';
      primaryLine = `@${timeRangeStr}${offsetPart} ${cleanTitle}${suffix}`;
    }
  }

  const lines = [primaryLine];
  if (includeDescription && event.description) {
    const cleanDesc = sanitizeCalendarLineText(event.description);
    if (cleanDesc) {
      lines.push(`  - Description: ${cleanDesc}`);
    }
  }
  if (includeAttendees && event.attendees && event.attendees.length > 0) {
    const cleanAttendees = event.attendees.map((a) => sanitizeCalendarLineText(a)).filter(Boolean);
    if (cleanAttendees.length > 0) {
      lines.push(`  - Attendees: ${cleanAttendees.join(', ')}`);
    }
  }
  if (includeMeetingLinks && event.meetingUrl) {
    const cleanUrl = event.meetingUrl.trim();
    if (cleanUrl) {
      lines.push(`  - Meeting: ${cleanUrl}`);
    }
  }

  return lines.join('\n');
}

function sanitizeLocationForTodoContext(rawLocation?: string | null): string {
  const clean = sanitizeCalendarLineText(rawLocation);
  if (!clean) return '';
  if (/^(?:https?:\/\/|mailto:|tel:)/i.test(clean) || clean.length > 40) {
    return '';
  }
  const normalized = clean
    .replace(/^@+/, '')
    .replace(/[,\s]+/g, '-')
    .replace(/[^A-Za-z0-9_.\-/]/g, '')
    .replace(/-+/g, '-')
    .replace(/^[-./]+|[-./]+$/g, '');
  if (!normalized || normalized.length > 32) return '';
  return `@${normalized}`;
}

export function formatCalendarEventToTodoLine(
  event: CalendarEventItem,
  targetIsoDate: string,
  creationIsoDate: string = targetIsoDate
): string {
  const cleanTitle = sanitizeCalendarLineText(event.title) || '(Untitled event)';
  const safeCreation = /^\d{4}-\d{2}-\d{2}$/.test(creationIsoDate)
    ? creationIsoDate
    : /^\d{4}-\d{2}-\d{2}$/.test(targetIsoDate)
      ? targetIsoDate
      : '';
  const safeDue = /^\d{4}-\d{2}-\d{2}$/.test(targetIsoDate) ? targetIsoDate : safeCreation;

  const parts: string[] = [];
  if (safeCreation) {
    parts.push(safeCreation);
  }
  parts.push(cleanTitle);

  const locationContext = sanitizeLocationForTodoContext(event.location);
  if (locationContext && !cleanTitle.toLowerCase().includes(locationContext.toLowerCase())) {
    parts.push(locationContext);
  }

  if (safeDue && !/\bdue:\d{4}-\d{2}-\d{2}\b/i.test(cleanTitle)) {
    parts.push(`due:${safeDue}`);
  }

  return parts.join(' ').trim();
}

function normalizeCalendarLineSignature(line: string): string {
  return line
    .trim()
    .replace(/^(?:[-*+]|\d+[.)])\s+/, '')
    .replace(/^\[[^\]]\]\s+/, '')
    .replace(/^@/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function normalizeTimeTitleKeyForLine(line: string): string | null {
  const stripped = normalizeCalendarLineSignature(line);
  if (!stripped) return null;

  if (stripped.startsWith('[all day]')) {
    const titlePart = stripped
      .slice('[all day]'.length)
      .replace(/\s+\([^)]*\)\s*$/, '')
      .replace(/\s+\[[^\]]*\]\s*$/, '')
      .trim();
    return titlePart ? `allday:${titlePart}` : null;
  }

  // Match leading time token like 09:30, 9:30am, 0930 with optional end range –10:00
  const m = stripped.match(
    /^(?:(\d{1,2}):([0-5]\d)\s*(am|pm)?|(\d{2})([0-5]\d))\s*(?:[-–—]\s*(?:\d{1,2}:[0-5]\d\s*(?:am|pm)?|\d{4}))?\s+(.+)$/i
  );
  if (!m) return null;

  let hh = 0;
  let min = 0;
  if (m[1] !== undefined) {
    hh = Number(m[1]);
    min = Number(m[2]);
    const mer = (m[3] || '').toLowerCase();
    if (mer === 'am') hh = hh === 12 ? 0 : hh;
    else if (mer === 'pm') hh = hh === 12 ? 12 : hh + 12;
  } else {
    hh = Number(m[4]);
    min = Number(m[5]);
  }
  const timeKey = `${String(hh).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  const titleKey = m[6]
    .replace(/^(?:-(?:0m|(?:\d+d)?(?:\d+h)?(?:\d+m)?)\s+)+/i, '')
    .replace(/\s+\[[^\]]*\]\s*$/, '')
    .replace(/\s+\([^)]*\)\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  return titleKey ? `${timeKey}|${titleKey}` : null;
}

function buildCalendarEventDedupeKeys(
  event: CalendarEventItem,
  settings: AppSettings
): { exactSig: string; fuzzyKey: string | null } {
  const formatted = formatCalendarEventLine(event, settings);
  const exactSig = normalizeCalendarLineSignature(formatted);
  const cleanTitle = sanitizeCalendarLineText(event.title).toLowerCase();
  if (!cleanTitle) {
    return { exactSig, fuzzyKey: null };
  }
  if (event.isAllDay) {
    return { exactSig, fuzzyKey: `allday:${cleanTitle}` };
  }
  const startDt = new Date(event.startMs);
  const start24 = `${String(startDt.getHours()).padStart(2, '0')}:${String(
    startDt.getMinutes()
  ).padStart(2, '0')}`;
  return { exactSig, fuzzyKey: `${start24}|${cleanTitle}` };
}

export function collectDailySectionSignatures(
  content: string,
  targetIsoDate: string,
  settings: AppSettings
): {
  headingExists: boolean;
  exactSignatures: Set<string>;
  fuzzyKeys: Set<string>;
} {
  const exactSignatures = new Set<string>();
  const fuzzyKeys = new Set<string>();
  if (!content) {
    return { headingExists: false, exactSignatures, fuzzyKeys };
  }

  const headings = extractDailyDateHeadings(content, settings);
  const targetHeading = findDailyHeadingForIsoDate(content, targetIsoDate, settings);
  if (!targetHeading) {
    return { headingExists: false, exactSignatures, fuzzyKeys };
  }

  const headingIdx = headings.findIndex((h) => h.lineIndex === targetHeading.lineIndex);
  const lines = content.split('\n');
  const sectionEnd =
    headingIdx !== -1 && headingIdx + 1 < headings.length
      ? headings[headingIdx + 1].lineIndex
      : lines.length;

  for (let i = targetHeading.lineIndex + 1; i < sectionEnd; i++) {
    const sig = normalizeCalendarLineSignature(lines[i]);
    if (sig) exactSignatures.add(sig);
    const fuzzy = normalizeTimeTitleKeyForLine(lines[i]);
    if (fuzzy) fuzzyKeys.add(fuzzy);
  }

  return { headingExists: true, exactSignatures, fuzzyKeys };
}

export function isCalendarEventAlreadyAdded(
  event: CalendarEventItem,
  sectionIndex: { exactSignatures: Set<string>; fuzzyKeys: Set<string> },
  settings: AppSettings
): boolean {
  const { exactSig, fuzzyKey } = buildCalendarEventDedupeKeys(event, settings);
  if (exactSig && sectionIndex.exactSignatures.has(exactSig)) {
    return true;
  }
  if (fuzzyKey && sectionIndex.fuzzyKeys.has(fuzzyKey)) {
    return true;
  }
  return false;
}

function normalizeSubheadingInput(raw?: string): string {
  const cleaned = sanitizeCalendarLineText(raw);
  if (!cleaned) return '';
  if (/^#{1,6}\s+/.test(cleaned)) {
    return cleaned;
  }
  return `### ${cleaned.replace(/^#+\s*/, '')}`;
}

export function spliceCalendarEventsIntoDailyNote(
  content: string,
  targetIsoDate: string,
  events: CalendarEventItem[],
  settings: AppSettings
): {
  updatedContent: string;
  addedCount: number;
  skippedCount: number;
  createdHeading: boolean;
  targetLineIndex: number;
} {
  const sorted = sortCalendarEvents(events);
  const existing = collectDailySectionSignatures(content, targetIsoDate, settings);

  const linesToInsert: string[] = [];
  let skippedCount = 0;

  for (const ev of sorted) {
    if (isCalendarEventAlreadyAdded(ev, existing, settings)) {
      skippedCount++;
      continue;
    }
    const line = formatCalendarEventLine(ev, settings);
    const { exactSig, fuzzyKey } = buildCalendarEventDedupeKeys(ev, settings);
    if (exactSig) existing.exactSignatures.add(exactSig);
    if (fuzzyKey) existing.fuzzyKeys.add(fuzzyKey);
    linesToInsert.push(line);
  }

  if (linesToInsert.length === 0) {
    const existingHeading = findDailyHeadingForIsoDate(content, targetIsoDate, settings);
    return {
      updatedContent: content,
      addedCount: 0,
      skippedCount,
      createdHeading: false,
      targetLineIndex: existingHeading ? existingHeading.lineIndex + 1 : 1,
    };
  }

  const ensured = ensureDailyHeadingForDate(content, targetIsoDate, settings);
  const workingContent = ensured.updatedContent;
  const rawLines = workingContent.split('\n');
  const hadTrailingNewline = workingContent.endsWith('\n') || !workingContent;
  const baseLines = workingContent.endsWith('\n') ? rawLines.slice(0, -1) : [...rawLines];

  const headings = extractDailyDateHeadings(baseLines.join('\n'), settings);
  const targetHeading = findDailyHeadingForIsoDate(baseLines.join('\n'), targetIsoDate, settings);

  if (!targetHeading) {
    return {
      updatedContent: content,
      addedCount: 0,
      skippedCount,
      createdHeading: false,
      targetLineIndex: 1,
    };
  }

  const targetHeadingIdx = headings.findIndex((h) => h.lineIndex === targetHeading.lineIndex);
  const sectionStart = targetHeading.lineIndex;
  const sectionEnd =
    targetHeadingIdx !== -1 && targetHeadingIdx + 1 < headings.length
      ? headings[targetHeadingIdx + 1].lineIndex
      : baseLines.length;

  const subheadingLine = normalizeSubheadingInput(settings.dailyCalendarSubheading);
  const subheadingTitleLower = subheadingLine
    .replace(/^#{1,6}\s+/, '')
    .trim()
    .toLowerCase();

  let insertAtLine = sectionStart + 1;

  if (subheadingLine) {
    let foundSubheadingIdx = -1;
    for (let i = sectionStart + 1; i < sectionEnd; i++) {
      const m = baseLines[i].trim().match(/^#{2,6}\s+(.+)$/);
      if (m && m[1].trim().toLowerCase() === subheadingTitleLower) {
        foundSubheadingIdx = i;
        break;
      }
    }

    if (foundSubheadingIdx !== -1) {
      let subEnd = foundSubheadingIdx + 1;
      while (subEnd < sectionEnd && !/^#{2,6}\s+/.test(baseLines[subEnd].trim())) {
        subEnd++;
      }
      // Insert after existing items inside this subheading (trimming trailing blanks)
      while (subEnd > foundSubheadingIdx + 1 && isMarkdownBlankLine(baseLines[subEnd - 1])) {
        subEnd--;
      }
      insertAtLine = subEnd;
      // Remove empty starter placeholder inside this subheading if it is the only item
      if (
        subEnd === foundSubheadingIdx + 2 &&
        /^[-*+](?:\s+\[\s*\])?\s*$/.test(baseLines[foundSubheadingIdx + 1].trim())
      ) {
        baseLines.splice(foundSubheadingIdx + 1, 1);
        insertAtLine = foundSubheadingIdx + 1;
      }
      const finalLines = spliceMarkdownLinesCleanly(baseLines, insertAtLine, linesToInsert);
      const joined = finalLines.join('\n');
      return {
        updatedContent: joined ? (hadTrailingNewline ? `${joined}\n` : joined) : '',
        addedCount: linesToInsert.length,
        skippedCount,
        createdHeading: ensured.created,
        targetLineIndex: sectionStart + 1,
      };
    }

    // Subheading doesn't exist yet in this date section
    while (insertAtLine < sectionEnd && isMarkdownBlankLine(baseLines[insertAtLine])) {
      insertAtLine++;
    }
    if (
      insertAtLine < sectionEnd &&
      /^#{3,6}\s+\d{1,2}:\d{2}/.test(baseLines[insertAtLine].trim())
    ) {
      insertAtLine++;
      while (insertAtLine < sectionEnd && isMarkdownBlankLine(baseLines[insertAtLine])) {
        insertAtLine++;
      }
    }
    if (
      insertAtLine < sectionEnd &&
      /^[-*+](?:\s+\[\s*\])?\s*$/.test(baseLines[insertAtLine].trim()) &&
      baseLines.slice(insertAtLine + 1, sectionEnd).every((l) => isMarkdownBlankLine(l))
    ) {
      baseLines.splice(insertAtLine, 1);
    }

    const blockToInsert = [subheadingLine, '', ...linesToInsert];
    const finalLines = spliceMarkdownLinesCleanly(baseLines, insertAtLine, blockToInsert);
    const joined = finalLines.join('\n');
    return {
      updatedContent: joined ? (hadTrailingNewline ? `${joined}\n` : joined) : '',
      addedCount: linesToInsert.length,
      skippedCount,
      createdHeading: ensured.created,
      targetLineIndex: sectionStart + 1,
    };
  }

  // No subheading configured: splice cleanly right inside the date section
  while (insertAtLine < sectionEnd && isMarkdownBlankLine(baseLines[insertAtLine])) {
    insertAtLine++;
  }
  if (insertAtLine < sectionEnd && /^#{3,6}\s+\d{1,2}:\d{2}/.test(baseLines[insertAtLine].trim())) {
    insertAtLine++;
    while (insertAtLine < sectionEnd && isMarkdownBlankLine(baseLines[insertAtLine])) {
      insertAtLine++;
    }
  }
  if (
    insertAtLine < sectionEnd &&
    /^[-*+](?:\s+\[\s*\])?\s*$/.test(baseLines[insertAtLine].trim()) &&
    baseLines.slice(insertAtLine + 1, sectionEnd).every((l) => isMarkdownBlankLine(l))
  ) {
    baseLines.splice(insertAtLine, 1);
  }

  const finalLines = spliceMarkdownLinesCleanly(baseLines, insertAtLine, linesToInsert);
  const joined = finalLines.join('\n');
  return {
    updatedContent: joined ? (hadTrailingNewline ? `${joined}\n` : joined) : '',
    addedCount: linesToInsert.length,
    skippedCount,
    createdHeading: ensured.created,
    targetLineIndex: sectionStart + 1,
  };
}

export interface CalendarFilterDiagnostic {
  visibleCount: number;
  rawCount: number;
  hiddenByCalendarCount: number;
  hiddenByAllDayCount: number;
  hiddenCalendarIds: string[];
  hiddenCalendarNames: string[];
  allCalendarsExcluded: boolean;
  enabledCalendarCount: number;
  totalCalendarCount: number;
}

export function analyzeCalendarFilterState(
  rawEvents: CalendarEventItem[],
  calendars: ReadonlyArray<{ id: string; name: string }>,
  excludedCalendarIds: ReadonlySet<string>,
  includeAllDay: boolean
): CalendarFilterDiagnostic {
  const calendarNameById = new Map<string, string>();
  for (const cal of calendars) {
    calendarNameById.set(cal.id, cal.name);
  }

  let visibleCount = 0;
  let hiddenByCalendarCount = 0;
  let hiddenByAllDayCount = 0;
  const hiddenCalIdSet = new Set<string>();
  const hiddenCalNames: string[] = [];
  const seenNames = new Set<string>();

  for (const ev of rawEvents) {
    if (excludedCalendarIds.has(ev.calendarId)) {
      hiddenByCalendarCount++;
      hiddenCalIdSet.add(ev.calendarId);
      const name = calendarNameById.get(ev.calendarId) || ev.calendarName || 'Calendar';
      if (!seenNames.has(name)) {
        seenNames.add(name);
        hiddenCalNames.push(name);
      }
      continue;
    }
    if (!includeAllDay && ev.isAllDay) {
      hiddenByAllDayCount++;
      continue;
    }
    visibleCount++;
  }

  const totalCalendarCount = calendars.length;
  const enabledCalendarCount = calendars.filter((c) => !excludedCalendarIds.has(c.id)).length;
  const allCalendarsExcluded = totalCalendarCount > 0 && enabledCalendarCount === 0;

  return {
    visibleCount,
    rawCount: rawEvents.length,
    hiddenByCalendarCount,
    hiddenByAllDayCount,
    hiddenCalendarIds: Array.from(hiddenCalIdSet),
    hiddenCalendarNames: hiddenCalNames,
    allCalendarsExcluded,
    enabledCalendarCount,
    totalCalendarCount,
  };
}
