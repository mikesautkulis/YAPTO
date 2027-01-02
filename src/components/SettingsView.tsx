import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Folder,
  Info,
  Palette,
  PenLine,
  PlusCircle,
  RotateCcw,
  Search,
  Settings,
  X,
} from 'lucide-react';
import { AppSettings, NoteFile, ThemeDefinition, ToastOptions } from '../types';
import { WorkspaceDirectoryState } from '../services/directoryStorageService';
import {
  DEFAULT_BOTTOM_NAV_BAR,
  DEFAULT_MARKDOWN_HELPER_BAR,
  DEFAULT_SETTINGS,
  DEFAULT_TODO_HELPER_BAR,
} from '../services/storageService';
import { DEFAULT_TODAY_SECTION_ORDER } from '../utils/todaySections';
import { isNativeAndroidRuntime } from '../services/yaptoNativeBridge';
import { usePWAInstall } from '../hooks/usePWAInstall';
import {
  detectNotificationInlineReplySupport,
  dismissQuickAddNotification,
  enableAndPinQuickAddNotification,
  getNotificationPermissionState,
  isEmbeddedPreviewFrame,
  pinQuickAddNotification,
  resolveNotificationQuickAddStatus,
  retryEnableAndPinQuickAddNotification,
} from '../utils/notificationQuickAdd';
import type { BackupRestoreMode, ParsedBackupPreview } from '../utils/backupImport';
import { getErrorMessage } from '../utils/errorUtils';
import {
  ALL_SETTINGS_CATEGORY_IDS,
  DailyNotesSubTab,
  matchSettingsCategory,
  resolveSettingsCategoryTarget,
  SettingsCategoryId,
} from './settings/settingsSearchIndex';

const LookSettingsSection = lazy(() =>
  import('./settings/LookSettingsSection').then((m) => ({
    default: m.LookSettingsSection,
  }))
);
const EditorSettingsSection = lazy(() =>
  import('./settings/EditorSettingsSection').then((m) => ({
    default: m.EditorSettingsSection,
  }))
);
const TasksSettingsSection = lazy(() =>
  import('./settings/TasksSettingsSection').then((m) => ({
    default: m.TasksSettingsSection,
  }))
);
const DailyNotesSettingsSection = lazy(() =>
  import('./settings/DailyNotesSettingsSection').then((m) => ({
    default: m.DailyNotesSettingsSection,
  }))
);
const QuickAddAndTraySettingsPanel = lazy(() =>
  import('./settings/QuickAddAndTraySettingsPanel').then((m) => ({
    default: m.QuickAddAndTraySettingsPanel,
  }))
);
const SyncAndBackupSettingsSection = lazy(() =>
  import('./settings/SyncAndBackupSettingsSection').then((m) => ({
    default: m.SyncAndBackupSettingsSection,
  }))
);
const WorkspaceSettingsSection = lazy(() =>
  import('./settings/WorkspaceSettingsSection').then((m) => ({
    default: m.WorkspaceSettingsSection,
  }))
);
const AboutSettingsSection = lazy(() =>
  import('./settings/AboutSettingsSection').then((m) => ({
    default: m.AboutSettingsSection,
  }))
);
const BackupRestoreModal = lazy(() =>
  import('./settings/BackupRestoreModal').then((m) => ({ default: m.BackupRestoreModal }))
);

interface CategoryVisualMeta {
  id: SettingsCategoryId;
  title: string;
  description: string;
  icon: React.ReactNode;
}

const CATEGORY_META: Record<SettingsCategoryId, CategoryVisualMeta> = {
  look: {
    id: 'look',
    title: 'Look',
    description: 'Themes, fonts, app icon, and bottom bar',
    icon: <Palette size={17} />,
  },
  editor: {
    id: 'editor',
    title: 'Editor',
    description: 'Markdown view, CSV colors, format, lint, spell check',
    icon: <PenLine size={17} />,
  },
  tasks: {
    id: 'tasks',
    title: 'Tasks',
    description: 'Tags, visibility defaults, completion, task bar',
    icon: <CheckSquare size={17} />,
  },
  daily: {
    id: 'daily',
    title: 'Daily',
    description: 'Date format, templates, calendar, and reminders',
    icon: <Calendar size={17} />,
  },
  capture: {
    id: 'capture',
    title: 'Capture',
    description: 'Quick Add, tray capture, shortcuts, and app install',
    icon: <PlusCircle size={17} />,
  },
  sync: {
    id: 'sync',
    title: 'Sync',
    description: 'GitHub sync, exports, and backup restore',
    icon: <Cloud size={17} />,
  },
  files: {
    id: 'files',
    title: 'Files',
    description: 'Notebook folder, paths, new notes, and snapshots',
    icon: <Folder size={17} />,
  },
  about: {
    id: 'about',
    title: 'About',
    description: 'Build info, guide, changelog, and formats',
    icon: <Info size={17} />,
  },
};

