import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyDateTagToDraftBody,
  applyTagToDraftBody,
  commitDraftTodosToContent,
  extractTodoTagSuggestions,
  formatDraftTodoLine,
  parseSelectionToDraftTodoItems,
} from './todoSelectionExport';

const REF_DATE = new Date('2026-12-08T12:00:00');

test('parseSelectionToDraftTodoItems converts mixed Markdown lines into individual dated tasks', () => {
  const dailyDoc = [
    '## 2026-12-06 Sun',
    '',
    '- [ ] ! Call accountant about Q4 taxes +finance @phone',
    '- (B) Prepare roadmap deck',
    '  > Review vendor contract',
    '',
    '## 2026-12-08 Tue',
    '',
    '1. Book flight to Seattle',
    '---',
    '- [ ] ',
  ].join('\n');

  // Select lines from index 2 ("- [ ] ! Call accountant...") through end of document
  const selectedText = dailyDoc.split('\n').slice(2).join('\n');
  const bundle = parseSelectionToDraftTodoItems(
    dailyDoc,
    selectedText,
    2,
    { dailyNotesDateFormat: 'YYYY-MM-DD ddd' },
    REF_DATE
  );

  assert.equal(bundle.sourceHasSectionDate, true);
  assert.equal(bundle.items.length, 4);

  assert.equal(
    formatDraftTodoLine(bundle.items[0]),
    '2026-12-06 Call accountant about Q4 taxes +finance @phone'
  );
  assert.equal(formatDraftTodoLine(bundle.items[1]), '(B) 2026-12-06 Prepare roadmap deck');
  assert.equal(formatDraftTodoLine(bundle.items[2]), '2026-12-06 Review vendor contract');
  assert.equal(formatDraftTodoLine(bundle.items[3]), '2026-12-08 Book flight to Seattle');
});

test('parseSelectionToDraftTodoItems falls back to reference date in general Markdown notes', () => {
  const noteDoc = ['# Project Notes', '', '* Draft release notes', '  * Update changelog'].join(
    '\n'
  );
  const selectedText = ['* Draft release notes', '  * Update changelog'].join('\n');

  const bundle = parseSelectionToDraftTodoItems(
    noteDoc,
    selectedText,
    2,
    { dailyNotesDateFormat: 'YYYY-MM-DD ddd' },
    REF_DATE
  );

  assert.equal(bundle.sourceHasSectionDate, false);
  assert.equal(bundle.defaultCreationDate, '2026-12-08');
  assert.deepEqual(bundle.items.map(formatDraftTodoLine), [
    '2026-12-08 Draft release notes',
    '2026-12-08 Update changelog',
  ]);
});

test('parseSelectionToDraftTodoItems preserves explicit creation date and skips lone daily header', () => {
  const dailyDoc = ['## 2026-12-08 Tue', '- 2026-12-01 Backfilled task'].join('\n');

  const headerOnly = parseSelectionToDraftTodoItems(
    dailyDoc,
    '## 2026-12-08 Tue',
    0,
    { dailyNotesDateFormat: 'YYYY-MM-DD ddd' },
    REF_DATE
  );
  assert.equal(headerOnly.items.length, 0);

  const taskLine = parseSelectionToDraftTodoItems(
    dailyDoc,
    '- 2026-12-01 Backfilled task',
    1,
    { dailyNotesDateFormat: 'YYYY-MM-DD ddd' },
    REF_DATE
  );
  assert.equal(taskLine.items.length, 1);
  assert.equal(formatDraftTodoLine(taskLine.items[0]), '2026-12-01 Backfilled task');
});

test('applyTagToDraftBody and applyDateTagToDraftBody maintain canonical trailing tag order', () => {
  let body = 'Send quarterly invoice';
  body = applyDateTagToDraftBody(body, 't', '2026-12-09');
  body = applyTagToDraftBody(body, '+', 'work');
  body = applyDateTagToDraftBody(body, 'due', '2026-12-12');
  body = applyTagToDraftBody(body, '@', 'laptop');

  assert.equal(body, 'Send quarterly invoice @laptop +work due:2026-12-12 t:2026-12-09');
  // Duplicate tag case-insensitively skipped
  assert.equal(applyTagToDraftBody(body, '@', 'Laptop'), body);
});

test('commitDraftTodosToContent deduplicates against active tasks and preserves selection order', () => {
  const existingTodo = [
    '(A) 2026-12-08 Existing high task',
    'x 2026-12-08 2026-12-01 Completed item',
    '',
  ].join('\n');

  const resTop = commitDraftTodosToContent(
    existingTodo,
    [
      '2026-12-08 Existing high task', // duplicate active -> skip
      '2026-12-08 First new task',
      '2026-12-08 Completed item', // closed item in todo.txt -> allowed as new active task
      '2026-12-08 First new task', // in-batch duplicate -> skip
    ],
    'top'
  );

  assert.equal(resTop.addedCount, 2);
  assert.equal(resTop.skippedCount, 2);
  assert.equal(
    resTop.updatedTodoContent,
    [
      '2026-12-08 First new task',
      '2026-12-08 Completed item',
      '(A) 2026-12-08 Existing high task',
      'x 2026-12-08 2026-12-01 Completed item',
      '',
    ].join('\n')
  );

  const resBottom = commitDraftTodosToContent(
    existingTodo,
    ['2026-12-08 Bottom A', '2026-12-08 Bottom B'],
    'bottom'
  );
  assert.equal(
    resBottom.updatedTodoContent,
    [
      '(A) 2026-12-08 Existing high task',
      '2026-12-08 Bottom A',
      '2026-12-08 Bottom B',
      'x 2026-12-08 2026-12-01 Completed item',
      '',
    ].join('\n')
  );
});

test('extractTodoTagSuggestions extracts sorted unique projects and contexts', () => {
  const todo = ['2026-12-08 Task 1 @Phone +Alpha', '2026-12-08 Task 2 @laptop +beta @phone'].join(
    '\n'
  );

  assert.deepEqual(extractTodoTagSuggestions(todo), {
    projects: ['Alpha', 'beta'],
    contexts: ['laptop', 'Phone'],
  });
});
