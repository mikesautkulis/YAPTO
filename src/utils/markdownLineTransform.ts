import {
  CheckboxAdmonitionSymbol,
  MarkdownCheckboxMarker,
  matchCheckboxBodyAdmonition,
  matchMarkdownCheckboxLine,
} from './markdownCheckboxes';

export interface LineTransformResult {
  newText: string;
  mapOffset: (oldOffsetInLine: number) => number;
}

/**
 * Computes the updated caret/selection offset within a line after replacing a
 * leading prefix (while preserving leading indentation).
 */
export function mapCursorAfterPrefixChange(
  indentLen: number,
  oldPrefixLen: number,
  newPrefixLen: number,
  body: string,
  offsetInLine: number,
  updatedLineLen: number
): number {
  const newPrefixEnd = indentLen + newPrefixLen;
  if (body.trim().length === 0) {
    return Math.min(newPrefixEnd, updatedLineLen);
  }
  const oldBoundary = indentLen + oldPrefixLen;
  if (offsetInLine <= oldBoundary) {
    return Math.min(newPrefixEnd, updatedLineLen);
  }
  const mapped = newPrefixEnd + (offsetInLine - oldBoundary);
  return Math.max(0, Math.min(mapped, updatedLineLen));
}

/**
 * Toggles a line prefix (`- `, `1. `, `> `, `# `, etc.) while preserving
 * leading whitespace/indentation and placing the cursor appropriately.
 */
export function toggleLinePrefixTransform(
  lineText: string,
  prefix: string,
  options?: { numberedMarker?: string; forceStripNumbered?: boolean }
): LineTransformResult {
  const indent = lineText.match(/^(\s*)/)?.[1] ?? '';
  const rest = lineText.slice(indent.length);

  let oldPrefix = '';
  let newPrefix = '';
  let body = rest;

  const parsedCheckbox = matchMarkdownCheckboxLine(lineText);

  if (parsedCheckbox) {
    oldPrefix = `${parsedCheckbox.listPrefix}${parsedCheckbox.bracketToken}${parsedCheckbox.separator}`;
    body = parsedCheckbox.body;
    if (prefix === '1. ') {
      newPrefix = options?.numberedMarker ?? '1. ';
    } else {
      newPrefix = prefix;
    }
  } else if (prefix === '1. ') {
    const orderedMatch = rest.match(/^(\d+\.\s+)(.*)$/);
    if (orderedMatch) {
      oldPrefix = orderedMatch[1];
      newPrefix = '';
      body = orderedMatch[2];
    } else if (!options?.forceStripNumbered) {
      oldPrefix = '';
      newPrefix = options?.numberedMarker ?? '1. ';
      body = rest;
    }
  } else if (rest.startsWith(prefix)) {
    oldPrefix = prefix;
    newPrefix = '';
    body = rest.slice(prefix.length);
  } else if (prefix === '# ' && rest.startsWith('### ')) {
    oldPrefix = '### ';
    newPrefix = '';
    body = rest.slice(4);
  } else if (prefix === '# ' && rest.startsWith('## ')) {
    oldPrefix = '## ';
    newPrefix = '# ';
    body = rest.slice(3);
  } else {
    oldPrefix = '';
    newPrefix = prefix;
    body = rest;
  }

  const newText = `${indent}${newPrefix}${body}`;
  return {
    newText,
    mapOffset: (oldOffsetInLine: number) =>
      mapCursorAfterPrefixChange(
        indent.length,
        oldPrefix.length,
        newPrefix.length,
        body,
        oldOffsetInLine,
        newText.length
      ),
  };
}

/**
 * Cycles checklist state on a line:
 *   bullet (`- `) -> unchecked (`- [ ] `) -> checked (`- [x] `) -> plain text
 *   extended marker (`- [/] `, `- [>] `, etc.) -> checked (`- [x] `)
 *   none -> unchecked (`- [ ] `)
 * Preserves leading indentation and maps the cursor after the prefix on blank lines.
 */
