import type { EditorState, Range } from '@codemirror/state';
import { syntaxTree } from '@codemirror/language';
import { Decoration, type DecorationSet } from '@codemirror/view';

const listMarkerDeco = Decoration.mark({
  class: 'cm-list-marker',
  attributes: { spellcheck: 'false' },
});
const inlineCodeDeco = Decoration.mark({
  class: 'cm-inline-code',
  attributes: { spellcheck: 'false' },
});
const fencedCodeLineDeco = Decoration.line({
  class: 'cm-fenced-code-line',
  attributes: { spellcheck: 'false' },
});
const fencedCodeTextDeco = Decoration.mark({
  class: 'cm-fenced-code-text',
  attributes: { spellcheck: 'false' },
});
const fencedCodeMetaDeco = Decoration.mark({
  class: 'cm-fenced-code-meta',
  attributes: { spellcheck: 'false' },
});
const nonProseSpanDeco = Decoration.mark({
  attributes: { spellcheck: 'false' },
});
const nonProseLineDeco = Decoration.line({
  attributes: { spellcheck: 'false' },
});

/**
 * Compares two CodeMirror DecorationSets for range and decoration-value equality
 * so ViewPlugins can skip replacing unchanged decorations on unrelated prose edits.
 */
export function decorationSetsEqual(a: DecorationSet, b: DecorationSet): boolean {
  if (a === b) return true;
  if (a.size !== b.size) return false;

  const iterA = a.iter();
  const iterB = b.iter();
  while (iterA.value !== null && iterB.value !== null) {
    if (iterA.from !== iterB.from || iterA.to !== iterB.to || !iterA.value.eq(iterB.value)) {
      return false;
    }
    iterA.next();
    iterB.next();
  }
  return iterA.value === null && iterB.value === null;
}

/**
 * Builds visible-range syntax decorations for Markdown while isolating non-prose
 * regions (code blocks, inline code, links, URLs, HTML) with `spellcheck="false"`.
 */
export function buildMarkdownSyntaxDecorationsFromTree(
  state: EditorState,
  visibleRanges: readonly { from: number; to: number }[]
): DecorationSet {
  const doc = state.doc;
  if (doc.length === 0) return Decoration.none;

  const tree = syntaxTree(state);
  const ranges: Range<Decoration>[] = [];
  const decoratedCodeLines = new Set<number>();
  const decoratedHtmlLines = new Set<number>();

  for (const { from, to } of visibleRanges) {
    tree.iterate({
      from,
      to,
      enter(node) {
        if (node.name === 'ListMark') {
          if (node.from < node.to) {
            ranges.push(listMarkerDeco.range(node.from, node.to));
          }
          return false;
        }
        if (node.name === 'TaskMarker') {
          if (node.from < node.to) {
            ranges.push(nonProseSpanDeco.range(node.from, node.to));
          }
          return false;
        }
        if (node.name === 'InlineCode') {
          if (node.from < node.to) {
            ranges.push(inlineCodeDeco.range(node.from, node.to));
          }
          return false;
        }
        if (
          node.name === 'Link' ||
          node.name === 'Image' ||
          node.name === 'URL' ||
          node.name === 'Autolink' ||
          node.name === 'HTMLTag'
        ) {
          if (node.from < node.to) {
            ranges.push(nonProseSpanDeco.range(node.from, node.to));
          }
          return false;
        }
        if (node.name === 'HTMLBlock') {
          const startLine = doc.lineAt(Math.max(node.from, from)).number;
          const endLine = doc.lineAt(Math.min(node.to, to)).number;
          for (let ln = startLine; ln <= endLine; ln++) {
            if (!decoratedCodeLines.has(ln) && !decoratedHtmlLines.has(ln)) {
              decoratedHtmlLines.add(ln);
              ranges.push(nonProseLineDeco.range(doc.line(ln).from));
            }
          }
          return false;
        }
        if (node.name === 'FencedCode' || node.name === 'CodeBlock') {
          const startLine = doc.lineAt(Math.max(node.from, from)).number;
          const endLine = doc.lineAt(Math.min(node.to, to)).number;
          for (let ln = startLine; ln <= endLine; ln++) {
            if (!decoratedCodeLines.has(ln)) {
              decoratedCodeLines.add(ln);
              const line = doc.line(ln);
              ranges.push(fencedCodeLineDeco.range(line.from));
            }
          }
          return;
        }
        if (node.name === 'CodeText') {
          if (node.from < node.to) {
            ranges.push(fencedCodeTextDeco.range(node.from, node.to));
          }
          return false;
        }
        if (
          (node.name === 'CodeMark' || node.name === 'CodeInfo') &&
          node.node.parent?.name === 'FencedCode'
        ) {
          if (node.from < node.to) {
            ranges.push(fencedCodeMetaDeco.range(node.from, node.to));
          }
          return false;
        }
      },
    });
  }

  return Decoration.set(ranges, true);
}
