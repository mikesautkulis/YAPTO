import React, { Suspense, lazy } from 'react';
import {
  AppSettings,
  AppTab,
  CalendarEventItem,
  NoteFile,
  ThemeDefinition,
  ToastOptions,
  TodoFilterState,
} from '../../types';
import { WorkspaceDirectoryState } from '../../services/directoryStorageService';
import { TodayReminderAgendaItem } from '../../utils/todayAgenda';
import {
  DailyChecklistInlineEditDraft,
  ReminderInlineEditDraft,
  ReminderTimingAdjustment,
  TodoInlineEditDraft,
} from '../../utils/todayInlineEdit';
import { QUICK_VIEW_PRESETS } from '../../utils/todoFilter';
import { isCsvNote, isHighlightedCodeNote, isPlainTextNote } from '../../utils/filePaths';
import { ErrorBoundary } from '../ErrorBoundary';
import { EmptyEditorState } from '../EmptyEditorState';
import type { MarkdownEditorHandle } from '../MarkdownEditor';
import type { TodoViewHandle } from '../TodoView';
import type { CodeFileEditorHandle } from '../editor/CodeFileEditor';
import type { GlobalQuickAddBarHandle } from '../GlobalQuickAddBar';
import type { PreviousDayTargetStatus } from '../../utils/dailyNotes';
import type {
  CheckboxAdmonitionSymbol,
  MarkdownCheckboxMarker,
} from '../../utils/markdownCheckboxes';
import type { UnlinkedMentionItem } from '../../utils/wikiLinks';

const TodayView = lazy(() => import('../TodayView').then((m) => ({ default: m.TodayView })));
const TodoView = lazy(() => import('../TodoView').then((m) => ({ default: m.TodoView })));
const MarkdownEditor = lazy(() =>
  import('../MarkdownEditor').then((m) => ({ default: m.MarkdownEditor }))
);
const MarkdownPreview = lazy(() =>
  import('../MarkdownPreview').then((m) => ({ default: m.MarkdownPreview }))
);
const FileBrowser = lazy(() => import('../FileBrowser').then((m) => ({ default: m.FileBrowser })));
const SettingsView = lazy(() =>
  import('../SettingsView').then((m) => ({ default: m.SettingsView }))
);
const CsvWorkspaceView = lazy(() =>
  import('../csv/CsvWorkspaceView').then((m) => ({ default: m.CsvWorkspaceView }))
);
const CodeFileEditor = lazy(() =>
  import('../editor/CodeFileEditor').then((m) => ({ default: m.CodeFileEditor }))
);

