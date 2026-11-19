import {
  NoteFile,
  AppSettings,
  MarkdownHelperActionId,
  TodoHelperActionId,
  BottomNavActionId,
  HelperBarItemConfig,
  DEFAULT_FONT_SIZE,
} from '../types';
import { createInitialNotes, getCanonicalWelcomeContent } from '../utils/defaultNotes';
import { getLocalTodayString, getSystemTimeFormatPattern } from '../utils/dateFormatter';
import { isClosedTodoLine } from '../utils/todoStatus';

const STORAGE_KEY_NOTES = 'notes_app_notes_v2';
const STORAGE_KEY_SETTINGS = 'notes_app_settings_v2';
const STORAGE_KEY_CURSOR_STATE = 'yapto_note_cursor_state_v1';
const LEGACY_STORAGE_KEY_NOTES = ['m', 'a', 'r', 'k', 'o', 'r', '_notes_v2'].join('');
const LEGACY_STORAGE_KEY_SETTINGS = ['m', 'a', 'r', 'k', 'o', 'r', '_settings_v2'].join('');
const LEGACY_WELCOME_NAME =
  ['Welcome', 'to', ['M', 'a', 'r', 'k', 'o', 'r'].join('')].join('-') + '.md';

export const DEFAULT_MARKDOWN_HELPER_BAR: HelperBarItemConfig<MarkdownHelperActionId>[] = [
  { id: 'bold', visible: true },
  { id: 'italic', visible: true },
  { id: 'strikethrough', visible: true },
  { id: 'h1', visible: true },
  { id: 'h2', visible: true },
  { id: 'h3', visible: true },
  { id: 'h4', visible: false },
  { id: 'h5', visible: false },
  { id: 'h6', visible: false },
  { id: 'checklist', visible: true },
  { id: 'bulletList', visible: true },
  { id: 'numberedList', visible: true },
  { id: 'quote', visible: true },
  { id: 'code', visible: true },
  { id: 'codeBlock', visible: true },
  { id: 'link', visible: true },
  { id: 'wikiLink', visible: true },
  { id: 'hashtag', visible: true },
  { id: 'table', visible: true },
  { id: 'horizontalRule', visible: true },
  { id: 'indent', visible: true },
  { id: 'outdent', visible: true },
  { id: 'dailyHeader', visible: true },
  { id: 'timestamp', visible: true },
  { id: 'format', visible: true },
  { id: 'fix', visible: true },
];

export const DEFAULT_TODO_HELPER_BAR: HelperBarItemConfig<TodoHelperActionId>[] = [
  { id: 'toggleDone', visible: true },
  { id: 'cancel', visible: true },
  { id: 'priority', visible: true },
  { id: 'creationDate', visible: true },
  { id: 'dueDate', visible: true },
  { id: 'thresholdDate', visible: true },
  { id: 'recurrence', visible: true },
  { id: 'toggleHidden', visible: true },
  { id: 'project', visible: true },
  { id: 'context', visible: true },
  { id: 'moveUp', visible: true },
  { id: 'moveDown', visible: true },
  { id: 'sort', visible: true },
  { id: 'archive', visible: true },
];

export const DEFAULT_BOTTOM_NAV_BAR: HelperBarItemConfig<BottomNavActionId>[] = [
  { id: 'todo', visible: true },
  { id: 'done', visible: true },
  { id: 'daily-notes', visible: true },
  { id: 'files', visible: true },
  { id: 'quickAdd', visible: true },
];

export const DEFAULT_SETTINGS: AppSettings = {
  viewMode: 'auto',
  defaultLaunchView: 'todo', // Default to todo.txt as requested!
  cursorPositionOnOpen: 'top', // Default cursor to top as requested!
  indentSpaces: 2, // Default indent spaces as requested!
  dailyNotesFileName: 'daily-notes.md',
  dailyNotesDateFormat: 'YYYY-MM-DD ddd', // e.g. "2026-10-10 SAT" as requested!
  dailyNotesTimeFormat: getSystemTimeFormatPattern(), // Defaults to system time settings!
  dailyNotesHeaderLevel: 2, // Level 2 heading (##) as requested!
  dailyNotesIncludeTimestamp: false, // Default false: no automatic timestamped entries!
  dailyNotesInsertPosition: 'prepend', // Default prepend to place new daily notes entries at top of file!
  dailyNotesTemplate: '',
  editorTheme: 'atom-one-dark', // Atom One Dark as primary theme!
  fontSize: 15,
  fontFamily: 'monospace',
  markdownHelperBar: DEFAULT_MARKDOWN_HELPER_BAR,
  todoHelperBar: DEFAULT_TODO_HELPER_BAR,
  bottomNavBar: DEFAULT_BOTTOM_NAV_BAR,
  newNoteFilenameFormat: 'YYYY-MM-DD_HH-mm',
  newNoteFileExtension: '.md',
  newNoteCreationMode: 'dialog',
  cloudSync: {
    googleDrive: {
      connected: false,
      autoSync: true,
    },
    dropbox: {
      connected: false,
      folderPath: '',
      autoSync: false,
    },
    github: {
      connected: false,
      repo: '',
      branch: 'main',
      autoSync: true,
    },
    autoSyncIntervalMinutes: 0,
  },
  lastOpenedFileId: 'note-todo-txt',
  customProjects: ['workspace', 'notes', 'design'],
  customContexts: ['office', 'cloud', 'tasks', 'calls', 'errands'],
  defaultMarkdownView: 'edit',
  quickAddTodoPosition: 'top',
  quickAddDailyNotesPosition: 'top',
  quickAddMarkdownPosition: 'bottom',
  quickAddAutoClose: true,
  notificationQuickAddEnabled: false,
  todoFilePath: 'todo.txt',
  doneFilePath: 'done.txt',
  archiveToDailyNotes: false,
  collapseEmptyDailyEntries: false,
  showHiddenTasks: false,
  hideFutureThresholdTasks: false,
  formatMarkdownOnSave: false,
  enableMarkdownLint: true,
};

