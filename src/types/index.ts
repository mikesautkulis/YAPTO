import type { MarkdownCheckboxMarker } from '../utils/markdownCheckboxes';

export interface NoteFile {
  id: string;
  name: string;
  path: string; // e.g. "/" or "/Projects"
  content: string;
  modifiedAt: number;
  createdAt: number;
  isQuickNote?: boolean;
  isTodo?: boolean;
  isBookmarked?: boolean;
  tags?: string[];
  syncStatus?: 'synced' | 'modified' | 'conflict' | 'pending';
  isDiskFile?: boolean;
}

export type ViewMode = 'auto' | 'android' | 'desktop';
export type AppTab = 'today' | 'todo' | 'done' | 'daily-notes' | 'files' | 'settings' | 'editor';
export type LaunchView = 'today' | 'todo' | 'daily-notes' | 'files' | 'last-opened';
export type CursorPositionOption = 'top' | 'end' | 'remember';
export type IndentSpacesOption = 2 | 4 | 'tab';
export type InsertPosition = 'append' | 'prepend';
export type RolloverTargetStateMode = 'unchecked' | 'unchanged';
export type DailyNotesStarterMode = 'bullet' | 'checkbox' | 'spaced-bullet' | 'none';
export type DailyReminderSnoozeMinutes = 5 | 10 | 15 | 30;
export type DailyCalendarLineStyle = 'reminder' | 'plain-bullet';
export type DailyCalendarTimeStyle = '24h' | '12h' | 'compact24h';
export type TodayWidgetFilterMode = 'both' | 'todo' | 'daily' | 'reminders';

export interface DeviceCalendarInfo {
  id: string;
  name: string;
  accountName?: string;
  color?: string;
  isPrimary?: boolean;
  source: 'android' | 'ics';
}

export interface CalendarEventItem {
  id: string;
  eventId: string;
  calendarId: string;
  calendarName: string;
  calendarColor?: string;
  title: string;
  startMs: number;
  endMs: number;
  isAllDay: boolean;
  location?: string;
  description?: string;
  attendees?: string[];
  meetingUrl?: string;
  source: 'android' | 'ics';
}

export type AutoSaveStatus = 'saved' | 'saving' | 'unsaved';

export type NewNoteFilenameFormat =
  | 'YYYY-MM-DD_HH-mm'
  | 'YYYY-MM-DD'
  | 'YYYY-MM-DD_HH-mm-ss'
  | 'YYYYMMDD_HHmmss'
  | 'Note-XXXX'
  | 'Untitled'
  | (string & {});

export type NewNoteCreationMode = 'dialog' | 'instant';

export const DEFAULT_FONT_SIZE = 15;

/**
 * Returns the effective font size in pixels.
 * If fontSize is 0, undefined, or invalid, returns fallback 15px.
 * Clamps valid values within [10, 36].
 */
export function getEffectiveFontSize(fontSize?: number | string): number {
  const num = typeof fontSize === 'string' ? parseInt(fontSize, 10) : fontSize;
  if (typeof num !== 'number' || isNaN(num) || num <= 0) {
    return DEFAULT_FONT_SIZE;
  }
  return Math.min(36, Math.max(10, Math.round(num)));
}

export type EditorThemeId =
  | 'catppuccin-mocha'
  | 'catppuccin-latte'
  | 'amoled-black'
  | 'pure-white'
  | 'tokyo-night'
  | 'tokyo-night-day'
  | 'gruvbox-dark'
  | 'gruvbox-light'
  | 'material-darker'
  | 'material-lighter'
  | 'one-dark'
  | 'one-light'
  | 'dracula'
  | 'nord'
  | 'solarized-dark'
  | 'solarized-light'
  | 'github-dark'
  | 'github-light'
  | 'vscode-dark'
  | 'vscode-light';

export type ThemeMode = 'manual' | 'system';

export interface CloudAccount {
  connected: boolean;
  accountEmail?: string;
  accountName?: string;
  lastSynced?: number;
  autoSync: boolean;
}

export interface ToastOptions {
  actionLabel?: string;
  onAction?: () => void;
  durationMs?: number;
}

export type MarkdownHelperActionId =
  | 'bold'
  | 'italic'
  | 'strikethrough'
  | 'heading'
  | 'checklist'
  | 'bulletList'
  | 'numberedList'
  | 'quote'
  | 'code'
  | 'codeBlock'
  | 'link'
  | 'wikiLink'
  | 'hashtag'
  | 'table'
  | 'horizontalRule'
  | 'indent'
  | 'outdent'
  | 'moveUp'
  | 'moveDown'
  | 'dailyHeader'
  | 'timestamp'
  | 'sendToCalendar'
  | 'sendToTodo'
  | 'template'
  | 'asset'
  | 'format';

