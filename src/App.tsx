import { lazy, Suspense, useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  NoteFile,
  AppSettings,
  EditorThemeId,
  AppTab,
  ToastOptions,
  getEffectiveFontSize,
} from './types';
import { StorageService } from './services/storageService';
import { THEME_PRESETS, resolveEffectiveTheme } from './utils/themePresets';
import { getLocalTodayString } from './utils/dateFormatter';
import { cycleMarkdownViewMode, getMarkdownViewMode } from './utils/flowHelpers';
import {
  findDailyNotesNote,
  findTodoNote,
  getDailyNotesFilePath,
  getTodoFilePath,
  parsePathAndName,
  normalizeFolderPath,
  formatNoteRelativePath,
  resolveNoteTab,
} from './utils/filePaths';
import { QUICK_CAPTURE_POPUP_QUERY } from './utils/notificationQuickAdd';
import { DirectorySetupPrompt } from './components/DirectorySetupPrompt';
import type { SetupGuideTab } from './components/EnvSetupGuideModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { ErrorBoundary } from './components/ErrorBoundary';
import { isPhoneFrameSupported } from './utils/nativeRuntime';
import { useVisualViewportLayout } from './hooks/useVisualViewportLayout';
import { useDailyRemindersController } from './hooks/useDailyRemindersController';
import { useCloudSyncController } from './hooks/useCloudSyncController';
import { useWorkspacePersistence } from './hooks/useWorkspacePersistence';
import { useDirectoryLifecycle, WorkspaceLaunchCallbacks } from './hooks/useDirectoryLifecycle';
import { useNoteActions } from './hooks/useNoteActions';
import { useTaskAndDailyWorkflows } from './hooks/useTaskAndDailyWorkflows';
import { useTodayAgendaActions } from './hooks/useTodayAgendaActions';
import { useIncomingCaptureActions } from './hooks/useIncomingCaptureActions';
import { useSystemDarkMode } from './hooks/useSystemDarkMode';
import {
  setNativeCanHandleBack,
  subscribeNativeBackPressed,
  syncNativeSystemBars,
} from './services/yaptoNativeBridge';
import { WorkspaceDirectoryState } from './services/directoryStorageService';
import { snapshotService } from './services/snapshotService';
import { getMissingNoteCreationTarget } from './utils/wikiLinks';
import { matchGlobalWorkspaceShortcut } from './utils/keyboardShortcuts';
import type { WorkspaceSharedBundle } from './components/workspace/workspacePropTypes';

const AndroidShell = lazy(() =>
  import('./components/AndroidShell').then((m) => ({ default: m.AndroidShell }))
);
const DesktopWorkspace = lazy(() =>
  import('./components/DesktopWorkspace').then((m) => ({ default: m.DesktopWorkspace }))
);
const QuickCapturePopupApp = lazy(() =>
  import('./components/QuickCapturePopupApp').then((m) => ({ default: m.QuickCapturePopupApp }))
);
const CloudSyncModal = lazy(() =>
  import('./components/CloudSyncModal').then((m) => ({ default: m.CloudSyncModal }))
);
const EnvSetupGuideModal = lazy(() =>
  import('./components/EnvSetupGuideModal').then((m) => ({ default: m.EnvSetupGuideModal }))
);
const CloudOverwriteConfirmModal = lazy(() =>
  import('./components/CloudOverwriteConfirmModal').then((m) => ({
    default: m.CloudOverwriteConfirmModal,
  }))
);
const ThemeSwitcherModal = lazy(() =>
  import('./components/ThemeSwitcherModal').then((m) => ({ default: m.ThemeSwitcherModal }))
);
const ConflictResolverModal = lazy(() =>
  import('./components/ConflictResolverModal').then((m) => ({
    default: m.ConflictResolverModal,
  }))
);
const WikiLinkConfirmModal = lazy(() =>
  import('./components/WikiLinkConfirmModal').then((m) => ({ default: m.WikiLinkConfirmModal }))
);
const NotificationQuickAddModal = lazy(() =>
  import('./components/NotificationQuickAddModal').then((m) => ({
    default: m.NotificationQuickAddModal,
  }))
);
const QuickSwitcherModal = lazy(() =>
  import('./components/QuickSwitcherModal').then((m) => ({ default: m.QuickSwitcherModal }))
);
const VersionHistoryModal = lazy(() =>
  import('./components/VersionHistoryModal').then((m) => ({ default: m.VersionHistoryModal }))
);
const KeyboardShortcutsModal = lazy(() =>
  import('./components/KeyboardShortcutsModal').then((m) => ({
    default: m.KeyboardShortcutsModal,
  }))
);
const ShareCaptureModal = lazy(() =>
  import('./components/ShareCaptureModal').then((m) => ({
    default: m.ShareCaptureModal,
  }))
);

