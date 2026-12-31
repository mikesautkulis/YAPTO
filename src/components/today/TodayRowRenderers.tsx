import React from 'react';
import {
  ArrowUpRight,
  CalendarDays,
  CalendarPlus,
  Check,
  Clock,
  GripVertical,
  ListTodo,
  Pencil,
  Repeat,
} from 'lucide-react';
import type { CalendarEventItem, ThemeDefinition } from '../../types';
import { MARKDOWN_CHECKBOX_STATES } from '../../utils/markdownCheckboxes';
import type {
  TodayDailyChecklistItem,
  TodayReminderAgendaItem,
  TodayTodoAgendaItem,
} from '../../utils/todayAgenda';
import { stripInlineMarkdownForLabel } from '../../utils/todayChecklistFormat';
import type {
  DailyChecklistInlineEditDraft,
  ReminderInlineEditDraft,
  TodoInlineEditDraft,
} from '../../utils/todayInlineEdit';
import { CheckboxSplitButton } from '../CheckboxSplitButton';
import { TodayChecklistText } from '../TodayChecklistText';
import {
  ChecklistInlineEditorPanel,
  ReminderInlineEditorPanel,
  TodoInlineEditorPanel,
} from '../TodayInlineEditors';
import { serializeTodoReschedulePayload, TODO_RESCHEDULE_DRAG_MIME } from './TodayWeekStrip';

export const CHECKBOX_STATE_BY_MARKER = new Map(MARKDOWN_CHECKBOX_STATES.map((s) => [s.marker, s]));

export function makeChecklistGroupKey(dayIsoDate: string, subheading: string | null): string {
  return `${dayIsoDate}::${subheading ?? ''}`;
}

