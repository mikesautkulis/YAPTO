import React from 'react';
import {
  Check,
  Calendar,
  Clock,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Archive,
  Hourglass,
  Star,
  Repeat,
  EyeOff,
  Ban,
  Trash2,
  ListChecks,
  CalendarPlus,
  CalendarDays,
} from 'lucide-react';
import { AppSettings, ThemeDefinition, TodoHelperActionId } from '../../types';
import { DEFAULT_TODO_HELPER_BAR } from '../../services/storageService';
import { formatHelperActionTitle, isTodoHelperActionEnabled } from '../../utils/helperBarState';
import { CodeMirrorTodoHandle } from '../editor/CodeMirrorTodo';
import { GlobalQuickAddBarHandle } from '../GlobalQuickAddBar';

interface TodoHelperToolbarProps {
  theme: ThemeDefinition;
  settings: AppSettings;
  isSelectMode: boolean;
  selectedLineNumbers: number[];
  isDoneArchive: boolean;
  isEditorFocused: boolean;
  activeQuickAdd: boolean;
  todayStr: string;
  cmTodoRef: React.RefObject<CodeMirrorTodoHandle | null>;
  quickAddRef?: React.RefObject<GlobalQuickAddBarHandle | null>;
  hasSendToDaily: boolean;
  onBulkComplete: () => void;
  onBulkCancel: () => void;
  onBulkSendToDailyNote: () => void;
  onBulkDelete: () => void;
  onToggleSelectMode: () => void;
  onOpenPriorityModal: () => void;
  onOpenDueDateModal: () => void;
  onOpenThresholdModal: () => void;
  onOpenRecurrenceModal: () => void;
  onOpenSortModal: () => void;
  onOpenTagAutocomplete: (kind: 'project' | 'context') => void;
  onToggleHiddenTag: () => void;
  onOpenSendToCalendar: () => void;
  onSendActiveToDailyNote: () => void;
  onArchiveDoneTasks?: () => void;
}

