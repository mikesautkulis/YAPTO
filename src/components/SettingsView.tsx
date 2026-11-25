import React, { useState } from 'react';
import {
  Settings,
  AlignLeft,
  Calendar,
  Clock,
  Palette,
  Cloud,
  Download,
  RotateCcw,
  Sparkles,
  Check,
  MousePointer,
  Space,
  AppWindow,
  Sliders,
  ChevronUp,
  ChevronDown,
  Eye,
  EyeOff,
  Edit3,
  Bold,
  Italic,
  Strikethrough,
  CheckSquare,
  List,
  ListOrdered,
  Code,
  FileCode2,
  Quote,
  Link as LinkIcon,
  Table as TableIcon,
  Minus,
  Indent,
  Outdent,
  Star,
  Hourglass,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Archive,
  FilePlus,
  Folder,
  Plus,
  X,
  Repeat,
  Info,
  Ban,
  Upload,
  AlertTriangle,
  Hash,
  WrapText,
  Wrench,
  FileCheck2,
  History,
  Bell,
  BellOff,
  RotateCw,
  Smartphone,
  ExternalLink,
  FolderSync,
  RefreshCw,
} from 'lucide-react';
import { BrandMark } from './BrandMark';
import { PWAInstallButton } from './PWAInstallButton';
import { usePWAInstall } from '../hooks/usePWAInstall';
import {
  detectNotificationInlineReplySupport,
  isEmbeddedPreviewFrame,
  isNotificationQuickAddSupported,
  getNotificationPermissionState,
  resolveNotificationQuickAddStatus,
  enableAndPinQuickAddNotification,
  retryEnableAndPinQuickAddNotification,
  pinQuickAddNotification,
  dismissQuickAddNotification,
} from '../utils/notificationQuickAdd';
import { isNativeAndroidRuntime } from '../services/yaptoNativeBridge';
import { WorkspaceDirectoryState } from '../services/directoryStorageService';
import {
  AppSettings,
  ThemeDefinition,
  NoteFile,
  MarkdownHelperActionId,
  TodoHelperActionId,
  BottomNavActionId,
  HelperBarItemConfig,
  DailyNotesStarterMode,
} from '../types';
import { FontSizeSelector } from './FontSizeSelector';
import { SortableActionList } from './SortableActionList';
import {
  NEW_NOTE_FILENAME_FORMAT_OPTIONS,
  getFilenameFormatExample,
  generateFormattedFilename,
} from '../utils/filenameFormatter';
import { DATE_PRESETS, TIME_PRESETS, buildDailyNoteHeader } from '../utils/dateFormatter';
import { DAILY_TEMPLATE_PRESETS, buildDailyTemplateBody } from '../utils/dailyNotes';
import {
  DEFAULT_ROLLOVER_CHECKBOX_STATES,
  MarkdownCheckboxMarker,
  ROLLOVER_CONFIGURABLE_CHECKBOX_STATES,
  getCheckboxIconSvg,
  getEffectiveRolloverMarkerSet,
} from '../utils/markdownCheckboxes';
import {
  StorageService,
  DEFAULT_MARKDOWN_HELPER_BAR,
  DEFAULT_TODO_HELPER_BAR,
  DEFAULT_BOTTOM_NAV_BAR,
} from '../services/storageService';
import { exportAllNotesZip } from '../utils/exportUtils';
import {
  parseBackupFile,
  applyBackupRestore,
  formatBackupFoldersPreview,
  ParsedBackupPreview,
  BackupRestoreMode,
} from '../utils/backupImport';

const MARKDOWN_ACTION_INFO: Record<
  MarkdownHelperActionId,
  { label: string; desc: string; icon: React.ReactNode }
> = {
  bold: { label: 'Bold', desc: 'Wrap selection in **bold**', icon: <Bold size={15} /> },
  italic: { label: 'Italic', desc: 'Wrap selection in _italic_', icon: <Italic size={15} /> },
  strikethrough: {
    label: 'Strikethrough',
    desc: 'Wrap selection in ~~strikethrough~~',
    icon: <Strikethrough size={15} />,
  },
  h1: {
    label: 'Heading 1 (H1)',
    desc: 'Format line as # Heading 1',
    icon: <span className="font-bold text-xs font-mono">H1</span>,
  },
  h2: {
    label: 'Heading 2 (H2)',
    desc: 'Format line as ## Heading 2',
    icon: <span className="font-bold text-xs font-mono">H2</span>,
  },
  h3: {
    label: 'Heading 3 (H3)',
    desc: 'Format line as ### Heading 3',
    icon: <span className="font-bold text-xs font-mono">H3</span>,
  },
  h4: {
    label: 'Heading 4 (H4)',
    desc: 'Format line as #### Heading 4',
    icon: <span className="font-bold text-xs font-mono">H4</span>,
  },
  h5: {
    label: 'Heading 5 (H5)',
    desc: 'Format line as ##### Heading 5',
    icon: <span className="font-bold text-xs font-mono">H5</span>,
  },
  h6: {
    label: 'Heading 6 (H6)',
    desc: 'Format line as ###### Heading 6',
    icon: <span className="font-bold text-xs font-mono">H6</span>,
  },
  checklist: {
    label: 'Checklist Task',
    desc: 'Toggle checklist item (- [ ])',
    icon: <CheckSquare size={15} />,
  },
  bulletList: {
    label: 'Bullet List',
    desc: 'Toggle bullet list item (- )',
    icon: <List size={15} />,
  },
  numberedList: {
    label: 'Numbered List',
    desc: 'Toggle numbered list (1. )',
    icon: <ListOrdered size={15} />,
  },
  quote: { label: 'Blockquote', desc: 'Toggle blockquote (> )', icon: <Quote size={15} /> },
  code: { label: 'Inline Code', desc: 'Wrap selection in `code`', icon: <Code size={15} /> },
  codeBlock: {
    label: 'Fenced Code Block',
    desc: 'Insert ``` fenced code block ```',
    icon: <FileCode2 size={15} />,
  },
  link: { label: 'Hyperlink', desc: 'Insert link [title](url)', icon: <LinkIcon size={15} /> },
  wikiLink: {
    label: 'Wiki-Link',
    desc: 'Insert bi-directional wiki-link [[Note Name]]',
    icon: <span className="text-xs font-mono font-bold">[[ ]]</span>,
  },
  hashtag: {
    label: 'Tag Picker (#)',
    desc: 'Insert or manage #tags across notes',
    icon: <Hash size={15} />,
  },
  table: {
    label: 'Table Template',
    desc: 'Insert markdown table structure',
    icon: <TableIcon size={15} />,
  },
  horizontalRule: {
    label: 'Horizontal Rule',
    desc: 'Insert divider line (---)',
    icon: <Minus size={15} />,
  },
  indent: {
    label: 'Indent Line',
    desc: 'Add indentation to current line',
    icon: <Indent size={15} />,
  },
  outdent: {
    label: 'Outdent Line',
    desc: 'Remove indentation from line',
    icon: <Outdent size={15} />,
  },
  dailyHeader: {
    label: 'Date Picker',
    desc: 'Select from calendar or type, formatted in settings',
    icon: <Calendar size={15} />,
  },
  timestamp: {
    label: 'Time Picker',
    desc: 'Select from clock face or type, formatted in settings',
    icon: <Clock size={15} />,
  },
  format: {
    label: 'Format (Prettier)',
    desc: 'Format Markdown note with Prettier (Ctrl+Shift+F)',
    icon: <WrapText size={15} />,
  },
  fix: {
    label: 'Fix (markdownlint)',
    desc: 'Auto-fix fixable markdownlint violations in note',
    icon: <Wrench size={15} />,
  },
};

const TODO_ACTION_INFO: Record<
  TodoHelperActionId,
  { label: string; desc: string; icon: React.ReactNode }
> = {
  toggleDone: {
    label: 'Toggle Done',
    desc: 'Toggle done (x) & sort to bottom',
    icon: <Check size={15} />,
  },
  cancel: {
    label: "Cancel / Won't Do",
    desc: 'Mark status:cancelled (x) without recurring',
    icon: <Ban size={15} className="text-rose-400" />,
  },
  priority: {
    label: 'Priority (Star)',
    desc: 'Set or clear task priority (A-Z)',
    icon: <Star size={15} className="text-amber-400 fill-amber-400/20" />,
  },
  creationDate: {
    label: 'Creation Date',
    desc: 'Insert or update task creation date',
    icon: <Calendar size={15} className="text-blue-400" />,
  },
  dueDate: {
    label: 'Due Date',
    desc: 'Insert due:YYYY-MM-DD picker',
    icon: <Clock size={15} className="text-amber-400" />,
  },
  thresholdDate: {
    label: 'Threshold Date',
    desc: 'Insert t:YYYY-MM-DD picker',
    icon: <Hourglass size={15} className="text-purple-400" />,
  },
  recurrence: {
    label: 'Recurrence (rec:)',
    desc: 'Set repeat interval (daily, weekly, monthly)',
    icon: <Repeat size={15} className="text-indigo-400" />,
  },
  toggleHidden: {
    label: 'Hidden (h:1)',
    desc: 'Mark or unmark task as hidden (h:1)',
    icon: <EyeOff size={15} className="text-slate-400" />,
  },
  project: {
    label: 'Project (+)',
    desc: 'Insert +project tag or autocomplete',
    icon: <span className="font-mono font-bold text-emerald-400 text-sm leading-none">+</span>,
  },
  context: {
    label: 'Context (@)',
    desc: 'Insert @context tag or autocomplete',
    icon: <span className="font-mono font-bold text-sky-400 text-sm leading-none">@</span>,
  },
  moveUp: { label: 'Move Line Up', desc: 'Move current task line up', icon: <ArrowUp size={15} /> },
  moveDown: {
    label: 'Move Line Down',
    desc: 'Move current task line down',
    icon: <ArrowDown size={15} />,
  },
  sort: {
    label: 'Sort Tasks',
    desc: 'Sort by priority, date, or text',
    icon: <ArrowUpDown size={15} />,
  },
  archive: {
    label: 'Archive to done.txt',
    desc: 'Archive completed tasks',
    icon: <Archive size={15} className="text-emerald-400" />,
  },
};

const BOTTOM_NAV_ACTION_INFO: Record<
  BottomNavActionId,
  { label: string; desc: string; icon: React.ReactNode }
> = {
  todo: {
    label: 'ToDo',
    desc: 'Active tasks workspace (todo.txt)',
    icon: <CheckSquare size={15} />,
  },
  done: {
    label: 'Done',
    desc: 'Completed task archive (done.txt)',
    icon: <History size={15} />,
  },
  'daily-notes': {
    label: 'Daily Notes',
    desc: 'Daily journal and date entries',
    icon: <Calendar size={15} />,
  },
  files: {
    label: 'Notebook / Files',
    desc: 'Browse folders, notes, and #tags',
    icon: <Folder size={15} />,
  },
  quickAdd: {
    label: 'Quick Add (+)',
    desc: 'Open quick capture bar for current document',
    icon: <Plus size={15} />,
  },
};

interface CollapsibleCardProps {
  id: string;
  title: string;
  summary: string;
  icon: React.ReactNode;
  isOpen: boolean;
  onToggle: (id: string) => void;
  theme: ThemeDefinition;
  children: React.ReactNode;
}

const CollapsibleCard: React.FC<CollapsibleCardProps> = ({
  id,
  title,
  summary,
  icon,
  isOpen,
  onToggle,
  theme,
  children,
}) => {
  return (
    <div
      id={`settings-category-${id}`}
      className="rounded-3xl border overflow-hidden transition-all shadow-xs"
      style={{ backgroundColor: theme.bgSurface, borderColor: theme.border }}
    >
      <button
        type="button"
        onClick={() => onToggle(id)}
        className="w-full p-4 flex items-center justify-between text-left cursor-pointer hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
        aria-expanded={isOpen}
      >
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div
            className="w-9 h-9 rounded-2xl flex items-center justify-center shrink-0"
            style={{ backgroundColor: theme.accentTonal, color: theme.accent }}
          >
            {icon}
          </div>
          <div className="min-w-0 flex-1">
            <h3
              className="text-sm font-bold truncate leading-tight"
              style={{ color: theme.textPrimary }}
            >
              {title}
            </h3>
            <p
              className="text-xs truncate opacity-70 mt-0.5"
              style={{ color: theme.textSecondary }}
            >
              {summary}
            </p>
          </div>
        </div>
        <div
          className={`p-1.5 rounded-full transition-transform duration-200 shrink-0 ml-2 ${
            isOpen ? 'rotate-180' : ''
          }`}
          style={{ color: theme.textSecondary }}
        >
          <ChevronDown size={18} />
        </div>
      </button>

      {isOpen && (
        <div
          className="p-4 pt-1 border-t space-y-4 animate-in fade-in duration-150"
          style={{ borderColor: theme.border }}
        >
          {children}
        </div>
      )}
    </div>
  );
};

