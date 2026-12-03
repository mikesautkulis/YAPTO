import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCancelledTodoLine,
  getTodoLineStatus,
  isCancelledTodoLine,
  isClosedTodoLine,
  restoreTodoLineToActive,
} from './todoStatus';
import { countHiddenTodoLines, isHiddenTodoLine, toggleHiddenTagOnLine } from './todoHidden';
import {
  countMatchingTodoLines,
  createDefaultTodoFilter,
  doesTodoLineMatchFilter,
  extractTodoFacets,
  getTodoPriorityColor,
  parseTodoLineMetadata,
} from './todoFilter';
import {
  addRecurrenceInterval,
  buildNextRecurringTaskLine,
  parseRecurrenceFromLine,
} from './recurrence';

test('todoStatus handles cancelled, completed, and restored lifecycle states', () => {
  assert.equal(getTodoLineStatus('(A) Buy milk +groceries'), 'active');
  assert.equal(getTodoLineStatus('x 2026-12-01 Buy milk'), 'completed');
  assert.equal(getTodoLineStatus('x 2026-12-01 Old idea status:cancelled pri:B'), 'cancelled');
  assert.equal(isCancelledTodoLine('Draft task status:wontdo'), true);
  assert.equal(isClosedTodoLine('Draft task status:canceled'), true);

  const cancelled = buildCancelledTodoLine('(A) Review contract +work', '2026-12-02');
  assert.equal(cancelled, 'x 2026-12-02 Review contract +work status:cancelled pri:A');

  const restored = restoreTodoLineToActive(cancelled);
  assert.equal(restored, '(A) Review contract +work');
});

test('todoHidden detects, toggles, and counts h:1 lines', () => {
  assert.equal(isHiddenTodoLine('Secret task +proj h:1 @desk'), true);
  assert.equal(isHiddenTodoLine('Normal task +proj'), false);
  assert.equal(toggleHiddenTagOnLine('Normal task +proj'), 'Normal task +proj h:1');
  assert.equal(toggleHiddenTagOnLine('Normal task h:1 +proj'), 'Normal task +proj');

  const counts = countHiddenTodoLines('Task 1\nTask 2 h:1\n\nTask 3 h:1');
  assert.deepEqual(counts, { hiddenCount: 2, visibleCount: 1 });
});

test('todoFilter parses metadata, extracts facets, and filters queries accurately', () => {
  const parsed = parseTodoLineMetadata(
    '(B) 2026-11-28 Prepare notes +writing +yapto @home due:2026-12-02 t:2026-12-01 rec:+1w h:1'
  );
  assert.equal(parsed.priority, 'B');
  assert.equal(parsed.creationDate, '2026-11-28');
  assert.equal(parsed.dueDate, '2026-12-02');
  assert.equal(parsed.thresholdDate, '2026-12-01');
  assert.deepEqual(parsed.projects, ['writing', 'yapto']);
  assert.deepEqual(parsed.contexts, ['home']);
  assert.equal(parsed.hasRecurrence, true);
  assert.equal(parsed.isHidden, true);

  const filter = createDefaultTodoFilter(false);
  filter.projects = ['yapto'];
  filter.query = 'prepare -skip';

  assert.equal(
    doesTodoLineMatchFilter('(A) Prepare outline +yapto', filter, { todayStr: '2026-12-02' }),
    true
  );
  assert.equal(
    doesTodoLineMatchFilter('(A) Prepare outline +yapto h:1', filter, { todayStr: '2026-12-02' }),
    false
  );
  assert.equal(
    doesTodoLineMatchFilter('(A) Prepare skip +yapto', filter, { todayStr: '2026-12-02' }),
    false
  );

  const sample = [
    '(A) Active task +work @desk due:2026-12-02',
    'x 2026-12-01 Done task +work',
    'x 2026-12-01 Dropped +personal status:cancelled',
    'Hidden +work h:1',
  ].join('\n');

  const facets = extractTodoFacets(sample, ['customEmpty'], []);
  assert.equal(facets.totalTasks, 4);
  assert.equal(facets.activeCount, 2);
  assert.equal(facets.completedCount, 1);
  assert.equal(facets.cancelledCount, 1);
  assert.equal(facets.hiddenCount, 1);

  const matchStats = countMatchingTodoLines(sample, filter);
  assert.deepEqual(matchStats, { matchedCount: 0, totalCount: 4 });
});

