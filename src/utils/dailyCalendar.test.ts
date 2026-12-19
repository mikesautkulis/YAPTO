import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_SETTINGS } from '../services/storageService';
import { parseIcsCalendar, getIcsEventsForIsoDate } from './icsParser';
import {
  analyzeCalendarFilterState,
  formatCalendarEventLine,
  formatCalendarEventToTodoLine,
  normalizeDailyCalendarLineStyle,
  normalizeDailyCalendarReminderOffset,
  spliceCalendarEventsIntoDailyNote,
  sortCalendarEvents,
} from './dailyCalendar';
import { parseDailyNoteReminders } from './dailyReminders';

test('icsParser parses folded lines, escapes, VALARM blocks, and multi-day exclusive VALUE=DATE spans', () => {
  const sampleIcs = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'X-WR-CALNAME:Team\\, Work',
    'BEGIN:VEVENT',
    'UID:allday-offsite',
    'SUMMARY:Winter Offsite\\, Day 1',
    'DTSTART;VALUE=DATE:20261202',
    'DTEND;VALUE=DATE:20261204',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'DESCRIPTION:Alarm should not override event',
    'TRIGGER:-PT15M',
    'END:VALARM',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'UID:cancelled-ev',
    'SUMMARY:Cancelled Sync',
    'STATUS:CANCELLED',
    'DTSTART;VALUE=DATE:20261202',
    'DTEND;VALUE=DATE:20261203',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'UID:folded-meeting',
    'SUMMARY:Architecture Review ',
    ' & Roadmap',
    'LOCATION:Room 4B\\, West Wing',
    'DTSTART:20261202T093000',
    'DTEND:20261202T101500',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const parsed = parseIcsCalendar(sampleIcs, { fileName: 'work.ics' });
  assert.equal(parsed.calendar.name, 'Team, Work');
  assert.equal(parsed.events.length, 2);

  // Dec 1: outside range
  assert.equal(getIcsEventsForIsoDate([parsed], '2026-12-01').length, 0);

  // Dec 2: includes both all-day and timed meeting
  const dec2 = sortCalendarEvents(getIcsEventsForIsoDate([parsed], '2026-12-02'));
  assert.equal(dec2.length, 2);
  assert.equal(dec2[0].isAllDay, true);
  assert.equal(dec2[0].title, 'Winter Offsite, Day 1');
  assert.equal(dec2[1].isAllDay, false);
  assert.equal(dec2[1].title, 'Architecture Review & Roadmap');
  assert.equal(dec2[1].location, 'Room 4B, West Wing');

  // Dec 3: multi-day all-day event continues through Dec 3
  const dec3 = getIcsEventsForIsoDate([parsed], '2026-12-03');
  assert.equal(dec3.length, 1);
  assert.equal(dec3[0].isAllDay, true);

  // Dec 4: exclusive DTEND means Dec 4 is excluded (preventing off-by-one spillover)
  const dec4 = getIcsEventsForIsoDate([parsed], '2026-12-04');
  assert.equal(dec4.length, 0);
});

test('icsParser expands WEEKLY RRULE with EXDATE exclusions accurately', () => {
  const recurringIcs = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'BEGIN:VEVENT',
    'UID:weekly-standup',
    'SUMMARY:Weekly Sync',
    'DTSTART:20261130T090000',
    'DURATION:PT30M',
    'RRULE:FREQ=WEEKLY;BYDAY=MO,WE;COUNT=4',
    'EXDATE:20261202T090000',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const parsed = parseIcsCalendar(recurringIcs, { fileName: 'team.ics' });
  // Nov 30 (Mon) -> #1 included
  assert.equal(getIcsEventsForIsoDate([parsed], '2026-11-30').length, 1);
  // Dec 2 (Wed) -> excluded by EXDATE
  assert.equal(getIcsEventsForIsoDate([parsed], '2026-12-02').length, 0);
  // Dec 7 (Mon) -> #3 included
  assert.equal(getIcsEventsForIsoDate([parsed], '2026-12-07').length, 1);
  // Dec 9 (Wed) -> #4 included (final COUNT=4 occurrence)
  assert.equal(getIcsEventsForIsoDate([parsed], '2026-12-09').length, 1);
  // Dec 14 (Mon) -> beyond COUNT=4
  assert.equal(getIcsEventsForIsoDate([parsed], '2026-12-14').length, 0);
});

