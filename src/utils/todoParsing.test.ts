import test from 'node:test';
import assert from 'node:assert/strict';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import {
  applyTodoCheckboxToggleToDocument,
  buildCancelledTodoLine,
  buildInPlaceTodoToggleInsert,
  getTodoLineStatus,
  isCancelledTodoLine,
  isClosedTodoLine,
  restoreTodoLineToActive,
} from './todoStatus';
import { countHiddenTodoLines, isHiddenTodoLine, toggleHiddenTagOnLine } from './todoHidden';
import {
  QUICK_VIEW_PRESETS,
  computeQuickViewCounts,
  computeTodoViewSummary,
  countMatchingTodoLines,
  createDefaultTodoFilter,
  doesSavedFilterMatch,
  doesTodoLineMatchFilter,
  extractTodoFacets,
  getTodoPriorityColor,
  parseTodoLineMetadata,
  toggleTagInTodoFilter,
} from './todoFilter';
import {
  addRecurrenceInterval,
  buildNextRecurringTaskLine,
  parseRecurrenceFromLine,
} from './recurrence';
import { extractTodoLineDates } from './todoDates';
import {
  addTodoTagToLine,
  insertRawTodoTagPrefix,
  normalizeTodoTagName,
  setTodoDateTagOnLine,
} from './todoTags';
import {
  createTodoArchiveModeExtension,
  createTodoLineFilterExtension,
  createTodoSelectModeExtension,
  createTodoTaskCheckboxExtension,
  setTodoEditorFocusEffect,
  todoTxtHighlighter,
} from '../components/editor/todoPlugin';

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

function applyConcealRanges(text: string, ranges: Array<{ from: number; to: number }>): string {
  let out = '';
  let cursor = 0;
  for (const r of ranges) {
    out += text.slice(cursor, r.from);
    cursor = r.to;
  }
  out += text.slice(cursor);
  return out;
}

test('todoDates extracts creation, due, and threshold dates for second-line display while preserving rec:', () => {
  const refToday = new Date(2026, 11, 4); // 2026-12-04

  const line = '(A) 2026-12-01 Buy winter groceries +errands rec:1w due:2026-12-06 t:2026-12-10';
  const res = extractTodoLineDates(line, refToday);

  assert.equal(
    applyConcealRanges(line, res.concealRanges),
    '(A) Buy winter groceries +errands rec:1w'
  );
  assert.deepEqual(
    res.entries.map((e) => ({
      kind: e.kind,
      tokenText: e.tokenText,
      combinedText: e.combinedText,
      tier: e.tier,
      isOverdue: e.isOverdue,
    })),
    [
      {
        kind: 'created',
        tokenText: '2026-12-01',
        combinedText: 'Created 2026-12-01 (3d ago)',
        tier: null,
        isOverdue: false,
      },
      {
        kind: 'due',
        tokenText: 'due:2026-12-06',
        combinedText: 'due:2026-12-06 (in 2d)',
        tier: 'b',
        isOverdue: false,
      },
      {
        kind: 'threshold',
        tokenText: 't:2026-12-10',
        combinedText: 't:2026-12-10 (in 6d)',
        tier: 'c',
        isOverdue: false,
      },
    ]
  );

  // Leading creation date without priority
  const noPriLine = '2026-12-04 Call bank +admin due:2026-12-02 t:2026-12-01';
  const noPriRes = extractTodoLineDates(noPriLine, refToday);
  assert.equal(applyConcealRanges(noPriLine, noPriRes.concealRanges), 'Call bank +admin');
  assert.deepEqual(
    noPriRes.entries.map((e) => ({
      kind: e.kind,
      tokenText: e.tokenText,
      combinedText: e.combinedText,
      tier: e.tier,
      isOverdue: e.isOverdue,
    })),
    [
      {
        kind: 'created',
        tokenText: '2026-12-04',
        combinedText: 'Created 2026-12-04 (today)',
        tier: null,
        isOverdue: false,
      },
      {
        kind: 'due',
        tokenText: 'due:2026-12-02',
        combinedText: 'due:2026-12-02 (overdue 2d)',
        tier: 'a',
        isOverdue: true,
      },
      {
        kind: 'threshold',
        tokenText: 't:2026-12-01',
        combinedText: 't:2026-12-01 (3d ago)',
        tier: null,
        isOverdue: false,
      },
    ]
  );

  // Completed line shows both Completed and Created neutrally and preserves 'x ' prefix
  const doneLine = 'x 2026-12-03 2026-12-01 File taxes +finance due:2026-12-01';
  const doneRes = extractTodoLineDates(doneLine, refToday);
  assert.equal(applyConcealRanges(doneLine, doneRes.concealRanges), 'x File taxes +finance');
  assert.deepEqual(
    doneRes.entries.map((e) => ({
      kind: e.kind,
      tokenText: e.tokenText,
      combinedText: e.combinedText,
      tier: e.tier,
      isOverdue: e.isOverdue,
    })),
    [
      {
        kind: 'completed',
        tokenText: '2026-12-03',
        combinedText: 'Completed 2026-12-03 (yesterday)',
        tier: null,
        isOverdue: false,
      },
      {
        kind: 'created',
        tokenText: '2026-12-01',
        combinedText: 'Created 2026-12-01 (3d ago)',
        tier: null,
        isOverdue: false,
      },
      {
        kind: 'due',
        tokenText: 'due:2026-12-01',
        combinedText: 'due:2026-12-01 (3d ago)',
        tier: null,
        isOverdue: false,
      },
    ]
  );

  // Body prose date is NOT concealed as a creation header date
  const proseLine = 'Pay 2026-12-10 invoice @home due:2026-12-05';
  const proseRes = extractTodoLineDates(proseLine, refToday);
  assert.equal(
    applyConcealRanges(proseLine, proseRes.concealRanges),
    'Pay 2026-12-10 invoice @home'
  );
  assert.deepEqual(
    proseRes.entries.map((e) => e.combinedText),
    ['due:2026-12-05 (tomorrow)']
  );
});