interface WorkspacePrimaryViewProps {
  variant: 'desktop' | 'mobile';
  notes: NoteFile[];
  activeNote: NoteFile;
  dailyNote: NoteFile;
  activeTodoDocument: NoteFile;
  currentDocumentNote: NoteFile;
  activeTab: AppTab;
  previewMode: boolean;
  splitPreview?: boolean;
  isTodoOrDone: boolean;
  settings: AppSettings;
  theme: ThemeDefinition;
  directoryPrompt?: React.ReactNode;
  directoryState?: WorkspaceDirectoryState;
  directoryBusy?: boolean;
  todaySnoozeRevision: number;
  todoFilter: TodoFilterState;
  fileSearchTrigger: number;
  selectedTagFilter: string | null;
  pendingSettingsCategory: string | null;
  isNewFileModalOpen?: boolean;
  isQuickAddOpen?: boolean;
  globalQuickAddRef?: React.RefObject<GlobalQuickAddBarHandle | null>;
  todoEditorRef: React.RefObject<TodoViewHandle | null>;
  markdownEditorRef: React.RefObject<MarkdownEditorHandle | null>;
  codeEditorRef?: React.RefObject<CodeFileEditorHandle | null>;
  previewScrollRef?: React.RefObject<HTMLDivElement | null>;
  onConsumePendingSettingsCategory: () => void;
  onChangeTodoFilter: (next: TodoFilterState) => void;
  onResetTodoFilter: () => void;
  onOpenTodoFilterMenu: () => void;
  onOpenRolloverModal: () => void;
  onOpenCalendarImport: (isoDate?: string) => void;
  onOpenNewFileModal?: () => void;
  onCloseNewFileModal?: () => void;
  onQuickAddToday: (target: 'daily' | 'todo') => void;
  onTabChange: (tab: AppTab) => void;
  onTogglePreview: () => void;
  onSelectNote: (noteId: string) => void;
  onSelectNoteAtLine?: (noteId: string, lineIndex: number) => void;
  onContentChange: (newContent: string, explicitNoteId?: string) => void;
  onCreateNote: (name: string, content?: string, path?: string) => void;
  onCreateEmptyNewDoc: () => void;
  onCreateNotesBatch?: (items: Array<{ name: string; content: string; path?: string }>) => void;
  onCreateTemplateFile?: (name: string, content: string, folderPath: string) => void;
  onRenameNote?: (noteId: string, newName: string) => { ok: boolean; error?: string };
  onMoveNote?: (noteId: string, targetFolder: string) => { ok: boolean; error?: string };
  onRestoreNotes?: (nextNotes: NoteFile[], summaryText: string) => void;
  onDeleteNote: (noteId: string) => void;
  onToggleBookmark: (noteId: string) => void;
  onOpenDiskFile: () => void;
  onOpenCloudModal: () => void;
  onOpenSetupGuide?: () => void;
  onUpdateSettings: (newSettings: AppSettings) => void;
  onArchiveDoneTasks?: () => void;
  onAutoArchiveTodoTask?: (
    completedLine: string,
    previousTodoContent: string,
    spawnedRecurring: boolean
  ) => void;
  onRestoreDoneTask?: (lineIndex: number, rawLine: string) => void;
  onRestoreDoneTasksBatch?: (lineNumbers: number[], rawLines: string[]) => void;
  onSendTodoTasksToDailyNote?: (rawLines: string[]) => void;
  onCommitSelectionToTodo?: (formattedLines: string[]) => void;
  onWikiLinkClick?: (target: string, sourceNote?: NoteFile) => void;
  onConvertUnlinkedMention?: (targetNote: NoteFile, mention: UnlinkedMentionItem) => void;
  onSelectTagFilter?: (tag: string | null) => void;
  onViewTagInFiles?: (tag: string) => void;
  onRenameTag?: (oldTag: string, newTag: string) => void;
  onRemoveTag?: (targetTag: string) => void;
  onNotify?: (msg: string, options?: ToastOptions) => void;
  onOpenNotificationQuickAdd?: () => void;
  onPickDirectory?: () => void;
  onGrantDirectoryPermission?: () => void;
  onReloadFromDirectory?: () => void;
  onWriteAllToDirectory?: () => void;
  onUnlinkDirectory?: () => void;
  onJumpToReminderLine?: (lineIndex: number) => void;
  onOpenVersionHistory?: (noteId?: string) => void;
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
  onEditorFocusChange?: (isFocused: boolean) => void;
  onHistoryChange: (history: { canUndo: boolean; canRedo: boolean }) => void;
  onCursorChange?: (pos: { line: number; col: number }) => void;
  onLintCountChange?: (count: number) => void;
  onSaveMarkdown?: () => void;
  onEditorScrollRatio?: (ratio: number) => void;
  onPreviewScroll?: (e: React.UIEvent<HTMLDivElement>) => void;
  onRegisterChildBackHandler: (handler: (() => boolean) | null) => void;
}

