import React from 'react';
import { CalendarDays, RotateCcw } from 'lucide-react';
import {
  AppSettings,
  CalendarEventItem,
  DailyCalendarLineStyle,
  DailyCalendarTimeStyle,
  ThemeDefinition,
} from '../../types';
import {
  formatCalendarEventLine,
  normalizeDailyCalendarLineStyle,
  normalizeDailyCalendarReminderOffset,
} from '../../utils/dailyCalendar';
import { SectionSubheader, SettingNativeSelect, SettingSwitchRow } from './SettingsPrimitives';

interface DailyCalendarSettingsSectionProps {
  settings: AppSettings;
  theme: ThemeDefinition;
  onUpdateSettings: (newSettings: AppSettings) => void;
  onNotify?: (msg: string) => void;
  noBorderTop?: boolean;
}

const PREVIEW_TIMED_EVENT: CalendarEventItem = {
  id: 'preview-timed',
  eventId: 'preview-timed',
  calendarId: 'work',
  calendarName: 'Work',
  title: 'Team Standup',
  startMs: new Date(2026, 11, 2, 9, 30, 0).getTime(),
  endMs: new Date(2026, 11, 2, 10, 15, 0).getTime(),
  isAllDay: false,
  location: 'Room 4B',
  source: 'ics',
};

const PREVIEW_ALL_DAY_EVENT: CalendarEventItem = {
  id: 'preview-allday',
  eventId: 'preview-allday',
  calendarId: 'personal',
  calendarName: 'Personal',
  title: 'Company Offsite',
  startMs: new Date(2026, 11, 2, 0, 0, 0).getTime(),
  endMs: new Date(2026, 11, 3, 0, 0, 0).getTime(),
  isAllDay: true,
  source: 'ics',
};