test('dailyCalendar formats lines for @time reminders, skips alarms on all-day/plain lines, and sanitizes newlines', () => {
  const timedEvent = {
    id: 'ev1',
    eventId: 'ev1',
    calendarId: 'work',
    calendarName: 'Work',
    title: 'Design\nReview\r\nMeeting',
    startMs: new Date(2026, 11, 2, 9, 30, 0).getTime(),
    endMs: new Date(2026, 11, 2, 10, 15, 0).getTime(),
    isAllDay: false,
    location: 'Room\n201',
    source: 'ics' as const,
  };

  const allDayEvent = {
    id: 'ev2',
    eventId: 'ev2',
    calendarId: 'holidays',
    calendarName: 'Holidays',
    title: 'Company Holiday',
    startMs: new Date(2026, 11, 2, 0, 0, 0).getTime(),
    endMs: new Date(2026, 11, 3, 0, 0, 0).getTime(),
    isAllDay: true,
    source: 'ics' as const,
  };

  const reminderSettings = {
    ...DEFAULT_SETTINGS,
    dailyCalendarLineStyle: 'reminder' as const,
    dailyCalendarDefaultReminderOffset: '-15m',
    dailyCalendarTimeStyle: '24h' as const,
    dailyCalendarIncludeEndTime: true,
    dailyCalendarIncludeLocation: true,
    dailyCalendarIncludeCalendarName: true,
  };

  const timedLine = formatCalendarEventLine(timedEvent, reminderSettings);
  assert.equal(timedLine, '@09:30-10:15 -15m Design Review Meeting (Room 201) [Work]');

  const allDayLine = formatCalendarEventLine(allDayEvent, reminderSettings);
  assert.equal(allDayLine, '- [All day] Company Holiday [Holidays]');

  const plainLine = formatCalendarEventLine(timedEvent, {
    ...reminderSettings,
    dailyCalendarLineStyle: 'plain-bullet',
    dailyCalendarIncludeLocation: false,
    dailyCalendarIncludeCalendarName: false,
  });
  assert.equal(plainLine, '- 09:30-10:15 Design Review Meeting');

  const plainAllDayLine = formatCalendarEventLine(allDayEvent, {
    ...reminderSettings,
    dailyCalendarLineStyle: 'plain-bullet',
  });
  assert.equal(plainAllDayLine, '- [All day] Company Holiday [Holidays]');

  const doc = `## 2026-12-02 WED\n\n${allDayLine}\n${timedLine}\n${plainLine}\n`;
  const reminders = parseDailyNoteReminders(doc, reminderSettings, new Date(2026, 11, 2, 8, 0, 0));
  assert.equal(reminders.length, 1);
  assert.equal(reminders[0].time24, '09:30');
  assert.equal(reminders[0].endTime24, '10:15');
  assert.deepEqual(
    reminders[0].offsets.map((o) => o.rawToken),
    ['-15m']
  );
  assert.equal(reminders[0].title, 'Design Review Meeting (Room 201) [Work]');

  assert.equal(normalizeDailyCalendarLineStyle('reminder-bullet'), 'reminder');
  assert.equal(normalizeDailyCalendarLineStyle('reminder-checkbox'), 'reminder');
  assert.equal(normalizeDailyCalendarLineStyle('plain-bullet'), 'plain-bullet');
  assert.equal(normalizeDailyCalendarReminderOffset(' -1H '), '-1h');
  assert.equal(normalizeDailyCalendarReminderOffset('invalid'), '');
  assert.equal(normalizeDailyCalendarReminderOffset('-'), '');

  const twelveHourLine = formatCalendarEventLine(timedEvent, {
    ...DEFAULT_SETTINGS,
    dailyCalendarLineStyle: 'reminder',
    dailyCalendarTimeStyle: '12h',
    dailyCalendarIncludeEndTime: true,
  });
  assert.equal(twelveHourLine, '@9:30AM-10:15AM Design Review Meeting');
});

