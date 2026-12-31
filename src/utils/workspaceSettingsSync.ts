import {
  AppSettings,
  BottomNavActionId,
  EditorThemeId,
  HelperBarItemConfig,
  MarkdownHelperActionId,
  SavedTodoFilterPreset,
  TodaySectionId,
  TodoCompletionBehavior,
  TodoFilterState,
  TodoHelperActionId,
} from '../types';
import {
  DEFAULT_BOTTOM_NAV_BAR,
  DEFAULT_MARKDOWN_HELPER_BAR,
  DEFAULT_SETTINGS,
  DEFAULT_TODO_HELPER_BAR,
} from '../services/storageService';
import { normalizeCustomSpellDictionary } from './offlineSpellcheck';
import { getValidDarkThemeId, getValidEditorTheme, getValidLightThemeId } from './themePresets';
import { normalizeTodaySectionOrder } from './todaySections';
import { createDefaultTodoFilter } from './todoFilter';

export const WORKSPACE_SETTINGS_HIDDEN_SUBPATH = '.yapto';
export const WORKSPACE_SETTINGS_FILE_NAME = 'workspace-settings.json';
export const WORKSPACE_SETTINGS_SCHEMA_VERSION = 1;

export type PortableWorkspaceSettings = Omit<
  AppSettings,
  | 'viewMode'
  | 'directoryStorage'
  | 'cloudSync'
  | 'lastOpenedFileId'
  | 'notificationQuickAddEnabled'
  | 'dailyCalendarExcludedIds'
  | 'dailyNotesEmptyStarterDefaultMigrated'
>;

export interface PortableWorkspaceSettingsFile {
  version: 1;
  updatedAt: number;
  settings: PortableWorkspaceSettings;
}

export interface PortableSyncMergeResult {
  mergedSettings: AppSettings;
  portableSettings: PortableWorkspaceSettings;
  digest: string;
  changedLocal: boolean;
  shouldWriteRemote: boolean;
  nextUpdatedAt: number;
}

const PORTABLE_KEYS: Array<keyof PortableWorkspaceSettings> = [
  'defaultLaunchView',
  'cursorPositionOnOpen',
  'indentSpaces',
  'dailyNotesFileName',
  'dailyNotesDateFormat',
  'dailyNotesTimeFormat',
  'dailyNotesHeaderLevel',
  'dailyNotesInsertPosition',
  'dailyNotesTemplate',
  'dailyNotesStarterMode',
  'dailyRemindersEnabled',
  'dailyReminderSnoozeMinutes',
  'dailyRemindersQuietHoursEnabled',
  'dailyRemindersQuietStart',
  'dailyRemindersQuietEnd',
  'dailyCalendarLineStyle',
  'dailyCalendarDefaultReminderOffset',
  'dailyCalendarTimeStyle',
  'dailyCalendarIncludeAllDay',
  'dailyCalendarIncludeEndTime',
  'dailyCalendarIncludeLocation',
  'dailyCalendarIncludeCalendarName',
  'dailyCalendarIncludeDescription',
  'dailyCalendarIncludeAttendees',
  'dailyCalendarIncludeMeetingLinks',
  'dailyCalendarAgendaHorizonDays',
  'dailyCalendarSubheading',
  'dailyCalendarAutoImportToday',
  'todayWidgetFilter',
  'todayWidgetMaxItems',
  'todaySectionOrder',
  'editorTheme',
  'themeMode',
  'autoLightTheme',
  'autoDarkTheme',
  'fontSize',
  'fontFamily',
  'markdownHelperBar',
  'todoHelperBar',
  'bottomNavBar',
  'newNoteFilenameFormat',
  'newNoteFileExtension',
  'newNoteCreationMode',
  'customProjects',
  'customContexts',
  'defaultMarkdownView',
  'todoDisplayMode',
  'todoCompletionBehavior',
  'savedTodoFilters',
  'quickAddTodoPosition',
  'quickAddDailyNotesPosition',
  'quickAddMarkdownPosition',
  'quickAddAutoClose',
  'todoFilePath',
  'doneFilePath',
  'archiveToDailyNotes',
  'collapseEmptyDailyEntries',
  'showHiddenTasks',
  'hideFutureThresholdTasks',
  'hideSomedayZTasks',
  'rolloverLookbackDays',
  'autoMigrateScheduledToTodo',
  'formatMarkdownOnSave',
  'semanticLineBreaks',
  'enableMarkdownLint',
  'autoOutdentSublists',
  'enableSpellCheck',
  'spellCheckTodoTitles',
  'customSpellDictionary',
  'templatesFolderPath',
  'assetsFolderPath',
  'dailyRecurringChecklist',
  'snapshotsEnabled',
  'maxSnapshotsPerNote',
  'snapshotMaxAgeDays',
  'snapshotMaxTotalMb',
];

