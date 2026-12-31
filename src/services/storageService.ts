import {
  NoteFile,
  AppSettings,
  MarkdownHelperActionId,
  TodoHelperActionId,
  BottomNavActionId,
  HelperBarItemConfig,
  TodoFilterState,
  SavedTodoFilterPreset,
  TodoCompletionBehavior,
  DEFAULT_FONT_SIZE,
} from '../types';
import { getLocalTodayString, getSystemTimeFormatPattern } from '../utils/dateFormatter';
import { getErrorName } from '../utils/errorUtils';
import { createDefaultTodoFilter } from '../utils/todoFilter';
import {
  DEFAULT_DARK_THEME_ID,
  DEFAULT_LIGHT_THEME_ID,
  getValidDarkThemeId,
  getValidEditorTheme,
  getValidLightThemeId,
} from '../utils/themePresets';
import { DEFAULT_TODAY_SECTION_ORDER, normalizeTodaySectionOrder } from '../utils/todaySections';
import { normalizeCustomSpellDictionary } from '../utils/offlineSpellcheck';

interface FilePickerWindow {
  showOpenFilePicker?: (options?: Record<string, unknown>) => Promise<FileSystemFileHandle[]>;
  showSaveFilePicker?: (options?: Record<string, unknown>) => Promise<FileSystemFileHandle>;
}

const STORAGE_KEY_SETTINGS = 'notes_app_settings_v2';
const STORAGE_KEY_CURSOR_STATE = 'yapto_note_cursor_state_v1';
const STORAGE_KEY_TODO_FILTER = 'yapto_todo_filter_v1';
const STORAGE_KEY_PORTABLE_META = 'yapto_portable_settings_sync_v1';
const LEGACY_STORAGE_KEY_NOTES_1 = 'notes_app_notes_v2';
const LEGACY_STORAGE_KEY_NOTES_2 = ['m', 'a', 'r', 'k', 'o', 'r', '_notes_v2'].join('');
const LEGACY_STORAGE_KEY_SETTINGS = ['m', 'a', 'r', 'k', 'o', 'r', '_settings_v2'].join('');

export const DEFAULT_MARKDOWN_HELPER_BAR: HelperBarItemConfig<MarkdownHelperActionId>[] = [
  { id: 'bold', visible: true },
  { id: 'italic', visible: true },
  { id: 'strikethrough', visible: true },
  { id: 'heading', visible: true },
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
  { id: 'horizontalRule', visible: false },
  { id: 'indent', visible: false },
  { id: 'outdent', visible: false },
  { id: 'moveUp', visible: false },
  { id: 'moveDown', visible: false },
  { id: 'dailyHeader', visible: true },
  { id: 'timestamp', visible: true },
  { id: 'sendToCalendar', visible: false },
  { id: 'sendToTodo', visible: true },
  { id: 'template', visible: true },
  { id: 'asset', visible: true },
  { id: 'format', visible: true },
];

export const DEFAULT_TODO_HELPER_BAR: HelperBarItemConfig<TodoHelperActionId>[] = [
  { id: 'toggleDone', visible: true },
  { id: 'cancel', visible: true },
  { id: 'priority', visible: true },
  { id: 'creationDate', visible: false },
  { id: 'dueDate', visible: true },
  { id: 'thresholdDate', visible: true },
  { id: 'recurrence', visible: true },
  { id: 'toggleHidden', visible: true },
  { id: 'project', visible: true },
  { id: 'context', visible: true },
  { id: 'moveUp', visible: false },
  { id: 'moveDown', visible: false },
  { id: 'sendToCalendar', visible: false },
  { id: 'sendToDaily', visible: true },
  { id: 'sort', visible: true },
  { id: 'archive', visible: true },
  { id: 'delete', visible: true },
];

