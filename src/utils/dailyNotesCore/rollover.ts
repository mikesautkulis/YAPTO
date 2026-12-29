import { AppSettings } from '../../types';
import { getLocalDateOffsetString } from '../dateFormatter';
import { MarkdownCheckboxMarker } from '../markdownCheckboxes';
import {
  isMarkdownBlankLine,
  removeMarkdownLinesCleanly,
  spliceMarkdownLinesCleanly,
} from '../markdownPlacement';
import {
  AnalyzedListItem,
  OPEN_DAILY_CHECKBOX_MARKERS,
  PRESERVED_PAST_DAILY_MARKERS,
  SUBHEADING_LINE_REGEX,
  analyzeDailySectionLines,
  computeLineGroupMatchKey,
  extractDailyDateHeadings,
  markCheckboxLineDeferred,
  normalizeLineEndings,
} from './analysis';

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
  trailingRawLines: string[];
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

export interface CarriedRolloverPacket {
  subheadingNormalized: string | null;
  contextHeaders: string[];
  subtreeLines: string[];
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
export function applyStructuredRolloverPackets(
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
          rangeEnd = probe;
        }
      }
    }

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

export interface RolloverAncestorHeader {
  lineIndex: number;
  rawLine: string;
  displayText: string;
  marker: MarkdownCheckboxMarker | null;
  indentLevel: number;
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
  const allowedMarkers = OPEN_DAILY_CHECKBOX_MARKERS;
  const preservedMarkers = PRESERVED_PAST_DAILY_MARKERS;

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

  const mustStayInPast = new Set<number>();
  for (const [idx, { item }] of pastItemMap) {
    if (!item.checkbox) continue;
    const isEligible =
      item.checkbox.body.trim().length > 0 && allowedMarkers.has(item.checkbox.marker);
    if (!isEligible) continue;
    const isPreserved = validSelected.has(idx) && preservedMarkers.has(item.checkbox.marker);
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
  const deferredCount = 0;
  let keptCount = 0;

  for (const idx of Array.from(validSelected).sort((a, b) => a - b)) {
    const entry = pastItemMap.get(idx)!;
    const { item, sourceIsoDate } = entry;
    const body = item.checkbox!.body.trim();
    if (!body) continue;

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

    if (preservedMarkers.has(item.checkbox!.marker)) {
      preservedSignatures.push(item.structuredSignature);
      keptCount++;
    } else {
      validIndicesToRemove.add(idx);
      removedCount++;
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
