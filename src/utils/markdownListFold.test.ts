import test from 'node:test';
import assert from 'node:assert/strict';
import { Text } from '@codemirror/state';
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
