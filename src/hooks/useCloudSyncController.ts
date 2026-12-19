import {
  useEffect,
  useState,
  useCallback,
  useRef,
  MutableRefObject,
  Dispatch,
  SetStateAction,
} from 'react';
import { AppSettings, NoteFile, RemoteCloudFile, SyncConflict } from '../types';
import type { PendingRemoteWrite } from '../services/cloudSyncService';
import { snapshotService } from '../services/snapshotService';
import { formatNoteRelativePath, parsePathAndName } from '../utils/filePaths';
import { getErrorMessage } from '../utils/errorUtils';
import { mergeCommittedOverwritesIntoLive, mergeSyncNotesIntoLive } from '../utils/cloudSyncMerge';

interface UseCloudSyncControllerOptions {
  notes: NoteFile[];
  notesRef: MutableRefObject<NoteFile[]>;
  settings: AppSettings;
  settingsRef: MutableRefObject<AppSettings>;
  directoryStatusRef: MutableRefObject<string>;
  setNotes: Dispatch<SetStateAction<NoteFile[]>>;
  setSettings: Dispatch<SetStateAction<AppSettings>>;
  setActiveNoteId: Dispatch<SetStateAction<string>>;
  ensureOpenTab: (noteId?: string) => void;
  openCloudModal: () => void;
  showToast: (msg: string) => void;
}

export function useCloudSyncController({
  notes,
  notesRef,
  settings,
  settingsRef,
  directoryStatusRef,
  setNotes,
  setSettings,
  setActiveNoteId,
  ensureOpenTab,
  openCloudModal,
  showToast,
}: UseCloudSyncControllerOptions) {
  const [currentConflict, setCurrentConflict] = useState<SyncConflict | null>(null);
  const [conflictQueue, setConflictQueue] = useState<SyncConflict[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);
  const [pendingRemoteOverwrites, setPendingRemoteOverwrites] = useState<PendingRemoteWrite[]>([]);
  const [isCommittingOverwrites, setIsCommittingOverwrites] = useState(false);
  const isSyncingRef = useRef(false);
  const isCommittingOverwritesRef = useRef(false);

  const handleImportRemoteFile = useCallback(
    (rf: RemoteCloudFile) => {
      const parsed = parsePathAndName(rf.relativePath || rf.name);
      const currentNotes = notesRef.current;
      const existing = currentNotes.find(
        (n) =>
          formatNoteRelativePath(n.path, n.name).toLowerCase() ===
          formatNoteRelativePath(parsed.path, parsed.name).toLowerCase()
      );
      const isFolderReady = directoryStatusRef.current === 'ready';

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
    },
    [directoryStatusRef, ensureOpenTab, notesRef, setActiveNoteId, setNotes, showToast]
  );

  const handleTriggerSync = useCallback(async () => {
    if (isSyncingRef.current) return;
    const cfg = settingsRef.current;
    const githubConnected = Boolean(cfg.cloudSync.github?.connected && cfg.cloudSync.github?.repo);

    if (!githubConnected) {
      openCloudModal();
      showToast('Connect a GitHub repository to synchronize notes');
      return;
    }

    isSyncingRef.current = true;
    setIsSyncing(true);
    const preSyncSnapshot = notesRef.current;
    try {
      const { CloudSyncService } = await import('../services/cloudSyncService');
      const result = await CloudSyncService.performSync(preSyncSnapshot, {
        github: githubConnected,
        githubRepo: cfg.cloudSync.github?.repo,
        githubBranch: cfg.cloudSync.github?.branch || 'main',
      });

      setNotes((prev) => mergeSyncNotesIntoLive(prev, preSyncSnapshot, result.syncedNotes));

      if (result.pendingOverwrites.length > 0) {
        setPendingRemoteOverwrites(result.pendingOverwrites);
      }

      if (result.conflicts.length > 0) {
        const [firstConflict, ...remainingConflicts] = result.conflicts;
        setCurrentConflict(firstConflict);
        setConflictQueue(remainingConflicts);
        showToast(
          remainingConflicts.length > 0
            ? `Sync alert: ${result.conflicts.length} conflicts detected (starting with "${firstConflict.fileName}")`
            : `Sync alert: Conflict detected in "${firstConflict.fileName}"`
        );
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
          if (result.createdRemoteCount > 0) {
            detailParts.push(`${result.createdRemoteCount} uploaded`);
          }
          showToast(
            detailParts.length > 0
              ? `GitHub Sync complete (${detailParts.join(', ')})`
              : `GitHub Sync completed: ${result.syncedCount} notes up-to-date`
          );
        }
      }
    } catch (e: unknown) {
      console.error('GitHub sync failed:', e);
      showToast(getErrorMessage(e, 'GitHub sync failed, check connectivity'));
    } finally {
      isSyncingRef.current = false;
      setIsSyncing(false);
    }
  }, [notesRef, openCloudModal, setNotes, setSettings, settingsRef, showToast]);

  const handleConfirmRemoteOverwrites = useCallback(async () => {
    if (isCommittingOverwritesRef.current || pendingRemoteOverwrites.length === 0) return;
    isCommittingOverwritesRef.current = true;
    setIsCommittingOverwrites(true);
    const preCommitNotes = notesRef.current;
    const preCommitById = new Map(preCommitNotes.map((n) => [n.id, n]));
    try {
      const { CloudSyncService } = await import('../services/cloudSyncService');
      const { updatedNotes, completedCount } = await CloudSyncService.commitConfirmedOverwrites(
        pendingRemoteOverwrites,
        preCommitNotes
      );
      const uploadedContentById = new Map<string, string>();
      for (const updated of updatedNotes) {
        const before = preCommitById.get(updated.id);
        if (before && updated.syncStatus === 'synced' && before.syncStatus !== 'synced') {
          uploadedContentById.set(updated.id, before.content);
        }
      }
      setNotes((prev) => mergeCommittedOverwritesIntoLive(prev, uploadedContentById));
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
    } catch (err: unknown) {
      showToast(getErrorMessage(err, 'Unable to overwrite remote files'));
    } finally {
      isCommittingOverwritesRef.current = false;
      setIsCommittingOverwrites(false);
    }
  }, [notesRef, pendingRemoteOverwrites, setNotes, setSettings, showToast]);

  const handleResolveConflict = useCallback(
    (action: 'keep-local' | 'keep-remote' | 'merge', resolvedContent?: string) => {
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
      if (conflictQueue.length > 0) {
        const [nextConflict, ...rest] = conflictQueue;
        setCurrentConflict(nextConflict);
        setConflictQueue(rest);
      } else {
        setCurrentConflict(null);
      }
    },
    [conflictQueue, currentConflict, notes, setNotes, settingsRef, showToast]
  );

  // Background auto-sync timer
  useEffect(() => {
    if (settings.cloudSync.autoSyncIntervalMinutes <= 0) return;
    const intervalMs = settings.cloudSync.autoSyncIntervalMinutes * 60 * 1000;
    const timer = setInterval(() => {
      if (settingsRef.current.cloudSync.github?.connected) {
        void handleTriggerSync();
      }
    }, intervalMs);
    return () => clearInterval(timer);
  }, [
    handleTriggerSync,
    settings.cloudSync.autoSyncIntervalMinutes,
    settings.cloudSync.github?.connected,
    settingsRef,
  ]);

  return {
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
  };
}
