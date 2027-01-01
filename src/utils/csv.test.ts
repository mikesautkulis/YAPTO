import test from 'node:test';
import assert from 'node:assert/strict';
import { NoteFile } from '../types';
import {
  buildStarterCsvContent,
  csvToMarkdownTable,
  detectCsvDelimiter,
  filterAndSortCsvRows,
  isNumericColumn,
  parseCsv,
  serializeCsv,
} from './csv';
import { isCsvNote } from './filePaths';
import { buildBlankNoteContent } from './templates';
import { highlightCodeToHtml, resolveCodeLanguage } from './codeHighlighting';
import { parseBackupFile } from './backupImport';
import { findUnlinkedMentions } from './wikiLinks';
import { migrateLegacyCheckboxMarkersInNotes } from './markdownCheckboxes';

function makeNote(partial: Partial<NoteFile> & { name: string }): NoteFile {
  return {
    id: partial.id || partial.name,
    path: partial.path || '/',
    content: partial.content || '',
    modifiedAt: 0,
    createdAt: 0,
    ...partial,
  };
}

test('detectCsvDelimiter identifies comma, semicolon, tab, and ignores quoted separators', () => {
  assert.equal(detectCsvDelimiter('Name,Amount\nApples,3'), ',');
  assert.equal(detectCsvDelimiter('Name;Amount;Note\nApples;3;"a,b,c"'), ';');
  assert.equal(detectCsvDelimiter('Name\tAmount\tNote\nApples\t3\t"a,b;c"'), '\t');
  assert.equal(detectCsvDelimiter('Name,Amount\nApples,3', 'data.tsv'), '\t');
  assert.equal(detectCsvDelimiter('   '), ',');
});

test('parseCsv and serializeCsv round-trip quotes, escaped quotes, newlines, BOM, and CRLF', () => {
  const raw =
    '\ufeffName,Notes,Price\r\n' +
    '"Smith, Ada","Line 1\r\nLine ""2""",12.5\r\n' +
    'Bob,Plain,30\r\n';

  const parsed = parseCsv(raw, { fileName: 'orders.csv' });
  assert.equal(parsed.delimiter, ',');
  assert.equal(parsed.hasBom, true);
  assert.equal(parsed.lineEnding, '\r\n');
  assert.equal(parsed.rows.length, 3);
  assert.deepEqual(parsed.rows[0], ['Name', 'Notes', 'Price']);
  assert.deepEqual(parsed.rows[1], ['Smith, Ada', 'Line 1\r\nLine "2"', '12.5']);
  assert.deepEqual(parsed.rows[2], ['Bob', 'Plain', '30']);

  const roundTrip = serializeCsv(parsed.rows, {
    delimiter: parsed.delimiter,
    lineEnding: parsed.lineEnding,
    hasBom: parsed.hasBom,
  });
  const reparsed = parseCsv(roundTrip, { fileName: 'orders.csv' });
  assert.deepEqual(reparsed.rows, parsed.rows);
  assert.equal(reparsed.hasBom, true);
  assert.equal(reparsed.lineEnding, '\r\n');
});

test('parseCsv handles empty files and normalizes ragged rows', () => {
  const empty = parseCsv('');
  assert.deepEqual(empty.rows, []);

  const ragged = parseCsv('A,B,C\n1\n2,3');
  assert.deepEqual(ragged.rows, [
    ['A', 'B', 'C'],
    ['1', '', ''],
    ['2', '3', ''],
  ]);
});

