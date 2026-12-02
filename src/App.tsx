import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  NoteFile,
  AppSettings,
  EditorThemeId,
  SyncConflict,
  RemoteCloudFile,
  AppTab,
  AutoSaveStatus,
  getEffectiveFontSize,
} from './types';
import { StorageService, DEFAULT_SETTINGS } from './services/storageService';
import { CloudSyncService, PendingRemoteWrite } from './services/cloudSyncService';
import { THEME_PRESETS } from './utils/themePresets';
import { buildDailyNoteHeader, getLocalTodayString } from './utils/dateFormatter';
import {
  buildDailyTemplateBody,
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
  PendingReminderAction,
  QUICK_CAPTURE_POPUP_QUERY,
  QuickAddTarget,
  drainPendingReminderActions,
  drainQuickAddCaptures,
  ensureQuickAddNotificationPinnedIfMissing,
  pinQuickAddNotification,
  sanitizeSingleLineCapture,
  subscribeToDailyReminderEvents,
  subscribeToNotesUpdatedBroadcast,
  subscribeToQuickAddCaptureEvents,
} from './utils/notificationQuickAdd';
import {
  markDailyReminderLineDoneInContent,
  parseDailyNoteReminders,
} from './utils/dailyReminders';
import {
  clearReminderSnooze,
  recordReminderSnooze,
  stopWebDailyReminderScheduler,
  syncWebDailyReminders,
} from './services/dailyReminderService';
import { isCancelledTodoLine, isClosedTodoLine } from './utils/todoStatus';
import { AndroidShell } from './components/AndroidShell';
import { DesktopWorkspace } from './components/DesktopWorkspace';
import { DirectorySetupPrompt } from './components/DirectorySetupPrompt';
import { CloudSyncModal } from './components/CloudSyncModal';
import { EnvSetupGuideModal, SetupGuideTab } from './components/EnvSetupGuideModal';
import { CloudOverwriteConfirmModal } from './components/CloudOverwriteConfirmModal';
import { ThemeSwitcherModal } from './components/ThemeSwitcherModal';
import { ConflictResolverModal } from './components/ConflictResolverModal';
import { WikiLinkConfirmModal } from './components/WikiLinkConfirmModal';
import { NotificationQuickAddModal } from './components/NotificationQuickAddModal';
import { QuickCapturePopupApp } from './components/QuickCapturePopupApp';
import { QuickSwitcherModal } from './components/QuickSwitcherModal';
import { VersionHistoryModal } from './components/VersionHistoryModal';
import { LinkHealthModal } from './components/LinkHealthModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { isNativeAndroidApp } from './utils/nativeRuntime';
import { generateFormattedFilename } from './utils/filenameFormatter';
import { useVisualViewportLayout } from './hooks/useVisualViewportLayout';
import {
  consumeNativeLaunchCapture,
  normalizeShortcutAction,
  setNativeCanHandleBack,
  subscribeNativeBackPressed,
  subscribeNativeQuickAddEvents,
  syncNativeDailyReminders,
  syncNativeSystemBars,
  WorkspaceAssetRecord,
  YaptoShortcutAction,
} from './services/yaptoNativeBridge';
import {
  directoryStorageService,
  WorkspaceDirectoryState,
} from './services/directoryStorageService';
import { snapshotService } from './services/snapshotService';
import {
  resolveInternalLink,
  getMissingNoteCreationTarget,
  rewriteLinksForNoteMoveOrRename,
} from './utils/wikiLinks';
import {
  relinkTokenInNoteContent,
  scanWorkspaceLinkIntegrity,
} from './utils/linkIntegrity';
import {
  cleanTagName,
  normalizeTag,
  removeTagAcrossNotes,
  renameTagAcrossNotes,
} from './utils/markdownTags';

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

  // Navigation tab: 'todo' | 'done' | 'daily-notes' | 'files' | 'settings' | 'editor'
  const [activeTab, setActiveTab] = useState<AppTab>(() => {
    const launch = settings.defaultLaunchView || 'todo';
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
  const [currentConflict, setCurrentConflict] = useState<SyncConflict | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [pendingRemoteOverwrites, setPendingRemoteOverwrites] = useState<PendingRemoteWrite[]>([]);
  const [isCommittingOverwrites, setIsCommittingOverwrites] = useState(false);
  const [wikiConfirmTarget, setWikiConfirmTarget] = useState<{
    target: string;
    sourceNote?: NoteFile;
  } | null>(null);
  const [selectedTagFilter, setSelectedTagFilter] = useState<string | null>(null);
  const [openTabIds, setOpenTabIds] = useState<string[]>([]);
  const [isQuickSwitcherOpen, setIsQuickSwitcherOpen] = useState(false);
  const [workspaceAssets, setWorkspaceAssets] = useState<WorkspaceAssetRecord[]>([]);
  const [isVersionHistoryOpen, setIsVersionHistoryOpen] = useState(false);
  const [versionHistoryNoteId, setVersionHistoryNoteId] = useState<string>('');
  const [isLinkHealthOpen, setIsLinkHealthOpen] = useState(false);
  const [pendingTemplateTrigger, setPendingTemplateTrigger] = useState(0);
  const consumeTemplateTrigger = useCallback(() => setPendingTemplateTrigger(0), []);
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
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Notification Quick Add overlay state
  const [isNotificationQuickAddOpen, setIsNotificationQuickAddOpen] = useState(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('quick-add') === '1';
  });
  const [quickAddInitialText, setQuickAddInitialText] = useState<string>('');
  const [pendingNoteLineJump, setPendingNoteLineJump] = useState<{
    noteId: string;
    lineIndex: number;
    token: number;
  } | null>(null);
  const [reminderSyncNonce, setReminderSyncNonce] = useState(0);
  const pendingLaunchReminderLineRef = useRef<number | null>(null);
  const pendingLaunchShortcutActionRef = useRef<YaptoShortcutAction | null>(
    typeof window !== 'undefined'
      ? normalizeShortcutAction(new URLSearchParams(window.location.search).get('action'))
      : null
  );
  const notesRef = useRef(notes);
  notesRef.current = notes;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const directoryStateRef = useRef(directoryState);
  directoryStateRef.current = directoryState;
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;
  const diskMirroredRef = useRef<Map<string, string>>(new Map());
  const suppressNextDiskWriteRef = useRef(true);
  const recentLocalEditTimestampsRef = useRef<Map<string, number>>(new Map());

  const showToast = (msg: string) => {
    if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    setToastMessage(msg);
    toastTimeoutRef.current = setTimeout(() => {
      setToastMessage(null);
    }, 3200);
  };

  const refreshWorkspaceAssets = useCallback(async () => {
    const status = directoryStateRef.current.status;
    if (status !== 'ready' && status !== 'memory') {
      setWorkspaceAssets([]);
      return;
    }
    try {
      const assets = await directoryStorageService.listWorkspaceAssets();
      setWorkspaceAssets(assets);
    } catch {
      // Non-fatal asset listing failure
    }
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

  const executeShortcutAction = (action: YaptoShortcutAction, explicitNotes?: NoteFile[]) => {
    const cfg = settingsRef.current;
    const sourceNotes = explicitNotes || notesRef.current;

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
          prev.lastOpenedFileId === dailyFile.id ? prev : { ...prev, lastOpenedFileId: dailyFile.id }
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

    if (action === 'search') {
      setIsQuickSwitcherOpen(true);
    }
  };

  const applyPendingReminderActions = (actions: PendingReminderAction[]) => {
    if (!actions || actions.length === 0) return;

    const cfg = settingsRef.current;
    const markDoneActions = actions.filter((a) => a.action === 'mark-done');
    const snoozeActions = actions.filter((a) => a.action === 'snooze');
    let markedCount = 0;
    let needsDiskRefresh = false;

    const unappliedDone = markDoneActions.filter((a) => !a.appliedToDisk);
    for (const item of markDoneActions) {
      clearReminderSnooze(item.dedupeKey);
      if (item.appliedToDisk) {
        needsDiskRefresh = true;
      }
    }

    if (unappliedDone.length > 0) {
      setNotes((prevNotes) => {
        const dailyNote = findDailyNotesNote(prevNotes, cfg);
        if (!dailyNote) return prevNotes;
        let nextContent = dailyNote.content;
        let changed = false;

        for (const item of unappliedDone) {
          const res = markDailyReminderLineDoneInContent(nextContent, {
            lineIndex: item.lineIndex,
            dedupeKey: item.dedupeKey,
            targetDateIso: item.targetDateIso,
            time24: item.time24,
            settings: cfg,
          });
          if (res.changed) {
            nextContent = res.updatedContent;
            changed = true;
            markedCount++;
          }
        }

        if (!changed) return prevNotes;
        const now = Date.now();
        recentLocalEditTimestampsRef.current.set(dailyNote.id, now);
        return prevNotes.map((n) =>
          n.id === dailyNote.id
            ? { ...n, content: nextContent, modifiedAt: now, syncStatus: 'modified' as const }
            : n
        );
      });
    }

    let lastSnoozeMin = 15;
    let snoozedCount = 0;
    for (const item of snoozeActions) {
      const targetMs =
        typeof item.snoozeUntilMs === 'number' && item.snoozeUntilMs > 0
          ? item.snoozeUntilMs
          : Date.now() + (item.snoozeMinutes || cfg.dailyReminderSnoozeMinutes || 15) * 60_000;
      if (item.dedupeKey) {
        recordReminderSnooze(item.dedupeKey, targetMs, item.lineIndex);
        snoozedCount++;
        lastSnoozeMin = item.snoozeMinutes || cfg.dailyReminderSnoozeMinutes || 15;
      }
    }

    if (snoozedCount > 0) {
      setReminderSyncNonce((n) => n + 1);
    }

    if (needsDiskRefresh) {
      void refreshDirectorySilently();
      markedCount += markDoneActions.filter((a) => a.appliedToDisk).length;
    }

    if (markedCount > 0) {
      showToast(
        markedCount === 1 ? 'Marked reminder done' : `Marked ${markedCount} reminders done`
      );
    } else if (snoozedCount > 0) {
      showToast(`Snoozed reminder for ${lastSnoozeMin}m`);
    }
  };

  const buildNoteDiskSignature = (n: NoteFile): string =>
    `${n.modifiedAt}:${n.content.length}:${formatNoteRelativePath(n.path, n.name)}`;

  const seedDiskSignatures = (loadedNotes: NoteFile[]) => {
    const nextMap = new Map<string, string>();
    loadedNotes.forEach((n) => nextMap.set(n.id, buildNoteDiskSignature(n)));
    diskMirroredRef.current = nextMap;
  };

  const applyLoadedDirectoryWorkspace = (
    nextState: WorkspaceDirectoryState,
    loadedNotes: NoteFile[]
  ) => {
    const cfg = settingsRef.current;
    const { notes: readyNotes, migratedCount } = migrateLegacyCheckboxMarkersInNotes(
      loadedNotes,
      (n) => isTodoOrDoneNote(n, cfg)
    );
    suppressNextDiskWriteRef.current = migratedCount === 0;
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
      if (launch === 'last-opened' && target) {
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

    if (pendingLaunchReminderLineRef.current !== null) {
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
      const action = pendingLaunchShortcutActionRef.current;
      pendingLaunchShortcutActionRef.current = null;
      executeShortcutAction(action, readyNotes);
    }

    void directoryStorageService
      .listWorkspaceAssets()
      .then((assets) => setWorkspaceAssets(assets))
      .catch(() => {});
  };

  const refreshDirectorySilently = async () => {
    if (directoryStateRef.current.status !== 'ready') return;
    try {
      const { notes: diskNotes } = await directoryStorageService.readAllNotes();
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
    }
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
    } catch (err: any) {
      setDirectoryState((prev) => ({
        ...prev,
        error: err?.message || 'Unable to select notebook folder.',
      }));
      showToast(err?.message || 'Unable to select notebook folder');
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
    } catch (err: any) {
      setDirectoryState((prev) => ({
        ...prev,
        error: err?.message || 'Unable to access notebook folder.',
      }));
      showToast(err?.message || 'Unable to access notebook folder');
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
    } catch (err: any) {
      setDirectoryState((prev) => ({
        ...prev,
        error: err?.message || 'Failed to read notebook folder.',
      }));
      showToast(err?.message || 'Failed to read notebook folder');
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
    } catch (err: any) {
      showToast(err?.message || 'Failed to write notes to notebook folder');
    } finally {
      setDirectoryBusy(false);
    }
  };

  const handleUnlinkDirectory = async () => {
    setDirectoryBusy(true);
    try {
      await directoryStorageService.clearDirectory();
      diskMirroredRef.current.clear();
      setWorkspaceAssets([]);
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

  // Purge legacy AppData note storage on boot and load workspace from user-chosen folder
  useEffect(() => {
    let active = true;
    StorageService.purgeAppDataNotes();

    const bootWorkspace = async () => {
      try {
        const result = await directoryStorageService.tryLoadReadyWorkspace();
        if (!active) return;
        if (result.state.status === 'ready' || result.state.status === 'memory') {
          applyLoadedDirectoryWorkspace(result.state, result.notes);
        } else {
          setDirectoryState(result.state);
          setNotes([]);
        }
      } catch (err: any) {
        if (!active) return;
        setDirectoryState({
          status: 'needs-permission',
          backend: isNativeAndroidApp() ? 'saf' : 'fsa',
          folderLabel: settingsRef.current.directoryStorage?.folderLabel || 'Notebook Folder',
          error: err?.message || 'Unable to access configured notebook folder.',
        });
        setNotes([]);
      }
    };

    void bootWorkspace();
    return () => {
      active = false;
    };
  }, []);

  const syncPendingCaptures = async () => {
    const status = directoryStateRef.current.status;
    if (status !== 'ready' && status !== 'memory') return;
    try {
      const queued = await drainQuickAddCaptures();
      if (queued.length > 0) {
        applyQuickAddCaptures(queued);
      }
    } catch {
      // Ignore IndexedDB unavailability
    }
  };

  const syncPendingReminderActions = async () => {
    const status = directoryStateRef.current.status;
    if (status !== 'ready' && status !== 'memory') return;
    try {
      const actions = await drainPendingReminderActions();
      if (actions.length > 0) {
        applyPendingReminderActions(actions);
      }
    } catch {
      // Ignore IndexedDB unavailability
    }
  };

  useEffect(() => {
    if (directoryState.status === 'ready' || directoryState.status === 'memory') {
      void syncPendingCaptures();
      void syncPendingReminderActions();
    }
  }, [directoryState.status]);

  useEffect(() => {
    let active = true;
    void syncPendingCaptures();
    void syncPendingReminderActions();

    const unsubscribe = subscribeToQuickAddCaptureEvents(
      () => {
        void syncPendingCaptures();
      },
      () => {
        setIsNotificationQuickAddOpen(true);
      }
    );

    const unsubscribeReminders = subscribeToDailyReminderEvents(
      () => {
        void syncPendingReminderActions();
      },
      (payload) => {
        openDailyNotesAtLine(payload.lineIndex);
      }
    );

    const unsubscribeNotesSync = subscribeToNotesUpdatedBroadcast(() => {
      if (active) {
        void refreshDirectorySilently();
      }
    });

    if (typeof window !== 'undefined' && window.location.search) {
      const params = new URLSearchParams(window.location.search);
      if (params.has('action') || params.has('quick-add')) {
        params.delete('action');
        params.delete('quick-add');
        const nextQuery = params.toString();
        const nextUrl = `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', nextUrl);
      }
    }

    const unsubscribeNative = subscribeNativeQuickAddEvents({
      onQueueUpdated: () => {
        void syncPendingCaptures();
        void syncPendingReminderActions();
      },
      onShareCapture: (sharedText) => {
        setQuickAddInitialText(sharedText);
        setIsNotificationQuickAddOpen(true);
      },
      onOpenQuickCapture: () => {
        setQuickAddInitialText('');
        setIsNotificationQuickAddOpen(true);
      },
      onOpenDailyReminder: (payload) => {
        if (
          directoryStateRef.current.status === 'ready' ||
          directoryStateRef.current.status === 'memory'
        ) {
          openDailyNotesAtLine(payload.lineIndex);
        } else {
          pendingLaunchReminderLineRef.current = payload.lineIndex;
        }
      },
      onShortcutAction: (action) => {
        if (
          directoryStateRef.current.status === 'ready' ||
          directoryStateRef.current.status === 'memory'
        ) {
          executeShortcutAction(action);
        } else {
          pendingLaunchShortcutActionRef.current = action;
        }
      },
      onAppForeground: () => {
        void refreshDirectorySilently();
        if (settingsRef.current.notificationQuickAddEnabled) {
          void ensureQuickAddNotificationPinnedIfMissing();
        }
      },
    });

    void consumeNativeLaunchCapture().then((launch) => {
      if (!active) return;
      if (launch.shareText) {
        setQuickAddInitialText(launch.shareText);
        setIsNotificationQuickAddOpen(true);
      } else if (launch.openQuickCapture) {
        setQuickAddInitialText('');
        setIsNotificationQuickAddOpen(true);
      } else if (launch.openDailyLine !== null) {
        if (
          directoryStateRef.current.status === 'ready' ||
          directoryStateRef.current.status === 'memory'
        ) {
          openDailyNotesAtLine(launch.openDailyLine);
        } else {
          pendingLaunchReminderLineRef.current = launch.openDailyLine;
        }
      } else if (launch.shortcutAction) {
        if (
          directoryStateRef.current.status === 'ready' ||
          directoryStateRef.current.status === 'memory'
        ) {
          executeShortcutAction(launch.shortcutAction);
        } else {
          pendingLaunchShortcutActionRef.current = launch.shortcutAction;
        }
      }
    });

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        void syncPendingCaptures();
        void syncPendingReminderActions();
        void refreshDirectorySilently();
        if (settingsRef.current.notificationQuickAddEnabled) {
          void ensureQuickAddNotificationPinnedIfMissing();
        }
      }
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    return () => {
      active = false;
      unsubscribe();
      unsubscribeReminders();
      unsubscribeNotesSync();
      unsubscribeNative();
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, []);

  useEffect(() => {
    if (settings.notificationQuickAddEnabled) {
      void ensureQuickAddNotificationPinnedIfMissing();
    }
  }, [settings.notificationQuickAddEnabled]);

  const parsedDailyReminders = useMemo(() => {
    const dailyNote = findDailyNotesNote(notes, settings);
    if (!dailyNote) return [];
    return parseDailyNoteReminders(dailyNote.content, settings);
  }, [notes, settings.dailyNotesDateFormat, settings.dailyNotesFileName]);

  useEffect(() => {
    if (directoryState.status !== 'ready' && directoryState.status !== 'memory') {
      stopWebDailyReminderScheduler();
      return;
    }

    syncWebDailyReminders(parsedDailyReminders, settings);

    if (isNativeAndroidApp()) {
      const dailyNote = findDailyNotesNote(notesRef.current, settings);
      const { path: dailyPath, name: dailyName } = dailyNote
        ? { path: dailyNote.path || '/', name: dailyNote.name }
        : parsePathAndName(getDailyNotesFilePath(settings));
      void syncNativeDailyReminders({
        enabled: settings.dailyRemindersEnabled ?? true,
        snoozeMinutes: settings.dailyReminderSnoozeMinutes ?? 15,
        dailyNoteName: dailyName,
        dailyNotePath: dailyPath,
        reminders: parsedDailyReminders.map((r) => ({
          id: r.id,
          dedupeKey: r.dedupeKey,
          lineIndex: r.lineIndex,
          targetDateIso: r.targetDateIso,
          time24: r.time24,
          displayTime: r.displayTime,
          fireAtMs: r.fireAtMs,
          title: r.title,
          admonitionSymbol: r.admonitionSymbol,
          hasExplicitDate: r.hasExplicitDate,
        })),
      });
    }
  }, [
    parsedDailyReminders,
    settings.dailyRemindersEnabled,
    settings.dailyReminderSnoozeMinutes,
    settings.dailyNotesFileName,
    directoryState.status,
    reminderSyncNonce,
  ]);

  useEffect(() => {
    return () => {
      stopWebDailyReminderScheduler();
    };
  }, []);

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

  // Active theme definition
  const currentTheme = useMemo(() => {
    return THEME_PRESETS[settings.editorTheme] || THEME_PRESETS['atom-one-dark'];
  }, [settings.editorTheme]);

  // Sync active theme tokens to CSS root, body, meta theme-color, and native Android bars
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--yapto-canvas', currentTheme.bgCanvas);
    root.style.setProperty('--yapto-surface', currentTheme.bgSurface);
    root.style.setProperty('--yapto-surface-alt', currentTheme.bgSurfaceContainer);
    root.style.setProperty('--yapto-elevated', currentTheme.bgElevated);
    root.style.setProperty('--yapto-border', currentTheme.border);
    root.style.setProperty('--yapto-text', currentTheme.textPrimary);
    root.style.setProperty('--yapto-muted', currentTheme.textSecondary);
    root.style.setProperty('--yapto-accent', currentTheme.accent);
    root.style.setProperty('--yapto-accent-tint', currentTheme.accentTonal);
    if (document.body) {
      document.body.style.backgroundColor = currentTheme.bgCanvas;
      document.body.style.color = currentTheme.textPrimary;
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', currentTheme.bgSurface);
    }
    void syncNativeSystemBars(currentTheme.bgSurface, currentTheme.type === 'light');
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

  // Auto-save status tracking
  const [autoSaveStatus, setAutoSaveStatus] = useState<AutoSaveStatus>('saved');
  const [lastSavedAt, setLastSavedAt] = useState<number>(Date.now());
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Auto-write edited notes straight to the user's chosen directory (zero AppData)
  useEffect(() => {
    if (suppressNextDiskWriteRef.current) {
      suppressNextDiskWriteRef.current = false;
      return;
    }

    const dirStatus = directoryState.status;
    const autoWrite = settingsRef.current.directoryStorage?.autoSync ?? true;
    const snapshotsOn = settingsRef.current.snapshotsEnabled !== false;
    if (dirStatus === 'memory') {
      setAutoSaveStatus('saved');
      setLastSavedAt(Date.now());
      if (snapshotsOn) {
        const snapshot = diskMirroredRef.current;
        const changedNotes = notes.filter((n) => snapshot.get(n.id) !== buildNoteDiskSignature(n));
        changedNotes.forEach((n) => {
          snapshot.set(n.id, buildNoteDiskSignature(n));
          void snapshotService.captureSnapshot(n, {
            reason: 'auto',
            maxSnapshotsPerNote: settingsRef.current.maxSnapshotsPerNote,
          });
        });
      }
      return;
    }
    if (dirStatus !== 'ready' || !autoWrite) {
      return;
    }

    setAutoSaveStatus('saving');
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
    }

    saveTimeoutRef.current = setTimeout(() => {
      const snapshot = diskMirroredRef.current;
      const changedNotes = notes.filter((n) => snapshot.get(n.id) !== buildNoteDiskSignature(n));
      if (changedNotes.length === 0) {
        setAutoSaveStatus('saved');
        setLastSavedAt(Date.now());
        return;
      }

      void Promise.all(
        changedNotes.map(async (note) => {
          const ok = await directoryStorageService.writeNote(note);
          if (ok) {
            snapshot.set(note.id, buildNoteDiskSignature(note));
            if (settingsRef.current.snapshotsEnabled !== false) {
              void snapshotService.captureSnapshot(note, {
                reason: 'auto',
                maxSnapshotsPerNote: settingsRef.current.maxSnapshotsPerNote,
              });
            }
          }
        })
      ).finally(() => {
        setAutoSaveStatus('saved');
        setLastSavedAt(Date.now());
      });
    }, 400);

    return () => {
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
      }
    };
  }, [notes, directoryState.status]);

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

  // Ensure daily-notes.md exists and has today's header when daily-notes tab is activated
  const ensureDailyNotesHeader = () => {
    const dailyFile = findDailyNotesNote(notes, settings);

    const now = new Date();
    const dateHeaderLevel = settings.dailyNotesHeaderLevel || 2;
    const todayHeader = buildDailyNoteHeader(now, settings.dailyNotesDateFormat, dateHeaderLevel);

    if (dailyFile) {
      setActiveNoteId(dailyFile.id);
      const result = ensureDailyHeadingForDate(
        dailyFile.content,
        getLocalTodayString(now),
        settings
      );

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
    }
  };

  // Handle Tab navigation
  const handleTabChange = (tab: AppTab) => {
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

  // Import file from GitHub Explorer
  const handleImportRemoteFile = (rf: RemoteCloudFile) => {
    const parsed = parsePathAndName(rf.relativePath || rf.name);
    const existing = notes.find(
      (n) =>
        formatNoteRelativePath(n.path, n.name).toLowerCase() ===
        formatNoteRelativePath(parsed.path, parsed.name).toLowerCase()
    );
    const isFolderReady = directoryStateRef.current.status === 'ready';
    if (existing) {
      setNotes((prev) =>
        prev.map((n) =>
          n.id === existing.id
            ? {
                ...n,
                content: rf.content,
                modifiedAt: Date.now(),
                isDiskFile: isFolderReady,
                syncStatus: 'synced',
              }
            : n
        )
      );
      ensureOpenTab(existing.id);
      setActiveNoteId(existing.id);
      showToast(`Updated "${existing.name}" from ${rf.source}`);
    } else {
      const newRemoteNote: NoteFile = {
        id: `remote-${Date.now()}`,
        name: parsed.name,
        path: parsed.path,
        content: rf.content,
        modifiedAt: Date.now(),
        createdAt: Date.now(),
        isTodo: parsed.name.toLowerCase() === 'todo.txt',
        isQuickNote: parsed.name.toLowerCase() === 'daily-notes.md',
        isDiskFile: isFolderReady,
        syncStatus: 'synced',
      };
      setNotes((prev) => [newRemoteNote, ...prev]);
      ensureOpenTab(newRemoteNote.id);
      setActiveNoteId(newRemoteNote.id);
      showToast(`Imported "${parsed.name}" from ${rf.source}`);
    }
  };

  // Trigger GitHub Repository Sync
  const handleTriggerSync = async () => {
    const githubConnected = Boolean(
      settings.cloudSync.github?.connected && settings.cloudSync.github?.repo
    );

    if (!githubConnected) {
      setIsCloudModalOpen(true);
      showToast('Connect a GitHub repository to synchronize notes');
      return;
    }

    setIsSyncing(true);
    try {
      const result = await CloudSyncService.performSync(notes, {
        github: githubConnected,
        githubRepo: settings.cloudSync.github?.repo,
        githubBranch: settings.cloudSync.github?.branch || 'main',
      });

      setNotes(result.syncedNotes);

      if (result.pendingOverwrites.length > 0) {
        setPendingRemoteOverwrites(result.pendingOverwrites);
      }

      if (result.conflicts.length > 0) {
        setCurrentConflict(result.conflicts[0]);
        showToast(`Sync alert: Conflict detected in "${result.conflicts[0].fileName}"`);
      } else {
        const now = Date.now();
        setSettings((prev) => ({
          ...prev,
          cloudSync: {
            ...prev.cloudSync,
            github: prev.cloudSync.github
              ? {
                  ...prev.cloudSync.github,
                  lastSynced: now,
                }
              : undefined,
          },
        }));

        if (result.pendingOverwrites.length > 0) {
          showToast(
            `Confirm overwriting ${result.pendingOverwrites.length} remote ${
              result.pendingOverwrites.length === 1 ? 'file' : 'files'
            }`
          );
        } else {
          const detailParts: string[] = [];
          if (result.pulledRemoteCount > 0) detailParts.push(`${result.pulledRemoteCount} pulled`);
          if (result.createdRemoteCount > 0)
            detailParts.push(`${result.createdRemoteCount} uploaded`);
          showToast(
            detailParts.length > 0
              ? `GitHub Sync complete (${detailParts.join(', ')})`
              : `GitHub Sync completed: ${result.syncedCount} notes up-to-date`
          );
        }
      }
    } catch (e: any) {
      console.error('GitHub sync failed:', e);
      showToast(e?.message || 'GitHub sync failed, check connectivity');
    } finally {
      setIsSyncing(false);
    }
  };

  // Commit confirmed remote overwrites after user explicitly clicks Confirm in modal
  const handleConfirmRemoteOverwrites = async () => {
    if (pendingRemoteOverwrites.length === 0) return;
    setIsCommittingOverwrites(true);
    try {
      const { updatedNotes, completedCount } = await CloudSyncService.commitConfirmedOverwrites(
        pendingRemoteOverwrites,
        notes
      );
      setNotes(updatedNotes);
      setPendingRemoteOverwrites([]);
      const now = Date.now();
      setSettings((prev) => ({
        ...prev,
        cloudSync: {
          ...prev.cloudSync,
          github: prev.cloudSync.github
            ? {
                ...prev.cloudSync.github,
                lastSynced: now,
              }
            : undefined,
        },
      }));
      showToast(
        `Uploaded ${completedCount} updated ${completedCount === 1 ? 'file' : 'files'} to GitHub`
      );
    } catch (err: any) {
      showToast(err?.message || 'Unable to overwrite remote files');
    } finally {
      setIsCommittingOverwrites(false);
    }
  };

  // Resolve sync conflict
  const handleResolveConflict = (
    action: 'keep-local' | 'keep-remote' | 'merge',
    resolvedContent?: string
  ) => {
    if (!currentConflict) return;

    const existingConflictNote = notes.find((n) => n.id === currentConflict.fileId);
    if (existingConflictNote && settingsRef.current.snapshotsEnabled !== false) {
      void snapshotService.captureSnapshot(existingConflictNote, {
        reason: 'pre-conflict',
        force: true,
        maxSnapshotsPerNote: settingsRef.current.maxSnapshotsPerNote,
      });
    }

    setNotes((prev) =>
      prev.map((n) => {
        if (n.id === currentConflict.fileId) {
          let resolved = n.content;
          if (action === 'keep-local') {
            resolved = resolvedContent ?? currentConflict.localContent;
          } else if (action === 'keep-remote') {
            resolved = resolvedContent ?? currentConflict.remoteContent;
          } else if (action === 'merge') {
            resolved =
              resolvedContent ??
              `${currentConflict.localContent.trim()}\n\n${currentConflict.remoteContent.trim()}\n`;
          }
          return {
            ...n,
            content: resolved,
            modifiedAt: Date.now(),
            syncStatus: action === 'keep-remote' ? 'synced' : 'modified',
          };
        }
        return n;
      })
    );

    const toastLabel =
      action === 'keep-local'
        ? 'Kept local version'
        : action === 'keep-remote'
          ? 'Applied remote version'
          : 'Merged conflict cleanly';
    showToast(`${toastLabel} for "${currentConflict.fileName}"`);
    setCurrentConflict(null);
  };

  // Offline Version Snapshots & Link Integrity handlers
  const handleCaptureSnapshotNow = async (note: NoteFile) => {
    if (!note) return;
    const entry = await snapshotService.captureSnapshot(note, {
      reason: 'manual',
      force: true,
      maxSnapshotsPerNote: settingsRef.current.maxSnapshotsPerNote,
    });
    showToast(
      entry
        ? `Saved snapshot for "${note.name}"`
        : `"${note.name}" matches the latest snapshot`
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

  const handleCreateMissingNoteFromLinkHealth = (
    targetOrHref: string,
    sourceNote: NoteFile
  ): NoteFile | undefined => {
    const { path, name } = getMissingNoteCreationTarget(targetOrHref, sourceNote);
    const targetRel = formatNoteRelativePath(path, name).toLowerCase();
    const existing = notesRef.current.find(
      (n) => formatNoteRelativePath(n.path, n.name).toLowerCase() === targetRel
    );
    if (existing) return existing;

    const now = Date.now();
    const initialTitle = name.replace(/\.(md|markdown|mdown|mkd|txt)$/i, '');
    const created: NoteFile = {
      id: `note-${now}`,
      name,
      path,
      content: `# ${initialTitle}\n`,
      modifiedAt: now,
      createdAt: now,
      isDiskFile: directoryStateRef.current.status === 'ready',
      syncStatus: 'modified',
    };
    recentLocalEditTimestampsRef.current.set(created.id, now);
    setNotes((prev) => [created, ...prev]);
    ensureOpenTab(created.id);
    showToast(`Created "${formatNoteRelativePath(path, name)}"`);
    return created;
  };

  const handleRelinkToken = (
    sourceNote: NoteFile,
    lineIndex: number,
    rawToken: string,
    replacementToken: string
  ) => {
    const { updatedContent, replaced } = relinkTokenInNoteContent(
      sourceNote.content,
      lineIndex,
      rawToken,
      replacementToken
    );
    if (!replaced) {
      showToast('Could not locate link token to update');
      return;
    }
    handleContentChange(updatedContent, sourceNote.id);
    showToast(`Updated link in "${sourceNote.name}"`);
  };

  const handleImportAssetForTarget = async (expectedRelPath: string, file: File) => {
    const parsed = parsePathAndName(expectedRelPath);
    const saved = await directoryStorageService.saveWorkspaceAssetFile(
      parsed.path || settingsRef.current.assetsFolderPath || '/assets',
      file,
      parsed.name
    );
    if (!saved) {
      showToast('Could not attach local asset (file may exceed 15 MB limit)');
      return;
    }
    await refreshWorkspaceAssets();
    showToast(`Attached asset "${saved.relativePath}"`);
  };

  const handleOpenVersionHistoryModal = (noteId?: string) => {
    setVersionHistoryNoteId(noteId || activeNote.id);
    setIsVersionHistoryOpen(true);
  };

  const handleOpenLinkHealthModal = () => {
    void refreshWorkspaceAssets();
    setIsLinkHealthOpen(true);
  };

  const handleOpenTemplatesFromPalette = () => {
    const resolvedTab = resolveNoteTab(activeNote, settings);
    setActiveTab(resolvedTab === 'editor' || resolvedTab === 'daily-notes' ? resolvedTab : 'editor');
    if (previewMode && !splitPreview) {
      setPreviewMode(false);
    }
    setPendingTemplateTrigger(Date.now());
  };

  // Background auto-sync timer
  useEffect(() => {
    if (settings.cloudSync.autoSyncIntervalMinutes <= 0) return;
    const intervalMs = settings.cloudSync.autoSyncIntervalMinutes * 60 * 1000;
    const timer = setInterval(() => {
      if (settings.cloudSync.github?.connected) {
        void handleTriggerSync();
      }
    }, intervalMs);
    return () => clearInterval(timer);
  }, [settings.cloudSync.autoSyncIntervalMinutes, settings.cloudSync.github?.connected]);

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

  const needsFolderSetup = directoryState.status !== 'ready' && directoryState.status !== 'memory';
  const directoryPromptNode = needsFolderSetup ? (
    <DirectorySetupPrompt
      directoryState={directoryState}
      theme={currentTheme}
      busy={directoryBusy}
      onPickFolder={() => void handlePickDirectory()}
      onGrantStoredPermission={() => void handleGrantDirectoryPermission()}
      onUnlinkStoredFolder={() => void handleUnlinkDirectory()}
      onUseMemorySession={() => void handleUseMemorySession()}
      onOpenSettings={() => setActiveTab('settings')}
    />
  ) : undefined;

  const homeLaunchTab: AppTab =
    settings.defaultLaunchView === 'files'
      ? 'files'
      : settings.defaultLaunchView === 'daily-notes'
        ? 'daily-notes'
        : 'todo';

  const brokenLinkCount = useMemo(() => {
    if (directoryState.status !== 'ready' && directoryState.status !== 'memory') return 0;
    return scanWorkspaceLinkIntegrity(notes, workspaceAssets, settings.templatesFolderPath)
      .totalBrokenCount;
  }, [notes, workspaceAssets, settings.templatesFolderPath, directoryState.status]);

  const hasAppOverlayOpen =
    isQuickSwitcherOpen ||
    isNotificationQuickAddOpen ||
    isVersionHistoryOpen ||
    isLinkHealthOpen ||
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
      if (isQuickSwitcherOpen) {
        setIsQuickSwitcherOpen(false);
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
      if (isLinkHealthOpen) {
        setIsLinkHealthOpen(false);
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
      isQuickSwitcherOpen,
      isNotificationQuickAddOpen,
      isVersionHistoryOpen,
      isLinkHealthOpen,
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

  // Global keyboard shortcuts: Ctrl+P / Ctrl+K for Fast Switcher, Escape for modal/shell dismissal
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey) {
        const key = e.key.toLowerCase();
        if (key === 'p' || key === 'k') {
          e.preventDefault();
          setIsQuickSwitcherOpen((prev) => !prev);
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
  }, [handleBackNavigation]);

  return (
    <div
      className="app-viewport-shell overflow-hidden flex flex-col antialiased"
      style={{
        backgroundColor: currentTheme.bgCanvas,
        color: currentTheme.textPrimary,
      }}
    >
      {/* Flat Hairline Toast Banner */}
      {toastMessage && (
        <div
          className="fixed top-[calc(0.75rem+var(--safe-area-top,0px)+var(--app-viewport-offset-top,0px))] left-1/2 -translate-x-1/2 z-50 px-3.5 py-1.5 rounded-[2px] text-xs font-medium flex items-center gap-2 border"
          style={{
            backgroundColor: currentTheme.bgSurface,
            borderColor: currentTheme.accent,
            color: currentTheme.textPrimary,
          }}
        >
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Main Workspace: Desktop vs Android Phone */}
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
            setIsPhoneFrame(true);
          }}
          onArchiveDoneTasks={handleArchiveDoneTasks}
          onOpenDoneFile={handleOpenDoneFile}
          onRestoreDoneTask={handleRestoreDoneTask}
          onMoveDailyTasksToTodo={handleMoveDailyTasksToTodo}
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
          onJumpToReminderLine={(lineIndex) => openDailyNotesAtLine(lineIndex)}
          onCreateNotesBatch={handleCreateNotesBatch}
          onOpenVersionHistory={handleOpenVersionHistoryModal}
          onCaptureSnapshotNow={(n) => void handleCaptureSnapshotNow(n)}
          onOpenLinkHealth={handleOpenLinkHealthModal}
          brokenLinkCount={brokenLinkCount}
          onAssetsUpdated={() => void refreshWorkspaceAssets()}
          pendingTemplateTrigger={pendingTemplateTrigger}
          onConsumeTemplateTrigger={consumeTemplateTrigger}
        />
      ) : (
        <div className="flex-1 flex flex-col h-full overflow-hidden relative">
          <AndroidShell
            notes={notes}
            activeNote={activeNote}
            activeTab={activeTab}
            previewMode={previewMode}
            settings={settings}
            theme={currentTheme}
            isPhoneFrame={isPhoneFrame}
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
            onTogglePhoneFrame={() => setIsPhoneFrame(!isPhoneFrame)}
            onArchiveDoneTasks={handleArchiveDoneTasks}
            onOpenDoneFile={handleOpenDoneFile}
            onRestoreDoneTask={handleRestoreDoneTask}
            onMoveDailyTasksToTodo={handleMoveDailyTasksToTodo}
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
            onJumpToReminderLine={(lineIndex) => openDailyNotesAtLine(lineIndex)}
            onCreateNotesBatch={handleCreateNotesBatch}
            onOpenVersionHistory={handleOpenVersionHistoryModal}
            onCaptureSnapshotNow={(n) => void handleCaptureSnapshotNow(n)}
            onOpenLinkHealth={handleOpenLinkHealthModal}
            brokenLinkCount={brokenLinkCount}
            onAssetsUpdated={() => void refreshWorkspaceAssets()}
            pendingTemplateTrigger={pendingTemplateTrigger}
            onConsumeTemplateTrigger={consumeTemplateTrigger}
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

      {/* Fast Switcher Modal (Ctrl+P / Ctrl+K) */}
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
        onOpenLinkHealth={handleOpenLinkHealthModal}
        onClose={() => setIsQuickSwitcherOpen(false)}
      />

      {/* Offline Local Version Snapshots Modal (.yapto/snapshots) */}
      <VersionHistoryModal
        isOpen={isVersionHistoryOpen}
        notes={notes}
        activeNoteId={versionHistoryNoteId || activeNote.id}
        theme={currentTheme}
        onCaptureSnapshotNow={handleCaptureSnapshotNow}
        onRestoreNoteContent={handleRestoreNoteContent}
        onClose={() => setIsVersionHistoryOpen(false)}
      />

      {/* Offline Link Integrity & Local Asset Health Modal */}
      <LinkHealthModal
        isOpen={isLinkHealthOpen}
        notes={notes}
        assets={workspaceAssets}
        templatesFolderPath={settings.templatesFolderPath}
        theme={currentTheme}
        onJumpToNoteLine={(noteId, lineIndex) => handleSelectNoteAtLine(noteId, lineIndex)}
        onCreateMissingNote={handleCreateMissingNoteFromLinkHealth}
        onRelinkToken={handleRelinkToken}
        onImportAssetForTarget={handleImportAssetForTarget}
        onRefreshScan={refreshWorkspaceAssets}
        onClose={() => setIsLinkHealthOpen(false)}
      />

      {/* Cloud Sync Modal */}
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

      {/* GitHub Publishing & Environment Setup Guide Modal */}
      <EnvSetupGuideModal
        isOpen={isSetupGuideOpen}
        onClose={() => setIsSetupGuideOpen(false)}
        theme={currentTheme}
        githubRepo={settings.cloudSync.github?.repo}
        initialTab={setupGuideInitialTab}
      />

      {/* Explicit Confirmation Modal Before Overwriting Remote Cloud Files */}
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

      {/* Theme Switcher Modal */}
      <ThemeSwitcherModal
        isOpen={isThemeModalOpen}
        onClose={() => setIsThemeModalOpen(false)}
        settings={settings}
        theme={currentTheme}
        onSelectTheme={(themeId: EditorThemeId) => {
          setSettings((prev) => ({ ...prev, editorTheme: themeId }));
          showToast(`Applied "${THEME_PRESETS[themeId]?.name || themeId}"`);
        }}
        onUpdateSettings={handleUpdateSettings}
      />

      {/* Conflict Resolver Modal */}
      <ConflictResolverModal
        conflict={currentConflict}
        theme={currentTheme}
        onResolve={handleResolveConflict}
        onClose={() => setCurrentConflict(null)}
      />

      {/* WikiLink & Relative Note Link Missing Target Confirmation Modal */}
      <WikiLinkConfirmModal
        isOpen={Boolean(wikiConfirmTarget)}
        targetName={
          wikiConfirmTarget
            ? (() => {
                const { path, name } = getMissingNoteCreationTarget(
                  wikiConfirmTarget.target,
                  wikiConfirmTarget.sourceNote
                );
                return formatNoteRelativePath(path, name);
              })()
            : ''
        }
        theme={currentTheme}
        onConfirm={() => {
          if (wikiConfirmTarget) {
            handleConfirmCreateWikiNote(wikiConfirmTarget.target);
          }
        }}
        onClose={() => setWikiConfirmTarget(null)}
      />

      {/* Notification / Lock-Screen / Share-Sheet Quick Capture Modal */}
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

  if (isCompactPopup) {
    return <QuickCapturePopupApp />;
  }

  return <MainApp />;
}
