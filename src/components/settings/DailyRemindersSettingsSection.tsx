import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlarmClock,
  Bell,
  BellOff,
  Calendar,
  Clock,
  ExternalLink,
  ShieldAlert,
} from 'lucide-react';
import { AppSettings, DailyReminderSnoozeMinutes, NoteFile, ThemeDefinition } from '../../types';
import { findDailyNotesNote } from '../../utils/filePaths';
import { getCheckboxAdmonitionMeta } from '../../utils/markdownCheckboxes';
import { parseDailyNoteReminders } from '../../utils/dailyReminders';
import {
  getEffectiveReminderFireMs,
  getReminderSnoozeMap,
  getWebDailyReminderPermission,
  requestDailyReminderNotificationPermission,
} from '../../services/dailyReminderService';
import {
  getNativeExactAlarmStatus,
  getNativeNotificationStatus,
  isNativeAndroidRuntime,
  openNativeExactAlarmSettings,
  requestNativeNotificationPermission,
} from '../../services/yaptoNativeBridge';
import { SettingSwitchRow } from './SettingsPrimitives';

interface DailyRemindersSettingsSectionProps {
  settings: AppSettings;
  theme: ThemeDefinition;
  notes: NoteFile[];
  onUpdateSettings: (newSettings: AppSettings) => void;
  onJumpToReminderLine?: (lineIndex: number) => void;
  onNotify?: (msg: string) => void;
}

const SNOOZE_OPTIONS: DailyReminderSnoozeMinutes[] = [5, 10, 15, 30];

const ADMONITION_COLORS: Record<
  'important' | 'priority' | 'question' | 'quote',
  { accentColor: string; bgTint: string; borderTint: string }
> = {
  important: {
    accentColor: '#f59e0b',
    bgTint: 'rgba(245, 158, 11, 0.14)',
    borderTint: 'rgba(245, 158, 11, 0.42)',
  },
  priority: {
    accentColor: '#eab308',
    bgTint: 'rgba(234, 179, 8, 0.14)',
    borderTint: 'rgba(234, 179, 8, 0.42)',
  },
  question: {
    accentColor: '#a855f7',
    bgTint: 'rgba(168, 85, 247, 0.14)',
    borderTint: 'rgba(168, 85, 247, 0.42)',
  },
  quote: {
    accentColor: '#14b8a6',
    bgTint: 'rgba(20, 184, 166, 0.14)',
    borderTint: 'rgba(20, 184, 166, 0.42)',
  },
};

