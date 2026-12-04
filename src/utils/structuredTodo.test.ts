import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTodoLine,
  deleteTaskInDocument,
  extractCleanTaskDescription,
  parseStructuredTodoTasks,
  toggleTaskCompletionInDocument,
  updateTaskInDocument,
} from './structuredTodo';

test('extractCleanTaskDescription extracts core text without dates or priority tokens', () => {
  const line1 =
    '(A) 2026-12-04 Review marketing plan +project @office due:2026-12-10 t:2026-12-05 rec:+1w';
  assert.equal(extractCleanTaskDescription(line1), 'Review marketing plan +project @office');

  const line2 = 'x 2026-12-04 2026-12-01 Buy groceries @store pri:B';
  assert.equal(extractCleanTaskDescription(line2), 'Buy groceries @store');

  const line3 = 'x 2026-12-04 Cancelled subscription status:cancelled pri:A';
  assert.equal(extractCleanTaskDescription(line3), 'Cancelled subscription');
});

test('buildTodoLine formats canonical active, completed, and cancelled tasks', () => {
  const active = buildTodoLine({
    description: 'Ship version 2',
    priority: 'A',
    creationDate: '2026-12-04',
    dueDate: '2026-12-12',
    thresholdDate: '2026-12-05',
    recurrence: '+1w',
    projects: ['release'],
    contexts: ['code'],
  });
  assert.equal(
    active,
    '(A) 2026-12-04 Ship version 2 +release @code due:2026-12-12 t:2026-12-05 rec:+1w'
  );

  const completed = buildTodoLine({
    description: 'File taxes',
    priority: 'B',
    creationDate: '2026-04-01',
    status: 'completed',
    todayStr: '2026-04-15',
  });
  assert.equal(completed, 'x 2026-04-15 2026-04-01 File taxes pri:B');

  const cancelled = buildTodoLine({
    description: 'Attend cancelled meeting',
    priority: 'C',
    status: 'cancelled',
    todayStr: '2026-12-04',
  });
  assert.ok(cancelled.startsWith('x 2026-12-04'));
  assert.ok(cancelled.includes('status:cancelled'));
  assert.ok(cancelled.includes('pri:C'));
});

test('parseStructuredTodoTasks parses, filters, and sorts lines into structured tasks', () => {
  const doc = [
    '(C) Task Three due:2026-12-20',
    '(A) Task One due:2026-12-05',
    'x 2026-12-04 Completed Task',
    '(B) Task Two due:2026-12-10',
  ].join('\n');

  const tasks = parseStructuredTodoTasks(doc, undefined, 'priority', 'asc');
  assert.equal(tasks.length, 4);

  // Active tasks sorted by priority (A, B, C), completed at bottom
  assert.equal(tasks[0].meta.priority, 'A');
  assert.equal(tasks[0].lineNumber, 2);
  assert.equal(tasks[1].meta.priority, 'B');
  assert.equal(tasks[1].lineNumber, 4);
  assert.equal(tasks[2].meta.priority, 'C');
  assert.equal(tasks[2].lineNumber, 1);
  assert.equal(tasks[3].meta.isDone, true);
  assert.equal(tasks[3].lineNumber, 3);
});

test('toggleTaskCompletionInDocument completes active tasks and spawns recurrence', () => {
  const doc = [
    '(A) One-off task',
    '(B) Weekly review rec:+1w',
    'x 2026-12-04 Completed item pri:C',
  ].join('\n');

  // 1. Complete one-off task
  const res1 = toggleTaskCompletionInDocument(doc, 1, '2026-12-04');
  assert.equal(res1.isNowCompleted, true);
  assert.ok(res1.nextContent.startsWith('x 2026-12-04 One-off task pri:A'));

  // 2. Complete recurring task
  const res2 = toggleTaskCompletionInDocument(doc, 2, '2026-12-04');
  assert.equal(res2.isNowCompleted, true);
  assert.ok(res2.spawnedRecurrenceLine);
  assert.ok(res2.spawnedRecurrenceLine?.startsWith('(B)'));
  assert.ok(res2.spawnedRecurrenceLine?.includes('rec:+1w'));

  // 3. Restore completed item
  const res3 = toggleTaskCompletionInDocument(doc, 3, '2026-12-04');
  assert.equal(res3.isNowCompleted, false);
  assert.ok(res3.nextContent.includes('(C) Completed item'));
});

test('updateTaskInDocument and deleteTaskInDocument modify specific lines safely', () => {
  const doc = ['Line 1', 'Line 2', 'Line 3'].join('\n');

  const updated = updateTaskInDocument(doc, 2, 'Updated Line 2');
  assert.equal(updated, 'Line 1\nUpdated Line 2\nLine 3');

  const deleted = deleteTaskInDocument(doc, 2);
  assert.equal(deleted, 'Line 1\nLine 3');
});
