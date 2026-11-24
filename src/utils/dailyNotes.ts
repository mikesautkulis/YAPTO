import { AppSettings } from '../types';
import {
  buildDailyNoteHeader,
  buildTimestampEntry,
  formatDateTokens,
  getLocalTodayString,
  parseCalendarIsoFromHeadingTitle,
} from './dateFormatter';

export interface DailyDateHeading {
  lineIndex: number; // 0-indexed
  level: number;
  rawHeading: string;
  titleText: string;
  isoDate: string | null;
  isToday: boolean;
  isFuture?: boolean;
  uncheckedCount: number;
}

export const DAILY_TEMPLATE_PRESETS = [
  {
    id: 'simple',
    label: 'Simple Bullet',
    template: '- ',
  },
  {
    id: 'priorities-log',
    label: 'Priorities & Log',
    template: '### Top Priorities\n- [ ] \n\n### Daily Log\n- ',
  },
  {
    id: 'journal-reflection',
    label: 'Morning / Evening',
    template: '### Focus\n- [ ] \n\n### Notes\n- \n\n### Reflection\n- ',
  },
];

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
    const isFuture = Boolean(isoDate && isoDate > todayIso);
    matchesHeading.push({
      lineIndex: i,
      level,
      rawHeading: trimmed,
      titleText,
      isoDate,
      isToday,
      isFuture,
    });
  }

  return matchesHeading.map((h, idx) => {
    const nextLineIndex =
      idx + 1 < matchesHeading.length ? matchesHeading[idx + 1].lineIndex : lines.length;
    let uncheckedCount = 0;
    for (let l = h.lineIndex + 1; l < nextLineIndex; l++) {
      if (/^\s*[-*+]\s+\[\s\]\s+\S/.test(lines[l])) {
        uncheckedCount++;
      }
    }
    return {
      ...h,
      uncheckedCount,
    };
  });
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
  fallbackBody: string = '- '
): string {
  const dateHeaderLevel = settings.dailyNotesHeaderLevel || 2;
  const timestampLevel = Math.min(6, dateHeaderLevel + 1);
  const timestampPart = settings.dailyNotesIncludeTimestamp
    ? `${buildTimestampEntry(date, settings.dailyNotesTimeFormat, timestampLevel)}\n`
    : '';

  const customTemplate = (settings.dailyNotesTemplate || '').trim();
  if (customTemplate) {
    const dateStr = formatDateTokens(date, settings.dailyNotesDateFormat || 'YYYY-MM-DD ddd');
    const timeStr = formatDateTokens(date, settings.dailyNotesTimeFormat);
    const rendered = customTemplate
      .replace(/\{\{date\}\}/gi, dateStr)
      .replace(/\{\{time\}\}/gi, timeStr);
    return `${timestampPart}${rendered}`;
  }

  return `${timestampPart}${fallbackBody}`;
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
  if (settings.dailyNotesInsertPosition === 'prepend') {
    const trimmed = content.trim();
    const prefix = `${heading}\n${body}\n\n`;
    const updatedContent = trimmed ? `${prefix}${trimmed}\n` : `${heading}\n${body}\n`;
    return {
      updatedContent,
      created: true,
      headingTitle,
      prependedLines: trimmed ? prefix.split('\n').length - 1 : 0,
    };
  }

  const trimmed = content.trim();
  const updatedContent = trimmed ? `${trimmed}\n\n${heading}\n${body}\n` : `${heading}\n${body}\n`;
  return { updatedContent, created: true, headingTitle };
}

/**
 * Rolls over unchecked (`- [ ] ...`) tasks from the most recent previous date section into today's section.
 */