export interface WikiLinkMatch {
  raw: string; // e.g. "[[Target|Display]]" or "[[Target]]"
  target: string;
  alias?: string;
  index: number;
}

export interface BacklinkItem {
  sourceNoteId: string;
  sourceNoteName: string;
  sourceNotePath: string;
  targetRaw: string;
  alias?: string;
  snippet: string;
  lineIndex: number;
}

export type TodoHelperActionId =
  | 'moveUp'
  | 'moveDown'
  | 'toggleDone'
  | 'cancel'
  | 'delete'
  | 'priority'
  | 'creationDate'
  | 'dueDate'
  | 'thresholdDate'
  | 'recurrence'
  | 'toggleHidden'
  | 'project'
  | 'context'
  | 'sendToCalendar'
  | 'sendToDaily'
  | 'sort'
  | 'archive';

export type BottomNavActionId = 'today' | 'todo' | 'done' | 'daily-notes' | 'files' | 'quickAdd';

export type TodoCompletionBehavior = 'in-place' | 'move-to-bottom' | 'auto-archive';

export type TodoSortFactor =
  'priority' | 'creation' | 'completed' | 'due' | 'threshold' | 'project' | 'context' | 'alpha';

export type TodoSortDirection = 'asc' | 'desc';

export type TodoFilterStatus = 'all' | 'active' | 'completed' | 'cancelled';
export type TodoPriorityMode = 'all' | 'has' | 'none' | 'specific';
export type TodoTagMatchMode = 'any' | 'all' | 'none';
export type TodoDueFilter = 'all' | 'overdue' | 'today' | 'week' | 'future' | 'has' | 'none';
export type TodoThresholdFilter = 'all' | 'actionable' | 'future';
export type TodoRecurrenceFilter = 'all' | 'recurring' | 'non-recurring';
export type TodoHiddenFilter = 'exclude' | 'include' | 'only';
export type TodoCreationFilter = 'all' | 'today' | 'week' | 'undated';

export interface TodoFilterState {
  query: string;
  status: TodoFilterStatus;
  priorityMode: TodoPriorityMode;
  priorities: string[];
  projects: string[];
  projectMode: TodoTagMatchMode;
  contexts: string[];
  contextMode: TodoTagMatchMode;
  dueFilter: TodoDueFilter;
  thresholdFilter: TodoThresholdFilter;
  recurrenceFilter: TodoRecurrenceFilter;
  hiddenFilter: TodoHiddenFilter;
  creationFilter: TodoCreationFilter;
}

export interface SavedTodoFilterPreset {
  id: string;
  name: string;
  filter: TodoFilterState;
}

export interface HelperBarItemConfig<T extends string = string> {
  id: T;
  visible: boolean;
}

export interface DirectoryStorageMeta {
  enabled?: boolean;
  backend?: 'saf' | 'fsa' | 'memory';
  folderLabel?: string;
  autoSync?: boolean;
  lastSynced?: number;
  lastFileCount?: number;
}

