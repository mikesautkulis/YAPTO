import { AppSettings } from '../../types';
import { getLocalDateOffsetString } from '../dateFormatter';
import {
  DailyHeadingProgress,
  MAX_DAILY_DERIVED_CACHE,
  OPEN_DAILY_CHECKBOX_MARKERS,
  dailyProgressCache,
  extractDailyDateHeadings,
  getDailyDocumentAnalysis,
  getMarkerSetCacheToken,
  isSuppressedByNewerDailySection,
  setBoundedDailyCache,
} from './analysis';
import { isIsoDateWithinRolloverLookback, resolveRolloverCutoffIsoDate } from './rollover';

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

  if (PRESET_TEMPLATE_HEADINGS.has(headingTitle.toLowerCase())) {
    return true;
  }

  if (/^\d{1,2}:\d{2}(?::\d{2})?(?:\s*[APap][Mm])?$/.test(headingTitle)) {
    return true;
  }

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
      if (resultLines.length === 0 || resultLines[resultLines.length - 1].trim() === '') {
        continue;
      }
    }

    resultLines.push(line);
    if (!isBlank) {
      crossedDeletedGap = false;
    }
  }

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

export interface DailySectionFoldTarget {
  startLineIndex: number; // 0-indexed heading line
  endLineIndex: number; // 0-indexed last line inside fold range
  reason: 'empty' | 'historical';
}

/**
 * Selects dated Daily Notes sections to auto-fold on open:
 * - empty past sections (when `collapseEmpty` is enabled)
 * - historical past sections older than `historicalOlderThanDays` (default 14 days) when
 *   total headings exceed `minHeadingsForHistoricalFold` (default 14).
 * Always leaves Today, future headings, and undated headings expanded.
 */
export function selectDailySectionsToFold(
  content: string,
  settings: Pick<AppSettings, 'dailyNotesDateFormat' | 'dailyNotesTemplate'>,
  options: {
    collapseEmpty?: boolean;
    historicalOlderThanDays?: number;
    minHeadingsForHistoricalFold?: number;
    referenceDate?: Date;
  } = {}
): DailySectionFoldTarget[] {
  if (!content) return [];
  const referenceDate = options.referenceDate ?? new Date();
  const analysis = getDailyDocumentAnalysis(content, settings.dailyNotesDateFormat, referenceDate);
  const sections = analysis.analyzedSections;
  if (sections.length === 0) return [];

  const collapseEmpty = Boolean(options.collapseEmpty);
  const historicalDays = options.historicalOlderThanDays ?? 14;
  const minHeadings = options.minHeadingsForHistoricalFold ?? 14;
  const shouldCheckHistorical = historicalDays > 0 && sections.length > minHeadings;
  if (!collapseEmpty && !shouldCheckHistorical) return [];

  const cutoffIso = shouldCheckHistorical
    ? getLocalDateOffsetString(-historicalDays, referenceDate)
    : null;
  const customMatchers = collapseEmpty
    ? buildCustomTemplateHeadingMatchers(settings.dailyNotesTemplate)
    : [];
  const lines = analysis.lines;
  const targets: DailySectionFoldTarget[] = [];

  for (let idx = 0; idx < sections.length; idx++) {
    const h = sections[idx].heading;
    if (h.isToday || h.isFuture) continue;

    const sectionEndExcl =
      idx + 1 < sections.length ? sections[idx + 1].heading.lineIndex : lines.length;
    if (sectionEndExcl <= h.lineIndex + 1) continue;

    let lastNonBlank = -1;
    let hasSubstance = false;
    for (let l = h.lineIndex + 1; l < sectionEndExcl; l++) {
      const trimmed = lines[l].trim();
      if (!trimmed) continue;
      lastNonBlank = l;
      if (collapseEmpty && !hasSubstance) {
        const isEmptyBullet = /^([-*+]|\d+[.)])\s*$/.test(trimmed);
        const isEmptyCheckbox = /^([-*+]|\d+[.)])\s*\[\s*\]\s*$/.test(trimmed);
        const isTemplateHeading = isUnusedTemplateSubheadingLine(trimmed, customMatchers);
        if (!isEmptyBullet && !isEmptyCheckbox && !isTemplateHeading) {
          hasSubstance = true;
        }
      }
    }

    const foldEnd = lastNonBlank > h.lineIndex ? lastNonBlank : sectionEndExcl - 1;
    if (foldEnd <= h.lineIndex) continue;

    if (collapseEmpty && !hasSubstance) {
      targets.push({
        startLineIndex: h.lineIndex,
        endLineIndex: foldEnd,
        reason: 'empty',
      });
      continue;
    }

    if (cutoffIso && h.isPast && h.isoDate && h.isoDate < cutoffIso) {
      targets.push({
        startLineIndex: h.lineIndex,
        endLineIndex: foldEnd,
        reason: 'historical',
      });
    }
  }

  return targets;
}

