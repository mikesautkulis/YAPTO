import test from 'node:test';
import assert from 'node:assert/strict';
import { AppSettings } from '../types';
import {
  adjustReminderTimingInContent,
  computePostponedByOffsetTarget,
  computePostponedReminderTarget,
  normalizeTagInputList,
  updateDailyChecklistLineInContent,
  updateReminderLineInContent,
  updateTodoLineFields,
  updateTodoLineInContent,
} from './todayInlineEdit';

const baseSettings = {
  dailyNotesDateFormat: 'YYYY-MM-DD ddd',
  dailyNotesHeadingLevel: 2,
  dailyNotesSortOrder: 'newest-first',
  dailyNotesNewEntryStarter: 'empty',
  dailyNotesStarterText: '',
  dailyNotesTemplatePath: '',
} as unknown as AppSettings;

const refDate = new Date(2026, 11, 19, 9, 0, 0); // 2026-12-19 local

test('normalizeTagInputList strips duplicate prefixes, splits spaces/commas, and deduplicates case-insensitively', () => {
  assert.deepEqual(normalizeTagInputList('++Work, work  @Ops, +ops, Launch', '+'), [
    'Work',
    'Ops',
    'Launch',
  ]);
  assert.deepEqual(normalizeTagInputList('@@phone, Phone  +home email', '@'), [
    'phone',
    'home',
    'email',
  ]);
  assert.deepEqual(normalizeTagInputList('   ,  +  @  ', '+'), []);
});

test('updateTodoLineFields preserves creation date, rec:, h:1, and canonical token order', () => {
  const raw =
    '  (B) 2026-12-01 Renew domain +infra @admin due:2026-12-19 t:2026-12-15 rec:+1y h:1 pri:A';
  const result = updateTodoLineFields(raw, {
    title: 'Renew SSL certificate +security @ops due:2026-01-01',
    priority: 'a',
    dueDate: '2026-12-22',
    thresholdDate: '2026-12-20',
    projects: ['infra'],
    contexts: ['admin'],
  });

  assert.equal(result.error, undefined);
  assert.equal(result.changed, true);
  assert.equal(
    result.line,
    '  (A) 2026-12-01 Renew SSL certificate @admin @ops +infra +security due:2026-12-22 t:2026-12-20 rec:+1y h:1 pri:A'
  );
});

test('updateTodoLineFields validates empty title, bad dates, and bad priority', () => {
  const raw = '(C) Buy milk';
  assert.equal(
    updateTodoLineFields(raw, {
      title: '   ',
      priority: 'C',
      dueDate: null,
      thresholdDate: null,
      projects: [],
      contexts: [],
    }).error,
    'Task text cannot be empty.'
  );
  assert.equal(
    updateTodoLineFields(raw, {
      title: '+onlytag @onlyctx',
      priority: 'C',
      dueDate: null,
      thresholdDate: null,
      projects: [],
      contexts: [],
    }).error,
    'Task text cannot be empty.'
  );
  assert.equal(
    updateTodoLineFields(raw, {
      title: 'Buy milk',
      priority: 'C',
      dueDate: '2026-99-99',
      thresholdDate: null,
      projects: [],
      contexts: [],
    }).error,
    'Invalid due date.'
  );
  assert.equal(
    updateTodoLineFields(raw, {
      title: 'Buy milk',
      priority: 'C',
      dueDate: null,
      thresholdDate: 'bad-date',
      projects: [],
      contexts: [],
    }).error,
    'Invalid threshold date.'
  );
  assert.equal(
    updateTodoLineFields(raw, {
      title: 'Buy milk',
      priority: '1',
      dueDate: null,
      thresholdDate: null,
      projects: [],
      contexts: [],
    }).error,
    'Priority must be A–Z.'
  );
});

test('updateTodoLineInContent preserves CRLF and rejects stale expectedRawLine', () => {
  const content = '(A) Task one\r\n(B) 2026-12-10 Task two due:2026-12-19\r\n';
  const stale = updateTodoLineInContent(content, 2, '(B) Different line', {
    title: 'Updated',
    priority: 'B',
    dueDate: '2026-12-20',
    thresholdDate: null,
    projects: [],
    contexts: [],
  });
  assert.equal(stale.changed, false);
  assert.ok(stale.error?.includes('changed in todo.txt'));

  const ok = updateTodoLineInContent(content, 2, '(B) 2026-12-10 Task two due:2026-12-19', {
    title: 'Task two updated',
    priority: null,
    dueDate: '2026-12-21',
    thresholdDate: null,
    projects: ['home'],
    contexts: ['calls'],
  });
  assert.equal(ok.error, undefined);
  assert.equal(ok.changed, true);
  assert.equal(
    ok.updatedContent,
    '(A) Task one\r\n2026-12-10 Task two updated @calls +home due:2026-12-21\r\n'
  );
});

