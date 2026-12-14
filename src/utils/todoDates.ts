import { DateProximityTierId, toValidatedIsoDate } from './dateFormatter';
import { isClosedTodoLine } from './todoStatus';

export type TodoDateKind = 'completed' | 'created' | 'due' | 'threshold';

export interface TodoLineDateEntry {
  kind: TodoDateKind;
  label: string;
  isoDate: string;
  tokenText: string;
  relativeHint: string;
  combinedText: string;
  tier: DateProximityTierId | null;
  isOverdue: boolean;
}

export interface TodoDateConcealRange {
  from: number;
  to: number;
}

export interface TodoLineDateExtraction {
  entries: TodoLineDateEntry[];
  concealRanges: TodoDateConcealRange[];
}

interface RawDateTokenSpan {
  kind: TodoDateKind;
  isoDate: string;
  from: number;
  to: number;
}

const DUE_TOKEN_REGEX = /(?:^|\s)(due:(\d{4}-\d{2}-\d{2}))(?=\s|$)/g;
const THRESHOLD_TOKEN_REGEX = /(?:^|\s)(t:(\d{4}-\d{2}-\d{2}))(?=\s|$)/g;
const MS_PER_DAY = 1000 * 60 * 60 * 24;

interface CachedTodoLineDates {
  lineText: string;
  result: TodoLineDateExtraction;
}

const MAX_TODO_LINE_DATE_CACHE = 6000;
const MAX_VALIDATED_ISO_CACHE = 1000;
const todoLineDateCache = new Map<string, CachedTodoLineDates>();
const isoMidnightCache = new Map<string, number | null>();

export function clearTodoDateCache(): void {
  todoLineDateCache.clear();
  isoMidnightCache.clear();
}

function parseIsoMidnightMsCached(dateStr: string): number | null {
  const cached = isoMidnightCache.get(dateStr);
  if (cached !== undefined) {
    return cached;
  }
  const parts = dateStr.split('-');
  if (parts.length !== 3) {
    isoMidnightCache.set(dateStr, null);
    return null;
  }
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  const ms = toValidatedIsoDate(year, month, day) ? new Date(year, month - 1, day).getTime() : null;
  if (isoMidnightCache.size >= MAX_VALIDATED_ISO_CACHE) {
    const oldestKey = isoMidnightCache.keys().next().value;
    if (oldestKey !== undefined) {
      isoMidnightCache.delete(oldestKey);
    }
  }
  isoMidnightCache.set(dateStr, ms);
  return ms;
}

function getLocalDaysDiffFromMidnight(isoDate: string, refMidnightMs: number): number | null {
  const targetMidnightMs = parseIsoMidnightMsCached(isoDate);
  if (targetMidnightMs === null) return null;

  return Math.round((targetMidnightMs - refMidnightMs) / MS_PER_DAY);
}

function getDueTierForDiff(daysDiff: number): DateProximityTierId {
  if (daysDiff <= 0) return 'a';
  if (daysDiff <= 2) return 'b';
  if (daysDiff <= 7) return 'c';
  if (daysDiff <= 14) return 'd';
  return 'e';
}

function formatRelativeDayHintFromMidnight(
  isoDate: string,
  kind: TodoDateKind,
  refMidnightMs: number,
  isClosedLine: boolean
): {
  hint: string;
  daysDiff: number;
  tier: DateProximityTierId | null;
  isOverdue: boolean;
} | null {
  const daysDiff = getLocalDaysDiffFromMidnight(isoDate, refMidnightMs);
  if (daysDiff === null) return null;

  let hint: string;
  if (daysDiff === 0) {
    hint = 'today';
  } else if (daysDiff === 1) {
    hint = 'tomorrow';
  } else if (daysDiff === -1) {
    hint = kind === 'due' && !isClosedLine ? 'overdue 1d' : 'yesterday';
  } else if (daysDiff < -1) {
    const abs = Math.abs(daysDiff);
    hint = kind === 'due' && !isClosedLine ? `overdue ${abs}d` : `${abs}d ago`;
  } else {
    hint = `in ${daysDiff}d`;
  }

  let tier: DateProximityTierId | null = null;
  let isOverdue = false;

  if (!isClosedLine) {
    if (kind === 'due') {
      tier = getDueTierForDiff(daysDiff);
      isOverdue = daysDiff < 0;
    } else if (kind === 'threshold') {
      // Threshold in the past means already actionable; only future thresholds get proximity styling
      if (daysDiff > 0) {
        tier = getDueTierForDiff(daysDiff);
      }
    }
  }

  return { hint, daysDiff, tier, isOverdue };
}

