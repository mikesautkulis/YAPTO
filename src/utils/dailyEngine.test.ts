import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SETTINGS, StorageService } from '../services/storageService';
import {
  computeDailyDateHeadingProgress,
  ensureDailyHeadingForDate,
  extractDailyDateHeadings,
  extractPreviousDayOpenItems,
  extractSelectedDailyTasksWithDates,
  formatRolloverOutcomeMessage,
  isIsoDateWithinRolloverLookback,
  normalizeRolloverLookbackDays,
  purgeEmptyDailySections,
  resolveRolloverCutoffIsoDate,
  batchUpdatePreviousDayItemStatus,
  extractReviewableDailyItems,
  markDailyLinesScheduled,
  setDailyCheckboxLineMarkerInContent,
  toggleDailyCheckboxLineAdmonitionInContent,
  updatePreviousDayItemStatus,
} from './dailyNotes';
import { insertDailyNoteEntry } from './quickAddService';
import {
  expandDailyReminderTriggers,
  findReminderMatchInLine,
  formatReminderOffsetDuration,
  formatReminderOffsetToken,
  isSiblingReminderDedupeKey,
  markDailyReminderLineDoneInContent,
  parseDailyNoteReminders,
  sortRemindersByDocumentOrder,
  transformDailyReminderHtml,
} from './dailyReminders';
import {
  buildDailyRemindersSyncSignature,
  createDebouncedReminderSyncController,
} from './dailyReminderSync';
import { buildDailyReminderNotificationTag } from '../services/dailyReminderService';
import { applyTemplateVariables, buildDailyRecurringChecklistLines } from './templates';
import { DATE_PRESETS } from './dateFormatter';
import {
  commitDraftTodosToContent,
  formatDraftTodoLine,
  parseSelectionToDraftTodoItems,
} from './todoSelectionExport';

const TEST_REF_DATE = new Date(2026, 11, 2, 10, 0, 0); // 2026-12-02 Wed

