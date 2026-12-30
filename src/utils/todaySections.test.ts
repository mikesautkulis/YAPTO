import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_TODAY_SECTION_ORDER,
  helperItemsToTodaySectionOrder,
  normalizeTodaySectionOrder,
  todaySectionOrderToHelperItems,
} from './todaySections';

test('normalizeTodaySectionOrder handles invalid inputs, duplicates, and partial orders', () => {
  assert.deepEqual(normalizeTodaySectionOrder(undefined), DEFAULT_TODAY_SECTION_ORDER);
  assert.deepEqual(normalizeTodaySectionOrder('calendar' as unknown), DEFAULT_TODAY_SECTION_ORDER);

  assert.deepEqual(normalizeTodaySectionOrder(['due', 42, 'unknown', 'due', 'reminders']), [
    'due',
    'reminders',
    'calendar',
    'checklist',
    'overdue',
    'inbox',
    'previousDays',
  ]);
});

test('todaySectionOrderToHelperItems and helperItemsToTodaySectionOrder round-trip cleanly', () => {
  const customOrder = ['inbox', 'calendar', 'due'];
  const helperItems = todaySectionOrderToHelperItems(customOrder);

  assert.equal(helperItems.length, DEFAULT_TODAY_SECTION_ORDER.length);
  assert.deepEqual(helperItems.slice(0, 3), [
    { id: 'inbox', visible: true },
    { id: 'calendar', visible: true },
    { id: 'due', visible: true },
  ]);

  assert.deepEqual(helperItemsToTodaySectionOrder(helperItems), [
    'inbox',
    'calendar',
    'due',
    'reminders',
    'checklist',
    'overdue',
    'previousDays',
  ]);
});