test('todoSecondLineDatesField conceals dates and renders subline widgets only on non-active lines', () => {
  const doc = [
    '(A) 2026-12-01 Task one +proj due:2026-12-06',
    '2026-12-02 Task two due:2026-12-08',
    'Hidden task 2026-12-01 h:1',
  ].join('\n');

  const countWidgetsAndReplaced = (state: EditorState) => {
    const decSets = state.facet(EditorView.decorations);
    let widgetCount = 0;
    let replacedTexts: string[] = [];
    for (const src of decSets) {
      if (typeof src === 'function') continue;
      const iter = src.iter();
      while (iter.value) {
        if (iter.value.spec?.widget && iter.from === iter.to && iter.value.startSide > 0) {
          widgetCount++;
        } else if (iter.from < iter.to && !iter.value.spec?.block) {
          replacedTexts.push(state.doc.sliceString(iter.from, iter.to));
        }
        iter.next();
      }
    }
    return { widgetCount, replacedTexts };
  };

  // Initially unfocused with cursor at line 1 (pos 0): ALL visible lines render collapsed with second-line dates
  const stateUnfocused = EditorState.create({
    doc,
    selection: { anchor: 0 },
    extensions: [todoTxtHighlighter, createTodoLineFilterExtension(isHiddenTodoLine)],
  });
  const resUnfocused = countWidgetsAndReplaced(stateUnfocused);
  assert.equal(resUnfocused.widgetCount, 2);
  assert.ok(resUnfocused.replacedTexts.includes('2026-12-01 '));
  assert.ok(resUnfocused.replacedTexts.includes(' due:2026-12-06'));
  assert.ok(resUnfocused.replacedTexts.includes('2026-12-02 '));
  assert.ok(resUnfocused.replacedTexts.includes(' due:2026-12-08'));

  // Focused on line 1: line 1 expands raw, line 2 stays collapsed, line 3 concealed
  const stateLine1 = stateUnfocused.update({ effects: setTodoEditorFocusEffect.of(true) }).state;
  const res1 = countWidgetsAndReplaced(stateLine1);
  assert.equal(res1.widgetCount, 1);
  assert.ok(res1.replacedTexts.includes('2026-12-02 '));
  assert.ok(res1.replacedTexts.includes(' due:2026-12-08'));
  assert.ok(!res1.replacedTexts.includes('2026-12-01 '));
  assert.ok(!res1.replacedTexts.includes(' due:2026-12-06'));

  // Move cursor onto line 2 while focused: line 1 collapses to subline, line 2 expands raw
  const line2Start = stateLine1.doc.line(2).from;
  const stateLine2 = stateLine1.update({ selection: { anchor: line2Start + 5 } }).state;
  const res2 = countWidgetsAndReplaced(stateLine2);
  assert.equal(res2.widgetCount, 1);
  assert.ok(res2.replacedTexts.includes('2026-12-01 '));
  assert.ok(res2.replacedTexts.includes(' due:2026-12-06'));
  assert.ok(!res2.replacedTexts.includes('2026-12-02 '));
  assert.ok(!res2.replacedTexts.includes(' due:2026-12-08'));

  // Blur editor: line 2 collapses back cleanly
  const stateBlurred = stateLine2.update({ effects: setTodoEditorFocusEffect.of(false) }).state;
  const resBlurred = countWidgetsAndReplaced(stateBlurred);
  assert.equal(resBlurred.widgetCount, 2);
});

