export interface TodoTagEditResult {
  line: string;
  cursorFrom: number;
  cursorTo: number;
  changed: boolean;
  duplicateSkipped: boolean;
}

interface IndexedToken {
  text: string;
  start: number;
  end: number;
}

interface ParsedTodoLineParts {
  leadingWs: string;
  bodyText: string;
  trailingContexts: string[];
  trailingProjects: string[];
  dueToken: string | null;
  thresholdToken: string | null;
  trailingOther: string[];
  removedInlineSpans: Array<{ start: number; end: number }>;
}

const PRIORITY_TOKEN_REGEX = /^\([A-Za-z]\)$/;
const ISO_DATE_TOKEN_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const CONTEXT_TOKEN_REGEX = /^@\S+$/;
const PROJECT_TOKEN_REGEX = /^\+\S+$/;
const DUE_TOKEN_REGEX = /^due:\S+$/i;
const THRESHOLD_TOKEN_REGEX = /^t:\S+$/i;
const REC_TOKEN_REGEX = /^rec:\S+$/i;
const HIDDEN_TOKEN_REGEX = /^h:1$/i;
const STATUS_TOKEN_REGEX = /^status:(?:cancelled|canceled|wontdo)$/i;
const COMPLETED_PRI_TOKEN_REGEX = /^pri:[A-Za-z]$/i;

function tokenizeWithIndices(str: string): IndexedToken[] {
  const tokens: IndexedToken[] = [];
  const re = /\S+/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(str)) !== null) {
    tokens.push({
      text: match[0],
      start: match.index,
      end: match.index + match[0].length,
    });
  }
  return tokens;
}

function getHeaderTokenCount(tokens: IndexedToken[]): number {
  if (tokens.length === 0) return 0;

  // Completed / cancelled header: `x [YYYY-MM-DD [YYYY-MM-DD]]`
  if (tokens[0].text === 'x') {
    let count = 1;
    if (count < tokens.length && ISO_DATE_TOKEN_REGEX.test(tokens[count].text)) {
      count++;
      if (count < tokens.length && ISO_DATE_TOKEN_REGEX.test(tokens[count].text)) {
        count++;
      }
    }
    return count;
  }

  // Active header: `[(A)] [YYYY-MM-DD]`
  let count = 0;
  if (PRIORITY_TOKEN_REGEX.test(tokens[0].text)) {
    count = 1;
    if (count < tokens.length && ISO_DATE_TOKEN_REGEX.test(tokens[count].text)) {
      count = 2;
    }
    return count;
  }

  if (ISO_DATE_TOKEN_REGEX.test(tokens[0].text)) {
    return 1;
  }

  return 0;
}

function classifyTrailingToken(
  token: string
): 'context' | 'project' | 'due' | 'threshold' | 'other' | null {
  if (CONTEXT_TOKEN_REGEX.test(token)) return 'context';
  if (PROJECT_TOKEN_REGEX.test(token)) return 'project';
  if (DUE_TOKEN_REGEX.test(token)) return 'due';
  if (THRESHOLD_TOKEN_REGEX.test(token)) return 'threshold';
  if (
    REC_TOKEN_REGEX.test(token) ||
    HIDDEN_TOKEN_REGEX.test(token) ||
    STATUS_TOKEN_REGEX.test(token) ||
    COMPLETED_PRI_TOKEN_REGEX.test(token)
  ) {
    return 'other';
  }
  return null;
}