test('updateReminderLineInContent omits date on same-day section, emits @YYYYMMDD cross-day, deduplicates offsets, and validates end > start', () => {
  const content = '## 2026-12-19 Sat\r\n\r\n  @20261219 09:00 -15m Standup\r\n';

  const sameDay = updateReminderLineInContent(
    content,
    2,
    '  @20261219 09:00 -15m Standup',
    {
      title: 'Team standup',
      targetDateIso: '2026-12-19',
      startTime24: '09:30',
      endTime24: '10:00',
      offsets: ['-15m', '-15M', '-1h', '+15m', '-', '+', 'invalid'],
    },
    baseSettings,
    refDate
  );
  assert.equal(sameDay.error, undefined);
  assert.equal(sameDay.changed, true);
  assert.equal(
    sameDay.updatedContent,
    '## 2026-12-19 Sat\r\n\r\n  @09:30-10:00 -15m -1h +15m Team standup\r\n'
  );

  const crossDay = updateReminderLineInContent(
    content,
    2,
    '  @20261219 09:00 -15m Standup',
    {
      title: 'Moved standup',
      targetDateIso: '2026-12-21',
      startTime24: '14:00',
      endTime24: null,
      offsets: ['-30m', '-0m'],
    },
    baseSettings,
    refDate
  );
  assert.equal(crossDay.error, undefined);
  assert.equal(crossDay.changed, true);
  assert.equal(
    crossDay.updatedContent,
    '## 2026-12-19 Sat\r\n\r\n  @20261221 14:00 -30m -0m Moved standup\r\n'
  );

  const badRange = updateReminderLineInContent(
    content,
    2,
    '  @20261219 09:00 -15m Standup',
    {
      title: 'Standup',
      targetDateIso: '2026-12-19',
      startTime24: '10:00',
      endTime24: '09:30',
      offsets: [],
    },
    baseSettings,
    refDate
  );
  assert.equal(badRange.error, 'End time must be after start time.');

  const emptyTitle = updateReminderLineInContent(
    content,
    2,
    '  @20261219 09:00 -15m Standup',
    {
      title: '   ',
      targetDateIso: '2026-12-19',
      startTime24: '10:00',
      endTime24: null,
      offsets: [],
    },
    baseSettings,
    refDate
  );
  assert.equal(emptyTitle.error, 'Reminder text cannot be empty.');

  const stale = updateReminderLineInContent(
    content,
    2,
    '  @09:00 Wrong',
    {
      title: 'Standup',
      targetDateIso: '2026-12-19',
      startTime24: '10:00',
      endTime24: null,
      offsets: [],
    },
    baseSettings,
    refDate
  );
  assert.equal(stale.changed, false);
  assert.ok(stale.error?.includes('changed in Daily Notes'));
});

test('updateDailyChecklistLineInContent updates state, admonition, and body in place and preserves CRLF', () => {
  const content = '## 2026-12-19 Sat\r\n\r\n- [ ] Draft **plan**\r\n';
  const res = updateDailyChecklistLineInContent(
    content,
    2,
    '- [ ] Draft **plan**',
    {
      body: 'Draft **final plan** #work',
      marker: '/',
      admonitionSymbol: '!',
      targetIsoDate: '2026-12-19',
    },
    baseSettings,
    refDate
  );
  assert.equal(res.error, undefined);
  assert.equal(res.changed, true);
  assert.equal(res.movedToDateIso, null);
  assert.equal(
    res.updatedContent,
    '## 2026-12-19 Sat\r\n\r\n- [/] ! Draft **final plan** #work\r\n'
  );

  const stale = updateDailyChecklistLineInContent(
    content,
    2,
    '- [ ] Something else',
    {
      body: 'Updated',
      marker: 'x',
      admonitionSymbol: null,
      targetIsoDate: '2026-12-19',
    },
    baseSettings,
    refDate
  );
  assert.equal(stale.changed, false);
  assert.ok(stale.error?.includes('changed in Daily Notes'));
});

