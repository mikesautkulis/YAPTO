import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatHelperActionTitle,
  getMarkdownHelperActionScope,
  getTodoHelperActionScope,
  isMarkdownHelperActionEnabled,
  isTodoHelperActionEnabled,
} from './helperBarState';
import {
  DEFAULT_BOTTOM_NAV_BAR,
  DEFAULT_MARKDOWN_HELPER_BAR,
  DEFAULT_TODO_HELPER_BAR,
} from '../services/storageService';

test('todo helper bar stays inactive before manual cursor placement except file-wide actions', () => {
  const unfocusedCtx = { isEditorFocused: false, isQuickAddActive: false };

  assert.equal(isTodoHelperActionEnabled('sort', unfocusedCtx), true);
  assert.equal(isTodoHelperActionEnabled('archive', unfocusedCtx), true);

  for (const item of DEFAULT_TODO_HELPER_BAR) {
    if (getTodoHelperActionScope(item.id) === 'file') {
      assert.equal(
        isTodoHelperActionEnabled(item.id, unfocusedCtx),
        true,
        `${item.id} should stay enabled without cursor focus`
      );
    } else {
      assert.equal(
        isTodoHelperActionEnabled(item.id, unfocusedCtx),
        false,
        `${item.id} should be inactive without cursor focus or Quick Add`
      );
    }
  }
});

test('todo helper bar enables Quick Add compatible actions without mutating editor-only line actions', () => {
  const quickAddCtx = { isEditorFocused: false, isQuickAddActive: true };

  assert.equal(isTodoHelperActionEnabled('sort', quickAddCtx), true);
  assert.equal(isTodoHelperActionEnabled('archive', quickAddCtx), true);
  assert.equal(isTodoHelperActionEnabled('priority', quickAddCtx), true);
  assert.equal(isTodoHelperActionEnabled('dueDate', quickAddCtx), true);
  assert.equal(isTodoHelperActionEnabled('thresholdDate', quickAddCtx), true);
  assert.equal(isTodoHelperActionEnabled('project', quickAddCtx), true);
  assert.equal(isTodoHelperActionEnabled('context', quickAddCtx), true);
  assert.equal(isTodoHelperActionEnabled('delete', quickAddCtx), true);

  assert.equal(isTodoHelperActionEnabled('toggleDone', quickAddCtx), false);
  assert.equal(isTodoHelperActionEnabled('cancel', quickAddCtx), false);
  assert.equal(isTodoHelperActionEnabled('moveUp', quickAddCtx), false);
  assert.equal(isTodoHelperActionEnabled('moveDown', quickAddCtx), false);
  assert.equal(isTodoHelperActionEnabled('sendToCalendar', quickAddCtx), false);
  assert.equal(isTodoHelperActionEnabled('sendToDaily', quickAddCtx), false);
});

test('todo helper bar activates all actions once cursor is manually placed', () => {
  const focusedCtx = { isEditorFocused: true, isQuickAddActive: false };
  for (const item of DEFAULT_TODO_HELPER_BAR) {
    assert.equal(isTodoHelperActionEnabled(item.id, focusedCtx), true);
  }
});

test('markdown helper bar disables cursor actions when unfocused while keeping Format active', () => {
  const unfocusedCtx = { isEditorFocused: false, isQuickAddActive: false };

  assert.equal(isMarkdownHelperActionEnabled('format', unfocusedCtx), true);

  for (const item of DEFAULT_MARKDOWN_HELPER_BAR) {
    if (getMarkdownHelperActionScope(item.id) === 'file') {
      assert.equal(isMarkdownHelperActionEnabled(item.id, unfocusedCtx), true);
    } else {
      assert.equal(
        isMarkdownHelperActionEnabled(item.id, unfocusedCtx),
        false,
        `${item.id} should be inactive before manual cursor placement`
      );
    }
  }
});