function removeInlineDateTokensFromPrefix(
  prefixText: string,
  headerTokenCount: number,
  options: { extractDue: boolean; extractThreshold: boolean }
): {
  cleanedPrefix: string;
  extractedDue: string | null;
  extractedThreshold: string | null;
  removedSpans: Array<{ start: number; end: number }>;
} {
  if (!options.extractDue && !options.extractThreshold) {
    return {
      cleanedPrefix: prefixText,
      extractedDue: null,
      extractedThreshold: null,
      removedSpans: [],
    };
  }

  const tokens = tokenizeWithIndices(prefixText);
  let extractedDue: string | null = null;
  let extractedThreshold: string | null = null;
  const toRemove: IndexedToken[] = [];

  for (let i = headerTokenCount; i < tokens.length; i++) {
    const tok = tokens[i];
    if (options.extractDue && DUE_TOKEN_REGEX.test(tok.text)) {
      extractedDue = `due:${tok.text.slice(4)}`;
      toRemove.push(tok);
    } else if (options.extractThreshold && THRESHOLD_TOKEN_REGEX.test(tok.text)) {
      extractedThreshold = `t:${tok.text.slice(2)}`;
      toRemove.push(tok);
    }
  }

  if (toRemove.length === 0) {
    return {
      cleanedPrefix: prefixText,
      extractedDue: null,
      extractedThreshold: null,
      removedSpans: [],
    };
  }

  const removedSpans: Array<{ start: number; end: number }> = [];
  let result = prefixText;

  // Remove right-to-left so spans remain accurate relative to original prefixText
  for (let i = toRemove.length - 1; i >= 0; i--) {
    const tok = toRemove[i];
    let spanStart = tok.start;
    let spanEnd = tok.end;

    if (spanStart > 0 && /\s/.test(result[spanStart - 1])) {
      spanStart--;
    } else if (spanEnd < result.length && /\s/.test(result[spanEnd])) {
      spanEnd++;
    }

    removedSpans.unshift({ start: spanStart, end: spanEnd });
    result = result.slice(0, spanStart) + result.slice(spanEnd);
  }

  return {
    cleanedPrefix: result.trimEnd(),
    extractedDue,
    extractedThreshold,
    removedSpans,
  };
}

function parseTodoLineParts(
  rawLine: string,
  options: { normalizeInlineDates: boolean } = { normalizeInlineDates: false }
): ParsedTodoLineParts {
  const leadingWsMatch = rawLine.match(/^(\s*)/);
  const leadingWs = leadingWsMatch ? leadingWsMatch[1] : '';
  const trimmed = rawLine.slice(leadingWs.length).trimEnd();
  const tokens = tokenizeWithIndices(trimmed);
  const headerTokenCount = getHeaderTokenCount(tokens);

  const trailingRawTokens: Array<{
    kind: 'context' | 'project' | 'due' | 'threshold' | 'other';
    token: IndexedToken;
  }> = [];

  let splitTokenIdx = tokens.length;
  for (let i = tokens.length - 1; i >= headerTokenCount; i--) {
    const kind = classifyTrailingToken(tokens[i].text);
    if (!kind) break;
    trailingRawTokens.unshift({ kind, token: tokens[i] });
    splitTokenIdx = i;
  }

  const rawBodyEnd = splitTokenIdx > 0 ? tokens[splitTokenIdx - 1].end : 0;
  const rawBodyPrefix = trimmed.slice(0, rawBodyEnd);

  const trailingContexts: string[] = [];
  const trailingProjects: string[] = [];
  let dueToken: string | null = null;
  let thresholdToken: string | null = null;
  const trailingOther: string[] = [];

  const { cleanedPrefix, extractedDue, extractedThreshold, removedSpans } =
    removeInlineDateTokensFromPrefix(rawBodyPrefix, headerTokenCount, {
      extractDue: options.normalizeInlineDates,
      extractThreshold: options.normalizeInlineDates,
    });

  if (extractedDue) dueToken = extractedDue;
  if (extractedThreshold) thresholdToken = extractedThreshold;

  for (const entry of trailingRawTokens) {
    switch (entry.kind) {
      case 'context':
        trailingContexts.push(entry.token.text);
        break;
      case 'project':
        trailingProjects.push(entry.token.text);
        break;
      case 'due':
        dueToken = `due:${entry.token.text.slice(4)}`;
        break;
      case 'threshold':
        thresholdToken = `t:${entry.token.text.slice(2)}`;
        break;
      case 'other':
        trailingOther.push(entry.token.text);
        break;
    }
  }

  return {
    leadingWs,
    bodyText: cleanedPrefix,
    trailingContexts,
    trailingProjects,
    dueToken,
    thresholdToken,
    trailingOther,
    removedInlineSpans: removedSpans,
  };
}

