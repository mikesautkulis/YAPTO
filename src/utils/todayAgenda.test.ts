import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTodayAgenda,
  shouldShowTodayCalendarSection,
  toggleDailyChecklistMarkerAtLine,
} from './todayAgenda';

const BASE_SETTINGS = {
  dailyNotesDateFormat: 'YYYY-MM-DD ddd',
  showHiddenTasks: false,
  hideSomedayZTasks: true,
};

test('buildTodayAgenda aggregates overdue, due today, and threshold today todo tasks cleanly', () => {
  const refDate = new Date(2026, 11, 13, 10, 0, 0); // 2026-12-13 Sun
  const todoContent = [
    '(A) 2026-12-01 Renew passport +admin @gov due:2026-12-11 rec:+1y',
    '(B) 2026-12-10 Submit quarterly report +work due:2026-12-13',
    '(C) 2026-12-12 Draft blog outline +writing t:2026-12-13',
    '(Z) 2026-12-01 Someday read book',
    '(Z) 2026-12-12 Someday deadline +personal due:2026-12-13',
    '2026-12-12 Secret task h:1 due:2026-12-13',
    '2026-12-12 Future task due:2026-12-20',
    'x 2026-12-13 Finished earlier today +work',
    'x 2026-12-12 Finished yesterday',
    'x 2026-12-13 Cancelled item status:cancelled due:2026-12-13',
  ].join('\n');

  const doneContent =
    'x 2026-12-13 Archived task from today +ops pri:A\nx 2026-12-10 Old archive\n';

  const agenda = buildTodayAgenda(todoContent, doneContent, '', BASE_SETTINGS, {
    referenceDate: refDate,
  });

  assert.equal(agenda.todayIso, '2026-12-13');
  assert.equal(agenda.overdueTasks.length, 1);
  assert.equal(agenda.overdueTasks[0].title, 'Renew passport');
  assert.equal(agenda.overdueTasks[0].overdueDays, 2);
  assert.equal(agenda.overdueTasks[0].priority, 'A');
  assert.equal(agenda.overdueTasks[0].recurrence, '+1y');
  assert.deepEqual(agenda.overdueTasks[0].projects, ['admin']);
  assert.deepEqual(agenda.overdueTasks[0].contexts, ['gov']);

  // Due today + threshold today + (Z) with explicit due date today; hides (Z) without due & h:1
  assert.equal(agenda.todayTasks.length, 3);
  assert.equal(agenda.todayTasks[0].title, 'Submit quarterly report');
  assert.equal(agenda.todayTasks[0].isDueToday, true);
  assert.equal(agenda.todayTasks[1].title, 'Someday deadline');
  assert.equal(agenda.todayTasks[1].isDueToday, true);
  assert.equal(agenda.todayTasks[2].title, 'Draft blog outline');
  assert.equal(agenda.todayTasks[2].isThresholdToday, true);

  // Completed today merges todo.txt + done.txt completions matching 2026-12-13, excluding cancelled
  assert.equal(agenda.completedTasks.length, 2);
  assert.equal(agenda.completedTasks[0].source, 'todo');
  assert.equal(agenda.completedTasks[1].source, 'done');
});

test('buildTodayAgenda includes hidden tasks when showHiddenTasks is enabled', () => {
  const refDate = new Date(2026, 11, 13, 9, 0, 0);
  const todoContent = '2026-12-12 Secret task h:1 due:2026-12-13\n';

  const agenda = buildTodayAgenda(
    todoContent,
    '',
    '',
    { ...BASE_SETTINGS, showHiddenTasks: true },
    { referenceDate: refDate }
  );

  assert.equal(agenda.todayTasks.length, 1);
  assert.equal(agenda.todayTasks[0].title, 'Secret task');
});

