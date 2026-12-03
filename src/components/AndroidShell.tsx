import React, { Suspense, lazy, useState, useMemo, useRef, useEffect, useCallback } from 'react';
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
  Link2,
  LayoutTemplate,
  Paperclip,
  Camera,
} from 'lucide-react';
import {
  NoteFile,
  AppSettings,
  ThemeDefinition,
  AppTab,
  AutoSaveStatus,
  TodoFilterState,
  BottomNavActionId,
} from '../types';
import { DEFAULT_BOTTOM_NAV_BAR, StorageService } from '../services/storageService';
import { generateFormattedFilename } from '../utils/filenameFormatter';
import { countActiveTodoFilters, createDefaultTodoFilter } from '../utils/todoFilter';
import {
  findTodoNote,
  findDoneNote,
  findDailyNotesNote,
  getDoneFilePath,
  getTodoFilePath,
} from '../utils/filePaths';
import { countHiddenTodoLines } from '../utils/todoHidden';
import { extractDailyDateHeadings, extractRolloverCandidates } from '../utils/dailyNotes';
import { TodoView, TodoViewHandle } from './TodoView';
import { MarkdownEditor, MarkdownEditorHandle } from './MarkdownEditor';
import { MarkdownPreview } from './MarkdownPreview';
import { FileBrowser } from './FileBrowser';
import { AutoSaveIndicator } from './AutoSaveIndicator';
import { ErrorBoundary } from './ErrorBoundary';
import { TableOfContentsDropdown, TocHeadingItem } from './TableOfContentsDropdown';
import { TodoFilterDropdown } from './TodoFilterDropdown';
import { GlobalQuickAddBar, GlobalQuickAddBarHandle } from './GlobalQuickAddBar';
import { insertTodoTask, insertDailyNoteEntry, insertMarkdownLine } from '../utils/quickAddService';
import { BrandMark } from './BrandMark';
import { EmptyEditorState } from './EmptyEditorState';
import { WorkspaceDirectoryState } from '../services/directoryStorageService';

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
  onTogglePhoneFrame: () => void;
  onArchiveDoneTasks?: () => void;
  onOpenDoneFile?: () => void;
  onRestoreDoneTask?: (lineIndex: number, rawLine: string) => void;
  onMoveDailyTasksToTodo?: (selectedLineIndices: number[]) => void;
  onPurgeEmptyDailyDays?: () => void;
  autoSaveStatus?: AutoSaveStatus;
  lastSavedAt?: number;
  onWikiLinkClick?: (target: string, sourceNote?: NoteFile) => void;
  selectedTagFilter?: string | null;
  onSelectTagFilter?: (tag: string | null) => void;
  onViewTagInFiles?: (tag: string) => void;
  onRenameTag?: (oldTag: string, newTag: string) => void;
  onRemoveTag?: (targetTag: string) => void;
  onNotify?: (msg: string) => void;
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
  onOpenVersionHistory?: (noteId?: string) => void;
  onCaptureSnapshotNow?: (note: NoteFile) => void;
  onOpenLinkHealth?: () => void;
  brokenLinkCount?: number;
  onAssetsUpdated?: () => void;
  pendingTemplateTrigger?: number;
  onConsumeTemplateTrigger?: () => void;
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
  onOpenDoneFile,
  onRestoreDoneTask,
  onMoveDailyTasksToTodo,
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
  onOpenVersionHistory,
  onCaptureSnapshotNow,
  onOpenLinkHealth,
  brokenLinkCount = 0,
  onAssetsUpdated,
  pendingTemplateTrigger,
  onConsumeTemplateTrigger,
}) => {
  const [showOverflowMenu, setShowOverflowMenu] = useState(false);
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);
  const [isTocOpen, setIsTocOpen] = useState(false);
  const [isTodoFilterOpen, setIsTodoFilterOpen] = useState(false);
  const [todoFilter, setTodoFilter] = useState<TodoFilterState>(() =>
    StorageService.getTodoFilter(Boolean(settings.showHiddenTasks))
  );
  const [isFileInfoOpen, setIsFileInfoOpen] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [isRolloverModalOpen, setIsRolloverModalOpen] = useState(false);
  const [isCalendarImportModalOpen, setIsCalendarImportModalOpen] = useState(false);
  const [calendarImportInitialDate, setCalendarImportInitialDate] = useState<string | undefined>(
    undefined
  );
  const [pendingSettingsCategory, setPendingSettingsCategory] = useState<string | null>(null);
  const consumePendingSettingsCategory = useCallback(() => setPendingSettingsCategory(null), []);
  const [fileSearchTrigger, setFileSearchTrigger] = useState(0);
  const [isQuickAddOpen, setIsQuickAddOpen] = useState(false);

  const handleOpenCalendarImport = useCallback((initialIso?: string) => {
    setCalendarImportInitialDate(initialIso);
    setIsCalendarImportModalOpen(true);
  }, []);

  const activeTodoFilterCount = useMemo(
    () => countActiveTodoFilters(todoFilter, Boolean(settings.showHiddenTasks)),
    [todoFilter, settings.showHiddenTasks]
  );
  const globalQuickAddRef = useRef<GlobalQuickAddBarHandle>(null);

  // Top bar editor history state for undo/redo
  const [editorHistory, setEditorHistory] = useState<{ canUndo: boolean; canRedo: boolean }>({
    canUndo: false,
    canRedo: false,
  });
  const todoEditorRef = useRef<TodoViewHandle>(null);
  const markdownEditorRef = useRef<MarkdownEditorHandle>(null);
  const overflowMenuRef = useRef<HTMLDivElement>(null);
  const pendingDeferredJumpRef = useRef<{ noteId: string; lineIndex: number } | null>(null);
  const childBackHandlerRef = useRef<(() => boolean) | null>(null);
  const [hasChildBackLayer, setHasChildBackLayer] = useState(false);

  const registerChildBackHandler = useCallback((handler: (() => boolean) | null) => {
    childBackHandlerRef.current = handler;
    setHasChildBackLayer(Boolean(handler));
  }, []);

  // Reset undo/redo state whenever switching files or tabs
  useEffect(() => {
    setEditorHistory({ canUndo: false, canRedo: false });
  }, [activeTab, activeNote.id]);

  // Complete a deferred line jump once Editor mounts after switching out of Preview mode
  useEffect(() => {
    if (previewMode || (activeTab !== 'daily-notes' && activeTab !== 'editor')) return;
    const target = pendingDeferredJumpRef.current;
    if (!target) return;
    const targetDocId =
      activeTab === 'daily-notes'
        ? (findDailyNotesNote(notes, settings) || activeNote).id
        : activeNote.id;
    if (target.noteId !== targetDocId) return;
    pendingDeferredJumpRef.current = null;
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        markdownEditorRef.current?.scrollToLine(target.lineIndex, { focus: true });
      });
    });
    return () => {
      cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
    };
  }, [previewMode, activeTab, activeNote, notes, settings]);

  // Open Insert Template modal when requested from Command Palette
  useEffect(() => {
    if (!pendingTemplateTrigger) return;
    if (previewMode || (activeTab !== 'daily-notes' && activeTab !== 'editor')) return;
    const raf = requestAnimationFrame(() => {
      markdownEditorRef.current?.openInsertTemplate();
      onConsumeTemplateTrigger?.();
    });
    return () => cancelAnimationFrame(raf);
  }, [pendingTemplateTrigger, previewMode, activeTab, onConsumeTemplateTrigger]);

  // Handle deep-link line jump from Quick Switcher, Daily Reminder tap, or Settings reminder list
  useEffect(() => {
    if (!pendingNoteLineJump) return;
    const { noteId, lineIndex } = pendingNoteLineJump;

    if (activeTab === 'todo' || activeTab === 'done') {
      const targetTodoId =
        activeTab === 'done'
          ? (findDoneNote(notes, settings)?.id ?? 'done-placeholder')
          : (findTodoNote(notes, settings) || activeNote).id;
      if (targetTodoId !== noteId) return;
      let raf2 = 0;
      const raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => {
          todoEditorRef.current?.scrollToLine(lineIndex, { focus: true });
          onConsumeNoteLineJump?.();
        });
      });
      return () => {
        cancelAnimationFrame(raf1);
        if (raf2) cancelAnimationFrame(raf2);
      };
    }

    if (activeTab !== 'daily-notes' && activeTab !== 'editor') return;
    const targetDocId =
      activeTab === 'daily-notes'
        ? (findDailyNotesNote(notes, settings) || activeNote).id
        : activeNote.id;
    if (targetDocId !== noteId) return;

    if (!previewMode) {
      let raf2 = 0;
      const raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => {
          markdownEditorRef.current?.scrollToLine(lineIndex, { focus: true });
          onConsumeNoteLineJump?.();
        });
      });
      return () => {
        cancelAnimationFrame(raf1);
        if (raf2) cancelAnimationFrame(raf2);
      };
    } else {
      pendingDeferredJumpRef.current = { noteId, lineIndex };
      onConsumeNoteLineJump?.();
      onTogglePreview();
    }
  }, [
    pendingNoteLineJump,
    activeTab,
    notes,
    settings,
    activeNote,
    previewMode,
    onConsumeNoteLineJump,
    onTogglePreview,
  ]);

  useEffect(() => {
    setIsTocOpen(false);
    setIsTodoFilterOpen(false);
    setShowOverflowMenu(false);
    if (activeTab !== 'files') {
      setFileSearchTrigger(0);
    }
  }, [activeTab]);

  useEffect(() => {
    if (!showOverflowMenu) return;
    const handleMouseDown = (e: MouseEvent) => {
      if (overflowMenuRef.current && !overflowMenuRef.current.contains(e.target as Node)) {
        setShowOverflowMenu(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowOverflowMenu(false);
      }
    };
    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showOverflowMenu]);

  useEffect(() => {
    if (!onRegisterBackHandler) return;
    const handler = () => {
      if (isNewModalOpen) {
        setIsNewModalOpen(false);
        return true;
      }
      if (isRolloverModalOpen) {
        setIsRolloverModalOpen(false);
        return true;
      }
      if (isCalendarImportModalOpen) {
        setIsCalendarImportModalOpen(false);
        return true;
      }
      if (isExportModalOpen) {
        setIsExportModalOpen(false);
        return true;
      }
      if (isFileInfoOpen) {
        setIsFileInfoOpen(false);
        return true;
      }
      if (isQuickAddOpen) {
        setIsQuickAddOpen(false);
        return true;
      }
      if (showOverflowMenu) {
        setShowOverflowMenu(false);
        return true;
      }
      if (isTocOpen) {
        setIsTocOpen(false);
        return true;
      }
      if (isTodoFilterOpen) {
        setIsTodoFilterOpen(false);
        return true;
      }
      if (childBackHandlerRef.current?.()) {
        return true;
      }
      return false;
    };
    const hasOpenLayer =
      isNewModalOpen ||
      isRolloverModalOpen ||
      isCalendarImportModalOpen ||
      isExportModalOpen ||
      isFileInfoOpen ||
      isQuickAddOpen ||
      showOverflowMenu ||
      isTocOpen ||
      isTodoFilterOpen ||
      hasChildBackLayer;
    onRegisterBackHandler(hasOpenLayer ? handler : null);
    return () => onRegisterBackHandler(null);
  }, [
    onRegisterBackHandler,
    isNewModalOpen,
    isRolloverModalOpen,
    isCalendarImportModalOpen,
    isExportModalOpen,
    isFileInfoOpen,
    isQuickAddOpen,
    showOverflowMenu,
    isTocOpen,
    isTodoFilterOpen,
    hasChildBackLayer,
  ]);

  useEffect(() => {
    setTodoFilter((prev) => {
      if (prev.hiddenFilter === 'only') return prev;
      const expected = settings.showHiddenTasks ? 'include' : 'exclude';
      return prev.hiddenFilter === expected ? prev : { ...prev, hiddenFilter: expected };
    });
  }, [settings.showHiddenTasks]);

  useEffect(() => {
    StorageService.saveTodoFilter(todoFilter);
  }, [todoFilter]);

  const isTodoOrDone = activeTab === 'todo' || activeTab === 'done';
  const isMarkdownOrDaily = activeTab === 'daily-notes' || activeTab === 'editor';

  const handleUndo = () => {
    if (isTodoOrDone) {
      todoEditorRef.current?.undo();
    } else {
      markdownEditorRef.current?.undo();
    }
  };

  const handleRedo = () => {
    if (isTodoOrDone) {
      todoEditorRef.current?.redo();
    } else {
      markdownEditorRef.current?.redo();
    }
  };

  const handleToggleShowHidden = () => {
    const nextShowHidden = !settings.showHiddenTasks;
    onUpdateSettings({
      ...settings,
      showHiddenTasks: nextShowHidden,
    });
    setTodoFilter((prev) => ({
      ...prev,
      hiddenFilter: nextShowHidden ? 'include' : 'exclude',
    }));
  };

  const handleTopBarFindClick = () => {
    if (isTodoOrDone) {
      todoEditorRef.current?.toggleFind(false);
    } else if (isMarkdownOrDaily) {
      if (previewMode) {
        onTogglePreview();
        requestAnimationFrame(() => {
          setTimeout(() => markdownEditorRef.current?.openFind(false), 40);
        });
      } else {
        markdownEditorRef.current?.toggleFind(false);
      }
    } else if (activeTab === 'files') {
      setFileSearchTrigger((prev) => prev + 1);
    }
  };

  const handleSelectTocHeading = (item: TocHeadingItem) => {
    if (markdownEditorRef.current && !previewMode) {
      markdownEditorRef.current.scrollToLine(item.lineIndex);
    }
    setTimeout(() => {
      const headingElements = Array.from(document.querySelectorAll('h1, h2, h3, h4, h5, h6'));
      const target = headingElements.find((el) => el.textContent?.trim().includes(item.text));
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 60);
  };

  const todoNote = useMemo(() => {
    return findTodoNote(notes, settings) || activeNote;
  }, [notes, settings, activeNote]);

  const doneNote = useMemo(() => {
    return (
      findDoneNote(notes, settings) || {
        id: 'done-placeholder',
        name: getDoneFilePath(settings).split('/').pop() || 'done.txt',
        path: '/',
        content: '',
        modifiedAt: Date.now(),
        createdAt: Date.now(),
      }
    );
  }, [notes, settings]);

  const dailyNote = useMemo(() => {
    return findDailyNotesNote(notes, settings) || activeNote;
  }, [notes, settings, activeNote]);

  const activeTodoDocument = activeTab === 'done' ? doneNote : todoNote;

  const hiddenTodoCount = useMemo(
    () => (isTodoOrDone ? countHiddenTodoLines(activeTodoDocument.content).hiddenCount : 0),
    [isTodoOrDone, activeTodoDocument.content]
  );

  const currentDocumentNote = useMemo(() => {
    return activeTab === 'daily-notes'
      ? dailyNote
      : activeTab === 'todo'
        ? todoNote
        : activeTab === 'done'
          ? doneNote
          : activeNote;
  }, [activeTab, dailyNote, todoNote, doneNote, activeNote]);

  const isDailyNotesView = activeTab === 'daily-notes' || currentDocumentNote.id === dailyNote.id;

  const pendingRolloverCount = useMemo(() => {
    if (!isDailyNotesView) return 0;
    return extractRolloverCandidates(
      dailyNote.content,
      settings,
      settings.ignoredRolloverTasks || []
    ).filter((c) => !c.isIgnored).length;
  }, [isDailyNotesView, dailyNote.content, settings]);

  const handleQuickAddSubmit = (text: string) => {
    if (!text.trim()) return;

    if (isTodoOrDone) {
      const updated = insertTodoTask(
        todoNote.content,
        text,
        settings.quickAddTodoPosition ?? 'top'
      );
      onContentChange(updated, todoNote.id);
    } else if (activeTab === 'daily-notes') {
      const updated = insertDailyNoteEntry(
        dailyNote.content,
        text,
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
          text,
          settings.quickAddTodoPosition ?? 'top'
        );
        onContentChange(updated, target.id);
      } else if (isDaily) {
        const updated = insertDailyNoteEntry(
          target.content,
          text,
          settings,
          settings.quickAddDailyNotesPosition
        );
        onContentChange(updated, target.id);
      } else {
        const updated = insertMarkdownLine(target.content, text, settings.quickAddMarkdownPosition);
        onContentChange(updated, target.id);
      }
    }

    if (settings.quickAddAutoClose ?? true) {
      setIsQuickAddOpen(false);
    }
  };

  const quickAddTargetType: 'todo' | 'daily' | 'markdown' = isTodoOrDone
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
      className="flex flex-col h-full w-full overflow-hidden select-none relative"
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
                      YAPTO · {activeTab === 'settings' ? 'Settings' : 'Notebook'}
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
                  {onOpenQuickSwitcher && (
                    <button
                      onClick={() => {
                        setShowOverflowMenu(false);
                        onOpenQuickSwitcher();
                      }}
                      className="w-full text-left px-2.5 py-2 rounded-[2px] hover:bg-black/5 dark:hover:bg-white/5 flex items-center gap-2 cursor-pointer"
                    >
                      <Layers size={14} />
                      <span>Switch File</span>
                    </button>
                  )}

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

                  {onOpenLinkHealth && (
                    <button
                      onClick={() => {
                        setShowOverflowMenu(false);
                        onOpenLinkHealth();
                      }}
                      className="w-full text-left px-2.5 py-2 rounded-[2px] hover:bg-black/5 dark:hover:bg-white/5 flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <Link2 size={14} />
                        <span>Link Integrity</span>
                      </span>
                      {brokenLinkCount > 0 && (
                        <span
                          className="px-1.5 py-0.5 rounded-[2px] text-[10px] font-bold tabular-nums"
                          style={{ backgroundColor: 'rgba(245, 158, 11, 0.16)', color: '#f59e0b' }}
                        >
                          {brokenLinkCount}
                        </span>
                      )}
                    </button>
                  )}

                  {isMarkdownOrDaily && !previewMode && (
                    <>
                      <button
                        onClick={() => {
                          setShowOverflowMenu(false);
                          markdownEditorRef.current?.openInsertTemplate();
                        }}
                        className="w-full text-left px-2.5 py-2 rounded-[2px] hover:bg-black/5 dark:hover:bg-white/5 flex items-center gap-2 cursor-pointer"
                      >
                        <LayoutTemplate size={14} />
                        <span>Insert Template</span>
                      </button>
                      <button
                        onClick={() => {
                          setShowOverflowMenu(false);
                          markdownEditorRef.current?.openAssetAttach();
                        }}
                        className="w-full text-left px-2.5 py-2 rounded-[2px] hover:bg-black/5 dark:hover:bg-white/5 flex items-center gap-2 cursor-pointer"
                      >
                        <Paperclip size={14} />
                        <span>Attach Asset</span>
                      </button>
                    </>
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
      <main className="flex-1 overflow-hidden relative flex flex-col">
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
                onOpenLinkHealth={onOpenLinkHealth}
                brokenLinkCount={brokenLinkCount}
              />
            </Suspense>
          </ErrorBoundary>
        ) : directoryPrompt ? (
          directoryPrompt
        ) : isTodoOrDone ? (
          <ErrorBoundary
            theme={theme}
            compact
            resetKey={`${activeTab}-${activeTodoDocument.id}`}
            title="Task view encountered an error"
            description="Your todo.txt file was not modified. Reload the view to continue."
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
              todoFilter={todoFilter}
              onChangeTodoFilter={setTodoFilter}
              onResetTodoFilter={() =>
                setTodoFilter(createDefaultTodoFilter(Boolean(settings.showHiddenTasks)))
              }
              onOpenFilterMenu={() => setIsTodoFilterOpen(true)}
              onChange={(newContent) => onContentChange(newContent, activeTodoDocument.id)}
              onUpdateSettings={onUpdateSettings}
              onArchiveDoneTasks={onArchiveDoneTasks}
              onHistoryChange={setEditorHistory}
              onRegisterBackHandler={registerChildBackHandler}
            />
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
            </ErrorBoundary>
          ) : (
            <ErrorBoundary
              theme={theme}
              compact
              resetKey={`daily-editor-${dailyNote.id}`}
              title="Editor encountered an error"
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
                onAssetsUpdated={onAssetsUpdated}
                openDailyAtToday={true}
                onRegisterBackHandler={registerChildBackHandler}
                onOpenCalendarImport={handleOpenCalendarImport}
              />
            </ErrorBoundary>
          )
        ) : activeTab === 'files' ? (
          <ErrorBoundary
            theme={theme}
            compact
            resetKey={activeTab}
            title="Notebook browser encountered an error"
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
              onOpenLinkHealth={onOpenLinkHealth}
              brokenLinkCount={brokenLinkCount}
              onRegisterBackHandler={registerChildBackHandler}
            />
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
          </ErrorBoundary>
        ) : (
          <ErrorBoundary
            theme={theme}
            compact
            resetKey={`editor-${activeNote.id}`}
            title="Editor encountered an error"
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
              onAssetsUpdated={onAssetsUpdated}
              onRegisterBackHandler={registerChildBackHandler}
            />
          </ErrorBoundary>
        )}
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
                        color: isQuickAddOpen ? '#ffffff' : theme.accent,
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
            todoFileName={
              findTodoNote(notes, settings)?.name ||
              getTodoFilePath(settings).split('/').pop() ||
              'todo.txt'
            }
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
            onJumpToLine={(lineIndex) => {
              if (!previewMode) {
                requestAnimationFrame(() => {
                  markdownEditorRef.current?.scrollToLine(lineIndex, { focus: true });
                });
              } else {
                pendingDeferredJumpRef.current = { noteId: dailyNote.id, lineIndex };
                onTogglePreview();
              }
            }}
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
            onJumpToLine={(lineIndex) => {
              if (!previewMode) {
                requestAnimationFrame(() => {
                  markdownEditorRef.current?.scrollToLine(lineIndex);
                });
              } else {
                pendingDeferredJumpRef.current = { noteId: dailyNote.id, lineIndex };
                onTogglePreview();
              }
            }}
            onOpenCalendarSettings={() => {
              setPendingSettingsCategory('dailyCalendar');
              onTabChange('settings');
            }}
          />
        </Suspense>
      )}
    </div>
  );

  // If Phone frame mode is enabled, center in realistic mobile bezel
  if (isPhoneFrame) {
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

  return <div className="flex-1 flex flex-col h-full w-full overflow-hidden">{content}</div>;
};
