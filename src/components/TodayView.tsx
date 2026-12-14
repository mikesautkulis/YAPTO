import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Sun,
  Check,
  Clock,
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  Plus,
  History,
  CalendarPlus,
  Repeat,
  ListTodo,
  RefreshCw,
  Upload,
  CalendarClock,
  Star,
} from 'lucide-react';
import { SwipeableTaskRow, SwipeableRowAction } from './SwipeableTaskRow';
import {
  AppSettings,
  CalendarEventItem,
  DeviceCalendarInfo,
  NoteFile,
  ThemeDefinition,
} from '../types';
import { getReminderSnoozeMap } from '../services/dailyReminderService';
import {
  getCalendarPermissionState,
  getLoadedIcsCalendars,
  importIcsFilesToSession,
  isDeviceCalendarNativeSupported,
  loadCalendarEventsForDate,
  openDeviceCalendarSettings,
  requestCalendarPermissionState,
  subscribeIcsCalendarChanges,
} from '../services/calendarService';
import {
  analyzeCalendarFilterState,
  collectDailySectionSignatures,
  formatCalendarTimeToken,
  isCalendarEventAlreadyAdded,
  sortCalendarEvents,
} from '../utils/dailyCalendar';
import { getErrorMessage } from '../utils/errorUtils';
import {
  AgendaSnoozeMap,
  buildTodayAgenda,
  TodayDailyChecklistItem,
  TodayReminderAgendaItem,
  TodayTodoAgendaItem,
} from '../utils/todayAgenda';
import { findDailyNotesNote, findDoneNote, findTodoNote } from '../utils/filePaths';

interface TodayViewProps {
  notes: NoteFile[];
  settings: AppSettings;
  theme: ThemeDefinition;
  snoozeRevision?: number;
  pendingRolloverCount?: number;
  onToggleTodoTask: (source: 'todo' | 'done', lineNumber: number) => void;
  onDeferTodoTomorrow?: (lineNumber: number) => void;
  onCycleTodoPriority?: (lineNumber: number) => void;
  onToggleDailyChecklist: (lineIndex: number) => void;
  onSendDailyChecklistToTodo?: (lineIndex: number) => void;
  onMarkReminderDone: (reminder: TodayReminderAgendaItem) => void;
  onSnoozeReminder: (reminder: TodayReminderAgendaItem) => void;
  onCreateTodaySection: () => void;
  onOpenRolloverModal?: () => void;
  onJumpToSource: (target: 'todo' | 'done' | 'daily-notes', lineIndex: number) => void;
  onQuickAddToday?: (target: 'daily' | 'todo') => void;
  onSaveCalendarEventToDaily?: (event: CalendarEventItem, targetIsoDate: string) => void;
  onCopyCalendarEventToTodo?: (event: CalendarEventItem, targetIsoDate: string) => void;
  onOpenCalendarImport?: (isoDate?: string) => void;
  onNotify?: (message: string) => void;
}

type TodayCalendarStatus =
  | 'idle'
  | 'loading'
  | 'ready'
  | 'permission-required'
  | 'permission-denied'
  | 'web-no-ics'
  | 'error';