test('updateDailyChecklistLineInContent moves item to existing matching ### subheading or creates missing target day heading chronologically', () => {
  const withTargetDay = [
    '## 2026-12-20 Sun',
    '',
    '### Errands',
    '',
    '- [ ] Buy tape',
    '',
    '## 2026-12-19 Sat',
    '',
    '### Errands',
    '',
    '- [ ] Return package',
    '- [ ] Drop off mail',
    '',
  ].join('\r\n');

  const movedExisting = updateDailyChecklistLineInContent(
    withTargetDay,
    10,
    '- [ ] Return package',
    {
      body: 'Return package to post office',
      marker: '>',
      admonitionSymbol: '*',
      targetIsoDate: '2026-12-20',
    },
    baseSettings,
    refDate
  );

  assert.equal(movedExisting.error, undefined);
  assert.equal(movedExisting.changed, true);
  assert.equal(movedExisting.movedToDateIso, '2026-12-20');
  assert.ok(movedExisting.updatedContent.includes('\r\n'));
  const existingLines = movedExisting.updatedContent.split('\r\n');
  assert.ok(!existingLines.includes('- [ ] Return package'));
  const sunIdx = existingLines.indexOf('## 2026-12-20 Sun');
  const satIdx = existingLines.indexOf('## 2026-12-19 Sat');
  const movedIdx = existingLines.indexOf('- [>] * Return package to post office');
  assert.ok(sunIdx < movedIdx && movedIdx < satIdx);

  const missingTarget = ['## 2026-12-19 Sat', '', '### Focus', '', '- [ ] Write tests', ''].join(
    '\n'
  );

  const movedNewDay = updateDailyChecklistLineInContent(
    missingTarget,
    4,
    '- [ ] Write tests',
    {
      body: 'Write unit tests',
      marker: ' ',
      admonitionSymbol: null,
      targetIsoDate: '2026-12-22',
    },
    baseSettings,
    refDate
  );

  assert.equal(movedNewDay.error, undefined);
  assert.equal(movedNewDay.changed, true);
  assert.equal(movedNewDay.movedToDateIso, '2026-12-22');
  const newDayLines = movedNewDay.updatedContent.split('\n');
  const tueIdx = newDayLines.findIndex((l) => l.startsWith('## 2026-12-22'));
  const oldSatIdx = newDayLines.findIndex((l) => l.startsWith('## 2026-12-19'));
  const focusSubIdx = newDayLines.indexOf('### Focus');
  const itemIdx = newDayLines.indexOf('- [ ] Write unit tests');
  assert.ok(tueIdx !== -1 && tueIdx < oldSatIdx);
  assert.ok(tueIdx < focusSubIdx && focusSubIdx < itemIdx && itemIdx < oldSatIdx);
});

