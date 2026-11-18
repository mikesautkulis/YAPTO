import JSZip from 'jszip';
import { NoteFile } from '../types';
import { formatNoteRelativePath, normalizeFolderPath, parsePathAndName } from './filePaths';
import { createInitialNotes } from './defaultNotes';

export interface ParsedBackupPreview {
  sourceFormat: 'zip' | 'json';
  fileName: string;
  notes: NoteFile[];
  folders: string[];
  existingMatches: number;
  skippedFiles: string[];
}

export type BackupRestoreMode = 'merge' | 'replace';

const SUPPORTED_TEXT_EXT = /\.(md|markdown|mdown|mkd|txt)$/i;

function makeNoteKey(path: string | undefined, name: string): string {
  return `${normalizeFolderPath(path)}::${name.trim().toLowerCase()}`;
}

function normalizeImportedNote(
  raw: Partial<NoteFile> & { name: string; content: string },
  fallbackTime: number,
  index: number
): NoteFile {
  const parsedNameAndPath = parsePathAndName(raw.name);
  const path = raw.path !== undefined ? normalizeFolderPath(raw.path) : parsedNameAndPath.path;
  const name =
    raw.path !== undefined
      ? raw.name.trim().split('/').pop() || parsedNameAndPath.name
      : parsedNameAndPath.name;
  const lower = name.toLowerCase();

  return {
    id:
      typeof raw.id === 'string' && raw.id.trim()
        ? raw.id.trim()
        : `restore-${fallbackTime}-${index}`,
    name: lower === 'daily-notes.md' ? 'daily-notes.md' : name,
    path,
    content: raw.content,
    modifiedAt:
      typeof raw.modifiedAt === 'number' && !isNaN(raw.modifiedAt) ? raw.modifiedAt : fallbackTime,
    createdAt:
      typeof raw.createdAt === 'number' && !isNaN(raw.createdAt) ? raw.createdAt : fallbackTime,
    isTodo: raw.isTodo ?? lower === 'todo.txt',
    isQuickNote: raw.isQuickNote ?? lower === 'daily-notes.md',
    isBookmarked: Boolean(raw.isBookmarked),
    tags: Array.isArray(raw.tags)
      ? raw.tags.filter((t): t is string => typeof t === 'string')
      : undefined,
    syncStatus: 'modified',
    remoteIdGoogle: typeof raw.remoteIdGoogle === 'string' ? raw.remoteIdGoogle : undefined,
    remoteIdDropbox: typeof raw.remoteIdDropbox === 'string' ? raw.remoteIdDropbox : undefined,
    isDiskFile: Boolean(raw.isDiskFile),
  };
}

/**
 * Parses a `.zip` or `.json` backup blob/file into normalized notes with conflict counts.
 */
export async function parseBackupFile(
  file: Pick<File, 'name' | 'text' | 'arrayBuffer'>,
  existingNotes: NoteFile[]
): Promise<ParsedBackupPreview> {
  const lowerName = file.name.toLowerCase();
  const existingKeys = new Set(existingNotes.map((n) => makeNoteKey(n.path, n.name)));
  const now = Date.now();
  const parsedNotes: NoteFile[] = [];
  const skippedFiles: string[] = [];

  if (lowerName.endsWith('.json')) {
    const rawText = await file.text();
    let decoded: unknown;
    try {
      decoded = JSON.parse(rawText);
    } catch {
      throw new Error('The selected .json file is not valid JSON.');
    }

    const rawList: unknown[] | null = Array.isArray(decoded)
      ? decoded
      : decoded &&
          typeof decoded === 'object' &&
          Array.isArray((decoded as { notes?: unknown[] }).notes)
        ? (decoded as { notes: unknown[] }).notes
        : null;

    if (!rawList) {
      throw new Error(
        'JSON backup must contain an array of notes or a { notes: [...] } backup object.'
      );
    }

    rawList.forEach((item, idx) => {
      if (
        item &&
        typeof item === 'object' &&
        typeof (item as NoteFile).name === 'string' &&
        (item as NoteFile).name.trim().length > 0 &&
        typeof (item as NoteFile).content === 'string'
      ) {
        parsedNotes.push(normalizeImportedNote(item as NoteFile, now, idx));
      } else {
        skippedFiles.push(`Entry #${idx + 1} (missing name or content)`);
      }
    });

    if (parsedNotes.length === 0) {
      throw new Error('No valid notes were found inside this JSON backup.');
    }

    const deduped = deduplicateParsedNotes(parsedNotes);
    const folders = Array.from(new Set(deduped.map((n) => normalizeFolderPath(n.path)))).sort();
    const existingMatches = deduped.filter((n) =>
      existingKeys.has(makeNoteKey(n.path, n.name))
    ).length;

    return {
      sourceFormat: 'json',
      fileName: file.name,
      notes: deduped,
      folders,
      existingMatches,
      skippedFiles,
    };
  }

  if (lowerName.endsWith('.zip')) {
    const buffer = await file.arrayBuffer();
    let zip: JSZip;
    try {
      zip = await JSZip.loadAsync(buffer);
    } catch {
      throw new Error(
        'Could not open the selected .zip archive. Make sure it is a valid ZIP file.'
      );
    }

    const entries = Object.values(zip.files);
    let idx = 0;
    for (const entry of entries) {
      if (entry.dir) continue;
      const entryName = entry.name.replace(/\\/g, '/');
      if (
        entryName.startsWith('__MACOSX/') ||
        entryName.split('/').some((seg) => seg === '.DS_Store' || seg.startsWith('._'))
      ) {
        continue;
      }

      if (!SUPPORTED_TEXT_EXT.test(entryName)) {
        skippedFiles.push(entryName);
        continue;
      }

      const content = await entry.async('string');
      const { path, name } = parsePathAndName(entryName);
      const modifiedAt = entry.date ? entry.date.getTime() : now;
      parsedNotes.push(
        normalizeImportedNote(
          {
            name,
            path,
            content,
            modifiedAt,
            createdAt: modifiedAt,
          },
          now,
          idx++
        )
      );
    }

    if (parsedNotes.length === 0) {
      throw new Error('No .md or .txt notes were found inside this ZIP archive.');
    }

    const deduped = deduplicateParsedNotes(parsedNotes);
    const folders = Array.from(new Set(deduped.map((n) => normalizeFolderPath(n.path)))).sort();
    const existingMatches = deduped.filter((n) =>
      existingKeys.has(makeNoteKey(n.path, n.name))
    ).length;

    return {
      sourceFormat: 'zip',
      fileName: file.name,
      notes: deduped,
      folders,
      existingMatches,
      skippedFiles,
    };
  }

  throw new Error('Unsupported backup file type. Please choose a .zip or .json backup.');
}