interface SettingsViewProps {
  settings: AppSettings;
  theme: ThemeDefinition;
  notes: NoteFile[];
  onUpdateSettings: (newSettings: AppSettings) => void;
  onOpenCloudModal: () => void;
  onOpenSetupGuide?: () => void;
  onRestoreNotes?: (nextNotes: NoteFile[], summaryText: string) => void;
  onOpenNotificationQuickAdd?: () => void;
  onNotify?: (msg: string, options?: ToastOptions) => void;
  directoryState?: WorkspaceDirectoryState;
  directoryBusy?: boolean;
  onPickDirectory?: () => void;
  onGrantDirectoryPermission?: () => void;
  onReloadFromDirectory?: () => void;
  onWriteAllToDirectory?: () => void;
  onUnlinkDirectory?: () => void;
  focusCategory?: string | null;
  onConsumeFocusCategory?: () => void;
  onJumpToReminderLine?: (lineIndex: number) => void;
  onRegisterBackHandler?: (handler: (() => boolean) | null) => void;
  onOpenVersionHistory?: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  theme,
  notes,
  onUpdateSettings,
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
  onJumpToReminderLine,
  onRegisterBackHandler,
  onOpenVersionHistory,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<SettingsCategoryId>('look');
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const [dailyNotesTab, setDailyNotesTab] = useState<DailyNotesSubTab>('format');

  const detailScrollRef = useRef<HTMLDivElement>(null);
  const aboutBackHandlerRef = useRef<(() => boolean) | null>(null);
  const [hasAboutBackLayer, setHasAboutBackLayer] = useState(false);

  const registerAboutBack = useCallback((handler: (() => boolean) | null) => {
    aboutBackHandlerRef.current = handler;
    setHasAboutBackLayer(Boolean(handler));
  }, []);

  const restoreInputRef = useRef<HTMLInputElement>(null);
  const [restorePreview, setRestorePreview] = useState<ParsedBackupPreview | null>(null);
  const [restoreMode, setRestoreMode] = useState<BackupRestoreMode>('merge');
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [isParsingRestore, setIsParsingRestore] = useState(false);

  useEffect(() => {
    if (!onRegisterBackHandler) return;
    const isNarrowViewport = () =>
      typeof window !== 'undefined' ? window.innerWidth < 768 : false;
    const hasLayer =
      Boolean(restorePreview) || hasAboutBackLayer || (mobileDetailOpen && isNarrowViewport());
    if (!hasLayer) {
      onRegisterBackHandler(null);
      return;
    }
    onRegisterBackHandler(() => {
      if (restorePreview) {
        setRestorePreview(null);
        return true;
      }
      if (aboutBackHandlerRef.current?.()) {
        return true;
      }
      if (mobileDetailOpen && isNarrowViewport()) {
        setMobileDetailOpen(false);
        return true;
      }
      return false;
    });
    return () => onRegisterBackHandler(null);
  }, [onRegisterBackHandler, restorePreview, hasAboutBackLayer, mobileDetailOpen]);

  const { isInstalled, isInstallable, isIOS } = usePWAInstall();
  const isNativeApk = isNativeAndroidRuntime();
  const [notificationPermission, setNotificationPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() => getNotificationPermissionState());
  const [notificationError, setNotificationError] = useState<string | null>(null);
  const [isNotificationBusy, setIsNotificationBusy] = useState(false);

  useEffect(() => {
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

  const openCategory = useCallback(
    (rawId: string, options?: { dailyTab?: DailyNotesSubTab; clearSearch?: boolean }) => {
      const resolved = resolveSettingsCategoryTarget(rawId);
      setActiveCategory(resolved.category);
      setMobileDetailOpen(true);
      const nextDailyTab = options?.dailyTab ?? resolved.dailyTab;
      if (nextDailyTab) {
        setDailyNotesTab(nextDailyTab);
      }
      if (options?.clearSearch) {
        setSearchQuery('');
      }
      requestAnimationFrame(() => {
        detailScrollRef.current?.scrollTo({ top: 0, behavior: 'auto' });
      });
    },
    []
  );

  useEffect(() => {
    if (!focusCategory) return;
    openCategory(focusCategory, { clearSearch: true });
    onConsumeFocusCategory?.();
  }, [focusCategory, openCategory, onConsumeFocusCategory]);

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
      const { parseBackupFile } = await import('../utils/backupImport');
      const parsed = await parseBackupFile(file, notes);
      setRestorePreview(parsed);
      setRestoreMode('merge');
    } catch (err: unknown) {
      setRestoreError(getErrorMessage(err, 'Unable to read the selected backup file.'));
    } finally {
      setIsParsingRestore(false);
    }
  };

