import React, { useEffect, useState } from 'react';
import { CalendarDays, X } from 'lucide-react';
import type { ThemeDefinition } from '../../types';
import type { TodayTodoAgendaItem, TodayWeekStripSnapshot } from '../../utils/todayAgenda';

export const TODO_RESCHEDULE_DRAG_MIME = 'application/x-task-reschedule';

export interface TodoRescheduleDragPayload {
  lineNumber: number;
  rawLine: string;
}

export function serializeTodoReschedulePayload(payload: TodoRescheduleDragPayload): string {
  return JSON.stringify(payload);
}

export function parseTodoReschedulePayload(raw: string): TodoRescheduleDragPayload | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<TodoRescheduleDragPayload>;
    if (typeof parsed.lineNumber === 'number' && typeof parsed.rawLine === 'string') {
      return { lineNumber: parsed.lineNumber, rawLine: parsed.rawLine };
    }
  } catch {
    // Ignore malformed drag data
  }
  return null;
}

export interface TodayWeekStripProps {
  strip: TodayWeekStripSnapshot;
  pendingTask: TodayTodoAgendaItem | null;
  rescheduleMode: 'due' | 't';
  theme: ThemeDefinition;
  onSelectDate: (isoDate: string) => void;
  onChangeRescheduleMode: (mode: 'due' | 't') => void;
  onCommitReschedule: (targetIsoDate: string) => void;
  onDropTaskOnDate?: (payload: TodoRescheduleDragPayload, targetIsoDate: string) => void;
  onCancelReschedule: () => void;
}

