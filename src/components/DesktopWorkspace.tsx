import React, {
  Suspense,
  lazy,
  useState,
  useMemo,
  useRef,
  useEffect,
  useDeferredValue,
} from 'react';
import {
  FileText,
  Calendar,
  CheckSquare,
  Folder,
  FolderOpen,
  Settings,
  HardDrive,
  Cloud,
  Columns,
  Eye,
  Plus,
  Bookmark,
  Trash2,
  Search,
  Smartphone,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  MoreVertical,
  Undo2,
  Redo2,
  SlidersHorizontal,
  History,
  EyeOff,
  Hash,
  Pencil,
  AlertTriangle,
  Palette,
  Clock,
  Sun,
  X,
} from 'lucide-react';
import { getPrimaryShortcutDisplay, getShortcutTooltip } from '../utils/keyboardShortcuts';
import {
  getMarkdownViewMode,
  getMarkdownViewModeLabel,
  getNextMarkdownViewMode,
} from '../utils/flowHelpers';
import { NoteFile } from '../types';
import { generateFormattedFilename } from '../utils/filenameFormatter';
import { buildBlankNoteContent } from '../utils/templates';
import { normalizeFolderPath } from '../utils/filePaths';
import { isClosedTodoLine } from '../utils/todoStatus';
import { QUICK_VIEW_PRESETS } from '../utils/todoFilter';
import { useTodoFilterController } from '../hooks/useTodoFilterController';
import { useWorkspaceDocumentContext } from '../hooks/useWorkspaceDocumentContext';
import { useWorkspaceShellController } from '../hooks/useWorkspaceShellController';
import {
  buildWorkspaceTagIndex,
  doesNoteMatchTag,
  getTagAffectedNoteCount,
} from '../utils/markdownTags';
import { AutoSaveIndicator } from './AutoSaveIndicator';
import { StorageService } from '../services/storageService';
import { TableOfContentsDropdown } from './TableOfContentsDropdown';
import { TodoFilterDropdown } from './TodoFilterDropdown';
import type { TagActionState } from './TagActionModal';
import { BrandMark } from './BrandMark';
import type { DesktopWorkspaceProps } from './workspace/workspacePropTypes';
import { WorkspaceOverflowMenu } from './workspace/WorkspaceOverflowMenu';
import { WorkspaceDocumentModals } from './workspace/WorkspaceDocumentModals';
import { WorkspacePrimaryView } from './workspace/WorkspacePrimaryView';

const TagActionModal = lazy(() =>
  import('./TagActionModal').then((m) => ({ default: m.TagActionModal }))
);

interface FolderTreeNode {
  name: string;
  fullPath: string;
  folders: Map<string, FolderTreeNode>;
  files: NoteFile[];
}

function buildWorkspaceTree(notes: NoteFile[]): FolderTreeNode {
  const root: FolderTreeNode = {
    name: '/',
    fullPath: '/',
    folders: new Map(),
    files: [],
  };

  for (const note of notes) {
    const folderPath = normalizeFolderPath(note.path);
    if (folderPath === '/') {
      root.files.push(note);
      continue;
    }
    const segments = folderPath.split('/').filter(Boolean);
    let cursor = root;
    let accum = '';
    for (const seg of segments) {
      accum += `/${seg}`;
      let child = cursor.folders.get(seg);
      if (!child) {
        child = {
          name: seg,
          fullPath: accum,
          folders: new Map(),
          files: [],
        };
        cursor.folders.set(seg, child);
      }
      cursor = child;
    }
    cursor.files.push(note);
  }

  return root;
}