export function rolloverUnfinishedDailyTasks(
  content: string,
  settings: AppSettings
): { updatedContent: string; movedCount: number; sourceHeadingTitle: string | null } {
  const headings = extractDailyDateHeadings(content, settings);
  if (headings.length < 2) {
    return { updatedContent: content, movedCount: 0, sourceHeadingTitle: null };
  }

  const todayIdx = headings.findIndex((h) => h.isToday);
  if (todayIdx === -1) {
    return { updatedContent: content, movedCount: 0, sourceHeadingTitle: null };
  }

  // Pick the nearest non-today date heading that actually contains unchecked tasks
  // Prefer adjacent past sections first (todayIdx + 1 in prepend mode, or todayIdx - 1 in append mode)
  const candidates = headings
    .map((h, idx) => ({ h, idx }))
    .filter(({ h, idx }) => idx !== todayIdx && h.uncheckedCount > 0)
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
  const existingTodayTasks = new Set(
    lines.slice(todayStart + 1, todayEnd).map((l) => l.trim().toLowerCase())
  );

  const extractedTasks: string[] = [];
  const lineIndicesToRemove = new Set<number>();

  for (let i = sourceStart + 1; i < sourceEnd; i++) {
    const line = lines[i];
    if (/^\s*[-*+]\s+\[\s\]\s+\S/.test(line)) {
      const normalized = line.trim().toLowerCase();
      if (!existingTodayTasks.has(normalized)) {
        extractedTasks.push(line.trim());
      }
      lineIndicesToRemove.add(i);
    }
  }

  if (extractedTasks.length === 0) {
    return { updatedContent: content, movedCount: 0, sourceHeadingTitle: source.h.titleText };
  }

  // Insert extracted tasks right below today's heading (or after today's template header/timestamp)
  const updatedLines: string[] = [];
  let insertAtTodayLine = todayStart + 1;
  // Skip immediate blank or timestamp subheading right under today's heading
  if (insertAtTodayLine < todayEnd && /^###\s+/.test(lines[insertAtTodayLine].trim())) {
    insertAtTodayLine++;
  }

  for (let i = 0; i < lines.length; i++) {
    if (i === insertAtTodayLine) {
      updatedLines.push(...extractedTasks);
    }
    if (!lineIndicesToRemove.has(i)) {
      updatedLines.push(lines[i]);
    }
  }

  if (insertAtTodayLine >= lines.length) {
    updatedLines.push(...extractedTasks);
  }

  return {
    updatedContent: updatedLines.join('\n'),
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
  sourceIsoDate: string | null;
  sourceHeadingTitle: string;
  isIgnored: boolean;
}

export function normalizeRolloverTaskSignature(taskLine: string): string {
  return taskLine
    .replace(/^\s*[-*+]\s+\[\s*[xX ]?\s*\]\s*/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * Extracts unchecked (`- [ ] ...`) tasks across all non-today date headings in daily-notes.md,
 * omitting tasks already present under Today and annotating ignored signatures.
 */
export function extractRolloverCandidates(
  content: string,
  settings: AppSettings,
  ignoredSignatures: string[] = []
): RolloverCandidate[] {
  const headings = extractDailyDateHeadings(content, settings);
  if (headings.length === 0) return [];

  const lines = content.split('\n');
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
    if (h.isToday) continue;

    const sectionEnd = hIdx + 1 < headings.length ? headings[hIdx + 1].lineIndex : lines.length;
    for (let i = h.lineIndex + 1; i < sectionEnd; i++) {
      const line = lines[i];
      if (!/^\s*[-*+]\s+\[\s\]\s+\S/.test(line)) continue;

      const trimmed = line.trim();
      const displayText = trimmed.replace(/^[-*+]\s+\[\s\]\s+/, '').trim();
      const signature = normalizeRolloverTaskSignature(trimmed);
      if (!signature || existingTodaySignatures.has(signature)) continue;

      candidates.push({
        id: `${i}:${signature}`,
        lineIndex: i,
        rawLine: trimmed,
        displayText,
        signature,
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
  selectedLineIndices: number[]
): { updatedContent: string; movedCount: number } {
  const selectedSet = new Set(selectedLineIndices);
  if (selectedSet.size === 0) {
    return { updatedContent: content, movedCount: 0 };
  }

  const todayIso = getLocalTodayString();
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

  const adjustedSelectedSet = new Set<number>();
  for (const idx of selectedSet) {
    const targetIdx = idx + shift;
    if (
      targetIdx >= 0 &&
      targetIdx < workingLines.length &&
      /^\s*[-*+]\s+\[\s\]\s+\S/.test(workingLines[targetIdx])
    ) {
      adjustedSelectedSet.add(targetIdx);
    }
  }

  if (adjustedSelectedSet.size === 0) {
    return { updatedContent: content, movedCount: 0 };
  }

  const headings = extractDailyDateHeadings(workingContent, settings);
  const todayIdx = headings.findIndex((h) => h.isToday);
  if (todayIdx === -1) {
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
  for (const idx of Array.from(adjustedSelectedSet).sort((a, b) => a - b)) {
    const trimmed = workingLines[idx].trim();
    const sig = normalizeRolloverTaskSignature(trimmed);
    if (sig && !existingTodaySignatures.has(sig)) {
      existingTodaySignatures.add(sig);
      tasksToInsert.push(trimmed);
    }
  }

  if (tasksToInsert.length === 0) {
    return { updatedContent: content, movedCount: 0 };
  }

  let insertAtTodayLine = todayStart + 1;
  if (insertAtTodayLine < todayEnd && /^###\s+/.test(workingLines[insertAtTodayLine].trim())) {
    insertAtTodayLine++;
  }

  const updatedLines: string[] = [];
  for (let i = 0; i < workingLines.length; i++) {
    if (i === insertAtTodayLine) {
      updatedLines.push(...tasksToInsert);
    }
    if (!adjustedSelectedSet.has(i)) {
      updatedLines.push(workingLines[i]);
    }
  }

  if (insertAtTodayLine >= workingLines.length) {
    updatedLines.push(...tasksToInsert);
  }

  return {
    updatedContent: updatedLines.join('\n'),
    movedCount: tasksToInsert.length,
  };
}

export interface SelectedDailyTaskItem {
  lineIndex: number;
  displayText: string;
  sourceIsoDate: string | null;
}

/**
 * Extracts selected unchecked (`- [ ] ...`) lines alongside their section's ISO date
 * and removes them from daily-notes.md content.
 */
export function extractSelectedDailyTasksWithDates(
  content: string,
  settings: AppSettings,
  selectedLineIndices: number[]
): { updatedDailyContent: string; tasks: SelectedDailyTaskItem[] } {
  const selectedSet = new Set(selectedLineIndices);
  if (selectedSet.size === 0 || !content) {
    return { updatedDailyContent: content, tasks: [] };
  }

  const lines = content.split('\n');
  const headings = extractDailyDateHeadings(content, settings);

  // Build line -> section isoDate map
  const lineIsoDateMap = new Map<number, string | null>();
  for (let hIdx = 0; hIdx < headings.length; hIdx++) {
    const h = headings[hIdx];
    const sectionEnd = hIdx + 1 < headings.length ? headings[hIdx + 1].lineIndex : lines.length;
    for (let i = h.lineIndex + 1; i < sectionEnd; i++) {
      lineIsoDateMap.set(i, h.isoDate);
    }
  }

  const tasks: SelectedDailyTaskItem[] = [];
  const validIndicesToRemove = new Set<number>();

  for (const idx of Array.from(selectedSet).sort((a, b) => a - b)) {
    if (idx < 0 || idx >= lines.length) continue;
    const raw = lines[idx];
    if (!/^\s*[-*+]\s+\[\s\]\s+\S/.test(raw)) continue;

    const displayText = raw
      .trim()
      .replace(/^[-*+]\s+\[\s\]\s+/, '')
      .trim();
    if (!displayText) continue;

    tasks.push({
      lineIndex: idx,
      displayText,
      sourceIsoDate: lineIsoDateMap.get(idx) ?? null,
    });
    validIndicesToRemove.add(idx);
  }

  if (tasks.length === 0) {
    return { updatedDailyContent: content, tasks: [] };
  }

  const remainingLines = lines.filter((_, idx) => !validIndicesToRemove.has(idx));
  return {
    updatedDailyContent: remainingLines.join('\n'),
    tasks,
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
