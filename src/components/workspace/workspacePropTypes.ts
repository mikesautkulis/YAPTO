import React from 'react';
import {
  AppSettings,
  AppTab,
  AutoSaveStatus,
  CalendarEventItem,
  NoteFile,
  ThemeDefinition,
  ToastOptions,
} from '../../types';
import { WorkspaceDirectoryState } from '../../services/directoryStorageService';
import { TodayReminderAgendaItem } from '../../utils/todayAgenda';
import {
  DailyChecklistInlineEditDraft,
  ReminderInlineEditDraft,
  ReminderTimingAdjustment,
  TodoInlineEditDraft,
} from '../../utils/todayInlineEdit';
import type { PreviousDayTargetStatus } from '../../utils/dailyNotes';
import type {
  CheckboxAdmonitionSymbol,
  MarkdownCheckboxMarker,
} from '../../utils/markdownCheckboxes';
import type { UnlinkedMentionItem } from '../../utils/wikiLinks';

export interface WorkspaceSharedBundle {
  notes: NoteFile[];
  activeNote: NoteFile;
  activeTab: AppTab;
  previewMode: boolean;
  settings: AppSettings;
  theme: ThemeDefinition;
  autoSaveStatus?: AutoSaveStatus;
  lastSavedAt?: number;
  selectedTagFilter?: string | null;
  pendingNoteLineJump?: { noteId: string; lineIndex: number; token: number } | null;
  pendingTemplateTrigger?: number;
  pendingTodoFilterTrigger?: { presetId: string; token: number } | null;
  todaySnoozeRevision?: number;
  directoryPrompt?: React.ReactNode;
  directoryState?: WorkspaceDirectoryState;
  directoryBusy?: boolean;
  onPickDirectory?: () => void;
  onGrantDirectoryPermission?: () => void;
  onReloadFromDirectory?: () => void;
  onWriteAllToDirectory?: () => void;
  onUnlinkDirectory?: () => void;
  onTabChange: (tab: AppTab) => void;
  onSelectNote: (noteId: string) => void;
  onSelectNoteAtLine?: (noteId: string, lineIndex: number) => void;
  canNavigateBack?: boolean;
  canNavigateForward?: boolean;
  onNavigateBack?: () => void;
  onNavigateForward?: () => void;
  onContentChange: (newContent: string, explicitNoteId?: string) => void;
  onCreateNote: (name: string, content?: string, path?: string) => void;
  onCreateNotesBatch?: (items: Array<{ name: string; content: string; path?: string }>) => void;
  onCreateTemplateFile?: (name: string, content: string, folderPath: string) => void;
  onRenameNote?: (noteId: string, newName: string) => { ok: boolean; error?: string };
  onMoveNote?: (noteId: string, targetFolder: string) => { ok: boolean; error?: string };
  onRestoreNotes?: (nextNotes: NoteFile[], summaryText: string) => void;
  onDeleteNote: (noteId: string) => void;
  onToggleBookmark: (noteId: string) => void;
  onWikiLinkClick?: (target: string, sourceNote?: NoteFile) => void;
  onConvertUnlinkedMention?: (targetNote: NoteFile, mention: UnlinkedMentionItem) => void;
  onSelectTagFilter?: (tag: string | null) => void;
  onViewTagInFiles?: (tag: string) => void;
  onRenameTag?: (oldTag: string, newTag: string) => void;
  onRemoveTag?: (targetTag: string) => void;
  onArchiveDoneTasks?: () => void;
  onAutoArchiveTodoTask?: (
    completedLine: string,
    previousTodoContent: string,
    spawnedRecurring: boolean
  ) => void;
  onOpenDoneFile?: () => void;
  onRestoreDoneTask?: (lineIndex: number, rawLine: string) => void;
  onRestoreDoneTasksBatch?: (lineNumbers: number[], rawLines: string[]) => void;
  onSendTodoTasksToDailyNote?: (rawLines: string[]) => void;
  onMoveDailyTasksToTodo?: (selectedLineIndices: number[]) => void;
  onCommitSelectionToTodo?: (formattedLines: string[]) => void;
  onPurgeEmptyDailyDays?: () => void;
  onTodayToggleTodo?: (source: 'todo' | 'done', lineNumber: number) => void;
  onTodayToggleDailyItem?: (lineIndex: number) => void;
  onTodayUpdatePreviousDayItemStatus?: (
    lineIndex: number,
    targetMarker: PreviousDayTargetStatus
  ) => void;
  onTodaySetDailyMarker?: (
    lineIndex: number,
    expectedRawLine: string,
    targetMarker: MarkdownCheckboxMarker
  ) => void;
  onTodayToggleDailyAdmonition?: (
    lineIndex: number,
    expectedRawLine: string,
    symbol: CheckboxAdmonitionSymbol
  ) => void;
  onTodayBatchUpdatePreviousDayStatus?: (
    lineIndices: number[],
    targetMarker: PreviousDayTargetStatus
  ) => void;
  onTodayMigrateDailyLinesToTodo?: (lineIndices: number[], formattedLines: string[]) => void;
  onTodayAutoMigrateScheduledLines?: (
    lineIndices: number[],
    options?: { overrideDailyContent?: string; forceEvenIfDisabled?: boolean }
  ) => void;
  onTodayReorderDailyChecklist?: (sourceLineIndex: number, targetLineIndex: number) => void;
  onTodayEditTodoTask?: (
    lineNumber: number,
    expectedRawLine: string,
    draft: TodoInlineEditDraft
  ) => string | null;
  onTodayEditReminder?: (
    reminder: TodayReminderAgendaItem,
    draft: ReminderInlineEditDraft
  ) => string | null;
  onTodayEditDailyChecklist?: (
    lineIndex: number,
    expectedRawLine: string,
    draft: DailyChecklistInlineEditDraft
  ) => string | null;
  onTodaySendDailyChecklistToTodo?: (lineIndex: number) => void;
  onTodayMarkReminderDone?: (reminder: TodayReminderAgendaItem) => void;
  onTodayAdjustReminderTiming?: (
    reminder: TodayReminderAgendaItem,
    adjustment: ReminderTimingAdjustment
  ) => void;
  onTodaySaveCalendarEventToDaily?: (event: CalendarEventItem, targetIsoDate: string) => void;
  onTodayCopyCalendarEventToTodo?: (event: CalendarEventItem, targetIsoDate: string) => void;
  onEnsureTodayDailySection?: () => void;
  onJumpToTabLine?: (target: 'todo' | 'done' | 'daily-notes', lineIndex: number) => void;
  onQuickAddFromToday?: (target: 'daily' | 'todo') => void;
  onOpenDiskFile: () => void;
  onOpenCloudModal: () => void;
  onOpenSetupGuide?: () => void;
  onUpdateSettings: (newSettings: AppSettings) => void;
  onOpenQuickSwitcher?: () => void;
  onOpenVersionHistory?: (noteId?: string) => void;
  onOpenNotificationQuickAdd?: () => void;
  onNotify?: (msg: string, options?: ToastOptions) => void;
  onRegisterBackHandler?: (handler: (() => boolean) | null) => void;
  onConsumeNoteLineJump?: () => void;
  onConsumeTemplateTrigger?: () => void;
  onConsumeTodoFilterTrigger?: () => void;
  onJumpToReminderLine?: (lineIndex: number) => void;
  onEditorFocusChange?: (isFocused: boolean) => void;
}

export interface DesktopWorkspaceProps extends WorkspaceSharedBundle {
  splitPreview: boolean;
  openTabIds?: string[];
  onCloseOpenTab?: (noteId: string) => void;
  onOpenKeyboardShortcuts?: () => void;
  onOpenThemeModal: () => void;
  onCycleMarkdownViewMode: () => void;
  onTogglePreviewMode: () => void;
  onSwitchToAndroidMode: () => void;
  onEditorSave?: () => void;
}

export interface AndroidShellProps extends WorkspaceSharedBundle {
  isPhoneFrame: boolean;
  onTogglePreview: () => void;
  onTogglePhoneFrame?: () => void;
  onSwitchToDesktopMode?: () => void;
}