export interface AppSettings {
  viewMode: ViewMode;
  defaultLaunchView: LaunchView;
  cursorPositionOnOpen: CursorPositionOption;
  indentSpaces: IndentSpacesOption;
  dailyNotesFileName: string;
  dailyNotesDateFormat: string;
  dailyNotesTimeFormat: string;
  dailyNotesHeaderLevel: 1 | 2 | 3;
  dailyNotesIncludeTimestamp?: boolean;
  dailyNotesInsertPosition: InsertPosition;
  dailyNotesTemplate?: string;
  dailyNotesStarterMode?: DailyNotesStarterMode;
  dailyNotesEmptyStarterDefaultMigrated?: boolean;
  dailyRemindersEnabled?: boolean;
  dailyReminderSnoozeMinutes?: DailyReminderSnoozeMinutes;
  dailyRemindersQuietHoursEnabled?: boolean;
  dailyRemindersQuietStart?: string;
  dailyRemindersQuietEnd?: string;
  dailyCalendarLineStyle?: DailyCalendarLineStyle;
  dailyCalendarDefaultReminderOffset?: string;
  dailyCalendarTimeStyle?: DailyCalendarTimeStyle;
  dailyCalendarIncludeAllDay?: boolean;
  dailyCalendarIncludeEndTime?: boolean;
  dailyCalendarIncludeLocation?: boolean;
  dailyCalendarIncludeCalendarName?: boolean;
  dailyCalendarIncludeDescription?: boolean;
  dailyCalendarIncludeAttendees?: boolean;
  dailyCalendarIncludeMeetingLinks?: boolean;
  dailyCalendarAgendaHorizonDays?: 1 | 3 | 7;
  dailyCalendarSubheading?: string;
  dailyCalendarExcludedIds?: string[];
  dailyCalendarAutoImportToday?: boolean;
  todayWidgetFilter?: TodayWidgetFilterMode;
  todayWidgetMaxItems?: number;
  editorTheme: EditorThemeId;
  themeMode?: ThemeMode;
  autoLightTheme?: EditorThemeId;
  autoDarkTheme?: EditorThemeId;
  fontSize: number;
  fontFamily: 'monospace' | 'sans' | 'serif';
  markdownHelperBar?: HelperBarItemConfig<MarkdownHelperActionId>[];
  todoHelperBar?: HelperBarItemConfig<TodoHelperActionId>[];
  bottomNavBar?: HelperBarItemConfig<BottomNavActionId>[];
  newNoteFilenameFormat?: NewNoteFilenameFormat;
  newNoteFileExtension?: '.md' | '.txt';
  newNoteCreationMode?: NewNoteCreationMode;
  cloudSync: {
    github?: CloudAccount & { repo?: string; branch?: string };
    autoSyncIntervalMinutes: number; // 0 = off, 5, 15, 60
  };
  lastOpenedFileId?: string;
  customProjects?: string[];
  customContexts?: string[];
  defaultMarkdownView?: 'edit' | 'preview';
  todoDisplayMode?: 'list' | 'editor';
  todoCompletionBehavior?: TodoCompletionBehavior;
  savedTodoFilters?: SavedTodoFilterPreset[];
  quickAddTodoPosition?: 'top' | 'bottom';
  quickAddDailyNotesPosition?: 'top' | 'bottom';
  quickAddMarkdownPosition?: 'bottom' | 'top';
  quickAddAutoClose?: boolean;
  notificationQuickAddEnabled?: boolean;
  todoFilePath?: string;
  doneFilePath?: string;
  archiveToDailyNotes?: boolean;
  collapseEmptyDailyEntries?: boolean;
  showHiddenTasks?: boolean;
  hideFutureThresholdTasks?: boolean;
  hideSomedayZTasks?: boolean;
  ignoredRolloverTasks?: string[];
  rolloverCheckboxStates?: MarkdownCheckboxMarker[];
  rolloverPreserveStates?: MarkdownCheckboxMarker[];
  rolloverTargetStateMode?: RolloverTargetStateMode;
  rolloverMarkSourceDeferred?: boolean;
  rolloverLookbackDays?: number | null;
  rolloverInProgressDefaultMigrated?: boolean;
  formatMarkdownOnSave?: boolean;
  semanticLineBreaks?: boolean;
  enableMarkdownLint?: boolean;
  autoOutdentSublists?: boolean;
  templatesFolderPath?: string;
  assetsFolderPath?: string;
  dailyRecurringChecklist?: string;
  snapshotsEnabled?: boolean;
  maxSnapshotsPerNote?: number;
  snapshotMaxAgeDays?: number;
  snapshotMaxTotalMb?: number;
  directoryStorage?: DirectoryStorageMeta;
}

export interface SyncConflict {
  fileId: string;
  fileName: string;
  localContent: string;
  remoteContent: string;
  remoteSource: 'GitHub';
  timestamp: number;
}

export interface ThemeSyntaxColors {
  heading: string;
  bold: string;
  italic: string;
  link: string;
  inlineCode: string;
  inlineCodeBg: string;
  quote: string;
  listMarker: string;
  keyword: string;
  string: string;
  comment: string;
  number: string;
}

export interface ThemeDefinition {
  id: EditorThemeId;
  name: string;
  type: 'dark' | 'light';
  description: string;
  bgCanvas: string;
  bgSurface: string;
  bgSurfaceContainer: string;
  bgElevated: string;
  textPrimary: string;
  textSecondary: string;
  accent: string;
  accentForeground: string;
  accentTonal: string;
  border: string;
  codeBg: string;
  headerColor: string;
  selectionBg: string;
  activeLineBg: string;
  syntax: ThemeSyntaxColors;
}

export interface RemoteCloudFile {
  id: string;
  name: string;
  source: 'GitHub';
  modifiedAt: string;
  size: string;
  content: string;
  remoteId?: string;
  relativePath?: string;
  sha?: string;
}