test('isNumericColumn and filterAndSortCsvRows sort numerically while keeping source indices', () => {
  const rows = [
    ['Item', 'Cost', 'Share'],
    ['C', '$100', '10%'],
    ['A', '$9.50', '5%'],
    ['B', '', ''],
    ['D', '$1,200', '85%'],
  ];

  assert.equal(isNumericColumn(rows, 0, true), false);
  assert.equal(isNumericColumn(rows, 1, true), true);
  assert.equal(isNumericColumn(rows, 2, true), true);

  const asc = filterAndSortCsvRows(rows, {
    hasHeaderRow: true,
    searchQuery: '',
    sortState: { columnIndex: 1, direction: 'asc' },
  });
  assert.deepEqual(
    asc.map((r) => [r.sourceRowIndex, r.cells[0]]),
    [
      [2, 'A'],
      [1, 'C'],
      [4, 'D'],
      [3, 'B'],
    ]
  );

  const desc = filterAndSortCsvRows(rows, {
    hasHeaderRow: true,
    searchQuery: '',
    sortState: { columnIndex: 2, direction: 'desc' },
  });
  assert.deepEqual(
    desc.map((r) => r.cells[0]),
    ['D', 'C', 'A', 'B']
  );

  const filtered = filterAndSortCsvRows(rows, {
    hasHeaderRow: true,
    searchQuery: '1,200',
    sortState: null,
  });
  assert.deepEqual(
    filtered.map((r) => r.sourceRowIndex),
    [4]
  );
});

test('csvToMarkdownTable escapes pipes and newlines and aligns numeric columns', () => {
  const rows = [
    ['Item', 'Price', 'Note'],
    ['A|B', '$10', 'First\nSecond'],
  ];
  const md = csvToMarkdownTable(rows, { hasHeaderRow: true });
  assert.equal(
    md,
    ['| Item | Price | Note |', '| --- | ---: | --- |', '| A\\|B | $10 | First<br>Second |'].join(
      '\n'
    )
  );

  const headerless = csvToMarkdownTable([['x', '5']], { hasHeaderRow: false });
  assert.equal(headerless, '| Column 1 | Column 2 |\n| --- | ---: |\n| x | 5 |');
});

test('starter CSV helpers and isCsvNote behave strictly', () => {
  assert.equal(buildStarterCsvContent(','), 'Column 1,Column 2,Column 3\n');
  assert.equal(buildBlankNoteContent('budget.csv'), 'Column 1,Column 2,Column 3\n');

  assert.equal(isCsvNote(makeNote({ name: 'budget.csv' })), true);
  assert.equal(isCsvNote(makeNote({ name: 'EXPORT.CSV', path: '/Data' })), true);
  assert.equal(isCsvNote(makeNote({ name: 'notes.md' })), false);
  assert.equal(isCsvNote(makeNote({ name: 'todo.txt' })), false);
  assert.equal(isCsvNote(null), false);
});

