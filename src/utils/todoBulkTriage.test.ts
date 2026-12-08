import test from 'node:test';
import assert from 'node:assert/strict';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { DEFAULT_SETTINGS } from '../services/storageService';
import {
  bulkAddTagOnTodoLines,
  bulkCancelTodoLines,
  bulkCompleteTodoLines,
  bulkDeleteTodoLines,
  bulkSetDateTagOnTodoLines,
  bulkSetPriorityOnTodoLines,
  extractSelectedTodoRawLines,
  getVisibleTodoLineNumbers,
  insertRawTodoLinesIntoDailyNote,
} from './todoBulkTriage';
import {
  createTodoLineFilterExtension,
  createTodoSelectModeExtension,
  todoTxtHighlighter,
} from '../components/editor/todoPlugin';
import { isHiddenTodoLine } from './todoHidden';

test('getVisibleTodoLineNumbers and extractSelectedTodoRawLines skip blanks and concealed lines', () => {
  const doc = [
    '(A) 2026-12-01 First visible task +work',
    '',
    'Hidden task 2026-12-01 h:1',
    '(B) 2026-12-02 Second visible task @home',
  ].join('\n');

  assert.deepEqual(getVisibleTodoLineNumbers(doc, isHiddenTodoLine), [1, 4]);
  assert.deepEqual(getVisibleTodoLineNumbers(doc, null), [1, 3, 4]);
  assert.deepEqual(extractSelectedTodoRawLines(doc, [4, 1, 99, 2]), [
    '(A) 2026-12-01 First visible task +work',
    '(B) 2026-12-02 Second visible task @home',
  ]);
});

test('bulkCompleteTodoLines completes active tasks, spawns recurrences, and restores closed tasks', () => {
  const doc = [
    '(A) 2026-12-01 Submit tax forms +finance',
    '(B) 2026-12-01 Weekly review rec:+1w due:2026-12-04',
    'x 2026-11-30 Reopen archived task pri:C',
  ].join('\n');

  const res = bulkCompleteTodoLines(doc + '\n', [1, 2, 3], '2026-12-04');
  assert.equal(res.changedCount, 3);
  assert.equal(res.spawnedCount, 1);
  assert.equal(
    res.updatedContent,
    [
      '(B) 2026-12-04 Weekly review rec:+1w due:2026-12-11',
      '(C) Reopen archived task',
      'x 2026-12-04 2026-12-01 Submit tax forms +finance pri:A',
      'x 2026-12-04 2026-12-01 Weekly review rec:+1w due:2026-12-04 pri:B',
    ].join('\n') + '\n'
  );
});

test('bulkCancelTodoLines cancels without spawning recurrence and restores selected cancelled lines', () => {
  const doc = [
    '(A) 2026-12-01 Recurring meeting rec:+1d',
    '2026-12-02 Normal task',
    'x 2026-12-01 Old idea status:cancelled pri:B',
  ].join('\n');

  const res = bulkCancelTodoLines(doc, [1, 3], '2026-12-04');
  assert.equal(res.changedCount, 2);
  assert.equal(
    res.updatedContent,
    [
      '2026-12-02 Normal task',
      '(B) Old idea',
      'x 2026-12-04 2026-12-01 Recurring meeting rec:+1d status:cancelled pri:A',
    ].join('\n')
  );
});

test('bulkSetPriorityOnTodoLines and bulkSetDateTagOnTodoLines update multiple lines cleanly', () => {
  const doc = [
    'Call dentist @phone',
    '(C) 2026-12-01 Draft specs due:2026-12-05',
    'x 2026-12-01 Finished item pri:D',
  ].join('\n');

  const priUpdated = bulkSetPriorityOnTodoLines(doc, [1, 2, 3], 'B', '2026-12-04');
  assert.equal(priUpdated.changedCount, 3);
  assert.equal(
    priUpdated.updatedContent,
    [
      '(B) 2026-12-04 Call dentist @phone',
      '(B) 2026-12-01 Draft specs due:2026-12-05',
      'x 2026-12-01 Finished item pri:B',
    ].join('\n')
  );

  const dueUpdated = bulkSetDateTagOnTodoLines(
    priUpdated.updatedContent,
    [1, 2],
    'due',
    '2026-12-10'
  );
  assert.equal(
    dueUpdated.updatedContent,
    [
      '(B) 2026-12-04 Call dentist @phone due:2026-12-10',
      '(B) 2026-12-01 Draft specs due:2026-12-10',
      'x 2026-12-01 Finished item pri:B',
    ].join('\n')
  );

  const tUpdated = bulkSetDateTagOnTodoLines(dueUpdated.updatedContent, [2], 't', '2026-12-08');
  assert.equal(
    tUpdated.updatedContent.split('\n')[1],
    '(B) 2026-12-01 Draft specs due:2026-12-10 t:2026-12-08'
  );

  const dueCleared = bulkSetDateTagOnTodoLines(tUpdated.updatedContent, [1], 'due', '');
  assert.equal(dueCleared.updatedContent.split('\n')[0], '(B) 2026-12-04 Call dentist @phone');
});