test('todoTags places @context, +project, due:, and t: at end in canonical order while preserving cursor in task text', () => {
  assert.equal(normalizeTodoTagName(' +Launch Plan '), 'Launch-Plan');

  // Cursor in mid-sentence stays put while tags append in canonical @context -> +project -> due: -> t: order
  let res = setTodoDateTagOnLine(
    '(A) 2026-12-08 Draft quarterly report',
    't',
    '2026-12-10',
    19,
    19
  );
  assert.equal(res.line, '(A) 2026-12-08 Draft quarterly report t:2026-12-10');
  assert.equal(res.cursorFrom, 19);

  res = setTodoDateTagOnLine(res.line, 'due', '2026-12-15', res.cursorFrom, res.cursorTo);
  assert.equal(res.line, '(A) 2026-12-08 Draft quarterly report due:2026-12-15 t:2026-12-10');
  assert.equal(res.cursorFrom, 19);

  res = addTodoTagToLine(res.line, '+', 'Q4-Goals', res.cursorFrom, res.cursorTo);
  assert.equal(
    res.line,
    '(A) 2026-12-08 Draft quarterly report +Q4-Goals due:2026-12-15 t:2026-12-10'
  );
  assert.equal(res.cursorFrom, 19);

  res = addTodoTagToLine(res.line, '@', 'office', res.cursorFrom, res.cursorTo);
  assert.equal(
    res.line,
    '(A) 2026-12-08 Draft quarterly report @office +Q4-Goals due:2026-12-15 t:2026-12-10'
  );
  assert.equal(res.cursorFrom, 19);

  // Adding a second context/project appends within its group and keeps cursor at end of task prose if originally past prose
  const clamped = addTodoTagToLine(res.line, '@', 'laptop', res.line.length);
  assert.equal(
    clamped.line,
    '(A) 2026-12-08 Draft quarterly report @office @laptop +Q4-Goals due:2026-12-15 t:2026-12-10'
  );
  assert.equal(clamped.cursorFrom, '(A) 2026-12-08 Draft quarterly report'.length);

  // Preserves trailing rec:, h:1, status:cancelled, and pri: after t:
  const withSystemTrailing = setTodoDateTagOnLine(
    '(B) Weekly review +Ops rec:+1w h:1',
    'due',
    '2026-12-12',
    10
  );
  assert.equal(withSystemTrailing.line, '(B) Weekly review +Ops due:2026-12-12 rec:+1w h:1');
  assert.equal(withSystemTrailing.cursorFrom, 10);

  // Duplicate tag check is case-insensitive across whole line (including prose)
  const dupTrailing = addTodoTagToLine(clamped.line, '@', 'OFFICE', 20);
  assert.equal(dupTrailing.duplicateSkipped, true);
  assert.equal(dupTrailing.changed, false);
  assert.equal(dupTrailing.line, clamped.line);

  const dupInProse = addTodoTagToLine('Meet @Sarah about slides +Deck', '@', 'sarah', 10);
  assert.equal(dupInProse.duplicateSkipped, true);
  assert.equal(dupInProse.line, 'Meet @Sarah about slides +Deck');
  assert.equal(dupInProse.cursorFrom, 10);

  // Moving mid-line due: to end shifts subsequent cursor offset accurately
  const inlineDueLine = 'Call due:2026-12-01 vendor tomorrow';
  const movedDue = setTodoDateTagOnLine(inlineDueLine, 'due', '2026-12-20', 27);
  assert.equal(movedDue.line, 'Call vendor tomorrow due:2026-12-20');
  assert.equal(movedDue.cursorFrom, 'Call vendor '.length);

  const movedDueFromEnd = setTodoDateTagOnLine(
    inlineDueLine,
    'due',
    '2026-12-20',
    inlineDueLine.length
  );
  assert.equal(movedDueFromEnd.cursorFrom, 'Call vendor tomorrow'.length);

  // Clearing due: leaves clean spacing
  const clearedDue = setTodoDateTagOnLine(movedDue.line, 'due', '', 4);
  assert.equal(clearedDue.line, 'Call vendor tomorrow');
  assert.equal(clearedDue.cursorFrom, 4);

  // Raw prefix insertion puts @ / + in its canonical trailing slot with cursor directly after symbol
  const rawCtx = insertRawTodoTagPrefix('Call vendor +Ops due:2026-12-20', '@');
  assert.equal(rawCtx.line, 'Call vendor @ +Ops due:2026-12-20');
  assert.equal(rawCtx.cursorFrom, 'Call vendor @'.length);

  const rawProj = insertRawTodoTagPrefix('Call vendor @phone due:2026-12-20', '+');
  assert.equal(rawProj.line, 'Call vendor @phone + due:2026-12-20');
  assert.equal(rawProj.cursorFrom, 'Call vendor @phone +'.length);
});

