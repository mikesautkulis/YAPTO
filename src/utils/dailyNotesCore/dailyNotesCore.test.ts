import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearDailyNotesCaches,
  formatRolloverOutcomeMessage,
  isIsoDateWithinRolloverLookback,
  normalizeRolloverLookbackDays,
  purgeEmptyDailySections,
  resolveRolloverCutoffIsoDate,
  selectDailySectionsToFold,
} from '../dailyNotes';
import { DEFAULT_SETTINGS } from '../../services/storageService';

test('rollover lookback helpers normalize bounds and check cutoff dates', () => {
  assert.equal(normalizeRolloverLookbackDays(0), null);
  assert.equal(normalizeRolloverLookbackDays(-3), null);
  assert.equal(normalizeRolloverLookbackDays(7.4), 7);
  assert.equal(normalizeRolloverLookbackDays('7'), null);

  const ref = new Date(2026, 11, 29, 12, 0, 0);
  const cutoff = resolveRolloverCutoffIsoDate({ rolloverLookbackDays: 5 }, ref);
  assert.equal(cutoff, '2026-12-24');
  assert.equal(isIsoDateWithinRolloverLookback('2026-12-24', cutoff), true);
  assert.equal(isIsoDateWithinRolloverLookback('2026-12-23', cutoff), false);
  assert.equal(isIsoDateWithinRolloverLookback(null, cutoff), false);
  assert.equal(isIsoDateWithinRolloverLookback(null, null), true);
});

test('formatRolloverOutcomeMessage summarizes moved, deferred, kept, and mixed outcomes', () => {
  assert.equal(
    formatRolloverOutcomeMessage('Today', { movedCount: 0 }),
    'No matching tasks could be rolled over to Today'
  );
  assert.equal(
    formatRolloverOutcomeMessage('Today', { movedCount: 1, removedCount: 1 }, 'Yesterday'),
    'Moved 1 task from Yesterday to Today'
  );
  assert.equal(
    formatRolloverOutcomeMessage('Today', { movedCount: 2, deferredCount: 2 }),
    'Copied 2 tasks to Today (marked [>] on past day)'
  );
  assert.equal(
    formatRolloverOutcomeMessage('Today', { movedCount: 3, removedCount: 1, keptCount: 2 }),
    'Rolled 3 tasks to Today (1 removed, 2 kept)'
  );
});

test('purgeEmptyDailySections drops unused past template sections and normalizes blank lines', () => {
  clearDailyNotesCaches();
  const settings = {
    ...DEFAULT_SETTINGS,
    dailyNotesDateFormat: 'YYYY-MM-DD ddd',
    dailyNotesTemplate: '### Custom Header\n\n- [ ]',
  };
  const doc = [
    '## 2026-12-28 Mon',
    '',
    '### Custom Header',
    '',
    '- [ ]',
    '',
    '## 2026-12-27 Sun',
    '',
    '- Keep this note',
    '',
  ].join('\n');

  const purged = purgeEmptyDailySections(doc, settings);
  assert.equal(purged.purgedCount, 1);
  assert.deepEqual(purged.purgedTitles, ['2026-12-28 Mon']);
  assert.equal(purged.updatedContent, '## 2026-12-27 Sun\n\n- Keep this note\n');
});

test('selectDailySectionsToFold leaves today expanded and folds empty past entries', () => {
  clearDailyNotesCaches();
  const ref = new Date(2026, 11, 29, 12, 0, 0);
  const doc = [
    '## 2026-12-29 Tue',
    '',
    '- [ ]',
    '',
    '## 2026-12-28 Mon',
    '',
    '- [ ]',
    '',
    '## 2026-12-27 Sun',
    '',
    '- Real entry',
  ].join('\n');

  const targets = selectDailySectionsToFold(
    doc,
    { dailyNotesDateFormat: 'YYYY-MM-DD ddd', dailyNotesTemplate: '' },
    { collapseEmpty: true, referenceDate: ref }
  );
  assert.deepEqual(targets, [{ startLineIndex: 4, endLineIndex: 6, reason: 'empty' }]);
});