interface SettingsViewProps {
  settings: AppSettings;
  theme: ThemeDefinition;
  notes: NoteFile[];
  onUpdateSettings: (newSettings: AppSettings) => void;
  onOpenThemeModal: () => void;
  onOpenCloudModal: () => void;
  onOpenSetupGuide?: () => void;
  onRestoreNotes?: (nextNotes: NoteFile[], summaryText: string) => void;
  onOpenNotificationQuickAdd?: () => void;
  onNotify?: (msg: string) => void;
  directoryState?: WorkspaceDirectoryState;
  directoryBusy?: boolean;
  onPickDirectory?: () => void;
  onGrantDirectoryPermission?: () => void;
  onReloadFromDirectory?: () => void;
  onWriteAllToDirectory?: () => void;
  onUnlinkDirectory?: () => void;
  focusCategory?: string | null;
  onConsumeFocusCategory?: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  theme,
  notes,
  onUpdateSettings,
  onOpenThemeModal,
  onOpenCloudModal,
  onOpenSetupGuide,
  onRestoreNotes,
  onOpenNotificationQuickAdd,
  onNotify,
  directoryState,
  directoryBusy = false,
  onPickDirectory,
  onGrantDirectoryPermission,
  onReloadFromDirectory,
  onWriteAllToDirectory,
  onUnlinkDirectory,
  focusCategory,
  onConsumeFocusCategory,
}) => {
  const [helperBarTab, setHelperBarTab] = useState<'markdown' | 'todo' | 'bottomNav'>('markdown');
  const [bottomNavDraft, setBottomNavDraft] = useState<
    HelperBarItemConfig<BottomNavActionId>[] | null
  >(null);
  const [openCategories, setOpenCategories] = useState<Record<string, boolean>>({});

  React.useEffect(() => {
    if (!focusCategory) return;
    setOpenCategories((prev) => ({ ...prev, [focusCategory]: true }));
    const rafId = requestAnimationFrame(() => {
      const target = document.getElementById(`settings-category-${focusCategory}`);
      target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    onConsumeFocusCategory?.();
    return () => cancelAnimationFrame(rafId);
  }, [focusCategory, onConsumeFocusCategory]);
  const restoreInputRef = React.useRef<HTMLInputElement>(null);
  const [restorePreview, setRestorePreview] = useState<ParsedBackupPreview | null>(null);
  const [restoreMode, setRestoreMode] = useState<BackupRestoreMode>('merge');
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [isParsingRestore, setIsParsingRestore] = useState(false);

  const { isInstalled, isInstallable, isIOS } = usePWAInstall();
  const isNativeApk = isNativeAndroidRuntime();
  const [notificationPermission, setNotificationPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() => getNotificationPermissionState());
  const [notificationError, setNotificationError] = useState<string | null>(null);
  const [isNotificationBusy, setIsNotificationBusy] = useState(false);

  React.useEffect(() => {
    let active = true;
    const syncStatus = async () => {
      const resolved = await resolveNotificationQuickAddStatus();
      if (active) {
        setNotificationPermission(resolved.permission);
      }
    };
    void syncStatus();
    const onFocusOrVisible = () => {
      void syncStatus();
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    return () => {
      active = false;
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [isNativeApk]);

  const inEmbeddedFrame = !isNativeApk && isEmbeddedPreviewFrame();
  const inlineReplySupport = detectNotificationInlineReplySupport();
  const standaloneUrl = typeof window !== 'undefined' ? window.location.href : '/';

  const handleToggleNotificationQuickAdd = async () => {
    setNotificationError(null);
    if (settings.notificationQuickAddEnabled && notificationPermission === 'granted') {
      setIsNotificationBusy(true);
      try {
        await dismissQuickAddNotification();
        onUpdateSettings({ ...settings, notificationQuickAddEnabled: false });
        onNotify?.('Persistent Quick Add notification unpinned');
      } finally {
        setIsNotificationBusy(false);
      }
      return;
    }

    setIsNotificationBusy(true);
    try {
      const result = await enableAndPinQuickAddNotification();
      setNotificationPermission(result.permission);
      if (result.ok) {
        onUpdateSettings({ ...settings, notificationQuickAddEnabled: true });
        onNotify?.('Pinned YAPTO Quick Add notification');
      } else {
        setNotificationError(result.error || 'Could not enable notification Quick Add.');
        onUpdateSettings({ ...settings, notificationQuickAddEnabled: false });
      }
    } finally {
      setIsNotificationBusy(false);
    }
  };

  const handleRepinNotification = async () => {
    setNotificationError(null);
    setIsNotificationBusy(true);
    try {
      const result = await pinQuickAddNotification();
      const resolved = await resolveNotificationQuickAddStatus();
      setNotificationPermission(resolved.permission);
      if (result.ok) {
        onNotify?.('Re-pinned Quick Add notification in tray');
      } else {
        setNotificationError(result.error || 'Unable to re-pin notification.');
      }
    } finally {
      setIsNotificationBusy(false);
    }
  };

  const handleRetryNotificationPin = async () => {
    setNotificationError(null);
    setIsNotificationBusy(true);
    try {
      const result = await retryEnableAndPinQuickAddNotification();
      setNotificationPermission(result.permission);
      if (result.ok) {
        onUpdateSettings({ ...settings, notificationQuickAddEnabled: true });
        onNotify?.('Pinned YAPTO Quick Add notification');
      } else {
        setNotificationError(result.error || 'Notification initialization failed.');
        onUpdateSettings({ ...settings, notificationQuickAddEnabled: false });
      }
    } finally {
      setIsNotificationBusy(false);
    }
  };

  const handleBackupFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setRestoreError(null);
    setIsParsingRestore(true);
    try {
      const parsed = await parseBackupFile(file, notes);
      setRestorePreview(parsed);
      setRestoreMode('merge');
    } catch (err: any) {
      setRestoreError(err?.message || 'Unable to read the selected backup file.');
    } finally {
      setIsParsingRestore(false);
    }
  };

  const handleConfirmRestore = () => {
    if (!restorePreview || !onRestoreNotes) return;
    const { nextNotes, summaryText } = applyBackupRestore(notes, restorePreview.notes, restoreMode);
    onRestoreNotes(nextNotes, summaryText);
    setRestorePreview(null);
    setRestoreError(null);
  };

  const allCategoryIds = [
    'corePaths',
    'typography',
    'newNote',
    'helperBars',
    'dailyNotes',
    'quickAdd',
    'theme',
    'cloudSync',
    'backup',
    'about',
  ];

  const activeFolderLabel =
    directoryState?.folderLabel || settings.directoryStorage?.folderLabel || '';
  const folderStatusLabel =
    directoryState?.status === 'ready'
      ? 'Ready'
      : directoryState?.status === 'needs-permission'
        ? 'Permission needed'
        : directoryState?.status === 'memory'
          ? 'Memory mode'
          : '';
  const notebookFolderSummary = activeFolderLabel
    ? `${activeFolderLabel}${folderStatusLabel ? ` (${folderStatusLabel})` : ''} · ${settings.todoFilePath ?? 'todo.txt'}, ${settings.doneFilePath ?? 'done.txt'}, ${settings.dailyNotesFileName || 'daily-notes.md'}`
    : `No folder linked · ${settings.todoFilePath ?? 'todo.txt'}, ${settings.doneFilePath ?? 'done.txt'}, ${settings.dailyNotesFileName || 'daily-notes.md'}`;

  const areAllOpen = allCategoryIds.every((id) => !!openCategories[id]);

  const toggleCategory = (id: string) => {
    setOpenCategories((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  const toggleAllCategories = () => {
    if (areAllOpen) {
      setOpenCategories({});
    } else {
      const all: Record<string, boolean> = {};
      allCategoryIds.forEach((id) => {
        all[id] = true;
      });
      setOpenCategories(all);
    }
  };

  const markdownItems = settings.markdownHelperBar || DEFAULT_MARKDOWN_HELPER_BAR;
  const todoItems = settings.todoHelperBar || DEFAULT_TODO_HELPER_BAR;
  const bottomNavItems = settings.bottomNavBar || DEFAULT_BOTTOM_NAV_BAR;
  const effectiveBottomNavItems = bottomNavDraft ?? bottomNavItems;
  const visibleBottomNavCount = effectiveBottomNavItems.filter((item) => item.visible).length;

  const handleReorderMarkdownBar = (updated: HelperBarItemConfig<MarkdownHelperActionId>[]) => {
    onUpdateSettings({
      ...settings,
      markdownHelperBar: updated,
    });
  };

  const handleToggleMarkdownVisibility = (id: MarkdownHelperActionId) => {
    const updated = markdownItems.map((item) =>
      item.id === id ? { ...item, visible: !item.visible } : item
    );
    onUpdateSettings({
      ...settings,
      markdownHelperBar: updated,
    });
  };

  const handleResetMarkdownBar = () => {
    onUpdateSettings({
      ...settings,
      markdownHelperBar: DEFAULT_MARKDOWN_HELPER_BAR,
    });
  };

  const handleReorderTodoBar = (updated: HelperBarItemConfig<TodoHelperActionId>[]) => {
    onUpdateSettings({
      ...settings,
      todoHelperBar: updated,
    });
  };

  const handleToggleTodoVisibility = (id: TodoHelperActionId) => {
    const updated = todoItems.map((item) =>
      item.id === id ? { ...item, visible: !item.visible } : item
    );
    onUpdateSettings({
      ...settings,
      todoHelperBar: updated,
    });
  };

  const handleResetTodoBar = () => {
    onUpdateSettings({
      ...settings,
      todoHelperBar: DEFAULT_TODO_HELPER_BAR,
    });
  };

  const handleReorderBottomNavBar = (updated: HelperBarItemConfig<BottomNavActionId>[]) => {
    onUpdateSettings({
      ...settings,
      bottomNavBar: updated,
    });
  };

  const handleToggleBottomNavVisibility = (id: BottomNavActionId) => {
    const target = bottomNavItems.find((item) => item.id === id);
    if (target?.visible && bottomNavItems.filter((item) => item.visible).length <= 1) {
      return;
    }
    const updated = bottomNavItems.map((item) =>
      item.id === id ? { ...item, visible: !item.visible } : item
    );
    onUpdateSettings({
      ...settings,
      bottomNavBar: updated,
    });
  };

  const handleResetBottomNavBar = () => {
    setBottomNavDraft(null);
    onUpdateSettings({
      ...settings,
      bottomNavBar: DEFAULT_BOTTOM_NAV_BAR,
    });
  };

  // State & handlers for Todo.txt Contexts & Projects
  const [newProjectInput, setNewProjectInput] = useState('');
  const [newContextInput, setNewContextInput] = useState('');

  const currentProjects = settings.customProjects || ['workspace', 'notes', 'design'];
  const currentContexts = settings.customContexts || [
    'office',
    'cloud',
    'tasks',
    'calls',
    'errands',
  ];

  const handleAddProject = () => {
    const clean = newProjectInput.trim().replace(/^\++/, '').trim();
    if (!clean) return;
    if (currentProjects.includes(clean)) {
      setNewProjectInput('');
      return;
    }
    onUpdateSettings({
      ...settings,
      customProjects: [...currentProjects, clean],
    });
    setNewProjectInput('');
  };

  const handleRemoveProject = (projectToRemove: string) => {
    onUpdateSettings({
      ...settings,
      customProjects: currentProjects.filter((p) => p !== projectToRemove),
    });
  };

  const handleAddContext = () => {
    const clean = newContextInput.trim().replace(/^@+/, '').trim();
    if (!clean) return;
    if (currentContexts.includes(clean)) {
      setNewContextInput('');
      return;
    }
    onUpdateSettings({
      ...settings,
      customContexts: [...currentContexts, clean],
    });
    setNewContextInput('');
  };

  const handleRemoveContext = (contextToRemove: string) => {
    onUpdateSettings({
      ...settings,
      customContexts: currentContexts.filter((c) => c !== contextToRemove),
    });
  };

  const handleResetCustomTags = () => {
    onUpdateSettings({
      ...settings,
      customProjects: ['workspace', 'notes', 'design'],
      customContexts: ['office', 'cloud', 'tasks', 'calls', 'errands'],
    });
  };

  // Live preview for Daily Notes header & auto-created entry body
  const now = new Date();
  const dateHeaderLevel = settings.dailyNotesHeaderLevel || 2;
  const previewHeader = buildDailyNoteHeader(now, settings.dailyNotesDateFormat, dateHeaderLevel);
  const previewBody = buildDailyTemplateBody(now, settings);
  const previewBlock = previewBody ? `${previewHeader}\n\n${previewBody}` : previewHeader;

  return (
    <div
      className="flex-1 overflow-y-auto p-4 md:p-8 select-none"
      style={{ backgroundColor: theme.bgCanvas, color: theme.textPrimary }}
    >
      <div className="max-w-2xl mx-auto space-y-6 pb-12">
        {/* Title & Master Collapse Control */}
        <div
          className="pb-2 border-b flex items-center justify-between"
          style={{ borderColor: theme.border }}
        >
          <div>
            <h2 className="text-xl font-bold flex items-center gap-2">
              <Settings size={22} style={{ color: theme.accent }} />
              <span>Settings & Preferences</span>
            </h2>
            <p className="text-xs mt-1" style={{ color: theme.textSecondary }}>
              Yet Another PlainText Organizer · Configure editor behavior, Daily Notes, indent, and
              sync
            </p>
          </div>
          <button
            type="button"
            onClick={toggleAllCategories}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer hover:bg-black/5 dark:hover:bg-white/5 active:scale-95 shadow-2xs"
            style={{
              borderColor: theme.border,
              backgroundColor: theme.bgSurface,
              color: theme.accent,
            }}
          >
            {areAllOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            <span>{areAllOpen ? 'Collapse All' : 'Expand All'}</span>
          </button>
        </div>

        {/* CATEGORY 1: Notebook Folder & Document Paths */}
        <CollapsibleCard
          id="corePaths"
          title="Notebook Folder & Document Paths"
          summary={notebookFolderSummary}
          icon={<Folder size={18} />}
          isOpen={!!openCategories['corePaths']}
          onToggle={toggleCategory}
          theme={theme}
        >
          {/* Top Half: User-Accessible Notebook Folder (Zero AppData) */}
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="space-y-0.5 min-w-0">
                <div className="text-xs font-semibold flex items-center gap-1.5">
                  <FolderSync size={14} style={{ color: theme.accent }} />
                  <span>Notebook Folder (Zero AppData)</span>
                </div>
                <p className="text-[11px] leading-relaxed" style={{ color: theme.textSecondary }}>
                  {isNativeApk
                    ? 'Notes are never stored in hidden AppData. Pick a real Android folder (for example Documents/YAPTO or a Syncthing folder) to read and write plain .md and .txt files directly.'
                    : 'Notes are never stored in hidden browser AppData. Link a real folder on your computer using the browser directory picker to read and write plain .md and .txt files directly.'}
                </p>
              </div>

              {onPickDirectory && (
                <button
                  type="button"
                  disabled={directoryBusy}
                  onClick={onPickDirectory}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold border hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                  style={{
                    borderColor: theme.accent,
                    backgroundColor: theme.accentTonal,
                    color: theme.accent,
                  }}
                >
                  {directoryState?.folderLabel ? 'Change Folder' : 'Choose Folder'}
                </button>
              )}
            </div>

            {directoryState && (
              <div className="space-y-2.5">
                <div
                  className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums py-2 border-y"
                  style={{ borderColor: theme.border, color: theme.textSecondary }}
                >
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <Folder size={13} style={{ color: theme.accent }} className="shrink-0" />
                    <span className="truncate font-semibold" style={{ color: theme.textPrimary }}>
                      {directoryState.folderLabel ||
                        settings.directoryStorage?.folderLabel ||
                        'No Folder Linked'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span
                      style={{
                        color:
                          directoryState.status === 'ready'
                            ? theme.accent
                            : directoryState.status === 'memory'
                              ? '#38bdf8'
                              : '#fbbf24',
                      }}
                    >
                      {directoryState.status === 'ready'
                        ? 'Read/Write Ready'
                        : directoryState.status === 'needs-permission'
                          ? 'Permission Needed'
                          : directoryState.status === 'memory'
                            ? 'Temporary Memory'
                            : directoryState.status === 'unsupported'
                              ? 'Picker Unavailable'
                              : 'Not Linked'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    {directoryState.backend && (
                      <span className="uppercase tracking-wide opacity-80">
                        {directoryState.backend === 'saf'
                          ? 'Android SAF'
                          : directoryState.backend === 'fsa'
                            ? 'Browser Folder'
                            : 'Memory'}
                      </span>
                    )}
                    {typeof settings.directoryStorage?.lastFileCount === 'number' && (
                      <>
                        {directoryState.backend && <span aria-hidden="true">·</span>}
                        <span>{settings.directoryStorage.lastFileCount} files</span>
                      </>
                    )}
                    {settings.directoryStorage?.lastSynced && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>
                          {new Date(settings.directoryStorage.lastSynced).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {directoryState.status === 'needs-permission' && onGrantDirectoryPermission && (
                    <button
                      type="button"
                      disabled={directoryBusy}
                      onClick={onGrantDirectoryPermission}
                      className="min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                      style={{
                        backgroundColor: theme.accent,
                        color: theme.type === 'dark' ? '#000000' : '#ffffff',
                      }}
                    >
                      <Check size={14} />
                      <span>Grant Permission</span>
                    </button>
                  )}

                  {directoryState.status === 'ready' && onReloadFromDirectory && (
                    <button
                      type="button"
                      disabled={directoryBusy}
                      onClick={onReloadFromDirectory}
                      className="min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold border flex items-center gap-1.5 hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                      style={{ borderColor: theme.border, color: theme.textPrimary }}
                    >
                      <RefreshCw size={14} className={directoryBusy ? 'animate-spin' : ''} />
                      <span>Reload from Folder</span>
                    </button>
                  )}

                  {directoryState.status === 'ready' && onWriteAllToDirectory && (
                    <button
                      type="button"
                      disabled={directoryBusy}
                      onClick={onWriteAllToDirectory}
                      className="min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold border flex items-center gap-1.5 hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                      style={{ borderColor: theme.border, color: theme.accent }}
                    >
                      <Upload size={14} />
                      <span>Write All Notes</span>
                    </button>
                  )}

                  {directoryState.status === 'ready' && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSettings({
                          ...settings,
                          directoryStorage: {
                            enabled: true,
                            backend: directoryState.backend || undefined,
                            folderLabel:
                              directoryState.folderLabel ||
                              settings.directoryStorage?.folderLabel ||
                              'Notebook Folder',
                            autoSync: !(settings.directoryStorage?.autoSync ?? true),
                            lastSynced: settings.directoryStorage?.lastSynced,
                            lastFileCount: settings.directoryStorage?.lastFileCount,
                          },
                        })
                      }
                      className="min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      style={{
                        borderColor:
                          (settings.directoryStorage?.autoSync ?? true)
                            ? theme.accent
                            : theme.border,
                        backgroundColor:
                          (settings.directoryStorage?.autoSync ?? true)
                            ? theme.accentTonal
                            : 'transparent',
                        color:
                          (settings.directoryStorage?.autoSync ?? true)
                            ? theme.accent
                            : theme.textSecondary,
                      }}
                    >
                      Auto-Write Edits:{' '}
                      {(settings.directoryStorage?.autoSync ?? true) ? 'On' : 'Off'}
                    </button>
                  )}

                  {(directoryState.status === 'ready' ||
                    directoryState.status === 'needs-permission' ||
                    directoryState.status === 'memory') &&
                    onUnlinkDirectory && (
                      <button
                        type="button"
                        disabled={directoryBusy}
                        onClick={onUnlinkDirectory}
                        className="min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold border border-red-500/35 text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                      >
                        Unlink
                      </button>
                    )}
                </div>
              </div>
            )}

            {directoryState?.error && (
              <div className="p-2.5 rounded-xl border border-red-500/40 text-xs text-red-400">
                {directoryState.error}
              </div>
            )}
          </div>

          {/* Bottom Half: Relative Core Document Paths inside the Notebook Folder */}
          <div className="pt-4 mt-1 border-t space-y-3" style={{ borderColor: theme.border }}>
            <div className="space-y-0.5">
              <div className="text-xs font-semibold">Core Document Paths</div>
              <p className="text-[11px] leading-relaxed" style={{ color: theme.textSecondary }}>
                Relative paths inside your linked notebook folder for your primary files. You may
                include subdirectories (e.g. <span className="font-mono">tasks/todo.txt</span> or{' '}
                <span className="font-mono">journal/daily-notes.md</span>). Missing files are
                created automatically.
              </p>
            </div>

            {/* todo.txt path */}
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold block">todo.txt File Path</label>
                <span className="text-[11px] font-mono opacity-70">Default: todo.txt</span>
              </div>
              <input
                type="text"
                value={settings.todoFilePath ?? 'todo.txt'}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    todoFilePath: e.target.value.trim() || 'todo.txt',
                  })
                }
                placeholder="todo.txt or path/to/todo.txt"
                className="w-full px-3 py-2 rounded-xl border text-xs outline-none font-mono"
                style={{
                  backgroundColor: theme.bgSurfaceContainer,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                }}
              />
            </div>

            {/* done.txt path */}
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold block">done.txt File Path (Archive)</label>
                <span className="text-[11px] font-mono opacity-70">Default: done.txt</span>
              </div>
              <input
                type="text"
                value={settings.doneFilePath ?? 'done.txt'}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    doneFilePath: e.target.value.trim() || 'done.txt',
                  })
                }
                placeholder="done.txt or path/to/done.txt"
                className="w-full px-3 py-2 rounded-xl border text-xs outline-none font-mono"
                style={{
                  backgroundColor: theme.bgSurfaceContainer,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                }}
              />
            </div>

            {/* daily-notes.md path */}
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold block">daily-notes.md File Path</label>
                <span className="text-[11px] font-mono opacity-70">Default: daily-notes.md</span>
              </div>
              <input
                type="text"
                value={settings.dailyNotesFileName || 'daily-notes.md'}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    dailyNotesFileName: e.target.value.trim() || 'daily-notes.md',
                  })
                }
                placeholder="daily-notes.md or journal/daily-notes.md"
                className="w-full px-3 py-2 rounded-xl border text-xs outline-none font-mono"
                style={{
                  backgroundColor: theme.bgSurfaceContainer,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                }}
              />
            </div>
          </div>
        </CollapsibleCard>

        {/* CATEGORY 2: Editor & Typography */}
        <CollapsibleCard
          id="typography"
          title="Editor & Typography"
          summary="Font size, family, default view, cursor position & indent"
          icon={<Sliders size={18} />}
          isOpen={!!openCategories['typography']}
          onToggle={toggleCategory}
          theme={theme}
        >
          <FontSizeSelector
            settings={settings}
            theme={theme}
            onUpdateSettings={onUpdateSettings}
            showLivePreview={true}
          />

          <div
            className="flex items-center justify-between pt-3 border-t"
            style={{ borderColor: theme.border }}
          >
            <span className="text-xs font-semibold flex items-center gap-1.5">
              <Sliders size={14} style={{ color: theme.accent }} />
              <span>Editor Font Family</span>
            </span>
            <div className="flex items-center gap-1 text-xs">
              {(['monospace', 'sans', 'serif'] as const).map((fam) => (
                <button
                  key={fam}
                  type="button"
                  onClick={() => onUpdateSettings({ ...settings, fontFamily: fam })}
                  className={`px-2.5 py-1 rounded-lg font-medium capitalize transition-all cursor-pointer ${
                    settings.fontFamily === fam ? 'ring-1' : 'opacity-60 hover:opacity-100'
                  }`}
                  style={{
                    backgroundColor:
                      settings.fontFamily === fam ? theme.accentTonal : theme.bgSurfaceContainer,
                    color: settings.fontFamily === fam ? theme.accent : theme.textPrimary,
                  }}
                >
                  {fam}
                </button>
              ))}
            </div>
          </div>

          {/* Default Markdown View */}
          <div className="pt-3 border-t space-y-2" style={{ borderColor: theme.border }}>
            <div className="flex items-center gap-2">
              <Edit3 size={15} style={{ color: theme.accent }} />
              <h4 className="text-xs font-bold">Default Markdown View</h4>
            </div>
            <p className="text-[11px]" style={{ color: theme.textSecondary }}>
              Choose whether Markdown documents open in direct Edit mode or Rendered Preview mode by
              default.
            </p>

            <div className="grid grid-cols-2 gap-2 pt-1 text-xs font-semibold">
              {[
                { id: 'edit', label: 'Edit Mode (Default)', icon: <Edit3 size={14} /> },
                { id: 'preview', label: 'Preview Mode', icon: <Eye size={14} /> },
              ].map((opt) => {
                const currentMode = settings.defaultMarkdownView || 'edit';
                const isSelected = currentMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        defaultMarkdownView: opt.id as 'edit' | 'preview',
                      })
                    }
                    className={`py-2 px-3 rounded-xl border flex items-center justify-center gap-2 transition-all cursor-pointer ${
                      isSelected ? 'ring-2' : 'hover:bg-black/5 dark:hover:bg-white/5'
                    }`}
                    style={{
                      backgroundColor: isSelected ? theme.accentTonal : theme.bgSurfaceContainer,
                      borderColor: isSelected ? theme.accent : theme.border,
                      color: isSelected ? theme.accent : theme.textPrimary,
                    }}
                  >
                    {opt.icon}
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Cursor Position on File Open */}
          <div className="pt-3 border-t space-y-2" style={{ borderColor: theme.border }}>
            <div className="flex items-center gap-2">
              <MousePointer size={15} style={{ color: theme.accent }} />
              <h4 className="text-xs font-bold">Cursor Position on File Open</h4>
            </div>
            <p className="text-[11px]" style={{ color: theme.textSecondary }}>
              Choose where the editor positions your cursor immediately upon opening a note.
            </p>

            <div className="grid grid-cols-3 gap-2 pt-1 text-xs font-semibold">
              {[
                { id: 'top', label: 'Top of file (New)' },
                { id: 'end', label: 'End of file' },
                { id: 'remember', label: 'Remember pos' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  onClick={() =>
                    onUpdateSettings({
                      ...settings,
                      cursorPositionOnOpen: opt.id as any,
                    })
                  }
                  className={`py-2 px-3 rounded-xl border text-center transition-all ${
                    settings.cursorPositionOnOpen === opt.id ? 'ring-2' : ''
                  }`}
                  style={{
                    backgroundColor:
                      settings.cursorPositionOnOpen === opt.id
                        ? theme.accentTonal
                        : theme.bgSurfaceContainer,
                    borderColor:
                      settings.cursorPositionOnOpen === opt.id ? theme.accent : theme.border,
                    color:
                      settings.cursorPositionOnOpen === opt.id ? theme.accent : theme.textPrimary,
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Markdown Indent Spaces */}
          <div className="pt-3 border-t space-y-2" style={{ borderColor: theme.border }}>
            <div className="flex items-center gap-2">
              <Space size={15} style={{ color: theme.accent }} />
              <h4 className="text-xs font-bold">Markdown Indent Spaces</h4>
            </div>
            <p className="text-[11px]" style={{ color: theme.textSecondary }}>
              Determines how many spaces are inserted when pressing the Tab key or using the Action
              Bar Indent button.
            </p>

            <div className="grid grid-cols-3 gap-2 pt-1 text-xs font-semibold">
              {[
                { id: 2, label: '2 spaces (Default)' },
                { id: 4, label: '4 spaces' },
                { id: 'tab', label: 'Tab character (\\t)' },
              ].map((opt) => (
                <button
                  key={String(opt.id)}
                  onClick={() =>
                    onUpdateSettings({
                      ...settings,
                      indentSpaces: opt.id as any,
                    })
                  }
                  className={`py-2 px-3 rounded-xl border text-center transition-all ${
                    settings.indentSpaces === opt.id ? 'ring-2' : ''
                  }`}
                  style={{
                    backgroundColor:
                      settings.indentSpaces === opt.id
                        ? theme.accentTonal
                        : theme.bgSurfaceContainer,
                    borderColor: settings.indentSpaces === opt.id ? theme.accent : theme.border,
                    color: settings.indentSpaces === opt.id ? theme.accent : theme.textPrimary,
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Prettier Format Markdown on Save */}
          <div
            className="pt-3 border-t flex items-center justify-between gap-4"
            style={{ borderColor: theme.border }}
          >
            <div className="space-y-0.5 min-w-0">
              <div className="flex items-center gap-2">
                <WrapText size={15} style={{ color: theme.accent }} />
                <h4 className="text-xs font-bold">Format Markdown on Save</h4>
              </div>
              <p className="text-[11px]" style={{ color: theme.textSecondary }}>
                Automatically format Markdown notes with Prettier when pressing Ctrl+S or Save to
                Disk.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(settings.formatMarkdownOnSave)}
              onClick={() =>
                onUpdateSettings({
                  ...settings,
                  formatMarkdownOnSave: !settings.formatMarkdownOnSave,
                })
              }
              className="w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer shrink-0 flex items-center"
              style={{
                backgroundColor: settings.formatMarkdownOnSave
                  ? theme.accent
                  : theme.bgSurfaceContainer,
                border: `1px solid ${settings.formatMarkdownOnSave ? theme.accent : theme.border}`,
              }}
            >
              <span
                className={`w-4 h-4 rounded-full bg-white shadow-xs transition-transform ${
                  settings.formatMarkdownOnSave ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* Live markdownlint Diagnostics */}
          <div
            className="pt-3 border-t flex items-center justify-between gap-4"
            style={{ borderColor: theme.border }}
          >
            <div className="space-y-0.5 min-w-0">
              <div className="flex items-center gap-2">
                <FileCheck2 size={15} style={{ color: theme.accent }} />
                <h4 className="text-xs font-bold">Markdown Linting (markdownlint)</h4>
              </div>
              <p className="text-[11px]" style={{ color: theme.textSecondary }}>
                Show inline lint underlines, quick-fix hover tooltips, and the compact issues panel
                while editing.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.enableMarkdownLint !== false}
              onClick={() =>
                onUpdateSettings({
                  ...settings,
                  enableMarkdownLint: settings.enableMarkdownLint === false,
                })
              }
              className="w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer shrink-0 flex items-center"
              style={{
                backgroundColor:
                  settings.enableMarkdownLint !== false ? theme.accent : theme.bgSurfaceContainer,
                border: `1px solid ${
                  settings.enableMarkdownLint !== false ? theme.accent : theme.border
                }`,
              }}
            >
              <span
                className={`w-4 h-4 rounded-full bg-white shadow-xs transition-transform ${
                  settings.enableMarkdownLint !== false ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </CollapsibleCard>

        {/* CATEGORY 2: New Note Creation & Startup */}
        <CollapsibleCard
          id="newNote"
          title="New Note Creation & Startup"
          summary="Naming templates, creation dialog vs direct, and startup launch view"
          icon={<FilePlus size={18} />}
          isOpen={!!openCategories['newNote']}
          onToggle={toggleCategory}
          theme={theme}
        >
          <p className="text-xs" style={{ color: theme.textSecondary }}>
            Configure default filename formatting and creation behavior for the square (+) button on
            the Notebook screen.
          </p>

          {/* Filename Format Presets */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold block">Default Filename Format</label>
              <span className="text-[11px] font-mono opacity-70">
                Active: {settings.newNoteFilenameFormat || 'YYYY-MM-DD_HH-mm'}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
              {NEW_NOTE_FILENAME_FORMAT_OPTIONS.map((opt) => {
                const isSelected =
                  (settings.newNoteFilenameFormat || 'YYYY-MM-DD_HH-mm') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        newNoteFilenameFormat: opt.id,
                      })
                    }
                    className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                      isSelected ? 'ring-2' : 'hover:border-black/30 dark:hover:border-white/30'
                    }`}
                    style={{
                      backgroundColor: isSelected ? theme.accentTonal : theme.bgSurfaceContainer,
                      borderColor: isSelected ? theme.accent : theme.border,
                      color: isSelected ? theme.accent : theme.textPrimary,
                    }}
                  >
                    <div className="font-semibold truncate">{opt.label}</div>
                    <div className="text-[10px] font-mono opacity-70 truncate mt-0.5">
                      {opt.description}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Custom pattern input */}
            <div className="pt-1">
              <label className="text-[11px] font-semibold block mb-1 opacity-75">
                Or enter custom filename pattern:
              </label>
              <input
                type="text"
                value={settings.newNoteFilenameFormat || 'YYYY-MM-DD_HH-mm'}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    newNoteFilenameFormat: e.target.value,
                  })
                }
                placeholder="e.g. YYYY-MM-DD_HH-mm, Journal-YYYYMMDD..."
                className="w-full px-3 py-1.5 rounded-xl border text-xs outline-none font-mono"
                style={{
                  backgroundColor: theme.bgSurfaceContainer,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                }}
              />
              <p className="text-[10px] opacity-60 mt-1">
                Supported tokens: YYYY (year), MM (month), DD (day), HH (hour 24h), mm (minute), ss
                (second)
              </p>
            </div>
          </div>

          {/* File extension setting */}
          <div className="space-y-1.5 pt-1">
            <label className="text-xs font-semibold block">Default File Extension</label>
            <div className="grid grid-cols-2 gap-2 text-xs font-semibold">
              {[
                { id: '.md', label: '.md (Markdown - Default)' },
                { id: '.txt', label: '.txt (Plain text)' },
              ].map((ext) => {
                const isSelected = (settings.newNoteFileExtension || '.md') === ext.id;
                return (
                  <button
                    key={ext.id}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        newNoteFileExtension: ext.id as '.md' | '.txt',
                      })
                    }
                    className={`py-2 px-3 rounded-xl border text-center transition-all cursor-pointer ${
                      isSelected ? 'ring-2' : ''
                    }`}
                    style={{
                      backgroundColor: isSelected ? theme.accentTonal : theme.bgSurfaceContainer,
                      borderColor: isSelected ? theme.accent : theme.border,
                      color: isSelected ? theme.accent : theme.textPrimary,
                    }}
                  >
                    {ext.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Square button action: Dialog vs Instant */}
          <div className="space-y-1.5 pt-1">
            <label className="text-xs font-semibold block">"Square" Button Click Action</label>
            <div className="grid grid-cols-2 gap-2 text-xs font-semibold">
              {[
                {
                  id: 'dialog',
                  label: 'Prompt with Dialog (Default)',
                  desc: 'Prefills formatted name & lets you edit title/template',
                },
                {
                  id: 'instant',
                  label: 'Instant 1-Click Note',
                  desc: 'Creates file immediately and opens editor without prompt',
                },
              ].map((mode) => {
                const isSelected = (settings.newNoteCreationMode || 'dialog') === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        newNoteCreationMode: mode.id as 'dialog' | 'instant',
                      })
                    }
                    className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                      isSelected ? 'ring-2' : ''
                    }`}
                    style={{
                      backgroundColor: isSelected ? theme.accentTonal : theme.bgSurfaceContainer,
                      borderColor: isSelected ? theme.accent : theme.border,
                      color: isSelected ? theme.accent : theme.textPrimary,
                    }}
                  >
                    <div>{mode.label}</div>
                    <div className="text-[10px] opacity-70 font-normal mt-0.5">{mode.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Live Preview Box */}
          <div
            className="p-3 rounded-2xl border flex items-center justify-between gap-3"
            style={{
              backgroundColor: theme.bgSurfaceContainer,
              borderColor: theme.border,
            }}
          >
            <div>
              <span className="text-[11px] font-semibold block opacity-70">
                Square (+) Button Output Preview:
              </span>
              <span className="text-xs font-mono font-bold" style={{ color: theme.accent }}>
                {generateFormattedFilename(
                  settings.newNoteFilenameFormat || 'YYYY-MM-DD_HH-mm',
                  settings.newNoteFileExtension || '.md'
                )}
              </span>
            </div>
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 shadow-sm"
              style={{
                backgroundColor: theme.accent,
                color: theme.type === 'dark' ? '#000000' : '#ffffff',
              }}
              title="Square 'Create New Note' button preview"
            >
              <FilePlus size={18} />
            </div>
          </div>

          {/* SECTION: Startup / Default Launch Destination */}
          <div className="pt-3 border-t space-y-2" style={{ borderColor: theme.border }}>
            <div className="flex items-center gap-2">
              <AppWindow size={15} style={{ color: theme.accent }} />
              <h4 className="text-xs font-bold">Default Screen on App Launch</h4>
            </div>
            <p className="text-[11px]" style={{ color: theme.textSecondary }}>
              Select which view or document appears automatically whenever Yet Another PlainText
              Organizer is opened.
            </p>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-xs font-semibold">
              {[
                { id: 'todo', label: 'todo.txt (Default)' },
                { id: 'daily-notes', label: 'daily-notes.md' },
                { id: 'files', label: 'Notebook / Files' },
                { id: 'last-opened', label: 'Last opened' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  onClick={() =>
                    onUpdateSettings({
                      ...settings,
                      defaultLaunchView: opt.id as any,
                    })
                  }
                  className={`py-2 px-2.5 rounded-xl border text-center transition-all ${
                    settings.defaultLaunchView === opt.id ? 'ring-2' : ''
                  }`}
                  style={{
                    backgroundColor:
                      settings.defaultLaunchView === opt.id
                        ? theme.accentTonal
                        : theme.bgSurfaceContainer,
                    borderColor:
                      settings.defaultLaunchView === opt.id ? theme.accent : theme.border,
                    color: settings.defaultLaunchView === opt.id ? theme.accent : theme.textPrimary,
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </CollapsibleCard>

        {/* CATEGORY 4: Action Helper Bars & Tags */}
        <CollapsibleCard
          id="helperBars"
          title="Helper Action Bars & Tags"
          summary="Markdown, Todo & Bottom Nav bar ordering, visibility & custom tags"
          icon={<CheckSquare size={18} />}
          isOpen={!!openCategories['helperBars']}
          onToggle={toggleCategory}
          theme={theme}
        >
          <div className="flex items-center justify-end">
            {helperBarTab === 'markdown' ? (
              <button
                type="button"
                onClick={handleResetMarkdownBar}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-semibold border transition-all hover:bg-black/5 dark:hover:bg-white/5 active:scale-95 cursor-pointer whitespace-nowrap"
                style={{ borderColor: theme.border, color: theme.textSecondary }}
                title="Reset Markdown helper bar to default order and visibility"
              >
                <RotateCcw size={12} />
                <span>Reset Defaults</span>
              </button>
            ) : helperBarTab === 'todo' ? (
              <button
                type="button"
                onClick={handleResetTodoBar}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-semibold border transition-all hover:bg-black/5 dark:hover:bg-white/5 active:scale-95 cursor-pointer whitespace-nowrap"
                style={{ borderColor: theme.border, color: theme.textSecondary }}
                title="Reset Todo.txt helper bar to default order and visibility"
              >
                <RotateCcw size={12} />
                <span>Reset Defaults</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleResetBottomNavBar}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-semibold border transition-all hover:bg-black/5 dark:hover:bg-white/5 active:scale-95 cursor-pointer whitespace-nowrap"
                style={{ borderColor: theme.border, color: theme.textSecondary }}
                title="Reset mobile bottom navigation bar to default order and visibility"
              >
                <RotateCcw size={12} />
                <span>Reset Defaults</span>
              </button>
            )}
          </div>
          <p className="text-xs" style={{ color: theme.textSecondary }}>
            Rearrange actions using drag handles or arrow buttons. Toggle items on or off to keep
            each bar minimal and focused.
          </p>

          {/* Bar Type Tabs */}
          <div
            className="flex gap-1.5 p-1 rounded-2xl border overflow-x-auto no-scrollbar"
            style={{ backgroundColor: theme.bgSurfaceContainer, borderColor: theme.border }}
          >
            <button
              type="button"
              onClick={() => {
                setBottomNavDraft(null);
                setHelperBarTab('markdown');
              }}
              className={`flex-1 py-1.5 px-2.5 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                helperBarTab === 'markdown' ? 'shadow-xs' : 'opacity-70 hover:opacity-100'
              }`}
              style={{
                backgroundColor: helperBarTab === 'markdown' ? theme.bgSurface : 'transparent',
                color: helperBarTab === 'markdown' ? theme.accent : theme.textPrimary,
              }}
            >
              <span>Markdown Bar</span>
              <span
                className="text-[11px] font-mono tabular-nums opacity-75"
                style={{ color: helperBarTab === 'markdown' ? theme.accent : theme.textSecondary }}
              >
                {markdownItems.filter((i) => i.visible).length}/{markdownItems.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setBottomNavDraft(null);
                setHelperBarTab('todo');
              }}
              className={`flex-1 py-1.5 px-2.5 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                helperBarTab === 'todo' ? 'shadow-xs' : 'opacity-70 hover:opacity-100'
              }`}
              style={{
                backgroundColor: helperBarTab === 'todo' ? theme.bgSurface : 'transparent',
                color: helperBarTab === 'todo' ? theme.accent : theme.textPrimary,
              }}
            >
              <span>Todo.txt Bar</span>
              <span
                className="text-[11px] font-mono tabular-nums opacity-75"
                style={{ color: helperBarTab === 'todo' ? theme.accent : theme.textSecondary }}
              >
                {todoItems.filter((i) => i.visible).length}/{todoItems.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setBottomNavDraft(null);
                setHelperBarTab('bottomNav');
              }}
              className={`flex-1 py-1.5 px-2.5 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                helperBarTab === 'bottomNav' ? 'shadow-xs' : 'opacity-70 hover:opacity-100'
              }`}
              style={{
                backgroundColor: helperBarTab === 'bottomNav' ? theme.bgSurface : 'transparent',
                color: helperBarTab === 'bottomNav' ? theme.accent : theme.textPrimary,
              }}
            >
              <span>Bottom Nav</span>
              <span
                className="text-[11px] font-mono tabular-nums opacity-75"
                style={{ color: helperBarTab === 'bottomNav' ? theme.accent : theme.textSecondary }}
              >
                {visibleBottomNavCount}/{bottomNavItems.length}
              </span>
            </button>
          </div>

          {/* Action List: Markdown */}
          {helperBarTab === 'markdown' && (
            <SortableActionList
              items={markdownItems}
              getItemMeta={(id) =>
                MARKDOWN_ACTION_INFO[id] || {
                  label: id,
                  desc: '',
                  icon: <span className="text-xs">#</span>,
                }
              }
              theme={theme}
              onReorder={handleReorderMarkdownBar}
              onToggleVisibility={handleToggleMarkdownVisibility}
            />
          )}

          {/* Action List: Todo.txt */}
          {helperBarTab === 'todo' && (
            <SortableActionList
              items={todoItems}
              getItemMeta={(id) =>
                TODO_ACTION_INFO[id] || {
                  label: id,
                  desc: '',
                  icon: <span className="text-xs">✓</span>,
                }
              }
              theme={theme}
              onReorder={handleReorderTodoBar}
              onToggleVisibility={handleToggleTodoVisibility}
            />
          )}

          {/* Action List: Mobile Bottom Navigation Bar */}
          {helperBarTab === 'bottomNav' && (
            <div className="space-y-3">
              {/* Compact live preview of resulting mobile bottom bar order */}
              <div
                className="rounded-2xl border p-2.5 space-y-1.5"
                style={{
                  backgroundColor: theme.bgSurfaceContainer,
                  borderColor: theme.border,
                }}
              >
                <div
                  className="flex items-center justify-between text-[11px]"
                  style={{ color: theme.textSecondary }}
                >
                  <span>Mobile Bottom Bar Preview</span>
                  <span className="font-mono tabular-nums">{visibleBottomNavCount} active</span>
                </div>
                <div
                  className="h-11 px-1.5 rounded-xl border flex items-center justify-around"
                  style={{
                    backgroundColor: theme.bgSurface,
                    borderColor: theme.border,
                  }}
                >
                  {effectiveBottomNavItems
                    .filter((item) => item.visible)
                    .map((item) => {
                      const info = BOTTOM_NAV_ACTION_INFO[item.id];
                      const isQuickAdd = item.id === 'quickAdd';
                      return (
                        <div
                          key={item.id}
                          className="flex-1 flex flex-col items-center justify-center gap-0.5 min-w-0"
                          title={info.label}
                        >
                          <div
                            className="h-6 w-10 rounded-full flex items-center justify-center"
                            style={{
                              backgroundColor: isQuickAdd ? theme.accentTonal : 'transparent',
                              color: isQuickAdd ? theme.accent : theme.textSecondary,
                            }}
                          >
                            {info.icon}
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>

              <SortableActionList
                items={bottomNavItems}
                getItemMeta={(id) => BOTTOM_NAV_ACTION_INFO[id]}
                theme={theme}
                onReorder={handleReorderBottomNavBar}
                onToggleVisibility={handleToggleBottomNavVisibility}
                minVisibleCount={1}
                maxHeightClass=""
                moveUpTitle="Move Left / Up"
                moveDownTitle="Move Right / Down"
                lastVisibleTitle="At least one bottom navigation button must remain visible"
                onPreviewOrderChange={setBottomNavDraft}
              />
            </div>
          )}

          {/* SECTION: Todo.txt Contexts (@) & Projects (+) Management */}
          <div className="pt-4 border-t space-y-3" style={{ borderColor: theme.border }}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CheckSquare size={16} style={{ color: theme.accent }} />
                <h4 className="text-xs font-bold">Todo.txt Contexts (@) & Projects (+)</h4>
              </div>
              <button
                type="button"
                onClick={handleResetCustomTags}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-semibold border transition-all hover:bg-black/5 dark:hover:bg-white/5 active:scale-95 cursor-pointer"
                style={{ borderColor: theme.border, color: theme.textSecondary }}
                title="Reset projects and contexts to default list"
              >
                <RotateCcw size={12} />
                <span>Reset Defaults</span>
              </button>
            </div>
            <p className="text-xs" style={{ color: theme.textSecondary }}>
              Maintain your lists of contexts (@location/tool) and projects (+project). You can also
              add custom tags not in this list whenever editing notes.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Projects Management */}
              <div
                className="p-3.5 rounded-2xl border space-y-3"
                style={{ backgroundColor: theme.bgSurfaceContainer, borderColor: theme.border }}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-emerald-400 flex items-center gap-1">
                    <span className="font-mono text-base leading-none">+</span> Projects
                  </span>
                  <span className="text-[11px] opacity-60 font-mono">
                    {currentProjects.length} {currentProjects.length === 1 ? 'project' : 'projects'}
                  </span>
                </div>

                {/* Add Project Input */}
                <div className="flex items-center gap-2">
                  <div
                    className="flex-1 flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs"
                    style={{ backgroundColor: theme.bgSurface, borderColor: theme.border }}
                  >
                    <span className="font-mono font-bold text-emerald-400">+</span>
                    <input
                      type="text"
                      value={newProjectInput}
                      onChange={(e) => setNewProjectInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddProject();
                        }
                      }}
                      placeholder="Add project (e.g. mobile)..."
                      className="w-full bg-transparent outline-none font-medium"
                      style={{ color: theme.textPrimary }}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleAddProject}
                    disabled={!newProjectInput.trim()}
                    className="px-3 py-1.5 rounded-xl text-xs font-bold transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    style={{
                      backgroundColor: theme.accent,
                      color: theme.type === 'dark' ? '#000000' : '#ffffff',
                    }}
                  >
                    Add
                  </button>
                </div>

                {/* Projects List as Chips */}
                <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto no-scrollbar pt-1">
                  {currentProjects.map((p) => (
                    <span
                      key={p}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-xs font-mono font-semibold"
                      style={{
                        borderColor: theme.border,
                        backgroundColor: theme.bgSurface,
                        color: '#10b981',
                      }}
                    >
                      <span>+{p}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveProject(p)}
                        className="p-0.5 rounded-full hover:bg-black/10 dark:hover:bg-white/10 opacity-60 hover:opacity-100 cursor-pointer"
                        title={`Remove +${p}`}
                      >
                        <X size={12} />
                      </button>
                    </span>
                  ))}
                  {currentProjects.length === 0 && (
                    <span className="text-[11px] opacity-60 italic py-1">
                      No custom projects yet. Add one above.
                    </span>
                  )}
                </div>
              </div>

              {/* Contexts Management */}
              <div
                className="p-3.5 rounded-2xl border space-y-3"
                style={{ backgroundColor: theme.bgSurfaceContainer, borderColor: theme.border }}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-sky-400 flex items-center gap-1">
                    <span className="font-mono text-base leading-none">@</span> Contexts
                  </span>
                  <span className="text-[11px] opacity-60 font-mono">
                    {currentContexts.length} {currentContexts.length === 1 ? 'context' : 'contexts'}
                  </span>
                </div>

                {/* Add Context Input */}
                <div className="flex items-center gap-2">
                  <div
                    className="flex-1 flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs"
                    style={{ backgroundColor: theme.bgSurface, borderColor: theme.border }}
                  >
                    <span className="font-mono font-bold text-sky-400">@</span>
                    <input
                      type="text"
                      value={newContextInput}
                      onChange={(e) => setNewContextInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddContext();
                        }
                      }}
                      placeholder="Add context (e.g. errands)..."
                      className="w-full bg-transparent outline-none font-medium"
                      style={{ color: theme.textPrimary }}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleAddContext}
                    disabled={!newContextInput.trim()}
                    className="px-3 py-1.5 rounded-xl text-xs font-bold transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    style={{
                      backgroundColor: theme.accent,
                      color: theme.type === 'dark' ? '#000000' : '#ffffff',
                    }}
                  >
                    Add
                  </button>
                </div>

                {/* Contexts List as Chips */}
                <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto no-scrollbar pt-1">
                  {currentContexts.map((c) => (
                    <span
                      key={c}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-xs font-mono font-semibold"
                      style={{
                        borderColor: theme.border,
                        backgroundColor: theme.bgSurface,
                        color: '#38bdf8',
                      }}
                    >
                      <span>@{c}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveContext(c)}
                        className="p-0.5 rounded-full hover:bg-black/10 dark:hover:bg-white/10 opacity-60 hover:opacity-100 cursor-pointer"
                        title={`Remove @${c}`}
                      >
                        <X size={12} />
                      </button>
                    </span>
                  ))}
                  {currentContexts.length === 0 && (
                    <span className="text-[11px] opacity-60 italic py-1">
                      No custom contexts yet. Add one above.
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Hide Future Threshold Tasks (t:) */}
            <div
              className="flex items-center justify-between p-3 rounded-2xl border mt-3"
              style={{ backgroundColor: theme.bgSurfaceContainer, borderColor: theme.border }}
            >
              <div className="pr-4">
                <label className="text-xs font-semibold block">
                  Hide Future Threshold Tasks (t:)
                </label>
                <p className="text-[11px] opacity-70">
                  Conceal tasks whose <span className="font-mono">t:YYYY-MM-DD</span> date is in the
                  future until they become actionable (Default: Off)
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    ...settings,
                    hideFutureThresholdTasks: !settings.hideFutureThresholdTasks,
                  })
                }
                className={`w-12 h-6 rounded-full transition-colors relative flex items-center px-1 shrink-0 cursor-pointer ${
                  settings.hideFutureThresholdTasks ? 'bg-emerald-500' : 'bg-neutral-600'
                }`}
                title="Toggle hiding future threshold tasks"
              >
                <div
                  className={`w-4 h-4 rounded-full bg-white transition-transform ${
                    settings.hideFutureThresholdTasks ? 'translate-x-6' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>
        </CollapsibleCard>

        {/* CATEGORY 4: Daily Notes & Journal */}
        <CollapsibleCard
          id="dailyNotes"
          title="Daily Notes & Journal"
          summary="Rolling journal filename, date headings, insertion order & timestamps"
          icon={<Calendar size={18} />}
          isOpen={!!openCategories['dailyNotes']}
          onToggle={toggleCategory}
          theme={theme}
        >
          <p className="text-xs" style={{ color: theme.textSecondary }}>
            Settings for the rolling journal file with customizable date headings and timestamps.
          </p>

          {/* Target file name */}
          <div className="space-y-1">
            <label className="text-xs font-semibold block">Target File Name</label>
            <input
              type="text"
              value={settings.dailyNotesFileName || 'daily-notes.md'}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  dailyNotesFileName: e.target.value.trim() || 'daily-notes.md',
                })
              }
              placeholder="daily-notes.md"
              className="w-full px-3 py-1.5 rounded-xl border text-xs outline-none font-mono"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
            />
          </div>

          {/* Date format pattern */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold block">Date Header Format</label>
              <span className="text-[11px] font-mono opacity-70">
                Pattern: {settings.dailyNotesDateFormat}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1.5 text-[11px]">
              {DATE_PRESETS.map((preset) => (
                <button
                  key={preset.pattern}
                  type="button"
                  onClick={() =>
                    onUpdateSettings({
                      ...settings,
                      dailyNotesDateFormat: preset.pattern,
                    })
                  }
                  className={`p-2 rounded-xl border text-left font-mono truncate transition-colors ${
                    settings.dailyNotesDateFormat === preset.pattern ? 'ring-1' : ''
                  }`}
                  style={{
                    backgroundColor:
                      settings.dailyNotesDateFormat === preset.pattern
                        ? theme.accentTonal
                        : theme.bgSurfaceContainer,
                    borderColor:
                      settings.dailyNotesDateFormat === preset.pattern
                        ? theme.accent
                        : theme.border,
                    color:
                      settings.dailyNotesDateFormat === preset.pattern
                        ? theme.accent
                        : theme.textPrimary,
                  }}
                  title={preset.label}
                >
                  {preset.pattern}
                </button>
              ))}
            </div>

            <input
              type="text"
              value={settings.dailyNotesDateFormat}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  dailyNotesDateFormat: e.target.value,
                })
              }
              placeholder="Custom date format (e.g. YYYY-MM-DD ddd)..."
              className="w-full px-3 py-1.5 rounded-xl border text-xs outline-none font-mono mt-1"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
            />
          </div>

          {/* Time format pattern */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold block">Time Format</label>
              <span className="text-[11px] font-mono opacity-70">
                Pattern: {settings.dailyNotesTimeFormat}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1.5 text-[11px]">
              {TIME_PRESETS.map((preset) => (
                <button
                  key={preset.pattern}
                  type="button"
                  onClick={() =>
                    onUpdateSettings({
                      ...settings,
                      dailyNotesTimeFormat: preset.pattern,
                    })
                  }
                  className={`p-2 rounded-xl border text-left font-mono truncate transition-colors ${
                    settings.dailyNotesTimeFormat === preset.pattern ? 'ring-1' : ''
                  }`}
                  style={{
                    backgroundColor:
                      settings.dailyNotesTimeFormat === preset.pattern
                        ? theme.accentTonal
                        : theme.bgSurfaceContainer,
                    borderColor:
                      settings.dailyNotesTimeFormat === preset.pattern
                        ? theme.accent
                        : theme.border,
                    color:
                      settings.dailyNotesTimeFormat === preset.pattern
                        ? theme.accent
                        : theme.textPrimary,
                  }}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* Header Level Selector */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold block">Date Heading Level</label>
              <span className="text-[11px] font-mono opacity-70">
                Level {settings.dailyNotesHeaderLevel || 2} (
                {'#'.repeat(settings.dailyNotesHeaderLevel || 2)})
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 text-xs font-semibold">
              {[
                { level: 1, label: '# Level 1', desc: 'Main Header' },
                { level: 2, label: '## Level 2 (Default)', desc: 'Standard Markdown' },
                { level: 3, label: '### Level 3', desc: 'Sub-section' },
              ].map((opt) => (
                <button
                  key={opt.level}
                  type="button"
                  onClick={() =>
                    onUpdateSettings({
                      ...settings,
                      dailyNotesHeaderLevel: opt.level as 1 | 2 | 3,
                    })
                  }
                  className={`py-2 px-3 rounded-xl border text-center transition-all ${
                    (settings.dailyNotesHeaderLevel || 2) === opt.level ? 'ring-2' : ''
                  }`}
                  style={{
                    backgroundColor:
                      (settings.dailyNotesHeaderLevel || 2) === opt.level
                        ? theme.accentTonal
                        : theme.bgSurfaceContainer,
                    borderColor:
                      (settings.dailyNotesHeaderLevel || 2) === opt.level
                        ? theme.accent
                        : theme.border,
                    color:
                      (settings.dailyNotesHeaderLevel || 2) === opt.level
                        ? theme.accent
                        : theme.textPrimary,
                  }}
                >
                  <div className="font-mono">{opt.label}</div>
                  <div className="text-[10px] opacity-70 font-normal">{opt.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Automatic Timestamp Toggle */}
          <div
            className="flex items-center justify-between p-3 rounded-2xl border"
            style={{ backgroundColor: theme.bgSurfaceContainer, borderColor: theme.border }}
          >
            <div>
              <label className="text-xs font-semibold block">Auto-insert Timestamp</label>
              <p className="text-[11px] opacity-70">
                Include timestamp sub-heading under date header (Default: Off)
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({
                  ...settings,
                  dailyNotesIncludeTimestamp: !settings.dailyNotesIncludeTimestamp,
                })
              }
              className={`w-12 h-6 rounded-full transition-colors relative flex items-center px-1 shrink-0 ${
                settings.dailyNotesIncludeTimestamp ? 'bg-emerald-500' : 'bg-neutral-600'
              }`}
              title="Toggle automatic timestamped entries"
            >
              <div
                className={`w-4 h-4 rounded-full bg-white transition-transform ${
                  settings.dailyNotesIncludeTimestamp ? 'translate-x-6' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* Archive Completed Tasks to That Day's Note Toggle */}
          <div
            className="flex items-center justify-between p-3 rounded-2xl border"
            style={{ backgroundColor: theme.bgSurfaceContainer, borderColor: theme.border }}
          >
            <div className="pr-4">
              <label className="text-xs font-semibold block">
                Archive Tasks to That Day's Note
              </label>
              <p className="text-[11px] opacity-70">
                When archiving in todo.txt, append raw completed tasks under "### Completed Tasks"
                at the bottom of today's entry (Default: Off)
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({
                  ...settings,
                  archiveToDailyNotes: !settings.archiveToDailyNotes,
                })
              }
              className={`w-12 h-6 rounded-full transition-colors relative flex items-center px-1 shrink-0 ${
                settings.archiveToDailyNotes ? 'bg-emerald-500' : 'bg-neutral-600'
              }`}
              title="Toggle archiving completed tasks into daily notes"
            >
              <div
                className={`w-4 h-4 rounded-full bg-white transition-transform ${
                  settings.archiveToDailyNotes ? 'translate-x-6' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* Collapse Empty Daily Entries by Default Toggle */}
          <div
            className="flex items-center justify-between p-3 rounded-2xl border"
            style={{ backgroundColor: theme.bgSurfaceContainer, borderColor: theme.border }}
          >
            <div className="pr-4">
              <label className="text-xs font-semibold block">
                Collapse Empty Daily Entries by Default
              </label>
              <p className="text-[11px] opacity-70">
                Automatically fold past date entries in daily-notes.md containing only empty bullets
                (- ), checkboxes (- [ ]), or blank space, leaving today's heading open (Default:
                Off)
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({
                  ...settings,
                  collapseEmptyDailyEntries: !settings.collapseEmptyDailyEntries,
                })
              }
              className={`w-12 h-6 rounded-full transition-colors relative flex items-center px-1 shrink-0 ${
                settings.collapseEmptyDailyEntries ? 'bg-emerald-500' : 'bg-neutral-600'
              }`}
              title="Toggle collapsing empty daily note entries"
            >
              <div
                className={`w-4 h-4 rounded-full bg-white transition-transform ${
                  settings.collapseEmptyDailyEntries ? 'translate-x-6' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* New Entry Position Selector */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold block">New Entry Position</label>
              <span className="text-[11px] font-mono opacity-70">
                {settings.dailyNotesInsertPosition === 'prepend' ? 'Top of file' : 'Bottom of file'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs font-semibold">
              {[
                { id: 'prepend', label: 'Top of file (Default)', desc: 'Newest entries first' },
                { id: 'append', label: 'Bottom of file', desc: 'Chronological order' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    onUpdateSettings({
                      ...settings,
                      dailyNotesInsertPosition: opt.id as 'prepend' | 'append',
                    })
                  }
                  className={`py-2 px-3 rounded-xl border text-center transition-all ${
                    settings.dailyNotesInsertPosition === opt.id ? 'ring-2' : ''
                  }`}
                  style={{
                    backgroundColor:
                      settings.dailyNotesInsertPosition === opt.id
                        ? theme.accentTonal
                        : theme.bgSurfaceContainer,
                    borderColor:
                      settings.dailyNotesInsertPosition === opt.id ? theme.accent : theme.border,
                    color:
                      settings.dailyNotesInsertPosition === opt.id
                        ? theme.accent
                        : theme.textPrimary,
                  }}
                >
                  <div>{opt.label}</div>
                  <div className="text-[10px] opacity-70 font-normal">{opt.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Auto-Created Entry Starter */}
          <div className="space-y-2 pt-2 border-t" style={{ borderColor: theme.border }}>
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold block">Auto-Created Entry Starter</label>
              <span className="text-[10px] font-mono opacity-70">
                {(settings.dailyNotesStarterMode ?? 'bullet') === 'bullet'
                  ? 'Default'
                  : settings.dailyNotesStarterMode}
              </span>
            </div>
            <p className="text-[11px]" style={{ color: theme.textSecondary }}>
              Line placed below a newly created daily heading when no custom template below is set.
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-semibold">
              {(
                [
                  {
                    id: 'bullet',
                    label: 'Clean bullet',
                    sample: '-',
                    desc: 'Lint-clean (Default)',
                  },
                  {
                    id: 'checkbox',
                    label: 'Clean checkbox',
                    sample: '- [ ]',
                    desc: 'Unchecked task',
                  },
                  {
                    id: 'spaced-bullet',
                    label: 'Spaced bullet',
                    sample: '- ',
                    desc: 'Trailing space',
                  },
                  {
                    id: 'none',
                    label: 'Heading only',
                    sample: '(empty)',
                    desc: 'No starter line',
                  },
                ] as {
                  id: DailyNotesStarterMode;
                  label: string;
                  sample: string;
                  desc: string;
                }[]
              ).map((opt) => {
                const isSelected = (settings.dailyNotesStarterMode ?? 'bullet') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        dailyNotesStarterMode: opt.id,
                      })
                    }
                    className={`py-2 px-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                      isSelected ? 'ring-2' : ''
                    }`}
                    style={{
                      backgroundColor: isSelected ? theme.accentTonal : theme.bgSurfaceContainer,
                      borderColor: isSelected ? theme.accent : theme.border,
                      color: isSelected ? theme.accent : theme.textPrimary,
                    }}
                  >
                    <div className="text-[11px] truncate">{opt.label}</div>
                    <div className="text-[10px] font-mono opacity-80 mt-0.5 truncate">
                      {opt.sample === '- ' ? '"- "' : opt.sample}
                    </div>
                    <div className="text-[10px] opacity-65 font-normal truncate">{opt.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Daily Note Section Template */}
          <div className="space-y-2 pt-2 border-t" style={{ borderColor: theme.border }}>
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold block">Daily Note Section Template</label>
              {(settings.dailyNotesTemplate || '').trim() && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSettings({
                      ...settings,
                      dailyNotesTemplate: '',
                    })
                  }
                  className="text-[11px] font-semibold hover:underline cursor-pointer"
                  style={{ color: theme.accent }}
                >
                  Clear
                </button>
              )}
            </div>
            <p className="text-[11px]" style={{ color: theme.textSecondary }}>
              Body inserted under newly created daily date headings. Supports{' '}
              <span className="font-mono">{'{{date}}'}</span> and{' '}
              <span className="font-mono">{'{{time}}'}</span>.
            </p>
            <div className="flex flex-wrap gap-1.5">
              {DAILY_TEMPLATE_PRESETS.map((preset) => {
                const isSelected =
                  (settings.dailyNotesTemplate || '').trim() === preset.template.trim();
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        dailyNotesTemplate: preset.template,
                      })
                    }
                    className="px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap"
                    style={{
                      backgroundColor: isSelected ? theme.accentTonal : theme.bgSurfaceContainer,
                      borderColor: isSelected ? theme.accent : theme.border,
                      color: isSelected ? theme.accent : theme.textPrimary,
                    }}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
            <textarea
              rows={3}
              value={settings.dailyNotesTemplate || ''}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  dailyNotesTemplate: e.target.value,
                })
              }
              placeholder="- (Leave empty to use Auto-Created Entry Starter)"
              className="w-full px-3 py-2 rounded-xl border text-xs outline-none font-mono resize-y"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
            />
          </div>

          {/* Task Rollover Options */}
          {(() => {
            const activeRolloverSet = getEffectiveRolloverMarkerSet(settings);
            const activeRolloverList = ROLLOVER_CONFIGURABLE_CHECKBOX_STATES.filter((s) =>
              activeRolloverSet.has(s.marker)
            ).map((s) => s.marker);
            const targetMode = settings.rolloverTargetStateMode ?? 'unchecked';
            const isDefaultRolloverConfig =
              targetMode === 'unchecked' &&
              activeRolloverList.length === DEFAULT_ROLLOVER_CHECKBOX_STATES.length &&
              DEFAULT_ROLLOVER_CHECKBOX_STATES.every((m) => activeRolloverSet.has(m));

            const handleToggleRolloverState = (marker: MarkdownCheckboxMarker) => {
              const nextSet = new Set(activeRolloverSet);
              if (nextSet.has(marker)) {
                nextSet.delete(marker);
              } else {
                nextSet.add(marker);
              }
              const nextList = ROLLOVER_CONFIGURABLE_CHECKBOX_STATES.filter((s) =>
                nextSet.has(s.marker)
              ).map((s) => s.marker);
              onUpdateSettings({
                ...settings,
                rolloverCheckboxStates: nextList,
              });
            };

            return (
              <div className="space-y-3 pt-2 border-t" style={{ borderColor: theme.border }}>
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <label className="text-xs font-semibold block">Task Rollover Options</label>
                    <p className="text-[11px]" style={{ color: theme.textSecondary }}>
                      Choose which checkbox states from past days appear in Roll Over and how they
                      are written into Today. In progress ([/]) lines remain on past days as a work
                      record and won&apos;t repeat once carried forward.
                    </p>
                  </div>
                  {!isDefaultRolloverConfig && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSettings({
                          ...settings,
                          rolloverCheckboxStates: [...DEFAULT_ROLLOVER_CHECKBOX_STATES],
                          rolloverTargetStateMode: 'unchecked',
                        })
                      }
                      className="text-[11px] font-semibold hover:underline cursor-pointer shrink-0 whitespace-nowrap"
                      style={{ color: theme.accent }}
                    >
                      Reset defaults
                    </button>
                  )}
                </div>

                {/* Custom list of checkbox states to roll over */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold">Included Checkbox States</span>
                    <span className="font-mono opacity-70">
                      {activeRolloverList.length} of {ROLLOVER_CONFIGURABLE_CHECKBOX_STATES.length}{' '}
                      selected
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                    {ROLLOVER_CONFIGURABLE_CHECKBOX_STATES.map((state) => {
                      const isEnabled = activeRolloverSet.has(state.marker);
                      return (
                        <button
                          key={state.stateKey}
                          type="button"
                          onClick={() => handleToggleRolloverState(state.marker)}
                          aria-pressed={isEnabled}
                          className="flex items-center gap-2 px-2.5 py-2 rounded-xl border text-left transition-colors cursor-pointer min-w-0"
                          style={{
                            backgroundColor: isEnabled ? state.bgTint : theme.bgSurfaceContainer,
                            borderColor: isEnabled ? state.borderTint : theme.border,
                            color: theme.textPrimary,
                          }}
                        >
                          <span
                            className="w-5 h-5 rounded-md border flex items-center justify-center shrink-0"
                            style={{
                              backgroundColor: isEnabled
                                ? state.bgTint
                                : 'rgba(148, 163, 184, 0.08)',
                              borderColor: isEnabled ? state.borderTint : theme.border,
                              color: isEnabled ? state.accentColor : theme.textSecondary,
                            }}
                            dangerouslySetInnerHTML={{
                              __html: getCheckboxIconSvg(state.marker, 12),
                            }}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-[11px] font-semibold truncate">{state.label}</div>
                            <div
                              className="text-[10px] font-mono opacity-70"
                              style={{ color: theme.textSecondary }}
                            >
                              {state.token}
                            </div>
                          </div>
                          <span
                            className="w-4 h-4 rounded border flex items-center justify-center shrink-0"
                            style={{
                              backgroundColor: isEnabled ? state.accentColor : 'transparent',
                              borderColor: isEnabled ? state.accentColor : theme.border,
                              color: '#ffffff',
                            }}
                          >
                            {isEnabled && <Check size={10} strokeWidth={3} />}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {activeRolloverList.length === 0 && (
                    <p
                      className="text-[11px] px-2.5 py-1.5 rounded-xl border"
                      style={{
                        borderColor: theme.border,
                        backgroundColor: theme.bgSurfaceContainer,
                        color: theme.textSecondary,
                      }}
                    >
                      No states selected — Daily Notes rollover counts and prompts are paused until
                      at least one state is enabled.
                    </p>
                  )}
                </div>

                {/* Toggle for rollover to unchecked or unchanged */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-semibold block">
                      State When Moved to Today
                    </label>
                    <span className="text-[10px] font-mono opacity-70">
                      {targetMode === 'unchecked' ? 'Reset to [ ]' : 'Keep original'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs font-semibold">
                    {[
                      {
                        id: 'unchecked' as const,
                        label: 'Reset to Unchecked [ ]',
                        desc: 'Clear status tags when moving',
                      },
                      {
                        id: 'unchanged' as const,
                        label: 'Keep State Unchanged',
                        desc: 'Preserve [>], [/], [!], etc.',
                      },
                    ].map((opt) => {
                      const active = targetMode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            onUpdateSettings({
                              ...settings,
                              rolloverTargetStateMode: opt.id,
                            })
                          }
                          className={`py-2 px-3 rounded-xl border text-center transition-all cursor-pointer ${
                            active ? 'ring-2' : ''
                          }`}
                          style={{
                            backgroundColor: active ? theme.accentTonal : theme.bgSurfaceContainer,
                            borderColor: active ? theme.accent : theme.border,
                            color: active ? theme.accent : theme.textPrimary,
                          }}
                        >
                          <div className="text-[11px]">{opt.label}</div>
                          <div className="text-[10px] opacity-70 font-normal">{opt.desc}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Live Header Preview Box */}
          <div
            className="p-3 rounded-2xl border"
            style={{
              backgroundColor: theme.bgSurfaceContainer,
              borderColor: theme.border,
            }}
          >
            <span className="text-[11px] font-semibold block mb-1 opacity-70">
              Live Daily Notes Header Preview:
            </span>
            <pre
              className="text-xs font-editor-mono whitespace-pre font-bold overflow-x-auto"
              style={{ color: theme.headerColor }}
            >
              {previewBlock}
            </pre>
          </div>
        </CollapsibleCard>

        {/* CATEGORY 5: Quick Add Preferences (+) */}
        <CollapsibleCard
          id="quickAdd"
          title="Quick Add Preferences (+)"
          summary="Default insertion position (top/bottom) and auto-close behavior"
          icon={<Plus size={18} />}
          isOpen={!!openCategories['quickAdd']}
          onToggle={toggleCategory}
          theme={theme}
        >
          <p className="text-xs" style={{ color: theme.textSecondary }}>
            Configure default append / prepend positions and auto-close behavior for the bottom bar
            Quick Add button.
          </p>

          {/* 1. todo.txt Append Position */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold flex items-center gap-1.5">
                <CheckSquare size={13} style={{ color: theme.accent }} />
                <span>todo.txt Insertion Position</span>
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs font-semibold">
              {[
                { id: 'top', label: 'Top of file (Default)', desc: 'At the very top of todo.txt' },
                {
                  id: 'bottom',
                  label: 'Bottom of active tasks',
                  desc: 'Above completed tasks (x ...)',
                },
              ].map((opt) => {
                const isSelected = (settings.quickAddTodoPosition ?? 'top') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        quickAddTodoPosition: opt.id as 'bottom' | 'top',
                      })
                    }
                    className={`py-2 px-3 rounded-xl border text-left transition-all cursor-pointer ${
                      isSelected ? 'ring-2' : ''
                    }`}
                    style={{
                      backgroundColor: isSelected ? theme.accentTonal : theme.bgSurfaceContainer,
                      borderColor: isSelected ? theme.accent : theme.border,
                      color: isSelected ? theme.accent : theme.textPrimary,
                    }}
                  >
                    <div>{opt.label}</div>
                    <div className="text-[10px] opacity-70 font-normal">{opt.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. daily-notes.md Insert Position */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold flex items-center gap-1.5">
                <Calendar size={13} style={{ color: theme.accent }} />
                <span>Daily Notes Insertion Position</span>
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs font-semibold">
              {[
                {
                  id: 'top',
                  label: "Top of today's heading (Default)",
                  desc: 'Under date heading (newest first)',
                },
                {
                  id: 'bottom',
                  label: "Bottom of today's heading",
                  desc: "End of today's section (chronological)",
                },
              ].map((opt) => {
                const isSelected = (settings.quickAddDailyNotesPosition ?? 'top') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        quickAddDailyNotesPosition: opt.id as 'top' | 'bottom',
                      })
                    }
                    className={`py-2 px-3 rounded-xl border text-left transition-all cursor-pointer ${
                      isSelected ? 'ring-2' : ''
                    }`}
                    style={{
                      backgroundColor: isSelected ? theme.accentTonal : theme.bgSurfaceContainer,
                      borderColor: isSelected ? theme.accent : theme.border,
                      color: isSelected ? theme.accent : theme.textPrimary,
                    }}
                  >
                    <div>{opt.label}</div>
                    <div className="text-[10px] opacity-70 font-normal">{opt.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. General Markdown Notes Insert Position */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold flex items-center gap-1.5">
                <Edit3 size={13} style={{ color: theme.accent }} />
                <span>Other Markdown Files Insertion Position</span>
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs font-semibold">
              {[
                {
                  id: 'bottom',
                  label: 'Bottom of document (Default)',
                  desc: 'Appends to end of note file',
                },
                { id: 'top', label: 'Top of document', desc: 'Prepends (preserving frontmatter)' },
              ].map((opt) => {
                const isSelected = (settings.quickAddMarkdownPosition ?? 'bottom') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        quickAddMarkdownPosition: opt.id as 'bottom' | 'top',
                      })
                    }
                    className={`py-2 px-3 rounded-xl border text-left transition-all cursor-pointer ${
                      isSelected ? 'ring-2' : ''
                    }`}
                    style={{
                      backgroundColor: isSelected ? theme.accentTonal : theme.bgSurfaceContainer,
                      borderColor: isSelected ? theme.accent : theme.border,
                      color: isSelected ? theme.accent : theme.textPrimary,
                    }}
                  >
                    <div>{opt.label}</div>
                    <div className="text-[10px] opacity-70 font-normal">{opt.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4. Submission Behavior */}
          <div className="space-y-2">
            <label className="text-xs font-semibold block">Quick Add Submission Behavior</label>
            <div className="grid grid-cols-2 gap-2 text-xs font-semibold">
              {[
                {
                  val: true,
                  label: 'Auto-close after adding (Default)',
                  desc: 'Closes bar and returns to view',
                },
                {
                  val: false,
                  label: 'Keep open for rapid multi-add',
                  desc: 'Input stays focused for more lines',
                },
              ].map((opt) => {
                const isSelected = (settings.quickAddAutoClose ?? true) === opt.val;
                return (
                  <button
                    key={String(opt.val)}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        quickAddAutoClose: opt.val,
                      })
                    }
                    className={`py-2 px-3 rounded-xl border text-left transition-all cursor-pointer ${
                      isSelected ? 'ring-2' : ''
                    }`}
                    style={{
                      backgroundColor: isSelected ? theme.accentTonal : theme.bgSurfaceContainer,
                      borderColor: isSelected ? theme.accent : theme.border,
                      color: isSelected ? theme.accent : theme.textPrimary,
                    }}
                  >
                    <div>{opt.label}</div>
                    <div className="text-[10px] opacity-70 font-normal">{opt.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 5. Notification Area & Lock Screen Quick Add + PWA Install */}
          <div className="pt-3 mt-1 border-t space-y-3" style={{ borderColor: theme.border }}>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="space-y-0.5">
                <div className="text-xs font-semibold flex items-center gap-1.5">
                  <Bell size={14} style={{ color: theme.accent }} />
                  <span>Notification Area &amp; Lock Screen Quick Add</span>
                </div>
                <p className="text-[11px] leading-relaxed" style={{ color: theme.textSecondary }}>
                  Keeps a persistent notification ready for fast single-line{' '}
                  <strong style={{ color: theme.textPrimary }}>Save Note</strong> and{' '}
                  <strong style={{ color: theme.textPrimary }}>Save Todo</strong> entry, and
                  automatically re-pins after each capture.
                </p>
              </div>

              <button
                type="button"
                disabled={isNotificationBusy || !isNotificationQuickAddSupported()}
                onClick={() => void handleToggleNotificationQuickAdd()}
                className="min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold border flex items-center justify-center gap-2 transition-all cursor-pointer shrink-0 disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
                style={
                  settings.notificationQuickAddEnabled && notificationPermission === 'granted'
                    ? {
                        backgroundColor: theme.accent,
                        borderColor: theme.accent,
                        color: theme.type === 'dark' ? '#000000' : '#ffffff',
                      }
                    : {
                        backgroundColor: theme.bgSurfaceContainer,
                        borderColor: theme.border,
                        color: theme.textPrimary,
                      }
                }
              >
                {settings.notificationQuickAddEnabled && notificationPermission === 'granted' ? (
                  <>
                    <Bell size={14} />
                    <span>Pinned (Tap to Disable)</span>
                  </>
                ) : (
                  <>
                    <BellOff size={14} />
                    <span>Pin Notification</span>
                  </>
                )}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span
                className="text-[11px] font-medium px-2.5 py-1 rounded-lg border"
                style={{
                  backgroundColor: theme.bgSurfaceContainer,
                  borderColor: theme.border,
                  color:
                    notificationPermission === 'granted'
                      ? theme.accent
                      : notificationPermission === 'denied'
                        ? '#f87171'
                        : theme.textSecondary,
                }}
              >
                Permission:{' '}
                {notificationPermission === 'granted'
                  ? 'Granted'
                  : notificationPermission === 'denied'
                    ? isNativeApk
                      ? 'Blocked in Android App Settings'
                      : 'Blocked in browser settings'
                    : notificationPermission === 'default'
                      ? 'Not yet requested'
                      : 'Unsupported on this browser'}
              </span>

              <span
                className="text-[11px] font-medium px-2.5 py-1 rounded-lg border"
                style={{
                  backgroundColor: theme.bgSurfaceContainer,
                  borderColor: theme.border,
                  color: inlineReplySupport === 'supported' ? theme.accent : '#fbbf24',
                }}
              >
                Inline Reply:{' '}
                {inlineReplySupport === 'supported'
                  ? isNativeApk
                    ? 'Supported (Native Android Shade)'
                    : 'Supported (No-App Entry)'
                  : inlineReplySupport === 'actions-only'
                    ? 'Unsupported on Desktop (Compact Popup on Tap)'
                    : 'Unsupported by Browser (Compact Popup on Tap)'}
              </span>

              {settings.notificationQuickAddEnabled && notificationPermission === 'granted' && (
                <button
                  type="button"
                  disabled={isNotificationBusy}
                  onClick={() => void handleRepinNotification()}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold border flex items-center gap-1.5 hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer disabled:opacity-50"
                  style={{ borderColor: theme.border, color: theme.textPrimary }}
                >
                  <RotateCw size={13} />
                  <span>Re-pin Notification</span>
                </button>
              )}

              {onOpenNotificationQuickAdd && (
                <button
                  type="button"
                  onClick={onOpenNotificationQuickAdd}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold border flex items-center gap-1.5 hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
                  style={{ borderColor: theme.border, color: theme.accent }}
                >
                  <Plus size={13} />
                  <span>Open Quick Capture</span>
                </button>
              )}
            </div>

            {inlineReplySupport !== 'supported' && (
              <div
                className="p-2.5 rounded-xl border text-[11px] leading-relaxed flex items-start gap-2"
                style={{
                  backgroundColor: theme.bgSurfaceContainer,
                  borderColor: theme.border,
                  color: theme.textSecondary,
                }}
              >
                <Info size={14} className="shrink-0 mt-0.5 text-amber-400" />
                <div>
                  <strong style={{ color: theme.textPrimary }}>
                    Typing inside notifications is unavailable in this browser.
                  </strong>{' '}
                  Direct shade text boxes (<code className="font-mono">type: &quot;text&quot;</code>
                  ) are supported on Chrome for Android; Firefox and desktop browsers omit inline
                  notification inputs. Tapping the pinned notification here opens a lightweight{' '}
                  <strong style={{ color: theme.textPrimary }}>Compact Quick Capture</strong> popup
                  without launching the full editor.
                </div>
              </div>
            )}

            {(notificationError || notificationPermission === 'denied') && (
              <div className="p-2.5 rounded-xl border border-amber-500/40 text-[11px] text-amber-300 leading-relaxed flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="min-w-0 break-words">
                  {notificationError ||
                    (inEmbeddedFrame
                      ? 'Notifications are blocked inside embedded preview frames. Open YAPTO in a standalone tab below to grant notification permission and test pinning.'
                      : 'Notifications are blocked. Open your browser or Android Site Settings for this app and allow Notifications, then tap Retry.')}
                </div>
                {isNotificationQuickAddSupported() &&
                  (!inEmbeddedFrame || notificationPermission === 'granted') && (
                    <button
                      type="button"
                      disabled={isNotificationBusy}
                      onClick={() => void handleRetryNotificationPin()}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold border border-amber-400/50 text-amber-200 hover:bg-amber-500/15 transition-colors flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer disabled:opacity-50"
                    >
                      <RotateCw size={13} className={isNotificationBusy ? 'animate-spin' : ''} />
                      <span>{isNotificationBusy ? 'Retrying...' : 'Retry'}</span>
                    </button>
                  )}
              </div>
            )}

            {inEmbeddedFrame && notificationPermission !== 'granted' && (
              <div
                className="p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                style={{
                  backgroundColor: theme.bgSurfaceContainer,
                  borderColor: theme.accent,
                }}
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <Info size={15} style={{ color: theme.accent }} className="shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold">Embedded Preview Frame Detected</div>
                    <p
                      className="text-[11px] leading-relaxed"
                      style={{ color: theme.textSecondary }}
                    >
                      Browsers block notification permission prompts inside cross-origin preview
                      iframes. Open YAPTO in a top-level tab to allow notifications and pin to your
                      system tray, or use{' '}
                      <strong style={{ color: theme.textPrimary }}>Open Quick Capture</strong> above
                      to test the capture modal here.
                    </p>
                  </div>
                </div>
                <a
                  href={standaloneUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold border flex items-center justify-center gap-1.5 transition-all shrink-0 whitespace-nowrap hover:opacity-90"
                  style={{
                    backgroundColor: theme.accent,
                    borderColor: theme.accent,
                    color: theme.type === 'dark' ? '#000000' : '#ffffff',
                  }}
                >
                  <ExternalLink size={13} />
                  <span>Open in Standalone Tab</span>
                </a>
              </div>
            )}

            {/* Install App (PWA) Sub-row */}
            <div
              className="p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                borderColor: theme.border,
              }}
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <Smartphone size={15} style={{ color: theme.accent }} className="shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold">Install App (Android / Desktop PWA)</div>
                  <p className="text-[11px] opacity-80" style={{ color: theme.textSecondary }}>
                    {isInstalled
                      ? 'Installed and running in standalone app mode with offline cache.'
                      : isInstallable || isIOS
                        ? 'Install YAPTO to your home screen for offline access and reliable tray notifications.'
                        : 'Use your browser menu (Install App / Add to Home Screen) to install YAPTO offline.'}
                  </p>
                </div>
              </div>
              <PWAInstallButton theme={theme} />
            </div>
          </div>
        </CollapsibleCard>

        {/* CATEGORY 6: Theme & Styling */}
        <CollapsibleCard
          id="theme"
          title="Theme & Styling"
          summary={`Active: ${theme.name} (10 color themes available)`}
          icon={<Palette size={18} />}
          isOpen={!!openCategories['theme']}
          onToggle={toggleCategory}
          theme={theme}
        >
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div>
              <p className="text-xs" style={{ color: theme.textSecondary }}>
                Choose from Atom One Dark, Material 3 Dark &amp; Light, Pure Black AMOLED, Dracula,
                Monokai, Nord, GitHub Light, Sepia Paper, and Solarized Light.
              </p>
              <p className="text-xs font-semibold mt-1" style={{ color: theme.accent }}>
                Currently active: {theme.name}
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenThemeModal}
              className="px-4 py-2 rounded-xl text-xs font-semibold border hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer shrink-0"
              style={{ borderColor: theme.border, color: theme.accent }}
            >
              Change Theme
            </button>
          </div>
        </CollapsibleCard>

        {/* CATEGORY 7: Cloud Sync & Redundancy */}
        <CollapsibleCard
          id="cloudSync"
          title="GitHub Sync & Redundancy"
          summary="GitHub repository synchronization"
          icon={<Cloud size={18} />}
          isOpen={!!openCategories['cloudSync']}
          onToggle={toggleCategory}
          theme={theme}
        >
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div>
              <p className="text-xs" style={{ color: theme.textSecondary }}>
                Synchronize notes directly with a GitHub repository with conflict resolution and
                overwrite confirmation.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {onOpenSetupGuide && (
                <button
                  type="button"
                  onClick={onOpenSetupGuide}
                  className="px-4 py-2 rounded-xl text-xs font-semibold border hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  style={{ borderColor: theme.border, color: theme.textPrimary }}
                >
                  Env &amp; Publish Guide
                </button>
              )}
              <button
                type="button"
                onClick={onOpenCloudModal}
                className="px-4 py-2 rounded-xl text-xs font-semibold border hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                style={{ borderColor: theme.border, color: theme.accent }}
              >
                Configure GitHub Sync
              </button>
            </div>
          </div>
        </CollapsibleCard>

        {/* CATEGORY 8: Backup, Restore & Local Export */}
        <CollapsibleCard
          id="backup"
          title="Backup, Restore & Local Export"
          summary="Export or restore .zip archives and .json workspace backups"
          icon={<Download size={18} />}
          isOpen={!!openCategories['backup']}
          onToggle={toggleCategory}
          theme={theme}
        >
          <p className="text-xs" style={{ color: theme.textSecondary }}>
            Export all documents as individual .txt and .md files in a structured .zip archive or a
            single .json snapshot, or import a previous backup anytime.
          </p>

          <input
            ref={restoreInputRef}
            type="file"
            accept=".zip,.json,application/zip,application/json"
            onChange={handleBackupFileSelected}
            className="hidden"
          />

          <div className="flex flex-col sm:flex-row flex-wrap gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => exportAllNotesZip(notes)}
              className="flex-1 min-w-[180px] px-4 py-2.5 rounded-xl text-xs font-semibold border flex items-center justify-center gap-2 transition-all cursor-pointer hover:bg-black/5 dark:hover:bg-white/5 active:scale-98 shadow-2xs"
              style={{
                borderColor: theme.accent,
                backgroundColor: theme.accentTonal,
                color: theme.accent,
              }}
            >
              <Archive size={15} />
              <span>Download All Notes (.zip)</span>
            </button>

            <button
              type="button"
              onClick={() => StorageService.exportAllNotesJson(notes)}
              className="px-4 py-2.5 rounded-xl text-xs font-semibold border flex items-center justify-center gap-2 transition-all cursor-pointer hover:bg-black/5 dark:hover:bg-white/5 active:scale-98"
              style={{ borderColor: theme.border, color: theme.textPrimary }}
            >
              <Download size={15} />
              <span>Download Backup (.json)</span>
            </button>

            {onRestoreNotes && (
              <button
                type="button"
                disabled={isParsingRestore}
                onClick={() => restoreInputRef.current?.click()}
                className="px-4 py-2.5 rounded-xl text-xs font-semibold border flex items-center justify-center gap-2 transition-all cursor-pointer hover:bg-black/5 dark:hover:bg-white/5 active:scale-98 disabled:opacity-50"
                style={{ borderColor: theme.border, color: theme.textPrimary }}
              >
                <Upload size={15} />
                <span>
                  {isParsingRestore ? 'Reading backup...' : 'Import Backup (.zip / .json)'}
                </span>
              </button>
            )}
          </div>

          {restoreError && (
            <div className="p-2.5 rounded-xl border border-red-500/40 text-xs text-red-400">
              {restoreError}
            </div>
          )}
        </CollapsibleCard>

        {/* CATEGORY 9: About Yet Another PlainText Organizer */}
        <CollapsibleCard
          id="about"
          title="About Yet Another PlainText Organizer"
          summary="YAPTO plain-text philosophy, formats & portable workflows"
          icon={<Info size={18} />}
          isOpen={!!openCategories['about']}
          onToggle={toggleCategory}
          theme={theme}
        >
          <div
            className="flex items-center gap-3 pb-3 border-b"
            style={{ borderColor: theme.border }}
          >
            <BrandMark size={32} accentColor={theme.accent} />
            <div className="min-w-0">
              <div className="text-sm font-bold truncate" style={{ color: theme.textPrimary }}>
                Yet Another PlainText Organizer (YAPTO)
              </div>
              <div
                className="text-[11px] font-mono opacity-75 truncate"
                style={{ color: theme.textSecondary }}
              >
                Markdown · Daily Notes · todo.txt · Cloud Sync
              </div>
            </div>
          </div>

          <p className="text-xs leading-relaxed" style={{ color: theme.textSecondary }}>
            Offline-first plain-text Markdown notebook, Daily Notes journal, and todo.txt task
            organizer built for speed and longevity with zero proprietary lock-in.
          </p>

          <div className="divide-y text-xs border-t" style={{ borderColor: theme.border }}>
            <div className="py-2 flex items-center justify-between gap-4">
              <span className="opacity-75" style={{ color: theme.textSecondary }}>
                Formats
              </span>
              <span className="font-mono font-medium text-right">.md · .txt · todo.txt</span>
            </div>
            <div className="py-2 flex items-center justify-between gap-4">
              <span className="opacity-75" style={{ color: theme.textSecondary }}>
                Markdown Tooling
              </span>
              <span className="font-mono font-medium text-right">
                Prettier · markdownlint Fix · [[Wiki-Links]]
              </span>
            </div>
            <div className="py-2 flex items-center justify-between gap-4">
              <span className="opacity-75" style={{ color: theme.textSecondary }}>
                Task Extensions
              </span>
              <span className="font-mono font-medium text-right">
                due: · t: · rec: · h:1 · status:cancelled
              </span>
            </div>
            <div className="py-2 flex items-center justify-between gap-4">
              <span className="opacity-75" style={{ color: theme.textSecondary }}>
                Cloud Sync
              </span>
              <span className="font-mono font-medium text-right">GitHub</span>
            </div>
            <div className="py-2 flex items-center justify-between gap-4">
              <span className="opacity-75" style={{ color: theme.textSecondary }}>
                Exports &amp; Restore
              </span>
              <span className="font-mono font-medium text-right">HTML · PDF · .zip · .json</span>
            </div>
          </div>
        </CollapsibleCard>
      </div>

      {/* Backup Restore Preview Modal */}
      {restorePreview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs select-none"
          onClick={() => setRestorePreview(null)}
        >
          <div
            className="w-full max-w-md rounded-3xl p-5 border shadow-2xl space-y-4 animate-in fade-in zoom-in-95 duration-150"
            style={{
              backgroundColor: theme.bgSurface,
              borderColor: theme.border,
              color: theme.textPrimary,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold">Restore Backup</h3>
                <p
                  className="text-xs mt-0.5 font-mono truncate max-w-[300px]"
                  style={{ color: theme.textSecondary }}
                >
                  {restorePreview.fileName} ({restorePreview.sourceFormat.toUpperCase()})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRestorePreview(null)}
                className="p-1.5 rounded-full hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div
              className="p-3 rounded-2xl border text-xs space-y-1.5"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                borderColor: theme.border,
              }}
            >
              <div className="flex items-center justify-between">
                <span style={{ color: theme.textSecondary }}>Notes detected</span>
                <span className="font-bold font-mono">{restorePreview.notes.length}</span>
              </div>
              <div className="flex items-center justify-between">
                <span style={{ color: theme.textSecondary }}>Folders</span>
                <span className="font-mono text-right truncate max-w-[220px]">
                  {formatBackupFoldersPreview(restorePreview.folders)}
                </span>
              </div>
              {restorePreview.existingMatches > 0 && (
                <div className="flex items-center justify-between">
                  <span style={{ color: theme.textSecondary }}>Matching existing paths</span>
                  <span className="font-semibold text-amber-400 font-mono">
                    {restorePreview.existingMatches}
                  </span>
                </div>
              )}
              {restorePreview.skippedFiles.length > 0 && (
                <div
                  className="pt-1 border-t text-[11px]"
                  style={{ borderColor: theme.border, color: theme.textSecondary }}
                >
                  Skipped {restorePreview.skippedFiles.length} unsupported{' '}
                  {restorePreview.skippedFiles.length === 1 ? 'file' : 'files'}.
                </div>
              )}
            </div>

            <div className="space-y-2">
              <label className="text-xs font-semibold block">Restore Mode</label>
              <div className="grid grid-cols-1 gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setRestoreMode('merge')}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                    restoreMode === 'merge' ? 'ring-2' : ''
                  }`}
                  style={{
                    backgroundColor:
                      restoreMode === 'merge' ? theme.accentTonal : theme.bgSurfaceContainer,
                    borderColor: restoreMode === 'merge' ? theme.accent : theme.border,
                    color: restoreMode === 'merge' ? theme.accent : theme.textPrimary,
                  }}
                >
                  <div className="font-semibold">Merge with Workspace (Recommended)</div>
                  <div className="text-[11px] opacity-80 font-normal mt-0.5">
                    Adds new notes and updates matching filenames/paths while preserving other
                    existing notes.
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setRestoreMode('replace')}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                    restoreMode === 'replace' ? 'ring-2' : ''
                  }`}
                  style={{
                    backgroundColor:
                      restoreMode === 'replace'
                        ? 'rgba(239, 68, 68, 0.12)'
                        : theme.bgSurfaceContainer,
                    borderColor: restoreMode === 'replace' ? '#ef4444' : theme.border,
                    color: restoreMode === 'replace' ? '#f87171' : theme.textPrimary,
                  }}
                >
                  <div className="font-semibold flex items-center gap-1.5">
                    <AlertTriangle size={13} />
                    <span>Replace Entire Workspace</span>
                  </div>
                  <div className="text-[11px] opacity-80 font-normal mt-0.5">
                    Replaces all current notes with only the contents of this backup archive.
                  </div>
                </button>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setRestorePreview(null)}
                className="px-4 py-2 rounded-xl border text-xs font-semibold hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
                style={{ borderColor: theme.border }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmRestore}
                className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                  restoreMode === 'replace' ? 'bg-red-500 hover:bg-red-600 text-white' : ''
                }`}
                style={
                  restoreMode === 'merge'
                    ? {
                        backgroundColor: theme.accent,
                        color: theme.type === 'dark' ? '#000000' : '#ffffff',
                      }
                    : undefined
                }
              >
                {restoreMode === 'replace' ? 'Replace Workspace' : 'Merge Backup'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
