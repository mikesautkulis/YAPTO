import { AppSettings } from '../types';
import { getContentCacheKey } from './contentDigest';
import {
  buildDailyNoteHeader,
  buildTimestampEntry,
  formatDateTokens,
  getLocalDateOffsetString,
  getLocalTodayString,
  parseCalendarIsoFromHeadingTitle,
} from './dateFormatter';
import {
  CheckboxAdmonitionSymbol,
  MarkdownCheckboxMarker,
  getEffectivePreservedRolloverMarkerSet,
  getEffectiveRolloverMarkerSet,
  matchCheckboxBodyAdmonition,
  matchMarkdownCheckboxLine,
  shouldPreservePastLineOnRollover,
  toggleAdmonitionOnCheckboxLine,
} from './markdownCheckboxes';
import {
  isMarkdownBlankLine,
  normalizeMarkdownBlockLines,
  removeMarkdownLinesCleanly,
  spliceMarkdownLinesCleanly,
} from './markdownPlacement';
import { buildDailyRecurringChecklistLines } from './templates';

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

function resolveDailyStarterLine(settings: AppSettings, fallbackOverride?: string): string {
  if (fallbackOverride !== undefined) {
    return fallbackOverride;
  }
  switch (settings.dailyNotesStarterMode ?? 'none') {
    case 'checkbox':
      return '- [ ]';
    case 'spaced-bullet':
      return '- ';
    case 'bullet':
      return '-';
    case 'none':
    default:
      return '';
  }
}

function normalizeHeadingComparisonText(text: string): string {
  return text.replace(/\s+/g, ' ').trim().toLowerCase();
}

interface AnalyzedHeadingEntry {
  lineIndex: number;
  level: number;
  rawHeading: string;
  titleText: string;
  isoDate: string | null;
  isToday: boolean;
  isPast: boolean;
  isFuture: boolean;
}

interface CachedDailyDocumentAnalysis {
  analysisKey: string;
  lines: string[];
  todayIso: string;
  analyzedSections: Array<{
    heading: AnalyzedHeadingEntry;
    parsed: AnalyzedDailySection;
  }>;
  latestDateBySignature: Map<string, string>;
  todayExistingSigs: Set<string>;
}

const MAX_DAILY_ANALYSIS_CACHE = 16;
const MAX_DAILY_DERIVED_CACHE = 24;
const dailyAnalysisCache = new Map<string, CachedDailyDocumentAnalysis>();
const dailyHeadingsCache = new Map<string, DailyDateHeading[]>();
const dailyProgressCache = new Map<string, DailyHeadingProgress[]>();

export function clearDailyNotesCaches(): void {
  dailyAnalysisCache.clear();
  dailyHeadingsCache.clear();
  dailyProgressCache.clear();
}

function getMarkerSetCacheToken(allowedMarkers: Set<MarkdownCheckboxMarker>): string {
  return Array.from(allowedMarkers).sort().join(',');
}

function setBoundedDailyCache<T>(
  cache: Map<string, T>,
  key: string,
  value: T,
  limit: number
): void {
  if (cache.has(key)) {
    cache.delete(key);
  } else if (cache.size >= limit) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) {
      cache.delete(oldestKey);
    }
  }
  cache.set(key, value);
}

function normalizeLineEndings(text: string): string {
  return text.includes('\r') ? text.replace(/\r\n?/g, '\n') : text;
}

