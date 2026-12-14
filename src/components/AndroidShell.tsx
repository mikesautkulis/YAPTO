import React, { Suspense, lazy, useState, useRef } from 'react';
import {
  CheckSquare,
  Calendar,
  Folder,
  Settings,
  Eye,
  Edit3,
  Plus,
  MoreVertical,
  ChevronLeft,
  ChevronDown,
  HardDrive,
  Maximize2,
  Minimize2,
  Search,
  Info,
  Undo2,
  Redo2,
  FileDown,
  SlidersHorizontal,
  History,
  EyeOff,
  Layers,
  Clock,
  Camera,
  Sun,
  X,
} from 'lucide-react';
import {
  NoteFile,
  AppSettings,
  ThemeDefinition,
  AppTab,
  AutoSaveStatus,
  BottomNavActionId,
  ToastOptions,
  CalendarEventItem,
} from '../types';
import { DEFAULT_BOTTOM_NAV_BAR } from '../services/storageService';
import { generateFormattedFilename } from '../utils/filenameFormatter';
import { getLocalTodayString } from '../utils/dateFormatter';
import { extractDailyDateHeadings } from '../utils/dailyNotes';
import { TodayReminderAgendaItem } from '../utils/todayAgenda';
import { useTodoFilterController } from '../hooks/useTodoFilterController';
import { useWorkspaceDocumentContext } from '../hooks/useWorkspaceDocumentContext';
import { useWorkspaceShellController } from '../hooks/useWorkspaceShellController';
import { AutoSaveIndicator } from './AutoSaveIndicator';
import { ErrorBoundary } from './ErrorBoundary';
import { TableOfContentsDropdown } from './TableOfContentsDropdown';
import { TodoFilterDropdown } from './TodoFilterDropdown';
import { GlobalQuickAddBar, GlobalQuickAddBarHandle } from './GlobalQuickAddBar';
import { insertTodoTask, insertDailyNoteEntry, insertMarkdownLine } from '../utils/quickAddService';
import { BrandMark } from './BrandMark';
import { EmptyEditorState } from './EmptyEditorState';
import { WorkspaceDirectoryState } from '../services/directoryStorageService';
import {
  hasHorizontalScrollableAncestor,
  isEditableGestureTarget,
  isTaskRowTouchEventClaimed,
  isWithinSafeDrawerEdgeZone,
  prefersReducedMotion,
  resolveSwipeTabTarget,
} from '../utils/mobileGestures';

const TodayView = lazy(() => import('./TodayView').then((m) => ({ default: m.TodayView })));
const TodoView = lazy(() => import('./TodoView').then((m) => ({ default: m.TodoView })));
const MarkdownEditor = lazy(() =>
  import('./MarkdownEditor').then((m) => ({ default: m.MarkdownEditor }))
);
const MarkdownPreview = lazy(() =>
  import('./MarkdownPreview').then((m) => ({ default: m.MarkdownPreview }))
);
const FileBrowser = lazy(() => import('./FileBrowser').then((m) => ({ default: m.FileBrowser })));
const SettingsView = lazy(() =>
  import('./SettingsView').then((m) => ({ default: m.SettingsView }))
);
const FileInfoModal = lazy(() =>
  import('./FileInfoModal').then((m) => ({ default: m.FileInfoModal }))
);
const ExportModal = lazy(() => import('./ExportModal').then((m) => ({ default: m.ExportModal })));
const DailyRolloverModal = lazy(() =>
  import('./DailyRolloverModal').then((m) => ({ default: m.DailyRolloverModal }))
);
const DailyCalendarImportModal = lazy(() =>
  import('./DailyCalendarImportModal').then((m) => ({ default: m.DailyCalendarImportModal }))
);

interface AndroidShellProps {
  notes: NoteFile[];
  activeNote: NoteFile;
  activeTab: AppTab;
  previewMode: boolean;
  settings: AppSettings;
  theme: ThemeDefinition;
  isPhoneFrame: boolean;
  isSyncing: boolean;
  onTabChange: (tab: AppTab) => void;
  onTogglePreview: () => void;
  onSelectNote: (noteId: string) => void;
  onContentChange: (newContent: string, explicitNoteId?: string) => void;
  onCreateNote: (name: string, content?: string, path?: string) => void;
  onRenameNote?: (noteId: string, newName: string) => { ok: boolean; error?: string };
  onMoveNote?: (noteId: string, targetFolder: string) => { ok: boolean; error?: string };
  onRestoreNotes?: (nextNotes: NoteFile[], summaryText: string) => void;
  onDeleteNote: (noteId: string) => void;
  onToggleBookmark: (noteId: string) => void;
  onOpenDiskFile: () => void;
  onOpenCloudModal: () => void;
  onOpenThemeModal: () => void;
  onUpdateSettings: (newSettings: AppSettings) => void;
  onTogglePhoneFrame?: () => void;
  onArchiveDoneTasks?: () => void;
  onAutoArchiveTodoTask?: (
    completedLine: string,
    previousTodoContent: string,
    spawnedRecurring: boolean
  ) => void;
  onOpenDoneFile?: () => void;
  onRestoreDoneTask?: (lineIndex: number, rawLine: string) => void;
  onRestoreDoneTasksBatch?: (lineNumbers: number[], rawLines: string[]) => void;
  onSendTodoTasksToDailyNote?: (rawLines: string[]) => void;
  onMoveDailyTasksToTodo?: (selectedLineIndices: number[]) => void;
  onCommitSelectionToTodo?: (formattedLines: string[]) => void;
  onPurgeEmptyDailyDays?: () => void;
  autoSaveStatus?: AutoSaveStatus;
  lastSavedAt?: number;
  onWikiLinkClick?: (target: string, sourceNote?: NoteFile) => void;
  selectedTagFilter?: string | null;
  onSelectTagFilter?: (tag: string | null) => void;
  onViewTagInFiles?: (tag: string) => void;
  onRenameTag?: (oldTag: string, newTag: string) => void;
  onRemoveTag?: (targetTag: string) => void;
  onNotify?: (msg: string, options?: ToastOptions) => void;
  onOpenNotificationQuickAdd?: () => void;
  onOpenSetupGuide?: () => void;
  directoryPrompt?: React.ReactNode;
  directoryState?: WorkspaceDirectoryState;
  directoryBusy?: boolean;
  onPickDirectory?: () => void;
  onGrantDirectoryPermission?: () => void;
  onReloadFromDirectory?: () => void;
  onWriteAllToDirectory?: () => void;
  onUnlinkDirectory?: () => void;
  pendingNoteLineJump?: { noteId: string; lineIndex: number; token: number } | null;
  onConsumeNoteLineJump?: () => void;
  onJumpToReminderLine?: (lineIndex: number) => void;
  onOpenQuickSwitcher?: () => void;
  onRegisterBackHandler?: (handler: (() => boolean) | null) => void;
  onCreateNotesBatch?: (items: Array<{ name: string; content: string; path?: string }>) => void;
  onCreateTemplateFile?: (name: string, content: string, folderPath: string) => void;
  onOpenVersionHistory?: (noteId?: string) => void;
  onCaptureSnapshotNow?: (note: NoteFile) => void;
  pendingTemplateTrigger?: number;
  onConsumeTemplateTrigger?: () => void;
  todaySnoozeRevision?: number;
  onTodayToggleTodo?: (source: 'todo' | 'done', lineNumber: number) => void;
  onTodayDeferTodoTomorrow?: (lineNumber: number) => void;
  onTodayCycleTodoPriority?: (lineNumber: number) => void;
  onTodayToggleDailyItem?: (lineIndex: number) => void;
  onTodaySendDailyChecklistToTodo?: (lineIndex: number) => void;
  onTodayMarkReminderDone?: (reminder: TodayReminderAgendaItem) => void;
  onTodaySnoozeReminder?: (reminder: TodayReminderAgendaItem) => void;
  onTodaySaveCalendarEventToDaily?: (event: CalendarEventItem, targetIsoDate: string) => void;
  onTodayCopyCalendarEventToTodo?: (event: CalendarEventItem, targetIsoDate: string) => void;
  onEnsureTodayDailySection?: () => void;
  onJumpToTabLine?: (target: 'todo' | 'done' | 'daily-notes', lineIndex: number) => void;
}