export const DesktopWorkspace: React.FC<DesktopWorkspaceProps> = ({
  notes,
  activeNote,
  activeTab,
  previewMode,
  splitPreview,
  settings,
  theme,
  autoSaveStatus = 'saved',
  lastSavedAt,
  openTabIds = [],
  onCloseOpenTab,
  onOpenQuickSwitcher,
  onOpenKeyboardShortcuts,
  onRegisterBackHandler,
  onTabChange,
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
  onCycleMarkdownViewMode,
  onTogglePreviewMode,
  onSwitchToAndroidMode,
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
  onCreateNotesBatch,
  onCreateTemplateFile,
  onOpenVersionHistory,
  pendingTemplateTrigger,
  onConsumeTemplateTrigger,
  todaySnoozeRevision = 0,
  onTodayToggleTodo,
  onTodayToggleDailyItem,
  onTodayUpdatePreviousDayItemStatus,
  onTodaySetDailyMarker,
  onTodayToggleDailyAdmonition,
  onTodayBatchUpdatePreviousDayStatus,
  onTodayMigrateDailyLinesToTodo,
  onTodayAutoMigrateScheduledLines,
  onTodayReorderDailyChecklist,
  onTodayEditTodoTask,
  onTodayEditReminder,
  onTodayEditDailyChecklist,
  onTodaySendDailyChecklistToTodo,
  onTodayMarkReminderDone,
  onTodayAdjustReminderTiming,
  onTodaySaveCalendarEventToDaily,
  onTodayCopyCalendarEventToTodo,
  onEnsureTodayDailySection,
  onJumpToTabLine,
  onQuickAddFromToday,
  onEditorFocusChange,
  onEditorSave,
  pendingTodoFilterTrigger,
  onConsumeTodoFilterTrigger,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [sidebarBrowseMode, setSidebarBrowseMode] = useState<'docs' | 'tags'>('docs');
  const [collapsedFolders, setCollapsedFolders] = useState<Record<string, boolean>>({});
  const [workingFilesExpanded, setWorkingFilesExpanded] = useState(true);
  const [tagActionModal, setTagActionModal] = useState<TagActionState | null>(null);
  const [cursorPos, setCursorPos] = useState<{ line: number; col: number }>({ line: 1, col: 1 });
  const [lintCount, setLintCount] = useState(0);

  const deferredNotes = useDeferredValue(notes);

  const workspaceTags = useMemo(
    () => buildWorkspaceTagIndex(deferredNotes, settings),
    [deferredNotes, settings.todoFilePath, settings.doneFilePath]
  );

  const filteredWorkspaceTags = useMemo(() => {
    const q = searchQuery.trim().toLowerCase().replace(/^#+/, '');
    if (!q) return workspaceTags;
    return workspaceTags.filter((item) => item.normalized.includes(q));
  }, [workspaceTags, searchQuery]);

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return notes.filter((n) => {
      if (selectedTagFilter && !doesNoteMatchTag(n, selectedTagFilter, settings)) {
        return false;
      }
      if (!q) return true;
      return (
        n.name.toLowerCase().includes(q) ||
        n.path.toLowerCase().includes(q) ||
        n.content.toLowerCase().includes(q)
      );
    });
  }, [notes, selectedTagFilter, searchQuery, settings.todoFilePath, settings.doneFilePath]);

  const folderTree = useMemo(() => buildWorkspaceTree(filteredNotes), [filteredNotes]);

  const openTabs = useMemo(() => {
    const byId = new Map(notes.map((n) => [n.id, n]));
    return openTabIds.map((id) => byId.get(id)).filter((n): n is NoteFile => Boolean(n));
  }, [notes, openTabIds]);

  const handleDesktopViewTagInFiles = (tag: string) => {
    if (onViewTagInFiles) {
      onViewTagInFiles(tag);
    } else {
      onSelectTagFilter?.(tag);
    }
    setSidebarCollapsed(false);
    setSidebarBrowseMode('docs');
  };

  const {
    isTodoOrDone,
    isMarkdownOrDaily,
    isPlainTextDoc,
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
    todoFilter,
    setTodoFilter,
    activeTodoFilterCount,
    handleToggleShowHidden,
    resetTodoFilter,
    applySavedPresetById,
  } = useTodoFilterController(settings, onUpdateSettings);

  useEffect(() => {
    if (!pendingTodoFilterTrigger) return;
    const preset = applySavedPresetById(pendingTodoFilterTrigger.presetId);
    if (preset) {
      onNotify?.(`Applied view: ${preset.name}`);
    } else {
      onNotify?.('Saved filter view not found');
    }
    onConsumeTodoFilterTrigger?.();
  }, [pendingTodoFilterTrigger, applySavedPresetById, onNotify, onConsumeTodoFilterTrigger]);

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
    handleOpenRolloverModal,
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
    isEditorVisibleInMarkdown: !previewMode || splitPreview,
    onToggleToEditorMode: onTogglePreviewMode,
    pendingNoteLineJump,
    onConsumeNoteLineJump,
    pendingTemplateTrigger,
    onConsumeTemplateTrigger,
    onRegisterBackHandler,
    extraBackLayers: [
      { isOpen: Boolean(tagActionModal), close: () => setTagActionModal(null), priority: 'modal' },
    ],
    onResetNoteChange: () => {
      setCursorPos({ line: 1, col: 1 });
      if (!isMarkdownOrDaily) {
        setLintCount(0);
      }
    },
  });

  const statusMetrics = useMemo(() => {
    const raw = currentDocumentNote?.content || '';
    if (isTodoOrDone) {
      const nonEmpty = raw.split('\n').filter((line) => line.trim().length > 0);
      const active = nonEmpty.filter((line) => !isClosedTodoLine(line)).length;
      return {
        label: activeTab === 'done' ? 'done.txt' : 'todo.txt',
        summary: `${active}/${nonEmpty.length} active`,
      };
    }
    if (isMarkdownOrDaily) {
      const lines = raw.length === 0 ? 1 : raw.split('\n').length;
      const trimmed = raw.trim();
      const words = trimmed ? trimmed.split(/\s+/).length : 0;
      return {
        label: isPlainTextDoc ? 'Plain Text' : 'Markdown',
        summary: `${words}w · ${lines}L`,
      };
    }
    if (activeTab === 'today') {
      return { label: 'Today', summary: 'Unified Agenda' };
    }
    if (activeTab === 'files') {
      return { label: 'Notebook', summary: `${notes.length} files` };
    }
    return { label: 'Settings', summary: `${notes.length} files` };
  }, [
    currentDocumentNote?.content,
    isTodoOrDone,
    isMarkdownOrDaily,
    isPlainTextDoc,
    activeTab,
    notes.length,
  ]);

  const desktopSearchInputRef = useRef<HTMLInputElement>(null);
  const previewScrollRef = useRef<HTMLDivElement>(null);
  const isScrollingFromEditor = useRef(false);
  const isScrollingFromPreview = useRef(false);
  const scrollTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const previewScrollRafRef = useRef<number | null>(null);
  const editorScrollRafRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (scrollTimeoutRef.current) clearTimeout(scrollTimeoutRef.current);
      if (previewScrollRafRef.current !== null) cancelAnimationFrame(previewScrollRafRef.current);
      if (editorScrollRafRef.current !== null) cancelAnimationFrame(editorScrollRafRef.current);
    };
  }, []);

  const handleEditorScrollRatio = (ratio: number) => {
    if (isScrollingFromPreview.current) return;
    isScrollingFromEditor.current = true;
    if (previewScrollRafRef.current !== null) {
      cancelAnimationFrame(previewScrollRafRef.current);
    }
    previewScrollRafRef.current = requestAnimationFrame(() => {
      previewScrollRafRef.current = null;
      const el = previewScrollRef.current;
      if (el) {
        const maxScroll = el.scrollHeight - el.clientHeight;
        if (maxScroll > 0) {
          el.scrollTop = ratio * maxScroll;
        }
      }
    });
    if (scrollTimeoutRef.current) clearTimeout(scrollTimeoutRef.current);
    scrollTimeoutRef.current = setTimeout(() => {
      isScrollingFromEditor.current = false;
    }, 150);
  };

  const handlePreviewScroll = (e: React.UIEvent<HTMLDivElement>) => {
    if (isScrollingFromEditor.current) return;
    isScrollingFromPreview.current = true;
    const el = e.currentTarget;
    if (editorScrollRafRef.current !== null) {
      cancelAnimationFrame(editorScrollRafRef.current);
    }
    editorScrollRafRef.current = requestAnimationFrame(() => {
      editorScrollRafRef.current = null;
      const maxScroll = el.scrollHeight - el.clientHeight;
      if (maxScroll > 0) {
        const ratio = Math.max(0, Math.min(1, el.scrollTop / maxScroll));
        markdownEditorRef.current?.scrollToRatio(ratio);
      }
    });
    if (scrollTimeoutRef.current) clearTimeout(scrollTimeoutRef.current);
    scrollTimeoutRef.current = setTimeout(() => {
      isScrollingFromPreview.current = false;
    }, 150);
  };

  const handleSaveToDisk = async () => {
    let contentToSave = currentDocumentNote.content;
    if (
      settings.formatMarkdownOnSave &&
      isMarkdownOrDaily &&
      !isPlainTextDoc &&
      (!previewMode || splitPreview) &&
      markdownEditorRef.current
    ) {
      const result = await markdownEditorRef.current.formatDocument(true);
      if (result.formatted) {
        contentToSave = result.formatted;
      }
    }
    await StorageService.saveFileToDisk(currentDocumentNote.name, contentToSave);
    onEditorSave?.();
  };

  const handleCreateNewDoc = () => {
    const filename = generateFormattedFilename(
      settings.newNoteFilenameFormat || 'YYYY-MM-DD_HH-mm',
      settings.newNoteFileExtension || '.md'
    );
    onCreateNote(filename, buildBlankNoteContent(filename));
  };

  const renderNoteFileIcon = (note: NoteFile, isActive: boolean) => {
    const lower = note.name.toLowerCase();
    const color = isActive ? theme.accent : theme.textSecondary;
    if (lower === 'todo.txt' || note.isTodo) {
      return <CheckSquare size={13} className="shrink-0" style={{ color }} />;
    }
    if (lower === 'done.txt') {
      return <History size={13} className="shrink-0" style={{ color }} />;
    }
    if (
      note.isQuickNote ||
      lower.includes('daily-notes') ||
      lower === settings.dailyNotesFileName.toLowerCase()
    ) {
      return <Calendar size={13} className="shrink-0" style={{ color }} />;
    }
    return <FileText size={13} className="shrink-0" style={{ color }} />;
  };

  const renderFolderTreeNode = (node: FolderTreeNode, depth: number): React.ReactNode => {
    const childFolders = Array.from(node.folders.values()).sort((a, b) =>
      a.name.localeCompare(b.name)
    );
    const childFiles = [...node.files].sort((a, b) => a.name.localeCompare(b.name));

    return (
      <>
        {childFolders.map((folder) => {
          const isExpanded = searchQuery.trim().length > 0 || !collapsedFolders[folder.fullPath];
          return (
            <div key={folder.fullPath}>
              <button
                type="button"
                onClick={() =>
                  setCollapsedFolders((prev) => ({
                    ...prev,
                    [folder.fullPath]: isExpanded,
                  }))
                }
                className="w-full flex items-center gap-1.5 py-1 pr-2 text-xs hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer text-left"
                style={{
                  paddingLeft: `${8 + depth * 12}px`,
                  color: theme.textPrimary,
                }}
              >
                {isExpanded ? (
                  <ChevronDown size={12} className="shrink-0 opacity-65" />
                ) : (
                  <ChevronRight size={12} className="shrink-0 opacity-65" />
                )}
                {isExpanded ? (
                  <FolderOpen size={13} className="shrink-0" style={{ color: theme.accent }} />
                ) : (
                  <Folder size={13} className="shrink-0 opacity-75" />
                )}
                <span className="truncate font-medium">{folder.name}</span>
              </button>

              {isExpanded && (
                <div className="ml-3 border-l" style={{ borderColor: theme.border }}>
                  {renderFolderTreeNode(folder, depth + 1)}
                </div>
              )}
            </div>
          );
        })}

        {childFiles.map((note) => {
          const isSelected =
            note.id === currentDocumentNote.id && activeTab !== 'settings' && activeTab !== 'files';
          return (
            <button
              key={note.id}
              type="button"
              onClick={() => onSelectNote(note.id)}
              className="w-full flex items-center justify-between py-1 pr-2 text-xs cursor-pointer transition-colors text-left hover:bg-black/5 dark:hover:bg-white/5"
              style={{
                paddingLeft: `${12 + depth * 12}px`,
                backgroundColor: isSelected ? theme.accentTonal : 'transparent',
                color: isSelected ? theme.accent : theme.textPrimary,
              }}
              title={note.name}
            >
              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                {renderNoteFileIcon(note, isSelected)}
                <span className={`truncate ${isSelected ? 'font-semibold' : 'opacity-90'}`}>
                  {note.name}
                </span>
              </div>
              {note.isBookmarked && (
                <Bookmark size={11} className="text-amber-400 fill-amber-400 shrink-0 ml-1" />
              )}
            </button>
          );
        })}
      </>
    );
  };

  return (
    <div
      className="flex flex-col h-full w-full select-text overflow-hidden"
      style={{ backgroundColor: theme.bgCanvas, color: theme.textPrimary }}
    >
      {/* Slim Top Workbench Bar (h-9 = 36px) */}
      <header
        className="h-9 px-2 flex items-center justify-between border-b shrink-0 select-none"
        style={{
          backgroundColor: theme.bgSurface,
          borderColor: theme.border,
        }}
      >
        {/* Left: Sidebar toggle, active document / TOC / Filter trigger */}
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
            className="h-6 w-6 rounded-[2px] flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label="Toggle sidebar"
          >
            <ChevronLeft
              size={14}
              className={
                sidebarCollapsed ? 'rotate-180 transition-transform' : 'transition-transform'
              }
            />
          </button>

          <div className="flex items-center gap-2 min-w-0">
            {isTodoOrDone ? (
              <button
                type="button"
                onClick={() => {
                  setIsTocOpen(false);
                  setIsTodoFilterOpen((prev) => !prev);
                }}
                className="flex items-center gap-1 text-left min-w-0 rounded-[2px] hover:bg-black/10 dark:hover:bg-white/10 px-1.5 py-0.5 transition-colors group cursor-pointer"
                title={`Filter ${activeTodoDocument.name}`}
                aria-label={`Filter ${activeTodoDocument.name}`}
              >
                <span className="text-xs font-bold truncate max-w-[260px]">
                  {activeTodoDocument.name}
                </span>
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
                  size={12}
                  className="opacity-45 group-hover:opacity-100 transition-opacity shrink-0"
                />
              </button>
            ) : isMarkdownOrDaily && isPlainTextDoc ? (
              <span className="text-xs font-bold truncate max-w-[260px] px-1">
                {activeTab === 'daily-notes' ? dailyNote.name : activeNote.name}
              </span>
            ) : isMarkdownOrDaily ? (
              <button
                type="button"
                onClick={() => {
                  setIsTodoFilterOpen(false);
                  setIsTocOpen((prev) => !prev);
                }}
                className="flex items-center gap-1 text-left min-w-0 rounded-[2px] hover:bg-black/10 dark:hover:bg-white/10 px-1.5 py-0.5 transition-colors group cursor-pointer"
                title="Table of Contents"
                aria-label="Table of Contents"
              >
                <span className="text-xs font-bold truncate max-w-[260px]">
                  {activeTab === 'daily-notes' ? dailyNote.name : activeNote.name}
                </span>
                <ChevronDown
                  size={12}
                  className="opacity-45 group-hover:opacity-100 transition-opacity shrink-0"
                />
              </button>
            ) : (
              <span className="text-xs font-bold truncate px-1">
                {activeTab === 'today'
                  ? 'Today Agenda'
                  : activeTab === 'settings'
                    ? 'Settings'
                    : 'Notebook'}
              </span>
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

        {/* Right: Fast Switcher, Undo/Redo, Hidden/Split toggle, Find, Theme, Overflow */}
        <div className="flex items-center gap-1 text-xs">
          {onOpenQuickSwitcher && (
            <button
              type="button"
              onClick={onOpenQuickSwitcher}
              className="h-6 px-2 rounded-[2px] hover:brightness-110 transition-all cursor-pointer hidden md:flex items-center gap-1.5 text-[11px]"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                color: theme.textSecondary,
              }}
              title={getShortcutTooltip('quickSwitcher', 'Fast Switcher')}
            >
              <Search size={11} />
              <span>Quick Open</span>
              <span className="opacity-60 text-[10px]">
                {getPrimaryShortcutDisplay('quickSwitcher') || 'Ctrl+P'}
              </span>
            </button>
          )}

          {(isTodoOrDone ||
            (isMarkdownOrDaily && (isPlainTextDoc || !previewMode || splitPreview))) && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleUndo}
                disabled={!editorHistory.canUndo}
                className={`h-6 w-6 rounded-[2px] transition-colors flex items-center justify-center ${
                  editorHistory.canUndo
                    ? 'hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer opacity-100'
                    : 'opacity-30 cursor-not-allowed'
                }`}
                style={{ color: theme.textPrimary }}
                title={
                  editorHistory.canUndo
                    ? getShortcutTooltip('undo', 'Undo')
                    : 'Undo (nothing to undo)'
                }
                aria-label="Undo"
              >
                <Undo2 size={13} />
              </button>

              <button
                type="button"
                onClick={handleRedo}
                disabled={!editorHistory.canRedo}
                className={`h-6 w-6 rounded-[2px] transition-colors flex items-center justify-center ${
                  editorHistory.canRedo
                    ? 'hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer opacity-100'
                    : 'opacity-30 cursor-not-allowed'
                }`}
                style={{ color: theme.textPrimary }}
                title={
                  editorHistory.canRedo
                    ? getShortcutTooltip('redo', 'Redo')
                    : 'Redo (nothing to redo)'
                }
                aria-label="Redo"
              >
                <Redo2 size={13} />
              </button>
            </div>
          )}

          {isTodoOrDone ? (
            <button
              type="button"
              onClick={handleToggleShowHidden}
              className="h-6 px-2 rounded-[2px] transition-colors cursor-pointer flex items-center gap-1 font-semibold whitespace-nowrap text-[11px] hover:bg-black/10 dark:hover:bg-white/10"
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
              {settings.showHiddenTasks ? <Eye size={13} /> : <EyeOff size={13} />}
              {hiddenTodoCount > 0 && (
                <span className="tabular-nums text-[11px]">{hiddenTodoCount}</span>
              )}
            </button>
          ) : isMarkdownOrDaily && !isPlainTextDoc ? (
            (() => {
              const viewMode = getMarkdownViewMode(previewMode, splitPreview);
              const currentLabel = getMarkdownViewModeLabel(viewMode);
              const nextLabel = getMarkdownViewModeLabel(getNextMarkdownViewMode(viewMode));
              return (
                <button
                  type="button"
                  onClick={onCycleMarkdownViewMode}
                  className="h-6 px-1.5 rounded-[2px] flex items-center gap-1 transition-colors cursor-pointer hover:bg-black/10 dark:hover:bg-white/10 text-[11px] font-medium whitespace-nowrap"
                  style={{
                    backgroundColor: viewMode !== 'source' ? theme.accentTonal : 'transparent',
                    color: viewMode !== 'source' ? theme.accent : theme.textPrimary,
                  }}
                  title={`View: ${currentLabel} — click to switch to ${nextLabel}`}
                  aria-label={`Markdown view mode: ${currentLabel}. Switch to ${nextLabel}`}
                >
                  {viewMode === 'split' ? (
                    <Columns size={13} />
                  ) : viewMode === 'preview' ? (
                    <Eye size={13} />
                  ) : (
                    <FileText size={13} />
                  )}
                  <span className="hidden lg:inline">{currentLabel}</span>
                </button>
              );
            })()
          ) : null}

          {(isTodoOrDone || isMarkdownOrDaily || activeTab === 'files') && (
            <button
              type="button"
              onClick={handleTopBarFindClick}
              className="h-6 w-6 rounded-[2px] flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
              style={{ color: theme.textPrimary }}
              title={
                activeTab === 'files'
                  ? 'Search Notebook notes & content'
                  : getShortcutTooltip('find', `Find & Replace in ${currentDocumentNote.name}`)
              }
              aria-label={
                activeTab === 'files'
                  ? 'Search Notebook notes and content'
                  : `Find and replace in ${currentDocumentNote.name}`
              }
            >
              <Search size={13} />
            </button>
          )}

          <button
            type="button"
            onClick={onOpenThemeModal}
            className="h-6 w-6 rounded-[2px] flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
            style={{ color: theme.textPrimary }}
            title="Switch Workbench Theme"
            aria-label="Switch Theme"
          >
            <Palette size={13} />
          </button>

          {/* Overflow Menu */}
          <div className="relative" ref={overflowMenuRef}>
            <button
              type="button"
              onClick={() => setShowOverflowMenu(!showOverflowMenu)}
              className="h-6 w-6 rounded-[2px] flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
              title="More actions"
              aria-label="More actions"
            >
              <MoreVertical size={13} />
            </button>

            {showOverflowMenu && (
              <WorkspaceOverflowMenu
                variant="desktop"
                theme={theme}
                currentNoteId={currentDocumentNote.id}
                onClose={() => setShowOverflowMenu(false)}
                onOpenFileInfo={() => setIsFileInfoOpen(true)}
                onOpenExport={() => setIsExportModalOpen(true)}
                onOpenDiskFile={onOpenDiskFile}
                onTabChange={onTabChange}
                onOpenVersionHistory={onOpenVersionHistory}
                onSwitchMode={onSwitchToAndroidMode}
                onOpenKeyboardShortcuts={onOpenKeyboardShortcuts}
              />
            )}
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
        topClassName="top-9"
        isDailyNotes={isDailyNotesView}
        settings={settings}
        pendingRolloverCount={pendingRolloverCount}
        onOpenRollover={handleOpenRolloverModal}
        onOpenCalendarImport={() => handleOpenCalendarImport()}
        onPurgeEmptyDays={onPurgeEmptyDailyDays}
        onNotify={onNotify}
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
        topClassName="top-9"
        onNotify={onNotify}
      />

      {/* Main Workbench Area: Tree Sidebar + Open Tabs + Editor/Split Preview */}
      <div className="flex-1 flex overflow-hidden min-h-0">
        {/* Left Pane: Tree Sidebar */}
        <aside
          className={`w-64 border-r flex flex-col shrink-0 select-none ${
            sidebarCollapsed ? 'hidden' : 'flex'
          }`}
          style={{
            backgroundColor: theme.bgSurface,
            borderColor: theme.border,
          }}
        >
          <div
            className="px-3 py-2 border-b flex items-center justify-between gap-2 min-w-0"
            style={{ borderColor: theme.border, color: theme.textPrimary }}
            title="Yet Another PlainText Organizer (YAPTO)"
          >
            <div className="flex items-center gap-2 min-w-0">
              <BrandMark size={16} accentColor={theme.accent} />
              <span className="text-[11px] font-bold tracking-wider uppercase truncate">YAPTO</span>
            </div>
            <span
              className="text-[10px] tabular-nums opacity-60"
              style={{ color: theme.textSecondary }}
            >
              {notes.length} files
            </span>
          </div>

          <div className="py-1 border-b text-xs font-medium" style={{ borderColor: theme.border }}>
            <button
              type="button"
              onClick={() => onTabChange('today')}
              className="w-full flex items-center justify-between px-3 py-1.5 transition-colors cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
              style={{
                backgroundColor: activeTab === 'today' ? theme.accentTonal : 'transparent',
                color: activeTab === 'today' ? theme.accent : theme.textPrimary,
              }}
            >
              <div className="flex items-center gap-2 min-w-0">
                <Sun size={14} className="shrink-0" />
                <span className="truncate">Today</span>
              </div>
              <span className="text-[10px] opacity-60 shrink-0">Agenda</span>
            </button>

            <button
              type="button"
              onClick={() => onTabChange('todo')}
              className="w-full flex items-center justify-between px-3 py-1.5 transition-colors cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
              style={{
                backgroundColor: activeTab === 'todo' ? theme.accentTonal : 'transparent',
                color: activeTab === 'todo' ? theme.accent : theme.textPrimary,
              }}
            >
              <div className="flex items-center gap-2 min-w-0">
                <CheckSquare size={14} className="shrink-0" />
                <span className="truncate">ToDo ({todoNote.name})</span>
              </div>
              <span className="text-[10px] opacity-60 shrink-0">Default</span>
            </button>

            <button
              type="button"
              onClick={() => (onOpenDoneFile ? onOpenDoneFile() : onTabChange('done'))}
              className="w-full flex items-center justify-between px-3 py-1.5 transition-colors cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
              style={{
                backgroundColor: activeTab === 'done' ? theme.accentTonal : 'transparent',
                color: activeTab === 'done' ? theme.accent : theme.textPrimary,
              }}
            >
              <div className="flex items-center gap-2 min-w-0">
                <History size={14} className="shrink-0" />
                <span className="truncate">Done ({doneNote.name})</span>
              </div>
              <span className="text-[10px] opacity-60 shrink-0">Archive</span>
            </button>

            <button
              type="button"
              onClick={() => onTabChange('daily-notes')}
              className="w-full flex items-center justify-between px-3 py-1.5 transition-colors cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
              style={{
                backgroundColor: activeTab === 'daily-notes' ? theme.accentTonal : 'transparent',
                color: activeTab === 'daily-notes' ? theme.accent : theme.textPrimary,
              }}
            >
              <div className="flex items-center gap-2 min-w-0">
                <Calendar size={14} className="shrink-0" />
                <span className="truncate">Daily Notes</span>
              </div>
              <span className="text-[10px] opacity-60 shrink-0">Journal</span>
            </button>

            <button
              type="button"
              onClick={() => onTabChange('files')}
              className="w-full flex items-center justify-between px-3 py-1.5 transition-colors cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
              style={{
                backgroundColor: activeTab === 'files' ? theme.accentTonal : 'transparent',
                color: activeTab === 'files' ? theme.accent : theme.textPrimary,
              }}
            >
              <div className="flex items-center gap-2 min-w-0">
                <Folder size={14} className="shrink-0" />
                <span className="truncate">Notebook / Files</span>
              </div>
              <span className="text-[10px] opacity-60 tabular-nums shrink-0">{notes.length}</span>
            </button>

            <button
              type="button"
              onClick={() => onTabChange('settings')}
              className="w-full flex items-center justify-between px-3 py-1.5 transition-colors cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
              style={{
                backgroundColor: activeTab === 'settings' ? theme.accentTonal : 'transparent',
                color: activeTab === 'settings' ? theme.accent : theme.textPrimary,
              }}
            >
              <div className="flex items-center gap-2 min-w-0">
                <Settings size={14} className="shrink-0" />
                <span className="truncate">Settings</span>
              </div>
            </button>
          </div>

          <div
            className="p-2 border-b grid grid-cols-2 gap-1.5 text-[11px]"
            style={{ borderColor: theme.border }}
          >
            <button
              type="button"
              onClick={onOpenDiskFile}
              className="flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-[2px] hover:brightness-110 transition-all font-medium cursor-pointer"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                color: theme.textPrimary,
              }}
              title="Open file from local disk"
            >
              <HardDrive size={12} className="text-blue-400 shrink-0" />
              <span className="truncate">Local</span>
            </button>

            <button
              type="button"
              onClick={onOpenCloudModal}
              className="flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-[2px] hover:brightness-110 transition-all font-medium cursor-pointer"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                color: theme.textPrimary,
              }}
              title="Cloud sync & GitHub"
            >
              <Cloud size={12} className="text-emerald-400 shrink-0" />
              <span className="truncate">Cloud</span>
            </button>
          </div>

          {openTabs.length > 0 && (
            <div className="border-b" style={{ borderColor: theme.border }}>
              <button
                type="button"
                onClick={() => setWorkingFilesExpanded((prev) => !prev)}
                className="w-full px-2.5 py-1.5 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                style={{ color: theme.textSecondary }}
              >
                <span className="flex items-center gap-1">
                  {workingFilesExpanded ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                  <span>Working Files</span>
                </span>
                <span className="tabular-nums">{openTabs.length}</span>
              </button>

              {workingFilesExpanded && (
                <div className="pb-1 max-h-36 overflow-y-auto">
                  {openTabs.map((tabNote) => {
                    const isActive =
                      tabNote.id === currentDocumentNote.id &&
                      activeTab !== 'settings' &&
                      activeTab !== 'files';
                    return (
                      <div
                        key={`working-${tabNote.id}`}
                        className="group flex items-center justify-between pr-1.5 text-xs hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                        style={{
                          backgroundColor: isActive ? theme.accentTonal : 'transparent',
                          color: isActive ? theme.accent : theme.textPrimary,
                          borderLeft: isActive
                            ? `2px solid ${theme.accent}`
                            : '2px solid transparent',
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => onSelectNote(tabNote.id)}
                          className="flex-1 flex items-center gap-1.5 pl-2.5 py-1 min-w-0 text-left cursor-pointer"
                          title={tabNote.name}
                        >
                          {renderNoteFileIcon(tabNote, isActive)}
                          <span className={`truncate ${isActive ? 'font-semibold' : ''}`}>
                            {tabNote.name}
                          </span>
                        </button>
                        {onCloseOpenTab && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onCloseOpenTab(tabNote.id);
                            }}
                            className="p-0.5 rounded-[2px] opacity-40 group-hover:opacity-100 hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer shrink-0"
                            title={`Close ${tabNote.name}`}
                            aria-label={`Close ${tabNote.name}`}
                          >
                            <X size={11} />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <div
            className="px-2.5 py-1.5 border-b flex items-center gap-1.5 text-xs"
            style={{ borderColor: theme.border, backgroundColor: theme.bgCanvas }}
          >
            <Search size={12} className="opacity-60 shrink-0" />
            <input
              ref={desktopSearchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={sidebarBrowseMode === 'tags' ? 'Filter #tags...' : 'Filter tree...'}
              className="w-full bg-transparent outline-none text-xs"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  desktopSearchInputRef.current?.focus();
                }}
                className="p-0.5 rounded-[2px] hover:bg-black/10 dark:hover:bg-white/10 opacity-60 hover:opacity-100 transition-opacity cursor-pointer shrink-0"
                title="Clear search filter"
              >
                <X size={12} />
              </button>
            )}
          </div>

          <div
            className="flex items-center border-b text-[11px] font-semibold"
            style={{ borderColor: theme.border }}
          >
            <button
              type="button"
              onClick={() => setSidebarBrowseMode('docs')}
              className="flex-1 py-1.5 px-2 flex items-center justify-center gap-1 transition-colors cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
              style={{
                backgroundColor: sidebarBrowseMode === 'docs' ? theme.accentTonal : 'transparent',
                color: sidebarBrowseMode === 'docs' ? theme.accent : theme.textSecondary,
              }}
            >
              <Folder size={12} />
              <span>Tree</span>
              <span className="tabular-nums text-[10px] opacity-75">({filteredNotes.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setSidebarBrowseMode('tags')}
              className="flex-1 py-1.5 px-2 flex items-center justify-center gap-1 transition-colors cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
              style={{
                backgroundColor: sidebarBrowseMode === 'tags' ? theme.accentTonal : 'transparent',
                color: sidebarBrowseMode === 'tags' ? theme.accent : theme.textSecondary,
              }}
            >
              <Hash size={12} />
              <span>Tags</span>
              <span className="tabular-nums text-[10px] opacity-75">({workspaceTags.length})</span>
            </button>
          </div>

          {sidebarBrowseMode === 'docs' && selectedTagFilter && (
            <div
              className="px-2.5 py-1 border-b flex items-center justify-between gap-2 text-xs"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                borderColor: theme.border,
              }}
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="font-semibold truncate" style={{ color: theme.accent }}>
                  #{selectedTagFilter}
                </span>
                <span className="text-[10px] tabular-nums opacity-70 shrink-0">
                  {filteredNotes.length}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onSelectTagFilter?.(null)}
                className="text-[11px] opacity-70 hover:opacity-100 flex items-center gap-0.5 cursor-pointer shrink-0"
                title="Clear tag filter"
              >
                <X size={11} />
                <span>Clear</span>
              </button>
            </div>
          )}

          <div className="flex-1 overflow-y-auto py-1">
            {sidebarBrowseMode === 'tags' ? (
              filteredWorkspaceTags.length === 0 ? (
                <div className="px-3 py-8 text-center text-xs opacity-60">
                  {searchQuery.trim() ? 'No matching #tags' : 'No Markdown #tags found yet'}
                </div>
              ) : (
                filteredWorkspaceTags.map((item) => {
                  const isTagSelected = selectedTagFilter?.toLowerCase() === item.normalized;
                  return (
                    <div
                      key={item.normalized}
                      className="group flex items-center justify-between px-2.5 py-1 text-xs transition-colors hover:bg-black/5 dark:hover:bg-white/5"
                      style={{
                        backgroundColor: isTagSelected ? theme.accentTonal : 'transparent',
                        color: isTagSelected ? theme.accent : theme.textPrimary,
                        borderLeft: isTagSelected
                          ? `2px solid ${theme.accent}`
                          : '2px solid transparent',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onSelectTagFilter?.(item.tag);
                          setSidebarBrowseMode('docs');
                        }}
                        className="flex-1 flex items-center justify-between min-w-0 text-left cursor-pointer"
                        style={{ paddingLeft: searchQuery.trim() ? 0 : item.depth * 10 }}
                      >
                        <span className="truncate font-medium" style={{ color: theme.accent }}>
                          #{item.tag}
                        </span>
                        <span
                          className="tabular-nums text-[11px] opacity-65 shrink-0 ml-2"
                          style={{ color: theme.textSecondary }}
                        >
                          {item.count}
                        </span>
                      </button>
                      {(onRenameTag || onRemoveTag) && item.directCount > 0 && (
                        <div className="flex items-center gap-0.5 ml-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                          {onRenameTag && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setTagActionModal({
                                  mode: 'rename',
                                  tag: item.tag,
                                  affectedCount: getTagAffectedNoteCount(notes, item.tag, settings),
                                });
                              }}
                              title={`Rename #${item.tag}`}
                              aria-label={`Rename #${item.tag}`}
                              className="p-0.5 rounded-[2px] hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
                            >
                              <Pencil size={11} />
                            </button>
                          )}
                          {onRemoveTag && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setTagActionModal({
                                  mode: 'delete',
                                  tag: item.tag,
                                  affectedCount: getTagAffectedNoteCount(notes, item.tag, settings),
                                });
                              }}
                              title={`Remove #${item.tag}`}
                              aria-label={`Remove #${item.tag}`}
                              className="p-0.5 rounded-[2px] hover:bg-black/10 dark:hover:bg-white/10 hover:text-red-400 cursor-pointer"
                            >
                              <Trash2 size={11} />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )
            ) : (
              <>
                <div
                  className="flex items-center justify-between px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider"
                  style={{ color: theme.textSecondary }}
                >
                  <span>{selectedTagFilter ? 'Filtered Tree' : 'Workspace Tree'}</span>
                  <button
                    type="button"
                    disabled={Boolean(directoryPrompt)}
                    onClick={handleCreateNewDoc}
                    className="p-0.5 rounded-[2px] hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                    title="New document"
                  >
                    <Plus size={13} />
                  </button>
                </div>

                {filteredNotes.length === 0 ? (
                  <div className="px-3 py-8 text-center text-xs opacity-60">
                    No matching documents
                  </div>
                ) : (
                  renderFolderTreeNode(folderTree, 0)
                )}
              </>
            )}
          </div>
        </aside>

        {/* Right Column: Open Document Tab Strip + Editor / Preview */}
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          {!directoryPrompt && openTabs.length > 0 && (
            <div
              className="h-[34px] border-b flex items-stretch shrink-0 select-none overflow-hidden"
              style={{
                backgroundColor: theme.bgSurface,
                borderColor: theme.border,
              }}
            >
              <div className="flex-1 flex items-stretch overflow-x-auto no-scrollbar">
                {openTabs.map((tabNote) => {
                  const isActive =
                    tabNote.id === currentDocumentNote.id &&
                    activeTab !== 'settings' &&
                    activeTab !== 'files';
                  return (
                    <div
                      key={`tab-${tabNote.id}`}
                      onAuxClick={(e) => {
                        if (e.button === 1 && onCloseOpenTab) {
                          e.preventDefault();
                          onCloseOpenTab(tabNote.id);
                        }
                      }}
                      className="group flex items-center justify-between gap-2 px-2.5 min-w-[115px] max-w-[195px] border-r text-xs shrink-0 transition-colors"
                      style={{
                        backgroundColor: isActive ? theme.bgCanvas : theme.bgSurface,
                        borderRightColor: theme.border,
                        borderTop: isActive ? `2px solid ${theme.accent}` : '2px solid transparent',
                        color: isActive ? theme.textPrimary : theme.textSecondary,
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectNote(tabNote.id)}
                        className="flex-1 flex items-center gap-1.5 min-w-0 h-full text-left cursor-pointer"
                        title={tabNote.name}
                      >
                        {renderNoteFileIcon(tabNote, isActive)}
                        <span className={`truncate ${isActive ? 'font-semibold' : ''}`}>
                          {tabNote.name}
                        </span>
                      </button>
                      {onCloseOpenTab && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onCloseOpenTab(tabNote.id);
                          }}
                          className="p-0.5 rounded-[2px] opacity-40 group-hover:opacity-100 hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer shrink-0"
                          title={`Close ${tabNote.name}`}
                          aria-label={`Close tab ${tabNote.name}`}
                        >
                          <X size={11} />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              <div
                className="flex items-center border-l px-1 gap-0.5 shrink-0"
                style={{ borderColor: theme.border }}
              >
                <button
                  type="button"
                  onClick={handleCreateNewDoc}
                  className="h-6 w-6 rounded-[2px] flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
                  style={{ color: theme.textSecondary }}
                  title="New Document"
                  aria-label="New Document"
                >
                  <Plus size={13} />
                </button>
              </div>
            </div>
          )}

          {/* Main View Canvas */}
          <main className="flex-1 flex overflow-hidden min-h-0">
            <WorkspacePrimaryView
              variant="desktop"
              notes={notes}
              activeNote={activeNote}
              dailyNote={dailyNote}
              activeTodoDocument={activeTodoDocument}
              currentDocumentNote={currentDocumentNote}
              activeTab={activeTab}
              previewMode={previewMode}
              splitPreview={splitPreview}
              isTodoOrDone={isTodoOrDone}
              settings={settings}
              theme={theme}
              directoryPrompt={directoryPrompt}
              directoryState={directoryState}
              directoryBusy={directoryBusy}
              todaySnoozeRevision={todaySnoozeRevision}
              todoFilter={todoFilter}
              fileSearchTrigger={fileSearchTrigger}
              selectedTagFilter={selectedTagFilter}
              pendingSettingsCategory={pendingSettingsCategory}
              todoEditorRef={todoEditorRef}
              markdownEditorRef={markdownEditorRef}
              previewScrollRef={previewScrollRef}
              onConsumePendingSettingsCategory={consumePendingSettingsCategory}
              onChangeTodoFilter={setTodoFilter}
              onResetTodoFilter={resetTodoFilter}
              onOpenTodoFilterMenu={() => setIsTodoFilterOpen(true)}
              onOpenRolloverModal={handleOpenRolloverModal}
              onOpenCalendarImport={handleOpenCalendarImport}
              onQuickAddToday={(target) => onQuickAddFromToday?.(target)}
              onTabChange={onTabChange}
              onTogglePreview={onTogglePreviewMode}
              onSelectNote={onSelectNote}
              onContentChange={onContentChange}
              onCreateNote={onCreateNote}
              onCreateEmptyNewDoc={handleCreateNewDoc}
              onCreateNotesBatch={onCreateNotesBatch}
              onCreateTemplateFile={onCreateTemplateFile}
              onRenameNote={onRenameNote}
              onMoveNote={onMoveNote}
              onRestoreNotes={onRestoreNotes}
              onDeleteNote={onDeleteNote}
              onToggleBookmark={onToggleBookmark}
              onOpenDiskFile={onOpenDiskFile}
              onOpenCloudModal={onOpenCloudModal}
              onOpenSetupGuide={onOpenSetupGuide}
              onUpdateSettings={onUpdateSettings}
              onArchiveDoneTasks={onArchiveDoneTasks}
              onAutoArchiveTodoTask={onAutoArchiveTodoTask}
              onRestoreDoneTask={onRestoreDoneTask}
              onRestoreDoneTasksBatch={onRestoreDoneTasksBatch}
              onSendTodoTasksToDailyNote={onSendTodoTasksToDailyNote}
              onCommitSelectionToTodo={onCommitSelectionToTodo}
              onWikiLinkClick={onWikiLinkClick}
              onSelectTagFilter={onSelectTagFilter}
              onViewTagInFiles={handleDesktopViewTagInFiles}
              onRenameTag={onRenameTag}
              onRemoveTag={onRemoveTag}
              onNotify={onNotify}
              onOpenNotificationQuickAdd={onOpenNotificationQuickAdd}
              onPickDirectory={onPickDirectory}
              onGrantDirectoryPermission={onGrantDirectoryPermission}
              onReloadFromDirectory={onReloadFromDirectory}
              onWriteAllToDirectory={onWriteAllToDirectory}
              onUnlinkDirectory={onUnlinkDirectory}
              onJumpToReminderLine={onJumpToReminderLine}
              onOpenVersionHistory={onOpenVersionHistory}
              onTodayToggleTodo={onTodayToggleTodo}
              onTodayToggleDailyItem={onTodayToggleDailyItem}
              onTodayUpdatePreviousDayItemStatus={onTodayUpdatePreviousDayItemStatus}
              onTodaySetDailyMarker={onTodaySetDailyMarker}
              onTodayToggleDailyAdmonition={onTodayToggleDailyAdmonition}
              onTodayMigrateDailyLinesToTodo={onTodayMigrateDailyLinesToTodo}
              onTodayAutoMigrateScheduledLines={onTodayAutoMigrateScheduledLines}
              onTodayReorderDailyChecklist={onTodayReorderDailyChecklist}
              onTodayEditTodoTask={onTodayEditTodoTask}
              onTodayEditReminder={onTodayEditReminder}
              onTodayEditDailyChecklist={onTodayEditDailyChecklist}
              onTodaySendDailyChecklistToTodo={onTodaySendDailyChecklistToTodo}
              onTodayMarkReminderDone={onTodayMarkReminderDone}
              onTodayAdjustReminderTiming={onTodayAdjustReminderTiming}
              onTodaySaveCalendarEventToDaily={onTodaySaveCalendarEventToDaily}
              onTodayCopyCalendarEventToTodo={onTodayCopyCalendarEventToTodo}
              onEnsureTodayDailySection={onEnsureTodayDailySection}
              onJumpToTabLine={onJumpToTabLine}
              onEditorFocusChange={onEditorFocusChange}
              onHistoryChange={setEditorHistory}
              onCursorChange={setCursorPos}
              onLintCountChange={setLintCount}
              onSaveMarkdown={handleSaveToDisk}
              onEditorScrollRatio={handleEditorScrollRatio}
              onPreviewScroll={handlePreviewScroll}
              onRegisterChildBackHandler={registerChildBackHandler}
            />
          </main>
        </div>
      </div>

      {/* Slim Desktop Status Line (24px = h-6) */}
      <footer
        className="h-6 px-3 border-t flex items-center justify-between text-[11px] shrink-0 select-none"
        style={{
          backgroundColor: theme.bgSurface,
          borderColor: theme.border,
          color: theme.textSecondary,
        }}
      >
        <div className="flex items-center gap-3 min-w-0">
          <span className="font-semibold" style={{ color: theme.textPrimary }}>
            {statusMetrics.label}
          </span>
          {(isTodoOrDone ||
            (isMarkdownOrDaily && (isPlainTextDoc || !previewMode || splitPreview))) && (
            <span className="font-mono tabular-nums">
              Ln {cursorPos.line}, Col {cursorPos.col}
            </span>
          )}
          <span className="hidden sm:inline tabular-nums">{statusMetrics.summary}</span>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {onOpenVersionHistory && (
            <button
              type="button"
              onClick={() => onOpenVersionHistory(currentDocumentNote.id)}
              className="flex items-center gap-1 hover:opacity-100 cursor-pointer"
              style={{ color: theme.textSecondary }}
              title="Open Local Version Snapshots"
            >
              <Clock size={11} />
              <span className="hidden sm:inline">Snapshots</span>
            </button>
          )}

          {isMarkdownOrDaily &&
            !isPlainTextDoc &&
            settings.enableMarkdownLint !== false &&
            (!previewMode || splitPreview) &&
            lintCount > 0 && (
              <button
                type="button"
                onClick={() => markdownEditorRef.current?.toggleIssuesPanel()}
                className="flex items-center gap-1 hover:opacity-100 cursor-pointer"
                style={{ color: '#f59e0b' }}
                title="Toggle markdownlint issues drawer"
              >
                <AlertTriangle size={11} />
                <span>Lint: {lintCount}</span>
              </button>
            )}

          {isMarkdownOrDaily &&
            !isPlainTextDoc &&
            (() => {
              const viewMode = getMarkdownViewMode(previewMode, splitPreview);
              const currentLabel = getMarkdownViewModeLabel(viewMode);
              const nextLabel = getMarkdownViewModeLabel(getNextMarkdownViewMode(viewMode));
              return (
                <button
                  type="button"
                  onClick={onCycleMarkdownViewMode}
                  className="hover:opacity-100 cursor-pointer whitespace-nowrap"
                  style={{ color: viewMode !== 'source' ? theme.accent : theme.textSecondary }}
                  title={`View: ${currentLabel} — click to switch to ${nextLabel}`}
                  aria-label={`Markdown view mode: ${currentLabel}. Switch to ${nextLabel}`}
                >
                  {currentLabel}
                </button>
              );
            })()}

          <span>
            {autoSaveStatus === 'saving'
              ? 'Saving...'
              : autoSaveStatus === 'unsaved'
                ? 'Unsaved'
                : 'Saved'}
          </span>

          <button
            type="button"
            onClick={onSwitchToAndroidMode}
            className="flex items-center gap-1 hover:opacity-100 cursor-pointer"
            style={{ color: theme.textSecondary }}
            title="Switch to Android mobile view"
          >
            <Smartphone size={11} />
            <span className="hidden md:inline">Mobile</span>
          </button>
        </div>
      </footer>

      <WorkspaceDocumentModals
        currentDocumentNote={currentDocumentNote}
        dailyNote={dailyNote}
        notes={notes}
        settings={settings}
        theme={theme}
        rolloverTodoFileName={rolloverTodoFileName}
        onBatchUpdatePreviousDayStatus={onTodayBatchUpdatePreviousDayStatus}
        onToggleDailyAdmonition={onTodayToggleDailyAdmonition}
        onMigrateDailyLinesToTodo={onTodayMigrateDailyLinesToTodo}
        onAutoMigrateScheduledLines={onTodayAutoMigrateScheduledLines}
        calendarImportInitialDate={calendarImportInitialDate}
        isFileInfoOpen={isFileInfoOpen}
        onCloseFileInfo={() => setIsFileInfoOpen(false)}
        isExportModalOpen={isExportModalOpen}
        onCloseExportModal={() => setIsExportModalOpen(false)}
        isRolloverModalOpen={isRolloverModalOpen}
        onCloseRolloverModal={() => setIsRolloverModalOpen(false)}
        isCalendarImportModalOpen={isCalendarImportModalOpen}
        onCloseCalendarImportModal={() => setIsCalendarImportModalOpen(false)}
        markdownEditorRef={markdownEditorRef}
        onContentChange={onContentChange}
        onMoveDailyTasksToTodo={onMoveDailyTasksToTodo}
        onUpdateSettings={onUpdateSettings}
        onJumpToDailyLine={jumpToDailyLine}
        onSetPendingSettingsCategory={setPendingSettingsCategory}
        onTabChange={onTabChange}
        onOpenTodoPreset={(presetId) => {
          const preset = QUICK_VIEW_PRESETS.find((p) => p.id === presetId);
          if (preset) {
            setTodoFilter(preset.build(Boolean(settings.showHiddenTasks)));
          }
          onTabChange('todo');
        }}
        onArchiveDoneTasks={onArchiveDoneTasks}
        onNotify={onNotify}
      />

      {tagActionModal && (
        <Suspense fallback={null}>
          <TagActionModal
            action={tagActionModal}
            theme={theme}
            onConfirmRename={(oldTag, newTag) => onRenameTag?.(oldTag, newTag)}
            onConfirmDelete={(tag) => onRemoveTag?.(tag)}
            onClose={() => setTagActionModal(null)}
          />
        </Suspense>
      )}
    </div>
  );
};
