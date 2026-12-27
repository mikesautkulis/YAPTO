import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Sun,
  Check,
  ArrowUpRight,
  ArrowUpDown,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  GripVertical,
  Plus,
  History,
  CalendarPlus,
  Repeat,
  ListTodo,
  RefreshCw,
  Pencil,
} from 'lucide-react';
import {
  AppSettings,
  CalendarEventItem,
  DeviceCalendarInfo,
  NoteFile,
  ThemeDefinition,
  TodaySectionId,
} from '../types';
import { getReminderSnoozeMap } from '../services/dailyReminderService';
import {
  getCalendarPermissionState,
  getLoadedIcsCalendars,
  importIcsFilesToSession,
  isDeviceCalendarNativeSupported,
  loadCalendarEventsForDate,
  openDeviceCalendarEvent,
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
import {
  extractDailyDateHeadings,
  extractPreviousDayOpenItems,
  PreviousDayOpenItem,
  PreviousDayTargetStatus,
} from '../utils/dailyNotes';
import { getLocalTodayString } from '../utils/dateFormatter';
import { getErrorMessage } from '../utils/errorUtils';
import {
  CheckboxAdmonitionSymbol,
  MARKDOWN_CHECKBOX_STATES,
  MarkdownCheckboxMarker,
} from '../utils/markdownCheckboxes';
import {
  addDaysToIso,
  AgendaSnoozeMap,
  buildTodayAgenda,
  parseIsoToLocalDate,
  shouldShowTodayCalendarSection,
  TodayDailyChecklistItem,
  TodayDayAgenda,
  TodayReminderAgendaItem,
  TodayTodoAgendaItem,
} from '../utils/todayAgenda';
import { stripInlineMarkdownForLabel } from '../utils/todayChecklistFormat';
import {
  DailyChecklistInlineEditDraft,
  ReminderInlineEditDraft,
  ReminderTimingAdjustment,
  TodoInlineEditDraft,
} from '../utils/todayInlineEdit';
import { DEFAULT_TODAY_SECTION_ORDER, normalizeTodaySectionOrder } from '../utils/todaySections';
import {
  extractTodoTagSuggestions,
  SelectionToTodoDraftBundle,
} from '../utils/todoSelectionExport';
import { findDailyNotesNote, findDoneNote, findTodoNote } from '../utils/filePaths';
import { CheckboxSplitButton } from './CheckboxSplitButton';
import { CheckboxStatusMenu } from './CheckboxStatusMenu';
import { ReminderTimingPopover } from './ReminderTimingPopover';
import { TodayChecklistText } from './TodayChecklistText';
import { TodayDatePickerPopover } from './TodayDatePickerPopover';
import { TodaySectionOrderPopover } from './TodaySectionOrderPopover';
import {
  ChecklistInlineEditorPanel,
  ReminderInlineEditorPanel,
  TodoInlineEditorPanel,
} from './TodayInlineEditors';

const SendToTodoModal = lazy(() =>
  import('./SendToTodoModal').then((m) => ({ default: m.SendToTodoModal }))
);

interface TodayViewProps {
  notes: NoteFile[];
  settings: AppSettings;
  theme: ThemeDefinition;
  snoozeRevision?: number;
  onUpdateSettings?: (newSettings: AppSettings) => void;
  onToggleTodoTask: (source: 'todo' | 'done', lineNumber: number) => void;
  onToggleDailyChecklist: (lineIndex: number) => void;
  onUpdatePreviousDayItemStatus?: (
    lineIndex: number,
    targetMarker: PreviousDayTargetStatus
  ) => void;
  onSetDailyChecklistMarker?: (
    lineIndex: number,
    expectedRawLine: string,
    targetMarker: MarkdownCheckboxMarker
  ) => void;
  onToggleDailyChecklistAdmonition?: (
    lineIndex: number,
    expectedRawLine: string,
    symbol: CheckboxAdmonitionSymbol
  ) => void;
  onMigrateDailyLinesToTodo?: (lineIndices: number[], formattedLines: string[]) => void;
  onAutoMigrateScheduledLines?: (
    lineIndices: number[],
    options?: { overrideDailyContent?: string; forceEvenIfDisabled?: boolean }
  ) => void;
  onReorderDailyChecklist?: (sourceLineIndex: number, targetLineIndex: number) => void;
  onEditTodoTask?: (
    lineNumber: number,
    expectedRawLine: string,
    draft: TodoInlineEditDraft
  ) => string | null;
  onEditReminder?: (
    reminder: TodayReminderAgendaItem,
    draft: ReminderInlineEditDraft
  ) => string | null;
  onEditDailyChecklist?: (
    lineIndex: number,
    expectedRawLine: string,
    draft: DailyChecklistInlineEditDraft
  ) => string | null;
  onSendDailyChecklistToTodo?: (lineIndex: number) => void;
  onMarkReminderDone: (reminder: TodayReminderAgendaItem) => void;
  onAdjustReminderTiming: (
    reminder: TodayReminderAgendaItem,
    adjustment: ReminderTimingAdjustment
  ) => void;
  onCreateTodaySection: () => void;
  onOpenRolloverModal?: () => void;
  onOpenTodoInbox?: () => void;
  onJumpToSource: (target: 'todo' | 'done' | 'daily-notes', lineIndex: number) => void;
  onQuickAddToday?: (target: 'daily' | 'todo') => void;
  onSaveCalendarEventToDaily?: (event: CalendarEventItem, targetIsoDate: string) => void;
  onCopyCalendarEventToTodo?: (event: CalendarEventItem, targetIsoDate: string) => void;
  onOpenCalendarImport?: (isoDate?: string) => void;
  onWikiLinkClick?: (target: string) => void;
  onTagClick?: (tag: string) => void;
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

interface ActiveChecklistDragSession {
  groupKey: string;
  sourceLineIndex: number;
  pointerId: number;
  initialLineIndices: number[];
  draftLineIndices: number[];
}

const CHECKBOX_STATE_BY_MARKER = new Map(MARKDOWN_CHECKBOX_STATES.map((s) => [s.marker, s]));

function makeChecklistGroupKey(dayIsoDate: string, subheading: string | null): string {
  return `${dayIsoDate}::${subheading ?? ''}`;
}

function formatSnoozedUntilClock(epochMs: number): string {
  const dt = new Date(epochMs);
  return dt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function formatRangeHeading(startIso: string, endIso: string): string {
  const start = parseIsoToLocalDate(startIso);
  const end = parseIsoToLocalDate(endIso);
  if (!start || !end) return `${startIso} – ${endIso}`;
  const sameYear = start.getFullYear() === end.getFullYear();
  const startStr = start.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
  const endStr = end.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  return `${startStr} – ${endStr}`;
}

export const TodayView: React.FC<TodayViewProps> = ({
  notes,
  settings,
  theme,
  snoozeRevision = 0,
  onUpdateSettings,
  onToggleTodoTask,
  onToggleDailyChecklist,
  onUpdatePreviousDayItemStatus,
  onSetDailyChecklistMarker,
  onToggleDailyChecklistAdmonition,
  onMigrateDailyLinesToTodo,
  onAutoMigrateScheduledLines,
  onReorderDailyChecklist,
  onEditTodoTask,
  onEditReminder,
  onEditDailyChecklist,
  onMarkReminderDone,
  onAdjustReminderTiming,
  onCreateTodaySection,
  onOpenRolloverModal,
  onOpenTodoInbox,
  onJumpToSource,
  onQuickAddToday,
  onSaveCalendarEventToDaily,
  onCopyCalendarEventToTodo,
  onOpenCalendarImport,
  onWikiLinkClick,
  onTagClick,
  onNotify,
}) => {
  const [completedExpanded, setCompletedExpanded] = useState(false);
  const [previousDaysExpanded, setPreviousDaysExpanded] = useState(true);
  const [expandedEditorKey, setExpandedEditorKey] = useState<string | null>(null);
  const [statusMenu, setStatusMenu] = useState<{
    scope: 'today' | 'previous-day';
    lineIndex: number;
    rawLine: string;
    body: string;
    currentMarker: MarkdownCheckboxMarker;
    currentAdmonition?: CheckboxAdmonitionSymbol | null;
    sourceIsoDate?: string | null;
    anchorRect: { top: number; bottom: number; left: number; right: number };
    triggerEl: HTMLElement | null;
  } | null>(null);
  const [timingPopover, setTimingPopover] = useState<{
    reminderId: string;
    lineIndex: number;
    anchorRect: { top: number; bottom: number; left: number; right: number };
    triggerEl: HTMLElement | null;
  } | null>(null);
  const [orderPopover, setOrderPopover] = useState<{
    anchorRect: { top: number; bottom: number; left: number; right: number };
    triggerEl: HTMLElement | null;
  } | null>(null);
  const [todoMigration, setTodoMigration] = useState<{
    lineIndices: number[];
    draft: SelectionToTodoDraftBundle;
  } | null>(null);

  const defaultHorizon: 1 | 3 | 7 =
    settings.dailyCalendarAgendaHorizonDays === 3 || settings.dailyCalendarAgendaHorizonDays === 7
      ? settings.dailyCalendarAgendaHorizonDays
      : 1;

  // Temporary view override only — does NOT overwrite Settings default
  const [horizonDays, setHorizonDays] = useState<1 | 3 | 7>(defaultHorizon);
  const [anchorIsoDate, setAnchorIsoDate] = useState<string>(() => getLocalTodayString());

  useEffect(() => {
    setHorizonDays(defaultHorizon);
  }, [defaultHorizon]);

  // Checklist drag reorder state (scoped strictly to (dayIsoDate, subheading))
  const [activeDrag, setActiveDrag] = useState<{
    groupKey: string;
    sourceLineIndex: number;
    draftLineIndices: number[];
  } | null>(null);
  const dragSessionRef = useRef<ActiveChecklistDragSession | null>(null);
  const checklistRowRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const prevUserSelectRef = useRef<string>('');
  const onReorderRef = useRef(onReorderDailyChecklist);
  onReorderRef.current = onReorderDailyChecklist;

  const isNativeCalendarSupported = isDeviceCalendarNativeSupported();
  const [calendarStatus, setCalendarStatus] = useState<TodayCalendarStatus>('idle');
  const [calendarPermission, setCalendarPermission] = useState<
    'granted' | 'denied' | 'default' | 'unsupported'
  >('default');
  const [deviceCalendars, setDeviceCalendars] = useState<DeviceCalendarInfo[]>([]);
  const [eventsByDate, setEventsByDate] = useState<Record<string, CalendarEventItem[]>>({});
  const [calendarError, setCalendarError] = useState<string | null>(null);
  const [isCalendarRefreshing, setIsCalendarRefreshing] = useState(false);
  const [calendarReloadNonce, setCalendarReloadNonce] = useState(0);

  const icsInputRef = useRef<HTMLInputElement>(null);
  const calendarRequestIdRef = useRef(0);

  const todoNote = useMemo(() => findTodoNote(notes, settings), [notes, settings]);
  const doneNote = useMemo(() => findDoneNote(notes, settings), [notes, settings]);
  const dailyNote = useMemo(() => findDailyNotesNote(notes, settings), [notes, settings]);

  const todoTagSuggestions = useMemo(
    () => extractTodoTagSuggestions(todoNote?.content ?? ''),
    [todoNote?.content]
  );

  const orderedSectionIds = useMemo(
    () => normalizeTodaySectionOrder(settings.todaySectionOrder),
    [settings.todaySectionOrder]
  );

  const existingDailyIsoDates = useMemo(() => {
    const headings = extractDailyDateHeadings(dailyNote?.content ?? '', settings);
    const set = new Set<string>();
    for (const h of headings) {
      if (h.isoDate) set.add(h.isoDate);
    }
    return set;
  }, [dailyNote?.content, settings.dailyNotesDateFormat]);

  const previousDayItems = useMemo(() => {
    return extractPreviousDayOpenItems(dailyNote?.content ?? '', settings);
  }, [dailyNote?.content, settings.dailyNotesDateFormat, settings.rolloverLookbackDays]);

  const previousDayGroups = useMemo(() => {
    const groups: Array<{
      key: string;
      isoDate: string | null;
      label: string;
      items: PreviousDayOpenItem[];
    }> = [];
    const byKey = new Map<string, (typeof groups)[number]>();
    const yesterdayIso = addDaysToIso(getLocalTodayString(), -1);

    for (const item of previousDayItems) {
      const key = item.sourceIsoDate ?? item.sourceHeadingTitle;
      const existing = byKey.get(key);
      if (existing) {
        existing.items.push(item);
        continue;
      }
      let label = item.sourceHeadingTitle;
      if (item.sourceIsoDate === yesterdayIso) {
        label = 'Yesterday';
      } else if (item.sourceIsoDate) {
        const dt = parseIsoToLocalDate(item.sourceIsoDate);
        if (dt) {
          label = dt.toLocaleDateString(undefined, {
            weekday: 'short',
            month: 'short',
            day: 'numeric',
          });
        }
      }
      const nextGroup = {
        key,
        isoDate: item.sourceIsoDate,
        label,
        items: [item],
      };
      byKey.set(key, nextGroup);
      groups.push(nextGroup);
    }

    return groups;
  }, [previousDayItems]);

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
      {
        snoozeMap,
        anchorIsoDate,
        horizonDays,
      }
    );
  }, [
    todoNote?.content,
    doneNote?.content,
    dailyNote?.content,
    settings.dailyNotesDateFormat,
    settings.showHiddenTasks,
    settings.hideSomedayZTasks,
    snoozeRevision,
    anchorIsoDate,
    horizonDays,
  ]);

  const visibleIsoDatesKey = useMemo(
    () => agenda.days.map((d) => d.isoDate).join(','),
    [agenda.days]
  );

  const refreshAgendaCalendars = useCallback(
    async (isoDates: string[]) => {
      if (isoDates.length === 0) return;
      const reqId = ++calendarRequestIdRef.current;
      setIsCalendarRefreshing(true);
      setCalendarStatus((prev) => (prev === 'idle' ? 'loading' : prev));
      setCalendarError(null);

      const dedupeCalendars = (lists: DeviceCalendarInfo[][]): DeviceCalendarInfo[] => {
        const seen = new Map<string, DeviceCalendarInfo>();
        for (const list of lists) {
          for (const cal of list) {
            if (!seen.has(cal.id)) seen.set(cal.id, cal);
          }
        }
        return Array.from(seen.values());
      };

      try {
        if (isNativeCalendarSupported) {
          const perm = await getCalendarPermissionState();
          if (calendarRequestIdRef.current !== reqId) return;
          setCalendarPermission(perm.permission);

          if (!perm.granted) {
            const loadedIcs = getLoadedIcsCalendars();
            if (loadedIcs.length > 0) {
              const results = await Promise.all(isoDates.map((d) => loadCalendarEventsForDate(d)));
              if (calendarRequestIdRef.current !== reqId) return;
              const nextByDate: Record<string, CalendarEventItem[]> = {};
              results.forEach((res, idx) => {
                nextByDate[isoDates[idx]] = sortCalendarEvents(res.events);
              });
              setDeviceCalendars(dedupeCalendars(results.map((r) => r.calendars)));
              setEventsByDate(nextByDate);
              setCalendarStatus('ready');
            } else {
              setDeviceCalendars([]);
              setEventsByDate({});
              setCalendarStatus(
                perm.permission === 'denied' ? 'permission-denied' : 'permission-required'
              );
            }
            return;
          }
        } else {
          setCalendarPermission('unsupported');
        }

        const results = await Promise.all(isoDates.map((d) => loadCalendarEventsForDate(d)));
        if (calendarRequestIdRef.current !== reqId) return;

        const allDenied =
          results.every((r) => r.permissionDenied) && getLoadedIcsCalendars().length === 0;
        if (allDenied) {
          setCalendarPermission('denied');
          setDeviceCalendars([]);
          setEventsByDate({});
          setCalendarStatus('permission-denied');
          return;
        }

        const calendars = dedupeCalendars(results.map((r) => r.calendars));
        const nextByDate: Record<string, CalendarEventItem[]> = {};
        let totalEvents = 0;
        let firstError: string | null = null;
        results.forEach((res, idx) => {
          const sorted = sortCalendarEvents(res.events);
          nextByDate[isoDates[idx]] = sorted;
          totalEvents += sorted.length;
          if (!firstError && res.error) firstError = res.error;
        });

        if (firstError && totalEvents === 0 && calendars.length === 0) {
          setDeviceCalendars([]);
          setEventsByDate({});
          setCalendarError(firstError);
          setCalendarStatus('error');
          return;
        }

        setDeviceCalendars(calendars);
        setEventsByDate(nextByDate);
        if (firstError) {
          setCalendarError(firstError);
        }

        if (!isNativeCalendarSupported && calendars.length === 0) {
          setCalendarStatus('web-no-ics');
        } else {
          setCalendarStatus('ready');
        }
      } catch (err: unknown) {
        if (calendarRequestIdRef.current !== reqId) return;
        setCalendarError(getErrorMessage(err, 'Unable to read calendar events.'));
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
    const isoDates = visibleIsoDatesKey ? visibleIsoDatesKey.split(',') : [];
    void refreshAgendaCalendars(isoDates);
  }, [visibleIsoDatesKey, calendarReloadNonce, refreshAgendaCalendars]);

  // Keep Today Calendar synchronized when .ics files are imported/removed or tab regains focus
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

  // Pointer-capture drag logic scoped to (dayIsoDate, subheading)
  const reorderChecklistDraftAtClientY = useCallback((clientY: number) => {
    const session = dragSessionRef.current;
    if (!session) return;

    const list = session.draftLineIndices;
    const currentIndex = list.indexOf(session.sourceLineIndex);
    if (currentIndex === -1) return;

    let targetIndex = currentIndex;

    for (let i = 0; i < currentIndex; i++) {
      const el = checklistRowRefs.current.get(list[i]);
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      if (clientY < rect.top + rect.height * 0.55) {
        targetIndex = i;
        break;
      }
    }

    if (targetIndex === currentIndex) {
      for (let i = list.length - 1; i > currentIndex; i--) {
        const el = checklistRowRefs.current.get(list[i]);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (clientY > rect.top + rect.height * 0.45) {
          targetIndex = i;
          break;
        }
      }
    }

    if (targetIndex !== currentIndex) {
      const next = [...list];
      const [moved] = next.splice(currentIndex, 1);
      next.splice(targetIndex, 0, moved);
      session.draftLineIndices = next;
      setActiveDrag({
        groupKey: session.groupKey,
        sourceLineIndex: session.sourceLineIndex,
        draftLineIndices: next,
      });
    }
  }, []);

  const finishChecklistDrag = useCallback((pointerId?: number) => {
    const session = dragSessionRef.current;
    if (!session) return;
    if (pointerId !== undefined && session.pointerId !== pointerId) return;

    dragSessionRef.current = null;
    document.body.style.userSelect = prevUserSelectRef.current;
    setActiveDrag(null);

    const sortedLineSlots = [...session.initialLineIndices].sort((a, b) => a - b);
    const initialPos = session.initialLineIndices.indexOf(session.sourceLineIndex);
    const finalPos = session.draftLineIndices.indexOf(session.sourceLineIndex);
    if (initialPos !== -1 && finalPos !== -1 && initialPos !== finalPos) {
      const targetLineIndex = sortedLineSlots[finalPos];
      if (targetLineIndex !== undefined && targetLineIndex !== session.sourceLineIndex) {
        onReorderRef.current?.(session.sourceLineIndex, targetLineIndex);
      }
    }
  }, []);

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const session = dragSessionRef.current;
      if (!session || session.pointerId !== e.pointerId) return;
      reorderChecklistDraftAtClientY(e.clientY);
    };
    const handlePointerEnd = (e: PointerEvent) => {
      finishChecklistDrag(e.pointerId);
    };
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerEnd);
    window.addEventListener('pointercancel', handlePointerEnd);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerEnd);
      window.removeEventListener('pointercancel', handlePointerEnd);
      if (dragSessionRef.current) {
        dragSessionRef.current = null;
        document.body.style.userSelect = prevUserSelectRef.current;
      }
    };
  }, [finishChecklistDrag, reorderChecklistDraftAtClientY]);

  const handleStartChecklistDrag = (
    e: React.PointerEvent<HTMLButtonElement>,
    groupKey: string,
    item: { lineIndex: number },
    groupLineIndices: number[]
  ) => {
    if (!onReorderDailyChecklist || groupLineIndices.length < 2) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    e.preventDefault();
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events without pointer capture support
    }

    prevUserSelectRef.current = document.body.style.userSelect;
    document.body.style.userSelect = 'none';

    const session: ActiveChecklistDragSession = {
      groupKey,
      sourceLineIndex: item.lineIndex,
      pointerId: e.pointerId,
      initialLineIndices: [...groupLineIndices],
      draftLineIndices: [...groupLineIndices],
    };
    dragSessionRef.current = session;
    setActiveDrag({
      groupKey,
      sourceLineIndex: item.lineIndex,
      draftLineIndices: [...groupLineIndices],
    });
  };

  const excludedCalendarIdSet = useMemo(
    () => new Set(settings.dailyCalendarExcludedIds ?? []),
    [settings.dailyCalendarExcludedIds]
  );
  const includeAllDayEvents = settings.dailyCalendarIncludeAllDay ?? true;

  const getFilteredEventsForDate = useCallback(
    (isoDate: string) => {
      const raw = eventsByDate[isoDate] ?? [];
      const diag = analyzeCalendarFilterState(
        raw,
        deviceCalendars,
        excludedCalendarIdSet,
        includeAllDayEvents
      );
      const visible = raw.filter((ev) => {
        if (excludedCalendarIdSet.has(ev.calendarId)) return false;
        if (!includeAllDayEvents && ev.isAllDay) return false;
        return true;
      });
      return { raw, diag, visible };
    },
    [eventsByDate, deviceCalendars, excludedCalendarIdSet, includeAllDayEvents]
  );

  const dailySectionSignaturesByDate = useMemo(() => {
    const map: Record<string, ReturnType<typeof collectDailySectionSignatures>> = {};
    for (const day of agenda.days) {
      map[day.isoDate] = collectDailySectionSignatures(
        dailyNote?.content ?? '',
        day.isoDate,
        settings
      );
    }
    return map;
  }, [agenda.days, dailyNote?.content, settings]);

  const anchorCalendar = useMemo(
    () => getFilteredEventsForDate(agenda.todayIso),
    [agenda.todayIso, getFilteredEventsForDate]
  );

  const totalVisibleCalendarEventsAcrossRange = useMemo(() => {
    let total = 0;
    for (const day of agenda.days) {
      total += getFilteredEventsForDate(day.isoDate).visible.length;
    }
    return total;
  }, [agenda.days, getFilteredEventsForDate]);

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

  const renderTodoRow = (item: TodayTodoAgendaItem, dayLabel?: string) => {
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
            {dayLabel ? `due ${dayLabel}` : 'due today'}
          </span>
        );
      } else if (item.isThresholdToday) {
        metaParts.push(
          <span key="thr" className="font-medium" style={{ color: theme.textSecondary }}>
            {dayLabel ? `starts ${dayLabel}` : 'starts today'}
          </span>
        );
      } else {
        if (item.dueDate) {
          metaParts.push(
            <span key="due" className="tabular-nums" style={{ color: theme.textSecondary }}>
              due {item.dueDate}
            </span>
          );
        }
        if (item.thresholdDate) {
          metaParts.push(
            <span key="thr" className="tabular-nums" style={{ color: theme.textSecondary }}>
              starts {item.thresholdDate}
            </span>
          );
        }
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

    const editorKey = `todo:${item.lineNumber}`;
    const canEdit = !item.isDone && item.source === 'todo' && Boolean(onEditTodoTask);
    const isExpanded = canEdit && expandedEditorKey === editorKey;

    return (
      <div key={item.id}>
        <div
          className={`group flex items-stretch gap-1 transition-colors ${
            isExpanded ? '' : 'border-b hover:bg-black/[0.03] dark:hover:bg-white/[0.03]'
          }`}
          style={{
            borderColor: theme.border,
            backgroundColor: isExpanded ? theme.bgSurfaceContainer : undefined,
          }}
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

          {canEdit && (
            <button
              type="button"
              onClick={() => setExpandedEditorKey(isExpanded ? null : editorKey)}
              className={`w-10 min-h-[44px] shrink-0 flex items-center justify-center transition-opacity cursor-pointer ${
                isExpanded ? 'opacity-100' : 'opacity-50 hover:opacity-100'
              }`}
              style={{ color: isExpanded ? theme.accent : theme.textSecondary }}
              title={isExpanded ? 'Close editor' : 'Edit & reschedule task'}
              aria-label={`Edit ${item.title}`}
              aria-expanded={isExpanded}
            >
              <Pencil size={13} />
            </button>
          )}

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

        {isExpanded && onEditTodoTask && (
          <TodoInlineEditorPanel
            item={item}
            realTodayIso={agenda.realTodayIso}
            projectSuggestions={todoTagSuggestions.projects}
            contextSuggestions={todoTagSuggestions.contexts}
            theme={theme}
            onCancel={() => setExpandedEditorKey(null)}
            onSave={(draft) => {
              const err = onEditTodoTask(item.lineNumber, item.rawLine, draft);
              if (!err) setExpandedEditorKey(null);
              return err;
            }}
          />
        )}
      </div>
    );
  };

  const renderReminderRow = (rem: TodayReminderAgendaItem, rowDayIso: string) => {
    const editorKey = `rem:${rem.id}`;
    const canEdit = Boolean(onEditReminder);
    const isExpanded = canEdit && expandedEditorKey === editorKey;

    return (
      <div key={rem.id}>
        <div
          className={`group flex items-stretch gap-1 transition-colors ${
            isExpanded ? '' : 'border-b hover:bg-black/[0.03] dark:hover:bg-white/[0.03]'
          }`}
          style={{
            borderColor: theme.border,
            backgroundColor: isExpanded ? theme.bgSurfaceContainer : undefined,
          }}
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
            <div className="flex items-baseline gap-2 min-w-0 flex-wrap">
              <span
                className="text-[12px] font-mono font-bold tabular-nums shrink-0"
                style={{ color: rem.isPastDue ? '#f59e0b' : theme.accent }}
              >
                {rem.isSnoozed
                  ? formatSnoozedUntilClock(rem.effectiveFireAtMs)
                  : rem.displayTimeRange}
              </span>
              {rem.offsetLabels.length > 0 && (
                <span className="inline-flex items-center gap-1 shrink-0">
                  {rem.offsetLabels.map((label) => (
                    <span
                      key={label}
                      className="text-[10px] font-mono font-medium px-1.5 py-0.5 rounded-[2px] tabular-nums"
                      style={{
                        backgroundColor: theme.accentTonal,
                        color: theme.accent,
                      }}
                      title={
                        label.startsWith('+')
                          ? `Follow-up reminder ${label} after event`
                          : `Advance reminder ${label} before event`
                      }
                    >
                      {label}
                    </span>
                  ))}
                </span>
              )}
              <span
                className="text-[14px] leading-snug break-words"
                style={{ color: theme.textPrimary }}
              >
                {rem.title}
              </span>
            </div>
            {(rem.isSnoozed ||
              rem.isPastDue ||
              (rem.hasExplicitDate && rem.sectionDateIso !== rowDayIso)) && (
              <div
                className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11px]"
                style={{ color: theme.textSecondary }}
              >
                {rem.isSnoozed && <span>snoozed from {rem.displayTimeRange}</span>}
                {!rem.isSnoozed && rem.isPastDue && (
                  <span style={{ color: '#f59e0b' }}>past scheduled time</span>
                )}
                {rem.hasExplicitDate && rem.sectionDateIso !== rowDayIso && (
                  <span>from {rem.sectionDateIso}</span>
                )}
              </div>
            )}
          </button>

          {canEdit && (
            <button
              type="button"
              onClick={() => setExpandedEditorKey(isExpanded ? null : editorKey)}
              className={`w-10 min-h-[44px] shrink-0 flex items-center justify-center transition-opacity cursor-pointer ${
                isExpanded ? 'opacity-100' : 'opacity-50 hover:opacity-100'
              }`}
              style={{ color: isExpanded ? theme.accent : theme.textSecondary }}
              title={isExpanded ? 'Close editor' : 'Edit & reschedule reminder'}
              aria-label={`Edit reminder ${rem.title}`}
              aria-expanded={isExpanded}
            >
              <Pencil size={13} />
            </button>
          )}

          {(() => {
            const isTimingOpen =
              timingPopover !== null &&
              (timingPopover.reminderId === rem.id || timingPopover.lineIndex === rem.lineIndex);
            const hasActiveOffsets = rem.offsetLabels.length > 0;
            return (
              <button
                type="button"
                onClick={(e) => {
                  if (isTimingOpen) {
                    setTimingPopover(null);
                    return;
                  }
                  const rect = e.currentTarget.getBoundingClientRect();
                  setTimingPopover({
                    reminderId: rem.id,
                    lineIndex: rem.lineIndex,
                    anchorRect: {
                      top: rect.top,
                      bottom: rect.bottom,
                      left: rect.left,
                      right: rect.right,
                    },
                    triggerEl: e.currentTarget,
                  });
                }}
                className={`min-w-[40px] min-h-[44px] shrink-0 flex items-center justify-center rounded-[2px] cursor-pointer transition-opacity ${
                  isTimingOpen || hasActiveOffsets ? 'opacity-100' : 'opacity-65 hover:opacity-100'
                }`}
                style={{
                  color: isTimingOpen || hasActiveOffsets ? theme.accent : theme.textSecondary,
                  backgroundColor:
                    isTimingOpen || hasActiveOffsets ? theme.accentTonal : 'transparent',
                }}
                title="Early alerts (−) & postpone (+)"
                aria-label={`Adjust timing for ${rem.title}`}
                aria-expanded={isTimingOpen}
              >
                <Clock size={14} />
              </button>
            );
          })()}
        </div>

        {isExpanded && onEditReminder && (
          <ReminderInlineEditorPanel
            item={rem}
            realTodayIso={agenda.realTodayIso}
            theme={theme}
            onCancel={() => setExpandedEditorKey(null)}
            onSave={(draft) => {
              const err = onEditReminder(rem, draft);
              if (!err) setExpandedEditorKey(null);
              return err;
            }}
          />
        )}
      </div>
    );
  };

  const renderDailyChecklistRow = (
    item: TodayDailyChecklistItem,
    dragOptions?: {
      groupKey: string;
      groupLineIndices: number[];
      showHandle: boolean;
    },
    rowOptions?: {
      scope?: 'today' | 'previous-day';
      editorKey?: string;
      parentTrail?: string | null;
      sourceIsoDate?: string | null;
      primaryDisabled?: boolean;
      primaryAriaLabel?: string;
      primaryTitle?: string;
      onPrimaryClick?: () => void;
      borderEdge?: 'top' | 'bottom';
    }
  ) => {
    const scope = rowOptions?.scope ?? 'today';
    const isPrevDay = scope === 'previous-day';
    const plainLabel = stripInlineMarkdownForLabel(item.body) || item.body;
    const badgeMeta =
      CHECKBOX_STATE_BY_MARKER.get(item.marker) ?? CHECKBOX_STATE_BY_MARKER.get(' ');
    const isDraggingThis = activeDrag !== null && activeDrag.sourceLineIndex === item.lineIndex;
    const isMenuOpenHere = statusMenu?.scope === scope && statusMenu.lineIndex === item.lineIndex;
    const editorKey = rowOptions?.editorKey ?? `chk:${item.lineIndex}`;
    const canEdit = (isPrevDay || !item.isDone) && Boolean(onEditDailyChecklist);
    const isExpanded = canEdit && expandedEditorKey === editorKey;
    const borderClass = rowOptions?.borderEdge === 'top' ? 'border-t first:border-t-0' : 'border-b';
    const activeBorderClass = rowOptions?.borderEdge === 'top' ? 'border-t' : 'border-b';

    return (
      <div
        key={item.id}
        ref={(el) => {
          if (el) {
            checklistRowRefs.current.set(item.lineIndex, el);
          } else {
            checklistRowRefs.current.delete(item.lineIndex);
          }
        }}
      >
        <div
          className={`group flex items-stretch gap-0.5 transition-colors ${
            isDraggingThis
              ? `opacity-85 z-10 relative ${activeBorderClass}`
              : isExpanded
                ? rowOptions?.borderEdge === 'top'
                  ? 'border-t'
                  : ''
                : `${borderClass} hover:bg-black/[0.03] dark:hover:bg-white/[0.03]`
          }`}
          style={{
            borderColor: isDraggingThis ? theme.accent : theme.border,
            backgroundColor: isDraggingThis
              ? theme.accentTonal
              : isExpanded
                ? theme.bgSurfaceContainer
                : undefined,
          }}
        >
          {dragOptions?.showHandle && (
            <button
              type="button"
              disabled={isExpanded}
              onPointerDown={(e) => {
                if (isExpanded) return;
                handleStartChecklistDrag(
                  e,
                  dragOptions.groupKey,
                  item,
                  dragOptions.groupLineIndices
                );
              }}
              className={`w-7 min-h-[44px] shrink-0 flex items-center justify-center touch-none transition-opacity ${
                isExpanded
                  ? 'opacity-20 cursor-not-allowed'
                  : 'cursor-grab active:cursor-grabbing opacity-50 hover:opacity-100'
              }`}
              style={{ color: isDraggingThis ? theme.accent : theme.textSecondary }}
              title={
                isExpanded ? 'Close editor to reorder' : 'Drag to reorder within this subheading'
              }
              aria-label={`Reorder ${plainLabel}`}
            >
              <GripVertical size={14} />
            </button>
          )}

          <CheckboxSplitButton
            marker={item.marker}
            theme={theme}
            compactLeading={Boolean(dragOptions?.showHandle)}
            primaryDisabled={rowOptions?.primaryDisabled}
            primaryAriaLabel={
              rowOptions?.primaryAriaLabel ??
              (item.isDone ? `Reopen ${plainLabel}` : `Complete ${plainLabel}`)
            }
            primaryTitle={
              rowOptions?.primaryTitle ??
              (item.isDone
                ? 'Reopen item (Undo available)'
                : badgeMeta
                  ? `${badgeMeta.label} — click to mark complete`
                  : 'Mark Daily Note item complete')
            }
            onPrimaryClick={
              rowOptions?.onPrimaryClick ?? (() => onToggleDailyChecklist(item.lineIndex))
            }
            menuAriaLabel={`${isPrevDay ? 'Choose' : 'Change'} status or admonition for ${plainLabel}`}
            menuOpen={isMenuOpenHere}
            onMenuTrigger={(anchorRect, triggerEl) => {
              if (isMenuOpenHere) {
                setStatusMenu(null);
                return;
              }
              setStatusMenu({
                scope,
                lineIndex: item.lineIndex,
                rawLine: item.rawLine,
                body: item.body,
                currentMarker: item.marker,
                currentAdmonition: item.admonitionSymbol ?? null,
                sourceIsoDate: rowOptions?.sourceIsoDate ?? agenda.todayIso,
                anchorRect,
                triggerEl,
              });
            }}
          />

          <div className="flex-1 min-w-0 py-2 pr-1 flex flex-col justify-center">
            <TodayChecklistText
              body={item.body}
              admonitionSymbol={item.admonitionSymbol}
              isDone={item.isDone}
              theme={theme}
              onWikiLinkClick={onWikiLinkClick}
              onTagClick={onTagClick}
            />
            {(item.subheading || rowOptions?.parentTrail) && (
              <div
                className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] truncate"
                style={{ color: theme.textSecondary }}
              >
                {item.subheading && <span>{item.subheading}</span>}
                {item.subheading && rowOptions?.parentTrail && <span aria-hidden="true">·</span>}
                {rowOptions?.parentTrail && (
                  <span className="truncate">{rowOptions.parentTrail}</span>
                )}
              </div>
            )}
          </div>

          {!isPrevDay && !item.isDone && item.marker === '<' && onMigrateDailyLinesToTodo && (
            <button
              type="button"
              onClick={() => {
                if (settings.autoMigrateScheduledToTodo && onAutoMigrateScheduledLines) {
                  onAutoMigrateScheduledLines([item.lineIndex]);
                  return;
                }
                const todayIso = getLocalTodayString();
                setTodoMigration({
                  lineIndices: [item.lineIndex],
                  draft: {
                    defaultCreationDate: todayIso,
                    sourceHasSectionDate: false,
                    items: [
                      {
                        id: `mig-${item.lineIndex}`,
                        body: item.body,
                        priority: '',
                        creationDate: todayIso,
                        hasDetectedSectionDate: true,
                      },
                    ],
                  },
                });
              }}
              className="w-10 min-h-[44px] shrink-0 flex items-center justify-center opacity-75 hover:opacity-100 transition-opacity cursor-pointer"
              style={{ color: CHECKBOX_STATE_BY_MARKER.get('<')?.accentColor ?? theme.accent }}
              title="Send scheduled item to todo.txt"
              aria-label={`Send ${plainLabel} to todo.txt`}
            >
              <ListTodo size={14} />
            </button>
          )}

          {canEdit && (
            <button
              type="button"
              onClick={() => setExpandedEditorKey(isExpanded ? null : editorKey)}
              className={`w-10 min-h-[44px] shrink-0 flex items-center justify-center transition-opacity cursor-pointer ${
                isExpanded ? 'opacity-100' : 'opacity-60 hover:opacity-100'
              }`}
              style={{ color: isExpanded ? theme.accent : theme.textSecondary }}
              title={isExpanded ? 'Close editor' : 'Edit & move item'}
              aria-label={`Edit ${plainLabel}`}
              aria-expanded={isExpanded}
            >
              <Pencil size={13} />
            </button>
          )}

          <button
            type="button"
            onClick={() => onJumpToSource('daily-notes', item.lineIndex)}
            className="w-10 min-h-[44px] shrink-0 flex items-center justify-center opacity-60 hover:opacity-100 transition-opacity cursor-pointer"
            style={{ color: theme.textSecondary }}
            title="Open in Daily Notes"
            aria-label={`Open ${plainLabel} in Daily Notes`}
          >
            <ArrowUpRight size={14} />
          </button>
        </div>

        {isExpanded && onEditDailyChecklist && (
          <ChecklistInlineEditorPanel
            item={item}
            realTodayIso={agenda.realTodayIso}
            theme={theme}
            onCancel={() => setExpandedEditorKey(null)}
            onSave={(draft) => {
              const err = onEditDailyChecklist(item.lineIndex, item.rawLine, draft);
              if (!err) setExpandedEditorKey(null);
              return err;
            }}
          />
        )}
      </div>
    );
  };

  const renderDailyChecklistList = (items: TodayDailyChecklistItem[]) => {
    const canDrag = Boolean(onReorderDailyChecklist);

    // Group active items by (dayIsoDate, subheading) while preserving original block order
    const blocks: {
      groupKey: string;
      subheading: string | null;
      items: TodayDailyChecklistItem[];
    }[] = [];
    const blockByKey = new Map<string, (typeof blocks)[number]>();

    for (const item of items) {
      const key = makeChecklistGroupKey(item.dayIsoDate, item.subheading);
      const existing = blockByKey.get(key);
      if (existing) {
        existing.items.push(item);
      } else {
        const block = { groupKey: key, subheading: item.subheading, items: [item] };
        blockByKey.set(key, block);
        blocks.push(block);
      }
    }

    return blocks.map((block) => {
      const itemByLine = new Map(block.items.map((it) => [it.lineIndex, it]));
      const baseIndices = block.items.map((it) => it.lineIndex);
      const orderedIndices =
        activeDrag && activeDrag.groupKey === block.groupKey
          ? activeDrag.draftLineIndices
          : baseIndices;
      const showHandle = canDrag && block.items.length >= 2;

      return (
        <React.Fragment key={block.groupKey}>
          {orderedIndices.map((lineIdx) => {
            const item = itemByLine.get(lineIdx);
            if (!item) return null;
            return renderDailyChecklistRow(item, {
              groupKey: block.groupKey,
              groupLineIndices: baseIndices,
              showHandle,
            });
          })}
        </React.Fragment>
      );
    });
  };

  const handleOpenCalendarEvent = async (ev: CalendarEventItem) => {
    const res = await openDeviceCalendarEvent(ev);
    if (!res.ok && res.error) {
      onNotify?.(res.error);
    }
  };

  const renderCalendarEventRow = (
    ev: CalendarEventItem,
    alreadyInDaily: boolean,
    targetIsoDate: string
  ) => {
    const nowMs = Date.now();
    const isPastEvent = !ev.isAllDay && ev.endMs > 0 && ev.endMs < nowMs;
    const cleanTitle = ev.title?.trim() || '(Untitled event)';
    const canOpenInDeviceCalendar = ev.source === 'android' && isNativeCalendarSupported;

    return (
      <div
        key={`${targetIsoDate}-${ev.id}`}
        className="group flex items-stretch gap-1 border-b transition-colors hover:bg-black/[0.03] dark:hover:bg-white/[0.03]"
        style={{ borderColor: theme.border }}
      >
        <button
          type="button"
          onClick={() => void handleOpenCalendarEvent(ev)}
          className="flex-1 min-w-0 min-h-[44px] py-2 pl-1 pr-2 flex flex-col justify-center text-left cursor-pointer transition-colors hover:bg-black/[0.02] active:bg-black/[0.05] dark:hover:bg-white/[0.02] dark:active:bg-white/[0.05] focus-visible:outline-2 focus-visible:outline-offset-[-2px]"
          style={{ outlineColor: theme.accent }}
          title={
            canOpenInDeviceCalendar
              ? `Open "${cleanTitle}" in device calendar`
              : 'Opening in device calendar is available for Android device calendar events'
          }
          aria-label={
            canOpenInDeviceCalendar
              ? `Open ${cleanTitle} in device calendar`
              : `${cleanTitle} (no device calendar link)`
          }
        >
          <span className="flex items-baseline gap-2 min-w-0 w-full">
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
          </span>
          <span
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
          </span>
        </button>

        <div className="flex items-stretch shrink-0">
          {onSaveCalendarEventToDaily && (
            <button
              type="button"
              onClick={() => onSaveCalendarEventToDaily(ev, targetIsoDate)}
              className="min-w-[44px] min-h-[44px] px-2 flex items-center justify-center gap-1 text-[11px] font-medium transition-opacity cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
              style={{
                color: alreadyInDaily ? theme.accent : theme.textSecondary,
              }}
              title={
                alreadyInDaily
                  ? `Already saved in ${targetIsoDate} Daily Note`
                  : `Save event to ${targetIsoDate} Daily Note`
              }
              aria-label={
                alreadyInDaily
                  ? `${cleanTitle} already saved in Daily Note`
                  : `Save ${cleanTitle} to Daily Note`
              }
            >
              {alreadyInDaily ? <Check size={14} strokeWidth={2.5} /> : <CalendarPlus size={14} />}
              <span className="hidden sm:inline">{alreadyInDaily ? 'Saved' : 'Daily'}</span>
            </button>
          )}
          {onCopyCalendarEventToTodo && (
            <button
              type="button"
              onClick={() => onCopyCalendarEventToTodo(ev, targetIsoDate)}
              className="min-w-[44px] min-h-[44px] px-2 flex items-center justify-center gap-1 text-[11px] font-medium opacity-80 hover:opacity-100 transition-opacity cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
              style={{ color: theme.textSecondary }}
              title={`Copy event as a todo.txt task due ${targetIsoDate}`}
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

  const hasHiddenAnchorCalendarByFilter =
    anchorCalendar.diag.hiddenByCalendarCount > 0 ||
    anchorCalendar.diag.hiddenByAllDayCount > 0 ||
    anchorCalendar.diag.allCalendarsExcluded;
  const hasConnectedCalendarSource =
    (isNativeCalendarSupported && calendarPermission === 'granted') ||
    getLoadedIcsCalendars().length > 0;
  const showCalendarSection = shouldShowTodayCalendarSection({
    visibleEventCount: anchorCalendar.visible.length,
    hasConnectedCalendarSource,
    hasHiddenByFilter: hasHiddenAnchorCalendarByFilter,
    calendarStatus,
  });

  const renderAnchorCalendarSection = () => {
    if (!showCalendarSection) return null;
    const totalHidden =
      anchorCalendar.diag.hiddenByCalendarCount + anchorCalendar.diag.hiddenByAllDayCount;
    const signatures = dailySectionSignaturesByDate[agenda.todayIso];

    return (
      <section>
        {renderSectionHeader('Calendar', anchorCalendar.visible.length, {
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
              {hasConnectedCalendarSource && (
                <button
                  type="button"
                  onClick={() => setCalendarReloadNonce((n) => n + 1)}
                  className="p-1 rounded-[2px] opacity-75 hover:opacity-100 cursor-pointer"
                  style={{ color: theme.textSecondary }}
                  title="Refresh calendar events"
                  aria-label="Refresh calendar events"
                >
                  <RefreshCw size={12} className={isCalendarRefreshing ? 'animate-spin' : ''} />
                </button>
              )}
            </div>
          ),
        })}

        {calendarStatus === 'error' && anchorCalendar.visible.length === 0 ? (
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
        ) : anchorCalendar.visible.length === 0 ? (
          <div className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span style={{ color: theme.textSecondary }}>
              {anchorCalendar.diag.allCalendarsExcluded
                ? 'All calendars are currently excluded by filters.'
                : `${totalHidden} ${totalHidden === 1 ? 'event' : 'events'} hidden by calendar filters.`}
            </span>
            {onOpenCalendarImport && (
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
            {anchorCalendar.visible.map((ev) =>
              renderCalendarEventRow(
                ev,
                isCalendarEventAlreadyAdded(ev, signatures, settings),
                agenda.todayIso
              )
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

  const renderUpcomingDaySection = (day: TodayDayAgenda) => {
    const dayCalendar = getFilteredEventsForDate(day.isoDate);
    const signatures = dailySectionSignaturesByDate[day.isoDate];
    const hasEvents = dayCalendar.visible.length > 0;
    const hasReminders = day.reminders.length > 0;
    const hasTasks = day.tasks.length > 0;
    const hasChecklist = day.dailyChecklist.length > 0;
    const totalCount =
      dayCalendar.visible.length +
      day.reminders.length +
      day.tasks.length +
      day.dailyChecklist.length;

    return (
      <section key={day.isoDate} className="space-y-3">
        <div
          className="flex items-baseline justify-between gap-2 pb-1.5 border-b"
          style={{ borderColor: theme.border }}
        >
          <div className="flex items-baseline gap-2 min-w-0">
            <h2
              className="text-sm font-bold tracking-tight truncate"
              style={{ color: day.isRealToday ? theme.accent : theme.textPrimary }}
            >
              {day.shortLabel}
            </h2>
            <span className="text-[11px] tabular-nums" style={{ color: theme.textSecondary }}>
              {day.formattedHeader}
            </span>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            {totalCount > 0 && (
              <span
                className="text-[11px] tabular-nums font-semibold"
                style={{ color: theme.textSecondary }}
              >
                {totalCount}
              </span>
            )}
            {day.hasDailySection && (
              <button
                type="button"
                onClick={() => onJumpToSource('daily-notes', day.dailyHeadingLineIndex ?? 0)}
                className="text-[11px] font-medium hover:underline cursor-pointer"
                style={{ color: theme.accent }}
              >
                Open note
              </button>
            )}
          </div>
        </div>

        {totalCount === 0 ? (
          <p className="text-xs py-1" style={{ color: theme.textSecondary }}>
            Nothing scheduled.
          </p>
        ) : (
          <div className="space-y-4">
            {hasEvents && (
              <div>
                {renderSectionHeader('Calendar', dayCalendar.visible.length)}
                <div>
                  {dayCalendar.visible.map((ev) =>
                    renderCalendarEventRow(
                      ev,
                      isCalendarEventAlreadyAdded(ev, signatures, settings),
                      day.isoDate
                    )
                  )}
                </div>
              </div>
            )}

            {hasReminders && (
              <div>
                {renderSectionHeader('Reminders', day.reminders.length)}
                <div>{day.reminders.map((rem) => renderReminderRow(rem, day.isoDate))}</div>
              </div>
            )}

            {hasTasks && (
              <div>
                {renderSectionHeader('Tasks', day.tasks.length)}
                <div>{day.tasks.map((task) => renderTodoRow(task, day.shortLabel))}</div>
              </div>
            )}

            {hasChecklist && (
              <div>
                {renderSectionHeader('Daily Checklist', day.dailyChecklist.length)}
                <div>{renderDailyChecklistList(day.dailyChecklist)}</div>
              </div>
            )}
          </div>
        )}
      </section>
    );
  };

  const anchorDay = agenda.days[0];
  const upcomingDays = agenda.days.slice(1);
  const headerLabel =
    horizonDays === 1
      ? agenda.formattedTodayHeader
      : formatRangeHeading(agenda.days[0].isoDate, agenda.days[agenda.days.length - 1].isoDate);

  const hasScheduledAnchorContent =
    showCalendarSection ||
    agenda.reminders.length > 0 ||
    agenda.dailyChecklist.length > 0 ||
    agenda.overdueTasks.length > 0 ||
    agenda.todayTasks.length > 0;
  const hasPreviousDaysSection = agenda.isViewingRealToday && previousDayItems.length > 0;
  const hasAnyOrderedAnchorContent =
    hasScheduledAnchorContent || agenda.inboxTasks.length > 0 || hasPreviousDaysSection;
  const showAnyContentInRange = hasAnyOrderedAnchorContent || upcomingDays.length > 0;

  const activeTimingReminder = useMemo(() => {
    if (!timingPopover) return null;
    const allReminders = [...agenda.reminders, ...agenda.days.slice(1).flatMap((d) => d.reminders)];
    return (
      allReminders.find((r) => r.id === timingPopover.reminderId) ??
      allReminders.find((r) => r.lineIndex === timingPopover.lineIndex) ??
      null
    );
  }, [timingPopover, agenda.reminders, agenda.days]);

  const renderOrderedSection = (sectionId: TodaySectionId): React.ReactNode => {
    switch (sectionId) {
      case 'calendar':
        if (!showCalendarSection) return null;
        return <React.Fragment key="calendar">{renderAnchorCalendarSection()}</React.Fragment>;

      case 'reminders':
        if (agenda.reminders.length === 0) return null;
        return (
          <section key="reminders">
            {renderSectionHeader('Reminders', agenda.reminders.length, {
              action: (
                <button
                  type="button"
                  onClick={() => onJumpToSource('daily-notes', agenda.reminders[0].lineIndex)}
                  className="text-[11px] font-medium hover:underline cursor-pointer whitespace-nowrap"
                  style={{ color: theme.accent }}
                >
                  Daily Notes
                </button>
              ),
            })}
            <div>{agenda.reminders.map((rem) => renderReminderRow(rem, agenda.todayIso))}</div>
          </section>
        );

      case 'checklist':
        if (agenda.dailyChecklist.length === 0) return null;
        return (
          <section key="checklist">
            {renderSectionHeader(
              agenda.isViewingRealToday
                ? "Today's Daily Checklist"
                : `${anchorDay.shortLabel} Daily Checklist`,
              agenda.dailyChecklist.length,
              {
                action: agenda.hasTodayDailySection ? (
                  <button
                    type="button"
                    onClick={() =>
                      onJumpToSource('daily-notes', agenda.todayDailyHeadingLineIndex ?? 0)
                    }
                    className="text-[11px] font-medium hover:underline cursor-pointer whitespace-nowrap"
                    style={{ color: theme.accent }}
                  >
                    Open note
                  </button>
                ) : null,
              }
            )}
            <div>{renderDailyChecklistList(agenda.dailyChecklist)}</div>
          </section>
        );

      case 'overdue':
        if (agenda.overdueTasks.length === 0) return null;
        return (
          <section key="overdue">
            {renderSectionHeader('Overdue Tasks', agenda.overdueTasks.length, {
              urgent: true,
              action: (
                <button
                  type="button"
                  onClick={() =>
                    onJumpToSource('todo', Math.max(0, agenda.overdueTasks[0].lineNumber - 1))
                  }
                  className="text-[11px] font-medium hover:underline cursor-pointer whitespace-nowrap"
                  style={{ color: theme.accent }}
                >
                  todo.txt
                </button>
              ),
            })}
            <div>{agenda.overdueTasks.map((task) => renderTodoRow(task))}</div>
          </section>
        );

      case 'due':
        if (agenda.todayTasks.length === 0) return null;
        return (
          <section key="due">
            {renderSectionHeader(
              agenda.isViewingRealToday
                ? 'Due & Surfacing Today'
                : `Due & Surfacing ${anchorDay.shortLabel}`,
              agenda.todayTasks.length,
              {
                action: (
                  <button
                    type="button"
                    onClick={() =>
                      onJumpToSource('todo', Math.max(0, agenda.todayTasks[0].lineNumber - 1))
                    }
                    className="text-[11px] font-medium hover:underline cursor-pointer whitespace-nowrap"
                    style={{ color: theme.accent }}
                  >
                    todo.txt
                  </button>
                ),
              }
            )}
            <div>
              {agenda.todayTasks.map((task) =>
                renderTodoRow(task, agenda.isViewingRealToday ? undefined : anchorDay.shortLabel)
              )}
            </div>
          </section>
        );

      case 'inbox':
        if (agenda.inboxTasks.length === 0) return null;
        return (
          <section key="inbox">
            {renderSectionHeader('Inbox', agenda.inboxTasks.length, {
              action: (
                <div className="flex items-center gap-3 shrink-0">
                  {onOpenTodoInbox && (
                    <button
                      type="button"
                      onClick={onOpenTodoInbox}
                      className="text-[11px] font-medium hover:underline cursor-pointer whitespace-nowrap"
                      style={{ color: theme.accent }}
                    >
                      Review in Tasks
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      onJumpToSource('todo', Math.max(0, agenda.inboxTasks[0].lineNumber - 1))
                    }
                    className="text-[11px] font-medium hover:underline cursor-pointer whitespace-nowrap"
                    style={{ color: theme.textSecondary }}
                  >
                    todo.txt
                  </button>
                </div>
              ),
            })}
            <div>{agenda.inboxTasks.map((task) => renderTodoRow(task))}</div>
          </section>
        );

      case 'previousDays':
        if (!hasPreviousDaysSection) return null;
        return (
          <section
            key="previousDays"
            className="rounded-[2px] border"
            style={{
              backgroundColor: theme.bgSurface,
              borderColor: theme.border,
              color: theme.textPrimary,
            }}
          >
            <div
              className={`flex items-center justify-between gap-2 ${
                previousDaysExpanded ? 'border-b' : ''
              }`}
              style={{ borderColor: theme.border }}
            >
              <button
                type="button"
                aria-expanded={previousDaysExpanded}
                onClick={() => setPreviousDaysExpanded((prev) => !prev)}
                className="flex-1 min-w-0 min-h-[44px] px-3 py-2 flex items-center gap-2 text-left transition-colors hover:bg-black/[0.03] dark:hover:bg-white/[0.03] cursor-pointer focus-visible:outline-none focus-visible:ring-1"
                style={{ color: theme.textPrimary }}
              >
                {previousDaysExpanded ? (
                  <ChevronDown
                    size={14}
                    className="shrink-0"
                    style={{ color: theme.textSecondary }}
                  />
                ) : (
                  <ChevronRight
                    size={14}
                    className="shrink-0"
                    style={{ color: theme.textSecondary }}
                  />
                )}
                <History size={14} className="shrink-0" style={{ color: theme.accent }} />
                <span className="text-xs font-semibold whitespace-nowrap shrink-0">
                  Previous Days
                </span>
                <span
                  className="text-xs tabular-nums whitespace-nowrap shrink-0"
                  style={{ color: theme.textSecondary }}
                >
                  · {previousDayItems.length} open
                </span>
              </button>

              {onOpenRolloverModal && (
                <button
                  type="button"
                  onClick={onOpenRolloverModal}
                  className="min-h-[44px] px-3 text-xs font-semibold whitespace-nowrap shrink-0 hover:underline cursor-pointer focus-visible:outline-none focus-visible:ring-1"
                  style={{ color: theme.accent }}
                >
                  Review
                </button>
              )}
            </div>

            {previousDaysExpanded && (
              <div className="divide-y" style={{ borderColor: theme.border }}>
                {previousDayGroups.map((group) => {
                  const canDrag = Boolean(onReorderDailyChecklist);
                  const subBlocks: Array<{
                    groupKey: string;
                    subheading: string | null;
                    items: PreviousDayOpenItem[];
                  }> = [];
                  const subBlockByKey = new Map<string, (typeof subBlocks)[number]>();
                  for (const it of group.items) {
                    const key = makeChecklistGroupKey(group.isoDate || group.key, it.subheading);
                    const existing = subBlockByKey.get(key);
                    if (existing) {
                      existing.items.push(it);
                    } else {
                      const nextBlock = { groupKey: key, subheading: it.subheading, items: [it] };
                      subBlockByKey.set(key, nextBlock);
                      subBlocks.push(nextBlock);
                    }
                  }

                  return (
                    <div key={group.key} className="py-1">
                      <div
                        className="px-3 pt-2 pb-1 flex items-center gap-1.5 text-[11px] font-medium"
                        style={{ color: theme.textSecondary }}
                      >
                        <span style={{ color: theme.textPrimary }}>{group.label}</span>
                        {group.isoDate && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">{group.isoDate}</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{group.items.length}</span>
                      </div>

                      <div>
                        {subBlocks.map((block) => {
                          const itemByLine = new Map(block.items.map((it) => [it.lineIndex, it]));
                          const baseIndices = block.items.map((it) => it.lineIndex);
                          const orderedIndices =
                            activeDrag && activeDrag.groupKey === block.groupKey
                              ? activeDrag.draftLineIndices
                              : baseIndices;
                          const showHandle = canDrag && block.items.length >= 2;

                          return (
                            <React.Fragment key={block.groupKey}>
                              {orderedIndices.map((lineIdx) => {
                                const item = itemByLine.get(lineIdx);
                                if (!item) return null;
                                const plainLabel =
                                  stripInlineMarkdownForLabel(item.body) || item.body;
                                const parentTrail =
                                  item.ancestorHeaders.length > 0
                                    ? item.ancestorHeaders.map((a) => a.displayText).join(' › ')
                                    : null;
                                const editableItem: TodayDailyChecklistItem = {
                                  id: item.id,
                                  lineIndex: item.lineIndex,
                                  dayIsoDate: item.sourceIsoDate || agenda.realTodayIso,
                                  marker: item.marker,
                                  body: item.body,
                                  rawLine: item.rawLine,
                                  subheading: item.subheading,
                                  admonitionSymbol: item.admonitionSymbol,
                                  isDone: false,
                                };

                                return renderDailyChecklistRow(
                                  editableItem,
                                  {
                                    groupKey: block.groupKey,
                                    groupLineIndices: baseIndices,
                                    showHandle,
                                  },
                                  {
                                    scope: 'previous-day',
                                    editorKey: `prev-chk:${item.lineIndex}`,
                                    parentTrail,
                                    sourceIsoDate: item.sourceIsoDate,
                                    primaryDisabled: !onUpdatePreviousDayItemStatus,
                                    primaryAriaLabel: `Mark ${plainLabel} as Done`,
                                    primaryTitle:
                                      item.marker === ' '
                                        ? 'Mark Done in Today (marks past day [>] deferred)'
                                        : `Mark Done in Today (keeps [${item.marker}] on past day)`,
                                    onPrimaryClick: () =>
                                      onUpdatePreviousDayItemStatus?.(item.lineIndex, 'x'),
                                    borderEdge: 'top',
                                  }
                                );
                              })}
                            </React.Fragment>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        );
    }
  };

  return (
    <div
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

      <div className="max-w-4xl mx-auto space-y-5 pb-8">
        {/* Today / Agenda Summary Header */}
        <section
          className="pb-3 border-b flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between"
          style={{ borderColor: theme.border }}
        >
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div
                  className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider shrink-0"
                  style={{ color: theme.accent }}
                >
                  <Sun size={13} />
                  <span>{horizonDays === 1 ? 'Today' : `Agenda · ${horizonDays}D`}</span>
                </div>

                {/* Back / Forward step by active horizon */}
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setAnchorIsoDate((prev) => addDaysToIso(prev, -horizonDays))}
                    className="w-7 h-7 rounded-[2px] flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                    style={{ color: theme.textSecondary }}
                    title={`Previous ${horizonDays === 1 ? 'day' : `${horizonDays} days`}`}
                    aria-label={`Previous ${horizonDays === 1 ? 'day' : `${horizonDays} days`}`}
                  >
                    <ChevronLeft size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setAnchorIsoDate((prev) => addDaysToIso(prev, horizonDays))}
                    className="w-7 h-7 rounded-[2px] flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                    style={{ color: theme.textSecondary }}
                    title={`Next ${horizonDays === 1 ? 'day' : `${horizonDays} days`}`}
                    aria-label={`Next ${horizonDays === 1 ? 'day' : `${horizonDays} days`}`}
                  >
                    <ChevronRight size={15} />
                  </button>
                  {!agenda.isViewingRealToday && (
                    <button
                      type="button"
                      onClick={() => setAnchorIsoDate(agenda.realTodayIso)}
                      className="h-6 px-2 ml-0.5 rounded-[2px] text-[11px] font-semibold cursor-pointer hover:brightness-110 whitespace-nowrap"
                      style={{
                        backgroundColor: theme.accentTonal,
                        color: theme.accent,
                      }}
                      title="Jump back to today"
                    >
                      Today
                    </button>
                  )}
                </div>
              </div>

              {/* Temporary Horizon Switcher (does not overwrite Settings default) */}
              <div
                className="inline-flex items-center p-0.5 rounded-[2px] border shrink-0"
                style={{
                  borderColor: theme.border,
                  backgroundColor: theme.bgSurface,
                }}
                role="group"
                aria-label="Agenda horizon"
                title="Switch active agenda view temporarily (change default in Settings)"
              >
                {([1, 3, 7] as const).map((daysOption) => {
                  const isActive = horizonDays === daysOption;
                  return (
                    <button
                      key={daysOption}
                      type="button"
                      onClick={() => setHorizonDays(daysOption)}
                      className="h-6 px-2 rounded-[2px] text-[11px] font-bold tabular-nums transition-colors cursor-pointer whitespace-nowrap"
                      style={{
                        backgroundColor: isActive ? theme.accent : 'transparent',
                        color: isActive ? theme.accentForeground : theme.textSecondary,
                      }}
                      aria-pressed={isActive}
                      title={
                        daysOption === 1
                          ? '1-day view'
                          : daysOption === 3
                            ? '3-day view'
                            : '7-day week view'
                      }
                    >
                      {daysOption}D
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-1">
              <TodayDatePickerPopover
                label={headerLabel}
                anchorIso={agenda.anchorIso}
                realTodayIso={agenda.realTodayIso}
                horizonDays={horizonDays}
                existingDailyIsoDates={existingDailyIsoDates}
                theme={theme}
                onSelectDate={(iso) => setAnchorIsoDate(iso)}
              />
            </div>

            <p className="mt-0.5 text-xs tabular-nums" style={{ color: theme.textSecondary }}>
              {agenda.activeTotalCount === 0 && totalVisibleCalendarEventsAcrossRange === 0
                ? horizonDays === 1
                  ? agenda.isViewingRealToday
                    ? 'All clear for today'
                    : 'All clear for this date'
                  : `All clear across next ${horizonDays} days`
                : `${agenda.activeTotalCount} open`}
              {totalVisibleCalendarEventsAcrossRange > 0 &&
                ` · ${totalVisibleCalendarEventsAcrossRange} ${
                  totalVisibleCalendarEventsAcrossRange === 1 ? 'event' : 'events'
                }`}
              {agenda.overdueTasks.length > 0 && ` · ${agenda.overdueTasks.length} overdue`}
              {agenda.reminders.length > 0 &&
                horizonDays === 1 &&
                ` · ${agenda.reminders.length} ${agenda.reminders.length === 1 ? 'reminder' : 'reminders'}`}
              {agenda.inboxTasks.length > 0 && ` · ${agenda.inboxTasks.length} inbox`}
              {agenda.completedTodayCount > 0 && ` · ${agenda.completedTodayCount} done`}
            </p>
          </div>

          <div className="w-full sm:w-auto flex flex-nowrap items-center gap-1.5 sm:gap-2 shrink-0 max-w-full overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {onQuickAddToday && (
              <>
                <button
                  type="button"
                  onClick={() => onQuickAddToday('todo')}
                  className="min-h-[44px] sm:min-h-[38px] flex-1 basis-0 min-w-0 sm:flex-none px-1 sm:px-2.5 rounded-[2px] border text-sm sm:text-xs font-medium flex items-center justify-center gap-1 sm:gap-1.5 hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer whitespace-nowrap"
                  style={{ borderColor: theme.border, color: theme.textPrimary }}
                  title="Add Inbox item to todo.txt"
                  aria-label="Add Inbox item"
                >
                  <Plus
                    size={16}
                    className="w-4 h-4 sm:w-[13px] sm:h-[13px] shrink-0"
                    style={{ color: theme.accent }}
                  />
                  <span className="sm:hidden">Inbox</span>
                  <span className="hidden sm:inline">Inbox item</span>
                </button>
                <button
                  type="button"
                  onClick={() => onQuickAddToday('daily')}
                  className="min-h-[44px] sm:min-h-[38px] flex-1 basis-0 min-w-0 sm:flex-none px-1 sm:px-2.5 rounded-[2px] border text-sm sm:text-xs font-medium flex items-center justify-center gap-1 sm:gap-1.5 hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer whitespace-nowrap"
                  style={{ borderColor: theme.border, color: theme.textPrimary }}
                  title="Add Daily item to Today"
                  aria-label="Add Daily item"
                >
                  <Plus
                    size={16}
                    className="w-4 h-4 sm:w-[13px] sm:h-[13px] shrink-0"
                    style={{ color: theme.accent }}
                  />
                  <span className="sm:hidden">Daily</span>
                  <span className="hidden sm:inline">Daily item</span>
                </button>
              </>
            )}
            {!showCalendarSection && (
              <button
                type="button"
                onClick={() => icsInputRef.current?.click()}
                className="min-h-[44px] sm:min-h-[38px] flex-1 basis-0 min-w-0 sm:flex-none px-1 sm:px-2.5 rounded-[2px] border text-sm sm:text-xs font-medium flex items-center justify-center gap-1 sm:gap-1.5 hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer whitespace-nowrap"
                style={{ borderColor: theme.border, color: theme.textPrimary }}
                title="Load an .ics calendar file for Agenda"
                aria-label="Load .ics calendar file"
              >
                <CalendarPlus
                  size={16}
                  className="w-4 h-4 sm:w-[13px] sm:h-[13px] shrink-0"
                  style={{ color: theme.accent }}
                />
                <span className="sm:hidden">.ics</span>
                <span className="hidden sm:inline">Load .ics</span>
              </button>
            )}
            {onUpdateSettings && (
              <button
                type="button"
                onClick={(e) => {
                  if (orderPopover) {
                    setOrderPopover(null);
                    return;
                  }
                  const rect = e.currentTarget.getBoundingClientRect();
                  setOrderPopover({
                    anchorRect: {
                      top: rect.top,
                      bottom: rect.bottom,
                      left: rect.left,
                      right: rect.right,
                    },
                    triggerEl: e.currentTarget,
                  });
                }}
                className="min-h-[44px] sm:min-h-[38px] flex-1 basis-0 min-w-0 sm:flex-none px-1 sm:px-2.5 rounded-[2px] border text-sm sm:text-xs font-medium flex items-center justify-center gap-1 sm:gap-1.5 hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer whitespace-nowrap"
                style={{
                  borderColor: orderPopover ? theme.accent : theme.border,
                  backgroundColor: orderPopover ? theme.accentTonal : 'transparent',
                  color: orderPopover ? theme.accent : theme.textPrimary,
                }}
                title="Reorder Today tab headings"
                aria-label="Reorder Today headings"
                aria-expanded={Boolean(orderPopover)}
              >
                <ArrowUpDown
                  size={16}
                  className="w-4 h-4 sm:w-[13px] sm:h-[13px] shrink-0"
                  style={{ color: theme.accent }}
                />
                <span>Order</span>
              </button>
            )}
          </div>
        </section>

        {/* Anchor Day Heading when in Multi-Day mode */}
        {horizonDays > 1 && hasScheduledAnchorContent && (
          <div className="flex items-baseline gap-2">
            <h2
              className="text-sm font-bold tracking-tight"
              style={{ color: anchorDay.isRealToday ? theme.accent : theme.textPrimary }}
            >
              {anchorDay.shortLabel}
            </h2>
            <span className="text-[11px] tabular-nums" style={{ color: theme.textSecondary }}>
              {anchorDay.formattedHeader}
            </span>
          </div>
        )}

        {/* Empty State when anchor day has nothing scheduled and no Inbox / Previous Days */}
        {!hasAnyOrderedAnchorContent && (
          <div
            className="py-8 px-4 border rounded-[2px] text-center space-y-2.5"
            style={{
              backgroundColor: theme.bgSurface,
              borderColor: theme.border,
            }}
          >
            <p className="text-sm font-semibold" style={{ color: theme.textPrimary }}>
              {agenda.isViewingRealToday
                ? 'Nothing scheduled for today.'
                : `Nothing scheduled for ${anchorDay.formattedHeader}.`}
            </p>
            <p className="text-xs max-w-md mx-auto" style={{ color: theme.textSecondary }}>
              Tasks with <span className="font-mono">due:{agenda.todayIso}</span>,{' '}
              <span className="font-mono">t:{agenda.todayIso}</span>, Daily Notes checklists, and{' '}
              <span className="font-mono">@time</span> reminders appear here automatically.
            </p>
            <div className="pt-1 flex flex-wrap items-center justify-center gap-2">
              {agenda.isViewingRealToday && !agenda.hasTodayDailySection && (
                <button
                  type="button"
                  onClick={onCreateTodaySection}
                  className="min-h-[40px] px-3 rounded-[2px] text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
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
                className="min-h-[40px] px-3 rounded-[2px] border text-xs font-medium cursor-pointer hover:bg-black/5 dark:hover:bg-white/5 whitespace-nowrap"
                style={{ borderColor: theme.border, color: theme.textPrimary }}
              >
                Open todo.txt
              </button>
            </div>
          </div>
        )}

        {/* Single Ordered Vertical Column honoring user heading order */}
        {hasAnyOrderedAnchorContent && (
          <div className="space-y-6">{orderedSectionIds.map((id) => renderOrderedSection(id))}</div>
        )}

        {/* Upcoming Multi-Day Sections (3D / 7D) */}
        {showAnyContentInRange && upcomingDays.length > 0 && (
          <div className="space-y-6 pt-2">
            {upcomingDays.map((day) => renderUpcomingDaySection(day))}
          </div>
        )}

        {/* Collapsible Completed Footer */}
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
                <span>
                  {agenda.isViewingRealToday
                    ? 'Completed Today'
                    : `Completed ${anchorDay.shortLabel}`}
                </span>
                <span className="tabular-nums">({agenda.completedTodayCount})</span>
              </span>
              <span className="text-[11px]">{completedExpanded ? 'Hide' : 'Show'}</span>
            </button>

            {completedExpanded && (
              <div className="pt-1">
                {agenda.completedTasks.map((task) => renderTodoRow(task))}
                {agenda.completedChecklist.map((item) => renderDailyChecklistRow(item))}
              </div>
            )}
          </section>
        )}
      </div>

      {/* Shared Daily Notes Status & Admonition Selector Menu */}
      <CheckboxStatusMenu
        isOpen={Boolean(statusMenu)}
        anchorRect={statusMenu?.anchorRect ?? null}
        triggerEl={statusMenu?.triggerEl ?? null}
        currentMarker={statusMenu?.currentMarker ?? null}
        currentAdmonition={statusMenu?.currentAdmonition ?? null}
        theme={theme}
        onSelect={(marker) => {
          if (!statusMenu) return;
          const active = statusMenu;
          setStatusMenu(null);

          if (marker === '<') {
            if (settings.autoMigrateScheduledToTodo && onAutoMigrateScheduledLines) {
              onAutoMigrateScheduledLines([active.lineIndex]);
              return;
            }
            if (active.scope === 'previous-day') {
              onUpdatePreviousDayItemStatus?.(active.lineIndex, '<');
            } else {
              onSetDailyChecklistMarker?.(active.lineIndex, active.rawLine, '<');
            }
            if (onMigrateDailyLinesToTodo) {
              const todayIso = getLocalTodayString();
              setTodoMigration({
                lineIndices: [active.lineIndex],
                draft: {
                  defaultCreationDate: todayIso,
                  sourceHasSectionDate: Boolean(active.sourceIsoDate),
                  items: [
                    {
                      id: `mig-${active.lineIndex}`,
                      body: active.body,
                      priority: '',
                      creationDate: active.sourceIsoDate || todayIso,
                      hasDetectedSectionDate: Boolean(active.sourceIsoDate),
                    },
                  ],
                },
              });
            }
            return;
          }

          if (active.scope === 'previous-day') {
            onUpdatePreviousDayItemStatus?.(active.lineIndex, marker);
          } else {
            onSetDailyChecklistMarker?.(active.lineIndex, active.rawLine, marker);
          }
        }}
        onSelectAdmonition={(symbol) => {
          if (!statusMenu) return;
          const active = statusMenu;
          setStatusMenu(null);
          onToggleDailyChecklistAdmonition?.(active.lineIndex, active.rawLine, symbol);
        }}
        onClose={() => setStatusMenu(null)}
      />

      {/* Shared Reminder Early Alerts (−) & Postpone (+) Popover */}
      <ReminderTimingPopover
        isOpen={Boolean(timingPopover && activeTimingReminder)}
        anchorRect={timingPopover?.anchorRect ?? null}
        triggerEl={timingPopover?.triggerEl ?? null}
        reminder={activeTimingReminder}
        theme={theme}
        onAdjust={(rem, adj) => onAdjustReminderTiming(rem, adj)}
        onClose={() => setTimingPopover(null)}
      />

      {/* Today Section Reorder Popover */}
      {onUpdateSettings && (
        <TodaySectionOrderPopover
          isOpen={Boolean(orderPopover)}
          anchorRect={orderPopover?.anchorRect ?? null}
          triggerEl={orderPopover?.triggerEl ?? null}
          sectionOrder={orderedSectionIds}
          theme={theme}
          onChangeOrder={(nextOrder) =>
            onUpdateSettings({
              ...settings,
              todaySectionOrder: nextOrder,
            })
          }
          onResetOrder={() =>
            onUpdateSettings({
              ...settings,
              todaySectionOrder: [...DEFAULT_TODAY_SECTION_ORDER],
            })
          }
          onClose={() => setOrderPopover(null)}
        />
      )}

      {/* [<] Scheduled -> todo.txt Draft Export Modal */}
      {todoMigration &&
        (() => {
          const todoNote = findTodoNote(notes, settings);
          const dailyNote = findDailyNotesNote(notes, settings);
          return (
            <Suspense fallback={null}>
              <SendToTodoModal
                isOpen={Boolean(todoMigration)}
                onClose={() => setTodoMigration(null)}
                initialDraft={todoMigration.draft}
                sourceNoteName={dailyNote?.name || 'daily-notes.md'}
                todoContent={todoNote?.content ?? ''}
                todoFileName={todoNote?.name || 'todo.txt'}
                theme={theme}
                onConfirm={(formattedLines) => {
                  const indices = todoMigration.lineIndices;
                  setTodoMigration(null);
                  onMigrateDailyLinesToTodo?.(indices, formattedLines);
                }}
              />
            </Suspense>
          );
        })()}
    </div>
  );
};