test('spliceCalendarEventsIntoDailyNote creates sections, uses subheadings, replaces empty starters, and deduplicates', () => {
  const settings = {
    ...DEFAULT_SETTINGS,
    dailyNotesDateFormat: 'YYYY-MM-DD ddd',
    dailyNotesStarterMode: 'bullet' as const,
    dailyCalendarLineStyle: 'reminder' as const,
    dailyCalendarTimeStyle: '24h' as const,
    dailyCalendarIncludeEndTime: true,
    dailyCalendarSubheading: '### Schedule',
  };

  const events = [
    {
      id: '1',
      eventId: '1',
      calendarId: 'cal',
      calendarName: 'Work',
      title: 'Standup',
      startMs: new Date(2026, 11, 2, 9, 0, 0).getTime(),
      endMs: new Date(2026, 11, 2, 9, 15, 0).getTime(),
      isAllDay: false,
      source: 'ics' as const,
    },
    {
      id: '2',
      eventId: '2',
      calendarId: 'cal',
      calendarName: 'Personal',
      title: 'Out of Office',
      startMs: new Date(2026, 11, 2, 0, 0, 0).getTime(),
      endMs: new Date(2026, 11, 3, 0, 0, 0).getTime(),
      isAllDay: true,
      source: 'ics' as const,
    },
  ];

  // Initial empty daily-notes.md creates heading, removes empty '-' starter, adds subheading + sorted events
  const first = spliceCalendarEventsIntoDailyNote('', '2026-12-02', events, settings);
  assert.equal(first.addedCount, 2);
  assert.equal(first.createdHeading, true);
  assert.equal(
    first.updatedContent,
    [
      '## 2026-12-02 WED',
      '',
      '### Schedule',
      '',
      '- [All day] Out of Office',
      '',
      '@09:00-09:15 Standup',
      '',
    ].join('\n')
  );

  // Re-importing same events + 1 new event (even with a default offset added) skips duplicates cleanly
  const second = spliceCalendarEventsIntoDailyNote(
    first.updatedContent,
    '2026-12-02',
    [
      ...events,
      {
        id: '3',
        eventId: '3',
        calendarId: 'cal',
        calendarName: 'Work',
        title: 'Retrospective',
        startMs: new Date(2026, 11, 2, 15, 0, 0).getTime(),
        endMs: new Date(2026, 11, 2, 16, 0, 0).getTime(),
        isAllDay: false,
        source: 'ics' as const,
      },
    ],
    {
      ...settings,
      dailyCalendarDefaultReminderOffset: '-15m',
    }
  );

  assert.equal(second.addedCount, 1);
  assert.equal(second.skippedCount, 2);
  assert.equal(second.createdHeading, false);
  assert.equal(
    second.updatedContent,
    [
      '## 2026-12-02 WED',
      '',
      '### Schedule',
      '',
      '- [All day] Out of Office',
      '',
      '@09:00-09:15 Standup',
      '@15:00-16:00 -15m Retrospective',
      '',
    ].join('\n')
  );

  // Re-importing an already-offset line without default offset still deduplicates cleanly
  const third = spliceCalendarEventsIntoDailyNote(
    second.updatedContent,
    '2026-12-02',
    [
      {
        id: '3',
        eventId: '3',
        calendarId: 'cal',
        calendarName: 'Work',
        title: 'Retrospective',
        startMs: new Date(2026, 11, 2, 15, 0, 0).getTime(),
        endMs: new Date(2026, 11, 2, 16, 0, 0).getTime(),
        isAllDay: false,
        source: 'ics' as const,
      },
    ],
    settings
  );
  assert.equal(third.addedCount, 0);
  assert.equal(third.skippedCount, 1);
});

