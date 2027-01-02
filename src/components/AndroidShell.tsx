import React, { Suspense, lazy, useEffect, useState, useRef } from 'react';
import {
  CheckSquare,
  Calendar,
  Folder,
  Eye,
  Edit3,
  Plus,
  MoreVertical,
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  Search,
  Undo2,
  Redo2,
  SlidersHorizontal,
  History,
  EyeOff,
  Sun,
  X,
} from 'lucide-react';
import { BottomNavActionId } from '../types';
import { DEFAULT_BOTTOM_NAV_BAR } from '../services/storageService';
import { generateFormattedFilename } from '../utils/filenameFormatter';
import { buildBlankNoteContent } from '../utils/templates';
import { useTodoFilterController } from '../hooks/useTodoFilterController';
import { useWorkspaceDocumentContext } from '../hooks/useWorkspaceDocumentContext';
import { useWorkspaceShellController } from '../hooks/useWorkspaceShellController';
import { AutoSaveIndicator } from './AutoSaveIndicator';
import { TableOfContentsDropdown } from './TableOfContentsDropdown';
import { TodoFilterDropdown } from './TodoFilterDropdown';
import { GlobalQuickAddBar, GlobalQuickAddBarHandle } from './GlobalQuickAddBar';
import { insertTodoTask, insertDailyNoteEntry, insertMarkdownLine } from '../utils/quickAddService';
import { QUICK_VIEW_PRESETS } from '../utils/todoFilter';
import { BrandMark } from './BrandMark';
import type { AndroidShellProps } from './workspace/workspacePropTypes';
import { WorkspaceOverflowMenu } from './workspace/WorkspaceOverflowMenu';
import { WorkspaceDocumentModals } from './workspace/WorkspaceDocumentModals';
import { WorkspacePrimaryView } from './workspace/WorkspacePrimaryView';

const FileBrowser = lazy(() => import('./FileBrowser').then((m) => ({ default: m.FileBrowser })));

