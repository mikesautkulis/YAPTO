import { AppSettings } from '../../types';
import { getContentCacheKey } from '../contentDigest';
import {
  formatDateTokens,
  getLocalTodayString,
  parseCalendarIsoFromHeadingTitle,
} from '../dateFormatter';
import { MarkdownCheckboxMarker, matchMarkdownCheckboxLine } from '../markdownCheckboxes';

export const OPEN_DAILY_CHECKBOX_MARKERS = new Set<MarkdownCheckboxMarker>([' ', '/', '>']);
export const PRESERVED_PAST_DAILY_MARKERS = new Set<MarkdownCheckboxMarker>(['/']);
export const LIST_ITEM_LINE_REGEX = /^(\s*)((?:[-*+]|\d+[.)])\s+)(.*)$/;
export const SUBHEADING_LINE_REGEX = /^(#{3,6})\s+(.+)$/;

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
  switch (settings.dailyNotesStarterMode ?? 'none') {
    case 'checkbox':
      return '- [ ]';
    case 'bullet':
      return '-';
    case 'none':
    default:
      return '';
  }
}

export function normalizeHeadingComparisonText(text: string): string {
  return text.replace(/\s+/g, ' ').trim().toLowerCase();
}

export interface AnalyzedHeadingEntry {
  lineIndex: number;
  level: number;
  rawHeading: string;
  titleText: string;
  isoDate: string | null;
  isToday: boolean;
  isPast: boolean;
  isFuture: boolean;
}

export interface AnalyzedListItem {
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

export interface AnalyzedDailySubheading {
  lineIndex: number;
  level: number;
  title: string;
  normalizedTitle: string;
  contentEndIndex: number; // exclusive
}

export interface AnalyzedDailySection {
  items: AnalyzedListItem[];
  itemByLineIndex: Map<number, AnalyzedListItem>;
  subheadings: AnalyzedDailySubheading[];
}

export interface CachedDailyDocumentAnalysis {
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
export const MAX_DAILY_DERIVED_CACHE = 24;
const dailyAnalysisCache = new Map<string, CachedDailyDocumentAnalysis>();
const dailyHeadingsCache = new Map<string, DailyDateHeading[]>();
export const dailyProgressCache = new Map<string, DailyHeadingProgress[]>();

export function clearDailyNotesCaches(): void {
  dailyAnalysisCache.clear();
  dailyHeadingsCache.clear();
  dailyProgressCache.clear();
}

export function getMarkerSetCacheToken(allowedMarkers: Set<MarkdownCheckboxMarker>): string {
  return Array.from(allowedMarkers).sort().join(',');
}

export function setBoundedDailyCache<T>(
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

export function normalizeLineEndings(text: string): string {
  return text.includes('\r') ? text.replace(/\r\n?/g, '\n') : text;
}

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

export function stripLeadingIndent(line: string, indentToStrip: string): string {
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

export function normalizeListBodyForMatching(rawLine: string): string {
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

export function computeLineGroupMatchKey(rawLine: string): string {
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

export function setCheckboxLineMarker(line: string, marker: MarkdownCheckboxMarker): string {
  const cleanedRight = line.replace(/[ \t]+$/, '');
  const parsed = matchMarkdownCheckboxLine(cleanedRight);
  if (!parsed) return cleanedRight;
  const sep = parsed.separator || (parsed.body ? ' ' : '');
  return `${parsed.indent}${parsed.listPrefix}[${marker}]${sep}${parsed.body}`;
}

export function markCheckboxLineDeferred(line: string): string {
  return setCheckboxLineMarker(line, '>');
}

export function analyzeDailySectionLines(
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

  for (let idx = 0; idx < items.length; idx++) {
    const item = items[idx];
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

export function buildLatestDateBySignatureMapFromAnalyzed(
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

export function isSuppressedByNewerDailySection(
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

export function getDailyDocumentAnalysis(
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
  settings: Pick<AppSettings, 'dailyNotesDateFormat'>,
  referenceDate: Date = new Date()
): DailyDateHeading[] {
  if (!content) return [];
  const allowedMarkers = OPEN_DAILY_CHECKBOX_MARKERS;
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
