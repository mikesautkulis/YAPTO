import { AppSettings } from '../../types';
import { buildDailyNoteHeader, formatDateTokens } from '../dateFormatter';
import {
  isMarkdownBlankLine,
  normalizeMarkdownBlockLines,
  spliceMarkdownLinesCleanly,
} from '../markdownPlacement';
import { buildDailyRecurringChecklistLines } from '../templates';
import {
  DailyDateHeading,
  extractDailyDateHeadings,
  normalizeHeadingComparisonText,
  normalizeLineEndings,
  resolveDailyStarterLine,
} from './analysis';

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
 * Builds the default initial body when creating a new daily note section.
 */
export function buildDailyTemplateBody(
  date: Date,
  settings: AppSettings,
  fallbackBody?: string
): string {
  const recurringLines = buildDailyRecurringChecklistLines(date, settings.dailyRecurringChecklist);
  const customTemplate = (settings.dailyNotesTemplate || '').trim();
  if (customTemplate) {
    const dateStr = formatDateTokens(date, settings.dailyNotesDateFormat || 'YYYY-MM-DD ddd');
    const timeStr = formatDateTokens(date, settings.dailyNotesTimeFormat);
    const hasRecurringToken = /\{\{recurring\}\}/i.test(customTemplate);
    const recurringBlock = recurringLines.join('\n');
    const rendered = customTemplate
      .replace(/\{\{date\}\}/gi, dateStr)
      .replace(/\{\{time\}\}/gi, timeStr)
      .replace(/\{\{recurring\}\}/gi, recurringBlock);
    const templateLines = rendered.split('\n');
    const rawLines = [
      ...templateLines,
      ...(!hasRecurringToken && recurringLines.length > 0 ? ['', ...recurringLines] : []),
    ];
    return normalizeMarkdownBlockLines(rawLines).join('\n');
  }

  const starterLine = resolveDailyStarterLine(settings, fallbackBody);
  const rawLines: string[] = [];
  if (recurringLines.length > 0) {
    rawLines.push(...recurringLines);
  }
  if (starterLine) {
    if (recurringLines.length > 0) {
      rawLines.push('');
    }
    rawLines.push(starterLine);
  }
  if (rawLines.length === 0) {
    return '';
  }

  return normalizeMarkdownBlockLines(rawLines, {
    preserveTrailingSpaceOnLastLine: starterLine === '- ',
  }).join('\n');
}

function detectDailySortDirection(
  datedHeadings: DailyDateHeading[],
  settings: AppSettings
): 'desc' | 'asc' {
  let descPairs = 0;
  let ascPairs = 0;
  for (let i = 0; i + 1 < datedHeadings.length; i++) {
    const a = datedHeadings[i].isoDate;
    const b = datedHeadings[i + 1].isoDate;
    if (!a || !b || a === b) continue;
    if (a > b) descPairs++;
    else ascPairs++;
  }
  if (descPairs > ascPairs) return 'desc';
  if (ascPairs > descPairs) return 'asc';
  return settings.dailyNotesInsertPosition === 'append' ? 'asc' : 'desc';
}

/**
 * Ensures a specific date heading (today or any selected YYYY-MM-DD) exists in daily-notes.md.
 * Places new headings in chronological order matching the journal's sort order (newest-first or
 * oldest-first), and never adds a duplicate heading if the target date already exists anywhere.
 */
export function ensureDailyHeadingForDate(
  content: string,
  targetIsoDate: string,
  settings: AppSettings
): {
  updatedContent: string;
  created: boolean;
  headingTitle: string;
  prependedLines?: number;
  insertedAtLineIndex?: number;
  shiftFromLineIndex?: number;
  shiftDelta?: number;
} {
  const [y, m, d] = targetIsoDate.split('-').map(Number);
  const targetDate = y && m && d ? new Date(y, m - 1, d, 12, 0, 0) : new Date();
  const headerLevel = settings.dailyNotesHeaderLevel || 2;
  const heading = buildDailyNoteHeader(
    targetDate,
    settings.dailyNotesDateFormat || 'YYYY-MM-DD ddd',
    headerLevel
  );
  const headingTitle = heading.replace(/^#{1,6}\s+/, '').trim();

  const normalizedContent = normalizeLineEndings(content);
  const existingHeading = findDailyHeadingForIsoDate(normalizedContent, targetIsoDate, settings);
  if (existingHeading) {
    return {
      updatedContent: normalizedContent,
      created: false,
      headingTitle: existingHeading.titleText,
    };
  }

  const normalizedTargetHeading = normalizeHeadingComparisonText(heading);
  const rawLines = normalizedContent ? normalizedContent.split('\n') : [];
  const workingLines = normalizedContent.endsWith('\n') ? rawLines.slice(0, -1) : [...rawLines];
  const exists = workingLines.some((l) => {
    const t = normalizeHeadingComparisonText(l);
    return t === normalizedTargetHeading;
  });

  if (exists) {
    return { updatedContent: normalizedContent, created: false, headingTitle };
  }

  const body = buildDailyTemplateBody(targetDate, settings);
  const sectionText = body ? `${heading}\n\n${body}` : heading;
  const blockLines = sectionText.split('\n');

  if (!normalizedContent.trim()) {
    return {
      updatedContent: `${sectionText}\n`,
      created: true,
      headingTitle,
      prependedLines: 0,
      insertedAtLineIndex: 0,
      shiftFromLineIndex: 0,
      shiftDelta: 0,
    };
  }

  const headings = extractDailyDateHeadings(normalizedContent, settings);
  const datedHeadings = headings.filter((h) => Boolean(h.isoDate));
  const direction = detectDailySortDirection(datedHeadings, settings);

  let insertRawIndex: number;
  if (datedHeadings.length === 0) {
    insertRawIndex = direction === 'desc' ? 0 : workingLines.length;
  } else {
    const beforeHeading =
      direction === 'desc'
        ? datedHeadings.find((h) => h.isoDate! < targetIsoDate)
        : datedHeadings.find((h) => h.isoDate! > targetIsoDate);

    if (beforeHeading) {
      insertRawIndex = beforeHeading.lineIndex;
    } else {
      const lastDated = datedHeadings[datedHeadings.length - 1];
      insertRawIndex = workingLines.length;
      for (let i = lastDated.lineIndex + 1; i < workingLines.length; i++) {
        const hm = workingLines[i].trim().match(/^(#{1,6})\s+/);
        if (hm && hm[1].length <= lastDated.level) {
          insertRawIndex = i;
          break;
        }
      }
    }
  }

  let afterIdx = insertRawIndex;
  while (afterIdx < workingLines.length && isMarkdownBlankLine(workingLines[afterIdx])) {
    afterIdx++;
  }

  const updatedLines = spliceMarkdownLinesCleanly(workingLines, insertRawIndex, blockLines);
  const tailCount = workingLines.length - afterIdx;
  const newSuffixStart = updatedLines.length - tailCount;
  const shiftDelta = newSuffixStart - afterIdx;

  let insertedAtLineIndex = 0;
  for (let i = Math.max(0, newSuffixStart - blockLines.length - 2); i < updatedLines.length; i++) {
    if (normalizeHeadingComparisonText(updatedLines[i]) === normalizedTargetHeading) {
      insertedAtLineIndex = i;
      break;
    }
  }

  return {
    updatedContent: `${updatedLines.join('\n')}\n`,
    created: true,
    headingTitle,
    prependedLines: afterIdx === 0 ? shiftDelta : 0,
    insertedAtLineIndex,
    shiftFromLineIndex: afterIdx,
    shiftDelta,
  };
}