export const AndroidShell: React.FC<AndroidShellProps> = ({
  notes,
  activeNote,
  activeTab,
  previewMode,
  settings,
  theme,
  isPhoneFrame,
  autoSaveStatus = 'saved',
  lastSavedAt,
  onTabChange,
  onTogglePreview,
  onSelectNote,
  onSelectNoteAtLine,
  canNavigateBack = false,
  canNavigateForward = false,
  onNavigateBack,
  onNavigateForward,
  onContentChange,
  onCreateNote,
  onRenameNote,
  onMoveNote,
  onRestoreNotes,
  onDeleteNote,
  onToggleBookmark,
  onOpenDiskFile,
  onOpenCloudModal,
  onUpdateSettings,
  onTogglePhoneFrame,
  onSwitchToDesktopMode,
  onArchiveDoneTasks,
  onAutoArchiveTodoTask,
  onOpenDoneFile,
  onRestoreDoneTask,
  onRestoreDoneTasksBatch,
  onSendTodoTasksToDailyNote,
  onMoveDailyTasksToTodo,
  onCommitSelectionToTodo,
  onPurgeEmptyDailyDays,
  onWikiLinkClick,
  onConvertUnlinkedMention,
  selectedTagFilter = null,
  onSelectTagFilter,
  onViewTagInFiles,
  onRenameTag,
  onRemoveTag,
  onNotify,
  onOpenNotificationQuickAdd,
  onOpenSetupGuide,
  directoryPrompt,
  directoryState,
  directoryBusy,
  onPickDirectory,
  onGrantDirectoryPermission,
  onReloadFromDirectory,
  onWriteAllToDirectory,
  onUnlinkDirectory,
  pendingNoteLineJump,
  onConsumeNoteLineJump,
  onJumpToReminderLine,
  onOpenQuickSwitcher,
  onRegisterBackHandler,
  onCreateNotesBatch,
  onCreateTemplateFile,
  onOpenVersionHistory,
  pendingTemplateTrigger,
  onConsumeTemplateTrigger,
  todaySnoozeRevision = 0,
  onTodayToggleTodo,
  onTodayToggleDailyItem,
  onTodayUpdatePreviousDayItemStatus,
  onTodaySetDailyMarker,
  onTodayToggleDailyAdmonition,
  onTodayBatchUpdatePreviousDayStatus,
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
  pendingTodoFilterTrigger,
  onConsumeTodoFilterTrigger,
}) => {
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);
  const [isDrawerNewModalOpen, setIsDrawerNewModalOpen] = useState(false);
  const [isFileDrawerOpen, setIsFileDrawerOpen] = useState(false);
  const [isQuickAddOpen, setIsQuickAddOpen] = useState(false);
  const [todayQuickAddTarget, setTodayQuickAddTarget] = useState<'daily' | 'todo'>('daily');

  const {
    todoFilter,
    setTodoFilter,
    activeTodoFilterCount,
    handleToggleShowHidden,
    resetTodoFilter,
    applySavedPresetById,
  } = useTodoFilterController(settings, onUpdateSettings);

  useEffect(() => {
    if (!pendingTodoFilterTrigger) return;
    const preset = applySavedPresetById(pendingTodoFilterTrigger.presetId);
    if (preset) {
      onNotify?.(`Applied view: ${preset.name}`);
    } else {
      onNotify?.('Saved filter view not found');
    }
    onConsumeTodoFilterTrigger?.();
  }, [pendingTodoFilterTrigger, applySavedPresetById, onNotify, onConsumeTodoFilterTrigger]);

  const {
    isTodoOrDone,
    isMarkdownOrDaily,
    isPlainTextDoc,
    isCsvDoc,
    isCodeDoc,
    todoNote,
    doneNote,
    dailyNote,
    activeTodoDocument,
    currentDocumentNote,
    isDailyNotesView,
    hiddenTodoCount,
    pendingRolloverCount,
    rolloverTodoFileName,
  } = useWorkspaceDocumentContext({ notes, activeNote, settings, activeTab });

  const {
    isTocOpen,
    setIsTocOpen,
    isTodoFilterOpen,
    setIsTodoFilterOpen,
    showOverflowMenu,
    setShowOverflowMenu,
    isFileInfoOpen,
    setIsFileInfoOpen,
    isExportModalOpen,
    setIsExportModalOpen,
    isRolloverModalOpen,
    setIsRolloverModalOpen,
    handleOpenRolloverModal,
    isCalendarImportModalOpen,
    setIsCalendarImportModalOpen,
    calendarImportInitialDate,
    handleOpenCalendarImport,
    pendingSettingsCategory,
    setPendingSettingsCategory,
    consumePendingSettingsCategory,
    fileSearchTrigger,
    editorHistory,
    setEditorHistory,
    todoEditorRef,
    markdownEditorRef,
    codeEditorRef,
    overflowMenuRef,
    registerChildBackHandler,
    handleUndo,
    handleRedo,
    handleTopBarFindClick,
    handleSelectTocHeading,
    jumpToDailyLine,
  } = useWorkspaceShellController({
    activeTab,
    activeNoteId: activeNote.id,
    dailyNoteId: dailyNote.id,
    todoNoteId: todoNote.id,
    doneNoteId: doneNote.id,
    currentDocumentNoteId: currentDocumentNote.id,
    activeTodoDocumentId: activeTodoDocument.id,
    isTodoOrDone,
    isMarkdownOrDaily,
    isCodeDoc,
    isEditorVisibleInMarkdown: !previewMode,
    onToggleToEditorMode: onTogglePreview,
    pendingNoteLineJump,
    onConsumeNoteLineJump,
    pendingTemplateTrigger,
    onConsumeTemplateTrigger,
    onRegisterBackHandler,
    extraBackLayers: [
      {
        isOpen: isDrawerNewModalOpen,
        close: () => setIsDrawerNewModalOpen(false),
        priority: 'modal',
      },
      { isOpen: isNewModalOpen, close: () => setIsNewModalOpen(false), priority: 'modal' },
      { isOpen: isFileDrawerOpen, close: () => setIsFileDrawerOpen(false), priority: 'drawer' },
      { isOpen: isQuickAddOpen, close: () => setIsQuickAddOpen(false), priority: 'drawer' },
    ],
  });

  const globalQuickAddRef = useRef<GlobalQuickAddBarHandle>(null);
  const shellRootRef = useRef<HTMLDivElement>(null);
  const mainContainerRef = useRef<HTMLElement>(null);

  const handleQuickAddSubmit = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;

    if (activeTab === 'today') {
      if (todayQuickAddTarget === 'todo') {
        const updated = insertTodoTask(
          todoNote.content,
          trimmed,
          settings.quickAddTodoPosition ?? 'top'
        );
        onContentChange(updated, todoNote.id);
        onNotify?.(`Added inbox item to ${todoNote.name}`);
      } else {
        const formatted = /^([-*+]|\d+[.)]|#{1,6})\s|^@\d/.test(trimmed)
          ? trimmed
          : `- [ ] ${trimmed}`;
        const updated = insertDailyNoteEntry(
          dailyNote.content,
          formatted,
          settings,
          settings.quickAddDailyNotesPosition
        );
        onContentChange(updated, dailyNote.id);
        onNotify?.(`Added to Today in ${dailyNote.name}`);
      }
      if (settings.quickAddAutoClose ?? true) {
        setIsQuickAddOpen(false);
      }
      return;
    }

    if (isTodoOrDone) {
      const updated = insertTodoTask(
        todoNote.content,
        trimmed,
        settings.quickAddTodoPosition ?? 'top'
      );
      onContentChange(updated, todoNote.id);
    } else if (activeTab === 'daily-notes') {
      const updated = insertDailyNoteEntry(
        dailyNote.content,
        trimmed,
        settings,
        settings.quickAddDailyNotesPosition
      );
      onContentChange(updated, dailyNote.id);
    } else {
      const target = currentDocumentNote;
      const isDaily =
        target.name === settings.dailyNotesFileName ||
        target.name === 'Daily-Notes.md' ||
        target.isQuickNote;
      const isTodo = target.name === 'todo.txt' || target.isTodo;

      if (isTodo) {
        const updated = insertTodoTask(
          target.content,
          trimmed,
          settings.quickAddTodoPosition ?? 'top'
        );
        onContentChange(updated, target.id);
      } else if (isDaily) {
        const updated = insertDailyNoteEntry(
          target.content,
          trimmed,
          settings,
          settings.quickAddDailyNotesPosition
        );
        onContentChange(updated, target.id);
      } else {
        const updated = insertMarkdownLine(
          target.content,
          trimmed,
          settings.quickAddMarkdownPosition
        );
        onContentChange(updated, target.id);
      }
    }

    if (settings.quickAddAutoClose ?? true) {
      setIsQuickAddOpen(false);
    }
  };

  const handleCreateNewDoc = () => {
    const filename = generateFormattedFilename(
      settings.newNoteFilenameFormat || 'YYYY-MM-DD_HH-mm',
      settings.newNoteFileExtension || '.md'
    );
    onCreateNote(filename, buildBlankNoteContent(filename));
  };

  const quickAddTargetType: 'todo' | 'daily' | 'markdown' =
    activeTab === 'today'
      ? todayQuickAddTarget === 'todo'
        ? 'todo'
        : 'daily'
      : isTodoOrDone
        ? 'todo'
        : activeTab === 'daily-notes'
          ? 'daily'
          : currentDocumentNote.name === 'todo.txt' || currentDocumentNote.isTodo
            ? 'todo'
            : currentDocumentNote.name === settings.dailyNotesFileName ||
                currentDocumentNote.name === 'Daily-Notes.md' ||
                currentDocumentNote.isQuickNote
              ? 'daily'
              : 'markdown';

  const quickAddTargetFileName =
    quickAddTargetType === 'todo'
      ? todoNote.name
      : quickAddTargetType === 'daily'
        ? dailyNote.name
        : currentDocumentNote.name;

  const quickAddInsertionPositionText =
    quickAddTargetType === 'todo'
      ? (settings.quickAddTodoPosition ?? 'top') === 'top'
        ? 'insert at top'
        : 'add to bottom of active'
      : quickAddTargetType === 'daily'
        ? settings.quickAddDailyNotesPosition === 'bottom'
          ? "bottom of today's heading"
          : "top of today's heading"
        : settings.quickAddMarkdownPosition === 'top'
          ? 'insert at top'
          : 'append to bottom';

  const content = (
    <div
      ref={shellRootRef}
      data-yapto-shell="true"
      className="flex flex-col flex-1 min-h-0 h-full w-full overflow-hidden select-none relative"
      style={{ backgroundColor: theme.bgCanvas, color: theme.textPrimary }}
    >
      {/* Slim Hairline Top App Bar (44px h-11 + OS top/horizontal safe-area padding) */}
      <header
        className="border-b shrink-0 select-none pt-safe px-safe"
        style={{
          backgroundColor: theme.bgSurface,
          borderColor: theme.border,
        }}
      >
        <div className="h-11 px-1.5 flex items-center justify-between gap-1">
          <div className="flex items-center gap-1 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setIsFileDrawerOpen(true)}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-[2px] hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
              title="Open Notebook File Drawer"
              aria-label="Open File Drawer"
            >
              <Folder size={18} style={{ color: theme.accent }} />
            </button>

            {onNavigateBack && onNavigateForward && (canNavigateBack || canNavigateForward) && (
              <div className="flex items-center shrink-0">
                <button
                  type="button"
                  onClick={onNavigateBack}
                  disabled={!canNavigateBack}
                  className={`min-w-[38px] min-h-[44px] flex items-center justify-center rounded-[2px] transition-colors ${
                    canNavigateBack
                      ? 'hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer opacity-100'
                      : 'opacity-30 cursor-not-allowed'
                  }`}
                  style={{ color: theme.textPrimary }}
                  title="Navigate back"
                  aria-label="Navigate back"
                >
                  <ArrowLeft size={16} />
                </button>
                <button
                  type="button"
                  onClick={onNavigateForward}
                  disabled={!canNavigateForward}
                  className={`min-w-[38px] min-h-[44px] flex items-center justify-center rounded-[2px] transition-colors ${
                    canNavigateForward
                      ? 'hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer opacity-100'
                      : 'opacity-30 cursor-not-allowed'
                  }`}
                  style={{ color: theme.textPrimary }}
                  title="Navigate forward"
                  aria-label="Navigate forward"
                >
                  <ArrowRight size={16} />
                </button>
              </div>
            )}

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 min-w-0">
                {isTodoOrDone ? (
                  <button
                    type="button"
                    onClick={() => {
                      setIsTocOpen(false);
                      setIsTodoFilterOpen((prev) => !prev);
                    }}
                    className="flex items-center gap-1 text-left min-w-0 min-h-[44px] rounded-[2px] hover:bg-black/5 dark:hover:bg-white/5 px-1.5 py-1 transition-colors group cursor-pointer"
                    title={`Filter ${activeTodoDocument.name} (Tap to filter tasks)`}
                    aria-label={`Filter ${activeTodoDocument.name}`}
                  >
                    <h1
                      className="text-sm font-bold truncate leading-none"
                      style={{ color: theme.textPrimary }}
                    >
                      {activeTodoDocument.name}
                    </h1>
                    {activeTodoFilterCount > 0 && (
                      <span
                        className="text-[11px] tabular-nums font-semibold flex items-center gap-0.5 shrink-0"
                        style={{ color: theme.accent }}
                      >
                        <SlidersHorizontal size={11} />
                        <span>{activeTodoFilterCount}</span>
                      </span>
                    )}
                    <ChevronDown
                      size={13}
                      className="opacity-50 group-hover:opacity-100 transition-opacity shrink-0"
                    />
                  </button>
                ) : isMarkdownOrDaily && (isPlainTextDoc || isCsvDoc || isCodeDoc) ? (
                  <h1
                    className="text-sm font-bold truncate leading-none px-1.5"
                    style={{ color: theme.textPrimary }}
                  >
                    {activeTab === 'daily-notes' ? dailyNote.name : activeNote.name}
                  </h1>
                ) : isMarkdownOrDaily ? (
                  <button
                    type="button"
                    onClick={() => {
                      setIsTodoFilterOpen(false);
                      setIsTocOpen((prev) => !prev);
                    }}
                    className="flex items-center gap-1 text-left min-w-0 min-h-[44px] rounded-[2px] hover:bg-black/5 dark:hover:bg-white/5 px-1.5 py-1 transition-colors group cursor-pointer"
                    title="Table of Contents (Tap to outline document)"
                    aria-label="Table of Contents"
                  >
                    <h1
                      className="text-sm font-bold truncate leading-none"
                      style={{ color: theme.textPrimary }}
                    >
                      {activeTab === 'daily-notes' ? dailyNote.name : activeNote.name}
                    </h1>
                    <ChevronDown
                      size={13}
                      className="opacity-50 group-hover:opacity-100 transition-opacity shrink-0"
                    />
                  </button>
                ) : (
                  <div className="flex items-center gap-2 min-w-0 px-1">
                    <BrandMark size={16} accentColor={theme.accent} />
                    <h1
                      className="text-sm font-bold truncate leading-none whitespace-nowrap"
                      style={{ color: theme.textPrimary }}
                    >
                      YAPTO ·{' '}
                      {activeTab === 'today'
                        ? 'Today'
                        : activeTab === 'settings'
                          ? 'Settings'
                          : 'Notebook'}
                    </h1>
                  </div>
                )}

                {(isTodoOrDone || isMarkdownOrDaily) && (
                  <AutoSaveIndicator
                    status={autoSaveStatus}
                    lastSavedAt={lastSavedAt}
                    theme={theme}
                    compact
                  />
                )}
              </div>
            </div>
          </div>

          {/* Right: undo/redo, hidden/preview toggle, Find, Overflow (Fast Switcher + Desktop View inside menu) */}
          <div className="flex items-center shrink-0">
            {(isTodoOrDone ||
              (isMarkdownOrDaily &&
                !isCsvDoc &&
                (isCodeDoc || isPlainTextDoc || !previewMode))) && (
              <div className="flex items-center">
                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={!editorHistory.canUndo}
                  className={`min-w-[40px] min-h-[44px] rounded-[2px] transition-colors flex items-center justify-center ${
                    editorHistory.canUndo
                      ? 'hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer opacity-100'
                      : 'opacity-30 cursor-not-allowed'
                  }`}
                  style={{ color: theme.textPrimary }}
                  title={editorHistory.canUndo ? 'Undo (Ctrl+Z)' : 'Undo (nothing to undo)'}
                  aria-label="Undo"
                >
                  <Undo2 size={16} />
                </button>

                <button
                  type="button"
                  onClick={handleRedo}
                  disabled={!editorHistory.canRedo}
                  className={`min-w-[40px] min-h-[44px] rounded-[2px] transition-colors flex items-center justify-center ${
                    editorHistory.canRedo
                      ? 'hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer opacity-100'
                      : 'opacity-30 cursor-not-allowed'
                  }`}
                  style={{ color: theme.textPrimary }}
                  title={
                    editorHistory.canRedo
                      ? 'Redo (Ctrl+Y / Ctrl+Shift+Z)'
                      : 'Redo (nothing to redo)'
                  }
                  aria-label="Redo"
                >
                  <Redo2 size={16} />
                </button>
              </div>
            )}

            {isTodoOrDone ? (
              <button
                type="button"
                onClick={handleToggleShowHidden}
                className="min-w-[40px] min-h-[44px] px-2 rounded-[2px] transition-colors cursor-pointer flex items-center justify-center gap-1 font-semibold whitespace-nowrap"
                style={{
                  backgroundColor: settings.showHiddenTasks ? theme.accentTonal : 'transparent',
                  color: settings.showHiddenTasks ? theme.accent : theme.textPrimary,
                }}
                title={
                  settings.showHiddenTasks
                    ? 'Hide tasks tagged h:1'
                    : `Show hidden tasks tagged h:1${hiddenTodoCount > 0 ? ` (${hiddenTodoCount})` : ''}`
                }
                aria-label="Toggle hidden tasks"
                aria-pressed={Boolean(settings.showHiddenTasks)}
              >
                {settings.showHiddenTasks ? <Eye size={16} /> : <EyeOff size={16} />}
                {hiddenTodoCount > 0 && (
                  <span className="tabular-nums text-[11px]">{hiddenTodoCount}</span>
                )}
              </button>
            ) : isMarkdownOrDaily && !isPlainTextDoc && !isCsvDoc && !isCodeDoc ? (
              <button
                type="button"
                onClick={onTogglePreview}
                className="min-w-[40px] min-h-[44px] flex items-center justify-center rounded-[2px] transition-colors cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
                style={{
                  backgroundColor: previewMode ? theme.accentTonal : 'transparent',
                  color: previewMode ? theme.accent : theme.textPrimary,
                }}
                title={previewMode ? 'Switch to Edit mode' : 'Switch to Rendered Preview'}
                aria-label="Toggle preview"
              >
                {previewMode ? <Edit3 size={16} /> : <Eye size={16} />}
              </button>
            ) : null}

            {(isTodoOrDone || (isMarkdownOrDaily && !isCsvDoc) || activeTab === 'files') && (
              <button
                type="button"
                onClick={handleTopBarFindClick}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-[2px] hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
                style={{ color: theme.textPrimary }}
                title={
                  activeTab === 'files'
                    ? 'Search Notebook notes & content'
                    : `Find & Replace in ${currentDocumentNote.name}`
                }
                aria-label={
                  activeTab === 'files'
                    ? 'Search Notebook notes and content'
                    : `Find and replace in ${currentDocumentNote.name}`
                }
              >
                <Search size={16} />
              </button>
            )}

            <div className="relative" ref={overflowMenuRef}>
              <button
                type="button"
                onClick={() => setShowOverflowMenu(!showOverflowMenu)}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-[2px] hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
                title="More options"
                aria-label="More options"
              >
                <MoreVertical size={16} />
              </button>

              {showOverflowMenu && (
                <WorkspaceOverflowMenu
                  variant="mobile"
                  theme={theme}
                  currentNoteId={currentDocumentNote.id}
                  isPhoneFrame={isPhoneFrame}
                  onClose={() => setShowOverflowMenu(false)}
                  onOpenFileInfo={() => setIsFileInfoOpen(true)}
                  onOpenExport={() => setIsExportModalOpen(true)}
                  onOpenDiskFile={onOpenDiskFile}
                  onTabChange={onTabChange}
                  onOpenVersionHistory={onOpenVersionHistory}
                  onOpenQuickSwitcher={onOpenQuickSwitcher}
                  onSwitchMode={onSwitchToDesktopMode}
                  onTogglePhoneFrame={onTogglePhoneFrame}
                />
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Table of Contents Dropdown Sheet */}
      <TableOfContentsDropdown
        content={currentDocumentNote.content}
        theme={theme}
        isOpen={isTocOpen}
        onClose={() => setIsTocOpen(false)}
        onSelectHeading={handleSelectTocHeading}
        topClassName="top-[calc(2.75rem+var(--safe-area-top,0px))]"
        isDailyNotes={isDailyNotesView}
        settings={settings}
        pendingRolloverCount={pendingRolloverCount}
        onOpenRollover={handleOpenRolloverModal}
        onOpenCalendarImport={() => handleOpenCalendarImport()}
        onPurgeEmptyDays={onPurgeEmptyDailyDays}
        onNotify={onNotify}
      />

      {/* Todo Filter Dropdown Sheet */}
      <TodoFilterDropdown
        content={activeTodoDocument.content}
        filter={todoFilter}
        settings={settings}
        theme={theme}
        isOpen={isTodoFilterOpen}
        onClose={() => setIsTodoFilterOpen(false)}
        onChangeFilter={setTodoFilter}
        onUpdateSettings={onUpdateSettings}
        topClassName="top-[calc(2.75rem+var(--safe-area-top,0px))]"
        onNotify={onNotify}
      />

      <main
        ref={mainContainerRef}
        className="flex-1 min-h-0 overflow-hidden relative flex flex-col"
      >
        <div className="flex-1 min-h-0 flex flex-col relative">
          <WorkspacePrimaryView
            variant="mobile"
            notes={notes}
            activeNote={activeNote}
            dailyNote={dailyNote}
            activeTodoDocument={activeTodoDocument}
            currentDocumentNote={currentDocumentNote}
            activeTab={activeTab}
            previewMode={previewMode}
            isTodoOrDone={isTodoOrDone}
            settings={settings}
            theme={theme}
            directoryPrompt={directoryPrompt}
            directoryState={directoryState}
            directoryBusy={directoryBusy}
            todaySnoozeRevision={todaySnoozeRevision}
            todoFilter={todoFilter}
            fileSearchTrigger={fileSearchTrigger}
            selectedTagFilter={selectedTagFilter}
            pendingSettingsCategory={pendingSettingsCategory}
            isNewFileModalOpen={isNewModalOpen}
            isQuickAddOpen={isQuickAddOpen}
            globalQuickAddRef={globalQuickAddRef}
            todoEditorRef={todoEditorRef}
            markdownEditorRef={markdownEditorRef}
            codeEditorRef={codeEditorRef}
            onConsumePendingSettingsCategory={consumePendingSettingsCategory}
            onChangeTodoFilter={setTodoFilter}
            onResetTodoFilter={resetTodoFilter}
            onOpenTodoFilterMenu={() => setIsTodoFilterOpen(true)}
            onOpenRolloverModal={handleOpenRolloverModal}
            onOpenCalendarImport={handleOpenCalendarImport}
            onOpenNewFileModal={() => setIsNewModalOpen(true)}
            onCloseNewFileModal={() => setIsNewModalOpen(false)}
            onQuickAddToday={(target) => {
              setTodayQuickAddTarget(target);
              setIsQuickAddOpen(true);
              requestAnimationFrame(() => globalQuickAddRef.current?.focus());
            }}
            onTabChange={onTabChange}
            onTogglePreview={onTogglePreview}
            onSelectNote={onSelectNote}
            onSelectNoteAtLine={onSelectNoteAtLine}
            onContentChange={onContentChange}
            onCreateNote={onCreateNote}
            onCreateEmptyNewDoc={handleCreateNewDoc}
            onCreateNotesBatch={onCreateNotesBatch}
            onCreateTemplateFile={onCreateTemplateFile}
            onRenameNote={onRenameNote}
            onMoveNote={onMoveNote}
            onRestoreNotes={onRestoreNotes}
            onDeleteNote={onDeleteNote}
            onToggleBookmark={onToggleBookmark}
            onOpenDiskFile={onOpenDiskFile}
            onOpenCloudModal={onOpenCloudModal}
            onOpenSetupGuide={onOpenSetupGuide}
            onUpdateSettings={onUpdateSettings}
            onArchiveDoneTasks={onArchiveDoneTasks}
            onAutoArchiveTodoTask={onAutoArchiveTodoTask}
            onRestoreDoneTask={onRestoreDoneTask}
            onRestoreDoneTasksBatch={onRestoreDoneTasksBatch}
            onSendTodoTasksToDailyNote={onSendTodoTasksToDailyNote}
            onCommitSelectionToTodo={onCommitSelectionToTodo}
            onWikiLinkClick={onWikiLinkClick}
            onConvertUnlinkedMention={onConvertUnlinkedMention}
            onSelectTagFilter={onSelectTagFilter}
            onViewTagInFiles={onViewTagInFiles}
            onRenameTag={onRenameTag}
            onRemoveTag={onRemoveTag}
            onNotify={onNotify}
            onOpenNotificationQuickAdd={onOpenNotificationQuickAdd}
            onPickDirectory={onPickDirectory}
            onGrantDirectoryPermission={onGrantDirectoryPermission}
            onReloadFromDirectory={onReloadFromDirectory}
            onWriteAllToDirectory={onWriteAllToDirectory}
            onUnlinkDirectory={onUnlinkDirectory}
            onJumpToReminderLine={onJumpToReminderLine}
            onOpenVersionHistory={onOpenVersionHistory}
            onTodayToggleTodo={onTodayToggleTodo}
            onTodayToggleDailyItem={onTodayToggleDailyItem}
            onTodayUpdatePreviousDayItemStatus={onTodayUpdatePreviousDayItemStatus}
            onTodaySetDailyMarker={onTodaySetDailyMarker}
            onTodayToggleDailyAdmonition={onTodayToggleDailyAdmonition}
            onTodayMigrateDailyLinesToTodo={onTodayMigrateDailyLinesToTodo}
            onTodayAutoMigrateScheduledLines={onTodayAutoMigrateScheduledLines}
            onTodayReorderDailyChecklist={onTodayReorderDailyChecklist}
            onTodayEditTodoTask={onTodayEditTodoTask}
            onTodayEditReminder={onTodayEditReminder}
            onTodayEditDailyChecklist={onTodayEditDailyChecklist}
            onTodaySendDailyChecklistToTodo={onTodaySendDailyChecklistToTodo}
            onTodayMarkReminderDone={onTodayMarkReminderDone}
            onTodayAdjustReminderTiming={onTodayAdjustReminderTiming}
            onTodaySaveCalendarEventToDaily={onTodaySaveCalendarEventToDaily}
            onTodayCopyCalendarEventToTodo={onTodayCopyCalendarEventToTodo}
            onEnsureTodayDailySection={onEnsureTodayDailySection}
            onJumpToTabLine={onJumpToTabLine}
            onEditorFocusChange={onEditorFocusChange}
            onHistoryChange={setEditorHistory}
            onRegisterChildBackHandler={registerChildBackHandler}
          />
        </div>
      </main>

      {/* Global Quick Add Bar (contextual for current document) */}
      <GlobalQuickAddBar
        ref={globalQuickAddRef}
        isOpen={isQuickAddOpen}
        onClose={() => setIsQuickAddOpen(false)}
        onSubmit={handleQuickAddSubmit}
        theme={theme}
        targetFileName={quickAddTargetFileName}
        targetType={quickAddTargetType}
        insertionPositionText={quickAddInsertionPositionText}
      />

      {/* Slim Flat Bottom Navigation Bar (44px h-11 + OS bottom/horizontal safe-area padding) */}
      <nav
        className="border-t shrink-0 select-none z-30 pb-safe px-safe"
        style={{
          backgroundColor: theme.bgSurface,
          borderColor: theme.border,
        }}
      >
        <div className="h-11 flex items-stretch justify-around">
          {(() => {
            const configured = settings.bottomNavBar || DEFAULT_BOTTOM_NAV_BAR;
            const visibleItems = configured.filter((item) => item.visible);
            const itemsToRender = visibleItems.length > 0 ? visibleItems : DEFAULT_BOTTOM_NAV_BAR;

            return itemsToRender.map((item) => {
              switch (item.id as BottomNavActionId) {
                case 'today': {
                  const isActive = activeTab === 'today';
                  return (
                    <button
                      key="today"
                      onClick={() => onTabChange('today')}
                      className="flex items-center justify-center flex-1 min-w-[44px] min-h-[44px] h-full transition-colors cursor-pointer hover:bg-black/10 dark:hover:bg-white/10"
                      style={{
                        backgroundColor: isActive ? theme.accentTonal : 'transparent',
                        color: isActive ? theme.accent : theme.textSecondary,
                      }}
                      title="Today Agenda"
                      aria-label="Today"
                    >
                      <Sun size={18} />
                    </button>
                  );
                }

                case 'todo': {
                  const isActive = activeTab === 'todo';
                  return (
                    <button
                      key="todo"
                      onClick={() => onTabChange('todo')}
                      className="flex items-center justify-center flex-1 min-w-[44px] min-h-[44px] h-full transition-colors cursor-pointer hover:bg-black/10 dark:hover:bg-white/10"
                      style={{
                        backgroundColor: isActive ? theme.accentTonal : 'transparent',
                        color: isActive ? theme.accent : theme.textSecondary,
                      }}
                      title={`ToDo (${todoNote.name})`}
                      aria-label="ToDo"
                    >
                      <CheckSquare size={18} />
                    </button>
                  );
                }

                case 'done': {
                  const isActive = activeTab === 'done';
                  return (
                    <button
                      key="done"
                      onClick={() => (onOpenDoneFile ? onOpenDoneFile() : onTabChange('done'))}
                      className="flex items-center justify-center flex-1 min-w-[44px] min-h-[44px] h-full transition-colors cursor-pointer hover:bg-black/10 dark:hover:bg-white/10"
                      style={{
                        backgroundColor: isActive ? theme.accentTonal : 'transparent',
                        color: isActive ? theme.accent : theme.textSecondary,
                      }}
                      title={`Done (${doneNote.name})`}
                      aria-label="Done"
                    >
                      <History size={18} />
                    </button>
                  );
                }

                case 'daily-notes': {
                  const isActive = activeTab === 'daily-notes';
                  return (
                    <button
                      key="daily-notes"
                      onClick={() => onTabChange('daily-notes')}
                      className="flex items-center justify-center flex-1 min-w-[44px] min-h-[44px] h-full transition-colors cursor-pointer hover:bg-black/10 dark:hover:bg-white/10"
                      style={{
                        backgroundColor: isActive ? theme.accentTonal : 'transparent',
                        color: isActive ? theme.accent : theme.textSecondary,
                      }}
                      title="Daily Notes"
                      aria-label="Daily Notes"
                    >
                      <Calendar size={18} />
                    </button>
                  );
                }

                case 'files': {
                  const isActive = activeTab === 'files' || activeTab === 'editor';
                  return (
                    <button
                      key="files"
                      onClick={() => onTabChange('files')}
                      className="flex items-center justify-center flex-1 min-w-[44px] min-h-[44px] h-full transition-colors cursor-pointer hover:bg-black/10 dark:hover:bg-white/10"
                      style={{
                        backgroundColor: isActive ? theme.accentTonal : 'transparent',
                        color: isActive ? theme.accent : theme.textSecondary,
                      }}
                      title="Notebook / Files"
                      aria-label="Notebook"
                    >
                      <Folder size={18} />
                    </button>
                  );
                }

                case 'quickAdd':
                  return (
                    <button
                      key="quickAdd"
                      onClick={() => {
                        if (activeTab === 'files' || activeTab === 'settings') {
                          onTabChange('editor');
                        }
                        setIsQuickAddOpen((prev) => !prev);
                      }}
                      className="flex items-center justify-center flex-1 min-w-[44px] min-h-[44px] h-full transition-colors cursor-pointer hover:bg-black/10 dark:hover:bg-white/10"
                      style={{
                        backgroundColor: isQuickAddOpen ? theme.accent : 'transparent',
                        color: isQuickAddOpen ? theme.accentForeground : theme.textSecondary,
                      }}
                      title={
                        isQuickAddOpen ? 'Close Quick Add' : 'Quick Add (+) to active document'
                      }
                      aria-label="Quick Add"
                    >
                      <Plus
                        size={20}
                        className={`transition-transform duration-150 ${
                          isQuickAddOpen ? 'rotate-45' : ''
                        }`}
                      />
                    </button>
                  );

                default:
                  return null;
              }
            });
          })()}
        </div>
      </nav>

      <WorkspaceDocumentModals
        currentDocumentNote={currentDocumentNote}
        dailyNote={dailyNote}
        notes={notes}
        settings={settings}
        theme={theme}
        rolloverTodoFileName={rolloverTodoFileName}
        calendarImportInitialDate={calendarImportInitialDate}
        isFileInfoOpen={isFileInfoOpen}
        onCloseFileInfo={() => setIsFileInfoOpen(false)}
        isExportModalOpen={isExportModalOpen}
        onCloseExportModal={() => setIsExportModalOpen(false)}
        isRolloverModalOpen={isRolloverModalOpen}
        onCloseRolloverModal={() => setIsRolloverModalOpen(false)}
        onBatchUpdatePreviousDayStatus={onTodayBatchUpdatePreviousDayStatus}
        onToggleDailyAdmonition={onTodayToggleDailyAdmonition}
        onMigrateDailyLinesToTodo={onTodayMigrateDailyLinesToTodo}
        onAutoMigrateScheduledLines={onTodayAutoMigrateScheduledLines}
        isCalendarImportModalOpen={isCalendarImportModalOpen}
        onCloseCalendarImportModal={() => setIsCalendarImportModalOpen(false)}
        markdownEditorRef={markdownEditorRef}
        onContentChange={onContentChange}
        onMoveDailyTasksToTodo={onMoveDailyTasksToTodo}
        onUpdateSettings={onUpdateSettings}
        onJumpToDailyLine={jumpToDailyLine}
        onSetPendingSettingsCategory={setPendingSettingsCategory}
        onOpenTodoPreset={(presetId) => {
          const preset = QUICK_VIEW_PRESETS.find((p) => p.id === presetId);
          if (preset) {
            setTodoFilter(preset.build(Boolean(settings.showHiddenTasks)));
            onTabChange('todo');
          }
        }}
        onArchiveDoneTasks={onArchiveDoneTasks}
        onTabChange={onTabChange}
        onNotify={onNotify}
      />

      {/* File Drawer */}
      {isFileDrawerOpen && (
        <div
          className="absolute inset-0 z-50 flex"
          role="dialog"
          aria-modal="true"
          aria-label="Notebook file drawer"
        >
          <div
            onClick={() => {
              setIsFileDrawerOpen(false);
            }}
            className="absolute inset-0 bg-black/45"
          />
          <div
            className="relative z-10 w-[min(86vw,340px)] h-full flex flex-col border-r shadow-2xl pt-safe pb-safe"
            style={{
              backgroundColor: theme.bgSurface,
              borderColor: theme.border,
              color: theme.textPrimary,
            }}
          >
            <div
              className="h-11 px-3 border-b flex items-center justify-between shrink-0"
              style={{ borderColor: theme.border }}
            >
              <div className="flex items-center gap-2 min-w-0">
                <Folder size={16} style={{ color: theme.accent }} />
                <span className="text-sm font-bold truncate">Notebook</span>
              </div>
              <button
                type="button"
                onClick={() => setIsFileDrawerOpen(false)}
                className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-[2px] hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
                style={{ color: theme.textSecondary }}
                aria-label="Close file drawer"
                title="Close file drawer"
              >
                <X size={18} />
              </button>
            </div>
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
              <Suspense
                fallback={
                  <div className="flex-1 min-h-0" style={{ backgroundColor: theme.bgCanvas }} />
                }
              >
                <FileBrowser
                  notes={notes}
                  activeNoteId={activeNote.id}
                  theme={theme}
                  settings={settings}
                  isNewModalOpen={isDrawerNewModalOpen}
                  onOpenNewModal={() => setIsDrawerNewModalOpen(true)}
                  onCloseNewModal={() => setIsDrawerNewModalOpen(false)}
                  selectedTagFilter={selectedTagFilter}
                  onSelectTagFilter={onSelectTagFilter}
                  onRenameTag={onRenameTag}
                  onRemoveTag={onRemoveTag}
                  onSelectNote={(noteId) => {
                    setIsFileDrawerOpen(false);
                    onSelectNote(noteId);
                  }}
                  onCreateNote={onCreateNote}
                  onCreateNotesBatch={onCreateNotesBatch}
                  onRenameNote={onRenameNote}
                  onMoveNote={onMoveNote}
                  onDeleteNote={onDeleteNote}
                  onToggleBookmark={onToggleBookmark}
                  onOpenDiskFile={() => {
                    setIsFileDrawerOpen(false);
                    onOpenDiskFile();
                  }}
                  onOpenCloudModal={() => {
                    setIsFileDrawerOpen(false);
                    onOpenCloudModal();
                  }}
                  onNotify={onNotify}
                />
              </Suspense>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  // If Phone frame mode is enabled, center in realistic mobile bezel
  if (isPhoneFrame && onTogglePhoneFrame) {
    return (
      <div className="flex-1 flex items-center justify-center p-2 sm:p-6 bg-neutral-950/80 overflow-auto">
        <div className="w-full max-w-[420px] h-[92vh] max-h-[860px] rounded-[44px] shadow-2xl px-2.5 pb-2.5 pt-2 bg-neutral-800 border-4 border-neutral-700/80 flex flex-col relative ring-1 ring-white/10">
          <div className="w-16 h-3.5 mx-auto mb-2 rounded-full bg-neutral-900 flex items-center justify-center shrink-0">
            <div className="w-2.5 h-2.5 rounded-full bg-neutral-950 border border-neutral-800" />
          </div>

          <div
            className="flex-1 rounded-[34px] overflow-hidden flex flex-col relative"
            style={
              {
                '--safe-area-top': '0px',
                '--safe-area-right': '0px',
                '--safe-area-bottom': '0px',
                '--safe-area-left': '0px',
              } as React.CSSProperties
            }
          >
            {content}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col h-full w-full overflow-hidden">{content}</div>
  );
};
