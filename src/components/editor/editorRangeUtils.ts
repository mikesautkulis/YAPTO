import { matchMarkdownCheckboxLine } from '../../utils/markdownCheckboxes';

export interface DocRange {
  from: number;
  to: number;
}

export type SmartEnterAction = { type: 'clear-line' } | { type: 'continue'; nextPrefix: string };

/**
 * Checks whether `[from, to]` overlaps any currently visible editor range.
 */
export function isRangeVisible(
  from: number,
  to: number,
  visibleRanges: readonly DocRange[]
): boolean {
  for (let i = 0; i < visibleRanges.length; i++) {
    const r = visibleRanges[i];
    if (to >= r.from && from <= r.to) return true;
  }
  return false;
}

/**
 * Clamps a `[from, to]` range safely within `[0, docLength]` while preserving `from <= to`.
 */
export function clampDocRange(from: number, to: number, docLength: number): DocRange {
  const safeMax = Math.max(0, docLength);
  const clampedFrom = Math.max(0, Math.min(from, safeMax));
  const clampedTo = Math.max(clampedFrom, Math.min(to, safeMax));
  return { from: clampedFrom, to: clampedTo };
}

/**
 * Computes the Markdown continuation or list-exit action when Enter is pressed
 * with an empty cursor on a list item, checklist item, or blockquote line.
 */
export function computeSmartEnterAction(
  lineText: string,
  offsetInLine: number
): SmartEnterAction | null {
  // 1. Checklist item across all markers: `- [ ] `, `- [x] `, `- [/] `, `- [-] `, `- [>] `, `- [<] `
  const parsedChecklist = matchMarkdownCheckboxLine(lineText);
  if (parsedChecklist) {
    const prefixLen = parsedChecklist.indent.length + parsedChecklist.fullPrefixLenAfterIndent;
    if (offsetInLine < prefixLen) return null;

    if (parsedChecklist.body.trim().length === 0) {
      return { type: 'clear-line' };
    }

    let nextListPrefix = parsedChecklist.listPrefix;
    const numMarker = parsedChecklist.listPrefix.match(/^(\d+)([.)])(\s+)$/);
    if (numMarker) {
      nextListPrefix = `${parseInt(numMarker[1], 10) + 1}${numMarker[2]}${numMarker[3]}`;
    }
    return { type: 'continue', nextPrefix: `${parsedChecklist.indent}${nextListPrefix}[ ] ` };
  }

  // 2. Numbered list item: `1. ` or `1) `
  const orderedMatch = lineText.match(/^(\s*)(\d+)([.)])\s(.*)$/);
  if (orderedMatch) {
    const [, indent, numStr, delim, body] = orderedMatch;
    const prefixLen = `${indent}${numStr}${delim} `.length;
    if (offsetInLine < prefixLen) return null;

    if (body.trim().length === 0) {
      return { type: 'clear-line' };
    }

    return { type: 'continue', nextPrefix: `${indent}${parseInt(numStr, 10) + 1}${delim} ` };
  }

  // 3. Unordered bullet item: `- `, `* `, `+ `
  const bulletMatch = lineText.match(/^(\s*)([-*+])\s(.*)$/);
  if (bulletMatch) {
    const [, indent, marker, body] = bulletMatch;
    const prefixLen = `${indent}${marker} `.length;
    if (offsetInLine < prefixLen) return null;

    if (body.trim().length === 0) {
      return { type: 'clear-line' };
    }

    return { type: 'continue', nextPrefix: `${indent}${marker} ` };
  }

  // 4. Blockquote line: `> `
  const quoteMatch = lineText.match(/^(\s*)(>\s?)(.*)$/);
  if (quoteMatch) {
    const [, indent, quoteToken, body] = quoteMatch;
    const prefixLen = `${indent}${quoteToken}`.length;
    if (offsetInLine < prefixLen) return null;

    if (body.trim().length === 0) {
      return { type: 'clear-line' };
    }

    return { type: 'continue', nextPrefix: `${indent}> ` };
  }

  return null;
}