test('markdown helper bar allows Quick Add actions while keeping editor-only actions gated on focus', () => {
  const quickAddCtx = { isEditorFocused: false, isQuickAddActive: true };

  assert.equal(isMarkdownHelperActionEnabled('bold', quickAddCtx), true);
  assert.equal(isMarkdownHelperActionEnabled('heading', quickAddCtx), true);
  assert.equal(isMarkdownHelperActionEnabled('checklist', quickAddCtx), true);
  assert.equal(isMarkdownHelperActionEnabled('wikiLink', quickAddCtx), true);
  assert.equal(isMarkdownHelperActionEnabled('dailyHeader', quickAddCtx), true);
  assert.equal(isMarkdownHelperActionEnabled('template', quickAddCtx), true);
  assert.equal(isMarkdownHelperActionEnabled('asset', quickAddCtx), true);

  assert.equal(isMarkdownHelperActionEnabled('table', quickAddCtx), false);
  assert.equal(isMarkdownHelperActionEnabled('horizontalRule', quickAddCtx), false);
  assert.equal(isMarkdownHelperActionEnabled('indent', quickAddCtx), false);
  assert.equal(isMarkdownHelperActionEnabled('outdent', quickAddCtx), false);
  assert.equal(isMarkdownHelperActionEnabled('moveUp', quickAddCtx), false);
  assert.equal(isMarkdownHelperActionEnabled('moveDown', quickAddCtx), false);
  assert.equal(isMarkdownHelperActionEnabled('sendToCalendar', quickAddCtx), false);
  assert.equal(isMarkdownHelperActionEnabled('sendToTodo', quickAddCtx), false);
});

test('markdown helper bar enables all actions when cursor is manually placed', () => {
  const focusedCtx = { isEditorFocused: true, isQuickAddActive: false };
  for (const item of DEFAULT_MARKDOWN_HELPER_BAR) {
    assert.equal(isMarkdownHelperActionEnabled(item.id, focusedCtx), true);
  }
});

test('formatHelperActionTitle appends cursor guidance only when disabled', () => {
  assert.equal(formatHelperActionTitle('Bold (**text**)', true), 'Bold (**text**)');
  assert.equal(
    formatHelperActionTitle('Bold (**text**)', false),
    'Bold (**text**) — Place cursor in editor to use'
  );
});

test('default markdown helper bar orders moveUp and moveDown after outdent as optional actions', () => {
  const outdentIdx = DEFAULT_MARKDOWN_HELPER_BAR.findIndex((item) => item.id === 'outdent');
  assert.ok(outdentIdx !== -1);
  assert.deepEqual(DEFAULT_MARKDOWN_HELPER_BAR[outdentIdx + 1], { id: 'moveUp', visible: false });
  assert.deepEqual(DEFAULT_MARKDOWN_HELPER_BAR[outdentIdx + 2], { id: 'moveDown', visible: false });
});

test('default todo helper bar keeps sendToDaily visible while hiding optional sendToCalendar', () => {
  const moveDownIdx = DEFAULT_TODO_HELPER_BAR.findIndex((item) => item.id === 'moveDown');
  assert.ok(moveDownIdx !== -1);
  assert.deepEqual(DEFAULT_TODO_HELPER_BAR[moveDownIdx + 1], {
    id: 'sendToCalendar',
    visible: false,
  });
  assert.deepEqual(DEFAULT_TODO_HELPER_BAR[moveDownIdx + 2], {
    id: 'sendToDaily',
    visible: true,
  });
});

test('default bottom nav bar places today visible first in a 5-tab layout', () => {
  assert.deepEqual(DEFAULT_BOTTOM_NAV_BAR, [
    { id: 'today', visible: true },
    { id: 'todo', visible: true },
    { id: 'done', visible: false },
    { id: 'daily-notes', visible: true },
    { id: 'files', visible: true },
    { id: 'quickAdd', visible: true },
  ]);
});