test('computeTodoViewSummary matches legacy counts and tracks visible line numbers across filters', () => {
  assert.deepEqual(computeTodoViewSummary('', createDefaultTodoFilter(false)), {
    hiddenCount: 0,
    visibleCount: 0,
    matchedCount: 0,
    totalCount: 0,
    visibleLineNumbers: [],
  });

  const sample = [
    '(A) Ship optimization +perf @code',
    '',
    'Hidden routine +ops h:1',
    '(Z) Someday brainstorm +ideas',
    'x 2026-12-01 Completed task +perf',
  ].join('\n');

  const unfiltered = computeTodoViewSummary(sample, createDefaultTodoFilter(false), {
    hasActiveFiltering: false,
  });
  const hiddenStats = countHiddenTodoLines(sample);
  assert.equal(unfiltered.hiddenCount, hiddenStats.hiddenCount);
  assert.equal(unfiltered.visibleCount, hiddenStats.visibleCount);
  assert.equal(unfiltered.totalCount, 4);
  assert.equal(unfiltered.matchedCount, 4);
  assert.deepEqual(unfiltered.visibleLineNumbers, [1, 3, 4, 5]);

  const activeFilter = {
    ...createDefaultTodoFilter(false),
    projects: ['perf'],
  };
  const filtered = computeTodoViewSummary(sample, activeFilter, {
    hasActiveFiltering: true,
    hideFutureThresholdTasks: false,
    hideSomedayZTasks: true,
  });
  const matchedStats = countMatchingTodoLines(sample, activeFilter, false, true);
  assert.equal(filtered.hiddenCount, hiddenStats.hiddenCount);
  assert.equal(filtered.visibleCount, hiddenStats.visibleCount);
  assert.equal(filtered.matchedCount, matchedStats.matchedCount);
  assert.equal(filtered.totalCount, matchedStats.totalCount);
  assert.deepEqual(filtered.visibleLineNumbers, [1, 5]);
});

test('extractTodoLineDates returns consistent results across repeated cached calls', () => {
  const refToday = new Date(2026, 11, 4);
  const line = '(A) 2026-12-01 Cached task check +perf due:2026-12-05 t:2026-12-07';

  const first = extractTodoLineDates(line, refToday);
  const second = extractTodoLineDates(line, refToday);
  const nextDay = extractTodoLineDates(line, new Date(2026, 11, 5));

  assert.deepEqual(second, first);
  assert.equal(first.entries[1]?.combinedText, 'due:2026-12-05 (tomorrow)');
  assert.equal(nextDay.entries[1]?.combinedText, 'due:2026-12-05 (today)');
});