test('dailyNotes extracts headings, purges empty days, and preserves ancestor context for todo.txt export', () => {
  const settings = {
    ...DEFAULT_SETTINGS,
    dailyNotesDateFormat: 'YYYY-MM-DD ddd',
    dailyNotesInsertPosition: 'prepend' as const,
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

  const purged = purgeEmptyDailySections(content, settings);
  assert.equal(purged.purgedCount, 1);
  assert.equal(purged.updatedContent.includes('2026-11-30 Mon'), false);

  const nestedContent = [
    '## 2026-12-02 Wed',
    '',
    '## 2026-12-01 Tue',
    '',
    '- [ ] Parent goal',
    '  - [ ] Carry me',
    '  - [ ] Leave me behind',
    '',
  ].join('\n');
  const carryLineIndex = nestedContent.split('\n').findIndex((l) => l.includes('Carry me'));
  const extractedTodo = extractSelectedDailyTasksWithDates(
    nestedContent,
    settings,
    [carryLineIndex],
    TEST_REF_DATE
  );
  assert.equal(extractedTodo.tasks.length, 1);
  assert.equal(extractedTodo.tasks[0].displayText, 'Parent goal: Carry me');
  assert.ok(
    extractedTodo.updatedDailyContent.includes('- [ ] Parent goal\n  - [ ] Leave me behind')
  );
});

test('dailyReminders parses strict leading @ times, ignores bullets/checkboxes, marks done, and formats HTML tokens', () => {
  const settings = { ...DEFAULT_SETTINGS, dailyNotesDateFormat: 'YYYY-MM-DD ddd' };

  // Strict leading @: must start with @ (no bullets or checkboxes before @)
  const ignoredBulletMatch = findReminderMatchInLine(
    '- [ ] @1300 Team sync',
    '2026-12-02',
    'YYYY-MM-DD ddd'
  );
  assert.equal(ignoredBulletMatch, null);

  const m1 = findReminderMatchInLine('@1300 Team sync', '2026-12-02', 'YYYY-MM-DD ddd');
  assert.ok(m1);
  assert.equal(m1.time24, '13:00');
  assert.equal(m1.targetDateIso, '2026-12-02');
  assert.equal(m1.title, 'Team sync');

  const m2 = findReminderMatchInLine(
    '@2026-12-05 1:15PM Dentist appointment',
    '2026-12-02',
    'YYYY-MM-DD ddd'
  );
  assert.ok(m2);
  assert.equal(m2.targetDateIso, '2026-12-05');
  assert.equal(m2.time24, '13:15');

  const doc = [
    '## 2026-12-02 Wed',
    '',
    '@1300 Standup',
    '- [ ] @1500 Should be ignored because line starts with bullet',
    '```md',
    '@1500 Should be ignored inside fence',
    '```',
    '@0900 Morning check-in',
  ].join('\n');

  const reminders = parseDailyNoteReminders(doc, settings, TEST_REF_DATE);
  assert.equal(reminders.length, 2);
  assert.equal(reminders[0].title, 'Morning check-in');
  assert.equal(reminders[1].title, 'Standup');

  const marked = markDailyReminderLineDoneInContent(doc, {
    lineIndex: reminders[1].lineIndex,
    settings,
  });
  assert.equal(marked.changed, true);
  assert.ok(marked.updatedContent.includes('- [x] @1300 Standup'));

  const html = transformDailyReminderHtml('<p>@1300 Standup</p><code>@1300</code>', doc, settings);
  assert.ok(html.includes('<span class="daily-reminder-token"'));
  assert.ok(html.endsWith('<code>@1300</code>'));

  // Reverse-chronological days + out-of-order times must sort strictly by line order for RangeSetBuilder
  const ordered = sortRemindersByDocumentOrder(
    parseDailyNoteReminders(
      [
        '## 2026-12-03 THU',
        '@14:00 Afternoon sync',
        '@09:00 Morning standup',
        '',
        '## 2026-12-02 WED',
        '@08:30 Review notes',
      ].join('\n'),
      settings,
      TEST_REF_DATE
    )
  );
  assert.deepEqual(
    ordered.map((r) => r.lineIndex),
    [1, 2, 5]
  );
  assert.deepEqual(
    ordered.map((r) => r.rawScheduleText),
    ['@14:00', '@09:00', '@08:30']
  );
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

test('dailyNotes rollover lookback helpers normalize values and evaluate calendar day cutoffs', () => {
  assert.equal(normalizeRolloverLookbackDays(null), null);
  assert.equal(normalizeRolloverLookbackDays(undefined), null);
  assert.equal(normalizeRolloverLookbackDays(0), null);
  assert.equal(normalizeRolloverLookbackDays(-5), null);
  assert.equal(normalizeRolloverLookbackDays(Number.NaN), null);
  assert.equal(normalizeRolloverLookbackDays('7'), null);
  assert.equal(normalizeRolloverLookbackDays(1.6), 2);
  assert.equal(normalizeRolloverLookbackDays(14), 14);

  assert.equal(resolveRolloverCutoffIsoDate({ rolloverLookbackDays: null }, TEST_REF_DATE), null);
  assert.equal(
    resolveRolloverCutoffIsoDate({ rolloverLookbackDays: 1 }, TEST_REF_DATE),
    '2026-12-01'
  );
  assert.equal(
    resolveRolloverCutoffIsoDate({ rolloverLookbackDays: 7 }, TEST_REF_DATE),
    '2026-11-25'
  );

  assert.equal(isIsoDateWithinRolloverLookback('2026-11-01', null), true);
  assert.equal(isIsoDateWithinRolloverLookback(null, '2026-12-01'), false);
  assert.equal(isIsoDateWithinRolloverLookback('2026-12-01', '2026-12-01'), true);
  assert.equal(isIsoDateWithinRolloverLookback('2026-11-30', '2026-12-01'), false);
});

test('dailyNotes computes heading checklist counts accurately and respects fenced blocks', () => {
  const settings = {
    ...DEFAULT_SETTINGS,
    dailyNotesDateFormat: 'YYYY-MM-DD ddd',
    dailyNotesInsertPosition: 'prepend' as const,
    dailyNotesStarterMode: 'bullet' as const,
  };

  const contentWithoutToday = [
    '## 2026-12-01 Tue',
    '',
    '- [x] Finished yesterday',
    '- [ ] Carry this task',
    '  - Subtask detail',
    '- [-] Cancelled should not count',
    '```md',
    '## 2026-11-30 Mon',
    '- [ ] Inside code block must be ignored',
    '```',
    '',
    '## 2026-11-29 Sun',
    '',
    '- [ ] Separate older section',
    '',
  ].join('\n');

  const progress = computeDailyDateHeadingProgress(contentWithoutToday, settings, TEST_REF_DATE);
  assert.equal(progress.length, 2);
  assert.equal(progress[0].titleText, '2026-12-01 Tue');
  assert.equal(progress[0].completedCount, 1);
  assert.equal(progress[0].totalCount, 2); // 1x [x] + 1x [ ], ignoring [-] and fenced items
  assert.equal(progress[0].rolloverLineIndices.length, 1);

  assert.equal(progress[1].titleText, '2026-11-29 Sun');
  assert.equal(progress[1].completedCount, 0);
  assert.equal(progress[1].totalCount, 1);
  assert.equal(progress[1].rolloverLineIndices.length, 1);
});

test('ensureDailyHeadingForDate inserts missing dates chronologically matching journal order', () => {
  const settings = {
    ...DEFAULT_SETTINGS,
    dailyNotesDateFormat: 'YYYY-MM-DD ddd',
    dailyNotesInsertPosition: 'prepend' as const,
    dailyNotesStarterMode: 'bullet' as const,
  };

  // Descending (newest-first) journal: inserting 2026-12-13 goes between 2026-12-14 and 2026-12-12
  const descJournal = [
    '## 2026-12-14 Mon',
    '',
    '- Newer day entry',
    '',
    '## 2026-12-12 Sat',
    '',
    '- Older day entry',
    '',
  ].join('\n');

  const midDesc = ensureDailyHeadingForDate(descJournal, '2026-12-13', settings);
  assert.equal(midDesc.created, true);
  assert.deepEqual(
    extractDailyDateHeadings(midDesc.updatedContent, settings).map((h) => h.isoDate),
    ['2026-12-14', '2026-12-13', '2026-12-12']
  );

  // Oldest date in descending journal goes at the bottom
  const oldestDesc = ensureDailyHeadingForDate(descJournal, '2026-12-08', settings);
  assert.equal(oldestDesc.created, true);
  assert.deepEqual(
    extractDailyDateHeadings(oldestDesc.updatedContent, settings).map((h) => h.isoDate),
    ['2026-12-14', '2026-12-12', '2026-12-08']
  );

  // Newest future date in descending journal goes at the top
  const newestDesc = ensureDailyHeadingForDate(descJournal, '2026-12-20', settings);
  assert.equal(newestDesc.created, true);
  assert.deepEqual(
    extractDailyDateHeadings(newestDesc.updatedContent, settings).map((h) => h.isoDate),
    ['2026-12-20', '2026-12-14', '2026-12-12']
  );

  // Ascending (oldest-first) journal: inserting 2026-12-12 goes between 2026-12-10 and 2026-12-14
  const ascJournal = [
    '## 2026-12-10 Thu',
    '',
    '- Earlier entry',
    '',
    '## 2026-12-14 Mon',
    '',
    '- Later entry',
    '',
  ].join('\n');

  const midAsc = ensureDailyHeadingForDate(ascJournal, '2026-12-12', settings);
  assert.equal(midAsc.created, true);
  assert.deepEqual(
    extractDailyDateHeadings(midAsc.updatedContent, settings).map((h) => h.isoDate),
    ['2026-12-10', '2026-12-12', '2026-12-14']
  );

  // Fallback with single heading respects dailyNotesInsertPosition ('prepend' vs 'append')
  const singleDoc = '## 2026-12-10 Thu\n\n- Single note\n';
  const appendOlder = ensureDailyHeadingForDate(singleDoc, '2026-12-09', {
    ...settings,
    dailyNotesInsertPosition: 'append',
  });
  assert.deepEqual(
    extractDailyDateHeadings(appendOlder.updatedContent, settings).map((h) => h.isoDate),
    ['2026-12-09', '2026-12-10']
  );
});

test('insertDailyNoteEntry preserves multi-line shared blocks cleanly under Today', () => {
  const settings = {
    ...DEFAULT_SETTINGS,
    dailyNotesDateFormat: 'YYYY-MM-DD ddd',
    dailyNotesInsertPosition: 'prepend' as const,
    dailyNotesStarterMode: 'bullet' as const,
  };

  const todayHeader = '## 2099-01-01';
  // Exercise multi-line formatting onto a document that needs Today created automatically
  const updated = insertDailyNoteEntry(
    `${todayHeader}\n\n- Existing entry\n`,
    '[Release Notes](https://example.com)\nLine one quote\nLine two detail',
    settings,
    'top'
  );
  assert.ok(updated.includes('- [Release Notes](https://example.com)'));
  assert.ok(updated.includes('  Line one quote\n  Line two detail'));
});

test('dailyReminders deduplicates strictly by target date, time, and same-minute slot without stacking across title edits', () => {
  const settings = { ...DEFAULT_SETTINGS, dailyNotesDateFormat: 'YYYY-MM-DD ddd' };
  const stages = ['@9:00 AM ', '@9:00 AM w', '@9:00 AM wo', '@9:00 AM work', '@9:00 AM workers'];
  const keys = stages.map((line) => {
    const doc = `## 2026-12-02 Wed\n\n${line}\n`;
    const parsed = parseDailyNoteReminders(doc, settings, TEST_REF_DATE);
    assert.equal(parsed.length, 1);
    return parsed[0];
  });

  // Keystrokes modifying only the reminder title must keep the exact same dedupeKey & notification tag
  for (const r of keys) {
    assert.equal(r.dedupeKey, '2026-12-02|09:00|slot-0');
    assert.equal(
      buildDailyReminderNotificationTag(r),
      'yapto-daily-reminder-2026-12-02|09:00|slot-0'
    );
  }

  // Multiple distinct lines sharing the same date and minute get deterministic slot-0 / slot-1 keys
  const twoSameMinuteDoc = [
    '## 2026-12-02 Wed',
    '',
    '@9:00 AM Workers arrive',
    '@09:00 Check invoice',
  ].join('\n');
  const twoParsed = parseDailyNoteReminders(twoSameMinuteDoc, settings, TEST_REF_DATE);
  assert.equal(twoParsed.length, 2);
  assert.equal(twoParsed[0].dedupeKey, '2026-12-02|09:00|slot-0');
  assert.equal(twoParsed[1].dedupeKey, '2026-12-02|09:00|slot-1');
  assert.notEqual(
    buildDailyReminderNotificationTag(twoParsed[0]),
    buildDailyReminderNotificationTag(twoParsed[1])
  );
});

test('createDebouncedReminderSyncController debounces while editor is focused and flushes on blur/save', async () => {
  const settings = { ...DEFAULT_SETTINGS, dailyNotesDateFormat: 'YYYY-MM-DD ddd' };
  const controller = createDebouncedReminderSyncController(40);
  const executedTitles: string[] = [];

  const syncStage = (line: string, focused: boolean) => {
    const doc = `## 2026-12-02 Wed\n\n${line}\n`;
    const reminders = parseDailyNoteReminders(doc, settings, TEST_REF_DATE);
    const sig = buildDailyRemindersSyncSignature({
      enabled: true,
      snoozeMinutes: 15,
      dailyNoteName: 'daily-notes.md',
      dailyNotePath: '/',
      reminders,
    });
    controller.schedule(sig, focused, () => {
      executedTitles.push(reminders.map((r) => r.title).join(','));
    });
  };

  // Initial sync executes immediately even if focused
  syncStage('@9:00 AM ', true);
  assert.deepEqual(executedTitles, ['Reminder (9:00 AM)']);

  // Duplicate identical signature is skipped
  syncStage('@9:00 AM ', true);
  assert.deepEqual(executedTitles, ['Reminder (9:00 AM)']);

  // Rapid typing while focused coalesces into a single delayed sync
  syncStage('@9:00 AM w', true);
  syncStage('@9:00 AM wo', true);
  syncStage('@9:00 AM workers', true);
  assert.equal(controller.hasPending(), true);
  assert.deepEqual(executedTitles, ['Reminder (9:00 AM)']);

  // Blur / manual save flushes immediately with final text only
  assert.equal(controller.flush(), true);
  assert.equal(controller.hasPending(), false);
  assert.deepEqual(executedTitles, ['Reminder (9:00 AM)', 'workers']);

  // After debounce window settles, a new focused edit runs once after timer
  syncStage('@9:00 AM workers updated', true);
  assert.equal(controller.hasPending(), true);
  await new Promise((resolve) => setTimeout(resolve, 65));
  assert.equal(controller.hasPending(), false);
  assert.deepEqual(executedTitles, ['Reminder (9:00 AM)', 'workers', 'workers updated']);

  // Unfocused change syncs immediately without debounce
  syncStage('@9:00 AM finalized', false);
  assert.equal(controller.hasPending(), false);
  assert.deepEqual(executedTitles, [
    'Reminder (9:00 AM)',
    'workers',
    'workers updated',
    'finalized',
  ]);
});

test('dailyReminders parses time ranges and multiple lead-time offsets with strict leading @ anchor', () => {
  // Strict @ at line start only (rejects bullet/checkbox before @)
  assert.equal(
    findReminderMatchInLine('- @09:00 -15m Meeting', '2026-12-02', 'YYYY-MM-DD ddd'),
    null
  );
  assert.equal(
    findReminderMatchInLine('- [ ] @09:00 -15m Meeting', '2026-12-02', 'YYYY-MM-DD ddd'),
    null
  );

  // @12:34 -15m Meeting
  const singleOffset = findReminderMatchInLine(
    '@12:34 -15m Meeting',
    '2026-12-02',
    'YYYY-MM-DD ddd'
  );
  assert.ok(singleOffset);
  assert.equal(singleOffset.time24, '12:34');
  assert.equal(singleOffset.displayTimeRange, '12:34 PM');
  assert.deepEqual(singleOffset.offsetLabels, ['-15m']);
  assert.equal(singleOffset.rawScheduleText, '@12:34 -15m');
  assert.equal(singleOffset.title, 'Meeting');

  // Event time ranges + multiple & compound offsets + -0m
  const rangeMulti = findReminderMatchInLine(
    '@09:00-10:00 -1d -1h30m -15m -0m Architecture review',
    '2026-12-02',
    'YYYY-MM-DD ddd'
  );
  assert.ok(rangeMulti);
  assert.equal(rangeMulti.time24, '09:00');
  assert.equal(rangeMulti.endTime24, '10:00');
  assert.equal(rangeMulti.displayTimeRange, '9:00 AM–10:00 AM');
  assert.deepEqual(rangeMulti.offsetLabels, ['-1d', '-1h30m', '-15m']); // -0m excluded from badge labels
  assert.equal(rangeMulti.offsets.length, 4);
  assert.equal(rangeMulti.rawScheduleText, '@09:00-10:00 -1d -1h30m -15m -0m');
  assert.equal(rangeMulti.title, 'Architecture review');

  // Indented @ line is accepted
  const indented = findReminderMatchInLine('  @1300 -10m Call Sam', '2026-12-02', 'YYYY-MM-DD ddd');
  assert.ok(indented);
  assert.equal(indented.tokenFromOffset, 2);
  assert.equal(indented.title, 'Call Sam');
});

test('expandDailyReminderTriggers expands chronological advance alerts, deduplicates -0m, and links sibling mark-done keys', () => {
  const settings = { ...DEFAULT_SETTINGS, dailyNotesDateFormat: 'YYYY-MM-DD ddd' };
  const doc = [
    '## 2026-12-02 Wed',
    '',
    '@12:34 -1h -15m -0m Lunch sync',
    '@09:00-10:00 -15m Standup',
    '',
  ].join('\n');

  const reminders = parseDailyNoteReminders(doc, settings, TEST_REF_DATE);
  assert.equal(reminders.length, 2);

  const triggers = expandDailyReminderTriggers(reminders);
  // Standup: -15m (08:45) + exact (09:00) = 2 triggers
  // Lunch sync: -1h (11:34) + -15m (12:19) + exact (12:34, deduplicated with -0m) = 3 triggers
  assert.equal(triggers.length, 5);
  assert.deepEqual(
    triggers.map((t) => ({
      title: t.title,
      triggerOffsetLabel: t.triggerOffsetLabel,
      displayTime: t.displayTime,
      time24: t.time24,
      dedupeKey: t.dedupeKey,
    })),
    [
      {
        title: 'Standup',
        triggerOffsetLabel: '-15m',
        displayTime: 'In 15m · 9:00 AM–10:00 AM',
        time24: '09:00',
        dedupeKey: '2026-12-02|09:00|slot-0|off-15m',
      },
      {
        title: 'Standup',
        triggerOffsetLabel: null,
        displayTime: '9:00 AM–10:00 AM',
        time24: '09:00',
        dedupeKey: '2026-12-02|09:00|slot-0',
      },
      {
        title: 'Lunch sync',
        triggerOffsetLabel: '-1h',
        displayTime: 'In 1h · 12:34 PM',
        time24: '12:34',
        dedupeKey: '2026-12-02|12:34|slot-0|off-1h',
      },
      {
        title: 'Lunch sync',
        triggerOffsetLabel: '-15m',
        displayTime: 'In 15m · 12:34 PM',
        time24: '12:34',
        dedupeKey: '2026-12-02|12:34|slot-0|off-15m',
      },
      {
        title: 'Lunch sync',
        triggerOffsetLabel: null,
        displayTime: '12:34 PM',
        time24: '12:34',
        dedupeKey: '2026-12-02|12:34|slot-0',
      },
    ]
  );

  // Sibling key checks link advance and exact triggers cleanly
  assert.equal(
    isSiblingReminderDedupeKey('2026-12-02|12:34|slot-0|off-15m', '2026-12-02|12:34|slot-0'),
    true
  );
  assert.equal(
    isSiblingReminderDedupeKey('2026-12-02|12:34|slot-0|off-1h', '2026-12-02|12:34|slot-0|off-15m'),
    true
  );
  assert.equal(
    isSiblingReminderDedupeKey('2026-12-02|09:00|slot-0|off-15m', '2026-12-02|12:34|slot-0'),
    false
  );

  // Marking done via an |off-15m notification key checks off the source line
  const marked = markDailyReminderLineDoneInContent(doc, {
    dedupeKey: '2026-12-02|12:34|slot-0|off-15m',
    settings,
  });
  assert.equal(marked.changed, true);
  assert.ok(marked.updatedContent.includes('- [x] @12:34 -1h -15m -0m Lunch sync'));

  // HTML preview highlights the entire schedule+offset token and embeds alerts in tooltip
  const html = transformDailyReminderHtml('<p>@09:00-10:00 -15m Standup</p>', doc, settings);
  assert.ok(html.includes('alerts -15m'));
  assert.ok(html.includes('>@09:00-10:00 -15m</span>'));

  // Signed +offset tokens coexist with -offset tokens and expand as follow-up triggers
  assert.equal(formatReminderOffsetDuration(15), '15m');
  assert.equal(formatReminderOffsetDuration(60), '1h');
  assert.equal(formatReminderOffsetDuration(90), '1h30m');
  assert.equal(formatReminderOffsetToken(15, 'before'), '-15m');
  assert.equal(formatReminderOffsetToken(15, 'after'), '+15m');

  const signedDoc = ['## 2026-12-02 Wed', '', '@10:00 -15m +15m +0m Client check-in', ''].join(
    '\n'
  );
  const signedReminders = parseDailyNoteReminders(signedDoc, settings, TEST_REF_DATE);
  assert.equal(signedReminders.length, 1);
  assert.deepEqual(signedReminders[0].offsetLabels, ['-15m', '+15m']);
  const signedTriggers = expandDailyReminderTriggers(signedReminders);
  assert.deepEqual(
    signedTriggers.map((t) => ({
      triggerOffsetLabel: t.triggerOffsetLabel,
      displayTime: t.displayTime,
      dedupeKey: t.dedupeKey,
      isAdvanceOffsetTrigger: t.isAdvanceOffsetTrigger,
    })),
    [
      {
        triggerOffsetLabel: '-15m',
        displayTime: 'In 15m · 10:00 AM',
        dedupeKey: '2026-12-02|10:00|slot-0|off-15m',
        isAdvanceOffsetTrigger: true,
      },
      {
        triggerOffsetLabel: null,
        displayTime: '10:00 AM',
        dedupeKey: '2026-12-02|10:00|slot-0',
        isAdvanceOffsetTrigger: false,
      },
      {
        triggerOffsetLabel: '+15m',
        displayTime: 'After 15m · 10:00 AM',
        dedupeKey: '2026-12-02|10:00|slot-0|off-plus-15m',
        isAdvanceOffsetTrigger: false,
      },
    ]
  );
  assert.equal(
    isSiblingReminderDedupeKey(
      '2026-12-02|10:00|slot-0|off-plus-15m',
      '2026-12-02|10:00|slot-0|off-15m'
    ),
    true
  );
  const signedHtml = transformDailyReminderHtml(
    '<p>@10:00 -15m +15m +0m Client check-in</p>',
    signedDoc,
    settings
  );
  assert.ok(signedHtml.includes('alerts -15m +15m'));
  assert.ok(signedHtml.includes('>@10:00 -15m +15m +0m</span>'));

  // Sync signature changes when range or offsets change
  const sigBase = buildDailyRemindersSyncSignature({
    enabled: true,
    snoozeMinutes: 15,
    dailyNoteName: 'daily-notes.md',
    dailyNotePath: '/',
    reminders: parseDailyNoteReminders(
      '## 2026-12-02 Wed\n\n@09:00 Standup\n',
      settings,
      TEST_REF_DATE
    ),
  });
  const sigWithOffset = buildDailyRemindersSyncSignature({
    enabled: true,
    snoozeMinutes: 15,
    dailyNoteName: 'daily-notes.md',
    dailyNotePath: '/',
    reminders: parseDailyNoteReminders(
      '## 2026-12-02 Wed\n\n@09:00-10:00 -15m Standup\n',
      settings,
      TEST_REF_DATE
    ),
  });
  assert.notEqual(sigBase, sigWithOffset);
});

test('new day defaults to empty heading with a ready blank line and migrates legacy bullet default once', () => {
  assert.equal(DEFAULT_SETTINGS.dailyNotesStarterMode, 'none');

  const createdEmpty = ensureDailyHeadingForDate('', '2026-12-02', {
    ...DEFAULT_SETTINGS,
    dailyNotesDateFormat: 'YYYY-MM-DD ddd',
  });
  assert.equal(createdEmpty.created, true);
  assert.equal(createdEmpty.updatedContent, '## 2026-12-02 WED\n');

  const createdAboveExisting = ensureDailyHeadingForDate(
    '## 2026-12-01 Tue\n\n- Yesterday item\n',
    '2026-12-02',
    {
      ...DEFAULT_SETTINGS,
      dailyNotesDateFormat: 'YYYY-MM-DD ddd',
    }
  );
  assert.equal(
    createdAboveExisting.updatedContent,
    '## 2026-12-02 WED\n\n## 2026-12-01 Tue\n\n- Yesterday item\n'
  );

  // Verify one-time migration of saved legacy 'bullet' default without overriding explicit choices
  const prevStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const mockStore = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => mockStore.get(key) ?? null,
      setItem: (key: string, val: string) => mockStore.set(key, String(val)),
      removeItem: (key: string) => mockStore.delete(key),
    },
  });

  try {
    mockStore.set(
      'notes_app_settings_v2',
      JSON.stringify({
        dailyNotesStarterMode: 'bullet',
      })
    );
    const migrated = StorageService.loadSettings();
    assert.equal(migrated.dailyNotesStarterMode, 'none');
    assert.equal(migrated.dailyNotesEmptyStarterDefaultMigrated, true);

    // Explicit checkbox preference stays intact during migration
    mockStore.set(
      'notes_app_settings_v2',
      JSON.stringify({
        dailyNotesStarterMode: 'checkbox',
      })
    );
    assert.equal(StorageService.loadSettings().dailyNotesStarterMode, 'checkbox');

    // Re-selecting bullet after migration is preserved
    mockStore.set(
      'notes_app_settings_v2',
      JSON.stringify({
        dailyNotesStarterMode: 'bullet',
        dailyNotesEmptyStarterDefaultMigrated: true,
      })
    );
    assert.equal(StorageService.loadSettings().dailyNotesStarterMode, 'bullet');

    // Retired spaced-bullet starter falls back to Heading Only ('none')
    mockStore.set(
      'notes_app_settings_v2',
      JSON.stringify({
        dailyNotesStarterMode: 'spaced-bullet',
        dailyNotesEmptyStarterDefaultMigrated: true,
      })
    );
    assert.equal(StorageService.loadSettings().dailyNotesStarterMode, 'none');
  } finally {
    if (prevStorage) {
      Object.defineProperty(globalThis, 'localStorage', prevStorage);
    } else {
      delete (globalThis as { localStorage?: unknown }).localStorage;
    }
  }
});