function deduplicateParsedNotes(notes: NoteFile[]): NoteFile[] {
  const byKey = new Map<string, NoteFile>();
  for (const n of notes) {
    byKey.set(makeNoteKey(n.path, n.name), n);
  }
  return Array.from(byKey.values());
}

/**
 * Applies a parsed backup onto the workspace notes either via merge (add/overwrite matching paths)
 * or full replacement (always ensuring canonical Welcome.md if omitted).
 */
export function applyBackupRestore(
  existingNotes: NoteFile[],
  importedNotes: NoteFile[],
  mode: BackupRestoreMode
): {
  nextNotes: NoteFile[];
  addedCount: number;
  updatedCount: number;
  summaryText: string;
} {
  const now = Date.now();

  if (mode === 'replace') {
    const seenIds = new Set<string>();
    const replaced = importedNotes.map((n, idx) => {
      let id = n.id;
      if (!id || seenIds.has(id)) {
        id = `restore-${now}-${idx}`;
      }
      seenIds.add(id);
      return {
        ...n,
        id,
        path: normalizeFolderPath(n.path),
      };
    });

    if (!replaced.some((n) => n.name === 'Welcome.md' || n.id === 'note-welcome')) {
      const welcome = createInitialNotes().find((n) => n.id === 'note-welcome');
      if (welcome) replaced.push(welcome);
    }

    return {
      nextNotes: replaced,
      addedCount: importedNotes.length,
      updatedCount: 0,
      summaryText: `Replaced workspace with ${importedNotes.length} restored ${importedNotes.length === 1 ? 'note' : 'notes'}`,
    };
  }

  // Merge mode
  const next = existingNotes.map((n) => ({ ...n }));
  const keyToIndex = new Map<string, number>();
  const usedIds = new Set<string>();
  next.forEach((n, idx) => {
    keyToIndex.set(makeNoteKey(n.path, n.name), idx);
    usedIds.add(n.id);
  });

  let addedCount = 0;
  let updatedCount = 0;

  importedNotes.forEach((imp, idx) => {
    const key = makeNoteKey(imp.path, imp.name);
    const existingIdx = keyToIndex.get(key);
    if (existingIdx !== undefined) {
      const cur = next[existingIdx];
      next[existingIdx] = {
        ...cur,
        content: imp.content,
        modifiedAt: imp.modifiedAt || now,
        isTodo: imp.isTodo ?? cur.isTodo,
        isQuickNote: imp.isQuickNote ?? cur.isQuickNote,
        isBookmarked: imp.isBookmarked ?? cur.isBookmarked,
        tags: imp.tags || cur.tags,
        syncStatus: 'modified',
      };
      updatedCount++;
    } else {
      let nextId = imp.id;
      if (!nextId || usedIds.has(nextId)) {
        nextId = `restore-${now}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
      }
      usedIds.add(nextId);
      const created: NoteFile = {
        ...imp,
        id: nextId,
        path: normalizeFolderPath(imp.path),
        syncStatus: 'modified',
      };
      keyToIndex.set(key, next.length);
      next.push(created);
      addedCount++;
    }
  });

  const parts: string[] = [];
  if (addedCount > 0) parts.push(`${addedCount} added`);
  if (updatedCount > 0) parts.push(`${updatedCount} updated`);
  return {
    nextNotes: next,
    addedCount,
    updatedCount,
    summaryText: `Backup merged (${parts.join(', ') || 'no changes'})`,
  };
}

export function formatBackupFoldersPreview(folders: string[]): string {
  return folders.map((f) => (f === '/' ? 'Root (/)' : f)).join(', ');
}

export function describeBackupItemPath(note: Pick<NoteFile, 'path' | 'name'>): string {
  return formatNoteRelativePath(note.path, note.name);
}
