import React, {
  lazy,
  Suspense,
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
  ListChecks,
  CalendarPlus,
  CalendarDays,
  Bookmark,
  X,
} from 'lucide-react';
import {
  NoteFile,
  AppSettings,
  ThemeDefinition,
  TodoSortFactor,
  TodoSortDirection,
  TodoFilterState,
  TodoHelperActionId,
  ToastOptions,
} from '../types';
import { DEFAULT_TODO_HELPER_BAR } from '../services/storageService';
import { getLocalTodayString } from '../utils/dateFormatter';
import {
  QUICK_VIEW_PRESETS,
  computeQuickViewCounts,
  computeTodoViewSummary,
  createDefaultTodoFilter,
  doesSavedFilterMatch,
  doesTodoLineMatchFilter,
  getTodoPriorityColor,
  hasActiveTodoFilters,
  toggleTagInTodoFilter,
} from '../utils/todoFilter';
import { formatHelperActionTitle, isTodoHelperActionEnabled } from '../utils/helperBarState';
import { resolveInboxClarifyTarget } from '../utils/flowHelpers';
import { TodoConcealPredicate } from './editor/todoPlugin';
import { CodeMirrorTodo, CodeMirrorTodoHandle } from './editor/CodeMirrorTodo';
import { GlobalQuickAddBarHandle } from './GlobalQuickAddBar';

import type { DraftCalendarEvent } from '../utils/dailyCalendarExport';

