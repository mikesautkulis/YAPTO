import {
  Dispatch,
  MutableRefObject,
  SetStateAction,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppSettings, AutoSaveStatus, NoteFile } from '../types';
import {
  directoryStorageService,
  WorkspaceDirectoryState,
} from '../services/directoryStorageService';
import { snapshotService } from '../services/snapshotService';
import { StorageService } from '../services/storageService';
import { formatNoteRelativePath } from '../utils/filePaths';
import {
  computePortableSettingsDigest,
  createPortableWorkspaceSettingsFile,
  extractPortableWorkspaceSettings,
  mergePortableWorkspaceSettings,
} from '../utils/workspaceSettingsSync';

interface UseWorkspacePersistenceOptions {
  notes: NoteFile[];
  settings: AppSettings;
  directoryStatus: WorkspaceDirectoryState['status'];
  settingsRef: MutableRefObject<AppSettings>;
  setSettings: Dispatch<SetStateAction<AppSettings>>;
}

export function buildNoteDiskSignature(n: NoteFile): string {
  return `${n.modifiedAt}:${n.content.length}:${formatNoteRelativePath(n.path, n.name)}`;
}

export function useWorkspacePersistence({
  notes,
  settings,
  directoryStatus,
  settingsRef,
  setSettings,
}: UseWorkspacePersistenceOptions) {
  const [autoSaveStatus, setAutoSaveStatus] = useState<AutoSaveStatus>('saved');
  const [lastSavedAt, setLastSavedAt] = useState<number>(() => Date.now());
  const saveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const portableSaveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const diskMirroredRef = useRef<Map<string, string>>(new Map());
  const suppressNextDiskWriteRef = useRef(true);
  const lastPortableDigestRef = useRef<string | null>(null);
  const suppressNextPortableWriteDigestRef = useRef<string | null>(null);

  const portableSnapshot = useMemo(() => extractPortableWorkspaceSettings(settings), [settings]);
  const portableDigest = useMemo(
    () => computePortableSettingsDigest(portableSnapshot),
    [portableSnapshot]
  );

  const seedDiskSignatures = useCallback((loadedNotes: NoteFile[]) => {
    const nextMap = new Map<string, string>();
    loadedNotes.forEach((n) => nextMap.set(n.id, buildNoteDiskSignature(n)));
    diskMirroredRef.current = nextMap;
  }, []);

  const syncPortableSettingsFromDisk = useCallback(
    async (explicitStatus?: WorkspaceDirectoryState['status']) => {
      const effectiveStatus = explicitStatus || directoryStatus;
      if (effectiveStatus !== 'ready' && effectiveStatus !== 'memory') return;
      try {
        const remoteFile = await directoryStorageService.readPortableWorkspaceSettings();
        const meta = StorageService.getPortableSettingsSyncMeta();
        const mergeResult = mergePortableWorkspaceSettings(settingsRef.current, remoteFile, {
          localUpdatedAt: meta.localEditedAt,
          lastSyncedRemoteUpdatedAt: meta.lastSyncedRemoteUpdatedAt,
        });

        let syncedRemoteUpdatedAt = meta.lastSyncedRemoteUpdatedAt;
        if (mergeResult.shouldWriteRemote) {
          const payload = createPortableWorkspaceSettingsFile(
            mergeResult.mergedSettings,
            mergeResult.nextUpdatedAt
          );
          const ok = await directoryStorageService.writePortableWorkspaceSettings(payload);
          if (ok) {
            syncedRemoteUpdatedAt = mergeResult.nextUpdatedAt;
          }
        } else if (remoteFile?.updatedAt) {
          syncedRemoteUpdatedAt = Math.max(syncedRemoteUpdatedAt, remoteFile.updatedAt);
        }

        lastPortableDigestRef.current = mergeResult.digest;
        StorageService.savePortableSettingsSyncMeta({
          localEditedAt: mergeResult.nextUpdatedAt,
          lastSyncedRemoteUpdatedAt: syncedRemoteUpdatedAt,
          lastDigest: mergeResult.digest,
        });

        if (mergeResult.changedLocal) {
          suppressNextPortableWriteDigestRef.current = mergeResult.digest;
          setSettings((prev) => ({
            ...prev,
            ...mergeResult.portableSettings,
          }));
        }
      } catch {
        // Non-fatal portable workspace settings sync fallback
      }
    },
    [directoryStatus, settingsRef, setSettings]
  );

  useEffect(() => {
    if (lastPortableDigestRef.current === null) {
      lastPortableDigestRef.current = portableDigest;
      return;
    }
    if (portableDigest === lastPortableDigestRef.current) {
      return;
    }
    lastPortableDigestRef.current = portableDigest;

    if (suppressNextPortableWriteDigestRef.current === portableDigest) {
      suppressNextPortableWriteDigestRef.current = null;
      return;
    }

    const now = Date.now();
    const prevMeta = StorageService.getPortableSettingsSyncMeta();
    StorageService.savePortableSettingsSyncMeta({
      localEditedAt: now,
      lastSyncedRemoteUpdatedAt: prevMeta.lastSyncedRemoteUpdatedAt,
      lastDigest: portableDigest,
    });

    const autoWrite = settingsRef.current.directoryStorage?.autoSync ?? true;
    if ((directoryStatus !== 'ready' && directoryStatus !== 'memory') || !autoWrite) {
      return;
    }

    if (portableSaveTimeoutRef.current) {
      clearTimeout(portableSaveTimeoutRef.current);
    }

    portableSaveTimeoutRef.current = setTimeout(() => {
      const payload = createPortableWorkspaceSettingsFile(settingsRef.current, now);
      void directoryStorageService.writePortableWorkspaceSettings(payload).then((ok) => {
        if (ok) {
          StorageService.savePortableSettingsSyncMeta({
            localEditedAt: now,
            lastSyncedRemoteUpdatedAt: now,
            lastDigest: portableDigest,
          });
        }
      });
    }, 450);

    return () => {
      if (portableSaveTimeoutRef.current) {
        clearTimeout(portableSaveTimeoutRef.current);
      }
    };
  }, [portableDigest, directoryStatus, settingsRef]);

  useEffect(() => {
    if (suppressNextDiskWriteRef.current) {
      suppressNextDiskWriteRef.current = false;
      return;
    }

    const autoWrite = settingsRef.current.directoryStorage?.autoSync ?? true;
    const snapshotsOn = settingsRef.current.snapshotsEnabled !== false;

    if (directoryStatus === 'memory') {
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

    if (directoryStatus !== 'ready' || !autoWrite) {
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
  }, [notes, directoryStatus, settingsRef]);

  return {
    autoSaveStatus,
    lastSavedAt,
    diskMirroredRef,
    suppressNextDiskWriteRef,
    seedDiskSignatures,
    syncPortableSettingsFromDisk,
  };
}