test('extractSelectedDailyTasksWithDates preserves [/], StorageService strips legacy rollover keys, and progress tracks lookback counts', () => {
  const settings = {
    ...DEFAULT_SETTINGS,
    dailyNotesDateFormat: 'YYYY-MM-DD ddd',
    dailyNotesInsertPosition: 'prepend' as const,
    dailyNotesStarterMode: 'none' as const,
    rolloverLookbackDays: 3,
  };

  const doc = ['## 2026-12-01 Tue', '', '- [ ] Send invoice', '- [/] Audit ledger', ''].join('\n');
  const todoRes = extractSelectedDailyTasksWithDates(doc, settings, [2, 3], TEST_REF_DATE);
  assert.equal(todoRes.tasks.length, 2);
  assert.equal(todoRes.removedCount, 1);
  assert.equal(todoRes.keptCount, 1);
  assert.equal(todoRes.preservedSignatures.length, 1);
  assert.ok(!todoRes.updatedDailyContent.includes('- [ ] Send invoice'));
  assert.ok(todoRes.updatedDailyContent.includes('- [/] Audit ledger'));

  assert.equal(
    formatRolloverOutcomeMessage('todo.txt', {
      movedCount: 2,
      removedCount: 1,
      deferredCount: 0,
      keptCount: 1,
    }),
    'Rolled 2 tasks to todo.txt (1 removed, 1 kept)'
  );
  assert.equal(
    formatRolloverOutcomeMessage('Today', {
      movedCount: 0,
      removedCount: 0,
      deferredCount: 0,
      keptCount: 0,
    }),
    'No matching tasks could be rolled over to Today'
  );

  // StorageService drops retired rollover keys while keeping rolloverLookbackDays
  const prevStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const mockStore = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => mockStore.get(key) ?? null,
      setItem: (key: string, value: string) => void mockStore.set(key, value),
      removeItem: (key: string) => void mockStore.delete(key),
    },
  });
  try {
    mockStore.set(
      'notes_app_settings_v2',
      JSON.stringify({
        rolloverLookbackDays: 14,
        ignoredRolloverTasks: ['legacy'],
        rolloverCheckboxStates: [' '],
        rolloverPreserveStates: ['/'],
        rolloverTargetStateMode: 'unchanged',
        rolloverMarkSourceDeferred: true,
        rolloverInProgressDefaultMigrated: false,
        dailyNotesIncludeTimestamp: true,
      })
    );
    const loaded = StorageService.loadSettings() as unknown as Record<string, unknown>;
    assert.equal(loaded.rolloverLookbackDays, 14);
    assert.equal('ignoredRolloverTasks' in loaded, false);
    assert.equal('rolloverCheckboxStates' in loaded, false);
    assert.equal('rolloverPreserveStates' in loaded, false);
    assert.equal('rolloverTargetStateMode' in loaded, false);
    assert.equal('rolloverMarkSourceDeferred' in loaded, false);
    assert.equal('rolloverInProgressDefaultMigrated' in loaded, false);
    assert.equal('dailyNotesIncludeTimestamp' in loaded, false);
  } finally {
    if (prevStorage) {
      Object.defineProperty(globalThis, 'localStorage', prevStorage);
    } else {
      delete (globalThis as { localStorage?: unknown }).localStorage;
    }
  }

  const progressDoc = [
    '## 2026-12-02 WED',
    '- [ ] Already copied',
    '',
    '## 2026-12-01 Tue',
    '- [x] Done item',
    '- [ ] Already copied',
    '- [>] Deferred item',
    '- [ ] Still eligible',
    '',
    '## 2026-11-20 Fri',
    '- [ ] Outside lookback',
    '',
  ].join('\n');

  const progress = computeDailyDateHeadingProgress(progressDoc, settings, TEST_REF_DATE);
  const dec01 = progress.find((p) => p.isoDate === '2026-12-01');
  const nov20 = progress.find((p) => p.isoDate === '2026-11-20');

  assert.ok(dec01);
  assert.equal(dec01.completedCount, 1);
  assert.equal(dec01.totalCount, 4);
  assert.deepEqual(dec01.rolloverLineIndices, [6, 7]);

  assert.ok(nov20);
  assert.equal(nov20.completedCount, 0);
  assert.equal(nov20.totalCount, 1);
  assert.deepEqual(nov20.rolloverLineIndices, []);
});

