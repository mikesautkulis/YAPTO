import React, { useMemo, useState } from 'react';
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
} from 'lucide-react';
import { AppSettings, NoteFile, ThemeDefinition } from '../types';
import { getReminderSnoozeMap } from '../services/dailyReminderService';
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
  onToggleDailyChecklist: (lineIndex: number) => void;
  onMarkReminderDone: (reminder: TodayReminderAgendaItem) => void;
  onSnoozeReminder: (reminder: TodayReminderAgendaItem) => void;
  onCreateTodaySection: () => void;
  onOpenRolloverModal?: () => void;
  onJumpToSource: (target: 'todo' | 'done' | 'daily-notes', lineIndex: number) => void;
  onQuickAddToday?: (target: 'daily' | 'todo') => void;
}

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
  onToggleDailyChecklist,
  onMarkReminderDone,
  onSnoozeReminder,
  onCreateTodaySection,
  onOpenRolloverModal,
  onJumpToSource,
  onQuickAddToday,
}) => {
  const [completedExpanded, setCompletedExpanded] = useState(false);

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

    return (
      <div
        key={item.id}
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

  const renderDailyChecklistRow = (item: TodayDailyChecklistItem) => (
    <div
      key={item.id}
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
  );

  const hasTodoItems = agenda.overdueTasks.length > 0 || agenda.todayTasks.length > 0;
  const hasScheduleItems = agenda.reminders.length > 0 || agenda.dailyChecklist.length > 0;

  return (
    <div
      className="flex-1 min-h-0 overflow-y-auto px-3 sm:px-5 py-4"
      style={{ backgroundColor: theme.bgCanvas, color: theme.textPrimary }}
    >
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
              {agenda.activeTotalCount === 0
                ? 'All clear for today'
                : `${agenda.activeTotalCount} open`}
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

        {/* Empty State when nothing active */}
        {agenda.activeTotalCount === 0 && (
          <div
            className="py-10 px-4 border rounded-[2px] text-center space-y-3"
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
        )}

        {/* Responsive 2-column Desktop / 1-column Mobile Agenda Grid */}
        {agenda.activeTotalCount > 0 && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            {/* Column 1: Reminders + Daily Note Checklist */}
            <div className="space-y-6 min-w-0">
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