test('bulkDeleteTodoLines removes selected tasks and handles empty documents', () => {
  const doc = 'Task A\nTask B\nTask C\n';
  const res = bulkDeleteTodoLines(doc, [1, 3]);
  assert.equal(res.deletedCount, 2);
  assert.equal(res.updatedContent, 'Task B\n');

  const allDeleted = bulkDeleteTodoLines('Only task\n', [1]);
  assert.equal(allDeleted.deletedCount, 1);
  assert.equal(allDeleted.updatedContent, '');
});

test('insertRawTodoLinesIntoDailyNote copies raw todo.txt lines under today heading without adding bullets', () => {
  const refDate = new Date(2026, 11, 4, 10, 0, 0); // 2026-12-04 Fri
  const rawTasks = [
    '(A) 2026-12-04 Call bank +finance due:2026-12-04',
    '2026-12-02 Prepare agenda @work',
  ];

  // Missing today heading -> creates Today section at prepend without empty starter bullet
  const baseSettings = {
    ...DEFAULT_SETTINGS,
    dailyNotesDateFormat: 'YYYY-MM-DD ddd',
    dailyNotesHeaderLevel: 2 as const,
    dailyNotesInsertPosition: 'prepend' as const,
    dailyNotesStarterMode: 'bullet' as const,
    quickAddDailyNotesPosition: 'top' as const,
  };

  const createdToday = insertRawTodoLinesIntoDailyNote(
    '## 2026-12-03 Thu\n\n- Yesterday note\n',
    rawTasks,
    baseSettings,
    refDate
  );
  assert.equal(createdToday.addedCount, 2);
  assert.equal(
    createdToday.updatedContent,
    [
      '## 2026-12-04 FRI',
      '',
      '(A) 2026-12-04 Call bank +finance due:2026-12-04',
      '2026-12-02 Prepare agenda @work',
      '',
      '## 2026-12-03 Thu',
      '',
      '- Yesterday note',
      '',
    ].join('\n')
  );

  // Existing today heading with checklist -> honors 'bottom' position & clean MD032 blank line
  const bottomRes = insertRawTodoLinesIntoDailyNote(
    '## 2026-12-04 Fri\n\n- [ ] Morning standup\n\n## 2026-12-03 Thu\n\n- Old\n',
    rawTasks,
    { ...baseSettings, quickAddDailyNotesPosition: 'bottom' },
    refDate
  );
  assert.equal(
    bottomRes.updatedContent,
    [
      '## 2026-12-04 Fri',
      '',
      '- [ ] Morning standup',
      '',
      '(A) 2026-12-04 Call bank +finance due:2026-12-04',
      '2026-12-02 Prepare agenda @work',
      '',
      '## 2026-12-03 Thu',
      '',
      '- Old',
      '',
    ].join('\n')
  );
});

test('createTodoSelectModeExtension renders inline checkboxes, highlights selected rows, and locks editing', () => {
  const doc = ['(A) 2026-12-01 First task', '2026-12-02 Second task', 'Hidden h:1'].join('\n');
  const state = EditorState.create({
    doc,
    extensions: [
      todoTxtHighlighter,
      createTodoLineFilterExtension(isHiddenTodoLine),
      createTodoSelectModeExtension({
        enabled: true,
        selectedLines: new Set([2]),
        onToggleLine: () => {},
      }),
    ],
  });

  assert.equal(state.facet(EditorView.editable), false);

  const decSets = state.facet(EditorView.decorations);
  let checkboxCount = 0;
  let selectedLineCount = 0;
  for (const src of decSets) {
    if (typeof src === 'function') continue;
    const iter = src.iter();
    while (iter.value) {
      if (
        iter.value.spec?.widget &&
        !iter.value.spec?.block &&
        iter.from === iter.to &&
        iter.value.startSide < 0
      ) {
        checkboxCount++;
      }
      if (
        typeof iter.value.spec?.class === 'string' &&
        iter.value.spec.class.includes('cm-todo-selected-line')
      ) {
        selectedLineCount++;
      }
      iter.next();
    }
  }

  // Only visible lines (1 and 2) get checkboxes; line 3 (h:1) stays concealed
  assert.equal(checkboxCount, 2);
  assert.equal(selectedLineCount, 1);
});

test('bulkAddTagOnTodoLines appends @context and +project in canonical order and skips duplicates', () => {
  const doc = [
    'Call dentist due:2026-12-10',
    '(B) Draft specs @office +Launch t:2026-12-08',
    'x 2026-12-01 Archived task @office pri:C',
  ].join('\n');

  const addedCtx = bulkAddTagOnTodoLines(doc, [1, 2, 3], '@', 'office');
  assert.equal(addedCtx.changedCount, 1);
  assert.equal(addedCtx.skippedCount, 2);
  assert.equal(
    addedCtx.updatedContent,
    [
      'Call dentist @office due:2026-12-10',
      '(B) Draft specs @office +Launch t:2026-12-08',
      'x 2026-12-01 Archived task @office pri:C',
    ].join('\n')
  );

  const addedProj = bulkAddTagOnTodoLines(addedCtx.updatedContent, [1, 2], '+', 'Health');
  assert.equal(addedProj.changedCount, 2);
  assert.equal(addedProj.skippedCount, 0);
  assert.equal(
    addedProj.updatedContent,
    [
      'Call dentist @office +Health due:2026-12-10',
      '(B) Draft specs @office +Launch +Health t:2026-12-08',
      'x 2026-12-01 Archived task @office pri:C',
    ].join('\n')
  );
});
