import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Calendar,
  Clock,
  Repeat,
  EyeOff,
  Trash2,
  Ban,
  CalendarPlus,
  Plus,
  Tag,
  AtSign,
} from 'lucide-react';
import { ThemeDefinition } from '../../types';
import { StructuredTodoTask, buildTodoLine } from '../../utils/structuredTodo';
import { getLocalDateOffsetString, getLocalTodayString } from '../../utils/dateFormatter';
import { getTodoPriorityColor } from '../../utils/todoFilter';

interface StructuredTaskEditModalProps {
  isOpen: boolean;
  onClose: () => void;
  task: StructuredTodoTask | null;
  theme: ThemeDefinition;
  onSaveTask: (lineNumber: number, newRawLine: string) => void;
  onDeleteTask: (lineNumber: number) => void;
  onCompleteTask: (lineNumber: number) => void;
  onCancelTask: (lineNumber: number) => void;
  onSendToDailyNote?: (rawLine: string) => void;
  availableProjects?: string[];
  availableContexts?: string[];
}

const COMMON_PRIORITIES = ['A', 'B', 'C', 'D', 'L', 'W', 'Z'];
const ALL_LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

export const StructuredTaskEditModal: React.FC<StructuredTaskEditModalProps> = ({
  isOpen,
  onClose,
  task,
  theme,
  onSaveTask,
  onDeleteTask,
  onCompleteTask,
  onCancelTask,
  onSendToDailyNote,
  availableProjects = [],
  availableContexts = [],
}) => {
  const isLight = theme.type === 'light';
  const todayStr = useMemo(() => getLocalTodayString(), []);

  // Form State
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<string | null>(null);
  const [dueDate, setDueDate] = useState<string>('');
  const [thresholdDate, setThresholdDate] = useState<string>('');
  const [recurrence, setRecurrence] = useState<string>('');
  const [selectedProjects, setSelectedProjects] = useState<string[]>([]);
  const [selectedContexts, setSelectedContexts] = useState<string[]>([]);
  const [isHidden, setIsHidden] = useState(false);
  const [newProjectInput, setNewProjectInput] = useState('');
  const [newContextInput, setNewContextInput] = useState('');
  const [showAllPriorities, setShowAllPriorities] = useState(false);

  // Sync state when task changes or modal opens
  useEffect(() => {
    if (task) {
      setDescription(task.cleanDescription);
      setPriority(task.meta.priority || null);
      setDueDate(task.meta.dueDate || '');
      setThresholdDate(task.meta.thresholdDate || '');
      // Extract recurrence rule if present
      const recMatch = task.raw.match(/(?:^|\s)rec:(\+?\d+[dbwmyDBWMY])(?=\s|$)/);
      setRecurrence(recMatch ? recMatch[1] : '');
      setSelectedProjects([...task.meta.projects]);
      setSelectedContexts([...task.meta.contexts]);
      setIsHidden(task.meta.isHidden);
      setNewProjectInput('');
      setNewContextInput('');
      setShowAllPriorities(false);
    }
  }, [task, isOpen]);

  if (!isOpen || !task) return null;

  const handleSave = () => {
    const status = task.meta.isCancelled ? 'cancelled' : task.meta.isDone ? 'completed' : 'active';

    const newRawLine = buildTodoLine({
      description,
      priority,
      creationDate: task.meta.creationDate,
      dueDate: dueDate || null,
      thresholdDate: thresholdDate || null,
      recurrence: recurrence || null,
      projects: selectedProjects,
      contexts: selectedContexts,
      isHidden,
      status,
      todayStr,
    });

    onSaveTask(task.lineNumber, newRawLine);
    onClose();
  };

  const handleAddProject = () => {
    const clean = newProjectInput.trim().replace(/^\+/, '');
    if (clean && !selectedProjects.includes(clean)) {
      setSelectedProjects((prev) => [...prev, clean]);
    }
    setNewProjectInput('');
  };

  const handleToggleProject = (proj: string) => {
    setSelectedProjects((prev) =>
      prev.includes(proj) ? prev.filter((p) => p !== proj) : [...prev, proj]
    );
  };

  const handleAddContext = () => {
    const clean = newContextInput.trim().replace(/^@/, '');
    if (clean && !selectedContexts.includes(clean)) {
      setSelectedContexts((prev) => [...prev, clean]);
    }
    setNewContextInput('');
  };

  const handleToggleContext = (ctx: string) => {
    setSelectedContexts((prev) =>
      prev.includes(ctx) ? prev.filter((c) => c !== ctx) : [...prev, ctx]
    );
  };

  // Merge available with selected projects/contexts
  const allProjects = Array.from(new Set([...availableProjects, ...selectedProjects])).filter(
    Boolean
  );
  const allContexts = Array.from(new Set([...availableContexts, ...selectedContexts])).filter(
    Boolean
  );

  const previewLine = buildTodoLine({
    description,
    priority,
    creationDate: task.meta.creationDate,
    dueDate: dueDate || null,
    thresholdDate: thresholdDate || null,
    recurrence: recurrence || null,
    projects: selectedProjects,
    contexts: selectedContexts,
    isHidden,
    status: task.meta.isCancelled ? 'cancelled' : task.meta.isDone ? 'completed' : 'active',
    todayStr,
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-3 sm:px-4 pt-[calc(1rem+var(--safe-area-top,0px))] pb-[calc(1rem+var(--safe-area-bottom,0px)+var(--app-keyboard-offset-bottom,0px))] bg-black/65 select-none">
      <div
        className="w-full max-w-lg rounded-[2px] border flex flex-col max-h-[calc(100dvh-2rem-var(--safe-area-top,0px)-var(--safe-area-bottom,0px)-var(--app-keyboard-offset-bottom,0px))]"
        style={{
          backgroundColor: theme.bgSurface,
          borderColor: theme.border,
          color: theme.textPrimary,
        }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between px-4 py-3 border-b shrink-0"
          style={{ borderColor: theme.border }}
        >
          <div className="flex items-center gap-2">
            <span
              className="text-xs font-bold uppercase tracking-wider"
              style={{ color: theme.accent }}
            >
              Edit Task · Line {task.lineNumber}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1 rounded-[2px] hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* 1. Description Input */}
          <div className="space-y-1">
            <label className="text-xs font-semibold block" style={{ color: theme.textSecondary }}>
              Description
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              className="w-full px-3 py-2 rounded-[2px] border text-xs sm:text-sm outline-none resize-none font-sans"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
              placeholder="What needs to be done?"
            />
          </div>

          {/* 2. Priority Selection */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold" style={{ color: theme.textSecondary }}>
                Priority
              </label>
              <button
                type="button"
                onClick={() => setShowAllPriorities((prev) => !prev)}
                className="text-[11px] hover:underline cursor-pointer"
                style={{ color: theme.accent }}
              >
                {showAllPriorities ? 'Show Focus Tiers' : 'Show All A–Z'}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPriority(null)}
                className="px-2.5 py-1 rounded-[2px] text-xs font-medium border cursor-pointer transition-colors"
                style={{
                  backgroundColor: priority === null ? theme.accentTonal : theme.bgSurfaceContainer,
                  borderColor: priority === null ? theme.accent : theme.border,
                  color: priority === null ? theme.accent : theme.textSecondary,
                }}
              >
                None
              </button>

              {(showAllPriorities ? ALL_LETTERS : COMMON_PRIORITIES).map((letter) => {
                const isSelected = priority === letter;
                const pColor = getTodoPriorityColor(letter, isLight);
                return (
                  <button
                    key={letter}
                    type="button"
                    onClick={() => setPriority(letter)}
                    className="min-w-[28px] px-2 py-1 rounded-[2px] text-xs font-bold border cursor-pointer transition-all"
                    style={{
                      color: pColor.color,
                      backgroundColor: isSelected ? pColor.bg : theme.bgSurfaceContainer,
                      borderColor: isSelected ? pColor.color : theme.border,
                      boxShadow: isSelected ? `0 0 0 1px ${pColor.color}` : 'none',
                    }}
                  >
                    ({letter})
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Dates Grid: Due Date & Threshold Date */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Due Date (due:) */}
            <div
              className="space-y-1.5 p-2.5 rounded-[2px] border"
              style={{ borderColor: theme.border, backgroundColor: theme.bgSurfaceContainer }}
            >
              <div className="flex items-center justify-between text-xs">
                <span
                  className="font-semibold inline-flex items-center gap-1"
                  style={{ color: theme.textPrimary }}
                >
                  <Clock size={12} style={{ color: theme.accent }} />
                  <span>Due Date (due:)</span>
                </span>
                {dueDate && (
                  <button
                    type="button"
                    onClick={() => setDueDate('')}
                    className="text-[11px] hover:underline cursor-pointer"
                    style={{ color: theme.textSecondary }}
                  >
                    Clear
                  </button>
                )}
              </div>

              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full px-2 py-1 rounded-[2px] border text-xs outline-none font-mono"
                style={{
                  backgroundColor: theme.bgSurface,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                }}
              />

              <div className="flex items-center gap-1 text-[11px]">
                <button
                  type="button"
                  onClick={() => setDueDate(todayStr)}
                  className="px-2 py-0.5 rounded-[2px] border cursor-pointer"
                  style={{ backgroundColor: theme.bgSurface, borderColor: theme.border }}
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => setDueDate(getLocalDateOffsetString(1))}
                  className="px-2 py-0.5 rounded-[2px] border cursor-pointer"
                  style={{ backgroundColor: theme.bgSurface, borderColor: theme.border }}
                >
                  Tomorrow
                </button>
                <button
                  type="button"
                  onClick={() => setDueDate(getLocalDateOffsetString(7))}
                  className="px-2 py-0.5 rounded-[2px] border cursor-pointer"
                  style={{ backgroundColor: theme.bgSurface, borderColor: theme.border }}
                >
                  +1w
                </button>
              </div>
            </div>

            {/* Threshold Date (t:) */}
            <div
              className="space-y-1.5 p-2.5 rounded-[2px] border"
              style={{ borderColor: theme.border, backgroundColor: theme.bgSurfaceContainer }}
            >
              <div className="flex items-center justify-between text-xs">
                <span
                  className="font-semibold inline-flex items-center gap-1"
                  style={{ color: theme.textPrimary }}
                >
                  <Calendar size={12} style={{ color: theme.accent }} />
                  <span>Threshold Date (t:)</span>
                </span>
                {thresholdDate && (
                  <button
                    type="button"
                    onClick={() => setThresholdDate('')}
                    className="text-[11px] hover:underline cursor-pointer"
                    style={{ color: theme.textSecondary }}
                  >
                    Clear
                  </button>
                )}
              </div>

              <input
                type="date"
                value={thresholdDate}
                onChange={(e) => setThresholdDate(e.target.value)}
                className="w-full px-2 py-1 rounded-[2px] border text-xs outline-none font-mono"
                style={{
                  backgroundColor: theme.bgSurface,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                }}
              />

              <div className="flex items-center gap-1 text-[11px]">
                <button
                  type="button"
                  onClick={() => setThresholdDate(todayStr)}
                  className="px-2 py-0.5 rounded-[2px] border cursor-pointer"
                  style={{ backgroundColor: theme.bgSurface, borderColor: theme.border }}
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => setThresholdDate(getLocalDateOffsetString(1))}
                  className="px-2 py-0.5 rounded-[2px] border cursor-pointer"
                  style={{ backgroundColor: theme.bgSurface, borderColor: theme.border }}
                >
                  Tomorrow
                </button>
                <button
                  type="button"
                  onClick={() => setThresholdDate(getLocalDateOffsetString(7))}
                  className="px-2 py-0.5 rounded-[2px] border cursor-pointer"
                  style={{ backgroundColor: theme.bgSurface, borderColor: theme.border }}
                >
                  +1w
                </button>
              </div>
            </div>
          </div>

          {/* 4. Recurrence & Hidden */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
            {/* Recurrence (rec:) */}
            <div className="space-y-1.5">
              <label
                className="text-xs font-semibold inline-flex items-center gap-1"
                style={{ color: theme.textSecondary }}
              >
                <Repeat size={12} style={{ color: theme.accent }} />
                <span>Recurrence (rec:)</span>
              </label>
              <div className="flex items-center gap-1">
                <input
                  type="text"
                  value={recurrence}
                  onChange={(e) => setRecurrence(e.target.value)}
                  placeholder="+1d, +1w, +1m"
                  className="flex-1 px-2.5 py-1 rounded-[2px] border text-xs outline-none font-mono"
                  style={{
                    backgroundColor: theme.bgSurfaceContainer,
                    borderColor: theme.border,
                    color: theme.textPrimary,
                  }}
                />
                {recurrence && (
                  <button
                    type="button"
                    onClick={() => setRecurrence('')}
                    className="px-2 py-1 rounded-[2px] text-xs border cursor-pointer"
                    style={{ borderColor: theme.border, color: theme.textSecondary }}
                  >
                    Clear
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1 text-[11px]">
                {['+1d', '+1w', '+2w', '+1m', '+1y'].map((token) => (
                  <button
                    key={token}
                    type="button"
                    onClick={() => setRecurrence(token)}
                    className="px-1.5 py-0.5 rounded-[2px] border cursor-pointer"
                    style={{
                      backgroundColor:
                        recurrence === token ? theme.accentTonal : theme.bgSurfaceContainer,
                      borderColor: recurrence === token ? theme.accent : theme.border,
                      color: recurrence === token ? theme.accent : theme.textSecondary,
                    }}
                  >
                    {token}
                  </button>
                ))}
              </div>
            </div>

            {/* Hidden Flag (h:1) */}
            <div className="space-y-1.5 pt-4">
              <label
                onClick={() => setIsHidden((prev) => !prev)}
                className="flex items-center gap-2 p-2 rounded-[2px] border cursor-pointer"
                style={{
                  backgroundColor: isHidden ? theme.accentTonal : theme.bgSurfaceContainer,
                  borderColor: isHidden ? theme.accent : theme.border,
                }}
              >
                <EyeOff
                  size={14}
                  style={{ color: isHidden ? theme.accent : theme.textSecondary }}
                />
                <div className="min-w-0 flex-1">
                  <div
                    className="text-xs font-semibold"
                    style={{ color: isHidden ? theme.accent : theme.textPrimary }}
                  >
                    Hide Task (h:1)
                  </div>
                  <div className="text-[11px]" style={{ color: theme.textSecondary }}>
                    Conceal from default views
                  </div>
                </div>
              </label>
            </div>
          </div>

          {/* 5. Projects (+project) */}
          <div className="space-y-1.5">
            <label
              className="text-xs font-semibold inline-flex items-center gap-1"
              style={{ color: theme.textSecondary }}
            >
              <Tag size={12} style={{ color: theme.accent }} />
              <span>Projects (+tag)</span>
            </label>
            <div className="flex flex-wrap items-center gap-1.5">
              {allProjects.map((proj) => {
                const active = selectedProjects.includes(proj);
                return (
                  <button
                    key={proj}
                    type="button"
                    onClick={() => handleToggleProject(proj)}
                    className="px-2 py-0.5 rounded-[2px] text-xs font-medium border cursor-pointer transition-colors"
                    style={{
                      backgroundColor: active ? theme.accentTonal : theme.bgSurfaceContainer,
                      borderColor: active ? theme.accent : theme.border,
                      color: active ? theme.accent : theme.textSecondary,
                    }}
                  >
                    +{proj}
                  </button>
                );
              })}
              <div className="inline-flex items-center gap-1">
                <input
                  type="text"
                  value={newProjectInput}
                  onChange={(e) => setNewProjectInput(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), handleAddProject())}
                  placeholder="+add"
                  className="w-20 px-1.5 py-0.5 rounded-[2px] border text-xs outline-none"
                  style={{
                    backgroundColor: theme.bgSurfaceContainer,
                    borderColor: theme.border,
                    color: theme.textPrimary,
                  }}
                />
                <button
                  type="button"
                  onClick={handleAddProject}
                  className="p-1 rounded-[2px] border cursor-pointer hover:brightness-110"
                  style={{ backgroundColor: theme.bgSurfaceContainer, borderColor: theme.border }}
                >
                  <Plus size={11} />
                </button>
              </div>
            </div>
          </div>

          {/* 6. Contexts (@context) */}
          <div className="space-y-1.5">
            <label
              className="text-xs font-semibold inline-flex items-center gap-1"
              style={{ color: theme.textSecondary }}
            >
              <AtSign size={12} style={{ color: theme.accent }} />
              <span>Contexts (@context)</span>
            </label>
            <div className="flex flex-wrap items-center gap-1.5">
              {allContexts.map((ctx) => {
                const active = selectedContexts.includes(ctx);
                return (
                  <button
                    key={ctx}
                    type="button"
                    onClick={() => handleToggleContext(ctx)}
                    className="px-2 py-0.5 rounded-[2px] text-xs font-medium border cursor-pointer transition-colors"
                    style={{
                      backgroundColor: active ? theme.accentTonal : theme.bgSurfaceContainer,
                      borderColor: active ? theme.accent : theme.border,
                      color: active ? theme.accent : theme.textSecondary,
                    }}
                  >
                    @{ctx}
                  </button>
                );
              })}
              <div className="inline-flex items-center gap-1">
                <input
                  type="text"
                  value={newContextInput}
                  onChange={(e) => setNewContextInput(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), handleAddContext())}
                  placeholder="@add"
                  className="w-20 px-1.5 py-0.5 rounded-[2px] border text-xs outline-none"
                  style={{
                    backgroundColor: theme.bgSurfaceContainer,
                    borderColor: theme.border,
                    color: theme.textPrimary,
                  }}
                />
                <button
                  type="button"
                  onClick={handleAddContext}
                  className="p-1 rounded-[2px] border cursor-pointer hover:brightness-110"
                  style={{ backgroundColor: theme.bgSurfaceContainer, borderColor: theme.border }}
                >
                  <Plus size={11} />
                </button>
              </div>
            </div>
          </div>

          {/* Live Syntax Preview */}
          <div className="pt-2 border-t" style={{ borderColor: theme.border }}>
            <div
              className="text-[11px] font-mono select-all break-all p-2 rounded-[2px]"
              style={{ backgroundColor: theme.bgSurfaceContainer, color: theme.textSecondary }}
            >
              {previewLine}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div
          className="flex flex-wrap items-center justify-between gap-2 p-3 border-t shrink-0"
          style={{ borderColor: theme.border }}
        >
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                onDeleteTask(task.lineNumber);
                onClose();
              }}
              className="p-2 rounded-[2px] border text-red-500 hover:bg-red-500/10 transition-colors cursor-pointer"
              title="Delete task"
            >
              <Trash2 size={15} />
            </button>

            <button
              type="button"
              onClick={() => {
                onCancelTask(task.lineNumber);
                onClose();
              }}
              className="p-2 rounded-[2px] border hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
              style={{ borderColor: theme.border, color: theme.textSecondary }}
              title="Cancel task (status:cancelled)"
            >
              <Ban size={15} />
            </button>

            {onSendToDailyNote && (
              <button
                type="button"
                onClick={() => {
                  onSendToDailyNote(previewLine);
                  onClose();
                }}
                className="p-2 rounded-[2px] border hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
                style={{ borderColor: theme.border, color: theme.textSecondary }}
                title="Send raw copy to today's Daily Note"
              >
                <CalendarPlus size={15} />
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                onCompleteTask(task.lineNumber);
                onClose();
              }}
              className="px-2.5 py-1.5 rounded-[2px] border text-xs font-semibold cursor-pointer hover:brightness-110"
              style={{
                backgroundColor: task.meta.isDone ? theme.bgSurfaceContainer : theme.accentTonal,
                borderColor: theme.accent,
                color: theme.accent,
              }}
            >
              {task.meta.isDone ? 'Restore Task' : 'Complete'}
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-[2px] text-xs font-semibold cursor-pointer hover:bg-black/10 dark:hover:bg-white/10"
              style={{ color: theme.textSecondary }}
            >
              Cancel
            </button>

            <button
              type="button"
              onClick={handleSave}
              className="px-4 py-1.5 rounded-[2px] text-xs font-bold cursor-pointer hover:brightness-110"
              style={{
                backgroundColor: theme.accent,
                color: isLight ? '#ffffff' : '#000000',
              }}
            >
              Save Task
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
