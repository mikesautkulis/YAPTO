import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSevenDayPlanningStrip,
  buildTodayAgenda,
  reorderDailyChecklistItemWithinSubheading,
  shouldShowTodayCalendarSection,
  toggleDailyChecklistMarkerAtLine,
} from './todayAgenda';
import { updateTodoLineInContent } from './todayInlineEdit';
import { DEFAULT_TODAY_SECTION_ORDER, normalizeTodaySectionOrder } from './todaySections';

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
    '@09:00-10:30 -1h -15m +15m Design review',
    '@14:00 -0m Solo focus',
  ].join('\n');

  const agenda = buildTodayAgenda('', '', dailyContent, BASE_SETTINGS, {
    referenceDate: refDate,
  });

  assert.equal(agenda.reminders.length, 2);
  assert.equal(agenda.reminders[0].title, 'Design review');
  assert.equal(agenda.reminders[0].displayTimeRange, '9:00 AM–10:30 AM');
  assert.deepEqual(agenda.reminders[0].offsetLabels, ['-1h', '-15m', '+15m']);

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

test('buildTodayAgenda supports 3D/7D horizons and anchor date navigation while anchoring overdue to real today', () => {
  const refDate = new Date(2026, 11, 13, 9, 0, 0); // 2026-12-13 Sun
  const todoContent = [
    '(A) 2026-12-01 Overdue task due:2026-12-10',
    '2026-12-12 Today task due:2026-12-13',
    '2026-12-12 Tomorrow due due:2026-12-14',
    '2026-12-12 Day 3 threshold t:2026-12-15',
    '2026-12-12 Day 6 due due:2026-12-18',
    '2026-12-12 Outside week due:2026-12-22',
  ].join('\n');

  const dailyContent = [
    '## 2026-12-13 Sun',
    '- [ ] Today check',
    '@1000 Today reminder',
    '',
    '## 2026-12-14 Mon',
    '- [ ] Tomorrow check',
    '@1400 Tomorrow reminder',
  ].join('\n');

  const threeDay = buildTodayAgenda(todoContent, '', dailyContent, BASE_SETTINGS, {
    referenceDate: refDate,
    horizonDays: 3,
  });

  assert.equal(threeDay.horizonDays, 3);
  assert.equal(threeDay.realTodayIso, '2026-12-13');
  assert.equal(threeDay.anchorIso, '2026-12-13');
  assert.equal(threeDay.isViewingRealToday, true);
  assert.equal(threeDay.days.length, 3);
  assert.equal(threeDay.overdueTasks.length, 1);

  assert.equal(threeDay.days[0].isoDate, '2026-12-13');
  assert.equal(threeDay.days[0].tasks.length, 1);
  assert.equal(threeDay.days[0].dailyChecklist.length, 1);
  assert.equal(threeDay.days[0].dailyChecklist[0].dayIsoDate, '2026-12-13');
  assert.equal(threeDay.days[0].reminders.length, 1);

  assert.equal(threeDay.days[1].isoDate, '2026-12-14');
  assert.equal(threeDay.days[1].tasks[0].title, 'Tomorrow due');
  assert.equal(threeDay.days[1].dailyChecklist[0].body, 'Tomorrow check');
  assert.equal(threeDay.days[1].reminders[0].title, 'Tomorrow reminder');

  assert.equal(threeDay.days[2].isoDate, '2026-12-15');
  assert.equal(threeDay.days[2].tasks[0].title, 'Day 3 threshold');

  // Navigating to a future anchor hides real-today overdue tasks
  const futureWeek = buildTodayAgenda(todoContent, '', dailyContent, BASE_SETTINGS, {
    referenceDate: refDate,
    anchorIsoDate: '2026-12-16',
    horizonDays: 7,
  });

  assert.equal(futureWeek.isViewingRealToday, false);
  assert.equal(futureWeek.overdueTasks.length, 0);
  assert.equal(futureWeek.days.length, 7);
  const day18 = futureWeek.days.find((d) => d.isoDate === '2026-12-18');
  assert.ok(day18);
  assert.equal(day18.tasks[0].title, 'Day 6 due');
  const day22 = futureWeek.days.find((d) => d.isoDate === '2026-12-22');
  assert.ok(day22);
  assert.equal(day22.tasks[0].title, 'Outside week');
});