export function cycleChecklistTransform(lineText: string): LineTransformResult {
  const indent = lineText.match(/^(\s*)/)?.[1] ?? '';
  const rest = lineText.slice(indent.length);

  let oldPrefix = '';
  let newPrefix = '';
  let body = rest;

  const parsedCheckbox = matchMarkdownCheckboxLine(lineText);
  const bulletMatch = !parsedCheckbox ? rest.match(/^([-*+]\s+)(.*)$/) : null;

  if (parsedCheckbox) {
    oldPrefix = `${parsedCheckbox.listPrefix}${parsedCheckbox.bracketToken}${parsedCheckbox.separator}`;
    body = parsedCheckbox.body;
    if (parsedCheckbox.marker === 'x') {
      newPrefix = '';
    } else {
      newPrefix = `${parsedCheckbox.listPrefix}[x] `;
    }
  } else if (bulletMatch) {
    oldPrefix = bulletMatch[1];
    newPrefix = '- [ ] ';
    body = bulletMatch[2];
  } else {
    oldPrefix = '';
    newPrefix = '- [ ] ';
    body = rest;
  }

  const newText = `${indent}${newPrefix}${body}`;
  return {
    newText,
    mapOffset: (oldOffsetInLine: number) =>
      mapCursorAfterPrefixChange(
        indent.length,
        oldPrefix.length,
        newPrefix.length,
        body,
        oldOffsetInLine,
        newText.length
      ),
  };
}

/**
 * Applies an explicit Markdown checkbox state (`[ ]`, `[x]`, `[-]`, `[>]`, `[<]`, `[/]`)
 * to a line while preserving leading indentation and list marker style.
 */
export function setCheckboxStateTransform(
  lineText: string,
  targetMarker: MarkdownCheckboxMarker
): LineTransformResult {
  const indent = lineText.match(/^(\s*)/)?.[1] ?? '';
  const rest = lineText.slice(indent.length);

  let oldPrefix = '';
  let newPrefix = '';
  let body = rest;

  const parsedCheckbox = matchMarkdownCheckboxLine(lineText);
  const bulletOrNumberedMatch = !parsedCheckbox ? rest.match(/^((?:[-*+]|\d+[.)])\s+)(.*)$/) : null;

  if (parsedCheckbox) {
    oldPrefix = `${parsedCheckbox.listPrefix}${parsedCheckbox.bracketToken}${parsedCheckbox.separator}`;
    newPrefix = `${parsedCheckbox.listPrefix}[${targetMarker}] `;
    body = parsedCheckbox.body;
  } else if (bulletOrNumberedMatch) {
    oldPrefix = bulletOrNumberedMatch[1];
    newPrefix = `${bulletOrNumberedMatch[1]}[${targetMarker}] `;
    body = bulletOrNumberedMatch[2];
  } else {
    oldPrefix = '';
    newPrefix = `- [${targetMarker}] `;
    body = rest;
  }

  const newText = `${indent}${newPrefix}${body}`;
  return {
    newText,
    mapOffset: (oldOffsetInLine: number) =>
      mapCursorAfterPrefixChange(
        indent.length,
        oldPrefix.length,
        newPrefix.length,
        body,
        oldOffsetInLine,
        newText.length
      ),
  };
}

/**
 * Sets or toggles an explicit Markdown heading level (1..6), or clears heading
 * markers when level === 0, while preserving leading whitespace and mapping cursor cleanly.
 */
