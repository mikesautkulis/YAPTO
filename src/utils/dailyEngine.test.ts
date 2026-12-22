import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SETTINGS, StorageService } from '../services/storageService';
import {
  computeDailyDateHeadingProgress,
  ensureDailyHeadingForDate,
  extractDailyDateHeadings,
  extractPreviousDayOpenItems,
  extractRolloverCandidates,
  extractSelectedDailyTasksWithDates,
  formatRolloverOutcomeMessage,
  isIsoDateWithinRolloverLookback,
  normalizeRolloverLookbackDays,
  purgeEmptyDailySections,
  resolveRolloverCutoffIsoDate,
  rolloverSelectedDailyTasks,
  rolloverSingleDailySectionToToday,
  rolloverUnfinishedDailyTasks,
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
  isSiblingReminderDedupeKey,
  markDailyReminderLineDoneInContent,
  parseDailyNoteReminders,
  transformDailyReminderHtml,
} from './dailyReminders';
import {
  buildDailyRemindersSyncSignature,
  createDebouncedReminderSyncController,
} from './dailyReminderSync';
import { buildDailyReminderNotificationTag } from '../services/dailyReminderService';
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

test('dailyNotes preserves full nested subtrees, ancestor context headers, and matching Today subheadings on rollover', () => {
  const settings = {
    ...DEFAULT_SETTINGS,
    dailyNotesDateFormat: 'YYYY-MM-DD ddd',
    dailyNotesInsertPosition: 'prepend' as const,
    rolloverCheckboxStates: [' ', '>', '/'] as Array<' ' | '>' | '/'>,
    rolloverPreserveStates: ['/'] as Array<'/'>,
    rolloverTargetStateMode: 'unchecked' as const,
  };

  const content = [
    '## 2026-12-02 Wed',
    '',
    '### Top Priorities',
    '',
    '- [ ]',
    '',
    '### Daily Log',
    '',
    '- Project Beta',
    '  - [x] Kickoff call',
    '',
    '## 2026-12-01 Tue',
    '',
    '### Top Priorities',
    '',
    '- [ ] Launch v2 release',
    '  Indented release note',
    '  - [>] Tag release commit',
    '  - [x] Verify changelog',
    '  * Notify @team in Slack',
    '    1. Post summary',
    '',
    '### Daily Log',
    '',
    '- [x] Project Alpha',
    '  - [ ] Draft follow-up',
    '  - [ ] Send invoice',
    '- Project Beta',
    '  - [ ] Share timeline',
    '',
    '### Unmatched Notes',
    '',
    '- [ ] Standalone fallback task',
    '',
    '```md',
    '- [ ] Ignored inside fence',
    '```',
    '',
  ].join('\n');

  const candidates = extractRolloverCandidates(content, settings, [], TEST_REF_DATE);
  assert.equal(
    candidates.some((c) => c.displayText === 'Ignored inside fence'),
    false
  );

  const launch = candidates.find((c) => c.displayText === 'Launch v2 release');
  assert.ok(launch);
  assert.equal(launch.subheadingTitle, 'Top Priorities');
  assert.equal(launch.indentLevel, 0);
  assert.equal(launch.attachedSubtreeLines.length, 4); // note + [x] + * bullet + 1. ordered item

  const tagChild = candidates.find((c) => c.displayText === 'Tag release commit');
  assert.ok(tagChild);
  assert.equal(tagChild.indentLevel, 1);
  assert.equal(tagChild.parentCandidateLineIndex, launch.lineIndex);

  const betaTask = candidates.find((c) => c.displayText === 'Share timeline');
  assert.ok(betaTask);
  assert.equal(betaTask.ancestorHeaders.length, 1);
  assert.equal(betaTask.ancestorHeaders[0].displayText, 'Project Beta');
  assert.equal(betaTask.ancestorHeaders[0].marker, null);

  const rolled = rolloverUnfinishedDailyTasks(content, settings, TEST_REF_DATE);
  assert.equal(rolled.movedCount, 6);

  const todaySection = rolled.updatedContent.split('## 2026-12-01 Tue')[0];
  const yesterdaySection = rolled.updatedContent.split('## 2026-12-01 Tue')[1];

  // Unmatched subheading fell back to Today's top entry area without creating ### Unmatched Notes
  assert.equal(todaySection.includes('### Unmatched Notes'), false);
  assert.ok(todaySection.includes('- [ ] Standalone fallback task'));

  // ### Top Priorities replaced its lone - [ ] placeholder and preserved exact subtree & indentation
  assert.ok(
    todaySection.includes(
      [
        '### Top Priorities',
        '',
        '- [ ] Launch v2 release',
        '',
        '  Indented release note',
        '',
        '  - [ ] Tag release commit',
        '  - [x] Verify changelog',
        '  * Notify @team in Slack',
        '    1. Post summary',
      ].join('\n')
    )
  );

  // ### Daily Log merged siblings under one - [x] Project Alpha header and merged Share timeline under existing - Project Beta
  assert.ok(
    todaySection.includes(
      ['- [x] Project Alpha', '  - [ ] Draft follow-up', '  - [ ] Send invoice'].join('\n')
    )
  );
  assert.ok(
    todaySection.includes(
      ['- Project Beta', '  - [x] Kickoff call', '  - [ ] Share timeline'].join('\n')
    )
  );

  // Yesterday retained - [x] Project Alpha and - Project Beta context lines, while removing moved subtasks
  assert.ok(yesterdaySection.includes('- [x] Project Alpha'));
  assert.ok(yesterdaySection.includes('- Project Beta'));
  assert.equal(yesterdaySection.includes('Draft follow-up'), false);
  assert.equal(yesterdaySection.includes('Share timeline'), false);
  assert.equal(yesterdaySection.includes('Launch v2 release'), false);
  // Code fence inside yesterday stayed intact
  assert.ok(yesterdaySection.includes('- [ ] Ignored inside fence'));
});

