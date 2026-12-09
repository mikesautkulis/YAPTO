import type { Text } from '@codemirror/state';

const LIST_ITEM_PREFIX_REGEX = /^(\s*)(?:[-*+]|\d+[.)])\s+/;

function getIndentWidth(text: string): number {
  const wsMatch = text.match(/^(\s*)/);
  if (!wsMatch) return 0;
  return wsMatch[1].replace(/\t/g, '    ').length;
}

/**
 * Computes the foldable `{ from, to }` range for an indented Markdown list item.
 * Only advances `to` to non-empty child lines strictly indented deeper than the parent item,
 * preventing trailing blank lines or end-of-file newlines after standalone bullets from
 * producing spurious collapse chevrons.
 */
export function computeMarkdownListFoldRange(
  doc: Text,
  lineStart: number
): { from: number; to: number } | null {
  const line = doc.lineAt(lineStart);
  const match = line.text.match(LIST_ITEM_PREFIX_REGEX);
  if (!match) return null;

  const baseIndent = match[1].replace(/\t/g, '    ').length;
  let lastChildEnd = line.to;
  let currLineNo = line.number + 1;

  while (currLineNo <= doc.lines) {
    const nextLine = doc.line(currLineNo);
    if (nextLine.text.trim().length === 0) {
      currLineNo++;
      continue;
    }

    const nextIndent = getIndentWidth(nextLine.text);
    if (nextIndent > baseIndent) {
      lastChildEnd = nextLine.to;
      currLineNo++;
    } else {
      break;
    }
  }

  return lastChildEnd > line.to ? { from: line.to, to: lastChildEnd } : null;
}
