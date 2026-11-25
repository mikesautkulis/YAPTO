import { AppSettings } from '../types';
import {
  buildDailyNoteHeader,
  buildTimestampEntry,
  formatDateTokens,
  getLocalTodayString,
  parseCalendarIsoFromHeadingTitle,
} from './dateFormatter';
import {
  DEFAULT_ROLLOVER_CHECKBOX_STATES,
  MarkdownCheckboxMarker,
  getEffectiveRolloverMarkerSet,
  matchMarkdownCheckboxLine,
  shouldPreservePastLineOnRollover,
} from './markdownCheckboxes';
import {
  isMarkdownBlankLine,
  normalizeMarkdownBlockLines,
  removeMarkdownLinesCleanly,
  spliceMarkdownLinesCleanly,
} from './markdownPlacement';

export interface DailyDateHeading {
  lineIndex: number; // 0-indexed
  level: number;
  rawHeading: string;
  titleText: string;
  isoDate: string | null;
  isToday: boolean;
  isPast?: boolean;
  isFuture?: boolean;
  uncheckedCount: number;
}

export const DAILY_TEMPLATE_PRESETS = [
  {
    id: 'simple',
    label: 'Simple Bullet',
    template: '-',
  },
  {
    id: 'priorities-log',
    label: 'Priorities & Log',
    template: '### Top Priorities\n\n- [ ]\n\n### Daily Log\n\n-',
  },
  {
    id: 'journal-reflection',
    label: 'Morning / Evening',
    template: '### Focus\n\n- [ ]\n\n### Notes\n\n-\n\n### Reflection\n\n-',
  },
];

export function resolveDailyStarterLine(settings: AppSettings, fallbackOverride?: string): string {
  if (fallbackOverride !== undefined) {
    return fallbackOverride;
  }
  switch (settings.dailyNotesStarterMode ?? 'bullet') {
    case 'checkbox':
      return '- [ ]';
    case 'spaced-bullet':
      return '- ';
    case 'none':
      return '';
    case 'bullet':
    default:
      return '-';
  }
}

function normalizeHeadingComparisonText(text: string): string {
  return text.replace(/\s+/g, ' ').trim().toLowerCase();
}

/**
 * Extracts dated section headings from daily-notes.md along with unchecked `- [ ]` counts.
 */
export function extractDailyDateHeadings(
  content: string,
  settings: AppSettings,
  referenceDate: Date = new Date()
): DailyDateHeading[] {
  if (!content) return [];
  const lines = content.split('\n');
  const todayIso = getLocalTodayString(referenceDate);
  const datePattern = settings.dailyNotesDateFormat || 'YYYY-MM-DD ddd';
  const todayFormatted = normalizeHeadingComparisonText(
    formatDateTokens(referenceDate, datePattern)
  );

  const matchesHeading: {
    lineIndex: number;
    level: number;
    rawHeading: string;
    titleText: string;
    isoDate: string | null;
    isToday: boolean;
    isPast: boolean;
    isFuture: boolean;
  }[] = [];

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    const hMatch = trimmed.match(/^(#{1,6})\s+(.+)$/);
    if (!hMatch) continue;

    const level = hMatch[1].length;
    const titleText = hMatch[2].trim();
    const parsedIso = parseCalendarIsoFromHeadingTitle(titleText, datePattern);
    const normalizedTitle = normalizeHeadingComparisonText(titleText);
    const matchesTodayText = Boolean(todayFormatted) && normalizedTitle === todayFormatted;
    const isDateLike =
      Boolean(parsedIso) ||
      matchesTodayText ||
      /^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec|\d{1,2}\/\d{1,2}\/\d{2,4})/i.test(
        titleText
      );

    if (!isDateLike) continue;

    const isoDate = parsedIso ?? (matchesTodayText ? todayIso : null);
    const isToday = isoDate === todayIso || matchesTodayText;
    const isFuture = Boolean(!isToday && isoDate && isoDate > todayIso);
    const isPast = Boolean(!isToday && isoDate && isoDate < todayIso);
    matchesHeading.push({
      lineIndex: i,
      level,
      rawHeading: trimmed,
      titleText,
      isoDate,
      isToday,
      isPast,
      isFuture,
    });
  }

  const allowedMarkers = getEffectiveRolloverMarkerSet(settings);
  const latestDateBySignature = buildLatestDateBySignatureMap(lines, matchesHeading, todayIso);

  return matchesHeading.map((h, idx) => {
    const nextLineIndex =
      idx + 1 < matchesHeading.length ? matchesHeading[idx + 1].lineIndex : lines.length;
    let uncheckedCount = 0;
    for (let l = h.lineIndex + 1; l < nextLineIndex; l++) {
      if (isRolloverEligibleCheckboxLine(lines[l], allowedMarkers)) {
        if (
          h.isPast &&
          isSuppressedByNewerDailySection(lines[l], h.isoDate, latestDateBySignature)
        ) {
          continue;
        }
        uncheckedCount++;
      }
    }
    return {
      ...h,
      uncheckedCount,
    };
  });
}