const TodoActionModals = lazy(() =>
  import('./todo/TodoActionModals').then((m) => ({ default: m.TodoActionModals }))
);
const SendToCalendarModal = lazy(() =>
  import('./SendToCalendarModal').then((m) => ({ default: m.SendToCalendarModal }))
);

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
  onRestoreTasksToTodo?: (lineNumbers: number[], rawLines: string[]) => void;
  onAutoArchiveTask?: (
    completedLine: string,
    previousTodoContent: string,
    spawnedRecurring: boolean
  ) => void;
  onSendTasksToDailyNote?: (rawLines: string[]) => void;
  onNotify?: (msg: string, options?: ToastOptions) => void;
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
      onRestoreTasksToTodo,
      onAutoArchiveTask,
      onSendTasksToDailyNote,
      onNotify,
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
    const [calendarExportDraft, setCalendarExportDraft] = useState<{
      draft: DraftCalendarEvent;
      noteName: string;
    } | null>(null);
    const [localShowHidden, setLocalShowHidden] = useState(false);
    const [isEditorFocused, setIsEditorFocused] = useState(false);
    const [isSelectMode, setIsSelectMode] = useState(false);
    const [selectedLineNumbers, setSelectedLineNumbers] = useState<number[]>([]);

    const showHiddenTasks = onUpdateSettings ? Boolean(settings.showHiddenTasks) : localShowHidden;

    const effectiveSettings = useMemo(
      () => (onUpdateSettings ? settings : { ...settings, showHiddenTasks }),
      [onUpdateSettings, settings, showHiddenTasks]
    );

    const effectiveFilter = useMemo(
      () => todoFilter ?? createDefaultTodoFilter(showHiddenTasks),
      [todoFilter, showHiddenTasks]
    );

    const hasExplicitFilter = useMemo(
      () => hasActiveTodoFilters(effectiveFilter, showHiddenTasks),
      [effectiveFilter, showHiddenTasks]
    );

    const hasActiveFiltering =
      hasExplicitFilter ||
      !showHiddenTasks ||
      Boolean(settings.hideFutureThresholdTasks) ||
      Boolean(settings.hideSomedayZTasks);

    const quickViewCounts = useMemo(
      () =>
        computeQuickViewCounts(note.content, {
          showHiddenTasks,
          hideFutureThresholdTasks: Boolean(settings.hideFutureThresholdTasks),
          hideSomedayZTasks: Boolean(settings.hideSomedayZTasks),
        }),
      [note.content, showHiddenTasks, settings.hideFutureThresholdTasks, settings.hideSomedayZTasks]
    );

    const activePreset = useMemo(
      () => QUICK_VIEW_PRESETS.find((preset) => preset.matches(effectiveFilter)) ?? null,
      [effectiveFilter]
    );

    const { hiddenCount, visibleCount, matchedCount, totalCount, visibleLineNumbers } = useMemo(
      () =>
        computeTodoViewSummary(note.content, effectiveFilter, {
          hideFutureThresholdTasks: Boolean(settings.hideFutureThresholdTasks),
          hideSomedayZTasks: Boolean(settings.hideSomedayZTasks),
          hasActiveFiltering,
        }),
      [
        note.content,
        effectiveFilter,
        settings.hideFutureThresholdTasks,
        settings.hideSomedayZTasks,
        hasActiveFiltering,
      ]
    );

    const concealPredicate = useMemo<TodoConcealPredicate | null>(() => {
      if (!hasActiveFiltering) return null;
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
      hasActiveFiltering,
      hasExplicitFilter,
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
    const inboxClarifyTarget = useMemo(
      () =>
        resolveInboxClarifyTarget({
          isSelectMode,
          selectedCount: selectedLineNumbers.length,
          activeQuickAdd,
          isEditorFocused,
          content: note.content,
          visibleLineNumbers,
        }),
      [
        isSelectMode,
        selectedLineNumbers.length,
        activeQuickAdd,
        isEditorFocused,
        note.content,
        visibleLineNumbers,
      ]
    );
    const hasCursorModalOpen =
      showPriorityModal ||
      showDueDateModal ||
      showThresholdModal ||
      showRecurrenceModal ||
      Boolean(showTagAutocomplete) ||
      Boolean(calendarExportDraft);
    const hasCursorModalOpenRef = useRef(hasCursorModalOpen);
    hasCursorModalOpenRef.current = hasCursorModalOpen;
    const wasCursorModalOpenRef = useRef(false);

    useEffect(() => {
      setIsEditorFocused(false);
      setIsSelectMode(false);
      setSelectedLineNumbers([]);
      setCalendarExportDraft(null);
    }, [note.id]);

    useEffect(() => {
      if (!isSelectMode) return;
      const visibleSet = new Set(visibleLineNumbers);
      setSelectedLineNumbers((prev) => {
        const next = prev.filter((n) => visibleSet.has(n));
        return next.length === prev.length ? prev : next;
      });
    }, [isSelectMode, visibleLineNumbers]);

    useEffect(() => {
      if (wasCursorModalOpenRef.current && !hasCursorModalOpen) {
        setIsEditorFocused(!isSelectMode && Boolean(cmTodoRef.current?.hasFocus()));
      }
      wasCursorModalOpenRef.current = hasCursorModalOpen;
    }, [hasCursorModalOpen, isSelectMode]);

    const handleEditorFocusChange = useCallback((focused: boolean) => {
      if (!focused && hasCursorModalOpenRef.current) return;
      setIsEditorFocused(focused);
    }, []);

    const exitSelectMode = useCallback(() => {
      setIsSelectMode(false);
      setSelectedLineNumbers([]);
    }, []);

    const toggleSelectMode = useCallback(() => {
      setIsSelectMode((prev) => {
        if (prev) {
          setSelectedLineNumbers([]);
          return false;
        }
        setIsEditorFocused(false);
        setSelectedLineNumbers([]);
        return true;
      });
    }, []);

    const handleToggleSelectLine = useCallback((lineNumber: number) => {
      setSelectedLineNumbers((prev) =>
        prev.includes(lineNumber)
          ? prev.filter((n) => n !== lineNumber)
          : [...prev, lineNumber].sort((a, b) => a - b)
      );
    }, []);

    const handleTagFilterClick = useCallback(
      (kind: 'project' | 'context', name: string) => {
        if (!onChangeTodoFilter) return;
        const { nextFilter } = toggleTagInTodoFilter(effectiveFilter, kind, name);
        onChangeTodoFilter(nextFilter);
      },
      [effectiveFilter, onChangeTodoFilter]
    );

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
      const hasLayer =
        showPriorityModal ||
        showDueDateModal ||
        showThresholdModal ||
        showRecurrenceModal ||
        showSortModal ||
        Boolean(showTagAutocomplete) ||
        Boolean(calendarExportDraft) ||
        isSelectMode;
      if (!hasLayer) return;
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key !== 'Escape') return;
        if (calendarExportDraft) {
          setCalendarExportDraft(null);
        } else if (showTagAutocomplete) {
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
        } else if (isSelectMode) {
          exitSelectMode();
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
      calendarExportDraft,
      isSelectMode,
      exitSelectMode,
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
        Boolean(calendarExportDraft) ||
        hasCmSearchBack ||
        isSelectMode;
      if (!hasLayer) {
        onRegisterBackHandler(null);
        return;
      }
      onRegisterBackHandler(() => {
        if (calendarExportDraft) {
          setCalendarExportDraft(null);
          return true;
        }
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
        if (isSelectMode) {
          exitSelectMode();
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
      calendarExportDraft,
      hasCmSearchBack,
      isSelectMode,
      exitSelectMode,
    ]);

    const todayStr = getLocalTodayString();

    const handleSetPriority = (letter: string) => {
      setShowPriorityModal(false);
      if (isSelectMode) {
        const res = cmTodoRef.current?.bulkSetPriority(selectedLineNumbers, letter);
        if (res && res.changedCount > 0) {
          onNotify?.(
            letter
              ? `Set (${letter}) priority on ${res.changedCount} ${res.changedCount === 1 ? 'task' : 'tasks'}`
              : `Cleared priority on ${res.changedCount} ${res.changedCount === 1 ? 'task' : 'tasks'}`
          );
        }
        return;
      }
      if (activeQuickAdd && quickAddRef?.current) {
        quickAddRef.current.setPriority(letter);
      } else {
        cmTodoRef.current?.setPriority(letter);
      }
    };

    const handleSetDueDate = (dateVal: string) => {
      setShowDueDateModal(false);
      if (isSelectMode) {
        const res = cmTodoRef.current?.bulkSetDueDate(selectedLineNumbers, dateVal);
        if (res && res.changedCount > 0) {
          onNotify?.(
            dateVal
              ? `Set due:${dateVal} on ${res.changedCount} ${res.changedCount === 1 ? 'task' : 'tasks'}`
              : `Cleared due: date on ${res.changedCount} ${res.changedCount === 1 ? 'task' : 'tasks'}`
          );
        }
        return;
      }
      if (activeQuickAdd && quickAddRef?.current) {
        quickAddRef.current.setDueDate(dateVal);
      } else {
        cmTodoRef.current?.setDueDate(dateVal);
      }
    };

    const handleSetThreshold = (dateVal: string) => {
      setShowThresholdModal(false);
      if (isSelectMode) {
        const res = cmTodoRef.current?.bulkSetThresholdDate(selectedLineNumbers, dateVal);
        if (res && res.changedCount > 0) {
          onNotify?.(
            dateVal
              ? `Set t:${dateVal} on ${res.changedCount} ${res.changedCount === 1 ? 'task' : 'tasks'}`
              : `Cleared t: date on ${res.changedCount} ${res.changedCount === 1 ? 'task' : 'tasks'}`
          );
        }
        return;
      }
      if (activeQuickAdd && quickAddRef?.current) {
        quickAddRef.current.setThresholdDate(dateVal);
      } else {
        cmTodoRef.current?.setThresholdDate(dateVal);
      }
    };

    const handleClarifyPriority = (letter: string) => {
      if (inboxClarifyTarget.mode === 'top-item' && inboxClarifyTarget.lineNumber !== null) {
        const res = cmTodoRef.current?.bulkSetPriority([inboxClarifyTarget.lineNumber], letter);
        if (res && res.changedCount > 0) {
          onNotify?.(`Set (${letter}) on "${inboxClarifyTarget.label}"`);
        }
        return;
      }
      handleSetPriority(letter);
    };

    const handleClarifyDueDate = (dateVal: string) => {
      if (inboxClarifyTarget.mode === 'top-item' && inboxClarifyTarget.lineNumber !== null) {
        const res = cmTodoRef.current?.bulkSetDueDate([inboxClarifyTarget.lineNumber], dateVal);
        if (res && res.changedCount > 0) {
          onNotify?.(`Set due:${dateVal} on "${inboxClarifyTarget.label}"`);
        }
        return;
      }
      handleSetDueDate(dateVal);
    };

    const handleClarifyThreshold = (dateVal: string) => {
      if (inboxClarifyTarget.mode === 'top-item' && inboxClarifyTarget.lineNumber !== null) {
        const res = cmTodoRef.current?.bulkSetThresholdDate(
          [inboxClarifyTarget.lineNumber],
          dateVal
        );
        if (res && res.changedCount > 0) {
          onNotify?.(`Set t:${dateVal} on "${inboxClarifyTarget.label}"`);
        }
        return;
      }
      handleSetThreshold(dateVal);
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
      if (isSelectMode) {
        const cleanTag = name.trim().replace(/^[+@]+/, '');
        if (cleanTag) {
          const res = cmTodoRef.current?.bulkAddTag(selectedLineNumbers, tagPrefix, cleanTag);
          if (res && res.changedCount > 0) {
            onNotify?.(
              `Added ${tagPrefix}${cleanTag} to ${res.changedCount} ${res.changedCount === 1 ? 'task' : 'tasks'}`
            );
          } else if (res && res.skippedCount > 0) {
            onNotify?.(`Selected tasks already contain ${tagPrefix}${cleanTag}`);
          }
        }
        setShowTagAutocomplete(null);
        return;
      }
      if (activeQuickAdd && quickAddRef?.current) {
        quickAddRef.current.insertTag(tagPrefix, name);
      } else {
        cmTodoRef.current?.insertTag(tagPrefix, name);
      }
      setShowTagAutocomplete(null);
    };

    const handleSortTasks = (factor: TodoSortFactor, direction: TodoSortDirection) => {
      setShowSortModal(false);
      cmTodoRef.current?.sortTasks(factor, direction);
    };

    const handleBulkComplete = () => {
      if (selectedLineNumbers.length === 0) return;
      if (isDoneArchive && onRestoreTasksToTodo) {
        const rawLines = cmTodoRef.current?.getSelectedRawLines(selectedLineNumbers) ?? [];
        if (rawLines.length > 0) {
          onRestoreTasksToTodo(selectedLineNumbers, rawLines);
          setSelectedLineNumbers([]);
        }
        return;
      }
      const res = cmTodoRef.current?.bulkComplete(selectedLineNumbers);
      if (res && res.changedCount > 0) {
        setSelectedLineNumbers([]);
        const taskWord = res.changedCount === 1 ? 'task' : 'tasks';
        onNotify?.(
          res.spawnedCount > 0
            ? `Updated ${res.changedCount} ${taskWord} (${res.spawnedCount} recurring scheduled)`
            : `Updated ${res.changedCount} ${taskWord}`
        );
      }
    };

    const handleBulkCancel = () => {
      if (selectedLineNumbers.length === 0) return;
      if (isDoneArchive && onRestoreTasksToTodo) {
        const rawLines = cmTodoRef.current?.getSelectedRawLines(selectedLineNumbers) ?? [];
        if (rawLines.length > 0) {
          onRestoreTasksToTodo(selectedLineNumbers, rawLines);
          setSelectedLineNumbers([]);
        }
        return;
      }
      const res = cmTodoRef.current?.bulkCancel(selectedLineNumbers);
      if (res && res.changedCount > 0) {
        setSelectedLineNumbers([]);
        onNotify?.(
          `Updated cancelled state on ${res.changedCount} ${res.changedCount === 1 ? 'task' : 'tasks'}`
        );
      }
    };

    const handleBulkSendToDailyNote = () => {
      if (selectedLineNumbers.length === 0 || !onSendTasksToDailyNote) return;
      const rawLines = cmTodoRef.current?.getSelectedRawLines(selectedLineNumbers) ?? [];
      if (rawLines.length > 0) {
        onSendTasksToDailyNote(rawLines);
      }
    };

    const handleOpenSendToCalendar = async () => {
      const rawLines = cmTodoRef.current?.getActiveOrSelectedRawLines() ?? [];
      if (rawLines.length === 0) {
        onNotify?.('Place cursor on a task line or select tasks to send to calendar.');
        return;
      }
      const { parseTodoLinesToDraftEvent } = await import('../utils/dailyCalendarExport');
      const draft = parseTodoLinesToDraftEvent(rawLines, settings);
      setCalendarExportDraft({
        draft,
        noteName: note.name,
      });
    };

    const handleSendActiveToDailyNote = () => {
      if (!onSendTasksToDailyNote) return;
      const rawLines = cmTodoRef.current?.getActiveOrSelectedRawLines() ?? [];
      if (rawLines.length === 0) {
        onNotify?.("Place cursor on a task line or select tasks to copy to today's Daily Note.");
        return;
      }
      onSendTasksToDailyNote(rawLines);
    };

    const handleBulkDelete = () => {
      if (selectedLineNumbers.length === 0) return;
      const res = cmTodoRef.current?.bulkDelete(selectedLineNumbers);
      if (res && res.deletedCount > 0) {
        setSelectedLineNumbers([]);
        onNotify?.(
          `Deleted ${res.deletedCount} ${res.deletedCount === 1 ? 'task' : 'tasks'} (Undoable)`
        );
      }
    };

    return (
      <div
        className="flex flex-col flex-1 min-h-0 h-full w-full select-text relative overflow-hidden"
        style={{ backgroundColor: theme.bgCanvas, color: theme.textPrimary }}
      >
        {/* Cursor-free Quick Views, Saved Views & Active Filter Strip */}
        {!isDoneArchive && onChangeTodoFilter ? (
          <div
            className="h-9 px-2 border-b flex items-center justify-between gap-1.5 text-[11px] shrink-0 select-none"
            style={{
              backgroundColor: theme.bgSurface,
              borderColor: theme.border,
              color: theme.textSecondary,
            }}
          >
            <div className="flex-1 flex items-center gap-1 overflow-x-auto no-scrollbar min-w-0">
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  if (onResetTodoFilter) {
                    onResetTodoFilter();
                  } else {
                    onChangeTodoFilter(createDefaultTodoFilter(showHiddenTasks));
                  }
                }}
                className="px-2 py-1 rounded-[2px] text-[11px] shrink-0 transition-all hover:brightness-110 cursor-pointer whitespace-nowrap"
                style={{
                  backgroundColor: !hasExplicitFilter
                    ? theme.accentTonal
                    : theme.bgSurfaceContainer,
                  color: !hasExplicitFilter ? theme.accent : theme.textSecondary,
                  fontWeight: !hasExplicitFilter ? 600 : 500,
                }}
              >
                All
              </button>

              {effectiveFilter.projects.map((proj) => (
                <button
                  key={`active-proj-${proj}`}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleTagFilterClick('project', proj)}
                  className="px-2 py-1 rounded-[2px] text-[11px] font-semibold flex items-center gap-1 shrink-0 transition-all hover:brightness-110 cursor-pointer whitespace-nowrap"
                  style={{
                    backgroundColor: theme.accentTonal,
                    color: '#10b981',
                  }}
                  title={`Remove +${proj} filter`}
                >
                  <span>+{proj}</span>
                  <X size={10} />
                </button>
              ))}

              {effectiveFilter.contexts.map((ctx) => (
                <button
                  key={`active-ctx-${ctx}`}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleTagFilterClick('context', ctx)}
                  className="px-2 py-1 rounded-[2px] text-[11px] font-semibold flex items-center gap-1 shrink-0 transition-all hover:brightness-110 cursor-pointer whitespace-nowrap"
                  style={{
                    backgroundColor: theme.accentTonal,
                    color: '#38bdf8',
                  }}
                  title={`Remove @${ctx} filter`}
                >
                  <span>@{ctx}</span>
                  <X size={10} />
                </button>
              ))}

              {QUICK_VIEW_PRESETS.map((preset) => {
                const isActive = preset.matches(effectiveFilter);
                const count =
                  quickViewCounts[preset.id as 'engage' | 'followup' | 'inbox' | 'someday'] ?? 0;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    title={preset.title}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() =>
                      onChangeTodoFilter(
                        isActive
                          ? createDefaultTodoFilter(showHiddenTasks)
                          : preset.build(showHiddenTasks)
                      )
                    }
                    className="px-2 py-1 rounded-[2px] text-[11px] shrink-0 flex items-center gap-1.5 transition-all hover:brightness-110 cursor-pointer whitespace-nowrap"
                    style={{
                      backgroundColor: isActive ? theme.accentTonal : theme.bgSurfaceContainer,
                      color: isActive ? theme.accent : theme.textSecondary,
                      fontWeight: isActive ? 600 : 500,
                    }}
                  >
                    <span>{preset.label}</span>
                    {count > 0 && (
                      <span
                        className="tabular-nums text-[10px]"
                        style={{ opacity: isActive ? 0.9 : 0.7 }}
                      >
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}

              {(settings.savedTodoFilters || []).map((saved) => {
                const isActive = doesSavedFilterMatch(effectiveFilter, saved.filter);
                return (
                  <button
                    key={saved.id}
                    type="button"
                    title={`Saved filter: ${saved.name}`}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() =>
                      onChangeTodoFilter(
                        isActive
                          ? createDefaultTodoFilter(showHiddenTasks)
                          : {
                              ...saved.filter,
                              priorities: [...saved.filter.priorities],
                              projects: [...saved.filter.projects],
                              contexts: [...saved.filter.contexts],
                            }
                      )
                    }
                    className="px-2 py-1 rounded-[2px] text-[11px] flex items-center gap-1 shrink-0 transition-all hover:brightness-110 cursor-pointer whitespace-nowrap"
                    style={{
                      backgroundColor: isActive ? theme.accentTonal : theme.bgSurfaceContainer,
                      color: isActive ? theme.accent : theme.textSecondary,
                      fontWeight: isActive ? 600 : 500,
                    }}
                  >
                    <Bookmark size={10} className="opacity-75 shrink-0" />
                    <span>{saved.name}</span>
                  </button>
                );
              })}
            </div>

            {(hasExplicitFilter ||
              settings.hideFutureThresholdTasks ||
              settings.hideSomedayZTasks) && (
              <div
                className="flex items-center gap-1.5 pl-2 border-l shrink-0"
                style={{ borderColor: theme.border }}
              >
                <span className="tabular-nums text-[10px] opacity-80 whitespace-nowrap">
                  <strong style={{ color: theme.textPrimary }}>{matchedCount}</strong>/{totalCount}
                </span>
                {onResetTodoFilter && hasExplicitFilter && (
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={onResetTodoFilter}
                    className="px-1.5 py-0.5 rounded-[2px] text-[11px] font-semibold opacity-80 hover:opacity-100 cursor-pointer whitespace-nowrap"
                    style={{ color: theme.textPrimary }}
                  >
                    Reset
                  </button>
                )}
              </div>
            )}
          </div>
        ) : (
          (hasExplicitFilter ||
            settings.hideFutureThresholdTasks ||
            settings.hideSomedayZTasks) && (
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
              {onResetTodoFilter && hasExplicitFilter && (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={onResetTodoFilter}
                    className="font-semibold opacity-80 hover:opacity-100 cursor-pointer whitespace-nowrap"
                    style={{ color: theme.textPrimary }}
                  >
                    Reset
                  </button>
                </div>
              )}
            </div>
          )
        )}

        {/* Active GTD preset descriptor & inline Clarify Inbox row */}
        {activePreset && !isSelectMode && activePreset.id !== 'inbox' && (
          <div
            className="px-3 py-1 border-b text-[11px] flex items-center justify-between gap-2 shrink-0 select-none"
            style={{
              backgroundColor: theme.bgSurface,
              borderColor: theme.border,
              color: theme.textSecondary,
            }}
          >
            <span className="truncate">{activePreset.title}</span>
          </div>
        )}

        {activePreset?.id === 'inbox' &&
          matchedCount > 0 &&
          (() => {
            const canClarify = inboxClarifyTarget.mode !== 'none';
            const isLight = theme.type === 'light';
            const clarifyLetters = ['A', 'B', 'C', 'D', 'W', 'L', 'Z'] as const;
            return (
              <div
                className="px-2.5 py-1.5 border-b flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0 select-none"
                style={{
                  backgroundColor: theme.bgSurfaceContainer,
                  borderColor: theme.border,
                }}
                aria-label="Clarify Inbox quick actions"
              >
                <span
                  className="text-[11px] font-semibold shrink-0 pr-0.5 whitespace-nowrap"
                  style={{ color: theme.textSecondary }}
                >
                  Clarify
                </span>
                {clarifyLetters.map((letter) => {
                  const priStyle = getTodoPriorityColor(letter, isLight);
                  return (
                    <button
                      key={letter}
                      type="button"
                      disabled={!canClarify}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => handleClarifyPriority(letter)}
                      title={
                        letter === 'D'
                          ? 'Set (D) Delegated'
                          : letter === 'W'
                            ? 'Set (W) Waiting'
                            : letter === 'L'
                              ? 'Set (L) Later'
                              : letter === 'Z'
                                ? 'Set (Z) Someday/Maybe'
                                : `Set (${letter}) priority`
                      }
                      className={`min-h-[34px] min-w-[34px] px-1.5 rounded-[2px] border text-xs font-bold shrink-0 transition-opacity ${
                        canClarify
                          ? 'cursor-pointer hover:brightness-110'
                          : 'opacity-40 cursor-not-allowed'
                      }`}
                      style={{
                        borderColor: theme.border,
                        backgroundColor: priStyle.bg,
                        color: priStyle.color,
                      }}
                    >
                      {letter}
                    </button>
                  );
                })}

                <div
                  className="w-px h-5 mx-0.5 shrink-0"
                  style={{ backgroundColor: theme.border }}
                />

                <button
                  type="button"
                  disabled={!canClarify}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleClarifyDueDate(todayStr)}
                  title={`Set due:${todayStr}`}
                  className={`min-h-[34px] px-2 rounded-[2px] border text-[11px] font-semibold shrink-0 whitespace-nowrap transition-opacity ${
                    canClarify
                      ? 'cursor-pointer hover:brightness-110'
                      : 'opacity-40 cursor-not-allowed'
                  }`}
                  style={{
                    borderColor: theme.border,
                    backgroundColor: theme.bgSurface,
                    color: theme.textPrimary,
                  }}
                >
                  due:today
                </button>

                <button
                  type="button"
                  disabled={!canClarify}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleClarifyThreshold(todayStr)}
                  title={`Set t:${todayStr}`}
                  className={`min-h-[34px] px-2 rounded-[2px] border text-[11px] font-semibold shrink-0 whitespace-nowrap transition-opacity ${
                    canClarify
                      ? 'cursor-pointer hover:brightness-110'
                      : 'opacity-40 cursor-not-allowed'
                  }`}
                  style={{
                    borderColor: theme.border,
                    backgroundColor: theme.bgSurface,
                    color: theme.textSecondary,
                  }}
                >
                  t:today
                </button>

                {inboxClarifyTarget.label && (
                  <span
                    className="ml-auto pl-2 text-[11px] truncate max-w-[220px] hidden sm:inline"
                    style={{ color: theme.textSecondary }}
                    title={`Target: ${inboxClarifyTarget.label}`}
                  >
                    · {inboxClarifyTarget.label}
                  </span>
                )}
              </div>
            );
          })()}

        {/* Bulk Multi-Select Triage Header Strip */}
        {isSelectMode && (
          <div
            className="h-9 px-3 border-b flex items-center justify-between gap-2 text-xs shrink-0 select-none"
            style={{
              backgroundColor: theme.bgSurfaceContainer,
              borderColor: theme.border,
              color: theme.textPrimary,
            }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <ListChecks size={14} style={{ color: theme.accent }} className="shrink-0" />
              <span className="font-semibold tabular-nums truncate">
                {selectedLineNumbers.length} selected
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {visibleLineNumbers.length > 0 && (
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    const allSelected =
                      visibleLineNumbers.length > 0 &&
                      selectedLineNumbers.length === visibleLineNumbers.length;
                    setSelectedLineNumbers(allSelected ? [] : visibleLineNumbers);
                  }}
                  className="px-2 py-1 rounded-[2px] text-[11px] font-semibold hover:brightness-110 transition-colors cursor-pointer whitespace-nowrap"
                  style={{
                    backgroundColor: theme.bgSurface,
                    color: theme.textPrimary,
                  }}
                >
                  {selectedLineNumbers.length === visibleLineNumbers.length &&
                  visibleLineNumbers.length > 0
                    ? 'Deselect All'
                    : `Select All (${visibleLineNumbers.length})`}
                </button>
              )}
              {selectedLineNumbers.length > 0 && (
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setSelectedLineNumbers([])}
                  className="px-2 py-1 rounded-[2px] text-[11px] font-semibold opacity-75 hover:opacity-100 cursor-pointer whitespace-nowrap"
                  style={{ color: theme.textSecondary }}
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={exitSelectMode}
                className="px-2.5 py-1 rounded-[2px] text-[11px] font-bold hover:brightness-110 transition-colors cursor-pointer whitespace-nowrap"
                style={{
                  backgroundColor: theme.accentTonal,
                  color: theme.accent,
                }}
              >
                Done
              </button>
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
            isSelectMode={isSelectMode}
            selectedLineNumbers={selectedLineNumbers}
            onToggleSelectLine={handleToggleSelectLine}
            onRestoreTaskToTodo={onRestoreTaskToTodo}
            onAutoArchiveTask={onAutoArchiveTask}
            onTagFilterClick={
              !isDoneArchive && onChangeTodoFilter ? handleTagFilterClick : undefined
            }
            onNotify={onNotify}
            onChange={onChange}
            onHistoryChange={onHistoryChange}
            onCursorChange={onCursorChange}
            onFocusChange={handleEditorFocusChange}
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
                        color: theme.accentForeground,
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
                            color: theme.accentForeground,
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

        {/* Todo Format Action Bar / Bulk Triage Bar + Pinned Select Toggle */}
        <div
          className="flex items-center border-t shrink-0 select-none z-20"
          style={{
            backgroundColor: theme.bgSurface,
            borderColor: theme.border,
          }}
        >
          {isSelectMode ? (
            <div className="flex-1 flex items-center gap-1 px-1.5 py-0.5 overflow-x-auto no-scrollbar">
              {(() => {
                const hasSelected = selectedLineNumbers.length > 0;
                const bulkBtnStateClass = hasSelected
                  ? 'hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer'
                  : 'opacity-40 cursor-not-allowed hover:bg-transparent dark:hover:bg-transparent';
                return (
                  <>
                    <button
                      type="button"
                      disabled={!hasSelected}
                      aria-disabled={!hasSelected}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={handleBulkComplete}
                      className={`h-9 px-2.5 rounded-[2px] flex items-center justify-center gap-1 text-xs font-semibold shrink-0 transition-all ${
                        hasSelected
                          ? 'hover:brightness-110 cursor-pointer'
                          : 'opacity-40 cursor-not-allowed'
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
                        isDoneArchive
                          ? 'Restore selected tasks to todo.txt'
                          : 'Complete selected tasks'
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
                        onClick={handleBulkCancel}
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
                        setShowPriorityModal(true);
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
                        setShowDueDateModal(true);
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
                        setShowThresholdModal(true);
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
                        setShowTagAutocomplete('project');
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
                        setShowTagAutocomplete('context');
                      }}
                      className={`h-9 px-2 rounded-[2px] shrink-0 flex items-center justify-center gap-0.5 text-xs font-semibold transition-colors text-sky-400 ${bulkBtnStateClass}`}
                      title="Add @Context tag to selected tasks"
                      aria-label="Add context tag to selected tasks"
                    >
                      <span className="font-bold text-sm leading-none">@</span>
                      <span>Ctx</span>
                    </button>

                    {onSendTasksToDailyNote && (
                      <button
                        type="button"
                        disabled={!hasSelected}
                        aria-disabled={!hasSelected}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={handleBulkSendToDailyNote}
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
                      onClick={handleBulkDelete}
                      className={`w-9 h-9 rounded-[2px] shrink-0 flex items-center justify-center transition-colors text-rose-400 ${bulkBtnStateClass}`}
                      title="Delete selected tasks (Undoable)"
                      aria-label="Delete selected tasks"
                    >
                      <Trash2 size={16} />
                    </button>
                  </>
                );
              })()}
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
                            setShowPriorityModal(true);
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
                            setShowDueDateModal(true);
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
                            setShowThresholdModal(true);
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
                            setShowRecurrenceModal(true);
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
                            handleToggleHiddenTag();
                          }}
                          className={`w-9 h-9 rounded-[2px] text-xs shrink-0 flex items-center justify-center transition-colors text-slate-400 ${standardBtnStateClass}`}
                          title={formatHelperActionTitle(
                            'Mark / Unmark Task Hidden (h:1)',
                            enabled
                          )}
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
                            setShowTagAutocomplete('project');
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
                            setShowTagAutocomplete('context');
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
                            void handleOpenSendToCalendar();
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
                      if (!onSendTasksToDailyNote) return null;
                      return (
                        <button
                          key="sendToDaily"
                          type="button"
                          disabled={!enabled}
                          aria-disabled={!enabled}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            if (!enabled) return;
                            handleSendActiveToDailyNote();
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
                            activeQuickAdd
                              ? 'Clear Quick Add Draft'
                              : 'Delete Current Task (Undoable)',
                            enabled
                          )}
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
          )}

          {/* Pinned Select Toggle Button (always active, no cursor required) */}
          <div
            className="px-1.5 py-0.5 border-l shrink-0 flex items-center"
            style={{ borderColor: theme.border }}
          >
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={toggleSelectMode}
              aria-pressed={isSelectMode}
              className={`h-9 px-2.5 rounded-[2px] text-xs font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                isSelectMode ? '' : 'hover:bg-black/10 dark:hover:bg-white/10'
              }`}
              style={{
                backgroundColor: isSelectMode ? theme.accentTonal : 'transparent',
                color: isSelectMode ? theme.accent : theme.textPrimary,
              }}
              title={
                isSelectMode
                  ? 'Exit multi-select triage mode'
                  : 'Select multiple tasks for bulk triage'
              }
              aria-label={
                isSelectMode
                  ? 'Exit multi-select triage mode'
                  : 'Select multiple tasks for bulk triage'
              }
            >
              <ListChecks size={16} />
              <span>Select</span>
            </button>
          </div>
        </div>

        {(showPriorityModal ||
          showDueDateModal ||
          showThresholdModal ||
          showRecurrenceModal ||
          showSortModal ||
          Boolean(showTagAutocomplete)) && (
          <Suspense fallback={null}>
            <TodoActionModals
              theme={theme}
              settings={settings}
              noteContent={note.content}
              bulkCount={isSelectMode ? selectedLineNumbers.length : undefined}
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
          </Suspense>
        )}

        {calendarExportDraft && (
          <Suspense fallback={null}>
            <SendToCalendarModal
              isOpen={Boolean(calendarExportDraft)}
              onClose={() => setCalendarExportDraft(null)}
              initialDraft={calendarExportDraft.draft}
              sourceNoteName={calendarExportDraft.noteName}
              theme={theme}
              onSuccess={(msg) => onNotify?.(msg)}
            />
          </Suspense>
        )}
      </div>
    );
  }
);
