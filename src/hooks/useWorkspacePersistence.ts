import { useEffect, useRef, useState, useCallback, MutableRefObject } from 'react';
import { AppSettings, AutoSaveStatus, NoteFile } from '../types';
import {
  directoryStorageService,
  WorkspaceDirectoryState,
} from '../services/directoryStorageService';
import { snapshotService } from '../services/snapshotService';
import { formatNoteRelativePath } from '../utils/filePaths';

interface UseWorkspacePersistenceOptions {
  notes: NoteFile[];
  directoryStatus: WorkspaceDirectoryState['status'];
  settingsRef: MutableRefObject<AppSettings>;
}

export function buildNoteDiskSignature(n: NoteFile): string {
  return `${n.modifiedAt}:${n.content.length}:${formatNoteRelativePath(n.path, n.name)}`;
}

export function useWorkspacePersistence({
  notes,
  directoryStatus,
  settingsRef,
}: UseWorkspacePersistenceOptions) {
  const [autoSaveStatus, setAutoSaveStatus] = useState<AutoSaveStatus>('saved');
  const [lastSavedAt, setLastSavedAt] = useState<number>(() => Date.now());
  const saveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const diskMirroredRef = useRef<Map<string, string>>(new Map());
  const suppressNextDiskWriteRef = useRef(true);

  const seedDiskSignatures = useCallback((loadedNotes: NoteFile[]) => {
    const nextMap = new Map<string, string>();
    loadedNotes.forEach((n) => nextMap.set(n.id, buildNoteDiskSignature(n)));
    diskMirroredRef.current = nextMap;
  }, []);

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
  };
}
