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
  X,
  Hourglass,
  Star,
  Repeat,
  EyeOff,
  SlidersHorizontal,
  Ban,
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
import {
  getDateProximityTier,
  getLocalTodayString,
  getLocalDateOffsetString,
} from '../utils/dateFormatter';
import { RecurrenceUnit } from '../utils/recurrence';
import { countHiddenTodoLines } from '../utils/todoHidden';
import {
  countMatchingTodoLines,
  createDefaultTodoFilter,
  doesTodoLineMatchFilter,
  getTodoPriorityColor,
  hasActiveTodoFilters,
} from '../utils/todoFilter';
import { TodoConcealPredicate } from './editor/todoPlugin';
import { CodeMirrorTodo, CodeMirrorTodoHandle } from './editor/CodeMirrorTodo';
import { GlobalQuickAddBarHandle } from './GlobalQuickAddBar';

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
    const [customDueInput, setCustomDueInput] = useState(() => getLocalTodayString());
    const [showThresholdModal, setShowThresholdModal] = useState(false);
    const [customThresholdInput, setCustomThresholdInput] = useState(() => getLocalTodayString());
    const [showRecurrenceModal, setShowRecurrenceModal] = useState(false);
    const [recStrict, setRecStrict] = useState(true);
    const [customRecAmount, setCustomRecAmount] = useState(1);
    const [customRecUnit, setCustomRecUnit] = useState<RecurrenceUnit>('w');
    const [showSortModal, setShowSortModal] = useState(false);
    const [sortDirection, setSortDirection] = useState<TodoSortDirection>('asc');
    const [showTagAutocomplete, setShowTagAutocomplete] = useState<'project' | 'context' | null>(
      null
    );
    const [customTagInput, setCustomTagInput] = useState('');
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

    const ALPHABET = Array.from({ length: 26 }, (_, i) => String.fromCharCode(65 + i)); // ['A', 'B', ... 'Z']
    const todayStr = getLocalTodayString();

    // Combined projects: settings list + existing tags from file (users can also type custom ones!)
    const combinedProjects = useMemo(() => {
      const settingsProjects = settings.customProjects || ['workspace', 'notes', 'design'];
      const fileMatches = (note.content || '').match(/\+[\w-]+/g) || [];
      const fileProjects = fileMatches.map((m) => m.substring(1));
      return Array.from(new Set([...settingsProjects, ...fileProjects])).sort();
    }, [settings.customProjects, note.content]);

    // Combined contexts: settings list + existing tags from file (users can also type custom ones!)
    const combinedContexts = useMemo(() => {
      const settingsContexts = settings.customContexts || [
        'office',
        'cloud',
        'tasks',
        'calls',
        'errands',
      ];
      const fileMatches = (note.content || '').match(/@[\w-]+/g) || [];
      const fileContexts = fileMatches.map((m) => m.substring(1));
      return Array.from(new Set([...settingsContexts, ...fileContexts])).sort();
    }, [settings.customContexts, note.content]);

    // Priority color map helper for A-Z
    const getPriorityStyle = (letter: string) =>
      getTodoPriorityColor(letter, theme.type === 'light');

    const quickPriorityLetters = useMemo(() => {
      const core = ['A', 'B', 'C', 'D', 'L', 'W', 'Z'];
      const seen = new Set(core);
      const extras: string[] = [];
      for (const line of (note.content || '').split('\n')) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        const leadMatch = trimmed.match(/^\(([A-Za-z])\)(?=\s|$)/);
        const priMatch = leadMatch || trimmed.match(/(?:^|\s)pri:([A-Za-z])(?=\s|$)/);
        if (priMatch) {
          const upper = priMatch[1].toUpperCase();
          if (!seen.has(upper)) {
            seen.add(upper);
            extras.push(upper);
          }
        }
      }
      extras.sort();
      return [...core, ...extras];
    }, [note.content]);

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
      setCustomTagInput('');
    };

    const handleSortTasks = (factor: TodoSortFactor) => {
      setShowSortModal(false);
      cmTodoRef.current?.sortTasks(factor, sortDirection);
    };

    return (
      <div
        className="flex flex-col h-full w-full select-text relative overflow-hidden"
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
        <div className="flex-1 relative overflow-hidden flex flex-col">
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
                  default:
                    return null;
                }
              })}
          </div>
        </div>

        {/* PRIORITY MODAL: Full A-Z Alphabet + None */}
        {showPriorityModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center pt-[calc(1rem+var(--safe-area-top,0px))] pb-[calc(1rem+var(--safe-area-bottom,0px)+var(--app-keyboard-offset-bottom,0px))] px-safe sm:px-4 bg-black/70 select-none">
            <div
              className="w-full max-w-sm rounded-[2px] p-4 border"
              style={{
                backgroundColor: theme.bgSurface,
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
            >
              <div
                className="flex items-center justify-between pb-2 border-b mb-3"
                style={{ borderColor: theme.border }}
              >
                <h3 className="text-sm font-bold">Select Priority (A–Z)</h3>
                <button
                  onClick={() => setShowPriorityModal(false)}
                  className="p-1 opacity-70 hover:opacity-100 cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="max-h-[340px] overflow-y-auto p-1 space-y-2.5">
                <button
                  type="button"
                  onClick={() => handleSetPriority('')}
                  className="w-full py-2 rounded-[2px] text-xs font-semibold text-center hover:brightness-110 transition-all cursor-pointer"
                  style={{
                    backgroundColor: theme.bgSurfaceContainer,
                    color: theme.textSecondary,
                  }}
                >
                  None (Clear Priority)
                </button>

                <div className="space-y-1">
                  <span
                    className="text-[10px] font-semibold uppercase tracking-wide opacity-65 block"
                    style={{ color: theme.textSecondary }}
                  >
                    Quick
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {quickPriorityLetters.map((letter) => {
                      const style = getPriorityStyle(letter);
                      return (
                        <button
                          key={`quick-${letter}`}
                          type="button"
                          onClick={() => handleSetPriority(letter)}
                          className="px-2.5 py-1.5 rounded-[2px] font-bold text-xs text-center hover:brightness-110 transition-all cursor-pointer whitespace-nowrap"
                          style={{
                            color: style.color,
                            backgroundColor: style.bg,
                          }}
                        >
                          ({letter})
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1 pt-2 border-t" style={{ borderColor: theme.border }}>
                  <span
                    className="text-[10px] font-semibold uppercase tracking-wide opacity-65 block"
                    style={{ color: theme.textSecondary }}
                  >
                    All (A–Z)
                  </span>
                  <div className="grid grid-cols-6 gap-1.5">
                    {ALPHABET.map((letter) => {
                      const style = getPriorityStyle(letter);
                      return (
                        <button
                          key={letter}
                          type="button"
                          onClick={() => handleSetPriority(letter)}
                          className="py-2 rounded-[2px] font-bold text-xs text-center hover:brightness-110 transition-all cursor-pointer"
                          style={{
                            color: style.color,
                            backgroundColor: style.bg,
                          }}
                        >
                          ({letter})
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* DUE DATE MODAL: due:YYYY-MM-DD */}
        {showDueDateModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center pt-[calc(1rem+var(--safe-area-top,0px))] pb-[calc(1rem+var(--safe-area-bottom,0px)+var(--app-keyboard-offset-bottom,0px))] px-safe sm:px-4 bg-black/70 select-none">
            <div
              className="w-full max-w-xs rounded-[2px] p-4 border space-y-3"
              style={{
                backgroundColor: theme.bgSurface,
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
            >
              <div
                className="flex items-center justify-between pb-2 border-b"
                style={{ borderColor: theme.border }}
              >
                <h3 className="text-sm font-bold flex items-center gap-1.5">
                  <Clock size={16} className="text-amber-400" />
                  <span>Set Due Date (due:)</span>
                </h3>
                <button
                  onClick={() => setShowDueDateModal(false)}
                  className="p-1 opacity-70 hover:opacity-100 cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="space-y-1.5 text-xs font-semibold">
                {[
                  { label: 'Due Today', offset: 0 },
                  { label: 'Due Tomorrow', offset: 1 },
                  { label: 'Due in 3 Days', offset: 3 },
                  { label: 'Due in 1 Week', offset: 7 },
                  { label: 'Due in 2 Weeks', offset: 14 },
                  { label: 'Due in 1 Month', offset: 30 },
                ].map(({ label, offset }) => {
                  const targetDate = getLocalDateOffsetString(offset);
                  const prox = getDateProximityTier(targetDate, theme.type === 'light');
                  return (
                    <button
                      key={label}
                      type="button"
                      onClick={() => handleSetDueDate(targetDate)}
                      className="w-full py-2 px-3 rounded-[2px] text-left flex items-center justify-between hover:brightness-110 transition-all cursor-pointer"
                      style={{ backgroundColor: theme.bgSurfaceContainer }}
                    >
                      <span style={{ color: prox.color }}>{label}</span>
                      <span
                        className="text-[10px] font-mono tabular-nums font-bold px-1.5 py-0.5 rounded-[2px]"
                        style={{ color: prox.color, backgroundColor: prox.bg }}
                      >
                        {targetDate}
                      </span>
                    </button>
                  );
                })}

                <div className="pt-2 border-t space-y-1.5" style={{ borderColor: theme.border }}>
                  <label className="text-[11px] opacity-70 block select-none">
                    Custom Due Date:
                  </label>
                  <input
                    type="date"
                    value={
                      /^\d{4}-\d{2}-\d{2}$/.test(customDueInput.trim()) ? customDueInput.trim() : ''
                    }
                    onClick={(e) => {
                      try {
                        if ('showPicker' in e.currentTarget) {
                          e.currentTarget.showPicker();
                        }
                      } catch {}
                    }}
                    onChange={(e) => {
                      if (e.target.value) {
                        setCustomDueInput(e.target.value);
                        handleSetDueDate(e.target.value);
                      }
                    }}
                    className="w-full px-2 py-1.5 rounded-[2px] border text-xs outline-none cursor-pointer"
                    style={{
                      backgroundColor: theme.bgSurfaceContainer,
                      borderColor: theme.border,
                      color: theme.textPrimary,
                      colorScheme: theme.type === 'dark' ? 'dark' : 'light',
                    }}
                  />
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const trimmed = customDueInput.trim();
                      if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
                        handleSetDueDate(trimmed);
                      }
                    }}
                    className="flex items-center gap-1.5"
                  >
                    <input
                      type="text"
                      value={customDueInput}
                      onChange={(e) => setCustomDueInput(e.target.value)}
                      placeholder="YYYY-MM-DD"
                      aria-label="Enter due date YYYY-MM-DD"
                      className="flex-1 min-w-0 px-2 py-1 rounded-[2px] border text-xs outline-none"
                      style={{
                        backgroundColor: theme.bgCanvas,
                        borderColor: theme.border,
                        color: theme.textPrimary,
                      }}
                    />
                    <button
                      type="submit"
                      disabled={!/^\d{4}-\d{2}-\d{2}$/.test(customDueInput.trim())}
                      className="px-2.5 py-1 rounded-[2px] text-xs font-semibold disabled:opacity-40 cursor-pointer shrink-0"
                      style={{
                        backgroundColor: theme.accent,
                        color: theme.type === 'dark' ? '#000000' : '#ffffff',
                      }}
                    >
                      Apply
                    </button>
                  </form>
                </div>

                <button
                  onClick={() => handleSetDueDate('')}
                  className="w-full py-1.5 text-center text-red-400 text-xs hover:underline pt-1 cursor-pointer"
                >
                  Clear Due Date
                </button>
              </div>
            </div>
          </div>
        )}

        {/* THRESHOLD MODAL: t:YYYY-MM-DD */}
        {showThresholdModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center pt-[calc(1rem+var(--safe-area-top,0px))] pb-[calc(1rem+var(--safe-area-bottom,0px)+var(--app-keyboard-offset-bottom,0px))] px-safe sm:px-4 bg-black/70 select-none">
            <div
              className="w-full max-w-xs rounded-[2px] p-4 border space-y-3"
              style={{
                backgroundColor: theme.bgSurface,
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
            >
              <div
                className="flex items-center justify-between pb-2 border-b"
                style={{ borderColor: theme.border }}
              >
                <h3 className="text-sm font-bold flex items-center gap-1.5">
                  <Hourglass size={16} className="text-purple-400" />
                  <span>Set Threshold (t:)</span>
                </h3>
                <button
                  onClick={() => setShowThresholdModal(false)}
                  className="p-1 opacity-70 hover:opacity-100 cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="space-y-1.5 text-xs font-semibold">
                {[
                  { label: 'Active Today', offset: 0 },
                  { label: 'Active Tomorrow', offset: 1 },
                  { label: 'Active in 3 Days', offset: 3 },
                  { label: 'Active in 1 Week', offset: 7 },
                  { label: 'Active in 2 Weeks', offset: 14 },
                  { label: 'Active in 1 Month', offset: 30 },
                ].map(({ label, offset }) => {
                  const targetDate = getLocalDateOffsetString(offset);
                  const prox = getDateProximityTier(targetDate, theme.type === 'light');
                  return (
                    <button
                      key={label}
                      type="button"
                      onClick={() => handleSetThreshold(targetDate)}
                      className="w-full py-2 px-3 rounded-[2px] text-left flex items-center justify-between hover:brightness-110 transition-all cursor-pointer"
                      style={{ backgroundColor: theme.bgSurfaceContainer }}
                    >
                      <span style={{ color: prox.color }}>{label}</span>
                      <span
                        className="text-[10px] font-mono tabular-nums font-bold px-1.5 py-0.5 rounded-[2px]"
                        style={{ color: prox.color, backgroundColor: prox.bg }}
                      >
                        {targetDate}
                      </span>
                    </button>
                  );
                })}

                <div className="pt-2 border-t space-y-1.5" style={{ borderColor: theme.border }}>
                  <label className="text-[11px] opacity-70 block select-none">
                    Custom Threshold Date:
                  </label>
                  <input
                    type="date"
                    value={
                      /^\d{4}-\d{2}-\d{2}$/.test(customThresholdInput.trim())
                        ? customThresholdInput.trim()
                        : ''
                    }
                    onClick={(e) => {
                      try {
                        if ('showPicker' in e.currentTarget) {
                          e.currentTarget.showPicker();
                        }
                      } catch {}
                    }}
                    onChange={(e) => {
                      if (e.target.value) {
                        setCustomThresholdInput(e.target.value);
                        handleSetThreshold(e.target.value);
                      }
                    }}
                    className="w-full px-2 py-1.5 rounded-[2px] border text-xs outline-none cursor-pointer"
                    style={{
                      backgroundColor: theme.bgSurfaceContainer,
                      borderColor: theme.border,
                      color: theme.textPrimary,
                      colorScheme: theme.type === 'dark' ? 'dark' : 'light',
                    }}
                  />
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const trimmed = customThresholdInput.trim();
                      if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
                        handleSetThreshold(trimmed);
                      }
                    }}
                    className="flex items-center gap-1.5"
                  >
                    <input
                      type="text"
                      value={customThresholdInput}
                      onChange={(e) => setCustomThresholdInput(e.target.value)}
                      placeholder="YYYY-MM-DD"
                      aria-label="Enter threshold date YYYY-MM-DD"
                      className="flex-1 min-w-0 px-2 py-1 rounded-[2px] border text-xs outline-none"
                      style={{
                        backgroundColor: theme.bgCanvas,
                        borderColor: theme.border,
                        color: theme.textPrimary,
                      }}
                    />
                    <button
                      type="submit"
                      disabled={!/^\d{4}-\d{2}-\d{2}$/.test(customThresholdInput.trim())}
                      className="px-2.5 py-1 rounded-[2px] text-xs font-semibold disabled:opacity-40 cursor-pointer shrink-0"
                      style={{
                        backgroundColor: theme.accent,
                        color: theme.type === 'dark' ? '#000000' : '#ffffff',
                      }}
                    >
                      Apply
                    </button>
                  </form>
                </div>

                <button
                  onClick={() => handleSetThreshold('')}
                  className="w-full py-1.5 text-center text-red-400 text-xs hover:underline pt-1 cursor-pointer"
                >
                  Clear Threshold Date
                </button>
              </div>
            </div>
          </div>
        )}

        {/* RECURRENCE MODAL: rec:[+]N[dbwmy] */}
        {showRecurrenceModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center pt-[calc(1rem+var(--safe-area-top,0px))] pb-[calc(1rem+var(--safe-area-bottom,0px)+var(--app-keyboard-offset-bottom,0px))] px-safe sm:px-4 bg-black/70 select-none">
            <div
              className="w-full max-w-xs rounded-[2px] p-4 border space-y-3"
              style={{
                backgroundColor: theme.bgSurface,
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
            >
              <div
                className="flex items-center justify-between pb-2 border-b"
                style={{ borderColor: theme.border }}
              >
                <h3 className="text-sm font-bold flex items-center gap-1.5">
                  <Repeat size={16} className="text-indigo-400" />
                  <span>Set Recurrence (rec:)</span>
                </h3>
                <button
                  onClick={() => setShowRecurrenceModal(false)}
                  className="p-1 opacity-70 hover:opacity-100 cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              {/* Strict vs Relative Toggle */}
              <div className="space-y-1">
                <div
                  className="flex items-center p-0.5 rounded-[2px] border gap-0.5 text-[11px] font-semibold"
                  style={{ backgroundColor: theme.bgSurfaceContainer, borderColor: theme.border }}
                >
                  <button
                    type="button"
                    onClick={() => setRecStrict(true)}
                    className={`flex-1 py-1.5 px-2 rounded-[2px] transition-colors cursor-pointer ${
                      recStrict ? 'font-bold' : 'opacity-60 hover:opacity-100'
                    }`}
                    style={{
                      backgroundColor: recStrict ? theme.accentTonal : 'transparent',
                      color: recStrict ? theme.accent : theme.textPrimary,
                    }}
                  >
                    Strict (rec:+)
                  </button>
                  <button
                    type="button"
                    onClick={() => setRecStrict(false)}
                    className={`flex-1 py-1.5 px-2 rounded-[2px] transition-colors cursor-pointer ${
                      !recStrict ? 'font-bold' : 'opacity-60 hover:opacity-100'
                    }`}
                    style={{
                      backgroundColor: !recStrict ? theme.accentTonal : 'transparent',
                      color: !recStrict ? theme.accent : theme.textPrimary,
                    }}
                  >
                    From Done (rec:)
                  </button>
                </div>
                <p className="text-[10px] opacity-65 px-0.5 leading-snug">
                  {recStrict
                    ? 'Strict (+) advances from the original due/threshold date without schedule drift.'
                    : 'Advances relative to the completion date when you check off the task.'}
                </p>
              </div>

              <div className="space-y-1.5 text-xs font-semibold">
                {[
                  { label: 'Daily', code: '1d' },
                  { label: 'Weekdays (Business Days)', code: '1b' },
                  { label: 'Weekly', code: '1w' },
                  { label: 'Bi-weekly (Every 2 Weeks)', code: '2w' },
                  { label: 'Monthly', code: '1m' },
                  { label: 'Quarterly (Every 3 Months)', code: '3m' },
                  { label: 'Yearly', code: '1y' },
                ].map(({ label, code }) => {
                  const pattern = `${recStrict ? '+' : ''}${code}`;
                  return (
                    <button
                      key={code}
                      type="button"
                      onClick={() => handleSetRecurrence(pattern)}
                      className="w-full py-2 px-3 rounded-[2px] text-left flex items-center justify-between hover:brightness-110 transition-all cursor-pointer"
                      style={{ backgroundColor: theme.bgSurfaceContainer }}
                    >
                      <span>{label}</span>
                      <span
                        className="text-[11px] font-bold px-1.5 py-0.5 rounded-[2px]"
                        style={{
                          color: theme.type === 'light' ? '#4f46e5' : '#818cf8',
                          backgroundColor:
                            theme.type === 'light'
                              ? 'rgba(79, 70, 229, 0.12)'
                              : 'rgba(129, 140, 248, 0.16)',
                        }}
                      >
                        rec:{pattern}
                      </span>
                    </button>
                  );
                })}

                {/* Custom interval builder */}
                <div className="pt-2 border-t space-y-1.5" style={{ borderColor: theme.border }}>
                  <label className="text-[11px] opacity-70 block select-none">
                    Custom Interval:
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={1}
                      max={999}
                      value={customRecAmount}
                      onChange={(e) =>
                        setCustomRecAmount(Math.max(1, parseInt(e.target.value, 10) || 1))
                      }
                      className="w-16 px-2 py-1.5 rounded-[2px] border text-xs tabular-nums outline-none"
                      style={{
                        backgroundColor: theme.bgSurfaceContainer,
                        borderColor: theme.border,
                        color: theme.textPrimary,
                      }}
                    />
                    <select
                      value={customRecUnit}
                      onChange={(e) => setCustomRecUnit(e.target.value as RecurrenceUnit)}
                      className="flex-1 px-2 py-1.5 rounded-[2px] border text-xs outline-none cursor-pointer"
                      style={{
                        backgroundColor: theme.bgSurfaceContainer,
                        borderColor: theme.border,
                        color: theme.textPrimary,
                      }}
                    >
                      <option value="d">Days (d)</option>
                      <option value="b">Business Days (b)</option>
                      <option value="w">Weeks (w)</option>
                      <option value="m">Months (m)</option>
                      <option value="y">Years (y)</option>
                    </select>
                    <button
                      type="button"
                      onClick={() =>
                        handleSetRecurrence(
                          `${recStrict ? '+' : ''}${customRecAmount}${customRecUnit}`
                        )
                      }
                      className="px-3 py-1.5 rounded-[2px] text-xs font-bold cursor-pointer"
                      style={{
                        backgroundColor: theme.accent,
                        color: theme.type === 'dark' ? '#000000' : '#ffffff',
                      }}
                    >
                      Set
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleSetRecurrence('')}
                  className="w-full py-1.5 text-center text-red-400 text-xs hover:underline pt-1 cursor-pointer"
                >
                  Clear Recurrence
                </button>
              </div>
            </div>
          </div>
        )}

        {/* SORT MODAL */}
        {showSortModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center pt-[calc(1rem+var(--safe-area-top,0px))] pb-[calc(1rem+var(--safe-area-bottom,0px)+var(--app-keyboard-offset-bottom,0px))] px-safe sm:px-4 bg-black/70 select-none">
            <div
              className="w-full max-w-xs rounded-[2px] p-4 border space-y-3"
              style={{
                backgroundColor: theme.bgSurface,
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
            >
              <div
                className="flex items-center justify-between pb-2 border-b"
                style={{ borderColor: theme.border }}
              >
                <h3 className="text-sm font-bold flex items-center gap-1.5">
                  <ArrowUpDown size={16} />
                  <span>Sort Tasks</span>
                </h3>
                <button
                  onClick={() => setShowSortModal(false)}
                  className="p-1 opacity-70 hover:opacity-100 cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              {/* Direction Toggle: Ascending vs Descending */}
              <div
                className="flex items-center p-0.5 rounded-[2px] border gap-0.5 text-xs font-semibold"
                style={{ backgroundColor: theme.bgSurfaceContainer, borderColor: theme.border }}
              >
                <button
                  type="button"
                  onClick={() => setSortDirection('asc')}
                  className={`flex-1 py-1.5 rounded-[2px] flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                    sortDirection === 'asc' ? 'font-bold' : 'opacity-60 hover:opacity-100'
                  }`}
                  style={{
                    backgroundColor: sortDirection === 'asc' ? theme.accentTonal : 'transparent',
                    color: sortDirection === 'asc' ? theme.accent : theme.textPrimary,
                  }}
                >
                  <ArrowUp size={13} />
                  <span>Ascending (A → Z)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSortDirection('desc')}
                  className={`flex-1 py-1.5 rounded-[2px] flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                    sortDirection === 'desc' ? 'font-bold' : 'opacity-60 hover:opacity-100'
                  }`}
                  style={{
                    backgroundColor: sortDirection === 'desc' ? theme.accentTonal : 'transparent',
                    color: sortDirection === 'desc' ? theme.accent : theme.textPrimary,
                  }}
                >
                  <ArrowDown size={13} />
                  <span>Descending (Z → A)</span>
                </button>
              </div>

              {/* All Factors */}
              <div className="space-y-1.5 text-xs font-semibold max-h-[55vh] overflow-y-auto pr-0.5">
                <button
                  onClick={() => handleSortTasks('priority')}
                  className="w-full py-2 px-3 rounded-[2px] text-left hover:brightness-110 transition-all flex items-center justify-between cursor-pointer"
                  style={{ backgroundColor: theme.bgSurfaceContainer }}
                >
                  <span>Priority (A → Z)</span>
                  <Star size={14} className="text-amber-400 fill-amber-400/20" />
                </button>
                <button
                  onClick={() => handleSortTasks('creation')}
                  className="w-full py-2 px-3 rounded-[2px] text-left hover:brightness-110 transition-all flex items-center justify-between cursor-pointer"
                  style={{ backgroundColor: theme.bgSurfaceContainer }}
                >
                  <span>Creation Date (Leading Date)</span>
                  <Calendar size={14} className="text-blue-400" />
                </button>
                <button
                  onClick={() => handleSortTasks('due')}
                  className="w-full py-2 px-3 rounded-[2px] text-left hover:brightness-110 transition-all flex items-center justify-between cursor-pointer"
                  style={{ backgroundColor: theme.bgSurfaceContainer }}
                >
                  <span>Due Date (due:)</span>
                  <Clock size={14} className="text-amber-400" />
                </button>
                <button
                  onClick={() => handleSortTasks('threshold')}
                  className="w-full py-2 px-3 rounded-[2px] text-left hover:brightness-110 transition-all flex items-center justify-between cursor-pointer"
                  style={{ backgroundColor: theme.bgSurfaceContainer }}
                >
                  <span>Threshold Date (t:)</span>
                  <Hourglass size={14} className="text-purple-400" />
                </button>
                <button
                  onClick={() => handleSortTasks('project')}
                  className="w-full py-2 px-3 rounded-[2px] text-left hover:brightness-110 transition-all flex items-center justify-between cursor-pointer"
                  style={{ backgroundColor: theme.bgSurfaceContainer }}
                >
                  <span>Project (+project)</span>
                  <span className="font-bold text-emerald-400 text-sm leading-none">+</span>
                </button>
                <button
                  onClick={() => handleSortTasks('context')}
                  className="w-full py-2 px-3 rounded-[2px] text-left hover:brightness-110 transition-all flex items-center justify-between cursor-pointer"
                  style={{ backgroundColor: theme.bgSurfaceContainer }}
                >
                  <span>Context (@context)</span>
                  <span className="font-bold text-sky-400 text-sm leading-none">@</span>
                </button>
                <button
                  onClick={() => handleSortTasks('alpha')}
                  className="w-full py-2 px-3 rounded-[2px] text-left hover:brightness-110 transition-all flex items-center justify-between cursor-pointer"
                  style={{ backgroundColor: theme.bgSurfaceContainer }}
                >
                  <span>Alphabetical (Description)</span>
                  <span className="text-[11px] opacity-60">Abc</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* TAG AUTOCOMPLETE MODAL (+project or @context) */}
        {showTagAutocomplete && (
          <div className="fixed inset-0 z-50 flex items-center justify-center pt-[calc(1rem+var(--safe-area-top,0px))] pb-[calc(1rem+var(--safe-area-bottom,0px)+var(--app-keyboard-offset-bottom,0px))] px-safe sm:px-4 bg-black/70 select-none">
            <div
              className="w-full max-w-xs rounded-[2px] p-4 border space-y-2.5"
              style={{
                backgroundColor: theme.bgSurface,
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
            >
              <div
                className="flex items-center justify-between pb-2 border-b"
                style={{ borderColor: theme.border }}
              >
                <h3 className="text-sm font-bold">
                  Insert {showTagAutocomplete === 'project' ? '+Project' : '@Context'}
                </h3>
                <button
                  onClick={() => setShowTagAutocomplete(null)}
                  className="p-1 opacity-70 hover:opacity-100 cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              {/* Custom Tag Input so user can add ANY tag not in the settings list */}
              <div className="flex items-center gap-1.5 pt-1">
                <input
                  type="text"
                  value={customTagInput}
                  onChange={(e) => setCustomTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      const clean = customTagInput.trim().replace(/^[+@]/, '');
                      if (clean) {
                        handleInsertTag(showTagAutocomplete === 'project' ? '+' : '@', clean);
                        setCustomTagInput('');
                      }
                    }
                  }}
                  placeholder={
                    showTagAutocomplete === 'project'
                      ? 'Type custom +project...'
                      : 'Type custom @context...'
                  }
                  className="flex-1 px-2.5 py-1.5 rounded-[2px] border text-xs outline-none"
                  style={{
                    backgroundColor: theme.bgCanvas,
                    borderColor: theme.border,
                    color: theme.textPrimary,
                  }}
                />
                <button
                  type="button"
                  disabled={!customTagInput.trim()}
                  onClick={() => {
                    const clean = customTagInput.trim().replace(/^[+@]/, '');
                    if (clean) {
                      handleInsertTag(showTagAutocomplete === 'project' ? '+' : '@', clean);
                      setCustomTagInput('');
                    }
                  }}
                  className="px-3 py-1.5 rounded-[2px] text-xs font-bold hover:brightness-110 transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  style={{
                    backgroundColor: theme.accent,
                    color: theme.type === 'dark' ? '#000000' : '#ffffff',
                  }}
                >
                  Insert
                </button>
              </div>

              <div
                className="max-h-[200px] overflow-y-auto space-y-1 text-xs pt-1 border-t"
                style={{ borderColor: theme.border }}
              >
                <button
                  type="button"
                  onClick={() => handleInsertTag(showTagAutocomplete === 'project' ? '+' : '@')}
                  className="w-full py-1.5 px-3 rounded-[2px] text-left font-bold hover:brightness-110 transition-all cursor-pointer"
                  style={{ backgroundColor: theme.bgSurfaceContainer, color: theme.accent }}
                >
                  Insert raw &ldquo;{showTagAutocomplete === 'project' ? '+' : '@'}&rdquo; prefix
                </button>

                {(showTagAutocomplete === 'project' ? combinedProjects : combinedContexts).map(
                  (tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() =>
                        handleInsertTag(showTagAutocomplete === 'project' ? '+' : '@', tag)
                      }
                      className="w-full py-1.5 px-3 rounded-[2px] text-left font-semibold hover:brightness-110 transition-all cursor-pointer"
                      style={{ backgroundColor: theme.bgSurfaceContainer }}
                    >
                      {showTagAutocomplete === 'project' ? `+${tag}` : `@${tag}`}
                    </button>
                  )
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }
);