  const handleConfirmRestore = async () => {
    if (!restorePreview || !onRestoreNotes) return;
    const { applyBackupRestore } = await import('../utils/backupImport');
    const { nextNotes, summaryText } = applyBackupRestore(notes, restorePreview.notes, restoreMode);
    onRestoreNotes(nextNotes, summaryText);
    setRestorePreview(null);
    setRestoreError(null);
  };

  // Live quiet status summaries
  const activeFolderLabel =
    directoryState?.folderLabel || settings.directoryStorage?.folderLabel || 'No folder linked';
  const themeLabel = settings.themeMode === 'system' ? `${theme.name} (Auto)` : theme.name;
  const csvPaletteLabel = settings.csvColorPalette === 'theme' ? 'Theme CSV' : 'Rainbow CSV';
  const projectCount = (settings.customProjects || []).length;
  const contextCount = (settings.customContexts || []).length;
  const trayLabel =
    settings.notificationQuickAddEnabled && notificationPermission === 'granted'
      ? 'Tray pinned'
      : 'Tray off';
  const githubConnected = Boolean(settings.cloudSync?.github?.connected);
  const githubRepoLabel = settings.cloudSync?.github?.repo || 'repo';

  const summaryById: Record<SettingsCategoryId, string> = useMemo(
    () => ({
      look: `${themeLabel} · ${settings.fontSize || 15}px ${settings.fontFamily || 'monospace'}`,
      editor: `${settings.defaultMarkdownView === 'preview' ? 'Preview' : 'Edit'} · ${csvPaletteLabel}`,
      tasks: `${projectCount} projects · ${contextCount} contexts`,
      daily: `${settings.dailyNotesDateFormat} · ${(settings.dailyRemindersEnabled ?? true) ? 'Reminders on' : 'Reminders off'}`,
      capture: `${trayLabel} · ${settings.quickAddAutoClose === false ? 'Keep open' : 'Auto-close'}`,
      sync: githubConnected ? `Connected · ${githubRepoLabel}` : 'Local exports · GitHub optional',
      files: `${activeFolderLabel} · ${settings.defaultLaunchView || 'todo'}`,
      about: 'Guide, changelog, and formats',
    }),
    [
      themeLabel,
      settings.fontSize,
      settings.fontFamily,
      settings.defaultMarkdownView,
      csvPaletteLabel,
      projectCount,
      contextCount,
      settings.dailyNotesDateFormat,
      settings.dailyRemindersEnabled,
      trayLabel,
      settings.quickAddAutoClose,
      githubConnected,
      githubRepoLabel,
      activeFolderLabel,
      settings.defaultLaunchView,
    ]
  );

  const isSearching = searchQuery.trim().length > 0;

  const searchResults = useMemo(() => {
    const results = {} as Record<SettingsCategoryId, ReturnType<typeof matchSettingsCategory>>;
    for (const id of ALL_SETTINGS_CATEGORY_IDS) {
      results[id] = matchSettingsCategory(id, searchQuery, summaryById[id]);
    }
    return results;
  }, [searchQuery, summaryById]);

  const visibleCategoryIds = ALL_SETTINGS_CATEGORY_IDS.filter((id) => searchResults[id].matches);

  useEffect(() => {
    if (!isSearching) return;
    const dailyMatch = searchResults.daily;
    if (dailyMatch.matches && dailyMatch.suggestedDailyTab) {
      setDailyNotesTab(dailyMatch.suggestedDailyTab);
    }
    if (
      visibleCategoryIds.length > 0 &&
      !visibleCategoryIds.includes(activeCategory) &&
      typeof window !== 'undefined' &&
      window.innerWidth >= 768
    ) {
      setActiveCategory(visibleCategoryIds[0]);
    }
  }, [isSearching, searchResults, visibleCategoryIds, activeCategory]);

