import test from 'node:test';
import assert from 'node:assert/strict';
import { EditorState, Text } from '@codemirror/state';
import { ensureSyntaxTree, foldable } from '@codemirror/language';
import { markdown } from '../components/editor/markdownLanguageSupport';
import { computeMarkdownListFoldRange } from './markdownListFold';

test('computeMarkdownListFoldRange returns null for standalone bullets followed by blank lines or EOF', () => {
  const doc = Text.of([
    '## 2026-12-08 Tue',
    '',
    '- Single bullet one',
    '- Single bullet before blank line',
    '',
    '- [ ] Unchecked task before EOF',
    '',
  ]);

  assert.equal(computeMarkdownListFoldRange(doc, doc.line(3).from), null);
  assert.equal(computeMarkdownListFoldRange(doc, doc.line(4).from), null);
  assert.equal(computeMarkdownListFoldRange(doc, doc.line(6).from), null);
});

test('computeMarkdownListFoldRange folds nested children and stops before trailing blank lines', () => {
  const doc = Text.of([
    '- Parent bullet',
    '  - Child 1',
    '',
    '  - [/] Child 2',
    '    - Grandchild',
    '',
    '- Next sibling bullet',
    '',
  ]);

  const parentFold = computeMarkdownListFoldRange(doc, doc.line(1).from);
  assert.deepEqual(parentFold, {
    from: doc.line(1).to,
    to: doc.line(5).to,
  });

  const child2Fold = computeMarkdownListFoldRange(doc, doc.line(4).from);
  assert.deepEqual(child2Fold, {
    from: doc.line(4).to,
    to: doc.line(5).to,
  });

  // Grandchild has no children beneath it, even with blank line after
  assert.equal(computeMarkdownListFoldRange(doc, doc.line(5).from), null);
  // Next sibling bullet before EOF has no children beneath it
  assert.equal(computeMarkdownListFoldRange(doc, doc.line(7).from), null);
});

test('computeMarkdownListFoldRange handles ordered lists and tab indentation cleanly', () => {
  const doc = Text.of(['1. First step', '\t- Indented note', '2. Second step', '']);

  assert.deepEqual(computeMarkdownListFoldRange(doc, doc.line(1).from), {
    from: doc.line(1).to,
    to: doc.line(2).to,
  });
  assert.equal(computeMarkdownListFoldRange(doc, doc.line(2).from), null);
  assert.equal(computeMarkdownListFoldRange(doc, doc.line(3).from), null);
});

test('markdown language support omits fold ranges on plain multi-line paragraphs while preserving structural blocks', () => {
  const doc = [
    '# Heading 1',
    '',
    'First sentence of a semantic line breaks paragraph.',
    'Second sentence of the same paragraph.',
    'Third sentence still in the same paragraph.',
    '',
    '- Parent bullet',
    '  - Child bullet',
    '',
    '> Quote line 1',
    '> Quote line 2',
    '',
    '```js',
    'const x = 1;',
    '```',
    '',
    '| Col A | Col B |',
    '| ----- | ----- |',
    '| 1     | 2     |',
    '',
    '<div>',
    'HTML block line',
    '</div>',
  ].join('\n');

  const state = EditorState.create({ doc, extensions: [markdown()] });
  ensureSyntaxTree(state, state.doc.length, 5000);

  const foldAtLine = (lineNumber: number) => {
    const line = state.doc.line(lineNumber);
    return foldable(state, line.from, line.to);
  };

  // Multi-line plain paragraphs must not produce fold chevrons
  assert.equal(foldAtLine(3), null);
  assert.equal(foldAtLine(4), null);
  assert.equal(foldAtLine(5), null);

  // Headings, nested lists, blockquotes, fenced code, tables, and HTML blocks remain foldable
  assert.ok(foldAtLine(1)); // # Heading 1
  assert.ok(computeMarkdownListFoldRange(state.doc, state.doc.line(7).from)); // - Parent bullet
  assert.ok(foldAtLine(10)); // > Quote line 1
  assert.ok(foldAtLine(13)); // ```js
  assert.ok(foldAtLine(17)); // | Col A | Col B |
  assert.ok(foldAtLine(21)); // <div>
});