test('dailyNotes keeps parent context in Yesterday when a sibling subtask is deselected and includes ancestor context for todo.txt export', () => {
  const settings = {
    ...DEFAULT_SETTINGS,
    dailyNotesDateFormat: 'YYYY-MM-DD ddd',
    dailyNotesInsertPosition: 'prepend' as const,
    rolloverCheckboxStates: [' ', '>', '/'] as Array<' ' | '>' | '/'>,
  };

  const content = [
    '## 2026-12-02 Wed',
    '',
    '## 2026-12-01 Tue',
    '',
    '- [ ] Parent goal',
    '  - [ ] Carry me',
    '  - [ ] Leave me behind',
    '',
  ].join('\n');

  const candidates = extractRolloverCandidates(content, settings, [], TEST_REF_DATE);
  const carryMe = candidates.find((c) => c.displayText === 'Carry me')!;
  const partial = rolloverSelectedDailyTasks(content, settings, [carryMe.lineIndex], TEST_REF_DATE);

  assert.equal(partial.movedCount, 1);
  const todayPart = partial.updatedContent.split('## 2026-12-01 Tue')[0];
  const pastPart = partial.updatedContent.split('## 2026-12-01 Tue')[1];

  assert.ok(todayPart.includes('- [ ] Parent goal\n  - [ ] Carry me'));
  assert.ok(pastPart.includes('- [ ] Parent goal\n  - [ ] Leave me behind'));
  assert.equal(pastPart.includes('Carry me'), false);

  const extractedTodo = extractSelectedDailyTasksWithDates(
    content,
    settings,
    [carryMe.lineIndex],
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

test('dailyNotes rollover lookback filters candidates and batch rollover consistently while preserving full duplicate suppression', () => {
  const baseSettings = {
    ...DEFAULT_SETTINGS,
    dailyNotesDateFormat: 'YYYY-MM-DD ddd',
    dailyNotesInsertPosition: 'prepend' as const,
    rolloverCheckboxStates: [' ', '>', '/'] as Array<' ' | '>' | '/'>,
  };

  const doc = [
    '## 2026-12-02 Wed',
    '',
    '## 2026-12-01 Tue',
    '',
    '- [x] Completed recently after earlier attempt',
    '',
    '## 2026-11-28 Sat',
    '',
    '- [ ] Weekly task from 4 days ago',
    '- [ ] Completed recently after earlier attempt',
    '',
    '## 2026-11-15 Sun',
    '',
    '- [ ] Older task from 17 days ago',
    '',
  ].join('\n');

  // Default All history (null) surfaces open tasks from both 4 days ago and 17 days ago,
  // while still suppressing the task marked done on 2026-12-01.
  const allCandidates = extractRolloverCandidates(
    doc,
    { ...baseSettings, rolloverLookbackDays: null },
    [],
    TEST_REF_DATE
  );
  assert.deepEqual(
    allCandidates.map((c) => c.displayText),
    ['Weekly task from 4 days ago', 'Older task from 17 days ago']
  );

  // 1-day lookback cutoff (2026-12-01) excludes both 2026-11-28 and 2026-11-15.
  const oneDayCandidates = extractRolloverCandidates(
    doc,
    { ...baseSettings, rolloverLookbackDays: 1 },
    [],
    TEST_REF_DATE
  );
  assert.equal(oneDayCandidates.length, 0);

  // 7-day lookback cutoff (2026-11-25) includes 2026-11-28 and excludes 2026-11-15.
  const sevenDayCandidates = extractRolloverCandidates(
    doc,
    { ...baseSettings, rolloverLookbackDays: 7 },
    [],
    TEST_REF_DATE
  );
  assert.deepEqual(
    sevenDayCandidates.map((c) => c.displayText),
    ['Weekly task from 4 days ago']
  );

  // Batch rollover respects lookback window: 1-day skips 2026-11-28, while 7-day moves only it.
  const skippedBatch = rolloverUnfinishedDailyTasks(
    doc,
    { ...baseSettings, rolloverLookbackDays: 1 },
    TEST_REF_DATE
  );
  assert.equal(skippedBatch.movedCount, 0);

  const withinWindowBatch = rolloverUnfinishedDailyTasks(
    doc,
    { ...baseSettings, rolloverLookbackDays: 7 },
    TEST_REF_DATE
  );
  assert.equal(withinWindowBatch.movedCount, 1);
  assert.equal(withinWindowBatch.sourceHeadingTitle, '2026-11-28 Sat');
  assert.ok(
    withinWindowBatch.updatedContent
      .split('## 2026-12-01 Tue')[0]
      .includes('Weekly task from 4 days ago')
  );
});

test('dailyNotes computes heading checklist counts accurately and supports single-section inline rollover', () => {
  const settings = {
    ...DEFAULT_SETTINGS,
    dailyNotesDateFormat: 'YYYY-MM-DD ddd',
    dailyNotesInsertPosition: 'prepend' as const,
    dailyNotesStarterMode: 'bullet' as const,
    rolloverCheckboxStates: [' ', '>', '/'] as Array<' ' | '>' | '/'>,
    rolloverTargetStateMode: 'unchecked' as const,
  };

  // Start WITHOUT a Today heading so rollover must ensure Today automatically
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

  const rolled = rolloverSingleDailySectionToToday(
    contentWithoutToday,
    progress[0].lineIndex,
    settings,
    TEST_REF_DATE
  );
  assert.equal(rolled.movedCount, 1);
  assert.equal(rolled.sourceHeadingTitle, '2026-12-01 Tue');

  const todayPart = rolled.updatedContent.split('## 2026-12-01 Tue')[0];
  const restPart = rolled.updatedContent.split('## 2026-12-01 Tue')[1];
  assert.ok(todayPart.includes('## 2026-12-02 WED'));
  assert.ok(todayPart.includes('- [ ] Carry this task\n  - Subtask detail'));
  assert.equal(restPart.includes('Carry this task'), false);
  // Older 2026-11-29 section remained untouched
  assert.ok(restPart.includes('- [ ] Separate older section'));
});

test('ensureDailyHeadingForDate inserts missing dates chronologically matching journal order', () => {
  const settings = {
    ...DEFAULT_SETTINGS,
    dailyNotesDateFormat: 'YYYY-MM-DD ddd',
    dailyNotesInsertPosition: 'prepend' as const,
    dailyNotesStarterMode: 'bullet' as const,
    dailyNotesIncludeTimestamp: false,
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

test('rolloverSelectedDailyTasks shifts line indices accurately when Today is inserted below future dates', () => {
  const settings = {
    ...DEFAULT_SETTINGS,
    dailyNotesDateFormat: 'YYYY-MM-DD ddd',
    dailyNotesInsertPosition: 'prepend' as const,
    dailyNotesStarterMode: 'bullet' as const,
    dailyNotesIncludeTimestamp: false,
    rolloverCheckboxStates: [' ', '>', '/'] as Array<' ' | '>' | '/'>,
  };

  // TEST_REF_DATE is 2026-12-02 Wed; 2026-12-10 is future, 2026-12-01 is past
  const journalWithFuture = [
    '## 2026-12-10 Thu',
    '',
    '- Planned future item',
    '',
    '## 2026-12-01 Tue',
    '',
    '- [ ] Carry me into chronological Today',
    '',
  ].join('\n');

  const taskLineIndex = journalWithFuture
    .split('\n')
    .findIndex((l) => l.includes('Carry me into chronological Today'));
  assert.ok(taskLineIndex > 0);

  const result = rolloverSelectedDailyTasks(
    journalWithFuture,
    settings,
    [taskLineIndex],
    TEST_REF_DATE
  );

  assert.equal(result.movedCount, 1);
  assert.deepEqual(
    extractDailyDateHeadings(result.updatedContent, settings, TEST_REF_DATE).map((h) => h.isoDate),
    ['2026-12-10', '2026-12-02', '2026-12-01']
  );
  const betweenFutureAndYesterday = result.updatedContent
    .split('## 2026-12-02 WED')[1]
    .split('## 2026-12-01 Tue')[0];
  assert.ok(betweenFutureAndYesterday.includes('- [ ] Carry me into chronological Today'));
});

test('insertDailyNoteEntry preserves multi-line shared blocks cleanly under Today', () => {
  const settings = {
    ...DEFAULT_SETTINGS,
    dailyNotesDateFormat: 'YYYY-MM-DD ddd',
    dailyNotesInsertPosition: 'prepend' as const,
    dailyNotesStarterMode: 'bullet' as const,
    dailyNotesIncludeTimestamp: false,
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
    dailyNotesIncludeTimestamp: false,
  });
  assert.equal(createdEmpty.created, true);
  assert.equal(createdEmpty.updatedContent, '## 2026-12-02 WED\n');

  const createdAboveExisting = ensureDailyHeadingForDate(
    '## 2026-12-01 Tue\n\n- Yesterday item\n',
    '2026-12-02',
    {
      ...DEFAULT_SETTINGS,
      dailyNotesDateFormat: 'YYYY-MM-DD ddd',
      dailyNotesIncludeTimestamp: false,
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
  } finally {
    if (prevStorage) {
      Object.defineProperty(globalThis, 'localStorage', prevStorage);
    } else {
      delete (globalThis as { localStorage?: unknown }).localStorage;
    }
  }
});

test('rolloverMarkSourceDeferred marks non-preserved past items [>] while preserving [/], subtrees, and admonitions', () => {
  const settings = {
    ...DEFAULT_SETTINGS,
    dailyNotesDateFormat: 'YYYY-MM-DD ddd',
    dailyNotesInsertPosition: 'prepend' as const,
    dailyNotesStarterMode: 'none' as const,
    dailyNotesIncludeTimestamp: false,
    rolloverCheckboxStates: [' ', '>', '/', '<'] as Array<' ' | '>' | '/' | '<'>,
    rolloverPreserveStates: ['/'] as Array<'/'>,
    rolloverTargetStateMode: 'unchecked' as const,
    rolloverMarkSourceDeferred: true,
  };

  const doc = [
    '## 2026-12-01 Tue',
    '',
    '- [ ] ! Call client',
    '  - Keep this context note',
    '- [/] Draft proposal',
    '- [<] Book flights',
    '- [>] Already deferred item',
    '',
  ].join('\n');

  const candidates = extractRolloverCandidates(doc, settings, [], TEST_REF_DATE);
  assert.equal(candidates.length, 4);

  const rolled = rolloverSelectedDailyTasks(
    doc,
    settings,
    candidates.map((c) => c.lineIndex),
    TEST_REF_DATE
  );

  assert.equal(rolled.movedCount, 4);
  const [todaySection, pastSection] = rolled.updatedContent.split('## 2026-12-01 Tue');
  // Today receives clean unchecked copies (admonition preserved)
  assert.ok(todaySection.includes('- [ ] ! Call client'));
  assert.ok(todaySection.includes('  - Keep this context note'));
  assert.ok(todaySection.includes('- [ ] Draft proposal'));
  assert.ok(todaySection.includes('- [ ] Book flights'));
  assert.ok(todaySection.includes('- [ ] Already deferred item'));
  // Past day marks non-preserved items [>] and keeps [/] and context intact
  assert.ok(pastSection.includes('- [>] ! Call client'));
  assert.ok(pastSection.includes('  - Keep this context note'));
  assert.ok(pastSection.includes('- [/] Draft proposal'));
  assert.ok(pastSection.includes('- [>] Book flights'));
  assert.ok(pastSection.includes('- [>] Already deferred item'));

  // Re-running extraction suppresses all items now present in Today
  const remaining = extractRolloverCandidates(rolled.updatedContent, settings, [], TEST_REF_DATE);
  assert.equal(remaining.length, 0);

  // Under targetMode 'unchanged', Today still receives the ORIGINAL marker, not [>]
  const unchangedRolled = rolloverSelectedDailyTasks(
    doc,
    { ...settings, rolloverTargetStateMode: 'unchanged' as const },
    candidates.map((c) => c.lineIndex),
    TEST_REF_DATE
  );
  const [todayUnchanged, pastUnchanged] = unchangedRolled.updatedContent.split('## 2026-12-01 Tue');
  assert.ok(todayUnchanged.includes('- [ ] ! Call client'));
  assert.ok(todayUnchanged.includes('- [/] Draft proposal'));
  assert.ok(todayUnchanged.includes('- [<] Book flights'));
  assert.ok(pastUnchanged.includes('- [>] ! Call client'));
  assert.ok(pastUnchanged.includes('- [<] Book flights') === false);
  assert.ok(pastUnchanged.includes('- [>] Book flights'));
});

test('rolloverSingleDailySectionToToday and extractSelectedDailyTasksWithDates respect rolloverMarkSourceDeferred', () => {
  const settings = {
    ...DEFAULT_SETTINGS,
    dailyNotesDateFormat: 'YYYY-MM-DD ddd',
    dailyNotesInsertPosition: 'prepend' as const,
    dailyNotesStarterMode: 'none' as const,
    dailyNotesIncludeTimestamp: false,
    rolloverCheckboxStates: [' ', '>', '/'] as Array<' ' | '>' | '/'>,
    rolloverPreserveStates: ['/'] as Array<'/'>,
    rolloverMarkSourceDeferred: true,
  };

  const doc = ['## 2026-12-01 Tue', '', '- [ ] Send invoice', '- [/] Audit ledger', ''].join('\n');

  const inlineRes = rolloverSingleDailySectionToToday(doc, 0, settings, TEST_REF_DATE);
  assert.equal(inlineRes.movedCount, 2);
  const [todayPart, pastPart] = inlineRes.updatedContent.split('## 2026-12-01 Tue');
  assert.ok(todayPart.includes('- [ ] Send invoice'));
  assert.ok(todayPart.includes('- [ ] Audit ledger'));
  assert.ok(pastPart.includes('- [>] Send invoice'));
  assert.ok(pastPart.includes('- [/] Audit ledger'));

  // todo.txt rollover marks source [>] and returns signatures in preservedSignatures
  const todoRes = extractSelectedDailyTasksWithDates(doc, settings, [2, 3], TEST_REF_DATE);
  assert.equal(todoRes.tasks.length, 2);
  assert.equal(todoRes.preservedSignatures.length, 2);
  assert.ok(todoRes.updatedDailyContent.includes('- [>] Send invoice'));
  assert.ok(todoRes.updatedDailyContent.includes('- [/] Audit ledger'));

  // StorageService defaults rolloverMarkSourceDeferred to false and sanitizes truthy/non-bool values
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
    mockStore.set('notes_app_settings_v2', JSON.stringify({}));
    assert.equal(StorageService.loadSettings().rolloverMarkSourceDeferred, false);
    mockStore.set('notes_app_settings_v2', JSON.stringify({ rolloverMarkSourceDeferred: true }));
    assert.equal(StorageService.loadSettings().rolloverMarkSourceDeferred, true);
  } finally {
    if (prevStorage) {
      Object.defineProperty(globalThis, 'localStorage', prevStorage);
    } else {
      delete (globalThis as { localStorage?: unknown }).localStorage;
    }
  }
});

test('rollover outcome counts, formatRolloverOutcomeMessage, CRLF normalization, and subheading ISO date guard', () => {
  const baseSettings = {
    ...DEFAULT_SETTINGS,
    dailyNotesDateFormat: 'YYYY-MM-DD ddd',
    dailyNotesInsertPosition: 'prepend' as const,
    dailyNotesStarterMode: 'none' as const,
    dailyNotesIncludeTimestamp: false,
    rolloverCheckboxStates: [' ', '>', '/', '<'] as Array<' ' | '>' | '/' | '<'>,
  };

  // 1. Conflicting rolloverPreserveStates keeps past-day items unchanged and reports accurate counts
  const doc = ['## 2026-12-01 Tue', '', '- [ ] Task A', '- [/] Task B', '- [<] Task C', ''].join(
    '\n'
  );
  const keepAllSettings = {
    ...baseSettings,
    rolloverPreserveStates: [' ', '>', '/', '<'] as Array<' ' | '>' | '/' | '<'>,
    rolloverMarkSourceDeferred: false,
  };
  const keptRes = rolloverSelectedDailyTasks(doc, keepAllSettings, [2, 3, 4], TEST_REF_DATE);
  assert.equal(keptRes.movedCount, 3);
  assert.equal(keptRes.removedCount, 0);
  assert.equal(keptRes.deferredCount, 0);
  assert.equal(keptRes.keptCount, 3);
  assert.equal(
    formatRolloverOutcomeMessage('Today', keptRes),
    'Copied 3 tasks to Today (kept original states)'
  );
  const [, keptPast] = keptRes.updatedContent.split('## 2026-12-01 Tue');
  assert.ok(keptPast.includes('- [ ] Task A'));
  assert.ok(keptPast.includes('- [/] Task B'));
  assert.ok(keptPast.includes('- [<] Task C'));

  // 2. Mixed remove + keep counts with [/] preserved only
  const defaultPreserveSettings = {
    ...baseSettings,
    rolloverPreserveStates: ['/'] as Array<'/'>,
    rolloverMarkSourceDeferred: false,
  };
  const mixedRes = rolloverSelectedDailyTasks(
    doc,
    defaultPreserveSettings,
    [2, 3, 4],
    TEST_REF_DATE
  );
  assert.equal(mixedRes.movedCount, 3);
  assert.equal(mixedRes.removedCount, 2);
  assert.equal(mixedRes.deferredCount, 0);
  assert.equal(mixedRes.keptCount, 1);
  assert.equal(
    formatRolloverOutcomeMessage('Today', mixedRes),
    'Rolled 3 tasks to Today (2 removed, 1 kept)'
  );

  // 3. Deferred mode counts with [/] preserved
  const deferredSettings = {
    ...defaultPreserveSettings,
    rolloverMarkSourceDeferred: true,
  };
  const deferredRes = rolloverSelectedDailyTasks(doc, deferredSettings, [2, 3, 4], TEST_REF_DATE);
  assert.equal(deferredRes.movedCount, 3);
  assert.equal(deferredRes.removedCount, 0);
  assert.equal(deferredRes.deferredCount, 2);
  assert.equal(deferredRes.keptCount, 1);
  assert.equal(
    formatRolloverOutcomeMessage('todo.txt', deferredRes),
    'Rolled 3 tasks to todo.txt (2 marked [>], 1 kept)'
  );

  // 4. Zero-moved message
  assert.equal(
    formatRolloverOutcomeMessage('Today', {
      movedCount: 0,
      removedCount: 0,
      deferredCount: 0,
      keptCount: 0,
    }),
    'No matching tasks could be rolled over to Today'
  );

  // 5. CRLF (\r\n) line endings parse and roll over cleanly
  const crlfDoc = '## 2026-12-01 Tue\r\n\r\n- [ ] Windows task\r\n- [/] In progress\r\n';
  const crlfCandidates = extractRolloverCandidates(
    crlfDoc,
    defaultPreserveSettings,
    [],
    TEST_REF_DATE
  );
  assert.equal(crlfCandidates.length, 2);
  const crlfRes = rolloverSelectedDailyTasks(
    crlfDoc,
    defaultPreserveSettings,
    crlfCandidates.map((c) => c.lineIndex),
    TEST_REF_DATE
  );
  assert.equal(crlfRes.movedCount, 2);
  assert.equal(crlfRes.removedCount, 1);
  assert.equal(crlfRes.keptCount, 1);
  const [crlfToday, crlfPast] = crlfRes.updatedContent.split('## 2026-12-01 Tue');
  assert.ok(crlfToday.includes('- [ ] Windows task'));
  assert.ok(crlfToday.includes('- [ ] In progress'));
  assert.ok(!crlfPast.includes('- [ ] Windows task'));
  assert.ok(crlfPast.includes('- [/] In progress'));

  // 6. Subheading mentioning today's ISO date does not block creating Today heading
  const subDateDoc = [
    '## 2026-12-01 Tue',
    '',
    '### Notes 2026-12-02',
    '- [ ] Follow up tomorrow',
    '',
  ].join('\n');
  const subDateRes = rolloverSingleDailySectionToToday(
    subDateDoc,
    0,
    defaultPreserveSettings,
    TEST_REF_DATE
  );
  assert.equal(subDateRes.movedCount, 1);
  assert.equal(subDateRes.removedCount, 1);
  assert.ok(subDateRes.updatedContent.includes('## 2026-12-02 WED'));
  const [subToday, subPast] = subDateRes.updatedContent.split('## 2026-12-01 Tue');
  assert.ok(subToday.includes('- [ ] Follow up tomorrow'));
  assert.ok(!subPast.includes('- [ ] Follow up tomorrow'));
});

test('computeDailyDateHeadingProgress hides Roll for ignored, copied, or out-of-lookback tasks while keeping counts', () => {
  const settings = {
    ...DEFAULT_SETTINGS,
    dailyNotesDateFormat: 'YYYY-MM-DD ddd',
    rolloverCheckboxStates: [' ', '>', '/'] as Array<' ' | '>' | '/'>,
    rolloverLookbackDays: 3,
    ignoredRolloverTasks: ['ignored task'],
  };

  const doc = [
    '## 2026-12-02 WED',
    '- [ ] Already copied',
    '',
    '## 2026-12-01 Tue',
    '- [x] Done item',
    '- [ ] Already copied',
    '- [>] Ignored task',
    '- [ ] Still eligible',
    '',
    '## 2026-11-20 Fri',
    '- [ ] Outside lookback',
    '',
  ].join('\n');

  const progress = computeDailyDateHeadingProgress(doc, settings, TEST_REF_DATE);
  const dec01 = progress.find((p) => p.isoDate === '2026-12-01');
  const nov20 = progress.find((p) => p.isoDate === '2026-11-20');

  assert.ok(dec01);
  assert.equal(dec01.completedCount, 1);
  assert.equal(dec01.totalCount, 4);
  assert.deepEqual(dec01.rolloverLineIndices, [7]);

  assert.ok(nov20);
  assert.equal(nov20.completedCount, 0);
  assert.equal(nov20.totalCount, 1);
  assert.deepEqual(nov20.rolloverLineIndices, []);

  // Once the last eligible item on Dec 01 is ignored (e.g. after rolling to todo.txt), Roll hides immediately
  const updatedProgress = computeDailyDateHeadingProgress(
    doc,
    {
      ...settings,
      ignoredRolloverTasks: ['ignored task', 'still eligible'],
    },
    TEST_REF_DATE
  );
  const dec01After = updatedProgress.find((p) => p.isoDate === '2026-12-01');
  assert.ok(dec01After);
  assert.equal(dec01After.completedCount, 1);
  assert.equal(dec01After.totalCount, 4);
  assert.deepEqual(dec01After.rolloverLineIndices, []);
});

test('extractPreviousDayOpenItems includes [ ], [/], and [>] regardless of rolloverCheckboxStates and orders newest first', () => {
  const settings = {
    ...DEFAULT_SETTINGS,
    dailyNotesDateFormat: 'YYYY-MM-DD ddd',
    // Narrow modal rollover states should NOT hide [/] or [>] on the Today tab Previous Days section
    rolloverCheckboxStates: [' '] as Array<' ' | '>' | '/'>,
    rolloverLookbackDays: 5,
    ignoredRolloverTasks: ['ignored item'],
  };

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

  const items = extractPreviousDayOpenItems(
    doc,
    settings,
    settings.ignoredRolloverTasks,
    TEST_REF_DATE
  );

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

test('updatePreviousDayItemStatus defers [ ] on past day, preserves [/] and [>], adds Today copy for x//-, and keeps Deferred past-day only', () => {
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

  // 2) Deferred on [/] is a safe no-op (leaves [/] unchanged, adds nothing to Today)
  const deferInProgress = updatePreviousDayItemStatus(pastOnlyDoc, 2, '>', settings, TEST_REF_DATE);
  assert.equal(deferInProgress.changed, false);
  assert.equal(deferInProgress.reason, 'deferred-noop');
  assert.equal(deferInProgress.updatedContent, pastOnlyDoc);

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

  // 5) extractReviewableDailyItems includes [ ], [/], [>], and [<] with alreadyInTodo flag
  const dedup = new Set(['file taxes']);
  const reviewItems = extractReviewableDailyItems(doc, settings, TEST_REF_DATE, dedup);
  assert.equal(reviewItems.length, 4);
  const scheduled = reviewItems.find((i) => i.marker === '<');
  assert.ok(scheduled);
  assert.equal(scheduled.alreadyInTodo, true);

  // 6) batchUpdatePreviousDayItemStatus defers only [ ] when target is '>'
  const batchDefer = batchUpdatePreviousDayItemStatus(doc, [1, 2, 3], '>', settings, TEST_REF_DATE);
  assert.equal(batchDefer.changed, true);
  assert.equal(batchDefer.updatedCount, 1);
  assert.equal(batchDefer.deferredPastCount, 1);
  assert.equal(batchDefer.skippedCount, 2);
  assert.ok(batchDefer.updatedContent.includes('- [>] Call dentist'));
  assert.ok(batchDefer.updatedContent.includes('- [/] Draft spec'));
  assert.ok(!batchDefer.updatedContent.includes('2026-12-02'));

  // 7) batchUpdatePreviousDayItemStatus atomically marks multiple items Done in Today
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
