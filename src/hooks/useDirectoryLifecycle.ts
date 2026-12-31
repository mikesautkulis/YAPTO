import {
  Dispatch,
  MutableRefObject,
  SetStateAction,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { AppSettings, AppTab, NoteFile, ToastOptions } from '../types';
import { StorageService } from '../services/storageService';
import {
  directoryStorageService,
  WorkspaceDirectoryState,
} from '../services/directoryStorageService';
import { snapshotService } from '../services/snapshotService';
import { clearDailyNotesCaches } from '../utils/dailyNotes';
import {
  findDailyNotesNote,
  findTodoNote,
  formatNoteRelativePath,
  isTodoOrDoneNote,
  resolveNoteTab,
} from '../utils/filePaths';
import {
  migrateLegacyCheckboxMarkersInMarkdown,
  migrateLegacyCheckboxMarkersInNotes,
} from '../utils/markdownCheckboxes';
import { clearWikiLinkCaches } from '../utils/wikiLinks';
import { clearMarkdownTagCaches } from '../utils/markdownTags';
import { clearCodeHighlightingHtmlCache } from '../utils/codeHighlighting';
import { clearTodoDateCache } from '../utils/todoDates';
import { clearTodoFilterCaches } from '../utils/todoFilter';
import { buildMigratedSnippetFiles } from '../utils/templates';
import { isNativeAndroidApp } from '../utils/nativeRuntime';
import { getErrorMessage } from '../utils/errorUtils';
import { buildNoteDiskSignature } from './useWorkspacePersistence';
import { NativeWidgetOpenItemPayload, YaptoShortcutLaunch } from '../services/yaptoNativeBridge';

export interface WorkspaceLaunchCallbacks {
  pendingLaunchWidgetItemRef: MutableRefObject<NativeWidgetOpenItemPayload | null>;
  pendingLaunchReminderLineRef: MutableRefObject<number | null>;
  pendingLaunchShortcutActionRef: MutableRefObject<YaptoShortcutLaunch | null>;
  onOpenWidgetItem: (payload: NativeWidgetOpenItemPayload, explicitNotes?: NoteFile[]) => void;
  onExecuteShortcutAction: (launch: YaptoShortcutLaunch, explicitNotes?: NoteFile[]) => void;
  onQueueReminderLineJump: (noteId: string, lineIndex: number) => void;
}

interface UseDirectoryLifecycleOptions {
  notes: NoteFile[];
  settingsRef: MutableRefObject<AppSettings>;
  directoryStateRef: MutableRefObject<WorkspaceDirectoryState>;
  activeTabRef: MutableRefObject<AppTab>;
  recentLocalEditTimestampsRef: MutableRefObject<Map<string, number>>;
  diskMirroredRef: MutableRefObject<Map<string, string>>;
  suppressNextDiskWriteRef: MutableRefObject<boolean>;
  seedDiskSignatures: (list: NoteFile[]) => void;
  syncPortableSettingsFromDisk: (
    explicitStatus?: WorkspaceDirectoryState['status']
  ) => Promise<void>;
  setNotes: Dispatch<SetStateAction<NoteFile[]>>;
  setSettings: Dispatch<SetStateAction<AppSettings>>;
  setDirectoryState: Dispatch<SetStateAction<WorkspaceDirectoryState>>;
  setActiveNoteId: Dispatch<SetStateAction<string>>;
  setActiveTab: Dispatch<SetStateAction<AppTab>>;
  setOpenTabIds: Dispatch<SetStateAction<string[]>>;
  launchCallbacksRef: MutableRefObject<WorkspaceLaunchCallbacks>;
  showToast: (msg: string, options?: ToastOptions) => void;
}

export function useDirectoryLifecycle({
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
}: UseDirectoryLifecycleOptions) {
  const [directoryBusy, setDirectoryBusy] = useState(false);
  const silentRefreshInFlightRef = useRef<Promise<void> | null>(null);
  const lastSilentRefreshAtRef = useRef<number>(0);
  const bootSequenceRef = useRef(0);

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

    if (nextState.status === 'ready' || nextState.status === 'memory') {
      void syncPortableSettingsFromDisk(nextState.status);
    }

    const callbacks = launchCallbacksRef.current;
    if (callbacks.pendingLaunchWidgetItemRef.current) {
      const itemPayload = callbacks.pendingLaunchWidgetItemRef.current;
      callbacks.pendingLaunchWidgetItemRef.current = null;
      callbacks.pendingLaunchReminderLineRef.current = null;
      callbacks.pendingLaunchShortcutActionRef.current = null;
      callbacks.onOpenWidgetItem(itemPayload, readyNotes);
    } else if (callbacks.pendingLaunchReminderLineRef.current !== null) {
      const targetLine = callbacks.pendingLaunchReminderLineRef.current;
      callbacks.pendingLaunchReminderLineRef.current = null;
      callbacks.pendingLaunchShortcutActionRef.current = null;
      const dailyTarget = findDailyNotesNote(readyNotes, cfg);
      if (dailyTarget) {
        setActiveNoteId(dailyTarget.id);
        callbacks.onQueueReminderLineJump(dailyTarget.id, targetLine);
      }
      setActiveTab('daily-notes');
    } else if (callbacks.pendingLaunchShortcutActionRef.current) {
      const shortcutLaunch = callbacks.pendingLaunchShortcutActionRef.current;
      callbacks.pendingLaunchShortcutActionRef.current = null;
      callbacks.onExecuteShortcutAction(shortcutLaunch, readyNotes);
    }
  };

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
                syncStatus: migratedDisk.changed ? 'modified' : 'synced',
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
        await syncPortableSettingsFromDisk('ready');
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
    } catch (err: unknown) {
      showToast(getErrorMessage(err, 'Failed to unlink notebook folder.'));
    } finally {
      setDirectoryBusy(false);
    }
  };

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

  return {
    directoryBusy,
    refreshDirectorySilently,
    handlePickDirectory,
    handleGrantDirectoryPermission,
    handleUseMemorySession,
    handleReloadFromDirectory,
    handleWriteAllToDirectory,
    handleUnlinkDirectory,
    runBootWorkspace,
  };
}
