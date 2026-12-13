import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SETTINGS } from '../services/storageService';
import { THEME_PRESETS } from './themePresets';
import {
  applyPendingWidgetActionsToDocuments,
  buildTodayWidgetSnapshot,
  PendingWidgetAction,
} from './todayWidget';

const FIXED_DATE = new Date(2026, 11, 13, 9, 30, 0, 0); // 2026-12-13 Sun

test('buildTodayWidgetSnapshot filters open overdue/today tasks and daily checklist items cleanly', () => {
  const todo = [
    '(A) Submit quarterly budget due:2026-12-11 +work @office',
    '(B) Review PR rec:+1w due:2026-12-13 +notes',
    'x 2026-12-13 Already completed today due:2026-12-13',
    '(Z) Someday maybe task',
    'Hidden note task h:1 due:2026-12-13',
  ].join('\n');

  const daily = [
    '## 2026-12-13 Sun',
    '### Morning',
    '- [ ] Drink water',
    '- [x] Already checked off',
    '- [-] Cancelled item',
    '- [ ] Email team',
  ].join('\n');

  const theme = THEME_PRESETS['catppuccin-mocha'];
  const bothSnapshot = buildTodayWidgetSnapshot(
    todo,
    '',
    daily,
    { ...DEFAULT_SETTINGS, todayWidgetFilter: 'both', todayWidgetMaxItems: 10 },
    theme,
    FIXED_DATE
  );

  assert.equal(bothSnapshot.todayIso, '2026-12-13');
  assert.equal(bothSnapshot.headerTitle, 'Today');
  assert.match(bothSnapshot.headerSubtitle, /Dec\s+13/);
  assert.equal(bothSnapshot.openCount, 4);
  assert.equal(bothSnapshot.displayedCount, 4);
  assert.equal(bothSnapshot.items[0].title, 'Submit quarterly budget');
  assert.equal(bothSnapshot.items[0].isOverdue, true);
  assert.match(bothSnapshot.items[0].meta, /Overdue 2d/);
  assert.equal(bothSnapshot.items[0].priorityColor, '#f43f5e');
  assert.equal(bothSnapshot.items[1].title, 'Review PR');
  assert.match(bothSnapshot.items[1].meta, /Due today/);
  assert.equal(bothSnapshot.items[2].source, 'daily');
  assert.equal(bothSnapshot.items[2].title, 'Drink water');
  assert.equal(bothSnapshot.items[2].meta, 'Morning · Daily Note');
  assert.equal(bothSnapshot.theme.bgCanvas, theme.bgCanvas);
  assert.equal(bothSnapshot.theme.isLight, false);

  const todoOnly = buildTodayWidgetSnapshot(
    todo,
    '',
    daily,
    { ...DEFAULT_SETTINGS, todayWidgetFilter: 'todo', todayWidgetMaxItems: 5 },
    theme,
    FIXED_DATE
  );
  assert.equal(todoOnly.openCount, 2);
  assert.ok(todoOnly.items.every((item) => item.source === 'todo'));

  const dailyOnly = buildTodayWidgetSnapshot(
    todo,
    '',
    daily,
    { ...DEFAULT_SETTINGS, todayWidgetFilter: 'daily', todayWidgetMaxItems: 5 },
    theme,
    FIXED_DATE
  );
  assert.equal(dailyOnly.openCount, 2);
  assert.ok(dailyOnly.items.every((item) => item.source === 'daily'));
});

test('buildTodayWidgetSnapshot respects todayWidgetMaxItems cap while reporting full openCount', () => {
  const tasks = Array.from({ length: 8 }, (_, idx) => `Task ${idx + 1} due:2026-12-13`).join('\n');
  const snap = buildTodayWidgetSnapshot(
    tasks,
    '',
    '',
    { ...DEFAULT_SETTINGS, todayWidgetFilter: 'both', todayWidgetMaxItems: 5 },
    THEME_PRESETS['catppuccin-latte'],
    FIXED_DATE
  );

  assert.equal(snap.openCount, 8);
  assert.equal(snap.displayedCount, 5);
  assert.equal(snap.items.length, 5);
  assert.equal(snap.theme.isLight, true);
});

test('applyPendingWidgetActionsToDocuments matches exact rawLine even after line shifts, spawns rec:, and auto-archives', () => {
  const initialTodo = [
    'Inserted top task due:2026-12-13',
    '(A) Pay rent due:2026-12-13 rec:+1m',
    '(B) Buy milk due:2026-12-13',
  ].join('\n');

  const initialDaily = ['## 2026-12-13 Sun', '- [ ] Call plumber', '- [ ] Pack bag'].join('\n');

  // Note: lineNumber/lineIndex in queued actions are stale from before top insertion,
  // verifying rawLine fallback matching works accurately.
  const actions: PendingWidgetAction[] = [
    {
      id: 'w-1',
      action: 'toggle',
      source: 'todo',
      lineNumber: 1, // shifted down to line 2
      lineIndex: 0,
      rawLine: '(A) Pay rent due:2026-12-13 rec:+1m',
      title: 'Pay rent',
      createdAt: 100,
    },
    {
      id: 'w-2',
      action: 'toggle',
      source: 'todo',
      lineNumber: 2, // shifted down to line 3
      lineIndex: 1,
      rawLine: '(B) Buy milk due:2026-12-13',
      title: 'Buy milk',
      createdAt: 200,
    },
    {
      id: 'w-3',
      action: 'toggle',
      source: 'daily',
      lineNumber: 2,
      lineIndex: 1,
      rawLine: '- [ ] Call plumber',
      title: 'Call plumber',
      createdAt: 300,
    },
  ];

  const res = applyPendingWidgetActionsToDocuments({
    todoContent: initialTodo,
    doneContent: 'x 2026-12-10 Earlier task\n',
    dailyContent: initialDaily,
    actions,
    settings: {
      todoCompletionBehavior: 'auto-archive',
      dailyNotesDateFormat: 'YYYY-MM-DD ddd',
    },
    now: FIXED_DATE,
  });

  assert.equal(res.todoChanged, true);
  assert.equal(res.doneChanged, true);
  assert.equal(res.dailyChanged, true);
  assert.equal(res.appliedTodoCount, 2);
  assert.equal(res.appliedDailyCount, 1);
  assert.equal(res.spawnedRecurringCount, 1);
  assert.equal(res.archivedLines.length, 2);

  assert.match(res.todoContent, /\(A\)\s+2026-12-13\s+Pay rent due:2027-01-13 rec:\+1m/);
  assert.doesNotMatch(res.todoContent, /Buy milk/);
  assert.match(res.doneContent, /x 2026-12-13 Pay rent due:2026-12-13 rec:\+1m pri:A/);
  assert.match(res.doneContent, /x 2026-12-13 Buy milk due:2026-12-13 pri:B/);
  assert.match(res.dailyContent, /- \[x\] Call plumber/);
  assert.match(res.dailyContent, /- \[ \] Pack bag/);
});
