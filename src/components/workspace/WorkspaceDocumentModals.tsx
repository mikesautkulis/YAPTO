import React, { Suspense, lazy, useState } from 'react';
import { AppSettings, AppTab, NoteFile, ThemeDefinition } from '../../types';
import { PreviousDayTargetStatus, ReviewableDailyItem } from '../../utils/dailyNotes';
import { findTodoNote } from '../../utils/filePaths';
import { getLocalTodayString } from '../../utils/dateFormatter';
import { CheckboxAdmonitionSymbol } from '../../utils/markdownCheckboxes';
import { SelectionToTodoDraftBundle } from '../../utils/todoSelectionExport';
import { WeeklyReviewSessionState, createInitialWeeklyReviewState } from '../../utils/flowHelpers';
import type { MarkdownEditorHandle } from '../MarkdownEditor';

const FileInfoModal = lazy(() =>
  import('../FileInfoModal').then((m) => ({ default: m.FileInfoModal }))
);
const ExportModal = lazy(() => import('../ExportModal').then((m) => ({ default: m.ExportModal })));
const ReviewIncompleteModal = lazy(() =>
  import('../ReviewIncompleteModal').then((m) => ({ default: m.ReviewIncompleteModal }))
);
const SendToTodoModal = lazy(() =>
  import('../SendToTodoModal').then((m) => ({ default: m.SendToTodoModal }))
);
const DailyCalendarImportModal = lazy(() =>
  import('../DailyCalendarImportModal').then((m) => ({ default: m.DailyCalendarImportModal }))
);

interface WorkspaceDocumentModalsProps {
  currentDocumentNote: NoteFile;
  dailyNote: NoteFile;
  notes: NoteFile[];
  settings: AppSettings;
  theme: ThemeDefinition;
  rolloverTodoFileName: string;
  calendarImportInitialDate?: string;
  isFileInfoOpen: boolean;
  onCloseFileInfo: () => void;
  isExportModalOpen: boolean;
  onCloseExportModal: () => void;
  isRolloverModalOpen: boolean;
  onCloseRolloverModal: () => void;
  isCalendarImportModalOpen: boolean;
  onCloseCalendarImportModal: () => void;
  markdownEditorRef: React.RefObject<MarkdownEditorHandle | null>;
  onContentChange: (newContent: string, explicitNoteId?: string) => void;
  onMoveDailyTasksToTodo?: (selectedLineIndices: number[]) => void;
  onBatchUpdatePreviousDayStatus?: (
    lineIndices: number[],
    targetMarker: PreviousDayTargetStatus
  ) => void;
  onToggleDailyAdmonition?: (
    lineIndex: number,
    expectedRawLine: string,
    symbol: CheckboxAdmonitionSymbol
  ) => void;
  onMigrateDailyLinesToTodo?: (lineIndices: number[], formattedLines: string[]) => void;
  onAutoMigrateScheduledLines?: (
    lineIndices: number[],
    options?: { overrideDailyContent?: string; forceEvenIfDisabled?: boolean }
  ) => void;
  onUpdateSettings: (newSettings: AppSettings) => void;
  onJumpToDailyLine: (lineIndex: number, openEditor?: boolean) => void;
  onSetPendingSettingsCategory: (category: string) => void;
  onOpenTodoPreset?: (presetId: 'inbox' | 'followup' | 'someday') => void;
  onArchiveDoneTasks?: () => void;
  onTabChange: (tab: AppTab) => void;
  onNotify?: (message: string) => void;
}