  // Scoped per-group resets
  const resetLookSection = () => {
    onUpdateSettings({
      ...settings,
      editorTheme: DEFAULT_SETTINGS.editorTheme,
      themeMode: DEFAULT_SETTINGS.themeMode,
      autoLightTheme: DEFAULT_SETTINGS.autoLightTheme,
      autoDarkTheme: DEFAULT_SETTINGS.autoDarkTheme,
      fontSize: DEFAULT_SETTINGS.fontSize,
      fontFamily: DEFAULT_SETTINGS.fontFamily,
      bottomNavBar: DEFAULT_BOTTOM_NAV_BAR,
    });
    onNotify?.('Look settings restored to defaults');
  };

  const resetEditorSection = () => {
    onUpdateSettings({
      ...settings,
      defaultMarkdownView: DEFAULT_SETTINGS.defaultMarkdownView,
      showUnlinkedMentions: DEFAULT_SETTINGS.showUnlinkedMentions,
      cursorPositionOnOpen: DEFAULT_SETTINGS.cursorPositionOnOpen,
      indentSpaces: DEFAULT_SETTINGS.indentSpaces,
      csvHighlightMode: DEFAULT_SETTINGS.csvHighlightMode,
      csvColorPalette: DEFAULT_SETTINGS.csvColorPalette,
      autoOutdentSublists: DEFAULT_SETTINGS.autoOutdentSublists,
      formatMarkdownOnSave: DEFAULT_SETTINGS.formatMarkdownOnSave,
      semanticLineBreaks: DEFAULT_SETTINGS.semanticLineBreaks,
      enableMarkdownLint: DEFAULT_SETTINGS.enableMarkdownLint,
      enableSpellCheck: DEFAULT_SETTINGS.enableSpellCheck,
      spellCheckTodoTitles: DEFAULT_SETTINGS.spellCheckTodoTitles,
      markdownHelperBar: DEFAULT_MARKDOWN_HELPER_BAR,
    });
    onNotify?.('Editor settings restored to defaults');
  };

  const resetTasksSection = () => {
    onUpdateSettings({
      ...settings,
      customProjects: [...(DEFAULT_SETTINGS.customProjects ?? [])],
      customContexts: [...(DEFAULT_SETTINGS.customContexts ?? [])],
      showHiddenTasks: DEFAULT_SETTINGS.showHiddenTasks,
      hideFutureThresholdTasks: DEFAULT_SETTINGS.hideFutureThresholdTasks,
      hideSomedayZTasks: DEFAULT_SETTINGS.hideSomedayZTasks,
      todoCompletionBehavior: DEFAULT_SETTINGS.todoCompletionBehavior,
      todoDisplayMode: DEFAULT_SETTINGS.todoDisplayMode,
      todoHelperBar: DEFAULT_TODO_HELPER_BAR,
    });
    onNotify?.('Task settings restored to defaults');
  };

  const resetDailySection = () => {
    onUpdateSettings({
      ...settings,
      dailyNotesDateFormat: DEFAULT_SETTINGS.dailyNotesDateFormat,
      dailyNotesTimeFormat: DEFAULT_SETTINGS.dailyNotesTimeFormat,
      dailyNotesHeaderLevel: DEFAULT_SETTINGS.dailyNotesHeaderLevel,
      dailyNotesInsertPosition: DEFAULT_SETTINGS.dailyNotesInsertPosition,
      dailyNotesStarterMode: DEFAULT_SETTINGS.dailyNotesStarterMode,
      dailyNotesEmptyStarterDefaultMigrated: DEFAULT_SETTINGS.dailyNotesEmptyStarterDefaultMigrated,
      dailyNotesTemplate: DEFAULT_SETTINGS.dailyNotesTemplate,
      dailyRecurringChecklist: DEFAULT_SETTINGS.dailyRecurringChecklist,
      archiveToDailyNotes: DEFAULT_SETTINGS.archiveToDailyNotes,
      collapseEmptyDailyEntries: DEFAULT_SETTINGS.collapseEmptyDailyEntries,
      rolloverLookbackDays: DEFAULT_SETTINGS.rolloverLookbackDays,
      dailyRemindersEnabled: DEFAULT_SETTINGS.dailyRemindersEnabled,
      dailyReminderSnoozeMinutes: DEFAULT_SETTINGS.dailyReminderSnoozeMinutes,
      dailyCalendarLineStyle: DEFAULT_SETTINGS.dailyCalendarLineStyle,
      dailyCalendarDefaultReminderOffset: DEFAULT_SETTINGS.dailyCalendarDefaultReminderOffset,
      dailyCalendarTimeStyle: DEFAULT_SETTINGS.dailyCalendarTimeStyle,
      dailyCalendarIncludeAllDay: DEFAULT_SETTINGS.dailyCalendarIncludeAllDay,
      dailyCalendarIncludeEndTime: DEFAULT_SETTINGS.dailyCalendarIncludeEndTime,
      dailyCalendarIncludeLocation: DEFAULT_SETTINGS.dailyCalendarIncludeLocation,
      dailyCalendarIncludeCalendarName: DEFAULT_SETTINGS.dailyCalendarIncludeCalendarName,
      dailyCalendarSubheading: DEFAULT_SETTINGS.dailyCalendarSubheading,
      dailyCalendarExcludedIds: [...(DEFAULT_SETTINGS.dailyCalendarExcludedIds ?? [])],
      dailyCalendarAutoImportToday: DEFAULT_SETTINGS.dailyCalendarAutoImportToday,
      todaySectionOrder: [...DEFAULT_TODAY_SECTION_ORDER],
    });
    onNotify?.('Daily settings restored to defaults');
  };