export function setHeadingLevelTransform(
  lineText: string,
  level: 0 | 1 | 2 | 3 | 4 | 5 | 6
): LineTransformResult {
  const indent = lineText.match(/^(\s*)/)?.[1] ?? '';
  const rest = lineText.slice(indent.length);
  const headingPrefix = level === 0 ? '' : '#'.repeat(level) + ' ';

  const existingHeading = rest.match(/^(#{1,6}\s+)(.*)$/);
  const parsedCheckbox = !existingHeading && level > 0 ? matchMarkdownCheckboxLine(lineText) : null;
  const oldPrefix = existingHeading
    ? existingHeading[1]
    : parsedCheckbox
      ? `${parsedCheckbox.listPrefix}${parsedCheckbox.bracketToken}${parsedCheckbox.separator}`
      : '';
  const body = existingHeading ? existingHeading[2] : parsedCheckbox ? parsedCheckbox.body : rest;
  const newPrefix = level === 0 ? '' : oldPrefix === headingPrefix ? '' : headingPrefix;

  const newText = `${indent}${newPrefix}${body}`;
  return {
    newText,
    mapOffset: (oldOffsetInLine: number) =>
      mapCursorAfterPrefixChange(
        indent.length,
        oldPrefix.length,
        newPrefix.length,
        body,
        oldOffsetInLine,
        newText.length
      ),
  };
}

const LIST_ITEM_FOR_OUTDENT_REGEX = /^(\s*)(?:[-*+]|\d+[.)])\s+/;

function getLineIndentColumns(text: string): number {
  const wsMatch = text.match(/^([ \t]*)/);
  if (!wsMatch) return 0;
  return wsMatch[1].replace(/\t/g, '    ').length;
}

/**
 * Resolves the sorted, deduplicated set of line numbers to transform on indent/outdent.
 * When `autoOutdentSublists` is enabled, any targeted list/task parent line
 * also pulls in contiguous deeper-indented child lines (including across blank gaps
 * followed by deeper lines) so sublist hierarchy stays intact during both indent and outdent.
 */
export function expandSublistLineNumbers(
  getLineText: (lineNumber: number) => string,
  totalLines: number,
  selectedLineNumbers: number[],
  options: { isOutdent: boolean; autoOutdentSublists?: boolean }
): number[] {
  const uniqueSelected = Array.from(
    new Set(selectedLineNumbers.filter((ln) => ln >= 1 && ln <= totalLines))
  ).sort((a, b) => a - b);

  if (options.autoOutdentSublists === false) {
    return uniqueSelected;
  }

  const expanded = new Set<number>(uniqueSelected);

  for (const parentLn of uniqueSelected) {
    const parentText = getLineText(parentLn);
    if (!LIST_ITEM_FOR_OUTDENT_REGEX.test(parentText)) continue;

    // Parent must actually have leading whitespace to outdent; otherwise children stay put
    if (!/^[ \t]+/.test(parentText)) continue;

    const parentIndentCols = getLineIndentColumns(parentText);
    const pendingBlankLines: number[] = [];

    for (let childLn = parentLn + 1; childLn <= totalLines; childLn++) {
      const childText = getLineText(childLn);
      if (childText.trim().length === 0) {
        pendingBlankLines.push(childLn);
        continue;
      }

      const childIndentCols = getLineIndentColumns(childText);
      if (childIndentCols > parentIndentCols) {
        pendingBlankLines.length = 0;
        expanded.add(childLn);
      } else {
        break;
      }
    }
  }

  return Array.from(expanded).sort((a, b) => a - b);
}

/**
 * Applies indent or outdent to a single line and maps cursor/selection offsets.
 */
export function indentLineTransform(
  lineText: string,
  indentStr: string,
  isOutdent: boolean
): LineTransformResult {
  if (!isOutdent) {
    const newText = `${indentStr}${lineText}`;
    return {
      newText,
      mapOffset: (oldOffsetInLine: number) => {
        if (lineText.trim().length === 0) {
          return newText.length;
        }
        return Math.min(newText.length, Math.max(0, oldOffsetInLine) + indentStr.length);
      },
    };
  }

  let removeLen = 0;
  if (lineText.startsWith(indentStr)) {
    removeLen = indentStr.length;
  } else if (lineText.startsWith(' ')) {
    const spaces = lineText.match(/^ +/)?.[0] ?? '';
    removeLen = Math.min(spaces.length, indentStr.length);
  } else if (lineText.startsWith('\t')) {
    removeLen = 1;
  }

  const newText = lineText.slice(removeLen);
  return {
    newText,
    mapOffset: (oldOffsetInLine: number) =>
      Math.max(0, Math.min(oldOffsetInLine - removeLen, newText.length)),
  };
}

/**
 * Toggles, swaps, or clears an admonition marker (`!`, `*`, `?`, `"`) placed immediately
 * after a bullet or checkbox prefix (or adds `- <symbol> ` to a plain line).
 */
export function toggleAdmonitionTransform(
  lineText: string,
  targetSymbol: CheckboxAdmonitionSymbol
): LineTransformResult {
  const indent = lineText.match(/^(\s*)/)?.[1] ?? '';
  const rest = lineText.slice(indent.length);

  const parsedCheckbox = matchMarkdownCheckboxLine(lineText);
  const bulletMatch = !parsedCheckbox ? rest.match(/^((?:[-*+]|\d+[.)])\s+)(.*)$/) : null;

  let basePrefix = '';
  let contentAfterBase = rest;

  if (parsedCheckbox) {
    basePrefix = `${parsedCheckbox.listPrefix}${parsedCheckbox.bracketToken}${parsedCheckbox.separator || ' '}`;
    contentAfterBase = parsedCheckbox.body;
  } else if (bulletMatch) {
    basePrefix = bulletMatch[1];
    contentAfterBase = bulletMatch[2];
  } else {
    basePrefix = '- ';
    contentAfterBase = rest;
  }

  const existingAdm = matchCheckboxBodyAdmonition(contentAfterBase);
  let oldAdmPrefix = '';
  let newAdmPrefix = '';
  let finalBody = contentAfterBase;

  if (existingAdm) {
    const trailingSpaces = contentAfterBase.slice(1).match(/^[ \t]*/)?.[0] ?? '';
    oldAdmPrefix = `${existingAdm.symbol}${trailingSpaces}`;
    finalBody = contentAfterBase.slice(oldAdmPrefix.length);

    if (existingAdm.symbol === targetSymbol) {
      newAdmPrefix = '';
    } else {
      newAdmPrefix = finalBody.length > 0 ? `${targetSymbol} ` : targetSymbol;
    }
  } else {
    const leadingSpaces = contentAfterBase.match(/^[ \t]*/)?.[0] ?? '';
    oldAdmPrefix = leadingSpaces;
    finalBody = contentAfterBase.slice(leadingSpaces.length);
    newAdmPrefix = finalBody.length > 0 ? `${targetSymbol} ` : `${targetSymbol} `;
  }

  const oldFullPrefixLen = parsedCheckbox
    ? `${parsedCheckbox.listPrefix}${parsedCheckbox.bracketToken}${parsedCheckbox.separator}`
        .length + oldAdmPrefix.length
    : bulletMatch
      ? bulletMatch[1].length + oldAdmPrefix.length
      : oldAdmPrefix.length;

  const newFullPrefix = `${basePrefix}${newAdmPrefix}`;
  const newText = `${indent}${newFullPrefix}${finalBody}`;

  return {
    newText,
    mapOffset: (oldOffsetInLine: number) =>
      mapCursorAfterPrefixChange(
        indent.length,
        oldFullPrefixLen,
        newFullPrefix.length,
        finalBody,
        oldOffsetInLine,
        newText.length
      ),
  };
}