export function formatSnoozedUntilClock(epochMs: number): string {
  const dt = new Date(epochMs);
  return dt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export interface TodaySectionHeaderProps {
  title: string;
  count: number;
  theme: ThemeDefinition;
  urgent?: boolean;
  action?: React.ReactNode;
}

export const TodaySectionHeader: React.FC<TodaySectionHeaderProps> = ({
  title,
  count,
  theme,
  urgent,
  action,
}) => (
  <div
    className="flex items-center justify-between gap-2 pb-1.5 mb-1 border-b"
    style={{ borderColor: theme.border }}
  >
    <div className="flex items-baseline gap-2 min-w-0">
      <h2
        className="text-[11px] font-bold uppercase tracking-wider truncate"
        style={{ color: urgent ? '#ef4444' : theme.textSecondary }}
      >
        {title}
      </h2>
      <span
        className="text-[11px] tabular-nums font-semibold"
        style={{ color: urgent ? '#ef4444' : theme.textSecondary }}
      >
        {count}
      </span>
    </div>
    {action}
  </div>
);

export interface TodayTodoRowProps {
  item: TodayTodoAgendaItem;
  dayLabel?: string;
  realTodayIso: string;
  projectSuggestions: string[];
  contextSuggestions: string[];
  theme: ThemeDefinition;
  isExpanded: boolean;
  canEdit: boolean;
  isScheduling?: boolean;
  onStartSchedule?: () => void;
  onToggleTask: () => void;
  onToggleEditor: () => void;
  onCancelEditor: () => void;
  onSaveEdit?: (draft: TodoInlineEditDraft) => string | null;
  onJumpToSource: () => void;
}

export const TodayTodoRow: React.FC<TodayTodoRowProps> = ({
  item,
  dayLabel,
  realTodayIso,
  projectSuggestions,
  contextSuggestions,
  theme,
  isExpanded,
  canEdit,
  isScheduling = false,
  onStartSchedule,
  onToggleTask,
  onToggleEditor,
  onCancelEditor,
  onSaveEdit,
  onJumpToSource,
}) => {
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

  const canSchedule = canEdit && Boolean(onStartSchedule);

  return (
    <div>
      <div
        draggable={canSchedule}
        onDragStart={(e) => {
          if (!canSchedule) return;
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData(
            TODO_RESCHEDULE_DRAG_MIME,
            serializeTodoReschedulePayload({
              lineNumber: item.lineNumber,
              rawLine: item.rawLine,
            })
          );
          e.dataTransfer.setData('text/plain', item.title);
        }}
        className={`group flex items-stretch gap-1 transition-colors ${
          isExpanded ? '' : 'border-b hover:bg-black/[0.03] dark:hover:bg-white/[0.03]'
        }`}
        style={{
          borderColor: theme.border,
          backgroundColor: isScheduling
            ? theme.accentTonal
            : isExpanded
              ? theme.bgSurfaceContainer
              : undefined,
        }}
      >
        <button
          type="button"
          onClick={onToggleTask}
          className="w-11 min-h-[44px] shrink-0 flex items-center justify-center cursor-pointer"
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

        {canSchedule && (
          <button
            type="button"
            onClick={onStartSchedule}
            className={`w-10 min-h-[44px] shrink-0 flex items-center justify-center transition-opacity cursor-pointer ${
              isScheduling ? 'opacity-100' : 'opacity-50 hover:opacity-100'
            }`}
            style={{ color: isScheduling ? theme.accent : theme.textSecondary }}
            title={
              isScheduling ? 'Cancel reschedule' : 'Reschedule on 7-day strip (or drag to a day)'
            }
            aria-label={
              isScheduling ? `Cancel reschedule ${item.title}` : `Reschedule ${item.title}`
            }
            aria-pressed={isScheduling}
          >
            <CalendarDays size={13} />
          </button>
        )}

        {canEdit && (
          <button
            type="button"
            onClick={onToggleEditor}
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
          onClick={onJumpToSource}
          className="w-10 min-h-[44px] shrink-0 flex items-center justify-center opacity-50 hover:opacity-100 transition-opacity cursor-pointer"
          style={{ color: theme.textSecondary }}
          title={`Open in ${item.source === 'done' ? 'done.txt' : 'todo.txt'}`}
          aria-label={`Open ${item.title} in source file`}
        >
          <ArrowUpRight size={14} />
        </button>
      </div>

      {isExpanded && onSaveEdit && (
        <TodoInlineEditorPanel
          item={item}
          realTodayIso={realTodayIso}
          projectSuggestions={projectSuggestions}
          contextSuggestions={contextSuggestions}
          theme={theme}
          onCancel={onCancelEditor}
          onSave={onSaveEdit}
        />
      )}
    </div>
  );
};

export interface TodayReminderRowProps {
  rem: TodayReminderAgendaItem;
  rowDayIso: string;
  realTodayIso: string;
  theme: ThemeDefinition;
  canEdit: boolean;
  isExpanded: boolean;
  isTimingOpen: boolean;
  onMarkDone: () => void;
  onJumpToSource: () => void;
  onToggleEditor: () => void;
  onCancelEditor: () => void;
  onSaveEdit?: (draft: ReminderInlineEditDraft) => string | null;
  onToggleTiming: (
    rect: { top: number; bottom: number; left: number; right: number },
    triggerEl: HTMLElement
  ) => void;
}

export const TodayReminderRow: React.FC<TodayReminderRowProps> = ({
  rem,
  rowDayIso,
  realTodayIso,
  theme,
  canEdit,
  isExpanded,
  isTimingOpen,
  onMarkDone,
  onJumpToSource,
  onToggleEditor,
  onCancelEditor,
  onSaveEdit,
  onToggleTiming,
}) => {
  const hasActiveOffsets = rem.offsetLabels.length > 0;

  return (
    <div>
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
          onClick={onMarkDone}
          className="w-11 min-h-[44px] shrink-0 flex items-center justify-center cursor-pointer"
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
          onClick={onJumpToSource}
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
            onClick={onToggleEditor}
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

        <button
          type="button"
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            onToggleTiming(
              {
                top: rect.top,
                bottom: rect.bottom,
                left: rect.left,
                right: rect.right,
              },
              e.currentTarget
            );
          }}
          className={`min-w-[40px] min-h-[44px] shrink-0 flex items-center justify-center rounded-[2px] cursor-pointer transition-opacity ${
            isTimingOpen || hasActiveOffsets ? 'opacity-100' : 'opacity-65 hover:opacity-100'
          }`}
          style={{
            color: isTimingOpen || hasActiveOffsets ? theme.accent : theme.textSecondary,
            backgroundColor: isTimingOpen || hasActiveOffsets ? theme.accentTonal : 'transparent',
          }}
          title="Early alerts (−) & postpone (+)"
          aria-label={`Adjust timing for ${rem.title}`}
          aria-expanded={isTimingOpen}
        >
          <Clock size={14} />
        </button>
      </div>

      {isExpanded && onSaveEdit && (
        <ReminderInlineEditorPanel
          item={rem}
          realTodayIso={realTodayIso}
          theme={theme}
          onCancel={onCancelEditor}
          onSave={onSaveEdit}
        />
      )}
    </div>
  );
};

export interface TodayChecklistRowProps {
  item: TodayDailyChecklistItem;
  theme: ThemeDefinition;
  realTodayIso: string;
  scope: 'today' | 'previous-day';
  isDraggingThis: boolean;
  isMenuOpenHere: boolean;
  canEdit: boolean;
  isExpanded: boolean;
  showHandle: boolean;
  showMigrateButton: boolean;
  parentTrail?: string | null;
  primaryDisabled?: boolean;
  primaryAriaLabel?: string;
  primaryTitle?: string;
  borderEdge: 'top' | 'bottom';
  registerRef: (el: HTMLDivElement | null) => void;
  onStartDrag?: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onPrimaryClick: () => void;
  onMenuTrigger: (
    rect: { top: number; bottom: number; left: number; right: number },
    triggerEl: HTMLElement
  ) => void;
  onMigrateToTodo?: () => void;
  onToggleEditor: () => void;
  onCancelEditor: () => void;
  onSaveEdit?: (draft: DailyChecklistInlineEditDraft) => string | null;
  onJumpToSource: () => void;
  onWikiLinkClick?: (target: string) => void;
  onTagClick?: (tag: string) => void;
}

export const TodayChecklistRow: React.FC<TodayChecklistRowProps> = ({
  item,
  theme,
  realTodayIso,
  scope,
  isDraggingThis,
  isMenuOpenHere,
  canEdit,
  isExpanded,
  showHandle,
  showMigrateButton,
  parentTrail,
  primaryDisabled,
  primaryAriaLabel,
  primaryTitle,
  borderEdge,
  registerRef,
  onStartDrag,
  onPrimaryClick,
  onMenuTrigger,
  onMigrateToTodo,
  onToggleEditor,
  onCancelEditor,
  onSaveEdit,
  onJumpToSource,
  onWikiLinkClick,
  onTagClick,
}) => {
  const isPrevDay = scope === 'previous-day';
  const plainLabel = stripInlineMarkdownForLabel(item.body) || item.body;
  const badgeMeta = CHECKBOX_STATE_BY_MARKER.get(item.marker) ?? CHECKBOX_STATE_BY_MARKER.get(' ');
  const borderClass = borderEdge === 'top' ? 'border-t first:border-t-0' : 'border-b';
  const activeBorderClass = borderEdge === 'top' ? 'border-t' : 'border-b';

  return (
    <div ref={registerRef}>
      <div
        className={`group flex items-stretch gap-0.5 transition-colors ${
          isDraggingThis
            ? `opacity-85 z-10 relative ${activeBorderClass}`
            : isExpanded
              ? borderEdge === 'top'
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
        {showHandle && (
          <button
            type="button"
            disabled={isExpanded}
            onPointerDown={(e) => {
              if (isExpanded) return;
              onStartDrag?.(e);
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
          compactLeading={showHandle}
          primaryDisabled={primaryDisabled}
          primaryAriaLabel={
            primaryAriaLabel ?? (item.isDone ? `Reopen ${plainLabel}` : `Complete ${plainLabel}`)
          }
          primaryTitle={
            primaryTitle ??
            (item.isDone
              ? 'Reopen item (Undo available)'
              : badgeMeta
                ? `${badgeMeta.label} — click to mark complete`
                : 'Mark Daily Note item complete')
          }
          onPrimaryClick={onPrimaryClick}
          menuAriaLabel={`${isPrevDay ? 'Choose' : 'Change'} status or admonition for ${plainLabel}`}
          menuOpen={isMenuOpenHere}
          onMenuTrigger={onMenuTrigger}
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
          {(item.subheading || parentTrail) && (
            <div
              className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] truncate"
              style={{ color: theme.textSecondary }}
            >
              {item.subheading && <span>{item.subheading}</span>}
              {item.subheading && parentTrail && <span aria-hidden="true">·</span>}
              {parentTrail && <span className="truncate">{parentTrail}</span>}
            </div>
          )}
        </div>

        {showMigrateButton && onMigrateToTodo && (
          <button
            type="button"
            onClick={onMigrateToTodo}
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
            onClick={onToggleEditor}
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
          onClick={onJumpToSource}
          className="w-10 min-h-[44px] shrink-0 flex items-center justify-center opacity-60 hover:opacity-100 transition-opacity cursor-pointer"
          style={{ color: theme.textSecondary }}
          title="Open in Daily Notes"
          aria-label={`Open ${plainLabel} in Daily Notes`}
        >
          <ArrowUpRight size={14} />
        </button>
      </div>

      {isExpanded && onSaveEdit && (
        <ChecklistInlineEditorPanel
          item={item}
          realTodayIso={realTodayIso}
          theme={theme}
          onCancel={onCancelEditor}
          onSave={onSaveEdit}
        />
      )}
    </div>
  );
};

export interface TodayCalendarEventRowProps {
  ev: CalendarEventItem;
  formattedTime: string;
  alreadyInDaily: boolean;
  targetIsoDate: string;
  canOpenInDeviceCalendar: boolean;
  theme: ThemeDefinition;
  onOpenEvent: () => void;
  onSaveToDaily?: () => void;
  onCopyToTodo?: () => void;
}

export const TodayCalendarEventRow: React.FC<TodayCalendarEventRowProps> = ({
  ev,
  formattedTime,
  alreadyInDaily,
  targetIsoDate,
  canOpenInDeviceCalendar,
  theme,
  onOpenEvent,
  onSaveToDaily,
  onCopyToTodo,
}) => {
  const nowMs = Date.now();
  const isPastEvent = !ev.isAllDay && ev.endMs > 0 && ev.endMs < nowMs;
  const cleanTitle = ev.title?.trim() || '(Untitled event)';

  return (
    <div
      className="group flex items-stretch gap-1 border-b transition-colors hover:bg-black/[0.03] dark:hover:bg-white/[0.03]"
      style={{ borderColor: theme.border }}
    >
      <button
        type="button"
        onClick={onOpenEvent}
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
            {formattedTime}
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
        {onSaveToDaily && (
          <button
            type="button"
            onClick={onSaveToDaily}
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
        {onCopyToTodo && (
          <button
            type="button"
            onClick={onCopyToTodo}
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