function cloneHelperBar<T extends string>(
  items: HelperBarItemConfig<T>[] | undefined,
  defaults: HelperBarItemConfig<T>[]
): HelperBarItemConfig<T>[] {
  if (!Array.isArray(items) || items.length === 0) {
    return defaults.map((item) => ({ ...item }));
  }
  const allowed = new Set(defaults.map((item) => item.id));
  const seen = new Set<T>();
  const out: HelperBarItemConfig<T>[] = [];
  for (const item of items) {
    if (!item || typeof item.id !== 'string') continue;
    const id = item.id as T;
    if (!allowed.has(id) || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, visible: Boolean(item.visible) });
  }
  for (const def of defaults) {
    if (!seen.has(def.id)) {
      out.push({ ...def });
    }
  }
  return out;
}

function normalizeStringList(raw: unknown, fallback: string[] = []): string[] {
  if (!Array.isArray(raw)) return [...fallback];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

function normalizeSavedFilters(raw: unknown, showHiddenTasks: boolean): SavedTodoFilterPreset[] {
  if (!Array.isArray(raw)) return [];
  const defaults = createDefaultTodoFilter(showHiddenTasks);
  const out: SavedTodoFilterPreset[] = [];
  const seenIds = new Set<string>();

  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const candidate = entry as Partial<SavedTodoFilterPreset>;
    const id = typeof candidate.id === 'string' ? candidate.id.trim() : '';
    const name = typeof candidate.name === 'string' ? candidate.name.trim() : '';
    if (
      !id ||
      !name ||
      seenIds.has(id) ||
      !candidate.filter ||
      typeof candidate.filter !== 'object'
    ) {
      continue;
    }
    seenIds.add(id);
    const f = candidate.filter as Partial<TodoFilterState>;
    const sanitizedFilter: TodoFilterState = {
      ...defaults,
      ...f,
      query: typeof f.query === 'string' ? f.query : defaults.query,
      priorities: Array.isArray(f.priorities)
        ? f.priorities.filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
        : defaults.priorities,
      projects: Array.isArray(f.projects)
        ? f.projects.filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
        : defaults.projects,
      contexts: Array.isArray(f.contexts)
        ? f.contexts.filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
        : defaults.contexts,
    };
    out.push({ id, name, filter: sanitizedFilter });
  }
  return out;
}

function mergeSavedFilters(
  primary: SavedTodoFilterPreset[],
  secondary: SavedTodoFilterPreset[]
): SavedTodoFilterPreset[] {
  const byId = new Map<string, SavedTodoFilterPreset>();
  for (const item of secondary) {
    byId.set(item.id, item);
  }
  for (const item of primary) {
    byId.set(item.id, item);
  }
  return Array.from(byId.values());
}