/**
 * Computes checklist completion progress (`completedCount` / `totalCount`, excluding cancelled `[-]` items
 * and ignoring fenced code blocks) and open past task line indices for every dated section
 * in daily-notes.md.
 */
export function computeDailyDateHeadingProgress(
  content: string,
  settings: Pick<AppSettings, 'dailyNotesDateFormat'> & {
    rolloverLookbackDays?: AppSettings['rolloverLookbackDays'];
  },
  referenceDate: Date = new Date()
): DailyHeadingProgress[] {
  if (!content) return [];
  const allowedMarkers = OPEN_DAILY_CHECKBOX_MARKERS;
  const analysis = getDailyDocumentAnalysis(content, settings.dailyNotesDateFormat, referenceDate);
  if (analysis.analyzedSections.length === 0) return [];

  const cutoffIso = resolveRolloverCutoffIsoDate(settings, referenceDate);

  const cacheKey = `${analysis.analysisKey}|${getMarkerSetCacheToken(allowedMarkers)}|${cutoffIso ?? 'all'}`;
  const cached = dailyProgressCache.get(cacheKey);
  if (cached) {
    dailyProgressCache.delete(cacheKey);
    dailyProgressCache.set(cacheKey, cached);
    return cached.map((p) => ({
      ...p,
      rolloverLineIndices: p.rolloverLineIndices.slice(),
    }));
  }

  const {
    analyzedSections,
    latestDateBySignature,
    todayExistingSigs: existingTodaySigs,
  } = analysis;

  const progressList = analyzedSections.map(({ heading: h, parsed }) => {
    let completedCount = 0;
    let totalCount = 0;
    const rolloverLineIndices: number[] = [];
    const withinLookback = h.isPast && isIsoDateWithinRolloverLookback(h.isoDate, cutoffIso);

    for (const item of parsed.items) {
      if (!item.checkbox || !item.checkbox.body.trim()) continue;
      const marker = item.checkbox.marker;

      if (marker !== '-') {
        totalCount++;
        if (marker === 'x') {
          completedCount++;
        }
      }

      if (
        withinLookback &&
        allowedMarkers.has(marker) &&
        item.structuredSignature &&
        !existingTodaySigs.has(item.structuredSignature) &&
        !(item.ancestors.length === 0 && existingTodaySigs.has(item.flatSignature)) &&
        !isSuppressedByNewerDailySection(
          item.structuredSignature,
          item.flatSignature,
          h.isoDate,
          latestDateBySignature
        )
      ) {
        rolloverLineIndices.push(item.lineIndex);
      }
    }

    return {
      lineIndex: h.lineIndex,
      isoDate: h.isoDate,
      titleText: h.titleText,
      isToday: Boolean(h.isToday),
      isPast: Boolean(h.isPast),
      completedCount,
      totalCount,
      rolloverLineIndices,
    };
  });

  setBoundedDailyCache(dailyProgressCache, cacheKey, progressList, MAX_DAILY_DERIVED_CACHE);
  return progressList.map((p) => ({
    ...p,
    rolloverLineIndices: p.rolloverLineIndices.slice(),
  }));
}
