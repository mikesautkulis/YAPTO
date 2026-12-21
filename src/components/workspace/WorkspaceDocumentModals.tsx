import React, { Suspense, lazy } from 'react';
import { AppSettings, AppTab, NoteFile, ThemeDefinition } from '../../types';
import { DailyRolloverScope, extractDailyDateHeadings } from '../../utils/dailyNotes';
import type { MarkdownEditorHandle } from '../MarkdownEditor';

const FileInfoModal = lazy(() =>
  import('../FileInfoModal').then((m) => ({ default: m.FileInfoModal }))
);
const ExportModal = lazy(() => import('../ExportModal').then((m) => ({ default: m.ExportModal })));
const DailyRolloverModal = lazy(() =>
  import('../DailyRolloverModal').then((m) => ({ default: m.DailyRolloverModal }))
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
  rolloverInitialScope?: DailyRolloverScope | null;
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
  onUpdateSettings: (newSettings: AppSettings) => void;
  onJumpToDailyLine: (lineIndex: number, openEditor?: boolean) => void;
  onSetPendingSettingsCategory: (category: string) => void;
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
  rolloverInitialScope,
  calendarImportInitialDate,
  isFileInfoOpen,
  onCloseFileInfo,
  isExportModalOpen,
  onCloseExportModal,
  isRolloverModalOpen,
  onCloseRolloverModal,
  isCalendarImportModalOpen,
  onCloseCalendarImportModal,
  markdownEditorRef,
  onContentChange,
  onMoveDailyTasksToTodo,
  onUpdateSettings,
  onJumpToDailyLine,
  onSetPendingSettingsCategory,
  onTabChange,
  onNotify,
}) => (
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
        <DailyRolloverModal
          isOpen={isRolloverModalOpen}
          onClose={onCloseRolloverModal}
          content={dailyNote.content}
          todoFileName={rolloverTodoFileName}
          initialScope={rolloverInitialScope}
          settings={settings}
          theme={theme}
          onChangeContent={(nextContent) => onContentChange(nextContent, dailyNote.id)}
          onMoveToTodo={onMoveDailyTasksToTodo}
          onUpdateSettings={onUpdateSettings}
          onNotify={onNotify}
          onScrollToToday={(updatedContent) => {
            const todayHeading = extractDailyDateHeadings(updatedContent, settings).find(
              (h) => h.isToday
            );
            if (todayHeading) {
              requestAnimationFrame(() => {
                markdownEditorRef.current?.scrollToLine(todayHeading.lineIndex);
              });
            }
          }}
          onJumpToLine={(lineIndex) => onJumpToDailyLine(lineIndex, true)}
          onOpenRolloverSettings={() => {
            onSetPendingSettingsCategory('dailyNotes');
            onTabChange('settings');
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