export function extractPortableWorkspaceSettings(
  settings: Partial<AppSettings> | Partial<PortableWorkspaceSettings>
): PortableWorkspaceSettings {
  const merged = { ...DEFAULT_SETTINGS, ...settings } as AppSettings;
  const showHiddenTasks = Boolean(merged.showHiddenTasks);
  const clampedFontSize =
    typeof merged.fontSize === 'number' && Number.isFinite(merged.fontSize)
      ? Math.min(36, Math.max(10, Math.round(merged.fontSize)))
      : DEFAULT_SETTINGS.fontSize;

  const bottomNav = cloneHelperBar<BottomNavActionId>(merged.bottomNavBar, DEFAULT_BOTTOM_NAV_BAR);

  return {
    defaultLaunchView:
      merged.defaultLaunchView === 'today' ||
      merged.defaultLaunchView === 'daily-notes' ||
      merged.defaultLaunchView === 'files' ||
      merged.defaultLaunchView === 'last-opened' ||
      merged.defaultLaunchView === 'todo'
        ? merged.defaultLaunchView
        : DEFAULT_SETTINGS.defaultLaunchView,
    cursorPositionOnOpen:
      merged.cursorPositionOnOpen === 'end' ||
      merged.cursorPositionOnOpen === 'remember' ||
      merged.cursorPositionOnOpen === 'top'
        ? merged.cursorPositionOnOpen
        : DEFAULT_SETTINGS.cursorPositionOnOpen,
    indentSpaces:
      merged.indentSpaces === 4 || merged.indentSpaces === 'tab' || merged.indentSpaces === 2
        ? merged.indentSpaces
        : DEFAULT_SETTINGS.indentSpaces,
    dailyNotesFileName:
      typeof merged.dailyNotesFileName === 'string' && merged.dailyNotesFileName.trim()
        ? merged.dailyNotesFileName.trim()
        : DEFAULT_SETTINGS.dailyNotesFileName,
    dailyNotesDateFormat:
      typeof merged.dailyNotesDateFormat === 'string' && merged.dailyNotesDateFormat.trim()
        ? merged.dailyNotesDateFormat.trim()
        : DEFAULT_SETTINGS.dailyNotesDateFormat,
    dailyNotesTimeFormat:
      typeof merged.dailyNotesTimeFormat === 'string' && merged.dailyNotesTimeFormat.trim()
        ? merged.dailyNotesTimeFormat.trim()
        : DEFAULT_SETTINGS.dailyNotesTimeFormat,
    dailyNotesHeaderLevel:
      merged.dailyNotesHeaderLevel === 1 ||
      merged.dailyNotesHeaderLevel === 2 ||
      merged.dailyNotesHeaderLevel === 3
        ? merged.dailyNotesHeaderLevel
        : 2,
    dailyNotesInsertPosition: merged.dailyNotesInsertPosition === 'append' ? 'append' : 'prepend',
    dailyNotesTemplate:
      typeof merged.dailyNotesTemplate === 'string' ? merged.dailyNotesTemplate : '',
    dailyNotesStarterMode:
      merged.dailyNotesStarterMode === 'bullet' ||
      merged.dailyNotesStarterMode === 'checkbox' ||
      merged.dailyNotesStarterMode === 'none'
        ? merged.dailyNotesStarterMode
        : 'none',
    dailyRemindersEnabled: merged.dailyRemindersEnabled ?? true,
    dailyReminderSnoozeMinutes:
      merged.dailyReminderSnoozeMinutes === 5 ||
      merged.dailyReminderSnoozeMinutes === 10 ||
      merged.dailyReminderSnoozeMinutes === 15 ||
      merged.dailyReminderSnoozeMinutes === 30
        ? merged.dailyReminderSnoozeMinutes
        : 15,
    dailyRemindersQuietHoursEnabled: Boolean(merged.dailyRemindersQuietHoursEnabled ?? false),
    dailyRemindersQuietStart:
      typeof merged.dailyRemindersQuietStart === 'string' &&
      /^([01]\d|2[0-3]):([0-5]\d)$/.test(merged.dailyRemindersQuietStart.trim())
        ? merged.dailyRemindersQuietStart.trim()
        : '22:00',
    dailyRemindersQuietEnd:
      typeof merged.dailyRemindersQuietEnd === 'string' &&
      /^([01]\d|2[0-3]):([0-5]\d)$/.test(merged.dailyRemindersQuietEnd.trim())
        ? merged.dailyRemindersQuietEnd.trim()
        : '07:00',
    dailyCalendarLineStyle:
      merged.dailyCalendarLineStyle === 'plain-bullet' ? 'plain-bullet' : 'reminder',
    dailyCalendarDefaultReminderOffset:
      typeof merged.dailyCalendarDefaultReminderOffset === 'string'
        ? merged.dailyCalendarDefaultReminderOffset.trim().toLowerCase()
        : '',
    dailyCalendarTimeStyle:
      merged.dailyCalendarTimeStyle === '12h' ||
      merged.dailyCalendarTimeStyle === 'compact24h' ||
      merged.dailyCalendarTimeStyle === '24h'
        ? merged.dailyCalendarTimeStyle
        : '24h',
    dailyCalendarIncludeAllDay: merged.dailyCalendarIncludeAllDay ?? true,
    dailyCalendarIncludeEndTime: merged.dailyCalendarIncludeEndTime ?? true,
    dailyCalendarIncludeLocation: merged.dailyCalendarIncludeLocation ?? false,
    dailyCalendarIncludeCalendarName: merged.dailyCalendarIncludeCalendarName ?? false,
    dailyCalendarIncludeDescription: merged.dailyCalendarIncludeDescription ?? false,
    dailyCalendarIncludeAttendees: merged.dailyCalendarIncludeAttendees ?? false,
    dailyCalendarIncludeMeetingLinks: merged.dailyCalendarIncludeMeetingLinks ?? false,
    dailyCalendarAgendaHorizonDays:
      merged.dailyCalendarAgendaHorizonDays === 3 || merged.dailyCalendarAgendaHorizonDays === 7
        ? merged.dailyCalendarAgendaHorizonDays
        : 1,
    dailyCalendarSubheading:
      typeof merged.dailyCalendarSubheading === 'string'
        ? merged.dailyCalendarSubheading.replace(/[\r\n]+/g, ' ').trim()
        : '',
    dailyCalendarAutoImportToday: merged.dailyCalendarAutoImportToday ?? false,
    todayWidgetFilter:
      merged.todayWidgetFilter === 'todo' ||
      merged.todayWidgetFilter === 'daily' ||
      merged.todayWidgetFilter === 'reminders' ||
      merged.todayWidgetFilter === 'both'
        ? merged.todayWidgetFilter
        : 'both',
    todayWidgetMaxItems:
      typeof merged.todayWidgetMaxItems === 'number' &&
      Number.isFinite(merged.todayWidgetMaxItems) &&
      merged.todayWidgetMaxItems >= 5 &&
      merged.todayWidgetMaxItems <= 25
        ? Math.round(merged.todayWidgetMaxItems)
        : 10,
    todaySectionOrder: normalizeTodaySectionOrder(merged.todaySectionOrder) as TodaySectionId[],
    editorTheme: getValidEditorTheme(merged.editorTheme as EditorThemeId).id,
    themeMode: merged.themeMode === 'system' ? 'system' : 'manual',
    autoLightTheme: getValidLightThemeId(merged.autoLightTheme),
    autoDarkTheme: getValidDarkThemeId(merged.autoDarkTheme),
    fontSize: clampedFontSize,
    fontFamily:
      merged.fontFamily === 'sans' || merged.fontFamily === 'serif'
        ? merged.fontFamily
        : 'monospace',
    markdownHelperBar: cloneHelperBar<MarkdownHelperActionId>(
      merged.markdownHelperBar,
      DEFAULT_MARKDOWN_HELPER_BAR
    ),
    todoHelperBar: cloneHelperBar<TodoHelperActionId>(
      merged.todoHelperBar,
      DEFAULT_TODO_HELPER_BAR
    ),
    bottomNavBar: bottomNav.some((i) => i.visible)
      ? bottomNav
      : DEFAULT_BOTTOM_NAV_BAR.map((item) => ({ ...item })),
    newNoteFilenameFormat:
      typeof merged.newNoteFilenameFormat === 'string' && merged.newNoteFilenameFormat.trim()
        ? merged.newNoteFilenameFormat.trim()
        : 'YYYY-MM-DD_HH-mm',
    newNoteFileExtension: merged.newNoteFileExtension === '.txt' ? '.txt' : '.md',
    newNoteCreationMode: merged.newNoteCreationMode === 'instant' ? 'instant' : 'dialog',
    customProjects: normalizeStringList(
      merged.customProjects,
      DEFAULT_SETTINGS.customProjects || []
    ),
    customContexts: normalizeStringList(
      merged.customContexts,
      DEFAULT_SETTINGS.customContexts || []
    ),
    defaultMarkdownView: merged.defaultMarkdownView === 'preview' ? 'preview' : 'edit',
    todoDisplayMode: merged.todoDisplayMode === 'editor' ? 'editor' : 'list',
    todoCompletionBehavior: ((): TodoCompletionBehavior =>
      merged.todoCompletionBehavior === 'move-to-bottom' ||
      merged.todoCompletionBehavior === 'auto-archive'
        ? merged.todoCompletionBehavior
        : 'in-place')(),
    savedTodoFilters: normalizeSavedFilters(merged.savedTodoFilters, showHiddenTasks),
    quickAddTodoPosition: merged.quickAddTodoPosition === 'bottom' ? 'bottom' : 'top',
    quickAddDailyNotesPosition: merged.quickAddDailyNotesPosition === 'bottom' ? 'bottom' : 'top',
    quickAddMarkdownPosition: merged.quickAddMarkdownPosition === 'top' ? 'top' : 'bottom',
    quickAddAutoClose: merged.quickAddAutoClose ?? true,
    todoFilePath:
      typeof merged.todoFilePath === 'string' && merged.todoFilePath.trim()
        ? merged.todoFilePath.trim()
        : 'todo.txt',
    doneFilePath:
      typeof merged.doneFilePath === 'string' && merged.doneFilePath.trim()
        ? merged.doneFilePath.trim()
        : 'done.txt',
    archiveToDailyNotes: Boolean(merged.archiveToDailyNotes ?? false),
    collapseEmptyDailyEntries: Boolean(merged.collapseEmptyDailyEntries ?? false),
    showHiddenTasks,
    hideFutureThresholdTasks: Boolean(merged.hideFutureThresholdTasks ?? false),
    hideSomedayZTasks: Boolean(merged.hideSomedayZTasks ?? false),
    rolloverLookbackDays:
      typeof merged.rolloverLookbackDays === 'number' &&
      Number.isFinite(merged.rolloverLookbackDays) &&
      merged.rolloverLookbackDays >= 1
        ? Math.round(merged.rolloverLookbackDays)
        : null,
    autoMigrateScheduledToTodo: Boolean(merged.autoMigrateScheduledToTodo ?? false),
    formatMarkdownOnSave: Boolean(merged.formatMarkdownOnSave ?? false),
    semanticLineBreaks: Boolean(merged.semanticLineBreaks ?? false),
    enableMarkdownLint: merged.enableMarkdownLint ?? true,
    autoOutdentSublists: merged.autoOutdentSublists ?? true,
    enableSpellCheck: merged.enableSpellCheck ?? true,
    spellCheckTodoTitles: merged.spellCheckTodoTitles ?? true,
    customSpellDictionary: normalizeCustomSpellDictionary(merged.customSpellDictionary),
    templatesFolderPath:
      typeof merged.templatesFolderPath === 'string' && merged.templatesFolderPath.trim()
        ? merged.templatesFolderPath.trim()
        : '/Templates',
    assetsFolderPath:
      typeof merged.assetsFolderPath === 'string' && merged.assetsFolderPath.trim()
        ? merged.assetsFolderPath.trim()
        : '/assets',
    dailyRecurringChecklist:
      typeof merged.dailyRecurringChecklist === 'string' ? merged.dailyRecurringChecklist : '',
    snapshotsEnabled: merged.snapshotsEnabled ?? true,
    maxSnapshotsPerNote:
      typeof merged.maxSnapshotsPerNote === 'number' &&
      Number.isFinite(merged.maxSnapshotsPerNote) &&
      merged.maxSnapshotsPerNote >= 5 &&
      merged.maxSnapshotsPerNote <= 100
        ? Math.round(merged.maxSnapshotsPerNote)
        : 25,
    snapshotMaxAgeDays:
      merged.snapshotMaxAgeDays === 0
        ? 0
        : typeof merged.snapshotMaxAgeDays === 'number' &&
            Number.isFinite(merged.snapshotMaxAgeDays) &&
            merged.snapshotMaxAgeDays >= 7 &&
            merged.snapshotMaxAgeDays <= 365
          ? Math.round(merged.snapshotMaxAgeDays)
          : 90,
    snapshotMaxTotalMb:
      typeof merged.snapshotMaxTotalMb === 'number' &&
      Number.isFinite(merged.snapshotMaxTotalMb) &&
      merged.snapshotMaxTotalMb >= 5 &&
      merged.snapshotMaxTotalMb <= 250
        ? Math.round(merged.snapshotMaxTotalMb)
        : 25,
  };
}