test('buildInPlaceTodoToggleInsert toggles tasks in place and spawns recurring items above completed row', () => {
  // Active task without recurrence completes in place with pri:A preserved
  assert.deepEqual(buildInPlaceTodoToggleInsert('(A) Buy coffee beans +home', '2026-12-10'), {
    insertText: 'x 2026-12-10 Buy coffee beans +home pri:A',
    spawnedRecurring: false,
    nextStatus: 'completed',
  });

  // Active recurring task inserts next occurrence directly above completed line
  assert.deepEqual(
    buildInPlaceTodoToggleInsert(
      '(B) 2026-12-01 Water plants +home due:2026-12-10 rec:+1w',
      '2026-12-10'
    ),
    {
      insertText:
        '(B) 2026-12-10 Water plants +home due:2026-12-17 rec:+1w\nx 2026-12-10 2026-12-01 Water plants +home due:2026-12-10 rec:+1w pri:B',
      spawnedRecurring: true,
      nextStatus: 'completed',
    }
  );

  // Completed or cancelled task restores back to active in place
  assert.deepEqual(
    buildInPlaceTodoToggleInsert('x 2026-12-10 Buy coffee beans +home pri:A', '2026-12-10'),
    {
      insertText: '(A) Buy coffee beans +home',
      spawnedRecurring: false,
      nextStatus: 'active',
    }
  );
  assert.deepEqual(
    buildInPlaceTodoToggleInsert('x 2026-12-10 Old task status:cancelled pri:C', '2026-12-10'),
    {
      insertText: '(C) Old task',
      spawnedRecurring: false,
      nextStatus: 'active',
    }
  );
});

test('todoTaskCheckboxField renders checkboxes for visible tasks, suppresses them in Select mode, and marks archive closed', () => {
  const doc = [
    '(A) Active task +work',
    '',
    'x 2026-12-09 Done task',
    'x 2026-12-09 Dropped task status:cancelled',
    'Hidden task h:1',
  ].join('\n');

  const collectTaskCheckboxes = (state: EditorState) => {
    const decSets = state.facet(EditorView.decorations);
    const widgets: Array<{ from: number; widget: unknown }> = [];
    for (const src of decSets) {
      if (typeof src === 'function') continue;
      const iter = src.iter();
      while (iter.value) {
        const w = iter.value.spec?.widget;
        if (w && iter.from === iter.to && iter.value.startSide < 0) {
          widgets.push({ from: iter.from, widget: w });
        }
        iter.next();
      }
    }
    return widgets;
  };

  const normalState = EditorState.create({
    doc,
    extensions: [
      createTodoLineFilterExtension(isHiddenTodoLine),
      createTodoTaskCheckboxExtension({ onToggleTask: () => {} }),
    ],
  });
  const normalWidgets = collectTaskCheckboxes(normalState);
  assert.equal(normalWidgets.length, 3);

  // Select mode suppresses inline task checkboxes cleanly
  const selectModeState = EditorState.create({
    doc,
    extensions: [
      createTodoLineFilterExtension(isHiddenTodoLine),
      createTodoSelectModeExtension({
        enabled: true,
        selectedLines: new Set([1]),
        onToggleLine: () => {},
      }),
      createTodoTaskCheckboxExtension({ onToggleTask: () => {} }),
    ],
  });
  // Only TodoSelectCheckboxWidget (3) should appear, not duplicated with TodoTaskCheckboxWidget (would be 6)
  assert.equal(collectTaskCheckboxes(selectModeState).length, 3);

  // Archive mode marks all non-empty lines closed for restore-on-click
  const archiveState = EditorState.create({
    doc: '2026-12-01 Legacy entry without x prefix\nx 2026-12-09 Done task',
    extensions: [
      createTodoArchiveModeExtension(true),
      createTodoTaskCheckboxExtension({ onToggleTask: () => {} }),
    ],
  });
  const archiveWidgets = collectTaskCheckboxes(archiveState);
  assert.equal(archiveWidgets.length, 2);
  assert.equal((archiveWidgets[0].widget as { isClosed?: boolean }).isClosed, true);
  assert.equal((archiveWidgets[0].widget as { isDoneArchive?: boolean }).isDoneArchive, true);
});