export interface RangeTransformResult {
  replaceFrom: number;
  replaceTo: number;
  insert: string;
  nextFrom: number;
  nextTo: number;
}

function matchesExactDelimiter(text: string, start: number, delimiter: string): boolean {
  if (start < 0 || start + delimiter.length > text.length) return false;
  if (text.slice(start, start + delimiter.length) !== delimiter) return false;
  if (delimiter.length === 1) {
    const ch = delimiter[0];
    if (text[start - 1] === ch || text[start + 1] === ch) return false;
  }
  return true;
}

/**
 * Smart inline Markdown delimiter toggle (`**`, `_`, `~~`, `` ` ``).
 * Unwraps when selection or cursor is already wrapped with `delimiter`; otherwise wraps
 * (or inserts an empty delimiter pair with the cursor centered when selection is empty).
 */
export function toggleInlineDelimiterTransform(
  docText: string,
  from: number,
  to: number,
  delimiter: string
): RangeTransformResult {
  const dLen = delimiter.length;

  if (from < to) {
    const selected = docText.slice(from, to);

    // 1. Selected span itself includes opening + closing delimiters
    if (
      selected.length >= dLen * 2 &&
      matchesExactDelimiter(docText, from, delimiter) &&
      matchesExactDelimiter(docText, to - dLen, delimiter)
    ) {
      const inner = selected.slice(dLen, selected.length - dLen);
      return {
        replaceFrom: from,
        replaceTo: to,
        insert: inner,
        nextFrom: from,
        nextTo: from + inner.length,
      };
    }

    // 2. Delimiters sit immediately outside the selection
    if (
      matchesExactDelimiter(docText, from - dLen, delimiter) &&
      matchesExactDelimiter(docText, to, delimiter)
    ) {
      return {
        replaceFrom: from - dLen,
        replaceTo: to + dLen,
        insert: selected,
        nextFrom: from - dLen,
        nextTo: to - dLen,
      };
    }

    // 3. Wrap plain selection
    return {
      replaceFrom: from,
      replaceTo: to,
      insert: `${delimiter}${selected}${delimiter}`,
      nextFrom: from + dLen,
      nextTo: to + dLen,
    };
  }

  // Empty selection (`from === to`)
  // A. Caret sits directly inside an empty delimiter pair (e.g. `**|`**)
  if (
    matchesExactDelimiter(docText, from - dLen, delimiter) &&
    matchesExactDelimiter(docText, from, delimiter)
  ) {
    return {
      replaceFrom: from - dLen,
      replaceTo: from + dLen,
      insert: '',
      nextFrom: from - dLen,
      nextTo: from - dLen,
    };
  }

  // B. Caret sits inside a wrapped span on the current line (e.g. `**hel|lo**`)
  const lineStart = docText.lastIndexOf('\n', Math.max(0, from - 1)) + 1;
  const rawLineEnd = docText.indexOf('\n', from);
  const lineEnd = rawLineEnd === -1 ? docText.length : rawLineEnd;

  let openIdx = -1;
  for (let i = from - dLen; i >= lineStart; i--) {
    if (matchesExactDelimiter(docText, i, delimiter)) {
      openIdx = i;
      break;
    }
  }

  let closeIdx = -1;
  if (openIdx !== -1) {
    for (let i = from; i <= lineEnd - dLen; i++) {
      if (matchesExactDelimiter(docText, i, delimiter)) {
        closeIdx = i;
        break;
      }
    }
  }

  if (openIdx !== -1 && closeIdx !== -1 && openIdx + dLen <= from && from <= closeIdx) {
    const inner = docText.slice(openIdx + dLen, closeIdx);
    const nextCaret = from - dLen;
    return {
      replaceFrom: openIdx,
      replaceTo: closeIdx + dLen,
      insert: inner,
      nextFrom: nextCaret,
      nextTo: nextCaret,
    };
  }

  // C. Plain caret: insert delimiter pair and center cursor
  return {
    replaceFrom: from,
    replaceTo: to,
    insert: `${delimiter}${delimiter}`,
    nextFrom: from + dLen,
    nextTo: from + dLen,
  };
}