export const WorkspacePrimaryView: React.FC<WorkspacePrimaryViewProps> = ({
  variant,
  notes,
  activeNote,
  dailyNote,
  activeTodoDocument,
  currentDocumentNote,
  activeTab,
  previewMode,
  splitPreview = false,
  isTodoOrDone,
  settings,
  theme,
  directoryPrompt,
  directoryState,
  directoryBusy,
  todaySnoozeRevision,
  todoFilter,
  fileSearchTrigger,
  selectedTagFilter,
  pendingSettingsCategory,
  isNewFileModalOpen,
  isQuickAddOpen,
  globalQuickAddRef,
  todoEditorRef,
  markdownEditorRef,
  codeEditorRef,
  previewScrollRef,
  onConsumePendingSettingsCategory,
  onChangeTodoFilter,
  onResetTodoFilter,
  onOpenTodoFilterMenu,
  onOpenRolloverModal,
  onOpenCalendarImport,
  onOpenNewFileModal,
  onCloseNewFileModal,
  onQuickAddToday,
  onTabChange,
  onTogglePreview,
  onSelectNote,
  onSelectNoteAtLine,
  onContentChange,
  onCreateNote,
  onCreateEmptyNewDoc,
  onCreateNotesBatch,
  onCreateTemplateFile,
  onRenameNote,
  onMoveNote,
  onRestoreNotes,
  onDeleteNote,
  onToggleBookmark,
  onOpenDiskFile,
  onOpenCloudModal,
  onOpenSetupGuide,
  onUpdateSettings,
  onArchiveDoneTasks,
  onAutoArchiveTodoTask,
  onRestoreDoneTask,
  onRestoreDoneTasksBatch,
  onSendTodoTasksToDailyNote,
  onCommitSelectionToTodo,
  onWikiLinkClick,
  onConvertUnlinkedMention,
  onSelectTagFilter,
  onViewTagInFiles,
  onRenameTag,
  onRemoveTag,
  onNotify,
  onOpenNotificationQuickAdd,
  onPickDirectory,
  onGrantDirectoryPermission,
  onReloadFromDirectory,
  onWriteAllToDirectory,
  onUnlinkDirectory,
  onJumpToReminderLine,
  onOpenVersionHistory,
  onTodayToggleTodo,
  onTodayToggleDailyItem,
  onTodayUpdatePreviousDayItemStatus,
  onTodaySetDailyMarker,
  onTodayToggleDailyAdmonition,
  onTodayMigrateDailyLinesToTodo,
  onTodayAutoMigrateScheduledLines,
  onTodayReorderDailyChecklist,
  onTodayEditTodoTask,
  onTodayEditReminder,
  onTodayEditDailyChecklist,
  onTodaySendDailyChecklistToTodo,
  onTodayMarkReminderDone,
  onTodayAdjustReminderTiming,
  onTodaySaveCalendarEventToDaily,
  onTodayCopyCalendarEventToTodo,
  onEnsureTodayDailySection,
  onJumpToTabLine,
  onEditorFocusChange,
  onHistoryChange,
  onCursorChange,
  onLintCountChange,
  onSaveMarkdown,
  onEditorScrollRatio,
  onPreviewScroll,
  onRegisterChildBackHandler,
}) => {
  const isDesktop = variant === 'desktop';
  const markdownTargetNote =
    !isDesktop && activeTab === 'daily-notes' ? dailyNote : currentDocumentNote;
  const isDailyActive = activeTab === 'daily-notes';
  const isCsvTarget = !isDailyActive && isCsvNote(markdownTargetNote);
  const isCodeTarget = !isDailyActive && isHighlightedCodeNote(markdownTargetNote);
  const isPlainTextTarget = isPlainTextNote(markdownTargetNote, settings);

  if (activeTab === 'settings') {
    return (
      <ErrorBoundary
        theme={theme}
        compact
        resetKey={activeTab}
        title="Settings panel failed to load"
        description="Return to your notes or reload to recover."
      >
        <Suspense
          fallback={
            <div
              className="flex-1 flex items-center justify-center text-xs"
              style={{ color: theme.textSecondary }}
            >
              Loading settings...
            </div>
          }
        >
          <SettingsView
            settings={settings}
            theme={theme}
            notes={notes}
            onUpdateSettings={onUpdateSettings}
            onOpenCloudModal={onOpenCloudModal}
            onOpenSetupGuide={onOpenSetupGuide}
            onRestoreNotes={onRestoreNotes}
            onOpenNotificationQuickAdd={onOpenNotificationQuickAdd}
            onNotify={onNotify}
            directoryState={directoryState}
            directoryBusy={directoryBusy}
            onPickDirectory={onPickDirectory}
            onGrantDirectoryPermission={onGrantDirectoryPermission}
            onReloadFromDirectory={onReloadFromDirectory}
            onWriteAllToDirectory={onWriteAllToDirectory}
            onUnlinkDirectory={onUnlinkDirectory}
            focusCategory={pendingSettingsCategory}
            onConsumeFocusCategory={onConsumePendingSettingsCategory}
            onJumpToReminderLine={onJumpToReminderLine}
            onRegisterBackHandler={onRegisterChildBackHandler}
            onOpenVersionHistory={
              onOpenVersionHistory ? () => onOpenVersionHistory(currentDocumentNote.id) : undefined
            }
          />
        </Suspense>
      </ErrorBoundary>
    );
  }

  if (directoryPrompt) {
    return <>{directoryPrompt}</>;
  }

  if (activeTab === 'today') {
    return (
      <ErrorBoundary
        theme={theme}
        compact
        resetKey={activeTab}
        title="Today agenda failed to load"
        description="Your plain-text files remain untouched."
      >
        <Suspense
          fallback={<div className="flex-1 min-h-0" style={{ backgroundColor: theme.bgCanvas }} />}
        >
          <TodayView
            notes={notes}
            settings={settings}
            theme={theme}
            snoozeRevision={todaySnoozeRevision}
            onUpdateSettings={onUpdateSettings}
            onToggleTodoTask={(source, lineNum) => onTodayToggleTodo?.(source, lineNum)}
            onToggleDailyChecklist={(lineIndex) => onTodayToggleDailyItem?.(lineIndex)}
            onUpdatePreviousDayItemStatus={onTodayUpdatePreviousDayItemStatus}
            onSetDailyChecklistMarker={onTodaySetDailyMarker}
            onToggleDailyChecklistAdmonition={onTodayToggleDailyAdmonition}
            onMigrateDailyLinesToTodo={onTodayMigrateDailyLinesToTodo}
            onAutoMigrateScheduledLines={onTodayAutoMigrateScheduledLines}
            onReorderDailyChecklist={onTodayReorderDailyChecklist}
            onEditTodoTask={onTodayEditTodoTask}
            onEditReminder={onTodayEditReminder}
            onEditDailyChecklist={onTodayEditDailyChecklist}
            onSendDailyChecklistToTodo={onTodaySendDailyChecklistToTodo}
            onMarkReminderDone={(rem) => onTodayMarkReminderDone?.(rem)}
            onAdjustReminderTiming={(rem, adj) => onTodayAdjustReminderTiming?.(rem, adj)}
            onCreateTodaySection={() => onEnsureTodayDailySection?.()}
            onOpenRolloverModal={() => onOpenRolloverModal()}
            onOpenTodoInbox={() => {
              const inboxPreset = QUICK_VIEW_PRESETS.find((preset) => preset.id === 'inbox');
              if (inboxPreset) {
                onChangeTodoFilter(inboxPreset.build(Boolean(settings.showHiddenTasks)));
              }
              onTabChange('todo');
            }}
            onJumpToSource={(target, lineIndex) => {
              if (onJumpToTabLine) {
                onJumpToTabLine(target, lineIndex);
              } else {
                onTabChange(target);
              }
            }}
            onQuickAddToday={onQuickAddToday}
            onSaveCalendarEventToDaily={onTodaySaveCalendarEventToDaily}
            onCopyCalendarEventToTodo={onTodayCopyCalendarEventToTodo}
            onOpenCalendarImport={(isoDate) => onOpenCalendarImport(isoDate)}
            onWikiLinkClick={
              onWikiLinkClick ? (target) => onWikiLinkClick(target, dailyNote) : undefined
            }
            onTagClick={onViewTagInFiles}
            onNotify={(msg) => onNotify?.(msg)}
          />
        </Suspense>
      </ErrorBoundary>
    );
  }

  if (isTodoOrDone) {
    return (
      <ErrorBoundary
        theme={theme}
        compact
        resetKey={`${activeTab}-${activeTodoDocument.id}`}
        title="Task view encountered an error"
        description="Your todo.txt file was not modified. Reload the view to continue."
      >
        <Suspense
          fallback={<div className="flex-1 min-h-0" style={{ backgroundColor: theme.bgCanvas }} />}
        >
          <TodoView
            ref={todoEditorRef}
            quickAddRef={isDesktop ? undefined : globalQuickAddRef}
            isQuickAddOpen={isDesktop ? undefined : isQuickAddOpen}
            note={activeTodoDocument}
            settings={settings}
            theme={theme}
            isDoneArchive={activeTab === 'done'}
            onRestoreTaskToTodo={onRestoreDoneTask}
            onRestoreTasksToTodo={onRestoreDoneTasksBatch}
            onSendTasksToDailyNote={onSendTodoTasksToDailyNote}
            onNotify={onNotify}
            todoFilter={todoFilter}
            onChangeTodoFilter={onChangeTodoFilter}
            onResetTodoFilter={onResetTodoFilter}
            onOpenFilterMenu={onOpenTodoFilterMenu}
            onChange={(newContent) => onContentChange(newContent, activeTodoDocument.id)}
            onUpdateSettings={onUpdateSettings}
            onArchiveDoneTasks={onArchiveDoneTasks}
            onAutoArchiveTask={activeTab === 'todo' ? onAutoArchiveTodoTask : undefined}
            onHistoryChange={onHistoryChange}
            onCursorChange={isDesktop ? onCursorChange : undefined}
            onRegisterBackHandler={onRegisterChildBackHandler}
          />
        </Suspense>
      </ErrorBoundary>
    );
  }

  if (activeTab === 'files') {
    return (
      <ErrorBoundary
        theme={theme}
        compact
        resetKey={activeTab}
        title="Notebook browser encountered an error"
      >
        <Suspense
          fallback={<div className="flex-1 min-h-0" style={{ backgroundColor: theme.bgCanvas }} />}
        >
          <FileBrowser
            notes={notes}
            activeNoteId={activeNote.id}
            theme={theme}
            settings={settings}
            isNewModalOpen={isDesktop ? undefined : isNewFileModalOpen}
            onOpenNewModal={isDesktop ? undefined : onOpenNewFileModal}
            onCloseNewModal={isDesktop ? undefined : onCloseNewFileModal}
            searchFocusTrigger={fileSearchTrigger}
            selectedTagFilter={selectedTagFilter}
            onSelectTagFilter={onSelectTagFilter}
            onRenameTag={onRenameTag}
            onRemoveTag={onRemoveTag}
            onSelectNote={onSelectNote}
            onCreateNote={onCreateNote}
            onCreateNotesBatch={onCreateNotesBatch}
            onRenameNote={onRenameNote}
            onMoveNote={onMoveNote}
            onDeleteNote={onDeleteNote}
            onToggleBookmark={onToggleBookmark}
            onOpenDiskFile={onOpenDiskFile}
            onOpenCloudModal={onOpenCloudModal}
            onRegisterBackHandler={onRegisterChildBackHandler}
            onNotify={onNotify}
          />
        </Suspense>
      </ErrorBoundary>
    );
  }

  if (notes.length === 0) {
    return (
      <EmptyEditorState
        theme={theme}
        onCreateNewNote={onCreateEmptyNewDoc}
        onOpenDailyNotes={() => onTabChange('daily-notes')}
        onOpenDiskFile={onOpenDiskFile}
        onOpenCloudModal={onOpenCloudModal}
      />
    );
  }

  if (isCsvTarget) {
    return (
      <ErrorBoundary
        theme={theme}
        compact
        resetKey={`csv-${markdownTargetNote.id}`}
        title="CSV table view failed to load"
        description="Your file was not modified. Reload the view to continue."
      >
        <Suspense
          fallback={<div className="flex-1 min-h-0" style={{ backgroundColor: theme.bgCanvas }} />}
        >
          <CsvWorkspaceView
            key={markdownTargetNote.id}
            note={markdownTargetNote}
            theme={theme}
            settings={settings}
            isDesktop={isDesktop}
            onChange={(newContent, explicitId) =>
              onContentChange(newContent, explicitId || markdownTargetNote.id)
            }
            onSave={isDesktop ? onSaveMarkdown : undefined}
            onNotify={onNotify}
            onFocusChange={onEditorFocusChange}
            onHistoryChange={onHistoryChange}
          />
        </Suspense>
      </ErrorBoundary>
    );
  }

  if (isCodeTarget) {
    return (
      <ErrorBoundary
        theme={theme}
        compact
        resetKey={`code-${markdownTargetNote.id}`}
        title="Code editor failed to load"
        description="Your file was not modified. Reload the view to continue."
      >
        <Suspense
          fallback={<div className="flex-1 min-h-0" style={{ backgroundColor: theme.bgCanvas }} />}
        >
          <CodeFileEditor
            ref={codeEditorRef}
            key={markdownTargetNote.id}
            note={markdownTargetNote}
            theme={theme}
            settings={settings}
            onChange={(newContent, explicitId) =>
              onContentChange(newContent, explicitId || markdownTargetNote.id)
            }
            onSave={isDesktop ? onSaveMarkdown : undefined}
            onFocusChange={onEditorFocusChange}
            onHistoryChange={onHistoryChange}
            onCursorChange={isDesktop ? onCursorChange : undefined}
          />
        </Suspense>
      </ErrorBoundary>
    );
  }

  if (isDesktop && splitPreview && !isPlainTextTarget) {
    return (
      <div className="flex-1 flex divide-x overflow-hidden" style={{ borderColor: theme.border }}>
        <div className="flex-1 flex flex-col h-full overflow-hidden">
          <ErrorBoundary
            theme={theme}
            compact
            resetKey={`editor-${markdownTargetNote.id}`}
            title="Editor encountered an error"
          >
            <Suspense
              fallback={
                <div className="flex-1 min-h-0" style={{ backgroundColor: theme.bgCanvas }} />
              }
            >
              <MarkdownEditor
                ref={markdownEditorRef}
                note={markdownTargetNote}
                settings={settings}
                theme={theme}
                onChange={(newContent, explicitId) =>
                  onContentChange(newContent, explicitId || markdownTargetNote.id)
                }
                onSave={onSaveMarkdown}
                isDesktop={true}
                onFocusChange={onEditorFocusChange}
                onHistoryChange={onHistoryChange}
                onCursorChange={onCursorChange}
                onLintCountChange={onLintCountChange}
                onScrollRatioChange={onEditorScrollRatio}
                allNotes={notes}
                onNavigateNote={onSelectNote}
                onNavigateNoteAtLine={onSelectNoteAtLine}
                onWikiLinkClick={onWikiLinkClick}
                onConvertUnlinkedMention={onConvertUnlinkedMention}
                onViewTagInFiles={onViewTagInFiles}
                onRenameTag={onRenameTag}
                onRemoveTag={onRemoveTag}
                onNotify={onNotify}
                openDailyAtToday={isDailyActive}
                onRegisterBackHandler={onRegisterChildBackHandler}
                onOpenCalendarImport={onOpenCalendarImport}
                onCommitSelectionToTodo={onCommitSelectionToTodo}
                onScheduledLinesApplied={
                  isDailyActive && onTodayAutoMigrateScheduledLines
                    ? (indices, updatedContent) =>
                        onTodayAutoMigrateScheduledLines(indices, {
                          overrideDailyContent: updatedContent,
                        })
                    : undefined
                }
                onCreateTemplateFile={onCreateTemplateFile}
                onDeleteTemplateFile={onDeleteNote}
                onUpdateSettings={onUpdateSettings}
              />
            </Suspense>
          </ErrorBoundary>
        </div>
        <div className="flex-1 flex flex-col h-full overflow-hidden">
          <ErrorBoundary
            theme={theme}
            compact
            resetKey={`preview-${markdownTargetNote.id}`}
            title="Preview failed to render"
            description="You can continue editing the plain-text source on the left."
          >
            <Suspense
              fallback={
                <div className="flex-1 min-h-0" style={{ backgroundColor: theme.bgCanvas }} />
              }
            >
              <MarkdownPreview
                note={markdownTargetNote}
                theme={theme}
                settings={settings}
                fontSize={settings.fontSize}
                fontFamily={settings.fontFamily}
                onContentChange={(newContent) => onContentChange(newContent, markdownTargetNote.id)}
                allNotes={notes}
                onNavigateNote={onSelectNote}
                onNavigateNoteAtLine={onSelectNoteAtLine}
                onWikiLinkClick={onWikiLinkClick}
                onConvertUnlinkedMention={onConvertUnlinkedMention}
                onViewTagInFiles={onViewTagInFiles}
                scrollContainerRef={previewScrollRef}
                onScroll={onPreviewScroll}
                openDailyAtToday={isDailyActive}
                onScheduledLineApplied={
                  isDailyActive && onTodayAutoMigrateScheduledLines
                    ? (idx, updatedContent) =>
                        onTodayAutoMigrateScheduledLines([idx], {
                          overrideDailyContent: updatedContent,
                        })
                    : undefined
                }
              />
            </Suspense>
          </ErrorBoundary>
        </div>
      </div>
    );
  }

  if (previewMode && !isPlainTextTarget) {
    return (
      <ErrorBoundary
        theme={theme}
        compact
        resetKey={`${isDailyActive ? 'daily-preview' : 'preview-only'}-${markdownTargetNote.id}`}
        title="Preview failed to render"
        description="Switch to the source editor to edit this document safely."
        actionLabel={isDesktop ? 'Switch to Source Editor' : 'Switch to Edit Mode'}
        onAction={onTogglePreview}
      >
        <Suspense
          fallback={<div className="flex-1 min-h-0" style={{ backgroundColor: theme.bgCanvas }} />}
        >
          <MarkdownPreview
            note={markdownTargetNote}
            theme={theme}
            settings={settings}
            fontSize={settings.fontSize}
            fontFamily={settings.fontFamily}
            onContentChange={(newContent) => onContentChange(newContent, markdownTargetNote.id)}
            allNotes={notes}
            onNavigateNote={onSelectNote}
            onNavigateNoteAtLine={onSelectNoteAtLine}
            onWikiLinkClick={onWikiLinkClick}
            onConvertUnlinkedMention={onConvertUnlinkedMention}
            onViewTagInFiles={onViewTagInFiles}
            openDailyAtToday={isDailyActive}
            onScheduledLineApplied={
              isDailyActive && onTodayAutoMigrateScheduledLines
                ? (idx, updatedContent) =>
                    onTodayAutoMigrateScheduledLines([idx], {
                      overrideDailyContent: updatedContent,
                    })
                : undefined
            }
          />
        </Suspense>
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary
      theme={theme}
      compact
      resetKey={`${isDailyActive ? 'daily-editor' : 'editor-only'}-${markdownTargetNote.id}`}
      title="Editor encountered an error"
    >
      <Suspense
        fallback={<div className="flex-1 min-h-0" style={{ backgroundColor: theme.bgCanvas }} />}
      >
        <MarkdownEditor
          ref={markdownEditorRef}
          quickAddRef={isDesktop ? undefined : globalQuickAddRef}
          isQuickAddOpen={isDesktop ? undefined : isQuickAddOpen}
          note={markdownTargetNote}
          settings={settings}
          theme={theme}
          onChange={(newContent, explicitId) =>
            onContentChange(newContent, explicitId || markdownTargetNote.id)
          }
          onSave={isDesktop ? onSaveMarkdown : undefined}
          isDesktop={isDesktop}
          onFocusChange={onEditorFocusChange}
          onHistoryChange={onHistoryChange}
          onCursorChange={isDesktop ? onCursorChange : undefined}
          onLintCountChange={isDesktop ? onLintCountChange : undefined}
          allNotes={notes}
          onNavigateNote={onSelectNote}
          onNavigateNoteAtLine={onSelectNoteAtLine}
          onWikiLinkClick={onWikiLinkClick}
          onConvertUnlinkedMention={onConvertUnlinkedMention}
          onViewTagInFiles={onViewTagInFiles}
          onRenameTag={onRenameTag}
          onRemoveTag={onRemoveTag}
          onNotify={onNotify}
          openDailyAtToday={isDailyActive}
          onRegisterBackHandler={onRegisterChildBackHandler}
          onOpenCalendarImport={onOpenCalendarImport}
          onCommitSelectionToTodo={onCommitSelectionToTodo}
          onScheduledLinesApplied={
            isDailyActive && onTodayAutoMigrateScheduledLines
              ? (indices, updatedContent) =>
                  onTodayAutoMigrateScheduledLines(indices, {
                    overrideDailyContent: updatedContent,
                  })
              : undefined
          }
          onCreateTemplateFile={isDailyActive && !isDesktop ? undefined : onCreateTemplateFile}
          onDeleteTemplateFile={isDailyActive && !isDesktop ? undefined : onDeleteNote}
          onUpdateSettings={onUpdateSettings}
        />
      </Suspense>
    </ErrorBoundary>
  );
};
