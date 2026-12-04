import React from 'react';
import {
  Check,
  CheckSquare,
  Square,
  Repeat,
  EyeOff,
  ChevronRight,
  Ban,
  Clock,
  Calendar,
} from 'lucide-react';
import { ThemeDefinition } from '../../types';
import { StructuredTodoTask } from '../../utils/structuredTodo';
import { getTodoPriorityColor } from '../../utils/todoFilter';

interface StructuredTaskCardProps {
  task: StructuredTodoTask;
  theme: ThemeDefinition;
  isSelectMode: boolean;
  isSelected: boolean;
  onToggleSelect: () => void;
  onToggleComplete: () => void;
  onClick: () => void;
  fontSize?: number;
}

export const StructuredTaskCard: React.FC<StructuredTaskCardProps> = ({
  task,
  theme,
  isSelectMode,
  isSelected,
  onToggleSelect,
  onToggleComplete,
  onClick,
  fontSize = 14,
}) => {
  const isLight = theme.type === 'light';
  const isClosed = task.meta.isDone || task.meta.isCancelled;
  const isCancelled = task.meta.isCancelled;

  const priColor = task.meta.priority ? getTodoPriorityColor(task.meta.priority, isLight) : null;

  return (
    <div
      onClick={isSelectMode ? onToggleSelect : onClick}
      className="group relative flex items-start gap-2.5 p-2.5 sm:p-3 rounded-[2px] border transition-all cursor-pointer select-none"
      style={{
        backgroundColor: isSelected ? theme.bgSurfaceContainer : theme.bgSurface,
        borderColor: isSelected ? theme.accent : theme.border,
        boxShadow: isSelected ? `inset 2px 0 0 ${theme.accent}` : 'none',
      }}
    >
      {/* 1. Left Action Checkbox */}
      <div
        className="pt-0.5 shrink-0"
        onClick={(e) => {
          e.stopPropagation();
          if (isSelectMode) {
            onToggleSelect();
          } else {
            onToggleComplete();
          }
        }}
      >
        {isSelectMode ? (
          <button
            type="button"
            aria-label={isSelected ? 'Deselect task' : 'Select task'}
            className="w-5 h-5 rounded-[2px] flex items-center justify-center cursor-pointer transition-colors"
            style={{
              color: isSelected ? theme.accent : theme.textSecondary,
            }}
          >
            {isSelected ? <CheckSquare size={17} /> : <Square size={17} />}
          </button>
        ) : (
          <button
            type="button"
            aria-label={
              task.meta.isDone
                ? 'Restore task to active'
                : isCancelled
                  ? 'Restore cancelled task'
                  : 'Complete task'
            }
            className="w-5 h-5 rounded-[2px] border flex items-center justify-center cursor-pointer transition-colors hover:brightness-110"
            style={{
              backgroundColor: task.meta.isDone
                ? theme.accent
                : isCancelled
                  ? theme.bgSurfaceContainer
                  : 'transparent',
              borderColor: task.meta.isDone
                ? theme.accent
                : isCancelled
                  ? theme.textSecondary
                  : theme.border,
              color: task.meta.isDone ? (isLight ? '#ffffff' : '#000000') : theme.textSecondary,
            }}
          >
            {task.meta.isDone && <Check size={12} strokeWidth={3} />}
            {isCancelled && <Ban size={12} strokeWidth={2.5} />}
          </button>
        )}
      </div>

      {/* 2. Main Task Details */}
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-baseline gap-1.5">
          {/* Priority Badge */}
          {task.meta.priority && priColor && (
            <span
              className="inline-flex items-center px-1.5 py-0.5 rounded-[2px] text-[11px] font-bold tracking-wide shrink-0"
              style={{
                color: priColor.color,
                backgroundColor: priColor.bg,
                border: `1px solid ${priColor.color}33`,
              }}
            >
              ({task.meta.priority})
            </span>
          )}

          {/* Description Text */}
          <span
            className={`text-xs sm:text-sm leading-snug break-words ${
              isClosed ? 'line-through opacity-65' : ''
            }`}
            style={{
              color: isClosed ? theme.textSecondary : theme.textPrimary,
              fontSize: `${fontSize}px`,
            }}
          >
            {task.cleanDescription || task.raw}
          </span>
        </div>

        {/* 3. Tags and Metadata Row */}
        {(task.meta.projects.length > 0 ||
          task.meta.contexts.length > 0 ||
          task.dateExtraction.entries.length > 0 ||
          task.meta.hasRecurrence ||
          task.meta.isHidden) && (
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px]">
            {/* Projects (+project) */}
            {task.meta.projects.map((proj) => (
              <span
                key={proj}
                className="inline-flex items-center px-1.5 py-0.2 rounded-[2px] font-medium"
                style={{
                  backgroundColor: theme.accentTonal,
                  color: theme.accent,
                }}
              >
                +{proj}
              </span>
            ))}

            {/* Contexts (@context) */}
            {task.meta.contexts.map((ctx) => (
              <span
                key={ctx}
                className="inline-flex items-center px-1.5 py-0.2 rounded-[2px] font-medium"
                style={{
                  backgroundColor: theme.bgSurfaceContainer,
                  color: theme.textSecondary,
                  border: `1px solid ${theme.border}`,
                }}
              >
                @{ctx}
              </span>
            ))}

            {/* Due Date & Threshold Chips */}
            {task.dateExtraction.entries.map((dateEntry) => {
              const isDue = dateEntry.kind === 'due';
              const isOverdue = dateEntry.isOverdue && !isClosed;
              const isToday = dateEntry.relativeHint === 'today';

              let chipColor = theme.textSecondary;
              let chipBg = theme.bgSurfaceContainer;

              if (isDue && isOverdue) {
                chipColor = '#ef4444';
                chipBg = 'rgba(239, 68, 68, 0.15)';
              } else if (isDue && isToday) {
                chipColor = '#f59e0b';
                chipBg = 'rgba(245, 158, 11, 0.15)';
              }

              return (
                <span
                  key={`${dateEntry.kind}-${dateEntry.isoDate}`}
                  className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded-[2px] font-mono tabular-nums"
                  style={{
                    color: chipColor,
                    backgroundColor: chipBg,
                    border: `1px solid ${isOverdue ? '#ef444455' : theme.border}`,
                  }}
                  title={dateEntry.combinedText}
                >
                  {isDue ? <Clock size={10} /> : <Calendar size={10} />}
                  <span>{dateEntry.tokenText}</span>
                  <span className="opacity-75">({dateEntry.relativeHint})</span>
                </span>
              );
            })}

            {/* Recurrence tag */}
            {task.meta.hasRecurrence && (
              <span
                className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded-[2px] font-mono"
                style={{
                  backgroundColor: theme.bgSurfaceContainer,
                  color: theme.accent,
                }}
                title="Repeating task"
              >
                <Repeat size={10} />
                <span>rec</span>
              </span>
            )}

            {/* Hidden tag */}
            {task.meta.isHidden && (
              <span
                className="inline-flex items-center gap-1 px-1 py-0.2 rounded-[2px] text-[10px]"
                style={{
                  backgroundColor: theme.bgSurfaceContainer,
                  color: theme.textSecondary,
                }}
                title="Hidden task (h:1)"
              >
                <EyeOff size={10} />
                <span>h:1</span>
              </span>
            )}
          </div>
        )}
      </div>

      {/* 4. Right Chevron / Edit indicator */}
      {!isSelectMode && (
        <div
          className="pt-1 shrink-0 opacity-40 group-hover:opacity-100 transition-opacity"
          style={{ color: theme.textSecondary }}
        >
          <ChevronRight size={14} />
        </div>
      )}
    </div>
  );
};