  const resetCaptureSection = () => {
    onUpdateSettings({
      ...settings,
      quickAddTodoPosition: DEFAULT_SETTINGS.quickAddTodoPosition,
      quickAddDailyNotesPosition: DEFAULT_SETTINGS.quickAddDailyNotesPosition,
      quickAddMarkdownPosition: DEFAULT_SETTINGS.quickAddMarkdownPosition,
      quickAddAutoClose: DEFAULT_SETTINGS.quickAddAutoClose,
    });
    onNotify?.('Capture settings restored to defaults');
  };

  const resetFilesSection = () => {
    onUpdateSettings({
      ...settings,
      todoFilePath: DEFAULT_SETTINGS.todoFilePath,
      doneFilePath: DEFAULT_SETTINGS.doneFilePath,
      dailyNotesFileName: DEFAULT_SETTINGS.dailyNotesFileName,
      newNoteFilenameFormat: DEFAULT_SETTINGS.newNoteFilenameFormat,
      newNoteFileExtension: DEFAULT_SETTINGS.newNoteFileExtension,
      newNoteCreationMode: DEFAULT_SETTINGS.newNoteCreationMode,
      defaultLaunchView: DEFAULT_SETTINGS.defaultLaunchView,
      templatesFolderPath: DEFAULT_SETTINGS.templatesFolderPath,
      assetsFolderPath: DEFAULT_SETTINGS.assetsFolderPath,
      snapshotsEnabled: DEFAULT_SETTINGS.snapshotsEnabled,
      maxSnapshotsPerNote: DEFAULT_SETTINGS.maxSnapshotsPerNote,
    });
    onNotify?.('File and folder defaults restored');
  };

  const resetHandlerById: Partial<Record<SettingsCategoryId, () => void>> = {
    look: resetLookSection,
    editor: resetEditorSection,
    tasks: resetTasksSection,
    daily: resetDailySection,
    capture: resetCaptureSection,
    files: resetFilesSection,
  };