test('computePostponedReminderTarget shifts upcoming and overdue reminders visibly, preserving duration and crossing midnight cleanly', () => {
  // Upcoming reminder shifts from its scheduled time (+5m mirrored preset & +15m)
  const upcoming5 = computePostponedReminderTarget(
    { targetDateIso: '2026-12-19', hours24: 10, minutes: 0 },
    '5m',
    refDate // 09:00
  );
  assert.equal(upcoming5.targetDateIso, '2026-12-19');
  assert.equal(upcoming5.startTime24, '10:05');
  assert.equal(upcoming5.previewLabel, '10:05 AM');

  const upcoming15 = computePostponedReminderTarget(
    { targetDateIso: '2026-12-19', hours24: 10, minutes: 0 },
    '15m',
    refDate // 09:00
  );
  assert.equal(upcoming15.targetDateIso, '2026-12-19');
  assert.equal(upcoming15.startTime24, '10:15');
  assert.equal(upcoming15.previewLabel, '10:15 AM');

  // Past-due reminder postpones from current minute (09:00) so +15m fires at 09:15
  const overdue15 = computePostponedReminderTarget(
    { targetDateIso: '2026-12-19', hours24: 8, minutes: 10 },
    '15m',
    refDate // 09:00
  );
  assert.equal(overdue15.targetDateIso, '2026-12-19');
  assert.equal(overdue15.startTime24, '09:15');

  // Preserves time-range duration when postponing
  const ranged = computePostponedReminderTarget(
    { targetDateIso: '2026-12-19', hours24: 14, minutes: 0, endTime24: '14:45' },
    '30m',
    refDate
  );
  assert.equal(ranged.startTime24, '14:30');
  assert.equal(ranged.endTime24, '15:15');

  // Late-night postpone crosses midnight into next day with Tomorrow preview
  const lateNight = new Date(2026, 11, 19, 23, 40, 0);
  const crossMidnight = computePostponedReminderTarget(
    { targetDateIso: '2026-12-19', hours24: 23, minutes: 50 },
    '15m',
    lateNight
  );
  assert.equal(crossMidnight.targetDateIso, '2026-12-20');
  assert.equal(crossMidnight.startTime24, '00:05');
  assert.equal(crossMidnight.previewLabel, 'Tomorrow 12:05 AM');

  // Tomorrow preset keeps original clock on next day
  const tomorrow = computePostponedReminderTarget(
    { targetDateIso: '2026-12-19', hours24: 8, minutes: 30 },
    'tomorrow',
    refDate
  );
  assert.equal(tomorrow.targetDateIso, '2026-12-20');
  assert.equal(tomorrow.startTime24, '08:30');
  assert.equal(tomorrow.previewLabel, 'Tomorrow 8:30 AM');

  // Custom offset helper shifts m/h/d accurately, preserves range duration, and rejects invalid amounts
  const custom45m = computePostponedByOffsetTarget(
    { targetDateIso: '2026-12-19', hours24: 10, minutes: 0, endTime24: '10:30' },
    45,
    'm',
    refDate // 09:00
  );
  assert.ok(custom45m);
  assert.equal(custom45m.targetDateIso, '2026-12-19');
  assert.equal(custom45m.startTime24, '10:45');
  assert.equal(custom45m.endTime24, '11:15');
  assert.equal(custom45m.previewLabel, '10:45 AM');

  const overdue2h = computePostponedByOffsetTarget(
    { targetDateIso: '2026-12-19', hours24: 8, minutes: 10 },
    2,
    'h',
    refDate // 09:00 -> anchors from 09:00 -> 11:00
  );
  assert.ok(overdue2h);
  assert.equal(overdue2h.targetDateIso, '2026-12-19');
  assert.equal(overdue2h.startTime24, '11:00');
  assert.equal(overdue2h.previewLabel, '11:00 AM');

  const custom2d = computePostponedByOffsetTarget(
    { targetDateIso: '2026-12-19', hours24: 7, minutes: 15 },
    2,
    'd',
    refDate
  );
  assert.ok(custom2d);
  assert.equal(custom2d.targetDateIso, '2026-12-21');
  assert.equal(custom2d.startTime24, '07:15');
  assert.equal(custom2d.previewLabel, 'Dec 21 7:15 AM');

  for (const badAmount of [0, -5, 1000, 1.5]) {
    assert.equal(
      computePostponedByOffsetTarget(
        { targetDateIso: '2026-12-19', hours24: 9, minutes: 0 },
        badAmount,
        'm',
        refDate
      ),
      null
    );
  }
});

