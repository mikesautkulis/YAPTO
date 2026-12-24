import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createInitialWeeklyReviewState,
  cycleMarkdownViewMode,
  getMarkdownViewMode,
  getMarkdownViewModeLabel,
  getNextMarkdownViewMode,
  reconcileWeeklyAutoChecks,
  resetWeeklyReviewChecks,
  resolveInboxClarifyTarget,
  toggleWeeklyStepCheck,
  truncateTaskSnippet,
} from './flowHelpers';

test('getMarkdownViewMode resolves split ahead of preview and defaults to source', () => {
  assert.equal(getMarkdownViewMode(false, false), 'source');
  assert.equal(getMarkdownViewMode(true, false), 'preview');
  assert.equal(getMarkdownViewMode(false, true), 'split');
  assert.equal(getMarkdownViewMode(true, true), 'split');
});

test('cycleMarkdownViewMode loops deterministically Source -> Preview -> Split -> Source', () => {
  const fromSource = cycleMarkdownViewMode('source');
  assert.deepEqual(fromSource, { mode: 'preview', previewMode: true, splitPreview: false });

  const fromPreview = cycleMarkdownViewMode(fromSource.mode);
  assert.deepEqual(fromPreview, { mode: 'split', previewMode: false, splitPreview: true });

  const fromSplit = cycleMarkdownViewMode(fromPreview.mode);
  assert.deepEqual(fromSplit, { mode: 'source', previewMode: false, splitPreview: false });

  assert.equal(getMarkdownViewModeLabel('source'), 'Source');
  assert.equal(getMarkdownViewModeLabel('preview'), 'Preview');
  assert.equal(getMarkdownViewModeLabel('split'), 'Split');
  assert.equal(getNextMarkdownViewMode('source'), 'preview');
  assert.equal(getNextMarkdownViewMode('preview'), 'split');
  assert.equal(getNextMarkdownViewMode('split'), 'source');
});

test('truncateTaskSnippet normalizes whitespace and appends ellipsis when clipped', () => {
  assert.equal(truncateTaskSnippet('  Buy   milk  '), 'Buy milk');
  assert.equal(
    truncateTaskSnippet('2026-12-24 Review quarterly architecture roadmap items', 24),
    '2026-12-24 Review quart…'
  );
  assert.equal(truncateTaskSnippet('   '), '');
});

test('resolveInboxClarifyTarget prefers Select -> Quick Add -> Focused -> Top Visible Line', () => {
  const content = 'first task +home\nsecond task @work';

  assert.deepEqual(
    resolveInboxClarifyTarget({
      isSelectMode: true,
      selectedCount: 2,
      activeQuickAdd: true,
      isEditorFocused: true,
      content,
      visibleLineNumbers: [1, 2],
    }),
    { mode: 'select', lineNumber: null, label: '2 selected' }
  );

  assert.deepEqual(
    resolveInboxClarifyTarget({
      isSelectMode: true,
      selectedCount: 0,
      activeQuickAdd: false,
      isEditorFocused: false,
      content,
      visibleLineNumbers: [1, 2],
    }),
    { mode: 'none', lineNumber: null, label: '' }
  );

  assert.deepEqual(
    resolveInboxClarifyTarget({
      isSelectMode: false,
      selectedCount: 0,
      activeQuickAdd: true,
      isEditorFocused: false,
      content,
      visibleLineNumbers: [1, 2],
    }),
    { mode: 'quick-add', lineNumber: null, label: 'Quick add' }
  );

  assert.deepEqual(
    resolveInboxClarifyTarget({
      isSelectMode: false,
      selectedCount: 0,
      activeQuickAdd: false,
      isEditorFocused: true,
      content,
      visibleLineNumbers: [1, 2],
    }),
    { mode: 'focused', lineNumber: null, label: 'Active line' }
  );

  assert.deepEqual(
    resolveInboxClarifyTarget({
      isSelectMode: false,
      selectedCount: 0,
      activeQuickAdd: false,
      isEditorFocused: false,
      content,
      visibleLineNumbers: [2],
    }),
    { mode: 'top-item', lineNumber: 2, label: 'second task @work' }
  );
});

test('Weekly review auto-checks empty steps and respects manual unchecks until reset', () => {
  const counts = {
    'past-daily': 0,
    'todo-inbox': 3,
    'todo-followup': 0,
    'todo-someday': 2,
    'archive-done': 1,
  };

  let state = createInitialWeeklyReviewState();
  state = reconcileWeeklyAutoChecks(state, counts);
  assert.deepEqual([...state.checkedIds].sort(), ['past-daily', 'todo-followup']);

  // Second pass is referentially stable when nothing changed
  assert.equal(reconcileWeeklyAutoChecks(state, counts), state);

  // Manual uncheck of an empty step prevents auto-check rubber-banding
  state = toggleWeeklyStepCheck(state, 'past-daily', true);
  assert.equal(state.checkedIds.has('past-daily'), false);
  assert.equal(state.dismissedAutoIds.has('past-daily'), true);
  assert.equal(reconcileWeeklyAutoChecks(state, counts), state);

  // Manually checking a step clears dismissal
  state = toggleWeeklyStepCheck(state, 'past-daily', true);
  assert.equal(state.checkedIds.has('past-daily'), true);
  assert.equal(state.dismissedAutoIds.has('past-daily'), false);

  // Reset clears checkmarks and suppresses immediate re-check of already-empty steps
  state = resetWeeklyReviewChecks(state, counts);
  assert.equal(state.checkedIds.size, 0);
  assert.equal(reconcileWeeklyAutoChecks(state, counts), state);

  // A different step reaching 0 later still auto-checks
  state = reconcileWeeklyAutoChecks(state, { ...counts, 'archive-done': 0 });
  assert.deepEqual([...state.checkedIds], ['archive-done']);
});