test('extractPreviousDayOpenItems includes [ ], [/], and [>] and orders newest first', () => {
  const settings = {
    ...DEFAULT_SETTINGS,
    dailyNotesDateFormat: 'YYYY-MM-DD ddd',
    rolloverLookbackDays: 5,
  };
  const ignoredLegacy = ['ignored item'];

  const doc = [
    '## 2026-12-02 WED',
    '- [ ] Already today',
    '',
    '## 2026-11-30 Mon',
    '- [ ] Older unchecked',
    '- [>] Older deferred',
    '',
    '## 2026-12-01 Tue',
    '### Work',
    '- [ ] ! Important unchecked',
    '- [/] Active in progress',
    '- [>] Deferred item',
    '- [x] Completed item',
    '- [-] Cancelled item',
    '- [ ] Already today',
    '- [ ] Ignored item',
    '',
    '## 2026-11-20 Fri',
    '- [ ] Too old for lookback',
    '',
  ].join('\n');

  const items = extractPreviousDayOpenItems(doc, settings, ignoredLegacy, TEST_REF_DATE);

  assert.equal(items.length, 5);
  assert.deepEqual(
    items.map((i) => ({
      date: i.sourceIsoDate,
      marker: i.marker,
      body: i.body,
      adm: i.admonitionSymbol,
      sub: i.subheading,
    })),
    [
      { date: '2026-12-01', marker: ' ', body: 'Important unchecked', adm: '!', sub: 'Work' },
      { date: '2026-12-01', marker: '/', body: 'Active in progress', adm: undefined, sub: 'Work' },
      { date: '2026-12-01', marker: '>', body: 'Deferred item', adm: undefined, sub: 'Work' },
      { date: '2026-11-30', marker: ' ', body: 'Older unchecked', adm: undefined, sub: null },
      { date: '2026-11-30', marker: '>', body: 'Older deferred', adm: undefined, sub: null },
    ]
  );
});