export const AndroidShell: React.FC<AndroidShellProps> = ({
  notes,
  activeNote,
  activeTab,
  previewMode,
  settings,
  theme,
  isPhoneFrame,
  autoSaveStatus = 'saved',
  lastSavedAt,
  onTabChange,
  onTogglePreview,
  onSelectNote,
  onContentChange,
  onCreateNote,
  onRenameNote,
  onMoveNote,
  onRestoreNotes,
  onDeleteNote,
  onToggleBookmark,
  onOpenDiskFile,
  onOpenCloudModal,
  onOpenThemeModal,
  onUpdateSettings,
  onTogglePhoneFrame,
  onArchiveDoneTasks,
  onAutoArchiveTodoTask,
  onOpenDoneFile,
  onRestoreDoneTask,
  onRestoreDoneTasksBatch,
  onSendTodoTasksToDailyNote,
  onMoveDailyTasksToTodo,
  onCommitSelectionToTodo,
  onPurgeEmptyDailyDays,
  onWikiLinkClick,
  selectedTagFilter = null,
  onSelectTagFilter,
  onViewTagInFiles,
  onRenameTag,
  onRemoveTag,
  onNotify,
  onOpenNotificationQuickAdd,
  onOpenSetupGuide,
  directoryPrompt,
  directoryState,
  directoryBusy,
  onPickDirectory,
  onGrantDirectoryPermission,
  onReloadFromDirectory,
  onWriteAllToDirectory,
  onUnlinkDirectory,
  pendingNoteLineJump,
  onConsumeNoteLineJump,
  onJumpToReminderLine,
  onOpenQuickSwitcher,
  onRegisterBackHandler,
  onCreateNotesBatch,
  onCreateTemplateFile,
  onOpenVersionHistory,
  onCaptureSnapshotNow,
  pendingTemplateTrigger,
  onConsumeTemplateTrigger,
  todaySnoozeRevision = 0,
  onTodayToggleTodo,
  onTodayDeferTodoTomorrow,
  onTodayCycleTodoPriority,
  onTodayToggleDailyItem,
  onTodaySendDailyChecklistToTodo,
  onTodayMarkReminderDone,
  onTodaySnoozeReminder,
  onTodaySaveCalendarEventToDaily,
  onTodayCopyCalendarEventToTodo,
  onEnsureTodayDailySection,
  onJumpToTabLine,
}) => {
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);
  const [isDrawerNewModalOpen, setIsDrawerNewModalOpen] = useState(false);
  const [isFileDrawerOpen, setIsFileDrawerOpen] = useState(false);
  const [drawerDragOffset, setDrawerDragOffset] = useState<number | null>(null);
  const [drawerCloseDragOffset, setDrawerCloseDragOffset] = useState(0);
  const [tabDragOffset, setTabDragOffset] = useState(0);
  const [isQuickAddOpen, setIsQuickAddOpen] = useState(false);
  const [todayQuickAddTarget, setTodayQuickAddTarget] = useState<'daily' | 'todo'>('daily');
  const {
    todoFilter,
    setTodoFilter,
    activeTodoFilterCount,
    handleToggleShowHidden,
    resetTodoFilter,
  } = useTodoFilterController(settings, onUpdateSettings);
  const {
    isTodoOrDone,
    isMarkdownOrDaily,
    todoNote,
    doneNote,
    dailyNote,
    activeTodoDocument,
    currentDocumentNote,
    isDailyNotesView,
    hiddenTodoCount,
    pendingRolloverCount,
    rolloverTodoFileName,
  } = useWorkspaceDocumentContext({ notes, activeNote, settings, activeTab });
  const {
    isTocOpen,
    setIsTocOpen,
    isTodoFilterOpen,
    setIsTodoFilterOpen,
    showOverflowMenu,
    setShowOverflowMenu,
    isFileInfoOpen,
    setIsFileInfoOpen,
    isExportModalOpen,
    setIsExportModalOpen,
    isRolloverModalOpen,
    setIsRolloverModalOpen,
    isCalendarImportModalOpen,
    setIsCalendarImportModalOpen,
    calendarImportInitialDate,
    handleOpenCalendarImport,
    pendingSettingsCategory,
    setPendingSettingsCategory,
    consumePendingSettingsCategory,
    fileSearchTrigger,
    editorHistory,
    setEditorHistory,
    todoEditorRef,
    markdownEditorRef,
    overflowMenuRef,
    registerChildBackHandler,
    handleUndo,
    handleRedo,
    handleTopBarFindClick,
    handleSelectTocHeading,
    jumpToDailyLine,
  } = useWorkspaceShellController({
    activeTab,
    activeNoteId: activeNote.id,
    dailyNoteId: dailyNote.id,
    todoNoteId: todoNote.id,
    doneNoteId: doneNote.id,
    currentDocumentNoteId: currentDocumentNote.id,
    activeTodoDocumentId: activeTodoDocument.id,
    isTodoOrDone,
    isMarkdownOrDaily,
    isEditorVisibleInMarkdown: !previewMode,
    onToggleToEditorMode: onTogglePreview,
    pendingNoteLineJump,
    onConsumeNoteLineJump,
    pendingTemplateTrigger,
    onConsumeTemplateTrigger,
    onRegisterBackHandler,
    extraBackLayers: [
      {
        isOpen: isDrawerNewModalOpen,
        close: () => setIsDrawerNewModalOpen(false),
        priority: 'modal',
      },
      { isOpen: isNewModalOpen, close: () => setIsNewModalOpen(false), priority: 'modal' },
      { isOpen: isFileDrawerOpen, close: () => setIsFileDrawerOpen(false), priority: 'drawer' },
      { isOpen: isQuickAddOpen, close: () => setIsQuickAddOpen(false), priority: 'drawer' },
    ],
  });
  const globalQuickAddRef = useRef<GlobalQuickAddBarHandle>(null);
  const shellRootRef = useRef<HTMLDivElement>(null);
  const mainContainerRef = useRef<HTMLElement>(null);
  const swipeGestureRef = useRef<{
    mode: 'pending-drawer' | 'drawer' | 'pending-tab' | 'tab' | null;
    startX: number;
    startY: number;
    startTime: number;
    lastX: number;
  }>({
    mode: null,
    startX: 0,
    startY: 0,
    startTime: 0,
    lastX: 0,
  });
  const drawerCloseGestureRef = useRef<{
    active: boolean;
    locked: boolean;
    startX: number;
    startY: number;
    startTime: number;
    lastDx: number;
  }>({
    active: false,
    locked: false,
    startX: 0,
    startY: 0,
    startTime: 0,
    lastDx: 0,
  });

  const hasBlockingShellOverlay =
    isTocOpen ||
    isTodoFilterOpen ||
    showOverflowMenu ||
    isFileInfoOpen ||
    isExportModalOpen ||
    isRolloverModalOpen ||
    isCalendarImportModalOpen ||
    isNewModalOpen ||
    isDrawerNewModalOpen ||
    isQuickAddOpen;

  const swipeDrawerEnabled = settings.swipeDrawerEnabled ?? true;
  const swipeTabsEnabled = settings.swipeTabsEnabled ?? true;
  const reducedMotion = prefersReducedMotion();

  const handleMainTouchStart = (e: React.TouchEvent<HTMLElement>) => {
    swipeGestureRef.current.mode = null;
    if (e.touches.length !== 1) return;
    if (activeTab === 'settings' || isFileDrawerOpen || hasBlockingShellOverlay) return;

    const touch = e.touches[0];
    const shellRect = shellRootRef.current?.getBoundingClientRect();
    const containerLeft = shellRect?.left ?? 0;

    if (swipeDrawerEnabled && isWithinSafeDrawerEdgeZone(touch.clientX, containerLeft)) {
      if (isEditableGestureTarget(e.target)) return;
      swipeGestureRef.current = {
        mode: 'pending-drawer',
        startX: touch.clientX,
        startY: touch.clientY,
        startTime: Date.now(),
        lastX: touch.clientX,
      };
      return;
    }

    if (!swipeTabsEnabled) return;
    if (isTaskRowTouchEventClaimed(e.nativeEvent)) return;
    if (isEditableGestureTarget(e.target)) return;
    if (hasHorizontalScrollableAncestor(e.target, mainContainerRef.current)) return;

    swipeGestureRef.current = {
      mode: 'pending-tab',
      startX: touch.clientX,
      startY: touch.clientY,
      startTime: Date.now(),
      lastX: touch.clientX,
    };
  };

  const handleMainTouchMove = (e: React.TouchEvent<HTMLElement>) => {
    const g = swipeGestureRef.current;
    if (!g.mode || e.touches.length !== 1) return;

    const touch = e.touches[0];
    const dx = touch.clientX - g.startX;
    const dy = touch.clientY - g.startY;
    g.lastX = touch.clientX;

    if (g.mode === 'pending-drawer') {
      if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) {
        g.mode = null;
        return;
      }
      if (dx < -8) {
        g.mode = null;
        return;
      }
      if (dx > 10) {
        g.mode = 'drawer';
        setDrawerDragOffset(Math.min(340, Math.max(0, dx)));
      }
      return;
    }

    if (g.mode === 'drawer') {
      setDrawerDragOffset(Math.min(340, Math.max(0, dx)));
      return;
    }

    if (g.mode === 'pending-tab') {
      if (Math.abs(dy) > 12 && Math.abs(dy) >= Math.abs(dx) * 0.9) {
        g.mode = null;
        return;
      }
      if (Math.abs(dx) >= 14 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        if (isEditableGestureTarget(e.target)) {
          g.mode = null;
          return;
        }
        g.mode = 'tab';
      } else {
        return;
      }
    }

    if (g.mode === 'tab') {
      const direction = dx < 0 ? 'next' : 'prev';
      const targetTab = resolveSwipeTabTarget(activeTab, direction, settings.bottomNavBar);
      const maxOffset = targetTab ? 72 : 20;
      const damped = targetTab ? dx * 0.45 : dx * 0.16;
      const clamped = Math.max(-maxOffset, Math.min(maxOffset, damped));
      setTabDragOffset(reducedMotion ? 0 : clamped);
    }
  };

  const resetMainGestures = () => {
    swipeGestureRef.current.mode = null;
    setDrawerDragOffset(null);
    setTabDragOffset(0);
  };

  const handleMainTouchEnd = (e: React.TouchEvent<HTMLElement>) => {
    const g = swipeGestureRef.current;
    const mode = g.mode;
    g.mode = null;
    if (!mode) return;

    const changedTouch = e.changedTouches[0];
    const endX = changedTouch ? changedTouch.clientX : g.lastX;
    const dx = endX - g.startX;
    const elapsed = Math.max(1, Date.now() - g.startTime);
    const velocity = Math.abs(dx) / elapsed;

    if (mode === 'drawer') {
      setDrawerDragOffset(null);
      if (dx >= 84 || (dx >= 44 && velocity >= 0.32)) {
        setDrawerCloseDragOffset(0);
        setIsFileDrawerOpen(true);
      }
      return;
    }

    if (mode === 'tab') {
      setTabDragOffset(0);
      const direction = dx < 0 ? 'next' : 'prev';
      const targetTab = resolveSwipeTabTarget(activeTab, direction, settings.bottomNavBar);
      if (targetTab && (Math.abs(dx) >= 58 || (Math.abs(dx) >= 32 && velocity >= 0.35))) {
        onTabChange(targetTab);
      }
    }
  };

  const handleDrawerTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1 || !isFileDrawerOpen) return;
    if (hasHorizontalScrollableAncestor(e.target, e.currentTarget)) return;
    const touch = e.touches[0];
    drawerCloseGestureRef.current = {
      active: true,
      locked: false,
      startX: touch.clientX,
      startY: touch.clientY,
      startTime: Date.now(),
      lastDx: 0,
    };
  };

  const handleDrawerTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const dg = drawerCloseGestureRef.current;
    if (!dg.active || e.touches.length !== 1) return;
    const touch = e.touches[0];
    const dx = touch.clientX - dg.startX;
    const dy = touch.clientY - dg.startY;
    dg.lastDx = dx;

    if (!dg.locked) {
      if (Math.abs(dy) > 12 && Math.abs(dy) >= Math.abs(dx)) {
        dg.active = false;
        setDrawerCloseDragOffset(0);
        return;
      }
      if (dx < -10 && Math.abs(dx) > Math.abs(dy)) {
        dg.locked = true;
      } else {
        return;
      }
    }

    if (dg.locked) {
      setDrawerCloseDragOffset(Math.min(0, Math.max(-340, dx)));
    }
  };

  const handleDrawerTouchEnd = () => {
    const dg = drawerCloseGestureRef.current;
    if (!dg.active) return;
    const dx = dg.lastDx;
    const elapsed = Math.max(1, Date.now() - dg.startTime);
    const velocity = Math.abs(dx) / elapsed;
    const wasLocked = dg.locked;
    dg.active = false;
    dg.locked = false;
    setDrawerCloseDragOffset(0);
    if (wasLocked && (dx <= -64 || (dx <= -32 && velocity >= 0.32))) {
      setIsFileDrawerOpen(false);
    }
  };

  const handleQuickAddSubmit = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;

    if (activeTab === 'today') {
      if (todayQuickAddTarget === 'todo') {
        const todayIso = getLocalTodayString();
        const withDue = /(?:^|\s)due:\d{4}-\d{2}-\d{2}(?=\s|$)/i.test(trimmed)
          ? trimmed
          : `${trimmed} due:${todayIso}`;
        const updated = insertTodoTask(
          todoNote.content,
          withDue,
          settings.quickAddTodoPosition ?? 'top'
        );
        onContentChange(updated, todoNote.id);
        onNotify?.(`Added task due today to ${todoNote.name}`);
      } else {
        const formatted = /^([-*+]|\d+[.)]|#{1,6})\s|^@\d/.test(trimmed)
          ? trimmed
          : `- [ ] ${trimmed}`;
        const updated = insertDailyNoteEntry(
          dailyNote.content,
          formatted,
          settings,
          settings.quickAddDailyNotesPosition
        );
        onContentChange(updated, dailyNote.id);
        onNotify?.(`Added to Today in ${dailyNote.name}`);
      }
      if (settings.quickAddAutoClose ?? true) {
        setIsQuickAddOpen(false);
      }
      return;
    }

    if (isTodoOrDone) {
      const updated = insertTodoTask(
        todoNote.content,
        trimmed,
        settings.quickAddTodoPosition ?? 'top'
      );
      onContentChange(updated, todoNote.id);
    } else if (activeTab === 'daily-notes') {
      const updated = insertDailyNoteEntry(
        dailyNote.content,
        trimmed,
        settings,
        settings.quickAddDailyNotesPosition
      );
      onContentChange(updated, dailyNote.id);
    } else {
      const target = currentDocumentNote;
      const isDaily =
        target.name === settings.dailyNotesFileName ||
        target.name === 'Daily-Notes.md' ||
        target.isQuickNote;
      const isTodo = target.name === 'todo.txt' || target.isTodo;

      if (isTodo) {
        const updated = insertTodoTask(
          target.content,
          trimmed,
          settings.quickAddTodoPosition ?? 'top'
        );
        onContentChange(updated, target.id);
      } else if (isDaily) {
        const updated = insertDailyNoteEntry(
          target.content,
          trimmed,
          settings,
          settings.quickAddDailyNotesPosition
        );
        onContentChange(updated, target.id);
      } else {
        const updated = insertMarkdownLine(
          target.content,
          trimmed,
          settings.quickAddMarkdownPosition
        );
        onContentChange(updated, target.id);
      }
    }

    if (settings.quickAddAutoClose ?? true) {
      setIsQuickAddOpen(false);
    }
  };

  const quickAddTargetType: 'todo' | 'daily' | 'markdown' =
    activeTab === 'today'
      ? todayQuickAddTarget === 'todo'
        ? 'todo'
        : 'daily'
      : isTodoOrDone
        ? 'todo'
        : activeTab === 'daily-notes'
          ? 'daily'
          : currentDocumentNote.name === 'todo.txt' || currentDocumentNote.isTodo
            ? 'todo'
            : currentDocumentNote.name === settings.dailyNotesFileName ||
                currentDocumentNote.name === 'Daily-Notes.md' ||
                currentDocumentNote.isQuickNote
              ? 'daily'
              : 'markdown';

  const quickAddTargetFileName =
    quickAddTargetType === 'todo'
      ? todoNote.name
      : quickAddTargetType === 'daily'
        ? dailyNote.name
        : currentDocumentNote.name;

  const quickAddInsertionPositionText =
    quickAddTargetType === 'todo'
      ? (settings.quickAddTodoPosition ?? 'top') === 'top'
        ? 'insert at top'
        : 'add to bottom of active'
      : quickAddTargetType === 'daily'
        ? settings.quickAddDailyNotesPosition === 'bottom'
          ? "bottom of today's heading"
          : "top of today's heading"
        : settings.quickAddMarkdownPosition === 'top'
          ? 'insert at top'
          : 'append to bottom';

  const content = (
    <div
      ref={shellRootRef}
      data-yapto-shell="true"
      className="flex flex-col flex-1 min-h-0 h-full w-full overflow-hidden select-none relative"
      style={{ backgroundColor: theme.bgCanvas, color: theme.textPrimary }}
    >
      {/* Slim Hairline Top App Bar (44px h-11 + OS top/horizontal safe-area padding) */}
      <header
        className="border-b shrink-0 select-none pt-safe px-safe"
        style={{
          backgroundColor: theme.bgSurface,
          borderColor: theme.border,
        }}
      >
        <div className="h-11 px-2 flex items-center justify-between gap-1">
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            <button
              onClick={() => setIsFileDrawerOpen(true)}
              className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-[2px] hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
              title="Open Notebook File Drawer"
              aria-label="Open File Drawer"
            >
              <Folder size={18} style={{ color: theme.accent }} />
            </button>

            {activeTab !== 'files' && (
              <button
                onClick={() => onTabChange('files')}
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-[2px] hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
                title="Return to files"
                aria-label="Return to files"
              >
                <ChevronLeft size={18} />
              </button>
            )}

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 min-w-0">
                {isTodoOrDone ? (
                  <button
                    type="button"
                    onClick={() => {
                      setIsTocOpen(false);
                      setIsTodoFilterOpen((prev) => !prev);
                    }}
                    className="flex items-center gap-1 text-left min-w-0 rounded-[2px] hover:bg-black/5 dark:hover:bg-white/5 px-1.5 py-1 transition-colors group cursor-pointer"
                    title={`Filter ${activeTodoDocument.name} (Tap to filter tasks)`}
                    aria-label={`Filter ${activeTodoDocument.name}`}
                  >
                    <h1
                      className="text-sm font-bold truncate leading-none"
                      style={{ color: theme.textPrimary }}
                    >
                      {activeTodoDocument.name}
                    </h1>
                    {activeTodoFilterCount > 0 && (
                      <span
                        className="text-[11px] tabular-nums font-semibold flex items-center gap-0.5 shrink-0"
                        style={{ color: theme.accent }}
                      >
                        <SlidersHorizontal size={11} />
                        <span>{activeTodoFilterCount}</span>
                      </span>
                    )}
                    <ChevronDown
                      size={13}
                      className="opacity-50 group-hover:opacity-100 transition-opacity shrink-0"
                    />
                  </button>
                ) : isMarkdownOrDaily ? (
                  <button
                    type="button"
                    onClick={() => {
                      setIsTodoFilterOpen(false);
                      setIsTocOpen((prev) => !prev);
                    }}
                    className="flex items-center gap-1 text-left min-w-0 rounded-[2px] hover:bg-black/5 dark:hover:bg-white/5 px-1.5 py-1 transition-colors group cursor-pointer"
                    title="Table of Contents (Tap to outline document)"
                    aria-label="Table of Contents"
                  >
                    <h1
                      className="text-sm font-bold truncate leading-none"
                      style={{ color: theme.textPrimary }}
                    >
                      {activeTab === 'daily-notes' ? dailyNote.name : activeNote.name}
                    </h1>
                    <ChevronDown
                      size={13}
                      className="opacity-50 group-hover:opacity-100 transition-opacity shrink-0"
                    />
                  </button>
                ) : (
                  <div className="flex items-center gap-2 min-w-0 px-1">
                    <BrandMark size={16} accentColor={theme.accent} />
                    <h1
                      className="text-sm font-bold truncate leading-none whitespace-nowrap"
                      style={{ color: theme.textPrimary }}
                    >
                      YAPTO ·{' '}
                      {activeTab === 'today'
                        ? 'Today'
                        : activeTab === 'settings'
                          ? 'Settings'
                          : 'Notebook'}
                    </h1>
                  </div>
                )}

                {(isTodoOrDone || isMarkdownOrDaily) && (
                  <AutoSaveIndicator
                    status={autoSaveStatus}
                    lastSavedAt={lastSavedAt}
                    theme={theme}
                    compact
                  />
                )}
              </div>
            </div>
          </div>

          {/* Action icons: undo/redo, hidden/preview toggle, Quick Switcher, Find, ellipses */}
          <div className="flex items-center gap-0.5 shrink-0">
            {(isTodoOrDone || (isMarkdownOrDaily && !previewMode)) && (
              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={!editorHistory.canUndo}
                  className={`min-w-[34px] min-h-[34px] rounded-[2px] transition-colors flex items-center justify-center ${
                    editorHistory.canUndo
                      ? 'hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer opacity-100'
                      : 'opacity-30 cursor-not-allowed'
                  }`}
                  style={{ color: theme.textPrimary }}
                  title={editorHistory.canUndo ? 'Undo (Ctrl+Z)' : 'Undo (nothing to undo)'}
                  aria-label="Undo"
                >
                  <Undo2 size={16} />
                </button>

                <button
                  type="button"
                  onClick={handleRedo}
                  disabled={!editorHistory.canRedo}
                  className={`min-w-[34px] min-h-[34px] rounded-[2px] transition-colors flex items-center justify-center ${
                    editorHistory.canRedo
                      ? 'hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer opacity-100'
                      : 'opacity-30 cursor-not-allowed'
                  }`}
                  style={{ color: theme.textPrimary }}
                  title={
                    editorHistory.canRedo
                      ? 'Redo (Ctrl+Y / Ctrl+Shift+Z)'
                      : 'Redo (nothing to redo)'
                  }
                  aria-label="Redo"
                >
                  <Redo2 size={16} />
                </button>
              </div>
            )}

            {isTodoOrDone ? (
              <button
                type="button"
                onClick={handleToggleShowHidden}
                className="min-h-[34px] px-2 rounded-[2px] transition-colors cursor-pointer flex items-center gap-1 font-semibold whitespace-nowrap"
                style={{
                  backgroundColor: settings.showHiddenTasks ? theme.accentTonal : 'transparent',
                  color: settings.showHiddenTasks ? theme.accent : theme.textPrimary,
                }}
                title={
                  settings.showHiddenTasks
                    ? 'Hide tasks tagged h:1'
                    : `Show hidden tasks tagged h:1${hiddenTodoCount > 0 ? ` (${hiddenTodoCount})` : ''}`
                }
                aria-label="Toggle hidden tasks"
                aria-pressed={Boolean(settings.showHiddenTasks)}
              >
                {settings.showHiddenTasks ? <Eye size={16} /> : <EyeOff size={16} />}
                {hiddenTodoCount > 0 && (
                  <span className="tabular-nums text-[11px]">{hiddenTodoCount}</span>
                )}
              </button>
            ) : isMarkdownOrDaily ? (
              <button
                onClick={onTogglePreview}
                className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-[2px] transition-colors cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
                style={{
                  backgroundColor: previewMode ? theme.accentTonal : 'transparent',
                  color: previewMode ? theme.accent : theme.textPrimary,
                }}
                title={previewMode ? 'Switch to Edit mode' : 'Switch to Rendered Preview'}
                aria-label="Toggle preview"
              >
                {previewMode ? <Edit3 size={16} /> : <Eye size={16} />}
              </button>
            ) : null}

            {onOpenQuickSwitcher && (
              <button
                type="button"
                onClick={onOpenQuickSwitcher}
                className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-[2px] hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
                style={{ color: theme.textPrimary }}
                title="Fast Switcher (Ctrl+P)"
                aria-label="Fast Switcher"
              >
                <Layers size={16} />
              </button>
            )}

            {(isTodoOrDone || isMarkdownOrDaily || activeTab === 'files') && (
              <button
                type="button"
                onClick={handleTopBarFindClick}
                className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-[2px] hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
                style={{ color: theme.textPrimary }}
                title={
                  activeTab === 'files'
                    ? 'Search Notebook notes & content'
                    : `Find & Replace in ${currentDocumentNote.name}`
                }
                aria-label={
                  activeTab === 'files'
                    ? 'Search Notebook notes and content'
                    : `Find and replace in ${currentDocumentNote.name}`
                }
              >
                <Search size={16} />
              </button>
            )}

            <div className="relative" ref={overflowMenuRef}>
              <button
                onClick={() => setShowOverflowMenu(!showOverflowMenu)}
                className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-[2px] hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
                title="More options"
                aria-label="More options"
              >
                <MoreVertical size={16} />
              </button>

              {showOverflowMenu && (
                <div
                  className="absolute right-0 top-10 w-48 rounded-[2px] p-1 border z-50 text-xs font-medium space-y-0.5"
                  style={{
                    backgroundColor: theme.bgSurface,
                    borderColor: theme.border,
                    color: theme.textPrimary,
                  }}
                >
                  <button
                    onClick={() => {
                      setShowOverflowMenu(false);
                      setIsFileInfoOpen(true);
                    }}
                    className="w-full text-left px-2.5 py-2 rounded-[2px] hover:bg-black/5 dark:hover:bg-white/5 flex items-center gap-2 cursor-pointer"
                  >
                    <Info size={14} />
                    <span>File Info</span>
                  </button>

                  {onOpenVersionHistory && (
                    <button
                      onClick={() => {
                        setShowOverflowMenu(false);
                        onOpenVersionHistory(currentDocumentNote.id);
                      }}
                      className="w-full text-left px-2.5 py-2 rounded-[2px] hover:bg-black/5 dark:hover:bg-white/5 flex items-center gap-2 cursor-pointer"
                    >
                      <Clock size={14} />
                      <span>Version Snapshots</span>
                    </button>
                  )}

                  {onCaptureSnapshotNow && (
                    <button
                      onClick={() => {
                        setShowOverflowMenu(false);
                        onCaptureSnapshotNow(currentDocumentNote);
                      }}
                      className="w-full text-left px-2.5 py-2 rounded-[2px] hover:bg-black/5 dark:hover:bg-white/5 flex items-center gap-2 cursor-pointer"
                    >
                      <Camera size={14} />
                      <span>Save Snapshot Now</span>
                    </button>
                  )}

                  <button
                    onClick={() => {
                      setShowOverflowMenu(false);
                      setIsExportModalOpen(true);
                    }}
                    className="w-full text-left px-2.5 py-2 rounded-[2px] hover:bg-black/5 dark:hover:bg-white/5 flex items-center gap-2 cursor-pointer"
                  >
                    <FileDown size={14} />
                    <span>Export (HTML / PDF)</span>
                  </button>

                  <button
                    onClick={() => {
                      setShowOverflowMenu(false);
                      onOpenDiskFile();
                    }}
                    className="w-full text-left px-2.5 py-2 rounded-[2px] hover:bg-black/5 dark:hover:bg-white/5 flex items-center gap-2 cursor-pointer"
                  >
                    <HardDrive size={14} />
                    <span>Open from Disk</span>
                  </button>

                  <button
                    onClick={() => {
                      setShowOverflowMenu(false);
                      onTabChange('settings');
                    }}
                    className="w-full text-left px-2.5 py-2 rounded-[2px] hover:bg-black/5 dark:hover:bg-white/5 flex items-center gap-2 cursor-pointer"
                  >
                    <Settings size={14} />
                    <span>Settings</span>
                  </button>

                  {onTogglePhoneFrame && (
                    <button
                      onClick={() => {
                        setShowOverflowMenu(false);
                        onTogglePhoneFrame();
                      }}
                      className="w-full text-left px-2.5 py-2 rounded-[2px] hover:bg-black/5 dark:hover:bg-white/5 flex items-center gap-2 cursor-pointer"
                    >
                      {isPhoneFrame ? <Maximize2 size={14} /> : <Minimize2 size={14} />}
                      <span>{isPhoneFrame ? 'Expand Screen' : 'Phone Frame'}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Table of Contents Dropdown Sheet */}
      <TableOfContentsDropdown
        content={currentDocumentNote.content}
        theme={theme}
        isOpen={isTocOpen}
        onClose={() => setIsTocOpen(false)}
        onSelectHeading={handleSelectTocHeading}
        topClassName="top-[calc(2.75rem+var(--safe-area-top,0px))]"
        isDailyNotes={isDailyNotesView}
        settings={settings}
        pendingRolloverCount={pendingRolloverCount}
        onOpenRollover={() => {
          if (pendingRolloverCount > 0) {
            setIsRolloverModalOpen(true);
          }
        }}
        onOpenCalendarImport={() => handleOpenCalendarImport()}
        onPurgeEmptyDays={onPurgeEmptyDailyDays}
      />

      {/* Todo Filter Dropdown Sheet */}
      <TodoFilterDropdown
        content={activeTodoDocument.content}
        filter={todoFilter}
        settings={settings}
        theme={theme}
        isOpen={isTodoFilterOpen}
        onClose={() => setIsTodoFilterOpen(false)}
        onChangeFilter={setTodoFilter}
        onUpdateSettings={onUpdateSettings}
        topClassName="top-[calc(2.75rem+var(--safe-area-top,0px))]"
      />

      {/* Main View Area */}
      <main
        ref={mainContainerRef}
        onTouchStart={handleMainTouchStart}
        onTouchMove={handleMainTouchMove}
        onTouchEnd={handleMainTouchEnd}
        onTouchCancel={resetMainGestures}
        className="flex-1 min-h-0 overflow-hidden relative flex flex-col"
      >
        <div
          className="flex-1 min-h-0 flex flex-col relative motion-reduce:transition-none"
          style={
            tabDragOffset !== 0
              ? { transform: `translate3d(${tabDragOffset}px, 0, 0)` }
              : !reducedMotion
                ? { transition: 'transform 160ms cubic-bezier(0.2, 0.8, 0.2, 1)' }
                : undefined
          }
        >
          {activeTab === 'settings' ? (
            <ErrorBoundary
              theme={theme}
              compact
              resetKey={activeTab}
              title="Settings panel failed to load"
              description="Return to your notes or reload to recover."
            >
              <Suspense
                fallback={
                  <div
                    className="flex-1 flex items-center justify-center text-xs"
                    style={{ color: theme.textSecondary }}
                  >
                    Loading settings...
                  </div>
                }
              >
                <SettingsView
                  settings={settings}
                  theme={theme}
                  notes={notes}
                  onUpdateSettings={onUpdateSettings}
                  onOpenThemeModal={onOpenThemeModal}
                  onOpenCloudModal={onOpenCloudModal}
                  onOpenSetupGuide={onOpenSetupGuide}
                  onRestoreNotes={onRestoreNotes}
                  onOpenNotificationQuickAdd={onOpenNotificationQuickAdd}
                  onNotify={onNotify}
                  directoryState={directoryState}
                  directoryBusy={directoryBusy}
                  onPickDirectory={onPickDirectory}
                  onGrantDirectoryPermission={onGrantDirectoryPermission}
                  onReloadFromDirectory={onReloadFromDirectory}
                  onWriteAllToDirectory={onWriteAllToDirectory}
                  onUnlinkDirectory={onUnlinkDirectory}
                  focusCategory={pendingSettingsCategory}
                  onConsumeFocusCategory={consumePendingSettingsCategory}
                  onJumpToReminderLine={onJumpToReminderLine}
                  onRegisterBackHandler={registerChildBackHandler}
                  onOpenVersionHistory={
                    onOpenVersionHistory
                      ? () => onOpenVersionHistory(currentDocumentNote.id)
                      : undefined
                  }
                />
              </Suspense>
            </ErrorBoundary>
          ) : directoryPrompt ? (
            directoryPrompt
          ) : activeTab === 'today' ? (
            <ErrorBoundary
              theme={theme}
              compact
              resetKey={activeTab}
              title="Today agenda failed to load"
              description="Your plain-text files remain untouched."
            >
              <Suspense
                fallback={
                  <div className="flex-1 min-h-0" style={{ backgroundColor: theme.bgCanvas }} />
                }
              >
                <TodayView
                  notes={notes}
                  settings={settings}
                  theme={theme}
                  snoozeRevision={todaySnoozeRevision}
                  pendingRolloverCount={pendingRolloverCount}
                  onToggleTodoTask={(source, lineNum) => onTodayToggleTodo?.(source, lineNum)}
                  onDeferTodoTomorrow={onTodayDeferTodoTomorrow}
                  onCycleTodoPriority={onTodayCycleTodoPriority}
                  onToggleDailyChecklist={(lineIndex) => onTodayToggleDailyItem?.(lineIndex)}
                  onSendDailyChecklistToTodo={onTodaySendDailyChecklistToTodo}
                  onMarkReminderDone={(rem) => onTodayMarkReminderDone?.(rem)}
                  onSnoozeReminder={(rem) => onTodaySnoozeReminder?.(rem)}
                  onCreateTodaySection={() => onEnsureTodayDailySection?.()}
                  onOpenRolloverModal={() => {
                    if (pendingRolloverCount > 0) {
                      setIsRolloverModalOpen(true);
                    }
                  }}
                  onJumpToSource={(target, lineIndex) => {
                    if (onJumpToTabLine) {
                      onJumpToTabLine(target, lineIndex);
                    } else {
                      onTabChange(target);
                    }
                  }}
                  onQuickAddToday={(target) => {
                    setTodayQuickAddTarget(target);
                    setIsQuickAddOpen(true);
                    requestAnimationFrame(() => globalQuickAddRef.current?.focus());
                  }}
                  onSaveCalendarEventToDaily={onTodaySaveCalendarEventToDaily}
                  onCopyCalendarEventToTodo={onTodayCopyCalendarEventToTodo}
                  onOpenCalendarImport={(isoDate) => handleOpenCalendarImport(isoDate)}
                  onNotify={(msg) => onNotify?.(msg)}
                />
              </Suspense>
            </ErrorBoundary>
          ) : isTodoOrDone ? (
            <ErrorBoundary
              theme={theme}
              compact
              resetKey={`${activeTab}-${activeTodoDocument.id}`}
              title="Task view encountered an error"
              description="Your todo.txt file was not modified. Reload the view to continue."
            >
              <Suspense
                fallback={
                  <div className="flex-1 min-h-0" style={{ backgroundColor: theme.bgCanvas }} />
                }
              >
                <TodoView
                  ref={todoEditorRef}
                  quickAddRef={globalQuickAddRef}
                  isQuickAddOpen={isQuickAddOpen}
                  note={activeTodoDocument}
                  settings={settings}
                  theme={theme}
                  isDoneArchive={activeTab === 'done'}
                  onRestoreTaskToTodo={onRestoreDoneTask}
                  onRestoreTasksToTodo={onRestoreDoneTasksBatch}
                  onSendTasksToDailyNote={onSendTodoTasksToDailyNote}
                  onNotify={onNotify}
                  todoFilter={todoFilter}
                  onChangeTodoFilter={setTodoFilter}
                  onResetTodoFilter={resetTodoFilter}
                  onOpenFilterMenu={() => setIsTodoFilterOpen(true)}
                  onChange={(newContent) => onContentChange(newContent, activeTodoDocument.id)}
                  onUpdateSettings={onUpdateSettings}
                  onArchiveDoneTasks={onArchiveDoneTasks}
                  onAutoArchiveTask={activeTab === 'todo' ? onAutoArchiveTodoTask : undefined}
                  onHistoryChange={setEditorHistory}
                  onRegisterBackHandler={registerChildBackHandler}
                />
              </Suspense>
            </ErrorBoundary>
          ) : activeTab === 'daily-notes' ? (
            previewMode ? (
              <ErrorBoundary
                theme={theme}
                compact
                resetKey={`daily-preview-${dailyNote.id}`}
                title="Preview failed to render"
                actionLabel="Switch to Edit Mode"
                onAction={onTogglePreview}
              >
                <Suspense
                  fallback={
                    <div className="flex-1 min-h-0" style={{ backgroundColor: theme.bgCanvas }} />
                  }
                >
                  <MarkdownPreview
                    note={dailyNote}
                    theme={theme}
                    settings={settings}
                    fontSize={settings.fontSize}
                    fontFamily={settings.fontFamily}
                    onContentChange={(newContent) => onContentChange(newContent, dailyNote.id)}
                    allNotes={notes}
                    onNavigateNote={onSelectNote}
                    onWikiLinkClick={onWikiLinkClick}
                    onViewTagInFiles={onViewTagInFiles}
                    openDailyAtToday={true}
                  />
                </Suspense>
              </ErrorBoundary>
            ) : (
              <ErrorBoundary
                theme={theme}
                compact
                resetKey={`daily-editor-${dailyNote.id}`}
                title="Editor encountered an error"
              >
                <Suspense
                  fallback={
                    <div className="flex-1 min-h-0" style={{ backgroundColor: theme.bgCanvas }} />
                  }
                >
                  <MarkdownEditor
                    ref={markdownEditorRef}
                    quickAddRef={globalQuickAddRef}
                    isQuickAddOpen={isQuickAddOpen}
                    note={dailyNote}
                    settings={settings}
                    theme={theme}
                    onChange={(newContent, explicitId) =>
                      onContentChange(newContent, explicitId || dailyNote.id)
                    }
                    onHistoryChange={setEditorHistory}
                    allNotes={notes}
                    onNavigateNote={onSelectNote}
                    onWikiLinkClick={onWikiLinkClick}
                    onViewTagInFiles={onViewTagInFiles}
                    onRenameTag={onRenameTag}
                    onRemoveTag={onRemoveTag}
                    onNotify={onNotify}
                    openDailyAtToday={true}
                    onRegisterBackHandler={registerChildBackHandler}
                    onOpenCalendarImport={handleOpenCalendarImport}
                    onCommitSelectionToTodo={onCommitSelectionToTodo}
                  />
                </Suspense>
              </ErrorBoundary>
            )
          ) : activeTab === 'files' ? (
            <ErrorBoundary
              theme={theme}
              compact
              resetKey={activeTab}
              title="Notebook browser encountered an error"
            >
              <Suspense
                fallback={
                  <div className="flex-1 min-h-0" style={{ backgroundColor: theme.bgCanvas }} />
                }
              >
                <FileBrowser
                  notes={notes}
                  activeNoteId={activeNote.id}
                  theme={theme}
                  settings={settings}
                  isNewModalOpen={isNewModalOpen}
                  onOpenNewModal={() => setIsNewModalOpen(true)}
                  onCloseNewModal={() => setIsNewModalOpen(false)}
                  searchFocusTrigger={fileSearchTrigger}
                  selectedTagFilter={selectedTagFilter}
                  onSelectTagFilter={onSelectTagFilter}
                  onRenameTag={onRenameTag}
                  onRemoveTag={onRemoveTag}
                  onSelectNote={onSelectNote}
                  onCreateNote={onCreateNote}
                  onCreateNotesBatch={onCreateNotesBatch}
                  onRenameNote={onRenameNote}
                  onMoveNote={onMoveNote}
                  onDeleteNote={onDeleteNote}
                  onToggleBookmark={onToggleBookmark}
                  onOpenDiskFile={onOpenDiskFile}
                  onOpenCloudModal={onOpenCloudModal}
                  onRegisterBackHandler={registerChildBackHandler}
                />
              </Suspense>
            </ErrorBoundary>
          ) : notes.length === 0 ? (
            <EmptyEditorState
              theme={theme}
              onCreateNewNote={() => {
                const filename = generateFormattedFilename(
                  settings.newNoteFilenameFormat || 'YYYY-MM-DD_HH-mm',
                  settings.newNoteFileExtension || '.md'
                );
                const title = filename.replace(/\.[^/.]+$/, '');
                onCreateNote(filename, `# ${title}\n`);
              }}
              onOpenDailyNotes={() => onTabChange('daily-notes')}
              onOpenDiskFile={onOpenDiskFile}
              onOpenCloudModal={onOpenCloudModal}
            />
          ) : previewMode ? (
            <ErrorBoundary
              theme={theme}
              compact
              resetKey={`preview-${activeNote.id}`}
              title="Preview failed to render"
              actionLabel="Switch to Edit Mode"
              onAction={onTogglePreview}
            >
              <Suspense
                fallback={
                  <div className="flex-1 min-h-0" style={{ backgroundColor: theme.bgCanvas }} />
                }
              >
                <MarkdownPreview
                  note={activeNote}
                  theme={theme}
                  settings={settings}
                  fontSize={settings.fontSize}
                  fontFamily={settings.fontFamily}
                  onContentChange={(newContent) => onContentChange(newContent, activeNote.id)}
                  allNotes={notes}
                  onNavigateNote={onSelectNote}
                  onWikiLinkClick={onWikiLinkClick}
                  onViewTagInFiles={onViewTagInFiles}
                />
              </Suspense>
            </ErrorBoundary>
          ) : (
            <ErrorBoundary
              theme={theme}
              compact
              resetKey={`editor-${activeNote.id}`}
              title="Editor encountered an error"
            >
              <Suspense
                fallback={
                  <div className="flex-1 min-h-0" style={{ backgroundColor: theme.bgCanvas }} />
                }
              >
                <MarkdownEditor
                  ref={markdownEditorRef}
                  quickAddRef={globalQuickAddRef}
                  isQuickAddOpen={isQuickAddOpen}
                  note={activeNote}
                  settings={settings}
                  theme={theme}
                  onChange={(newContent, explicitId) =>
                    onContentChange(newContent, explicitId || activeNote.id)
                  }
                  onHistoryChange={setEditorHistory}
                  allNotes={notes}
                  onNavigateNote={onSelectNote}
                  onWikiLinkClick={onWikiLinkClick}
                  onViewTagInFiles={onViewTagInFiles}
                  onRenameTag={onRenameTag}
                  onRemoveTag={onRemoveTag}
                  onNotify={onNotify}
                  onRegisterBackHandler={registerChildBackHandler}
                  onCommitSelectionToTodo={onCommitSelectionToTodo}
                  onCreateTemplateFile={onCreateTemplateFile}
                  onDeleteTemplateFile={onDeleteNote}
                />
              </Suspense>
            </ErrorBoundary>
          )}
        </div>
      </main>

      {/* Global Quick Add Bar (contextual for current document) */}
      <GlobalQuickAddBar
        ref={globalQuickAddRef}
        isOpen={isQuickAddOpen}
        onClose={() => setIsQuickAddOpen(false)}
        onSubmit={handleQuickAddSubmit}
        theme={theme}
        targetFileName={quickAddTargetFileName}
        targetType={quickAddTargetType}
        insertionPositionText={quickAddInsertionPositionText}
      />

      {/* Slim Flat Bottom Navigation Bar (44px h-11 + OS bottom/horizontal safe-area padding) */}
      <nav
        className="border-t shrink-0 select-none z-30 pb-safe px-safe"
        style={{
          backgroundColor: theme.bgSurface,
          borderColor: theme.border,
        }}
      >
        <div className="h-11 flex items-stretch justify-around">
          {(() => {
            const configured = settings.bottomNavBar || DEFAULT_BOTTOM_NAV_BAR;
            const visibleItems = configured.filter((item) => item.visible);
            const itemsToRender = visibleItems.length > 0 ? visibleItems : DEFAULT_BOTTOM_NAV_BAR;

            return itemsToRender.map((item) => {
              switch (item.id as BottomNavActionId) {
                case 'today': {
                  const isActive = activeTab === 'today';
                  return (
                    <button
                      key="today"
                      onClick={() => onTabChange('today')}
                      className="flex items-center justify-center flex-1 min-w-[44px] min-h-[44px] h-full transition-colors cursor-pointer hover:bg-black/10 dark:hover:bg-white/10"
                      style={{
                        backgroundColor: isActive ? theme.accentTonal : 'transparent',
                        color: isActive ? theme.accent : theme.textSecondary,
                      }}
                      title="Today Agenda"
                      aria-label="Today"
                    >
                      <Sun size={18} />
                    </button>
                  );
                }

                case 'todo': {
                  const isActive = activeTab === 'todo';
                  return (
                    <button
                      key="todo"
                      onClick={() => onTabChange('todo')}
                      className="flex items-center justify-center flex-1 min-w-[44px] min-h-[44px] h-full transition-colors cursor-pointer hover:bg-black/10 dark:hover:bg-white/10"
                      style={{
                        backgroundColor: isActive ? theme.accentTonal : 'transparent',
                        color: isActive ? theme.accent : theme.textSecondary,
                      }}
                      title={`ToDo (${todoNote.name})`}
                      aria-label="ToDo"
                    >
                      <CheckSquare size={18} />
                    </button>
                  );
                }

                case 'done': {
                  const isActive = activeTab === 'done';
                  return (
                    <button
                      key="done"
                      onClick={() => (onOpenDoneFile ? onOpenDoneFile() : onTabChange('done'))}
                      className="flex items-center justify-center flex-1 min-w-[44px] min-h-[44px] h-full transition-colors cursor-pointer hover:bg-black/10 dark:hover:bg-white/10"
                      style={{
                        backgroundColor: isActive ? theme.accentTonal : 'transparent',
                        color: isActive ? theme.accent : theme.textSecondary,
                      }}
                      title={`Done (${doneNote.name})`}
                      aria-label="Done"
                    >
                      <History size={18} />
                    </button>
                  );
                }

                case 'daily-notes': {
                  const isActive = activeTab === 'daily-notes';
                  return (
                    <button
                      key="daily-notes"
                      onClick={() => onTabChange('daily-notes')}
                      className="flex items-center justify-center flex-1 min-w-[44px] min-h-[44px] h-full transition-colors cursor-pointer hover:bg-black/10 dark:hover:bg-white/10"
                      style={{
                        backgroundColor: isActive ? theme.accentTonal : 'transparent',
                        color: isActive ? theme.accent : theme.textSecondary,
                      }}
                      title="Daily Notes"
                      aria-label="Daily Notes"
                    >
                      <Calendar size={18} />
                    </button>
                  );
                }

                case 'files': {
                  const isActive = activeTab === 'files' || activeTab === 'editor';
                  return (
                    <button
                      key="files"
                      onClick={() => onTabChange('files')}
                      className="flex items-center justify-center flex-1 min-w-[44px] min-h-[44px] h-full transition-colors cursor-pointer hover:bg-black/10 dark:hover:bg-white/10"
                      style={{
                        backgroundColor: isActive ? theme.accentTonal : 'transparent',
                        color: isActive ? theme.accent : theme.textSecondary,
                      }}
                      title="Notebook / Files"
                      aria-label="Notebook"
                    >
                      <Folder size={18} />
                    </button>
                  );
                }

                case 'quickAdd':
                  return (
                    <button
                      key="quickAdd"
                      onClick={() => {
                        if (activeTab === 'files' || activeTab === 'settings') {
                          onTabChange('editor');
                        }
                        setIsQuickAddOpen((prev) => !prev);
                      }}
                      className="flex items-center justify-center flex-1 min-w-[44px] min-h-[44px] h-full transition-colors cursor-pointer hover:brightness-110"
                      style={{
                        backgroundColor: isQuickAddOpen ? theme.accent : theme.accentTonal,
                        color: isQuickAddOpen ? theme.accentForeground : theme.accent,
                      }}
                      title={
                        isQuickAddOpen ? 'Close Quick Add' : 'Quick Add (+) to active document'
                      }
                      aria-label="Quick Add"
                    >
                      <Plus
                        size={20}
                        className={`transition-transform duration-150 ${
                          isQuickAddOpen ? 'rotate-45' : ''
                        }`}
                      />
                    </button>
                  );

                default:
                  return null;
              }
            });
          })()}
        </div>
      </nav>

      {/* File Info Modal */}
      {isFileInfoOpen && (
        <Suspense fallback={null}>
          <FileInfoModal
            isOpen={isFileInfoOpen}
            onClose={() => setIsFileInfoOpen(false)}
            note={currentDocumentNote}
            settings={settings}
            theme={theme}
          />
        </Suspense>
      )}

      {/* Standalone HTML & Print/PDF Export Modal */}
      {isExportModalOpen && (
        <Suspense fallback={null}>
          <ExportModal
            isOpen={isExportModalOpen}
            onClose={() => setIsExportModalOpen(false)}
            note={currentDocumentNote}
            theme={theme}
            allNotes={notes}
            settings={settings}
          />
        </Suspense>
      )}

      {/* Daily Notes Task Rollover & Ignore Modal */}
      {isRolloverModalOpen && (
        <Suspense fallback={null}>
          <DailyRolloverModal
            isOpen={isRolloverModalOpen}
            onClose={() => setIsRolloverModalOpen(false)}
            content={dailyNote.content}
            todoFileName={rolloverTodoFileName}
            settings={settings}
            theme={theme}
            onChangeContent={(nextContent) => onContentChange(nextContent, dailyNote.id)}
            onMoveToTodo={onMoveDailyTasksToTodo}
            onUpdateSettings={onUpdateSettings}
            onScrollToToday={(updatedContent) => {
              const todayHeading = extractDailyDateHeadings(updatedContent, settings).find(
                (h) => h.isToday
              );
              if (todayHeading) {
                requestAnimationFrame(() => {
                  markdownEditorRef.current?.scrollToLine(todayHeading.lineIndex);
                });
              }
            }}
            onJumpToLine={(lineIndex) => jumpToDailyLine(lineIndex, true)}
            onOpenRolloverSettings={() => {
              setPendingSettingsCategory('dailyNotes');
              onTabChange('settings');
            }}
          />
        </Suspense>
      )}

      {/* Daily Calendar Events Import Modal */}
      {isCalendarImportModalOpen && (
        <Suspense fallback={null}>
          <DailyCalendarImportModal
            isOpen={isCalendarImportModalOpen}
            onClose={() => setIsCalendarImportModalOpen(false)}
            content={dailyNote.content}
            initialIsoDate={calendarImportInitialDate}
            settings={settings}
            theme={theme}
            onChangeContent={(nextContent) => onContentChange(nextContent, dailyNote.id)}
            onUpdateSettings={onUpdateSettings}
            onJumpToLine={(lineIndex) => jumpToDailyLine(lineIndex)}
            onOpenCalendarSettings={() => {
              setPendingSettingsCategory('dailyCalendar');
              onTabChange('settings');
            }}
          />
        </Suspense>
      )}

      {/* Safe-Zone Edge-Swipe Slide-Over File Drawer */}
      {(isFileDrawerOpen || drawerDragOffset !== null) && (
        <div
          className="absolute inset-0 z-50 flex"
          role="dialog"
          aria-modal="true"
          aria-label="Notebook file drawer"
        >
          <div
            onClick={() => {
              setDrawerDragOffset(null);
              setIsFileDrawerOpen(false);
            }}
            className="absolute inset-0 bg-black/45 motion-reduce:transition-none"
            style={{
              opacity: isFileDrawerOpen
                ? Math.max(0.15, 1 + drawerCloseDragOffset / 340)
                : Math.min(1, (drawerDragOffset ?? 0) / 260),
              transition:
                drawerDragOffset === null && drawerCloseDragOffset === 0 && !reducedMotion
                  ? 'opacity 180ms ease-out'
                  : undefined,
            }}
          />
          <div
            onTouchStart={handleDrawerTouchStart}
            onTouchMove={handleDrawerTouchMove}
            onTouchEnd={handleDrawerTouchEnd}
            onTouchCancel={() => {
              drawerCloseGestureRef.current.active = false;
              setDrawerCloseDragOffset(0);
            }}
            className="relative z-10 w-[min(86vw,340px)] h-full flex flex-col border-r shadow-2xl pt-safe pb-safe motion-reduce:transition-none"
            style={{
              backgroundColor: theme.bgSurface,
              borderColor: theme.border,
              color: theme.textPrimary,
              transform: isFileDrawerOpen
                ? `translate3d(${drawerCloseDragOffset}px, 0, 0)`
                : `translate3d(${Math.min(0, -340 + (drawerDragOffset ?? 0))}px, 0, 0)`,
              transition:
                drawerDragOffset === null && drawerCloseDragOffset === 0 && !reducedMotion
                  ? 'transform 180ms cubic-bezier(0.2, 0.8, 0.2, 1)'
                  : undefined,
            }}
          >
            <div
              className="h-11 px-3 border-b flex items-center justify-between shrink-0"
              style={{ borderColor: theme.border }}
            >
              <div className="flex items-center gap-2 min-w-0">
                <Folder size={16} style={{ color: theme.accent }} />
                <span className="text-sm font-bold truncate">Notebook</span>
              </div>
              <button
                type="button"
                onClick={() => setIsFileDrawerOpen(false)}
                className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-[2px] hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
                style={{ color: theme.textSecondary }}
                aria-label="Close file drawer"
                title="Close file drawer"
              >
                <X size={18} />
              </button>
            </div>
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
              <Suspense
                fallback={
                  <div className="flex-1 min-h-0" style={{ backgroundColor: theme.bgCanvas }} />
                }
              >
                <FileBrowser
                  notes={notes}
                  activeNoteId={activeNote.id}
                  theme={theme}
                  settings={settings}
                  isNewModalOpen={isDrawerNewModalOpen}
                  onOpenNewModal={() => setIsDrawerNewModalOpen(true)}
                  onCloseNewModal={() => setIsDrawerNewModalOpen(false)}
                  selectedTagFilter={selectedTagFilter}
                  onSelectTagFilter={onSelectTagFilter}
                  onRenameTag={onRenameTag}
                  onRemoveTag={onRemoveTag}
                  onSelectNote={(noteId) => {
                    setIsFileDrawerOpen(false);
                    setDrawerDragOffset(null);
                    onSelectNote(noteId);
                  }}
                  onCreateNote={onCreateNote}
                  onCreateNotesBatch={onCreateNotesBatch}
                  onRenameNote={onRenameNote}
                  onMoveNote={onMoveNote}
                  onDeleteNote={onDeleteNote}
                  onToggleBookmark={onToggleBookmark}
                  onOpenDiskFile={() => {
                    setIsFileDrawerOpen(false);
                    onOpenDiskFile();
                  }}
                  onOpenCloudModal={() => {
                    setIsFileDrawerOpen(false);
                    onOpenCloudModal();
                  }}
                />
              </Suspense>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  // If Phone frame mode is enabled, center in realistic mobile bezel
  if (isPhoneFrame && onTogglePhoneFrame) {
    return (
      <div className="flex-1 flex items-center justify-center p-2 sm:p-6 bg-neutral-950/80 overflow-auto">
        <div className="w-full max-w-[420px] h-[92vh] max-h-[860px] rounded-[44px] shadow-2xl px-2.5 pb-2.5 pt-2 bg-neutral-800 border-4 border-neutral-700/80 flex flex-col relative ring-1 ring-white/10">
          {/* Speaker grill and camera hole placed cleanly inside the bezel */}
          <div className="w-16 h-3.5 mx-auto mb-2 rounded-full bg-neutral-900 flex items-center justify-center shrink-0">
            <div className="w-2.5 h-2.5 rounded-full bg-neutral-950 border border-neutral-800" />
          </div>

          <div
            className="flex-1 rounded-[34px] overflow-hidden flex flex-col relative"
            style={
              {
                '--safe-area-top': '0px',
                '--safe-area-right': '0px',
                '--safe-area-bottom': '0px',
                '--safe-area-left': '0px',
              } as React.CSSProperties
            }
          >
            {content}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col h-full w-full overflow-hidden">{content}</div>
  );
};