export const TodayWeekStrip: React.FC<TodayWeekStripProps> = ({
  strip,
  pendingTask,
  rescheduleMode,
  theme,
  onSelectDate,
  onChangeRescheduleMode,
  onCommitReschedule,
  onDropTaskOnDate,
  onCancelReschedule,
}) => {
  const [dragOverIso, setDragOverIso] = useState<string | null>(null);
  const isRescheduling = pendingTask !== null;

  useEffect(() => {
    if (!isRescheduling) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCancelReschedule();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isRescheduling, onCancelReschedule]);

  const currentTaskTargetIso = pendingTask
    ? rescheduleMode === 'due'
      ? pendingTask.dueDate
      : pendingTask.thresholdDate
    : null;

  return (
    <section className="space-y-2" aria-label="7-day planning strip">
      {pendingTask && (
        <div
          className="px-2.5 py-2 rounded-[2px] border flex flex-wrap items-center justify-between gap-2"
          style={{
            borderColor: theme.accent,
            backgroundColor: theme.accentTonal,
          }}
        >
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <CalendarDays size={14} className="shrink-0" style={{ color: theme.accent }} />
            <div className="min-w-0 text-xs leading-tight">
              <span className="font-semibold truncate block" style={{ color: theme.textPrimary }}>
                {pendingTask.title}
              </span>
              <span className="text-[11px]" style={{ color: theme.textSecondary }}>
                Tap a day below to set {rescheduleMode === 'due' ? 'due date' : 'start date'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <div
              className="inline-flex items-center p-0.5 rounded-[2px] border"
              style={{
                borderColor: theme.border,
                backgroundColor: theme.bgSurface,
              }}
              role="group"
              aria-label="Reschedule date field"
            >
              {(['due', 't'] as const).map((mode) => {
                const active = rescheduleMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => onChangeRescheduleMode(mode)}
                    className="min-h-[32px] sm:min-h-[28px] px-2 rounded-[2px] text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
                    style={{
                      backgroundColor: active ? theme.accent : 'transparent',
                      color: active ? theme.accentForeground : theme.textSecondary,
                    }}
                    aria-pressed={active}
                  >
                    {mode === 'due' ? 'Due date' : 'Start date'}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={onCancelReschedule}
              className="min-h-[36px] sm:min-h-[32px] px-2 rounded-[2px] border text-[11px] font-medium flex items-center gap-1 hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer whitespace-nowrap"
              style={{
                borderColor: theme.border,
                backgroundColor: theme.bgSurface,
                color: theme.textSecondary,
              }}
              aria-label="Cancel task reschedule"
              title="Cancel reschedule (Esc)"
            >
              <X size={13} />
              <span>Cancel</span>
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
        {strip.days.map((day) => {
          const isDropTarget = dragOverIso === day.isoDate;
          const isCurrentTaskDate = isRescheduling && currentTaskTargetIso === day.isoDate;
          const highlightSelected = !isRescheduling && day.isSelectedAnchor;
          const hasWork = day.totalActiveCount > 0;

          const countColor =
            day.overdueCount > 0
              ? '#ef4444'
              : highlightSelected || isDropTarget
                ? theme.accent
                : hasWork
                  ? theme.textPrimary
                  : theme.textSecondary;

          const ariaLabel = isRescheduling
            ? `Set ${rescheduleMode === 'due' ? 'due date' : 'start date'} to ${day.weekdayShort} ${day.dayNumber} (${day.isoDate})`
            : `${day.weekdayShort} ${day.dayNumber}, ${day.totalActiveCount} open ${
                day.totalActiveCount === 1 ? 'item' : 'items'
              }`;

          const titleParts: string[] = [day.isoDate];
          if (day.overdueCount > 0) titleParts.push(`${day.overdueCount} overdue`);
          if (day.dueCount > 0) titleParts.push(`${day.dueCount} due`);
          if (day.thresholdCount > 0) titleParts.push(`${day.thresholdCount} starting`);
          if (day.reminderCount > 0) titleParts.push(`${day.reminderCount} reminders`);
          if (day.checklistCount > 0) titleParts.push(`${day.checklistCount} checklist`);

          return (
            <button
              key={day.isoDate}
              type="button"
              onClick={() => {
                if (isRescheduling) {
                  onCommitReschedule(day.isoDate);
                } else {
                  onSelectDate(day.isoDate);
                }
              }}
              onDragOver={(e) => {
                if (!onDropTaskOnDate) return;
                if (e.dataTransfer.types.includes(TODO_RESCHEDULE_DRAG_MIME)) {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (dragOverIso !== day.isoDate) {
                    setDragOverIso(day.isoDate);
                  }
                }
              }}
              onDragLeave={() => {
                if (dragOverIso === day.isoDate) {
                  setDragOverIso(null);
                }
              }}
              onDrop={(e) => {
                if (!onDropTaskOnDate) return;
                setDragOverIso(null);
                const raw = e.dataTransfer.getData(TODO_RESCHEDULE_DRAG_MIME);
                const payload = parseTodoReschedulePayload(raw);
                if (!payload) return;
                e.preventDefault();
                onDropTaskOnDate(payload, day.isoDate);
              }}
              className={`min-h-[56px] sm:min-h-[52px] px-1 py-1.5 rounded-[2px] border flex flex-col items-center justify-between transition-colors cursor-pointer select-none ${
                isRescheduling
                  ? 'border-dashed hover:border-solid hover:bg-black/[0.04] dark:hover:bg-white/[0.04]'
                  : 'hover:bg-black/[0.03] dark:hover:bg-white/[0.03]'
              }`}
              style={{
                borderColor:
                  isDropTarget || highlightSelected || isCurrentTaskDate
                    ? theme.accent
                    : day.isRealToday
                      ? `${theme.accent}66`
                      : theme.border,
                backgroundColor:
                  isDropTarget || highlightSelected
                    ? theme.accentTonal
                    : isCurrentTaskDate
                      ? theme.bgSurfaceContainer
                      : theme.bgSurface,
              }}
              aria-label={ariaLabel}
              aria-pressed={!isRescheduling ? day.isSelectedAnchor : undefined}
              title={titleParts.join(' · ')}
            >
              <span
                className="text-[10px] font-bold uppercase tracking-wider leading-none"
                style={{
                  color:
                    highlightSelected || day.isRealToday || isDropTarget
                      ? theme.accent
                      : theme.textSecondary,
                }}
              >
                {day.weekdayShort}
              </span>

              <span
                className="text-[14px] font-bold tabular-nums leading-tight"
                style={{
                  color: highlightSelected || isDropTarget ? theme.accent : theme.textPrimary,
                }}
              >
                {day.dayNumber}
              </span>

              <span
                className={`text-[10px] font-semibold tabular-nums leading-none ${
                  hasWork ? '' : 'opacity-35'
                }`}
                style={{ color: countColor }}
              >
                {hasWork ? day.totalActiveCount : '–'}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
};