test('updatePreviousDayItemStatus defers open items on past day, adds Today copy for x//-, and keeps Deferred past-day only', () => {
  const settings = {
    ...DEFAULT_SETTINGS,
    dailyNotesDateFormat: 'YYYY-MM-DD ddd',
    dailyNotesStarterMode: 'none' as const,
  };

  // 1) Deferred on [ ] without Today heading: marks past line [>] and does NOT create Today heading
  const pastOnlyDoc = ['## 2026-12-01 Tue', '- [ ] Postpone me', '- [/] Keep working', ''].join(
    '\n'
  );
  const deferRes = updatePreviousDayItemStatus(pastOnlyDoc, 1, '>', settings, TEST_REF_DATE);
  assert.equal(deferRes.changed, true);
  assert.equal(deferRes.addedToToday, false);
  assert.equal(deferRes.pastLineAction, 'deferred');
  assert.ok(!deferRes.updatedContent.includes('2026-12-02'));
  assert.ok(deferRes.updatedContent.includes('- [>] Postpone me'));

  // 2) Deferred on [/] updates it to [>] on the past day only (adds nothing to Today)
  const deferInProgress = updatePreviousDayItemStatus(pastOnlyDoc, 2, '>', settings, TEST_REF_DATE);
  assert.equal(deferInProgress.changed, true);
  assert.equal(deferInProgress.addedToToday, false);
  assert.equal(deferInProgress.pastLineAction, 'deferred');
  assert.ok(!deferInProgress.updatedContent.includes('2026-12-02'));
  assert.ok(deferInProgress.updatedContent.includes('- [>] Keep working'));

  // 3) Marking [ ] as Done [x] auto-creates Today, marks past line [>], preserves subheading & ancestor, preserves CRLF
  const nestedCrlfDoc = [
    '## 2026-12-01 Tue',
    '### Work',
    '- Project Alpha',
    '  - [ ] Ship report',
    '  - [/] Review draft',
    '  - [>] Revisit budget',
    '',
  ].join('\r\n');

  const doneRes = updatePreviousDayItemStatus(nestedCrlfDoc, 3, 'x', settings, TEST_REF_DATE);
  assert.equal(doneRes.changed, true);
  assert.equal(doneRes.addedToToday, true);
  assert.equal(doneRes.pastLineAction, 'deferred');
  assert.ok(doneRes.updatedContent.includes('\r\n'));
  const [doneToday, donePast] = doneRes.updatedContent.split('## 2026-12-01 Tue');
  assert.ok(doneToday.includes('## 2026-12-02 WED'));
  assert.ok(doneToday.includes('- Project Alpha\r\n  - [x] Ship report'));
  assert.ok(donePast.includes('  - [>] Ship report'));
  assert.ok(donePast.includes('  - [/] Review draft'));

  // 4) Marking [/] as Cancelled [-] keeps past [/] unchanged and adds [-] to Today
  const linesAfterDone = doneRes.updatedContent.split(/\r?\n/);
  const reviewDraftIdx = linesAfterDone.findIndex((l) => l.includes('Review draft'));
  const cancelRes = updatePreviousDayItemStatus(
    doneRes.updatedContent,
    reviewDraftIdx,
    '-',
    settings,
    TEST_REF_DATE
  );
  assert.equal(cancelRes.changed, true);
  assert.equal(cancelRes.addedToToday, true);
  assert.equal(cancelRes.pastLineAction, 'kept');
  const [cancelToday, cancelPast] = cancelRes.updatedContent.split('## 2026-12-01 Tue');
  assert.ok(cancelToday.includes('  - [-] Review draft'));
  assert.ok(cancelPast.includes('  - [/] Review draft'));

  // 5) Marking [>] as In Progress [/] keeps past [>] and adds [/] to Today
  const linesAfterCancel = cancelRes.updatedContent.split(/\r?\n/);
  const budgetIdx = linesAfterCancel.findIndex((l) => l.includes('Revisit budget'));
  const ipRes = updatePreviousDayItemStatus(
    cancelRes.updatedContent,
    budgetIdx,
    '/',
    settings,
    TEST_REF_DATE
  );
  assert.equal(ipRes.changed, true);
  assert.equal(ipRes.addedToToday, true);
  assert.equal(ipRes.pastLineAction, 'kept');
  const [ipToday, ipPast] = ipRes.updatedContent.split('## 2026-12-01 Tue');
  assert.ok(ipToday.includes('  - [/] Revisit budget'));
  assert.ok(ipPast.includes('  - [>] Revisit budget'));

  // All three moved items are no longer returned by extractPreviousDayOpenItems
  const remaining = extractPreviousDayOpenItems(ipRes.updatedContent, settings, [], TEST_REF_DATE);
  assert.equal(remaining.length, 0);
});