test('adjustReminderTimingInContent toggles early alerts, clears them, postpones @time/@YYYYMMDD visibly with CRLF & indent preservation, and guards stale lines', () => {
  const crlfDoc = '## 2026-12-19 Sat\r\n\r\n  @1300 +15m Call Sam\r\n@23:50 Sleep\r\n';

  // Toggle -15m and -1h advance presets cleanly ahead of existing +15m token
  const add15 = adjustReminderTimingInContent(
    crlfDoc,
    2,
    '  @1300 +15m Call Sam',
    { kind: 'toggle-offset', token: '-15m' },
    baseSettings,
    refDate
  );
  assert.equal(add15.error, undefined);
  assert.equal(add15.action, 'added');
  assert.equal(
    add15.updatedContent,
    '## 2026-12-19 Sat\r\n\r\n  @1300 -15m +15m Call Sam\r\n@23:50 Sleep\r\n'
  );

  const add1h = adjustReminderTimingInContent(
    add15.updatedContent,
    2,
    '  @1300 -15m +15m Call Sam',
    { kind: 'toggle-offset', token: '-1h' },
    baseSettings,
    refDate
  );
  assert.equal(
    add1h.updatedContent,
    '## 2026-12-19 Sat\r\n\r\n  @1300 -15m -1h +15m Call Sam\r\n@23:50 Sleep\r\n'
  );

  // Clear removes only advance (-) tokens cleanly while keeping +15m and CRLF intact
  const cleared = adjustReminderTimingInContent(
    add1h.updatedContent,
    2,
    '  @1300 -15m -1h +15m Call Sam',
    { kind: 'clear-offsets' },
    baseSettings,
    refDate
  );
  assert.equal(cleared.action, 'cleared');
  assert.equal(cleared.updatedContent, crlfDoc);

  // Postpone same-day rewrites @1300 -> @14:00 while preserving -15m offsets & indent
  const withMinus = '## 2026-12-19 Sat\r\n\r\n  @1300 -15m Call Sam\r\n@23:50 Sleep\r\n';
  const postponed1h = adjustReminderTimingInContent(
    withMinus,
    2,
    '  @1300 -15m Call Sam',
    { kind: 'postpone', preset: '1h' },
    baseSettings,
    refDate
  );
  assert.equal(postponed1h.action, 'postponed');
  assert.equal(
    postponed1h.updatedContent,
    '## 2026-12-19 Sat\r\n\r\n  @14:00 -15m Call Sam\r\n@23:50 Sleep\r\n'
  );

  // Postpone crossing midnight adds explicit @YYYYMMDD
  const postponedMidnight = adjustReminderTimingInContent(
    postponed1h.updatedContent,
    3,
    '@23:50 Sleep',
    { kind: 'postpone', preset: '15m' },
    baseSettings,
    new Date(2026, 11, 19, 23, 40, 0)
  );
  assert.equal(postponedMidnight.action, 'postponed');
  assert.equal(
    postponedMidnight.updatedContent,
    '## 2026-12-19 Sat\r\n\r\n  @14:00 -15m Call Sam\r\n@20261220 00:05 Sleep\r\n'
  );

  // Custom -45m early alert toggles cleanly while custom postpone-offset shifts @time/@YYYYMMDD with CRLF preserved
  const customEarly = adjustReminderTimingInContent(
    postponedMidnight.updatedContent,
    2,
    '  @14:00 -15m Call Sam',
    { kind: 'toggle-offset', token: '-45m' },
    baseSettings,
    refDate
  );
  assert.equal(customEarly.action, 'added');
  assert.equal(customEarly.changed, true);
  assert.equal(
    customEarly.updatedContent,
    '## 2026-12-19 Sat\r\n\r\n  @14:00 -15m -45m Call Sam\r\n@20261220 00:05 Sleep\r\n'
  );

  const customPostponedHours = adjustReminderTimingInContent(
    customEarly.updatedContent,
    2,
    '  @14:00 -15m -45m Call Sam',
    { kind: 'postpone-offset', amount: 2, unit: 'h' },
    baseSettings,
    refDate
  );
  assert.equal(customPostponedHours.action, 'postponed');
  assert.equal(customPostponedHours.changed, true);
  assert.equal(
    customPostponedHours.updatedContent,
    '## 2026-12-19 Sat\r\n\r\n  @16:00 -15m -45m Call Sam\r\n@20261220 00:05 Sleep\r\n'
  );

  const customPostponedDays = adjustReminderTimingInContent(
    customPostponedHours.updatedContent,
    2,
    '  @16:00 -15m -45m Call Sam',
    { kind: 'postpone-offset', amount: 2, unit: 'd' },
    baseSettings,
    refDate
  );
  assert.equal(customPostponedDays.action, 'postponed');
  assert.equal(customPostponedDays.changed, true);
  assert.equal(
    customPostponedDays.updatedContent,
    '## 2026-12-19 Sat\r\n\r\n  @20261221 16:00 -15m -45m Call Sam\r\n@20261220 00:05 Sleep\r\n'
  );

  const invalidPostpone = adjustReminderTimingInContent(
    customPostponedDays.updatedContent,
    2,
    '  @20261221 16:00 -15m -45m Call Sam',
    { kind: 'postpone-offset', amount: 0, unit: 'm' },
    baseSettings,
    refDate
  );
  assert.equal(invalidPostpone.changed, false);
  assert.equal(invalidPostpone.action, 'none');
  assert.ok(invalidPostpone.error?.includes('between 1 and 999'));

  // Stale expected line safely fails
  const stale = adjustReminderTimingInContent(
    crlfDoc,
    2,
    '  @1400 Changed line',
    { kind: 'postpone', preset: '15m' },
    baseSettings,
    refDate
  );
  assert.equal(stale.changed, false);
  assert.equal(stale.action, 'none');
  assert.ok(stale.error?.includes('changed in Daily Notes'));
});