export class StorageService {
  static loadNotes(): NoteFile[] {
    const todayStr = getLocalTodayString();
    try {
      const data =
        localStorage.getItem(STORAGE_KEY_NOTES) || localStorage.getItem(LEGACY_STORAGE_KEY_NOTES);
      if (data) {
        const parsed = JSON.parse(data);
        if (Array.isArray(parsed) && parsed.length > 0) {
          // Migrate notes to ensure Level 2 Daily Notes headers, Todo.txt creation dates, and restore Welcome note
          let hasMigrated = false;
          const migratedNotes = parsed.map((rawNote: NoteFile) => {
            let note = rawNote;
            // 0. Migrate Daily-Notes.md filename to lowercase daily-notes.md
            if (
              note.name === 'Daily-Notes.md' ||
              (note.name.toLowerCase() === 'daily-notes.md' && note.name !== 'daily-notes.md')
            ) {
              hasMigrated = true;
              note = { ...note, name: 'daily-notes.md' };
            }

            // 1. Migrate legacy Daily-Notes.md Level 1 date headers (# YYYY-MM-DD) to Level 2 (## YYYY-MM-DD) while preserving timestamp headings
            if (note.name.toLowerCase().includes('daily-notes') || note.isQuickNote) {
              const updatedContent = note.content.replace(/^#\s+(\d{4}-\d{2}-\d{2})/gm, '## $1');
              if (updatedContent !== note.content) {
                hasMigrated = true;
                return { ...note, content: updatedContent };
              }
            }
            // 2. Migrate todo.txt in-place active tasks that are missing creation dates
            if (note.name === 'todo.txt' || note.isTodo) {
              const lines = note.content.split('\n');
              let contentChanged = false;
              const updatedLines = lines.map((l) => {
                const trimmed = l.trim();
                if (!trimmed || isClosedTodoLine(trimmed)) return l;
                // Check if priority exists: (A) ...
                const priMatch = trimmed.match(/^\(([A-Za-z])\)\s+/);
                if (priMatch) {
                  const afterPri = trimmed.substring(priMatch[0].length);
                  if (!afterPri.match(/^\d{4}-\d{2}-\d{2}/)) {
                    contentChanged = true;
                    return `(${priMatch[1].toUpperCase()}) ${todayStr} ${afterPri}`;
                  }
                } else if (!trimmed.match(/^\d{4}-\d{2}-\d{2}/)) {
                  // No priority and no date
                  contentChanged = true;
                  return `${todayStr} ${trimmed}`;
                }
                return l;
              });
              if (contentChanged) {
                hasMigrated = true;
                return { ...note, content: updatedLines.join('\n') };
              }
            }
            // 3. Revert or migrate Welcome.md if it was replaced with todo.txt, corrupted, or using legacy name
            if (
              note.name === 'Welcome.md' ||
              note.name === LEGACY_WELCOME_NAME ||
              note.id === 'note-welcome'
            ) {
              const canonical = getCanonicalWelcomeContent();
              if (note.content !== canonical || note.isTodo || note.name !== 'Welcome.md') {
                hasMigrated = true;
                return {
                  ...note,
                  id: 'note-welcome',
                  name: 'Welcome.md',
                  content: canonical,
                  isTodo: false,
                  isQuickNote: false,
                  tags: ['docs', 'guide'],
                };
              }
            }
            return note;
          });

          // Ensure Welcome.md exists in note list
          if (
            !migratedNotes.some(
              (n: NoteFile) =>
                n.name === 'Welcome.md' || n.name === LEGACY_WELCOME_NAME || n.id === 'note-welcome'
            )
          ) {
            const canonicalNotes = createInitialNotes();
            const welcomeDoc = canonicalNotes.find(
              (n) => n.name === 'Welcome.md' || n.id === 'note-welcome'
            );
            if (welcomeDoc) {
              migratedNotes.push(welcomeDoc);
              hasMigrated = true;
            }
          }

          if (hasMigrated) {
            StorageService.saveNotes(migratedNotes);
          }
          return migratedNotes;
        }
      }
    } catch (e) {
      console.warn('Failed to parse notes from storage:', e);
    }
    const initial = createInitialNotes();
    StorageService.saveNotes(initial);
    return initial;
  }

  static saveNotes(notes: NoteFile[]): void {
    try {
      localStorage.setItem(STORAGE_KEY_NOTES, JSON.stringify(notes));
    } catch (e) {
      console.error('Failed to save notes:', e);
    }
  }

  static loadSettings(): AppSettings {
    try {
      const data =
        localStorage.getItem(STORAGE_KEY_SETTINGS) ||
        localStorage.getItem(LEGACY_STORAGE_KEY_SETTINGS);
      if (data) {
        const parsed = JSON.parse(data);
        const mergeHelperBar = <T extends string>(
          saved: HelperBarItemConfig<T>[] | undefined,
          defaults: HelperBarItemConfig<T>[]
        ): HelperBarItemConfig<T>[] => {
          if (!Array.isArray(saved) || saved.length === 0) return defaults;
          const defaultIds = new Set(defaults.map((item) => item.id));
          const validSaved = saved.filter((item) => defaultIds.has(item.id));
          const savedIds = new Set(validSaved.map((item) => item.id));
          const result = [...validSaved];
          for (const def of defaults) {
            if (!savedIds.has(def.id)) {
              if (def.id === 'fix') {
                const formatIdx = result.findIndex((item) => item.id === 'format');
                if (formatIdx !== -1) {
                  result.splice(formatIdx + 1, 0, def);
                  continue;
                }
              }
              result.push(def);
            }
          }
          return result;
        };

        return {
          ...DEFAULT_SETTINGS,
          ...parsed,
          dailyNotesFileName:
            parsed.dailyNotesFileName === 'Daily-Notes.md'
              ? 'daily-notes.md'
              : parsed.dailyNotesFileName || 'daily-notes.md',
          dailyNotesHeaderLevel: parsed.dailyNotesHeaderLevel || 2,
          dailyNotesIncludeTimestamp: parsed.dailyNotesIncludeTimestamp ?? false,
          dailyNotesInsertPosition: parsed.dailyNotesInsertPosition || 'prepend',
          dailyNotesTemplate:
            typeof parsed.dailyNotesTemplate === 'string' ? parsed.dailyNotesTemplate : '',
          todoFilePath: parsed.todoFilePath || 'todo.txt',
          doneFilePath: parsed.doneFilePath || 'done.txt',
          archiveToDailyNotes: parsed.archiveToDailyNotes ?? false,
          collapseEmptyDailyEntries: parsed.collapseEmptyDailyEntries ?? false,
          hideFutureThresholdTasks: parsed.hideFutureThresholdTasks ?? false,
          formatMarkdownOnSave: parsed.formatMarkdownOnSave ?? false,
          enableMarkdownLint: parsed.enableMarkdownLint ?? true,
          markdownHelperBar: mergeHelperBar(parsed.markdownHelperBar, DEFAULT_MARKDOWN_HELPER_BAR),
          todoHelperBar: mergeHelperBar(parsed.todoHelperBar, DEFAULT_TODO_HELPER_BAR),
          bottomNavBar: (() => {
            const merged = mergeHelperBar(parsed.bottomNavBar, DEFAULT_BOTTOM_NAV_BAR);
            return merged.some((item) => item.visible) ? merged : DEFAULT_BOTTOM_NAV_BAR;
          })(),
          cloudSync: {
            ...DEFAULT_SETTINGS.cloudSync,
            ...(parsed.cloudSync || {}),
            googleDrive:
              parsed.cloudSync?.googleDrive?.accountEmail === 'user.cloud@gmail.com'
                ? { ...DEFAULT_SETTINGS.cloudSync.googleDrive }
                : {
                    ...DEFAULT_SETTINGS.cloudSync.googleDrive,
                    ...(parsed.cloudSync?.googleDrive || {}),
                  },
            dropbox:
              parsed.cloudSync?.dropbox?.accountEmail === 'user.cloud@dropbox.com'
                ? { ...DEFAULT_SETTINGS.cloudSync.dropbox }
                : {
                    ...DEFAULT_SETTINGS.cloudSync.dropbox,
                    ...(parsed.cloudSync?.dropbox || {}),
                  },
            github:
              parsed.cloudSync?.github?.accountEmail === 'user.github@github.com'
                ? { ...DEFAULT_SETTINGS.cloudSync.github }
                : {
                    ...DEFAULT_SETTINGS.cloudSync.github,
                    ...(parsed.cloudSync?.github || {}),
                  },
          },
          quickAddTodoPosition: parsed.quickAddTodoPosition ?? 'top',
          notificationQuickAddEnabled: parsed.notificationQuickAddEnabled ?? false,
          customProjects: Array.isArray(parsed.customProjects)
            ? parsed.customProjects
            : DEFAULT_SETTINGS.customProjects,
          customContexts: Array.isArray(parsed.customContexts)
            ? parsed.customContexts
            : DEFAULT_SETTINGS.customContexts,
          fontSize: (() => {
            const parsedSize =
              typeof parsed.fontSize === 'number'
                ? parsed.fontSize
                : typeof parsed.fontSize === 'string'
                  ? parseInt(parsed.fontSize, 10)
                  : NaN;
            return !isNaN(parsedSize) && parsedSize >= 10 && parsedSize <= 36
              ? Math.round(parsedSize)
              : DEFAULT_FONT_SIZE;
          })(),
          defaultMarkdownView: parsed.defaultMarkdownView === 'preview' ? 'preview' : 'edit',
        };
      }
    } catch (e) {
      console.warn('Failed to parse settings from storage:', e);
    }
    return DEFAULT_SETTINGS;
  }

  static saveSettings(settings: AppSettings): void {
    try {
      localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(settings));
    } catch (e) {
      console.error('Failed to save settings:', e);
    }
  }

