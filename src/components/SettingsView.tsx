import React, { lazy, Suspense, useMemo, useState } from 'react';
import {
  Calendar,
  ChevronDown,
  ChevronUp,
  Cloud,
  Folder,
  Info,
  Palette,
  Search,
  Settings,
  Sliders,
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
import { CollapsibleCard } from './settings/SettingsPrimitives';
import { getErrorMessage } from '../utils/errorUtils';

const WorkspaceSettingsSection = lazy(() =>
  import('./settings/WorkspaceSettingsSection').then((m) => ({
    default: m.WorkspaceSettingsSection,
  }))
);
const AppearanceSettingsSection = lazy(() =>
  import('./settings/AppearanceSettingsSection').then((m) => ({
    default: m.AppearanceSettingsSection,
  }))
);
const DailyNotesSettingsSection = lazy(() =>
  import('./settings/DailyNotesSettingsSection').then((m) => ({
    default: m.DailyNotesSettingsSection,
  }))
);
const ToolbarsAndTasksSettingsSection = lazy(() =>
  import('./settings/ToolbarsAndTasksSettingsSection').then((m) => ({
    default: m.ToolbarsAndTasksSettingsSection,
  }))
);
const SyncAndBackupSettingsSection = lazy(() =>
  import('./settings/SyncAndBackupSettingsSection').then((m) => ({
    default: m.SyncAndBackupSettingsSection,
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
import {
  ALL_SETTINGS_CATEGORY_IDS,
  CATEGORY_ALIAS_MAP,
  DailyNotesSubTab,
  matchSettingsCategory,
  SettingsCategoryId,
  ToolbarsActionTab,
} from './settings/settingsSearchIndex';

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
  const [openCategories, setOpenCategories] = useState<Record<string, boolean>>({});
  const [dailyNotesTab, setDailyNotesTab] = useState<DailyNotesSubTab>('format');
  const [toolbarActionTab, setToolbarActionTab] = useState<ToolbarsActionTab>('markdown');

  const aboutBackHandlerRef = React.useRef<(() => boolean) | null>(null);
  const [hasAboutBackLayer, setHasAboutBackLayer] = useState(false);

  const registerAboutBack = React.useCallback((handler: (() => boolean) | null) => {
    aboutBackHandlerRef.current = handler;
    setHasAboutBackLayer(Boolean(handler));
  }, []);

  const restoreInputRef = React.useRef<HTMLInputElement>(null);
  const [restorePreview, setRestorePreview] = useState<ParsedBackupPreview | null>(null);
  const [restoreMode, setRestoreMode] = useState<BackupRestoreMode>('merge');
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [isParsingRestore, setIsParsingRestore] = useState(false);

  React.useEffect(() => {
    if (!onRegisterBackHandler) return;
    const hasLayer = Boolean(restorePreview) || hasAboutBackLayer;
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
      return false;
    });
    return () => onRegisterBackHandler(null);
  }, [onRegisterBackHandler, restorePreview, hasAboutBackLayer]);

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

  const jumpToCategory = React.useCallback((rawId: string) => {
    const resolved = CATEGORY_ALIAS_MAP[rawId] ?? {
      category: (ALL_SETTINGS_CATEGORY_IDS.includes(rawId as SettingsCategoryId)
        ? rawId
        : 'workspace') as SettingsCategoryId,
    };
    setSearchQuery('');
    if (resolved.dailyTab) setDailyNotesTab(resolved.dailyTab);
    if (resolved.toolbarTab) setToolbarActionTab(resolved.toolbarTab);
    setOpenCategories((prev) => ({ ...prev, [resolved.category]: true }));
    requestAnimationFrame(() => {
      const target = document.getElementById(`settings-category-${resolved.category}`);
      target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }, []);

  React.useEffect(() => {
    if (!focusCategory) return;
    jumpToCategory(focusCategory);
    onConsumeFocusCategory?.();
  }, [focusCategory, jumpToCategory, onConsumeFocusCategory]);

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

  // Summaries
  const activeFolderLabel =
    directoryState?.folderLabel || settings.directoryStorage?.folderLabel || 'No folder linked';
  const workspaceSummary = `${activeFolderLabel} · ${settings.todoFilePath ?? 'todo.txt'} · launch ${settings.defaultLaunchView || 'todo'}`;
  const appearanceSummary = `${settings.themeMode === 'system' ? `${theme.name} (Auto)` : theme.name} · ${settings.fontSize || 15}px ${settings.fontFamily || 'monospace'} · ${settings.defaultMarkdownView || 'edit'} view`;
  const dailyNotesSummary = `${settings.dailyNotesDateFormat} · H${settings.dailyNotesHeaderLevel || 2} · ${(settings.dailyRemindersEnabled ?? true) ? 'reminders on' : 'reminders off'} · calendar import`;
  const toolbarsSummary = `Bars, ${(settings.customProjects || []).length} projects, ${(settings.customContexts || []).length} contexts · Quick Add`;
  const syncSummary = settings.cloudSync?.github?.connected
    ? `GitHub connected (${settings.cloudSync.github.repo || 'repo'}) · .zip / .json`
    : 'GitHub sync · .zip & .json export/restore';

  const summaryById: Record<SettingsCategoryId, string> = {
    workspace: workspaceSummary,
    appearance: appearanceSummary,
    dailyNotes: dailyNotesSummary,
    toolbarsAndTasks: toolbarsSummary,
    syncAndBackup: syncSummary,
    about: 'User guide (README), GitHub project & plain-text syntax',
  };

  const isSearching = searchQuery.trim().length > 0;

  const searchResults = useMemo(() => {
    const results = {} as Record<SettingsCategoryId, ReturnType<typeof matchSettingsCategory>>;
    for (const id of ALL_SETTINGS_CATEGORY_IDS) {
      results[id] = matchSettingsCategory(id, searchQuery, summaryById[id]);
    }
    return results;
  }, [
    searchQuery,
    workspaceSummary,
    appearanceSummary,
    dailyNotesSummary,
    toolbarsSummary,
    syncSummary,
  ]);

  const visibleCategoryIds = ALL_SETTINGS_CATEGORY_IDS.filter((id) => searchResults[id].matches);

  // When searching, auto-switch matching sub-tabs inside Daily Notes & Toolbars
  React.useEffect(() => {
    if (!isSearching) return;
    const dailyMatch = searchResults.dailyNotes;
    if (dailyMatch.matches && dailyMatch.suggestedDailyTab) {
      setDailyNotesTab(dailyMatch.suggestedDailyTab);
    }
    const toolbarMatch = searchResults.toolbarsAndTasks;
    if (toolbarMatch.matches && toolbarMatch.suggestedToolbarTab) {
      setToolbarActionTab(toolbarMatch.suggestedToolbarTab);
    }
  }, [isSearching, searchResults]);

  const isCardOpen = (id: SettingsCategoryId) =>
    isSearching ? searchResults[id].matches : !!openCategories[id];

  const toggleCategory = (id: string) => {
    setOpenCategories((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  const areAllOpen =
    visibleCategoryIds.length > 0 && visibleCategoryIds.every((id) => !!openCategories[id]);

  const toggleAllCategories = () => {
    if (isSearching) {
      setSearchQuery('');
      return;
    }
    if (areAllOpen) {
      setOpenCategories({});
    } else {
      const next: Record<string, boolean> = {};
      ALL_SETTINGS_CATEGORY_IDS.forEach((id) => {
        next[id] = true;
      });
      setOpenCategories(next);
    }
  };

  // Safe Scoped Section Resets
  const resetWorkspaceSection = () => {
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
    onNotify?.('Workspace paths, templates, assets & snapshot defaults restored');
  };

  const resetAppearanceSection = () => {
    onUpdateSettings({
      ...settings,
      editorTheme: DEFAULT_SETTINGS.editorTheme,
      themeMode: DEFAULT_SETTINGS.themeMode,
      autoLightTheme: DEFAULT_SETTINGS.autoLightTheme,
      autoDarkTheme: DEFAULT_SETTINGS.autoDarkTheme,
      fontSize: DEFAULT_SETTINGS.fontSize,
      fontFamily: DEFAULT_SETTINGS.fontFamily,
      defaultMarkdownView: DEFAULT_SETTINGS.defaultMarkdownView,
      cursorPositionOnOpen: DEFAULT_SETTINGS.cursorPositionOnOpen,
      indentSpaces: DEFAULT_SETTINGS.indentSpaces,
      formatMarkdownOnSave: DEFAULT_SETTINGS.formatMarkdownOnSave,
      semanticLineBreaks: DEFAULT_SETTINGS.semanticLineBreaks,
      enableMarkdownLint: DEFAULT_SETTINGS.enableMarkdownLint,
      autoOutdentSublists: DEFAULT_SETTINGS.autoOutdentSublists,
    });
    onNotify?.('Editor & appearance settings restored to defaults');
  };

  const resetDailyNotesSection = () => {
    onUpdateSettings({
      ...settings,
      dailyNotesDateFormat: DEFAULT_SETTINGS.dailyNotesDateFormat,
      dailyNotesTimeFormat: DEFAULT_SETTINGS.dailyNotesTimeFormat,
      dailyNotesHeaderLevel: DEFAULT_SETTINGS.dailyNotesHeaderLevel,
      dailyNotesIncludeTimestamp: DEFAULT_SETTINGS.dailyNotesIncludeTimestamp,
      dailyNotesInsertPosition: DEFAULT_SETTINGS.dailyNotesInsertPosition,
      dailyNotesStarterMode: DEFAULT_SETTINGS.dailyNotesStarterMode,
      dailyNotesEmptyStarterDefaultMigrated: DEFAULT_SETTINGS.dailyNotesEmptyStarterDefaultMigrated,
      dailyNotesTemplate: DEFAULT_SETTINGS.dailyNotesTemplate,
      dailyRecurringChecklist: DEFAULT_SETTINGS.dailyRecurringChecklist,
      archiveToDailyNotes: DEFAULT_SETTINGS.archiveToDailyNotes,
      collapseEmptyDailyEntries: DEFAULT_SETTINGS.collapseEmptyDailyEntries,
      rolloverCheckboxStates: [...(DEFAULT_SETTINGS.rolloverCheckboxStates ?? [])],
      rolloverPreserveStates: [...(DEFAULT_SETTINGS.rolloverPreserveStates ?? [])],
      rolloverTargetStateMode: DEFAULT_SETTINGS.rolloverTargetStateMode,
      rolloverMarkSourceDeferred: DEFAULT_SETTINGS.rolloverMarkSourceDeferred,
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
    });
    onNotify?.('Daily Notes, calendar, rollover & reminder preferences restored');
  };

  const resetToolbarsAndTasksSection = () => {
    onUpdateSettings({
      ...settings,
      markdownHelperBar: DEFAULT_MARKDOWN_HELPER_BAR,
      todoHelperBar: DEFAULT_TODO_HELPER_BAR,
      bottomNavBar: DEFAULT_BOTTOM_NAV_BAR,
      customProjects: [...(DEFAULT_SETTINGS.customProjects ?? [])],
      customContexts: [...(DEFAULT_SETTINGS.customContexts ?? [])],
      showHiddenTasks: DEFAULT_SETTINGS.showHiddenTasks,
      hideFutureThresholdTasks: DEFAULT_SETTINGS.hideFutureThresholdTasks,
      hideSomedayZTasks: DEFAULT_SETTINGS.hideSomedayZTasks,
      quickAddTodoPosition: DEFAULT_SETTINGS.quickAddTodoPosition,
      quickAddDailyNotesPosition: DEFAULT_SETTINGS.quickAddDailyNotesPosition,
      quickAddMarkdownPosition: DEFAULT_SETTINGS.quickAddMarkdownPosition,
      quickAddAutoClose: DEFAULT_SETTINGS.quickAddAutoClose,
    });
    onNotify?.('Toolbars, tags & Quick Add preferences restored');
  };

  return (
    <div
      className="flex-1 overflow-y-auto p-4 md:p-8 select-none"
      style={{ backgroundColor: theme.bgCanvas, color: theme.textPrimary }}
    >
      <div className="max-w-3xl mx-auto space-y-4 pb-[calc(3rem+var(--safe-area-bottom,0px))]">
        {/* Header + Master Collapse/Expand + Instant Search */}
        <div className="space-y-3 pb-3 border-b" style={{ borderColor: theme.border }}>
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-xl font-bold flex items-center gap-2 truncate">
                <Settings size={20} style={{ color: theme.accent }} className="shrink-0" />
                <span>Settings</span>
              </h2>
              <p className="text-xs mt-0.5 truncate" style={{ color: theme.textSecondary }}>
                {isSearching
                  ? `${visibleCategoryIds.length} of ${ALL_SETTINGS_CATEGORY_IDS.length} categories match`
                  : '6 categories · instant search and per-section reset'}
              </p>
            </div>

            {!isSearching && (
              <button
                type="button"
                onClick={toggleAllCategories}
                className="min-h-[40px] flex items-center gap-1.5 px-3 py-1.5 rounded-[2px] text-xs font-semibold transition-all cursor-pointer hover:brightness-110 whitespace-nowrap shrink-0"
                style={{
                  backgroundColor: theme.bgSurfaceContainer,
                  color: theme.accent,
                }}
              >
                {areAllOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                <span>{areAllOpen ? 'Collapse All' : 'Expand All'}</span>
              </button>
            )}
          </div>

          {/* Search Bar */}
          <div
            className="min-h-[44px] flex items-center gap-2 px-3 rounded-[2px] border"
            style={{ backgroundColor: theme.bgSurface, borderColor: theme.border }}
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
              placeholder="Search settings (e.g. font, rollover, @1300, h:1, zip)..."
              aria-label="Search settings"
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
        </div>

        {/* Empty Search State */}
        {visibleCategoryIds.length === 0 ? (
          <div
            className="p-6 rounded-[2px] border text-center space-y-3"
            style={{ backgroundColor: theme.bgSurface, borderColor: theme.border }}
          >
            <p className="text-sm font-semibold">No settings match &ldquo;{searchQuery}&rdquo;</p>
            <p className="text-xs" style={{ color: theme.textSecondary }}>
              Try terms like folder, font, rollover, @1300, projects, quick add, or backup.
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
        ) : (
          <div className="space-y-3">
            {/* 1. Workspace & Files */}
            {searchResults.workspace.matches && (
              <CollapsibleCard
                id="workspace"
                title="Workspace & Files"
                summary={summaryById.workspace}
                matchHint={searchResults.workspace.matchedSubLabels.join(' · ')}
                icon={<Folder size={18} />}
                isOpen={isCardOpen('workspace')}
                onToggle={toggleCategory}
                onReset={resetWorkspaceSection}
                theme={theme}
              >
                <Suspense
                  fallback={<div className="py-3 text-xs opacity-60">Loading settings...</div>}
                >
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
              </CollapsibleCard>
            )}

            {/* 2. Editor & Appearance */}
            {searchResults.appearance.matches && (
              <CollapsibleCard
                id="appearance"
                title="Editor & Appearance"
                summary={summaryById.appearance}
                matchHint={searchResults.appearance.matchedSubLabels.join(' · ')}
                icon={<Palette size={18} />}
                isOpen={isCardOpen('appearance')}
                onToggle={toggleCategory}
                onReset={resetAppearanceSection}
                theme={theme}
              >
                <Suspense
                  fallback={<div className="py-3 text-xs opacity-60">Loading settings...</div>}
                >
                  <AppearanceSettingsSection
                    settings={settings}
                    theme={theme}
                    isNativeApk={isNativeApk}
                    onUpdateSettings={onUpdateSettings}
                    onNotify={onNotify}
                  />
                </Suspense>
              </CollapsibleCard>
            )}

            {/* 3. Daily Notes & Reminders */}
            {searchResults.dailyNotes.matches && (
              <CollapsibleCard
                id="dailyNotes"
                title="Daily Notes & Reminders"
                summary={summaryById.dailyNotes}
                matchHint={searchResults.dailyNotes.matchedSubLabels.join(' · ')}
                icon={<Calendar size={18} />}
                isOpen={isCardOpen('dailyNotes')}
                onToggle={toggleCategory}
                onReset={resetDailyNotesSection}
                theme={theme}
              >
                <Suspense
                  fallback={<div className="py-3 text-xs opacity-60">Loading settings...</div>}
                >
                  <DailyNotesSettingsSection
                    settings={settings}
                    theme={theme}
                    notes={notes}
                    activeTab={dailyNotesTab}
                    onSelectTab={setDailyNotesTab}
                    onUpdateSettings={onUpdateSettings}
                    onJumpToWorkspacePaths={() => jumpToCategory('workspace')}
                    onJumpToReminderLine={onJumpToReminderLine}
                    onNotify={onNotify}
                  />
                </Suspense>
              </CollapsibleCard>
            )}

            {/* 4. Toolbars, Tasks & Quick Add */}
            {searchResults.toolbarsAndTasks.matches && (
              <CollapsibleCard
                id="toolbarsAndTasks"
                title="Toolbars, Tasks & Quick Add"
                summary={summaryById.toolbarsAndTasks}
                matchHint={searchResults.toolbarsAndTasks.matchedSubLabels.join(' · ')}
                icon={<Sliders size={18} />}
                isOpen={isCardOpen('toolbarsAndTasks')}
                onToggle={toggleCategory}
                onReset={resetToolbarsAndTasksSection}
                theme={theme}
              >
                <Suspense
                  fallback={<div className="py-3 text-xs opacity-60">Loading settings...</div>}
                >
                  <ToolbarsAndTasksSettingsSection
                    settings={settings}
                    theme={theme}
                    activeBarTab={toolbarActionTab}
                    onSelectBarTab={setToolbarActionTab}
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
              </CollapsibleCard>
            )}

            {/* 5. Sync & Backups */}
            {searchResults.syncAndBackup.matches && (
              <CollapsibleCard
                id="syncAndBackup"
                title="Sync & Backups"
                summary={summaryById.syncAndBackup}
                matchHint={searchResults.syncAndBackup.matchedSubLabels.join(' · ')}
                icon={<Cloud size={18} />}
                isOpen={isCardOpen('syncAndBackup')}
                onToggle={toggleCategory}
                theme={theme}
              >
                <Suspense
                  fallback={<div className="py-3 text-xs opacity-60">Loading settings...</div>}
                >
                  <SyncAndBackupSettingsSection
                    theme={theme}
                    notes={notes}
                    onOpenCloudModal={onOpenCloudModal}
                    onOpenSetupGuide={onOpenSetupGuide}
                    onRestoreNotes={onRestoreNotes}
                    restoreInputRef={restoreInputRef}
                    isParsingRestore={isParsingRestore}
                    restoreError={restoreError}
                    onBackupFileSelected={handleBackupFileSelected}
                  />
                </Suspense>
              </CollapsibleCard>
            )}

            {/* 6. About YAPTO */}
            {searchResults.about.matches && (
              <CollapsibleCard
                id="about"
                title="About YAPTO"
                summary={summaryById.about}
                matchHint={searchResults.about.matchedSubLabels.join(' · ')}
                icon={<Info size={18} />}
                isOpen={isCardOpen('about')}
                onToggle={toggleCategory}
                theme={theme}
              >
                <Suspense
                  fallback={<div className="py-3 text-xs opacity-60">Loading settings...</div>}
                >
                  <AboutSettingsSection
                    settings={settings}
                    theme={theme}
                    onRegisterBackHandler={registerAboutBack}
                  />
                </Suspense>
              </CollapsibleCard>
            )}
          </div>
        )}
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
