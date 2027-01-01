import { NoteFile } from '../types';
import {
  SUPPORTED_NOTE_EXT_REGEX,
  formatNoteRelativePath,
  normalizeFolderPath,
  parsePathAndName,
} from '../utils/filePaths';
import { isNativeAndroidApp } from '../utils/nativeRuntime';
import { getErrorName, withErrorName } from '../utils/errorUtils';
import {
  PortableWorkspaceSettingsFile,
  WORKSPACE_SETTINGS_FILE_NAME,
  WORKSPACE_SETTINGS_HIDDEN_SUBPATH,
} from '../utils/workspaceSettingsSync';
import {
  clearNativeSafFolder,
  deleteNativeHiddenFile,
  deleteNoteFromNativeSafFolder,
  getNativeSafFolderInfo,
  HiddenWorkspaceFileEntry,
  listNativeHiddenFiles,
  listNativeWorkspaceAssets,
  loadWorkspaceFromNativeSafFolder,
  moveOrRenameNoteInNativeSafFolder,
  pickNativeSafFolder,
  pullNotesFromNativeSafFolder,
  pushNotesToNativeSafFolder,
  readNativeHiddenFile,
  readNativeWorkspaceAssetBase64,
  WorkspaceAssetRecord,
  writeNativeHiddenFile,
  writeNativeWorkspaceAssetBase64,
  writeSingleNoteToNativeSafFolder,
} from './yaptoNativeBridge';

export type DirectoryBackend = 'saf' | 'fsa' | 'memory';
export type DirectoryStatus =
  'checking' | 'unconfigured' | 'needs-permission' | 'ready' | 'unsupported' | 'memory';

export interface WorkspaceDirectoryState {
  status: DirectoryStatus;
  backend: DirectoryBackend | null;
  folderLabel: string;
  error?: string;
}

interface StoredHandleRecord {
  key: 'active_dir';
  handle: FileSystemDirectoryHandle;
  label: string;
  savedAt: number;
}

const IDB_NAME = 'yapto_directory_handles';
const IDB_VERSION = 1;
const IDB_STORE = 'handles';
const ACTIVE_DIR_KEY = 'active_dir';
const SUPPORTED_NOTE_EXT = SUPPORTED_NOTE_EXT_REGEX;
const SUPPORTED_ASSET_EXT =
  /\.(png|jpe?g|gif|webp|svg|avif|bmp|ico|pdf|mp3|wav|ogg|m4a|mp4|webm)$/i;
const MAX_TRAVERSAL_DEPTH = 6;
const MAX_NOTE_BYTES = 2 * 1024 * 1024;
const MAX_ASSET_BYTES = 15 * 1024 * 1024;

let cachedWebHandle: FileSystemDirectoryHandle | null = null;
let memorySessionActive = false;
const memoryHiddenFiles = new Map<string, { content: string; modifiedAt: number }>();
const memoryAssetFiles = new Map<
  string,
  { name: string; path: string; blob: Blob; mimeType: string; modifiedAt: number }
>();
const MAX_ASSET_OBJECT_URL_CACHE = 48;
const assetObjectUrlCache = new Map<string, { url: string; mimeType: string; name: string }>();

function getCachedAssetObjectUrl(
  key: string
): { url: string; mimeType: string; name: string } | undefined {
  const hit = assetObjectUrlCache.get(key);
  if (!hit) return undefined;
  assetObjectUrlCache.delete(key);
  assetObjectUrlCache.set(key, hit);
  return hit;
}

function setCachedAssetObjectUrl(
  key: string,
  entry: { url: string; mimeType: string; name: string }
): void {
  const prev = assetObjectUrlCache.get(key);
  if (prev) {
    if (prev.url !== entry.url) {
      try {
        URL.revokeObjectURL(prev.url);
      } catch {
        // Ignore revoke errors
      }
    }
    assetObjectUrlCache.delete(key);
  }
  while (assetObjectUrlCache.size >= MAX_ASSET_OBJECT_URL_CACHE) {
    const oldestKey = assetObjectUrlCache.keys().next().value;
    if (oldestKey === undefined) break;
    const oldest = assetObjectUrlCache.get(oldestKey);
    assetObjectUrlCache.delete(oldestKey);
    if (oldest) {
      try {
        URL.revokeObjectURL(oldest.url);
      } catch {
        // Ignore revoke errors
      }
    }
  }
  assetObjectUrlCache.set(key, entry);
}

function isSupportedTextFile(filename: string): boolean {
  return SUPPORTED_NOTE_EXT.test(filename);
}

function isSupportedAssetFile(filename: string): boolean {
  return SUPPORTED_ASSET_EXT.test(filename);
}