test('applyTodoCheckboxToggleToDocument supports in-place, move-to-bottom, and auto-archive completion behaviors', () => {
  const sampleDoc = [
    '(A) Buy coffee +home rec:+1w due:2026-12-10',
    '(B) Email client +work',
    'x 2026-12-09 Already closed',
  ].join('\n');

  // 1. in-place: spawns next occurrence above completed line without reordering other tasks
  const inPlaceRes = applyTodoCheckboxToggleToDocument(sampleDoc, 1, '2026-12-10', 'in-place');
  assert.ok(inPlaceRes);
  assert.equal(inPlaceRes.spawnedRecurring, true);
  assert.equal(inPlaceRes.archivedLine, null);
  assert.deepEqual(inPlaceRes.updatedDoc.split('\n'), [
    '(A) 2026-12-10 Buy coffee +home rec:+1w due:2026-12-17',
    'x 2026-12-10 Buy coffee +home rec:+1w due:2026-12-10 pri:A',
    '(B) Email client +work',
    'x 2026-12-09 Already closed',
  ]);

  // 2. move-to-bottom: moves completed task to bottom of file while placing recurring instance at active index
  const moveBottomRes = applyTodoCheckboxToggleToDocument(
    sampleDoc,
    1,
    '2026-12-10',
    'move-to-bottom'
  );
  assert.ok(moveBottomRes);
  assert.equal(moveBottomRes.spawnedRecurring, true);
  assert.equal(moveBottomRes.archivedLine, null);
  assert.deepEqual(moveBottomRes.updatedDoc.split('\n'), [
    '(A) 2026-12-10 Buy coffee +home rec:+1w due:2026-12-17',
    '(B) Email client +work',
    'x 2026-12-09 Already closed',
    'x 2026-12-10 Buy coffee +home rec:+1w due:2026-12-10 pri:A',
  ]);

  // Reopening the last closed task in move-to-bottom restores it to the top when no other closed tasks remain
  const reopenMoveBottom = applyTodoCheckboxToggleToDocument(
    sampleDoc,
    3,
    '2026-12-10',
    'move-to-bottom'
  );
  assert.ok(reopenMoveBottom);
  assert.equal(reopenMoveBottom.nextStatus, 'active');
  assert.deepEqual(reopenMoveBottom.updatedDoc.split('\n'), [
    'Already closed',
    '(A) Buy coffee +home rec:+1w due:2026-12-10',
    '(B) Email client +work',
  ]);

  // 3. auto-archive: removes completed line from todo.txt and returns archivedLine for done.txt
  const autoArchiveRes = applyTodoCheckboxToggleToDocument(
    sampleDoc,
    1,
    '2026-12-10',
    'auto-archive'
  );
  assert.ok(autoArchiveRes);
  assert.equal(
    autoArchiveRes.archivedLine,
    'x 2026-12-10 Buy coffee +home rec:+1w due:2026-12-10 pri:A'
  );
  assert.deepEqual(autoArchiveRes.updatedDoc.split('\n'), [
    '(A) 2026-12-10 Buy coffee +home rec:+1w due:2026-12-17',
    '(B) Email client +work',
    'x 2026-12-09 Already closed',
  ]);
});

test('todoFilter saved views and clickable tag toggles update filter state cleanly', () => {
  const defaultFilter = createDefaultTodoFilter(false);
  const engage = QUICK_VIEW_PRESETS.find((p) => p.id === 'engage')!;
  const engageApplied = engage.build(false);
  assert.equal(doesSavedFilterMatch(engageApplied, engageApplied), true);
  assert.equal(doesSavedFilterMatch(defaultFilter, engageApplied), false);

  const toggledProj = toggleTagInTodoFilter(defaultFilter, 'project', 'yapto');
  assert.equal(toggledProj.added, true);
  assert.deepEqual(toggledProj.nextFilter.projects, ['yapto']);
  const untoggledProj = toggleTagInTodoFilter(toggledProj.nextFilter, 'project', 'yapto');
  assert.equal(untoggledProj.added, false);
  assert.deepEqual(untoggledProj.nextFilter.projects, []);

  const toggledCtx = toggleTagInTodoFilter(defaultFilter, 'context', 'desk');
  assert.equal(toggledCtx.added, true);
  assert.deepEqual(toggledCtx.nextFilter.contexts, ['desk']);
});