export const DailyCalendarSettingsSection: React.FC<DailyCalendarSettingsSectionProps> = ({
  settings,
  theme,
  onUpdateSettings,
  onNotify,
  noBorderTop = false,
}) => {
  const lineStyle = normalizeDailyCalendarLineStyle(settings.dailyCalendarLineStyle);
  const defaultOffset = normalizeDailyCalendarReminderOffset(
    settings.dailyCalendarDefaultReminderOffset
  );
  const timeStyle = settings.dailyCalendarTimeStyle ?? '24h';
  const includeAllDay = settings.dailyCalendarIncludeAllDay ?? true;
  const includeEndTime = settings.dailyCalendarIncludeEndTime ?? true;
  const includeLocation = settings.dailyCalendarIncludeLocation ?? false;
  const includeCalendarName = settings.dailyCalendarIncludeCalendarName ?? false;
  const autoImportToday = settings.dailyCalendarAutoImportToday ?? false;
  const excludedCount = (settings.dailyCalendarExcludedIds ?? []).length;

  const timedPreview = formatCalendarEventLine(PREVIEW_TIMED_EVENT, settings);
  const allDayPreview = formatCalendarEventLine(PREVIEW_ALL_DAY_EVENT, settings);
  const subheadingTrimmed = (settings.dailyCalendarSubheading || '').trim();
  const subheadingLine = subheadingTrimmed
    ? /^#{1,6}\s+/.test(subheadingTrimmed)
      ? subheadingTrimmed
      : `### ${subheadingTrimmed.replace(/^#+\s*/, '')}`
    : '';

  return (
    <div className="space-y-4">
      <div className="space-y-2.5">
        <SectionSubheader
          noBorderTop={noBorderTop}
          title="Event Line Format & Horizon"
          icon={<CalendarDays size={14} style={{ color: theme.accent }} />}
          theme={theme}
        />

        {/* Output Format & Horizon Selectors */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 items-end">
          <SettingNativeSelect
            label="Line Format"
            mutedLabel
            compact
            value={lineStyle}
            options={[
              { value: 'reminder', label: '@time Reminder' },
              { value: 'plain-bullet', label: 'Plain Bullet (no alarm)' },
            ]}
            onChange={(val) =>
              onUpdateSettings({
                ...settings,
                dailyCalendarLineStyle: val as DailyCalendarLineStyle,
              })
            }
            theme={theme}
          />

          <SettingNativeSelect
            label="Time Format"
            mutedLabel
            compact
            monospace
            value={timeStyle}
            options={[
              { value: '24h', label: '24-hour (09:30)' },
              { value: '12h', label: '12-hour (9:30AM)' },
              { value: 'compact24h', label: 'Compact (0930)' },
            ]}
            onChange={(val) =>
              onUpdateSettings({
                ...settings,
                dailyCalendarTimeStyle: val as DailyCalendarTimeStyle,
              })
            }
            theme={theme}
          />

          <SettingNativeSelect
            label="Reminder Offset"
            mutedLabel
            compact
            monospace
            disabled={lineStyle === 'plain-bullet'}
            value={defaultOffset}
            options={[
              { value: '', label: 'None (at start)' },
              { value: '-5m', label: '-5m (5m before)' },
              { value: '-10m', label: '-10m (10m before)' },
              { value: '-15m', label: '-15m (15m before)' },
              { value: '-30m', label: '-30m (30m before)' },
              { value: '-1h', label: '-1h (1h before)' },
              { value: '-1d', label: '-1d (1d before)' },
            ]}
            onChange={(val) =>
              onUpdateSettings({
                ...settings,
                dailyCalendarDefaultReminderOffset: val,
              })
            }
            theme={theme}
          />

          <SettingNativeSelect
            label="Today Horizon"
            mutedLabel
            compact
            value={String(settings.dailyCalendarAgendaHorizonDays ?? 1)}
            options={[
              { value: '1', label: '1 Day (Today)' },
              { value: '3', label: '3 Days' },
              { value: '7', label: '7 Days (Week)' },
            ]}
            onChange={(val) =>
              onUpdateSettings({
                ...settings,
                dailyCalendarAgendaHorizonDays: Number(val) as 1 | 3 | 7,
              })
            }
            theme={theme}
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5 items-stretch">
          <div className="space-y-1">
            <label
              className="text-[11px] font-semibold block"
              htmlFor="daily-calendar-subheading"
              style={{ color: theme.textSecondary }}
            >
              Optional Subheading
            </label>
            <input
              id="daily-calendar-subheading"
              type="text"
              value={settings.dailyCalendarSubheading || ''}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  dailyCalendarSubheading: e.target.value,
                })
              }
              placeholder="e.g. ### Schedule (blank = under date heading)"
              className="w-full min-h-[36px] px-2.5 py-1 rounded-[2px] border text-xs font-mono outline-none"
              style={{
                backgroundColor: theme.bgCanvas,
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
            />
          </div>

          <div
            className="px-2.5 py-1.5 rounded-[2px] border space-y-0.5"
            style={{ backgroundColor: theme.bgCanvas, borderColor: theme.border }}
          >
            <div
              className="flex items-center gap-1.5 text-[10px] font-semibold"
              style={{ color: theme.textSecondary }}
            >
              <CalendarDays size={11} style={{ color: theme.accent }} />
              <span>Preview</span>
            </div>
            <pre className="text-[11px] font-editor-mono whitespace-pre-wrap break-words leading-snug">
              {[
                ...(subheadingLine ? [subheadingLine] : []),
                ...(includeAllDay ? [allDayPreview] : []),
                timedPreview,
              ].join('\n')}
            </pre>
          </div>
        </div>
      </div>

      <div className="space-y-2">
        <SectionSubheader title="Import Details & Filters" theme={theme} />

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-5 gap-y-1">
          <SettingSwitchRow
            borderBottom
            label="Include all-day events"
            description="Insert [All day] lines first without @time alarms."
            checked={includeAllDay}
            onToggle={() =>
              onUpdateSettings({
                ...settings,
                dailyCalendarIncludeAllDay: !includeAllDay,
              })
            }
            theme={theme}
          />

          <SettingSwitchRow
            borderBottom
            label="Include end times"
            description="Show duration ranges (@09:30-10:15) while keeping start alerts."
            checked={includeEndTime}
            onToggle={() =>
              onUpdateSettings({
                ...settings,
                dailyCalendarIncludeEndTime: !includeEndTime,
              })
            }
            theme={theme}
          />

          <SettingSwitchRow
            borderBottom
            label="Include location"
            description="Append event location in parentheses when present."
            checked={includeLocation}
            onToggle={() =>
              onUpdateSettings({
                ...settings,
                dailyCalendarIncludeLocation: !includeLocation,
              })
            }
            theme={theme}
          />

          <SettingSwitchRow
            borderBottom
            label="Include calendar name"
            description="Append source calendar name in brackets (e.g. [Work])."
            checked={includeCalendarName}
            onToggle={() =>
              onUpdateSettings({
                ...settings,
                dailyCalendarIncludeCalendarName: !includeCalendarName,
              })
            }
            theme={theme}
          />

          <SettingSwitchRow
            borderBottom
            label="Auto-import Today's events"
            description="Import Today's events once when creating Today's heading."
            checked={autoImportToday}
            onToggle={() =>
              onUpdateSettings({
                ...settings,
                dailyCalendarAutoImportToday: !autoImportToday,
              })
            }
            theme={theme}
          />

          <SettingSwitchRow
            borderBottom
            label="Include event descriptions"
            description="Append event notes as indented sub-bullets."
            checked={Boolean(settings.dailyCalendarIncludeDescription)}
            onToggle={() =>
              onUpdateSettings({
                ...settings,
                dailyCalendarIncludeDescription: !settings.dailyCalendarIncludeDescription,
              })
            }
            theme={theme}
          />

          <SettingSwitchRow
            borderBottom
            label="Include event attendees"
            description="Append attendee summary lists as indented sub-bullets."
            checked={Boolean(settings.dailyCalendarIncludeAttendees)}
            onToggle={() =>
              onUpdateSettings({
                ...settings,
                dailyCalendarIncludeAttendees: !settings.dailyCalendarIncludeAttendees,
              })
            }
            theme={theme}
          />

          <SettingSwitchRow
            borderBottom
            label="Include meeting links"
            description="Append detected video links as indented sub-bullets."
            checked={Boolean(settings.dailyCalendarIncludeMeetingLinks)}
            onToggle={() =>
              onUpdateSettings({
                ...settings,
                dailyCalendarIncludeMeetingLinks: !settings.dailyCalendarIncludeMeetingLinks,
              })
            }
            theme={theme}
          />
        </div>

        {/* Hidden Calendars Reset */}
        {excludedCount > 0 && (
          <div className="pt-1 flex items-center justify-between gap-3">
            <div className="text-xs" style={{ color: theme.textSecondary }}>
              {excludedCount} {excludedCount === 1 ? 'calendar is' : 'calendars are'} currently
              hidden in the import picker.
            </div>
            <button
              type="button"
              onClick={() => {
                onUpdateSettings({
                  ...settings,
                  dailyCalendarExcludedIds: [],
                });
                onNotify?.('Cleared hidden calendar filters');
              }}
              className="min-h-[34px] px-2.5 py-1 rounded-[2px] border text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:brightness-110 shrink-0"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
            >
              <RotateCcw size={12} />
              <span>Show All</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
