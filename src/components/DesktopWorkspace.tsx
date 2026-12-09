import React, {
  Suspense,
  lazy,
  useState,
  useMemo,
  useRef,
  useEffect,
  useCallback,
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
  Download,
  Plus,
  Bookmark,
  Trash2,
  Search,
  Smartphone,
  ChevronLeft,
  ChevronRight,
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
  AlertTriangle,
  CheckCircle2,
  Palette,
  Clock,
  Link2,
  LayoutTemplate,
  Paperclip,
  Camera,
  Keyboard,
} from 'lucide-react';
import { getPrimaryShortcutDisplay, getShortcutTooltip } from '../utils/keyboardShortcuts';
import { NoteFile, AppSettings, ThemeDefinition, AppTab, AutoSaveStatus } from '../types';
import { generateFormattedFilename } from '../utils/filenameFormatter';
import { normalizeFolderPath } from '../utils/filePaths';
import { isClosedTodoLine } from '../utils/todoStatus';
import { extractDailyDateHeadings } from '../utils/dailyNotes';
import { useTodoFilterController } from '../hooks/useTodoFilterController';
import {
  scrollPreviewHeadingIntoView,
  useWorkspaceDocumentContext,
} from '../hooks/useWorkspaceDocumentContext';
import {
  buildWorkspaceTagIndex,
  doesNoteMatchTag,
  getTagAffectedNoteCount,
} from '../utils/markdownTags';
import type { MarkdownEditorHandle } from './MarkdownEditor';
import type { TodoViewHandle } from './TodoView';
import { AutoSaveIndicator } from './AutoSaveIndicator';
import { ErrorBoundary } from './ErrorBoundary';
import { StorageService } from '../services/storageService';
import { TableOfContentsDropdown, TocHeadingItem } from './TableOfContentsDropdown';
import { TodoFilterDropdown } from './TodoFilterDropdown';
import type { TagActionState } from './TagActionModal';
import { BrandMark } from './BrandMark';
import { EmptyEditorState } from './EmptyEditorState';
import { WorkspaceDirectoryState } from '../services/directoryStorageService';

const MarkdownEditor = lazy(() =>
  import('./MarkdownEditor').then((m) => ({ default: m.MarkdownEditor }))
);
const MarkdownPreview = lazy(() =>
  import('./MarkdownPreview').then((m) => ({ default: m.MarkdownPreview }))
);
const TodoView = lazy(() => import('./TodoView').then((m) => ({ default: m.TodoView })));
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

interface DesktopWorkspaceProps {
  notes: NoteFile[];
  activeNote: NoteFile;
  activeTab: AppTab;
  previewMode: boolean;
  splitPreview: boolean;
  settings: AppSettings;
  theme: ThemeDefinition;
  isSyncing: boolean;
  openTabIds?: string[];
  onCloseOpenTab?: (noteId: string) => void;
  onOpenQuickSwitcher?: () => void;
  onOpenKeyboardShortcuts?: () => void;
  onRegisterBackHandler?: (handler: (() => boolean) | null) => void;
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
  onCreateNotesBatch?: (items: Array<{ name: string; content: string; path?: string }>) => void;
  onOpenVersionHistory?: (noteId?: string) => void;
  onCaptureSnapshotNow?: (note: NoteFile) => void;
  onOpenLinkHealth?: () => void;
  brokenLinkCount?: number;
  onAssetsUpdated?: () => void;
  pendingTemplateTrigger?: number;
  onConsumeTemplateTrigger?: () => void;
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
  onToggleSplitPreview,
  onTogglePreviewMode,
  onSwitchToAndroidMode,
  onArchiveDoneTasks,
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
  onOpenVersionHistory,
  onCaptureSnapshotNow,
  onOpenLinkHealth,
  brokenLinkCount = 0,
  onAssetsUpdated,
  pendingTemplateTrigger,
  onConsumeTemplateTrigger,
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