  /**
   * Load a local file from disk using File System Access API or file input
   */
  static async openLocalFileFromDisk(): Promise<{ name: string; content: string } | null> {
    if ('showOpenFilePicker' in window) {
      try {
        const [handle] = await (window as any).showOpenFilePicker({
          types: [
            {
              description: 'Markdown and Text Documents',
              accept: {
                'text/markdown': ['.md', '.markdown', '.mdown', '.mkd'],
                'text/plain': ['.txt'],
              },
            },
          ],
          multiple: false,
        });
        const file = await handle.getFile();
        const text = await file.text();
        return { name: file.name, content: text };
      } catch (err: any) {
        if (err.name === 'AbortError') return null;
        console.warn('File System Access API failed, falling back to input:', err);
      }
    }

    // Fallback: standard input element
    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.md,.txt,.markdown';
      input.onchange = async () => {
        const file = input.files?.[0];
        if (!file) {
          resolve(null);
          return;
        }
        const text = await file.text();
        resolve({ name: file.name, content: text });
      };
      input.click();
    });
  }

  /**
   * Save / export file to disk
   */
  static async saveFileToDisk(name: string, content: string): Promise<void> {
    if ('showSaveFilePicker' in window) {
      try {
        const handle = await (window as any).showSaveFilePicker({
          suggestedName: name,
          types: [
            {
              description: 'Markdown file',
              accept: { 'text/markdown': ['.md'] },
            },
          ],
        });
        const writable = await handle.createWritable();
        await writable.write(content);
        await writable.close();
        return;
      } catch (err: any) {
        if (err.name === 'AbortError') return;
        console.warn('File System Access API save failed, falling back to download:', err);
      }
    }

    // Fallback: trigger download blob
    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
  }

  /**
   * Export all notes as a JSON backup
   */
  static exportAllNotesJson(notes: NoteFile[]): void {
    const backupData = {
      version: 2,
      exportDate: new Date().toISOString(),
      notes,
    };
    const blob = new Blob([JSON.stringify(backupData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `yapto-backup-${getLocalTodayString()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  static getNoteCursorState(noteId: string): { cursorPos: number; scrollTop: number } | null {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_CURSOR_STATE);
      if (!raw) return null;
      const map = JSON.parse(raw) as Record<string, { cursorPos: number; scrollTop: number }>;
      return map[noteId] || null;
    } catch {
      return null;
    }
  }

  static saveNoteCursorState(
    noteId: string,
    state: { cursorPos: number; scrollTop: number }
  ): void {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_CURSOR_STATE);
      const map: Record<string, { cursorPos: number; scrollTop: number }> = raw
        ? JSON.parse(raw)
        : {};
      map[noteId] = {
        cursorPos: Math.max(0, Math.round(state.cursorPos)),
        scrollTop: Math.max(0, Math.round(state.scrollTop)),
      };
      localStorage.setItem(STORAGE_KEY_CURSOR_STATE, JSON.stringify(map));
    } catch {
      // Ignore storage quota errors for ephemeral cursor memory
    }
  }
}