function buildLatestDateBySignatureMap(
  lines: string[],
  headings: ReadonlyArray<{ lineIndex: number; isoDate: string | null; isToday: boolean }>,
  todayIso: string
): Map<string, string> {
  const latestDateBySignature = new Map<string, string>();
  for (let hIdx = 0; hIdx < headings.length; hIdx++) {
    const h = headings[hIdx];
    const sectionIso = h.isoDate ?? (h.isToday ? todayIso : null);
    if (!sectionIso) continue;
    const sectionEnd = hIdx + 1 < headings.length ? headings[hIdx + 1].lineIndex : lines.length;
    for (let l = h.lineIndex + 1; l < sectionEnd; l++) {
      const parsed = matchMarkdownCheckboxLine(lines[l]);
      if (!parsed || !parsed.body.trim()) continue;
      const sig = normalizeRolloverTaskSignature(lines[l]);
      if (!sig) continue;
      const existingLatest = latestDateBySignature.get(sig);
      if (!existingLatest || sectionIso > existingLatest) {
        latestDateBySignature.set(sig, sectionIso);
      }
    }
  }
  return latestDateBySignature;
}

function isSuppressedByNewerDailySection(
  line: string,
  sourceIsoDate: string | null,
  latestDateBySignature: Map<string, string>
): boolean {
  if (!sourceIsoDate) return false;
  const sig = normalizeRolloverTaskSignature(line);
  if (!sig) return false;
  const latestIso = latestDateBySignature.get(sig);
  return Boolean(latestIso && latestIso > sourceIsoDate);
}

const DEFAULT_ROLLOVER_MARKER_SET = new Set<MarkdownCheckboxMarker>(
  DEFAULT_ROLLOVER_CHECKBOX_STATES
);

export function isRolloverEligibleCheckboxLine(
  line: string,
  allowedMarkers: Set<MarkdownCheckboxMarker> = DEFAULT_ROLLOVER_MARKER_SET
): boolean {
  const parsed = matchMarkdownCheckboxLine(line);
  return Boolean(parsed && parsed.body.trim().length > 0 && allowedMarkers.has(parsed.marker));
}

export function formatRolloverLineForToday(
  line: string,
  targetMode: 'unchecked' | 'unchanged' = 'unchecked'
): string {
  const trimmed = line.trim();
  if (targetMode === 'unchanged') {
    return trimmed;
  }
  const parsed = matchMarkdownCheckboxLine(trimmed);
  if (!parsed) return trimmed;
  const sep = parsed.separator || (parsed.body ? ' ' : '');
  return `${parsed.listPrefix}[ ]${sep}${parsed.body}`;
}

export function normalizeRolloverLineToUnchecked(line: string): string {
  return formatRolloverLineForToday(line, 'unchecked');
}

/**
 * Finds the existing heading for today anywhere in daily-notes.md regardless of
 * heading level (#..######), weekday suffix, or date format variation.
 */
export function findTodayDailyHeading(
  content: string,
  settings: AppSettings,
  referenceDate: Date = new Date()
): DailyDateHeading | undefined {
  const headings = extractDailyDateHeadings(content, settings, referenceDate);
  return headings.find((h) => h.isToday);
}

/**
 * Finds an existing heading matching a specific YYYY-MM-DD calendar date in daily-notes.md.
 */
export function findDailyHeadingForIsoDate(
  content: string,
  targetIsoDate: string,
  settings: AppSettings
): DailyDateHeading | undefined {
  const [y, m, d] = targetIsoDate.split('-').map(Number);
  const targetDate = y && m && d ? new Date(y, m - 1, d, 12, 0, 0) : new Date();
  const datePattern = settings.dailyNotesDateFormat || 'YYYY-MM-DD ddd';
  const formattedTarget = normalizeHeadingComparisonText(formatDateTokens(targetDate, datePattern));
  const headings = extractDailyDateHeadings(content, settings);
  return headings.find(
    (h) =>
      h.isoDate === targetIsoDate || normalizeHeadingComparisonText(h.titleText) === formattedTarget
  );
}

/**
 * Returns true if at least one future-dated heading (YYYY-MM-DD > today) appears above
 * an existing heading for today's date in daily-notes.md.
 */
export function hasFutureDatesAboveToday(
  content: string,
  settings: AppSettings,
  referenceDate: Date = new Date()
): boolean {
  const headings = extractDailyDateHeadings(content, settings, referenceDate);
  const todayHeading = headings.find((h) => h.isToday);
  if (!todayHeading) return false;
  return headings.some((h) => h.lineIndex < todayHeading.lineIndex && Boolean(h.isFuture));
}

/**
 * Builds the default initial body when creating a new daily note section.
 */