  const renderCategoryBody = (category: SettingsCategoryId) => {
    const fallback = (
      <div className="py-6 text-xs" style={{ color: theme.textSecondary }}>
        Loading settings...
      </div>
    );

    switch (category) {
      case 'look':
        return (
          <Suspense fallback={fallback}>
            <LookSettingsSection
              settings={settings}
              theme={theme}
              isNativeApk={isNativeApk}
              onUpdateSettings={onUpdateSettings}
              onNotify={onNotify}
            />
          </Suspense>
        );
      case 'editor':
        return (
          <Suspense fallback={fallback}>
            <EditorSettingsSection
              settings={settings}
              theme={theme}
              onUpdateSettings={onUpdateSettings}
            />
          </Suspense>
        );
      case 'tasks':
        return (
          <Suspense fallback={fallback}>
            <TasksSettingsSection
              settings={settings}
              theme={theme}
              onUpdateSettings={onUpdateSettings}
            />
          </Suspense>
        );
      case 'daily':
        return (
          <Suspense fallback={fallback}>
            <DailyNotesSettingsSection
              settings={settings}
              theme={theme}
              notes={notes}
              activeTab={dailyNotesTab}
              onSelectTab={setDailyNotesTab}
              onUpdateSettings={onUpdateSettings}
              onJumpToWorkspacePaths={() => openCategory('files')}
              onJumpToReminderLine={onJumpToReminderLine}
              onNotify={onNotify}
            />
          </Suspense>
        );
      case 'capture':
        return (
          <Suspense fallback={fallback}>
            <QuickAddAndTraySettingsPanel
              noBorderTop
              settings={settings}
              theme={theme}
              onUpdateSettings={onUpdateSettings}
              isNativeApk={isNativeApk}
              inEmbeddedFrame={inEmbeddedFrame}
              standaloneUrl={standaloneUrl}
              notificationPermission={notificationPermission}
              inlineReplySupport={inlineReplySupport}
              isNotificationBusy={isNotificationBusy}
              notificationError={notificationError}
              onToggleNotificationQuickAdd={() => void handleToggleNotificationQuickAdd()}
              onRepinNotification={() => void handleRepinNotification()}
              onRetryNotificationPin={() => void handleRetryNotificationPin()}
              onOpenNotificationQuickAdd={onOpenNotificationQuickAdd}
              onNotify={onNotify}
              isInstalled={isInstalled}
              isInstallable={isInstallable}
              isIOS={isIOS}
            />
          </Suspense>
        );
      case 'sync':
        return (
          <Suspense fallback={fallback}>
            <SyncAndBackupSettingsSection
              theme={theme}
              notes={notes}
              syncStatusText={githubConnected ? `Connected (${githubRepoLabel})` : 'Not connected'}
              onOpenCloudModal={onOpenCloudModal}
              onOpenSetupGuide={onOpenSetupGuide}
              onRestoreNotes={onRestoreNotes}
              restoreInputRef={restoreInputRef}
              isParsingRestore={isParsingRestore}
              restoreError={restoreError}
              onBackupFileSelected={handleBackupFileSelected}
            />
          </Suspense>
        );
      case 'files':
        return (
          <Suspense fallback={fallback}>
            <WorkspaceSettingsSection
              settings={settings}
              theme={theme}
              isNativeApk={isNativeApk}
              directoryState={directoryState}
              directoryBusy={directoryBusy}
              onUpdateSettings={onUpdateSettings}
              onPickDirectory={onPickDirectory}
              onGrantDirectoryPermission={onGrantDirectoryPermission}
              onReloadFromDirectory={onReloadFromDirectory}
              onWriteAllToDirectory={onWriteAllToDirectory}
              onUnlinkDirectory={onUnlinkDirectory}
              onOpenVersionHistory={onOpenVersionHistory}
            />
          </Suspense>
        );
      case 'about':
        return (
          <Suspense fallback={fallback}>
            <AboutSettingsSection
              settings={settings}
              theme={theme}
              onRegisterBackHandler={registerAboutBack}
            />
          </Suspense>
        );
    }
  };

  const activeMeta = CATEGORY_META[activeCategory];
  const activeReset = resetHandlerById[activeCategory];

