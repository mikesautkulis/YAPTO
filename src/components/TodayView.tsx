import React, { lazy, Suspense, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, CalendarPlus } from 'lucide-react';
import {
  AppSettings,
  CalendarEventItem,
  NoteFile,
  ThemeDefinition,
  TodaySectionId,
} from '../types';
import { getReminderSnoozeMap } from '../services/dailyReminderService';
import { openDeviceCalendarEvent } from '../services/calendarService';
import { collectDailySectionSignatures, formatCalendarTimeToken } from '../utils/dailyCalendar';
import {
  extractDailyDateHeadings,
  extractPreviousDayOpenItems,
  PreviousDayOpenItem,
  PreviousDayTargetStatus,
} from '../utils/dailyNotes';
import { getLocalTodayString } from '../utils/dateFormatter';
import { CheckboxAdmonitionSymbol, MarkdownCheckboxMarker } from '../utils/markdownCheckboxes';
import {
  addDaysToIso,
  AgendaSnoozeMap,
  buildSevenDayPlanningStrip,
  buildTodayAgenda,
  parseIsoToLocalDate,
  shouldShowTodayCalendarSection,
  TodayDailyChecklistItem,
  TodayReminderAgendaItem,
  TodayTodoAgendaItem,
} from '../utils/todayAgenda';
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
import { CheckboxStatusMenu } from './CheckboxStatusMenu';
import { ReminderTimingPopover } from './ReminderTimingPopover';
import { TodaySectionOrderPopover } from './TodaySectionOrderPopover';
import { TodayHeaderBar } from './today/TodayHeaderBar';
import {
  makeChecklistGroupKey,
  TodayCalendarEventRow,
  TodayChecklistRow,
  TodayReminderRow,
  TodaySectionHeader,
  TodayTodoRow,
} from './today/TodayRowRenderers';
import { useTodayCalendarData } from './today/useTodayCalendarData';
import { useChecklistGroupDrag } from './today/useChecklistGroupDrag';
import {
  TodayAnchorCalendarSection,
  TodayPreviousDaysSection,
  TodayUpcomingDaySection,
} from './today/TodaySectionPanels';
import { TodayWeekStrip, TodoRescheduleDragPayload } from './today/TodayWeekStrip';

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
  const [pendingScheduleTask, setPendingScheduleTask] = useState<TodayTodoAgendaItem | null>(null);
  const [rescheduleMode, setRescheduleMode] = useState<'due' | 't'>('due');

  React.useEffect(() => {
    setHorizonDays(defaultHorizon);
  }, [defaultHorizon]);

  const { activeDrag, handleStartChecklistDrag, registerChecklistRowRef } =
    useChecklistGroupDrag(onReorderDailyChecklist);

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

  const snoozeMap = useMemo(() => {
    const rawSnoozes = getReminderSnoozeMap();
    const map: AgendaSnoozeMap = {};
    for (const [key, entry] of Object.entries(rawSnoozes)) {
      if (entry && typeof entry.fireAtMs === 'number') {
        map[key] = { snoozeUntilMs: entry.fireAtMs };
      }
    }
    return map;
  }, [snoozeRevision]);

  const agenda = useMemo(() => {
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
    snoozeMap,
    anchorIsoDate,
    horizonDays,
  ]);

  const weekStrip = useMemo(() => {
    return buildSevenDayPlanningStrip(
      todoNote?.content ?? '',
      doneNote?.content ?? '',
      dailyNote?.content ?? '',
      settings,
      {
        snoozeMap,
        anchorIsoDate,
      }
    );
  }, [
    todoNote?.content,
    doneNote?.content,
    dailyNote?.content,
    settings.dailyNotesDateFormat,
    settings.showHiddenTasks,
    settings.hideSomedayZTasks,
    snoozeMap,
    anchorIsoDate,
  ]);

  const handleRescheduleTodoTask = (
    task: TodayTodoAgendaItem,
    targetIsoDate: string,
    mode: 'due' | 't'
  ) => {
    if (!onEditTodoTask) return;
    const draft: TodoInlineEditDraft = {
      title: task.title,
      priority: task.priority,
      dueDate: mode === 'due' ? targetIsoDate : task.dueDate,
      thresholdDate: mode === 't' ? targetIsoDate : task.thresholdDate,
      projects: task.projects,
      contexts: task.contexts,
    };
    const err = onEditTodoTask(task.lineNumber, task.rawLine, draft);
    if (err) {
      onNotify?.(err);
      return;
    }
    setPendingScheduleTask(null);
  };

  const handleDropTaskOnStripDate = (payload: TodoRescheduleDragPayload, targetIsoDate: string) => {
    const candidates = [
      ...agenda.overdueTasks,
      ...agenda.inboxTasks,
      ...agenda.days.flatMap((d) => d.tasks),
    ];
    const matched = candidates.find(
      (t) => !t.isDone && t.lineNumber === payload.lineNumber && t.rawLine === payload.rawLine
    );
    if (!matched) {
      onNotify?.('Could not locate dragged task. Try again.');
      return;
    }
    handleRescheduleTodoTask(matched, targetIsoDate, rescheduleMode);
  };

  const {
    isNativeCalendarSupported,
    calendarStatus,
    calendarPermission,
    calendarError,
    isCalendarRefreshing,
    hasConnectedCalendarSource,
    icsInputRef,
    getFilteredEventsForDate,
    totalVisibleCalendarEventsAcrossRange,
    handleConnectNativeCalendar,
    handleIcsFilesPicked,
    triggerCalendarReload,
    openIcsFilePicker,
  } = useTodayCalendarData({
    days: agenda.days,
    excludedCalendarIds: settings.dailyCalendarExcludedIds,
    includeAllDay: settings.dailyCalendarIncludeAllDay,
    onNotify,
  });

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
    <TodaySectionHeader
      title={title}
      count={count}
      theme={theme}
      urgent={options?.urgent}
      action={options?.action}
    />
  );

  const renderTodoRow = (item: TodayTodoAgendaItem, dayLabel?: string) => {
    const editorKey = `todo:${item.lineNumber}`;
    const canEdit = !item.isDone && item.source === 'todo' && Boolean(onEditTodoTask);
    const isExpanded = canEdit && expandedEditorKey === editorKey;
    const isScheduling =
      canEdit && pendingScheduleTask !== null && pendingScheduleTask.lineNumber === item.lineNumber;

    return (
      <TodayTodoRow
        key={item.id}
        item={item}
        dayLabel={dayLabel}
        realTodayIso={agenda.realTodayIso}
        projectSuggestions={todoTagSuggestions.projects}
        contextSuggestions={todoTagSuggestions.contexts}
        theme={theme}
        isExpanded={isExpanded}
        canEdit={canEdit}
        isScheduling={isScheduling}
        onStartSchedule={
          canEdit
            ? () => {
                if (isScheduling) {
                  setPendingScheduleTask(null);
                  return;
                }
                setExpandedEditorKey(null);
                setPendingScheduleTask(item);
                if (!item.dueDate && item.thresholdDate) {
                  setRescheduleMode('t');
                } else {
                  setRescheduleMode('due');
                }
              }
            : undefined
        }
        onToggleTask={() => {
          if (pendingScheduleTask?.lineNumber === item.lineNumber) {
            setPendingScheduleTask(null);
          }
          onToggleTodoTask(item.source, item.lineNumber);
        }}
        onToggleEditor={() => {
          setPendingScheduleTask(null);
          setExpandedEditorKey(isExpanded ? null : editorKey);
        }}
        onCancelEditor={() => setExpandedEditorKey(null)}
        onSaveEdit={
          onEditTodoTask
            ? (draft) => {
                const err = onEditTodoTask(item.lineNumber, item.rawLine, draft);
                if (!err) setExpandedEditorKey(null);
                return err;
              }
            : undefined
        }
        onJumpToSource={() => onJumpToSource(item.source, Math.max(0, item.lineNumber - 1))}
      />
    );
  };

  const renderReminderRow = (rem: TodayReminderAgendaItem, rowDayIso: string) => {
    const editorKey = `rem:${rem.id}`;
    const canEdit = Boolean(onEditReminder);
    const isExpanded = canEdit && expandedEditorKey === editorKey;
    const isTimingOpen =
      timingPopover !== null &&
      (timingPopover.reminderId === rem.id || timingPopover.lineIndex === rem.lineIndex);

    return (
      <TodayReminderRow
        key={rem.id}
        rem={rem}
        rowDayIso={rowDayIso}
        realTodayIso={agenda.realTodayIso}
        theme={theme}
        canEdit={canEdit}
        isExpanded={isExpanded}
        isTimingOpen={isTimingOpen}
        onMarkDone={() => onMarkReminderDone(rem)}
        onJumpToSource={() => onJumpToSource('daily-notes', rem.lineIndex)}
        onToggleEditor={() => setExpandedEditorKey(isExpanded ? null : editorKey)}
        onCancelEditor={() => setExpandedEditorKey(null)}
        onSaveEdit={
          onEditReminder
            ? (draft) => {
                const err = onEditReminder(rem, draft);
                if (!err) setExpandedEditorKey(null);
                return err;
              }
            : undefined
        }
        onToggleTiming={(anchorRect, triggerEl) => {
          if (isTimingOpen) {
            setTimingPopover(null);
            return;
          }
          setTimingPopover({
            reminderId: rem.id,
            lineIndex: rem.lineIndex,
            anchorRect,
            triggerEl,
          });
        }}
      />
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
    const isDraggingThis = activeDrag !== null && activeDrag.sourceLineIndex === item.lineIndex;
    const isMenuOpenHere = statusMenu?.scope === scope && statusMenu.lineIndex === item.lineIndex;
    const editorKey = rowOptions?.editorKey ?? `chk:${item.lineIndex}`;
    const canEdit = (isPrevDay || !item.isDone) && Boolean(onEditDailyChecklist);
    const isExpanded = canEdit && expandedEditorKey === editorKey;

    return (
      <TodayChecklistRow
        key={item.id}
        item={item}
        theme={theme}
        realTodayIso={agenda.realTodayIso}
        scope={scope}
        isDraggingThis={isDraggingThis}
        isMenuOpenHere={isMenuOpenHere}
        canEdit={canEdit}
        isExpanded={isExpanded}
        showHandle={Boolean(dragOptions?.showHandle)}
        showMigrateButton={
          !isPrevDay && !item.isDone && item.marker === '<' && Boolean(onMigrateDailyLinesToTodo)
        }
        parentTrail={rowOptions?.parentTrail}
        primaryDisabled={rowOptions?.primaryDisabled}
        primaryAriaLabel={rowOptions?.primaryAriaLabel}
        primaryTitle={rowOptions?.primaryTitle}
        borderEdge={rowOptions?.borderEdge ?? 'bottom'}
        registerRef={(el) => registerChecklistRowRef(item.lineIndex, el)}
        onStartDrag={
          dragOptions
            ? (e) =>
                handleStartChecklistDrag(
                  e,
                  dragOptions.groupKey,
                  item,
                  dragOptions.groupLineIndices
                )
            : undefined
        }
        onPrimaryClick={
          rowOptions?.onPrimaryClick ?? (() => onToggleDailyChecklist(item.lineIndex))
        }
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
        onMigrateToTodo={
          onMigrateDailyLinesToTodo
            ? () => {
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
              }
            : undefined
        }
        onToggleEditor={() => setExpandedEditorKey(isExpanded ? null : editorKey)}
        onCancelEditor={() => setExpandedEditorKey(null)}
        onSaveEdit={
          onEditDailyChecklist
            ? (draft) => {
                const err = onEditDailyChecklist(item.lineIndex, item.rawLine, draft);
                if (!err) setExpandedEditorKey(null);
                return err;
              }
            : undefined
        }
        onJumpToSource={() => onJumpToSource('daily-notes', item.lineIndex)}
        onWikiLinkClick={onWikiLinkClick}
        onTagClick={onTagClick}
      />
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
  ) => (
    <TodayCalendarEventRow
      key={`${targetIsoDate}-${ev.id}`}
      ev={ev}
      formattedTime={formatCalendarEventTime(ev)}
      alreadyInDaily={alreadyInDaily}
      targetIsoDate={targetIsoDate}
      canOpenInDeviceCalendar={ev.source === 'android' && isNativeCalendarSupported}
      theme={theme}
      onOpenEvent={() => void handleOpenCalendarEvent(ev)}
      onSaveToDaily={
        onSaveCalendarEventToDaily ? () => onSaveCalendarEventToDaily(ev, targetIsoDate) : undefined
      }
      onCopyToTodo={
        onCopyCalendarEventToTodo ? () => onCopyCalendarEventToTodo(ev, targetIsoDate) : undefined
      }
    />
  );

  const hasHiddenAnchorCalendarByFilter =
    anchorCalendar.diag.hiddenByCalendarCount > 0 ||
    anchorCalendar.diag.hiddenByAllDayCount > 0 ||
    anchorCalendar.diag.allCalendarsExcluded;
  const showCalendarSection = shouldShowTodayCalendarSection({
    visibleEventCount: anchorCalendar.visible.length,
    hasConnectedCalendarSource,
    hasHiddenByFilter: hasHiddenAnchorCalendarByFilter,
    calendarStatus,
  });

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
        return (
          <TodayAnchorCalendarSection
            key="calendar"
            theme={theme}
            settings={settings}
            todayIso={agenda.todayIso}
            anchorCalendar={anchorCalendar}
            signatures={dailySectionSignaturesByDate[agenda.todayIso]}
            calendarStatus={calendarStatus}
            calendarError={calendarError}
            calendarPermission={calendarPermission}
            isNativeCalendarSupported={isNativeCalendarSupported}
            hasConnectedCalendarSource={hasConnectedCalendarSource}
            isCalendarRefreshing={isCalendarRefreshing}
            onOpenIcsPicker={openIcsFilePicker}
            onOpenCalendarImport={onOpenCalendarImport}
            onReloadCalendars={triggerCalendarReload}
            onConnectNativeCalendar={() => void handleConnectNativeCalendar()}
            renderCalendarEventRow={renderCalendarEventRow}
          />
        );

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
          <TodayPreviousDaysSection
            key="previousDays"
            theme={theme}
            realTodayIso={agenda.realTodayIso}
            previousDaysExpanded={previousDaysExpanded}
            previousDayItemsCount={previousDayItems.length}
            previousDayGroups={previousDayGroups}
            activeDrag={activeDrag}
            canReorderDailyChecklist={Boolean(onReorderDailyChecklist)}
            canUpdatePreviousDayItemStatus={Boolean(onUpdatePreviousDayItemStatus)}
            onToggleExpanded={() => setPreviousDaysExpanded((prev) => !prev)}
            onOpenRolloverModal={onOpenRolloverModal}
            onUpdatePreviousDayItemStatus={onUpdatePreviousDayItemStatus}
            renderDailyChecklistRow={renderDailyChecklistRow}
          />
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
        <TodayHeaderBar
          headerLabel={headerLabel}
          anchorIso={agenda.anchorIso}
          realTodayIso={agenda.realTodayIso}
          isViewingRealToday={agenda.isViewingRealToday}
          horizonDays={horizonDays}
          existingDailyIsoDates={existingDailyIsoDates}
          activeTotalCount={agenda.activeTotalCount}
          totalCalendarEventsCount={totalVisibleCalendarEventsAcrossRange}
          overdueCount={agenda.overdueTasks.length}
          reminderCount={agenda.reminders.length}
          inboxCount={agenda.inboxTasks.length}
          completedTodayCount={agenda.completedTodayCount}
          showCalendarSection={showCalendarSection}
          orderPopoverOpen={Boolean(orderPopover)}
          theme={theme}
          onStepDays={(delta) => setAnchorIsoDate((prev) => addDaysToIso(prev, delta))}
          onSelectDate={(iso) => setAnchorIsoDate(iso)}
          onJumpRealToday={() => setAnchorIsoDate(agenda.realTodayIso)}
          onSelectHorizon={(daysOption) => setHorizonDays(daysOption)}
          onQuickAddToday={onQuickAddToday}
          onLoadIcsClick={openIcsFilePicker}
          onToggleOrderPopover={
            onUpdateSettings
              ? (anchorRect, triggerEl) => {
                  if (orderPopover) {
                    setOrderPopover(null);
                    return;
                  }
                  setOrderPopover({ anchorRect, triggerEl });
                }
              : undefined
          }
        />

        <TodayWeekStrip
          strip={weekStrip}
          pendingTask={pendingScheduleTask}
          rescheduleMode={rescheduleMode}
          theme={theme}
          onSelectDate={(iso) => setAnchorIsoDate(iso)}
          onChangeRescheduleMode={(mode) => setRescheduleMode(mode)}
          onCommitReschedule={(targetIso) => {
            if (!pendingScheduleTask) return;
            handleRescheduleTodoTask(pendingScheduleTask, targetIso, rescheduleMode);
          }}
          onDropTaskOnDate={onEditTodoTask ? handleDropTaskOnStripDate : undefined}
          onCancelReschedule={() => setPendingScheduleTask(null)}
        />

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
            {upcomingDays.map((day) => (
              <TodayUpcomingDaySection
                key={day.isoDate}
                day={day}
                theme={theme}
                settings={settings}
                dayCalendarVisible={getFilteredEventsForDate(day.isoDate).visible}
                signatures={dailySectionSignaturesByDate[day.isoDate]}
                onJumpToSource={onJumpToSource}
                renderCalendarEventRow={renderCalendarEventRow}
                renderReminderRow={renderReminderRow}
                renderTodoRow={renderTodoRow}
                renderDailyChecklistList={renderDailyChecklistList}
              />
            ))}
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
