import { AppSettings } from '../../types';
import { getLocalTodayString } from '../dateFormatter';
import {
  CheckboxAdmonitionSymbol,
  MarkdownCheckboxMarker,
  matchCheckboxBodyAdmonition,
  matchMarkdownCheckboxLine,
  toggleAdmonitionOnCheckboxLine,
} from '../markdownCheckboxes';
import {
  OPEN_DAILY_CHECKBOX_MARKERS,
  analyzeDailySectionLines,
  extractDailyDateHeadings,
  getDailyDocumentAnalysis,
  isSuppressedByNewerDailySection,
  markCheckboxLineDeferred,
  normalizeLineEndings,
  setCheckboxLineMarker,
  stripLeadingIndent,
} from './analysis';
import { ensureDailyHeadingForDate } from './headings';
import {
  CarriedRolloverPacket,
  RolloverAncestorHeader,
  applyStructuredRolloverPackets,
  isIsoDateWithinRolloverLookback,
  resolveRolloverCutoffIsoDate,
} from './rollover';

export type PreviousDayOpenMarker = ' ' | '/' | '>';
export type ReviewableDailyMarker = ' ' | '/' | '>';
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
const PAST_DAY_EDITABLE_MARKERS = new Set<MarkdownCheckboxMarker>([' ', '/', '>', '<']);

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
 * Updates the status of an open item from a past Daily Notes section.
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
  if (!PAST_DAY_EDITABLE_MARKERS.has(prevMarker)) {
    return noChange('not-open-item', prevMarker);
  }

  if (targetMarker === '>') {
    if (prevMarker === '>') {
      return noChange('deferred-noop', prevMarker);
    }
    const nextLine = setCheckboxLineMarker(rawLines[lineIndex], '>');
    if (nextLine === rawLines[lineIndex]) {
      return noChange('deferred-noop', prevMarker);
    }
    const nextLines = [...rawLines];
    nextLines[lineIndex] = nextLine;
    return {
      updatedContent: restoreLineEnding(nextLines.join('\n')),
      changed: true,
      addedToToday: false,
      pastLineAction: 'deferred',
      previousMarker: prevMarker,
      nextMarker: '>',
    };
  }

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
 * Extracts incomplete/deferred (`[ ]`, `[/]`, `[>]`) items from past Daily Notes headings
 * within the lookback window for the Review mass-triage modal and Outline open count.
 * Excludes `[<]` Scheduled items.
 */
export function extractReviewableDailyItems(
  content: string,
  settings: AppSettings,
  referenceDate: Date = new Date()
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
      if (!OPEN_DAILY_CHECKBOX_MARKERS.has(marker)) continue;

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

      items.push({
        id: `rev-${item.lineIndex}:${item.structuredSignature}`,
        lineIndex: item.lineIndex,
        rawLine: item.rawLine.trimEnd(),
        marker: marker as ReviewableDailyMarker,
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