function assembleTodoLine(parts: ParsedTodoLineParts): { line: string; bodyEndOffset: number } {
  const trailingTokens = [
    ...parts.trailingContexts,
    ...parts.trailingProjects,
    ...(parts.dueToken ? [parts.dueToken] : []),
    ...(parts.thresholdToken ? [parts.thresholdToken] : []),
    ...parts.trailingOther,
  ];

  const bodyWithLeadingWs = `${parts.leadingWs}${parts.bodyText}`;
  const bodyEndOffset = bodyWithLeadingWs.length;

  if (parts.bodyText && trailingTokens.length > 0) {
    return {
      line: `${bodyWithLeadingWs} ${trailingTokens.join(' ')}`,
      bodyEndOffset,
    };
  }
  if (trailingTokens.length > 0) {
    return {
      line: `${parts.leadingWs}${trailingTokens.join(' ')}`,
      bodyEndOffset,
    };
  }
  return {
    line: bodyWithLeadingWs,
    bodyEndOffset,
  };
}

function mapOffsetIntoBody(
  rawOffset: number,
  leadingWsLength: number,
  removedInlineSpans: Array<{ start: number; end: number }>,
  bodyEndOffset: number
): number {
  let shifted = Math.max(0, rawOffset);
  for (const span of removedInlineSpans) {
    const absStart = leadingWsLength + span.start;
    const absEnd = leadingWsLength + span.end;
    if (shifted >= absEnd) {
      shifted -= absEnd - absStart;
    } else if (shifted > absStart) {
      shifted = absStart;
    }
  }
  return Math.max(0, Math.min(shifted, bodyEndOffset));
}

function hasTagAnywhereOnLine(rawLine: string, candidateToken: string): boolean {
  const targetLower = candidateToken.toLowerCase();
  const tokens = tokenizeWithIndices(rawLine);
  return tokens.some((tok) => tok.text.toLowerCase() === targetLower);
}

/**
 * Normalizes a tag name into a whitespace-free token body without leading `+` or `@`.
 */
export function normalizeTodoTagName(rawName: string): string {
  return rawName
    .trim()
    .replace(/^[+@]+/, '')
    .replace(/\s+/g, '-');
}

/**
 * Adds a named `@context` or `+project` tag at the end of a `todo.txt` task line in
 * canonical trailing tag order (`@context` -> `+project` -> `due:` -> `t:`), skipping
 * duplicates case-insensitively across the line and keeping the cursor in the task text.
 */
export function addTodoTagToLine(
  rawLine: string,
  prefix: '+' | '@',
  rawName: string,
  cursorFrom?: number,
  cursorTo?: number
): TodoTagEditResult {
  const cleanName = normalizeTodoTagName(rawName);
  if (!cleanName) {
    return insertRawTodoTagPrefix(rawLine, prefix, cursorFrom, cursorTo);
  }

  const candidateToken = `${prefix}${cleanName}`;
  const isDuplicate = hasTagAnywhereOnLine(rawLine, candidateToken);
  const parts = parseTodoLineParts(rawLine, { normalizeInlineDates: false });

  if (!isDuplicate) {
    if (prefix === '@') {
      parts.trailingContexts.push(candidateToken);
    } else {
      parts.trailingProjects.push(candidateToken);
    }
  }

  const { line: nextLine, bodyEndOffset } = assembleTodoLine(parts);
  const defaultOffset = bodyEndOffset;
  const rawFrom = typeof cursorFrom === 'number' ? cursorFrom : defaultOffset;
  const rawTo = typeof cursorTo === 'number' ? cursorTo : rawFrom;

  const nextFrom = mapOffsetIntoBody(
    rawFrom,
    parts.leadingWs.length,
    parts.removedInlineSpans,
    bodyEndOffset
  );
  const nextTo = mapOffsetIntoBody(
    rawTo,
    parts.leadingWs.length,
    parts.removedInlineSpans,
    bodyEndOffset
  );

  return {
    line: nextLine,
    cursorFrom: Math.min(nextFrom, nextTo),
    cursorTo: Math.max(nextFrom, nextTo),
    changed: nextLine !== rawLine,
    duplicateSkipped: isDuplicate,
  };
}