function getDateKindLabel(kind: TodoDateKind): string {
  switch (kind) {
    case 'completed':
      return 'Completed';
    case 'created':
      return 'Created';
    case 'due':
      return 'due:';
    case 'threshold':
      return 't:';
  }
}

function getDateTokenText(kind: TodoDateKind, isoDate: string): string {
  if (kind === 'due') return `due:${isoDate}`;
  if (kind === 'threshold') return `t:${isoDate}`;
  return isoDate;
}

/**
 * Merges adjacent date tokens separated only by whitespace and expands each cluster
 * so concealed text never leaves trailing or double spaces on the rendered primary line.
 */
function buildNormalizedConcealRanges(
  lineText: string,
  tokenSpans: RawDateTokenSpan[]
): TodoDateConcealRange[] {
  if (tokenSpans.length === 0) return [];

  const sorted = [...tokenSpans].sort((a, b) => a.from - b.from || a.to - b.to);
  const clusters: Array<{ from: number; to: number }> = [];

  for (const span of sorted) {
    const prev = clusters[clusters.length - 1];
    if (prev) {
      const gap = lineText.slice(prev.to, span.from);
      if (/^\s*$/.test(gap)) {
        prev.to = Math.max(prev.to, span.to);
        continue;
      }
    }
    clusters.push({ from: span.from, to: span.to });
  }

  const concealRanges: TodoDateConcealRange[] = [];
  for (const cluster of clusters) {
    let preWsFrom = cluster.from;
    while (preWsFrom > 0 && /\s/.test(lineText[preWsFrom - 1])) {
      preWsFrom--;
    }

    let postWsTo = cluster.to;
    while (postWsTo < lineText.length && /\s/.test(lineText[postWsTo])) {
      postWsTo++;
    }

    const hasBefore = preWsFrom > 0;
    const hasAfter = postWsTo < lineText.length;

    let from: number;
    let to: number;
    if (hasBefore && hasAfter) {
      // Preserve one space between preceding and following content
      from = preWsFrom + 1;
      to = postWsTo;
    } else if (!hasBefore && hasAfter) {
      // Leading tokens: consume trailing spaces so next word sits flush-left
      from = 0;
      to = postWsTo;
    } else if (hasBefore && !hasAfter) {
      // Trailing tokens: consume leading spaces so preceding text has no trailing gap
      from = preWsFrom;
      to = lineText.length;
    } else {
      // Entire line consists solely of date tokens and whitespace
      from = 0;
      to = lineText.length;
    }

    if (from < to) {
      const last = concealRanges[concealRanges.length - 1];
      if (last && from <= last.to) {
        last.to = Math.max(last.to, to);
      } else {
        concealRanges.push({ from, to });
      }
    }
  }

  return concealRanges;
}

/**
 * Extracts todo.txt date tokens (completion, creation, due:, t:) and computes both
 * second-line formatted entries and normalized inline conceal ranges.
 */
