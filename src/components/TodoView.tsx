import React, {
  useState,
  useRef,
  useMemo,
  forwardRef,
  useImperativeHandle,
  useEffect,
  useCallback,
} from 'react';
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
  SlidersHorizontal,
  Ban,
  Trash2,
} from 'lucide-react';
import {
  NoteFile,
  AppSettings,
  ThemeDefinition,
  TodoSortFactor,
  TodoSortDirection,
  TodoFilterState,
} from '../types';
import { DEFAULT_TODO_HELPER_BAR } from '../services/storageService';
import { getLocalTodayString } from '../utils/dateFormatter';
import { countHiddenTodoLines } from '../utils/todoHidden';
import {
  countMatchingTodoLines,
  createDefaultTodoFilter,
  doesTodoLineMatchFilter,
  hasActiveTodoFilters,
} from '../utils/todoFilter';
import { TodoConcealPredicate } from './editor/todoPlugin';
import { CodeMirrorTodo, CodeMirrorTodoHandle } from './editor/CodeMirrorTodo';
import { GlobalQuickAddBarHandle } from './GlobalQuickAddBar';
import { TodoActionModals } from './todo/TodoActionModals';

export interface TodoViewHandle {
  undo: () => void;
  redo: () => void;
  canUndo: () => boolean;
  canRedo: () => boolean;
  moveLineUp: () => void;
  moveLineDown: () => void;
  openFind: (withReplace?: boolean) => void;
  toggleFind: (withReplace?: boolean) => void;
  scrollToLine: (lineIndex: number, options?: { focus?: boolean }) => void;
}

interface TodoViewProps {
  note: NoteFile;
  settings: AppSettings;
  theme: ThemeDefinition;
  isDoneArchive?: boolean;
  onRestoreTaskToTodo?: (lineIndex: number, rawLine: string) => void;
  todoFilter?: TodoFilterState;
  onChangeTodoFilter?: (next: TodoFilterState) => void;
  onResetTodoFilter?: () => void;
  onOpenFilterMenu?: () => void;
  onChange: (newContent: string) => void;
  onUpdateSettings?: (newSettings: AppSettings) => void;
  onArchiveDoneTasks?: () => void;
  onHistoryChange?: (status: { canUndo: boolean; canRedo: boolean }) => void;
  onCursorChange?: (pos: { line: number; col: number }) => void;
  quickAddRef?: React.RefObject<GlobalQuickAddBarHandle | null>;
  isQuickAddOpen?: boolean;
  onRegisterBackHandler?: (handler: (() => boolean) | null) => void;
}