export const DailyRemindersSettingsSection: React.FC<DailyRemindersSettingsSectionProps> = ({
  settings,
  theme,
  notes,
  onUpdateSettings,
  onJumpToReminderLine,
  onNotify,
}) => {
  const isNative = isNativeAndroidRuntime();
  const isEnabled = settings.dailyRemindersEnabled ?? true;
  const snoozeMinutes: DailyReminderSnoozeMinutes = settings.dailyReminderSnoozeMinutes ?? 15;

  const [permStatus, setPermStatus] = useState<NotificationPermission | 'unsupported'>(() =>
    isNative ? 'default' : getWebDailyReminderPermission()
  );
  const [exactAlarmStatus, setExactAlarmStatus] = useState<{
    canScheduleExactAlarms: boolean;
    requiresPermission: boolean;
  }>({ canScheduleExactAlarms: true, requiresPermission: false });
  const [permBusy, setPermBusy] = useState(false);

  const refreshPermissionStates = useCallback(async () => {
    if (isNative) {
      const [notifStatus, alarmStatus] = await Promise.all([
        getNativeNotificationStatus(),
        getNativeExactAlarmStatus(),
      ]);
      setPermStatus(notifStatus?.permission ?? 'default');
      setExactAlarmStatus(alarmStatus);
    } else {
      setPermStatus(getWebDailyReminderPermission());
    }
  }, [isNative]);

  useEffect(() => {
    void refreshPermissionStates();
    const handleFocus = () => {
      void refreshPermissionStates();
    };
    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, [refreshPermissionStates]);

  const handleRequestNotifications = async () => {
    setPermBusy(true);
    try {
      if (isNative) {
        const res = await requestNativeNotificationPermission();
        setPermStatus(res.permission);
        onNotify?.(
          res.permission === 'granted'
            ? 'Daily reminder notifications enabled'
            : 'Notification permission is required for reminder alerts'
        );
      } else {
        const res = await requestDailyReminderNotificationPermission();
        setPermStatus(res.permission);
        if (res.permission === 'granted') {
          onNotify?.('Browser notification permission granted');
        } else if (res.error) {
          onNotify?.(res.error);
        }
      }
    } finally {
      setPermBusy(false);
    }
  };

  const dailyNote = useMemo(() => findDailyNotesNote(notes, settings), [notes, settings]);

  const upcomingReminders = useMemo(() => {
    if (!dailyNote) return [];
    const now = Date.now();
    const recentCutoff = now - 6 * 60 * 60 * 1000;
    const snoozeMap = getReminderSnoozeMap(now);
    const parsed = parseDailyNoteReminders(dailyNote.content, settings);

    return parsed
      .map((rem) => {
        const { effectiveFireAtMs, isSnoozed } = getEffectiveReminderFireMs(rem, snoozeMap);
        return { rem, effectiveFireAtMs, isSnoozed };
      })
      .filter((entry) => entry.effectiveFireAtMs >= recentCutoff)
      .sort((a, b) => a.effectiveFireAtMs - b.effectiveFireAtMs)
      .slice(0, 12);
  }, [dailyNote, settings]);

  return (
    <div className="space-y-3 pt-3 border-t" style={{ borderColor: theme.border }}>
      <SettingSwitchRow
        label="Plaintext Daily Reminders (@time)"
        description="Schedule alerts for lines with @1300, @13:00, @1:00PM, or optional dates in daily-notes.md (skips [x] and [-])"
        icon={<AlarmClock size={15} style={{ color: theme.accent }} />}
        checked={isEnabled}
        onToggle={() =>
          onUpdateSettings({
            ...settings,
            dailyRemindersEnabled: !isEnabled,
          })
        }
        theme={theme}
      />

      {/* Permission & Alarm Delivery Status */}
      <div
        className="p-3 rounded-xl border space-y-2"
        style={{
          backgroundColor: theme.bgSurfaceContainer,
          borderColor: theme.border,
        }}
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 min-w-0">
            {permStatus === 'granted' ? (
              <Bell size={14} className="text-emerald-400 shrink-0" />
            ) : (
              <BellOff size={14} className="text-amber-400 shrink-0" />
            )}
            <div className="min-w-0">
              <div className="text-xs font-semibold">
                {permStatus === 'granted'
                  ? isNative
                    ? 'Native Exact Alarms Ready'
                    : 'Browser Notifications Ready'
                  : permStatus === 'denied'
                    ? 'Notifications Blocked'
                    : permStatus === 'unsupported'
                      ? 'Notifications Unsupported'
                      : 'Notification Permission Needed'}
              </div>
              <div className="text-[11px]" style={{ color: theme.textSecondary }}>
                {permStatus === 'granted'
                  ? isNative
                    ? 'Reminders fire via Android AlarmManager even when YAPTO is closed.'
                    : 'Reminders fire when a tab or installed PWA window is open.'
                  : permStatus === 'denied'
                    ? 'Allow notifications in browser or Android app settings to receive fired reminders.'
                    : 'Grant permission so scheduled daily reminders can notify you on time.'}
              </div>
            </div>
          </div>

          {permStatus !== 'granted' && permStatus !== 'unsupported' && (
            <button
              type="button"
              disabled={permBusy}
              onClick={() => void handleRequestNotifications()}
              className="min-h-[44px] px-3 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
              style={{
                backgroundColor: theme.accentTonal,
                borderColor: theme.accent,
                color: theme.accent,
              }}
            >
              {permBusy ? 'Checking...' : 'Enable Notifications'}
            </button>
          )}
        </div>

        {isNative &&
          exactAlarmStatus.requiresPermission &&
          !exactAlarmStatus.canScheduleExactAlarms && (
            <div
              className="pt-2 border-t flex items-center justify-between gap-2 flex-wrap"
              style={{ borderColor: theme.border }}
            >
              <div className="flex items-start gap-2 min-w-0 flex-1">
                <ShieldAlert size={14} className="text-amber-400 shrink-0 mt-0.5" />
                <div className="text-[11px]" style={{ color: theme.textSecondary }}>
                  Exact alarm permission is disabled in Android Settings. Reminders may be delayed
                  by battery Doze until allowed.
                </div>
              </div>
              <button
                type="button"
                onClick={() => void openNativeExactAlarmSettings()}
                className="min-h-[44px] px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                style={{
                  backgroundColor: theme.bgSurface,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                }}
              >
                <ExternalLink size={12} />
                <span>Allow Exact Alarms</span>
              </button>
            </div>
          )}
      </div>

      {/* Snooze Interval */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <label className="text-xs font-semibold flex items-center gap-1.5">
            <Clock size={13} style={{ color: theme.accent }} />
            <span>Notification Snooze Interval</span>
          </label>
          <span className="text-[11px] font-mono tabular-nums opacity-75">{snoozeMinutes}m</span>
        </div>
        <div className="grid grid-cols-4 gap-2">
          {SNOOZE_OPTIONS.map((minutes) => {
            const active = snoozeMinutes === minutes;
            return (
              <button
                key={minutes}
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    ...settings,
                    dailyReminderSnoozeMinutes: minutes,
                  })
                }
                aria-pressed={active}
                className={`min-h-[44px] px-2 py-2 rounded-xl border text-xs font-semibold font-mono tabular-nums whitespace-nowrap transition-colors cursor-pointer ${
                  active ? 'ring-2' : ''
                }`}
                style={{
                  backgroundColor: active ? theme.accentTonal : theme.bgSurfaceContainer,
                  borderColor: active ? theme.accent : theme.border,
                  color: active ? theme.accent : theme.textPrimary,
                }}
              >
                {minutes}m
              </button>
            );
          })}
        </div>
      </div>

      {/* Supported Formats Cheatsheet */}
      <div
        className="p-3 rounded-xl border space-y-1.5"
        style={{
          backgroundColor: theme.bgSurfaceContainer,
          borderColor: theme.border,
        }}
      >
        <div className="text-[11px] font-semibold">Supported Formats</div>
        <div
          className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-[11px] font-mono"
          style={{ color: theme.textSecondary }}
        >
          <div>@1300 Standup</div>
          <div>- [ ] @1:00PM Dentist</div>
          <div>- ! @20261129 13:00 Renew</div>
          <div>- * Nov 29, 2026 @9:00 Call</div>
        </div>
        <div className="text-[11px]" style={{ color: theme.textSecondary }}>
          Supports bare lines, bullets, open checkboxes, and admonitions (
          <span className="font-mono">!</span>, <span className="font-mono">*</span>,{' '}
          <span className="font-mono">?</span>, <span className="font-mono">&quot;</span>).
          Completed (<span className="font-mono">[x]</span>) and cancelled (
          <span className="font-mono">[-]</span>) items are skipped automatically.
        </div>
      </div>

      {/* Upcoming Scheduled Reminders */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="font-semibold flex items-center gap-1.5">
            <Calendar size={12} style={{ color: theme.accent }} />
            <span>Upcoming Scheduled Reminders</span>
          </span>
          <span className="font-mono tabular-nums opacity-70">
            {upcomingReminders.length} {upcomingReminders.length === 1 ? 'reminder' : 'reminders'}
          </span>
        </div>

        {upcomingReminders.length === 0 ? (
          <p
            className="text-[11px] px-3 py-2.5 rounded-xl border"
            style={{
              backgroundColor: theme.bgSurfaceContainer,
              borderColor: theme.border,
              color: theme.textSecondary,
            }}
          >
            No upcoming reminders in{' '}
            <span className="font-mono">{dailyNote?.name || 'daily-notes.md'}</span>. Start a line
            or task under a date heading with <span className="font-mono">@1300</span> or{' '}
            <span className="font-mono">@1:00PM</span>.
          </p>
        ) : (
          <div
            className="max-h-56 overflow-y-auto divide-y rounded-xl border"
            style={{
              backgroundColor: theme.bgSurfaceContainer,
              borderColor: theme.border,
            }}
          >
            {upcomingReminders.map(({ rem, effectiveFireAtMs, isSnoozed }) => {
              const adm = rem.admonitionSymbol
                ? getCheckboxAdmonitionMeta(rem.admonitionSymbol)
                : null;
              const isOverdue = effectiveFireAtMs < Date.now();
              const dateObj = new Date(effectiveFireAtMs);
              const dateLabel = isSnoozed
                ? `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, '0')}-${String(
                    dateObj.getDate()
                  ).padStart(2, '0')}`
                : rem.targetDateIso;
              const timeLabel = isSnoozed
                ? dateObj.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
                : rem.displayTime;

              return (
                <div
                  key={rem.id}
                  className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className="text-[11px] font-mono tabular-nums font-semibold"
                        style={{ color: isOverdue ? '#f59e0b' : theme.accent }}
                      >
                        {dateLabel} · {timeLabel}
                      </span>
                      {isSnoozed && (
                        <span className="text-[10px] font-mono px-1.5 py-0.2 rounded border border-amber-500/40 text-amber-400">
                          snoozed
                        </span>
                      )}
                      {adm && (
                        <span
                          className="text-[11px] font-mono font-bold px-1 rounded border"
                          style={{
                            color: ADMONITION_COLORS[adm.key].accentColor,
                            backgroundColor: ADMONITION_COLORS[adm.key].bgTint,
                            borderColor: ADMONITION_COLORS[adm.key].borderTint,
                          }}
                          title={adm.label}
                        >
                          {adm.symbol}
                        </span>
                      )}
                    </div>
                    <div className="text-xs truncate" style={{ color: theme.textPrimary }}>
                      {rem.title}
                    </div>
                  </div>
                  {onJumpToReminderLine && (
                    <button
                      type="button"
                      onClick={() => onJumpToReminderLine(rem.lineIndex)}
                      className="min-h-[36px] px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer shrink-0 whitespace-nowrap hover:bg-black/5 dark:hover:bg-white/5"
                      style={{
                        borderColor: theme.border,
                        color: theme.textSecondary,
                      }}
                    >
                      Open
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