/**
 * Formats a Markdown hyperlink `[title](url)` and places selection on the URL or title
 * so typing or pasting completes the link in one step.
 */
export function insertMarkdownLinkTransform(
  docText: string,
  from: number,
  to: number,
  defaultUrl: string = 'https://example.com'
): RangeTransformResult {
  if (from < to) {
    const selected = docText.slice(from, to);
    const looksLikeUrl = /^https?:\/\/\S+$/i.test(selected.trim());
    if (looksLikeUrl) {
      const placeholderTitle = 'link title';
      const insert = `[${placeholderTitle}](${selected.trim()})`;
      return {
        replaceFrom: from,
        replaceTo: to,
        insert,
        nextFrom: from + 1,
        nextTo: from + 1 + placeholderTitle.length,
      };
    }

    const insert = `[${selected}](${defaultUrl})`;
    const urlStart = from + 1 + selected.length + 2;
    return {
      replaceFrom: from,
      replaceTo: to,
      insert,
      nextFrom: urlStart,
      nextTo: urlStart + defaultUrl.length,
    };
  }

  const placeholderTitle = 'link title';
  const insert = `[${placeholderTitle}](${defaultUrl})`;
  return {
    replaceFrom: from,
    replaceTo: to,
    insert,
    nextFrom: from + 1,
    nextTo: from + 1 + placeholderTitle.length,
  };
}

/**
 * Wraps the selection or current cursor position in a fenced ``` code block,
 * avoiding redundant blank newlines when already at line boundaries.
 */
export function toggleCodeBlockTransform(
  docText: string,
  from: number,
  to: number
): RangeTransformResult {
  const needsLeadingNewline = from > 0 && docText[from - 1] !== '\n';
  const needsTrailingNewline = to < docText.length && docText[to] !== '\n';
  const prefix = needsLeadingNewline ? '\n```\n' : '```\n';
  const suffix = needsTrailingNewline ? '\n```\n' : '\n```';

  if (from < to) {
    const selected = docText.slice(from, to);
    const insert = `${prefix}${selected}${suffix}`;
    const langCaret = from + prefix.length - 1;
    return {
      replaceFrom: from,
      replaceTo: to,
      insert,
      nextFrom: langCaret,
      nextTo: langCaret,
    };
  }

  const insert = `${prefix}${suffix}`;
  const bodyCaret = from + prefix.length;
  return {
    replaceFrom: from,
    replaceTo: to,
    insert,
    nextFrom: bodyCaret,
    nextTo: bodyCaret,
  };
}