test('todoSecondLineDatesField and todoTaskCheckboxField stay accurate across single-char edits, Enter split, and Backspace join', () => {
  const initialDoc = [
    '(A) 2026-12-01 First task due:2026-12-06',
    '(B) 2026-12-02 Second task +work',
    '2026-12-03 Third task due:2026-12-10',
  ].join('\n');

  const inspectDecorations = (state: EditorState) => {
    const decSets = state.facet(EditorView.decorations);
    let sublineWidgets = 0;
    let checkboxWidgets = 0;
    const replacedTexts: string[] = [];
    for (const src of decSets) {
      if (typeof src === 'function') continue;
      const iter = src.iter();
      while (iter.value) {
        if (iter.value.spec?.widget && iter.from === iter.to) {
          if (iter.value.startSide < 0) checkboxWidgets++;
          else if (iter.value.startSide > 0) sublineWidgets++;
        } else if (iter.from < iter.to && !iter.value.spec?.block) {
          replacedTexts.push(state.doc.sliceString(iter.from, iter.to));
        }
        iter.next();
      }
    }
    return { sublineWidgets, checkboxWidgets, replacedTexts };
  };

  let state = EditorState.create({
    doc: initialDoc,
    selection: { anchor: 0 },
    extensions: [todoTxtHighlighter, createTodoTaskCheckboxExtension({ onToggleTask: () => {} })],
  });
  state = state.update({ effects: setTodoEditorFocusEffect.of(true) }).state;

  // Focused on line 1: line 1 expanded, lines 2 & 3 collapsed with sublines; all 3 have checkboxes
  let summary = inspectDecorations(state);
  assert.equal(summary.checkboxWidgets, 3);
  assert.equal(summary.sublineWidgets, 2);

  // Single-character insert on line 2 while keeping cursor on line 2: line 2 expands, lines 1 & 3 show sublines
  const line2From = state.doc.line(2).from;
  state = state.update({
    changes: { from: line2From + 15, insert: '!' },
    selection: { anchor: line2From + 16 },
  }).state;
  summary = inspectDecorations(state);
  assert.equal(summary.checkboxWidgets, 3);
  assert.equal(summary.sublineWidgets, 2);
  assert.ok(summary.replacedTexts.includes(' due:2026-12-06'));
  assert.ok(summary.replacedTexts.includes(' due:2026-12-10'));

  // Enter split on line 2 -> document now has 4 non-empty lines, focus on new line 3
  const splitPos = state.doc.line(2).from + 20;
  state = state.update({
    changes: { from: splitPos, insert: '\n(C) ' },
    selection: { anchor: splitPos + 5 },
  }).state;
  assert.equal(state.doc.lines, 4);
  summary = inspectDecorations(state);
  assert.equal(summary.checkboxWidgets, 4);
  // Splitting '(B) 2026-12-02 ...' kept '2026-12-02' on line 2, so lines 1, 2, and 4 render subline widgets while line 3 has focus.
  assert.equal(summary.sublineWidgets, 3);

  // Backspace join line 3 back into line 2 -> back to 3 lines cleanly
  const line3From = state.doc.line(3).from;
  state = state.update({
    changes: { from: line3From - 1, to: line3From + 4, insert: '' },
    selection: { anchor: line3From - 1 },
  }).state;
  assert.equal(state.doc.lines, 3);
  summary = inspectDecorations(state);
  assert.equal(summary.checkboxWidgets, 3);
  assert.equal(summary.sublineWidgets, 2);
});

test('computeQuickViewCounts aggregates GTD presets and honors visibility defaults', () => {
  const sample = [
    '(A) 2026-12-01 Ship release +app',
    '(B) 2026-12-01 Future step +app t:2026-12-20',
    '(C) 2026-12-01 Secret focus +app h:1',
    '(D) 2026-12-01 Delegated item +ops',
    '(W) 2026-12-01 Waiting on reply +ops',
    '2026-12-02 Unprioritized inbox task',
    '2026-12-02 Future inbox item t:2026-12-25',
    '(Z) 2026-12-01 Someday idea +ideas',
    'x 2026-12-02 2026-12-01 Completed task',
    'x 2026-12-02 Dropped task status:cancelled',
    '',
  ].join('\n');

  assert.deepEqual(
    computeQuickViewCounts(sample, {
      todayStr: '2026-12-02',
      showHiddenTasks: false,
      hideFutureThresholdTasks: true,
      hideSomedayZTasks: true,
    }),
    {
      engage: 1,
      followup: 2,
      inbox: 1,
      someday: 1,
      completedInTodo: 2,
    }
  );

  assert.deepEqual(
    computeQuickViewCounts(sample, {
      todayStr: '2026-12-02',
      showHiddenTasks: true,
      hideFutureThresholdTasks: false,
      hideSomedayZTasks: false,
    }),
    {
      engage: 2,
      followup: 2,
      inbox: 2,
      someday: 1,
      completedInTodo: 2,
    }
  );
});