function inferAssetMimeType(filename: string, rawType?: string): string {
  if (rawType && rawType.trim()) return rawType;
  const lower = filename.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.avif')) return 'image/avif';
  if (lower.endsWith('.bmp')) return 'image/bmp';
  if (lower.endsWith('.ico')) return 'image/x-icon';
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.mp3')) return 'audio/mpeg';
  if (lower.endsWith('.wav')) return 'audio/wav';
  if (lower.endsWith('.ogg')) return 'audio/ogg';
  if (lower.endsWith('.m4a')) return 'audio/mp4';
  if (lower.endsWith('.mp4')) return 'video/mp4';
  if (lower.endsWith('.webm')) return 'video/webm';
  if (lower.endsWith('.csv')) return 'text/csv';
  if (lower.endsWith('.json')) return 'application/json';
  return 'application/octet-stream';
}

function shouldSkipDirectoryName(dirName: string): boolean {
  if (!dirName) return true;
  if (dirName.startsWith('.')) return true;
  return dirName === 'node_modules';
}

function openHandleDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(IDB_NAME, IDB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { keyPath: 'key' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function loadStoredWebHandle(): Promise<StoredHandleRecord | null> {
  const db = await openHandleDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(ACTIVE_DIR_KEY);
      req.onsuccess = () => {
        const rec = req.result as StoredHandleRecord | undefined;
        resolve(rec && rec.handle ? rec : null);
      };
      req.onerror = () => resolve(null);
      tx.oncomplete = () => db.close();
      tx.onerror = () => db.close();
      tx.onabort = () => db.close();
    } catch {
      db.close();
      resolve(null);
    }
  });
}

