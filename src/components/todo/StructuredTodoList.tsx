import React from 'react';
import { CheckCircle2, FilterX, Plus, ListTodo } from 'lucide-react';
import { ThemeDefinition } from '../../types';
import { StructuredTodoTask } from '../../utils/structuredTodo';
import { StructuredTaskCard } from './StructuredTaskCard';

interface StructuredTodoListProps {
  tasks: StructuredTodoTask[];
  theme: ThemeDefinition;
  isSelectMode: boolean;
  selectedLineNumbers: Set<number>;
  onToggleSelectLine: (lineNo: number) => void;
  onToggleCompleteLine: (lineNo: number) => void;
  onSelectTaskForEdit: (task: StructuredTodoTask) => void;
  onQuickAdd?: () => void;
  fontSize?: number;
  totalDocTasksCount: number;
  hasActiveFilters: boolean;
  onClearFilters: () => void;
}

export const StructuredTodoList: React.FC<StructuredTodoListProps> = ({
  tasks,
  theme,
  isSelectMode,
  selectedLineNumbers,
  onToggleSelectLine,
  onToggleCompleteLine,
  onSelectTaskForEdit,
  onQuickAdd,
  fontSize = 14,
  totalDocTasksCount,
  hasActiveFilters,
  onClearFilters,
}) => {
  if (tasks.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-6 text-center select-none min-h-[280px]">
        {totalDocTasksCount === 0 ? (
          <div className="space-y-3 max-w-sm">
            <div
              className="w-12 h-12 rounded-[2px] mx-auto flex items-center justify-center border"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                borderColor: theme.border,
                color: theme.accent,
              }}
            >
              <ListTodo size={24} />
            </div>
            <div className="space-y-1">
              <h3 className="text-sm font-bold" style={{ color: theme.textPrimary }}>
                No tasks in todo.txt
              </h3>
              <p className="text-xs leading-relaxed" style={{ color: theme.textSecondary }}>
                Your task list is empty. Add a task using Quick Add or start typing your projects
                and contexts.
              </p>
            </div>
            {onQuickAdd && (
              <button
                type="button"
                onClick={onQuickAdd}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[2px] text-xs font-semibold cursor-pointer transition-all hover:brightness-110"
                style={{
                  backgroundColor: theme.accent,
                  color: theme.type === 'dark' ? '#000000' : '#ffffff',
                }}
              >
                <Plus size={14} />
                <span>Add Task</span>
              </button>
            )}
          </div>
        ) : hasActiveFilters ? (
          <div className="space-y-3 max-w-sm">
            <div
              className="w-12 h-12 rounded-[2px] mx-auto flex items-center justify-center border"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                borderColor: theme.border,
                color: theme.textSecondary,
              }}
            >
              <FilterX size={24} />
            </div>
            <div className="space-y-1">
              <h3 className="text-sm font-bold" style={{ color: theme.textPrimary }}>
                No matching tasks
              </h3>
              <p className="text-xs leading-relaxed" style={{ color: theme.textSecondary }}>
                No tasks match your active filters ({totalDocTasksCount} total tasks in file).
              </p>
            </div>
            <button
              type="button"
              onClick={onClearFilters}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[2px] text-xs font-semibold cursor-pointer border hover:brightness-110"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                borderColor: theme.border,
                color: theme.accent,
              }}
            >
              <CheckCircle2 size={13} />
              <span>Clear All Filters</span>
            </button>
          </div>
        ) : (
          <div className="space-y-1">
            <p className="text-xs" style={{ color: theme.textSecondary }}>
              No visible tasks.
            </p>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto px-2 sm:px-4 py-2 space-y-1.5 pb-24 sm:pb-28">
      {tasks.map((task) => (
        <StructuredTaskCard
          key={`${task.lineNumber}-${task.raw}`}
          task={task}
          theme={theme}
          isSelectMode={isSelectMode}
          isSelected={selectedLineNumbers.has(task.lineNumber)}
          onToggleSelect={() => onToggleSelectLine(task.lineNumber)}
          onToggleComplete={() => onToggleCompleteLine(task.lineNumber)}
          onClick={() => onSelectTaskForEdit(task)}
          fontSize={fontSize}
        />
      ))}
    </div>
  );
};
