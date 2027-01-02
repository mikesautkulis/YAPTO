import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStarterMarkdownTable,
  computeNextTableCellCursor,
  cycleMarkdownTableColumnAlignment,
  findMarkdownTableAtLine,
  insertMarkdownTableRowBelow,
} from './markdownTable';

const SAMPLE_TABLE = [
  '# Plan',
  '',
  '| Task | Owner | Status |',
  '| --- | --- | --- |',
  '| Draft | Ada | Open |',
  '| Ship | Bob | Ready |',
  '',
  'Done.',
];

test('findMarkdownTableAtLine detects valid table blocks and skips prose', () => {
  assert.equal(findMarkdownTableAtLine(SAMPLE_TABLE, 0), null);
  assert.equal(findMarkdownTableAtLine(SAMPLE_TABLE, 7), null);
  assert.deepEqual(findMarkdownTableAtLine(SAMPLE_TABLE, 2), {
    startLine: 2,
    separatorLine: 3,
    endLine: 5,
    columnCount: 3,
  });
  assert.deepEqual(findMarkdownTableAtLine(SAMPLE_TABLE, 5), {
    startLine: 2,
    separatorLine: 3,
    endLine: 5,
    columnCount: 3,
  });
});

test('computeNextTableCellCursor skips separator rows and appends a row on last cell Tab', () => {
  // From header last cell -> skip separator -> first body cell
  const fromHeaderEnd = computeNextTableCellCursor(SAMPLE_TABLE, 2, 20, 'next');
  assert.deepEqual(fromHeaderEnd, { lineIndex: 4, ch: 2 });

  // From body row first cell backwards -> header last cell
  const fromBodyStart = computeNextTableCellCursor(SAMPLE_TABLE, 4, 2, 'prev');
  assert.deepEqual(fromBodyStart, { lineIndex: 2, ch: 17 });

  // From last body cell forward -> appends new empty row
  const fromLastCell = computeNextTableCellCursor(SAMPLE_TABLE, 5, 19, 'next');
  assert.equal(fromLastCell?.insertAtLine, 6);
  assert.equal(fromLastCell?.lineIndex, 6);
  assert.ok(fromLastCell?.appendRow?.startsWith('| '));

  // Before first header cell -> null
  assert.equal(computeNextTableCellCursor(SAMPLE_TABLE, 2, 2, 'prev'), null);
});

test('cycleMarkdownTableColumnAlignment cycles none -> left -> center -> right -> none', () => {
  const lines = [...SAMPLE_TABLE];
  const r1 = cycleMarkdownTableColumnAlignment(lines, 4, 1);
  assert.equal(r1?.alignment, 'left');
  assert.equal(r1?.nextSeparatorLine, '| --- | :--- | --- |');

  lines[3] = r1!.nextSeparatorLine;
  const r2 = cycleMarkdownTableColumnAlignment(lines, 4, 1);
  assert.equal(r2?.alignment, 'center');
  assert.equal(r2?.nextSeparatorLine, '| --- | :---: | --- |');

  lines[3] = r2!.nextSeparatorLine;
  const r3 = cycleMarkdownTableColumnAlignment(lines, 4, 1);
  assert.equal(r3?.alignment, 'right');
  assert.equal(r3?.nextSeparatorLine, '| --- | ---: | --- |');

  lines[3] = r3!.nextSeparatorLine;
  const r4 = cycleMarkdownTableColumnAlignment(lines, 4, 1);
  assert.equal(r4?.alignment, 'none');
  assert.equal(r4?.nextSeparatorLine, '| --- | --- | --- |');
});

test('starter table and insertMarkdownTableRowBelow respect column count', () => {
  const starter = buildStarterMarkdownTable(3, 2);
  assert.equal(starter.split('\n').length, 4);

  const inserted = insertMarkdownTableRowBelow(SAMPLE_TABLE, 2);
  assert.equal(inserted?.insertAtLine, 4);
  assert.equal(inserted?.cursorCh, 2);
  assert.equal(inserted?.rowText.split('|').length, 5);
});
