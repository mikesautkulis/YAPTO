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

  if (prefix === '1. ') {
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
 * Sets or toggles an explicit Markdown heading level (1..6) while preserving
 * leading whitespace on blank/indented lines and mapping the cursor cleanly.
 */
export function setHeadingLevelTransform(
  lineText: string,
  level: 1 | 2 | 3 | 4 | 5 | 6
): LineTransformResult {
  const indent = lineText.match(/^(\s*)/)?.[1] ?? '';
  const rest = lineText.slice(indent.length);
  const headingPrefix = '#'.repeat(level) + ' ';

  const existingHeading = rest.match(/^(#{1,6}\s+)(.*)$/);
  const oldPrefix = existingHeading ? existingHeading[1] : '';
  const body = existingHeading ? existingHeading[2] : rest;
  const newPrefix = oldPrefix === headingPrefix ? '' : headingPrefix;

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