export function computePortableSettingsDigest(portable: PortableWorkspaceSettings): string {
  const ordered: Record<string, unknown> = {};
  for (const key of PORTABLE_KEYS) {
    ordered[key] = portable[key];
  }
  return JSON.stringify(ordered);
}

export function createPortableWorkspaceSettingsFile(
  settings: AppSettings,
  updatedAt: number = Date.now()
): PortableWorkspaceSettingsFile {
  return {
    version: WORKSPACE_SETTINGS_SCHEMA_VERSION,
    updatedAt,
    settings: extractPortableWorkspaceSettings(settings),
  };
}

export function parsePortableWorkspaceSettingsFile(
  raw: unknown
): PortableWorkspaceSettingsFile | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Partial<PortableWorkspaceSettingsFile> & {
    settings?: unknown;
    updatedAt?: unknown;
  };
  if (!candidate.settings || typeof candidate.settings !== 'object') return null;
  const updatedAt =
    typeof candidate.updatedAt === 'number' &&
    Number.isFinite(candidate.updatedAt) &&
    candidate.updatedAt > 0
      ? Math.round(candidate.updatedAt)
      : 1;
  return {
    version: 1,
    updatedAt,
    settings: extractPortableWorkspaceSettings(
      candidate.settings as Partial<PortableWorkspaceSettings>
    ),
  };
}