async function saveStoredWebHandle(handle: FileSystemDirectoryHandle): Promise<void> {
  cachedWebHandle = handle;
  const db = await openHandleDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      const record: StoredHandleRecord = {
        key: ACTIVE_DIR_KEY,
        handle,
        label: handle.name || 'Notebook Folder',
        savedAt: Date.now(),
      };
      store.put(record);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
      tx.onabort = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

async function deleteStoredWebHandle(): Promise<void> {
  cachedWebHandle = null;
  const db = await openHandleDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(ACTIVE_DIR_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
      tx.onabort = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

function isWebDirectoryPickerSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker ===
      'function'
  );
}

async function queryHandlePermission(
  handle: FileSystemDirectoryHandle
): Promise<'granted' | 'prompt' | 'denied'> {
  const permFn = (
    handle as unknown as {
      queryPermission?: (desc: { mode: 'read' | 'readwrite' }) => Promise<PermissionState>;
    }
  ).queryPermission;
  if (typeof permFn !== 'function') return 'granted';
  try {
    const state = await permFn.call(handle, { mode: 'readwrite' });
    return state;
  } catch {
    return 'prompt';
  }
}

async function requestHandlePermission(
  handle: FileSystemDirectoryHandle
): Promise<'granted' | 'prompt' | 'denied'> {
  const reqFn = (
    handle as unknown as {
      requestPermission?: (desc: { mode: 'read' | 'readwrite' }) => Promise<PermissionState>;
    }
  ).requestPermission;
  if (typeof reqFn !== 'function') return 'granted';
  try {
    return await reqFn.call(handle, { mode: 'readwrite' });
  } catch {
    return 'denied';
  }
}

async function getActiveWebHandle(
  requireGranted = true
): Promise<FileSystemDirectoryHandle | null> {
  if (isNativeAndroidApp()) return null;
  let handle = cachedWebHandle;
  if (!handle) {
    const rec = await loadStoredWebHandle();
    handle = rec?.handle || null;
    if (handle) cachedWebHandle = handle;
  }
  if (!handle) return null;
  if (requireGranted) {
    const perm = await queryHandlePermission(handle);
    if (perm !== 'granted') return null;
  }
  return handle;
}

async function getTargetWebSubdir(
  root: FileSystemDirectoryHandle,
  rawFolderPath: string,
  create: boolean
): Promise<FileSystemDirectoryHandle | null> {
  const normalized = normalizeFolderPath(rawFolderPath);
  if (normalized === '/') return root;
  const segments = normalized.split('/').filter(Boolean);
  let current = root;
  for (const seg of segments) {
    try {
      current = await current.getDirectoryHandle(seg, { create });
    } catch {
      return null;
    }
  }
  return current;
}

async function scanWebDirectoryRecursive(
  dirHandle: FileSystemDirectoryHandle,
  currentFolderPath: string,
  depth: number,
  outNotes: NoteFile[],
  outAssets?: WorkspaceAssetRecord[]
): Promise<void> {
  if (depth > MAX_TRAVERSAL_DEPTH) return;
  const entries = (
    dirHandle as unknown as {
      values: () => AsyncIterable<FileSystemFileHandle | FileSystemDirectoryHandle>;
    }
  ).values();

  for await (const entry of entries) {
    if (entry.kind === 'directory') {
      if (shouldSkipDirectoryName(entry.name)) continue;
      const nextFolder =
        currentFolderPath === '/' ? `/${entry.name}` : `${currentFolderPath}/${entry.name}`;
      await scanWebDirectoryRecursive(
        entry as FileSystemDirectoryHandle,
        nextFolder,
        depth + 1,
        outNotes,
        outAssets
      );
    } else if (entry.kind === 'file') {
      if (isSupportedTextFile(entry.name)) {
        try {
          const file = await (entry as FileSystemFileHandle).getFile();
          if (file.size > MAX_NOTE_BYTES) continue;
          const content = await file.text();
          const lowerName = entry.name.toLowerCase();
          const mod = file.lastModified || Date.now();
          outNotes.push({
            id: `fs-${formatNoteRelativePath(currentFolderPath, entry.name).toLowerCase()}`,
            name: entry.name,
            path: currentFolderPath,
            content,
            createdAt: mod,
            modifiedAt: mod,
            isTodo: lowerName === 'todo.txt',
            isQuickNote: lowerName === 'daily-notes.md',
            isDiskFile: true,
            syncStatus: 'synced',
          });
        } catch {
          // Skip unreadable individual files cleanly
        }
      } else if (outAssets && isSupportedAssetFile(entry.name)) {
        try {
          const file = await (entry as FileSystemFileHandle).getFile();
          if (file.size > MAX_ASSET_BYTES) continue;
          outAssets.push({
            name: entry.name,
            path: currentFolderPath,
            size: file.size,
            mimeType: inferAssetMimeType(entry.name, file.type),
            modifiedAt: file.lastModified || Date.now(),
          });
        } catch {
          // Skip unreadable individual asset files
        }
      }
    }
  }
}

async function writeWebNoteFile(
  root: FileSystemDirectoryHandle,
  note: Pick<NoteFile, 'name' | 'path' | 'content'>
): Promise<boolean> {
  try {
    const dir = await getTargetWebSubdir(root, note.path || '/', true);
    if (!dir) return false;
    const fileHandle = await dir.getFileHandle(note.name, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(note.content);
    await writable.close();
    return true;
  } catch (err) {
    console.warn('Web directory write error:', err);
    return false;
  }
}

async function deleteWebNoteFile(
  root: FileSystemDirectoryHandle,
  note: Pick<NoteFile, 'name' | 'path'>
): Promise<boolean> {
  try {
    const dir = await getTargetWebSubdir(root, note.path || '/', false);
    if (!dir) return true;
    await dir.removeEntry(note.name);
    return true;
  } catch (err: unknown) {
    if (getErrorName(err) === 'NotFoundError') return true;
    console.warn('Web directory delete error:', err);
    return false;
  }
}

function buildStableNoteId(path: string, name: string): string {
  const rel = formatNoteRelativePath(path, name).toLowerCase();
  return `disk-${rel.replace(/[^a-z0-9._/-]/g, '_')}`;
}

function normalizeHiddenSubpath(subPath: string): string[] {
  const parts = (subPath || 'snapshots')
    .replace(/\\/g, '/')
    .split('/')
    .map((p) => p.trim())
    .filter((p) => Boolean(p) && p !== '.' && p !== '..');
  if (parts.length === 0 || parts[0] !== '.yapto') {
    parts.unshift('.yapto');
  }
  return parts;
}

async function getHiddenWebSubdir(
  root: FileSystemDirectoryHandle,
  subPath: string,
  create: boolean
): Promise<FileSystemDirectoryHandle | null> {
  const segs = normalizeHiddenSubpath(subPath);
  let current = root;
  for (const seg of segs) {
    try {
      current = await current.getDirectoryHandle(seg, { create });
    } catch {
      return null;
    }
  }
  return current;
}

async function scanWebAssetsRecursive(
  dirHandle: FileSystemDirectoryHandle,
  currentFolderPath: string,
  depth: number,
  outAssets: WorkspaceAssetRecord[]
): Promise<void> {
  if (depth > MAX_TRAVERSAL_DEPTH) return;
  const entries = (
    dirHandle as unknown as {
      values: () => AsyncIterable<FileSystemFileHandle | FileSystemDirectoryHandle>;
    }
  ).values();

  for await (const entry of entries) {
    if (entry.kind === 'directory') {
      if (shouldSkipDirectoryName(entry.name)) continue;
      const nextFolder =
        currentFolderPath === '/' ? `/${entry.name}` : `${currentFolderPath}/${entry.name}`;
      await scanWebAssetsRecursive(
        entry as FileSystemDirectoryHandle,
        nextFolder,
        depth + 1,
        outAssets
      );
    } else if (entry.kind === 'file') {
      if (isSupportedTextFile(entry.name) || !isSupportedAssetFile(entry.name)) continue;
      try {
        const file = await (entry as FileSystemFileHandle).getFile();
        if (file.size > MAX_ASSET_BYTES) continue;
        outAssets.push({
          name: entry.name,
          path: currentFolderPath,
          size: file.size,
          mimeType: inferAssetMimeType(entry.name, file.type),
          modifiedAt: file.lastModified || Date.now(),
        });
      } catch {
        // Skip unreadable individual asset files
      }
    }
  }
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType || 'application/octet-stream' });
}

