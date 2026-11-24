import { AppSettings, NoteFile } from '../types';
import { createInitialNotes } from '../utils/defaultNotes';
import { formatNoteRelativePath, normalizeFolderPath, parsePathAndName } from '../utils/filePaths';
import { isNativeAndroidApp } from '../utils/nativeRuntime';
import {
  clearNativeSafFolder,
  deleteNoteFromNativeSafFolder,
  getNativeSafFolderInfo,
  moveOrRenameNoteInNativeSafFolder,
  pickNativeSafFolder,
  pullNotesFromNativeSafFolder,
  pushNotesToNativeSafFolder,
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
const SUPPORTED_NOTE_EXT = /\.(md|markdown|mdown|mkd|txt)$/i;
const MAX_TRAVERSAL_DEPTH = 6;
const MAX_NOTE_BYTES = 2 * 1024 * 1024;

let cachedWebHandle: FileSystemDirectoryHandle | null = null;
let memorySessionActive = false;

function isSupportedTextFile(filename: string): boolean {
  return SUPPORTED_NOTE_EXT.test(filename);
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

export function isWebDirectoryPickerSupported(): boolean {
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
  outNotes: NoteFile[]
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
        outNotes
      );
    } else if (entry.kind === 'file') {
      if (!isSupportedTextFile(entry.name)) continue;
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
  } catch (err: any) {
    if (err?.name === 'NotFoundError') return true;
    console.warn('Web directory delete error:', err);
    return false;
  }
}

function buildStableNoteId(path: string, name: string): string {
  const rel = formatNoteRelativePath(path, name).toLowerCase();
  return `disk-${rel.replace(/[^a-z0-9._/-]/g, '_')}`;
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
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        return null;
      }
      if (err?.name === 'SecurityError') {
        const wrapped = new Error(
          'Browser blocked folder picker inside this embedded frame. Open YAPTO in a standalone tab to choose a local folder.'
        );
        (wrapped as any).name = 'EmbeddedFrameSecurityError';
        throw wrapped;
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
    const starters = createInitialNotes().map((n) => ({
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
    initializedStarterNotes: boolean;
  }> {
    const state = await this.getWorkspaceStatus();
    if (state.status !== 'ready' && state.status !== 'memory') {
      return { state, notes: [], initializedStarterNotes: false };
    }

    if (state.status === 'memory') {
      const starters = createInitialNotes().map((n) => ({
        ...n,
        id: buildStableNoteId(n.path, n.name),
        isDiskFile: false,
      }));
      return {
        state,
        notes: starters,
        initializedStarterNotes: true,
      };
    }

    const { notes: diskNotes, folderLabel } = await this.readAllNotes();
    const { notes, initializedStarterNotes } = await this.initializeStarterNotesIfEmpty(diskNotes);
    return {
      state: {
        ...state,
        folderLabel: folderLabel || state.folderLabel,
      },
      notes,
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
};