function MainApp() {
  const [notes, setNotes] = useState<NoteFile[]>([]);
  const [settings, setSettings] = useState<AppSettings>(() => StorageService.loadSettings());
  const [directoryState, setDirectoryState] = useState<WorkspaceDirectoryState>({
    status: 'checking',
    backend: null,
    folderLabel: '',
  });

  const [activeNoteId, setActiveNoteId] = useState<string>('');
  const [activeTab, setActiveTab] = useState<AppTab>(() => {
    const launch = settings.defaultLaunchView || 'todo';
    if (launch === 'today') return 'today';
    if (launch === 'daily-notes') return 'daily-notes';
    if (launch === 'files') return 'files';
    return 'todo';
  });

  const [previewMode, setPreviewMode] = useState(() => settings.defaultMarkdownView === 'preview');
  const [splitPreview, setSplitPreview] = useState(false);
  const [isPhoneFrame, setIsPhoneFrame] = useState(false);
  const [viewportMode, setViewportMode] = useState<'auto' | 'android' | 'desktop'>('auto');

  const [isCloudModalOpen, setIsCloudModalOpen] = useState(false);
  const [isSetupGuideOpen, setIsSetupGuideOpen] = useState(false);
  const [setupGuideInitialTab, setSetupGuideInitialTab] = useState<SetupGuideTab>('pages');
  const [isThemeModalOpen, setIsThemeModalOpen] = useState(false);
  const [openTabIds, setOpenTabIds] = useState<string[]>([]);
  const [isQuickSwitcherOpen, setIsQuickSwitcherOpen] = useState(false);
  const [isKeyboardShortcutsOpen, setIsKeyboardShortcutsOpen] = useState(false);
  const [isVersionHistoryOpen, setIsVersionHistoryOpen] = useState(false);
  const [versionHistoryNoteId, setVersionHistoryNoteId] = useState<string>('');
  const [pendingTemplateTrigger, setPendingTemplateTrigger] = useState(0);
  const consumeTemplateTrigger = useCallback(() => setPendingTemplateTrigger(0), []);
  const [isEditorFocused, setIsEditorFocused] = useState(false);
  const [shellHasBackLayer, setShellHasBackLayer] = useState(false);
  const shellBackHandlerRef = useRef<(() => boolean) | null>(null);

  const registerShellBackHandler = useCallback((handler: (() => boolean) | null) => {
    shellBackHandlerRef.current = handler;
    setShellHasBackLayer(Boolean(handler));
  }, []);

  const ensureOpenTab = useCallback((noteId?: string) => {
    if (!noteId) return;
    setOpenTabIds((prev) => (prev.includes(noteId) ? prev : [...prev, noteId]));
  }, []);

  const [toastState, setToastState] = useState<{
    message: string;
    options?: ToastOptions;
  } | null>(null);
  const toastTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const notesRef = useRef(notes);
  notesRef.current = notes;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const directoryStateRef = useRef(directoryState);
  directoryStateRef.current = directoryState;
  const directoryStatusRef = useRef<string>(directoryState.status);
  directoryStatusRef.current = directoryState.status;
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;
  const recentLocalEditTimestampsRef = useRef<Map<string, number>>(new Map());

  const showToast = useCallback((msg: string, options?: ToastOptions) => {
    if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    setToastState({ message: msg, options });
    const durationMs = options?.durationMs ?? (options?.actionLabel ? 5200 : 3200);
    toastTimeoutRef.current = setTimeout(() => {
      setToastState(null);
    }, durationMs);
  }, []);

  const systemPrefersDark = useSystemDarkMode();
  const currentTheme = useMemo(() => {
    return resolveEffectiveTheme(settings, systemPrefersDark);
  }, [settings, systemPrefersDark]);

  const activeNote = useMemo(() => {
    const found = notes.find((n) => n.id === activeNoteId);
    if (found) return found;
    return (
      notes[0] || {
        id: 'default',
        name: 'Untitled.md',
        path: '/',
        content: '',
        modifiedAt: Date.now(),
        createdAt: Date.now(),
      }
    );
  }, [notes, activeNoteId]);

  const [windowWidth, setWindowWidth] = useState(
    typeof window !== 'undefined' ? window.innerWidth : 1200
  );
  useEffect(() => {
    const handleResize = () => setWindowWidth(window.innerWidth);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const isDesktopMode =
    viewportMode === 'desktop' || (viewportMode === 'auto' && windowWidth >= 840);
  const allowPhoneFrame = isPhoneFrameSupported();

  const {
    autoSaveStatus,
    lastSavedAt,
    diskMirroredRef,
    suppressNextDiskWriteRef,
    seedDiskSignatures,
    syncPortableSettingsFromDisk,
  } = useWorkspacePersistence({
    notes,
    settings,
    directoryStatus: directoryState.status,
    settingsRef,
    setSettings,
  });

  const refreshDirectorySilentlyRef = useRef<() => Promise<void>>(async () => {});
  const onSelectNoteRef = useRef<(noteId: string) => void>(() => {});
  const onTabChangeRef = useRef<(tab: AppTab) => void>(() => {});

  const { applyPendingReminderActions, reminderSyncNonce, bumpReminderSync, flushReminderSync } =
    useDailyRemindersController({
      notes,
      notesRef,
      settings,
      settingsRef,
      directoryStatus: directoryState.status,
      isEditorFocused,
      recentLocalEditTimestampsRef,
      setNotes,
      refreshDirectorySilently: () => refreshDirectorySilentlyRef.current(),
      showToast,
    });

  const incomingCaptures = useIncomingCaptureActions({
    notes,
    notesRef,
    settings,
    settingsRef,
    currentTheme,
    directoryState,
    directoryStateRef,
    directoryStatusRef,
    recentLocalEditTimestampsRef,
    reminderSyncNonce,
    bumpReminderSync,
    ensureOpenTab,
    setNotes,
    setSettings,
    setActiveNoteId,
    setActiveTab,
    setIsQuickSwitcherOpen,
    onSelectNote: (noteId) => onSelectNoteRef.current(noteId),
    onTabChange: (tab) => onTabChangeRef.current(tab),
    applyPendingReminderActions,
    refreshDirectorySilently: () => refreshDirectorySilentlyRef.current(),
    showToast,
  });

  const noteActions = useNoteActions({
    notes,
    notesRef,
    settings,
    settingsRef,
    activeNote,
    activeNoteId,
    activeTab,
    openTabIds,
    isDesktopMode,
    directoryStateRef,
    recentLocalEditTimestampsRef,
    diskMirroredRef,
    seedDiskSignatures,
    ensureOpenTab,
    flushReminderSync,
    setNotes,
    setSettings,
    setActiveNoteId,
    setActiveTab,
    setPreviewMode,
    setOpenTabIds,
    setPendingNoteLineJump: incomingCaptures.setPendingNoteLineJump,
    showToast,
  });
  onSelectNoteRef.current = noteActions.handleSelectNote;

  const taskWorkflows = useTaskAndDailyWorkflows({
    notes,
    notesRef,
    settings,
    settingsRef,
    directoryStateRef,
    recentLocalEditTimestampsRef,
    ensureOpenTab,
    setNotes,
    setSettings,
    setActiveNoteId,
    setActiveTab,
    handleContentChange: noteActions.handleContentChange,
    showToast,
  });

  const todayActions = useTodayAgendaActions({
    notesRef,
    settingsRef,
    directoryStateRef,
    recentLocalEditTimestampsRef,
    ensureOpenTab,
    setNotes,
    setSettings,
    setActiveNoteId,
    setActiveTab,
    setPendingNoteLineJump: incomingCaptures.setPendingNoteLineJump,
    bumpReminderSync,
    handleAutoArchiveTodoTask: taskWorkflows.handleAutoArchiveTodoTask,
    handleOpenDoneFile: taskWorkflows.handleOpenDoneFile,
    handleSelectNoteAtLine: noteActions.handleSelectNoteAtLine,
    openDailyNotesAtLine: incomingCaptures.openDailyNotesAtLine,
    showToast,
  });

  const launchCallbacksRef = useRef<WorkspaceLaunchCallbacks>({
    pendingLaunchWidgetItemRef: incomingCaptures.pendingLaunchWidgetItemRef,
    pendingLaunchReminderLineRef: incomingCaptures.pendingLaunchReminderLineRef,
    pendingLaunchShortcutActionRef: incomingCaptures.pendingLaunchShortcutActionRef,
    onOpenWidgetItem: incomingCaptures.handleOpenWidgetItem,
    onExecuteShortcutAction: incomingCaptures.executeShortcutAction,
    onQueueReminderLineJump: (noteId, lineIndex) => {
      setActiveNoteId(noteId);
      incomingCaptures.setPendingNoteLineJump({
        noteId,
        lineIndex,
        token: Date.now(),
      });
    },
  });
  launchCallbacksRef.current.onOpenWidgetItem = incomingCaptures.handleOpenWidgetItem;
  launchCallbacksRef.current.onExecuteShortcutAction = incomingCaptures.executeShortcutAction;

  const directoryLifecycle = useDirectoryLifecycle({
    notes,
    settingsRef,
    directoryStateRef,
    activeTabRef,
    recentLocalEditTimestampsRef,
    diskMirroredRef,
    suppressNextDiskWriteRef,
    seedDiskSignatures,
    syncPortableSettingsFromDisk,
    setNotes,
    setSettings,
    setDirectoryState,
    setActiveNoteId,
    setActiveTab,
    setOpenTabIds,
    launchCallbacksRef,
    showToast,
  });
  refreshDirectorySilentlyRef.current = directoryLifecycle.refreshDirectorySilently;

  const {
    currentConflict,
    setCurrentConflict,
    isSyncing,
    pendingRemoteOverwrites,
    setPendingRemoteOverwrites,
    isCommittingOverwrites,
    handleImportRemoteFile,
    handleTriggerSync,
    handleConfirmRemoteOverwrites,
    handleResolveConflict,
  } = useCloudSyncController({
    notes,
    notesRef,
    settings,
    settingsRef,
    directoryStatusRef,
    setNotes,
    setSettings,
    setActiveNoteId,
    ensureOpenTab,
    openCloudModal: () => setIsCloudModalOpen(true),
    showToast,
  });

  // Sync active theme tokens to CSS root, .dark class, color-scheme, body, meta theme-color, and native Android bars
  useEffect(() => {
    const root = document.documentElement;
    const isDark = currentTheme.type === 'dark';
    root.classList.toggle('dark', isDark);
    root.style.colorScheme = currentTheme.type;
    root.style.setProperty('--yapto-canvas', currentTheme.bgCanvas);
    root.style.setProperty('--yapto-surface', currentTheme.bgSurface);
    root.style.setProperty('--yapto-surface-alt', currentTheme.bgSurfaceContainer);
    root.style.setProperty('--yapto-elevated', currentTheme.bgElevated);
    root.style.setProperty('--yapto-border', currentTheme.border);
    root.style.setProperty('--yapto-text', currentTheme.textPrimary);
    root.style.setProperty('--yapto-muted', currentTheme.textSecondary);
    root.style.setProperty('--yapto-accent', currentTheme.accent);
    root.style.setProperty('--yapto-accent-fg', currentTheme.accentForeground);
    root.style.setProperty('--yapto-accent-tint', currentTheme.accentTonal);
    if (document.body) {
      document.body.style.backgroundColor = currentTheme.bgCanvas;
      document.body.style.color = currentTheme.textPrimary;
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', currentTheme.bgSurface);
    }
    void syncNativeSystemBars(currentTheme.bgSurface, !isDark);
  }, [currentTheme]);

  // Prune closed/deleted note IDs from open tabs list
  useEffect(() => {
    setOpenTabIds((prev) => {
      if (prev.length === 0) return prev;
      const validIds = new Set(notes.map((n) => n.id));
      const next = prev.filter((id) => validIds.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [notes]);

  // Save settings whenever they change
  useEffect(() => {
    StorageService.saveSettings(settings);
  }, [settings]);

  // Synchronize global document and editor font size to CSS variables on root document and body
  useEffect(() => {
    const effectiveSize = getEffectiveFontSize(settings.fontSize);
    document.documentElement.style.setProperty('--app-document-font-size', `${effectiveSize}px`);
    document.documentElement.style.setProperty('--app-editor-font-size', `${effectiveSize}px`);
    document.documentElement.style.setProperty('-webkit-text-size-adjust', '100%');
    document.documentElement.style.setProperty('-moz-text-size-adjust', 'none');
    document.documentElement.style.setProperty('text-size-adjust', 'none');
    if (document.body) {
      document.body.style.setProperty('--app-document-font-size', `${effectiveSize}px`);
      document.body.style.setProperty('--app-editor-font-size', `${effectiveSize}px`);
      document.body.style.setProperty('-webkit-text-size-adjust', '100%');
      document.body.style.setProperty('-moz-text-size-adjust', 'none');
      document.body.style.setProperty('text-size-adjust', 'none');
    }
  }, [settings.fontSize]);

  const handleTabChange = (tab: AppTab) => {
    flushReminderSync();
    if (tab === 'done') {
      taskWorkflows.handleOpenDoneFile();
      return;
    }
    setActiveTab(tab);
    if (tab === 'todo') {
      const todoNote = findTodoNote(notes, settings);
      if (todoNote) {
        ensureOpenTab(todoNote.id);
        setActiveNoteId(todoNote.id);
        setSettings((prev) =>
          prev.lastOpenedFileId === todoNote.id ? prev : { ...prev, lastOpenedFileId: todoNote.id }
        );
      }
    } else if (tab === 'daily-notes') {
      taskWorkflows.ensureDailyNotesHeader();
      const dailyFile = findDailyNotesNote(notes, settings);
      if (dailyFile) {
        ensureOpenTab(dailyFile.id);
        setSettings((prev) =>
          prev.lastOpenedFileId === dailyFile.id
            ? prev
            : { ...prev, lastOpenedFileId: dailyFile.id }
        );
      }
    }
  };
  onTabChangeRef.current = handleTabChange;

  const handleUpdateSettings = (newSettings: AppSettings) => {
    if (newSettings.defaultMarkdownView !== settings.defaultMarkdownView) {
      setPreviewMode(newSettings.defaultMarkdownView === 'preview');
    }
    setSettings(newSettings);
  };

  const handleCaptureSnapshotNow = async (note: NoteFile) => {
    if (!note) return;
    const entry = await snapshotService.captureSnapshot(note, {
      reason: 'manual',
      force: true,
      maxSnapshotsPerNote: settingsRef.current.maxSnapshotsPerNote,
    });
    showToast(
      entry ? `Saved snapshot for "${note.name}"` : `"${note.name}" matches the latest snapshot`
    );
  };

  const handleRestoreNoteContent = async (
    note: NoteFile,
    restoredContent: string,
    mode: 'overwrite' | 'copy'
  ) => {
    if (mode === 'overwrite') {
      if (settingsRef.current.snapshotsEnabled !== false) {
        await snapshotService.captureSnapshot(note, {
          reason: 'pre-restore',
          force: true,
          maxSnapshotsPerNote: settingsRef.current.maxSnapshotsPerNote,
        });
      }
      noteActions.handleContentChange(restoredContent, note.id);
      showToast(`Restored "${note.name}" from local snapshot`);
      return;
    }

    const dotIdx = note.name.lastIndexOf('.');
    const stem = dotIdx > 0 ? note.name.slice(0, dotIdx) : note.name;
    const ext = dotIdx > 0 ? note.name.slice(dotIdx) : '.md';
    const stamp = getLocalTodayString(new Date());
    let copyName = `${stem} (Restored ${stamp})${ext}`;
    let suffix = 2;
    const folderNorm = normalizeFolderPath(note.path);
    while (
      notesRef.current.some(
        (n) =>
          normalizeFolderPath(n.path) === folderNorm &&
          n.name.toLowerCase() === copyName.toLowerCase()
      )
    ) {
      copyName = `${stem} (Restored ${stamp} ${suffix})${ext}`;
      suffix++;
    }
    noteActions.handleCreateNote(copyName, restoredContent, note.path);
  };

  const handleOpenVersionHistoryModal = (noteId?: string) => {
    setVersionHistoryNoteId(noteId || activeNote.id);
    setIsVersionHistoryOpen(true);
  };

  const handleOpenTemplatesFromPalette = () => {
    const resolvedTab = resolveNoteTab(activeNote, settings);
    setActiveTab(
      resolvedTab === 'editor' || resolvedTab === 'daily-notes' ? resolvedTab : 'editor'
    );
    if (previewMode && !splitPreview) {
      setPreviewMode(false);
    }
    setPendingTemplateTrigger(Date.now());
  };

  const needsFolderSetup = directoryState.status !== 'ready' && directoryState.status !== 'memory';
  const directoryPromptNode = needsFolderSetup ? (
    <DirectorySetupPrompt
      directoryState={directoryState}
      theme={currentTheme}
      busy={directoryLifecycle.directoryBusy}
      onPickFolder={() => void directoryLifecycle.handlePickDirectory()}
      onGrantStoredPermission={() => void directoryLifecycle.handleGrantDirectoryPermission()}
      onRetryCheck={() => void directoryLifecycle.runBootWorkspace()}
      onUnlinkStoredFolder={() => void directoryLifecycle.handleUnlinkDirectory()}
      onUseMemorySession={() => void directoryLifecycle.handleUseMemorySession()}
      onOpenSettings={() => setActiveTab('settings')}
    />
  ) : undefined;

  const homeLaunchTab: AppTab =
    settings.defaultLaunchView === 'today'
      ? 'today'
      : settings.defaultLaunchView === 'files'
        ? 'files'
        : settings.defaultLaunchView === 'daily-notes'
          ? 'daily-notes'
          : 'todo';

  const hasAppOverlayOpen =
    isQuickSwitcherOpen ||
    isKeyboardShortcutsOpen ||
    incomingCaptures.isNotificationQuickAddOpen ||
    Boolean(incomingCaptures.shareCapturePayload) ||
    isVersionHistoryOpen ||
    Boolean(noteActions.wikiConfirmTarget) ||
    Boolean(currentConflict) ||
    (pendingRemoteOverwrites.length > 0 && !isCommittingOverwrites) ||
    isThemeModalOpen ||
    isSetupGuideOpen ||
    isCloudModalOpen;

  const isOnSubTab =
    activeTab === 'settings' ||
    activeTab === 'done' ||
    activeTab === 'editor' ||
    activeTab !== homeLaunchTab;

  const canHandleNativeBack = hasAppOverlayOpen || shellHasBackLayer || isOnSubTab;

  const handleBackNavigation = useCallback(
    (allowTabFallback: boolean): boolean => {
      if (isKeyboardShortcutsOpen) {
        setIsKeyboardShortcutsOpen(false);
        return true;
      }
      if (isQuickSwitcherOpen) {
        setIsQuickSwitcherOpen(false);
        return true;
      }
      if (incomingCaptures.shareCapturePayload) {
        incomingCaptures.setShareCapturePayload(null);
        return true;
      }
      if (incomingCaptures.isNotificationQuickAddOpen) {
        incomingCaptures.setIsNotificationQuickAddOpen(false);
        incomingCaptures.setQuickAddInitialText('');
        return true;
      }
      if (isVersionHistoryOpen) {
        setIsVersionHistoryOpen(false);
        return true;
      }
      if (noteActions.wikiConfirmTarget) {
        noteActions.setWikiConfirmTarget(null);
        return true;
      }
      if (currentConflict) {
        setCurrentConflict(null);
        return true;
      }
      if (pendingRemoteOverwrites.length > 0 && !isCommittingOverwrites) {
        setPendingRemoteOverwrites([]);
        return true;
      }
      if (isThemeModalOpen) {
        setIsThemeModalOpen(false);
        return true;
      }
      if (isSetupGuideOpen) {
        setIsSetupGuideOpen(false);
        return true;
      }
      if (isCloudModalOpen) {
        setIsCloudModalOpen(false);
        return true;
      }
      if (shellBackHandlerRef.current?.()) {
        return true;
      }
      if (allowTabFallback) {
        if (activeTab === 'editor') {
          setActiveTab('files');
          return true;
        }
        if (activeTab === 'settings' || activeTab === 'done' || activeTab !== homeLaunchTab) {
          onTabChangeRef.current(homeLaunchTab);
          return true;
        }
      }
      return false;
    },
    [
      isKeyboardShortcutsOpen,
      isQuickSwitcherOpen,
      incomingCaptures,
      isVersionHistoryOpen,
      noteActions,
      currentConflict,
      pendingRemoteOverwrites.length,
      isCommittingOverwrites,
      isThemeModalOpen,
      isSetupGuideOpen,
      isCloudModalOpen,
      activeTab,
      homeLaunchTab,
      setCurrentConflict,
      setPendingRemoteOverwrites,
    ]
  );

  // Sync predictive back gesture availability to native Android MainActivity
  useEffect(() => {
    void setNativeCanHandleBack(canHandleNativeBack);
  }, [canHandleNativeBack]);

  // Subscribe to Android predictive back & hardware back events
  useEffect(() => {
    return subscribeNativeBackPressed(() => {
      handleBackNavigation(true);
    });
  }, [handleBackNavigation]);

  // Global keyboard shortcuts: Fast Switcher (Ctrl/Cmd+P, Ctrl/Cmd+K), View Toggles, Shortcuts Modal, Escape
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (!e.isComposing) {
        const matched = matchGlobalWorkspaceShortcut(e);
        if (matched === 'quickSwitcher') {
          e.preventDefault();
          setIsKeyboardShortcutsOpen(false);
          setIsQuickSwitcherOpen((prev) => !prev);
          return;
        }
        if (matched === 'keyboardShortcuts') {
          e.preventDefault();
          setIsQuickSwitcherOpen(false);
          setIsKeyboardShortcutsOpen((prev) => !prev);
          return;
        }
        const isMarkdownTab = activeTab === 'editor' || activeTab === 'daily-notes';
        if (
          matched === 'splitPreview' &&
          isDesktopMode &&
          isMarkdownTab &&
          !hasAppOverlayOpen &&
          !shellHasBackLayer
        ) {
          e.preventDefault();
          setSplitPreview((prev) => !prev);
          return;
        }
        if (
          matched === 'togglePreview' &&
          isMarkdownTab &&
          !hasAppOverlayOpen &&
          !shellHasBackLayer
        ) {
          e.preventDefault();
          if (isDesktopMode && splitPreview) {
            setSplitPreview(false);
            setPreviewMode(true);
          } else {
            setPreviewMode((prev) => !prev);
          }
          return;
        }
        if (matched === 'navigateBack' && !hasAppOverlayOpen && !shellHasBackLayer) {
          e.preventDefault();
          noteActions.handleNavigateBack();
          return;
        }
        if (matched === 'navigateForward' && !hasAppOverlayOpen && !shellHasBackLayer) {
          e.preventDefault();
          noteActions.handleNavigateForward();
          return;
        }
      }
      if (e.key === 'Escape') {
        if (handleBackNavigation(false)) {
          e.preventDefault();
        }
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [
    handleBackNavigation,
    activeTab,
    isDesktopMode,
    splitPreview,
    hasAppOverlayOpen,
    shellHasBackLayer,
    noteActions,
  ]);

  const sharedWorkspaceProps: WorkspaceSharedBundle = {
    notes,
    activeNote,
    activeTab,
    previewMode,
    settings,
    theme: currentTheme,
    autoSaveStatus,
    lastSavedAt,
    selectedTagFilter: noteActions.selectedTagFilter,
    pendingNoteLineJump: incomingCaptures.pendingNoteLineJump,
    pendingTemplateTrigger,
    pendingTodoFilterTrigger: incomingCaptures.pendingTodoFilterTrigger,
    todaySnoozeRevision: reminderSyncNonce,
    directoryPrompt: directoryPromptNode,
    directoryState,
    directoryBusy: directoryLifecycle.directoryBusy,
    onPickDirectory: () => void directoryLifecycle.handlePickDirectory(),
    onGrantDirectoryPermission: () => void directoryLifecycle.handleGrantDirectoryPermission(),
    onReloadFromDirectory: () => void directoryLifecycle.handleReloadFromDirectory(),
    onWriteAllToDirectory: () => void directoryLifecycle.handleWriteAllToDirectory(),
    onUnlinkDirectory: () => void directoryLifecycle.handleUnlinkDirectory(),
    onTabChange: handleTabChange,
    onSelectNote: noteActions.handleSelectNote,
    onSelectNoteAtLine: noteActions.handleSelectNoteAtLine,
    canNavigateBack: noteActions.canNavigateBack,
    canNavigateForward: noteActions.canNavigateForward,
    onNavigateBack: noteActions.handleNavigateBack,
    onNavigateForward: noteActions.handleNavigateForward,
    onContentChange: noteActions.handleContentChange,
    onCreateNote: noteActions.handleCreateNote,
    onCreateNotesBatch: noteActions.handleCreateNotesBatch,
    onCreateTemplateFile: noteActions.handleCreateTemplateFile,
    onRenameNote: noteActions.handleRenameNote,
    onMoveNote: noteActions.handleMoveNote,
    onRestoreNotes: noteActions.handleRestoreNotes,
    onDeleteNote: noteActions.handleDeleteNote,
    onToggleBookmark: noteActions.handleToggleBookmark,
    onWikiLinkClick: noteActions.handleWikiLinkClick,
    onConvertUnlinkedMention: noteActions.handleConvertUnlinkedMention,
    onSelectTagFilter: noteActions.setSelectedTagFilter,
    onViewTagInFiles: noteActions.handleViewTagInFiles,
    onRenameTag: noteActions.handleRenameTagAcrossNotes,
    onRemoveTag: noteActions.handleRemoveTagAcrossNotes,
    onArchiveDoneTasks: taskWorkflows.handleArchiveDoneTasks,
    onAutoArchiveTodoTask: taskWorkflows.handleAutoArchiveTodoTask,
    onOpenDoneFile: taskWorkflows.handleOpenDoneFile,
    onRestoreDoneTask: taskWorkflows.handleRestoreDoneTask,
    onRestoreDoneTasksBatch: taskWorkflows.handleRestoreDoneTasksBatch,
    onSendTodoTasksToDailyNote: taskWorkflows.handleSendTodoTasksToDailyNote,
    onMoveDailyTasksToTodo: taskWorkflows.handleMoveDailyTasksToTodo,
    onCommitSelectionToTodo: taskWorkflows.handleCommitSelectionToTodo,
    onPurgeEmptyDailyDays: taskWorkflows.handlePurgeEmptyDailyDays,
    onTodayToggleTodo: todayActions.handleTodayToggleTodo,
    onTodayToggleDailyItem: todayActions.handleTodayToggleDailyItem,
    onTodayUpdatePreviousDayItemStatus: todayActions.handleTodayUpdatePreviousDayItemStatus,
    onTodaySetDailyMarker: todayActions.handleTodaySetDailyMarker,
    onTodayToggleDailyAdmonition: todayActions.handleTodayToggleDailyAdmonition,
    onTodayBatchUpdatePreviousDayStatus: todayActions.handleTodayBatchUpdatePreviousDayStatus,
    onTodayMigrateDailyLinesToTodo: todayActions.handleTodayMigrateDailyLinesToTodo,
    onTodayAutoMigrateScheduledLines: todayActions.handleTodayAutoMigrateScheduledLines,
    onTodayReorderDailyChecklist: todayActions.handleTodayReorderDailyChecklist,
    onTodayEditTodoTask: todayActions.handleTodayEditTodoTask,
    onTodayEditReminder: todayActions.handleTodayEditReminder,
    onTodayEditDailyChecklist: todayActions.handleTodayEditDailyChecklist,
    onTodaySendDailyChecklistToTodo: todayActions.handleTodaySendDailyChecklistToTodo,
    onTodayMarkReminderDone: todayActions.handleTodayMarkReminderDone,
    onTodayAdjustReminderTiming: todayActions.handleTodayAdjustReminderTiming,
    onTodaySaveCalendarEventToDaily: todayActions.handleTodaySaveCalendarEventToDaily,
    onTodayCopyCalendarEventToTodo: todayActions.handleTodayCopyCalendarEventToTodo,
    onEnsureTodayDailySection: taskWorkflows.handleEnsureTodayDailySection,
    onJumpToTabLine: todayActions.handleJumpToTabLine,
    onQuickAddFromToday: () => {
      incomingCaptures.setQuickAddInitialText('');
      incomingCaptures.setIsNotificationQuickAddOpen(true);
    },
    onOpenDiskFile: noteActions.handleOpenDiskFile,
    onOpenCloudModal: () => setIsCloudModalOpen(true),
    onOpenSetupGuide: () => {
      setSetupGuideInitialTab('pages');
      setIsSetupGuideOpen(true);
    },
    onUpdateSettings: handleUpdateSettings,
    onOpenQuickSwitcher: () => setIsQuickSwitcherOpen(true),
    onOpenVersionHistory: handleOpenVersionHistoryModal,
    onOpenNotificationQuickAdd: () => {
      incomingCaptures.setIsNotificationQuickAddOpen(true);
    },
    onNotify: showToast,
    onRegisterBackHandler: registerShellBackHandler,
    onConsumeNoteLineJump: incomingCaptures.consumeNoteLineJump,
    onConsumeTemplateTrigger: consumeTemplateTrigger,
    onConsumeTodoFilterTrigger: incomingCaptures.consumeTodoFilterTrigger,
    onJumpToReminderLine: (lineIndex) => incomingCaptures.openDailyNotesAtLine(lineIndex),
    onEditorFocusChange: setIsEditorFocused,
  };

  return (
    <div
      className="app-viewport-shell overflow-hidden flex flex-col antialiased"
      style={{
        backgroundColor: currentTheme.bgCanvas,
        color: currentTheme.textPrimary,
      }}
    >
      {/* Flat Hairline Toast Banner */}
      {toastState && (
        <div
          className="fixed top-[calc(0.75rem+var(--safe-area-top,0px)+var(--app-viewport-offset-top,0px))] left-1/2 -translate-x-1/2 z-50 px-3.5 py-1.5 rounded-[2px] text-xs font-medium flex items-center gap-2.5 border max-w-[calc(100vw-1.5rem)]"
          style={{
            backgroundColor: currentTheme.bgSurface,
            borderColor: currentTheme.accent,
            color: currentTheme.textPrimary,
          }}
        >
          <span className="truncate">{toastState.message}</span>
          {toastState.options?.actionLabel && toastState.options?.onAction && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                const action = toastState.options?.onAction;
                if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
                setToastState(null);
                action?.();
              }}
              className="px-2 py-0.5 rounded-[2px] text-[11px] font-bold shrink-0 cursor-pointer hover:brightness-110 transition-all"
              style={{
                backgroundColor: currentTheme.accentTonal,
                color: currentTheme.accent,
              }}
            >
              {toastState.options.actionLabel}
            </button>
          )}
        </div>
      )}

      {/* Main Workspace: Desktop vs Mobile Shell */}
      <ErrorBoundary
        theme={currentTheme}
        title="Workspace view encountered an unexpected error"
        description="Your plain-text files remain untouched in your chosen folder. Click below to restore the workspace view."
        actionLabel="Restore Workspace"
      >
        <Suspense
          fallback={
            <div
              className="flex-1 flex items-center justify-center text-xs"
              style={{ backgroundColor: currentTheme.bgCanvas, color: currentTheme.textSecondary }}
            >
              Loading workspace…
            </div>
          }
        >
          {isDesktopMode ? (
            <DesktopWorkspace
              {...sharedWorkspaceProps}
              splitPreview={splitPreview}
              openTabIds={openTabIds}
              onCloseOpenTab={noteActions.handleCloseOpenTab}
              onOpenKeyboardShortcuts={() => setIsKeyboardShortcutsOpen(true)}
              onOpenThemeModal={() => setIsThemeModalOpen(true)}
              onCycleMarkdownViewMode={() => {
                const next = cycleMarkdownViewMode(getMarkdownViewMode(previewMode, splitPreview));
                setPreviewMode(next.previewMode);
                setSplitPreview(next.splitPreview);
              }}
              onTogglePreviewMode={() => {
                if (splitPreview) {
                  setSplitPreview(false);
                  setPreviewMode(true);
                } else {
                  setPreviewMode((prev) => !prev);
                }
              }}
              onSwitchToAndroidMode={() => {
                setViewportMode('android');
                setIsPhoneFrame(allowPhoneFrame);
              }}
              onEditorSave={flushReminderSync}
            />
          ) : (
            <div className="flex-1 min-h-0 flex flex-col h-full overflow-hidden relative">
              <AndroidShell
                {...sharedWorkspaceProps}
                isPhoneFrame={allowPhoneFrame && isPhoneFrame}
                onTogglePreview={() => setPreviewMode(!previewMode)}
                onTogglePhoneFrame={
                  allowPhoneFrame ? () => setIsPhoneFrame((prev) => !prev) : undefined
                }
                onSwitchToDesktopMode={
                  windowWidth >= 768
                    ? () => {
                        setViewportMode('desktop');
                        setIsPhoneFrame(false);
                      }
                    : undefined
                }
              />
            </div>
          )}
        </Suspense>
      </ErrorBoundary>

      {/* Fast Switcher Modal (Ctrl+P / Ctrl+K) */}
      {isQuickSwitcherOpen && (
        <Suspense fallback={null}>
          <QuickSwitcherModal
            isOpen={isQuickSwitcherOpen}
            notes={notes}
            openTabIds={openTabIds}
            activeNoteId={activeNote.id}
            settings={settings}
            theme={currentTheme}
            onSelectNote={noteActions.handleSelectNote}
            onSelectNoteAtLine={noteActions.handleSelectNoteAtLine}
            onSelectTab={handleTabChange}
            onOpenQuickAdd={() => {
              incomingCaptures.setQuickAddInitialText('');
              incomingCaptures.setIsNotificationQuickAddOpen(true);
            }}
            onCreateNewNote={noteActions.handleCreateQuickBlankNote}
            onTriggerSync={() => {
              void handleTriggerSync();
            }}
            onOpenTemplates={handleOpenTemplatesFromPalette}
            onOpenVersionHistory={() => handleOpenVersionHistoryModal(activeNote.id)}
            onOpenKeyboardShortcuts={() => setIsKeyboardShortcutsOpen(true)}
            onClose={() => setIsQuickSwitcherOpen(false)}
          />
        </Suspense>
      )}

      {/* Searchable Desktop / Web Keyboard Shortcuts Reference Modal */}
      {isKeyboardShortcutsOpen && (
        <Suspense fallback={null}>
          <KeyboardShortcutsModal
            isOpen={isKeyboardShortcutsOpen}
            theme={currentTheme}
            autoOutdentSublists={settings.autoOutdentSublists !== false}
            onClose={() => setIsKeyboardShortcutsOpen(false)}
          />
        </Suspense>
      )}

      {/* Offline Local Version Snapshots Modal (.yapto/snapshots) */}
      {isVersionHistoryOpen && (
        <Suspense fallback={null}>
          <VersionHistoryModal
            isOpen={isVersionHistoryOpen}
            notes={notes}
            activeNoteId={versionHistoryNoteId || activeNote.id}
            theme={currentTheme}
            onCaptureSnapshotNow={handleCaptureSnapshotNow}
            onRestoreNoteContent={handleRestoreNoteContent}
            onClose={() => setIsVersionHistoryOpen(false)}
          />
        </Suspense>
      )}

      {/* Cloud Sync Modal */}
      {isCloudModalOpen && (
        <Suspense fallback={null}>
          <CloudSyncModal
            isOpen={isCloudModalOpen}
            onClose={() => setIsCloudModalOpen(false)}
            settings={settings}
            theme={currentTheme}
            onUpdateSettings={handleUpdateSettings}
            onTriggerSync={handleTriggerSync}
            isSyncing={isSyncing}
            onImportRemoteFile={handleImportRemoteFile}
            onOpenSetupGuide={(tab) => {
              setSetupGuideInitialTab(tab || 'github');
              setIsSetupGuideOpen(true);
            }}
          />
        </Suspense>
      )}

      {/* GitHub Publishing & Environment Setup Guide Modal */}
      {isSetupGuideOpen && (
        <Suspense fallback={null}>
          <EnvSetupGuideModal
            isOpen={isSetupGuideOpen}
            onClose={() => setIsSetupGuideOpen(false)}
            theme={currentTheme}
            githubRepo={settings.cloudSync.github?.repo}
            initialTab={setupGuideInitialTab}
          />
        </Suspense>
      )}

      {/* Explicit Confirmation Modal Before Overwriting Remote Cloud Files */}
      {pendingRemoteOverwrites.length > 0 && (
        <Suspense fallback={null}>
          <CloudOverwriteConfirmModal
            pendingWrites={pendingRemoteOverwrites}
            theme={currentTheme}
            isSubmitting={isCommittingOverwrites}
            onConfirm={handleConfirmRemoteOverwrites}
            onCancel={() => {
              setPendingRemoteOverwrites([]);
              showToast('Remote overwrite cancelled — local edits preserved');
            }}
          />
        </Suspense>
      )}

      {/* Theme Switcher Modal */}
      {isThemeModalOpen && (
        <Suspense fallback={null}>
          <ThemeSwitcherModal
            isOpen={isThemeModalOpen}
            onClose={() => setIsThemeModalOpen(false)}
            settings={settings}
            theme={currentTheme}
            onSelectTheme={(themeId: EditorThemeId) => {
              const chosen = THEME_PRESETS[themeId];
              if (settings.themeMode === 'system' && chosen) {
                setSettings((prev) =>
                  chosen.type === 'light'
                    ? { ...prev, autoLightTheme: chosen.id }
                    : { ...prev, autoDarkTheme: chosen.id }
                );
                showToast(
                  `Set ${chosen.type === 'light' ? 'Daytime' : 'Low-Light'} theme to "${chosen.name}"`
                );
                return;
              }
              setSettings((prev) => ({ ...prev, editorTheme: themeId }));
              showToast(`Applied "${chosen?.name || themeId}"`);
            }}
            onUpdateSettings={handleUpdateSettings}
          />
        </Suspense>
      )}

      {/* Conflict Resolver Modal */}
      {currentConflict && (
        <Suspense fallback={null}>
          <ConflictResolverModal
            conflict={currentConflict}
            theme={currentTheme}
            onResolve={handleResolveConflict}
            onClose={() => setCurrentConflict(null)}
          />
        </Suspense>
      )}

      {/* WikiLink & Relative Note Link Missing Target Confirmation Modal */}
      {noteActions.wikiConfirmTarget && (
        <Suspense fallback={null}>
          <WikiLinkConfirmModal
            isOpen={Boolean(noteActions.wikiConfirmTarget)}
            targetName={(() => {
              const { path, name } = getMissingNoteCreationTarget(
                noteActions.wikiConfirmTarget.target,
                noteActions.wikiConfirmTarget.sourceNote
              );
              return formatNoteRelativePath(path, name);
            })()}
            theme={currentTheme}
            onConfirm={() => {
              if (noteActions.wikiConfirmTarget) {
                noteActions.handleConfirmCreateWikiNote(noteActions.wikiConfirmTarget.target);
              }
            }}
            onClose={() => noteActions.setWikiConfirmTarget(null)}
          />
        </Suspense>
      )}

      {/* Notification / Lock-Screen / Share-Sheet Quick Capture Modal */}
      {incomingCaptures.isNotificationQuickAddOpen && (
        <Suspense fallback={null}>
          <NotificationQuickAddModal
            isOpen={incomingCaptures.isNotificationQuickAddOpen}
            initialText={incomingCaptures.quickAddInitialText}
            theme={currentTheme}
            todoFileName={parsePathAndName(getTodoFilePath(settings)).name}
            dailyFileName={parsePathAndName(getDailyNotesFilePath(settings)).name}
            todoPosition={settings.quickAddTodoPosition ?? 'top'}
            dailyPosition={settings.quickAddDailyNotesPosition ?? 'top'}
            autoClose={settings.quickAddAutoClose ?? true}
            onSaveTodo={(text) => incomingCaptures.handleDirectNotificationQuickAdd('todo', text)}
            onSaveNote={(text) => incomingCaptures.handleDirectNotificationQuickAdd('note', text)}
            onClose={() => {
              incomingCaptures.setIsNotificationQuickAddOpen(false);
              incomingCaptures.setQuickAddInitialText('');
            }}
          />
        </Suspense>
      )}

      {/* Share-to-YAPTO Multi-Destination Capture Modal */}
      {incomingCaptures.shareCapturePayload && (
        <Suspense fallback={null}>
          <ShareCaptureModal
            isOpen={Boolean(incomingCaptures.shareCapturePayload)}
            payload={incomingCaptures.shareCapturePayload}
            theme={currentTheme}
            todoFileName={parsePathAndName(getTodoFilePath(settings)).name}
            dailyFileName={parsePathAndName(getDailyNotesFilePath(settings)).name}
            todoPosition={settings.quickAddTodoPosition ?? 'top'}
            dailyPosition={settings.quickAddDailyNotesPosition ?? 'top'}
            newNoteFilenameFormat={settings.newNoteFilenameFormat || 'YYYY-MM-DD_HH-mm'}
            newNoteFileExtension={settings.newNoteFileExtension || '.md'}
            existingFolders={Array.from(
              new Set(notes.map((n) => normalizeFolderPath(n.path || '/')))
            )}
            isWorkspaceLoading={directoryState.status === 'checking'}
            onSaveDaily={incomingCaptures.handleSaveShareDailyNote}
            onSaveTodo={(text) => incomingCaptures.handleDirectNotificationQuickAdd('todo', text)}
            onCreateNote={incomingCaptures.handleCreateNoteFromShare}
            onClose={() => incomingCaptures.setShareCapturePayload(null)}
          />
        </Suspense>
      )}

      {/* Non-intrusive PWA Offline Banner */}
      <OfflineIndicator />
    </div>
  );
}

export default function App() {
  useVisualViewportLayout();

  const searchParams =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const isCompactPopup = searchParams?.get(QUICK_CAPTURE_POPUP_QUERY) === '1';

  return (
    <ErrorBoundary
      title="YAPTO encountered an unexpected error"
      description="Your plain-text files on disk are safe. Reload the app interface below."
      actionLabel="Reload App"
      onAction={() => window.location.reload()}
    >
      {isCompactPopup ? (
        <Suspense fallback={null}>
          <QuickCapturePopupApp />
        </Suspense>
      ) : (
        <MainApp />
      )}
    </ErrorBoundary>
  );
}
