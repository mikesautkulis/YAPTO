import { getLocalTodayString, toValidatedIsoDate } from './dateFormatter';
import { setTodoDateTagOnLine } from './todoTags';

export interface ParsedNaturalDateMatch {
  kind: 'due' | 't';
  rawPhrase: string;
  isoDate: string;
  start: number;
  end: number;
}

export interface ParsedNaturalTodoDatesResult {
  originalText: string;
  resolvedLine: string;
  dueDate: string | null;
  thresholdDate: string | null;
  matches: ParsedNaturalDateMatch[];
  changed: boolean;
}

const WEEKDAY_INDEX_BY_TOKEN: Record<string, number> = {
  sun: 0,
  sunday: 0,
  mon: 1,
  monday: 1,
  tue: 2,
  tues: 2,
  tuesday: 2,
  wed: 3,
  wednesday: 3,
  thu: 4,
  thur: 4,
  thurs: 4,
  thursday: 4,
  fri: 5,
  friday: 5,
  sat: 6,
  saturday: 6,
};

// Short words that double as common English words ("sat", "sun", "wed") require
// an explicit qualifier ("next", "this", "due", "start") when lowercase.
const AMBIGUOUS_BARE_SHORT_WEEKDAYS = new Set(['wed', 'sat', 'sun']);

const MONTH_INDEX_BY_TOKEN: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

function addLocalDays(baseDate: Date, deltaDays: number): string {
  const next = new Date(
    baseDate.getFullYear(),
    baseDate.getMonth(),
    baseDate.getDate() + deltaDays
  );
  return getLocalTodayString(next);
}

function addLocalMonthsClamped(baseDate: Date, deltaMonths: number): string {
  const targetYear = baseDate.getFullYear();
  const targetMonthIndex = baseDate.getMonth() + deltaMonths;
  const normalized = new Date(targetYear, targetMonthIndex, 1);
  const lastDayOfTargetMonth = new Date(
    normalized.getFullYear(),
    normalized.getMonth() + 1,
    0
  ).getDate();
  const clampedDay = Math.min(baseDate.getDate(), lastDayOfTargetMonth);
  return getLocalTodayString(new Date(normalized.getFullYear(), normalized.getMonth(), clampedDay));
}