test('analyzeCalendarFilterState reports excluded calendars, hidden all-day events, and all-excluded state', () => {
  const calendars = [
    { id: '1', name: 'Personal', source: 'android' as const },
    { id: '2', name: 'Work', source: 'android' as const },
    { id: '3', name: 'Holidays', source: 'android' as const },
  ];
  const rawEvents = [
    {
      id: 'ev-work',
      eventId: 'ev-work',
      calendarId: '2',
      calendarName: 'Work',
      title: 'Sprint Sync',
      startMs: new Date(2026, 11, 6, 10, 0, 0).getTime(),
      endMs: new Date(2026, 11, 6, 11, 0, 0).getTime(),
      isAllDay: false,
      source: 'android' as const,
    },
    {
      id: 'ev-holiday',
      eventId: 'ev-holiday',
      calendarId: '3',
      calendarName: 'Holidays',
      title: 'Company Day',
      startMs: new Date(2026, 11, 6, 0, 0, 0).getTime(),
      endMs: new Date(2026, 11, 7, 0, 0, 0).getTime(),
      isAllDay: true,
      source: 'android' as const,
    },
    {
      id: 'ev-personal-allday',
      eventId: 'ev-personal-allday',
      calendarId: '1',
      calendarName: 'Personal',
      title: 'Family Brunch',
      startMs: new Date(2026, 11, 6, 0, 0, 0).getTime(),
      endMs: new Date(2026, 11, 7, 0, 0, 0).getTime(),
      isAllDay: true,
      source: 'android' as const,
    },
  ];

  const byCalendarOnly = analyzeCalendarFilterState(
    rawEvents,
    calendars,
    new Set(['2', '3']),
    true
  );
  assert.equal(byCalendarOnly.hiddenByCalendarCount, 2);
  assert.equal(byCalendarOnly.hiddenByAllDayCount, 0);
  assert.deepEqual(byCalendarOnly.hiddenCalendarIds, ['2', '3']);
  assert.deepEqual(byCalendarOnly.hiddenCalendarNames, ['Work', 'Holidays']);
  assert.equal(byCalendarOnly.allCalendarsExcluded, false);
  assert.equal(byCalendarOnly.enabledCalendarCount, 1);

  const byAllDayOnly = analyzeCalendarFilterState(rawEvents, calendars, new Set(), false);
  assert.equal(byAllDayOnly.hiddenByCalendarCount, 0);
  assert.equal(byAllDayOnly.hiddenByAllDayCount, 2);
  assert.deepEqual(byAllDayOnly.hiddenCalendarIds, []);
  assert.equal(byAllDayOnly.enabledCalendarCount, 3);

  const combined = analyzeCalendarFilterState(rawEvents, calendars, new Set(['3']), false);
  assert.equal(combined.hiddenByCalendarCount, 1);
  assert.equal(combined.hiddenByAllDayCount, 1);
  assert.deepEqual(combined.hiddenCalendarNames, ['Holidays']);

  const allExcludedEmpty = analyzeCalendarFilterState(
    [],
    calendars,
    new Set(['1', '2', '3']),
    true
  );
  assert.equal(allExcludedEmpty.allCalendarsExcluded, true);
  assert.equal(allExcludedEmpty.enabledCalendarCount, 0);
  assert.equal(allExcludedEmpty.totalCalendarCount, 3);
});