function formatSnoozedUntilClock(epochMs: number): string {
  const dt = new Date(epochMs);
  return dt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export const TodayView: React.FC<TodayViewProps> = ({
  notes,
  settings,
  theme,
  snoozeRevision = 0,
  pendingRolloverCount = 0,
  onToggleTodoTask,
  onDeferTodoTomorrow,
  onCycleTodoPriority,
  onToggleDailyChecklist,
  onSendDailyChecklistToTodo,
  onMarkReminderDone,
  onSnoozeReminder,
  onCreateTodaySection,
  onOpenRolloverModal,
  onJumpToSource,
  onQuickAddToday,
  onSaveCalendarEventToDaily,
  onCopyCalendarEventToTodo,
  onOpenCalendarImport,
  onNotify,
}) => {
  const [completedExpanded, setCompletedExpanded] = useState(false);
  const [openSwipeRowId, setOpenSwipeRowId] = useState<string | null>(null);
  const swipeRowsEnabled = settings.swipeTaskRowsEnabled ?? true;
  const swipeDrawerEnabled = settings.swipeDrawerEnabled ?? true;

  const isNativeCalendarSupported = isDeviceCalendarNativeSupported();
  const [calendarStatus, setCalendarStatus] = useState<TodayCalendarStatus>('idle');
  const [calendarPermission, setCalendarPermission] = useState<
    'granted' | 'denied' | 'default' | 'unsupported'
  >('default');
  const [deviceCalendars, setDeviceCalendars] = useState<DeviceCalendarInfo[]>([]);
  const [rawCalendarEvents, setRawCalendarEvents] = useState<CalendarEventItem[]>([]);
  const [calendarError, setCalendarError] = useState<string | null>(null);
  const [isCalendarRefreshing, setIsCalendarRefreshing] = useState(false);
  const [calendarReloadNonce, setCalendarReloadNonce] = useState(0);

  const icsInputRef = useRef<HTMLInputElement>(null);
  const calendarRequestIdRef = useRef(0);

  const todoNote = useMemo(() => findTodoNote(notes, settings), [notes, settings]);
  const doneNote = useMemo(() => findDoneNote(notes, settings), [notes, settings]);
  const dailyNote = useMemo(() => findDailyNotesNote(notes, settings), [notes, settings]);

  const snoozeMinutes = settings.dailyReminderSnoozeMinutes ?? 15;

  const agenda = useMemo(() => {
    const rawSnoozes = getReminderSnoozeMap();
    const snoozeMap: AgendaSnoozeMap = {};
    for (const [key, entry] of Object.entries(rawSnoozes)) {
      if (entry && typeof entry.fireAtMs === 'number') {
        snoozeMap[key] = { snoozeUntilMs: entry.fireAtMs };
      }
    }
    return buildTodayAgenda(
      todoNote?.content ?? '',
      doneNote?.content ?? '',
      dailyNote?.content ?? '',
      settings,
      { snoozeMap }
    );
  }, [
    todoNote?.content,
    doneNote?.content,
    dailyNote?.content,
    settings.dailyNotesDateFormat,
    settings.showHiddenTasks,
    settings.hideSomedayZTasks,
    snoozeRevision,
  ]);

  const refreshTodayCalendar = useCallback(
    async (isoDate: string) => {
      const reqId = ++calendarRequestIdRef.current;
      setIsCalendarRefreshing(true);
      setCalendarStatus((prev) => (prev === 'idle' ? 'loading' : prev));
      setCalendarError(null);

      try {
        if (isNativeCalendarSupported) {
          const perm = await getCalendarPermissionState();
          if (calendarRequestIdRef.current !== reqId) return;
          setCalendarPermission(perm.permission);

          if (!perm.granted) {
            const loadedIcs = getLoadedIcsCalendars();
            if (loadedIcs.length > 0) {
              const icsData = await loadCalendarEventsForDate(isoDate);
              if (calendarRequestIdRef.current !== reqId) return;
              setDeviceCalendars(icsData.calendars);
              setRawCalendarEvents(sortCalendarEvents(icsData.events));
              setCalendarStatus('ready');
            } else {
              setDeviceCalendars([]);
              setRawCalendarEvents([]);
              setCalendarStatus(
                perm.permission === 'denied' ? 'permission-denied' : 'permission-required'
              );
            }
            return;
          }
        } else {
          setCalendarPermission('unsupported');
        }

        const data = await loadCalendarEventsForDate(isoDate);
        if (calendarRequestIdRef.current !== reqId) return;

        if (data.permissionDenied && getLoadedIcsCalendars().length === 0) {
          setCalendarPermission('denied');
          setDeviceCalendars([]);
          setRawCalendarEvents([]);
          setCalendarStatus('permission-denied');
          return;
        }

        if (data.error && data.events.length === 0 && data.calendars.length === 0) {
          setDeviceCalendars([]);
          setRawCalendarEvents([]);
          setCalendarError(data.error);
          setCalendarStatus('error');
          return;
        }

        setDeviceCalendars(data.calendars);
        setRawCalendarEvents(sortCalendarEvents(data.events));
        if (data.error) {
          setCalendarError(data.error);
        }

        if (!isNativeCalendarSupported && data.calendars.length === 0) {
          setCalendarStatus('web-no-ics');
        } else {
          setCalendarStatus('ready');
        }
      } catch (err: unknown) {
        if (calendarRequestIdRef.current !== reqId) return;
        setCalendarError(getErrorMessage(err, 'Unable to read calendar events for today.'));
        setCalendarStatus('error');
      } finally {
        if (calendarRequestIdRef.current === reqId) {
          setIsCalendarRefreshing(false);
        }
      }
    },
    [isNativeCalendarSupported]
  );

  useEffect(() => {
    void refreshTodayCalendar(agenda.todayIso);
  }, [agenda.todayIso, calendarReloadNonce, refreshTodayCalendar]);

  // Keep Today Calendar synchronized when .ics files are imported/removed in modal or tab regains focus
  useEffect(() => {
    const unsubIcs = subscribeIcsCalendarChanges(() => {
      setCalendarReloadNonce((n) => n + 1);
    });
    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        setCalendarReloadNonce((n) => n + 1);
      }
    };
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    return () => {
      unsubIcs();
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, []);

  const excludedCalendarIdSet = useMemo(
    () => new Set(settings.dailyCalendarExcludedIds ?? []),
    [settings.dailyCalendarExcludedIds]
  );
  const includeAllDayEvents = settings.dailyCalendarIncludeAllDay ?? true;

  const calendarFilterDiag = useMemo(
    () =>
      analyzeCalendarFilterState(
        rawCalendarEvents,
        deviceCalendars,
        excludedCalendarIdSet,
        includeAllDayEvents
      ),
    [rawCalendarEvents, deviceCalendars, excludedCalendarIdSet, includeAllDayEvents]
  );

  const visibleCalendarEvents = useMemo(
    () =>
      rawCalendarEvents.filter((ev) => {
        if (excludedCalendarIdSet.has(ev.calendarId)) return false;
        if (!includeAllDayEvents && ev.isAllDay) return false;
        return true;
      }),
    [rawCalendarEvents, excludedCalendarIdSet, includeAllDayEvents]
  );

  const dailySectionSignatures = useMemo(
    () => collectDailySectionSignatures(dailyNote?.content ?? '', agenda.todayIso, settings),
    [dailyNote?.content, agenda.todayIso, settings]
  );

  const calendarRows = useMemo(
    () =>
      visibleCalendarEvents.map((ev) => ({
        event: ev,
        alreadyInDaily: isCalendarEventAlreadyAdded(ev, dailySectionSignatures, settings),
      })),
    [visibleCalendarEvents, dailySectionSignatures, settings]
  );

  const handleConnectNativeCalendar = async () => {
    const res = await requestCalendarPermissionState();
    setCalendarPermission(res.permission);
    if (res.ok) {
      setCalendarReloadNonce((n) => n + 1);
    } else if (res.permission === 'denied') {
      setCalendarStatus('permission-denied');
    }
  };

  const handleIcsFilesPicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (files.length === 0) return;

    const result = await importIcsFilesToSession(files);
    if (result.error) {
      setCalendarError(result.error);
      onNotify?.(result.error);
    } else if (result.importedCalendars.length > 0) {
      setCalendarError(null);
      const count = result.importedCalendars.length;
      onNotify?.(`Loaded ${count} ${count === 1 ? 'calendar' : 'calendars'} for Today`);
    }
  };

  const formatCalendarEventTime = (ev: CalendarEventItem): string => {
    if (ev.isAllDay) return 'All day';
    const timeStyle = settings.dailyCalendarTimeStyle ?? '24h';
    const startStr = formatCalendarTimeToken(new Date(ev.startMs), timeStyle);
    if ((settings.dailyCalendarIncludeEndTime ?? true) && ev.endMs > ev.startMs) {
      const endStr = formatCalendarTimeToken(new Date(ev.endMs), timeStyle);
      if (endStr !== startStr) return `${startStr}–${endStr}`;
    }
    return startStr;
  };

  const renderSectionHeader = (
    title: string,
    count: number,
    options?: { urgent?: boolean; action?: React.ReactNode }
  ) => (
    <div
      className="flex items-center justify-between gap-2 pb-1.5 mb-1 border-b"
      style={{ borderColor: theme.border }}
    >
      <div className="flex items-baseline gap-2 min-w-0">
        <h2
          className="text-[11px] font-bold uppercase tracking-wider truncate"
          style={{ color: options?.urgent ? '#ef4444' : theme.textSecondary }}
        >
          {title}
        </h2>
        <span
          className="text-[11px] tabular-nums font-semibold"
          style={{ color: options?.urgent ? '#ef4444' : theme.textSecondary }}
        >
          {count}
        </span>
      </div>
      {options?.action}
    </div>
  );

  const renderTodoRow = (item: TodayTodoAgendaItem) => {
    const metaParts: React.ReactNode[] = [];

    if (item.priority) {
      const priorityColor =
        item.priority === 'A' ? '#ef4444' : item.priority === 'B' ? '#f59e0b' : theme.accent;
      metaParts.push(
        <span key="pri" className="font-mono font-bold" style={{ color: priorityColor }}>
          ({item.priority})
        </span>
      );
    }

    if (!item.isDone) {
      if (item.isOverdue) {
        metaParts.push(
          <span key="due" className="font-semibold tabular-nums" style={{ color: '#ef4444' }}>
            {item.overdueDays === 1 ? '1d overdue' : `${item.overdueDays}d overdue`}
          </span>
        );
      } else if (item.isDueToday) {
        metaParts.push(
          <span key="due" className="font-medium" style={{ color: theme.accent }}>
            due today
          </span>
        );
      } else if (item.isThresholdToday) {
        metaParts.push(
          <span key="thr" className="font-medium" style={{ color: theme.textSecondary }}>
            starts today
          </span>
        );
      }
    } else if (item.source === 'done') {
      metaParts.push(
        <span key="src" style={{ color: theme.textSecondary }}>
          archived
        </span>
      );
    }

    if (item.recurrence) {
      metaParts.push(
        <span key="rec" className="inline-flex items-center gap-0.5 font-mono">
          <Repeat size={10} />
          {item.recurrence}
        </span>
      );
    }

    for (const p of item.projects) {
      metaParts.push(
        <span key={`p-${p}`} className="font-mono" style={{ color: theme.accent }}>
          +{p}
        </span>
      );
    }

    for (const c of item.contexts) {
      metaParts.push(
        <span key={`c-${c}`} className="font-mono" style={{ color: theme.textSecondary }}>
          @{c}
        </span>
      );
    }

    const swipeActions: SwipeableRowAction[] = [];
    if (!item.isDone && item.source === 'todo') {
      if (onDeferTodoTomorrow) {
        swipeActions.push({
          id: 'defer',
          label: '+1d',
          icon: <CalendarClock size={14} />,
          tone: 'accent',
          onClick: () => onDeferTodoTomorrow(item.lineNumber),
        });
      }
      if (onCycleTodoPriority) {
        swipeActions.push({
          id: 'priority',
          label: item.priority ? `(${item.priority})` : 'Pri',
          icon: <Star size={14} />,
          tone: 'amber',
          onClick: () => onCycleTodoPriority(item.lineNumber),
        });
      }
    }
    swipeActions.push({
      id: 'open',
      label: 'Open',
      icon: <ArrowUpRight size={14} />,
      onClick: () => onJumpToSource(item.source, Math.max(0, item.lineNumber - 1)),
    });

    return (
      <SwipeableTaskRow
        key={item.id}
        rowId={item.id}
        enabled={swipeRowsEnabled}
        swipeDrawerEnabled={swipeDrawerEnabled}
        isRevealed={openSwipeRowId === item.id}
        onRevealChange={(open) => setOpenSwipeRowId(open ? item.id : null)}
        onSwipeRightComplete={() => onToggleTodoTask(item.source, item.lineNumber)}
        completeLabel={item.isDone ? 'Reopen' : 'Complete'}
        actions={swipeActions}
        theme={theme}
      >
        <div
          className="group flex items-stretch gap-1 border-b transition-colors hover:bg-black/[0.03] dark:hover:bg-white/[0.03]"
          style={{ borderColor: theme.border }}
        >
          <button
            type="button"
            onClick={() => onToggleTodoTask(item.source, item.lineNumber)}
            className="w-11 min-h-[44px] shrink-0 flex items-center justify-center cursor-pointer focus:outline-none"
            aria-label={item.isDone ? `Reopen ${item.title}` : `Complete ${item.title}`}
            title={item.isDone ? 'Reopen task (Undo available)' : 'Mark task complete'}
          >
            <span
              className="w-[18px] h-[18px] rounded-[2px] border flex items-center justify-center transition-colors"
              style={{
                borderColor: item.isDone ? theme.accent : theme.textSecondary,
                backgroundColor: item.isDone ? theme.accent : 'transparent',
                color: theme.accentForeground,
              }}
            >
              {item.isDone && <Check size={12} strokeWidth={3} />}
            </span>
          </button>

          <div className="flex-1 min-w-0 py-2 pr-1 flex flex-col justify-center">
            <span
              className={`text-[14px] leading-snug break-words ${
                item.isDone ? 'line-through opacity-55' : ''
              }`}
              style={{ color: theme.textPrimary }}
            >
              {item.title}
            </span>
            {metaParts.length > 0 && (
              <div
                className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] leading-tight"
                style={{ color: theme.textSecondary }}
              >
                {metaParts.map((part, idx) => (
                  <React.Fragment key={idx}>
                    {idx > 0 && <span className="opacity-40">·</span>}
                    {part}
                  </React.Fragment>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => onJumpToSource(item.source, Math.max(0, item.lineNumber - 1))}
            className="w-10 min-h-[44px] shrink-0 flex items-center justify-center opacity-50 hover:opacity-100 transition-opacity cursor-pointer"
            style={{ color: theme.textSecondary }}
            title={`Open in ${item.source === 'done' ? 'done.txt' : 'todo.txt'}`}
            aria-label={`Open ${item.title} in source file`}
          >
            <ArrowUpRight size={14} />
          </button>
        </div>
      </SwipeableTaskRow>
    );
  };

  const renderReminderRow = (rem: TodayReminderAgendaItem) => (
    <div
      key={rem.id}
      className="group flex items-stretch gap-1 border-b transition-colors hover:bg-black/[0.03] dark:hover:bg-white/[0.03]"
      style={{ borderColor: theme.border }}
    >
      <button
        type="button"
        onClick={() => onMarkReminderDone(rem)}
        className="w-11 min-h-[44px] shrink-0 flex items-center justify-center cursor-pointer focus:outline-none"
        aria-label={`Mark reminder ${rem.title} done`}
        title="Mark reminder done"
      >
        <span
          className="w-[18px] h-[18px] rounded-[2px] border flex items-center justify-center transition-colors hover:border-current"
          style={{
            borderColor: theme.textSecondary,
          }}
        />
      </button>

      <button
        type="button"
        onClick={() => onJumpToSource('daily-notes', rem.lineIndex)}
        className="flex-1 min-w-0 py-2 pr-1 flex flex-col justify-center text-left cursor-pointer"
        title="Jump to reminder in Daily Notes"
      >
        <div className="flex items-baseline gap-2 min-w-0">
          <span
            className="text-[12px] font-mono font-bold tabular-nums shrink-0"
            style={{ color: rem.isPastDue ? '#f59e0b' : theme.accent }}
          >
            {rem.isSnoozed ? formatSnoozedUntilClock(rem.effectiveFireAtMs) : rem.displayTime}
          </span>
          <span
            className="text-[14px] leading-snug break-words"
            style={{ color: theme.textPrimary }}
          >
            {rem.title}
          </span>
        </div>
        {(rem.isSnoozed || rem.isPastDue || rem.hasExplicitDate) && (
          <div
            className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11px]"
            style={{ color: theme.textSecondary }}
          >
            {rem.isSnoozed && <span>snoozed from {rem.displayTime}</span>}
            {!rem.isSnoozed && rem.isPastDue && (
              <span style={{ color: '#f59e0b' }}>past scheduled time</span>
            )}
            {rem.hasExplicitDate && rem.sectionDateIso !== agenda.todayIso && (
              <span>from {rem.sectionDateIso}</span>
            )}
          </div>
        )}
      </button>

      <button
        type="button"
        onClick={() => onSnoozeReminder(rem)}
        className="min-w-[44px] min-h-[44px] px-2 shrink-0 flex items-center justify-center gap-1 text-[11px] font-medium opacity-75 hover:opacity-100 cursor-pointer transition-opacity"
        style={{ color: theme.textSecondary }}
        title={`Snooze ${snoozeMinutes}m`}
        aria-label={`Snooze ${rem.title} for ${snoozeMinutes} minutes`}
      >
        <Clock size={13} />
        <span className="tabular-nums hidden sm:inline">+{snoozeMinutes}m</span>
      </button>
    </div>
  );

  const renderDailyChecklistRow = (item: TodayDailyChecklistItem) => {
    const swipeActions: SwipeableRowAction[] = [];
    if (!item.isDone && onSendDailyChecklistToTodo) {
      swipeActions.push({
        id: 'to-todo',
        label: 'ToDo',
        icon: <ListTodo size={14} />,
        tone: 'accent',
        onClick: () => onSendDailyChecklistToTodo(item.lineIndex),
      });
    }
    swipeActions.push({
      id: 'open',
      label: 'Open',
      icon: <ArrowUpRight size={14} />,
      onClick: () => onJumpToSource('daily-notes', item.lineIndex),
    });

    return (
      <SwipeableTaskRow
        key={item.id}
        rowId={item.id}
        enabled={swipeRowsEnabled}
        swipeDrawerEnabled={swipeDrawerEnabled}
        isRevealed={openSwipeRowId === item.id}
        onRevealChange={(open) => setOpenSwipeRowId(open ? item.id : null)}
        onSwipeRightComplete={() => onToggleDailyChecklist(item.lineIndex)}
        completeLabel={item.isDone ? 'Reopen' : 'Complete'}
        actions={swipeActions}
        theme={theme}
      >
        <div
          className="group flex items-stretch gap-1 border-b transition-colors hover:bg-black/[0.03] dark:hover:bg-white/[0.03]"
          style={{ borderColor: theme.border }}
        >
          <button
            type="button"
            onClick={() => onToggleDailyChecklist(item.lineIndex)}
            className="w-11 min-h-[44px] shrink-0 flex items-center justify-center cursor-pointer focus:outline-none"
            aria-label={item.isDone ? `Reopen ${item.body}` : `Complete ${item.body}`}
            title={item.isDone ? 'Reopen item (Undo available)' : 'Mark Daily Note item complete'}
          >
            <span
              className="w-[18px] h-[18px] rounded-[2px] border flex items-center justify-center transition-colors"
              style={{
                borderColor: item.isDone ? theme.accent : theme.textSecondary,
                backgroundColor: item.isDone ? theme.accent : 'transparent',
                color: theme.accentForeground,
              }}
            >
              {item.isDone && <Check size={12} strokeWidth={3} />}
            </span>
          </button>

          <div className="flex-1 min-w-0 py-2 pr-1 flex flex-col justify-center">
            <span
              className={`text-[14px] leading-snug break-words ${
                item.isDone ? 'line-through opacity-55' : ''
              }`}
              style={{ color: theme.textPrimary }}
            >
              {item.admonitionSymbol ? `${item.admonitionSymbol} ${item.body}` : item.body}
            </span>
            {item.subheading && (
              <span className="mt-0.5 text-[11px] truncate" style={{ color: theme.textSecondary }}>
                {item.subheading}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => onJumpToSource('daily-notes', item.lineIndex)}
            className="w-10 min-h-[44px] shrink-0 flex items-center justify-center opacity-50 hover:opacity-100 transition-opacity cursor-pointer"
            style={{ color: theme.textSecondary }}
            title="Open in Daily Notes"
            aria-label={`Open ${item.body} in Daily Notes`}
          >
            <ArrowUpRight size={14} />
          </button>
        </div>
      </SwipeableTaskRow>
    );
  };

  const renderCalendarEventRow = (ev: CalendarEventItem, alreadyInDaily: boolean) => {
    const nowMs = Date.now();
    const isPastEvent = !ev.isAllDay && ev.endMs > 0 && ev.endMs < nowMs;
    const cleanTitle = ev.title?.trim() || '(Untitled event)';

    return (
      <div
        key={ev.id}
        className="group flex items-stretch gap-1 border-b transition-colors hover:bg-black/[0.03] dark:hover:bg-white/[0.03]"
        style={{ borderColor: theme.border }}
      >
        <div className="flex-1 min-w-0 py-2 pl-1 pr-1 flex flex-col justify-center">
          <div className="flex items-baseline gap-2 min-w-0">
            <span
              className={`text-[12px] font-mono font-bold tabular-nums shrink-0 ${
                isPastEvent ? 'opacity-60' : ''
              }`}
              style={{
                color: ev.isAllDay ? theme.textSecondary : theme.accent,
              }}
            >
              {formatCalendarEventTime(ev)}
            </span>
            <span
              className={`text-[14px] leading-snug break-words ${isPastEvent ? 'opacity-75' : ''}`}
              style={{ color: theme.textPrimary }}
            >
              {cleanTitle}
            </span>
          </div>
          <div
            className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] leading-tight"
            style={{ color: theme.textSecondary }}
          >
            <span className="inline-flex items-center gap-1 min-w-0">
              {ev.calendarColor && (
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: ev.calendarColor }}
                />
              )}
              <span className="truncate">{ev.calendarName}</span>
            </span>
            {ev.location && (
              <>
                <span className="opacity-40">·</span>
                <span className="truncate max-w-[220px]">{ev.location}</span>
              </>
            )}
            {alreadyInDaily && (
              <>
                <span className="opacity-40">·</span>
                <span className="font-medium" style={{ color: theme.accent }}>
                  in Daily Note
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-stretch shrink-0">
          {onSaveCalendarEventToDaily && (
            <button
              type="button"
              onClick={() => onSaveCalendarEventToDaily(ev, agenda.todayIso)}
              className="min-w-[44px] min-h-[44px] px-2 flex items-center justify-center gap-1 text-[11px] font-medium transition-opacity cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
              style={{
                color: alreadyInDaily ? theme.accent : theme.textSecondary,
              }}
              title={
                alreadyInDaily
                  ? 'Already saved in Today’s Daily Note'
                  : 'Save event to Today’s Daily Note'
              }
              aria-label={
                alreadyInDaily
                  ? `${cleanTitle} already saved in Today's Daily Note`
                  : `Save ${cleanTitle} to Today's Daily Note`
              }
            >
              {alreadyInDaily ? <Check size={14} strokeWidth={2.5} /> : <CalendarPlus size={14} />}
              <span className="hidden sm:inline">{alreadyInDaily ? 'Saved' : 'Daily'}</span>
            </button>
          )}
          {onCopyCalendarEventToTodo && (
            <button
              type="button"
              onClick={() => onCopyCalendarEventToTodo(ev, agenda.todayIso)}
              className="min-w-[44px] min-h-[44px] px-2 flex items-center justify-center gap-1 text-[11px] font-medium opacity-80 hover:opacity-100 transition-opacity cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
              style={{ color: theme.textSecondary }}
              title="Copy event as a todo.txt task due today"
              aria-label={`Copy ${cleanTitle} to todo.txt`}
            >
              <ListTodo size={14} />
              <span className="hidden sm:inline">ToDo</span>
            </button>
          )}
        </div>
      </div>
    );
  };

  const renderCalendarSection = () => {
    const hasHiddenByFilter =
      calendarFilterDiag.hiddenByCalendarCount > 0 ||
      calendarFilterDiag.hiddenByAllDayCount > 0 ||
      calendarFilterDiag.allCalendarsExcluded;
    const totalHidden =
      calendarFilterDiag.hiddenByCalendarCount + calendarFilterDiag.hiddenByAllDayCount;
    const showRefreshButton =
      (isNativeCalendarSupported && calendarPermission === 'granted') ||
      getLoadedIcsCalendars().length > 0;

    return (
      <section>
        {renderSectionHeader('Calendar', visibleCalendarEvents.length, {
          action: (
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => icsInputRef.current?.click()}
                className="text-[11px] font-medium hover:underline cursor-pointer"
                style={{ color: theme.accent }}
              >
                Load .ics
              </button>
              {onOpenCalendarImport && (
                <button
                  type="button"
                  onClick={() => onOpenCalendarImport(agenda.todayIso)}
                  className="text-[11px] font-medium hover:underline cursor-pointer"
                  style={{ color: theme.textSecondary }}
                >
                  Filters
                </button>
              )}
              {showRefreshButton && (
                <button
                  type="button"
                  onClick={() => setCalendarReloadNonce((n) => n + 1)}
                  className="p-1 rounded-[2px] opacity-75 hover:opacity-100 cursor-pointer"
                  style={{ color: theme.textSecondary }}
                  title="Refresh today's calendar events"
                  aria-label="Refresh today's calendar events"
                >
                  <RefreshCw size={12} className={isCalendarRefreshing ? 'animate-spin' : ''} />
                </button>
              )}
            </div>
          ),
        })}

        {calendarStatus === 'loading' && visibleCalendarEvents.length === 0 ? (
          <p className="py-3 text-xs" style={{ color: theme.textSecondary }}>
            Checking today&apos;s calendar…
          </p>
        ) : calendarStatus === 'permission-required' || calendarStatus === 'permission-denied' ? (
          <div
            className="py-2.5 px-3 border rounded-[2px] flex flex-wrap items-center justify-between gap-2"
            style={{ backgroundColor: theme.bgSurface, borderColor: theme.border }}
          >
            <span className="text-xs min-w-0" style={{ color: theme.textSecondary }}>
              {calendarStatus === 'permission-denied'
                ? 'Calendar access is disabled in Android App Settings.'
                : 'Connect your device calendar to see today’s schedule here.'}
            </span>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {calendarStatus === 'permission-required' ? (
                <button
                  type="button"
                  onClick={() => void handleConnectNativeCalendar()}
                  className="min-h-[44px] px-3 rounded-[2px] text-xs font-semibold cursor-pointer"
                  style={{
                    backgroundColor: theme.accentTonal,
                    color: theme.accent,
                  }}
                >
                  Connect calendar
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void openDeviceCalendarSettings()}
                  className="min-h-[44px] px-3 rounded-[2px] text-xs font-semibold cursor-pointer"
                  style={{
                    backgroundColor: theme.accentTonal,
                    color: theme.accent,
                  }}
                >
                  Open Settings
                </button>
              )}
              <button
                type="button"
                onClick={() => icsInputRef.current?.click()}
                className="min-h-[44px] px-3 rounded-[2px] border text-xs font-medium flex items-center gap-1.5 cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
                style={{ borderColor: theme.border, color: theme.textPrimary }}
              >
                <Upload size={13} />
                <span>Load .ics</span>
              </button>
            </div>
          </div>
        ) : calendarStatus === 'web-no-ics' ? (
          <div
            className="py-2.5 px-3 border rounded-[2px] flex flex-wrap items-center justify-between gap-2"
            style={{ backgroundColor: theme.bgSurface, borderColor: theme.border }}
          >
            <span className="text-xs min-w-0" style={{ color: theme.textSecondary }}>
              Load an <span className="font-mono">.ics</span> file to view today&apos;s calendar
              schedule in browser.
            </span>
            <button
              type="button"
              onClick={() => icsInputRef.current?.click()}
              className="min-h-[44px] px-3 rounded-[2px] text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
              style={{
                backgroundColor: theme.accentTonal,
                color: theme.accent,
              }}
            >
              <Upload size={13} />
              <span>Load .ics</span>
            </button>
          </div>
        ) : calendarStatus === 'error' && visibleCalendarEvents.length === 0 ? (
          <div
            className="py-2.5 px-3 border rounded-[2px] flex flex-wrap items-center justify-between gap-2"
            style={{ backgroundColor: theme.bgSurface, borderColor: theme.border }}
          >
            <span className="text-xs min-w-0" style={{ color: '#ef4444' }}>
              {calendarError || 'Unable to load calendar events.'}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setCalendarReloadNonce((n) => n + 1)}
                className="min-h-[44px] px-3 rounded-[2px] text-xs font-semibold cursor-pointer"
                style={{ backgroundColor: theme.accentTonal, color: theme.accent }}
              >
                Retry
              </button>
              <button
                type="button"
                onClick={() => icsInputRef.current?.click()}
                className="min-h-[44px] px-3 rounded-[2px] border text-xs font-medium cursor-pointer"
                style={{ borderColor: theme.border, color: theme.textPrimary }}
              >
                Load .ics
              </button>
            </div>
          </div>
        ) : visibleCalendarEvents.length === 0 ? (
          <div className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span style={{ color: theme.textSecondary }}>
              {hasHiddenByFilter
                ? calendarFilterDiag.allCalendarsExcluded
                  ? 'All calendars are currently excluded by filters.'
                  : `${totalHidden} ${totalHidden === 1 ? 'event' : 'events'} hidden by calendar filters.`
                : 'No calendar events scheduled for today.'}
            </span>
            {hasHiddenByFilter && onOpenCalendarImport && (
              <button
                type="button"
                onClick={() => onOpenCalendarImport(agenda.todayIso)}
                className="font-medium hover:underline cursor-pointer"
                style={{ color: theme.accent }}
              >
                Adjust filters
              </button>
            )}
          </div>
        ) : (
          <div>
            {calendarRows.map(({ event, alreadyInDaily }) =>
              renderCalendarEventRow(event, alreadyInDaily)
            )}
            {(totalHidden > 0 ||
              (isNativeCalendarSupported && calendarPermission !== 'granted')) && (
              <div
                className="pt-2 flex flex-wrap items-center justify-between gap-2 text-[11px]"
                style={{ color: theme.textSecondary }}
              >
                <span>
                  {totalHidden > 0
                    ? `${totalHidden} hidden by calendar filters`
                    : 'Showing loaded .ics schedule'}
                </span>
                <div className="flex items-center gap-3">
                  {totalHidden > 0 && onOpenCalendarImport && (
                    <button
                      type="button"
                      onClick={() => onOpenCalendarImport(agenda.todayIso)}
                      className="font-medium hover:underline cursor-pointer"
                      style={{ color: theme.accent }}
                    >
                      Adjust filters
                    </button>
                  )}
                  {isNativeCalendarSupported && calendarPermission !== 'granted' && (
                    <button
                      type="button"
                      onClick={() =>
                        calendarPermission === 'denied'
                          ? void openDeviceCalendarSettings()
                          : void handleConnectNativeCalendar()
                      }
                      className="font-medium hover:underline cursor-pointer"
                      style={{ color: theme.accent }}
                    >
                      {calendarPermission === 'denied'
                        ? 'Enable device calendar'
                        : 'Connect device calendar'}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    );
  };

  const hasTodoItems = agenda.overdueTasks.length > 0 || agenda.todayTasks.length > 0;
  const hasScheduleItems =
    visibleCalendarEvents.length > 0 ||
    agenda.reminders.length > 0 ||
    agenda.dailyChecklist.length > 0;
  const showMainAgendaGrid = agenda.activeTotalCount > 0 || visibleCalendarEvents.length > 0;

  return (
    <div
      onScroll={() => {
        if (openSwipeRowId) setOpenSwipeRowId(null);
      }}
      onClick={(e) => {
        if (openSwipeRowId && !(e.target as HTMLElement | null)?.closest?.('button')) {
          setOpenSwipeRowId(null);
        }
      }}
      className="flex-1 min-h-0 overflow-y-auto px-3 sm:px-5 py-4"
      style={{ backgroundColor: theme.bgCanvas, color: theme.textPrimary }}
    >
      <input
        ref={icsInputRef}
        type="file"
        accept=".ics,text/calendar"
        multiple
        className="hidden"
        onChange={handleIcsFilesPicked}
      />

      <div className="max-w-5xl mx-auto space-y-5 pb-8">
        {/* Today Summary Header */}
        <section
          className="pb-3 border-b flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between"
          style={{ borderColor: theme.border }}
        >
          <div className="min-w-0">
            <div
              className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider"
              style={{ color: theme.accent }}
            >
              <Sun size={13} />
              <span>Today</span>
            </div>
            <h1
              className="mt-1 text-xl sm:text-2xl font-bold tracking-tight truncate"
              style={{ color: theme.textPrimary }}
            >
              {agenda.formattedTodayHeader}
            </h1>
            <p className="mt-0.5 text-xs tabular-nums" style={{ color: theme.textSecondary }}>
              {agenda.activeTotalCount === 0 && visibleCalendarEvents.length === 0
                ? 'All clear for today'
                : `${agenda.activeTotalCount} open`}
              {visibleCalendarEvents.length > 0 &&
                ` · ${visibleCalendarEvents.length} ${
                  visibleCalendarEvents.length === 1 ? 'event' : 'events'
                }`}
              {agenda.overdueTasks.length > 0 && ` · ${agenda.overdueTasks.length} overdue`}
              {agenda.reminders.length > 0 &&
                ` · ${agenda.reminders.length} ${agenda.reminders.length === 1 ? 'reminder' : 'reminders'}`}
              {agenda.completedTodayCount > 0 && ` · ${agenda.completedTodayCount} done`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onQuickAddToday && (
              <>
                <button
                  type="button"
                  onClick={() => onQuickAddToday('todo')}
                  className="min-h-[38px] px-2.5 rounded-[2px] border text-xs font-medium flex items-center gap-1.5 hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
                  style={{ borderColor: theme.border, color: theme.textPrimary }}
                >
                  <Plus size={13} style={{ color: theme.accent }} />
                  <span>Task due today</span>
                </button>
                <button
                  type="button"
                  onClick={() => onQuickAddToday('daily')}
                  className="min-h-[38px] px-2.5 rounded-[2px] border text-xs font-medium flex items-center gap-1.5 hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
                  style={{ borderColor: theme.border, color: theme.textPrimary }}
                >
                  <Plus size={13} style={{ color: theme.accent }} />
                  <span>Daily item</span>
                </button>
              </>
            )}
          </div>
        </section>

        {/* Pending Daily Rollover Strip (actionable when yesterday has open items) */}
        {pendingRolloverCount > 0 && onOpenRolloverModal && (
          <button
            type="button"
            onClick={onOpenRolloverModal}
            className="w-full min-h-[44px] px-3 py-2 rounded-[2px] border flex items-center justify-between gap-2 text-left transition-colors hover:brightness-105 cursor-pointer"
            style={{
              backgroundColor: theme.accentTonal,
              borderColor: theme.border,
              color: theme.textPrimary,
            }}
          >
            <span className="flex items-center gap-2 text-xs font-medium min-w-0">
              <History size={14} className="shrink-0" style={{ color: theme.accent }} />
              <span className="truncate">
                {pendingRolloverCount} unfinished {pendingRolloverCount === 1 ? 'task' : 'tasks'}{' '}
                from earlier Daily Notes
              </span>
            </span>
            <span className="text-xs font-bold shrink-0" style={{ color: theme.accent }}>
              Review
            </span>
          </button>
        )}

        {/* Empty State when nothing active and no visible calendar events */}
        {!showMainAgendaGrid && (
          <div className="space-y-6">
            <div
              className="py-8 px-4 border rounded-[2px] text-center space-y-3"
              style={{
                backgroundColor: theme.bgSurface,
                borderColor: theme.border,
              }}
            >
              <p className="text-sm font-semibold" style={{ color: theme.textPrimary }}>
                Nothing overdue, scheduled, or due today.
              </p>
              <p className="text-xs max-w-md mx-auto" style={{ color: theme.textSecondary }}>
                Tasks with <span className="font-mono">due:{agenda.todayIso}</span>,{' '}
                <span className="font-mono">t:{agenda.todayIso}</span>, Today&apos;s Daily Notes
                checkboxes, and <span className="font-mono">@time</span> reminders appear here
                automatically.
              </p>
              <div className="pt-1 flex flex-wrap items-center justify-center gap-2">
                {!agenda.hasTodayDailySection && (
                  <button
                    type="button"
                    onClick={onCreateTodaySection}
                    className="min-h-[40px] px-3 rounded-[2px] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    style={{
                      backgroundColor: theme.accent,
                      color: theme.accentForeground,
                    }}
                  >
                    <CalendarPlus size={14} />
                    <span>Start Today&apos;s Daily Note</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onJumpToSource('todo', 0)}
                  className="min-h-[40px] px-3 rounded-[2px] border text-xs font-medium cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
                  style={{ borderColor: theme.border, color: theme.textPrimary }}
                >
                  Open todo.txt
                </button>
              </div>
            </div>

            {renderCalendarSection()}
          </div>
        )}

        {/* Responsive 2-column Desktop / 1-column Mobile Agenda Grid */}
        {showMainAgendaGrid && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            {/* Column 1: Live Calendar + Reminders + Daily Note Checklist */}
            <div className="space-y-6 min-w-0">
              {renderCalendarSection()}

              {agenda.reminders.length > 0 && (
                <section>
                  {renderSectionHeader('Reminders', agenda.reminders.length, {
                    action: (
                      <button
                        type="button"
                        onClick={() => onJumpToSource('daily-notes', agenda.reminders[0].lineIndex)}
                        className="text-[11px] font-medium hover:underline cursor-pointer"
                        style={{ color: theme.accent }}
                      >
                        Daily Notes
                      </button>
                    ),
                  })}
                  <div>{agenda.reminders.map(renderReminderRow)}</div>
                </section>
              )}

              <section>
                {renderSectionHeader("Today's Daily Checklist", agenda.dailyChecklist.length, {
                  action: agenda.hasTodayDailySection ? (
                    <button
                      type="button"
                      onClick={() =>
                        onJumpToSource('daily-notes', agenda.todayDailyHeadingLineIndex ?? 0)
                      }
                      className="text-[11px] font-medium hover:underline cursor-pointer"
                      style={{ color: theme.accent }}
                    >
                      Open note
                    </button>
                  ) : null,
                })}

                {!agenda.hasTodayDailySection ? (
                  <div
                    className="py-4 px-3 border rounded-[2px] flex items-center justify-between gap-3"
                    style={{ backgroundColor: theme.bgSurface, borderColor: theme.border }}
                  >
                    <span className="text-xs" style={{ color: theme.textSecondary }}>
                      No entry yet for {agenda.formattedTodayHeader}
                    </span>
                    <button
                      type="button"
                      onClick={onCreateTodaySection}
                      className="min-h-[36px] px-2.5 rounded-[2px] text-xs font-semibold shrink-0 flex items-center gap-1.5 cursor-pointer"
                      style={{
                        backgroundColor: theme.accentTonal,
                        color: theme.accent,
                      }}
                    >
                      <CalendarPlus size={13} />
                      <span>Create Today</span>
                    </button>
                  </div>
                ) : agenda.dailyChecklist.length === 0 ? (
                  <p className="py-3 text-xs" style={{ color: theme.textSecondary }}>
                    {hasScheduleItems
                      ? 'No unchecked items left in Today’s Daily Note.'
                      : 'No unchecked items under Today’s heading.'}
                  </p>
                ) : (
                  <div>{agenda.dailyChecklist.map(renderDailyChecklistRow)}</div>
                )}
              </section>
            </div>

            {/* Column 2: Overdue + Due/Threshold Tasks from todo.txt */}
            <div className="space-y-6 min-w-0">
              {agenda.overdueTasks.length > 0 && (
                <section>
                  {renderSectionHeader('Overdue Tasks', agenda.overdueTasks.length, {
                    urgent: true,
                    action: (
                      <button
                        type="button"
                        onClick={() =>
                          onJumpToSource('todo', Math.max(0, agenda.overdueTasks[0].lineNumber - 1))
                        }
                        className="text-[11px] font-medium hover:underline cursor-pointer"
                        style={{ color: theme.accent }}
                      >
                        todo.txt
                      </button>
                    ),
                  })}
                  <div>{agenda.overdueTasks.map(renderTodoRow)}</div>
                </section>
              )}

              <section>
                {renderSectionHeader('Due & Surfacing Today', agenda.todayTasks.length, {
                  action: (
                    <button
                      type="button"
                      onClick={() =>
                        onJumpToSource(
                          'todo',
                          agenda.todayTasks[0]
                            ? Math.max(0, agenda.todayTasks[0].lineNumber - 1)
                            : 0
                        )
                      }
                      className="text-[11px] font-medium hover:underline cursor-pointer"
                      style={{ color: theme.accent }}
                    >
                      todo.txt
                    </button>
                  ),
                })}

                {agenda.todayTasks.length === 0 ? (
                  <p className="py-3 text-xs" style={{ color: theme.textSecondary }}>
                    {hasTodoItems
                      ? 'No additional todo.txt tasks due or starting today.'
                      : 'No todo.txt tasks with due: or t: for today.'}
                  </p>
                ) : (
                  <div>{agenda.todayTasks.map(renderTodoRow)}</div>
                )}
              </section>
            </div>
          </div>
        )}

        {/* Collapsible Completed Today Footer */}
        {agenda.completedTodayCount > 0 && (
          <section className="pt-2 border-t" style={{ borderColor: theme.border }}>
            <button
              type="button"
              onClick={() => setCompletedExpanded((prev) => !prev)}
              className="w-full min-h-[44px] flex items-center justify-between py-2 text-left cursor-pointer hover:opacity-90"
              style={{ color: theme.textSecondary }}
            >
              <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider">
                {completedExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                <span>Completed Today</span>
                <span className="tabular-nums">({agenda.completedTodayCount})</span>
              </span>
              <span className="text-[11px]">{completedExpanded ? 'Hide' : 'Show'}</span>
            </button>

            {completedExpanded && (
              <div className="pt-1">
                {agenda.completedTasks.map(renderTodoRow)}
                {agenda.completedChecklist.map(renderDailyChecklistRow)}
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
};
