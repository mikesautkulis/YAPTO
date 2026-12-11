import { NoteFile } from '../types';
import { countTextLines, getUtf8ByteLength } from '../utils/contentDigest';
import { formatNoteRelativePath, normalizeFolderPath } from '../utils/filePaths';
import { directoryStorageService } from './directoryStorageService';

export type SnapshotReason = 'auto' | 'manual' | 'pre-restore' | 'pre-conflict' | 'pre-delete';

export interface NoteSnapshotEntry {
  id: string;
  timestamp: number;
  reason: SnapshotReason;
  notePath: string;
  noteName: string;
  contentHash: string;
  byteLength: number;
  lineCount: number;
  content: string;
}

export interface NoteSnapshotManifest {
  version: 1;
  notePath: string;
  noteName: string;
  entries: NoteSnapshotEntry[];
}

export interface NoteSnapshotSummary {
  manifestFileName: string;
  notePath: string;
  noteName: string;
  relativePath: string;
  count: number;
  latestTimestamp: number;
}

const SNAPSHOTS_SUBPATH = 'snapshots';
const AUTO_SNAPSHOT_THROTTLE_MS = 90 * 1000;
const MAX_SNAPSHOT_TRACK_CACHE = 200;
const lastAutoCaptureByRelPath = new Map<string, number>();
const lastCapturedHashByRelPath = new Map<string, string>();

function setBoundedSnapshotTrack<V>(cache: Map<string, V>, key: string, value: V): void {
  if (cache.size >= MAX_SNAPSHOT_TRACK_CACHE) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) cache.delete(oldestKey);
  }
  cache.set(key, value);
}

function fnv1aHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function hashSnapshotContent(content: string): string {
  // Fast deterministic dual-lane digest so edits never false-match
  const forward = fnv1aHex(content);
  const tail = fnv1aHex(`${content.length}:${content.slice(-512)}`);
  return `${forward}-${tail}`;
}

function getRelativeKey(path: string, name: string): string {
  return formatNoteRelativePath(normalizeFolderPath(path), name).toLowerCase();
}

function getSnapshotManifestFileName(path: string, name: string): string {
  const key = getRelativeKey(path, name);
  return `snap-${fnv1aHex(key)}.json`;
}

function clampMaxEntries(maxEntries?: number): number {
  if (typeof maxEntries !== 'number' || isNaN(maxEntries)) return 25;
  return Math.max(5, Math.min(100, Math.round(maxEntries)));
}

function pruneEntries(entries: NoteSnapshotEntry[], maxCount: number): NoteSnapshotEntry[] {
  if (entries.length <= maxCount) return entries;
  // Sort newest first
  const sorted = [...entries].sort((a, b) => b.timestamp - a.timestamp);
  if (sorted.length <= maxCount) return sorted;

  // Prefer retaining manual / safety checkpoints when trimming excess auto snapshots
  const kept: NoteSnapshotEntry[] = [];
  const autoExtras: NoteSnapshotEntry[] = [];
  for (const item of sorted) {
    if (kept.length >= maxCount) break;
    if (item.reason === 'auto') {
      autoExtras.push(item);
    } else {
      kept.push(item);
    }
  }
  if (kept.length >= maxCount) {
    return kept.slice(0, maxCount).sort((a, b) => b.timestamp - a.timestamp);
  }
  const combined = [...kept, ...autoExtras.slice(0, maxCount - kept.length)];
  return combined.sort((a, b) => b.timestamp - a.timestamp);
}

