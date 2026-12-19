import test from 'node:test';
import assert from 'node:assert/strict';
import { AppSettings } from '../types';
import {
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
      offsets: ['-15m', '-15M', '-1h', '-', 'invalid'],
    },
    baseSettings,
    refDate
  );
  assert.equal(sameDay.error, undefined);
  assert.equal(sameDay.changed, true);
  assert.equal(
    sameDay.updatedContent,
    '## 2026-12-19 Sat\r\n\r\n  @09:30-10:00 -15m -1h Team standup\r\n'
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