test('buildTodayAgenda extracts Today Daily Notes checklist items, subheadings, reminders, and snoozes', () => {
  const refDate = new Date(2026, 11, 13, 14, 0, 0); // 2:00 PM
  const dailyContent = [
    '## 2026-12-13 Sun',
    '',
    '### Morning Focus',
    '- [ ] ! Review PRs',
    '- [x] Checked item',
    '- [-] Cancelled daily item',
    '@0900 Standup meeting',
    '@15:30 Dentist appointment',
    '```md',
    '- [ ] Should ignore fenced checkbox',
    '@1600 Should ignore fenced reminder',
    '```',
    '',
    '## 2026-12-12 Sat',
    '',
    '- [ ] Yesterday unfinished',
    '@20261213 1800 Explicit today reminder from yesterday note',
  ].join('\n');

  const baseAgenda = buildTodayAgenda('', '', dailyContent, BASE_SETTINGS, {
    referenceDate: refDate,
  });

  assert.equal(baseAgenda.hasTodayDailySection, true);
  assert.equal(baseAgenda.todayDailyHeadingLineIndex, 0);

  assert.equal(baseAgenda.dailyChecklist.length, 1);
  assert.equal(baseAgenda.dailyChecklist[0].body, 'Review PRs');
  assert.equal(baseAgenda.dailyChecklist[0].admonitionSymbol, '!');
  assert.equal(baseAgenda.dailyChecklist[0].subheading, 'Morning Focus');

  assert.equal(baseAgenda.completedChecklist.length, 1);
  assert.equal(baseAgenda.completedChecklist[0].body, 'Checked item');

  assert.equal(baseAgenda.reminders.length, 3);
  assert.equal(baseAgenda.reminders[0].title, 'Standup meeting');
  assert.equal(baseAgenda.reminders[0].isPastDue, true);
  assert.equal(baseAgenda.reminders[1].title, 'Dentist appointment');
  assert.equal(baseAgenda.reminders[1].isPastDue, false);
  assert.equal(baseAgenda.reminders[2].title, 'Explicit today reminder from yesterday note');
  assert.equal(baseAgenda.reminders[2].hasExplicitDate, true);

  // Verify snooze reschedules sorting & snooze flag
  const snoozedAgenda = buildTodayAgenda('', '', dailyContent, BASE_SETTINGS, {
    referenceDate: refDate,
    snoozeMap: {
      [baseAgenda.reminders[0].dedupeKey]: {
        snoozeUntilMs: new Date(2026, 11, 13, 19, 0, 0).getTime(),
      },
    },
  });

  assert.equal(snoozedAgenda.reminders[2].title, 'Standup meeting');
  assert.equal(snoozedAgenda.reminders[2].isSnoozed, true);
  assert.equal(snoozedAgenda.reminders[2].isPastDue, false);
});

test('toggleDailyChecklistMarkerAtLine toggles checkboxes and restores completed @time reminders', () => {
  const refDate = new Date(2026, 11, 13, 10, 0, 0);
  const content = '## 2026-12-13 Sun\n\n- [ ] Write docs\n- [x] @1300 Call Alice\n';

  const checkResult = toggleDailyChecklistMarkerAtLine(content, 2, BASE_SETTINGS, refDate);
  assert.equal(checkResult.changed, true);
  assert.equal(checkResult.nextIsDone, true);
  assert.equal(
    checkResult.updatedContent,
    '## 2026-12-13 Sun\n\n- [x] Write docs\n- [x] @1300 Call Alice\n'
  );

  const reopenReminder = toggleDailyChecklistMarkerAtLine(
    checkResult.updatedContent,
    3,
    BASE_SETTINGS,
    refDate
  );
  assert.equal(reopenReminder.changed, true);
  assert.equal(reopenReminder.nextIsDone, false);
  assert.equal(
    reopenReminder.updatedContent,
    '## 2026-12-13 Sun\n\n- [x] Write docs\n@1300 Call Alice\n'
  );
});

test('buildTodayAgenda exposes displayTimeRange and offsetLabels while keeping one row per reminder line', () => {
  const refDate = new Date(2026, 11, 13, 8, 30, 0);
  const dailyContent = [
    '## 2026-12-13 Sun',
    '',
    '@09:00-10:30 -1h -15m Design review',
    '@14:00 -0m Solo focus',
  ].join('\n');

  const agenda = buildTodayAgenda('', '', dailyContent, BASE_SETTINGS, {
    referenceDate: refDate,
  });

  assert.equal(agenda.reminders.length, 2);
  assert.equal(agenda.reminders[0].title, 'Design review');
  assert.equal(agenda.reminders[0].displayTimeRange, '9:00 AM–10:30 AM');
  assert.deepEqual(agenda.reminders[0].offsetLabels, ['-1h', '-15m']);

  assert.equal(agenda.reminders[1].title, 'Solo focus');
  assert.equal(agenda.reminders[1].displayTimeRange, '2:00 PM');
  assert.deepEqual(agenda.reminders[1].offsetLabels, []);
});

test('shouldShowTodayCalendarSection hides unpopulated or disconnected Calendar boxes until relevant', () => {
  const base = {
    visibleEventCount: 0,
    hasConnectedCalendarSource: false,
    hasHiddenByFilter: false,
    calendarStatus: 'ready' as const,
  };

  assert.equal(shouldShowTodayCalendarSection(base), false);
  assert.equal(
    shouldShowTodayCalendarSection({ ...base, hasConnectedCalendarSource: true }),
    false
  );
  assert.equal(
    shouldShowTodayCalendarSection({
      ...base,
      hasConnectedCalendarSource: true,
      calendarStatus: 'loading',
    }),
    false
  );
  assert.equal(shouldShowTodayCalendarSection({ ...base, visibleEventCount: 1 }), true);
  assert.equal(
    shouldShowTodayCalendarSection({
      ...base,
      hasConnectedCalendarSource: true,
      calendarStatus: 'error',
    }),
    true
  );
  assert.equal(
    shouldShowTodayCalendarSection({
      ...base,
      hasConnectedCalendarSource: true,
      hasHiddenByFilter: true,
    }),
    true
  );
});