export const TodoView = forwardRef<TodoViewHandle, TodoViewProps>(
  (
    {
      note,
      settings,
      theme,
      isDoneArchive = false,
      onRestoreTaskToTodo,
      todoFilter,
      onChangeTodoFilter,
      onResetTodoFilter,
      onOpenFilterMenu,
      onChange,
      onUpdateSettings,
      onArchiveDoneTasks,
      onHistoryChange,
      onCursorChange,
      quickAddRef,
      isQuickAddOpen = false,
      onRegisterBackHandler,
    },
    ref
  ) => {
    const cmTodoRef = useRef<CodeMirrorTodoHandle>(null);
    const cmSearchBackHandlerRef = useRef<(() => boolean) | null>(null);
    const [hasCmSearchBack, setHasCmSearchBack] = useState(false);
    const [showPriorityModal, setShowPriorityModal] = useState(false);
    const [showDueDateModal, setShowDueDateModal] = useState(false);
    const [showThresholdModal, setShowThresholdModal] = useState(false);
    const [showRecurrenceModal, setShowRecurrenceModal] = useState(false);
    const [showSortModal, setShowSortModal] = useState(false);
    const [showTagAutocomplete, setShowTagAutocomplete] = useState<'project' | 'context' | null>(
      null
    );
    const [localShowHidden, setLocalShowHidden] = useState(false);

    const showHiddenTasks = onUpdateSettings ? Boolean(settings.showHiddenTasks) : localShowHidden;

    const effectiveSettings = useMemo(
      () => (onUpdateSettings ? settings : { ...settings, showHiddenTasks }),
      [onUpdateSettings, settings, showHiddenTasks]
    );

    const { hiddenCount, visibleCount } = useMemo(
      () => countHiddenTodoLines(note.content),
      [note.content]
    );

    const effectiveFilter = useMemo(
      () => todoFilter ?? createDefaultTodoFilter(showHiddenTasks),
      [todoFilter, showHiddenTasks]
    );

    const hasExplicitFilter = useMemo(
      () => hasActiveTodoFilters(effectiveFilter, showHiddenTasks),
      [effectiveFilter, showHiddenTasks]
    );

    const { matchedCount, totalCount } = useMemo(
      () =>
        countMatchingTodoLines(
          note.content,
          effectiveFilter,
          Boolean(settings.hideFutureThresholdTasks),
          Boolean(settings.hideSomedayZTasks)
        ),
      [note.content, effectiveFilter, settings.hideFutureThresholdTasks, settings.hideSomedayZTasks]
    );

    const concealPredicate = useMemo<TodoConcealPredicate | null>(() => {
      const needsPredicate =
        hasExplicitFilter ||
        !showHiddenTasks ||
        Boolean(settings.hideFutureThresholdTasks) ||
        Boolean(settings.hideSomedayZTasks);
      if (!needsPredicate) return null;
      const todaySnapshot = getLocalTodayString();
      return (lineText: string) =>
        !doesTodoLineMatchFilter(lineText, effectiveFilter, {
          todayStr: todaySnapshot,
          hideFutureThresholdTasks: Boolean(settings.hideFutureThresholdTasks),
          hideSomedayZTasks: Boolean(settings.hideSomedayZTasks),
          hasExplicitQueryFilters: hasExplicitFilter,
        });
    }, [
      effectiveFilter,
      hasExplicitFilter,
      showHiddenTasks,
      settings.hideFutureThresholdTasks,
      settings.hideSomedayZTasks,
    ]);

    const filterVersion = useMemo(
      () =>
        `${JSON.stringify(effectiveFilter)}|${String(showHiddenTasks)}|${String(
          Boolean(settings.hideFutureThresholdTasks)
        )}|${String(Boolean(settings.hideSomedayZTasks))}`,
      [
        effectiveFilter,
        showHiddenTasks,
        settings.hideFutureThresholdTasks,
        settings.hideSomedayZTasks,
      ]
    );

    const activeQuickAdd = isQuickAddOpen && !!quickAddRef?.current;

    useImperativeHandle(ref, () => ({
      undo: () => cmTodoRef.current?.undo(),
      redo: () => cmTodoRef.current?.redo(),
      canUndo: () => cmTodoRef.current?.canUndo() ?? false,
      canRedo: () => cmTodoRef.current?.canRedo() ?? false,
      moveLineUp: () => cmTodoRef.current?.moveLineUp(),
      moveLineDown: () => cmTodoRef.current?.moveLineDown(),
      openFind: (withReplace: boolean = false) => cmTodoRef.current?.openFind(withReplace),
      toggleFind: (withReplace: boolean = false) => cmTodoRef.current?.toggleFind(withReplace),
      scrollToLine: (lineIndex: number, options?: { focus?: boolean }) =>
        cmTodoRef.current?.scrollToLine(lineIndex, options),
    }));

    const registerCmSearchBack = useCallback((handler: (() => boolean) | null) => {
      cmSearchBackHandlerRef.current = handler;
      setHasCmSearchBack(Boolean(handler));
    }, []);

    useEffect(() => {
      const hasModal =
        showPriorityModal ||
        showDueDateModal ||
        showThresholdModal ||
        showRecurrenceModal ||
        showSortModal ||
        Boolean(showTagAutocomplete);
      if (!hasModal) return;
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key !== 'Escape') return;
        if (showTagAutocomplete) {
          setShowTagAutocomplete(null);
        } else if (showSortModal) {
          setShowSortModal(false);
        } else if (showRecurrenceModal) {
          setShowRecurrenceModal(false);
        } else if (showThresholdModal) {
          setShowThresholdModal(false);
        } else if (showDueDateModal) {
          setShowDueDateModal(false);
        } else if (showPriorityModal) {
          setShowPriorityModal(false);
        }
      };
      window.addEventListener('keydown', handleKeyDown);
      return () => window.removeEventListener('keydown', handleKeyDown);
    }, [
      showPriorityModal,
      showDueDateModal,
      showThresholdModal,
      showRecurrenceModal,
      showSortModal,
      showTagAutocomplete,
    ]);

    useEffect(() => {
      if (!onRegisterBackHandler) return;
      const hasLayer =
        showPriorityModal ||
        showDueDateModal ||
        showThresholdModal ||
        showRecurrenceModal ||
        showSortModal ||
        Boolean(showTagAutocomplete) ||
        hasCmSearchBack;
      if (!hasLayer) {
        onRegisterBackHandler(null);
        return;
      }
      onRegisterBackHandler(() => {
        if (showTagAutocomplete) {
          setShowTagAutocomplete(null);
          return true;
        }
        if (showSortModal) {
          setShowSortModal(false);
          return true;
        }
        if (showRecurrenceModal) {
          setShowRecurrenceModal(false);
          return true;
        }
        if (showThresholdModal) {
          setShowThresholdModal(false);
          return true;
        }
        if (showDueDateModal) {
          setShowDueDateModal(false);
          return true;
        }
        if (showPriorityModal) {
          setShowPriorityModal(false);
          return true;
        }
        if (cmSearchBackHandlerRef.current?.()) {
          return true;
        }
        return false;
      });
      return () => onRegisterBackHandler(null);
    }, [
      onRegisterBackHandler,
      showPriorityModal,
      showDueDateModal,
      showThresholdModal,
      showRecurrenceModal,
      showSortModal,
      showTagAutocomplete,
      hasCmSearchBack,
    ]);

    const todayStr = getLocalTodayString();

    const handleSetPriority = (letter: string) => {
      setShowPriorityModal(false);
      if (activeQuickAdd && quickAddRef?.current) {
        quickAddRef.current.setPriority(letter);
      } else {
        cmTodoRef.current?.setPriority(letter);
      }
    };

    const handleSetDueDate = (dateVal: string) => {
      setShowDueDateModal(false);
      if (activeQuickAdd && quickAddRef?.current) {
        quickAddRef.current.setDueDate(dateVal);
      } else {
        cmTodoRef.current?.setDueDate(dateVal);
      }
    };

    const handleSetThreshold = (dateVal: string) => {
      setShowThresholdModal(false);
      if (activeQuickAdd && quickAddRef?.current) {
        quickAddRef.current.setThresholdDate(dateVal);
      } else {
        cmTodoRef.current?.setThresholdDate(dateVal);
      }
    };

    const handleSetRecurrence = (pattern: string) => {
      setShowRecurrenceModal(false);
      if (activeQuickAdd && quickAddRef?.current) {
        quickAddRef.current.setRecurrence(pattern);
      } else {
        cmTodoRef.current?.setRecurrence(pattern);
      }
    };

    const handleToggleHiddenTag = () => {
      if (activeQuickAdd && quickAddRef?.current) {
        quickAddRef.current.toggleHidden();
      } else {
        cmTodoRef.current?.toggleHidden();
      }
    };

    const handleToggleShowHiddenView = () => {
      const nextVal = !showHiddenTasks;
      if (onUpdateSettings) {
        onUpdateSettings({
          ...settings,
          showHiddenTasks: nextVal,
        });
      } else {
        setLocalShowHidden(nextVal);
      }
      if (onChangeTodoFilter) {
        onChangeTodoFilter({
          ...effectiveFilter,
          hiddenFilter: nextVal ? 'include' : 'exclude',
        });
      }
    };

    const handleInsertTag = (tagPrefix: '+' | '@', name: string = '') => {
      const fullTag = name ? `${tagPrefix}${name}` : `${tagPrefix}`;
      if (activeQuickAdd && quickAddRef?.current) {
        quickAddRef.current.insertTextAtCursor(fullTag);
      } else {
        cmTodoRef.current?.insertTag(tagPrefix, name);
      }
      setShowTagAutocomplete(null);
    };

    const handleSortTasks = (factor: TodoSortFactor, direction: TodoSortDirection) => {
      setShowSortModal(false);
      cmTodoRef.current?.sortTasks(factor, direction);
    };

    return (
      <div
        className="flex flex-col flex-1 min-h-0 h-full w-full select-text relative overflow-hidden"
        style={{ backgroundColor: theme.bgCanvas, color: theme.textPrimary }}
      >
        {/* Active Filter Status Strip */}
        {(hasExplicitFilter || settings.hideFutureThresholdTasks || settings.hideSomedayZTasks) && (
          <div
            className="h-8 px-3 border-b flex items-center justify-between gap-2 text-[11px] shrink-0 select-none"
            style={{
              backgroundColor: theme.bgSurface,
              borderColor: theme.border,
              color: theme.textSecondary,
            }}
          >
            <div className="flex items-center gap-1.5 min-w-0 truncate">
              <SlidersHorizontal size={12} style={{ color: theme.accent }} className="shrink-0" />
              <span className="tabular-nums truncate">
                Showing <strong style={{ color: theme.textPrimary }}>{matchedCount}</strong> of{' '}
                {totalCount} {totalCount === 1 ? 'task' : 'tasks'}
                {settings.hideFutureThresholdTasks && !hasExplicitFilter
                  ? ' · future t: hidden'
                  : ''}
                {settings.hideSomedayZTasks && !hasExplicitFilter ? ' · (Z) hidden' : ''}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {onOpenFilterMenu && (
                <button
                  type="button"
                  onClick={onOpenFilterMenu}
                  className="font-semibold hover:underline cursor-pointer whitespace-nowrap"
                  style={{ color: theme.accent }}
                >
                  Filters
                </button>
              )}
              {onResetTodoFilter && hasExplicitFilter && (
                <button
                  type="button"
                  onClick={onResetTodoFilter}
                  className="font-semibold opacity-80 hover:opacity-100 cursor-pointer whitespace-nowrap"
                  style={{ color: theme.textPrimary }}
                >
                  Reset
                </button>
              )}
            </div>
          </div>
        )}

        {/* CodeMirror 6 Todo Canvas with Real-Time Syntax Highlighting & Native Caret */}
        <div className="flex-1 min-h-0 relative overflow-hidden flex flex-col">
          <CodeMirrorTodo
            ref={cmTodoRef}
            content={note.content}
            noteId={note.id}
            theme={theme}
            settings={effectiveSettings}
            concealPredicate={concealPredicate}
            filterVersion={filterVersion}
            isDoneArchive={isDoneArchive}
            onRestoreTaskToTodo={onRestoreTaskToTodo}
            onChange={onChange}
            onHistoryChange={onHistoryChange}
            onCursorChange={onCursorChange}
            onRegisterBackHandler={registerCmSearchBack}
          />

          {matchedCount === 0 && totalCount > 0 && (
            <div
              className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center pointer-events-none select-none"
              style={{ backgroundColor: theme.bgCanvas }}
            >
              <div
                className="pointer-events-auto max-w-xs rounded-[2px] border p-5 space-y-3"
                style={{
                  backgroundColor: theme.bgSurface,
                  borderColor: theme.border,
                }}
              >
                {!hasExplicitFilter && !showHiddenTasks && hiddenCount > 0 && visibleCount === 0 ? (
                  <>
                    <EyeOff
                      size={22}
                      className="mx-auto opacity-65"
                      style={{ color: theme.textSecondary }}
                    />
                    <div className="space-y-1">
                      <p className="text-sm font-semibold">
                        All <span className="tabular-nums">{hiddenCount}</span>{' '}
                        {hiddenCount === 1 ? 'task is' : 'tasks are'} hidden
                      </p>
                      <p className="text-xs opacity-70" style={{ color: theme.textSecondary }}>
                        Tasks tagged with <code className="font-mono">h:1</code> are concealed in
                        this view.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleToggleShowHiddenView}
                      className="px-4 py-2 rounded-[2px] text-xs font-semibold hover:brightness-110 transition-all cursor-pointer whitespace-nowrap"
                      style={{
                        backgroundColor: theme.accent,
                        color: theme.type === 'dark' ? '#000000' : '#ffffff',
                      }}
                    >
                      Show Hidden Tasks
                    </button>
                  </>
                ) : (
                  <>
                    <SlidersHorizontal
                      size={22}
                      className="mx-auto opacity-65"
                      style={{ color: theme.textSecondary }}
                    />
                    <div className="space-y-1">
                      <p className="text-sm font-semibold">No matching tasks</p>
                      <p className="text-xs opacity-70" style={{ color: theme.textSecondary }}>
                        None of the <span className="tabular-nums">{totalCount}</span> tasks match
                        the active filter.
                      </p>
                    </div>
                    <div className="flex items-center justify-center gap-2">
                      {onOpenFilterMenu && (
                        <button
                          type="button"
                          onClick={onOpenFilterMenu}
                          className="px-3 py-1.5 rounded-[2px] text-xs font-semibold hover:brightness-110 transition-all cursor-pointer whitespace-nowrap"
                          style={{
                            backgroundColor: theme.bgSurfaceContainer,
                            color: theme.textPrimary,
                          }}
                        >
                          Edit Filters
                        </button>
                      )}
                      {onResetTodoFilter && (
                        <button
                          type="button"
                          onClick={onResetTodoFilter}
                          className="px-3 py-1.5 rounded-[2px] text-xs font-semibold hover:brightness-110 transition-all cursor-pointer whitespace-nowrap"
                          style={{
                            backgroundColor: theme.accent,
                            color: theme.type === 'dark' ? '#000000' : '#ffffff',
                          }}
                        >
                          Reset Filters
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Todo Format Action Bar + Pinned Show/Hide Hidden Control */}
        <div
          className="flex items-center border-t shrink-0 select-none z-20"
          style={{
            backgroundColor: theme.bgSurface,
            borderColor: theme.border,
          }}
        >
          <div className="flex-1 flex items-center gap-1 px-1.5 py-0.5 overflow-x-auto no-scrollbar">
            {(settings.todoHelperBar || DEFAULT_TODO_HELPER_BAR)
              .filter((item) => item.visible)
              .map((item) => {
                switch (item.id) {
                  case 'toggleDone':
                    return (
                      <button
                        key="toggleDone"
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => cmTodoRef.current?.toggleDone()}
                        className="w-9 h-9 rounded-[2px] flex items-center justify-center shrink-0 hover:brightness-110 transition-all cursor-pointer"
                        style={{
                          backgroundColor: theme.accent,
                          color: theme.type === 'dark' ? '#000000' : '#ffffff',
                        }}
                        title={
                          isDoneArchive
                            ? 'Restore task to todo.txt (Mark Undone)'
                            : 'Complete / Uncomplete Task (x)'
                        }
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
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => cmTodoRef.current?.toggleCancelled()}
                        className="w-9 h-9 rounded-[2px] shrink-0 flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10 transition-colors text-rose-400 cursor-pointer"
                        title={
                          isDoneArchive
                            ? 'Restore task to todo.txt'
                            : "Cancel / Won't Do (status:cancelled)"
                        }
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
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => setShowPriorityModal(true)}
                        className="w-9 h-9 rounded-[2px] shrink-0 flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10 transition-colors text-amber-400 cursor-pointer"
                        title="Set Priority (A-Z)"
                      >
                        <Star size={16} className="fill-amber-400/20" />
                      </button>
                    );
                  case 'creationDate':
                    return (
                      <button
                        key="creationDate"
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          if (activeQuickAdd && quickAddRef?.current) {
                            quickAddRef.current.insertTextAtCursor(todayStr);
                          } else {
                            cmTodoRef.current?.insertCreationDate();
                          }
                        }}
                        className="w-9 h-9 rounded-[2px] text-xs shrink-0 flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
                        style={{ color: theme.textPrimary }}
                        title="Insert Creation Date"
                      >
                        <Calendar size={16} className="text-blue-400" />
                      </button>
                    );
                  case 'dueDate':
                    return (
                      <button
                        key="dueDate"
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => setShowDueDateModal(true)}
                        className="w-9 h-9 rounded-[2px] text-xs shrink-0 flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10 transition-colors text-amber-400 cursor-pointer"
                        title="Set Due Date (due:)"
                      >
                        <Clock size={16} />
                      </button>
                    );
                  case 'thresholdDate':
                    return (
                      <button
                        key="thresholdDate"
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => setShowThresholdModal(true)}
                        className="w-9 h-9 rounded-[2px] text-xs shrink-0 flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10 transition-colors text-purple-400 cursor-pointer"
                        title="Set Threshold Date (t:)"
                      >
                        <Hourglass size={16} />
                      </button>
                    );
                  case 'recurrence':
                    return (
                      <button
                        key="recurrence"
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => setShowRecurrenceModal(true)}
                        className="w-9 h-9 rounded-[2px] text-xs shrink-0 flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10 transition-colors text-indigo-400 cursor-pointer"
                        title="Set Recurrence (rec:)"
                      >
                        <Repeat size={16} />
                      </button>
                    );
                  case 'toggleHidden':
                    return (
                      <button
                        key="toggleHidden"
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={handleToggleHiddenTag}
                        className="w-9 h-9 rounded-[2px] text-xs shrink-0 flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10 transition-colors text-slate-400 cursor-pointer"
                        title="Mark / Unmark Task Hidden (h:1)"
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
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => setShowTagAutocomplete('project')}
                        className="w-9 h-9 rounded-[2px] text-xs shrink-0 flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10 transition-colors text-emerald-400 font-bold cursor-pointer"
                        title="Insert Project (+project)"
                      >
                        <span className="font-bold text-base leading-none select-none">+</span>
                      </button>
                    );
                  case 'context':
                    return (
                      <button
                        key="context"
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => setShowTagAutocomplete('context')}
                        className="w-9 h-9 rounded-[2px] text-xs shrink-0 flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10 transition-colors text-sky-400 font-bold cursor-pointer"
                        title="Insert Context (@context)"
                      >
                        <span className="font-bold text-base leading-none select-none">@</span>
                      </button>
                    );
                  case 'moveUp':
                    return (
                      <button
                        key="moveUp"
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => cmTodoRef.current?.moveLineUp()}
                        className="w-9 h-9 rounded-[2px] text-xs shrink-0 flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
                        style={{ color: theme.textPrimary }}
                        title="Move Line Up"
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
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => cmTodoRef.current?.moveLineDown()}
                        className="w-9 h-9 rounded-[2px] text-xs shrink-0 flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
                        style={{ color: theme.textPrimary }}
                        title="Move Line Down"
                        aria-label="Move line down"
                      >
                        <ArrowDown size={16} />
                      </button>
                    );
                  case 'sort':
                    return (
                      <button
                        key="sort"
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => setShowSortModal(true)}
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
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          if (activeQuickAdd && quickAddRef?.current) {
                            quickAddRef.current.clear();
                          } else {
                            cmTodoRef.current?.deleteTask();
                          }
                        }}
                        className="w-9 h-9 rounded-[2px] text-xs shrink-0 flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10 transition-colors text-rose-400 cursor-pointer"
                        title={
                          activeQuickAdd
                            ? 'Clear Quick Add Draft'
                            : 'Delete Current Task (Undoable)'
                        }
                        aria-label={
                          activeQuickAdd ? 'Clear Quick Add draft' : 'Delete current task'
                        }
                      >
                        <Trash2 size={16} />
                      </button>
                    );
                  default:
                    return null;
                }
              })}
          </div>
        </div>

        <TodoActionModals
          theme={theme}
          settings={settings}
          noteContent={note.content}
          showPriorityModal={showPriorityModal}
          showDueDateModal={showDueDateModal}
          showThresholdModal={showThresholdModal}
          showRecurrenceModal={showRecurrenceModal}
          showSortModal={showSortModal}
          showTagAutocomplete={showTagAutocomplete}
          onClosePriority={() => setShowPriorityModal(false)}
          onCloseDueDate={() => setShowDueDateModal(false)}
          onCloseThreshold={() => setShowThresholdModal(false)}
          onCloseRecurrence={() => setShowRecurrenceModal(false)}
          onCloseSort={() => setShowSortModal(false)}
          onCloseTagAutocomplete={() => setShowTagAutocomplete(null)}
          onSetPriority={handleSetPriority}
          onSetDueDate={handleSetDueDate}
          onSetThreshold={handleSetThreshold}
          onSetRecurrence={handleSetRecurrence}
          onSortTasks={handleSortTasks}
          onInsertTag={handleInsertTag}
        />
      </div>
    );
  }
);