export function buildDailyTemplateBody(
  date: Date,
  settings: AppSettings,
  fallbackBody?: string
): string {
  const dateHeaderLevel = settings.dailyNotesHeaderLevel || 2;
  const timestampLevel = Math.min(6, dateHeaderLevel + 1);
  const timestampLine = settings.dailyNotesIncludeTimestamp
    ? buildTimestampEntry(date, settings.dailyNotesTimeFormat, timestampLevel)
    : '';

  const customTemplate = (settings.dailyNotesTemplate || '').trim();
  if (customTemplate) {
    const dateStr = formatDateTokens(date, settings.dailyNotesDateFormat || 'YYYY-MM-DD ddd');
    const timeStr = formatDateTokens(date, settings.dailyNotesTimeFormat);
    const rendered = customTemplate
      .replace(/\{\{date\}\}/gi, dateStr)
      .replace(/\{\{time\}\}/gi, timeStr);
    const rawLines = timestampLine
      ? [timestampLine, '', ...rendered.split('\n')]
      : rendered.split('\n');
    return normalizeMarkdownBlockLines(rawLines).join('\n');
  }

  const starterLine = resolveDailyStarterLine(settings, fallbackBody);
  const rawLines: string[] = [];
  if (timestampLine) {
    rawLines.push(timestampLine);
  }
  if (starterLine) {
    rawLines.push(starterLine);
  }
  if (rawLines.length === 0) {
    return '';
  }

  return normalizeMarkdownBlockLines(rawLines, {
    preserveTrailingSpaceOnLastLine: starterLine === '- ',
  }).join('\n');
}

/**
 * Ensures a specific date heading (today or any selected YYYY-MM-DD) exists in daily-notes.md.
 * Never adds a duplicate heading if the target date already exists anywhere in the file
 * (including below future-dated headings).
 */