test('dailyNotes supports [<] Scheduled in place, marker/admonition updates, batch triage, and Review extraction', () => {
  const settings = {
    ...DEFAULT_SETTINGS,
    dailyNotesDateFormat: 'YYYY-MM-DD ddd',
    dailyNotesInsertPosition: 'prepend' as const,
    rolloverLookbackDays: 30,
  };

  const doc = [
    '## 2026-12-01 Tue',
    '- [ ] Call dentist',
    '- [/] Draft spec',
    '- [>] Check quotes',
    '- [<] File taxes',
    '',
  ].join('\n');

  // 1) [<] Scheduled updates in place without touching Today
  const schedRes = updatePreviousDayItemStatus(doc, 1, '<', settings, TEST_REF_DATE);
  assert.equal(schedRes.changed, true);
  assert.equal(schedRes.addedToToday, false);
  assert.equal(schedRes.pastLineAction, 'scheduled');
  assert.ok(schedRes.updatedContent.includes('- [<] Call dentist'));
  assert.ok(!schedRes.updatedContent.includes('2026-12-02'));

  // 2) Admonition toggle adds, swaps, removes, and respects stale-line guard
  const admAdd = toggleDailyCheckboxLineAdmonitionInContent(doc, 1, '- [ ] Call dentist', '!');
  assert.equal(admAdd.changed, true);
  assert.ok(admAdd.updatedContent.includes('- [ ] ! Call dentist'));

  const admSwap = toggleDailyCheckboxLineAdmonitionInContent(
    admAdd.updatedContent,
    1,
    '- [ ] ! Call dentist',
    '*'
  );
  assert.equal(admSwap.changed, true);
  assert.ok(admSwap.updatedContent.includes('- [ ] * Call dentist'));

  const admClear = toggleDailyCheckboxLineAdmonitionInContent(
    admSwap.updatedContent,
    1,
    '- [ ] * Call dentist',
    '*'
  );
  assert.equal(admClear.changed, true);
  assert.ok(admClear.updatedContent.includes('- [ ] Call dentist'));

  const admStale = toggleDailyCheckboxLineAdmonitionInContent(doc, 1, '- [ ] Wrong line', '!');
  assert.equal(admStale.changed, false);
  assert.ok(Boolean(admStale.error));

  // 3) setDailyCheckboxLineMarkerInContent updates marker in place
  const markRes = setDailyCheckboxLineMarkerInContent(doc, 1, '- [ ] Call dentist', '/');
  assert.equal(markRes.changed, true);
  assert.ok(markRes.updatedContent.includes('- [/] Call dentist'));

  // 4) markDailyLinesScheduled flips multiple lines to [<] preserving indentation & CRLF
  const crlfDoc = '## 2026-12-01 Tue\r\n- [ ] Task A\r\n  - [/] ! Task B\r\n';
  const schedBatch = markDailyLinesScheduled(crlfDoc, [1, 2]);
  assert.equal(schedBatch.changed, true);
  assert.equal(schedBatch.updatedCount, 2);
  assert.ok(schedBatch.updatedContent.includes('- [<] Task A\r\n  - [<] ! Task B\r\n'));

  // 5) extractReviewableDailyItems includes [ ], [/], and [>] only (excludes [<] Scheduled)
  const reviewItems = extractReviewableDailyItems(doc, settings, TEST_REF_DATE);
  assert.equal(reviewItems.length, 3);
  assert.deepEqual(
    reviewItems.map((i) => i.marker),
    [' ', '/', '>']
  );
  assert.equal(
    reviewItems.some((i) => i.body.includes('File taxes')),
    false
  );

  // 6) batchUpdatePreviousDayItemStatus defers any non-'>' item when target is '>' (skipping already '>')
  const batchDefer = batchUpdatePreviousDayItemStatus(
    doc,
    [1, 2, 3, 4],
    '>',
    settings,
    TEST_REF_DATE
  );
  assert.equal(batchDefer.changed, true);
  assert.equal(batchDefer.updatedCount, 3);
  assert.equal(batchDefer.deferredPastCount, 3);
  assert.equal(batchDefer.skippedCount, 1);
  assert.ok(batchDefer.updatedContent.includes('- [>] Call dentist'));
  assert.ok(batchDefer.updatedContent.includes('- [>] Draft spec'));
  assert.ok(batchDefer.updatedContent.includes('- [>] Check quotes'));
  assert.ok(batchDefer.updatedContent.includes('- [>] File taxes'));
  assert.ok(!batchDefer.updatedContent.includes('2026-12-02'));

  // 7) [<] scheduled items can transition to any status (including Done in Today)
  const fromScheduledToDone = updatePreviousDayItemStatus(doc, 4, 'x', settings, TEST_REF_DATE);
  assert.equal(fromScheduledToDone.changed, true);
  assert.equal(fromScheduledToDone.addedToToday, true);
  assert.ok(fromScheduledToDone.updatedContent.includes('- [x] File taxes'));

  const fromScheduledToBlank = updatePreviousDayItemStatus(doc, 4, ' ', settings, TEST_REF_DATE);
  assert.equal(fromScheduledToBlank.changed, true);
  assert.equal(fromScheduledToBlank.addedToToday, true);
  assert.ok(fromScheduledToBlank.updatedContent.includes('- [ ] File taxes'));

  // 8) batchUpdatePreviousDayItemStatus atomically marks multiple items Done in Today
  const batchDone = batchUpdatePreviousDayItemStatus(doc, [1, 2], 'x', settings, TEST_REF_DATE);
  assert.equal(batchDone.changed, true);
  assert.equal(batchDone.updatedCount, 2);
  assert.equal(batchDone.addedToTodayCount, 2);
  const [todayPart, pastPart] = batchDone.updatedContent.split('## 2026-12-01 Tue');
  assert.ok(todayPart.includes('- [x] Call dentist'));
  assert.ok(todayPart.includes('- [x] Draft spec'));
  assert.ok(pastPart.includes('- [>] Call dentist'));
  assert.ok(pastPart.includes('- [/] Draft spec'));
});

