import React, { useEffect, useMemo, useState } from 'react';
import { Calendar, CheckSquare, Clock, ListTodo, Plus, Trash2, X } from 'lucide-react';
import { ThemeDefinition } from '../types';
import {
  applyDateTagToDraftBody,
  applyTagToDraftBody,
  buildActiveTodoDedupSet,
  DraftTodoItem,
  extractTodoTagSuggestions,
  formatDraftTodoLine,
  normalizeActiveTodoBodyForDedup,
  SelectionToTodoDraftBundle,
} from '../utils/todoSelectionExport';

interface SendToTodoModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialDraft: SelectionToTodoDraftBundle | null;
  sourceNoteName: string;
  todoContent: string;
  todoFileName?: string;
  theme: ThemeDefinition;
  onConfirm: (formattedLines: string[]) => void;
}

const PRIORITY_CHOICES = ['', 'A', 'B', 'C', 'D', 'L', 'W', 'Z'] as const;

export const SendToTodoModal: React.FC<SendToTodoModalProps> = ({
  isOpen,
  onClose,
  initialDraft,
  sourceNoteName,
  todoContent,
  todoFileName = 'todo.txt',
  theme,
  onConfirm,
}) => {
  const [items, setItems] = useState<DraftTodoItem[]>([]);
  const [sharedPriority, setSharedPriority] = useState<string>('');
  const [sharedCreationDate, setSharedCreationDate] = useState<string>('');
  const [dueDate, setDueDate] = useState<string>('');
  const [thresholdDate, setThresholdDate] = useState<string>('');
  const [projectInput, setProjectInput] = useState<string>('');
  const [contextInput, setContextInput] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !initialDraft) return;
    setItems(initialDraft.items.map((item) => ({ ...item })));
    const firstPri = initialDraft.items.length === 1 ? initialDraft.items[0].priority : '';
    const allSamePri =
      initialDraft.items.length > 0 &&
      initialDraft.items.every((it) => it.priority === initialDraft.items[0].priority);
    setSharedPriority(allSamePri ? initialDraft.items[0].priority : firstPri);
    setSharedCreationDate(initialDraft.defaultCreationDate || '');
    setDueDate('');
    setThresholdDate('');
    setProjectInput('');
    setContextInput('');
    setErrorMsg(null);
  }, [isOpen, initialDraft]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  const activeDedupSet = useMemo(() => buildActiveTodoDedupSet(todoContent), [todoContent]);
  const tagSuggestions = useMemo(() => extractTodoTagSuggestions(todoContent), [todoContent]);

  const previewRows = useMemo(() => {
    const seenInBatch = new Set<string>();
    return items.map((item) => {
      const formatted = formatDraftTodoLine(item);
      const norm = formatted ? normalizeActiveTodoBodyForDedup(formatted) : '';
      const isDuplicate = Boolean(norm && (activeDedupSet.has(norm) || seenInBatch.has(norm)));
      if (norm) seenInBatch.add(norm);
      return { item, formatted, isDuplicate };
    });
  }, [items, activeDedupSet]);

  if (!isOpen || !initialDraft) return null;

  const readyLines = previewRows
    .filter((row) => row.formatted.length > 0 && !row.isDuplicate)
    .map((row) => row.formatted);
  const nonEmptyLines = previewRows
    .filter((row) => row.formatted.length > 0)
    .map((row) => row.formatted);
  const duplicateCount = previewRows.filter(
    (row) => row.formatted.length > 0 && row.isDuplicate
  ).length;

  const handleSetPriority = (nextPri: string) => {
    setSharedPriority(nextPri);
    setItems((prev) => prev.map((it) => ({ ...it, priority: nextPri })));
  };

  const handleSetCreationDateAll = (nextDate: string) => {
    setSharedCreationDate(nextDate);
    setItems((prev) => prev.map((it) => ({ ...it, creationDate: nextDate })));
  };

  const handleSetDateTagAll = (tagKey: 'due' | 't', nextDate: string) => {
    if (tagKey === 'due') setDueDate(nextDate);
    else setThresholdDate(nextDate);
    setItems((prev) =>
      prev.map((it) => ({
        ...it,
        body: applyDateTagToDraftBody(it.body, tagKey, nextDate),
      }))
    );
  };

  const handleApplyTagAll = (prefix: '+' | '@', rawName: string) => {
    const trimmed = rawName.trim();
    if (!trimmed) return;
    setItems((prev) =>
      prev.map((it) => ({
        ...it,
        body: applyTagToDraftBody(it.body, prefix, trimmed),
      }))
    );
    if (prefix === '+') setProjectInput('');
    else setContextInput('');
    setErrorMsg(null);
  };

  const handleUpdateItemBody = (id: string, nextBody: string) => {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, body: nextBody } : it)));
    setErrorMsg(null);
  };

  const handleUpdateItemDate = (id: string, nextDate: string) => {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, creationDate: nextDate } : it)));
  };

  const handleRemoveItem = (id: string) => {
    setItems((prev) => prev.filter((it) => it.id !== id));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (nonEmptyLines.length === 0) {
      setErrorMsg('Enter at least one non-empty task to add.');
      return;
    }
    onConfirm(nonEmptyLines);
    onClose();
  };

  const isSingle = items.length <= 1;
  const taskNoun = items.length === 1 ? 'task' : 'tasks';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/60 backdrop-blur-[1px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="send-to-todo-modal-title"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full sm:max-w-lg rounded-t-2xl sm:rounded-[2px] border flex flex-col max-h-[90vh] overflow-hidden transition-transform duration-150"
        style={{
          backgroundColor: theme.bgSurface,
          borderColor: theme.border,
          color: theme.textPrimary,
        }}
      >
        {/* Mobile grab handle */}
        <div className="sm:hidden flex justify-center pt-2.5 pb-0.5 shrink-0">
          <span
            className="w-10 h-1 rounded-full opacity-35"
            style={{ backgroundColor: theme.textSecondary }}
          />
        </div>

        {/* Header */}
        <div
          className="px-4 py-3 border-b flex items-center justify-between gap-2 shrink-0"
          style={{ borderColor: theme.border }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <ListTodo size={18} style={{ color: theme.accent }} className="shrink-0" />
            <div className="min-w-0">
              <h2
                id="send-to-todo-modal-title"
                className="text-sm font-bold leading-tight truncate"
              >
                Add to {todoFileName}
              </h2>
              <p
                className="text-[11px] tabular-nums truncate"
                style={{ color: theme.textSecondary }}
              >
                {sourceNoteName} · {items.length} {taskNoun} ·{' '}
                {initialDraft.sourceHasSectionDate ? 'Daily section date' : "Today's date"}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] -mr-2 rounded-[2px] flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        {/* Form Body */}
        <div className="p-4 space-y-3.5 overflow-y-auto flex-1">
          {/* Task Input(s) */}
          {isSingle ? (
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="send-to-todo-single-input"
                  className="block text-xs font-medium"
                  style={{ color: theme.textSecondary }}
                >
                  Task text
                </label>
                {previewRows[0]?.isDuplicate && (
                  <span className="text-[11px] font-medium" style={{ color: theme.accent }}>
                    Already active in {todoFileName}
                  </span>
                )}
              </div>
              <input
                id="send-to-todo-single-input"
                type="text"
                value={items[0]?.body ?? ''}
                onChange={(e) => {
                  if (items[0]) handleUpdateItemBody(items[0].id, e.target.value);
                }}
                placeholder="Task description, @context, +project"
                className="w-full min-h-[44px] px-3 py-2 rounded-[2px] border text-sm outline-none focus:ring-1"
                style={{
                  backgroundColor: theme.bgCanvas,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                }}
                autoFocus
              />
            </div>
          ) : (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium" style={{ color: theme.textSecondary }}>
                  Tasks to copy ({items.length})
                </span>
                {duplicateCount > 0 && (
                  <span className="text-[11px] tabular-nums" style={{ color: theme.textSecondary }}>
                    {duplicateCount} duplicate {duplicateCount === 1 ? 'will skip' : 'will skip'}
                  </span>
                )}
              </div>
              <div className="space-y-2 max-h-48 overflow-y-auto pr-0.5">
                {previewRows.map((row, idx) => (
                  <div
                    key={row.item.id}
                    className="rounded-[2px] border p-2 space-y-1.5"
                    style={{
                      backgroundColor: theme.bgCanvas,
                      borderColor: theme.border,
                    }}
                  >
                    <div className="flex items-center gap-1.5">
                      <span
                        className="text-[11px] font-mono tabular-nums shrink-0 w-5 text-center"
                        style={{ color: theme.textSecondary }}
                      >
                        {idx + 1}.
                      </span>
                      <input
                        type="text"
                        value={row.item.body}
                        onChange={(e) => handleUpdateItemBody(row.item.id, e.target.value)}
                        aria-label={`Task ${idx + 1}`}
                        className="flex-1 min-w-0 min-h-[40px] px-2.5 py-1.5 rounded-[2px] border text-sm outline-none"
                        style={{
                          backgroundColor: theme.bgSurface,
                          borderColor: theme.border,
                          color: theme.textPrimary,
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => handleRemoveItem(row.item.id)}
                        className="min-w-[40px] min-h-[40px] rounded-[2px] flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
                        style={{ color: theme.textSecondary }}
                        aria-label={`Remove task ${idx + 1}`}
                        title="Remove from list"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-2 pl-6 text-[11px] tabular-nums">
                      <label
                        className="flex items-center gap-1.5"
                        style={{ color: theme.textSecondary }}
                      >
                        <span>Created</span>
                        <input
                          type="date"
                          value={row.item.creationDate}
                          onChange={(e) => handleUpdateItemDate(row.item.id, e.target.value)}
                          className="px-1.5 py-0.5 rounded-[2px] border text-[11px] tabular-nums outline-none"
                          style={{
                            backgroundColor: theme.bgSurface,
                            borderColor: theme.border,
                            color: theme.textPrimary,
                          }}
                        />
                      </label>
                      {row.isDuplicate && (
                        <span style={{ color: theme.accent }}>Already in {todoFileName}</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Priority Selector */}
          <div className="space-y-1.5">
            <span className="block text-xs font-medium" style={{ color: theme.textSecondary }}>
              Priority{isSingle ? '' : ' (apply to all)'}
            </span>
            <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
              {PRIORITY_CHOICES.map((pri) => {
                const isSelected = sharedPriority === pri;
                const label = pri ? `(${pri})` : 'None';
                return (
                  <button
                    key={pri || 'none'}
                    type="button"
                    onClick={() => handleSetPriority(pri)}
                    aria-pressed={isSelected}
                    className="min-h-[40px] px-2 py-1.5 rounded-[2px] border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                    style={{
                      backgroundColor: isSelected ? theme.accentTonal : theme.bgCanvas,
                      borderColor: isSelected ? theme.accent : theme.border,
                      color: isSelected ? theme.accent : theme.textPrimary,
                    }}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Dates Row */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="space-y-1">
              <label
                htmlFor="send-to-todo-creation-date"
                className="flex items-center gap-1.5 text-xs font-medium"
                style={{ color: theme.textSecondary }}
              >
                <Calendar size={12} />
                <span>{isSingle ? 'Creation date' : 'Set all created'}</span>
              </label>
              <input
                id="send-to-todo-creation-date"
                type="date"
                value={isSingle ? (items[0]?.creationDate ?? '') : sharedCreationDate}
                onChange={(e) => handleSetCreationDateAll(e.target.value)}
                className="w-full min-h-[44px] px-2.5 py-2 rounded-[2px] border text-xs tabular-nums outline-none"
                style={{
                  backgroundColor: theme.bgCanvas,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                }}
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="send-to-todo-due-date"
                className="flex items-center gap-1.5 text-xs font-medium"
                style={{ color: theme.textSecondary }}
              >
                <Calendar size={12} />
                <span>Due (due:)</span>
              </label>
              <input
                id="send-to-todo-due-date"
                type="date"
                value={dueDate}
                onChange={(e) => handleSetDateTagAll('due', e.target.value)}
                className="w-full min-h-[44px] px-2.5 py-2 rounded-[2px] border text-xs tabular-nums outline-none"
                style={{
                  backgroundColor: theme.bgCanvas,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                }}
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="send-to-todo-threshold-date"
                className="flex items-center gap-1.5 text-xs font-medium"
                style={{ color: theme.textSecondary }}
              >
                <Clock size={12} />
                <span>Start (t:)</span>
              </label>
              <input
                id="send-to-todo-threshold-date"
                type="date"
                value={thresholdDate}
                onChange={(e) => handleSetDateTagAll('t', e.target.value)}
                className="w-full min-h-[44px] px-2.5 py-2 rounded-[2px] border text-xs tabular-nums outline-none"
                style={{
                  backgroundColor: theme.bgCanvas,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                }}
              />
            </div>
          </div>

          {/* +Project & @Context quick append */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label
                htmlFor="send-to-todo-project"
                className="block text-xs font-medium"
                style={{ color: theme.textSecondary }}
              >
                Add +project
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  id="send-to-todo-project"
                  type="text"
                  value={projectInput}
                  onChange={(e) => setProjectInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleApplyTagAll('+', projectInput);
                    }
                  }}
                  placeholder="+project"
                  className="flex-1 min-w-0 min-h-[44px] px-2.5 py-2 rounded-[2px] border text-xs outline-none"
                  style={{
                    backgroundColor: theme.bgCanvas,
                    borderColor: theme.border,
                    color: theme.textPrimary,
                  }}
                />
                <button
                  type="button"
                  onClick={() => handleApplyTagAll('+', projectInput)}
                  disabled={!projectInput.trim()}
                  className="min-w-[44px] min-h-[44px] px-2.5 rounded-[2px] border flex items-center justify-center transition-colors cursor-pointer disabled:opacity-40 shrink-0"
                  style={{
                    backgroundColor: theme.bgCanvas,
                    borderColor: theme.border,
                    color: theme.textPrimary,
                  }}
                  aria-label="Add project tag"
                >
                  <Plus size={15} />
                </button>
              </div>
              {tagSuggestions.projects.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {tagSuggestions.projects.slice(0, 6).map((proj) => (
                    <button
                      key={proj}
                      type="button"
                      onClick={() => handleApplyTagAll('+', proj)}
                      className="px-2 py-1 rounded-[2px] border text-[11px] hover:brightness-110 transition-colors cursor-pointer whitespace-nowrap"
                      style={{
                        backgroundColor: theme.bgCanvas,
                        borderColor: theme.border,
                        color: theme.textSecondary,
                      }}
                    >
                      +{proj}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="send-to-todo-context"
                className="block text-xs font-medium"
                style={{ color: theme.textSecondary }}
              >
                Add @context
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  id="send-to-todo-context"
                  type="text"
                  value={contextInput}
                  onChange={(e) => setContextInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleApplyTagAll('@', contextInput);
                    }
                  }}
                  placeholder="@context"
                  className="flex-1 min-w-0 min-h-[44px] px-2.5 py-2 rounded-[2px] border text-xs outline-none"
                  style={{
                    backgroundColor: theme.bgCanvas,
                    borderColor: theme.border,
                    color: theme.textPrimary,
                  }}
                />
                <button
                  type="button"
                  onClick={() => handleApplyTagAll('@', contextInput)}
                  disabled={!contextInput.trim()}
                  className="min-w-[44px] min-h-[44px] px-2.5 rounded-[2px] border flex items-center justify-center transition-colors cursor-pointer disabled:opacity-40 shrink-0"
                  style={{
                    backgroundColor: theme.bgCanvas,
                    borderColor: theme.border,
                    color: theme.textPrimary,
                  }}
                  aria-label="Add context tag"
                >
                  <Plus size={15} />
                </button>
              </div>
              {tagSuggestions.contexts.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {tagSuggestions.contexts.slice(0, 6).map((ctx) => (
                    <button
                      key={ctx}
                      type="button"
                      onClick={() => handleApplyTagAll('@', ctx)}
                      className="px-2 py-1 rounded-[2px] border text-[11px] hover:brightness-110 transition-colors cursor-pointer whitespace-nowrap"
                      style={{
                        backgroundColor: theme.bgCanvas,
                        borderColor: theme.border,
                        color: theme.textSecondary,
                      }}
                    >
                      @{ctx}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Formatted todo.txt preview for single item */}
          {isSingle && previewRows[0]?.formatted && (
            <div
              className="px-3 py-2 rounded-[2px] border text-xs font-mono break-all"
              style={{
                backgroundColor: theme.bgCanvas,
                borderColor: theme.border,
                color: theme.textSecondary,
              }}
            >
              {previewRows[0].formatted}
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="px-3 py-2 rounded-[2px] border text-xs"
              style={{
                backgroundColor: 'rgba(239, 68, 68, 0.1)',
                borderColor: 'rgba(239, 68, 68, 0.45)',
                color: theme.textPrimary,
              }}
            >
              {errorMsg}
            </div>
          )}
        </div>

        {/* Footer CTA */}
        <div
          className="px-4 py-3 border-t flex items-center justify-between gap-2 shrink-0"
          style={{ borderColor: theme.border, backgroundColor: theme.bgSurface }}
        >
          <span className="text-[11px] tabular-nums" style={{ color: theme.textSecondary }}>
            Note stays unchanged
          </span>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 py-2 rounded-[2px] border text-xs font-semibold hover:brightness-110 transition-all cursor-pointer whitespace-nowrap shrink-0"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={nonEmptyLines.length === 0}
              className="min-h-[44px] px-4 py-2 rounded-[2px] text-xs font-semibold flex items-center justify-center gap-2 hover:brightness-110 active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-45"
              style={{
                backgroundColor: theme.accent,
                color: theme.accentForeground,
              }}
            >
              <CheckSquare size={15} />
              <span>
                {readyLines.length > 0
                  ? `Add ${readyLines.length} to ${todoFileName}`
                  : `Add to ${todoFileName}`}
              </span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
