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
import { SettingNativeSelect, SettingSwitchRow } from './SettingsPrimitives';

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
    <div
      className={`${noBorderTop ? '' : 'pt-3 border-t'} space-y-4`}
      style={{ borderColor: theme.border }}
    >
      {/* Output Format Selectors */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
        <SettingNativeSelect
          label="Imported Event Line Format"
          value={lineStyle}
          options={[
            { value: 'reminder', label: 'Strict @time Reminder (@09:30 Event)' },
            { value: 'plain-bullet', label: 'Plain Bullet (- 09:30 Event, no alarm)' },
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
          monospace
          value={timeStyle}
          options={[
            { value: '24h', label: '24-hour (09:30)' },
            { value: '12h', label: '12-hour (9:30AM)' },
            { value: 'compact24h', label: 'Compact 24h (0930)' },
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
          label="Default Reminder Offset"
          monospace
          disabled={lineStyle === 'plain-bullet'}
          value={defaultOffset}
          options={[
            { value: '', label: 'None (at event start)' },
            { value: '-5m', label: '-5m (5 min before)' },
            { value: '-10m', label: '-10m (10 min before)' },
            { value: '-15m', label: '-15m (15 min before)' },
            { value: '-30m', label: '-30m (30 min before)' },
            { value: '-1h', label: '-1h (1 hour before)' },
            { value: '-1d', label: '-1d (1 day before)' },
          ]}
          onChange={(val) =>
            onUpdateSettings({
              ...settings,
              dailyCalendarDefaultReminderOffset: val,
            })
          }
          theme={theme}
        />
      </div>
      {lineStyle === 'plain-bullet' && (
        <p className="text-[11px] -mt-2" style={{ color: theme.textSecondary }}>
          Advance reminder offsets apply only when importing as Strict{' '}
          <code className="font-mono">@time</code> Reminders.
        </p>
      )}

      {/* Optional Section Subheading */}
      <div className="space-y-1">
        <label className="text-xs font-semibold block" htmlFor="daily-calendar-subheading">
          Optional Subheading
        </label>
        <p className="text-[11px] leading-snug" style={{ color: theme.textSecondary }}>
          Group imported events under a subheading inside each day section (e.g.{' '}
          <code className="font-mono">### Schedule</code>), or leave blank to insert directly under
          the date heading.
        </p>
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
          placeholder="e.g. ### Schedule"
          className="w-full min-h-[40px] px-3 py-1.5 rounded-[2px] border text-xs font-mono outline-none"
          style={{
            backgroundColor: theme.bgCanvas,
            borderColor: theme.border,
            color: theme.textPrimary,
          }}
        />
      </div>

      {/* Live Output Preview */}
      <div
        className="p-3 rounded-[2px] border space-y-1"
        style={{ backgroundColor: theme.bgCanvas, borderColor: theme.border }}
      >
        <div
          className="flex items-center gap-1.5 text-[11px] font-semibold"
          style={{ color: theme.textSecondary }}
        >
          <CalendarDays size={12} style={{ color: theme.accent }} />
          <span>Imported Markdown Preview</span>
        </div>
        <pre className="text-xs font-editor-mono whitespace-pre-wrap break-words leading-relaxed">
          {[
            ...(subheadingLine ? [subheadingLine, ''] : []),
            ...(includeAllDay ? [allDayPreview] : []),
            timedPreview,
          ].join('\n')}
        </pre>
      </div>

      {/* Toggle Switches */}
      <div className="space-y-2.5">
        <SettingSwitchRow
          noBorderTop
          label="Include all-day events"
          description="All-day events are inserted first as [All day] lines without @time so they do not trigger midnight reminders."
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
          label="Include end times"
          description="Show event duration ranges (e.g. @09:30-10:15) while preserving start-time @time reminder scheduling."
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
          label="Include location"
          description="Append the event location in parentheses when provided by the calendar."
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
          label="Include calendar name"
          description="Append the source calendar name in brackets (e.g. [Work])."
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
          label="Auto-import Today's events"
          description="Automatically import Today's events once when Today's date heading is first created (only when permission or an .ics calendar is already active)."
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
          label="Include event descriptions"
          description="Append event descriptions as indented sub-bullets."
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
          label="Include meeting links"
          description="Append detected video conference links as indented sub-bullets."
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

      <div className="pt-3 border-t space-y-1.5" style={{ borderColor: theme.border }}>
        <SettingNativeSelect
          label="Default Agenda Horizon"
          value={String(settings.dailyCalendarAgendaHorizonDays ?? 1)}
          options={[
            { value: '1', label: '1 Day (Today only)' },
            { value: '3', label: '3 Days' },
            { value: '7', label: '7 Days (Week view)' },
          ]}
          onChange={(val) =>
            onUpdateSettings({
              ...settings,
              dailyCalendarAgendaHorizonDays: Number(val) as 1 | 3 | 7,
            })
          }
          theme={theme}
        />
        <p className="text-[11px] leading-relaxed" style={{ color: theme.textSecondary }}>
          Used as the initial range when opening the Today tab. Switching 1D / 3D / 7D on the Today
          screen only changes your current view temporarily.
        </p>
      </div>

      {/* Hidden Calendars Reset */}
      {excludedCount > 0 && (
        <div
          className="pt-3 border-t flex items-center justify-between gap-3"
          style={{ borderColor: theme.border }}
        >
          <div className="text-xs" style={{ color: theme.textSecondary }}>
            {excludedCount} {excludedCount === 1 ? 'calendar is' : 'calendars are'} currently hidden
            in the import picker.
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
            className="min-h-[36px] px-2.5 py-1 rounded-[2px] border text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:brightness-110 shrink-0"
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
  );
};
