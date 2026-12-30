import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isMarkdownBlankLine,
  normalizeMarkdownBlockLines,
  removeMarkdownLinesCleanly,
  spliceMarkdownLinesCleanly,
} from './markdownPlacement';

test('isMarkdownBlankLine detects empty and whitespace-only lines', () => {
  assert.equal(isMarkdownBlankLine(undefined), true);
  assert.equal(isMarkdownBlankLine(''), true);
  assert.equal(isMarkdownBlankLine('   \t '), true);
  assert.equal(isMarkdownBlankLine('- [ ] Task'), false);
});

test('normalizeMarkdownBlockLines trims outer blanks, collapses MD012, and spaces headings/lists', () => {
  const normalized = normalizeMarkdownBlockLines([
    '',
    '  ',
    '## Summary  ',
    'First paragraph',
    '- Item 1',
    '- Item 2',
    '',
    '',
    'Closing note  ',
    '',
  ]);

  assert.deepEqual(normalized, [
    '## Summary',
    '',
    'First paragraph',
    '',
    '- Item 1',
    '- Item 2',
    '',
    'Closing note',
  ]);

  const preserved = normalizeMarkdownBlockLines(['- [ ] '], {
    preserveTrailingSpaceOnLastLine: true,
  });
  assert.deepEqual(preserved, ['- [ ] ']);
});

test('spliceMarkdownLinesCleanly keeps list items tight while enforcing MD022/MD032 boundaries', () => {
  // Inserting a list item at the end of an existing list skips blank lines at the splice edge
  const listDoc = ['## Tasks', '', '- Existing one', '- Existing two', '', 'Footer text'];
  const splicedIntoList = spliceMarkdownLinesCleanly(listDoc, 4, ['- New item']);
  assert.deepEqual(splicedIntoList, [
    '## Tasks',
    '',
    '- Existing one',
    '- Existing two',
    '- New item',
    '',
    'Footer text',
  ]);

  // Inserting a heading between paragraphs guarantees surrounding blank lines without doubling
  const proseDoc = ['Alpha line', 'Beta line'];
  const withHeading = spliceMarkdownLinesCleanly(proseDoc, 1, ['### Mid Heading']);
  assert.deepEqual(withHeading, ['Alpha line', '', '### Mid Heading', '', 'Beta line']);

  // Empty or whitespace-only inserts leave lines untouched
  assert.deepEqual(spliceMarkdownLinesCleanly(proseDoc, 1, ['   ']), proseDoc);
});

test('removeMarkdownLinesCleanly collapses duplicate blanks only across the deletion gap', () => {
  const doc = [
    '# Title',
    '',
    '', // untouched unrelated double blank
    'Intro',
    '',
    '- Item A',
    '',
    'After',
  ];

  const removedMiddle = removeMarkdownLinesCleanly(doc, new Set([5]));
  assert.deepEqual(removedMiddle, ['# Title', '', '', 'Intro', '', 'After']);

  const trailingDoc = ['# Title', '', '- Last item'];
  const removedEnd = removeMarkdownLinesCleanly(trailingDoc, new Set([2]));
  assert.deepEqual(removedEnd, ['# Title']);
});
