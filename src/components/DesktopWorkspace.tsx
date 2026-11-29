import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import {
  FileText,
  Calendar,
  CheckSquare,
  Folder,
  Settings,
  HardDrive,
  Cloud,
  Columns,
  Eye,
  Edit3,
  Download,
  Plus,
  Bookmark,
  Trash2,
  Palette,
  Search,
  Smartphone,
  Monitor,
  Sparkles,
  FolderOpen,
  ChevronLeft,
  ChevronDown,
  MoreVertical,
  Info,
  Undo2,
  Redo2,
  FileDown,
  X,
  SlidersHorizontal,
  History,
  EyeOff,
  Hash,
  Pencil,
} from 'lucide-react';
import {
  NoteFile,
  AppSettings,
  ThemeDefinition,
  AppTab,
  AutoSaveStatus,
  TodoFilterState,
} from '../types';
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
import {
  buildWorkspaceTagIndex,
  doesNoteMatchTag,
  getTagAffectedNoteCount,
} from '../utils/markdownTags';
import { MarkdownEditor, MarkdownEditorHandle } from './MarkdownEditor';
import { MarkdownPreview } from './MarkdownPreview';
import { TodoView, TodoViewHandle } from './TodoView';
import { SettingsView } from './SettingsView';
import { FileBrowser } from './FileBrowser';
import { AutoSaveIndicator } from './AutoSaveIndicator';
import { StorageService } from '../services/storageService';
import { TableOfContentsDropdown, TocHeadingItem } from './TableOfContentsDropdown';
import { TodoFilterDropdown } from './TodoFilterDropdown';
import { FileInfoModal } from './FileInfoModal';
import { ExportModal } from './ExportModal';
import { DailyRolloverModal } from './DailyRolloverModal';
import { TagActionModal, TagActionState } from './TagActionModal';
import { BrandMark } from './BrandMark';
import { EmptyEditorState } from './EmptyEditorState';
import { WorkspaceDirectoryState } from '../services/directoryStorageService';

interface DesktopWorkspaceProps {
  notes: NoteFile[];
  activeNote: NoteFile;
  activeTab: AppTab;
  previewMode: boolean;
  splitPreview: boolean;
  settings: AppSettings;
  theme: ThemeDefinition;
  isSyncing: boolean;
  onTabChange: (tab: AppTab) => void;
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
  onToggleSplitPreview: () => void;
  onTogglePreviewMode: () => void;
  onSwitchToAndroidMode: () => void;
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
  pendingDailyReminderJump?: { lineIndex: number; token: number } | null;
  onConsumeDailyReminderJump?: () => void;
  onJumpToReminderLine?: (lineIndex: number) => void;
}