test('reorderDailyChecklistItemWithinSubheading reorders within same subheading, preserves CRLF, and blocks cross-subheading/cross-day moves', () => {
  const refDate = new Date(2026, 11, 13, 9, 0, 0);
  const crlfDoc = [
    '## 2026-12-13 Sun',
    '### Morning',
    '- [ ] First',
    '- [/] Second',
    '- [>] Third',
    '- [x] Done item',
    '### Afternoon',
    '- [ ] Other group',
    '## 2026-12-14 Mon',
    '### Morning',
    '- [ ] Next day item',
  ].join('\r\n');

  // Move First (line 2) down to Third (line 4)
  const movedDown = reorderDailyChecklistItemWithinSubheading(
    crlfDoc,
    2,
    4,
    BASE_SETTINGS,
    refDate
  );
  assert.equal(movedDown.changed, true);
  assert.ok(movedDown.updatedContent.includes('\r\n'));
  assert.deepEqual(movedDown.updatedContent.split('\r\n').slice(2, 5), [
    '- [/] Second',
    '- [>] Third',
    '- [ ] First',
  ]);

  // Move Third (line 3 in updated) up to Second (line 2 in updated)
  const movedUp = reorderDailyChecklistItemWithinSubheading(
    movedDown.updatedContent,
    3,
    2,
    BASE_SETTINGS,
    refDate
  );
  assert.equal(movedUp.changed, true);
  assert.deepEqual(movedUp.updatedContent.split('\r\n').slice(2, 5), [
    '- [>] Third',
    '- [/] Second',
    '- [ ] First',
  ]);

  // Cross-subheading blocked
  const crossSub = reorderDailyChecklistItemWithinSubheading(crlfDoc, 2, 7, BASE_SETTINGS, refDate);
  assert.equal(crossSub.changed, false);
  assert.equal(crossSub.updatedContent, crlfDoc);

  // Cross-day blocked (even with identical subheading name)
  const crossDay = reorderDailyChecklistItemWithinSubheading(
    crlfDoc,
    2,
    10,
    BASE_SETTINGS,
    refDate
  );
  assert.equal(crossDay.changed, false);
  assert.equal(crossDay.updatedContent, crlfDoc);

  // Completed item blocked
  const withDone = reorderDailyChecklistItemWithinSubheading(crlfDoc, 2, 5, BASE_SETTINGS, refDate);
  assert.equal(withDone.changed, false);
});

test('buildTodayAgenda extracts unprioritized Inbox tasks deduplicated against Overdue and visible day buckets', () => {
  const refDate = new Date(2026, 11, 13, 10, 0, 0); // 2026-12-13 Sun
  const todoContent = [
    '2026-12-12 Unprioritized overdue task due:2026-12-11',
    '2026-12-13 Unprioritized due today due:2026-12-13',
    '2026-12-13 Unprioritized threshold tomorrow t:2026-12-14',
    '(A) 2026-12-13 Prioritized undated task +work',
    '2026-12-13 Pure inbox capture @errands',
    '2026-12-13 Secret inbox task h:1',
    '2026-12-13 Future unprioritized task due:2026-12-25',
    'x 2026-12-13 Completed unprioritized task',
    '2026-12-13 Cancelled unprioritized task status:cancelled',
  ].join('\n');

  // In 1D mode, threshold tomorrow (2026-12-14) is outside visible horizon -> stays in Inbox
  const agenda1d = buildTodayAgenda(todoContent, '', '', BASE_SETTINGS, {
    referenceDate: refDate,
    horizonDays: 1,
  });
  assert.deepEqual(
    agenda1d.inboxTasks.map((t) => t.title),
    ['Unprioritized threshold tomorrow', 'Pure inbox capture', 'Future unprioritized task']
  );

  // Hidden inbox item surfaces only when showHiddenTasks is enabled
  const agendaHiddenVisible = buildTodayAgenda(
    todoContent,
    '',
    '',
    { ...BASE_SETTINGS, showHiddenTasks: true },
    { referenceDate: refDate, horizonDays: 3 }
  );
  // In 3D mode, 2026-12-14 is placed in tomorrow's day bucket so it is omitted from Inbox
  assert.deepEqual(
    agendaHiddenVisible.inboxTasks.map((t) => t.title),
    ['Pure inbox capture', 'Secret inbox task', 'Future unprioritized task']
  );
});

test('normalizeTodaySectionOrder deduplicates valid section IDs and appends missing defaults', () => {
  assert.deepEqual(normalizeTodaySectionOrder(undefined), DEFAULT_TODAY_SECTION_ORDER);
  assert.deepEqual(
    normalizeTodaySectionOrder(['inbox', 'overdue', 'invalid-key', 'inbox', 'calendar']),
    ['inbox', 'overdue', 'calendar', 'reminders', 'checklist', 'due', 'previousDays']
  );
});

