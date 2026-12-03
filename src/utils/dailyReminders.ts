import { AppSettings } from '../types';
import { MONTH_NAME_TO_NUMBER, formatDateTokens, toValidatedIsoDate } from './dateFormatter';
import { extractDailyDateHeadings } from './dailyNotes';
import {
  CheckboxAdmonitionSymbol,
  MarkdownCheckboxMarker,
  matchBulletAdmonitionLine,
  matchCheckboxBodyAdmonition,
  matchMarkdownCheckboxLine,
} from './markdownCheckboxes';

export type ReminderPrefixKind = 'checkbox' | 'bullet' | 'plain';

export interface ParsedReminderScheduleMatch {
  targetDateIso: string;
  hasExplicitDate: boolean;
  explicitDateIso: string | null;
  hours24: number;
  minutes: number;
  time24: string;
  displayTime: string;
  rawScheduleText: string;
  tokenFromOffset: number;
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

interface ParsedDateCandidate {
  isoDate: string;
  rawLength: number;
}

interface ParsedClockTime {
  hours24: number;
  minutes: number;
  rawLength: number;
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

export function formatReminderClockDisplay(hours24: number, minutes: number): string {
  const probe = new Date(2026, 0, 1, hours24, minutes, 0, 0);
  const ampm = formatDateTokens(probe, 'hh:mm A').replace(/^0/, '');
  return ampm;
}

export function formatReminderTime24(hours24: number, minutes: number): string {
  return `${String(hours24).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

export function parseIsoToLocalTimestamp(
  isoDate: string,
  hours24: number,
  minutes: number
): number {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(y, m - 1, d, hours24, minutes, 0, 0).getTime();
}

export interface LineReminderComponents {
  prefixKind: ReminderPrefixKind;
  checkboxMarker?: MarkdownCheckboxMarker;
  admonitionSymbol?: CheckboxAdmonitionSymbol;
  bodyStartOffset: number;
  bodyText: string;
}

/**
 * Inspects a line for bullet/checkbox/admonition prefixes.
 * Returns null if the line is completed `[x]` / cancelled `[-]` or blank.
 */
export function extractReminderLineComponents(line: string): LineReminderComponents | null {
  if (!line || !line.trim()) return null;

  const parsedCheckbox = matchMarkdownCheckboxLine(line);
  if (parsedCheckbox) {
    if (parsedCheckbox.marker === 'x' || parsedCheckbox.marker === '-') {
      return null;
    }
    let bodyStartOffset = parsedCheckbox.indent.length + parsedCheckbox.fullPrefixLenAfterIndent;
    let bodyText = parsedCheckbox.body;
    const adm = matchCheckboxBodyAdmonition(bodyText);
    if (adm) {
      const afterSymbol = bodyText.slice(1);
      const sepMatch = afterSymbol.match(/^[ \t]+/);
      const skipLen = 1 + (sepMatch ? sepMatch[0].length : 0);
      bodyStartOffset += skipLen;
      bodyText = bodyText.slice(skipLen);
    }
    return {
      prefixKind: 'checkbox',
      checkboxMarker: parsedCheckbox.marker,
      admonitionSymbol: adm?.symbol,
      bodyStartOffset,
      bodyText,
    };
  }

  const bulletAdm = matchBulletAdmonitionLine(line);
  if (bulletAdm) {
    const sep = bulletAdm.separator || '';
    const bodyStartOffset = bulletAdm.indent.length + bulletAdm.listPrefix.length + 1 + sep.length;
    return {
      prefixKind: 'bullet',
      admonitionSymbol: bulletAdm.symbol,
      bodyStartOffset,
      bodyText: bulletAdm.body,
    };
  }

  const bulletMatch = line.match(/^(\s*)((?:[-*+]|\d+[.)])\s+)(.*)$/);
  if (bulletMatch) {
    return {
      prefixKind: 'bullet',
      bodyStartOffset: bulletMatch[1].length + bulletMatch[2].length,
      bodyText: bulletMatch[3],
    };
  }

  const indentMatch = line.match(/^(\s*)(.*)$/);
  const indent = indentMatch ? indentMatch[1] : '';
  const rest = indentMatch ? indentMatch[2] : line;
  return {
    prefixKind: 'plain',
    bodyStartOffset: indent.length,
    bodyText: rest,
  };
}

/**
 * Parses a reminder schedule token at the start of `line` (after optional list/checkbox/admonition).
 * Requires either `@<time>` or valid `<date>` + `<time>` anchored with at least one leading/middle `@`.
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
  const components = extractReminderLineComponents(line);
  if (!components) return null;

  const rest = components.bodyText;
  if (!rest) return null;

  const fallbackYear = Number(sectionDateIso.slice(0, 4)) || new Date().getFullYear();

  let explicitDateIso: string | null = null;
  let clock: ParsedClockTime | null = null;
  let scheduleRawLength = 0;

  if (rest.startsWith('@')) {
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
          scheduleRawLength =
            1 + dateCandidate.rawLength + sepMatch[0].length + parsedTime.rawLength;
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
  } else {
    // Leading optional valid date without '@' MUST have '@' right before the time token:
    // e.g. "20261129 @1300", "2026-12-05 @1:00PM", "Nov 29, 2026 @9:00"
    const dateCandidate = parseLeadingDateCandidate(rest, fallbackYear, preferredDatePattern);
    if (dateCandidate) {
      const afterDate = rest.slice(dateCandidate.rawLength);
      const sepMatch = afterDate.match(/^(?:[ \t]*,[ \t]*|[ \t]+|[Tt])@/);
      if (sepMatch) {
        const timeSlice = afterDate.slice(sepMatch[0].length);
        const parsedTime = parseLeadingClockTime(timeSlice);
        if (parsedTime) {
          explicitDateIso = dateCandidate.isoDate;
          clock = parsedTime;
          scheduleRawLength = dateCandidate.rawLength + sepMatch[0].length + parsedTime.rawLength;
        }
      }
    }
  }

  if (!clock || scheduleRawLength <= 0) {
    return null;
  }

  const trailingAfterToken = rest.slice(scheduleRawLength);
  // Require boundary after schedule token so "@1300abc" does not trigger unless followed by whitespace or punctuation like ':' / ',' / '-' / ')'
  if (trailingAfterToken.length > 0 && !/^(?:[\s,:;.\-–—)\]]|$)/.test(trailingAfterToken)) {
    return null;
  }

  const targetDateIso = explicitDateIso ?? sectionDateIso;
  const time24 = formatReminderTime24(clock.hours24, clock.minutes);
  const displayTime = formatReminderClockDisplay(clock.hours24, clock.minutes);
  const rawScheduleText = rest.slice(0, scheduleRawLength);
  let cleanedSource = trailingAfterToken;
  const rangeDashMatch = cleanedSource.match(/^\s*[-–—]\s*(.*)$/);
  if (rangeDashMatch) {
    const parsedEndClock = parseLeadingClockTime(rangeDashMatch[1]);
    if (parsedEndClock) {
      const afterEndClock = rangeDashMatch[1].slice(parsedEndClock.rawLength);
      if (afterEndClock.length === 0 || /^[\s,:;.\-–—)\]]/.test(afterEndClock)) {
        cleanedSource = afterEndClock;
      }
    }
  }
  const cleanedTitle = cleanedSource.replace(/^[\s,:;\-–—]+/, '').trim();

  return {
    targetDateIso,
    hasExplicitDate: Boolean(explicitDateIso),
    explicitDateIso,
    hours24: clock.hours24,
    minutes: clock.minutes,
    time24,
    displayTime,
    rawScheduleText,
    tokenFromOffset: components.bodyStartOffset,
    tokenToOffset: components.bodyStartOffset + scheduleRawLength,
    title: cleanedTitle || `Reminder (${displayTime})`,
    prefixKind: components.prefixKind,
    checkboxMarker: components.checkboxMarker,
    admonitionSymbol: components.admonitionSymbol,
  };
}

function stableHash(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

/**
 * Extracts all scheduled plaintext reminders from `daily-notes.md` under daily headings.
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

    const normalizedTitle = match.title.trim().toLowerCase().replace(/\s+/g, ' ');
    const dedupeKey = `${match.targetDateIso}|${match.time24}|${stableHash(normalizedTitle)}`;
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
 * Converts a reminder line inside `daily-notes.md` to completed `- [x] `, preserving
 * indentation, bullet/list prefix, admonition, optional date/@time, and body text.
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

  let chosen: ParsedDailyReminder | undefined;

  if (
    typeof target.lineIndex === 'number' &&
    target.lineIndex >= 0 &&
    target.lineIndex < lines.length
  ) {
    const atLine = parsedReminders.find((r) => r.lineIndex === target.lineIndex);
    if (
      atLine &&
      (!target.dedupeKey || atLine.dedupeKey === target.dedupeKey) &&
      (!target.time24 || atLine.time24 === target.time24)
    ) {
      chosen = atLine;
    }
  }

  if (!chosen && target.dedupeKey) {
    chosen = parsedReminders.find((r) => r.dedupeKey === target.dedupeKey);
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

  // Sort longest token first so "@20261129 1300" matches before "@1300"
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
        const tooltip = `Reminder · ${meta.targetDateIso} ${meta.displayTime}`.replace(
          /"/g,
          '&quot;'
        );
        return `${lead}<span class="daily-reminder-token" title="${tooltip}">${token}</span>`;
      });
    })
    .join('');
}