export const snapshotService = {
  async listSnapshotsForNote(note: Pick<NoteFile, 'path' | 'name'>): Promise<NoteSnapshotEntry[]> {
    const fileName = getSnapshotManifestFileName(note.path, note.name);
    const manifest = await directoryStorageService.readHiddenJsonFile<NoteSnapshotManifest>(
      SNAPSHOTS_SUBPATH,
      fileName
    );
    if (!manifest || !Array.isArray(manifest.entries)) {
      return [];
    }
    return [...manifest.entries].sort((a, b) => b.timestamp - a.timestamp);
  },

  async listAllSnapshotSummaries(): Promise<NoteSnapshotSummary[]> {
    const files = await directoryStorageService.listHiddenJsonFiles(SNAPSHOTS_SUBPATH);
    const summaries: NoteSnapshotSummary[] = [];

    for (const f of files) {
      if (!f.name.startsWith('snap-') || !f.name.endsWith('.json')) continue;
      const manifest = await directoryStorageService.readHiddenJsonFile<NoteSnapshotManifest>(
        SNAPSHOTS_SUBPATH,
        f.name
      );
      if (!manifest || !Array.isArray(manifest.entries) || manifest.entries.length === 0) continue;
      const latest = manifest.entries.reduce(
        (maxTs, entry) => Math.max(maxTs, entry.timestamp || 0),
        0
      );
      summaries.push({
        manifestFileName: f.name,
        notePath: manifest.notePath || '/',
        noteName: manifest.noteName || manifest.entries[0]?.noteName || 'Note',
        relativePath: formatNoteRelativePath(manifest.notePath, manifest.noteName),
        count: manifest.entries.length,
        latestTimestamp: latest || f.modifiedAt,
      });
    }

    summaries.sort((a, b) => b.latestTimestamp - a.latestTimestamp);
    return summaries;
  },

  async captureSnapshot(
    note: Pick<NoteFile, 'path' | 'name' | 'content'>,
    options: {
      reason: SnapshotReason;
      maxSnapshotsPerNote?: number;
      force?: boolean;
    }
  ): Promise<NoteSnapshotEntry | null> {
    const { reason, maxSnapshotsPerNote, force = false } = options;
    const relKey = getRelativeKey(note.path, note.name);
    const now = Date.now();

    if (reason === 'auto' && !force) {
      const lastCaptured = lastAutoCaptureByRelPath.get(relKey) || 0;
      if (now - lastCaptured < AUTO_SNAPSHOT_THROTTLE_MS) {
        return null;
      }
    }

    const contentHash = hashSnapshotContent(note.content);
    if (!force && lastCapturedHashByRelPath.get(relKey) === contentHash) {
      if (reason === 'auto') {
        setBoundedSnapshotTrack(lastAutoCaptureByRelPath, relKey, now);
      }
      return null;
    }

    const fileName = getSnapshotManifestFileName(note.path, note.name);
    const existingManifest = await directoryStorageService.readHiddenJsonFile<NoteSnapshotManifest>(
      SNAPSHOTS_SUBPATH,
      fileName
    );
    const existingEntries = Array.isArray(existingManifest?.entries)
      ? existingManifest.entries
      : [];

    const newest = existingEntries.reduce<NoteSnapshotEntry | undefined>(
      (best, candidate) => (!best || candidate.timestamp > best.timestamp ? candidate : best),
      undefined
    );
    if (newest && newest.contentHash === contentHash && !force) {
      setBoundedSnapshotTrack(lastCapturedHashByRelPath, relKey, contentHash);
      if (reason === 'auto') {
        setBoundedSnapshotTrack(lastAutoCaptureByRelPath, relKey, now);
      }
      return null;
    }

    const entry: NoteSnapshotEntry = {
      id: `snap-${now}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: now,
      reason,
      notePath: normalizeFolderPath(note.path),
      noteName: note.name,
      contentHash,
      byteLength: getUtf8ByteLength(note.content),
      lineCount: countTextLines(note.content),
      content: note.content,
    };

    const nextEntries = pruneEntries(
      [entry, ...existingEntries],
      clampMaxEntries(maxSnapshotsPerNote)
    );
    const nextManifest: NoteSnapshotManifest = {
      version: 1,
      notePath: normalizeFolderPath(note.path),
      noteName: note.name,
      entries: nextEntries,
    };

    const saved = await directoryStorageService.writeHiddenJsonFile(
      SNAPSHOTS_SUBPATH,
      fileName,
      nextManifest
    );
    if (!saved) return null;

    setBoundedSnapshotTrack(lastCapturedHashByRelPath, relKey, contentHash);
    if (reason === 'auto') {
      setBoundedSnapshotTrack(lastAutoCaptureByRelPath, relKey, now);
    }
    return entry;
  },

  clearTrackingCaches(): void {
    lastAutoCaptureByRelPath.clear();
    lastCapturedHashByRelPath.clear();
  },

  async deleteSnapshotEntry(
    note: Pick<NoteFile, 'path' | 'name'>,
    snapshotId: string
  ): Promise<NoteSnapshotEntry[]> {
    lastCapturedHashByRelPath.delete(getRelativeKey(note.path, note.name));
    const fileName = getSnapshotManifestFileName(note.path, note.name);
    const existingManifest = await directoryStorageService.readHiddenJsonFile<NoteSnapshotManifest>(
      SNAPSHOTS_SUBPATH,
      fileName
    );
    if (!existingManifest || !Array.isArray(existingManifest.entries)) {
      return [];
    }

    const nextEntries = existingManifest.entries.filter((e) => e.id !== snapshotId);
    if (nextEntries.length === 0) {
      await directoryStorageService.deleteHiddenJsonFile(SNAPSHOTS_SUBPATH, fileName);
      return [];
    }

    await directoryStorageService.writeHiddenJsonFile(SNAPSHOTS_SUBPATH, fileName, {
      ...existingManifest,
      entries: nextEntries,
    });
    return [...nextEntries].sort((a, b) => b.timestamp - a.timestamp);
  },

  async migrateSnapshotsForMovedNote(
    oldNote: Pick<NoteFile, 'path' | 'name'>,
    newNote: Pick<NoteFile, 'path' | 'name'>
  ): Promise<void> {
    lastCapturedHashByRelPath.delete(getRelativeKey(oldNote.path, oldNote.name));
    lastCapturedHashByRelPath.delete(getRelativeKey(newNote.path, newNote.name));
    const oldFile = getSnapshotManifestFileName(oldNote.path, oldNote.name);
    const newFile = getSnapshotManifestFileName(newNote.path, newNote.name);
    if (oldFile === newFile) return;

    const oldManifest = await directoryStorageService.readHiddenJsonFile<NoteSnapshotManifest>(
      SNAPSHOTS_SUBPATH,
      oldFile
    );
    if (!oldManifest || !Array.isArray(oldManifest.entries) || oldManifest.entries.length === 0) {
      return;
    }

    const existingDest = await directoryStorageService.readHiddenJsonFile<NoteSnapshotManifest>(
      SNAPSHOTS_SUBPATH,
      newFile
    );
    const mergedEntries = [
      ...oldManifest.entries,
      ...(Array.isArray(existingDest?.entries) ? existingDest.entries : []),
    ].sort((a, b) => b.timestamp - a.timestamp);

    await directoryStorageService.writeHiddenJsonFile(SNAPSHOTS_SUBPATH, newFile, {
      version: 1,
      notePath: normalizeFolderPath(newNote.path),
      noteName: newNote.name,
      entries: mergedEntries,
    });
    await directoryStorageService.deleteHiddenJsonFile(SNAPSHOTS_SUBPATH, oldFile);
  },
};