test('buildSevenDayPlanningStrip counts 7-day workloads, anchors within real week, and updates on reschedule', () => {
  const refDate = new Date(2026, 11, 13, 10, 0, 0); // 2026-12-13 Sun
  const todoContent = [
    '(A) 2026-12-01 Overdue item due:2026-12-11',
    '(B) 2026-12-13 Due today +work due:2026-12-13',
    '(C) 2026-12-13 Start and due same day t:2026-12-15 due:2026-12-15',
    '2026-12-13 Future start item t:2026-12-17',
    '2026-12-13 Undated inbox item',
  ].join('\n');
  const dailyContent = [
    '## 2026-12-13 Sun',
    '- [ ] Daily focus item',
    '@1500 Call Alice',
    '',
    '## 2026-12-15 Tue',
    '- [ ] Check staging deploy',
  ].join('\n');

  // Selecting Dec 15 within [Dec 13..Dec 19] keeps strip anchored on Dec 13 while marking Dec 15 selected
  const strip = buildSevenDayPlanningStrip(todoContent, '', dailyContent, BASE_SETTINGS, {
    referenceDate: refDate,
    anchorIsoDate: '2026-12-15',
  });

  assert.equal(strip.stripStartIso, '2026-12-13');
  assert.equal(strip.days.length, 7);

  // Day 0 (2026-12-13): 1 overdue + 1 due + 1 reminder + 1 checklist = 4
  assert.equal(strip.days[0].isoDate, '2026-12-13');
  assert.equal(strip.days[0].isRealToday, true);
  assert.equal(strip.days[0].isSelectedAnchor, false);
  assert.equal(strip.days[0].overdueCount, 1);
  assert.equal(strip.days[0].dueCount, 1);
  assert.equal(strip.days[0].reminderCount, 1);
  assert.equal(strip.days[0].checklistCount, 1);
  assert.equal(strip.days[0].totalActiveCount, 4);

  // Day 2 (2026-12-15): 1 task counted once in dueCount (due & t same day) + 1 checklist = 2
  assert.equal(strip.days[2].isoDate, '2026-12-15');
  assert.equal(strip.days[2].isSelectedAnchor, true);
  assert.equal(strip.days[2].dueCount, 1);
  assert.equal(strip.days[2].thresholdCount, 0);
  assert.equal(strip.days[2].checklistCount, 1);
  assert.equal(strip.days[2].totalActiveCount, 2);

  // Day 4 (2026-12-17): 1 threshold task
  assert.equal(strip.days[4].thresholdCount, 1);
  assert.equal(strip.days[4].totalActiveCount, 1);

  // Rescheduling line 2 from Dec 13 -> Dec 16 updates strip counts immediately
  const rawLine2 = todoContent.split('\n')[1];
  const rescheduled = updateTodoLineInContent(todoContent, 2, rawLine2, {
    title: 'Due today',
    priority: 'B',
    dueDate: '2026-12-16',
    thresholdDate: null,
    projects: ['work'],
    contexts: [],
  });
  assert.equal(rescheduled.changed, true);

  const afterStrip = buildSevenDayPlanningStrip(
    rescheduled.updatedContent,
    '',
    dailyContent,
    BASE_SETTINGS,
    {
      referenceDate: refDate,
      anchorIsoDate: '2026-12-13',
    }
  );
  assert.equal(afterStrip.days[0].dueCount, 0);
  assert.equal(afterStrip.days[0].totalActiveCount, 3);
  assert.equal(afterStrip.days[3].isoDate, '2026-12-16');
  assert.equal(afterStrip.days[3].dueCount, 1);
  assert.equal(afterStrip.days[3].totalActiveCount, 1);

  // Stepping outside [Dec 13..Dec 19] shifts stripStartIso to anchorIsoDate
  const futureStrip = buildSevenDayPlanningStrip(todoContent, '', dailyContent, BASE_SETTINGS, {
    referenceDate: refDate,
    anchorIsoDate: '2026-12-22',
  });
  assert.equal(futureStrip.stripStartIso, '2026-12-22');
  assert.equal(futureStrip.days[0].isoDate, '2026-12-22');
  assert.equal(futureStrip.days[0].isSelectedAnchor, true);
});