/**
 * Inserts a raw `@` or `+` prefix in its canonical trailing slot (`@context` or `+project`)
 * and places the cursor immediately after that symbol so the user can type the tag name.
 */
export function insertRawTodoTagPrefix(
  rawLine: string,
  prefix: '+' | '@',
  _cursorFrom?: number,
  _cursorTo?: number
): TodoTagEditResult {
  const parts = parseTodoLineParts(rawLine, { normalizeInlineDates: false });

  const beforeTokens =
    prefix === '@'
      ? [...parts.trailingContexts]
      : [...parts.trailingContexts, ...parts.trailingProjects];
  const afterTokens =
    prefix === '@'
      ? [
          ...parts.trailingProjects,
          ...(parts.dueToken ? [parts.dueToken] : []),
          ...(parts.thresholdToken ? [parts.thresholdToken] : []),
          ...parts.trailingOther,
        ]
      : [
          ...(parts.dueToken ? [parts.dueToken] : []),
          ...(parts.thresholdToken ? [parts.thresholdToken] : []),
          ...parts.trailingOther,
        ];

  const beforeStr = beforeTokens.length > 0 ? `${beforeTokens.join(' ')} ` : '';
  const afterStr = afterTokens.length > 0 ? ` ${afterTokens.join(' ')}` : '';
  const head = parts.bodyText
    ? `${parts.leadingWs}${parts.bodyText} ${beforeStr}${prefix}`
    : `${parts.leadingWs}${beforeStr}${prefix}`;
  const prefixEndOffset = head.length;
  const nextLine = `${head}${afterStr}`;

  return {
    line: nextLine,
    cursorFrom: prefixEndOffset,
    cursorTo: prefixEndOffset,
    changed: nextLine !== rawLine,
    duplicateSkipped: false,
  };
}

/**
 * Sets or clears `due:` or `t:` on a `todo.txt` line, placing the updated tag at the end
 * in canonical order (`@context` -> `+project` -> `due:` -> `t:`) while keeping the cursor
 * inside the task text.
 */
export function setTodoDateTagOnLine(
  rawLine: string,
  tagKey: 'due' | 't',
  rawDateVal: string,
  cursorFrom?: number,
  cursorTo?: number
): TodoTagEditResult {
  const cleanDate = rawDateVal.trim();
  const parts = parseTodoLineParts(rawLine, { normalizeInlineDates: true });

  if (tagKey === 'due') {
    parts.dueToken = cleanDate ? `due:${cleanDate}` : null;
  } else {
    parts.thresholdToken = cleanDate ? `t:${cleanDate}` : null;
  }

  const { line: nextLine, bodyEndOffset } = assembleTodoLine(parts);
  const rawFrom = typeof cursorFrom === 'number' ? cursorFrom : bodyEndOffset;
  const rawTo = typeof cursorTo === 'number' ? cursorTo : rawFrom;

  const nextFrom = mapOffsetIntoBody(
    rawFrom,
    parts.leadingWs.length,
    parts.removedInlineSpans,
    bodyEndOffset
  );
  const nextTo = mapOffsetIntoBody(
    rawTo,
    parts.leadingWs.length,
    parts.removedInlineSpans,
    bodyEndOffset
  );

  return {
    line: nextLine,
    cursorFrom: Math.min(nextFrom, nextTo),
    cursorTo: Math.max(nextFrom, nextTo),
    changed: nextLine !== rawLine,
    duplicateSkipped: false,
  };
}