export function extractTodoLineDates(
  lineText: string,
  referenceDate: Date = new Date(),
  closedOverride?: boolean
): TodoLineDateExtraction {
  if (!lineText || !lineText.trim()) {
    return { entries: [], concealRanges: [] };
  }

  const isClosed = closedOverride ?? isClosedTodoLine(lineText);
  const refYear = referenceDate.getFullYear();
  const refMonth = referenceDate.getMonth();
  const refDay = referenceDate.getDate();
  const cacheKey = `${refYear}-${refMonth}-${refDay}|${isClosed ? 1 : 0}|${lineText}`;
  const cached = todoLineDateCache.get(cacheKey);
  if (cached && cached.lineText === lineText) {
    todoLineDateCache.delete(cacheKey);
    todoLineDateCache.set(cacheKey, cached);
    return cached.result;
  }

  const refMidnightMs = new Date(refYear, refMonth, refDay).getTime();
  const rawTokens: RawDateTokenSpan[] = [];
  const leadingWsLen = lineText.length - lineText.trimStart().length;

  // 1. Leading positional completion & creation dates
  if (lineText.slice(leadingWsLen).startsWith('x ')) {
    let cursor = leadingWsLen + 2;
    while (cursor < lineText.length && /\s/.test(lineText[cursor])) cursor++;

    const compMatch = lineText.slice(cursor).match(/^(\d{4}-\d{2}-\d{2})(?=\s|$)/);
    if (compMatch && parseIsoMidnightMsCached(compMatch[1]) !== null) {
      rawTokens.push({
        kind: 'completed',
        isoDate: compMatch[1],
        from: cursor,
        to: cursor + compMatch[1].length,
      });
      cursor += compMatch[1].length;
      while (cursor < lineText.length && /\s/.test(lineText[cursor])) cursor++;

      const createdAfterCompMatch = lineText.slice(cursor).match(/^(\d{4}-\d{2}-\d{2})(?=\s|$)/);
      if (createdAfterCompMatch && parseIsoMidnightMsCached(createdAfterCompMatch[1]) !== null) {
        rawTokens.push({
          kind: 'created',
          isoDate: createdAfterCompMatch[1],
          from: cursor,
          to: cursor + createdAfterCompMatch[1].length,
        });
      }
    }
  } else {
    let cursor = leadingWsLen;
    const priMatch = lineText.slice(cursor).match(/^\(([A-Za-z])\)\s+/);
    if (priMatch) {
      cursor += priMatch[0].length;
    }
    const createdMatch = lineText.slice(cursor).match(/^(\d{4}-\d{2}-\d{2})(?=\s|$)/);
    if (createdMatch && parseIsoMidnightMsCached(createdMatch[1]) !== null) {
      rawTokens.push({
        kind: 'created',
        isoDate: createdMatch[1],
        from: cursor,
        to: cursor + createdMatch[1].length,
      });
    }
  }

  const overlapsHeaderToken = (start: number, end: number) =>
    rawTokens.some((t) => Math.max(start, t.from) < Math.min(end, t.to));

  // 2. due:YYYY-MM-DD tokens
  DUE_TOKEN_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = DUE_TOKEN_REGEX.exec(lineText)) !== null) {
    const token = match[1];
    const isoDate = match[2];
    if (parseIsoMidnightMsCached(isoDate) === null) continue;
    const start = match.index + match[0].indexOf(token);
    const end = start + token.length;
    if (!overlapsHeaderToken(start, end)) {
      rawTokens.push({ kind: 'due', isoDate, from: start, to: end });
    }
  }

  // 3. t:YYYY-MM-DD threshold tokens
  THRESHOLD_TOKEN_REGEX.lastIndex = 0;
  while ((match = THRESHOLD_TOKEN_REGEX.exec(lineText)) !== null) {
    const token = match[1];
    const isoDate = match[2];
    if (parseIsoMidnightMsCached(isoDate) === null) continue;
    const start = match.index + match[0].indexOf(token);
    const end = start + token.length;
    if (!overlapsHeaderToken(start, end)) {
      rawTokens.push({ kind: 'threshold', isoDate, from: start, to: end });
    }
  }

  let result: TodoLineDateExtraction;
  if (rawTokens.length === 0) {
    result = { entries: [], concealRanges: [] };
  } else {
    const orderWeight: Record<TodoDateKind, number> = {
      completed: 0,
      created: 1,
      due: 2,
      threshold: 3,
    };

    const orderedForDisplay = [...rawTokens].sort(
      (a, b) => orderWeight[a.kind] - orderWeight[b.kind] || a.from - b.from
    );

    const entries: TodoLineDateEntry[] = [];
    for (const tok of orderedForDisplay) {
      const rel = formatRelativeDayHintFromMidnight(tok.isoDate, tok.kind, refMidnightMs, isClosed);
      if (!rel) continue;
      const label = getDateKindLabel(tok.kind);
      const tokenText = getDateTokenText(tok.kind, tok.isoDate);
      const combinedText =
        tok.kind === 'due' || tok.kind === 'threshold'
          ? `${tokenText} (${rel.hint})`
          : `${label} ${tok.isoDate} (${rel.hint})`;
      entries.push({
        kind: tok.kind,
        label,
        isoDate: tok.isoDate,
        tokenText,
        relativeHint: rel.hint,
        combinedText,
        tier: rel.tier,
        isOverdue: rel.isOverdue,
      });
    }

    const concealRanges = buildNormalizedConcealRanges(lineText, rawTokens);
    result = { entries, concealRanges };
  }

  if (todoLineDateCache.size >= MAX_TODO_LINE_DATE_CACHE) {
    const oldestKey = todoLineDateCache.keys().next().value;
    if (oldestKey !== undefined) {
      todoLineDateCache.delete(oldestKey);
    }
  }
  todoLineDateCache.set(cacheKey, { lineText, result });
  return result;
}