export const DEFAULT_BOTTOM_NAV_BAR: HelperBarItemConfig<BottomNavActionId>[] = [
  { id: 'today', visible: true },
  { id: 'todo', visible: true },
  { id: 'done', visible: false },
  { id: 'daily-notes', visible: true },
  { id: 'files', visible: true },
  { id: 'quickAdd', visible: true },
];

export const DEFAULT_SETTINGS: AppSettings = {
  viewMode: 'auto',
  defaultLaunchView: 'todo',
  cursorPositionOnOpen: 'top',
  indentSpaces: 2,
  dailyNotesFileName: 'daily-notes.md',
  dailyNotesDateFormat: 'YYYY-MM-DD ddd',
  dailyNotesTimeFormat: getSystemTimeFormatPattern(),
  dailyNotesHeaderLevel: 2,
  dailyNotesInsertPosition: 'prepend',
  dailyNotesTemplate: '',
  dailyNotesStarterMode: 'none',
  dailyNotesEmptyStarterDefaultMigrated: true,
  dailyRemindersEnabled: true,
  dailyReminderSnoozeMinutes: 15,
  dailyRemindersQuietHoursEnabled: false,
  dailyRemindersQuietStart: '22:00',
  dailyRemindersQuietEnd: '07:00',
  dailyCalendarLineStyle: 'reminder',
  dailyCalendarDefaultReminderOffset: '',
  dailyCalendarTimeStyle: '24h',
  dailyCalendarIncludeAllDay: true,
  dailyCalendarIncludeEndTime: true,
  dailyCalendarIncludeLocation: false,
  dailyCalendarIncludeCalendarName: false,
  dailyCalendarIncludeDescription: false,
  dailyCalendarIncludeAttendees: false,
  dailyCalendarIncludeMeetingLinks: false,
  dailyCalendarSubheading: '',
  dailyCalendarExcludedIds: [],
  dailyCalendarAutoImportToday: false,
  todayWidgetFilter: 'both',
  todayWidgetMaxItems: 10,
  todaySectionOrder: [...DEFAULT_TODAY_SECTION_ORDER],
  editorTheme: DEFAULT_DARK_THEME_ID,
  themeMode: 'manual',
  autoLightTheme: DEFAULT_LIGHT_THEME_ID,
  autoDarkTheme: DEFAULT_DARK_THEME_ID,
  fontSize: 15,
  fontFamily: 'monospace',
  markdownHelperBar: DEFAULT_MARKDOWN_HELPER_BAR,
  todoHelperBar: DEFAULT_TODO_HELPER_BAR,
  bottomNavBar: DEFAULT_BOTTOM_NAV_BAR,
  newNoteFilenameFormat: 'YYYY-MM-DD_HH-mm',
  newNoteFileExtension: '.md',
  newNoteCreationMode: 'dialog',
  cloudSync: {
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
  todoDisplayMode: 'list',
  todoCompletionBehavior: 'in-place',
  savedTodoFilters: [],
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
  hideSomedayZTasks: false,
  rolloverLookbackDays: null,
  autoMigrateScheduledToTodo: false,
  formatMarkdownOnSave: false,
  semanticLineBreaks: false,
  enableMarkdownLint: true,
  autoOutdentSublists: true,
  enableSpellCheck: true,
  spellCheckTodoTitles: true,
  customSpellDictionary: [],
  templatesFolderPath: '/Templates',
  assetsFolderPath: '/assets',
  dailyRecurringChecklist: '',
  snapshotsEnabled: true,
  maxSnapshotsPerNote: 25,
  snapshotMaxAgeDays: 90,
  snapshotMaxTotalMb: 25,
  directoryStorage: {
    folderLabel: '',
  },
};

export class StorageService {
  /**
   * Ensures zero note file contents remain in browser/WebView AppData (`localStorage`).
   */
  static purgeAppDataNotes(): void {
    try {
      localStorage.removeItem(LEGACY_STORAGE_KEY_NOTES_1);
      localStorage.removeItem(LEGACY_STORAGE_KEY_NOTES_2);
      localStorage.removeItem('yapto_notes_v1');
      localStorage.removeItem('yapto_apk_google_relay_url');
      localStorage.removeItem('yapto_apk_google_browser_client_id');
    } catch {
      // Ignore cleanup errors
    }
  }

  static loadSettings(): AppSettings {
    try {
      const data =
        localStorage.getItem(STORAGE_KEY_SETTINGS) ||
        localStorage.getItem(LEGACY_STORAGE_KEY_SETTINGS);
      if (data) {
        const parsed = JSON.parse(data);
        const normalizeLegacyMarkdownBar = (
          saved: Array<{ id: string; visible?: boolean }> | undefined
        ): HelperBarItemConfig<MarkdownHelperActionId>[] | undefined => {
          if (!Array.isArray(saved) || saved.length === 0) return undefined;
          const legacyHeadingIds = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6']);
          const hasHeading = saved.some((item) => item?.id === 'heading');
          const anyLegacyHeadingVisible = saved.some(
            (item) => legacyHeadingIds.has(item?.id) && Boolean(item?.visible)
          );
          const normalized: HelperBarItemConfig<MarkdownHelperActionId>[] = [];
          let insertedHeading = hasHeading;

          for (const item of saved) {
            if (!item || typeof item.id !== 'string') continue;
            if (item.id === 'fix' || item.id === 'snippet') continue;
            if (legacyHeadingIds.has(item.id)) {
              if (!insertedHeading) {
                normalized.push({ id: 'heading', visible: anyLegacyHeadingVisible });
                insertedHeading = true;
              }
              continue;
            }
            normalized.push({
              id: item.id as MarkdownHelperActionId,
              visible: Boolean(item.visible),
            });
          }

          return normalized;
        };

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
              if (def.id === 'today') {
                result.unshift(def);
                continue;
              }
              if (def.id === 'heading') {
                const strikeIdx = result.findIndex((item) => item.id === 'strikethrough');
                if (strikeIdx !== -1) {
                  result.splice(strikeIdx + 1, 0, def);
                  continue;
                }
              }
              if (def.id === 'moveUp') {
                const outdentIdx = result.findIndex((item) => item.id === 'outdent');
                if (outdentIdx !== -1) {
                  result.splice(outdentIdx + 1, 0, def);
                  continue;
                }
              }
              if (def.id === 'moveDown') {
                const moveUpIdx = result.findIndex((item) => item.id === 'moveUp');
                if (moveUpIdx !== -1) {
                  result.splice(moveUpIdx + 1, 0, def);
                  continue;
                }
                const outdentIdx = result.findIndex((item) => item.id === 'outdent');
                if (outdentIdx !== -1) {
                  result.splice(outdentIdx + 1, 0, def);
                  continue;
                }
              }
              if (def.id === 'template' || def.id === 'asset') {
                const formatIdx = result.findIndex((item) => item.id === 'format');
                if (formatIdx !== -1) {
                  result.splice(formatIdx, 0, def);
                  continue;
                }
              }
              result.push(def);
            }
          }
          return result;
        };

        const {
          userSnippets: _legacyUserSnippets,
          ignoredRolloverTasks: _legacyIgnoredRolloverTasks,
          rolloverCheckboxStates: _legacyRolloverCheckboxStates,
          rolloverPreserveStates: _legacyRolloverPreserveStates,
          rolloverTargetStateMode: _legacyRolloverTargetStateMode,
          rolloverMarkSourceDeferred: _legacyRolloverMarkSourceDeferred,
          rolloverInProgressDefaultMigrated: _legacyRolloverInProgressDefaultMigrated,
          dailyNotesIncludeTimestamp: _legacyDailyNotesIncludeTimestamp,
          ...restParsed
        } = parsed;
        void _legacyUserSnippets;
        void _legacyIgnoredRolloverTasks;
        void _legacyRolloverCheckboxStates;
        void _legacyRolloverPreserveStates;
        void _legacyRolloverTargetStateMode;
        void _legacyRolloverMarkSourceDeferred;
        void _legacyRolloverInProgressDefaultMigrated;
        void _legacyDailyNotesIncludeTimestamp;

        return {
          ...DEFAULT_SETTINGS,
          ...restParsed,
          dailyNotesFileName:
            parsed.dailyNotesFileName === 'Daily-Notes.md'
              ? 'daily-notes.md'
              : parsed.dailyNotesFileName || 'daily-notes.md',
          dailyNotesHeaderLevel: parsed.dailyNotesHeaderLevel || 2,
          dailyNotesInsertPosition: parsed.dailyNotesInsertPosition || 'prepend',
          dailyNotesTemplate:
            typeof parsed.dailyNotesTemplate === 'string' ? parsed.dailyNotesTemplate : '',
          dailyNotesStarterMode: (() => {
            const rawStarter =
              parsed.dailyNotesStarterMode === 'checkbox' ||
              parsed.dailyNotesStarterMode === 'none' ||
              parsed.dailyNotesStarterMode === 'bullet'
                ? parsed.dailyNotesStarterMode
                : 'none';
            if (parsed.dailyNotesEmptyStarterDefaultMigrated !== true && rawStarter === 'bullet') {
              return 'none';
            }
            return rawStarter;
          })(),
          dailyNotesEmptyStarterDefaultMigrated: true,
          dailyRemindersEnabled: parsed.dailyRemindersEnabled ?? true,
          dailyReminderSnoozeMinutes:
            typeof parsed.dailyReminderSnoozeMinutes === 'number' &&
            Number.isFinite(parsed.dailyReminderSnoozeMinutes) &&
            parsed.dailyReminderSnoozeMinutes >= 1 &&
            parsed.dailyReminderSnoozeMinutes <= 1440
              ? Math.round(parsed.dailyReminderSnoozeMinutes)
              : 15,
          dailyRemindersQuietHoursEnabled: Boolean(parsed.dailyRemindersQuietHoursEnabled ?? false),
          dailyRemindersQuietStart:
            typeof parsed.dailyRemindersQuietStart === 'string' &&
            /^([01]\d|2[0-3]):([0-5]\d)$/.test(parsed.dailyRemindersQuietStart.trim())
              ? parsed.dailyRemindersQuietStart.trim()
              : '22:00',
          dailyRemindersQuietEnd:
            typeof parsed.dailyRemindersQuietEnd === 'string' &&
            /^([01]\d|2[0-3]):([0-5]\d)$/.test(parsed.dailyRemindersQuietEnd.trim())
              ? parsed.dailyRemindersQuietEnd.trim()
              : '07:00',
          dailyCalendarLineStyle:
            parsed.dailyCalendarLineStyle === 'plain-bullet' ? 'plain-bullet' : 'reminder',
          dailyCalendarDefaultReminderOffset:
            typeof parsed.dailyCalendarDefaultReminderOffset === 'string' &&
            /^-(?:0m|(?:\d+d)?(?:\d+h)?(?:\d+m)?)$/i.test(
              parsed.dailyCalendarDefaultReminderOffset.trim()
            ) &&
            parsed.dailyCalendarDefaultReminderOffset.trim() !== '-'
              ? parsed.dailyCalendarDefaultReminderOffset.trim().toLowerCase()
              : '',
          dailyCalendarTimeStyle:
            parsed.dailyCalendarTimeStyle === '12h' ||
            parsed.dailyCalendarTimeStyle === 'compact24h' ||
            parsed.dailyCalendarTimeStyle === '24h'
              ? parsed.dailyCalendarTimeStyle
              : '24h',
          dailyCalendarIncludeAllDay: parsed.dailyCalendarIncludeAllDay ?? true,
          dailyCalendarIncludeEndTime: parsed.dailyCalendarIncludeEndTime ?? true,
          dailyCalendarIncludeLocation: parsed.dailyCalendarIncludeLocation ?? false,
          dailyCalendarIncludeCalendarName: parsed.dailyCalendarIncludeCalendarName ?? false,
          dailyCalendarIncludeDescription: parsed.dailyCalendarIncludeDescription ?? false,
          dailyCalendarIncludeAttendees: parsed.dailyCalendarIncludeAttendees ?? false,
          dailyCalendarIncludeMeetingLinks: parsed.dailyCalendarIncludeMeetingLinks ?? false,
          dailyCalendarSubheading:
            typeof parsed.dailyCalendarSubheading === 'string'
              ? parsed.dailyCalendarSubheading.replace(/[\r\n]+/g, ' ').trim()
              : '',
          dailyCalendarExcludedIds: Array.isArray(parsed.dailyCalendarExcludedIds)
            ? Array.from(
                new Set(
                  parsed.dailyCalendarExcludedIds.filter(
                    (id: unknown): id is string => typeof id === 'string' && id.trim().length > 0
                  )
                )
              )
            : [],
          dailyCalendarAutoImportToday: parsed.dailyCalendarAutoImportToday ?? false,
          todayWidgetFilter:
            parsed.todayWidgetFilter === 'todo' ||
            parsed.todayWidgetFilter === 'daily' ||
            parsed.todayWidgetFilter === 'reminders' ||
            parsed.todayWidgetFilter === 'both'
              ? parsed.todayWidgetFilter
              : 'both',
          todayWidgetMaxItems:
            typeof parsed.todayWidgetMaxItems === 'number' &&
            Number.isFinite(parsed.todayWidgetMaxItems) &&
            parsed.todayWidgetMaxItems >= 5 &&
            parsed.todayWidgetMaxItems <= 25
              ? Math.round(parsed.todayWidgetMaxItems)
              : 10,
          todaySectionOrder: normalizeTodaySectionOrder(parsed.todaySectionOrder),
          todoFilePath: parsed.todoFilePath || 'todo.txt',
          doneFilePath: parsed.doneFilePath || 'done.txt',
          archiveToDailyNotes: parsed.archiveToDailyNotes ?? false,
          collapseEmptyDailyEntries: parsed.collapseEmptyDailyEntries ?? false,
          showHiddenTasks: Boolean(parsed.showHiddenTasks),
          hideFutureThresholdTasks: parsed.hideFutureThresholdTasks ?? false,
          rolloverLookbackDays:
            typeof parsed.rolloverLookbackDays === 'number' &&
            Number.isFinite(parsed.rolloverLookbackDays) &&
            parsed.rolloverLookbackDays >= 1
              ? Math.round(parsed.rolloverLookbackDays)
              : null,
          autoMigrateScheduledToTodo: Boolean(parsed.autoMigrateScheduledToTodo),
          formatMarkdownOnSave: parsed.formatMarkdownOnSave ?? false,
          semanticLineBreaks: parsed.semanticLineBreaks ?? false,
          enableMarkdownLint: parsed.enableMarkdownLint ?? true,
          autoOutdentSublists: parsed.autoOutdentSublists ?? true,
          enableSpellCheck: parsed.enableSpellCheck ?? true,
          spellCheckTodoTitles: parsed.spellCheckTodoTitles ?? true,
          customSpellDictionary: normalizeCustomSpellDictionary(parsed.customSpellDictionary),
          templatesFolderPath:
            typeof parsed.templatesFolderPath === 'string' && parsed.templatesFolderPath.trim()
              ? parsed.templatesFolderPath.trim()
              : '/Templates',
          assetsFolderPath:
            typeof parsed.assetsFolderPath === 'string' && parsed.assetsFolderPath.trim()
              ? parsed.assetsFolderPath.trim()
              : '/assets',
          dailyRecurringChecklist:
            typeof parsed.dailyRecurringChecklist === 'string'
              ? parsed.dailyRecurringChecklist
              : '',
          snapshotsEnabled: parsed.snapshotsEnabled ?? true,
          maxSnapshotsPerNote:
            typeof parsed.maxSnapshotsPerNote === 'number' &&
            !isNaN(parsed.maxSnapshotsPerNote) &&
            parsed.maxSnapshotsPerNote >= 5 &&
            parsed.maxSnapshotsPerNote <= 100
              ? Math.round(parsed.maxSnapshotsPerNote)
              : 25,
          snapshotMaxAgeDays:
            parsed.snapshotMaxAgeDays === 0
              ? 0
              : typeof parsed.snapshotMaxAgeDays === 'number' &&
                  Number.isFinite(parsed.snapshotMaxAgeDays) &&
                  parsed.snapshotMaxAgeDays >= 7 &&
                  parsed.snapshotMaxAgeDays <= 365
                ? Math.round(parsed.snapshotMaxAgeDays)
                : 90,
          snapshotMaxTotalMb:
            typeof parsed.snapshotMaxTotalMb === 'number' &&
            Number.isFinite(parsed.snapshotMaxTotalMb) &&
            parsed.snapshotMaxTotalMb >= 5 &&
            parsed.snapshotMaxTotalMb <= 250
              ? Math.round(parsed.snapshotMaxTotalMb)
              : 25,
          markdownHelperBar: mergeHelperBar(
            normalizeLegacyMarkdownBar(parsed.markdownHelperBar),
            DEFAULT_MARKDOWN_HELPER_BAR
          ),
          todoHelperBar: mergeHelperBar(parsed.todoHelperBar, DEFAULT_TODO_HELPER_BAR),
          bottomNavBar: (() => {
            const merged = mergeHelperBar(parsed.bottomNavBar, DEFAULT_BOTTOM_NAV_BAR);
            return merged.some((item) => item.visible) ? merged : DEFAULT_BOTTOM_NAV_BAR;
          })(),
          cloudSync: {
            github:
              parsed.cloudSync?.github?.accountEmail === 'user.github@github.com'
                ? { ...DEFAULT_SETTINGS.cloudSync.github }
                : {
                    ...DEFAULT_SETTINGS.cloudSync.github,
                    ...(parsed.cloudSync?.github || {}),
                  },
            autoSyncIntervalMinutes: parsed.cloudSync?.autoSyncIntervalMinutes ?? 0,
          },
          quickAddTodoPosition: parsed.quickAddTodoPosition ?? 'top',
          notificationQuickAddEnabled: parsed.notificationQuickAddEnabled ?? false,
          directoryStorage: {
            ...DEFAULT_SETTINGS.directoryStorage,
            ...(parsed.directoryStorage || {}),
            folderLabel:
              parsed.directoryStorage?.folderLabel || parsed.androidSafSync?.folderLabel || '',
            lastSynced: parsed.directoryStorage?.lastSynced ?? parsed.androidSafSync?.lastSynced,
            lastFileCount:
              parsed.directoryStorage?.lastFileCount ?? parsed.androidSafSync?.lastFileCount,
          },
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
          todoCompletionBehavior: ((): TodoCompletionBehavior =>
            parsed.todoCompletionBehavior === 'move-to-bottom' ||
            parsed.todoCompletionBehavior === 'auto-archive'
              ? parsed.todoCompletionBehavior
              : 'in-place')(),
          savedTodoFilters: Array.isArray(parsed.savedTodoFilters)
            ? parsed.savedTodoFilters.filter((preset: unknown): preset is SavedTodoFilterPreset =>
                Boolean(
                  preset &&
                  typeof preset === 'object' &&
                  typeof (preset as SavedTodoFilterPreset).id === 'string' &&
                  typeof (preset as SavedTodoFilterPreset).name === 'string' &&
                  (preset as SavedTodoFilterPreset).name.trim().length > 0 &&
                  (preset as SavedTodoFilterPreset).filter &&
                  typeof (preset as SavedTodoFilterPreset).filter === 'object'
                )
              )
            : [],
          hideSomedayZTasks: Boolean(parsed.hideSomedayZTasks ?? false),
          editorTheme: getValidEditorTheme(parsed.editorTheme).id,
          themeMode: parsed.themeMode === 'system' ? 'system' : 'manual',
          autoLightTheme: getValidLightThemeId(parsed.autoLightTheme),
          autoDarkTheme: getValidDarkThemeId(parsed.autoDarkTheme),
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
   * Reads and clears any legacy settings-stored `userSnippets` entries so they can be
   * migrated once into plain-text files inside `/Templates/Snippets`.
   */
  static consumeLegacyUserSnippets(): Array<{ name: string; content: string }> {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_SETTINGS);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.userSnippets) || parsed.userSnippets.length === 0) {
        return [];
      }
      const entries = parsed.userSnippets.filter(
        (item: unknown): item is { name: string; content: string } => {
          if (!item || typeof item !== 'object') return false;
          const rec = item as { name?: unknown; content?: unknown };
          return (
            typeof rec.name === 'string' &&
            rec.name.trim().length > 0 &&
            typeof rec.content === 'string' &&
            rec.content.trim().length > 0
          );
        }
      );
      delete parsed.userSnippets;
      localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(parsed));
      return entries.map((e: { name: string; content: string }) => ({
        name: e.name,
        content: e.content,
      }));
    } catch {
      return [];
    }
  }

  /**
   * Load a local file from disk using File System Access API or file input
   */
  static async openLocalFileFromDisk(): Promise<{ name: string; content: string } | null> {
    const pickerWindow = window as unknown as FilePickerWindow;
    if (pickerWindow.showOpenFilePicker) {
      try {
        const [handle] = await pickerWindow.showOpenFilePicker({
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
      } catch (err: unknown) {
        if (getErrorName(err) === 'AbortError') return null;
        console.warn('File System Access API failed, falling back to input:', err);
      }
    }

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
   * Save / export single file to disk
   */
  static async saveFileToDisk(name: string, content: string): Promise<void> {
    const pickerWindow = window as unknown as FilePickerWindow;
    if (pickerWindow.showSaveFilePicker) {
      try {
        const handle = await pickerWindow.showSaveFilePicker({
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
      } catch (err: unknown) {
        if (getErrorName(err) === 'AbortError') return;
        console.warn('File System Access API save failed, falling back to download:', err);
      }
    }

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

  static getTodoFilter(showHiddenTasks: boolean): TodoFilterState {
    const defaults = createDefaultTodoFilter(showHiddenTasks);
    try {
      const raw = localStorage.getItem(STORAGE_KEY_TODO_FILTER);
      if (!raw) return defaults;
      const parsed = JSON.parse(raw) as Partial<TodoFilterState>;
      const validStatuses = new Set(['all', 'active', 'completed', 'cancelled']);
      const validPriorityModes = new Set(['all', 'has', 'none', 'specific']);
      const validTagModes = new Set(['any', 'all', 'none']);
      const validDue = new Set(['all', 'overdue', 'today', 'week', 'future', 'has', 'none']);
      const validThreshold = new Set(['all', 'actionable', 'future']);
      const validRecurrence = new Set(['all', 'recurring', 'non-recurring']);
      const validHidden = new Set(['exclude', 'include', 'only']);
      const validCreation = new Set(['all', 'today', 'week', 'undated']);

      return {
        query: typeof parsed.query === 'string' ? parsed.query : defaults.query,
        status:
          typeof parsed.status === 'string' && validStatuses.has(parsed.status)
            ? (parsed.status as TodoFilterState['status'])
            : defaults.status,
        priorityMode:
          typeof parsed.priorityMode === 'string' && validPriorityModes.has(parsed.priorityMode)
            ? (parsed.priorityMode as TodoFilterState['priorityMode'])
            : defaults.priorityMode,
        priorities: Array.isArray(parsed.priorities)
          ? parsed.priorities
              .filter((p): p is string => typeof p === 'string' && /^[A-Za-z]$/.test(p.trim()))
              .map((p) => p.trim().toUpperCase())
          : defaults.priorities,
        projects: Array.isArray(parsed.projects)
          ? parsed.projects.filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
          : defaults.projects,
        projectMode:
          typeof parsed.projectMode === 'string' && validTagModes.has(parsed.projectMode)
            ? (parsed.projectMode as TodoFilterState['projectMode'])
            : defaults.projectMode,
        contexts: Array.isArray(parsed.contexts)
          ? parsed.contexts.filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
          : defaults.contexts,
        contextMode:
          typeof parsed.contextMode === 'string' && validTagModes.has(parsed.contextMode)
            ? (parsed.contextMode as TodoFilterState['contextMode'])
            : defaults.contextMode,
        dueFilter:
          typeof parsed.dueFilter === 'string' && validDue.has(parsed.dueFilter)
            ? (parsed.dueFilter as TodoFilterState['dueFilter'])
            : defaults.dueFilter,
        thresholdFilter:
          typeof parsed.thresholdFilter === 'string' && validThreshold.has(parsed.thresholdFilter)
            ? (parsed.thresholdFilter as TodoFilterState['thresholdFilter'])
            : defaults.thresholdFilter,
        recurrenceFilter:
          typeof parsed.recurrenceFilter === 'string' &&
          validRecurrence.has(parsed.recurrenceFilter)
            ? (parsed.recurrenceFilter as TodoFilterState['recurrenceFilter'])
            : defaults.recurrenceFilter,
        hiddenFilter:
          typeof parsed.hiddenFilter === 'string' && validHidden.has(parsed.hiddenFilter)
            ? parsed.hiddenFilter === 'only'
              ? 'only'
              : defaults.hiddenFilter
            : defaults.hiddenFilter,
        creationFilter:
          typeof parsed.creationFilter === 'string' && validCreation.has(parsed.creationFilter)
            ? (parsed.creationFilter as TodoFilterState['creationFilter'])
            : defaults.creationFilter,
      };
    } catch {
      return defaults;
    }
  }

  static saveTodoFilter(filter: TodoFilterState): void {
    try {
      localStorage.setItem(STORAGE_KEY_TODO_FILTER, JSON.stringify(filter));
    } catch {
      // Ignore storage quota errors for filter persistence
    }
  }

  static getPortableSettingsSyncMeta(): {
    localEditedAt: number;
    lastSyncedRemoteUpdatedAt: number;
    lastDigest: string;
  } {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_PORTABLE_META);
      if (!raw) {
        return { localEditedAt: 0, lastSyncedRemoteUpdatedAt: 0, lastDigest: '' };
      }
      const parsed = JSON.parse(raw) as {
        localEditedAt?: unknown;
        lastSyncedRemoteUpdatedAt?: unknown;
        lastDigest?: unknown;
      };
      return {
        localEditedAt:
          typeof parsed.localEditedAt === 'number' && Number.isFinite(parsed.localEditedAt)
            ? parsed.localEditedAt
            : 0,
        lastSyncedRemoteUpdatedAt:
          typeof parsed.lastSyncedRemoteUpdatedAt === 'number' &&
          Number.isFinite(parsed.lastSyncedRemoteUpdatedAt)
            ? parsed.lastSyncedRemoteUpdatedAt
            : 0,
        lastDigest: typeof parsed.lastDigest === 'string' ? parsed.lastDigest : '',
      };
    } catch {
      return { localEditedAt: 0, lastSyncedRemoteUpdatedAt: 0, lastDigest: '' };
    }
  }

  static savePortableSettingsSyncMeta(meta: {
    localEditedAt: number;
    lastSyncedRemoteUpdatedAt: number;
    lastDigest: string;
  }): void {
    try {
      localStorage.setItem(STORAGE_KEY_PORTABLE_META, JSON.stringify(meta));
    } catch {
      // Ignore storage quota errors
    }
  }
}