test('recurrence parses tokens, clamps month-end dates, and spawns next instance', () => {
  const parsed = parseRecurrenceFromLine('Pay rent rec:+1m due:2026-01-31');
  assert.deepEqual(parsed, {
    raw: 'rec:+1m',
    pattern: '+1m',
    strict: true,
    amount: 1,
    unit: 'm',
  });

  // Clamps Jan 31 + 1m -> Feb 28 (non-leap year)
  assert.equal(addRecurrenceInterval('2026-01-31', 1, 'm'), '2026-02-28');
  // Business days skip Sat/Sun: Fri 2026-12-04 + 1b -> Mon 2026-12-07
  assert.equal(addRecurrenceInterval('2026-12-04', 1, 'b'), '2026-12-07');

  // Relative recurrence preserves lead time between t: and due:
  const nextRelative = buildNextRecurringTaskLine(
    '(A) 2026-11-01 Weekly review +ops t:2026-11-28 due:2026-11-30 rec:1w',
    '2026-12-02'
  );
  assert.equal(
    nextRelative,
    '(A) 2026-12-02 Weekly review +ops t:2026-12-07 due:2026-12-09 rec:1w'
  );
});

test('getTodoPriorityColor gives L, W, and Z distinct theme-aware colors', () => {
  const darkL = getTodoPriorityColor('L', false);
  const darkW = getTodoPriorityColor('W', false);
  const darkZ = getTodoPriorityColor('Z', false);
  const darkOther = getTodoPriorityColor('M', false);

  assert.equal(darkL.color, '#818cf8');
  assert.equal(darkW.color, '#fb923c');
  assert.equal(darkZ.color, '#94a3b8');
  assert.equal(darkOther.color, '#c084fc');

  const lightL = getTodoPriorityColor('l', true);
  const lightW = getTodoPriorityColor('w', true);
  const lightZ = getTodoPriorityColor('z', true);

  assert.equal(lightL.color, '#4f46e5');
  assert.equal(lightW.color, '#ea580c');
  assert.equal(lightZ.color, '#64748b');
});

test('hideSomedayZTasks conceals (Z) by default but reveals when explicitly filtered or closed', () => {
  const baseFilter = createDefaultTodoFilter(false);
  const sample = [
    '(A) Ship feature +grantA',
    '(Z) Explore long-term idea +grantA',
    'x 2026-12-01 Archive idea pri:Z',
    'x 2026-12-01 Drop idea status:cancelled pri:Z',
  ].join('\n');

  assert.equal(
    doesTodoLineMatchFilter('(Z) Explore long-term idea +grantA', baseFilter, {
      todayStr: '2026-12-02',
      hideSomedayZTasks: true,
    }),
    false
  );

  assert.deepEqual(countMatchingTodoLines(sample, baseFilter, false, true), {
    matchedCount: 1,
    totalCount: 4,
  });

  const zFilter = {
    ...baseFilter,
    priorityMode: 'specific' as const,
    priorities: ['Z'],
  };
  assert.deepEqual(countMatchingTodoLines(sample, zFilter, false, true), {
    matchedCount: 3,
    totalCount: 4,
  });

  const completedFilter = { ...baseFilter, status: 'completed' as const };
  assert.deepEqual(countMatchingTodoLines(sample, completedFilter, false, true), {
    matchedCount: 1,
    totalCount: 4,
  });

  const cancelledFilter = { ...baseFilter, status: 'cancelled' as const };
  assert.deepEqual(countMatchingTodoLines(sample, cancelledFilter, false, true), {
    matchedCount: 1,
    totalCount: 4,
  });
});
