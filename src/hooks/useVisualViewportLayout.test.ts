import test from 'node:test';
import assert from 'node:assert/strict';
import { computeViewportMetrics } from './useVisualViewportLayout';
import { getQuickAddPlaceholder } from '../utils/quickAddService';

test('computeViewportMetrics prevents double-IME shrink on native Android APK', () => {
  const closed = computeViewportMetrics({
    isNativeAndroid: true,
    layoutHeight: 840,
    layoutWidth: 412,
    vvHeight: 840,
    vvOffsetTop: 0,
    vvScale: 1,
    editableFocused: false,
    baselineHeight: 0,
  });

  assert.equal(closed.nextBaselineHeight, 840);
  assert.equal(closed.keyboardOpen, false);
  assert.equal(closed.viewportHeightCss, '100%');

  // Simulate Chromium WebView reporting vvHeight=90px while MainActivity already padded layoutHeight to 460px
  const quickAddFocused = computeViewportMetrics({
    isNativeAndroid: true,
    layoutHeight: 460,
    layoutWidth: 412,
    vvHeight: 90,
    vvOffsetTop: 0,
    vvScale: 1,
    editableFocused: true,
    baselineHeight: closed.nextBaselineHeight,
  });

  assert.equal(quickAddFocused.nextBaselineHeight, 840);
  assert.equal(quickAddFocused.keyboardOpen, true);
  assert.equal(quickAddFocused.viewportHeightCss, '100%');
  assert.equal(quickAddFocused.viewportOffsetTopCss, '0px');
  assert.equal(quickAddFocused.keyboardOffsetBottomCss, '0px');
});

test('computeViewportMetrics preserves visualViewport tracking in web/PWA browsers and guards sub-110px collapses', () => {
  const browserKeyboard = computeViewportMetrics({
    isNativeAndroid: false,
    layoutHeight: 844,
    layoutWidth: 390,
    vvHeight: 490,
    vvOffsetTop: 0,
    vvScale: 1,
    editableFocused: true,
    baselineHeight: 844,
  });

  assert.equal(browserKeyboard.keyboardOpen, true);
  assert.equal(browserKeyboard.viewportHeightCss, '490px');
  assert.equal(browserKeyboard.keyboardOffsetBottomCss, '354px');

  const anomalousCollapse = computeViewportMetrics({
    isNativeAndroid: false,
    layoutHeight: 460,
    layoutWidth: 412,
    vvHeight: 90,
    vvOffsetTop: 0,
    vvScale: 1,
    editableFocused: true,
    baselineHeight: 840,
  });

  assert.equal(anomalousCollapse.keyboardOpen, true);
  assert.equal(anomalousCollapse.viewportHeightCss, '100dvh');
});

test('getQuickAddPlaceholder drops desktop Esc hint on compact/mobile viewports', () => {
  const mobileTodo = getQuickAddPlaceholder('todo', 'todo.txt', true);
  assert.equal(mobileTodo.includes('Esc'), false);
  assert.equal(mobileTodo, 'Add task (e.g. Call doctor @phone)...');

  const mobileDaily = getQuickAddPlaceholder('daily', 'Daily-Notes.md', true);
  assert.equal(mobileDaily.includes('Esc'), false);

  const mobileNote = getQuickAddPlaceholder('markdown', 'Inbox.md', true);
  assert.equal(mobileNote, 'Add to Inbox.md...');

  const desktopTodo = getQuickAddPlaceholder('todo', 'todo.txt', false);
  assert.equal(desktopTodo, 'Quick add task (e.g. Call doctor @phone)... (Esc to close)');
});