export function ensureDailyHeadingForDate(
  content: string,
  targetIsoDate: string,
  settings: AppSettings
): { updatedContent: string; created: boolean; headingTitle: string; prependedLines?: number } {
  const [y, m, d] = targetIsoDate.split('-').map(Number);
  const targetDate = y && m && d ? new Date(y, m - 1, d, 12, 0, 0) : new Date();
  const headerLevel = settings.dailyNotesHeaderLevel || 2;
  const heading = buildDailyNoteHeader(
    targetDate,
    settings.dailyNotesDateFormat || 'YYYY-MM-DD ddd',
    headerLevel
  );
  const headingTitle = heading.replace(/^#{1,6}\s+/, '').trim();

  const existingHeading = findDailyHeadingForIsoDate(content, targetIsoDate, settings);
  if (existingHeading) {
    return { updatedContent: content, created: false, headingTitle: existingHeading.titleText };
  }

  const normalizedTargetHeading = normalizeHeadingComparisonText(heading);
  const lines = content ? content.split('\n') : [];
  const exists = lines.some((l) => {
    const t = normalizeHeadingComparisonText(l);
    return t === normalizedTargetHeading || (t.startsWith('#') && t.includes(targetIsoDate));
  });

  if (exists) {
    return { updatedContent: content, created: false, headingTitle };
  }

  const body = buildDailyTemplateBody(targetDate, settings);
  const sectionText = body ? `${heading}\n\n${body}` : heading;
  const trimmed = content.trim();

  if (settings.dailyNotesInsertPosition === 'prepend') {
    const prefix = `${sectionText}\n\n`;
    const updatedContent = trimmed ? `${prefix}${trimmed}\n` : `${sectionText}\n`;
    return {
      updatedContent,
      created: true,
      headingTitle,
      prependedLines: trimmed ? prefix.split('\n').length - 1 : 0,
    };
  }

  const updatedContent = trimmed ? `${trimmed}\n\n${sectionText}\n` : `${sectionText}\n`;
  return { updatedContent, created: true, headingTitle };
}

/**
 * Rolls over unchecked (`- [ ] ...`) tasks from the most recent confirmed past date section into today's section.
 */
export function rolloverUnfinishedDailyTasks(
  content: string,
  settings: AppSettings,
  referenceDate: Date = new Date()
): { updatedContent: string; movedCount: number; sourceHeadingTitle: string | null } {
  const headings = extractDailyDateHeadings(content, settings, referenceDate);
  if (headings.length < 2) {
    return { updatedContent: content, movedCount: 0, sourceHeadingTitle: null };
  }

  const todayIdx = headings.findIndex((h) => h.isToday);
  if (todayIdx === -1) {
    return { updatedContent: content, movedCount: 0, sourceHeadingTitle: null };
  }

  // Pick the nearest confirmed past date heading that actually contains unchecked tasks
  const candidates = headings
    .map((h, idx) => ({ h, idx }))
    .filter(({ h, idx }) => idx !== todayIdx && Boolean(h.isPast) && h.uncheckedCount > 0)
    .sort((a, b) => {
      if (a.h.isoDate && b.h.isoDate) {
        return b.h.isoDate.localeCompare(a.h.isoDate);
      }
      return Math.abs(a.idx - todayIdx) - Math.abs(b.idx - todayIdx);
    });

  if (candidates.length === 0) {
    return { updatedContent: content, movedCount: 0, sourceHeadingTitle: null };
  }

  const source = candidates[0];
  const lines = content.split('\n');
  const sourceStart = source.h.lineIndex;
  const sourceEnd =
    source.idx + 1 < headings.length ? headings[source.idx + 1].lineIndex : lines.length;

  const todayHeading = headings[todayIdx];
  const todayStart = todayHeading.lineIndex;
  const todayEnd = todayIdx + 1 < headings.length ? headings[todayIdx + 1].lineIndex : lines.length;
  const existingTodaySignatures = new Set(
    lines
      .slice(todayStart + 1, todayEnd)
      .map((l) => normalizeRolloverTaskSignature(l))
      .filter(Boolean)
  );

  const allowedMarkers = getEffectiveRolloverMarkerSet(settings);
  const targetMode = settings.rolloverTargetStateMode ?? 'unchecked';
  const latestDateBySignature = buildLatestDateBySignatureMap(
    lines,
    headings,
    getLocalTodayString(referenceDate)
  );
  const extractedTasks: string[] = [];
  const lineIndicesToRemove = new Set<number>();

  for (let i = sourceStart + 1; i < sourceEnd; i++) {
    const line = lines[i];
    const parsed = matchMarkdownCheckboxLine(line);
    if (
      parsed &&
      parsed.body.trim().length > 0 &&
      allowedMarkers.has(parsed.marker) &&
      !isSuppressedByNewerDailySection(line, source.h.isoDate, latestDateBySignature)
    ) {
      const sig = normalizeRolloverTaskSignature(line);
      if (sig && !existingTodaySignatures.has(sig)) {
        existingTodaySignatures.add(sig);
        extractedTasks.push(formatRolloverLineForToday(line, targetMode));
      }
      if (!shouldPreservePastLineOnRollover(parsed.marker)) {
        lineIndicesToRemove.add(i);
      }
    }
  }

  if (extractedTasks.length === 0) {
    return { updatedContent: content, movedCount: 0, sourceHeadingTitle: source.h.titleText };
  }

  // Remove past tasks cleanly first, then splice into Today with local MD022/MD032/MD012 boundaries
  const hadTrailingNewline = content.endsWith('\n');
  const workingLines = hadTrailingNewline ? lines.slice(0, -1) : [...lines];
  const afterRemovalLines = removeMarkdownLinesCleanly(workingLines, lineIndicesToRemove);

  const afterHeadings = extractDailyDateHeadings(
    afterRemovalLines.join('\n'),
    settings,
    referenceDate
  );
  const nextTodayIdx = afterHeadings.findIndex((h) => h.isToday);
  if (nextTodayIdx === -1) {
    return { updatedContent: content, movedCount: 0, sourceHeadingTitle: source.h.titleText };
  }

  const nextTodayStart = afterHeadings[nextTodayIdx].lineIndex;
  const nextTodayEnd =
    nextTodayIdx + 1 < afterHeadings.length
      ? afterHeadings[nextTodayIdx + 1].lineIndex
      : afterRemovalLines.length;

  let insertAtTodayLine = nextTodayStart + 1;
  while (
    insertAtTodayLine < nextTodayEnd &&
    isMarkdownBlankLine(afterRemovalLines[insertAtTodayLine])
  ) {
    insertAtTodayLine++;
  }
  if (
    insertAtTodayLine < nextTodayEnd &&
    /^#{3,6}\s+/.test(afterRemovalLines[insertAtTodayLine].trim())
  ) {
    insertAtTodayLine++;
    while (
      insertAtTodayLine < nextTodayEnd &&
      isMarkdownBlankLine(afterRemovalLines[insertAtTodayLine])
    ) {
      insertAtTodayLine++;
    }
  }

  // If Today's section only has an empty starter bullet placeholder, replace it cleanly
  if (
    insertAtTodayLine < nextTodayEnd &&
    /^[-*+](?:\s+\[\s*\])?\s*$/.test(afterRemovalLines[insertAtTodayLine].trim()) &&
    afterRemovalLines
      .slice(insertAtTodayLine + 1, nextTodayEnd)
      .every((l) => isMarkdownBlankLine(l))
  ) {
    afterRemovalLines.splice(insertAtTodayLine, 1);
  }

  const finalLines = spliceMarkdownLinesCleanly(
    afterRemovalLines,
    insertAtTodayLine,
    extractedTasks
  );
  const joined = finalLines.join('\n');

  return {
    updatedContent: joined ? (hadTrailingNewline ? `${joined}\n` : `${joined}\n`) : '',
    movedCount: extractedTasks.length,
    sourceHeadingTitle: source.h.titleText,
  };
}

export interface RolloverCandidate {
  id: string;
  lineIndex: number;
  rawLine: string;
  displayText: string;
  signature: string;
  marker: MarkdownCheckboxMarker;
  isDeferred: boolean;
  isInProgress: boolean;
  sourceIsoDate: string | null;
  sourceHeadingTitle: string;
  isIgnored: boolean;
}

export function normalizeRolloverTaskSignature(taskLine: string): string {
  const parsed = matchMarkdownCheckboxLine(taskLine);
  if (parsed) {
    return parsed.body.replace(/\s+/g, ' ').trim().toLowerCase();
  }
  return taskLine
    .replace(/^\s*(?:[-*+]|\d+[.)])\s+\[[^\]]*\]\s*/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * Extracts tasks matching the user's configured rollover checkbox states across confirmed
 * past date headings in daily-notes.md, excluding Today, future-dated sections, unparsed headings,
 * and historical entries already carried into a newer date section.
 */
export function extractRolloverCandidates(
  content: string,
  settings: AppSettings,
  ignoredSignatures: string[] = [],
  referenceDate: Date = new Date()
): RolloverCandidate[] {
  const headings = extractDailyDateHeadings(content, settings, referenceDate);
  if (headings.length === 0) return [];

  const allowedMarkers = getEffectiveRolloverMarkerSet(settings);
  if (allowedMarkers.size === 0) return [];

  const lines = content.split('\n');
  const todayIso = getLocalTodayString(referenceDate);
  const latestDateBySignature = buildLatestDateBySignatureMap(lines, headings, todayIso);
  const todayIdx = headings.findIndex((h) => h.isToday);
  const existingTodaySignatures = new Set<string>();
  if (todayIdx !== -1) {
    const todayStart = headings[todayIdx].lineIndex;
    const todayEnd =
      todayIdx + 1 < headings.length ? headings[todayIdx + 1].lineIndex : lines.length;
    for (let i = todayStart + 1; i < todayEnd; i++) {
      const sig = normalizeRolloverTaskSignature(lines[i]);
      if (sig) existingTodaySignatures.add(sig);
    }
  }

  const ignoredSet = new Set(ignoredSignatures.map((s) => s.trim().toLowerCase()).filter(Boolean));
  const candidates: RolloverCandidate[] = [];

  for (let hIdx = 0; hIdx < headings.length; hIdx++) {
    const h = headings[hIdx];
    if (!h.isPast) continue;

    const sectionEnd = hIdx + 1 < headings.length ? headings[hIdx + 1].lineIndex : lines.length;
    for (let i = h.lineIndex + 1; i < sectionEnd; i++) {
      const line = lines[i];
      const parsed = matchMarkdownCheckboxLine(line);
      if (!parsed || !parsed.body.trim() || !allowedMarkers.has(parsed.marker)) continue;

      const trimmed = line.trim();
      const displayText = parsed.body.trim();
      const signature = normalizeRolloverTaskSignature(trimmed);
      if (
        !signature ||
        existingTodaySignatures.has(signature) ||
        isSuppressedByNewerDailySection(line, h.isoDate, latestDateBySignature)
      ) {
        continue;
      }

      candidates.push({
        id: `${i}:${signature}`,
        lineIndex: i,
        rawLine: trimmed,
        displayText,
        signature,
        marker: parsed.marker,
        isDeferred: parsed.marker === '>',
        isInProgress: parsed.marker === '/',
        sourceIsoDate: h.isoDate,
        sourceHeadingTitle: h.titleText,
        isIgnored: ignoredSet.has(signature),
      });
    }
  }

  return candidates;
}

/**
 * Moves specifically selected unchecked tasks from previous date sections into Today's section,
 * creating Today's heading first if absent.
 */
export function rolloverSelectedDailyTasks(
  content: string,
  settings: AppSettings,
  selectedLineIndices: number[],
  referenceDate: Date = new Date()
): { updatedContent: string; movedCount: number } {
  const selectedSet = new Set(selectedLineIndices);
  if (selectedSet.size === 0) {
    return { updatedContent: content, movedCount: 0 };
  }

  const todayIso = getLocalTodayString(referenceDate);
  const ensured = ensureDailyHeadingForDate(content, todayIso, settings);
  const workingContent = ensured.updatedContent;

  // Remap selected line indices if ensuring Today prepended lines before existing content
  const workingLines = workingContent.split('\n');
  let shift = 0;
  if (ensured.created && typeof ensured.prependedLines === 'number' && ensured.prependedLines > 0) {
    const leadingTrimmedChars = content.length - content.trimStart().length;
    const removedLeadingLines = content.slice(0, leadingTrimmedChars).split('\n').length - 1;
    shift = ensured.prependedLines - removedLeadingLines;
  }

  const headings = extractDailyDateHeadings(workingContent, settings, referenceDate);
  const todayIdx = headings.findIndex((h) => h.isToday);
  if (todayIdx === -1) {
    return { updatedContent: content, movedCount: 0 };
  }

  // Only allow moving unchecked tasks from confirmed past date sections
  const pastLineIndices = new Set<number>();
  for (let hIdx = 0; hIdx < headings.length; hIdx++) {
    const h = headings[hIdx];
    if (!h.isPast) continue;
    const sectionEnd =
      hIdx + 1 < headings.length ? headings[hIdx + 1].lineIndex : workingLines.length;
    for (let i = h.lineIndex + 1; i < sectionEnd; i++) {
      pastLineIndices.add(i);
    }
  }

  const allowedMarkers = getEffectiveRolloverMarkerSet(settings);
  const targetMode = settings.rolloverTargetStateMode ?? 'unchecked';

  const adjustedSelectedSet = new Set<number>();
  for (const idx of selectedSet) {
    const targetIdx = idx + shift;
    if (
      targetIdx >= 0 &&
      targetIdx < workingLines.length &&
      pastLineIndices.has(targetIdx) &&
      isRolloverEligibleCheckboxLine(workingLines[targetIdx], allowedMarkers)
    ) {
      adjustedSelectedSet.add(targetIdx);
    }
  }

  if (adjustedSelectedSet.size === 0) {
    return { updatedContent: content, movedCount: 0 };
  }

  const todayStart = headings[todayIdx].lineIndex;
  const todayEnd =
    todayIdx + 1 < headings.length ? headings[todayIdx + 1].lineIndex : workingLines.length;

  const existingTodaySignatures = new Set(
    workingLines
      .slice(todayStart + 1, todayEnd)
      .map((l) => normalizeRolloverTaskSignature(l))
      .filter(Boolean)
  );

  const tasksToInsert: string[] = [];
  const lineIndicesToRemove = new Set<number>();
  for (const idx of Array.from(adjustedSelectedSet).sort((a, b) => a - b)) {
    const rawLine = workingLines[idx];
    const trimmed = rawLine.trim();
    const parsed = matchMarkdownCheckboxLine(rawLine);
    const sig = normalizeRolloverTaskSignature(trimmed);
    if (sig && !existingTodaySignatures.has(sig)) {
      existingTodaySignatures.add(sig);
      tasksToInsert.push(formatRolloverLineForToday(trimmed, targetMode));
    }
    if (parsed && !shouldPreservePastLineOnRollover(parsed.marker)) {
      lineIndicesToRemove.add(idx);
    }
  }

  if (tasksToInsert.length === 0) {
    return { updatedContent: content, movedCount: 0 };
  }

  const rawWorkingLines = workingContent.split('\n');
  const workingHasTrailingNewline = workingContent.endsWith('\n');
  const trimmedWorkingLines = workingHasTrailingNewline
    ? rawWorkingLines.slice(0, -1)
    : [...rawWorkingLines];

  const afterRemovalLines = removeMarkdownLinesCleanly(trimmedWorkingLines, lineIndicesToRemove);
  const afterHeadings = extractDailyDateHeadings(
    afterRemovalLines.join('\n'),
    settings,
    referenceDate
  );
  const nextTodayIdx = afterHeadings.findIndex((h) => h.isToday);
  if (nextTodayIdx === -1) {
    return { updatedContent: content, movedCount: 0 };
  }

  const nextTodayStart = afterHeadings[nextTodayIdx].lineIndex;
  const nextTodayEnd =
    nextTodayIdx + 1 < afterHeadings.length
      ? afterHeadings[nextTodayIdx + 1].lineIndex
      : afterRemovalLines.length;

  let insertAtTodayLine = nextTodayStart + 1;
  while (
    insertAtTodayLine < nextTodayEnd &&
    isMarkdownBlankLine(afterRemovalLines[insertAtTodayLine])
  ) {
    insertAtTodayLine++;
  }
  if (
    insertAtTodayLine < nextTodayEnd &&
    /^#{3,6}\s+/.test(afterRemovalLines[insertAtTodayLine].trim())
  ) {
    insertAtTodayLine++;
    while (
      insertAtTodayLine < nextTodayEnd &&
      isMarkdownBlankLine(afterRemovalLines[insertAtTodayLine])
    ) {
      insertAtTodayLine++;
    }
  }

  // If Today's section only has an empty starter bullet placeholder, replace it cleanly
  if (
    insertAtTodayLine < nextTodayEnd &&
    /^[-*+](?:\s+\[\s*\])?\s*$/.test(afterRemovalLines[insertAtTodayLine].trim()) &&
    afterRemovalLines
      .slice(insertAtTodayLine + 1, nextTodayEnd)
      .every((l) => isMarkdownBlankLine(l))
  ) {
    afterRemovalLines.splice(insertAtTodayLine, 1);
  }

  const finalLines = spliceMarkdownLinesCleanly(
    afterRemovalLines,
    insertAtTodayLine,
    tasksToInsert
  );
  const joined = finalLines.join('\n');

  return {
    updatedContent: joined ? `${joined}\n` : '',
    movedCount: tasksToInsert.length,
  };
}

export interface SelectedDailyTaskItem {
  lineIndex: number;
  displayText: string;
  sourceIsoDate: string | null;
}

/**
 * Extracts selected unchecked (`- [ ] ...`) lines from confirmed past daily sections alongside
 * their section's ISO date and removes them from daily-notes.md content.
 */
export function extractSelectedDailyTasksWithDates(
  content: string,
  settings: AppSettings,
  selectedLineIndices: number[],
  referenceDate: Date = new Date()
): { updatedDailyContent: string; tasks: SelectedDailyTaskItem[]; preservedSignatures: string[] } {
  const selectedSet = new Set(selectedLineIndices);
  if (selectedSet.size === 0 || !content) {
    return { updatedDailyContent: content, tasks: [], preservedSignatures: [] };
  }

  const lines = content.split('\n');
  const headings = extractDailyDateHeadings(content, settings, referenceDate);

  // Build line -> confirmed past section isoDate map (excludes today, future, and unparsed sections)
  const lineIsoDateMap = new Map<number, string>();
  for (let hIdx = 0; hIdx < headings.length; hIdx++) {
    const h = headings[hIdx];
    if (!h.isPast || !h.isoDate) continue;
    const sectionEnd = hIdx + 1 < headings.length ? headings[hIdx + 1].lineIndex : lines.length;
    for (let i = h.lineIndex + 1; i < sectionEnd; i++) {
      lineIsoDateMap.set(i, h.isoDate);
    }
  }

  const allowedMarkers = getEffectiveRolloverMarkerSet(settings);
  const tasks: SelectedDailyTaskItem[] = [];
  const validIndicesToRemove = new Set<number>();
  const preservedSignatures: string[] = [];

  for (const idx of Array.from(selectedSet).sort((a, b) => a - b)) {
    if (idx < 0 || idx >= lines.length) continue;
    const sourceIsoDate = lineIsoDateMap.get(idx);
    if (!sourceIsoDate) continue;
    const raw = lines[idx];
    const parsed = matchMarkdownCheckboxLine(raw);
    if (!parsed || !parsed.body.trim() || !allowedMarkers.has(parsed.marker)) continue;

    const displayText = parsed.body.trim();
    if (!displayText) continue;

    tasks.push({
      lineIndex: idx,
      displayText,
      sourceIsoDate,
    });

    if (shouldPreservePastLineOnRollover(parsed.marker)) {
      const sig = normalizeRolloverTaskSignature(raw);
      if (sig) preservedSignatures.push(sig);
    } else {
      validIndicesToRemove.add(idx);
    }
  }

  if (tasks.length === 0) {
    return { updatedDailyContent: content, tasks: [], preservedSignatures: [] };
  }

  if (validIndicesToRemove.size === 0) {
    return {
      updatedDailyContent: content,
      tasks,
      preservedSignatures: Array.from(new Set(preservedSignatures)),
    };
  }

  const hadTrailingNewline = content.endsWith('\n');
  const bodyLines = hadTrailingNewline ? lines.slice(0, -1) : [...lines];
  const remainingLines = removeMarkdownLinesCleanly(bodyLines, validIndicesToRemove);
  const joined = remainingLines.join('\n');
  return {
    updatedDailyContent: joined ? (hadTrailingNewline ? `${joined}\n` : joined) : '',
    tasks,
    preservedSignatures: Array.from(new Set(preservedSignatures)),
  };
}

export interface EmptyDailySection {
  headingTitle: string;
  isoDate: string | null;
  startLineIndex: number;
  endLineIndex: number;
}

const PRESET_TEMPLATE_HEADINGS = new Set([
  'top priorities',
  'daily log',
  'focus',
  'notes',
  'reflection',
]);

function escapeRegexLiteral(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildCustomTemplateHeadingMatchers(template?: string): RegExp[] {
  if (!template || !template.trim()) return [];
  const matchers: RegExp[] = [];
  for (const rawLine of template.split('\n')) {
    const m = rawLine.trim().match(/^#{1,6}\s+(.+)$/);
    if (!m) continue;
    const headingBody = m[1].trim();
    if (!headingBody) continue;
    // Allow {{date}} / {{time}} placeholders in custom templates to match any rendered date/time string
    const pattern = headingBody
      .split(/(\{\{date\}\}|\{\{time\}\})/gi)
      .map((part) => (/^\{\{(?:date|time)\}\}$/i.test(part) ? '.+' : escapeRegexLiteral(part)))
      .join('');
    matchers.push(new RegExp(`^${pattern}$`, 'i'));
  }
  return matchers;
}

function isUnusedTemplateSubheadingLine(trimmedLine: string, customMatchers: RegExp[]): boolean {
  const hMatch = trimmedLine.match(/^#{2,6}\s+(.+)$/);
  if (!hMatch) return false;
  const headingTitle = hMatch[1].trim();
  if (!headingTitle) return true;

  // Built-in template preset headings
  if (PRESET_TEMPLATE_HEADINGS.has(headingTitle.toLowerCase())) {
    return true;
  }

  // Timestamp subheadings generated by dailyNotesIncludeTimestamp (e.g., "09:30 AM", "14:05", "09:30:12 AM")
  if (/^\d{1,2}:\d{2}(?::\d{2})?(?:\s*[APap][Mm])?$/.test(headingTitle)) {
    return true;
  }

  // User-configured custom daily template headings
  if (customMatchers.some((re) => re.test(headingTitle))) {
    return true;
  }

  return false;
}

/**
 * Finds all past (non-today) daily sections in daily-notes.md that contain no substantive content
 * (only blank lines, empty bullets, empty checkboxes, or unused template/timestamp subheadings).
 */
export function findEmptyDailySections(
  content: string,
  settings: AppSettings
): EmptyDailySection[] {
  if (!content) return [];
  const headings = extractDailyDateHeadings(content, settings);
  if (headings.length === 0) return [];

  const lines = content.split('\n');
  const customMatchers = buildCustomTemplateHeadingMatchers(settings.dailyNotesTemplate);
  const emptySections: EmptyDailySection[] = [];

  for (let hIdx = 0; hIdx < headings.length; hIdx++) {
    const h = headings[hIdx];
    if (h.isToday) continue;

    const sectionEnd = hIdx + 1 < headings.length ? headings[hIdx + 1].lineIndex : lines.length;
    let hasSubstance = false;

    for (let l = h.lineIndex + 1; l < sectionEnd; l++) {
      const trimmed = lines[l].trim();
      if (!trimmed) continue;

      const isEmptyBullet = /^([-*+]|\d+[.)])\s*$/.test(trimmed);
      const isEmptyCheckbox = /^([-*+]|\d+[.)])\s*\[\s*\]\s*$/.test(trimmed);
      const isTemplateHeading = isUnusedTemplateSubheadingLine(trimmed, customMatchers);

      if (!isEmptyBullet && !isEmptyCheckbox && !isTemplateHeading) {
        hasSubstance = true;
        break;
      }
    }

    if (!hasSubstance) {
      emptySections.push({
        headingTitle: h.titleText,
        isoDate: h.isoDate,
        startLineIndex: h.lineIndex,
        endLineIndex: sectionEnd,
      });
    }
  }

  return emptySections;
}

/**
 * Removes all empty past daily sections from daily-notes.md while keeping today's entry
 * and normalizing redundant blank lines around removed section boundaries.
 */
export function purgeEmptyDailySections(
  content: string,
  settings: AppSettings
): {
  updatedContent: string;
  purgedCount: number;
  purgedTitles: string[];
} {
  const emptySections = findEmptyDailySections(content, settings);
  if (emptySections.length === 0) {
    return { updatedContent: content, purgedCount: 0, purgedTitles: [] };
  }

  const lines = content.split('\n');
  const hadTrailingNewline = content.endsWith('\n');
  const skipLineIndices = new Set<number>();

  for (const sec of emptySections) {
    for (let i = sec.startLineIndex; i < sec.endLineIndex; i++) {
      skipLineIndices.add(i);
    }
  }

  // Reconstruct remaining lines while preventing duplicate blank lines across removed section splices
  const resultLines: string[] = [];
  let crossedDeletedGap = false;

  for (let i = 0; i < lines.length; i++) {
    if (skipLineIndices.has(i)) {
      crossedDeletedGap = true;
      continue;
    }

    const line = lines[i];
    const isBlank = line.trim() === '';

    if (crossedDeletedGap && isBlank) {
      // Avoid leading blank lines if everything before this blank line was deleted,
      // and avoid double blank lines if the previous kept line was already blank
      if (resultLines.length === 0 || resultLines[resultLines.length - 1].trim() === '') {
        continue;
      }
    }

    resultLines.push(line);
    if (!isBlank) {
      crossedDeletedGap = false;
    }
  }

  // Trim excess trailing blank lines created if tail sections were purged
  while (resultLines.length > 0 && resultLines[resultLines.length - 1].trim() === '') {
    resultLines.pop();
  }

  const joined = resultLines.join('\n');
  const updatedContent = joined ? (hadTrailingNewline ? `${joined}\n` : joined) : '';

  return {
    updatedContent,
    purgedCount: emptySections.length,
    purgedTitles: emptySections.map((s) => s.headingTitle),
  };
}