test('Android calendar plugin uses 64-bit Long timestamp resolver and bridge propagates read errors', () => {
  const javaPlugin = fs.readFileSync(
    path.join(process.cwd(), 'android-overlay/java/app/yapto/notes/YaptoNativePlugin.java'),
    'utf8'
  );
  assert.match(javaPlugin, /private static Long resolveCallEpochMs\(PluginCall call, String key\)/);
  assert.match(javaPlugin, /Long startObj = resolveCallEpochMs\(call, "startMs"\);/);
  assert.match(javaPlugin, /Long endObj = resolveCallEpochMs\(call, "endMs"\);/);
  assert.doesNotMatch(javaPlugin, /call\.getDouble\("startMs"\)/);
  assert.doesNotMatch(javaPlugin, /call\.getDouble\("endMs"\)/);
  assert.match(javaPlugin, /boolean visible = cursor\.getInt\(4\) == 1;/);
  assert.match(javaPlugin, /if \(!visible\) continue;/);
  assert.match(javaPlugin, /CalendarContract\.Instances\.VISIBLE \+ " = 1"/);

  const nativeBridge = fs.readFileSync(
    path.join(process.cwd(), 'src/services/yaptoNativeBridge.ts'),
    'utf8'
  );
  assert.match(nativeBridge, /error: getErrorMessage\(err,/);

  const calendarService = fs.readFileSync(
    path.join(process.cwd(), 'src/services/calendarService.ts'),
    'utf8'
  );
  assert.match(calendarService, /calRes\.error/);
  assert.match(calendarService, /evRes\.error/);
  assert.match(javaPlugin, /public void openCalendarEvent\(PluginCall call\)/);
  assert.match(
    javaPlugin,
    /ContentUris\.withAppendedId\(CalendarContract\.Events\.CONTENT_URI, parsedEventId\)/
  );
  assert.match(javaPlugin, /CalendarContract\.EXTRA_EVENT_BEGIN_TIME/);
  assert.match(nativeBridge, /export async function openNativeCalendarEvent\(/);
  assert.match(calendarService, /export async function openDeviceCalendarEvent\(/);
});

test('formatCalendarEventToTodoLine formats clean single-line todo.txt tasks with safe location contexts and due date', () => {
  const withLocation = formatCalendarEventToTodoLine(
    {
      id: 'c1',
      eventId: 'c1',
      calendarId: 'work',
      calendarName: 'Work',
      title: 'Budget\nReview Meeting',
      startMs: new Date(2026, 11, 13, 14, 0, 0).getTime(),
      endMs: new Date(2026, 11, 13, 15, 0, 0).getTime(),
      isAllDay: false,
      location: 'Room 4B, West',
      source: 'android',
    },
    '2026-12-13'
  );
  assert.equal(withLocation, '2026-12-13 Budget Review Meeting @Room-4B-West due:2026-12-13');

  const withUrlLocation = formatCalendarEventToTodoLine(
    {
      id: 'c2',
      eventId: 'c2',
      calendarId: 'work',
      calendarName: 'Work',
      title: 'Weekly Sync',
      startMs: new Date(2026, 11, 13, 9, 0, 0).getTime(),
      endMs: new Date(2026, 11, 13, 9, 30, 0).getTime(),
      isAllDay: false,
      location: 'https://meet.example.com/abc-def',
      source: 'ics',
    },
    '2026-12-13'
  );
  assert.equal(withUrlLocation, '2026-12-13 Weekly Sync due:2026-12-13');

  const blankTitle = formatCalendarEventToTodoLine(
    {
      id: 'c3',
      eventId: 'c3',
      calendarId: 'personal',
      calendarName: 'Personal',
      title: '   ',
      startMs: new Date(2026, 11, 13, 0, 0, 0).getTime(),
      endMs: new Date(2026, 11, 14, 0, 0, 0).getTime(),
      isAllDay: true,
      source: 'ics',
    },
    '2026-12-13'
  );
  assert.equal(blankTitle, '2026-12-13 (Untitled event) due:2026-12-13');
});