test('CSV and TSV grammars highlight 8 rainbow columns by default and support 6 theme tokens', () => {
  assert.equal(resolveCodeLanguage('csv').id, 'csv');
  assert.ok(resolveCodeLanguage('csv').language);
  assert.equal(resolveCodeLanguage('tsv').id, 'tsv');
  assert.equal(resolveCodeLanguage('tab').label, 'TSV');

  const rainbowSample = 'C1,C2,C3,C4,C5,C6,C7,C8,C9\n"a,b",2,3,4,5,6,7,8,9';
  const rainbowHtml = highlightCodeToHtml(rainbowSample, 'csv');
  assert.match(rainbowHtml, /class="tok-csv-col-0 tok-csv-header">C1</);
  assert.match(rainbowHtml, /class="tok-csv-col-1 tok-csv-header">C2</);
  assert.match(rainbowHtml, /class="tok-csv-col-2 tok-csv-header">C3</);
  assert.match(rainbowHtml, /class="tok-csv-col-3 tok-csv-header">C4</);
  assert.match(rainbowHtml, /class="tok-csv-col-4 tok-csv-header">C5</);
  assert.match(rainbowHtml, /class="tok-csv-col-5 tok-csv-header">C6</);
  assert.match(rainbowHtml, /class="tok-csv-col-6 tok-csv-header">C7</);
  assert.match(rainbowHtml, /class="tok-csv-col-7 tok-csv-header">C8</);
  assert.match(rainbowHtml, /class="tok-csv-col-0 tok-csv-header">C9</);
  assert.match(rainbowHtml, /class="tok-csv-col-0">&quot;a,b&quot;</);
  assert.match(rainbowHtml, /class="tok-csv-col-1">2</);
  assert.match(rainbowHtml, /class="tok-csv-col-7">8</);
  assert.match(rainbowHtml, /class="tok-csv-col-0">9</);

  const sample = 'C1,C2,C3,C4,C5,C6,C7\n"a,b",42,ok,true,val,last,wrap';
  const themeBothHtml = highlightCodeToHtml(sample, 'csv', {
    csvHighlightMode: 'columns-and-header',
    csvColorPalette: 'theme',
  });
  assert.match(themeBothHtml, /class="tok-property tok-csv-header">C1</);
  assert.match(themeBothHtml, /class="tok-string tok-csv-header">C2</);
  assert.match(themeBothHtml, /class="tok-number tok-csv-header">C3</);
  assert.match(themeBothHtml, /class="tok-type tok-csv-header">C4</);
  assert.match(themeBothHtml, /class="tok-tag tok-csv-header">C5</);
  assert.match(themeBothHtml, /class="tok-escape tok-csv-header">C6</);
  assert.match(themeBothHtml, /class="tok-property tok-csv-header">C7</);
  assert.match(themeBothHtml, /class="tok-property">&quot;a,b&quot;</);
  assert.match(themeBothHtml, /class="tok-string">42</);
  assert.match(themeBothHtml, /class="tok-number">ok</);
  assert.match(themeBothHtml, /class="tok-type">true</);
  assert.match(themeBothHtml, /class="tok-tag">val</);
  assert.match(themeBothHtml, /class="tok-escape">last</);
  assert.match(themeBothHtml, /class="tok-property">wrap</);

  const columnsOnlyHtml = highlightCodeToHtml('A,B\n1,2', 'csv', {
    csvHighlightMode: 'columns',
    csvColorPalette: 'rainbow',
  });
  assert.match(columnsOnlyHtml, /class="tok-csv-col-0">A</);
  assert.doesNotMatch(columnsOnlyHtml, /tok-csv-header/);
  assert.match(columnsOnlyHtml, /class="tok-csv-col-1">2</);

  const headerOnlyHtml = highlightCodeToHtml('A,B\n1,2', 'csv', {
    csvHighlightMode: 'header',
    csvColorPalette: 'rainbow',
  });
  assert.match(headerOnlyHtml, /class="tok-tag tok-csv-header">A</);
  assert.match(headerOnlyHtml, /class="tok-tag tok-csv-header">B</);
  assert.doesNotMatch(headerOnlyHtml, /tok-csv-col-/);
  assert.match(headerOnlyHtml, /\n1<span class="tok-punctuation">,<\/span>2/);
});

test('CSV files skip Markdown checkbox migrations and unlinked wiki-link mentions', async () => {
  const csvNote = makeNote({
    name: 'sheet.csv',
    content: 'Task,Status\nRoadmap,- [~] literal\n',
  });
  const targetNote = makeNote({
    name: 'Roadmap.md',
    content: '# Roadmap\n',
  });

  const migrated = migrateLegacyCheckboxMarkersInNotes([csvNote]);
  assert.equal(migrated.migratedCount, 0);
  assert.equal(migrated.convertedLines, 0);
  assert.equal(migrated.notes[0].content, csvNote.content);

  const mentions = findUnlinkedMentions(targetNote, [targetNote, csvNote]);
  assert.equal(mentions.length, 0);

  const backupJson = JSON.stringify({
    notes: [
      {
        id: 'csv-1',
        name: 'data.csv',
        path: '/Data',
        content: 'Item,Check\nAlpha,- [~] keep\n',
        createdAt: 1,
        modifiedAt: 1,
      },
    ],
  });
  const preview = await parseBackupFile(
    {
      name: 'backup.json',
      text: async () => backupJson,
      arrayBuffer: async () => new TextEncoder().encode(backupJson).buffer,
    },
    []
  );
  assert.equal(preview.notes.length, 1);
  assert.equal(preview.notes[0].name, 'data.csv');
  assert.equal(preview.notes[0].content, 'Item,Check\nAlpha,- [~] keep\n');
});
