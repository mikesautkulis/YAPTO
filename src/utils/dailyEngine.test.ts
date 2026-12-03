import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SETTINGS } from '../services/storageService';
import {
  extractDailyDateHeadings,
  extractRolloverCandidates,
  purgeEmptyDailySections,
  rolloverSelectedDailyTasks,
  rolloverUnfinishedDailyTasks,
} from './dailyNotes';
import {
  findReminderMatchInLine,
  markDailyReminderLineDoneInContent,
  parseDailyNoteReminders,
  transformDailyReminderHtml,
} from './dailyReminders';
import { applyTemplateVariables, buildDailyRecurringChecklistLines } from './templates';
import { DATE_PRESETS } from './dateFormatter';

const TEST_REF_DATE = new Date(2026, 11, 2, 10, 0, 0); // 2026-12-02 Wed

test('dailyNotes extracts headings, surfaces rollover candidates, and rolls over tasks cleanly', () => {
  const settings = {
    ...DEFAULT_SETTINGS,
    dailyNotesDateFormat: 'YYYY-MM-DD ddd',
    dailyNotesInsertPosition: 'prepend' as const,
    rolloverCheckboxStates: [' ', '>', '/'] as Array<' ' | '>' | '/'>,
    rolloverPreserveStates: ['/'] as Array<'/'>,
  };

  const content = [
    '## 2026-12-02 Wed',
    '',
    '- Existing today note',
    '',
    '## 2026-12-01 Tue',
    '',
    '- [ ] Unfinished from yesterday',
    '- [/] Still working on this',
    '- [x] Completed yesterday',
    '',
    '## 2026-11-30 Mon',
    '',
    '- ',
    '',
  ].join('\n');

  const headings = extractDailyDateHeadings(content, settings, TEST_REF_DATE);
  assert.equal(headings.length, 3);
  assert.equal(headings[0].isToday, true);
  assert.equal(headings[1].isPast, true);
  assert.equal(headings[1].uncheckedCount, 2);

  const candidates = extractRolloverCandidates(content, settings, [], TEST_REF_DATE);
  assert.equal(candidates.length, 2);
  assert.equal(candidates[0].displayText, 'Unfinished from yesterday');
  assert.equal(candidates[0].preservesPastRecord, false);
  assert.equal(candidates[1].isInProgress, true);
  assert.equal(candidates[1].preservesPastRecord, true);

  const rolled = rolloverUnfinishedDailyTasks(content, settings, TEST_REF_DATE);
  assert.equal(rolled.movedCount, 2);
  assert.ok(rolled.updatedContent.includes('- [ ] Unfinished from yesterday'));
  assert.ok(rolled.updatedContent.includes('- [ ] Still working on this'));
  // [/] was preserved in past section, whereas [ ] was removed from yesterday
  assert.ok(rolled.updatedContent.includes('- [/] Still working on this'));

  const selected = rolloverSelectedDailyTasks(
    content,
    settings,
    [candidates[0].lineIndex],
    TEST_REF_DATE
  );
  assert.equal(selected.movedCount, 1);

  const purged = purgeEmptyDailySections(content, settings);
  assert.equal(purged.purgedCount, 1);
  assert.equal(purged.updatedContent.includes('2026-11-30 Mon'), false);
});

test('dailyReminders parses times, ignores code fences, marks done, and formats HTML tokens', () => {
  const settings = { ...DEFAULT_SETTINGS, dailyNotesDateFormat: 'YYYY-MM-DD ddd' };

  const m1 = findReminderMatchInLine('- [ ] @1300 Team sync', '2026-12-02', 'YYYY-MM-DD ddd');
  assert.ok(m1);
  assert.equal(m1.time24, '13:00');
  assert.equal(m1.targetDateIso, '2026-12-02');
  assert.equal(m1.title, 'Team sync');

  const m2 = findReminderMatchInLine(
    '- [ ] ! 2026-12-05 @1:15PM Dentist appointment',
    '2026-12-02',
    'YYYY-MM-DD ddd'
  );
  assert.ok(m2);
  assert.equal(m2.targetDateIso, '2026-12-05');
  assert.equal(m2.time24, '13:15');
  assert.equal(m2.admonitionSymbol, '!');

  const doc = [
    '## 2026-12-02 Wed',
    '',
    '- [ ] @1300 Standup',
    '```md',
    '- [ ] @1500 Should be ignored inside fence',
    '```',
    '- [x] @0900 Already completed',
  ].join('\n');

  const reminders = parseDailyNoteReminders(doc, settings, TEST_REF_DATE);
  assert.equal(reminders.length, 1);
  assert.equal(reminders[0].title, 'Standup');

  const marked = markDailyReminderLineDoneInContent(doc, {
    lineIndex: reminders[0].lineIndex,
    settings,
  });
  assert.equal(marked.changed, true);
  assert.ok(marked.updatedContent.includes('- [x] @1300 Standup'));

  const html = transformDailyReminderHtml(
    '<ul><li><input type="checkbox"> @1300 Standup</li></ul><code>@1300</code>',
    doc,
    settings
  );
  assert.ok(html.includes('<span class="daily-reminder-token"'));
  assert.ok(html.endsWith('<code>@1300</code>'));
});

test('templates expands variables and evaluates weekday/monthday recurring rules', () => {
  const rules = [
    '# Comment ignored',
    'Drink water',
    '[weekdays] Standup check',
    '[weekend] Weekly reset',
    '[2nd] Monthly review',
  ].join('\n');

  // 2026-12-02 is a Wednesday and the 2nd of the month
  const lines = buildDailyRecurringChecklistLines(TEST_REF_DATE, rules);
  assert.deepEqual(lines, ['- [ ] Drink water', '- [ ] Standup check', '- [ ] Monthly review']);

  const expanded = applyTemplateVariables('# {{title}}\nDate: {{isoDate}} ({{weekdayShort}})', {
    title: 'Sprint Plan',
    date: TEST_REF_DATE,
    settings: { ...DEFAULT_SETTINGS, dailyNotesDateFormat: 'YYYY-MM-DD' },
  });
  assert.equal(expanded, '# Sprint Plan\nDate: 2026-12-02 (WED)');
});

test('DATE_PRESETS labels include their pattern once without duplication', () => {
  assert.ok(DATE_PRESETS.length >= 6);
  for (const preset of DATE_PRESETS) {
    assert.ok(preset.label.startsWith(`${preset.pattern} (`));
    assert.equal(preset.label.indexOf(preset.pattern, preset.pattern.length), -1);
  }
});