export function mergePortableWorkspaceSettings(
  localSettings: AppSettings,
  remoteFileRaw: unknown,
  options?: {
    localUpdatedAt?: number;
    lastSyncedRemoteUpdatedAt?: number;
  }
): PortableSyncMergeResult {
  const localPortable = extractPortableWorkspaceSettings(localSettings);
  const localDigest = computePortableSettingsDigest(localPortable);
  const remoteFile = parsePortableWorkspaceSettingsFile(remoteFileRaw);

  if (!remoteFile) {
    const now = options?.localUpdatedAt || Date.now();
    return {
      mergedSettings: localSettings,
      portableSettings: localPortable,
      digest: localDigest,
      changedLocal: false,
      shouldWriteRemote: true,
      nextUpdatedAt: now,
    };
  }

  const remotePortable = remoteFile.settings;
  const remoteDigest = computePortableSettingsDigest(remotePortable);
  const localUpdatedAt = options?.localUpdatedAt ?? 0;
  const lastSyncedRemoteUpdatedAt = options?.lastSyncedRemoteUpdatedAt ?? 0;
  const remoteUpdatedAt = remoteFile.updatedAt;

  if (localDigest === remoteDigest) {
    return {
      mergedSettings: localSettings,
      portableSettings: localPortable,
      digest: localDigest,
      changedLocal: false,
      shouldWriteRemote: false,
      nextUpdatedAt: Math.max(localUpdatedAt, remoteUpdatedAt),
    };
  }

  const remoteChangedSinceSync = remoteUpdatedAt > lastSyncedRemoteUpdatedAt;
  const localChangedSinceSync = localUpdatedAt > lastSyncedRemoteUpdatedAt;

  let chosenPortable: PortableWorkspaceSettings;
  let shouldWriteRemote = false;

  if (remoteChangedSinceSync && localChangedSinceSync) {
    // Two-way offline edit conflict: newer timestamp wins scalars; collections merge additively
    const base = remoteUpdatedAt >= localUpdatedAt ? remotePortable : localPortable;
    const secondary = remoteUpdatedAt >= localUpdatedAt ? localPortable : remotePortable;
    chosenPortable = {
      ...base,
      customSpellDictionary: normalizeCustomSpellDictionary([
        ...(base.customSpellDictionary || []),
        ...(secondary.customSpellDictionary || []),
      ]),
      customProjects: normalizeStringList([
        ...(base.customProjects || []),
        ...(secondary.customProjects || []),
      ]),
      customContexts: normalizeStringList([
        ...(base.customContexts || []),
        ...(secondary.customContexts || []),
      ]),
      savedTodoFilters: mergeSavedFilters(
        base.savedTodoFilters || [],
        secondary.savedTodoFilters || []
      ),
    };
    shouldWriteRemote = computePortableSettingsDigest(chosenPortable) !== remoteDigest;
  } else if (remoteChangedSinceSync && remoteUpdatedAt >= localUpdatedAt) {
    chosenPortable = remotePortable;
    shouldWriteRemote = false;
  } else {
    chosenPortable = localPortable;
    shouldWriteRemote = true;
  }

  const chosenDigest = computePortableSettingsDigest(chosenPortable);
  const changedLocal = chosenDigest !== localDigest;

  const mergedSettings: AppSettings = {
    ...localSettings,
    ...chosenPortable,
  };

  return {
    mergedSettings,
    portableSettings: chosenPortable,
    digest: chosenDigest,
    changedLocal,
    shouldWriteRemote,
    nextUpdatedAt: Math.max(localUpdatedAt, remoteUpdatedAt),
  };
}
