import { lazy, Suspense, useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  NoteFile,
  AppSettings,
  EditorThemeId,
  AppTab,
  ToastOptions,
  CalendarEventItem,
  getEffectiveFontSize,
} from './types';
import { StorageService } from './services/storageService';
import { THEME_PRESETS, resolveEffectiveTheme } from './utils/themePresets';
import { buildDailyNoteHeader, getLocalTodayString } from './utils/dateFormatter';
import {
  buildDailyTemplateBody,
  clearDailyNotesCaches,
  ensureDailyHeadingForDate,
  purgeEmptyDailySections,
} from './utils/dailyNotes';
import {
  findTodoNote,
  findDoneNote,
  findDailyNotesNote,
  getTodoFilePath,
  getDoneFilePath,
  getDailyNotesFilePath,
  parsePathAndName,
  normalizeFolderPath,
  formatNoteRelativePath,
  appendCompletedTasksToDailyNoteContent,
  restoreDoneLineToActive,
  removeCompletedTaskFromDailyNoteContent,
  isTodoOrDoneNote,
} from './utils/filePaths';
import {
  migrateLegacyCheckboxMarkersInMarkdown,
  migrateLegacyCheckboxMarkersInNotes,
} from './utils/markdownCheckboxes';
import {
  insertTodoTask,
  insertDailyNoteEntry,
  moveSelectedDailyTasksToTodo,
} from './utils/quickAddService';
import {
  PendingQuickAddCapture,
  QUICK_CAPTURE_POPUP_QUERY,
  QuickAddTarget,
  pinQuickAddNotification,
  sanitizeSingleLineCapture,
} from './utils/notificationQuickAdd';
import {
  applyTodoCheckboxToggleToDocument,
  isCancelledTodoLine,
  isClosedTodoLine,
} from './utils/todoStatus';
import { AgendaSnoozeMap, TodayReminderAgendaItem, toggleDailyChecklistMarkerAtLine } from './utils/todayAgenda';
import {
  formatCalendarEventToTodoLine,
  spliceCalendarEventsIntoDailyNote,
} from './utils/dailyCalendar';
import { IncomingSharePayload, parseShareTargetSearchParams } from './utils/shareCapture';
import { markDailyReminderLineDoneInContent } from './utils/dailyReminders';
import {
  clearReminderSnooze,
  getReminderSnoozeMap,
  recordReminderSnooze,
} from './services/dailyReminderService';
import {
  applyPendingWidgetActionsToDocuments,
  buildTodayWidgetSnapshot,
  PendingWidgetAction,
} from './utils/todayWidget';
import { DirectorySetupPrompt } from './components/DirectorySetupPrompt';
import type { SetupGuideTab } from './components/EnvSetupGuideModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { ErrorBoundary } from './components/ErrorBoundary';
import { isNativeAndroidApp, isPhoneFrameSupported } from './utils/nativeRuntime';
import { generateFormattedFilename } from './utils/filenameFormatter';
import { getErrorMessage } from './utils/errorUtils';
import { useVisualViewportLayout } from './hooks/useVisualViewportLayout';
import { useDailyRemindersController } from './hooks/useDailyRemindersController';
import { useCloudSyncController } from './hooks/useCloudSyncController';
import { buildNoteDiskSignature, useWorkspacePersistence } from './hooks/useWorkspacePersistence';
import { useQuickCaptureBridge } from './hooks/useQuickCaptureBridge';
import { useSystemDarkMode } from './hooks/useSystemDarkMode';
import {
  NativeWidgetOpenItemPayload,
  normalizeShortcutAction,
  setNativeCanHandleBack,
  subscribeNativeBackPressed,
  syncNativeSystemBars,
  syncNativeTodayWidget,
  YaptoShortcutLaunch,
} from './services/yaptoNativeBridge';
import {
  directoryStorageService,
  WorkspaceDirectoryState,
} from './services/directoryStorageService';
import { snapshotService } from './services/snapshotService';
import {
  clearWikiLinkCaches,
  resolveInternalLink,
  getMissingNoteCreationTarget,
  rewriteLinksForNoteMoveOrRename,
} from './utils/wikiLinks';
import {
  cleanTagName,
  clearMarkdownTagCaches,
  normalizeTag,
  removeTagAcrossNotes,
  renameTagAcrossNotes,
} from './utils/markdownTags';
import { clearCodeHighlightingHtmlCache } from './utils/codeHighlighting';
import { clearTodoDateCache } from './utils/todoDates';
import { clearTodoFilterCaches } from './utils/todoFilter';
import { buildMigratedSnippetFiles } from './utils/templates';
import { matchGlobalWorkspaceShortcut } from './utils/keyboardShortcuts';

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
  // Primary state (notes live directly in the user-chosen folder, never in AppData)
  const [notes, setNotes] = useState<NoteFile[]>([]);
  const [settings, setSettings] = useState<AppSettings>(() => StorageService.loadSettings());
  const [directoryState, setDirectoryState] = useState<WorkspaceDirectoryState>({
    status: 'checking',
    backend: null,
    folderLabel: '',
  });
  const [directoryBusy, setDirectoryBusy] = useState(false);

  const resolveNoteTab = (note: NoteFile | undefined, cfg: AppSettings): AppTab => {
    if (!note) return 'editor';
    const todoPath = getTodoFilePath(cfg);
    const donePath = getDoneFilePath(cfg);
    const dailyPath = getDailyNotesFilePath(cfg);
    const isTodo = note.name === todoPath || note.name.toLowerCase() === 'todo.txt' || note.isTodo;
    const isDone = note.name === donePath || note.name.toLowerCase() === 'done.txt';
    const isDaily =
      note.name.toLowerCase() === dailyPath.toLowerCase() ||
      note.name.toLowerCase() === 'daily-notes.md' ||
      note.isQuickNote;
    if (isTodo) return 'todo';
    if (isDone) return 'done';
    if (isDaily) return 'daily-notes';
    return 'editor';
  };

  // Active note selection
  const [activeNoteId, setActiveNoteId] = useState<string>('');

  // Navigation tab: 'today' | 'todo' | 'done' | 'daily-notes' | 'files' | 'settings' | 'editor'
  const [activeTab, setActiveTab] = useState<AppTab>(() => {
    const launch = settings.defaultLaunchView || 'todo';
    if (launch === 'today') return 'today';
    if (launch === 'daily-notes') return 'daily-notes';
    if (launch === 'files') return 'files';
    return 'todo';
  });

  // UI modes
  const [previewMode, setPreviewMode] = useState(() => settings.defaultMarkdownView === 'preview');
  const [splitPreview, setSplitPreview] = useState(true);
  const [isPhoneFrame, setIsPhoneFrame] = useState(false);
  const [viewportMode, setViewportMode] = useState<'auto' | 'android' | 'desktop'>('auto');

  // Modals state
  const [isCloudModalOpen, setIsCloudModalOpen] = useState(false);
  const [isSetupGuideOpen, setIsSetupGuideOpen] = useState(false);
  const [setupGuideInitialTab, setSetupGuideInitialTab] = useState<SetupGuideTab>('pages');
  const [isThemeModalOpen, setIsThemeModalOpen] = useState(false);
  const [wikiConfirmTarget, setWikiConfirmTarget] = useState<{
    target: string;
    sourceNote?: NoteFile;
  } | null>(null);
  const [selectedTagFilter, setSelectedTagFilter] = useState<string | null>(null);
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

  // Toast feedback state
  const [toastState, setToastState] = useState<{
    message: string;
    options?: ToastOptions;
  } | null>(null);
  const toastTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Notification Quick Add overlay state
  const [isNotificationQuickAddOpen, setIsNotificationQuickAddOpen] = useState(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('quick-add') === '1';
  });
  const [quickAddInitialText, setQuickAddInitialText] = useState<string>('');
  const [shareCapturePayload, setShareCapturePayload] = useState<IncomingSharePayload | null>(
    () => {
      if (typeof window === 'undefined') return null;
      return parseShareTargetSearchParams(window.location.search);
    }
  );
  const [pendingNoteLineJump, setPendingNoteLineJump] = useState<{
    noteId: string;
    lineIndex: number;
    token: number;
  } | null>(null);
  const [pendingTodoFilterTrigger, setPendingTodoFilterTrigger] = useState<{
    presetId: string;
    token: number;
  } | null>(null);
  const pendingLaunchReminderLineRef = useRef<number | null>(null);
  const pendingLaunchWidgetItemRef = useRef<NativeWidgetOpenItemPayload | null>(null);
  const pendingLaunchShortcutActionRef = useRef<YaptoShortcutLaunch | null>(
    (() => {
      if (typeof window === 'undefined') return null;
      const action = normalizeShortcutAction(new URLSearchParams(window.location.search).get('action'));
      return action ? { action } : null;
    })()
  );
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

  const applyQuickAddCaptures = (captures: PendingQuickAddCapture[]) => {
    const valid = captures
      .map((c) => ({ ...c, text: sanitizeSingleLineCapture(c.text || '') }))
      .filter((c) => c.text.length > 0);
    if (valid.length === 0) return;

    const cfg = settingsRef.current;
    const todoPosition = cfg.quickAddTodoPosition ?? 'top';
    const dailyPosition = cfg.quickAddDailyNotesPosition ?? 'top';

    setNotes((prevNotes) => {
      let nextNotes = [...prevNotes];
      const now = Date.now();

      for (const item of valid) {
        const cleanText = item.text;
        if (!cleanText) continue;

        if (item.target === 'todo') {
          const existingTodo = findTodoNote(nextNotes, cfg);
          if (existingTodo) {
            const updatedContent = insertTodoTask(existingTodo.content, cleanText, todoPosition);
            recentLocalEditTimestampsRef.current.set(existingTodo.id, now);
            nextNotes = nextNotes.map((n) =>
              n.id === existingTodo.id
                ? { ...n, content: updatedContent, modifiedAt: now, syncStatus: 'modified' }
                : n
            );
          } else {
            const { path: todoPath, name: todoName } = parsePathAndName(getTodoFilePath(cfg));
            const createdId = `note-todo-${now}`;
            recentLocalEditTimestampsRef.current.set(createdId, now);
            nextNotes.unshift({
              id: createdId,
              name: todoName,
              path: todoPath,
              content: insertTodoTask('', cleanText, todoPosition),
              modifiedAt: now,
              createdAt: now,
              isTodo: true,
              isDiskFile: directoryStateRef.current.status === 'ready',
              tags: ['tasks'],
              syncStatus: 'modified',
            });
          }
        } else {
          const existingDaily = findDailyNotesNote(nextNotes, cfg);
          if (existingDaily) {
            const updatedContent = insertDailyNoteEntry(
              existingDaily.content,
              cleanText,
              cfg,
              dailyPosition
            );
            recentLocalEditTimestampsRef.current.set(existingDaily.id, now);
            nextNotes = nextNotes.map((n) =>
              n.id === existingDaily.id
                ? { ...n, content: updatedContent, modifiedAt: now, syncStatus: 'modified' }
                : n
            );
          } else {
            const { path: dailyPath, name: dailyName } = parsePathAndName(
              getDailyNotesFilePath(cfg)
            );
            const createdId = `note-daily-${now}`;
            recentLocalEditTimestampsRef.current.set(createdId, now);
            nextNotes.unshift({
              id: createdId,
              name: dailyName,
              path: dailyPath,
              content: insertDailyNoteEntry('', cleanText, cfg, dailyPosition),
              modifiedAt: now,
              createdAt: now,
              isQuickNote: true,
              isDiskFile: directoryStateRef.current.status === 'ready',
              tags: ['journal', 'daily'],
              syncStatus: 'modified',
            });
          }
        }
      }

      return nextNotes;
    });

    if (valid.length === 1) {
      const only = valid[0];
      showToast(
        only.target === 'todo'
          ? `Saved Todo to ${parsePathAndName(getTodoFilePath(cfg)).name}`
          : `Saved Note to today's ${parsePathAndName(getDailyNotesFilePath(cfg)).name}`
      );
    } else {
      showToast(`Imported ${valid.length} Quick Add captures`);
    }
  };

  const openDailyNotesAtLine = (lineIndex: number) => {
    const cfg = settingsRef.current;
    const dailyFile = findDailyNotesNote(notesRef.current, cfg);
    if (dailyFile) {
      ensureOpenTab(dailyFile.id);
      setActiveNoteId(dailyFile.id);
      setSettings((prev) =>
        prev.lastOpenedFileId === dailyFile.id ? prev : { ...prev, lastOpenedFileId: dailyFile.id }
      );
      setPendingNoteLineJump({
        noteId: dailyFile.id,
        lineIndex: Math.max(0, lineIndex),
        token: Date.now(),
      });
    }
    setActiveTab('daily-notes');
  };

  const consumeNoteLineJump = useCallback(() => {
    setPendingNoteLineJump(null);
  }, []);

  const consumeTodoFilterTrigger = useCallback(() => {
    setPendingTodoFilterTrigger(null);
  }, []);

  const handleOpenWidgetItem = (payload: NativeWidgetOpenItemPayload, explicitNotes?: NoteFile[]) => {
    const cfg = settingsRef.current;
    const sourceNotes = explicitNotes || notesRef.current;
    const isTodo = payload.source === 'todo';
    const targetFile = isTodo
      ? findTodoNote(sourceNotes, cfg)
      : findDailyNotesNote(sourceNotes, cfg);
    if (!targetFile) {
      setActiveTab('today');
      return;
    }

    const lines = targetFile.content.split(/\r?\n/);
    let resolvedLine = isTodo
      ? Math.max(0, (payload.lineNumber ?? 1) - 1)
      : Math.max(0, payload.lineIndex ?? 0);

    if (payload.rawLine) {
      const exactIdx = lines.findIndex((line) => line === payload.rawLine);
      if (exactIdx >= 0) {
        resolvedLine = exactIdx;
      } else {
        const trimmedTarget = payload.rawLine.trim();
        const trimmedIdx = lines.findIndex((line) => line.trim() === trimmedTarget);
        if (trimmedIdx >= 0) {
          resolvedLine = trimmedIdx;
        }
      }
    }

    ensureOpenTab(targetFile.id);
    setActiveNoteId(targetFile.id);
    setSettings((prev) =>
      prev.lastOpenedFileId === targetFile.id ? prev : { ...prev, lastOpenedFileId: targetFile.id }
    );
    setPendingNoteLineJump({
      noteId: targetFile.id,
      lineIndex: resolvedLine,
      token: Date.now(),
    });
    setActiveTab(isTodo ? 'todo' : 'daily-notes');
  };

  const executeShortcutAction = (launch: YaptoShortcutLaunch, explicitNotes?: NoteFile[]) => {
    const cfg = settingsRef.current;
    const sourceNotes = explicitNotes || notesRef.current;
    const { action } = launch;

    if (action === 'quick-capture') {
      setQuickAddInitialText('');
      setIsNotificationQuickAddOpen(true);
      return;
    }

    if (action === 'daily-notes') {
      const dailyFile = findDailyNotesNote(sourceNotes, cfg);
      if (dailyFile) {
        ensureOpenTab(dailyFile.id);
        setActiveNoteId(dailyFile.id);
        setSettings((prev) =>
          prev.lastOpenedFileId === dailyFile.id
            ? prev
            : { ...prev, lastOpenedFileId: dailyFile.id }
        );
      }
      setActiveTab('daily-notes');
      return;
    }

    if (action === 'todo') {
      const todoFile = findTodoNote(sourceNotes, cfg);
      if (todoFile) {
        ensureOpenTab(todoFile.id);
        setActiveNoteId(todoFile.id);
        setSettings((prev) =>
          prev.lastOpenedFileId === todoFile.id ? prev : { ...prev, lastOpenedFileId: todoFile.id }
        );
      }
      setActiveTab('todo');
      return;
    }

    if (action === 'saved-filter') {
      const todoFile = findTodoNote(sourceNotes, cfg);
      if (todoFile) {
        ensureOpenTab(todoFile.id);
        setActiveNoteId(todoFile.id);
        setSettings((prev) =>
          prev.lastOpenedFileId === todoFile.id ? prev : { ...prev, lastOpenedFileId: todoFile.id }
        );
      }
      if (launch.presetId) {
        setPendingTodoFilterTrigger({
          presetId: launch.presetId,
          token: Date.now(),
        });
      }
      setActiveTab('todo');
      return;
    }

    if (action === 'open-note' && launch.relativePath) {
      const normalizedTarget = launch.relativePath.replace(/^\/+/, '').toLowerCase();
      const targetNote = sourceNotes.find((n) => {
        const rel = formatNoteRelativePath(n.path, n.name).replace(/^\/+/, '').toLowerCase();
        return rel === normalizedTarget;
      });
      if (targetNote) {
        ensureOpenTab(targetNote.id);
        setActiveNoteId(targetNote.id);
        setSettings((prev) =>
          prev.lastOpenedFileId === targetNote.id
            ? prev
            : { ...prev, lastOpenedFileId: targetNote.id }
        );
        setActiveTab(resolveNoteTab(targetNote, cfg));
      } else {
        showToast(`Pinned note "${launch.relativePath}" was not found`);
        setActiveTab('files');
      }
      return;
    }

    if (action === 'today') {
      setActiveTab('today');
      return;
    }

    if (action === 'search') {
      setIsQuickSwitcherOpen(true);
    }
  };

  const {
    autoSaveStatus,
    lastSavedAt,
    diskMirroredRef,
    suppressNextDiskWriteRef,
    seedDiskSignatures,
  } = useWorkspacePersistence({
    notes,
    directoryStatus: directoryState.status,
    settingsRef,
  });

  const applyLoadedDirectoryWorkspace = (
    nextState: WorkspaceDirectoryState,
    loadedNotes: NoteFile[]
  ) => {
    const cfg = settingsRef.current;
    const { notes: migratedNotes, migratedCount } = migrateLegacyCheckboxMarkersInNotes(
      loadedNotes,
      (n) => isTodoOrDoneNote(n, cfg)
    );
    const legacySnippets = StorageService.consumeLegacyUserSnippets();
    const migratedSnippetSpecs = buildMigratedSnippetFiles(legacySnippets, migratedNotes, cfg);
    const nowMigration = Date.now();
    const migratedSnippetNotes: NoteFile[] = migratedSnippetSpecs.map((spec, idx) => ({
      id: `note-snippet-${nowMigration}-${idx}`,
      name: spec.name,
      path: spec.path,
      content: spec.content,
      modifiedAt: nowMigration,
      createdAt: nowMigration,
      isTodo: false,
      isQuickNote: false,
      isDiskFile: nextState.status === 'ready',
      syncStatus: 'modified',
    }));
    const readyNotes =
      migratedSnippetNotes.length > 0 ? [...migratedSnippetNotes, ...migratedNotes] : migratedNotes;
    clearMarkdownTagCaches();
    clearWikiLinkCaches();
    clearCodeHighlightingHtmlCache();
    clearTodoDateCache();
    clearTodoFilterCaches();
    clearDailyNotesCaches();
    snapshotService.clearTrackingCaches();
    suppressNextDiskWriteRef.current = migratedCount === 0 && migratedSnippetNotes.length === 0;
    seedDiskSignatures(loadedNotes);
    setDirectoryState(nextState);
    setNotes(readyNotes);

    const launch = cfg.defaultLaunchView || 'todo';
    let target: NoteFile | undefined;
    if (launch === 'last-opened' && cfg.lastOpenedFileId) {
      target = readyNotes.find((n) => n.id === cfg.lastOpenedFileId);
    } else if (launch === 'daily-notes') {
      target = findDailyNotesNote(readyNotes, cfg);
    } else if (launch !== 'files') {
      target = findTodoNote(readyNotes, cfg);
    }
    const chosen = target || readyNotes[0];
    setActiveNoteId(chosen ? chosen.id : '');

    const todoDoc = findTodoNote(readyNotes, cfg);
    const dailyDoc = findDailyNotesNote(readyNotes, cfg);
    const seededTabs = Array.from(
      new Set([todoDoc?.id, dailyDoc?.id, chosen?.id].filter((id): id is string => Boolean(id)))
    );
    setOpenTabIds(seededTabs);

    if (activeTabRef.current !== 'settings') {
      if (launch === 'today') {
        setActiveTab('today');
      } else if (launch === 'last-opened' && target) {
        setActiveTab(resolveNoteTab(target, cfg));
      } else if (launch === 'daily-notes') {
        setActiveTab('daily-notes');
      } else if (launch === 'files') {
        setActiveTab('files');
      } else {
        setActiveTab('todo');
      }
    }

    if (nextState.status === 'ready') {
      setSettings((prev) => ({
        ...prev,
        directoryStorage: {
          enabled: true,
          backend: nextState.backend || undefined,
          folderLabel: nextState.folderLabel || prev.directoryStorage?.folderLabel || 'Folder',
          autoSync: prev.directoryStorage?.autoSync ?? true,
          lastSynced: Date.now(),
          lastFileCount: loadedNotes.length,
        },
      }));
    }

    if (pendingLaunchWidgetItemRef.current) {
      const itemPayload = pendingLaunchWidgetItemRef.current;
      pendingLaunchWidgetItemRef.current = null;
      pendingLaunchReminderLineRef.current = null;
      pendingLaunchShortcutActionRef.current = null;
      handleOpenWidgetItem(itemPayload, readyNotes);
    } else if (pendingLaunchReminderLineRef.current !== null) {
      const targetLine = pendingLaunchReminderLineRef.current;
      pendingLaunchReminderLineRef.current = null;
      pendingLaunchShortcutActionRef.current = null;
      const dailyTarget = findDailyNotesNote(readyNotes, cfg);
      if (dailyTarget) {
        setActiveNoteId(dailyTarget.id);
        setPendingNoteLineJump({
          noteId: dailyTarget.id,
          lineIndex: targetLine,
          token: Date.now(),
        });
      }
      setActiveTab('daily-notes');
    } else if (pendingLaunchShortcutActionRef.current) {
      const launch = pendingLaunchShortcutActionRef.current;
      pendingLaunchShortcutActionRef.current = null;
      executeShortcutAction(launch, readyNotes);
    }
  };

  const silentRefreshInFlightRef = useRef<Promise<void> | null>(null);
  const lastSilentRefreshAtRef = useRef<number>(0);

  const refreshDirectorySilently = async () => {
    if (directoryStateRef.current.status !== 'ready') return;
    if (silentRefreshInFlightRef.current) {
      return silentRefreshInFlightRef.current;
    }
    const nowStart = Date.now();
    if (nowStart - lastSilentRefreshAtRef.current < 2500) {
      return;
    }

    const task = (async () => {
      try {
        const { notes: diskNotes } = await directoryStorageService.readAllNotes();
        lastSilentRefreshAtRef.current = Date.now();
        const diskByRelPath = new Map<string, NoteFile>();
        diskNotes.forEach((dn) => {
          diskByRelPath.set(formatNoteRelativePath(dn.path, dn.name).toLowerCase(), dn);
        });

        const now = Date.now();
        const cfg = settingsRef.current;
        setNotes((prev) => {
          let changed = false;
          const seenPaths = new Set<string>();
          const updated = prev.map((local) => {
            const relKey = formatNoteRelativePath(local.path, local.name).toLowerCase();
            seenPaths.add(relKey);
            const diskMatch = diskByRelPath.get(relKey);
            if (!diskMatch) return local;
            const lastLocalEdit = recentLocalEditTimestampsRef.current.get(local.id) || 0;
            if (now - lastLocalEdit < 3000) return local;
            const isTxt = isTodoOrDoneNote(diskMatch, cfg) || /\.txt$/i.test(diskMatch.name);
            const migratedDisk = isTxt
              ? { updatedContent: diskMatch.content, changed: false }
              : migrateLegacyCheckboxMarkersInMarkdown(diskMatch.content);
            if (
              migratedDisk.updatedContent !== local.content &&
              diskMatch.modifiedAt >= local.modifiedAt - 200
            ) {
              changed = true;
              const mergedNote: NoteFile = {
                ...local,
                content: migratedDisk.updatedContent,
                modifiedAt: migratedDisk.changed
                  ? Math.max(diskMatch.modifiedAt, now)
                  : diskMatch.modifiedAt,
                isDiskFile: true,
                syncStatus: 'modified',
              };
              diskMirroredRef.current.set(
                mergedNote.id,
                buildNoteDiskSignature(
                  migratedDisk.changed ? { ...mergedNote, content: diskMatch.content } : mergedNote
                )
              );
              return mergedNote;
            }
            return local;
          });

          const additions: NoteFile[] = [];
          for (const dn of diskNotes) {
            const relKey = formatNoteRelativePath(dn.path, dn.name).toLowerCase();
            if (!seenPaths.has(relKey)) {
              changed = true;
              const isTxt = isTodoOrDoneNote(dn, cfg) || /\.txt$/i.test(dn.name);
              const migratedAdd = isTxt
                ? { updatedContent: dn.content, changed: false }
                : migrateLegacyCheckboxMarkersInMarkdown(dn.content);
              const readyAdd: NoteFile = migratedAdd.changed
                ? {
                    ...dn,
                    content: migratedAdd.updatedContent,
                    modifiedAt: Math.max(dn.modifiedAt || 0, now),
                    syncStatus: 'modified',
                  }
                : dn;
              diskMirroredRef.current.set(readyAdd.id, buildNoteDiskSignature(dn));
              additions.push(readyAdd);
            }
          }

          if (!changed) return prev;
          return [...additions, ...updated];
        });
      } catch {
        // Non-fatal background refresh check
      } finally {
        silentRefreshInFlightRef.current = null;
      }
    })();

    silentRefreshInFlightRef.current = task;
    return task;
  };

  const handlePickDirectory = async () => {
    setDirectoryBusy(true);
    try {
      const picked = await directoryStorageService.pickDirectory();
      if (!picked) return;
      const { notes: rawDiskNotes, folderLabel } = await directoryStorageService.readAllNotes();
      const { notes: readyNotes, initializedStarterNotes } =
        await directoryStorageService.initializeStarterNotesIfEmpty(rawDiskNotes);
      const readyState: WorkspaceDirectoryState = {
        status: 'ready',
        backend: picked.backend,
        folderLabel: folderLabel || picked.folderLabel,
      };
      applyLoadedDirectoryWorkspace(readyState, readyNotes);
      showToast(
        initializedStarterNotes
          ? `Initialized ${readyNotes.length} starter files in "${readyState.folderLabel}"`
          : `Loaded ${readyNotes.length} notes from "${readyState.folderLabel}"`
      );
    } catch (err: unknown) {
      const message = getErrorMessage(err, 'Unable to select notebook folder.');
      setDirectoryState((prev) => ({
        ...prev,
        error: message,
      }));
      showToast(message);
    } finally {
      setDirectoryBusy(false);
    }
  };

  const handleGrantDirectoryPermission = async () => {
    setDirectoryBusy(true);
    try {
      const perm = await directoryStorageService.requestStoredPermission();
      if (!perm.granted) {
        if (!perm.cancelled) {
          setDirectoryState((prev) => ({
            ...prev,
            error: 'Read/write permission was not granted for this folder.',
          }));
        }
        return;
      }
      const { notes: rawDiskNotes, folderLabel } = await directoryStorageService.readAllNotes();
      const { notes: readyNotes } =
        await directoryStorageService.initializeStarterNotesIfEmpty(rawDiskNotes);
      const readyState: WorkspaceDirectoryState = {
        status: 'ready',
        backend: isNativeAndroidApp() ? 'saf' : 'fsa',
        folderLabel: folderLabel || perm.folderLabel || 'Notebook Folder',
      };
      applyLoadedDirectoryWorkspace(readyState, readyNotes);
      showToast(`Opened "${readyState.folderLabel}" (${readyNotes.length} files)`);
    } catch (err: unknown) {
      const message = getErrorMessage(err, 'Unable to access notebook folder.');
      setDirectoryState((prev) => ({
        ...prev,
        error: message,
      }));
      showToast(message);
    } finally {
      setDirectoryBusy(false);
    }
  };

  const handleUseMemorySession = async () => {
    const memState = directoryStorageService.enableMemorySession();
    const result = await directoryStorageService.tryLoadReadyWorkspace();
    applyLoadedDirectoryWorkspace(memState, result.notes);
    showToast('Started temporary memory session (zero AppData)');
  };

  const handleReloadFromDirectory = async () => {
    if (directoryStateRef.current.status !== 'ready') return;
    setDirectoryBusy(true);
    try {
      const { notes: rawDiskNotes, folderLabel } = await directoryStorageService.readAllNotes();
      const readyState: WorkspaceDirectoryState = {
        status: 'ready',
        backend: directoryStateRef.current.backend,
        folderLabel: folderLabel || directoryStateRef.current.folderLabel,
      };
      applyLoadedDirectoryWorkspace(readyState, rawDiskNotes);
      showToast(`Reloaded ${rawDiskNotes.length} files from "${readyState.folderLabel}"`);
    } catch (err: unknown) {
      const message = getErrorMessage(err, 'Failed to read notebook folder.');
      setDirectoryState((prev) => ({
        ...prev,
        error: message,
      }));
      showToast(message);
    } finally {
      setDirectoryBusy(false);
    }
  };

  const handleWriteAllToDirectory = async () => {
    if (directoryStateRef.current.status !== 'ready') return;
    setDirectoryBusy(true);
    try {
      const res = await directoryStorageService.writeAllNotes(notes);
      seedDiskSignatures(notes);
      setSettings((prev) => ({
        ...prev,
        directoryStorage: {
          enabled: true,
          backend: directoryStateRef.current.backend || undefined,
          folderLabel: res.folderLabel || prev.directoryStorage?.folderLabel || 'Folder',
          autoSync: prev.directoryStorage?.autoSync ?? true,
          lastSynced: Date.now(),
          lastFileCount: res.writtenCount,
        },
      }));
      showToast(`Wrote ${res.writtenCount} plain-text files to "${res.folderLabel}"`);
    } catch (err: unknown) {
      showToast(getErrorMessage(err, 'Failed to write notes to notebook folder'));
    } finally {
      setDirectoryBusy(false);
    }
  };

  const handleUnlinkDirectory = async () => {
    setDirectoryBusy(true);
    try {
      await directoryStorageService.clearDirectory();
      diskMirroredRef.current.clear();
      clearMarkdownTagCaches();
      clearWikiLinkCaches();
      clearCodeHighlightingHtmlCache();
      clearTodoDateCache();
      clearTodoFilterCaches();
      clearDailyNotesCaches();
      snapshotService.clearTrackingCaches();
      setNotes([]);
      setActiveNoteId('');
      if (activeTabRef.current !== 'settings') {
        setActiveTab('todo');
      }
      setSettings((prev) => ({
        ...prev,
        lastOpenedFileId: undefined,
        directoryStorage: {
          enabled: false,
          folderLabel: '',
          autoSync: prev.directoryStorage?.autoSync ?? true,
        },
      }));
      const nextState = await directoryStorageService.getWorkspaceStatus();
      setDirectoryState(nextState);
      showToast('Unlinked notebook folder (zero AppData remaining)');
    } finally {
      setDirectoryBusy(false);
    }
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const rawReminderLine = params.get('reminder-line');
    if (rawReminderLine !== null) {
      const parsedLine = Number.parseInt(rawReminderLine, 10);
      if (Number.isFinite(parsedLine) && parsedLine >= 0) {
        pendingLaunchReminderLineRef.current = parsedLine;
      }
      params.delete('reminder-line');
    }
    if (params.has('quick-add') || params.has('target') || rawReminderLine !== null) {
      params.delete('quick-add');
      params.delete('target');
      const query = params.toString();
      const nextUrl = `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`;
      window.history.replaceState({}, '', nextUrl);
    }
  }, []);

  const bootSequenceRef = useRef(0);

  const runBootWorkspace = useCallback(async () => {
    const seq = ++bootSequenceRef.current;
    setDirectoryState((prev) =>
      prev.status === 'checking' ? prev : { ...prev, status: 'checking', error: undefined }
    );
    try {
      const result = await directoryStorageService.tryLoadReadyWorkspace();
      if (seq !== bootSequenceRef.current) return;
      if (result.state.status === 'ready' || result.state.status === 'memory') {
        lastSilentRefreshAtRef.current = Date.now();
        applyLoadedDirectoryWorkspace(result.state, result.notes);
      } else {
        setDirectoryState(result.state);
        setNotes([]);
      }
    } catch (err: unknown) {
      if (seq !== bootSequenceRef.current) return;
      setDirectoryState({
        status: 'needs-permission',
        backend: isNativeAndroidApp() ? 'saf' : 'fsa',
        folderLabel: settingsRef.current.directoryStorage?.folderLabel || 'Notebook Folder',
        error: getErrorMessage(err, 'Unable to access configured notebook folder.'),
      });
      setNotes([]);
    }
  }, []);

  // Purge legacy AppData note storage on boot and load workspace from user-chosen folder
  useEffect(() => {
    StorageService.purgeAppDataNotes();
    void runBootWorkspace();
    return () => {
      bootSequenceRef.current++;
    };
  }, [runBootWorkspace]);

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
      refreshDirectorySilently,
      showToast,
    });

  // Active theme definition (supports Manual and Follow System Light/Dark)
  const systemPrefersDark = useSystemDarkMode();
  const currentTheme = useMemo(() => {
    return resolveEffectiveTheme(settings, systemPrefersDark);
  }, [settings, systemPrefersDark]);

  const handleApplyPendingWidgetActions = (actions: PendingWidgetAction[]) => {
    if (actions.length === 0) return;
    const cfg = settingsRef.current;
    const latestNotes = notesRef.current;
    const todoFile = findTodoNote(latestNotes, cfg);
    const doneFile = findDoneNote(latestNotes, cfg);
    const dailyFile = findDailyNotesNote(latestNotes, cfg);

    const res = applyPendingWidgetActionsToDocuments({
      todoContent: todoFile?.content ?? '',
      doneContent: doneFile?.content ?? '',
      dailyContent: dailyFile?.content ?? '',
      actions,
      settings: cfg,
    });

    for (const key of res.clearedSnoozeKeys) {
      clearReminderSnooze(key);
    }
    for (const upd of res.snoozeUpdates) {
      recordReminderSnooze(upd.dedupeKey, upd.fireAtMs, upd.lineIndex);
    }

    const nowMs = Date.now();
    if (res.todoChanged || res.doneChanged || res.dailyChanged) {
      setNotes((prev) => {
        let next = prev.map((n) => {
          if (res.todoChanged && todoFile && n.id === todoFile.id) {
            recentLocalEditTimestampsRef.current.set(n.id, nowMs);
            return { ...n, content: res.todoContent, modifiedAt: nowMs, syncStatus: 'modified' as const };
          }
          if (res.doneChanged && doneFile && n.id === doneFile.id) {
            recentLocalEditTimestampsRef.current.set(n.id, nowMs);
            return { ...n, content: res.doneContent, modifiedAt: nowMs, syncStatus: 'modified' as const };
          }
          if (res.dailyChanged && dailyFile && n.id === dailyFile.id) {
            recentLocalEditTimestampsRef.current.set(n.id, nowMs);
            return { ...n, content: res.dailyContent, modifiedAt: nowMs, syncStatus: 'modified' as const };
          }
          return n;
        });

        if (res.doneChanged && !doneFile) {
          const { path: donePath, name: doneName } = parsePathAndName(getDoneFilePath(cfg));
          const createdDoneId = `note-done-${nowMs}`;
          recentLocalEditTimestampsRef.current.set(createdDoneId, nowMs);
          next = [
            ...next,
            {
              id: createdDoneId,
              name: doneName,
              path: donePath,
              content: res.doneContent,
              modifiedAt: nowMs,
              createdAt: nowMs,
              isTodo: false,
              isDiskFile: directoryStateRef.current.status === 'ready',
              tags: ['tasks'],
              syncStatus: 'modified',
            },
          ];
        }
        return next;
      });
    }

    if (res.appliedDailyCount > 0 || res.appliedReminderCount > 0 || res.appliedSnoozeCount > 0) {
      bumpReminderSync();
    }

    const completedTotal = res.appliedTodoCount + res.appliedDailyCount + res.appliedReminderCount;
    if (completedTotal > 0 && res.appliedSnoozeCount > 0) {
      showToast(
        `Synced ${completedTotal} completed and ${res.appliedSnoozeCount} snoozed widget item${completedTotal + res.appliedSnoozeCount === 1 ? '' : 's'}`
      );
    } else if (completedTotal > 0) {
      showToast(`Updated ${completedTotal} item${completedTotal === 1 ? '' : 's'} from Today widget`);
    } else if (res.appliedSnoozeCount > 0) {
      showToast(
        `Snoozed ${res.appliedSnoozeCount} reminder${res.appliedSnoozeCount === 1 ? '' : 's'} from widget`
      );
    }
  };

  useEffect(() => {
    if (!isNativeAndroidApp()) return;
    if (directoryState.status !== 'ready' && directoryState.status !== 'memory') return;
    const todoDoc = findTodoNote(notes, settings);
    const doneDoc = findDoneNote(notes, settings);
    const dailyDoc = findDailyNotesNote(notes, settings);
    const rawSnoozeMap = getReminderSnoozeMap();
    const snoozeMap: AgendaSnoozeMap = {};
    for (const [k, v] of Object.entries(rawSnoozeMap)) {
      if (v && typeof v.fireAtMs === 'number') {
        snoozeMap[k] = { snoozeUntilMs: v.fireAtMs };
      }
    }
    const snapshot = buildTodayWidgetSnapshot(
      todoDoc?.content ?? '',
      doneDoc?.content ?? '',
      dailyDoc?.content ?? '',
      settings,
      currentTheme,
      new Date(),
      { snoozeMap }
    );
    void syncNativeTodayWidget(snapshot);
  }, [notes, settings, currentTheme, directoryState.status, reminderSyncNonce]);

  useQuickCaptureBridge({
    directoryStatus: directoryState.status,
    directoryStatusRef,
    settingsRef,
    notificationQuickAddEnabled: settings.notificationQuickAddEnabled,
    pendingLaunchReminderLineRef,
    pendingLaunchShortcutActionRef,
    pendingLaunchWidgetItemRef,
    applyQuickAddCaptures,
    applyPendingReminderActions,
    applyPendingWidgetActions: handleApplyPendingWidgetActions,
    openDailyNotesAtLine,
    openWidgetItem: handleOpenWidgetItem,
    executeShortcutAction,
    refreshDirectorySilently,
    openQuickCaptureModal: (initialText) => {
      setQuickAddInitialText(initialText);
      setIsNotificationQuickAddOpen(true);
    },
    openShareCaptureModal: (payload) => {
      setShareCapturePayload(payload);
    },
  });

  const handleSaveShareDailyNote = (multilineText: string) => {
    const clean = multilineText.replace(/\r\n?/g, '\n').trim();
    if (!clean) return;
    const cfg = settingsRef.current;
    const dailyPosition = cfg.quickAddDailyNotesPosition ?? 'top';
    const now = Date.now();
    let targetDailyId = '';

    setNotes((prevNotes) => {
      const existingDaily = findDailyNotesNote(prevNotes, cfg);
      if (existingDaily) {
        targetDailyId = existingDaily.id;
        const updatedContent = insertDailyNoteEntry(
          existingDaily.content,
          clean,
          cfg,
          dailyPosition
        );
        recentLocalEditTimestampsRef.current.set(existingDaily.id, now);
        return prevNotes.map((n) =>
          n.id === existingDaily.id
            ? { ...n, content: updatedContent, modifiedAt: now, syncStatus: 'modified' }
            : n
        );
      }

      const { path: dailyPath, name: dailyName } = parsePathAndName(getDailyNotesFilePath(cfg));
      const createdId = `note-daily-${now}`;
      targetDailyId = createdId;
      recentLocalEditTimestampsRef.current.set(createdId, now);
      return [
        {
          id: createdId,
          name: dailyName,
          path: dailyPath,
          content: insertDailyNoteEntry('', clean, cfg, dailyPosition),
          modifiedAt: now,
          createdAt: now,
          isQuickNote: true,
          isDiskFile: directoryStateRef.current.status === 'ready',
          tags: ['journal', 'daily'],
          syncStatus: 'modified',
        },
        ...prevNotes,
      ];
    });

    bumpReminderSync();
    const dailyLabel = parsePathAndName(getDailyNotesFilePath(cfg)).name;
    showToast(`Saved shared note to today's ${dailyLabel}`, {
      actionLabel: 'Open',
      onAction: () => {
        if (targetDailyId) {
          handleSelectNote(targetDailyId);
        } else {
          handleTabChange('daily-notes');
        }
      },
    });
  };

  const handleCreateNoteFromShare = (options: {
    name: string;
    path: string;
    content: string;
    openAfterSave: boolean;
  }) => {
    const normFolder = normalizeFolderPath(options.path || '/');
    const existingSet = new Set(
      notesRef.current.map((n) => formatNoteRelativePath(n.path, n.name).toLowerCase())
    );
    let candidateName = options.name.trim() || 'shared-note.md';
    if (existingSet.has(formatNoteRelativePath(normFolder, candidateName).toLowerCase())) {
      const dotIdx = candidateName.lastIndexOf('.');
      const stem = dotIdx > 0 ? candidateName.slice(0, dotIdx) : candidateName;
      const ext = dotIdx > 0 ? candidateName.slice(dotIdx) : '';
      let counter = 2;
      while (
        existingSet.has(
          formatNoteRelativePath(normFolder, `${stem}-${counter}${ext}`).toLowerCase()
        )
      ) {
        counter++;
      }
      candidateName = `${stem}-${counter}${ext}`;
    }

    const now = Date.now();
    const newNote: NoteFile = {
      id: `note-${now}`,
      name: candidateName,
      path: normFolder,
      content: options.content,
      modifiedAt: now,
      createdAt: now,
      isTodo: false,
      isQuickNote: false,
      isDiskFile: directoryStateRef.current.status === 'ready',
      syncStatus: 'modified',
    };
    recentLocalEditTimestampsRef.current.set(newNote.id, now);
    setNotes((prev) => [newNote, ...prev]);

    if (options.openAfterSave) {
      ensureOpenTab(newNote.id);
      setActiveNoteId(newNote.id);
      setSettings((prev) => ({ ...prev, lastOpenedFileId: newNote.id }));
      setActiveTab('editor');
      showToast(`Created "${candidateName}"`);
    } else {
      showToast(`Saved "${candidateName}"`, {
        actionLabel: 'Open',
        onAction: () => {
          ensureOpenTab(newNote.id);
          setActiveNoteId(newNote.id);
          setSettings((prev) => ({ ...prev, lastOpenedFileId: newNote.id }));
          setActiveTab('editor');
        },
      });
    }
  };

  const handleDirectNotificationQuickAdd = (target: QuickAddTarget, text: string) => {
    applyQuickAddCaptures([
      {
        id: `modal-${Date.now()}`,
        target,
        text,
        createdAt: Date.now(),
      },
    ]);
    if (
      settingsRef.current.notificationQuickAddEnabled &&
      (isNativeAndroidApp() ||
        (typeof Notification !== 'undefined' && Notification.permission === 'granted'))
    ) {
      const preview = text.length > 44 ? `${text.slice(0, 44)}...` : text;
      const targetLabel = target === 'todo' ? 'Todo' : 'Daily Note';
      void pinQuickAddNotification(`Saved ${targetLabel}: "${preview}" — Ready for next entry.`);
    }
  };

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

  // Active note object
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

  const autoImportedIsoDateRef = useRef<string | null>(null);

  const runSilentTodayCalendarAutoImport = useCallback(
    async (targetDailyNoteId: string, todayIso: string) => {
      const currentSettings = settingsRef.current;
      if (!currentSettings.dailyCalendarAutoImportToday) return;
      if (autoImportedIsoDateRef.current === todayIso) return;

      const [
        {
          getCalendarPermissionState,
          getLoadedIcsCalendars,
          isDeviceCalendarNativeSupported,
          loadCalendarEventsForDate,
        },
        { spliceCalendarEventsIntoDailyNote },
      ] = await Promise.all([
        import('./services/calendarService'),
        import('./utils/dailyCalendar'),
      ]);

      const isNative = isDeviceCalendarNativeSupported();
      const hasIcs = getLoadedIcsCalendars().length > 0;
      if (isNative) {
        const perm = await getCalendarPermissionState();
        if (!perm.granted && !hasIcs) return;
      } else if (!hasIcs) {
        return;
      }

      autoImportedIsoDateRef.current = todayIso;
      try {
        const data = await loadCalendarEventsForDate(todayIso);
        if (data.permissionDenied && !hasIcs) return;
        const excludedIds = new Set(currentSettings.dailyCalendarExcludedIds ?? []);
        const includeAllDay = currentSettings.dailyCalendarIncludeAllDay ?? true;
        const filtered = data.events.filter((ev) => {
          if (excludedIds.has(ev.calendarId)) return false;
          if (!includeAllDay && ev.isAllDay) return false;
          return true;
        });
        if (filtered.length === 0) return;

        let addedCount = 0;
        setNotes((prev) =>
          prev.map((n) => {
            if (n.id !== targetDailyNoteId) return n;
            const res = spliceCalendarEventsIntoDailyNote(
              n.content,
              todayIso,
              filtered,
              currentSettings
            );
            addedCount = res.addedCount;
            if (res.addedCount === 0) return n;
            return { ...n, content: res.updatedContent, modifiedAt: Date.now() };
          })
        );
        if (addedCount > 0) {
          showToast(
            `Imported ${addedCount} calendar ${addedCount === 1 ? 'event' : 'events'} for Today`
          );
        }
      } catch {
        // Ignore silent auto-import failures
      }
    },
    []
  );

  // Ensure daily-notes.md exists and has today's header when daily-notes tab is activated
  const ensureDailyNotesHeader = () => {
    const dailyFile = findDailyNotesNote(notes, settings);

    const now = new Date();
    const todayIso = getLocalTodayString(now);
    const dateHeaderLevel = settings.dailyNotesHeaderLevel || 2;
    const todayHeader = buildDailyNoteHeader(now, settings.dailyNotesDateFormat, dateHeaderLevel);

    if (dailyFile) {
      setActiveNoteId(dailyFile.id);
      const result = ensureDailyHeadingForDate(dailyFile.content, todayIso, settings);

      // Never add an additional heading for today if one already exists anywhere in the file
      // (including below future-dated headings).
      if (result.created) {
        setNotes((prev) =>
          prev.map((n) =>
            n.id === dailyFile.id
              ? { ...n, content: result.updatedContent, modifiedAt: Date.now() }
              : n
          )
        );
        showToast(`Added Daily Notes entry: "${todayHeader}"`);
        if (settings.dailyCalendarAutoImportToday) {
          void runSilentTodayCalendarAutoImport(dailyFile.id, todayIso);
        }
      }
    } else {
      // Create daily-notes.md if missing
      const templateBody = buildDailyTemplateBody(now, settings);
      const initialContent = templateBody
        ? `${todayHeader}\n\n${templateBody}\n`
        : `${todayHeader}\n`;
      const { path: dailyPath, name: dailyName } = parsePathAndName(
        getDailyNotesFilePath(settings)
      );
      const newDailyNote: NoteFile = {
        id: `note-daily-${Date.now()}`,
        name: dailyName,
        path: dailyPath,
        content: initialContent,
        modifiedAt: Date.now(),
        createdAt: Date.now(),
        isQuickNote: true,
        tags: ['journal', 'daily'],
        syncStatus: 'synced',
      };
      setNotes((prev) => [newDailyNote, ...prev]);
      setActiveNoteId(newDailyNote.id);
      setSettings((prev) => ({ ...prev, lastOpenedFileId: newDailyNote.id }));
      showToast(`Created ${newDailyNote.name} with today's header`);
      if (settings.dailyCalendarAutoImportToday) {
        void runSilentTodayCalendarAutoImport(newDailyNote.id, todayIso);
      }
    }
  };

  // Handle Tab navigation
  const handleTabChange = (tab: AppTab) => {
    flushReminderSync();
    if (tab === 'done') {
      handleOpenDoneFile();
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
      ensureDailyNotesHeader();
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

  // Handle Note selection from notebook or search
  const handleSelectNote = (noteId: string) => {
    flushReminderSync();
    const selected = notes.find((n) => n.id === noteId);
    ensureOpenTab(noteId);
    setActiveNoteId(noteId);
    setSettings((prev) =>
      prev.lastOpenedFileId === noteId ? prev : { ...prev, lastOpenedFileId: noteId }
    );
    if (!selected) {
      setActiveTab('editor');
      setPreviewMode(settings.defaultMarkdownView === 'preview');
      return;
    }

    const nextTab = resolveNoteTab(selected, settings);
    setActiveTab(nextTab);
    if (nextTab === 'daily-notes' || nextTab === 'editor') {
      setPreviewMode(settings.defaultMarkdownView === 'preview');
    }
  };

  const handleSelectNoteAtLine = (noteId: string, lineIndex: number) => {
    handleSelectNote(noteId);
    setPendingNoteLineJump({
      noteId,
      lineIndex: Math.max(0, lineIndex),
      token: Date.now(),
    });
  };

  const handleCreateQuickBlankNote = () => {
    const filename = generateFormattedFilename(
      settings.newNoteFilenameFormat || 'YYYY-MM-DD_HH-mm',
      settings.newNoteFileExtension || '.md'
    );
    const title = filename.replace(/\.[^/.]+$/, '');
    handleCreateNote(filename, `# ${title}\n`);
  };

  const handleCloseOpenTab = (noteId: string) => {
    const idx = openTabIds.indexOf(noteId);
    const remaining = openTabIds.filter((id) => id !== noteId);
    setOpenTabIds(remaining);

    if (activeNoteId === noteId) {
      const fallbackId =
        remaining.length > 0 ? remaining[Math.min(idx, remaining.length - 1)] : undefined;
      if (fallbackId) {
        const nextNote = notes.find((n) => n.id === fallbackId);
        setActiveNoteId(fallbackId);
        setSettings((prev) => ({ ...prev, lastOpenedFileId: fallbackId }));
        setActiveTab(resolveNoteTab(nextNote, settings));
      } else {
        setActiveTab('files');
      }
    }
  };

  const handleUpdateSettings = (newSettings: AppSettings) => {
    if (newSettings.defaultMarkdownView !== settings.defaultMarkdownView) {
      setPreviewMode(newSettings.defaultMarkdownView === 'preview');
    }
    setSettings(newSettings);
  };

  // Content change handler
  const handleContentChange = (newContent: string, explicitNoteId?: string) => {
    const targetId =
      explicitNoteId ||
      (activeTab === 'todo'
        ? findTodoNote(notes, settings)?.id || activeNote.id
        : activeTab === 'done'
          ? findDoneNote(notes, settings)?.id || activeNote.id
          : activeTab === 'daily-notes'
            ? findDailyNotesNote(notes, settings)?.id || activeNote.id
            : activeNote.id);

    recentLocalEditTimestampsRef.current.set(targetId, Date.now());
    setNotes((prev) => {
      const target = prev.find((n) => n.id === targetId);
      if (!target || target.content === newContent) return prev;
      const now = Date.now();
      return prev.map((n) =>
        n.id === targetId
          ? {
              ...n,
              content: newContent,
              modifiedAt: now,
              syncStatus: 'modified',
            }
          : n
      );
    });
  };

  // Create new note
  const handleCreateNote = (name: string, content: string = '', path: string = '/') => {
    const isTodo = name.endsWith('todo.txt');
    const isQuick = name.includes('Daily-Notes') || name.includes('quicknote');
    const now = Date.now();
    const newNote: NoteFile = {
      id: `note-${now}`,
      name,
      path,
      content,
      modifiedAt: now,
      createdAt: now,
      isTodo,
      isQuickNote: isQuick,
      isDiskFile: directoryStateRef.current.status === 'ready',
      syncStatus: 'modified',
    };
    recentLocalEditTimestampsRef.current.set(newNote.id, now);
    setNotes((prev) => [newNote, ...prev]);
    ensureOpenTab(newNote.id);
    setActiveNoteId(newNote.id);
    setSettings((prev) => ({ ...prev, lastOpenedFileId: newNote.id }));
    if (isTodo) setActiveTab('todo');
    else if (isQuick) setActiveTab('daily-notes');
    else setActiveTab('editor');
    showToast(`Created "${name}"`);
  };

  // Create or update a user template file inside /Templates without stealing editor focus
  const handleCreateTemplateFile = (name: string, content: string, folderPath: string) => {
    const normFolder = normalizeFolderPath(
      folderPath || settings.templatesFolderPath || '/Templates'
    );
    const targetRel = formatNoteRelativePath(normFolder, name).toLowerCase();
    const existing = notesRef.current.find(
      (n) => formatNoteRelativePath(n.path, n.name).toLowerCase() === targetRel
    );
    const now = Date.now();
    if (existing) {
      recentLocalEditTimestampsRef.current.set(existing.id, now);
      setNotes((prev) =>
        prev.map((n) =>
          n.id === existing.id ? { ...n, content, modifiedAt: now, syncStatus: 'modified' } : n
        )
      );
      return;
    }

    const newNote: NoteFile = {
      id: `note-${now}`,
      name,
      path: normFolder,
      content,
      modifiedAt: now,
      createdAt: now,
      isTodo: false,
      isQuickNote: false,
      isDiskFile: directoryStateRef.current.status === 'ready',
      syncStatus: 'modified',
    };
    recentLocalEditTimestampsRef.current.set(newNote.id, now);
    setNotes((prev) => [newNote, ...prev]);
  };

  // Batch create multiple workspace files (used by Project Folder scaffolding)
  const handleCreateNotesBatch = (
    items: Array<{ name: string; content: string; path?: string }>
  ) => {
    if (!items || items.length === 0) return;
    const now = Date.now();
    const existingPaths = new Set(
      notesRef.current.map((n) => formatNoteRelativePath(n.path, n.name).toLowerCase())
    );
    const created: NoteFile[] = [];
    items.forEach((item, idx) => {
      const normPath = normalizeFolderPath(item.path || '/');
      const rel = formatNoteRelativePath(normPath, item.name).toLowerCase();
      if (existingPaths.has(rel)) return;
      existingPaths.add(rel);
      const nextNote: NoteFile = {
        id: `note-${now}-${idx}`,
        name: item.name,
        path: normPath,
        content: item.content,
        modifiedAt: now,
        createdAt: now,
        isTodo: item.name.toLowerCase() === 'todo.txt',
        isQuickNote: item.name.toLowerCase() === 'daily-notes.md',
        isDiskFile: directoryStateRef.current.status === 'ready',
        syncStatus: 'modified',
      };
      recentLocalEditTimestampsRef.current.set(nextNote.id, now);
      created.push(nextNote);
    });

    if (created.length === 0) {
      showToast('All target project files already exist in workspace');
      return;
    }

    setNotes((prev) => [...created, ...prev]);
    const primary = created[0];
    ensureOpenTab(primary.id);
    setActiveNoteId(primary.id);
    setSettings((prev) => ({ ...prev, lastOpenedFileId: primary.id }));
    setActiveTab(resolveNoteTab(primary, settings));
    showToast(
      created.length === 1
        ? `Created "${created[0].name}"`
        : `Created ${created.length} project notes`
    );
  };

  // Wiki-link & relative Markdown link navigation and missing note handling
  const handleWikiLinkClick = (targetName: string, sourceNote?: NoteFile) => {
    const cleanTarget = targetName.trim();
    if (!cleanTarget) return;

    const originNote = sourceNote || activeNote;
    const resolved = resolveInternalLink(cleanTarget, notes, originNote);
    if (resolved) {
      handleSelectNote(resolved.id);
      showToast(`Jumped to "${resolved.name}"`);
    } else {
      // Target note not found: open quick confirmation dialog before creating the note!
      setWikiConfirmTarget({ target: cleanTarget, sourceNote: originNote });
    }
  };

  const handleConfirmCreateWikiNote = (targetName: string) => {
    const { path, name } = getMissingNoteCreationTarget(targetName, wikiConfirmTarget?.sourceNote);
    const initialTitle = name.replace(/\.(md|markdown|mdown|mkd|txt)$/i, '');
    const initialContent = `# ${initialTitle}\n`;
    handleCreateNote(name, initialContent, path);
    setWikiConfirmTarget(null);
  };

  // Rename note (and auto-update incoming [[Wiki-Links]] and relative Markdown links)
  const handleRenameNote = (
    noteId: string,
    rawNewName: string
  ): { ok: boolean; error?: string } => {
    const target = notes.find((n) => n.id === noteId);
    if (!target) return { ok: false, error: 'Note not found.' };

    let nextName = rawNewName.trim();
    if (!nextName) return { ok: false, error: 'File name cannot be empty.' };
    if (nextName.includes('/') || nextName.includes('\\')) {
      return { ok: false, error: 'Use "Move to folder" to change directories.' };
    }
    if (!/\.(md|markdown|mdown|mkd|txt)$/i.test(nextName)) {
      const fallbackExt = target.name.toLowerCase().endsWith('.txt')
        ? '.txt'
        : settings.newNoteFileExtension || '.md';
      nextName += fallbackExt;
    }

    const targetFolder = normalizeFolderPath(target.path);
    const duplicate = notes.find(
      (n) =>
        n.id !== noteId &&
        normalizeFolderPath(n.path) === targetFolder &&
        n.name.toLowerCase() === nextName.toLowerCase()
    );
    if (duplicate) {
      return { ok: false, error: `A note named "${nextName}" already exists in ${targetFolder}.` };
    }

    const isTodoTarget = findTodoNote(notes, settings)?.id === noteId;
    const isDoneTarget = findDoneNote(notes, settings)?.id === noteId;
    const isDailyTarget = findDailyNotesNote(notes, settings)?.id === noteId;

    const { updatedNotes, updatedNoteCount } = rewriteLinksForNoteMoveOrRename(
      notes,
      noteId,
      targetFolder,
      nextName
    );
    setNotes(updatedNotes);

    if (directoryStateRef.current.status === 'ready') {
      const renamedNote = updatedNotes.find((n) => n.id === noteId);
      if (renamedNote) {
        void directoryStorageService.moveOrRenameNote(target, renamedNote).then((ok) => {
          if (ok) {
            diskMirroredRef.current.set(renamedNote.id, buildNoteDiskSignature(renamedNote));
          }
        });
      }
    }
    void snapshotService.migrateSnapshotsForMovedNote(target, {
      path: targetFolder,
      name: nextName,
    });

    if (isTodoTarget || isDoneTarget || isDailyTarget) {
      const updatedRel = formatNoteRelativePath(targetFolder, nextName);
      setSettings((prev) => ({
        ...prev,
        ...(isTodoTarget ? { todoFilePath: updatedRel } : {}),
        ...(isDoneTarget ? { doneFilePath: updatedRel } : {}),
        ...(isDailyTarget ? { dailyNotesFileName: updatedRel } : {}),
      }));
    }

    const linkSuffix =
      updatedNoteCount > 0
        ? ` · updated links in ${updatedNoteCount} ${updatedNoteCount === 1 ? 'note' : 'notes'}`
        : '';
    showToast(`Renamed "${target.name}" to "${nextName}"${linkSuffix}`);
    return { ok: true };
  };

  // Move note to folder (and auto-update incoming & outgoing relative links)
  const handleMoveNote = (noteId: string, rawFolder: string): { ok: boolean; error?: string } => {
    const target = notes.find((n) => n.id === noteId);
    if (!target) return { ok: false, error: 'Note not found.' };

    const nextFolder = normalizeFolderPath(rawFolder);
    const duplicate = notes.find(
      (n) =>
        n.id !== noteId &&
        normalizeFolderPath(n.path) === nextFolder &&
        n.name.toLowerCase() === target.name.toLowerCase()
    );
    if (duplicate) {
      return {
        ok: false,
        error: `"${target.name}" already exists in ${nextFolder === '/' ? 'Root (/)' : nextFolder}.`,
      };
    }

    const isTodoTarget = findTodoNote(notes, settings)?.id === noteId;
    const isDoneTarget = findDoneNote(notes, settings)?.id === noteId;
    const isDailyTarget = findDailyNotesNote(notes, settings)?.id === noteId;

    const { updatedNotes, updatedNoteCount } = rewriteLinksForNoteMoveOrRename(
      notes,
      noteId,
      nextFolder,
      target.name
    );
    setNotes(updatedNotes);

    if (directoryStateRef.current.status === 'ready') {
      const movedNote = updatedNotes.find((n) => n.id === noteId);
      if (movedNote) {
        void directoryStorageService.moveOrRenameNote(target, movedNote).then((ok) => {
          if (ok) {
            diskMirroredRef.current.set(movedNote.id, buildNoteDiskSignature(movedNote));
          }
        });
      }
    }
    void snapshotService.migrateSnapshotsForMovedNote(target, {
      path: nextFolder,
      name: target.name,
    });

    if (isTodoTarget || isDoneTarget || isDailyTarget) {
      const updatedRel = formatNoteRelativePath(nextFolder, target.name);
      setSettings((prev) => ({
        ...prev,
        ...(isTodoTarget ? { todoFilePath: updatedRel } : {}),
        ...(isDoneTarget ? { doneFilePath: updatedRel } : {}),
        ...(isDailyTarget ? { dailyNotesFileName: updatedRel } : {}),
      }));
    }

    const linkSuffix =
      updatedNoteCount > 0
        ? ` · updated links in ${updatedNoteCount} ${updatedNoteCount === 1 ? 'note' : 'notes'}`
        : '';
    showToast(
      `Moved "${target.name}" to ${nextFolder === '/' ? 'Root (/)' : nextFolder}${linkSuffix}`
    );
    return { ok: true };
  };

  // Restore notes from .zip / .json backup directly into workspace / chosen folder
  const handleRestoreNotes = (nextNotes: NoteFile[], summaryText: string) => {
    const cfg = settingsRef.current;
    const { notes: migratedNotes } = migrateLegacyCheckboxMarkersInNotes(nextNotes, (n) =>
      isTodoOrDoneNote(n, cfg)
    );
    setNotes(migratedNotes);
    if (directoryStateRef.current.status === 'ready') {
      void directoryStorageService.writeAllNotes(migratedNotes).then(() => {
        seedDiskSignatures(migratedNotes);
      });
    }
    if (!migratedNotes.some((n) => n.id === activeNoteId)) {
      const fallbackTodo = findTodoNote(migratedNotes, settings);
      const nextActive = fallbackTodo || migratedNotes[0];
      if (nextActive) {
        setActiveNoteId(nextActive.id);
        setSettings((prev) => ({ ...prev, lastOpenedFileId: nextActive.id }));
      }
    }
    showToast(summaryText);
  };

  // Delete note from workspace and user-chosen folder
  const handleDeleteNote = (noteId: string) => {
    const target = notes.find((n) => n.id === noteId);
    if (target && settingsRef.current.snapshotsEnabled !== false) {
      void snapshotService.captureSnapshot(target, {
        reason: 'pre-delete',
        force: true,
        maxSnapshotsPerNote: settingsRef.current.maxSnapshotsPerNote,
      });
    }
    setNotes((prev) => prev.filter((n) => n.id !== noteId));
    if (target) {
      diskMirroredRef.current.delete(target.id);
      if (directoryStateRef.current.status === 'ready') {
        void directoryStorageService.deleteNote(target);
      }
    }
    if (activeNoteId === noteId) {
      const remaining = notes.filter((n) => n.id !== noteId);
      setActiveNoteId(remaining.length > 0 ? remaining[0].id : '');
    }
    showToast('Note deleted');
  };

  // Global #tag navigation ("Other files"), rename, and remove handlers
  const handleViewTagInFiles = (rawTag: string) => {
    const cleaned = cleanTagName(rawTag);
    if (!cleaned) return;
    setSelectedTagFilter(cleaned);
    if (!isDesktopMode) {
      setActiveTab('files');
    }
  };

  const handleRenameTagAcrossNotes = (oldTag: string, newTag: string) => {
    const cleanOld = cleanTagName(oldTag);
    const cleanNew = cleanTagName(newTag);
    if (!cleanOld || !cleanNew) return;
    const { updatedNotes, affectedCount } = renameTagAcrossNotes(
      notes,
      cleanOld,
      cleanNew,
      settings
    );
    if (affectedCount === 0) {
      showToast(`No occurrences of #${cleanOld} found`);
      return;
    }
    setNotes(updatedNotes);
    if (selectedTagFilter && normalizeTag(selectedTagFilter) === normalizeTag(cleanOld)) {
      setSelectedTagFilter(cleanNew);
    }
    showToast(
      `Renamed #${cleanOld} to #${cleanNew} in ${affectedCount} ${affectedCount === 1 ? 'note' : 'notes'}`
    );
  };

  const handleRemoveTagAcrossNotes = (targetTag: string) => {
    const cleanTarget = cleanTagName(targetTag);
    if (!cleanTarget) return;
    const { updatedNotes, affectedCount } = removeTagAcrossNotes(notes, cleanTarget, settings);
    if (affectedCount === 0) {
      showToast(`No occurrences of #${cleanTarget} found`);
      return;
    }
    setNotes(updatedNotes);
    if (selectedTagFilter && normalizeTag(selectedTagFilter) === normalizeTag(cleanTarget)) {
      setSelectedTagFilter(null);
    }
    showToast(
      `Removed #${cleanTarget} from ${affectedCount} ${affectedCount === 1 ? 'note' : 'notes'}`
    );
  };

  // Toggle bookmark
  const handleToggleBookmark = (noteId: string) => {
    setNotes((prev) =>
      prev.map((n) => (n.id === noteId ? { ...n, isBookmarked: !n.isBookmarked } : n))
    );
  };

  // Archive completed tasks in todo.txt to done.txt (and optionally that day's note)
  const handleArchiveDoneTasks = () => {
    const todoNote = findTodoNote(notes, settings);
    if (!todoNote) return;

    const lines = todoNote.content.split('\n');
    const remainingLines: string[] = [];
    const doneLines: string[] = [];

    lines.forEach((line) => {
      if (isClosedTodoLine(line)) {
        doneLines.push(line);
      } else {
        remainingLines.push(line);
      }
    });

    if (doneLines.length === 0) {
      showToast('No completed or cancelled tasks to archive');
      return;
    }

    const existingDone = findDoneNote(notes, settings);
    const { path: donePath, name: doneName } = parsePathAndName(getDoneFilePath(settings));
    let updatedDoneContent = '';
    if (existingDone) {
      updatedDoneContent = `${existingDone.content.trim()}\n${doneLines.join('\n')}\n`;
    } else {
      updatedDoneContent = `${doneLines.join('\n')}\n`;
    }

    // Optional: Archive completed tasks to that day's note under '### Completed Tasks' (skip cancelled tasks)
    const existingDaily = findDailyNotesNote(notes, settings);
    let updatedDailyContent = '';
    const now = new Date();
    const dateHeaderLevel = settings.dailyNotesHeaderLevel || 2;
    const todayHeader = buildDailyNoteHeader(now, settings.dailyNotesDateFormat, dateHeaderLevel);
    const completedOnlyLines = doneLines.filter((l) => !isCancelledTodoLine(l));

    if (settings.archiveToDailyNotes && completedOnlyLines.length > 0) {
      updatedDailyContent = appendCompletedTasksToDailyNoteContent(
        existingDaily ? existingDaily.content : '',
        completedOnlyLines,
        todayHeader,
        settings
      );
    }

    setNotes((prev) => {
      const next = prev.map((n) => {
        if (n.id === todoNote.id) {
          return { ...n, content: remainingLines.join('\n'), modifiedAt: Date.now() };
        }
        if (existingDone && n.id === existingDone.id) {
          return { ...n, content: updatedDoneContent, modifiedAt: Date.now() };
        }
        if (settings.archiveToDailyNotes && existingDaily && n.id === existingDaily.id) {
          return { ...n, content: updatedDailyContent, modifiedAt: Date.now() };
        }
        return n;
      });

      if (!existingDone) {
        next.push({
          id: `note-done-${Date.now()}`,
          name: doneName,
          path: donePath,
          content: updatedDoneContent,
          modifiedAt: Date.now(),
          createdAt: Date.now(),
          tags: ['tasks', 'archive'],
          syncStatus: 'modified',
        });
      }

      if (settings.archiveToDailyNotes && completedOnlyLines.length > 0 && !existingDaily) {
        const { path: dailyPath, name: dailyName } = parsePathAndName(
          getDailyNotesFilePath(settings)
        );
        next.push({
          id: `note-daily-${Date.now()}`,
          name: dailyName,
          path: dailyPath,
          content: updatedDailyContent,
          modifiedAt: Date.now(),
          createdAt: Date.now(),
          isQuickNote: true,
          tags: ['journal', 'daily'],
          syncStatus: 'modified',
        });
      }

      return next;
    });

    if (settings.archiveToDailyNotes && completedOnlyLines.length > 0) {
      showToast(`Archived ${doneLines.length} tasks to ${doneName} & that day's note`);
    } else {
      showToast(`Archived ${doneLines.length} tasks to ${doneName}`);
    }
  };

  const handleAutoArchiveTodoTask = (
    completedLine: string,
    previousTodoContent: string,
    spawnedRecurring: boolean
  ) => {
    const todoNote = findTodoNote(notes, settings);
    const existingDone = findDoneNote(notes, settings);
    const existingDaily = findDailyNotesNote(notes, settings);

    const prevDoneId = existingDone?.id ?? null;
    const prevDoneContent = existingDone ? existingDone.content : null;
    const prevDailyId = existingDaily?.id ?? null;
    const prevDailyContent = existingDaily ? existingDaily.content : null;

    const { path: donePath, name: doneName } = parsePathAndName(getDoneFilePath(settings));
    const trimmedDone = existingDone ? existingDone.content.trim() : '';
    const updatedDoneContent = trimmedDone
      ? `${trimmedDone}\n${completedLine}\n`
      : `${completedLine}\n`;

    const now = new Date();
    const nowMs = now.getTime();
    const createdDoneId = prevDoneId || `note-done-${nowMs}`;
    const createdDailyId = prevDailyId || `note-daily-${nowMs}`;

    let updatedDailyContent: string | undefined;
    if (settings.archiveToDailyNotes) {
      const dateHeaderLevel = settings.dailyNotesHeaderLevel || 2;
      const todayHeader = buildDailyNoteHeader(now, settings.dailyNotesDateFormat, dateHeaderLevel);
      updatedDailyContent = appendCompletedTasksToDailyNoteContent(
        existingDaily ? existingDaily.content : '',
        [completedLine],
        todayHeader,
        settings
      );
    }

    setNotes((prev) => {
      const next = prev.map((n) => {
        if (existingDone && n.id === existingDone.id) {
          return {
            ...n,
            content: updatedDoneContent,
            modifiedAt: nowMs,
            syncStatus: 'modified' as const,
          };
        }
        if (
          settings.archiveToDailyNotes &&
          existingDaily &&
          n.id === existingDaily.id &&
          updatedDailyContent !== undefined
        ) {
          return {
            ...n,
            content: updatedDailyContent,
            modifiedAt: nowMs,
            syncStatus: 'modified' as const,
          };
        }
        return n;
      });

      if (!existingDone) {
        next.push({
          id: createdDoneId,
          name: doneName,
          path: donePath,
          content: updatedDoneContent,
          modifiedAt: nowMs,
          createdAt: nowMs,
          tags: ['tasks', 'archive'],
          syncStatus: 'modified',
        });
      }

      if (settings.archiveToDailyNotes && !existingDaily && updatedDailyContent !== undefined) {
        const { path: dailyPath, name: dailyName } = parsePathAndName(
          getDailyNotesFilePath(settings)
        );
        next.push({
          id: createdDailyId,
          name: dailyName,
          path: dailyPath,
          content: updatedDailyContent,
          modifiedAt: nowMs,
          createdAt: nowMs,
          isQuickNote: true,
          tags: ['journal', 'daily'],
          syncStatus: 'modified',
        });
      }

      return next;
    });

    const msg = spawnedRecurring
      ? `Completed, scheduled next & archived to ${doneName}`
      : `Archived to ${doneName}`;

    showToast(msg, {
      actionLabel: 'Undo',
      onAction: () => {
        const undoTs = Date.now();
        setNotes((prev) => {
          const filtered = prev.filter((n) => {
            if (prevDoneId === null && n.id === createdDoneId) return false;
            if (prevDailyId === null && settings.archiveToDailyNotes && n.id === createdDailyId) {
              return false;
            }
            return true;
          });
          return filtered.map((n) => {
            if (todoNote && n.id === todoNote.id) {
              return {
                ...n,
                content: previousTodoContent,
                modifiedAt: undoTs,
                syncStatus: 'modified' as const,
              };
            }
            if (prevDoneId && n.id === prevDoneId && prevDoneContent !== null) {
              return {
                ...n,
                content: prevDoneContent,
                modifiedAt: undoTs,
                syncStatus: 'modified' as const,
              };
            }
            if (
              prevDailyId &&
              n.id === prevDailyId &&
              prevDailyContent !== null &&
              settings.archiveToDailyNotes
            ) {
              return {
                ...n,
                content: prevDailyContent,
                modifiedAt: undoTs,
                syncStatus: 'modified' as const,
              };
            }
            return n;
          });
        });
      },
    });
  };

  const handleOpenDoneFile = () => {
    const existingDone = findDoneNote(notes, settings);
    if (existingDone) {
      ensureOpenTab(existingDone.id);
      setActiveNoteId(existingDone.id);
      setActiveTab('done');
      setSettings((prev) =>
        prev.lastOpenedFileId === existingDone.id
          ? prev
          : { ...prev, lastOpenedFileId: existingDone.id }
      );
      return;
    }
    const { path: donePath, name: doneName } = parsePathAndName(getDoneFilePath(settings));
    const newDone: NoteFile = {
      id: `note-done-${Date.now()}`,
      name: doneName,
      path: donePath,
      content: '',
      modifiedAt: Date.now(),
      createdAt: Date.now(),
      tags: ['tasks', 'archive'],
      syncStatus: 'synced',
    };
    setNotes((prev) => [...prev, newDone]);
    ensureOpenTab(newDone.id);
    setActiveNoteId(newDone.id);
    setActiveTab('done');
    setSettings((prev) => ({ ...prev, lastOpenedFileId: newDone.id }));
    showToast(`Opened ${doneName}`);
  };

  const handleRestoreDoneTask = (lineIndex: number, rawLine: string) => {
    const doneNote = findDoneNote(notes, settings);
    if (!doneNote) return;

    const doneLines = doneNote.content.split('\n');
    if (lineIndex < 0 || lineIndex >= doneLines.length) return;

    const targetRaw = doneLines[lineIndex] || rawLine;
    const restoredTask = restoreDoneLineToActive(targetRaw);
    if (!restoredTask) return;

    doneLines.splice(lineIndex, 1);
    const trimmedRemainingDone = doneLines.join('\n').trim();
    const updatedDoneContent = trimmedRemainingDone
      ? `${doneLines.join('\n').replace(/\n+$/, '')}\n`
      : '';

    const todoNote = findTodoNote(notes, settings);
    const position = settings.quickAddTodoPosition ?? 'top';
    const updatedTodoContent = insertTodoTask(
      todoNote ? todoNote.content : '',
      restoredTask,
      position
    );

    const dailyNote = findDailyNotesNote(notes, settings);
    const updatedDailyContent = dailyNote
      ? removeCompletedTaskFromDailyNoteContent(dailyNote.content, targetRaw)
      : undefined;

    const now = Date.now();
    setNotes((prev) => {
      const next = prev.map((n) => {
        if (n.id === doneNote.id) {
          return {
            ...n,
            content: updatedDoneContent,
            modifiedAt: now,
            syncStatus: 'modified' as const,
          };
        }
        if (todoNote && n.id === todoNote.id) {
          return {
            ...n,
            content: updatedTodoContent,
            modifiedAt: now,
            syncStatus: 'modified' as const,
          };
        }
        if (
          dailyNote &&
          n.id === dailyNote.id &&
          updatedDailyContent !== undefined &&
          updatedDailyContent !== n.content
        ) {
          return {
            ...n,
            content: updatedDailyContent,
            modifiedAt: now,
            syncStatus: 'modified' as const,
          };
        }
        return n;
      });

      if (!todoNote) {
        const { path: todoPath, name: todoName } = parsePathAndName(getTodoFilePath(settings));
        next.unshift({
          id: `note-todo-${now}`,
          name: todoName,
          path: todoPath,
          content: updatedTodoContent,
          modifiedAt: now,
          createdAt: now,
          isTodo: true,
          tags: ['tasks'],
          syncStatus: 'modified',
        });
      }

      return next;
    });

    const dailyCleaned = Boolean(
      dailyNote && updatedDailyContent !== undefined && updatedDailyContent !== dailyNote.content
    );
    showToast(
      dailyCleaned
        ? `Restored task to ${todoNote?.name || 'todo.txt'} & cleaned ${dailyNote?.name || 'daily-notes.md'}`
        : `Restored task to ${todoNote?.name || 'todo.txt'}`
    );
  };

  const handleMoveDailyTasksToTodo = (selectedLineIndices: number[]) => {
    const dailyNote = findDailyNotesNote(notes, settings);
    if (!dailyNote || selectedLineIndices.length === 0) return;

    const existingTodo = findTodoNote(notes, settings);
    const { path: todoPath, name: todoName } = parsePathAndName(getTodoFilePath(settings));
    const result = moveSelectedDailyTasksToTodo(
      dailyNote.content,
      existingTodo ? existingTodo.content : '',
      settings,
      selectedLineIndices
    );

    if (result.movedCount === 0) return;

    const now = Date.now();
    setNotes((prev) => {
      const next = prev.map((n) => {
        if (n.id === dailyNote.id && result.updatedDailyContent !== n.content) {
          return {
            ...n,
            content: result.updatedDailyContent,
            modifiedAt: now,
            syncStatus: 'modified' as const,
          };
        }
        if (existingTodo && n.id === existingTodo.id) {
          return {
            ...n,
            content: result.updatedTodoContent,
            modifiedAt: now,
            syncStatus: 'modified' as const,
          };
        }
        return n;
      });

      if (!existingTodo) {
        next.unshift({
          id: `note-todo-${now}`,
          name: todoName,
          path: todoPath,
          content: result.updatedTodoContent,
          modifiedAt: now,
          createdAt: now,
          isTodo: true,
          tags: ['tasks'],
          syncStatus: 'modified',
        });
      }

      return next;
    });

    if (result.preservedSignatures.length > 0) {
      setSettings((prev) => {
        const existingIgnored = prev.ignoredRolloverTasks ?? [];
        const merged = Array.from(new Set([...existingIgnored, ...result.preservedSignatures]));
        if (merged.length === existingIgnored.length) return prev;
        return {
          ...prev,
          ignoredRolloverTasks: merged,
        };
      });
    }

    const todoLabel = existingTodo?.name || todoName;
    const taskNoun = result.movedCount === 1 ? 'task' : 'tasks';
    if (result.preservedSignatures.length === result.movedCount) {
      showToast(`Copied ${result.movedCount} ${taskNoun} to ${todoLabel} (past-day record kept)`);
    } else {
      showToast(`Moved ${result.movedCount} ${taskNoun} to ${todoLabel}`);
    }
  };

  const handleCommitSelectionToTodo = async (formattedLines: string[]) => {
    if (formattedLines.length === 0) return;

    const { commitDraftTodosToContent } = await import('./utils/todoSelectionExport');
    const latestNotes = notesRef.current;
    const latestSettings = settingsRef.current;
    const existingTodo = findTodoNote(latestNotes, latestSettings);
    const { path: todoPath, name: todoName } = parsePathAndName(getTodoFilePath(latestSettings));
    const position = latestSettings.quickAddTodoPosition ?? 'top';
    const result = commitDraftTodosToContent(
      existingTodo ? existingTodo.content : '',
      formattedLines,
      position
    );

    const todoLabel = existingTodo?.name || todoName;
    if (result.addedCount === 0) {
      if (result.skippedCount > 0) {
        showToast(`Already in ${todoLabel}`);
      }
      return;
    }

    const now = Date.now();
    setNotes((prev) => {
      const next = prev.map((n) => {
        if (existingTodo && n.id === existingTodo.id) {
          return {
            ...n,
            content: result.updatedTodoContent,
            modifiedAt: now,
            syncStatus: 'modified' as const,
          };
        }
        return n;
      });

      if (!existingTodo) {
        next.unshift({
          id: `note-todo-${now}`,
          name: todoName,
          path: todoPath,
          content: result.updatedTodoContent,
          modifiedAt: now,
          createdAt: now,
          isTodo: true,
          tags: ['tasks'],
          syncStatus: 'modified',
        });
      }

      return next;
    });

    const taskNoun = result.addedCount === 1 ? 'task' : 'tasks';
    if (result.skippedCount > 0) {
      showToast(
        `Added ${result.addedCount} ${taskNoun} to ${todoLabel} (${result.skippedCount} duplicate skipped)`
      );
    } else {
      showToast(`Added ${result.addedCount} ${taskNoun} to ${todoLabel}`);
    }
  };

  const handleRestoreDoneTasksBatch = (selectedLineNumbers: number[], rawLines: string[]) => {
    const doneNote = findDoneNote(notes, settings);
    if (!doneNote || selectedLineNumbers.length === 0) return;

    const doneLines = doneNote.content.split('\n');
    const selectedSet = new Set(
      selectedLineNumbers.map((n) => n - 1).filter((idx) => idx >= 0 && idx < doneLines.length)
    );
    if (selectedSet.size === 0) return;

    const targetRawLines = Array.from(selectedSet)
      .sort((a, b) => a - b)
      .map((idx) => doneLines[idx] || rawLines[0] || '')
      .filter((l) => l.trim().length > 0);
    const restoredTasks = targetRawLines
      .map((raw) => restoreDoneLineToActive(raw))
      .filter((l) => l.length > 0);
    if (restoredTasks.length === 0) return;

    const remainingDoneLines = doneLines.filter((_, idx) => !selectedSet.has(idx));
    const trimmedRemainingDone = remainingDoneLines.join('\n').trim();
    const updatedDoneContent = trimmedRemainingDone
      ? `${remainingDoneLines.join('\n').replace(/\n+$/, '')}\n`
      : '';

    const todoNote = findTodoNote(notes, settings);
    const position = settings.quickAddTodoPosition ?? 'top';
    let updatedTodoContent = todoNote ? todoNote.content : '';
    const orderedForInsert = position === 'top' ? [...restoredTasks].reverse() : restoredTasks;
    for (const taskLine of orderedForInsert) {
      updatedTodoContent = insertTodoTask(updatedTodoContent, taskLine, position);
    }

    const dailyNote = findDailyNotesNote(notes, settings);
    let updatedDailyContent = dailyNote ? dailyNote.content : undefined;
    if (dailyNote && updatedDailyContent !== undefined) {
      for (const raw of targetRawLines) {
        updatedDailyContent = removeCompletedTaskFromDailyNoteContent(updatedDailyContent, raw);
      }
    }

    const now = Date.now();
    setNotes((prev) => {
      const next = prev.map((n) => {
        if (n.id === doneNote.id) {
          return {
            ...n,
            content: updatedDoneContent,
            modifiedAt: now,
            syncStatus: 'modified' as const,
          };
        }
        if (todoNote && n.id === todoNote.id) {
          return {
            ...n,
            content: updatedTodoContent,
            modifiedAt: now,
            syncStatus: 'modified' as const,
          };
        }
        if (
          dailyNote &&
          n.id === dailyNote.id &&
          updatedDailyContent !== undefined &&
          updatedDailyContent !== n.content
        ) {
          return {
            ...n,
            content: updatedDailyContent,
            modifiedAt: now,
            syncStatus: 'modified' as const,
          };
        }
        return n;
      });

      if (!todoNote) {
        const { path: todoPath, name: todoName } = parsePathAndName(getTodoFilePath(settings));
        next.unshift({
          id: `note-todo-${now}`,
          name: todoName,
          path: todoPath,
          content: updatedTodoContent,
          modifiedAt: now,
          createdAt: now,
          isTodo: true,
          tags: ['tasks'],
          syncStatus: 'modified',
        });
      }

      return next;
    });

    const taskNoun = restoredTasks.length === 1 ? 'task' : 'tasks';
    showToast(`Restored ${restoredTasks.length} ${taskNoun} to ${todoNote?.name || 'todo.txt'}`);
  };

  const handleSendTodoTasksToDailyNote = async (rawLines: string[]) => {
    if (rawLines.length === 0) return;
    const { insertRawTodoLinesIntoDailyNote } = await import('./utils/todoBulkTriage');
    const latestNotes = notesRef.current;
    const latestSettings = settingsRef.current;
    const existingDaily = findDailyNotesNote(latestNotes, latestSettings);
    const { path: dailyPath, name: dailyName } = parsePathAndName(
      getDailyNotesFilePath(latestSettings)
    );
    const { updatedContent, addedCount } = insertRawTodoLinesIntoDailyNote(
      existingDaily ? existingDaily.content : '',
      rawLines,
      latestSettings,
      new Date()
    );
    if (addedCount === 0) return;

    const now = Date.now();
    setNotes((prev) => {
      if (existingDaily) {
        return prev.map((n) =>
          n.id === existingDaily.id
            ? { ...n, content: updatedContent, modifiedAt: now, syncStatus: 'modified' as const }
            : n
        );
      }
      return [
        ...prev,
        {
          id: `note-daily-${now}`,
          name: dailyName,
          path: dailyPath,
          content: updatedContent,
          modifiedAt: now,
          createdAt: now,
          isQuickNote: true,
          tags: ['journal', 'daily'],
          syncStatus: 'modified',
        },
      ];
    });

    const targetLabel = existingDaily?.name || dailyName;
    const taskNoun = addedCount === 1 ? 'task' : 'tasks';
    showToast(`Copied ${addedCount} ${taskNoun} to ${targetLabel}`);
  };

  const handlePurgeEmptyDailyDays = () => {
    const dailyNote = findDailyNotesNote(notes, settings);
    if (!dailyNote) return;

    const { updatedContent, purgedCount } = purgeEmptyDailySections(dailyNote.content, settings);
    if (purgedCount === 0 || updatedContent === dailyNote.content) {
      showToast('No empty past days to purge');
      return;
    }

    handleContentChange(updatedContent, dailyNote.id);
    showToast(
      `Purged ${purgedCount} empty ${purgedCount === 1 ? 'day' : 'days'} from ${dailyNote.name}`
    );
  };

  const handleEnsureTodayDailySection = () => {
    const cfg = settingsRef.current;
    const latestNotes = notesRef.current;
    const dailyFile = findDailyNotesNote(latestNotes, cfg);
    const now = new Date();
    const todayIso = getLocalTodayString(now);
    const dateHeaderLevel = cfg.dailyNotesHeaderLevel || 2;
    const todayHeader = buildDailyNoteHeader(now, cfg.dailyNotesDateFormat, dateHeaderLevel);
    const ts = now.getTime();

    if (dailyFile) {
      const result = ensureDailyHeadingForDate(dailyFile.content, todayIso, cfg);
      if (result.created) {
        recentLocalEditTimestampsRef.current.set(dailyFile.id, ts);
        setNotes((prev) =>
          prev.map((n) =>
            n.id === dailyFile.id
              ? { ...n, content: result.updatedContent, modifiedAt: ts, syncStatus: 'modified' }
              : n
          )
        );
        showToast(`Added "${todayHeader}" to ${dailyFile.name}`);
        if (cfg.dailyCalendarAutoImportToday) {
          void runSilentTodayCalendarAutoImport(dailyFile.id, todayIso);
        }
      }
      return;
    }

    const templateBody = buildDailyTemplateBody(now, cfg);
    const initialContent = templateBody
      ? `${todayHeader}\n\n${templateBody}\n`
      : `${todayHeader}\n`;
    const { path: dailyPath, name: dailyName } = parsePathAndName(getDailyNotesFilePath(cfg));
    const newId = `note-daily-${ts}`;
    recentLocalEditTimestampsRef.current.set(newId, ts);
    const newDailyNote: NoteFile = {
      id: newId,
      name: dailyName,
      path: dailyPath,
      content: initialContent,
      modifiedAt: ts,
      createdAt: ts,
      isQuickNote: true,
      isDiskFile: directoryStateRef.current.status === 'ready',
      tags: ['journal', 'daily'],
      syncStatus: 'modified',
    };
    setNotes((prev) => [newDailyNote, ...prev]);
    showToast(`Created ${dailyName} with today's header`);
    if (cfg.dailyCalendarAutoImportToday) {
      void runSilentTodayCalendarAutoImport(newId, todayIso);
    }
  };

  const handleTodayToggleTodo = (source: 'todo' | 'done', lineNumber: number) => {
    const cfg = settingsRef.current;
    const latestNotes = notesRef.current;
    const todoFile = findTodoNote(latestNotes, cfg);
    const doneFile = findDoneNote(latestNotes, cfg);
    const dailyFile = findDailyNotesNote(latestNotes, cfg);
    const todayStr = getLocalTodayString();

    if (source === 'done') {
      if (!doneFile) return;
      const doneLines = doneFile.content.split('\n');
      const idx = lineNumber - 1;
      if (idx < 0 || idx >= doneLines.length) return;
      const rawLine = doneLines[idx];
      const restoredTask = restoreDoneLineToActive(rawLine);
      if (!restoredTask) return;

      const prevTodoId = todoFile?.id ?? null;
      const prevTodoContent = todoFile ? todoFile.content : null;
      const prevDoneContent = doneFile.content;
      const prevDailyId = dailyFile?.id ?? null;
      const prevDailyContent = dailyFile ? dailyFile.content : null;

      doneLines.splice(idx, 1);
      const trimmedDone = doneLines.join('\n').trim();
      const updatedDoneContent = trimmedDone ? `${doneLines.join('\n').replace(/\n+$/, '')}\n` : '';
      const updatedTodoContent = insertTodoTask(
        todoFile ? todoFile.content : '',
        restoredTask,
        cfg.quickAddTodoPosition ?? 'top'
      );
      const updatedDailyContent = dailyFile
        ? removeCompletedTaskFromDailyNoteContent(dailyFile.content, rawLine)
        : undefined;

      const nowMs = Date.now();
      const createdTodoId = prevTodoId || `note-todo-${nowMs}`;

      if (todoFile) recentLocalEditTimestampsRef.current.set(todoFile.id, nowMs);
      recentLocalEditTimestampsRef.current.set(doneFile.id, nowMs);
      if (dailyFile) recentLocalEditTimestampsRef.current.set(dailyFile.id, nowMs);

      setNotes((prev) => {
        const next = prev.map((n) => {
          if (n.id === doneFile.id) {
            return {
              ...n,
              content: updatedDoneContent,
              modifiedAt: nowMs,
              syncStatus: 'modified' as const,
            };
          }
          if (todoFile && n.id === todoFile.id) {
            return {
              ...n,
              content: updatedTodoContent,
              modifiedAt: nowMs,
              syncStatus: 'modified' as const,
            };
          }
          if (
            dailyFile &&
            n.id === dailyFile.id &&
            updatedDailyContent !== undefined &&
            updatedDailyContent !== n.content
          ) {
            return {
              ...n,
              content: updatedDailyContent,
              modifiedAt: nowMs,
              syncStatus: 'modified' as const,
            };
          }
          return n;
        });

        if (!todoFile) {
          const { path: todoPath, name: todoName } = parsePathAndName(getTodoFilePath(cfg));
          next.unshift({
            id: createdTodoId,
            name: todoName,
            path: todoPath,
            content: updatedTodoContent,
            modifiedAt: nowMs,
            createdAt: nowMs,
            isTodo: true,
            isDiskFile: directoryStateRef.current.status === 'ready',
            tags: ['tasks'],
            syncStatus: 'modified',
          });
        }
        return next;
      });

      showToast(`Restored task to ${todoFile?.name || 'todo.txt'}`, {
        actionLabel: 'Undo',
        onAction: () => {
          const undoTs = Date.now();
          setNotes((prev) => {
            const filtered =
              prevTodoId === null ? prev.filter((n) => n.id !== createdTodoId) : prev;
            return filtered.map((n) => {
              if (n.id === doneFile.id) {
                return {
                  ...n,
                  content: prevDoneContent,
                  modifiedAt: undoTs,
                  syncStatus: 'modified' as const,
                };
              }
              if (prevTodoId && n.id === prevTodoId && prevTodoContent !== null) {
                return {
                  ...n,
                  content: prevTodoContent,
                  modifiedAt: undoTs,
                  syncStatus: 'modified' as const,
                };
              }
              if (prevDailyId && n.id === prevDailyId && prevDailyContent !== null) {
                return {
                  ...n,
                  content: prevDailyContent,
                  modifiedAt: undoTs,
                  syncStatus: 'modified' as const,
                };
              }
              return n;
            });
          });
        },
      });
      return;
    }

    if (!todoFile) return;
    const prevTodoContent = todoFile.content;
    const res = applyTodoCheckboxToggleToDocument(
      prevTodoContent,
      lineNumber,
      todayStr,
      cfg.todoCompletionBehavior || 'in-place'
    );
    if (!res) return;

    const nowMs = Date.now();
    recentLocalEditTimestampsRef.current.set(todoFile.id, nowMs);

    if (res.archivedLine) {
      setNotes((prev) =>
        prev.map((n) =>
          n.id === todoFile.id
            ? { ...n, content: res.updatedDoc, modifiedAt: nowMs, syncStatus: 'modified' as const }
            : n
        )
      );
      handleAutoArchiveTodoTask(res.archivedLine, prevTodoContent, res.spawnedRecurring);
      return;
    }

    setNotes((prev) =>
      prev.map((n) =>
        n.id === todoFile.id
          ? { ...n, content: res.updatedDoc, modifiedAt: nowMs, syncStatus: 'modified' as const }
          : n
      )
    );

    const toastMessage =
      res.nextStatus === 'active'
        ? 'Reopened task'
        : res.spawnedRecurring
          ? 'Completed & scheduled next recurrence'
          : 'Completed task';

    showToast(toastMessage, {
      actionLabel: 'Undo',
      onAction: () => {
        const undoTs = Date.now();
        recentLocalEditTimestampsRef.current.set(todoFile.id, undoTs);
        setNotes((prev) =>
          prev.map((n) =>
            n.id === todoFile.id
              ? {
                  ...n,
                  content: prevTodoContent,
                  modifiedAt: undoTs,
                  syncStatus: 'modified' as const,
                }
              : n
          )
        );
      },
    });
  };

  const handleTodayToggleDailyItem = (lineIndex: number) => {
    const cfg = settingsRef.current;
    const dailyFile = findDailyNotesNote(notesRef.current, cfg);
    if (!dailyFile) return;

    const prevContent = dailyFile.content;
    const res = toggleDailyChecklistMarkerAtLine(prevContent, lineIndex, cfg);
    if (!res.changed) return;

    const nowMs = Date.now();
    recentLocalEditTimestampsRef.current.set(dailyFile.id, nowMs);
    setNotes((prev) =>
      prev.map((n) =>
        n.id === dailyFile.id
          ? {
              ...n,
              content: res.updatedContent,
              modifiedAt: nowMs,
              syncStatus: 'modified' as const,
            }
          : n
      )
    );
    bumpReminderSync();

    showToast(res.nextIsDone ? 'Checked off Daily Note item' : 'Reopened Daily Note item', {
      actionLabel: 'Undo',
      onAction: () => {
        const undoTs = Date.now();
        recentLocalEditTimestampsRef.current.set(dailyFile.id, undoTs);
        setNotes((prev) =>
          prev.map((n) =>
            n.id === dailyFile.id
              ? { ...n, content: prevContent, modifiedAt: undoTs, syncStatus: 'modified' as const }
              : n
          )
        );
        bumpReminderSync();
      },
    });
  };

  const handleTodaySendDailyChecklistToTodo = (lineIndex: number) => {
    const cfg = settingsRef.current;
    const latestNotes = notesRef.current;
    const dailyFile = findDailyNotesNote(latestNotes, cfg);
    if (!dailyFile) return;

    const existingTodo = findTodoNote(latestNotes, cfg);
    const prevDailyContent = dailyFile.content;
    const prevTodoId = existingTodo?.id ?? null;
    const prevTodoContent = existingTodo ? existingTodo.content : null;

    const result = moveSelectedDailyTasksToTodo(prevDailyContent, prevTodoContent ?? '', cfg, [
      lineIndex,
    ]);
    if (result.movedCount === 0) return;

    const { path: todoPath, name: todoName } = parsePathAndName(getTodoFilePath(cfg));
    const nowMs = Date.now();
    const createdTodoId = prevTodoId || `note-todo-${nowMs}`;

    recentLocalEditTimestampsRef.current.set(dailyFile.id, nowMs);
    recentLocalEditTimestampsRef.current.set(createdTodoId, nowMs);

    setNotes((prev) => {
      const next = prev.map((n) => {
        if (n.id === dailyFile.id && result.updatedDailyContent !== n.content) {
          return {
            ...n,
            content: result.updatedDailyContent,
            modifiedAt: nowMs,
            syncStatus: 'modified' as const,
          };
        }
        if (prevTodoId && n.id === prevTodoId) {
          return {
            ...n,
            content: result.updatedTodoContent,
            modifiedAt: nowMs,
            syncStatus: 'modified' as const,
          };
        }
        return n;
      });

      if (!prevTodoId) {
        next.unshift({
          id: createdTodoId,
          name: todoName,
          path: todoPath,
          content: result.updatedTodoContent,
          modifiedAt: nowMs,
          createdAt: nowMs,
          isTodo: true,
          isDiskFile: directoryStateRef.current.status === 'ready',
          tags: ['tasks'],
          syncStatus: 'modified',
        });
      }
      return next;
    });
    bumpReminderSync();

    showToast(`Moved item to ${todoName}`, {
      actionLabel: 'Undo',
      onAction: () => {
        const undoTs = Date.now();
        recentLocalEditTimestampsRef.current.set(dailyFile.id, undoTs);
        if (prevTodoId) {
          recentLocalEditTimestampsRef.current.set(prevTodoId, undoTs);
        }
        setNotes((prev) => {
          const filtered = prevTodoId === null ? prev.filter((n) => n.id !== createdTodoId) : prev;
          return filtered.map((n) => {
            if (n.id === dailyFile.id) {
              return {
                ...n,
                content: prevDailyContent,
                modifiedAt: undoTs,
                syncStatus: 'modified' as const,
              };
            }
            if (prevTodoId && n.id === prevTodoId && prevTodoContent !== null) {
              return {
                ...n,
                content: prevTodoContent,
                modifiedAt: undoTs,
                syncStatus: 'modified' as const,
              };
            }
            return n;
          });
        });
        bumpReminderSync();
      },
    });
  };

  const handleTodayMarkReminderDone = (reminder: TodayReminderAgendaItem) => {
    const cfg = settingsRef.current;
    const dailyFile = findDailyNotesNote(notesRef.current, cfg);
    if (!dailyFile) return;

    const prevContent = dailyFile.content;
    const prevSnooze = getReminderSnoozeMap()[reminder.dedupeKey];
    const res = markDailyReminderLineDoneInContent(prevContent, {
      lineIndex: reminder.lineIndex,
      dedupeKey: reminder.dedupeKey,
      targetDateIso: reminder.sectionDateIso,
      time24: reminder.time24,
      settings: cfg,
    });
    if (!res.changed) return;

    clearReminderSnooze(reminder.dedupeKey);
    const nowMs = Date.now();
    recentLocalEditTimestampsRef.current.set(dailyFile.id, nowMs);
    setNotes((prev) =>
      prev.map((n) =>
        n.id === dailyFile.id
          ? {
              ...n,
              content: res.updatedContent,
              modifiedAt: nowMs,
              syncStatus: 'modified' as const,
            }
          : n
      )
    );
    bumpReminderSync();

    showToast(`Marked "${reminder.title}" done`, {
      actionLabel: 'Undo',
      onAction: () => {
        const undoTs = Date.now();
        recentLocalEditTimestampsRef.current.set(dailyFile.id, undoTs);
        setNotes((prev) =>
          prev.map((n) =>
            n.id === dailyFile.id
              ? { ...n, content: prevContent, modifiedAt: undoTs, syncStatus: 'modified' as const }
              : n
          )
        );
        if (prevSnooze) {
          recordReminderSnooze(reminder.dedupeKey, prevSnooze.fireAtMs, prevSnooze.lineIndex);
        }
        bumpReminderSync();
      },
    });
  };

  const handleTodaySnoozeReminder = (reminder: TodayReminderAgendaItem) => {
    const cfg = settingsRef.current;
    const snoozeMinutes = cfg.dailyReminderSnoozeMinutes ?? 15;
    const prevSnooze = getReminderSnoozeMap()[reminder.dedupeKey];
    const targetMs = Date.now() + snoozeMinutes * 60_000;

    recordReminderSnooze(reminder.dedupeKey, targetMs, reminder.lineIndex);
    bumpReminderSync();

    showToast(`Snoozed "${reminder.title}" for ${snoozeMinutes}m`, {
      actionLabel: 'Undo',
      onAction: () => {
        if (prevSnooze) {
          recordReminderSnooze(reminder.dedupeKey, prevSnooze.fireAtMs, prevSnooze.lineIndex);
        } else {
          clearReminderSnooze(reminder.dedupeKey);
        }
        bumpReminderSync();
      },
    });
  };

  const handleTodaySaveCalendarEventToDaily = (event: CalendarEventItem, targetIsoDate: string) => {
    const cfg = settingsRef.current;
    const latestNotes = notesRef.current;
    const dailyFile = findDailyNotesNote(latestNotes, cfg);
    const prevDailyId = dailyFile?.id ?? null;
    const prevDailyContent = dailyFile ? dailyFile.content : null;

    const result = spliceCalendarEventsIntoDailyNote(
      prevDailyContent ?? '',
      targetIsoDate,
      [event],
      cfg
    );

    if (result.addedCount === 0) {
      showToast('Already saved in Today’s Daily Note');
      return;
    }

    const nowMs = Date.now();
    const { path: dailyPath, name: defaultDailyName } = parsePathAndName(
      getDailyNotesFilePath(cfg)
    );
    const createdDailyId = prevDailyId || `note-daily-${nowMs}`;
    const dailyLabel = dailyFile?.name || defaultDailyName;
    const cleanTitle = event.title?.trim() || '(Untitled event)';

    recentLocalEditTimestampsRef.current.set(createdDailyId, nowMs);

    setNotes((prev) => {
      if (prevDailyId) {
        return prev.map((n) =>
          n.id === prevDailyId
            ? {
                ...n,
                content: result.updatedContent,
                modifiedAt: nowMs,
                syncStatus: 'modified' as const,
              }
            : n
        );
      }
      const newDailyNote: NoteFile = {
        id: createdDailyId,
        name: defaultDailyName,
        path: dailyPath,
        content: result.updatedContent,
        modifiedAt: nowMs,
        createdAt: nowMs,
        isQuickNote: true,
        isDiskFile: directoryStateRef.current.status === 'ready',
        tags: ['journal', 'daily'],
        syncStatus: 'modified',
      };
      return [newDailyNote, ...prev];
    });

    bumpReminderSync();

    showToast(`Saved "${cleanTitle}" to ${dailyLabel}`, {
      actionLabel: 'Undo',
      onAction: () => {
        const undoTs = Date.now();
        if (prevDailyId) {
          recentLocalEditTimestampsRef.current.set(prevDailyId, undoTs);
        }
        setNotes((prev) => {
          if (prevDailyId === null) {
            return prev.filter((n) => n.id !== createdDailyId);
          }
          return prev.map((n) =>
            n.id === prevDailyId && prevDailyContent !== null
              ? {
                  ...n,
                  content: prevDailyContent,
                  modifiedAt: undoTs,
                  syncStatus: 'modified' as const,
                }
              : n
          );
        });
        bumpReminderSync();
      },
    });
  };

  const handleTodayCopyCalendarEventToTodo = (event: CalendarEventItem, targetIsoDate: string) => {
    const cfg = settingsRef.current;
    const latestNotes = notesRef.current;
    const todoFile = findTodoNote(latestNotes, cfg);
    const prevTodoId = todoFile?.id ?? null;
    const prevTodoContent = todoFile ? todoFile.content : null;

    const todayIso = getLocalTodayString();
    const taskLine = formatCalendarEventToTodoLine(event, targetIsoDate, todayIso);
    const updatedTodoContent = insertTodoTask(
      prevTodoContent ?? '',
      taskLine,
      cfg.quickAddTodoPosition ?? 'top'
    );

    const nowMs = Date.now();
    const { path: todoPath, name: defaultTodoName } = parsePathAndName(getTodoFilePath(cfg));
    const createdTodoId = prevTodoId || `note-todo-${nowMs}`;
    const todoLabel = todoFile?.name || defaultTodoName;
    const cleanTitle = event.title?.trim() || '(Untitled event)';

    recentLocalEditTimestampsRef.current.set(createdTodoId, nowMs);

    setNotes((prev) => {
      if (prevTodoId) {
        return prev.map((n) =>
          n.id === prevTodoId
            ? {
                ...n,
                content: updatedTodoContent,
                modifiedAt: nowMs,
                syncStatus: 'modified' as const,
              }
            : n
        );
      }
      const newTodoNote: NoteFile = {
        id: createdTodoId,
        name: defaultTodoName,
        path: todoPath,
        content: updatedTodoContent,
        modifiedAt: nowMs,
        createdAt: nowMs,
        isTodo: true,
        isDiskFile: directoryStateRef.current.status === 'ready',
        tags: ['tasks'],
        syncStatus: 'modified',
      };
      return [newTodoNote, ...prev];
    });

    showToast(`Copied "${cleanTitle}" to ${todoLabel}`, {
      actionLabel: 'Undo',
      onAction: () => {
        const undoTs = Date.now();
        if (prevTodoId) {
          recentLocalEditTimestampsRef.current.set(prevTodoId, undoTs);
        }
        setNotes((prev) => {
          if (prevTodoId === null) {
            return prev.filter((n) => n.id !== createdTodoId);
          }
          return prev.map((n) =>
            n.id === prevTodoId && prevTodoContent !== null
              ? {
                  ...n,
                  content: prevTodoContent,
                  modifiedAt: undoTs,
                  syncStatus: 'modified' as const,
                }
              : n
          );
        });
      },
    });
  };

  const handleJumpToTabLine = (target: 'todo' | 'done' | 'daily-notes', lineIndex: number) => {
    const cfg = settingsRef.current;
    const latestNotes = notesRef.current;
    if (target === 'done') {
      const doneFile = findDoneNote(latestNotes, cfg);
      if (doneFile) {
        handleSelectNoteAtLine(doneFile.id, lineIndex);
      } else {
        handleOpenDoneFile();
      }
      return;
    }
    if (target === 'daily-notes') {
      openDailyNotesAtLine(lineIndex);
      return;
    }
    const todoFile = findTodoNote(latestNotes, cfg);
    if (todoFile) {
      ensureOpenTab(todoFile.id);
      setActiveNoteId(todoFile.id);
      setSettings((prev) =>
        prev.lastOpenedFileId === todoFile.id ? prev : { ...prev, lastOpenedFileId: todoFile.id }
      );
      setPendingNoteLineJump({
        noteId: todoFile.id,
        lineIndex: Math.max(0, lineIndex),
        token: Date.now(),
      });
    }
    setActiveTab('todo');
  };

  // Open note from Local Computer Disk (File System Access API)
  const handleOpenDiskFile = async () => {
    try {
      const diskResult = await StorageService.openLocalFileFromDisk();
      if (!diskResult) return;

      const existing = notes.find((n) => n.name === diskResult.name);
      if (existing) {
        // Update content and activate
        setNotes((prev) =>
          prev.map((n) =>
            n.id === existing.id
              ? { ...n, content: diskResult.content, modifiedAt: Date.now(), isDiskFile: true }
              : n
          )
        );
        ensureOpenTab(existing.id);
        setActiveNoteId(existing.id);
        showToast(`Loaded "${diskResult.name}" from local storage`);
      } else {
        // Add new disk note
        const newDiskNote: NoteFile = {
          id: `disk-${Date.now()}`,
          name: diskResult.name,
          path: '/',
          content: diskResult.content,
          modifiedAt: Date.now(),
          createdAt: Date.now(),
          isDiskFile: true,
          syncStatus: 'synced',
        };
        setNotes((prev) => [newDiskNote, ...prev]);
        ensureOpenTab(newDiskNote.id);
        setActiveNoteId(newDiskNote.id);
        showToast(`Loaded "${diskResult.name}" from local disk`);
      }

      if (diskResult.name.toLowerCase().endsWith('todo.txt')) {
        setActiveTab('todo');
      } else if (diskResult.name.toLowerCase().endsWith('done.txt')) {
        setActiveTab('done');
      } else if (diskResult.name.toLowerCase().includes('daily-notes')) {
        setActiveTab('daily-notes');
      } else {
        setActiveTab('editor');
      }
    } catch (e) {
      console.error('Error opening local file:', e);
      showToast('Could not load local file');
    }
  };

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

  // Offline Version Snapshots & Link Integrity handlers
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
      handleContentChange(restoredContent, note.id);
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
    handleCreateNote(copyName, restoredContent, note.path);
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

  // Window resize responsive check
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

  const needsFolderSetup = directoryState.status !== 'ready' && directoryState.status !== 'memory';
  const directoryPromptNode = needsFolderSetup ? (
    <DirectorySetupPrompt
      directoryState={directoryState}
      theme={currentTheme}
      busy={directoryBusy}
      onPickFolder={() => void handlePickDirectory()}
      onGrantStoredPermission={() => void handleGrantDirectoryPermission()}
      onRetryCheck={() => void runBootWorkspace()}
      onUnlinkStoredFolder={() => void handleUnlinkDirectory()}
      onUseMemorySession={() => void handleUseMemorySession()}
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
    isNotificationQuickAddOpen ||
    Boolean(shareCapturePayload) ||
    isVersionHistoryOpen ||
    Boolean(wikiConfirmTarget) ||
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
      if (shareCapturePayload) {
        setShareCapturePayload(null);
        return true;
      }
      if (isNotificationQuickAddOpen) {
        setIsNotificationQuickAddOpen(false);
        setQuickAddInitialText('');
        return true;
      }
      if (isVersionHistoryOpen) {
        setIsVersionHistoryOpen(false);
        return true;
      }
      if (wikiConfirmTarget) {
        setWikiConfirmTarget(null);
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
          handleTabChange(homeLaunchTab);
          return true;
        }
      }
      return false;
    },
    [
      isKeyboardShortcutsOpen,
      isQuickSwitcherOpen,
      shareCapturePayload,
      isNotificationQuickAddOpen,
      isVersionHistoryOpen,
      wikiConfirmTarget,
      currentConflict,
      pendingRemoteOverwrites.length,
      isCommittingOverwrites,
      isThemeModalOpen,
      isSetupGuideOpen,
      isCloudModalOpen,
      activeTab,
      homeLaunchTab,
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
  ]);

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

      {/* Main Workspace: Desktop vs Android Phone */}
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
              notes={notes}
              activeNote={activeNote}
              activeTab={activeTab}
              previewMode={previewMode}
              splitPreview={splitPreview}
              settings={settings}
              theme={currentTheme}
              isSyncing={isSyncing}
              autoSaveStatus={autoSaveStatus}
              lastSavedAt={lastSavedAt}
              openTabIds={openTabIds}
              onCloseOpenTab={handleCloseOpenTab}
              onOpenQuickSwitcher={() => setIsQuickSwitcherOpen(true)}
              onOpenKeyboardShortcuts={() => setIsKeyboardShortcutsOpen(true)}
              onRegisterBackHandler={registerShellBackHandler}
              onTabChange={handleTabChange}
              onSelectNote={handleSelectNote}
              onContentChange={handleContentChange}
              onCreateNote={handleCreateNote}
              onRenameNote={handleRenameNote}
              onMoveNote={handleMoveNote}
              onRestoreNotes={handleRestoreNotes}
              onDeleteNote={handleDeleteNote}
              onToggleBookmark={handleToggleBookmark}
              onOpenDiskFile={handleOpenDiskFile}
              onOpenCloudModal={() => setIsCloudModalOpen(true)}
              onOpenSetupGuide={() => {
                setSetupGuideInitialTab('pages');
                setIsSetupGuideOpen(true);
              }}
              onOpenThemeModal={() => setIsThemeModalOpen(true)}
              onUpdateSettings={handleUpdateSettings}
              onToggleSplitPreview={() => setSplitPreview(!splitPreview)}
              onTogglePreviewMode={() => setPreviewMode(!previewMode)}
              onSwitchToAndroidMode={() => {
                setViewportMode('android');
                setIsPhoneFrame(allowPhoneFrame);
              }}
              onArchiveDoneTasks={handleArchiveDoneTasks}
              onAutoArchiveTodoTask={handleAutoArchiveTodoTask}
              onOpenDoneFile={handleOpenDoneFile}
              onRestoreDoneTask={handleRestoreDoneTask}
              onRestoreDoneTasksBatch={handleRestoreDoneTasksBatch}
              onSendTodoTasksToDailyNote={handleSendTodoTasksToDailyNote}
              onMoveDailyTasksToTodo={handleMoveDailyTasksToTodo}
              onCommitSelectionToTodo={handleCommitSelectionToTodo}
              onPurgeEmptyDailyDays={handlePurgeEmptyDailyDays}
              onWikiLinkClick={handleWikiLinkClick}
              selectedTagFilter={selectedTagFilter}
              onSelectTagFilter={setSelectedTagFilter}
              onViewTagInFiles={handleViewTagInFiles}
              onRenameTag={handleRenameTagAcrossNotes}
              onRemoveTag={handleRemoveTagAcrossNotes}
              onNotify={showToast}
              onOpenNotificationQuickAdd={() => {
                setIsNotificationQuickAddOpen(true);
              }}
              directoryPrompt={directoryPromptNode}
              directoryState={directoryState}
              directoryBusy={directoryBusy}
              onPickDirectory={() => void handlePickDirectory()}
              onGrantDirectoryPermission={() => void handleGrantDirectoryPermission()}
              onReloadFromDirectory={() => void handleReloadFromDirectory()}
              onWriteAllToDirectory={() => void handleWriteAllToDirectory()}
              onUnlinkDirectory={() => void handleUnlinkDirectory()}
              pendingNoteLineJump={pendingNoteLineJump}
              onConsumeNoteLineJump={consumeNoteLineJump}
              pendingTodoFilterTrigger={pendingTodoFilterTrigger}
              onConsumeTodoFilterTrigger={consumeTodoFilterTrigger}
              onJumpToReminderLine={(lineIndex) => openDailyNotesAtLine(lineIndex)}
              onCreateNotesBatch={handleCreateNotesBatch}
              onCreateTemplateFile={handleCreateTemplateFile}
              onOpenVersionHistory={handleOpenVersionHistoryModal}
              onCaptureSnapshotNow={(n) => void handleCaptureSnapshotNow(n)}
              pendingTemplateTrigger={pendingTemplateTrigger}
              onConsumeTemplateTrigger={consumeTemplateTrigger}
              todaySnoozeRevision={reminderSyncNonce}
              onTodayToggleTodo={handleTodayToggleTodo}
              onTodayToggleDailyItem={handleTodayToggleDailyItem}
              onTodayMarkReminderDone={handleTodayMarkReminderDone}
              onTodaySnoozeReminder={handleTodaySnoozeReminder}
              onTodaySaveCalendarEventToDaily={handleTodaySaveCalendarEventToDaily}
              onTodayCopyCalendarEventToTodo={handleTodayCopyCalendarEventToTodo}
              onEnsureTodayDailySection={handleEnsureTodayDailySection}
              onJumpToTabLine={handleJumpToTabLine}
              onQuickAddFromToday={(target) => {
                setQuickAddInitialText(target === 'todo' ? `due:${getLocalTodayString()} ` : '');
                setIsNotificationQuickAddOpen(true);
              }}
              onEditorFocusChange={setIsEditorFocused}
              onEditorSave={flushReminderSync}
            />
          ) : (
            <div className="flex-1 min-h-0 flex flex-col h-full overflow-hidden relative">
              <AndroidShell
                notes={notes}
                activeNote={activeNote}
                activeTab={activeTab}
                previewMode={previewMode}
                settings={settings}
                theme={currentTheme}
                isPhoneFrame={allowPhoneFrame && isPhoneFrame}
                isSyncing={isSyncing}
                autoSaveStatus={autoSaveStatus}
                lastSavedAt={lastSavedAt}
                onOpenQuickSwitcher={() => setIsQuickSwitcherOpen(true)}
                onRegisterBackHandler={registerShellBackHandler}
                onTabChange={handleTabChange}
                onTogglePreview={() => setPreviewMode(!previewMode)}
                onSelectNote={handleSelectNote}
                onContentChange={handleContentChange}
                onCreateNote={handleCreateNote}
                onRenameNote={handleRenameNote}
                onMoveNote={handleMoveNote}
                onRestoreNotes={handleRestoreNotes}
                onDeleteNote={handleDeleteNote}
                onToggleBookmark={handleToggleBookmark}
                onOpenDiskFile={handleOpenDiskFile}
                onOpenCloudModal={() => setIsCloudModalOpen(true)}
                onOpenSetupGuide={() => {
                  setSetupGuideInitialTab('pages');
                  setIsSetupGuideOpen(true);
                }}
                onOpenThemeModal={() => setIsThemeModalOpen(true)}
                onUpdateSettings={handleUpdateSettings}
                onTogglePhoneFrame={
                  allowPhoneFrame ? () => setIsPhoneFrame((prev) => !prev) : undefined
                }
                onArchiveDoneTasks={handleArchiveDoneTasks}
                onAutoArchiveTodoTask={handleAutoArchiveTodoTask}
                onOpenDoneFile={handleOpenDoneFile}
                onRestoreDoneTask={handleRestoreDoneTask}
                onRestoreDoneTasksBatch={handleRestoreDoneTasksBatch}
                onSendTodoTasksToDailyNote={handleSendTodoTasksToDailyNote}
                onMoveDailyTasksToTodo={handleMoveDailyTasksToTodo}
                onCommitSelectionToTodo={handleCommitSelectionToTodo}
                onPurgeEmptyDailyDays={handlePurgeEmptyDailyDays}
                onWikiLinkClick={handleWikiLinkClick}
                selectedTagFilter={selectedTagFilter}
                onSelectTagFilter={setSelectedTagFilter}
                onViewTagInFiles={handleViewTagInFiles}
                onRenameTag={handleRenameTagAcrossNotes}
                onRemoveTag={handleRemoveTagAcrossNotes}
                onNotify={showToast}
                onOpenNotificationQuickAdd={() => {
                  setIsNotificationQuickAddOpen(true);
                }}
                directoryPrompt={directoryPromptNode}
                directoryState={directoryState}
                directoryBusy={directoryBusy}
                onPickDirectory={() => void handlePickDirectory()}
                onGrantDirectoryPermission={() => void handleGrantDirectoryPermission()}
                onReloadFromDirectory={() => void handleReloadFromDirectory()}
                onWriteAllToDirectory={() => void handleWriteAllToDirectory()}
                onUnlinkDirectory={() => void handleUnlinkDirectory()}
                pendingNoteLineJump={pendingNoteLineJump}
                onConsumeNoteLineJump={consumeNoteLineJump}
                pendingTodoFilterTrigger={pendingTodoFilterTrigger}
                onConsumeTodoFilterTrigger={consumeTodoFilterTrigger}
                onJumpToReminderLine={(lineIndex) => openDailyNotesAtLine(lineIndex)}
                onCreateNotesBatch={handleCreateNotesBatch}
                onCreateTemplateFile={handleCreateTemplateFile}
                onOpenVersionHistory={handleOpenVersionHistoryModal}
                onCaptureSnapshotNow={(n) => void handleCaptureSnapshotNow(n)}
                pendingTemplateTrigger={pendingTemplateTrigger}
                onConsumeTemplateTrigger={consumeTemplateTrigger}
                todaySnoozeRevision={reminderSyncNonce}
                onTodayToggleTodo={handleTodayToggleTodo}
                onTodayToggleDailyItem={handleTodayToggleDailyItem}
                onTodaySendDailyChecklistToTodo={handleTodaySendDailyChecklistToTodo}
                onTodayMarkReminderDone={handleTodayMarkReminderDone}
                onTodaySnoozeReminder={handleTodaySnoozeReminder}
                onTodaySaveCalendarEventToDaily={handleTodaySaveCalendarEventToDaily}
                onTodayCopyCalendarEventToTodo={handleTodayCopyCalendarEventToTodo}
                onEnsureTodayDailySection={handleEnsureTodayDailySection}
                onJumpToTabLine={handleJumpToTabLine}
                onEditorFocusChange={setIsEditorFocused}
              />

              {/* Flat Desktop Mode Toggle for tablet/desktop monitors */}
              {windowWidth >= 768 && (
                <button
                  onClick={() => {
                    setViewportMode('desktop');
                    setIsPhoneFrame(false);
                  }}
                  className="fixed bottom-[calc(1rem+var(--app-keyboard-offset-bottom,0px))] left-4 z-40 px-2.5 py-1 rounded-[2px] text-xs font-medium hover:brightness-110 transition-all cursor-pointer"
                  style={{
                    backgroundColor: currentTheme.bgSurfaceContainer,
                    color: currentTheme.textPrimary,
                  }}
                >
                  Switch to Desktop View
                </button>
              )}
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
            onSelectNote={handleSelectNote}
            onSelectNoteAtLine={handleSelectNoteAtLine}
            onSelectTab={handleTabChange}
            onOpenQuickAdd={() => {
              setQuickAddInitialText('');
              setIsNotificationQuickAddOpen(true);
            }}
            onCreateNewNote={handleCreateQuickBlankNote}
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
      {wikiConfirmTarget && (
        <Suspense fallback={null}>
          <WikiLinkConfirmModal
            isOpen={Boolean(wikiConfirmTarget)}
            targetName={(() => {
              const { path, name } = getMissingNoteCreationTarget(
                wikiConfirmTarget.target,
                wikiConfirmTarget.sourceNote
              );
              return formatNoteRelativePath(path, name);
            })()}
            theme={currentTheme}
            onConfirm={() => {
              if (wikiConfirmTarget) {
                handleConfirmCreateWikiNote(wikiConfirmTarget.target);
              }
            }}
            onClose={() => setWikiConfirmTarget(null)}
          />
        </Suspense>
      )}

      {/* Notification / Lock-Screen / Share-Sheet Quick Capture Modal */}
      {isNotificationQuickAddOpen && (
        <Suspense fallback={null}>
          <NotificationQuickAddModal
            isOpen={isNotificationQuickAddOpen}
            initialText={quickAddInitialText}
            theme={currentTheme}
            todoFileName={parsePathAndName(getTodoFilePath(settings)).name}
            dailyFileName={parsePathAndName(getDailyNotesFilePath(settings)).name}
            todoPosition={settings.quickAddTodoPosition ?? 'top'}
            dailyPosition={settings.quickAddDailyNotesPosition ?? 'top'}
            autoClose={settings.quickAddAutoClose ?? true}
            onSaveTodo={(text) => handleDirectNotificationQuickAdd('todo', text)}
            onSaveNote={(text) => handleDirectNotificationQuickAdd('note', text)}
            onClose={() => {
              setIsNotificationQuickAddOpen(false);
              setQuickAddInitialText('');
            }}
          />
        </Suspense>
      )}

      {/* Share-to-YAPTO Multi-Destination Capture Modal */}
      {shareCapturePayload && (
        <Suspense fallback={null}>
          <ShareCaptureModal
            isOpen={Boolean(shareCapturePayload)}
            payload={shareCapturePayload}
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
            onSaveDaily={handleSaveShareDailyNote}
            onSaveTodo={(text) => handleDirectNotificationQuickAdd('todo', text)}
            onCreateNote={handleCreateNoteFromShare}
            onClose={() => setShareCapturePayload(null)}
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