export const TodoHelperToolbar: React.FC<TodoHelperToolbarProps> = ({
  theme,
  settings,
  isSelectMode,
  selectedLineNumbers,
  isDoneArchive,
  isEditorFocused,
  activeQuickAdd,
  todayStr,
  cmTodoRef,
  quickAddRef,
  hasSendToDaily,
  onBulkComplete,
  onBulkCancel,
  onBulkSendToDailyNote,
  onBulkDelete,
  onToggleSelectMode,
  onOpenPriorityModal,
  onOpenDueDateModal,
  onOpenThresholdModal,
  onOpenRecurrenceModal,
  onOpenSortModal,
  onOpenTagAutocomplete,
  onToggleHiddenTag,
  onOpenSendToCalendar,
  onSendActiveToDailyNote,
  onArchiveDoneTasks,
}) => {
  const hasSelected = selectedLineNumbers.length > 0;
  const bulkBtnStateClass = hasSelected
    ? 'hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer'
    : 'opacity-40 cursor-not-allowed hover:bg-transparent dark:hover:bg-transparent';

  return (
    <div
      className="flex items-center border-t shrink-0 select-none z-20"
      style={{
        backgroundColor: theme.bgSurface,
        borderColor: theme.border,
      }}
    >
      {isSelectMode ? (
        <div className="flex-1 flex items-center gap-1 px-1.5 py-0.5 overflow-x-auto no-scrollbar">
          <button
            type="button"
            disabled={!hasSelected}
            aria-disabled={!hasSelected}
            onMouseDown={(e) => e.preventDefault()}
            onClick={onBulkComplete}
            className={`h-9 px-2.5 rounded-[2px] flex items-center justify-center gap-1 text-xs font-semibold shrink-0 transition-all ${
              hasSelected ? 'hover:brightness-110 cursor-pointer' : 'opacity-40 cursor-not-allowed'
            }`}
            style={{
              backgroundColor: theme.accent,
              color: theme.accentForeground,
            }}
            title={
              isDoneArchive
                ? 'Restore selected tasks to todo.txt'
                : 'Complete / Restore selected tasks (x)'
            }
            aria-label={
              isDoneArchive ? 'Restore selected tasks to todo.txt' : 'Complete selected tasks'
            }
          >
            <Check size={15} strokeWidth={2.5} />
            <span>{isDoneArchive ? 'Restore' : 'Done'}</span>
          </button>

          {!isDoneArchive && (
            <button
              type="button"
              disabled={!hasSelected}
              aria-disabled={!hasSelected}
              onMouseDown={(e) => e.preventDefault()}
              onClick={onBulkCancel}
              className={`w-9 h-9 rounded-[2px] shrink-0 flex items-center justify-center transition-colors text-rose-400 ${bulkBtnStateClass}`}
              title="Cancel / Restore cancelled on selected tasks"
              aria-label="Toggle cancelled state on selected tasks"
            >
              <Ban size={16} />
            </button>
          )}

          <button
            type="button"
            disabled={!hasSelected}
            aria-disabled={!hasSelected}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              if (!hasSelected) return;
              onOpenPriorityModal();
            }}
            className={`h-9 px-2 rounded-[2px] shrink-0 flex items-center justify-center gap-1 text-xs font-semibold transition-colors text-amber-400 ${bulkBtnStateClass}`}
            title="Set Priority (A–Z) on selected tasks"
            aria-label="Set priority on selected tasks"
          >
            <Star size={15} className="fill-amber-400/20" />
            <span>Pri</span>
          </button>

          <button
            type="button"
            disabled={!hasSelected}
            aria-disabled={!hasSelected}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              if (!hasSelected) return;
              onOpenDueDateModal();
            }}
            className={`h-9 px-2 rounded-[2px] shrink-0 flex items-center justify-center gap-1 text-xs font-semibold transition-colors text-amber-400 ${bulkBtnStateClass}`}
            title="Reschedule Due Date (due:) on selected tasks"
            aria-label="Set due date on selected tasks"
          >
            <Clock size={15} />
            <span>due:</span>
          </button>

          <button
            type="button"
            disabled={!hasSelected}
            aria-disabled={!hasSelected}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              if (!hasSelected) return;
              onOpenThresholdModal();
            }}
            className={`h-9 px-2 rounded-[2px] shrink-0 flex items-center justify-center gap-1 text-xs font-semibold transition-colors text-purple-400 ${bulkBtnStateClass}`}
            title="Reschedule Threshold Date (t:) on selected tasks"
            aria-label="Set threshold date on selected tasks"
          >
            <Hourglass size={15} />
            <span>t:</span>
          </button>

          <button
            type="button"
            disabled={!hasSelected}
            aria-disabled={!hasSelected}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              if (!hasSelected) return;
              onOpenTagAutocomplete('project');
            }}
            className={`h-9 px-2 rounded-[2px] shrink-0 flex items-center justify-center gap-0.5 text-xs font-semibold transition-colors text-emerald-400 ${bulkBtnStateClass}`}
            title="Add +Project tag to selected tasks"
            aria-label="Add project tag to selected tasks"
          >
            <span className="font-bold text-sm leading-none">+</span>
            <span>Proj</span>
          </button>

          <button
            type="button"
            disabled={!hasSelected}
            aria-disabled={!hasSelected}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              if (!hasSelected) return;
              onOpenTagAutocomplete('context');
            }}
            className={`h-9 px-2 rounded-[2px] shrink-0 flex items-center justify-center gap-0.5 text-xs font-semibold transition-colors text-sky-400 ${bulkBtnStateClass}`}
            title="Add @Context tag to selected tasks"
            aria-label="Add context tag to selected tasks"
          >
            <span className="font-bold text-sm leading-none">@</span>
            <span>Ctx</span>
          </button>

          {hasSendToDaily && (
            <button
              type="button"
              disabled={!hasSelected}
              aria-disabled={!hasSelected}
              onMouseDown={(e) => e.preventDefault()}
              onClick={onBulkSendToDailyNote}
              className={`h-9 px-2.5 rounded-[2px] shrink-0 flex items-center justify-center gap-1 text-xs font-semibold transition-colors ${bulkBtnStateClass}`}
              style={{ color: theme.accent }}
              title="Copy raw selected tasks to today's Daily Note (keep in todo.txt)"
              aria-label="Send selected tasks to today's Daily Note"
            >
              <CalendarPlus size={15} />
              <span>Daily</span>
            </button>
          )}

          <button
            type="button"
            disabled={!hasSelected}
            aria-disabled={!hasSelected}
            onMouseDown={(e) => e.preventDefault()}
            onClick={onBulkDelete}
            className={`w-9 h-9 rounded-[2px] shrink-0 flex items-center justify-center transition-colors text-rose-400 ${bulkBtnStateClass}`}
            title="Delete selected tasks (Undoable)"
            aria-label="Delete selected tasks"
          >
            <Trash2 size={16} />
          </button>
        </div>
      ) : (
        <div className="flex-1 flex items-center gap-1 px-1.5 py-0.5 overflow-x-auto no-scrollbar">
          {(settings.todoHelperBar || DEFAULT_TODO_HELPER_BAR)
            .filter((item) => item.visible)
            .map((item) => {
              const enabled = isTodoHelperActionEnabled(item.id as TodoHelperActionId, {
                isEditorFocused,
                isQuickAddActive: activeQuickAdd,
              });
              const standardBtnStateClass = enabled
                ? 'hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer'
                : 'opacity-40 cursor-not-allowed hover:bg-transparent dark:hover:bg-transparent';

              switch (item.id) {
                case 'toggleDone':
                  return (
                    <button
                      key="toggleDone"
                      type="button"
                      disabled={!enabled}
                      aria-disabled={!enabled}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        if (!enabled) return;
                        cmTodoRef.current?.toggleDone();
                      }}
                      className={`w-9 h-9 rounded-[2px] flex items-center justify-center shrink-0 transition-all ${
                        enabled
                          ? 'hover:brightness-110 cursor-pointer'
                          : 'opacity-40 cursor-not-allowed'
                      }`}
                      style={{
                        backgroundColor: theme.accent,
                        color: theme.accentForeground,
                      }}
                      title={formatHelperActionTitle(
                        isDoneArchive
                          ? 'Restore task to todo.txt (Mark Undone)'
                          : 'Complete / Uncomplete Task (x)',
                        enabled
                      )}
                      aria-label={
                        isDoneArchive ? 'Restore task to todo.txt' : 'Toggle task completed'
                      }
                    >
                      <Check size={16} strokeWidth={2.5} />
                    </button>
                  );
                case 'cancel':
                  return (
                    <button
                      key="cancel"
                      type="button"
                      disabled={!enabled}
                      aria-disabled={!enabled}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        if (!enabled) return;
                        cmTodoRef.current?.toggleCancelled();
                      }}
                      className={`w-9 h-9 rounded-[2px] shrink-0 flex items-center justify-center transition-colors text-rose-400 ${standardBtnStateClass}`}
                      title={formatHelperActionTitle(
                        isDoneArchive
                          ? 'Restore task to todo.txt'
                          : "Cancel / Won't Do (status:cancelled)",
                        enabled
                      )}
                      aria-label={
                        isDoneArchive
                          ? 'Restore task to todo.txt'
                          : "Toggle task cancelled (won't do)"
                      }
                    >
                      <Ban size={16} />
                    </button>
                  );
                case 'priority':
                  return (
                    <button
                      key="priority"
                      type="button"
                      disabled={!enabled}
                      aria-disabled={!enabled}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        if (!enabled) return;
                        onOpenPriorityModal();
                      }}
                      className={`w-9 h-9 rounded-[2px] shrink-0 flex items-center justify-center transition-colors text-amber-400 ${standardBtnStateClass}`}
                      title={formatHelperActionTitle('Set Priority (A-Z)', enabled)}
                    >
                      <Star size={16} className="fill-amber-400/20" />
                    </button>
                  );
                case 'creationDate':
                  return (
                    <button
                      key="creationDate"
                      type="button"
                      disabled={!enabled}
                      aria-disabled={!enabled}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        if (!enabled) return;
                        if (activeQuickAdd && quickAddRef?.current) {
                          quickAddRef.current.insertTextAtCursor(todayStr);
                        } else {
                          cmTodoRef.current?.insertCreationDate();
                        }
                      }}
                      className={`w-9 h-9 rounded-[2px] text-xs shrink-0 flex items-center justify-center transition-colors ${standardBtnStateClass}`}
                      style={{ color: theme.textPrimary }}
                      title={formatHelperActionTitle('Insert Creation Date', enabled)}
                    >
                      <Calendar size={16} className="text-blue-400" />
                    </button>
                  );
                case 'dueDate':
                  return (
                    <button
                      key="dueDate"
                      type="button"
                      disabled={!enabled}
                      aria-disabled={!enabled}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        if (!enabled) return;
                        onOpenDueDateModal();
                      }}
                      className={`w-9 h-9 rounded-[2px] text-xs shrink-0 flex items-center justify-center transition-colors text-amber-400 ${standardBtnStateClass}`}
                      title={formatHelperActionTitle('Set Due Date (due:)', enabled)}
                    >
                      <Clock size={16} />
                    </button>
                  );
                case 'thresholdDate':
                  return (
                    <button
                      key="thresholdDate"
                      type="button"
                      disabled={!enabled}
                      aria-disabled={!enabled}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        if (!enabled) return;
                        onOpenThresholdModal();
                      }}
                      className={`w-9 h-9 rounded-[2px] text-xs shrink-0 flex items-center justify-center transition-colors text-purple-400 ${standardBtnStateClass}`}
                      title={formatHelperActionTitle('Set Threshold Date (t:)', enabled)}
                    >
                      <Hourglass size={16} />
                    </button>
                  );
                case 'recurrence':
                  return (
                    <button
                      key="recurrence"
                      type="button"
                      disabled={!enabled}
                      aria-disabled={!enabled}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        if (!enabled) return;
                        onOpenRecurrenceModal();
                      }}
                      className={`w-9 h-9 rounded-[2px] text-xs shrink-0 flex items-center justify-center transition-colors text-indigo-400 ${standardBtnStateClass}`}
                      title={formatHelperActionTitle('Set Recurrence (rec:)', enabled)}
                    >
                      <Repeat size={16} />
                    </button>
                  );
                case 'toggleHidden':
                  return (
                    <button
                      key="toggleHidden"
                      type="button"
                      disabled={!enabled}
                      aria-disabled={!enabled}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        if (!enabled) return;
                        onToggleHiddenTag();
                      }}
                      className={`w-9 h-9 rounded-[2px] text-xs shrink-0 flex items-center justify-center transition-colors text-slate-400 ${standardBtnStateClass}`}
                      title={formatHelperActionTitle('Mark / Unmark Task Hidden (h:1)', enabled)}
                      aria-label="Toggle hidden tag h:1"
                    >
                      <EyeOff size={16} />
                    </button>
                  );
                case 'project':
                  return (
                    <button
                      key="project"
                      type="button"
                      disabled={!enabled}
                      aria-disabled={!enabled}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        if (!enabled) return;
                        onOpenTagAutocomplete('project');
                      }}
                      className={`w-9 h-9 rounded-[2px] text-xs shrink-0 flex items-center justify-center transition-colors text-emerald-400 font-bold ${standardBtnStateClass}`}
                      title={formatHelperActionTitle('Insert Project (+project)', enabled)}
                    >
                      <span className="font-bold text-base leading-none select-none">+</span>
                    </button>
                  );
                case 'context':
                  return (
                    <button
                      key="context"
                      type="button"
                      disabled={!enabled}
                      aria-disabled={!enabled}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        if (!enabled) return;
                        onOpenTagAutocomplete('context');
                      }}
                      className={`w-9 h-9 rounded-[2px] text-xs shrink-0 flex items-center justify-center transition-colors text-sky-400 font-bold ${standardBtnStateClass}`}
                      title={formatHelperActionTitle('Insert Context (@context)', enabled)}
                    >
                      <span className="font-bold text-base leading-none select-none">@</span>
                    </button>
                  );
                case 'moveUp':
                  return (
                    <button
                      key="moveUp"
                      type="button"
                      disabled={!enabled}
                      aria-disabled={!enabled}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        if (!enabled) return;
                        cmTodoRef.current?.moveLineUp();
                      }}
                      className={`w-9 h-9 rounded-[2px] text-xs shrink-0 flex items-center justify-center transition-colors ${standardBtnStateClass}`}
                      style={{ color: theme.textPrimary }}
                      title={formatHelperActionTitle('Move Line Up', enabled)}
                      aria-label="Move line up"
                    >
                      <ArrowUp size={16} />
                    </button>
                  );
                case 'moveDown':
                  return (
                    <button
                      key="moveDown"
                      type="button"
                      disabled={!enabled}
                      aria-disabled={!enabled}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        if (!enabled) return;
                        cmTodoRef.current?.moveLineDown();
                      }}
                      className={`w-9 h-9 rounded-[2px] text-xs shrink-0 flex items-center justify-center transition-colors ${standardBtnStateClass}`}
                      style={{ color: theme.textPrimary }}
                      title={formatHelperActionTitle('Move Line Down', enabled)}
                      aria-label="Move line down"
                    >
                      <ArrowDown size={16} />
                    </button>
                  );
                case 'sendToCalendar':
                  return (
                    <button
                      key="sendToCalendar"
                      type="button"
                      disabled={!enabled}
                      aria-disabled={!enabled}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        if (!enabled) return;
                        onOpenSendToCalendar();
                      }}
                      className={`h-9 px-2 rounded-[2px] text-xs font-medium shrink-0 flex items-center justify-center gap-1 whitespace-nowrap leading-none transition-colors ${standardBtnStateClass}`}
                      style={{ color: theme.textPrimary }}
                      title={formatHelperActionTitle(
                        'Send current or selected task to Android Calendar',
                        enabled
                      )}
                    >
                      <CalendarPlus size={14} />
                      <span>To Cal</span>
                    </button>
                  );
                case 'sendToDaily':
                  if (!hasSendToDaily) return null;
                  return (
                    <button
                      key="sendToDaily"
                      type="button"
                      disabled={!enabled}
                      aria-disabled={!enabled}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        if (!enabled) return;
                        onSendActiveToDailyNote();
                      }}
                      className={`h-9 px-2 rounded-[2px] text-xs font-medium shrink-0 flex items-center justify-center gap-1 whitespace-nowrap leading-none transition-colors ${standardBtnStateClass}`}
                      style={{ color: theme.textPrimary }}
                      title={formatHelperActionTitle(
                        "Copy current or selected raw task line to today's Daily Note (keep in todo.txt)",
                        enabled
                      )}
                    >
                      <CalendarDays size={14} />
                      <span>To Daily</span>
                    </button>
                  );
                case 'sort':
                  return (
                    <button
                      key="sort"
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={onOpenSortModal}
                      className="w-9 h-9 rounded-[2px] text-xs shrink-0 flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
                      style={{ color: theme.textPrimary }}
                      title="Sort Tasks"
                    >
                      <ArrowUpDown size={16} />
                    </button>
                  );
                case 'archive':
                  if (isDoneArchive) return null;
                  return (
                    <button
                      key="archive"
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={onArchiveDoneTasks}
                      className="w-9 h-9 rounded-[2px] text-xs shrink-0 flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10 transition-colors text-emerald-400 font-bold cursor-pointer"
                      title="Archive Tasks"
                    >
                      <Archive size={16} />
                    </button>
                  );
                case 'delete':
                  return (
                    <button
                      key="delete"
                      type="button"
                      disabled={!enabled}
                      aria-disabled={!enabled}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        if (!enabled) return;
                        if (activeQuickAdd && quickAddRef?.current) {
                          quickAddRef.current.clear();
                        } else {
                          cmTodoRef.current?.deleteTask();
                        }
                      }}
                      className={`w-9 h-9 rounded-[2px] text-xs shrink-0 flex items-center justify-center transition-colors text-rose-400 ${standardBtnStateClass}`}
                      title={formatHelperActionTitle(
                        activeQuickAdd ? 'Clear Quick Add Draft' : 'Delete Current Task (Undoable)',
                        enabled
                      )}
                      aria-label={activeQuickAdd ? 'Clear Quick Add draft' : 'Delete current task'}
                    >
                      <Trash2 size={16} />
                    </button>
                  );
                default:
                  return null;
              }
            })}
        </div>
      )}

      {/* Pinned Select Toggle Button (always active, no cursor required) */}
      <div
        className="px-1.5 py-0.5 border-l shrink-0 flex items-center"
        style={{ borderColor: theme.border }}
      >
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={onToggleSelectMode}
          aria-pressed={isSelectMode}
          className={`h-9 px-2.5 rounded-[2px] text-xs font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
            isSelectMode ? '' : 'hover:bg-black/10 dark:hover:bg-white/10'
          }`}
          style={{
            backgroundColor: isSelectMode ? theme.accentTonal : 'transparent',
            color: isSelectMode ? theme.accent : theme.textPrimary,
          }}
          title={
            isSelectMode ? 'Exit multi-select triage mode' : 'Select multiple tasks for bulk triage'
          }
          aria-label={
            isSelectMode ? 'Exit multi-select triage mode' : 'Select multiple tasks for bulk triage'
          }
        >
          <ListChecks size={16} />
          <span>Select</span>
        </button>
      </div>
    </div>
  );
};