function buildProtectedMaskRanges(input: string): Array<{ start: number; end: number }> {
  const ranges: Array<{ start: number; end: number }> = [];
  const patterns: RegExp[] = [
    /https?:\/\/\S+/gi,
    /\[\[[^\]]+\]\]/g,
    /\[[^\]]+\]\([^)]+\)/g,
    /"[^"\n]*"/g,
    /`[^`\n]*`/g,
    /(?:^|\s)[@+#]\S+/g,
    /\b(?:due|t):\d{4}-\d{2}-\d{2}\b/gi,
    /\b(?:rec|status|completed|pri):[^\s]+/gi,
    /\bh:1\b/gi,
    /\b\d{4}-\d{2}-\d{2}\b/g,
  ];

  for (const pattern of patterns) {
    pattern.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = pattern.exec(input)) !== null) {
      ranges.push({ start: m.index, end: m.index + m[0].length });
    }
  }

  return ranges;
}

function isRangeProtected(
  start: number,
  end: number,
  protectedRanges: Array<{ start: number; end: number }>
): boolean {
  return protectedRanges.some((r) => start < r.end && end > r.start);
}

function resolveDatePhraseExpression(
  expr: string,
  baseDate: Date,
  hadExplicitPrefix: boolean
): string | null {
  const normalized = expr.trim().toLowerCase().replace(/\s+/g, ' ');
  const todayDow = baseDate.getDay();

  if (normalized === 'today' || normalized === 'tod') {
    return addLocalDays(baseDate, 0);
  }
  if (normalized === 'tomorrow' || normalized === 'tmr' || normalized === 'tom') {
    return addLocalDays(baseDate, 1);
  }
  if (normalized === 'eom' || /^end of (?:the )?month$/.test(normalized)) {
    const endOfMonth = new Date(baseDate.getFullYear(), baseDate.getMonth() + 1, 0);
    return getLocalTodayString(endOfMonth);
  }
  if (normalized === 'next week') {
    const daysToNextMonday = (1 - todayDow + 7) % 7 || 7;
    return addLocalDays(baseDate, daysToNextMonday);
  }
  if (normalized === 'next month') {
    const firstNextMonth = new Date(baseDate.getFullYear(), baseDate.getMonth() + 1, 1);
    return getLocalTodayString(firstNextMonth);
  }
  if (normalized === 'weekend' || normalized === 'this weekend') {
    const daysToSaturday = (6 - todayDow + 7) % 7;
    return addLocalDays(baseDate, daysToSaturday);
  }

  const inDurationMatch = normalized.match(
    /^in\s+(\d{1,3})\s*(d|days?|w|wks?|weeks?|mo|mos?|months?)$/
  );
  if (inDurationMatch) {
    const amount = Number(inDurationMatch[1]);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 3650) {
      return null;
    }
    const unit = inDurationMatch[2];
    if (unit.startsWith('w')) {
      return addLocalDays(baseDate, amount * 7);
    }
    if (unit.startsWith('mo')) {
      return addLocalMonthsClamped(baseDate, amount);
    }
    return addLocalDays(baseDate, amount);
  }

  const weekdayMatch = normalized.match(
    /^(?:(this|next)\s+)?(sun|sunday|mon|monday|tue|tues|tuesday|wed|wednesday|thu|thur|thurs|thursday|fri|friday|sat|saturday)$/
  );
  if (weekdayMatch) {
    const qualifier = weekdayMatch[1] || '';
    const dayToken = weekdayMatch[2];
    if (
      !qualifier &&
      !hadExplicitPrefix &&
      AMBIGUOUS_BARE_SHORT_WEEKDAYS.has(dayToken) &&
      expr.trim() === dayToken
    ) {
      return null;
    }
    const targetDow = WEEKDAY_INDEX_BY_TOKEN[dayToken];
    if (targetDow === undefined) return null;
    const rawDelta = (targetDow - todayDow + 7) % 7;
    const deltaDays = qualifier === 'next' ? rawDelta || 7 : rawDelta;
    return addLocalDays(baseDate, deltaDays);
  }

  const monthDayMatch = normalized.match(
    /^(jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december)\s+(\d{1,2})(?:st|nd|rd|th)?$/
  );
  if (monthDayMatch) {
    const monthNum = MONTH_INDEX_BY_TOKEN[monthDayMatch[1]];
    const dayNum = Number(monthDayMatch[2]);
    if (!monthNum || !Number.isInteger(dayNum) || dayNum < 1 || dayNum > 31) {
      return null;
    }
    const todayIso = getLocalTodayString(baseDate);
    const currentYear = baseDate.getFullYear();
    const candidateThisYear = toValidatedIsoDate(currentYear, monthNum, dayNum);
    if (candidateThisYear && candidateThisYear >= todayIso) {
      return candidateThisYear;
    }
    const candidateNextYear = toValidatedIsoDate(currentYear + 1, monthNum, dayNum);
    return candidateNextYear;
  }

  return null;
}

const NATURAL_DATE_PHRASE_RE =
  /(?:^|(?<=[\s,;(\[]))((?:(due|start|due:|t:)\s*)?(in\s+\d{1,3}\s*(?:days?|d|weeks?|wks?|w|months?|mos?|mo)\b|end\s+of\s+(?:the\s+)?month\b|(?:this\s+)?weekend\b|next\s+week\b|next\s+month\b|(?:(?:this|next)\s+)?(?:sunday|sun|monday|mon|tuesday|tues|tue|wednesday|wed|thursday|thurs|thur|thu|friday|fri|saturday|sat)\b|(?:january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sept|sep|october|oct|november|nov|december|dec)\s+\d{1,2}(?:st|nd|rd|th)?\b|\b(?:tomorrow|today|tod|tmr|tom|eom)\b))(?=$|[\s.,;!?)\]])/gi;

/**
 * Extracts natural-language date expressions from a `todo.txt` Quick Add input,
 * resolving bare or `due`-prefixed phrases to `due:YYYY-MM-DD` and `start`/`t:`-prefixed
 * phrases to `t:YYYY-MM-DD` while preserving `@contexts`, `+projects`, priorities, and canonical tag order.
 */
export function parseNaturalLanguageTodoDates(
  rawInput: string,
  referenceDate: Date = new Date()
): ParsedNaturalTodoDatesResult {
  if (!rawInput || !rawInput.trim()) {
    return {
      originalText: rawInput,
      resolvedLine: rawInput,
      dueDate: null,
      thresholdDate: null,
      matches: [],
      changed: false,
    };
  }

  const protectedRanges = buildProtectedMaskRanges(rawInput);
  const existingDueMatch = rawInput.match(/\bdue:(\d{4}-\d{2}-\d{2})\b/i);
  const existingThresholdMatch = rawInput.match(/\bt:(\d{4}-\d{2}-\d{2})\b/i);

  const collected: ParsedNaturalDateMatch[] = [];
  NATURAL_DATE_PHRASE_RE.lastIndex = 0;

  let m: RegExpExecArray | null;
  while ((m = NATURAL_DATE_PHRASE_RE.exec(rawInput)) !== null) {
    const fullMatch = m[1];
    const start = m.index;
    const end = start + fullMatch.length;
    if (isRangeProtected(start, end, protectedRanges)) {
      continue;
    }

    const rawPrefix = (m[2] || '').toLowerCase();
    const expr = m[3] || fullMatch;
    const kind: 'due' | 't' = rawPrefix === 'start' || rawPrefix === 't:' ? 't' : 'due';

    if (kind === 'due' && existingDueMatch) continue;
    if (kind === 't' && existingThresholdMatch) continue;

    const isoDate = resolveDatePhraseExpression(expr, referenceDate, Boolean(rawPrefix));
    if (!isoDate) continue;

    collected.push({
      kind,
      rawPhrase: fullMatch.trim(),
      isoDate,
      start,
      end,
    });
  }

  if (collected.length === 0) {
    return {
      originalText: rawInput,
      resolvedLine: rawInput,
      dueDate: null,
      thresholdDate: null,
      matches: [],
      changed: false,
    };
  }

  // Strip matched phrases from right to left to keep indices intact
  let stripped = rawInput;
  for (let i = collected.length - 1; i >= 0; i--) {
    const match = collected[i];
    let cutStart = match.start;
    let cutEnd = match.end;

    if (cutStart > 0 && /\s/.test(stripped[cutStart - 1])) {
      cutStart -= 1;
    } else if (cutEnd < stripped.length && /\s/.test(stripped[cutEnd])) {
      cutEnd += 1;
    }

    stripped = stripped.slice(0, cutStart) + stripped.slice(cutEnd);
  }

  const collapsedBody = stripped.replace(/\s{2,}/g, ' ').trim();
  if (!collapsedBody) {
    // Do not strip the entire task title if user typed only a date keyword
    return {
      originalText: rawInput,
      resolvedLine: rawInput,
      dueDate: null,
      thresholdDate: null,
      matches: [],
      changed: false,
    };
  }

  let resolvedDue: string | null = null;
  let resolvedThreshold: string | null = null;
  for (const hit of collected) {
    if (hit.kind === 'due' && !resolvedDue) {
      resolvedDue = hit.isoDate;
    } else if (hit.kind === 't' && !resolvedThreshold) {
      resolvedThreshold = hit.isoDate;
    }
  }

  let nextLine = collapsedBody;
  if (resolvedDue) {
    nextLine = setTodoDateTagOnLine(nextLine, 'due', resolvedDue).line;
  }
  if (resolvedThreshold) {
    nextLine = setTodoDateTagOnLine(nextLine, 't', resolvedThreshold).line;
  }

  return {
    originalText: rawInput,
    resolvedLine: nextLine,
    dueDate: resolvedDue,
    thresholdDate: resolvedThreshold,
    matches: collected,
    changed: nextLine !== rawInput,
  };
}
