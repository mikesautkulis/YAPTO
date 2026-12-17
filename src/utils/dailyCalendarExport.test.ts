import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildNativeInsertCalendarPayload,
  parseDailyNoteSelectionToDraftEvent,
  parseTodoLinesToDraftEvent,
} from './dailyCalendarExport';

const SAMPLE_DAILY_DOC = [
  '## 2026-11-22 SUN',
  '',
  '- [ ] ! @1:00PM Daily check-in and agenda review',
  '- [ ] 09:30–10:15 Architecture sync',
  '- [All day] Team Offsite',
  '- [x] @1500 Completed retrospective',
  '- Follow up with design team',
  '  - Share updated mockups',
  '  - Confirm timeline',
  '',
  '## 2026-11-21 SAT',
  '',
  '- 2026 Goals review',
].join('\n');

test('parses single reminder line under daily heading into pre-filled event', () => {
  const line = '- [ ] ! @1:00PM Daily check-in and agenda review';
  const draft = parseDailyNoteSelectionToDraftEvent(SAMPLE_DAILY_DOC, line, 2);

  assert.equal(draft.title, 'Daily check-in and agenda review');
  assert.equal(draft.dateIso, '2026-11-22');
  assert.equal(draft.startTime24, '13:00');
  assert.equal(draft.endTime24, '14:00');
  assert.equal(draft.isAllDay, false);
  assert.equal(draft.hasDetectedTime, true);
  assert.equal(draft.hasDetectedDate, true);
  assert.equal(draft.description, '');
});

test('parses explicit time range without @ prefix and strips checkbox', () => {
  const line = '- [ ] 09:30–10:15 Architecture sync';
  const draft = parseDailyNoteSelectionToDraftEvent(SAMPLE_DAILY_DOC, line, 3);

  assert.equal(draft.title, 'Architecture sync');
  assert.equal(draft.dateIso, '2026-11-22');
  assert.equal(draft.startTime24, '09:30');
  assert.equal(draft.endTime24, '10:15');
  assert.equal(draft.isAllDay, false);
  assert.equal(draft.hasDetectedTime, true);
});

test('parses [All day] event marker and completed [x] @time lines', () => {
  const allDayDraft = parseDailyNoteSelectionToDraftEvent(
    SAMPLE_DAILY_DOC,
    '- [All day] Team Offsite',
    4
  );
  assert.equal(allDayDraft.title, 'Team Offsite');
  assert.equal(allDayDraft.isAllDay, true);
  assert.equal(allDayDraft.dateIso, '2026-11-22');

  const completedDraft = parseDailyNoteSelectionToDraftEvent(
    SAMPLE_DAILY_DOC,
    '- [x] @1500 Completed retrospective',
    5
  );
  assert.equal(completedDraft.title, 'Completed retrospective');
  assert.equal(completedDraft.startTime24, '15:00');
  assert.equal(completedDraft.endTime24, '16:00');
});

test('maps multi-line selection to first line title and remaining lines description', () => {
  const selection = [
    '- Follow up with design team',
    '  - Share updated mockups',
    '  - Confirm timeline',
  ].join('\n');

  const draft = parseDailyNoteSelectionToDraftEvent(SAMPLE_DAILY_DOC, selection, 6);
  assert.equal(draft.title, 'Follow up with design team');
  assert.equal(draft.description, '- Share updated mockups\n  - Confirm timeline');
  assert.equal(draft.dateIso, '2026-11-22');
  assert.equal(draft.hasDetectedTime, false);
  assert.equal(draft.startTime24, '09:00');
  assert.equal(draft.endTime24, '10:00');
});

test('does not misparse leading 4-digit year as 24-hour time when un-prefixed', () => {
  const draft = parseDailyNoteSelectionToDraftEvent(SAMPLE_DAILY_DOC, '- 2026 Goals review', 12);
  assert.equal(draft.title, '2026 Goals review');
  assert.equal(draft.dateIso, '2026-11-21');
  assert.equal(draft.hasDetectedTime, false);
});

test('builds UTC midnight bounds for all-day Android CalendarContract intent', () => {
  const payload = buildNativeInsertCalendarPayload({
    title: 'Team Offsite',
    dateIso: '2026-11-22',
    isAllDay: true,
    startTime24: '09:00',
    endTime24: '10:00',
    location: 'Main Hall',
    description: 'Bring badges',
    hasDetectedTime: false,
    hasDetectedDate: true,
  });

  assert.equal(payload.isAllDay, true);
  assert.equal(payload.startMs, Date.UTC(2026, 10, 22, 0, 0, 0, 0));
  assert.equal(payload.endMs, Date.UTC(2026, 10, 23, 0, 0, 0, 0));
  assert.equal(payload.location, 'Main Hall');
  assert.equal(payload.description, 'Bring badges');
});

test('parseTodoLinesToDraftEvent strips todo.txt syntax cleanly and prioritizes due: over t:', () => {
  const refDate = new Date(2026, 10, 22, 10, 0, 0);
  const draft = parseTodoLinesToDraftEvent(
    ['(A) 2026-11-20 Call dentist +personal @phone due:2026-11-28 t:2026-11-25 rec:+1m h:1'],
    undefined,
    refDate
  );

  assert.equal(draft.title, 'Call dentist');
  assert.equal(draft.dateIso, '2026-11-28');
  assert.equal(draft.hasDetectedDate, true);
  assert.equal(draft.hasDetectedTime, false);
  assert.equal(draft.description, '');
});

test('parseTodoLinesToDraftEvent uses t: date when due: is absent and preserves @time tokens', () => {
  const refDate = new Date(2026, 10, 22, 10, 0, 0);
  const draft = parseTodoLinesToDraftEvent(
    ['(B) 2026-11-21 @1:30PM Architecture walkthrough +work @office t:2026-11-26 pri:B'],
    undefined,
    refDate
  );

  assert.equal(draft.title, 'Architecture walkthrough');
  assert.equal(draft.dateIso, '2026-11-26');
  assert.equal(draft.startTime24, '13:30');
  assert.equal(draft.endTime24, '14:30');
  assert.equal(draft.hasDetectedTime, true);
  assert.equal(draft.hasDetectedDate, true);
});

test('parseTodoLinesToDraftEvent strips completed prefix, falls back to Today, and keeps extra lines in description', () => {
  const refDate = new Date(2026, 10, 22, 10, 0, 0);
  const draft = parseTodoLinesToDraftEvent(
    [
      'x 2026-11-21 2026-11-18 Submit expense report +finance @work status:done',
      '(B) Attach receipts for hotel and flight @work',
    ],
    undefined,
    refDate
  );

  assert.equal(draft.title, 'Submit expense report');
  assert.equal(draft.dateIso, '2026-11-22');
  assert.equal(draft.hasDetectedDate, false);
  assert.equal(draft.description, '(B) Attach receipts for hotel and flight @work');
});

test('parseDailyNoteSelectionToDraftEvent strips lead-time offset tokens from event titles', () => {
  const doc = ['## 2026-11-22 SUN', '', '@09:00-10:00 -1h -15m -0m Design review'].join('\n');
  const draft = parseDailyNoteSelectionToDraftEvent(
    doc,
    '@09:00-10:00 -1h -15m -0m Design review',
    2
  );

  assert.equal(draft.title, 'Design review');
  assert.equal(draft.dateIso, '2026-11-22');
  assert.equal(draft.startTime24, '09:00');
  assert.equal(draft.endTime24, '10:00');
  assert.equal(draft.hasDetectedTime, true);
});
