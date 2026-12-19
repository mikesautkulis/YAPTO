import type { NoteFile } from '../types';
import { formatNoteRelativePath } from './filePaths';

/**
 * Merges completed async sync results into live notes state without clobbering
 * edits the user made while the sync request was in flight.
 */
export function mergeSyncNotesIntoLive(
  liveNotes: NoteFile[],
  preSyncSnapshot: NoteFile[],
  syncedNotes: NoteFile[]
): NoteFile[] {
  const preById = new Map<string, NoteFile>();
  for (const n of preSyncSnapshot) {
    preById.set(n.id, n);
  }

  const syncedById = new Map<string, NoteFile>();
  const addedFromRemote: NoteFile[] = [];
  const liveRelPaths = new Set<string>(
    liveNotes.map((n) => formatNoteRelativePath(n.path, n.name).toLowerCase())
  );

  for (const sn of syncedNotes) {
    syncedById.set(sn.id, sn);
    if (!preById.has(sn.id)) {
      const relKey = formatNoteRelativePath(sn.path, sn.name).toLowerCase();
      if (!liveRelPaths.has(relKey)) {
        liveRelPaths.add(relKey);
        addedFromRemote.push(sn);
      }
    }
  }

  const mergedExisting = liveNotes.map((live) => {
    const synced = syncedById.get(live.id);
    if (!synced) return live;
    const pre = preById.get(live.id);
    // Preserve concurrent local edits made while the async sync request ran.
    if (pre && live.content !== pre.content) {
      return live;
    }
    return synced;
  });

  return addedFromRemote.length > 0 ? [...mergedExisting, ...addedFromRemote] : mergedExisting;
}

/**
 * Marks confirmed remote overwrite notes as synced only when their live content
 * still matches the content that was actually uploaded.
 */
export function mergeCommittedOverwritesIntoLive(
  liveNotes: NoteFile[],
  uploadedContentById: Map<string, string>
): NoteFile[] {
  if (uploadedContentById.size === 0) return liveNotes;
  return liveNotes.map((note) => {
    if (!uploadedContentById.has(note.id)) return note;
    const uploadedContent = uploadedContentById.get(note.id);
    if (note.content !== uploadedContent) {
      return note;
    }
    return { ...note, syncStatus: 'synced' as const };
  });
}