test('auto-migrate [<] formatting uses section date and skips duplicate todo.txt tasks', () => {
  const settings = {
    ...DEFAULT_SETTINGS,
    dailyNotesDateFormat: 'YYYY-MM-DD ddd',
    autoMigrateScheduledToTodo: true,
  };
  const doc = [
    '## 2026-12-01 Tue',
    '- [<] File quarterly taxes @finance +admin',
    '- [<] Call dentist',
    '',
  ].join('\n');

  const lines = doc.split('\n');
  const firstDraft = parseSelectionToDraftTodoItems(doc, lines[1], 1, settings);
  const secondDraft = parseSelectionToDraftTodoItems(doc, lines[2], 2, settings);
  const formatted = [
    ...firstDraft.items.map(formatDraftTodoLine),
    ...secondDraft.items.map(formatDraftTodoLine),
  ];

  assert.equal(formatted.length, 2);
  assert.equal(formatted[0], '2026-12-01 File quarterly taxes @finance +admin');
  assert.equal(formatted[1], '2026-12-01 Call dentist');

  const existingTodo = '2026-11-30 Call dentist\n';
  const committed = commitDraftTodosToContent(existingTodo, formatted, 'top');
  assert.equal(committed.addedCount, 1);
  assert.equal(committed.skippedCount, 1);
  assert.ok(
    committed.updatedTodoContent.includes('2026-12-01 File quarterly taxes @finance +admin')
  );
  assert.equal(
    committed.updatedTodoContent.split('\n').filter((l) => l.includes('Call dentist')).length,
    1
  );
});