  const [isTocOpen, setIsTocOpen] = useState(false);
  const [isTodoFilterOpen, setIsTodoFilterOpen] = useState(false);
  const {
    todoFilter,
    setTodoFilter,
    activeTodoFilterCount,
    handleToggleShowHidden,
    resetTodoFilter,
  } = useTodoFilterController(settings, onUpdateSettings);
  const [showOverflowMenu, setShowOverflowMenu] = useState(false);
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

  const handleOpenCalendarImport = useCallback((initialIso?: string) => {
    setCalendarImportInitialDate(initialIso);
    setIsCalendarImportModalOpen(true);
  }, []);

  // Document metrics for status line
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
        label: 'Markdown',
        summary: `${words}w · ${lines}L`,
      };
    }
    if (activeTab === 'files') {
      return { label: 'Notebook', summary: `${notes.length} files` };
    }
    return { label: 'Settings', summary: `${notes.length} files` };
  }, [currentDocumentNote?.content, isTodoOrDone, isMarkdownOrDaily, activeTab, notes.length]);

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
  const pendingDeferredJumpRef = useRef<{ noteId: string; lineIndex: number } | null>(null);
  const childBackHandlerRef = useRef<(() => boolean) | null>(null);
  const [hasChildBackLayer, setHasChildBackLayer] = useState(false);

  const registerChildBackHandler = useCallback((handler: (() => boolean) | null) => {
    childBackHandlerRef.current = handler;
    setHasChildBackLayer(Boolean(handler));
  }, []);

  useEffect(() => {
    return () => {
      if (scrollTimeoutRef.current) clearTimeout(scrollTimeoutRef.current);
      if (previewScrollRafRef.current !== null) cancelAnimationFrame(previewScrollRafRef.current);
      if (editorScrollRafRef.current !== null) cancelAnimationFrame(editorScrollRafRef.current);
    };
  }, []);

  // Register transient layer dismissal for Escape/Back handling
  useEffect(() => {
    if (!onRegisterBackHandler) return;
    const handler = () => {
      if (tagActionModal) {
        setTagActionModal(null);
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
      Boolean(tagActionModal) ||
      isRolloverModalOpen ||
      isCalendarImportModalOpen ||
      isExportModalOpen ||
      isFileInfoOpen ||
      showOverflowMenu ||
      isTocOpen ||
      isTodoFilterOpen ||
      hasChildBackLayer;
    onRegisterBackHandler(hasOpenLayer ? handler : null);
    return () => onRegisterBackHandler(null);
  }, [
    onRegisterBackHandler,
    tagActionModal,
    isRolloverModalOpen,
    isCalendarImportModalOpen,
    isExportModalOpen,
    isFileInfoOpen,
    showOverflowMenu,
    isTocOpen,
    isTodoFilterOpen,
    hasChildBackLayer,
  ]);

  // Complete a deferred line jump once Editor mounts after switching out of Preview-only mode
  useEffect(() => {
    if ((previewMode && !splitPreview) || (activeTab !== 'daily-notes' && activeTab !== 'editor')) {
      return;
    }
    const target = pendingDeferredJumpRef.current;
    if (!target) return;
    if (target.noteId !== currentDocumentNote.id) return;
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
  }, [previewMode, splitPreview, activeTab, currentDocumentNote.id]);

  // Open Insert Template modal when requested from Command Palette
  useEffect(() => {
    if (!pendingTemplateTrigger) return;
    if (!isMarkdownOrDaily) return;
    if (previewMode && !splitPreview) return;
    const raf = requestAnimationFrame(() => {
      markdownEditorRef.current?.openInsertTemplate();
      onConsumeTemplateTrigger?.();
    });
    return () => cancelAnimationFrame(raf);
  }, [
    pendingTemplateTrigger,
    isMarkdownOrDaily,
    previewMode,
    splitPreview,
    onConsumeTemplateTrigger,
  ]);

  // Handle deep-link line jump from Quick Switcher, Daily Reminder tap, or Settings reminder list
  useEffect(() => {
    if (!pendingNoteLineJump) return;
    const { noteId, lineIndex } = pendingNoteLineJump;

    if (activeTab === 'todo' || activeTab === 'done') {
      if (activeTodoDocument.id !== noteId) return;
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
    if (currentDocumentNote.id !== noteId) return;

    if (!previewMode || splitPreview) {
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
      onTogglePreviewMode();
    }
  }, [
    pendingNoteLineJump,
    activeTab,
    activeTodoDocument.id,
    currentDocumentNote.id,
    previewMode,
    splitPreview,
    onConsumeNoteLineJump,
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
    setCursorPos({ line: 1, col: 1 });
    if (!isMarkdownOrDaily) {
      setLintCount(0);
    }
  }, [activeTab, activeNote.id, isMarkdownOrDaily]);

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
    scrollPreviewHeadingIntoView(item.text);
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

  const handleCreateNewDoc = () => {
    const filename = generateFormattedFilename(
      settings.newNoteFilenameFormat || 'YYYY-MM-DD_HH-mm',
      settings.newNoteFileExtension || '.md'
    );
    const title = filename.replace(/\.[^/.]+$/, '');
    onCreateNote(filename, `# ${title}\n`);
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
      {/* Atom / Brackets Slim Top Workbench Bar (h-9 = 36px) */}
      <header
        className="h-9 px-2 flex items-center justify-between border-b shrink-0 select-none"
        style={{
          backgroundColor: theme.bgSurface,
          borderColor: theme.border,
        }}
      >
        {/* Left: Sidebar toggle, active document / TOC / Filter trigger, Quick Switcher */}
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

          {(isTodoOrDone || (isMarkdownOrDaily && (!previewMode || splitPreview))) && (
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
          ) : isMarkdownOrDaily ? (
            <button
              type="button"
              onClick={onToggleSplitPreview}
              className="h-6 w-6 rounded-[2px] flex items-center justify-center transition-colors cursor-pointer hover:bg-black/10 dark:hover:bg-white/10"
              style={{
                backgroundColor: splitPreview ? theme.accentTonal : 'transparent',
                color: splitPreview ? theme.accent : theme.textPrimary,
              }}
              title={getShortcutTooltip('splitPreview', 'Toggle Live Side-by-Side Preview')}
              aria-label="Toggle Preview"
            >
              {splitPreview ? <Columns size={13} /> : <Eye size={13} />}
            </button>
          ) : null}

          {(isTodoOrDone || isMarkdownOrDaily || activeTab === 'files') && (
            <button
              type="button"
              onClick={handleTopBarFindClick}
              className="h-6 w-6 rounded-[2px] flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
              style={{
                color: theme.textPrimary,
              }}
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

          {/* Ellipses overflow menu */}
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
              <div
                className="absolute right-0 top-8 w-52 rounded-[2px] py-1 border z-50 text-xs font-medium"
                style={{
                  backgroundColor: theme.bgSurface,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    setShowOverflowMenu(false);
                    setIsFileInfoOpen(true);
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-black/5 dark:hover:bg-white/5 flex items-center gap-2 cursor-pointer"
                >
                  <Info size={14} />
                  <span>File Info</span>
                </button>

                {onOpenVersionHistory && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowOverflowMenu(false);
                      onOpenVersionHistory(currentDocumentNote.id);
                    }}
                    className="w-full text-left px-3 py-1.5 hover:bg-black/5 dark:hover:bg-white/5 flex items-center gap-2 cursor-pointer"
                  >
                    <Clock size={14} />
                    <span>Version Snapshots</span>
                  </button>
                )}

                {onCaptureSnapshotNow && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowOverflowMenu(false);
                      onCaptureSnapshotNow(currentDocumentNote);
                    }}
                    className="w-full text-left px-3 py-1.5 hover:bg-black/5 dark:hover:bg-white/5 flex items-center gap-2 cursor-pointer"
                  >
                    <Camera size={14} />
                    <span>Save Snapshot Now</span>
                  </button>
                )}

                {onOpenLinkHealth && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowOverflowMenu(false);
                      onOpenLinkHealth();
                    }}
                    className="w-full text-left px-3 py-1.5 hover:bg-black/5 dark:hover:bg-white/5 flex items-center justify-between gap-2 cursor-pointer"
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

                {isMarkdownOrDaily && (!previewMode || splitPreview) && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setShowOverflowMenu(false);
                        markdownEditorRef.current?.openInsertTemplate();
                      }}
                      className="w-full text-left px-3 py-1.5 hover:bg-black/5 dark:hover:bg-white/5 flex items-center gap-2 cursor-pointer"
                    >
                      <LayoutTemplate size={14} />
                      <span>Insert Template</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowOverflowMenu(false);
                        markdownEditorRef.current?.openAssetAttach();
                      }}
                      className="w-full text-left px-3 py-1.5 hover:bg-black/5 dark:hover:bg-white/5 flex items-center gap-2 cursor-pointer"
                    >
                      <Paperclip size={14} />
                      <span>Attach Local Asset</span>
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setShowOverflowMenu(false);
                    setIsExportModalOpen(true);
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-black/5 dark:hover:bg-white/5 flex items-center gap-2 cursor-pointer"
                >
                  <FileDown size={14} />
                  <span>Export (HTML / PDF)</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowOverflowMenu(false);
                    onOpenDiskFile();
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-black/5 dark:hover:bg-white/5 flex items-center gap-2 cursor-pointer"
                >
                  <FolderOpen size={14} />
                  <span>Open from Local Disk</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowOverflowMenu(false);
                    handleSaveToDisk();
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-black/5 dark:hover:bg-white/5 flex items-center gap-2 cursor-pointer"
                >
                  <Download size={14} />
                  <span>Save to Disk</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowOverflowMenu(false);
                    onSwitchToAndroidMode();
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-black/5 dark:hover:bg-white/5 flex items-center gap-2 cursor-pointer"
                >
                  <Smartphone size={14} />
                  <span>Android View</span>
                </button>

                {onOpenKeyboardShortcuts && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowOverflowMenu(false);
                      onOpenKeyboardShortcuts();
                    }}
                    className="w-full text-left px-3 py-1.5 hover:bg-black/5 dark:hover:bg-white/5 flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Keyboard size={14} />
                      <span>Keyboard Shortcuts</span>
                    </span>
                    <span className="text-[10px] opacity-60 font-mono">
                      {getPrimaryShortcutDisplay('keyboardShortcuts')}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setShowOverflowMenu(false);
                    onTabChange('settings');
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-black/5 dark:hover:bg-white/5 flex items-center gap-2 cursor-pointer"
                >
                  <Settings size={14} />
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
        topClassName="top-9"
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
        topClassName="top-9"
      />

      {/* Main Workbench Area: Tree Sidebar + Open Tabs + Editor/Split Preview */}
      <div className="flex-1 flex overflow-hidden min-h-0">
        {/* Left Pane: Atom & Brackets Tree Sidebar */}
        <aside
          className={`w-64 border-r flex flex-col shrink-0 select-none ${
            sidebarCollapsed ? 'hidden' : 'flex'
          }`}
          style={{
            backgroundColor: theme.bgSurface,
            borderColor: theme.border,
          }}
        >
          {/* Workbench Brand Header */}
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

          {/* Quick Hub Rows */}
          <div className="py-1 border-b text-xs font-medium" style={{ borderColor: theme.border }}>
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

          {/* Local Disk & Cloud Sync Actions */}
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

          {/* Brackets-style Working Files List */}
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

          {/* Search Notes / Tags Input */}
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

          {/* Tree | Tags Flat Mode Tabs */}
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

          {/* Active Tag Filter Banner */}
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

          {/* Folder Tree or Tags Index */}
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
          {/* Atom-Style Open Document Tab Strip */}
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
            {activeTab === 'settings' ? (
              <ErrorBoundary
                theme={theme}
                compact
                resetKey={activeTab}
                title="Settings panel failed to load"
                description="Switch back to your notes or reload to recover."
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
                description="Your todo.txt file was not modified. Reload the pane to continue."
              >
                <Suspense
                  fallback={
                    <div className="flex-1 min-h-0" style={{ backgroundColor: theme.bgCanvas }} />
                  }
                >
                  <TodoView
                    ref={todoEditorRef}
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
                    onHistoryChange={setEditorHistory}
                    onCursorChange={setCursorPos}
                    onRegisterBackHandler={registerChildBackHandler}
                  />
                </Suspense>
              </ErrorBoundary>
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
                </Suspense>
              </ErrorBoundary>
            ) : notes.length === 0 ? (
              <EmptyEditorState
                theme={theme}
                onCreateNewNote={handleCreateNewDoc}
                onOpenDailyNotes={() => onTabChange('daily-notes')}
                onOpenDiskFile={onOpenDiskFile}
                onOpenCloudModal={onOpenCloudModal}
              />
            ) : splitPreview ? (
              <div
                className="flex-1 flex divide-x overflow-hidden"
                style={{ borderColor: theme.border }}
              >
                <div className="flex-1 flex flex-col h-full overflow-hidden">
                  <ErrorBoundary
                    theme={theme}
                    compact
                    resetKey={`editor-${currentDocumentNote.id}`}
                    title="Editor encountered an error"
                  >
                    <Suspense
                      fallback={
                        <div
                          className="flex-1 min-h-0"
                          style={{ backgroundColor: theme.bgCanvas }}
                        />
                      }
                    >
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
                        onCursorChange={setCursorPos}
                        onLintCountChange={setLintCount}
                        onScrollRatioChange={handleEditorScrollRatio}
                        allNotes={notes}
                        onNavigateNote={onSelectNote}
                        onWikiLinkClick={onWikiLinkClick}
                        onViewTagInFiles={handleDesktopViewTagInFiles}
                        onRenameTag={onRenameTag}
                        onRemoveTag={onRemoveTag}
                        onNotify={onNotify}
                        onAssetsUpdated={onAssetsUpdated}
                        openDailyAtToday={activeTab === 'daily-notes'}
                        onRegisterBackHandler={registerChildBackHandler}
                        onOpenCalendarImport={handleOpenCalendarImport}
                        onCommitSelectionToTodo={onCommitSelectionToTodo}
                      />
                    </Suspense>
                  </ErrorBoundary>
                </div>
                <div className="flex-1 flex flex-col h-full overflow-hidden">
                  <ErrorBoundary
                    theme={theme}
                    compact
                    resetKey={`preview-${currentDocumentNote.id}`}
                    title="Preview failed to render"
                    description="You can continue editing the plain-text source on the left."
                  >
                    <Suspense
                      fallback={
                        <div
                          className="flex-1 min-h-0"
                          style={{ backgroundColor: theme.bgCanvas }}
                        />
                      }
                    >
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
                    </Suspense>
                  </ErrorBoundary>
                </div>
              </div>
            ) : previewMode ? (
              <ErrorBoundary
                theme={theme}
                compact
                resetKey={`preview-only-${currentDocumentNote.id}`}
                title="Preview failed to render"
                description="Switch to the source editor to edit this document safely."
                actionLabel="Switch to Source Editor"
                onAction={onTogglePreviewMode}
              >
                <Suspense
                  fallback={
                    <div className="flex-1 min-h-0" style={{ backgroundColor: theme.bgCanvas }} />
                  }
                >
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
                    openDailyAtToday={activeTab === 'daily-notes'}
                  />
                </Suspense>
              </ErrorBoundary>
            ) : (
              <ErrorBoundary
                theme={theme}
                compact
                resetKey={`editor-only-${currentDocumentNote.id}`}
                title="Editor encountered an error"
              >
                <Suspense
                  fallback={
                    <div className="flex-1 min-h-0" style={{ backgroundColor: theme.bgCanvas }} />
                  }
                >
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
                    onCursorChange={setCursorPos}
                    onLintCountChange={setLintCount}
                    allNotes={notes}
                    onNavigateNote={onSelectNote}
                    onWikiLinkClick={onWikiLinkClick}
                    onViewTagInFiles={handleDesktopViewTagInFiles}
                    onRenameTag={onRenameTag}
                    onRemoveTag={onRemoveTag}
                    onNotify={onNotify}
                    onAssetsUpdated={onAssetsUpdated}
                    openDailyAtToday={activeTab === 'daily-notes'}
                    onRegisterBackHandler={registerChildBackHandler}
                    onOpenCalendarImport={handleOpenCalendarImport}
                    onCommitSelectionToTodo={onCommitSelectionToTodo}
                  />
                </Suspense>
              </ErrorBoundary>
            )}
          </main>
        </div>
      </div>

      {/* Slim Atom-Style Desktop Status Line (24px = h-6) */}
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
          {(isTodoOrDone || (isMarkdownOrDaily && (!previewMode || splitPreview))) && (
            <span className="font-mono tabular-nums">
              Ln {cursorPos.line}, Col {cursorPos.col}
            </span>
          )}
          <span className="hidden sm:inline tabular-nums">{statusMetrics.summary}</span>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {onOpenLinkHealth && (
            <button
              type="button"
              onClick={onOpenLinkHealth}
              className="flex items-center gap-1 hover:opacity-100 cursor-pointer"
              style={{ color: brokenLinkCount > 0 ? '#f59e0b' : theme.textSecondary }}
              title="Open Offline Link Integrity Checker"
            >
              <Link2 size={11} />
              <span>{brokenLinkCount > 0 ? `Links: ${brokenLinkCount}` : 'Links'}</span>
            </button>
          )}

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
            settings.enableMarkdownLint !== false &&
            (!previewMode || splitPreview) && (
              <button
                type="button"
                onClick={() => markdownEditorRef.current?.toggleIssuesPanel()}
                className="flex items-center gap-1 hover:opacity-100 cursor-pointer"
                style={{ color: lintCount > 0 ? '#f59e0b' : theme.textSecondary }}
                title="Toggle markdownlint issues drawer"
              >
                {lintCount > 0 ? <AlertTriangle size={11} /> : <CheckCircle2 size={11} />}
                <span>Lint: {lintCount}</span>
              </button>
            )}

          {isMarkdownOrDaily && (
            <button
              type="button"
              onClick={() => {
                if (splitPreview) {
                  onToggleSplitPreview();
                } else {
                  onTogglePreviewMode();
                }
              }}
              className="hover:opacity-100 cursor-pointer"
              style={{ color: splitPreview || previewMode ? theme.accent : theme.textSecondary }}
              title={
                splitPreview
                  ? getShortcutTooltip('splitPreview', 'Toggle Split / Single Editor')
                  : getShortcutTooltip('togglePreview', 'Toggle Reading Preview')
              }
            >
              {splitPreview ? 'Split' : previewMode ? 'Preview' : 'Source'}
            </button>
          )}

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
            onJumpToLine={(lineIndex) => {
              if (!previewMode || splitPreview) {
                requestAnimationFrame(() => {
                  markdownEditorRef.current?.scrollToLine(lineIndex, { focus: true });
                });
              } else {
                pendingDeferredJumpRef.current = { noteId: dailyNote.id, lineIndex };
                onTogglePreviewMode();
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
              if (!previewMode || splitPreview) {
                requestAnimationFrame(() => {
                  markdownEditorRef.current?.scrollToLine(lineIndex);
                });
              } else {
                pendingDeferredJumpRef.current = { noteId: dailyNote.id, lineIndex };
                onTogglePreviewMode();
              }
            }}
            onOpenCalendarSettings={() => {
              setPendingSettingsCategory('dailyCalendar');
              onTabChange('settings');
            }}
          />
        </Suspense>
      )}

      {/* Global Tag Rename / Delete Confirmation Modal */}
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