export const DesktopWorkspace: React.FC<DesktopWorkspaceProps> = ({
  notes,
  activeNote,
  activeTab,
  previewMode,
  splitPreview,
  settings,
  theme,
  isSyncing,
  autoSaveStatus = 'saved',
  lastSavedAt,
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
  onToggleSplitPreview,
  onTogglePreviewMode,
  onSwitchToAndroidMode,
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
  pendingDailyReminderJump,
  onConsumeDailyReminderJump,
  onJumpToReminderLine,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [sidebarBrowseMode, setSidebarBrowseMode] = useState<'docs' | 'tags'>('docs');
  const [tagActionModal, setTagActionModal] = useState<TagActionState | null>(null);

  const workspaceTags = useMemo(
    () => buildWorkspaceTagIndex(notes, settings),
    [notes, settings.todoFilePath, settings.doneFilePath]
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
      return n.name.toLowerCase().includes(q) || n.content.toLowerCase().includes(q);
    });
  }, [notes, selectedTagFilter, searchQuery, settings.todoFilePath, settings.doneFilePath]);

  const handleDesktopViewTagInFiles = (tag: string) => {
    if (onViewTagInFiles) {
      onViewTagInFiles(tag);
    } else {
      onSelectTagFilter?.(tag);
    }
    setSidebarCollapsed(false);
    setSidebarBrowseMode('docs');
  };

  const isTodoOrDone = activeTab === 'todo' || activeTab === 'done';
  const isMarkdownOrDaily = activeTab === 'daily-notes' || activeTab === 'editor';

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

  const [isTocOpen, setIsTocOpen] = useState(false);
  const [isTodoFilterOpen, setIsTodoFilterOpen] = useState(false);
  const [todoFilter, setTodoFilter] = useState<TodoFilterState>(() =>
    createDefaultTodoFilter(Boolean(settings.showHiddenTasks))
  );
  const [showOverflowMenu, setShowOverflowMenu] = useState(false);
  const [isFileInfoOpen, setIsFileInfoOpen] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [isRolloverModalOpen, setIsRolloverModalOpen] = useState(false);
  const [pendingSettingsCategory, setPendingSettingsCategory] = useState<string | null>(null);
  const consumePendingSettingsCategory = useCallback(() => setPendingSettingsCategory(null), []);
  const [fileSearchTrigger, setFileSearchTrigger] = useState(0);

  const activeTodoFilterCount = useMemo(
    () => countActiveTodoFilters(todoFilter, Boolean(settings.showHiddenTasks)),
    [todoFilter, settings.showHiddenTasks]
  );

  const currentDocumentNote = useMemo(() => {
    if (activeTab === 'daily-notes') {
      return dailyNote;
    }
    if (activeTab === 'todo') {
      return todoNote;
    }
    if (activeTab === 'done') {
      return doneNote;
    }
    return activeNote;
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

  // Top bar editor history state for undo/redo
  const [editorHistory, setEditorHistory] = useState<{ canUndo: boolean; canRedo: boolean }>({
    canUndo: false,
    canRedo: false,
  });
  const todoEditorRef = useRef<TodoViewHandle>(null);
  const markdownEditorRef = useRef<MarkdownEditorHandle>(null);
  const overflowMenuRef = useRef<HTMLDivElement>(null);
  const desktopSearchInputRef = useRef<HTMLInputElement>(null);
  const previewScrollRef = useRef<HTMLDivElement>(null);
  const isScrollingFromEditor = useRef(false);
  const isScrollingFromPreview = useRef(false);
  const scrollTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const previewScrollRafRef = useRef<number | null>(null);
  const editorScrollRafRef = useRef<number | null>(null);
  const pendingRolloverJumpLineRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (scrollTimeoutRef.current) clearTimeout(scrollTimeoutRef.current);
      if (previewScrollRafRef.current !== null) cancelAnimationFrame(previewScrollRafRef.current);
      if (editorScrollRafRef.current !== null) cancelAnimationFrame(editorScrollRafRef.current);
    };
  }, []);

  // Complete a deferred rollover jump once Editor mounts after switching out of Preview-only mode
  useEffect(() => {
    if ((previewMode && !splitPreview) || activeTab !== 'daily-notes') return;
    const targetLine = pendingRolloverJumpLineRef.current;
    if (targetLine === null) return;
    pendingRolloverJumpLineRef.current = null;
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        markdownEditorRef.current?.scrollToLine(targetLine, { focus: true });
      });
    });
    return () => {
      cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
    };
  }, [previewMode, splitPreview, activeTab]);

  // Handle deep-link jump from Daily Reminder notification tap or Settings reminder list
  useEffect(() => {
    if (!pendingDailyReminderJump || activeTab !== 'daily-notes') return;
    const targetLine = pendingDailyReminderJump.lineIndex;
    if (!previewMode || splitPreview) {
      let raf2 = 0;
      const raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => {
          markdownEditorRef.current?.scrollToLine(targetLine, { focus: true });
          onConsumeDailyReminderJump?.();
        });
      });
      return () => {
        cancelAnimationFrame(raf1);
        if (raf2) cancelAnimationFrame(raf2);
      };
    } else {
      pendingRolloverJumpLineRef.current = targetLine;
      onConsumeDailyReminderJump?.();
      onTogglePreviewMode();
    }
  }, [
    pendingDailyReminderJump,
    activeTab,
    previewMode,
    splitPreview,
    onConsumeDailyReminderJump,
    onTogglePreviewMode,
  ]);

  // Synchronized scrolling between Editor and Preview in desktop split view (rAF batched)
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
      if (previewMode && !splitPreview) {
        onTogglePreviewMode();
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

  useEffect(() => {
    setEditorHistory({ canUndo: false, canRedo: false });
  }, [activeTab, activeNote.id]);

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
    setTodoFilter((prev) => {
      if (prev.hiddenFilter === 'only') return prev;
      const expected = settings.showHiddenTasks ? 'include' : 'exclude';
      return prev.hiddenFilter === expected ? prev : { ...prev, hiddenFilter: expected };
    });
  }, [settings.showHiddenTasks]);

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

  const handleSelectTocHeading = (item: TocHeadingItem) => {
    if (markdownEditorRef.current && (!previewMode || splitPreview)) {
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

  const handleSaveToDisk = async () => {
    let contentToSave = currentDocumentNote.content;
    if (
      settings.formatMarkdownOnSave &&
      isMarkdownOrDaily &&
      (!previewMode || splitPreview) &&
      markdownEditorRef.current
    ) {
      const result = await markdownEditorRef.current.formatDocument(true);
      if (result.formatted) {
        contentToSave = result.formatted;
      }
    }
    await StorageService.saveFileToDisk(currentDocumentNote.name, contentToSave);
  };

  return (
    <div
      className="flex flex-col h-full w-full select-text overflow-hidden"
      style={{ backgroundColor: theme.bgCanvas, color: theme.textPrimary }}
    >
      {/* Desktop App Top Bar (Reduced height h-10 with minimal margins) */}
      <header
        className="h-10 px-2.5 flex items-center justify-between border-b shrink-0 select-none"
        style={{
          backgroundColor: theme.bgSurface,
          borderColor: theme.border,
        }}
      >
        {/* Left: Back arrow / sidebar toggle, filename (TOC trigger), save indicator */}
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
            className="p-1 rounded-lg border hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
            style={{ borderColor: theme.border }}
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label="Toggle sidebar"
          >
            <ChevronLeft
              size={15}
              className={
                sidebarCollapsed ? 'rotate-180 transition-transform' : 'transition-transform'
              }
            />
          </button>

          <div className="flex items-center gap-1.5 min-w-0">
            {isTodoOrDone ? (
              <button
                type="button"
                onClick={() => {
                  setIsTocOpen(false);
                  setIsTodoFilterOpen((prev) => !prev);
                }}
                className="flex items-center gap-1 text-left min-w-0 rounded-md hover:bg-black/5 dark:hover:bg-white/5 px-1.5 -mx-1 py-0.5 transition-colors group cursor-pointer"
                title={`Filter ${activeTodoDocument.name} (Tap to filter tasks)`}
                aria-label={`Filter ${activeTodoDocument.name}`}
              >
                <span className="text-sm font-bold truncate max-w-[280px]">
                  {activeTodoDocument.name}
                </span>
                {activeTodoFilterCount > 0 && (
                  <span
                    className="text-[11px] font-mono tabular-nums font-semibold flex items-center gap-0.5 shrink-0"
                    style={{ color: theme.accent }}
                  >
                    <SlidersHorizontal size={11} />
                    <span>{activeTodoFilterCount}</span>
                  </span>
                )}
                <ChevronDown
                  size={12}
                  className="opacity-40 group-hover:opacity-100 transition-opacity shrink-0"
                />
              </button>
            ) : isMarkdownOrDaily ? (
              <button
                type="button"
                onClick={() => {
                  setIsTodoFilterOpen(false);
                  setIsTocOpen((prev) => !prev);
                }}
                className="flex items-center gap-1 text-left min-w-0 rounded-md hover:bg-black/5 dark:hover:bg-white/5 px-1.5 -mx-1 py-0.5 transition-colors group cursor-pointer"
                title="Table of Contents (Tap to outline document)"
                aria-label="Table of Contents"
              >
                <span className="text-sm font-bold truncate max-w-[280px]">
                  {activeTab === 'daily-notes' ? dailyNote.name : activeNote.name}
                </span>
                <ChevronDown
                  size={12}
                  className="opacity-40 group-hover:opacity-100 transition-opacity shrink-0"
                />
              </button>
            ) : (
              <span className="text-sm font-bold truncate">
                {activeTab === 'settings' ? 'Settings' : 'Notebook'}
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

        {/* Right: Actions undo/redo (in edit mode), view/hidden toggle, Find/Replace, ellipses */}
        <div className="flex items-center gap-1 text-xs">
          {/* Top bar Undo / Redo in edit mode */}
          {(isTodoOrDone || (isMarkdownOrDaily && (!previewMode || splitPreview))) && (
            <div className="flex items-center gap-1 mr-0.5">
              <button
                type="button"
                onClick={handleUndo}
                disabled={!editorHistory.canUndo}
                className={`p-1 rounded-lg border transition-all flex items-center justify-center ${
                  editorHistory.canUndo
                    ? 'hover:bg-black/5 dark:hover:bg-white/5 active:scale-95 cursor-pointer opacity-100'
                    : 'opacity-30 cursor-not-allowed'
                }`}
                style={{ borderColor: theme.border, color: theme.textPrimary }}
                title={editorHistory.canUndo ? 'Undo (Ctrl+Z)' : 'Undo (nothing to undo)'}
                aria-label="Undo"
              >
                <Undo2 size={15} />
              </button>

              <button
                type="button"
                onClick={handleRedo}
                disabled={!editorHistory.canRedo}
                className={`p-1 rounded-lg border transition-all flex items-center justify-center ${
                  editorHistory.canRedo
                    ? 'hover:bg-black/5 dark:hover:bg-white/5 active:scale-95 cursor-pointer opacity-100'
                    : 'opacity-30 cursor-not-allowed'
                }`}
                style={{ borderColor: theme.border, color: theme.textPrimary }}
                title={
                  editorHistory.canRedo ? 'Redo (Ctrl+Y / Ctrl+Shift+Z)' : 'Redo (nothing to redo)'
                }
                aria-label="Redo"
              >
                <Redo2 size={15} />
              </button>
            </div>
          )}

          {/* Show/Hide Hidden (h:1) toggle on todo.txt / done.txt; Split/Preview toggle on Markdown */}
          {isTodoOrDone ? (
            <button
              type="button"
              onClick={handleToggleShowHidden}
              className="h-7 px-2 rounded-lg border transition-colors cursor-pointer flex items-center gap-1 font-semibold whitespace-nowrap"
              style={{
                backgroundColor: settings.showHiddenTasks ? theme.accentTonal : 'transparent',
                borderColor: settings.showHiddenTasks ? theme.accent : theme.border,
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
              {settings.showHiddenTasks ? <Eye size={14} /> : <EyeOff size={14} />}
              {hiddenTodoCount > 0 && (
                <span className="font-mono tabular-nums text-[11px]">{hiddenTodoCount}</span>
              )}
            </button>
          ) : isMarkdownOrDaily ? (
            <button
              onClick={onToggleSplitPreview}
              className={`p-1 rounded-lg border transition-colors cursor-pointer ${
                splitPreview ? 'ring-1' : 'hover:bg-black/5 dark:hover:bg-white/5'
              }`}
              style={{
                backgroundColor: splitPreview ? theme.accentTonal : 'transparent',
                borderColor: splitPreview ? theme.accent : theme.border,
                color: splitPreview ? theme.accent : theme.textPrimary,
              }}
              title="Toggle Live Side-by-Side Preview"
              aria-label="Toggle Preview"
            >
              {splitPreview ? <Columns size={15} /> : <Eye size={15} />}
            </button>
          ) : null}

          {/* Top-bar Find & Replace / Search button (editors and Notebook screen; hidden on Settings) */}
          {(isTodoOrDone || isMarkdownOrDaily || activeTab === 'files') && (
            <button
              type="button"
              onClick={handleTopBarFindClick}
              className="p-1 rounded-lg border hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
              style={{
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
              title={
                activeTab === 'files'
                  ? 'Search Notebook notes & content'
                  : `Find & Replace in ${currentDocumentNote.name} (Ctrl+F)`
              }
              aria-label={
                activeTab === 'files'
                  ? 'Search Notebook notes and content'
                  : `Find and replace in ${currentDocumentNote.name}`
              }
            >
              <Search size={15} />
            </button>
          )}

          {/* Ellipses overflow menu */}
          <div className="relative" ref={overflowMenuRef}>
            <button
              onClick={() => setShowOverflowMenu(!showOverflowMenu)}
              className="p-1 rounded-lg border hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
              style={{ borderColor: theme.border }}
              title="More actions"
              aria-label="More actions"
            >
              <MoreVertical size={15} />
            </button>

            {showOverflowMenu && (
              <div
                className="absolute right-0 top-9 w-52 rounded-2xl p-1.5 border shadow-xl z-50 text-xs font-medium space-y-1 animate-in fade-in zoom-in-95"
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
                  className="w-full text-left px-3 py-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 flex items-center gap-2 cursor-pointer"
                >
                  <Info size={15} />
                  <span>File Info</span>
                </button>

                <button
                  onClick={() => {
                    setShowOverflowMenu(false);
                    setIsExportModalOpen(true);
                  }}
                  className="w-full text-left px-3 py-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 flex items-center gap-2 cursor-pointer"
                >
                  <FileDown size={15} />
                  <span>Export (HTML / PDF)</span>
                </button>

                <button
                  onClick={() => {
                    setShowOverflowMenu(false);
                    onOpenDiskFile();
                  }}
                  className="w-full text-left px-3 py-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 flex items-center gap-2 cursor-pointer"
                >
                  <FolderOpen size={15} />
                  <span>Open from Local Disk</span>
                </button>

                <button
                  onClick={() => {
                    setShowOverflowMenu(false);
                    handleSaveToDisk();
                  }}
                  className="w-full text-left px-3 py-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 flex items-center gap-2 cursor-pointer"
                >
                  <Download size={15} />
                  <span>Save to Disk</span>
                </button>

                <button
                  onClick={() => {
                    setShowOverflowMenu(false);
                    onSwitchToAndroidMode();
                  }}
                  className="w-full text-left px-3 py-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 flex items-center gap-2 cursor-pointer"
                >
                  <Smartphone size={15} />
                  <span>Android View</span>
                </button>

                <button
                  onClick={() => {
                    setShowOverflowMenu(false);
                    onTabChange('settings');
                  }}
                  className="w-full text-left px-3 py-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 flex items-center gap-2 cursor-pointer"
                >
                  <Settings size={15} />
                  <span>Settings & Preferences</span>
                </button>
              </div>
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
        topClassName="top-11"
        isDailyNotes={isDailyNotesView}
        settings={settings}
        pendingRolloverCount={pendingRolloverCount}
        onOpenRollover={() => {
          if (pendingRolloverCount > 0) {
            setIsRolloverModalOpen(true);
          }
        }}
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
        topClassName="top-11"
      />

      {/* Main 3-Pane Body */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left Pane: Sidebar & Notes Navigator */}
        <aside
          className={`w-72 border-r flex flex-col shrink-0 select-none transition-all duration-150 ${
            sidebarCollapsed ? 'hidden' : 'flex'
          }`}
          style={{
            backgroundColor: theme.bgSurface,
            borderColor: theme.border,
          }}
        >
          {/* App Title */}
          <div
            className="px-3.5 py-2.5 border-b flex items-center gap-2 min-w-0"
            style={{ borderColor: theme.border, color: theme.textPrimary }}
            title="Yet Another PlainText Organizer (YAPTO)"
          >
            <BrandMark size={18} accentColor={theme.accent} />
            <span className="text-xs font-bold tracking-tight truncate">
              Yet Another PlainText Organizer
            </span>
          </div>

          {/* Quick Hub Navigation */}
          <div
            className="p-3 border-b space-y-1 text-xs font-semibold"
            style={{ borderColor: theme.border }}
          >
            <button
              onClick={() => onTabChange('todo')}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl transition-all cursor-pointer ${
                activeTab === 'todo' ? 'shadow-xs' : 'hover:bg-black/5 dark:hover:bg-white/5'
              }`}
              style={{
                backgroundColor: activeTab === 'todo' ? theme.accentTonal : 'transparent',
                color: activeTab === 'todo' ? theme.accent : theme.textPrimary,
              }}
            >
              <div className="flex items-center gap-2">
                <CheckSquare size={16} />
                <span>ToDo ({todoNote.name})</span>
              </div>
              <span className="text-[10px] opacity-70">Default</span>
            </button>

            <button
              onClick={() => (onOpenDoneFile ? onOpenDoneFile() : onTabChange('done'))}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl transition-all cursor-pointer ${
                activeTab === 'done' ? 'shadow-xs' : 'hover:bg-black/5 dark:hover:bg-white/5'
              }`}
              style={{
                backgroundColor: activeTab === 'done' ? theme.accentTonal : 'transparent',
                color: activeTab === 'done' ? theme.accent : theme.textPrimary,
              }}
            >
              <div className="flex items-center gap-2">
                <History size={16} />
                <span>Done ({doneNote.name})</span>
              </div>
              <span className="text-[10px] opacity-70">Archive</span>
            </button>

            <button
              onClick={() => onTabChange('daily-notes')}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl transition-all ${
                activeTab === 'daily-notes' ? 'shadow-xs' : 'hover:bg-black/5 dark:hover:bg-white/5'
              }`}
              style={{
                backgroundColor: activeTab === 'daily-notes' ? theme.accentTonal : 'transparent',
                color: activeTab === 'daily-notes' ? theme.accent : theme.textPrimary,
              }}
            >
              <div className="flex items-center gap-2">
                <Calendar size={16} />
                <span>Daily Notes</span>
              </div>
              <span className="text-[10px] opacity-70 font-mono">Daily</span>
            </button>

            <button
              onClick={() => onTabChange('files')}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl transition-all ${
                activeTab === 'files' ? 'shadow-xs' : 'hover:bg-black/5 dark:hover:bg-white/5'
              }`}
              style={{
                backgroundColor: activeTab === 'files' ? theme.accentTonal : 'transparent',
                color: activeTab === 'files' ? theme.accent : theme.textPrimary,
              }}
            >
              <div className="flex items-center gap-2">
                <Folder size={16} />
                <span>Notebook / Files</span>
              </div>
              <span className="text-[10px] opacity-70">{notes.length}</span>
            </button>

            <button
              onClick={() => onTabChange('settings')}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl transition-all ${
                activeTab === 'settings' ? 'shadow-xs' : 'hover:bg-black/5 dark:hover:bg-white/5'
              }`}
              style={{
                backgroundColor: activeTab === 'settings' ? theme.accentTonal : 'transparent',
                color: activeTab === 'settings' ? theme.accent : theme.textPrimary,
              }}
            >
              <div className="flex items-center gap-2">
                <Settings size={16} />
                <span>Settings</span>
              </div>
            </button>
          </div>

          {/* Disk & Cloud IO Buttons */}
          <div className="p-3 border-b space-y-1.5 text-xs" style={{ borderColor: theme.border }}>
            <button
              onClick={onOpenDiskFile}
              className="w-full flex items-center justify-center gap-2 py-1.5 px-3 rounded-xl border hover:bg-black/5 dark:hover:bg-white/5 transition-colors font-medium"
              style={{
                borderColor: theme.border,
                backgroundColor: theme.bgSurfaceContainer,
                color: theme.textPrimary,
              }}
            >
              <HardDrive size={14} className="text-blue-400" />
              <span>Open from Local Disk</span>
            </button>

            <button
              onClick={onOpenCloudModal}
              className="w-full flex items-center justify-center gap-2 py-1.5 px-3 rounded-xl border hover:bg-black/5 dark:hover:bg-white/5 transition-colors font-medium"
              style={{
                borderColor: theme.border,
                backgroundColor: theme.bgSurfaceContainer,
                color: theme.textPrimary,
              }}
            >
              <Cloud size={14} className="text-emerald-400" />
              <span>Open from Cloud</span>
            </button>
          </div>

          {/* Search Notes / Tags input */}
          <div
            className="p-2 border-b flex items-center gap-2 text-xs"
            style={{ borderColor: theme.border }}
          >
            <Search size={14} className="opacity-60 ml-1 shrink-0" />
            <input
              ref={desktopSearchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                sidebarBrowseMode === 'tags' ? 'Filter #tags...' : 'Search / filter notes...'
              }
              className="w-full bg-transparent outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  desktopSearchInputRef.current?.focus();
                }}
                className="p-0.5 rounded-full hover:bg-black/10 dark:hover:bg-white/10 opacity-60 hover:opacity-100 transition-opacity cursor-pointer shrink-0"
                title="Clear search filter"
              >
                <X size={12} />
              </button>
            )}
          </div>

          {/* Docs | Tags Toggle */}
          <div
            className="px-2 py-1.5 border-b flex items-center gap-1 text-xs font-semibold"
            style={{ borderColor: theme.border }}
          >
            <button
              type="button"
              onClick={() => setSidebarBrowseMode('docs')}
              className="flex-1 py-1 px-2 rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              style={{
                backgroundColor: sidebarBrowseMode === 'docs' ? theme.accentTonal : 'transparent',
                color: sidebarBrowseMode === 'docs' ? theme.accent : theme.textSecondary,
              }}
            >
              <FileText size={13} />
              <span>Docs</span>
              <span className="font-mono tabular-nums text-[10px] opacity-75">
                ({filteredNotes.length})
              </span>
            </button>
            <button
              type="button"
              onClick={() => setSidebarBrowseMode('tags')}
              className="flex-1 py-1 px-2 rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              style={{
                backgroundColor: sidebarBrowseMode === 'tags' ? theme.accentTonal : 'transparent',
                color: sidebarBrowseMode === 'tags' ? theme.accent : theme.textSecondary,
              }}
            >
              <Hash size={13} />
              <span>Tags</span>
              <span className="font-mono tabular-nums text-[10px] opacity-75">
                ({workspaceTags.length})
              </span>
            </button>
          </div>

          {/* Active Tag Filter Banner (in Docs mode) */}
          {sidebarBrowseMode === 'docs' && selectedTagFilter && (
            <div
              className="px-3 py-1.5 border-b flex items-center justify-between gap-2 text-xs"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                borderColor: theme.border,
              }}
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <span
                  className="font-mono font-semibold truncate px-1.5 py-0.5 rounded"
                  style={{ color: theme.accent, backgroundColor: theme.accentTonal }}
                >
                  #{selectedTagFilter}
                </span>
                <span className="text-[11px] font-mono tabular-nums opacity-70 shrink-0">
                  {filteredNotes.length}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onSelectTagFilter?.(null)}
                className="text-[11px] opacity-70 hover:opacity-100 flex items-center gap-0.5 cursor-pointer shrink-0"
                title="Clear tag filter"
              >
                <X size={12} />
                <span>Clear</span>
              </button>
            </div>
          )}

          {/* Note List or Tags List */}
          <div className="flex-1 overflow-y-auto p-2 space-y-1">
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
                      className={`group flex items-center justify-between px-2.5 py-1.5 rounded-xl text-xs transition-colors ${
                        isTagSelected ? 'font-semibold' : 'hover:bg-black/5 dark:hover:bg-white/5'
                      }`}
                      style={{
                        backgroundColor: isTagSelected ? theme.accentTonal : 'transparent',
                        color: isTagSelected ? theme.accent : theme.textPrimary,
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onSelectTagFilter?.(item.tag);
                          setSidebarBrowseMode('docs');
                        }}
                        className="flex-1 flex items-center justify-between min-w-0 text-left cursor-pointer"
                        style={{ paddingLeft: searchQuery.trim() ? 0 : item.depth * 12 }}
                      >
                        <span className="font-mono truncate" style={{ color: theme.accent }}>
                          #{item.tag}
                        </span>
                        <span
                          className="font-mono tabular-nums text-[11px] opacity-65 shrink-0 ml-2"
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
                              className="p-1 rounded hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
                            >
                              <Pencil size={12} />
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
                              className="p-1 rounded hover:bg-black/10 dark:hover:bg-white/10 hover:text-red-400 cursor-pointer"
                            >
                              <Trash2 size={12} />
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
                <div className="flex items-center justify-between px-2 py-1 text-[11px] font-semibold opacity-60">
                  <span>{selectedTagFilter ? 'MATCHING DOCUMENTS' : 'DOCUMENTS'}</span>
                  <button
                    disabled={Boolean(directoryPrompt)}
                    onClick={() => {
                      const filename = generateFormattedFilename(
                        settings.newNoteFilenameFormat || 'YYYY-MM-DD_HH-mm',
                        settings.newNoteFileExtension || '.md'
                      );
                      const title = filename.replace(/\.[^/.]+$/, '');
                      onCreateNote(filename, `# ${title}\n`);
                    }}
                    className="hover:opacity-100 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                    title="New document"
                  >
                    <Plus size={14} />
                  </button>
                </div>

                {filteredNotes.length === 0 ? (
                  <div className="px-3 py-8 text-center text-xs opacity-60">
                    No matching documents
                  </div>
                ) : (
                  filteredNotes.map((note) => {
                    const isSelected = note.id === activeNote.id && activeTab !== 'settings';
                    return (
                      <div
                        key={note.id}
                        onClick={() => onSelectNote(note.id)}
                        className={`flex items-center justify-between px-3 py-2 rounded-xl text-xs cursor-pointer transition-all ${
                          isSelected
                            ? 'font-semibold'
                            : 'opacity-85 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/5'
                        }`}
                        style={{
                          backgroundColor: isSelected ? theme.bgSurfaceContainer : 'transparent',
                          color: isSelected ? theme.accent : theme.textPrimary,
                        }}
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <FileText size={14} className="shrink-0 opacity-70" />
                          <span className="truncate">{note.name}</span>
                        </div>

                        <div className="flex items-center gap-1 shrink-0 ml-1">
                          {note.isBookmarked && (
                            <Bookmark size={12} className="text-amber-400 fill-amber-400" />
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </>
            )}
          </div>
        </aside>

        {/* Center Pane & Right Split Pane */}
        <main className="flex-1 flex overflow-hidden">
          {activeTab === 'settings' ? (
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
            />
          ) : directoryPrompt ? (
            directoryPrompt
          ) : isTodoOrDone ? (
            <TodoView
              ref={todoEditorRef}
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
            />
          ) : activeTab === 'files' ? (
            <FileBrowser
              notes={notes}
              activeNoteId={activeNote.id}
              theme={theme}
              settings={settings}
              searchFocusTrigger={fileSearchTrigger}
              selectedTagFilter={selectedTagFilter}
              onSelectTagFilter={onSelectTagFilter}
              onRenameTag={onRenameTag}
              onRemoveTag={onRemoveTag}
              onSelectNote={onSelectNote}
              onCreateNote={onCreateNote}
              onRenameNote={onRenameNote}
              onMoveNote={onMoveNote}
              onDeleteNote={onDeleteNote}
              onToggleBookmark={onToggleBookmark}
              onOpenDiskFile={onOpenDiskFile}
              onOpenCloudModal={onOpenCloudModal}
            />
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
          ) : splitPreview ? (
            /* Live Side-by-Side Editor & Rendered Markdown Preview */
            <div
              className="flex-1 flex divide-x overflow-hidden"
              style={{ borderColor: theme.border }}
            >
              <div className="flex-1 flex flex-col h-full overflow-hidden">
                <MarkdownEditor
                  ref={markdownEditorRef}
                  note={currentDocumentNote}
                  settings={settings}
                  theme={theme}
                  onChange={(newContent, explicitId) =>
                    onContentChange(newContent, explicitId || currentDocumentNote.id)
                  }
                  onSave={handleSaveToDisk}
                  isDesktop={true}
                  onHistoryChange={setEditorHistory}
                  onScrollRatioChange={handleEditorScrollRatio}
                  allNotes={notes}
                  onNavigateNote={onSelectNote}
                  onWikiLinkClick={onWikiLinkClick}
                  onViewTagInFiles={handleDesktopViewTagInFiles}
                  onRenameTag={onRenameTag}
                  onRemoveTag={onRemoveTag}
                  onNotify={onNotify}
                  openDailyAtToday={activeTab === 'daily-notes'}
                />
              </div>
              <div className="flex-1 flex flex-col h-full overflow-hidden">
                <MarkdownPreview
                  note={currentDocumentNote}
                  theme={theme}
                  settings={settings}
                  fontSize={settings.fontSize}
                  fontFamily={settings.fontFamily}
                  onContentChange={(newContent) =>
                    onContentChange(newContent, currentDocumentNote.id)
                  }
                  allNotes={notes}
                  onNavigateNote={onSelectNote}
                  onWikiLinkClick={onWikiLinkClick}
                  onViewTagInFiles={handleDesktopViewTagInFiles}
                  scrollContainerRef={previewScrollRef}
                  onScroll={handlePreviewScroll}
                  openDailyAtToday={activeTab === 'daily-notes'}
                />
              </div>
            </div>
          ) : previewMode ? (
            <MarkdownPreview
              note={currentDocumentNote}
              theme={theme}
              settings={settings}
              fontSize={settings.fontSize}
              fontFamily={settings.fontFamily}
              onContentChange={(newContent) => onContentChange(newContent, currentDocumentNote.id)}
              allNotes={notes}
              onNavigateNote={onSelectNote}
              onWikiLinkClick={onWikiLinkClick}
              onViewTagInFiles={handleDesktopViewTagInFiles}
              openDailyAtToday={activeTab === 'daily-notes'}
            />
          ) : (
            <MarkdownEditor
              ref={markdownEditorRef}
              note={currentDocumentNote}
              settings={settings}
              theme={theme}
              onChange={(newContent, explicitId) =>
                onContentChange(newContent, explicitId || currentDocumentNote.id)
              }
              onSave={handleSaveToDisk}
              isDesktop={true}
              onHistoryChange={setEditorHistory}
              allNotes={notes}
              onNavigateNote={onSelectNote}
              onWikiLinkClick={onWikiLinkClick}
              onViewTagInFiles={handleDesktopViewTagInFiles}
              onRenameTag={onRenameTag}
              onRemoveTag={onRemoveTag}
              onNotify={onNotify}
              openDailyAtToday={activeTab === 'daily-notes'}
            />
          )}
        </main>
      </div>

      {/* File Info Modal */}
      <FileInfoModal
        isOpen={isFileInfoOpen}
        onClose={() => setIsFileInfoOpen(false)}
        note={currentDocumentNote}
        settings={settings}
        theme={theme}
      />

      {/* Standalone HTML & Print/PDF Export Modal */}
      <ExportModal
        isOpen={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
        note={currentDocumentNote}
        theme={theme}
        allNotes={notes}
        settings={settings}
      />

      {/* Daily Notes Task Rollover & Ignore Modal */}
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
          if (!previewMode || splitPreview) {
            requestAnimationFrame(() => {
              markdownEditorRef.current?.scrollToLine(lineIndex, { focus: true });
            });
          } else {
            pendingRolloverJumpLineRef.current = lineIndex;
            onTogglePreviewMode();
          }
        }}
        onOpenRolloverSettings={() => {
          setPendingSettingsCategory('dailyNotes');
          onTabChange('settings');
        }}
      />

      {/* Global Tag Rename / Delete Confirmation Modal */}
      <TagActionModal
        action={tagActionModal}
        theme={theme}
        onConfirmRename={(oldTag, newTag) => onRenameTag?.(oldTag, newTag)}
        onConfirmDelete={(tag) => onRemoveTag?.(tag)}
        onClose={() => setTagActionModal(null)}
      />
    </div>
  );
};