  const renderSearchBox = (inputAriaLabel: string) => (
    <div
      className="min-h-[40px] md:min-h-[36px] flex items-center gap-2 px-2.5 rounded-[2px] border"
      style={{ backgroundColor: theme.bgSurfaceContainer, borderColor: theme.border }}
    >
      <Search size={15} style={{ color: theme.textSecondary }} className="shrink-0" />
      <input
        type="text"
        value={searchQuery}
        onChange={(e) => setSearchQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && searchQuery) {
            setSearchQuery('');
          }
        }}
        placeholder="Search settings..."
        aria-label={inputAriaLabel}
        className="w-full bg-transparent outline-none text-xs font-medium"
        style={{ color: theme.textPrimary }}
      />
      {searchQuery && (
        <button
          type="button"
          onClick={() => setSearchQuery('')}
          className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-[2px] hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer shrink-0"
          aria-label="Clear settings search"
        >
          <X size={14} style={{ color: theme.textSecondary }} />
        </button>
      )}
    </div>
  );

  const renderEmptySearch = () => (
    <div className="py-8 px-4 text-center space-y-3">
      <p className="text-sm font-semibold">No settings match &ldquo;{searchQuery}&rdquo;</p>
      <p className="text-xs" style={{ color: theme.textSecondary }}>
        Try font, rainbow, projects, reminder, quick add, or zip.
      </p>
      <button
        type="button"
        onClick={() => setSearchQuery('')}
        className="min-h-[40px] px-4 py-2 rounded-[2px] text-xs font-semibold cursor-pointer hover:brightness-110 transition-all"
        style={{
          backgroundColor: theme.accentTonal,
          color: theme.accent,
        }}
      >
        Clear Search
      </button>
    </div>
  );

  return (
    <div
      className="flex-1 flex min-h-0 overflow-hidden select-none"
      style={{ backgroundColor: theme.bgCanvas, color: theme.textPrimary }}
    >
      {/* Desktop Persistent Sidebar */}
      <aside
        aria-label="Settings categories"
        className="hidden md:flex md:flex-col w-[216px] lg:w-[232px] shrink-0 border-r min-h-0"
        style={{ backgroundColor: theme.bgSurface, borderColor: theme.border }}
      >
        <div className="p-3 space-y-2 border-b shrink-0" style={{ borderColor: theme.border }}>
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold flex items-center gap-2 truncate">
              <Settings size={15} style={{ color: theme.accent }} className="shrink-0" />
              <span>Settings</span>
            </h2>
            {isSearching && (
              <span
                className="text-[11px] tabular-nums shrink-0"
                style={{ color: theme.textSecondary }}
              >
                {visibleCategoryIds.length}/{ALL_SETTINGS_CATEGORY_IDS.length}
              </span>
            )}
          </div>
          {renderSearchBox('Search settings')}
        </div>

        <nav className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
          {visibleCategoryIds.length === 0 ? (
            <div className="px-2 py-3 text-xs" style={{ color: theme.textSecondary }}>
              No matching groups.
            </div>
          ) : (
            visibleCategoryIds.map((id) => {
              const meta = CATEGORY_META[id];
              const match = searchResults[id];
              const isSelected = activeCategory === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() =>
                    openCategory(id, {
                      dailyTab: isSearching ? match.suggestedDailyTab : undefined,
                    })
                  }
                  aria-current={isSelected ? 'page' : undefined}
                  className="w-full min-h-[42px] px-2.5 py-1.5 rounded-[2px] flex items-center gap-2.5 text-left transition-colors cursor-pointer"
                  style={{
                    backgroundColor: isSelected ? theme.accentTonal : 'transparent',
                    color: isSelected ? theme.accent : theme.textPrimary,
                  }}
                >
                  <span
                    className="shrink-0"
                    style={{ color: isSelected ? theme.accent : theme.textSecondary }}
                  >
                    {meta.icon}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold leading-tight truncate">{meta.title}</div>
                    <div
                      className="text-[10px] leading-tight truncate mt-0.5 tabular-nums"
                      style={{
                        color: isSelected ? theme.accent : theme.textSecondary,
                        opacity: isSelected ? 0.9 : 0.85,
                      }}
                    >
                      {isSearching && match.matchedSubLabels.length > 0
                        ? match.matchedSubLabels.join(' · ')
                        : summaryById[id]}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </nav>
      </aside>

      {/* Phone Drill-Down List (only shown when < md and no group is open) */}
      {!mobileDetailOpen && (
        <div
          className="flex-1 md:hidden overflow-y-auto px-3 pt-3 pb-[calc(2.5rem+var(--safe-area-bottom,0px))] space-y-2.5"
          style={{ backgroundColor: theme.bgCanvas }}
        >
          <div className="space-y-2">
            <div className="min-w-0 flex items-baseline justify-between gap-2">
              <h2 className="text-lg font-bold flex items-center gap-2 truncate">
                <Settings size={18} style={{ color: theme.accent }} className="shrink-0" />
                <span>Settings</span>
              </h2>
              <p
                className="text-[11px] tabular-nums shrink-0"
                style={{ color: theme.textSecondary }}
              >
                {isSearching
                  ? `${visibleCategoryIds.length}/${ALL_SETTINGS_CATEGORY_IDS.length} match`
                  : `${ALL_SETTINGS_CATEGORY_IDS.length} groups`}
              </p>
            </div>
            {renderSearchBox('Search settings')}
          </div>

          {visibleCategoryIds.length === 0 ? (
            renderEmptySearch()
          ) : (
            <div
              className="rounded-[2px] border divide-y overflow-hidden"
              style={{
                backgroundColor: theme.bgSurface,
                borderColor: theme.border,
              }}
            >
              {visibleCategoryIds.map((id) => {
                const meta = CATEGORY_META[id];
                const match = searchResults[id];
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() =>
                      openCategory(id, {
                        dailyTab: isSearching ? match.suggestedDailyTab : undefined,
                        clearSearch: isSearching,
                      })
                    }
                    className="w-full min-h-[50px] px-3 py-2 flex items-center gap-2.5 text-left transition-colors hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                    style={{ borderColor: theme.border }}
                  >
                    <span
                      className="w-7 h-7 rounded-[2px] flex items-center justify-center shrink-0"
                      style={{
                        backgroundColor: theme.accentTonal,
                        color: theme.accent,
                      }}
                    >
                      {meta.icon}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div
                        className="text-xs font-semibold leading-tight truncate"
                        style={{ color: theme.textPrimary }}
                      >
                        {meta.title}
                      </div>
                      <div
                        className="text-[11px] truncate mt-0.5 tabular-nums"
                        style={{ color: theme.textSecondary }}
                      >
                        {isSearching && match.matchedSubLabels.length > 0 ? (
                          <span>
                            Matches{' '}
                            <span style={{ color: theme.accent }}>
                              {match.matchedSubLabels.join(' · ')}
                            </span>
                          </span>
                        ) : (
                          summaryById[id]
                        )}
                      </div>
                    </div>
                    <ChevronRight
                      size={15}
                      style={{ color: theme.textSecondary }}
                      className="shrink-0"
                    />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Detail Pane (always visible on md+, drill-down page on < md) */}
      <div
        ref={detailScrollRef}
        className={`${
          mobileDetailOpen ? 'flex' : 'hidden md:flex'
        } flex-1 flex-col min-w-0 min-h-0 overflow-y-auto`}
        style={{ backgroundColor: theme.bgCanvas }}
      >
        {/* Sticky Mobile Back Header */}
        <div
          className="md:hidden sticky top-0 z-10 px-2 py-1.5 border-b flex items-center justify-between gap-2 shrink-0"
          style={{ backgroundColor: theme.bgSurface, borderColor: theme.border }}
        >
          <button
            type="button"
            onClick={() => setMobileDetailOpen(false)}
            className="min-h-[44px] pl-1 pr-2.5 rounded-[2px] flex items-center gap-1 text-xs font-semibold cursor-pointer hover:bg-black/5 dark:hover:bg-white/5 shrink-0"
            style={{ color: theme.accent }}
          >
            <ChevronLeft size={17} />
            <span>Settings</span>
          </button>

          <h3
            className="text-sm font-bold truncate flex-1 text-center"
            style={{ color: theme.textPrimary }}
          >
            {activeMeta.title}
          </h3>

          {activeReset ? (
            <button
              type="button"
              onClick={activeReset}
              aria-label={`Reset ${activeMeta.title} settings`}
              title="Reset defaults"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-[2px] hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer shrink-0"
              style={{ color: theme.textSecondary }}
            >
              <RotateCcw size={15} />
            </button>
          ) : (
            <span className="w-[44px] shrink-0" aria-hidden="true" />
          )}
        </div>

        {/* Main Content Container */}
        <div className="flex-1 px-3.5 md:px-6 lg:px-7 py-3.5 md:py-4 pb-[calc(2.5rem+var(--safe-area-bottom,0px))]">
          <div className="max-w-5xl mx-auto space-y-4">
            {isSearching && visibleCategoryIds.length === 0 ? (
              renderEmptySearch()
            ) : (
              <>
                {/* Desktop Section Header */}
                <div
                  className="hidden md:flex items-center justify-between gap-4 pb-2.5 border-b"
                  style={{ borderColor: theme.border }}
                >
                  <div className="min-w-0 flex items-baseline gap-2.5 flex-wrap">
                    <h3 className="text-lg font-bold flex items-center gap-2 truncate">
                      <span style={{ color: theme.accent }} className="shrink-0">
                        {activeMeta.icon}
                      </span>
                      <span>{activeMeta.title}</span>
                    </h3>
                    <p
                      className="text-[11px] truncate tabular-nums"
                      style={{ color: theme.textSecondary }}
                    >
                      {summaryById[activeCategory]}
                    </p>
                  </div>

                  {activeReset && (
                    <button
                      type="button"
                      onClick={activeReset}
                      className="min-h-[34px] inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[2px] text-[11px] font-semibold transition-all hover:brightness-110 cursor-pointer whitespace-nowrap shrink-0"
                      style={{
                        backgroundColor: theme.bgSurfaceContainer,
                        color: theme.textSecondary,
                      }}
                    >
                      <RotateCcw size={12} />
                      <span>Reset defaults</span>
                    </button>
                  )}
                </div>

                {/* Phone Status Line */}
                <p
                  className="md:hidden text-[11px] tabular-nums -mt-1 pb-2 border-b"
                  style={{ color: theme.textSecondary, borderColor: theme.border }}
                >
                  {summaryById[activeCategory]}
                </p>

                {renderCategoryBody(activeCategory)}
              </>
            )}
          </div>
        </div>
      </div>

      {restorePreview && (
        <Suspense fallback={null}>
          <BackupRestoreModal
            preview={restorePreview}
            restoreMode={restoreMode}
            theme={theme}
            onChangeMode={setRestoreMode}
            onClose={() => setRestorePreview(null)}
            onConfirm={() => void handleConfirmRestore()}
          />
        </Suspense>
      )}
    </div>
  );
};