function clearAssetObjectUrlCache(): void {
  assetObjectUrlCache.forEach((entry) => {
    try {
      URL.revokeObjectURL(entry.url);
    } catch {
      // Ignore revoke errors
    }
  });
  assetObjectUrlCache.clear();
}

export const directoryStorageService = {
  async getWorkspaceStatus(): Promise<WorkspaceDirectoryState> {
    if (isNativeAndroidApp()) {
      const info = await getNativeSafFolderInfo();
      if (!info.configured) {
        return {
          status: 'unconfigured',
          backend: 'saf',
          folderLabel: '',
        };
      }
      if (!info.accessible) {
        return {
          status: 'needs-permission',
          backend: 'saf',
          folderLabel: info.folderLabel || 'Android Notebook Folder',
        };
      }
      return {
        status: 'ready',
        backend: 'saf',
        folderLabel: info.folderLabel || 'Android Notebook Folder',
      };
    }

    if (memorySessionActive) {
      return {
        status: 'memory',
        backend: 'memory',
        folderLabel: 'Temporary Memory (Zero AppData)',
      };
    }

    if (!isWebDirectoryPickerSupported()) {
      return {
        status: 'unsupported',
        backend: null,
        folderLabel: '',
      };
    }

    const stored = await loadStoredWebHandle();
    if (!stored) {
      return {
        status: 'unconfigured',
        backend: 'fsa',
        folderLabel: '',
      };
    }

    cachedWebHandle = stored.handle;
    const perm = await queryHandlePermission(stored.handle);
    if (perm === 'granted') {
      return {
        status: 'ready',
        backend: 'fsa',
        folderLabel: stored.handle.name || stored.label || 'Notebook Folder',
      };
    }

    return {
      status: 'needs-permission',
      backend: 'fsa',
      folderLabel: stored.handle.name || stored.label || 'Notebook Folder',
    };
  },

  async pickDirectory(): Promise<{ backend: DirectoryBackend; folderLabel: string } | null> {
    if (isNativeAndroidApp()) {
      const picked = await pickNativeSafFolder();
      if (!picked.ok || picked.cancelled || !picked.treeUri) {
        return null;
      }
      memorySessionActive = false;
      return {
        backend: 'saf',
        folderLabel: picked.folderLabel || 'Selected Folder',
      };
    }

    if (!isWebDirectoryPickerSupported()) {
      throw new Error(
        'This browser does not support folder selection (File System Access API). Use Chromium or open in a standalone tab.'
      );
    }

    const picker = (
      window as unknown as {
        showDirectoryPicker: (opts?: {
          id?: string;
          mode?: 'read' | 'readwrite';
        }) => Promise<FileSystemDirectoryHandle>;
      }
    ).showDirectoryPicker;

    try {
      const handle = await picker({ id: 'yapto-notebook', mode: 'readwrite' });
      const perm = await queryHandlePermission(handle);
      if (perm !== 'granted') {
        const req = await requestHandlePermission(handle);
        if (req !== 'granted') {
          throw new Error('Read/write permission for the selected folder was not granted.');
        }
      }
      memorySessionActive = false;
      await saveStoredWebHandle(handle);
      return {
        backend: 'fsa',
        folderLabel: handle.name || 'Notebook Folder',
      };
    } catch (err: unknown) {
      const name = getErrorName(err);
      if (name === 'AbortError') {
        return null;
      }
      if (name === 'SecurityError') {
        throw withErrorName(
          'Browser blocked folder picker inside this embedded frame. Open YAPTO in a standalone tab to choose a local folder.',
          'EmbeddedFrameSecurityError'
        );
      }
      throw err;
    }
  },

  async requestStoredPermission(): Promise<{
    granted: boolean;
    cancelled?: boolean;
    folderLabel?: string;
  }> {
    if (isNativeAndroidApp()) {
      const picked = await this.pickDirectory();
      if (!picked) return { granted: false, cancelled: true };
      return { granted: true, folderLabel: picked.folderLabel };
    }

    const handle = await getActiveWebHandle(false);
    if (!handle) {
      return { granted: false };
    }
    const status = await requestHandlePermission(handle);
    if (status === 'granted') {
      memorySessionActive = false;
      return { granted: true, folderLabel: handle.name || 'Notebook Folder' };
    }
    return { granted: false };
  },

  enableMemorySession(): WorkspaceDirectoryState {
    memorySessionActive = true;
    return {
      status: 'memory',
      backend: 'memory',
      folderLabel: 'Temporary Memory (Zero AppData)',
    };
  },

  async clearDirectory(): Promise<void> {
    memorySessionActive = false;
    memoryHiddenFiles.clear();
    memoryAssetFiles.clear();
    clearAssetObjectUrlCache();
    if (isNativeAndroidApp()) {
      await clearNativeSafFolder();
    } else {
      await deleteStoredWebHandle();
    }
  },

  async readAllNotes(): Promise<{ notes: NoteFile[]; folderLabel: string }> {
    if (isNativeAndroidApp()) {
      const pulled = await pullNotesFromNativeSafFolder();
      const mapped: NoteFile[] = pulled.files.map((file) => {
        const cleanPath = normalizeFolderPath(file.path || '/');
        const lowerName = file.name.toLowerCase();
        return {
          id: buildStableNoteId(cleanPath, file.name),
          name: file.name,
          path: cleanPath,
          content: file.content,
          createdAt: file.modifiedAt || Date.now(),
          modifiedAt: file.modifiedAt || Date.now(),
          isTodo: lowerName === 'todo.txt',
          isQuickNote: lowerName === 'daily-notes.md',
          isDiskFile: true,
          syncStatus: 'synced',
        };
      });
      return {
        notes: mapped,
        folderLabel: pulled.folderLabel || 'Android Notebook Folder',
      };
    }

    if (memorySessionActive) {
      return {
        notes: [],
        folderLabel: 'Temporary Memory (Zero AppData)',
      };
    }

    const handle = await getActiveWebHandle(true);
    if (!handle) {
      throw new Error('No accessible notebook folder configured.');
    }

    const scanned: NoteFile[] = [];
    await scanWebDirectoryRecursive(handle, '/', 0, scanned);
    scanned.sort((a, b) => b.modifiedAt - a.modifiedAt);
    return {
      notes: scanned.map((n) => ({
        ...n,
        id: buildStableNoteId(n.path, n.name),
      })),
      folderLabel: handle.name || 'Notebook Folder',
    };
  },

  async writeNote(note: Pick<NoteFile, 'name' | 'path' | 'content'>): Promise<boolean> {
    if (isNativeAndroidApp()) {
      return writeSingleNoteToNativeSafFolder({
        ...note,
        id: buildStableNoteId(note.path, note.name),
        createdAt: Date.now(),
        modifiedAt: Date.now(),
      });
    }
    if (memorySessionActive) return true;
    const handle = await getActiveWebHandle(true);
    if (!handle) return false;
    return writeWebNoteFile(handle, note);
  },

  async writeAllNotes(notes: NoteFile[]): Promise<{ writtenCount: number; folderLabel: string }> {
    if (isNativeAndroidApp()) {
      const res = await pushNotesToNativeSafFolder(notes);
      return {
        writtenCount: res.writtenCount,
        folderLabel: res.folderLabel || 'Android Folder',
      };
    }
    if (memorySessionActive) {
      return { writtenCount: notes.length, folderLabel: 'Temporary Memory (Zero AppData)' };
    }
    const handle = await getActiveWebHandle(true);
    if (!handle) {
      throw new Error('No accessible notebook folder configured.');
    }
    let writtenCount = 0;
    for (const note of notes) {
      const ok = await writeWebNoteFile(handle, note);
      if (ok) writtenCount++;
    }
    return {
      writtenCount,
      folderLabel: handle.name || 'Notebook Folder',
    };
  },

  async deleteNote(note: Pick<NoteFile, 'name' | 'path'>): Promise<boolean> {
    if (isNativeAndroidApp()) {
      return deleteNoteFromNativeSafFolder(note);
    }
    if (memorySessionActive) return true;
    const handle = await getActiveWebHandle(true);
    if (!handle) return false;
    return deleteWebNoteFile(handle, note);
  },

  async moveOrRenameNote(
    oldNote: Pick<NoteFile, 'name' | 'path'>,
    newNote: Pick<NoteFile, 'name' | 'path' | 'content'>
  ): Promise<boolean> {
    if (isNativeAndroidApp()) {
      return moveOrRenameNoteInNativeSafFolder(oldNote, newNote);
    }
    if (memorySessionActive) return true;
    const handle = await getActiveWebHandle(true);
    if (!handle) return false;

    const wrote = await writeWebNoteFile(handle, newNote);
    if (!wrote) return false;

    const oldRel = formatNoteRelativePath(oldNote.path, oldNote.name).toLowerCase();
    const newRel = formatNoteRelativePath(newNote.path, newNote.name).toLowerCase();
    if (oldRel !== newRel) {
      await deleteWebNoteFile(handle, oldNote);
    }
    return true;
  },

  async initializeStarterNotesIfEmpty(
    existingNotes: NoteFile[]
  ): Promise<{ notes: NoteFile[]; initializedStarterNotes: boolean }> {
    if (existingNotes.length > 0) {
      return { notes: existingNotes, initializedStarterNotes: false };
    }
    const [{ createInitialNotes }, { default: quickStartContent }, { default: roadmapContent }] =
      await Promise.all([
        import('../utils/defaultNotes'),
        import('../../Quick-Start.md?raw'),
        import('../../Projects/Roadmap.md?raw'),
      ]);
    const starters = createInitialNotes({ quickStartContent, roadmapContent }).map((n) => ({
      ...n,
      id: buildStableNoteId(n.path, n.name),
      isDiskFile: true,
    }));
    await this.writeAllNotes(starters);
    return { notes: starters, initializedStarterNotes: true };
  },

  async tryLoadReadyWorkspace(): Promise<{
    state: WorkspaceDirectoryState;
    notes: NoteFile[];
    assets: WorkspaceAssetRecord[];
    initializedStarterNotes: boolean;
  }> {
    if (isNativeAndroidApp()) {
      const payload = await loadWorkspaceFromNativeSafFolder();
      if (!payload.configured) {
        return {
          state: { status: 'unconfigured', backend: 'saf', folderLabel: '' },
          notes: [],
          assets: [],
          initializedStarterNotes: false,
        };
      }
      if (!payload.accessible) {
        return {
          state: {
            status: 'needs-permission',
            backend: 'saf',
            folderLabel: payload.folderLabel || 'Android Notebook Folder',
          },
          notes: [],
          assets: [],
          initializedStarterNotes: false,
        };
      }

      const mapped: NoteFile[] = (payload.files || []).map((file) => {
        const cleanPath = normalizeFolderPath(file.path || '/');
        const lowerName = file.name.toLowerCase();
        return {
          id: buildStableNoteId(cleanPath, file.name),
          name: file.name,
          path: cleanPath,
          content: file.content,
          createdAt: file.modifiedAt || Date.now(),
          modifiedAt: file.modifiedAt || Date.now(),
          isTodo: lowerName === 'todo.txt',
          isQuickNote: lowerName === 'daily-notes.md',
          isDiskFile: true,
          syncStatus: 'synced',
        };
      });
      const { notes, initializedStarterNotes } = await this.initializeStarterNotesIfEmpty(mapped);
      return {
        state: {
          status: 'ready',
          backend: 'saf',
          folderLabel: payload.folderLabel || 'Android Notebook Folder',
        },
        notes,
        assets: Array.isArray(payload.assets) ? payload.assets : [],
        initializedStarterNotes,
      };
    }

    const state = await this.getWorkspaceStatus();
    if (state.status !== 'ready' && state.status !== 'memory') {
      return { state, notes: [], assets: [], initializedStarterNotes: false };
    }

    if (state.status === 'memory') {
      const [{ createInitialNotes }, { default: quickStartContent }, { default: roadmapContent }] =
        await Promise.all([
          import('../utils/defaultNotes'),
          import('../../Quick-Start.md?raw'),
          import('../../Projects/Roadmap.md?raw'),
        ]);
      const starters = createInitialNotes({ quickStartContent, roadmapContent }).map((n) => ({
        ...n,
        id: buildStableNoteId(n.path, n.name),
        isDiskFile: false,
      }));
      return {
        state,
        notes: starters,
        assets: [],
        initializedStarterNotes: true,
      };
    }

    const handle = await getActiveWebHandle(true);
    if (!handle) {
      return {
        state: {
          status: 'needs-permission',
          backend: 'fsa',
          folderLabel: state.folderLabel || 'Notebook Folder',
        },
        notes: [],
        assets: [],
        initializedStarterNotes: false,
      };
    }

    const scanned: NoteFile[] = [];
    const scannedAssets: WorkspaceAssetRecord[] = [];
    await scanWebDirectoryRecursive(handle, '/', 0, scanned, scannedAssets);
    scanned.sort((a, b) => b.modifiedAt - a.modifiedAt);
    const normalizedDiskNotes = scanned.map((n) => ({
      ...n,
      id: buildStableNoteId(n.path, n.name),
    }));
    scannedAssets.sort((a, b) => a.path.localeCompare(b.path) || a.name.localeCompare(b.name));

    const { notes, initializedStarterNotes } =
      await this.initializeStarterNotesIfEmpty(normalizedDiskNotes);
    return {
      state: {
        ...state,
        folderLabel: handle.name || state.folderLabel,
      },
      notes,
      assets: scannedAssets,
      initializedStarterNotes,
    };
  },

  async updateNoteFileDirectlyOnDisk(
    targetRelativePath: string,
    updater: (existingContent: string) => string
  ): Promise<boolean> {
    if (isNativeAndroidApp() || memorySessionActive) return false;
    const handle = await getActiveWebHandle(true);
    if (!handle) return false;

    const { path, name } = parsePathAndName(targetRelativePath);
    const dir = await getTargetWebSubdir(handle, path, true);
    if (!dir) return false;

    let existingContent = '';
    try {
      const fileHandle = await dir.getFileHandle(name, { create: false });
      const file = await fileHandle.getFile();
      existingContent = await file.text();
    } catch {
      existingContent = '';
    }

    const nextContent = updater(existingContent);
    return writeWebNoteFile(handle, {
      name,
      path,
      content: nextContent,
    });
  },

  async readHiddenJsonFile<T>(subPath: string, fileName: string): Promise<T | null> {
    const cleanName = fileName.replace(/[\\/]/g, '').trim();
    if (!cleanName) return null;

    if (isNativeAndroidApp()) {
      const raw = await readNativeHiddenFile(subPath, cleanName);
      if (!raw) return null;
      try {
        return JSON.parse(raw) as T;
      } catch {
        return null;
      }
    }

    if (memorySessionActive) {
      const key = `${normalizeHiddenSubpath(subPath).join('/')}/${cleanName}`;
      const hit = memoryHiddenFiles.get(key);
      if (!hit) return null;
      try {
        return JSON.parse(hit.content) as T;
      } catch {
        return null;
      }
    }

    const handle = await getActiveWebHandle(true);
    if (!handle) return null;
    try {
      const dir = await getHiddenWebSubdir(handle, subPath, false);
      if (!dir) return null;
      const fh = await dir.getFileHandle(cleanName, { create: false });
      const file = await fh.getFile();
      const text = await file.text();
      return JSON.parse(text) as T;
    } catch {
      return null;
    }
  },

  async writeHiddenJsonFile(subPath: string, fileName: string, data: unknown): Promise<boolean> {
    const cleanName = fileName.replace(/[\\/]/g, '').trim();
    if (!cleanName) return false;
    const serialized = JSON.stringify(data, null, 2);

    if (isNativeAndroidApp()) {
      return writeNativeHiddenFile(subPath, cleanName, serialized);
    }

    if (memorySessionActive) {
      const key = `${normalizeHiddenSubpath(subPath).join('/')}/${cleanName}`;
      memoryHiddenFiles.set(key, { content: serialized, modifiedAt: Date.now() });
      return true;
    }

    const handle = await getActiveWebHandle(true);
    if (!handle) return false;
    try {
      const dir = await getHiddenWebSubdir(handle, subPath, true);
      if (!dir) return false;
      const fh = await dir.getFileHandle(cleanName, { create: true });
      const writable = await fh.createWritable();
      await writable.write(serialized);
      await writable.close();
      return true;
    } catch {
      return false;
    }
  },

  async listHiddenJsonFiles(subPath: string): Promise<HiddenWorkspaceFileEntry[]> {
    if (isNativeAndroidApp()) {
      return listNativeHiddenFiles(subPath);
    }

    if (memorySessionActive) {
      const prefix = `${normalizeHiddenSubpath(subPath).join('/')}/`;
      const out: HiddenWorkspaceFileEntry[] = [];
      memoryHiddenFiles.forEach((val, key) => {
        if (key.startsWith(prefix)) {
          out.push({
            name: key.slice(prefix.length),
            size: val.content.length,
            modifiedAt: val.modifiedAt,
          });
        }
      });
      return out;
    }

    const handle = await getActiveWebHandle(true);
    if (!handle) return [];
    const dir = await getHiddenWebSubdir(handle, subPath, false);
    if (!dir) return [];
    const out: HiddenWorkspaceFileEntry[] = [];
    const entries = (
      dir as unknown as {
        values: () => AsyncIterable<FileSystemFileHandle | FileSystemDirectoryHandle>;
      }
    ).values();
    for await (const entry of entries) {
      if (entry.kind === 'file') {
        try {
          const file = await (entry as FileSystemFileHandle).getFile();
          out.push({
            name: entry.name,
            size: file.size,
            modifiedAt: file.lastModified || Date.now(),
          });
        } catch {
          // Skip unreadable hidden file
        }
      }
    }
    return out;
  },

  async deleteHiddenJsonFile(subPath: string, fileName: string): Promise<boolean> {
    const cleanName = fileName.replace(/[\\/]/g, '').trim();
    if (!cleanName) return false;

    if (isNativeAndroidApp()) {
      return deleteNativeHiddenFile(subPath, cleanName);
    }

    if (memorySessionActive) {
      const key = `${normalizeHiddenSubpath(subPath).join('/')}/${cleanName}`;
      memoryHiddenFiles.delete(key);
      return true;
    }

    const handle = await getActiveWebHandle(true);
    if (!handle) return false;
    try {
      const dir = await getHiddenWebSubdir(handle, subPath, false);
      if (!dir) return true;
      await dir.removeEntry(cleanName);
      return true;
    } catch (err: unknown) {
      return getErrorName(err) === 'NotFoundError';
    }
  },

  async listWorkspaceAssets(): Promise<WorkspaceAssetRecord[]> {
    if (isNativeAndroidApp()) {
      return listNativeWorkspaceAssets();
    }

    if (memorySessionActive) {
      return Array.from(memoryAssetFiles.values()).map((a) => ({
        name: a.name,
        path: a.path,
        size: a.blob.size,
        mimeType: a.mimeType,
        modifiedAt: a.modifiedAt,
      }));
    }

    const handle = await getActiveWebHandle(true);
    if (!handle) return [];
    const out: WorkspaceAssetRecord[] = [];
    await scanWebAssetsRecursive(handle, '/', 0, out);
    out.sort((a, b) => a.path.localeCompare(b.path) || a.name.localeCompare(b.name));
    return out;
  },

  async resolveAssetObjectUrl(
    relativePath: string
  ): Promise<{ url: string; mimeType: string; name: string } | null> {
    const normalizedRel = formatNoteRelativePath(
      ...(() => {
        const parsed = parsePathAndName(relativePath);
        return [parsed.path, parsed.name] as const;
      })()
    );
    const cacheKey = normalizedRel.toLowerCase();
    const cached = getCachedAssetObjectUrl(cacheKey);
    if (cached) return cached;

    const { path, name } = parsePathAndName(normalizedRel);
    if (!name) return null;

    if (isNativeAndroidApp()) {
      const payload = await readNativeWorkspaceAssetBase64(path, name);
      if (!payload) return null;
      const blob = base64ToBlob(payload.base64, payload.mimeType);
      const url = URL.createObjectURL(blob);
      const entry = { url, mimeType: payload.mimeType, name };
      setCachedAssetObjectUrl(cacheKey, entry);
      return entry;
    }

    if (memorySessionActive) {
      const mem = memoryAssetFiles.get(cacheKey);
      if (!mem) return null;
      const url = URL.createObjectURL(mem.blob);
      const entry = { url, mimeType: mem.mimeType, name: mem.name };
      setCachedAssetObjectUrl(cacheKey, entry);
      return entry;
    }

    const handle = await getActiveWebHandle(true);
    if (!handle) return null;
    try {
      const dir = await getTargetWebSubdir(handle, path, false);
      if (!dir) return null;
      const fh = await dir.getFileHandle(name, { create: false });
      const file = await fh.getFile();
      if (file.size > MAX_ASSET_BYTES) return null;
      const url = URL.createObjectURL(file);
      const entry = {
        url,
        mimeType: inferAssetMimeType(name, file.type),
        name,
      };
      setCachedAssetObjectUrl(cacheKey, entry);
      return entry;
    } catch {
      return null;
    }
  },

  invalidateAssetCache(relativePath?: string): void {
    if (!relativePath) {
      clearAssetObjectUrlCache();
      return;
    }
    const { path, name } = parsePathAndName(relativePath);
    const key = formatNoteRelativePath(path, name).toLowerCase();
    const hit = assetObjectUrlCache.get(key);
    if (hit) {
      try {
        URL.revokeObjectURL(hit.url);
      } catch {
        // Ignore revoke errors
      }
      assetObjectUrlCache.delete(key);
    }
  },

  async saveWorkspaceAssetFile(
    targetFolder: string,
    file: File,
    overrideFileName?: string
  ): Promise<{ asset: WorkspaceAssetRecord; relativePath: string } | null> {
    if (!file || file.size > MAX_ASSET_BYTES) return null;
    const normalizedFolder = normalizeFolderPath(targetFolder || '/assets');
    const safeName = (overrideFileName || file.name || `asset-${Date.now()}`)
      .trim()
      .replace(/[/\\:*?"<>|]+/g, '-');
    if (!safeName) return null;

    const mimeType = inferAssetMimeType(safeName, file.type);
    const relativePath = formatNoteRelativePath(normalizedFolder, safeName);
    this.invalidateAssetCache(relativePath);

    if (isNativeAndroidApp()) {
      const buf = await file.arrayBuffer();
      const base64 = arrayBufferToBase64(buf);
      const ok = await writeNativeWorkspaceAssetBase64({
        path: normalizedFolder,
        name: safeName,
        base64,
        mimeType,
      });
      if (!ok) return null;
      return {
        relativePath,
        asset: {
          name: safeName,
          path: normalizedFolder,
          size: file.size,
          mimeType,
          modifiedAt: Date.now(),
        },
      };
    }

    if (memorySessionActive) {
      memoryAssetFiles.set(relativePath.toLowerCase(), {
        name: safeName,
        path: normalizedFolder,
        blob: file,
        mimeType,
        modifiedAt: Date.now(),
      });
      return {
        relativePath,
        asset: {
          name: safeName,
          path: normalizedFolder,
          size: file.size,
          mimeType,
          modifiedAt: Date.now(),
        },
      };
    }

    const handle = await getActiveWebHandle(true);
    if (!handle) return null;
    try {
      const dir = await getTargetWebSubdir(handle, normalizedFolder, true);
      if (!dir) return null;
      const fh = await dir.getFileHandle(safeName, { create: true });
      const writable = await fh.createWritable();
      await writable.write(file);
      await writable.close();
      return {
        relativePath,
        asset: {
          name: safeName,
          path: normalizedFolder,
          size: file.size,
          mimeType,
          modifiedAt: Date.now(),
        },
      };
    } catch {
      return null;
    }
  },

  async readPortableWorkspaceSettings(): Promise<PortableWorkspaceSettingsFile | null> {
    return this.readHiddenJsonFile<PortableWorkspaceSettingsFile>(
      WORKSPACE_SETTINGS_HIDDEN_SUBPATH,
      WORKSPACE_SETTINGS_FILE_NAME
    );
  },

  async writePortableWorkspaceSettings(payload: PortableWorkspaceSettingsFile): Promise<boolean> {
    return this.writeHiddenJsonFile(
      WORKSPACE_SETTINGS_HIDDEN_SUBPATH,
      WORKSPACE_SETTINGS_FILE_NAME,
      payload
    );
  },
};
