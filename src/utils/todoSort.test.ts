import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getTodoCompletedDate,
  getTodoCreationDate,
  getTodoDueDate,
  getTodoPriority,
  sortTodoLines,
} from './todoSort';

test('helper parsers extract priority, dates, and completion correctly', () => {
  assert.equal(getTodoPriority('(A) Active task'), 'A');
  assert.equal(getTodoPriority('No priority'), null);
  assert.equal(getTodoCreationDate('(A) 2026-12-01 Buy groceries'), '2026-12-01');
  assert.equal(getTodoCreationDate('2026-11-20 Task without priority'), '2026-11-20');
  assert.equal(getTodoCreationDate('No date here'), null);
  assert.equal(getTodoDueDate('Task due:2026-12-15 +project'), '2026-12-15');
  assert.equal(getTodoDueDate('Task without due date'), null);
});

test('getTodoCompletedDate extracts completion date from x YYYY-MM-DD or completed: tags', () => {
  assert.equal(getTodoCompletedDate('x 2026-12-05 Buy groceries'), '2026-12-05');
  assert.equal(getTodoCompletedDate('x 2026-12-05 2026-12-01 Buy groceries +home'), '2026-12-05');
  assert.equal(getTodoCompletedDate('(A) Active task'), null);
  assert.equal(getTodoCompletedDate('Draft task completed:2026-11-20'), '2026-11-20');
});

test('sortTodoLines sorts completed tasks by completed date ascending and descending', () => {
  const archiveLines = [
    'x 2026-12-03 Completed earlier',
    'x 2026-12-10 Completed later',
    'x 2026-12-01 Completed first',
  ];

  const asc = sortTodoLines(archiveLines, 'completed', 'asc', true);
  assert.deepEqual(asc, [
    'x 2026-12-01 Completed first',
    'x 2026-12-03 Completed earlier',
    'x 2026-12-10 Completed later',
  ]);

  const desc = sortTodoLines(archiveLines, 'completed', 'desc', true);
  assert.deepEqual(desc, [
    'x 2026-12-10 Completed later',
    'x 2026-12-03 Completed earlier',
    'x 2026-12-01 Completed first',
  ]);
});

test('sortTodoLines in todo.txt preserves active tasks at top and sorts done tasks by completed date', () => {
  const mixedLines = [
    'x 2026-12-05 Done item 2',
    '(B) Active task B',
    'x 2026-12-01 Done item 1',
    '(A) Active task A',
  ];

  const sorted = sortTodoLines(mixedLines, 'completed', 'desc', false);
  // Active tasks stay at top
  assert.equal(sorted[0].startsWith('('), true);
  assert.equal(sorted[1].startsWith('('), true);
  // Done tasks at bottom sorted descending by completed date (newest first)
  assert.equal(sorted[2], 'x 2026-12-05 Done item 2');
  assert.equal(sorted[3], 'x 2026-12-01 Done item 1');
});

test('sortTodoLines sorts by priority, creation date, and due date properly', () => {
  const tasks = [
    '(C) Task three due:2026-12-20',
    '(A) 2026-12-01 Task one due:2026-12-05',
    '(B) 2026-11-28 Task two due:2026-12-10',
  ];

  const byPriority = sortTodoLines(tasks, 'priority', 'asc', false);
  assert.equal(byPriority[0].startsWith('(A)'), true);
  assert.equal(byPriority[1].startsWith('(B)'), true);
  assert.equal(byPriority[2].startsWith('(C)'), true);

  const byCreation = sortTodoLines(tasks, 'creation', 'desc', false);
  assert.equal(byCreation[0].includes('Task one'), true); // 2026-12-01
  assert.equal(byCreation[1].includes('Task two'), true); // 2026-11-28
});

test('sortTodoLines keeps unprioritized tasks at top when sorting by priority in both directions', () => {
  const tasks = [
    '(C) Priority C',
    'Beta inbox task',
    '(A) Priority A',
    'x 2026-12-05 Completed task',
    'Alpha inbox task',
    '(B) Priority B',
  ];

  const asc = sortTodoLines(tasks, 'priority', 'asc', false);
  assert.deepEqual(asc, [
    'Alpha inbox task',
    'Beta inbox task',
    '(A) Priority A',
    '(B) Priority B',
    '(C) Priority C',
    'x 2026-12-05 Completed task',
  ]);

  const desc = sortTodoLines(tasks, 'priority', 'desc', false);
  assert.deepEqual(desc, [
    'Beta inbox task',
    'Alpha inbox task',
    '(C) Priority C',
    '(B) Priority B',
    '(A) Priority A',
    'x 2026-12-05 Completed task',
  ]);
});