function getDailyDocumentAnalysis(
  content: string,
  dateFormat: string | undefined,
  referenceDate: Date = new Date()
): CachedDailyDocumentAnalysis {
  const normalizedContent = normalizeLineEndings(content);
  const todayIso = getLocalTodayString(referenceDate);
  const datePattern = dateFormat || 'YYYY-MM-DD ddd';
  const analysisKey = `${getContentCacheKey(normalizedContent)}|${todayIso}|${datePattern}`;

  const cached = dailyAnalysisCache.get(analysisKey);
  if (cached) {
    dailyAnalysisCache.delete(analysisKey);
    dailyAnalysisCache.set(analysisKey, cached);
    return cached;
  }

  const lines = normalizedContent.split('\n');
  const todayFormatted = normalizeHeadingComparisonText(
    formatDateTokens(referenceDate, datePattern)
  );

  const matchesHeading: AnalyzedHeadingEntry[] = [];
  let activeDateHeadingLevel: number | null = null;
  let inHeadingScanFence = false;
  let headingScanFenceChar = '';
  let headingScanFenceLen = 0;

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    if (!inHeadingScanFence) {
      if (rawLine.includes('```') || rawLine.includes('~~~')) {
        const fenceOpen = rawLine.trimStart().match(/^(`{3,}|~{3,})(.*)$/);
        if (fenceOpen) {
          const marker = fenceOpen[1];
          const info = fenceOpen[2] || '';
          if (!(marker[0] === '`' && info.includes('`'))) {
            inHeadingScanFence = true;
            headingScanFenceChar = marker[0];
            headingScanFenceLen = marker.length;
            continue;
          }
        }
      }
    } else {
      if (rawLine.includes(headingScanFenceChar)) {
        const closeRe = headingScanFenceChar === '`' ? /^\s*(`{3,})\s*$/ : /^\s*(~{3,})\s*$/;
        const closeMatch = rawLine.match(closeRe);
        if (closeMatch && closeMatch[1].length >= headingScanFenceLen) {
          inHeadingScanFence = false;
          headingScanFenceChar = '';
          headingScanFenceLen = 0;
        }
      }
      continue;
    }

    const trimmed = rawLine.trim();
    if (!trimmed.startsWith('#')) continue;
    const hMatch = trimmed.match(/^(#{1,6})\s+(.+)$/);
    if (!hMatch) continue;

    const level = hMatch[1].length;
    const titleText = hMatch[2].trim();
    if (activeDateHeadingLevel !== null && level > activeDateHeadingLevel) {
      continue;
    }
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

    if (activeDateHeadingLevel === null || level < activeDateHeadingLevel) {
      activeDateHeadingLevel = level;
    }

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

  const analyzedSections = matchesHeading.map((h, idx) => {
    const nextLineIndex =
      idx + 1 < matchesHeading.length ? matchesHeading[idx + 1].lineIndex : lines.length;
    return {
      heading: h,
      parsed: analyzeDailySectionLines(lines, h.lineIndex + 1, nextLineIndex),
    };
  });

  const latestDateBySignature = buildLatestDateBySignatureMapFromAnalyzed(
    analyzedSections,
    todayIso
  );

  const todayExistingSigs = new Set<string>();
  const todaySection = analyzedSections.find((s) => s.heading.isToday);
  if (todaySection) {
    for (const item of todaySection.parsed.items) {
      if (item.checkbox) {
        if (item.structuredSignature) todayExistingSigs.add(item.structuredSignature);
        if (item.flatSignature && item.ancestors.length === 0) {
          todayExistingSigs.add(item.flatSignature);
        }
      }
    }
  }

  const analysis: CachedDailyDocumentAnalysis = {
    analysisKey,
    lines,
    todayIso,
    analyzedSections,
    latestDateBySignature,
    todayExistingSigs,
  };
  setBoundedDailyCache(dailyAnalysisCache, analysisKey, analysis, MAX_DAILY_ANALYSIS_CACHE);
  return analysis;
}

/**
 * Extracts dated section headings from daily-notes.md along with unchecked `- [ ]` counts.
 */
export function extractDailyDateHeadings(
  content: string,
  settings: Pick<AppSettings, 'dailyNotesDateFormat'> & {
    rolloverCheckboxStates?: AppSettings['rolloverCheckboxStates'];
  },
  referenceDate: Date = new Date()
): DailyDateHeading[] {
  if (!content) return [];
  const allowedMarkers = getEffectiveRolloverMarkerSet(settings);
  const analysis = getDailyDocumentAnalysis(content, settings.dailyNotesDateFormat, referenceDate);
  const cacheKey = `${analysis.analysisKey}|${getMarkerSetCacheToken(allowedMarkers)}`;
  const cached = dailyHeadingsCache.get(cacheKey);
  if (cached) {
    dailyHeadingsCache.delete(cacheKey);
    dailyHeadingsCache.set(cacheKey, cached);
    return cached.map((h) => ({ ...h }));
  }

  const result = analysis.analyzedSections.map(({ heading: h, parsed }) => {
    let uncheckedCount = 0;
    for (const item of parsed.items) {
      if (
        item.checkbox &&
        item.checkbox.body.trim().length > 0 &&
        allowedMarkers.has(item.checkbox.marker)
      ) {
        if (
          h.isPast &&
          isSuppressedByNewerDailySection(
            item.structuredSignature,
            item.flatSignature,
            h.isoDate,
            analysis.latestDateBySignature
          )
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

  setBoundedDailyCache(dailyHeadingsCache, cacheKey, result, MAX_DAILY_DERIVED_CACHE);
  return result.map((h) => ({ ...h }));
}

const LIST_ITEM_LINE_REGEX = /^(\s*)((?:[-*+]|\d+[.)])\s+)(.*)$/;
const SUBHEADING_LINE_REGEX = /^(#{3,6})\s+(.+)$/;

export function getIndentWidth(indent: string): number {
  let col = 0;
  for (let i = 0; i < indent.length; i++) {
    if (indent[i] === '\t') {
      col += 4 - (col % 4);
    } else {
      col += 1;
    }
  }
  return col;
}

function stripLeadingIndent(line: string, indentToStrip: string): string {
  if (!indentToStrip) return line;
  if (line.startsWith(indentToStrip)) {
    return line.slice(indentToStrip.length);
  }
  const targetWidth = getIndentWidth(indentToStrip);
  if (targetWidth <= 0) return line;
  let col = 0;
  let i = 0;
  while (i < line.length && col < targetWidth) {
    const ch = line[i];
    if (ch === ' ') {
      col += 1;
      i += 1;
    } else if (ch === '\t') {
      col += 4 - (col % 4);
      i += 1;
    } else {
      break;
    }
  }
  return line.slice(i);
}

interface AnalyzedListItem {
  lineIndex: number;
  rawLine: string;
  indent: string;
  indentWidth: number;
  indentLevel: number;
  listPrefix: string;
  bodyText: string;
  checkbox: ReturnType<typeof matchMarkdownCheckboxLine>;
  subheadingTitle: string | null;
  subheadingNormalized: string | null;
  ancestors: AnalyzedListItem[];
  subtreeEndIndex: number; // inclusive
  flatSignature: string;
  structuredSignature: string;
}

interface AnalyzedDailySubheading {
  lineIndex: number;
  level: number;
  title: string;
  normalizedTitle: string;
  contentEndIndex: number; // exclusive
}

interface AnalyzedDailySection {
  items: AnalyzedListItem[];
  itemByLineIndex: Map<number, AnalyzedListItem>;
  subheadings: AnalyzedDailySubheading[];
}

function normalizeListBodyForMatching(rawLine: string): string {
  const chk = matchMarkdownCheckboxLine(rawLine);
  if (chk) {
    return chk.body.replace(/\s+/g, ' ').trim().toLowerCase();
  }
  const lm = rawLine.match(LIST_ITEM_LINE_REGEX);
  if (lm) {
    return lm[3].replace(/\s+/g, ' ').trim().toLowerCase();
  }
  return rawLine.replace(/\s+/g, ' ').trim().toLowerCase();
}

function computeLineGroupMatchKey(rawLine: string): string {
  const chk = matchMarkdownCheckboxLine(rawLine);
  if (chk) {
    return `chk:${chk.body.replace(/\s+/g, ' ').trim().toLowerCase()}`;
  }
  const lm = rawLine.match(LIST_ITEM_LINE_REGEX);
  if (lm) {
    return `bul:${lm[3].replace(/\s+/g, ' ').trim().toLowerCase()}`;
  }
  return `txt:${rawLine.replace(/\s+/g, ' ').trim().toLowerCase()}`;
}

function analyzeDailySectionLines(
  lines: string[],
  startLine: number,
  endLine: number
): AnalyzedDailySection {
  const items: AnalyzedListItem[] = [];
  const itemByLineIndex = new Map<number, AnalyzedListItem>();
  const subheadings: AnalyzedDailySubheading[] = [];

  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;

  let currentSubheadingTitle: string | null = null;
  let currentSubheadingNorm: string | null = null;
  let listStack: AnalyzedListItem[] = [];

  for (let i = startLine; i < endLine; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!inFence) {
      const fenceOpen = line.trimStart().match(/^(`{3,}|~{3,})(.*)$/);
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
      const closeRe = fenceChar === '`' ? /^\s*(`{3,})\s*$/ : /^\s*(~{3,})\s*$/;
      const closeMatch = line.match(closeRe);
      if (closeMatch && closeMatch[1].length >= fenceLen) {
        inFence = false;
        fenceChar = '';
        fenceLen = 0;
      }
      continue;
    }

    if (!trimmed) {
      continue;
    }

    const subMatch = trimmed.match(SUBHEADING_LINE_REGEX);
    if (subMatch) {
      const title = subMatch[2].trim();
      const normalizedTitle = normalizeHeadingComparisonText(title);
      if (subheadings.length > 0) {
        subheadings[subheadings.length - 1].contentEndIndex = i;
      }
      subheadings.push({
        lineIndex: i,
        level: subMatch[1].length,
        title,
        normalizedTitle,
        contentEndIndex: endLine,
      });
      currentSubheadingTitle = title;
      currentSubheadingNorm = normalizedTitle;
      listStack = [];
      continue;
    }

    const listMatch = line.match(LIST_ITEM_LINE_REGEX);
    if (!listMatch) {
      const leadIndentMatch = line.match(/^(\s*)/);
      const lineIndentWidth = getIndentWidth(leadIndentMatch ? leadIndentMatch[1] : '');
      if (lineIndentWidth === 0) {
        listStack = [];
      } else {
        while (
          listStack.length > 0 &&
          listStack[listStack.length - 1].indentWidth >= lineIndentWidth
        ) {
          listStack.pop();
        }
      }
      continue;
    }

    const indent = listMatch[1];
    const indentWidth = getIndentWidth(indent);
    const listPrefix = listMatch[2];
    const checkbox = matchMarkdownCheckboxLine(line);
    const bodyText = checkbox ? checkbox.body.trim() : listMatch[3].trim();

    while (listStack.length > 0 && listStack[listStack.length - 1].indentWidth >= indentWidth) {
      listStack.pop();
    }

    const ancestors = [...listStack];
    const flatSignature = checkbox
      ? checkbox.body.replace(/\s+/g, ' ').trim().toLowerCase()
      : normalizeListBodyForMatching(line);
    const ancestorPath = ancestors
      .map((a) => normalizeListBodyForMatching(a.rawLine))
      .filter(Boolean)
      .join(' > ');
    const structuredSignature = ancestorPath ? `${ancestorPath} > ${flatSignature}` : flatSignature;

    const item: AnalyzedListItem = {
      lineIndex: i,
      rawLine: line,
      indent,
      indentWidth,
      indentLevel: ancestors.length,
      listPrefix,
      bodyText,
      checkbox,
      subheadingTitle: currentSubheadingTitle,
      subheadingNormalized: currentSubheadingNorm,
      ancestors,
      subtreeEndIndex: i,
      flatSignature,
      structuredSignature,
    };

    items.push(item);
    itemByLineIndex.set(i, item);
    listStack.push(item);
  }

  if (subheadings.length > 0) {
    subheadings[subheadings.length - 1].contentEndIndex = endLine;
  }

  // Compute inclusive subtreeEndIndex for each list item (all deeper-indented content, stopping at headings or shallower/equal items)
  for (let idx = 0; idx < items.length; idx++) {
    const item = items[idx];
    // Find subheading boundary if item lives inside a subheading
    let boundaryEnd = endLine;
    for (const sh of subheadings) {
      if (sh.lineIndex > item.lineIndex) {
        boundaryEnd = Math.min(boundaryEnd, sh.lineIndex);
        break;
      }
    }

    let lastIncluded = item.lineIndex;
    let scanFence = false;
    let scanFenceChar = '';
    let scanFenceLen = 0;

    for (let j = item.lineIndex + 1; j < boundaryEnd; j++) {
      const scanLine = lines[j];
      const scanTrimmed = scanLine.trim();

      if (!scanFence) {
        const fenceOpen = scanLine.trimStart().match(/^(`{3,}|~{3,})(.*)$/);
        if (fenceOpen) {
          const marker = fenceOpen[1];
          const info = fenceOpen[2] || '';
          if (!(marker[0] === '`' && info.includes('`'))) {
            const fenceIndentWidth = getIndentWidth((scanLine.match(/^(\s*)/) || ['', ''])[1]);
            if (fenceIndentWidth <= item.indentWidth) {
              break;
            }
            scanFence = true;
            scanFenceChar = marker[0];
            scanFenceLen = marker.length;
            lastIncluded = j;
            continue;
          }
        }
      } else {
        lastIncluded = j;
        const closeRe = scanFenceChar === '`' ? /^\s*(`{3,})\s*$/ : /^\s*(~{3,})\s*$/;
        const closeMatch = scanLine.match(closeRe);
        if (closeMatch && closeMatch[1].length >= scanFenceLen) {
          scanFence = false;
          scanFenceChar = '';
          scanFenceLen = 0;
        }
        continue;
      }

      if (!scanTrimmed) {
        // Only absorb blank lines if followed by strictly deeper indented content before boundary
        let nextNonBlank = j + 1;
        while (nextNonBlank < boundaryEnd && !lines[nextNonBlank].trim()) {
          nextNonBlank++;
        }
        if (nextNonBlank >= boundaryEnd) {
          break;
        }
        const nextLine = lines[nextNonBlank];
        if (SUBHEADING_LINE_REGEX.test(nextLine.trim())) {
          break;
        }
        const nextIndent = getIndentWidth((nextLine.match(/^(\s*)/) || ['', ''])[1]);
        if (nextIndent <= item.indentWidth) {
          break;
        }
        continue;
      }

      if (SUBHEADING_LINE_REGEX.test(scanTrimmed)) {
        break;
      }

      const scanIndentWidth = getIndentWidth((scanLine.match(/^(\s*)/) || ['', ''])[1]);
      if (scanIndentWidth > item.indentWidth) {
        lastIncluded = j;
      } else {
        break;
      }
    }

    item.subtreeEndIndex = lastIncluded;
  }

  return {
    items,
    itemByLineIndex,
    subheadings,
  };
}

function buildLatestDateBySignatureMapFromAnalyzed(
  analyzedSections: ReadonlyArray<{
    heading: { isoDate: string | null; isToday: boolean };
    parsed: AnalyzedDailySection;
  }>,
  todayIso: string
): Map<string, string> {
  const latestDateBySignature = new Map<string, string>();
  for (const { heading: h, parsed } of analyzedSections) {
    const sectionIso = h.isoDate ?? (h.isToday ? todayIso : null);
    if (!sectionIso) continue;
    for (const item of parsed.items) {
      if (!item.checkbox || !item.checkbox.body.trim()) continue;
      for (const sig of [item.structuredSignature, item.flatSignature]) {
        if (!sig) continue;
        const existingLatest = latestDateBySignature.get(sig);
        if (!existingLatest || sectionIso > existingLatest) {
          latestDateBySignature.set(sig, sectionIso);
        }
      }
    }
  }
  return latestDateBySignature;
}

function isSuppressedByNewerDailySection(
  structuredSignature: string,
  flatSignature: string,
  sourceIsoDate: string | null,
  latestDateBySignature: Map<string, string>
): boolean {
  if (!sourceIsoDate) return false;
  const sig = structuredSignature || flatSignature;
  if (!sig) return false;
  const latestIso = latestDateBySignature.get(sig);
  return Boolean(latestIso && latestIso > sourceIsoDate);
}

export const ROLLOVER_LOOKBACK_PRESETS: readonly {
  value: string;
  days: number | null;
  label: string;
  shortLabel: string;
}[] = [
  { value: '1', days: 1, label: '1 day (yesterday)', shortLabel: '1 day' },
  { value: '3', days: 3, label: '3 days', shortLabel: '3 days' },
  { value: '7', days: 7, label: '7 days', shortLabel: '7 days' },
  { value: '14', days: 14, label: '14 days', shortLabel: '14 days' },
  { value: '30', days: 30, label: '30 days', shortLabel: '30 days' },
  { value: '90', days: 90, label: '90 days', shortLabel: '90 days' },
  { value: 'all', days: null, label: 'All history', shortLabel: 'All' },
];

export function normalizeRolloverLookbackDays(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 1) {
    return Math.round(raw);
  }
  return null;
}

export function resolveRolloverCutoffIsoDate(
  settings: Pick<AppSettings, 'rolloverLookbackDays'>,
  referenceDate: Date = new Date()
): string | null {
  const days = normalizeRolloverLookbackDays(settings.rolloverLookbackDays);
  if (days === null) return null;
  return getLocalDateOffsetString(-days, referenceDate);
}

export function isIsoDateWithinRolloverLookback(
  isoDate: string | null | undefined,
  cutoffIsoDate: string | null
): boolean {
  if (!cutoffIsoDate) return true;
  if (!isoDate) return false;
  return isoDate >= cutoffIsoDate;
}

function formatRolloverLineForToday(
  line: string,
  targetMode: 'unchecked' | 'unchanged' = 'unchecked'
): string {
  const cleanedRight = line.replace(/[ \t]+$/, '');
  if (targetMode === 'unchanged') {
    return cleanedRight;
  }
  const parsed = matchMarkdownCheckboxLine(cleanedRight);
  if (!parsed) return cleanedRight;
  const sep = parsed.separator || (parsed.body ? ' ' : '');
  return `${parsed.indent}${parsed.listPrefix}[ ]${sep}${parsed.body}`;
}

function setCheckboxLineMarker(line: string, marker: MarkdownCheckboxMarker): string {
  const cleanedRight = line.replace(/[ \t]+$/, '');
  const parsed = matchMarkdownCheckboxLine(cleanedRight);
  if (!parsed) return cleanedRight;
  const sep = parsed.separator || (parsed.body ? ' ' : '');
  return `${parsed.indent}${parsed.listPrefix}[${marker}]${sep}${parsed.body}`;
}

function markCheckboxLineDeferred(line: string): string {
  return setCheckboxLineMarker(line, '>');
}

export interface RolloverOutcomeCounts {
  movedCount: number;
  removedCount?: number;
  deferredCount?: number;
  keptCount?: number;
}

/**
 * Formats a concise, truthful user-facing toast message summarizing what happened
 * to both destination and past-day items after rollover.
 */
export function formatRolloverOutcomeMessage(
  destinationLabel: string,
  counts: RolloverOutcomeCounts,
  sourceLabel?: string | null
): string {
  const { movedCount } = counts;
  if (movedCount === 0) {
    return `No matching tasks could be rolled over to ${destinationLabel}`;
  }
  const removed = counts.removedCount ?? 0;
  const deferred = counts.deferredCount ?? 0;
  const kept = counts.keptCount ?? 0;
  const taskNoun = movedCount === 1 ? 'task' : 'tasks';
  const fromSuffix = sourceLabel ? ` from ${sourceLabel}` : '';

  if (removed === movedCount) {
    return `Moved ${movedCount} ${taskNoun}${fromSuffix} to ${destinationLabel}`;
  }
  if (deferred === movedCount) {
    return `Copied ${movedCount} ${taskNoun}${fromSuffix} to ${destinationLabel} (marked [>] on past day)`;
  }
  if (kept === movedCount) {
    return `Copied ${movedCount} ${taskNoun}${fromSuffix} to ${destinationLabel} (kept original states)`;
  }

  const details: string[] = [];
  if (removed > 0) details.push(`${removed} removed`);
  if (deferred > 0) details.push(`${deferred} marked [>]`);
  if (kept > 0) details.push(`${kept} kept`);
  if (details.length === 0) {
    return `Rolled ${movedCount} ${taskNoun}${fromSuffix} to ${destinationLabel}`;
  }
  return `Rolled ${movedCount} ${taskNoun}${fromSuffix} to ${destinationLabel} (${details.join(', ')})`;
}

interface RolloverMergeNode {
  key: string;
  line: string;
  children: RolloverMergeNode[];
  trailingRawLines: string[]; // non-list indented continuation lines or inner lines
}

function insertPathIntoMergeTree(
  roots: RolloverMergeNode[],
  prefixContextLines: string[],
  subtreeBlockLines: string[]
): void {
  if (subtreeBlockLines.length === 0) return;

  let currentChildren = roots;
  for (const ctxLine of prefixContextLines) {
    const key = computeLineGroupMatchKey(ctxLine);
    let node = currentChildren.find((n) => n.key === key);
    if (!node) {
      node = {
        key,
        line: ctxLine.replace(/[ \t]+$/, ''),
        children: [],
        trailingRawLines: [],
      };
      currentChildren.push(node);
    }
    currentChildren = node.children;
  }

  const rootLine = subtreeBlockLines[0].replace(/[ \t]+$/, '');
  const rootKey = computeLineGroupMatchKey(rootLine);
  let targetNode = currentChildren.find((n) => n.key === rootKey);
  if (!targetNode) {
    targetNode = {
      key: rootKey,
      line: rootLine,
      children: [],
      trailingRawLines: subtreeBlockLines.slice(1).map((l) => l.replace(/[ \t]+$/, '')),
    };
    currentChildren.push(targetNode);
  } else if (subtreeBlockLines.length > 1 && targetNode.trailingRawLines.length === 0) {
    targetNode.trailingRawLines = subtreeBlockLines.slice(1).map((l) => l.replace(/[ \t]+$/, ''));
  }
}

function serializeMergeNodes(nodes: RolloverMergeNode[]): string[] {
  const out: string[] = [];
  for (const node of nodes) {
    out.push(node.line);
    if (node.trailingRawLines.length > 0) {
      out.push(...node.trailingRawLines);
    }
    if (node.children.length > 0) {
      out.push(...serializeMergeNodes(node.children));
    }
  }
  return out;
}

interface CarriedRolloverPacket {
  subheadingNormalized: string | null;
  contextHeaders: string[]; // ordered ancestor lines (already 0-base normalized)
  subtreeLines: string[]; // carried root line + descendants (already 0-base normalized)
}

function findMatchingParentChainEndInRange(
  lines: string[],
  rangeStart: number,
  rangeEnd: number,
  contextHeaders: string[]
): { insertAtLine: number; matchedCount: number; parentIndentWidth: number } {
  if (contextHeaders.length === 0) {
    return { insertAtLine: -1, matchedCount: 0, parentIndentWidth: -1 };
  }

  const parsedRange = analyzeDailySectionLines(lines, rangeStart, rangeEnd);
  let searchStart = rangeStart;
  let searchEnd = rangeEnd;
  let matchedCount = 0;
  let lastMatchedItem: AnalyzedListItem | null = null;

  for (const ctxLine of contextHeaders) {
    const targetKey = computeLineGroupMatchKey(ctxLine);
    const targetMinDepth = matchedCount;
    const match = parsedRange.items.find(
      (item) =>
        item.lineIndex >= searchStart &&
        item.lineIndex < searchEnd &&
        item.indentLevel === targetMinDepth &&
        computeLineGroupMatchKey(item.rawLine) === targetKey
    );
    if (!match) {
      break;
    }
    matchedCount++;
    lastMatchedItem = match;
    searchStart = match.lineIndex + 1;
    searchEnd = Math.min(rangeEnd, match.subtreeEndIndex + 1);
  }

  if (!lastMatchedItem || matchedCount === 0) {
    return { insertAtLine: -1, matchedCount: 0, parentIndentWidth: -1 };
  }

  return {
    insertAtLine: lastMatchedItem.subtreeEndIndex + 1,
    matchedCount,
    parentIndentWidth: lastMatchedItem.indentWidth,
  };
}

function isEmptyStarterPlaceholderLine(line: string): boolean {
  return /^[-*+](?:\s+\[\s*\])?\s*$/.test(line.trim());
}

/**
 * Shared helper that removes moved lines cleanly and splices carried structured packets
 * into Today's section—matching existing subheadings first and merging shared ancestor headers.
 */
function applyStructuredRolloverPackets(
  sourceContent: string,
  lineIndicesToRemove: Set<number>,
  packets: CarriedRolloverPacket[],
  settings: AppSettings,
  referenceDate: Date,
  lineIndicesToDefer?: Set<number>
): string | null {
  const normalizedSource = normalizeLineEndings(sourceContent);
  const rawLines = normalizedSource.split('\n');
  const baseLines = normalizedSource.endsWith('\n') ? rawLines.slice(0, -1) : [...rawLines];
  if (lineIndicesToDefer && lineIndicesToDefer.size > 0) {
    for (const idx of lineIndicesToDefer) {
      if (idx >= 0 && idx < baseLines.length) {
        baseLines[idx] = markCheckboxLineDeferred(baseLines[idx]);
      }
    }
  }
  let workingLines = removeMarkdownLinesCleanly(baseLines, lineIndicesToRemove);

  // Partition packets into:
  // 1) packets whose source subheading matches an existing subheading in Today
  // 2) packets without a matching subheading in Today
  const afterHeadingsInit = extractDailyDateHeadings(
    workingLines.join('\n'),
    settings,
    referenceDate
  );
  const todayIdxInit = afterHeadingsInit.findIndex((h) => h.isToday);
  if (todayIdxInit === -1) {
    return null;
  }

  const todayStartInit = afterHeadingsInit[todayIdxInit].lineIndex;
  const todayEndInit =
    todayIdxInit + 1 < afterHeadingsInit.length
      ? afterHeadingsInit[todayIdxInit + 1].lineIndex
      : workingLines.length;
  const todayAnalyzedInit = analyzeDailySectionLines(
    workingLines,
    todayStartInit + 1,
    todayEndInit
  );
  const availableTodaySubheadings = new Set(
    todayAnalyzedInit.subheadings.map((s) => s.normalizedTitle)
  );

  // Group packets by target bucket ('__default__' or matching subheadingNormalized)
  const bucketOrder: string[] = [];
  const packetsByBucket = new Map<string, CarriedRolloverPacket[]>();

  for (const pkt of packets) {
    const bucketKey =
      pkt.subheadingNormalized && availableTodaySubheadings.has(pkt.subheadingNormalized)
        ? pkt.subheadingNormalized
        : '__default__';
    if (!packetsByBucket.has(bucketKey)) {
      packetsByBucket.set(bucketKey, []);
      bucketOrder.push(bucketKey);
    }
    packetsByBucket.get(bucketKey)!.push(pkt);
  }

  for (const bucketKey of bucketOrder) {
    const bucketPackets = packetsByBucket.get(bucketKey)!;
    const headingsNow = extractDailyDateHeadings(workingLines.join('\n'), settings, referenceDate);
    const todayIdx = headingsNow.findIndex((h) => h.isToday);
    if (todayIdx === -1) continue;

    const todayStart = headingsNow[todayIdx].lineIndex;
    const todayEnd =
      todayIdx + 1 < headingsNow.length ? headingsNow[todayIdx + 1].lineIndex : workingLines.length;

    let rangeStart = todayStart + 1;
    let rangeEnd = todayEnd;

    if (bucketKey !== '__default__') {
      const todayParsed = analyzeDailySectionLines(workingLines, todayStart + 1, todayEnd);
      const targetSub = todayParsed.subheadings.find((s) => s.normalizedTitle === bucketKey);
      if (targetSub) {
        rangeStart = targetSub.lineIndex + 1;
        rangeEnd = targetSub.contentEndIndex;
      }
    } else {
      // For default bucket: if Today starts with a semantic template subheading (not timestamp),
      // stop before the first semantic subheading so unmatched tasks don't enter e.g. Top Priorities
      let probe = todayStart + 1;
      while (probe < todayEnd && isMarkdownBlankLine(workingLines[probe])) {
        probe++;
      }
      if (probe < todayEnd && SUBHEADING_LINE_REGEX.test(workingLines[probe].trim())) {
        const subTitle = workingLines[probe].trim().replace(/^#{3,6}\s+/, '');
        const isTimestampSub = /^\d{1,2}:\d{2}/.test(subTitle);
        if (isTimestampSub) {
          rangeStart = probe + 1;
          const todayParsed = analyzeDailySectionLines(workingLines, todayStart + 1, todayEnd);
          const nextSubAfterTimestamp = todayParsed.subheadings.find((s) => s.lineIndex > probe);
          if (nextSubAfterTimestamp) {
            rangeEnd = nextSubAfterTimestamp.lineIndex;
          }
        } else {
          // Insert directly under Today's date heading before the first semantic subheading
          rangeEnd = probe;
        }
      }
    }

    // Check if target range currently contains ONLY an empty starter placeholder line (- or - [ ])
    const nonBlankInRange: number[] = [];
    for (let i = rangeStart; i < rangeEnd; i++) {
      if (!isMarkdownBlankLine(workingLines[i])) {
        nonBlankInRange.push(i);
      }
    }
    if (
      nonBlankInRange.length === 1 &&
      isEmptyStarterPlaceholderLine(workingLines[nonBlankInRange[0]])
    ) {
      workingLines.splice(nonBlankInRange[0], 1);
      rangeEnd--;
    }

    // Separate packets that can merge into an existing ancestor chain in Today's range
    // from packets that form new top-level/shared merge trees in Today's range.
    const topMergeRoots: RolloverMergeNode[] = [];
    const existingMergeInserts: Array<{
      insertAtLine: number;
      remainingContext: string[];
      subtreeLines: string[];
    }> = [];

    for (const pkt of bucketPackets) {
      if (pkt.contextHeaders.length > 0) {
        const matchInfo = findMatchingParentChainEndInRange(
          workingLines,
          rangeStart,
          rangeEnd,
          pkt.contextHeaders
        );
        if (matchInfo.matchedCount > 0) {
          existingMergeInserts.push({
            insertAtLine: matchInfo.insertAtLine,
            remainingContext: pkt.contextHeaders.slice(matchInfo.matchedCount),
            subtreeLines: pkt.subtreeLines,
          });
          continue;
        }
      }
      insertPathIntoMergeTree(topMergeRoots, pkt.contextHeaders, pkt.subtreeLines);
    }

    // Apply existing-parent merges from bottom to top so line indices don't shift earlier entries
    if (existingMergeInserts.length > 0) {
      const groupedByLine = new Map<number, RolloverMergeNode[]>();
      for (const ins of existingMergeInserts) {
        if (!groupedByLine.has(ins.insertAtLine)) {
          groupedByLine.set(ins.insertAtLine, []);
        }
        insertPathIntoMergeTree(
          groupedByLine.get(ins.insertAtLine)!,
          ins.remainingContext,
          ins.subtreeLines
        );
      }
      const sortedLocations = Array.from(groupedByLine.keys()).sort((a, b) => b - a);
      for (const loc of sortedLocations) {
        const mergedLines = serializeMergeNodes(groupedByLine.get(loc)!);
        workingLines = spliceMarkdownLinesCleanly(workingLines, loc, mergedLines);
      }
    }

    // Insert remaining top-level merged blocks cleanly at the start of the target range
    if (topMergeRoots.length > 0) {
      const topLinesToInsert = serializeMergeNodes(topMergeRoots);
      let insertAt = rangeStart;
      while (insertAt < rangeEnd && isMarkdownBlankLine(workingLines[insertAt])) {
        insertAt++;
      }
      workingLines = spliceMarkdownLinesCleanly(workingLines, insertAt, topLinesToInsert);
    }
  }

  const joined = workingLines.join('\n');
  return joined ? `${joined}\n` : '';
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
      ...(timestampLine ? [timestampLine, ''] : []),
      ...templateLines,
      ...(!hasRecurringToken && recurringLines.length > 0 ? ['', ...recurringLines] : []),
    ];
    return normalizeMarkdownBlockLines(rawLines).join('\n');
  }

  const starterLine = resolveDailyStarterLine(settings, fallbackBody);
  const rawLines: string[] = [];
  if (timestampLine) {
    rawLines.push(timestampLine);
  }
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

/**
 * Detects whether dated sections in daily-notes.md follow newest-first ('desc')
 * or oldest-first ('asc') order, falling back to `dailyNotesInsertPosition`.
 */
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

  // Locate the newly inserted heading line cleanly in updatedLines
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

/**
 * Core structured rollover planner shared by both batch and interactive rollover.
 * Captures each selected root item's full nested subtree, preserves non-moved ancestor
 * lines as context headers, and determines safe line removals without breaking past-day hierarchy.
 */
function buildStructuredRolloverPlan(
  lines: string[],
  headings: DailyDateHeading[],
  selectedLineSet: Set<number>,
  settings: AppSettings,
  referenceDate: Date
): {
  packets: CarriedRolloverPacket[];
  lineIndicesToRemove: Set<number>;
  lineIndicesToDefer: Set<number>;
  movedCount: number;
  removedCount: number;
  deferredCount: number;
  keptCount: number;
} {
  const allowedMarkers = getEffectiveRolloverMarkerSet(settings);
  const preservedMarkers = getEffectivePreservedRolloverMarkerSet(settings);
  const targetMode = settings.rolloverTargetStateMode ?? 'unchecked';
  const markSourceDeferred = Boolean(settings.rolloverMarkSourceDeferred);
  const todayIso = getLocalTodayString(referenceDate);

  const analyzedSections = headings.map((h, idx) => {
    const nextLineIndex = idx + 1 < headings.length ? headings[idx + 1].lineIndex : lines.length;
    return {
      heading: h,
      parsed: analyzeDailySectionLines(lines, h.lineIndex + 1, nextLineIndex),
    };
  });

  const latestDateBySignature = buildLatestDateBySignatureMapFromAnalyzed(
    analyzedSections,
    todayIso
  );

  const todayAnalyzed = analyzedSections.find((s) => s.heading.isToday);
  const existingTodayStructuredSigs = new Set<string>();
  if (todayAnalyzed) {
    for (const item of todayAnalyzed.parsed.items) {
      if (item.checkbox) {
        if (item.structuredSignature) existingTodayStructuredSigs.add(item.structuredSignature);
        if (item.flatSignature) existingTodayStructuredSigs.add(item.flatSignature);
      }
    }
  }

  // Build map of every item in confirmed past sections
  const pastItemMap = new Map<number, AnalyzedListItem>();
  for (const { heading: h, parsed } of analyzedSections) {
    if (!h.isPast) continue;
    for (const item of parsed.items) {
      pastItemMap.set(item.lineIndex, item);
    }
  }

  // Filter selected indices to valid eligible past checkbox lines
  const validSelected = new Set<number>();
  for (const idx of selectedLineSet) {
    const item = pastItemMap.get(idx);
    if (
      item &&
      item.checkbox &&
      item.checkbox.body.trim().length > 0 &&
      allowedMarkers.has(item.checkbox.marker)
    ) {
      validSelected.add(idx);
    }
  }

  if (validSelected.size === 0) {
    return {
      packets: [],
      lineIndicesToRemove: new Set(),
      lineIndicesToDefer: new Set(),
      movedCount: 0,
      removedCount: 0,
      deferredCount: 0,
      keptCount: 0,
    };
  }

  // Identify lines in past sections that MUST stay in the past day:
  // - Any preserved-state line inside validSelected (or any selected line when marking deferred)
  // - Any eligible line NOT in validSelected (plus its non-candidate context)
  // - Any ancestor of a retained line so retained lines never become orphaned indentation
  const mustStayInPast = new Set<number>();
  for (const [, item] of pastItemMap) {
    if (!item.checkbox) continue;
    const isEligible =
      item.checkbox.body.trim().length > 0 && allowedMarkers.has(item.checkbox.marker);
    if (!isEligible) continue;
    const isPreserved = validSelected.has(item.lineIndex)
      ? shouldPreservePastLineOnRollover(item.checkbox.marker, preservedMarkers) ||
        markSourceDeferred
      : false;
    const stays = !validSelected.has(item.lineIndex) || isPreserved;
    if (stays) {
      mustStayInPast.add(item.lineIndex);
      for (const anc of item.ancestors) {
        mustStayInPast.add(anc.lineIndex);
      }
    }
  }

  const packets: CarriedRolloverPacket[] = [];
  const lineIndicesToRemove = new Set<number>();
  const lineIndicesToDefer = new Set<number>();
  let movedCount = 0;

  const isCandidateAlreadyInToday = (candidateItem: AnalyzedListItem): boolean =>
    existingTodayStructuredSigs.has(candidateItem.structuredSignature) ||
    (candidateItem.ancestors.length === 0 &&
      existingTodayStructuredSigs.has(candidateItem.flatSignature));

  const sortedSelected = Array.from(validSelected).sort((a, b) => a - b);
  for (const idx of sortedSelected) {
    const item = pastItemMap.get(idx)!;
    // Skip if an ancestor candidate is ALSO selected (it is carried inside that ancestor's subtree packet)
    if (
      item.ancestors.some(
        (anc) => validSelected.has(anc.lineIndex) && pastItemMap.has(anc.lineIndex)
      )
    ) {
      continue;
    }

    const isAlreadyInToday = isCandidateAlreadyInToday(item);

    // Collect carried subtree lines for this root selected item
    const rawSubtreeIndices: number[] = [];
    let skipUntilLine = -1;

    for (let j = item.lineIndex; j <= item.subtreeEndIndex; j++) {
      if (j <= skipUntilLine) continue;

      const subItem = pastItemMap.get(j);
      if (j > item.lineIndex && subItem && subItem.checkbox) {
        const subEligible =
          subItem.checkbox.body.trim().length > 0 && allowedMarkers.has(subItem.checkbox.marker);
        if (subEligible && (!validSelected.has(j) || isAlreadyInToday)) {
          // Either user explicitly deselected this subtask, OR the parent already exists in Today
          // so eligible selected children will be handled individually and merged under Today's parent.
          skipUntilLine = subItem.subtreeEndIndex;
          continue;
        }
      }

      rawSubtreeIndices.push(j);
    }

    // Determine normalized base indent from the top-most ancestor (or this root item if no ancestors)
    const rootIndentStr = item.ancestors.length > 0 ? item.ancestors[0].indent : item.indent;

    // Context headers are ancestor lines above this root item
    const contextHeaders = item.ancestors.map((anc) =>
      stripLeadingIndent(anc.rawLine, rootIndentStr).replace(/[ \t]+$/, '')
    );

    const formattedSubtreeLines: string[] = [];
    for (const lineIdx of rawSubtreeIndices) {
      const strippedLine = stripLeadingIndent(lines[lineIdx], rootIndentStr);
      const subItem = pastItemMap.get(lineIdx);
      if (subItem && subItem.checkbox) {
        const subEligible =
          subItem.checkbox.body.trim().length > 0 && allowedMarkers.has(subItem.checkbox.marker);
        if (subEligible && validSelected.has(lineIdx)) {
          formattedSubtreeLines.push(formatRolloverLineForToday(strippedLine, targetMode));
          continue;
        }
      }
      formattedSubtreeLines.push(strippedLine.replace(/[ \t]+$/, ''));
    }

    // Trim any trailing blank lines captured inside subtree
    while (
      formattedSubtreeLines.length > 0 &&
      isMarkdownBlankLine(formattedSubtreeLines[formattedSubtreeLines.length - 1])
    ) {
      formattedSubtreeLines.pop();
    }

    // Check if any selected descendant actually needs insertion
    const selectedInSubtree = rawSubtreeIndices.filter((li) => validSelected.has(li));
    if (!isAlreadyInToday && formattedSubtreeLines.length > 0) {
      existingTodayStructuredSigs.add(item.structuredSignature);
      packets.push({
        subheadingNormalized: item.subheadingNormalized,
        contextHeaders,
        subtreeLines: formattedSubtreeLines,
      });
      movedCount += selectedInSubtree.length;
    }

    // Decide which lines from this root subtree should be marked [>] deferred or safely removed from the past day
    for (const lineIdx of rawSubtreeIndices) {
      const subItem = pastItemMap.get(lineIdx);
      if (
        markSourceDeferred &&
        subItem &&
        subItem.checkbox &&
        allowedMarkers.has(subItem.checkbox.marker) &&
        validSelected.has(lineIdx) &&
        !shouldPreservePastLineOnRollover(subItem.checkbox.marker, preservedMarkers) &&
        subItem.checkbox.marker !== '>'
      ) {
        lineIndicesToDefer.add(lineIdx);
        continue;
      }

      if (mustStayInPast.has(lineIdx)) continue;

      if (subItem) {
        // Non-candidate list item (e.g., child bullet or [x] child): only remove if its owning carried parent is being removed
        if (!subItem.checkbox || !allowedMarkers.has(subItem.checkbox.marker)) {
          const owningParent =
            [...subItem.ancestors].reverse().find((a) => validSelected.has(a.lineIndex)) ?? item;
          if (!mustStayInPast.has(owningParent.lineIndex)) {
            lineIndicesToRemove.add(lineIdx);
          }
        } else if (
          validSelected.has(lineIdx) &&
          !shouldPreservePastLineOnRollover(subItem.checkbox.marker, preservedMarkers)
        ) {
          lineIndicesToRemove.add(lineIdx);
        }
      } else {
        // Continuation prose / blank line inside subtree: find nearest owning list item
        let owner: AnalyzedListItem = item;
        for (const candidateLineIdx of rawSubtreeIndices) {
          if (candidateLineIdx > lineIdx) break;
          const maybeOwner = pastItemMap.get(candidateLineIdx);
          if (maybeOwner && lineIdx <= maybeOwner.subtreeEndIndex) {
            owner = maybeOwner;
          }
        }
        if (!mustStayInPast.has(owner.lineIndex)) {
          lineIndicesToRemove.add(lineIdx);
        }
      }
    }
  }

  // Suppress redundant duplicate warning check unused var if any
  void latestDateBySignature;

  let removedCount = 0;
  let deferredCount = 0;
  let keptCount = 0;
  for (const idx of sortedSelected) {
    if (lineIndicesToDefer.has(idx)) {
      deferredCount++;
    } else if (lineIndicesToRemove.has(idx)) {
      removedCount++;
    } else {
      keptCount++;
    }
  }

  return {
    packets,
    lineIndicesToRemove,
    lineIndicesToDefer,
    movedCount,
    removedCount,
    deferredCount,
    keptCount,
  };
}

/**
 * Rolls over unfinished tasks (with full nested subtrees, context headers, and subheading placement)
 * from the most recent confirmed past date section into Today's section.
 */
export function rolloverUnfinishedDailyTasks(
  content: string,
  settings: AppSettings,
  referenceDate: Date = new Date()
): {
  updatedContent: string;
  movedCount: number;
  removedCount: number;
  deferredCount: number;
  keptCount: number;
  sourceHeadingTitle: string | null;
} {
  const headings = extractDailyDateHeadings(content, settings, referenceDate);
  if (headings.length < 2) {
    return {
      updatedContent: content,
      movedCount: 0,
      removedCount: 0,
      deferredCount: 0,
      keptCount: 0,
      sourceHeadingTitle: null,
    };
  }

  const todayIdx = headings.findIndex((h) => h.isToday);
  if (todayIdx === -1) {
    return {
      updatedContent: content,
      movedCount: 0,
      removedCount: 0,
      deferredCount: 0,
      keptCount: 0,
      sourceHeadingTitle: null,
    };
  }

  const cutoffIso = resolveRolloverCutoffIsoDate(settings, referenceDate);
  const candidates = headings
    .map((h, idx) => ({ h, idx }))
    .filter(
      ({ h, idx }) =>
        idx !== todayIdx &&
        Boolean(h.isPast) &&
        h.uncheckedCount > 0 &&
        isIsoDateWithinRolloverLookback(h.isoDate, cutoffIso)
    )
    .sort((a, b) => {
      if (a.h.isoDate && b.h.isoDate) {
        return b.h.isoDate.localeCompare(a.h.isoDate);
      }
      return Math.abs(a.idx - todayIdx) - Math.abs(b.idx - todayIdx);
    });

  if (candidates.length === 0) {
    return {
      updatedContent: content,
      movedCount: 0,
      removedCount: 0,
      deferredCount: 0,
      keptCount: 0,
      sourceHeadingTitle: null,
    };
  }

  const source = candidates[0];
  const analysis = getDailyDocumentAnalysis(content, settings.dailyNotesDateFormat, referenceDate);
  const lines = analysis.lines;
  const sourceEnd =
    source.idx + 1 < headings.length ? headings[source.idx + 1].lineIndex : lines.length;

  const allowedMarkers = getEffectiveRolloverMarkerSet(settings);
  const sourceAnalyzed = analysis.analyzedSections[source.idx].parsed;

  const selectedLineSet = new Set<number>();
  for (const item of sourceAnalyzed.items) {
    if (item.lineIndex >= sourceEnd) continue;
    if (
      item.checkbox &&
      item.checkbox.body.trim().length > 0 &&
      allowedMarkers.has(item.checkbox.marker) &&
      !isSuppressedByNewerDailySection(
        item.structuredSignature,
        item.flatSignature,
        source.h.isoDate,
        analysis.latestDateBySignature
      )
    ) {
      selectedLineSet.add(item.lineIndex);
    }
  }

  if (selectedLineSet.size === 0) {
    return {
      updatedContent: content,
      movedCount: 0,
      removedCount: 0,
      deferredCount: 0,
      keptCount: 0,
      sourceHeadingTitle: source.h.titleText,
    };
  }

  const plan = buildStructuredRolloverPlan(
    lines,
    headings,
    selectedLineSet,
    settings,
    referenceDate
  );

  if (plan.packets.length === 0) {
    return {
      updatedContent: content,
      movedCount: 0,
      removedCount: 0,
      deferredCount: 0,
      keptCount: 0,
      sourceHeadingTitle: source.h.titleText,
    };
  }

  const updatedContent = applyStructuredRolloverPackets(
    content,
    plan.lineIndicesToRemove,
    plan.packets,
    settings,
    referenceDate,
    plan.lineIndicesToDefer
  );
  if (updatedContent === null) {
    return {
      updatedContent: content,
      movedCount: 0,
      removedCount: 0,
      deferredCount: 0,
      keptCount: 0,
      sourceHeadingTitle: source.h.titleText,
    };
  }

  return {
    updatedContent,
    movedCount: plan.movedCount,
    removedCount: plan.removedCount,
    deferredCount: plan.deferredCount,
    keptCount: plan.keptCount,
    sourceHeadingTitle: source.h.titleText,
  };
}

export interface RolloverAncestorHeader {
  lineIndex: number;
  rawLine: string;
  displayText: string;
  marker: MarkdownCheckboxMarker | null;
  indentLevel: number;
}

export interface RolloverAttachedLine {
  lineIndex: number;
  rawLine: string;
  displayText: string;
  relativeIndentLevel: number;
  marker: MarkdownCheckboxMarker | null;
}

export interface RolloverCandidate {
  id: string;
  lineIndex: number;
  rawLine: string;
  displayText: string;
  signature: string;
  flatSignature: string;
  marker: MarkdownCheckboxMarker;
  isDeferred: boolean;
  isInProgress: boolean;
  preservesPastRecord: boolean;
  sourceIsoDate: string | null;
  sourceHeadingTitle: string;
  subheadingTitle: string | null;
  indentLevel: number;
  parentCandidateLineIndex: number | null;
  ancestorHeaders: RolloverAncestorHeader[];
  attachedSubtreeLines: RolloverAttachedLine[];
  isIgnored: boolean;
}

/**
 * Extracts tasks matching the user's configured rollover checkbox states across confirmed
 * past date headings in daily-notes.md along with list hierarchy, ancestor context headers,
 * attached non-candidate subtree lines, and subheading metadata.
 */
export function extractRolloverCandidates(
  content: string,
  settings: AppSettings,
  ignoredSignatures: string[] = [],
  referenceDate: Date = new Date()
): RolloverCandidate[] {
  if (!content) return [];
  const allowedMarkers = getEffectiveRolloverMarkerSet(settings);
  if (allowedMarkers.size === 0) return [];
  const preservedMarkers = getEffectivePreservedRolloverMarkerSet(settings);

  const analysis = getDailyDocumentAnalysis(content, settings.dailyNotesDateFormat, referenceDate);
  if (analysis.analyzedSections.length === 0) return [];

  const {
    lines,
    analyzedSections,
    latestDateBySignature,
    todayExistingSigs: existingTodaySigs,
  } = analysis;

  const cutoffIso = resolveRolloverCutoffIsoDate(settings, referenceDate);
  const ignoredSet = new Set(ignoredSignatures.map((s) => s.trim().toLowerCase()).filter(Boolean));
  const candidates: RolloverCandidate[] = [];

  for (const { heading: h, parsed } of analyzedSections) {
    if (!h.isPast) continue;
    if (!isIsoDateWithinRolloverLookback(h.isoDate, cutoffIso)) continue;

    // Identify eligible candidate line indices in this section so we know which ancestors/children are themselves candidates
    const sectionEligibleLines = new Set<number>();
    for (const item of parsed.items) {
      if (
        item.checkbox &&
        item.checkbox.body.trim().length > 0 &&
        allowedMarkers.has(item.checkbox.marker)
      ) {
        sectionEligibleLines.add(item.lineIndex);
      }
    }

    for (const item of parsed.items) {
      if (
        !item.checkbox ||
        !item.checkbox.body.trim() ||
        !allowedMarkers.has(item.checkbox.marker)
      ) {
        continue;
      }

      if (
        !item.structuredSignature ||
        existingTodaySigs.has(item.structuredSignature) ||
        (item.ancestors.length === 0 && existingTodaySigs.has(item.flatSignature)) ||
        isSuppressedByNewerDailySection(
          item.structuredSignature,
          item.flatSignature,
          h.isoDate,
          latestDateBySignature
        )
      ) {
        continue;
      }

      const ancestorHeaders: RolloverAncestorHeader[] = item.ancestors.map((anc) => ({
        lineIndex: anc.lineIndex,
        rawLine: anc.rawLine,
        displayText: anc.bodyText,
        marker: anc.checkbox ? anc.checkbox.marker : null,
        indentLevel: anc.indentLevel,
      }));

      const parentCandidate = [...item.ancestors]
        .reverse()
        .find((anc) => sectionEligibleLines.has(anc.lineIndex));

      // Collect non-candidate lines directly owned by this item (stopping inside child eligible candidates)
      const attachedSubtreeLines: RolloverAttachedLine[] = [];
      let skipDescendantEnd = -1;
      for (let j = item.lineIndex + 1; j <= item.subtreeEndIndex; j++) {
        if (j <= skipDescendantEnd) continue;
        const desc = parsed.itemByLineIndex.get(j);
        if (desc && sectionEligibleLines.has(j)) {
          skipDescendantEnd = desc.subtreeEndIndex;
          continue;
        }
        const rawDesc = lines[j];
        if (!rawDesc.trim()) continue;
        const descIndentWidth = getIndentWidth((rawDesc.match(/^(\s*)/) || ['', ''])[1]);
        const relLevel = Math.max(1, Math.round((descIndentWidth - item.indentWidth) / 2));
        attachedSubtreeLines.push({
          lineIndex: j,
          rawLine: rawDesc,
          displayText: desc ? desc.bodyText : rawDesc.trim(),
          relativeIndentLevel: relLevel,
          marker: desc?.checkbox ? desc.checkbox.marker : null,
        });
      }

      const isIgnored =
        ignoredSet.has(item.structuredSignature) || ignoredSet.has(item.flatSignature);

      candidates.push({
        id: `${item.lineIndex}:${item.structuredSignature}`,
        lineIndex: item.lineIndex,
        rawLine: item.rawLine.trimEnd(),
        displayText: item.checkbox.body.trim(),
        signature: item.structuredSignature,
        flatSignature: item.flatSignature,
        marker: item.checkbox.marker,
        isDeferred: item.checkbox.marker === '>',
        isInProgress: item.checkbox.marker === '/',
        preservesPastRecord: preservedMarkers.has(item.checkbox.marker),
        sourceIsoDate: h.isoDate,
        sourceHeadingTitle: h.titleText,
        subheadingTitle: item.subheadingTitle,
        indentLevel: item.indentLevel,
        parentCandidateLineIndex: parentCandidate ? parentCandidate.lineIndex : null,
        ancestorHeaders,
        attachedSubtreeLines,
        isIgnored,
      });
    }
  }

  return candidates;
}

/**
 * Moves specifically selected unchecked/open tasks from previous date sections into Today's section,
 * preserving full nested subtrees, ancestor context headers, and matching Today subheadings.
 */
export function rolloverSelectedDailyTasks(
  content: string,
  settings: AppSettings,
  selectedLineIndices: number[],
  referenceDate: Date = new Date()
): {
  updatedContent: string;
  movedCount: number;
  removedCount: number;
  deferredCount: number;
  keptCount: number;
} {
  const selectedSet = new Set(selectedLineIndices);
  if (selectedSet.size === 0) {
    return {
      updatedContent: content,
      movedCount: 0,
      removedCount: 0,
      deferredCount: 0,
      keptCount: 0,
    };
  }

  const normalizedContent = normalizeLineEndings(content);
  const todayIso = getLocalTodayString(referenceDate);
  const ensured = ensureDailyHeadingForDate(normalizedContent, todayIso, settings);
  const workingContent = ensured.updatedContent;

  // Remap selected line indices accurately when ensuring Today inserted lines above any selected rows
  const workingLines = workingContent.split('\n');
  const shiftFrom =
    ensured.created && typeof ensured.shiftFromLineIndex === 'number'
      ? ensured.shiftFromLineIndex
      : 0;
  const shiftDelta =
    ensured.created && typeof ensured.shiftDelta === 'number'
      ? ensured.shiftDelta
      : ensured.created && typeof ensured.prependedLines === 'number'
        ? ensured.prependedLines
        : 0;

  const headings = extractDailyDateHeadings(workingContent, settings, referenceDate);
  const todayIdx = headings.findIndex((h) => h.isToday);
  if (todayIdx === -1) {
    return {
      updatedContent: content,
      movedCount: 0,
      removedCount: 0,
      deferredCount: 0,
      keptCount: 0,
    };
  }

  const shiftedSelectedSet = new Set<number>();
  for (const idx of selectedSet) {
    const targetIdx = idx >= shiftFrom ? idx + shiftDelta : idx;
    if (targetIdx >= 0 && targetIdx < workingLines.length) {
      shiftedSelectedSet.add(targetIdx);
    }
  }

  const plan = buildStructuredRolloverPlan(
    workingLines,
    headings,
    shiftedSelectedSet,
    settings,
    referenceDate
  );

  if (plan.packets.length === 0) {
    return {
      updatedContent: content,
      movedCount: 0,
      removedCount: 0,
      deferredCount: 0,
      keptCount: 0,
    };
  }

  const updatedContent = applyStructuredRolloverPackets(
    workingContent,
    plan.lineIndicesToRemove,
    plan.packets,
    settings,
    referenceDate,
    plan.lineIndicesToDefer
  );
  if (updatedContent === null) {
    return {
      updatedContent: content,
      movedCount: 0,
      removedCount: 0,
      deferredCount: 0,
      keptCount: 0,
    };
  }

  return {
    updatedContent,
    movedCount: plan.movedCount,
    removedCount: plan.removedCount,
    deferredCount: plan.deferredCount,
    keptCount: plan.keptCount,
  };
}

export interface SelectedDailyTaskItem {
  lineIndex: number;
  displayText: string;
  sourceIsoDate: string | null;
}

/**
 * Extracts selected open tasks from confirmed past daily sections alongside their section's ISO date,
 * including ancestor context and short attached child notes when formatting for todo.txt, and
 * removes moved lines cleanly without breaking past-day hierarchy.
 */
export function extractSelectedDailyTasksWithDates(
  content: string,
  settings: AppSettings,
  selectedLineIndices: number[],
  referenceDate: Date = new Date()
): {
  updatedDailyContent: string;
  tasks: SelectedDailyTaskItem[];
  preservedSignatures: string[];
  removedCount: number;
  deferredCount: number;
  keptCount: number;
} {
  const selectedSet = new Set(selectedLineIndices);
  if (selectedSet.size === 0 || !content) {
    return {
      updatedDailyContent: content,
      tasks: [],
      preservedSignatures: [],
      removedCount: 0,
      deferredCount: 0,
      keptCount: 0,
    };
  }

  const normalizedContent = normalizeLineEndings(content);
  const lines = normalizedContent.split('\n');
  const headings = extractDailyDateHeadings(normalizedContent, settings, referenceDate);
  const allowedMarkers = getEffectiveRolloverMarkerSet(settings);
  const preservedMarkers = getEffectivePreservedRolloverMarkerSet(settings);
  const markSourceDeferred = Boolean(settings.rolloverMarkSourceDeferred);

  const pastItemMap = new Map<number, { item: AnalyzedListItem; sourceIsoDate: string }>();
  for (let hIdx = 0; hIdx < headings.length; hIdx++) {
    const h = headings[hIdx];
    if (!h.isPast || !h.isoDate) continue;
    const sectionEnd = hIdx + 1 < headings.length ? headings[hIdx + 1].lineIndex : lines.length;
    const parsed = analyzeDailySectionLines(lines, h.lineIndex + 1, sectionEnd);
    for (const item of parsed.items) {
      pastItemMap.set(item.lineIndex, { item, sourceIsoDate: h.isoDate });
    }
  }

  const validSelected = new Set<number>();
  for (const idx of selectedSet) {
    const entry = pastItemMap.get(idx);
    if (
      entry &&
      entry.item.checkbox &&
      entry.item.checkbox.body.trim().length > 0 &&
      allowedMarkers.has(entry.item.checkbox.marker)
    ) {
      validSelected.add(idx);
    }
  }

  if (validSelected.size === 0) {
    return {
      updatedDailyContent: content,
      tasks: [],
      preservedSignatures: [],
      removedCount: 0,
      deferredCount: 0,
      keptCount: 0,
    };
  }

  // Keep any ancestor that owns an unselected, preserved, or deferred line so past-day indentation stays intact
  const mustStayInPast = new Set<number>();
  for (const [idx, { item }] of pastItemMap) {
    if (!item.checkbox) continue;
    const isEligible =
      item.checkbox.body.trim().length > 0 && allowedMarkers.has(item.checkbox.marker);
    if (!isEligible) continue;
    const isPreserved = validSelected.has(idx)
      ? shouldPreservePastLineOnRollover(item.checkbox.marker, preservedMarkers) ||
        markSourceDeferred
      : false;
    if (!validSelected.has(idx) || isPreserved) {
      mustStayInPast.add(idx);
      for (const anc of item.ancestors) {
        mustStayInPast.add(anc.lineIndex);
      }
    }
  }

  const tasks: SelectedDailyTaskItem[] = [];
  const validIndicesToRemove = new Set<number>();
  const lineIndicesToDefer = new Set<number>();
  const preservedSignatures: string[] = [];
  let removedCount = 0;
  let deferredCount = 0;
  let keptCount = 0;

  for (const idx of Array.from(validSelected).sort((a, b) => a - b)) {
    const entry = pastItemMap.get(idx)!;
    const { item, sourceIsoDate } = entry;
    const body = item.checkbox!.body.trim();
    if (!body) continue;

    // Preserve ancestor context in todo.txt displayText when moving a nested subtask
    const ancestorPrefix =
      item.ancestors.length > 0
        ? item.ancestors
            .map((a) => a.bodyText.trim())
            .filter(Boolean)
            .join(' / ')
        : '';
    const displayText = ancestorPrefix ? `${ancestorPrefix}: ${body}` : body;

    tasks.push({
      lineIndex: idx,
      displayText,
      sourceIsoDate,
    });

    if (shouldPreservePastLineOnRollover(item.checkbox!.marker, preservedMarkers)) {
      preservedSignatures.push(item.structuredSignature);
      keptCount++;
    } else if (markSourceDeferred) {
      if (item.checkbox!.marker !== '>') {
        lineIndicesToDefer.add(idx);
        deferredCount++;
      } else {
        keptCount++;
      }
      preservedSignatures.push(item.structuredSignature);
    } else {
      validIndicesToRemove.add(idx);
      removedCount++;
      // Remove any non-candidate children directly owned by this item if this item doesn't stay
      if (!mustStayInPast.has(idx)) {
        let skipEnd = -1;
        for (let j = idx + 1; j <= item.subtreeEndIndex; j++) {
          if (j <= skipEnd) continue;
          const desc = pastItemMap.get(j)?.item;
          if (desc && desc.checkbox && allowedMarkers.has(desc.checkbox.marker)) {
            skipEnd = desc.subtreeEndIndex;
            continue;
          }
          if (!mustStayInPast.has(j)) {
            validIndicesToRemove.add(j);
          }
        }
      }
    }
  }

  if (tasks.length === 0) {
    return {
      updatedDailyContent: content,
      tasks: [],
      preservedSignatures: [],
      removedCount: 0,
      deferredCount: 0,
      keptCount: 0,
    };
  }

  if (validIndicesToRemove.size === 0 && lineIndicesToDefer.size === 0) {
    return {
      updatedDailyContent: normalizedContent,
      tasks,
      preservedSignatures: Array.from(new Set(preservedSignatures)),
      removedCount,
      deferredCount,
      keptCount,
    };
  }

  const hadTrailingNewline = normalizedContent.endsWith('\n');
  const bodyLines = hadTrailingNewline ? lines.slice(0, -1) : [...lines];
  for (const idx of lineIndicesToDefer) {
    if (idx >= 0 && idx < bodyLines.length) {
      bodyLines[idx] = markCheckboxLineDeferred(bodyLines[idx]);
    }
  }
  const remainingLines =
    validIndicesToRemove.size > 0
      ? removeMarkdownLinesCleanly(bodyLines, validIndicesToRemove)
      : bodyLines;
  const joined = remainingLines.join('\n');
  return {
    updatedDailyContent: joined ? (hadTrailingNewline ? `${joined}\n` : joined) : '',
    tasks,
    preservedSignatures: Array.from(new Set(preservedSignatures)),
    removedCount,
    deferredCount,
    keptCount,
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

export interface DailyHeadingProgress {
  lineIndex: number; // 0-indexed
  isoDate: string | null;
  titleText: string;
  isToday: boolean;
  isPast: boolean;
  completedCount: number;
  totalCount: number;
  rolloverLineIndices: number[];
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

    // Trim trailing blank separator lines so adjacent folded headings retain clean breathing room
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
 * and ignoring fenced code blocks) and eligible rollover task line indices for every dated section
 * in daily-notes.md.
 */
export interface DailyRolloverScope {
  isoDate: string | null;
  headingTitle: string;
}

export function computeDailyDateHeadingProgress(
  content: string,
  settings: Pick<
    AppSettings,
    'dailyNotesDateFormat' | 'rolloverCheckboxStates' | 'rolloverTargetStateMode'
  > & {
    rolloverLookbackDays?: AppSettings['rolloverLookbackDays'];
    ignoredRolloverTasks?: AppSettings['ignoredRolloverTasks'];
  },
  referenceDate: Date = new Date()
): DailyHeadingProgress[] {
  if (!content) return [];
  const allowedMarkers = getEffectiveRolloverMarkerSet(settings);
  const analysis = getDailyDocumentAnalysis(content, settings.dailyNotesDateFormat, referenceDate);
  if (analysis.analyzedSections.length === 0) return [];

  const cutoffIso = resolveRolloverCutoffIsoDate(settings, referenceDate);
  const normalizedIgnored = (settings.ignoredRolloverTasks ?? [])
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
    .sort();
  const ignoredSet = new Set(normalizedIgnored);

  const cacheKey = `${analysis.analysisKey}|${getMarkerSetCacheToken(allowedMarkers)}|${cutoffIso ?? 'all'}|${normalizedIgnored.join('\u0000')}`;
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

      // Cancelled tasks `[-]` are omitted from progress ratios so they do not penalize completion counts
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
        !ignoredSet.has(item.structuredSignature) &&
        !ignoredSet.has(item.flatSignature) &&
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

/**
 * Rolls all eligible unfinished items from a single past date heading into Today's section,
 * automatically creating Today's heading first if needed while preserving subtrees and context.
 */
export function rolloverSingleDailySectionToToday(
  content: string,
  sectionLineIndex: number,
  settings: AppSettings,
  referenceDate: Date = new Date()
): {
  updatedContent: string;
  movedCount: number;
  removedCount: number;
  deferredCount: number;
  keptCount: number;
  sourceHeadingTitle: string | null;
} {
  const progressList = computeDailyDateHeadingProgress(content, settings, referenceDate);
  const targetSection = progressList.find((p) => p.lineIndex === sectionLineIndex);
  if (!targetSection || !targetSection.isPast || targetSection.rolloverLineIndices.length === 0) {
    return {
      updatedContent: content,
      movedCount: 0,
      removedCount: 0,
      deferredCount: 0,
      keptCount: 0,
      sourceHeadingTitle: targetSection?.titleText ?? null,
    };
  }

  const res = rolloverSelectedDailyTasks(
    content,
    settings,
    targetSection.rolloverLineIndices,
    referenceDate
  );

  return {
    updatedContent: res.updatedContent,
    movedCount: res.movedCount,
    removedCount: res.removedCount,
    deferredCount: res.deferredCount,
    keptCount: res.keptCount,
    sourceHeadingTitle: targetSection.titleText,
  };
}

export type PreviousDayOpenMarker = ' ' | '/' | '>';
export type ReviewableDailyMarker = ' ' | '/' | '>' | '<';
export type PreviousDayTargetStatus = MarkdownCheckboxMarker;

export interface PreviousDayOpenItem {
  id: string;
  lineIndex: number;
  rawLine: string;
  marker: PreviousDayOpenMarker;
  body: string;
  rawBody: string;
  admonitionSymbol?: CheckboxAdmonitionSymbol;
  signature: string;
  flatSignature: string;
  sourceIsoDate: string | null;
  sourceHeadingTitle: string;
  subheading: string | null;
  ancestorHeaders: RolloverAncestorHeader[];
}

export interface ReviewableDailyItem extends Omit<PreviousDayOpenItem, 'marker'> {
  marker: ReviewableDailyMarker;
  alreadyInTodo?: boolean;
}

export interface UpdatePreviousDayItemStatusResult {
  updatedContent: string;
  changed: boolean;
  addedToToday: boolean;
  pastLineAction: 'deferred' | 'scheduled' | 'kept' | 'unchanged';
  previousMarker: MarkdownCheckboxMarker | null;
  nextMarker: PreviousDayTargetStatus;
  reason?:
    'invalid-line' | 'not-past-section' | 'not-open-item' | 'deferred-noop' | 'already-in-today';
}

export interface BatchUpdatePreviousDayResult {
  updatedContent: string;
  changed: boolean;
  updatedCount: number;
  addedToTodayCount: number;
  deferredPastCount: number;
  skippedCount: number;
}

const PREVIOUS_DAY_OPEN_MARKERS = new Set<MarkdownCheckboxMarker>([' ', '/', '>']);
const REVIEWABLE_DAILY_MARKERS = new Set<MarkdownCheckboxMarker>([' ', '/', '>', '<']);

/**
 * Extracts `[ ]`, `[/]`, and `[>]` open items from confirmed past Daily Notes headings
 * within the configured lookback window (independent of `rolloverCheckboxStates`),
 * suppressing duplicates already present in Today or newer headings and respecting
 * manual `ignoredRolloverTasks`. Results are ordered newest past day first while
 * preserving document line order within each day.
 */
export function extractPreviousDayOpenItems(
  content: string,
  settings: AppSettings,
  ignoredSignatures: string[] = [],
  referenceDate: Date = new Date()
): PreviousDayOpenItem[] {
  if (!content) return [];
  const analysis = getDailyDocumentAnalysis(content, settings.dailyNotesDateFormat, referenceDate);
  if (analysis.analyzedSections.length === 0) return [];

  const { analyzedSections, latestDateBySignature, todayExistingSigs } = analysis;
  const cutoffIso = resolveRolloverCutoffIsoDate(settings, referenceDate);
  const ignoredSet = new Set(ignoredSignatures.map((s) => s.trim().toLowerCase()).filter(Boolean));
  const items: PreviousDayOpenItem[] = [];

  for (const { heading: h, parsed } of analyzedSections) {
    if (!h.isPast) continue;
    if (!isIsoDateWithinRolloverLookback(h.isoDate, cutoffIso)) continue;

    for (const item of parsed.items) {
      if (!item.checkbox) continue;
      const marker = item.checkbox.marker;
      if (!PREVIOUS_DAY_OPEN_MARKERS.has(marker)) continue;

      const rawBody = item.checkbox.body.trim();
      if (!rawBody) continue;
      const admonitionMatch = matchCheckboxBodyAdmonition(rawBody);
      const displayBody = admonitionMatch
        ? rawBody.slice(admonitionMatch.symbol.length).trim()
        : rawBody;
      if (!displayBody) continue;

      if (
        !item.structuredSignature ||
        todayExistingSigs.has(item.structuredSignature) ||
        (item.ancestors.length === 0 && todayExistingSigs.has(item.flatSignature)) ||
        isSuppressedByNewerDailySection(
          item.structuredSignature,
          item.flatSignature,
          h.isoDate,
          latestDateBySignature
        ) ||
        ignoredSet.has(item.structuredSignature) ||
        ignoredSet.has(item.flatSignature)
      ) {
        continue;
      }

      const ancestorHeaders: RolloverAncestorHeader[] = item.ancestors.map((anc) => ({
        lineIndex: anc.lineIndex,
        rawLine: anc.rawLine,
        displayText: anc.bodyText,
        marker: anc.checkbox ? anc.checkbox.marker : null,
        indentLevel: anc.indentLevel,
      }));

      items.push({
        id: `prev-${item.lineIndex}:${item.structuredSignature}`,
        lineIndex: item.lineIndex,
        rawLine: item.rawLine.trimEnd(),
        marker: marker as PreviousDayOpenMarker,
        body: displayBody,
        rawBody,
        ...(admonitionMatch ? { admonitionSymbol: admonitionMatch.symbol } : {}),
        signature: item.structuredSignature,
        flatSignature: item.flatSignature,
        sourceIsoDate: h.isoDate,
        sourceHeadingTitle: h.titleText,
        subheading: item.subheadingTitle,
        ancestorHeaders,
      });
    }
  }

  items.sort((a, b) => {
    const isoA = a.sourceIsoDate ?? '';
    const isoB = b.sourceIsoDate ?? '';
    if (isoA !== isoB) {
      return isoB.localeCompare(isoA);
    }
    return a.lineIndex - b.lineIndex;
  });

  return items;
}

/**
 * Updates the status of an open item from a past Daily Notes section:
 * - For `Deferred` (`'>'`): marks empty `[ ]` past-day lines `[>]` in place WITHOUT creating
 *   Today's heading or adding any entry to Today. Leaves `[/]` and `[>]` unchanged (no-op).
 * - For `Done` (`'x'`), `In Progress` (`'/'`), or `Cancelled` (`'-'`):
 *   - Marks empty `[ ]` past-day lines `[>]`; leaves `[/]` and `[>]` unchanged.
 *   - Auto-creates Today's heading if missing and adds the entry with the chosen status,
 *     preserving subheading placement and ancestor context headers without duplicating
 *     an already-present entry in Today.
 */
export function updatePreviousDayItemStatus(
  content: string,
  lineIndex: number,
  targetMarker: PreviousDayTargetStatus,
  settings: AppSettings,
  referenceDate: Date = new Date()
): UpdatePreviousDayItemStatusResult {
  const noChange = (
    reason: UpdatePreviousDayItemStatusResult['reason'],
    previousMarker: MarkdownCheckboxMarker | null = null
  ): UpdatePreviousDayItemStatusResult => ({
    updatedContent: content,
    changed: false,
    addedToToday: false,
    pastLineAction: 'unchanged',
    previousMarker,
    nextMarker: targetMarker,
    reason,
  });

  if (!content || lineIndex < 0) {
    return noChange('invalid-line');
  }

  const lineEnding = content.includes('\r\n') ? '\r\n' : '\n';
  const normalizedContent = normalizeLineEndings(content);
  const rawLines = normalizedContent.split('\n');
  if (lineIndex >= rawLines.length) {
    return noChange('invalid-line');
  }

  const restoreLineEnding = (text: string): string =>
    lineEnding === '\r\n' ? text.replace(/\n/g, '\r\n') : text;

  const initialHeadings = extractDailyDateHeadings(normalizedContent, settings, referenceDate);
  let sourceSectionIdx = -1;
  for (let i = 0; i < initialHeadings.length; i++) {
    const h = initialHeadings[i];
    const nextLine =
      i + 1 < initialHeadings.length ? initialHeadings[i + 1].lineIndex : rawLines.length;
    if (lineIndex > h.lineIndex && lineIndex < nextLine) {
      sourceSectionIdx = i;
      break;
    }
  }
  if (sourceSectionIdx === -1 || !initialHeadings[sourceSectionIdx].isPast) {
    return noChange('not-past-section');
  }

  const sourceHeading = initialHeadings[sourceSectionIdx];
  const sourceSectionEnd =
    sourceSectionIdx + 1 < initialHeadings.length
      ? initialHeadings[sourceSectionIdx + 1].lineIndex
      : rawLines.length;
  const sourceParsed = analyzeDailySectionLines(
    rawLines,
    sourceHeading.lineIndex + 1,
    sourceSectionEnd
  );
  const sourceItem = sourceParsed.itemByLineIndex.get(lineIndex);
  if (!sourceItem || !sourceItem.checkbox || !sourceItem.checkbox.body.trim()) {
    return noChange('invalid-line');
  }

  const prevMarker = sourceItem.checkbox.marker;
  if (!PREVIOUS_DAY_OPEN_MARKERS.has(prevMarker)) {
    return noChange('not-open-item', prevMarker);
  }

  // Deferred updates empty [ ] lines in place on the past day ONLY (never touches Today)
  if (targetMarker === '>') {
    if (prevMarker !== ' ') {
      return noChange('deferred-noop', prevMarker);
    }
    const nextLines = [...rawLines];
    nextLines[lineIndex] = markCheckboxLineDeferred(nextLines[lineIndex]);
    return {
      updatedContent: restoreLineEnding(nextLines.join('\n')),
      changed: true,
      addedToToday: false,
      pastLineAction: 'deferred',
      previousMarker: prevMarker,
      nextMarker: '>',
    };
  }

  // Scheduled updates the past-day line in place to [<] ONLY (never duplicates into Today; bridges to todo.txt)
  if (targetMarker === '<') {
    const nextLine = setCheckboxLineMarker(rawLines[lineIndex], '<');
    if (nextLine === rawLines[lineIndex]) {
      return noChange('not-open-item', prevMarker);
    }
    const nextLines = [...rawLines];
    nextLines[lineIndex] = nextLine;
    return {
      updatedContent: restoreLineEnding(nextLines.join('\n')),
      changed: true,
      addedToToday: false,
      pastLineAction: 'scheduled',
      previousMarker: prevMarker,
      nextMarker: '<',
    };
  }

  const todayIso = getLocalTodayString(referenceDate);
  const ensured = ensureDailyHeadingForDate(normalizedContent, todayIso, settings);
  const workingContent = ensured.updatedContent;
  const workingLines = workingContent.split('\n');

  const shiftFrom =
    ensured.created && typeof ensured.shiftFromLineIndex === 'number'
      ? ensured.shiftFromLineIndex
      : 0;
  const shiftDelta =
    ensured.created && typeof ensured.shiftDelta === 'number'
      ? ensured.shiftDelta
      : ensured.created && typeof ensured.prependedLines === 'number'
        ? ensured.prependedLines
        : 0;
  const shiftedLineIndex = lineIndex >= shiftFrom ? lineIndex + shiftDelta : lineIndex;

  if (shiftedLineIndex < 0 || shiftedLineIndex >= workingLines.length) {
    return noChange('invalid-line', prevMarker);
  }

  const workingHeadings = extractDailyDateHeadings(workingContent, settings, referenceDate);
  let shiftedSectionIdx = -1;
  let todayIdx = -1;
  for (let i = 0; i < workingHeadings.length; i++) {
    const h = workingHeadings[i];
    if (h.isToday && todayIdx === -1) todayIdx = i;
    const nextLine =
      i + 1 < workingHeadings.length ? workingHeadings[i + 1].lineIndex : workingLines.length;
    if (shiftedLineIndex > h.lineIndex && shiftedLineIndex < nextLine) {
      shiftedSectionIdx = i;
    }
  }
  if (shiftedSectionIdx === -1 || todayIdx === -1) {
    return noChange('not-past-section', prevMarker);
  }

  const shiftedHeading = workingHeadings[shiftedSectionIdx];
  const shiftedEnd =
    shiftedSectionIdx + 1 < workingHeadings.length
      ? workingHeadings[shiftedSectionIdx + 1].lineIndex
      : workingLines.length;
  const shiftedParsed = analyzeDailySectionLines(
    workingLines,
    shiftedHeading.lineIndex + 1,
    shiftedEnd
  );
  const shiftedItem = shiftedParsed.itemByLineIndex.get(shiftedLineIndex);
  if (!shiftedItem || !shiftedItem.checkbox) {
    return noChange('invalid-line', prevMarker);
  }

  const todayHeading = workingHeadings[todayIdx];
  const todayEnd =
    todayIdx + 1 < workingHeadings.length
      ? workingHeadings[todayIdx + 1].lineIndex
      : workingLines.length;
  const todayParsed = analyzeDailySectionLines(workingLines, todayHeading.lineIndex + 1, todayEnd);
  const existingTodaySigs = new Set<string>();
  for (const item of todayParsed.items) {
    if (item.checkbox) {
      if (item.structuredSignature) existingTodaySigs.add(item.structuredSignature);
      if (item.flatSignature) existingTodaySigs.add(item.flatSignature);
    }
  }

  const alreadyInToday =
    existingTodaySigs.has(shiftedItem.structuredSignature) ||
    (shiftedItem.ancestors.length === 0 && existingTodaySigs.has(shiftedItem.flatSignature));

  const shouldDeferPast = prevMarker === ' ';
  const pastLineAction: 'deferred' | 'kept' = shouldDeferPast ? 'deferred' : 'kept';

  if (alreadyInToday) {
    if (!shouldDeferPast) {
      return noChange('already-in-today', prevMarker);
    }
    const nextLines = [...rawLines];
    nextLines[lineIndex] = markCheckboxLineDeferred(nextLines[lineIndex]);
    return {
      updatedContent: restoreLineEnding(nextLines.join('\n')),
      changed: true,
      addedToToday: false,
      pastLineAction: 'deferred',
      previousMarker: prevMarker,
      nextMarker: targetMarker,
      reason: 'already-in-today',
    };
  }

  const rootIndentStr =
    shiftedItem.ancestors.length > 0 ? shiftedItem.ancestors[0].indent : shiftedItem.indent;
  const contextHeaders = shiftedItem.ancestors.map((anc) =>
    stripLeadingIndent(anc.rawLine, rootIndentStr).replace(/[ \t]+$/, '')
  );
  const targetLine = setCheckboxLineMarker(
    stripLeadingIndent(workingLines[shiftedLineIndex], rootIndentStr),
    targetMarker
  );
  const packet: CarriedRolloverPacket = {
    subheadingNormalized: shiftedItem.subheadingNormalized,
    contextHeaders,
    subtreeLines: [targetLine],
  };

  const lineIndicesToDefer = shouldDeferPast ? new Set<number>([shiftedLineIndex]) : undefined;
  const applied = applyStructuredRolloverPackets(
    workingContent,
    new Set(),
    [packet],
    settings,
    referenceDate,
    lineIndicesToDefer
  );
  if (applied === null) {
    return noChange('not-past-section', prevMarker);
  }

  return {
    updatedContent: restoreLineEnding(applied),
    changed: true,
    addedToToday: true,
    pastLineAction,
    previousMarker: prevMarker,
    nextMarker: targetMarker,
  };
}

/**
 * Updates the checkbox marker of a single Daily Notes line in place (used by the
 * Today tab's status caret menu for Today's own checklist items and Completed Today rows).
 */
export function setDailyCheckboxLineMarkerInContent(
  content: string,
  lineIndex: number,
  expectedRawLine: string,
  targetMarker: MarkdownCheckboxMarker
): { updatedContent: string; changed: boolean; error?: string } {
  if (!content || lineIndex < 0) {
    return { updatedContent: content, changed: false, error: 'Could not locate that line.' };
  }
  const lineEnding = content.includes('\r\n') ? '\r\n' : '\n';
  const normalized = normalizeLineEndings(content);
  const lines = normalized.split('\n');
  if (lineIndex >= lines.length) {
    return { updatedContent: content, changed: false, error: 'Line no longer exists.' };
  }
  const currentLine = lines[lineIndex];
  if (expectedRawLine && currentLine.trimEnd() !== expectedRawLine.trimEnd()) {
    return {
      updatedContent: content,
      changed: false,
      error: 'That item changed since loading. Please try again.',
    };
  }
  const parsed = matchMarkdownCheckboxLine(currentLine);
  if (!parsed) {
    return { updatedContent: content, changed: false, error: 'Line is not a checklist item.' };
  }
  const nextLine = setCheckboxLineMarker(currentLine, targetMarker);
  if (nextLine === currentLine) {
    return { updatedContent: content, changed: false };
  }
  lines[lineIndex] = nextLine;
  const restored = lineEnding === '\r\n' ? lines.join('\r\n') : lines.join('\n');
  return { updatedContent: restored, changed: true };
}

/**
 * Toggles, swaps, or removes an admonition symbol (`!`, `*`, `?`, `"`) on a single
 * Daily Notes checkbox line in place (never duplicates into Today).
 */
export function toggleDailyCheckboxLineAdmonitionInContent(
  content: string,
  lineIndex: number,
  expectedRawLine: string,
  symbol: CheckboxAdmonitionSymbol
): { updatedContent: string; changed: boolean; error?: string } {
  if (!content || lineIndex < 0) {
    return { updatedContent: content, changed: false, error: 'Could not locate that line.' };
  }
  const lineEnding = content.includes('\r\n') ? '\r\n' : '\n';
  const normalized = normalizeLineEndings(content);
  const lines = normalized.split('\n');
  if (lineIndex >= lines.length) {
    return { updatedContent: content, changed: false, error: 'Line no longer exists.' };
  }
  const currentLine = lines[lineIndex];
  if (expectedRawLine && currentLine.trimEnd() !== expectedRawLine.trimEnd()) {
    return {
      updatedContent: content,
      changed: false,
      error: 'That item changed since loading. Please try again.',
    };
  }
  const nextLine = toggleAdmonitionOnCheckboxLine(currentLine, symbol);
  if (nextLine === null) {
    return { updatedContent: content, changed: false, error: 'Line is not a checklist item.' };
  }
  if (nextLine === currentLine) {
    return { updatedContent: content, changed: false };
  }
  lines[lineIndex] = nextLine;
  const restored = lineEnding === '\r\n' ? lines.join('\r\n') : lines.join('\n');
  return { updatedContent: restored, changed: true };
}

/**
 * Marks one or more Daily Notes checklist lines as `[<]` Scheduled in place
 * (used when migrating selected items to `todo.txt`).
 */
export function markDailyLinesScheduled(
  content: string,
  lineIndices: number[]
): { updatedContent: string; changed: boolean; updatedCount: number } {
  if (!content || lineIndices.length === 0) {
    return { updatedContent: content, changed: false, updatedCount: 0 };
  }
  const lineEnding = content.includes('\r\n') ? '\r\n' : '\n';
  const lines = normalizeLineEndings(content).split('\n');
  const uniqueIndices = Array.from(new Set(lineIndices)).sort((a, b) => b - a);
  let updatedCount = 0;

  for (const idx of uniqueIndices) {
    if (idx < 0 || idx >= lines.length) continue;
    const parsed = matchMarkdownCheckboxLine(lines[idx]);
    if (!parsed) continue;
    const nextLine = setCheckboxLineMarker(lines[idx], '<');
    if (nextLine !== lines[idx]) {
      lines[idx] = nextLine;
      updatedCount++;
    }
  }

  if (updatedCount === 0) {
    return { updatedContent: content, changed: false, updatedCount: 0 };
  }
  return {
    updatedContent: lineEnding === '\r\n' ? lines.join('\r\n') : lines.join('\n'),
    changed: true,
    updatedCount,
  };
}

/**
 * Atomically updates multiple open items from past Daily Notes sections.
 * Iterates from highest to lowest line index (handling Today header insertions)
 * so indices stay stable across a single undoable transaction.
 */
export function batchUpdatePreviousDayItemStatus(
  content: string,
  lineIndices: number[],
  targetMarker: PreviousDayTargetStatus,
  settings: AppSettings,
  referenceDate: Date = new Date()
): BatchUpdatePreviousDayResult {
  if (!content || lineIndices.length === 0) {
    return {
      updatedContent: content,
      changed: false,
      updatedCount: 0,
      addedToTodayCount: 0,
      deferredPastCount: 0,
      skippedCount: 0,
    };
  }

  // Process descending by lineIndex so edits within/below don't shift earlier line numbers.
  // If ensureDailyHeadingForDate inserts a heading above an earlier item, re-resolve via rawLine match.
  const originalLines = normalizeLineEndings(content).split('\n');
  const targets = Array.from(new Set(lineIndices))
    .filter((i) => i >= 0 && i < originalLines.length)
    .sort((a, b) => b - a)
    .map((lineIndex) => ({
      origIndex: lineIndex,
      rawLine: originalLines[lineIndex],
    }));

  let working = content;
  let updatedCount = 0;
  let addedToTodayCount = 0;
  let deferredPastCount = 0;
  let skippedCount = 0;

  for (const target of targets) {
    const workingLines = normalizeLineEndings(working).split('\n');
    let resolvedIdx = target.origIndex;
    if (resolvedIdx >= workingLines.length || workingLines[resolvedIdx] !== target.rawLine) {
      // Find shifted index (heading may have been prepended on the first insert)
      const delta = workingLines.length - originalLines.length;
      const shifted = target.origIndex + delta;
      if (
        shifted >= 0 &&
        shifted < workingLines.length &&
        workingLines[shifted] === target.rawLine
      ) {
        resolvedIdx = shifted;
      } else {
        const fallback = workingLines.findIndex((l) => l === target.rawLine);
        if (fallback !== -1) {
          resolvedIdx = fallback;
        }
      }
    }

    const res = updatePreviousDayItemStatus(
      working,
      resolvedIdx,
      targetMarker,
      settings,
      referenceDate
    );
    if (res.changed) {
      working = res.updatedContent;
      updatedCount++;
      if (res.addedToToday) addedToTodayCount++;
      if (res.pastLineAction === 'deferred') deferredPastCount++;
    } else {
      skippedCount++;
    }
  }

  return {
    updatedContent: working,
    changed: updatedCount > 0,
    updatedCount,
    addedToTodayCount,
    deferredPastCount,
    skippedCount,
  };
}

/**
 * Extracts incomplete/deferred (`[ ]`, `[/]`, `[>]`) and scheduled (`[<]`) items
 * from past Daily Notes headings within the lookback window for the Review mass-triage modal.
 */
export function extractReviewableDailyItems(
  content: string,
  settings: AppSettings,
  referenceDate: Date = new Date(),
  activeTodoDedupSet?: Set<string>
): ReviewableDailyItem[] {
  if (!content) return [];
  const analysis = getDailyDocumentAnalysis(content, settings.dailyNotesDateFormat, referenceDate);
  if (analysis.analyzedSections.length === 0) return [];

  const { analyzedSections, latestDateBySignature, todayExistingSigs } = analysis;
  const cutoffIso = resolveRolloverCutoffIsoDate(settings, referenceDate);
  const items: ReviewableDailyItem[] = [];

  for (const { heading: h, parsed } of analyzedSections) {
    if (!h.isPast) continue;
    if (!isIsoDateWithinRolloverLookback(h.isoDate, cutoffIso)) continue;

    for (const item of parsed.items) {
      if (!item.checkbox) continue;
      const marker = item.checkbox.marker;
      if (!REVIEWABLE_DAILY_MARKERS.has(marker)) continue;

      const rawBody = item.checkbox.body.trim();
      if (!rawBody) continue;
      const admonitionMatch = matchCheckboxBodyAdmonition(rawBody);
      const displayBody = admonitionMatch
        ? rawBody.slice(admonitionMatch.symbol.length).trim()
        : rawBody;
      if (!displayBody) continue;

      // For open/deferred items, suppress ones already carried into Today or newer headings.
      // Always keep `[<]` Scheduled items visible so users can confirm/migrate them to todo.txt.
      if (marker !== '<') {
        if (
          !item.structuredSignature ||
          todayExistingSigs.has(item.structuredSignature) ||
          (item.ancestors.length === 0 && todayExistingSigs.has(item.flatSignature)) ||
          isSuppressedByNewerDailySection(
            item.structuredSignature,
            item.flatSignature,
            h.isoDate,
            latestDateBySignature
          )
        ) {
          continue;
        }
      }

      const normForTodo = displayBody
        .replace(/^\([A-Za-z]\)\s+/, '')
        .replace(/^\d{4}-\d{2}-\d{2}\s+/, '')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase();
      const alreadyInTodo =
        marker === '<' && activeTodoDedupSet ? activeTodoDedupSet.has(normForTodo) : undefined;

      const ancestorHeaders: RolloverAncestorHeader[] = item.ancestors.map((anc) => ({
        lineIndex: anc.lineIndex,
        rawLine: anc.rawLine,
        displayText: anc.bodyText,
        marker: anc.checkbox ? anc.checkbox.marker : null,
        indentLevel: anc.indentLevel,
      }));

      items.push({
        id: `rev-${item.lineIndex}:${item.structuredSignature || normForTodo}`,
        lineIndex: item.lineIndex,
        rawLine: item.rawLine.trimEnd(),
        marker: marker as ReviewableDailyMarker,
        body: displayBody,
        rawBody,
        ...(admonitionMatch ? { admonitionSymbol: admonitionMatch.symbol } : {}),
        ...(typeof alreadyInTodo === 'boolean' ? { alreadyInTodo } : {}),
        signature: item.structuredSignature,
        flatSignature: item.flatSignature,
        sourceIsoDate: h.isoDate,
        sourceHeadingTitle: h.titleText,
        subheading: item.subheadingTitle,
        ancestorHeaders,
      });
    }
  }

  items.sort((a, b) => {
    const isoA = a.sourceIsoDate ?? '';
    const isoB = b.sourceIsoDate ?? '';
    if (isoA !== isoB) {
      return isoB.localeCompare(isoA);
    }
    return a.lineIndex - b.lineIndex;
  });

  return items;
}