export const WorkspaceDocumentModals: React.FC<WorkspaceDocumentModalsProps> = ({
  currentDocumentNote,
  dailyNote,
  notes,
  settings,
  theme,
  rolloverTodoFileName,
  calendarImportInitialDate,
  isFileInfoOpen,
  onCloseFileInfo,
  isExportModalOpen,
  onCloseExportModal,
  isRolloverModalOpen,
  onCloseRolloverModal,
  isCalendarImportModalOpen,
  onCloseCalendarImportModal,
  onContentChange,
  onBatchUpdatePreviousDayStatus,
  onToggleDailyAdmonition,
  onMigrateDailyLinesToTodo,
  onAutoMigrateScheduledLines,
  onUpdateSettings,
  onJumpToDailyLine,
  onSetPendingSettingsCategory,
  onOpenTodoPreset,
  onArchiveDoneTasks,
  onTabChange,
}) => {
  const [todoMigration, setTodoMigration] = useState<{
    lineIndices: number[];
    draft: SelectionToTodoDraftBundle;
  } | null>(null);
  const [weeklyReviewState, setWeeklyReviewState] = useState<WeeklyReviewSessionState>(() =>
    createInitialWeeklyReviewState()
  );

  const todoNote = findTodoNote(notes, settings);

  const handleOpenTodoMigration = (items: ReviewableDailyItem[]) => {
    if (items.length === 0) return;
    const todayIso = getLocalTodayString();
    const draft: SelectionToTodoDraftBundle = {
      defaultCreationDate: todayIso,
      sourceHasSectionDate: false,
      items: items.map((item) => ({
        id: item.id,
        body: item.body,
        priority: '',
        creationDate: todayIso,
        hasDetectedSectionDate: Boolean(item.sourceIsoDate),
      })),
    };
    onCloseRolloverModal();
    setTodoMigration({
      lineIndices: items.map((i) => i.lineIndex),
      draft,
    });
  };

  return (
    <>
      {isFileInfoOpen && (
        <Suspense fallback={null}>
          <FileInfoModal
            isOpen={isFileInfoOpen}
            onClose={onCloseFileInfo}
            note={currentDocumentNote}
            settings={settings}
            theme={theme}
          />
        </Suspense>
      )}

      {isExportModalOpen && (
        <Suspense fallback={null}>
          <ExportModal
            isOpen={isExportModalOpen}
            onClose={onCloseExportModal}
            note={currentDocumentNote}
            theme={theme}
            allNotes={notes}
            settings={settings}
          />
        </Suspense>
      )}

      {isRolloverModalOpen && (
        <Suspense fallback={null}>
          <ReviewIncompleteModal
            isOpen={isRolloverModalOpen}
            onClose={onCloseRolloverModal}
            dailyContent={dailyNote.content}
            todoContent={todoNote?.content ?? ''}
            todoFileName={rolloverTodoFileName}
            settings={settings}
            theme={theme}
            onBatchUpdateStatus={(lineIndices, targetMarker) => {
              onBatchUpdatePreviousDayStatus?.(lineIndices, targetMarker);
              if (targetMarker === '<' && settings.autoMigrateScheduledToTodo) {
                onAutoMigrateScheduledLines?.(lineIndices);
              }
            }}
            onToggleAdmonition={onToggleDailyAdmonition}
            onSendItemsToTodo={handleOpenTodoMigration}
            onAutoMigrateItems={
              settings.autoMigrateScheduledToTodo && onAutoMigrateScheduledLines
                ? (items) => onAutoMigrateScheduledLines(items.map((i) => i.lineIndex))
                : undefined
            }
            onOpenTodoPreset={onOpenTodoPreset}
            onArchiveDoneTasks={onArchiveDoneTasks}
            sessionState={weeklyReviewState}
            onSessionStateChange={setWeeklyReviewState}
            onJumpToLine={(lineIndex) => onJumpToDailyLine(lineIndex, true)}
          />
        </Suspense>
      )}

      {todoMigration && (
        <Suspense fallback={null}>
          <SendToTodoModal
            isOpen={Boolean(todoMigration)}
            onClose={() => setTodoMigration(null)}
            initialDraft={todoMigration.draft}
            sourceNoteName={dailyNote.name}
            todoContent={todoNote?.content ?? ''}
            todoFileName={rolloverTodoFileName}
            theme={theme}
            onConfirm={(formattedLines) => {
              const indices = todoMigration.lineIndices;
              setTodoMigration(null);
              onMigrateDailyLinesToTodo?.(indices, formattedLines);
            }}
          />
        </Suspense>
      )}

      {isCalendarImportModalOpen && (
        <Suspense fallback={null}>
          <DailyCalendarImportModal
            isOpen={isCalendarImportModalOpen}
            onClose={onCloseCalendarImportModal}
            content={dailyNote.content}
            initialIsoDate={calendarImportInitialDate}
            settings={settings}
            theme={theme}
            onChangeContent={(nextContent) => onContentChange(nextContent, dailyNote.id)}
            onUpdateSettings={onUpdateSettings}
            onJumpToLine={(lineIndex) => onJumpToDailyLine(lineIndex)}
            onOpenCalendarSettings={() => {
              onSetPendingSettingsCategory('dailyCalendar');
              onTabChange('settings');
            }}
          />
        </Suspense>
      )}
    </>
  );
};
