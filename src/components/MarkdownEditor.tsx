import React, { lazy, Suspense, useRef, forwardRef, useImperativeHandle } from 'react';
import {
  Bold,
  Italic,
  Strikethrough,
  CheckSquare,
  List,
  ListOrdered,
  ListTodo,
  Code,
  FileCode2,
  Quote,
  Link as LinkIcon,
  Table as TableIcon,
  Indent,
  Outdent,
  ArrowUp,
  ArrowDown,
  Calendar,
  CalendarPlus,
  Clock,
  Minus,
  Check,
  Hash,
  WrapText,
  Wrench,
  AlertTriangle,
  CheckCircle2,
  X,
  ChevronDown,
  LayoutTemplate,
  Paperclip,
} from 'lucide-react';
import { CheckboxAdmonitionSymbol, MarkdownCheckboxMarker } from '../utils/markdownCheckboxes';
import { CheckboxStatusMenu } from './CheckboxStatusMenu';
import { NoteFile, AppSettings, ThemeDefinition, MarkdownHelperActionId } from '../types';
import { DEFAULT_MARKDOWN_HELPER_BAR } from '../services/storageService';
import { MarkdownLintIssue } from '../utils/markdownQuality';
import { formatHelperActionTitle, isMarkdownHelperActionEnabled } from '../utils/helperBarState';
import { getShortcutTooltip } from '../utils/keyboardShortcuts';
import {
  buildWorkspaceTagIndex,
  doesNoteMatchTag,
  findAllTagLocations,
  normalizeTag,
} from '../utils/markdownTags';
import {
  CodeMirrorMarkdown,
  CodeMirrorEditorHandle,
  CalendarSelectionContext,
} from './editor/CodeMirrorMarkdown';
import { BacklinksPanel } from './BacklinksPanel';
import { TagNavigatorBar } from './TagNavigatorBar';
import { DailyNotesJumpStrip } from './DailyNotesJumpStrip';
import { GlobalQuickAddBarHandle } from './GlobalQuickAddBar';
import { directoryStorageService } from '../services/directoryStorageService';

const DatePickerModal = lazy(() =>
  import('./DatePickerModal').then((m) => ({ default: m.DatePickerModal }))
);
const TimePickerModal = lazy(() =>
  import('./TimePickerModal').then((m) => ({ default: m.TimePickerModal }))
);
const WikiLinkPickerModal = lazy(() =>
  import('./WikiLinkPickerModal').then((m) => ({ default: m.WikiLinkPickerModal }))
);
const TagPickerModal = lazy(() =>
  import('./TagPickerModal').then((m) => ({ default: m.TagPickerModal }))
);
const InsertTemplateModal = lazy(() =>
  import('./InsertTemplateModal').then((m) => ({ default: m.InsertTemplateModal }))
);
const SendToCalendarModal = lazy(() =>
  import('./SendToCalendarModal').then((m) => ({ default: m.SendToCalendarModal }))
);
const SendToTodoModal = lazy(() =>
  import('./SendToTodoModal').then((m) => ({ default: m.SendToTodoModal }))
);
import { computeRelativeMarkdownHref } from '../utils/wikiLinks';
import { findTodoNote } from '../utils/filePaths';
import {
  DraftCalendarEvent,
  parseDailyNoteSelectionToDraftEvent,
} from '../utils/dailyCalendarExport';
import {
  parseSelectionToDraftTodoItems,
  SelectionToTodoDraftBundle,
} from '../utils/todoSelectionExport';

export interface MarkdownEditorHandle {
  undo: () => void;
  redo: () => void;
  canUndo: () => boolean;
  canRedo: () => boolean;
  openFind: (withReplace?: boolean) => void;
  toggleFind: (withReplace?: boolean) => void;
  scrollToRatio: (ratio: number) => void;
  scrollToLine: (lineIndex: number, options?: { focus?: boolean }) => void;
  formatDocument: (silentIfUnchanged?: boolean) => Promise<{ changed: boolean; formatted: string }>;
  toggleIssuesPanel: () => void;
  openInsertTemplate: () => void;
  openAssetAttach: () => void;
}

interface MarkdownEditorProps {
  note: NoteFile;
  settings: AppSettings;
  theme: ThemeDefinition;
  onChange: (newContent: string, explicitNoteId?: string) => void;
  onSave?: () => void;
  isDesktop?: boolean;
  onFocusChange?: (isFocused: boolean) => void;
  onHistoryChange?: (status: { canUndo: boolean; canRedo: boolean }) => void;
  onCursorChange?: (pos: { line: number; col: number }) => void;
  onLintCountChange?: (count: number) => void;
  allNotes?: NoteFile[];
  onNavigateNote?: (noteId: string) => void;
  onWikiLinkClick?: (target: string, sourceNote?: NoteFile) => void;
  onViewTagInFiles?: (tag: string) => void;
  onRenameTag?: (oldTag: string, newTag: string) => void;
  onRemoveTag?: (targetTag: string) => void;
  onScrollRatioChange?: (ratio: number) => void;
  onNotify?: (msg: string) => void;
  onAssetsUpdated?: () => void;
  quickAddRef?: React.RefObject<GlobalQuickAddBarHandle | null>;
  isQuickAddOpen?: boolean;
  openDailyAtToday?: boolean;
  onRegisterBackHandler?: (handler: (() => boolean) | null) => void;
  onOpenCalendarImport?: (targetIsoDate?: string) => void;
  onCommitSelectionToTodo?: (formattedLines: string[]) => void;
}

export const MarkdownEditor = forwardRef<MarkdownEditorHandle, MarkdownEditorProps>(
  (
    {
      note,
      settings,
      theme,
      onChange,
      onSave,
      onFocusChange,
      onHistoryChange,
      onCursorChange,
      onLintCountChange,
      allNotes,
      onNavigateNote,
      onWikiLinkClick,
      onViewTagInFiles,
      onRenameTag,
      onRemoveTag,
      onScrollRatioChange,
      onNotify,
      onAssetsUpdated,
      quickAddRef,
      isQuickAddOpen = false,
      openDailyAtToday = false,
      onRegisterBackHandler,
      onOpenCalendarImport,
      onCommitSelectionToTodo,
    },
    ref
  ) => {
    const cmRef = useRef<CodeMirrorEditorHandle>(null);
    const assetInputRef = useRef<HTMLInputElement>(null);
    const cmBackHandlerRef = useRef<(() => boolean) | null>(null);
    const [hasCmBack, setHasCmBack] = React.useState(false);
    const [isCursorActive, setIsCursorActive] = React.useState(false);
    const [isDatePickerOpen, setIsDatePickerOpen] = React.useState(false);
    const [isTimePickerOpen, setIsTimePickerOpen] = React.useState(false);
    const [isWikiPickerOpen, setIsWikiPickerOpen] = React.useState(false);
    const [isTagPickerOpen, setIsTagPickerOpen] = React.useState(false);
    const [isTemplatePickerOpen, setIsTemplatePickerOpen] = React.useState(false);
    const [calendarExportDraft, setCalendarExportDraft] = React.useState<{
      draft: DraftCalendarEvent;
      noteName: string;
    } | null>(null);
    const [todoExportDraft, setTodoExportDraft] = React.useState<{
      draft: SelectionToTodoDraftBundle;
      noteName: string;
    } | null>(null);
    const [lintIssues, setLintIssues] = React.useState<MarkdownLintIssue[]>([]);
    const [isIssuesPanelOpen, setIsIssuesPanelOpen] = React.useState(false);
    const [isFormatting, setIsFormatting] = React.useState(false);
    const [checkboxMenuAnchor, setCheckboxMenuAnchor] = React.useState<{
      top: number;
      bottom: number;
      left: number;
      right: number;
      currentMarker?: MarkdownCheckboxMarker | null;
      currentAdmonition?: CheckboxAdmonitionSymbol | null;
    } | null>(null);
    const [activeTagNav, setActiveTagNav] = React.useState<{
      tag: string;
      normalized: string;
      activeIndex: number;
    } | null>(null);

    React.useEffect(() => {
      setActiveTagNav(null);
      setLintIssues([]);
      setIsIssuesPanelOpen(false);
      setIsCursorActive(false);
      setIsDatePickerOpen(false);
      setIsTimePickerOpen(false);
      setTodoExportDraft(null);
      setIsWikiPickerOpen(false);
      setIsTagPickerOpen(false);
      setIsTemplatePickerOpen(false);
      setCalendarExportDraft(null);
      setCheckboxMenuAnchor(null);
      onFocusChange?.(false);
      cmRef.current?.clearTagHighlight();
    }, [note.id]);

    React.useEffect(() => {
      if (settings.enableMarkdownLint === false) {
        setLintIssues([]);
        setIsIssuesPanelOpen(false);
      }
    }, [settings.enableMarkdownLint]);

    React.useEffect(() => {
      onLintCountChange?.(lintIssues.length);
    }, [lintIssues.length, onLintCountChange]);

    const registerCmBack = React.useCallback((handler: (() => boolean) | null) => {
      cmBackHandlerRef.current = handler;
      setHasCmBack(Boolean(handler));
    }, []);

    React.useEffect(() => {
      if (!onRegisterBackHandler) return;
      const hasLayer =
        Boolean(checkboxMenuAnchor) ||
        isDatePickerOpen ||
        isTimePickerOpen ||
        isWikiPickerOpen ||
        isTagPickerOpen ||
        isTemplatePickerOpen ||
        Boolean(calendarExportDraft) ||
        Boolean(todoExportDraft) ||
        isIssuesPanelOpen ||
        Boolean(activeTagNav) ||
        hasCmBack;

      if (!hasLayer) {
        onRegisterBackHandler(null);
        return;
      }

      onRegisterBackHandler(() => {
        if (checkboxMenuAnchor) {
          setCheckboxMenuAnchor(null);
          return true;
        }
        if (isDatePickerOpen) {
          setIsDatePickerOpen(false);
          return true;
        }
        if (isTimePickerOpen) {
          setIsTimePickerOpen(false);
          return true;
        }
        if (isWikiPickerOpen) {
          setIsWikiPickerOpen(false);
          return true;
        }
        if (isTagPickerOpen) {
          setIsTagPickerOpen(false);
          return true;
        }
        if (isTemplatePickerOpen) {
          setIsTemplatePickerOpen(false);
          return true;
        }
        if (calendarExportDraft) {
          setCalendarExportDraft(null);
          return true;
        }
        if (todoExportDraft) {
          setTodoExportDraft(null);
          return true;
        }
        if (isIssuesPanelOpen) {
          setIsIssuesPanelOpen(false);
          return true;
        }
        if (activeTagNav) {
          setActiveTagNav(null);
          cmRef.current?.clearTagHighlight();
          return true;
        }
        if (cmBackHandlerRef.current?.()) {
          return true;
        }
        return false;
      });
      return () => onRegisterBackHandler(null);
    }, [
      onRegisterBackHandler,
      checkboxMenuAnchor,
      isDatePickerOpen,
      isTimePickerOpen,
      isWikiPickerOpen,
      isTagPickerOpen,
      isTemplatePickerOpen,
      calendarExportDraft,
      todoExportDraft,
      isIssuesPanelOpen,
      activeTagNav,
      hasCmBack,
    ]);

    useImperativeHandle(ref, () => ({
      undo: () => cmRef.current?.undo(),
      redo: () => cmRef.current?.redo(),
      canUndo: () => cmRef.current?.canUndo() ?? false,
      canRedo: () => cmRef.current?.canRedo() ?? false,
      openFind: (withReplace?: boolean) => cmRef.current?.openFind(withReplace),
      toggleFind: (withReplace?: boolean) => cmRef.current?.toggleFind(withReplace),
      scrollToRatio: (ratio: number) => cmRef.current?.scrollToRatio(ratio),
      scrollToLine: (lineIndex: number, options?: { focus?: boolean }) =>
        cmRef.current?.scrollToLine(lineIndex, options),
      formatDocument: (silentIfUnchanged = false) =>
        cmRef.current?.formatDocument(silentIfUnchanged) ??
        Promise.resolve({ changed: false, formatted: note.content }),
      toggleIssuesPanel: () => setIsIssuesPanelOpen((prev) => !prev),
      openInsertTemplate: () => setIsTemplatePickerOpen(true),
      openAssetAttach: () => assetInputRef.current?.click(),
    }));

    const activeQuickAdd = isQuickAddOpen && !!quickAddRef?.current;
    const hasCursorModalOpen =
      Boolean(checkboxMenuAnchor) ||
      isDatePickerOpen ||
      isTimePickerOpen ||
      isWikiPickerOpen ||
      isTagPickerOpen ||
      isTemplatePickerOpen ||
      Boolean(calendarExportDraft) ||
      Boolean(todoExportDraft);
    const hasCursorModalOpenRef = React.useRef(hasCursorModalOpen);
    hasCursorModalOpenRef.current = hasCursorModalOpen;
    const wasCursorModalOpenRef = React.useRef(false);

    React.useEffect(() => {
      if (wasCursorModalOpenRef.current && !hasCursorModalOpen) {
        const liveFocused = Boolean(cmRef.current?.hasFocus());
        setIsCursorActive(liveFocused);
        onFocusChange?.(liveFocused);
      }
      wasCursorModalOpenRef.current = hasCursorModalOpen;
    }, [hasCursorModalOpen, onFocusChange]);

    const handleFocusChange = (focused: boolean) => {
      if (!focused && hasCursorModalOpenRef.current) return;
      setIsCursorActive(focused);
      onFocusChange?.(focused);
    };

    const handleFormattingAction = (
      prefix: string,
      suffix: string = '',
      defaultText: string = ''
    ) => {
      if (activeQuickAdd && quickAddRef?.current) {
        quickAddRef.current.insertFormatting(prefix, suffix, defaultText);
        return;
      }
      if (prefix === suffix && (prefix === '**' || prefix === '_' || prefix === '~~' || prefix === '`')) {
        cmRef.current?.toggleInlineDelimiter(prefix);
        return;
      }
      cmRef.current?.insertFormatting(prefix, suffix, defaultText);
    };

    const handleCodeBlockAction = () => {
      if (activeQuickAdd && quickAddRef?.current) {
        quickAddRef.current.insertFormatting('\n```\n', '\n```\n', 'code block');
      } else {
        cmRef.current?.toggleCodeBlock();
      }
    };

    const handleHyperlinkAction = () => {
      if (activeQuickAdd && quickAddRef?.current) {
        quickAddRef.current.insertFormatting('[', '](https://example.com)', 'link title');
      } else {
        cmRef.current?.insertHyperlink();
      }
    };

    const handlePrefixAction = (prefix: string) => {
      if (activeQuickAdd && quickAddRef?.current) {
        quickAddRef.current.toggleLinePrefix(prefix);
      } else {
        cmRef.current?.toggleLinePrefix(prefix);
      }
    };

    const handleChecklistAction = () => {
      if (activeQuickAdd && quickAddRef?.current?.cycleChecklist) {
        quickAddRef.current.cycleChecklist();
      } else if (cmRef.current?.cycleChecklist) {
        cmRef.current.cycleChecklist();
      } else {
        handlePrefixAction('- [ ] ');
      }
    };

    const handleSelectCheckboxState = (marker: MarkdownCheckboxMarker) => {
      if (activeQuickAdd && quickAddRef?.current?.setCheckboxState) {
        quickAddRef.current.setCheckboxState(marker);
      } else if (cmRef.current?.setCheckboxState) {
        cmRef.current.setCheckboxState(marker);
      } else {
        handlePrefixAction(`- [${marker}] `);
      }
    };

    const handleSelectAdmonition = (symbol: CheckboxAdmonitionSymbol) => {
      if (activeQuickAdd && quickAddRef?.current?.toggleAdmonition) {
        quickAddRef.current.toggleAdmonition(symbol);
      } else if (cmRef.current?.toggleAdmonition) {
        cmRef.current.toggleAdmonition(symbol);
      } else {
        handlePrefixAction(`- ${symbol} `);
      }
    };

    const handleHeadingAction = (level: 1 | 2 | 3 | 4 | 5 | 6) => {
      if (activeQuickAdd && quickAddRef?.current) {
        quickAddRef.current.setHeadingLevel(level);
      } else {
        cmRef.current?.setHeadingLevel(level);
      }
    };

    // Insert date inline at cursor position without headings
    const handleInsertDate = (formattedDate: string) => {
      if (activeQuickAdd && quickAddRef?.current) {
        quickAddRef.current.insertTextAtCursor(formattedDate);
      } else {
        cmRef.current?.insertText(formattedDate);
      }
      setIsDatePickerOpen(false);
    };

    // Insert time inline at cursor position without headings
    const handleInsertTime = (formattedTime: string) => {
      if (activeQuickAdd && quickAddRef?.current) {
        quickAddRef.current.insertTextAtCursor(formattedTime);
      } else {
        cmRef.current?.insertText(formattedTime);
      }
      setIsTimePickerOpen(false);
    };

    // Insert [[Wiki-Link]] or relative [Label](path.md) Markdown link at cursor position
    const handleInsertWikiLink = (
      formattedOrTarget: string,
      alias?: string,
      isPreformatted?: boolean
    ) => {
      const linkText = isPreformatted
        ? formattedOrTarget
        : alias
          ? `[[${formattedOrTarget}|${alias}]]`
          : `[[${formattedOrTarget}]]`;
      if (activeQuickAdd && quickAddRef?.current) {
        quickAddRef.current.insertTextAtCursor(linkText);
      } else {
        cmRef.current?.insertText(linkText);
      }
      setIsWikiPickerOpen(false);
    };

    const handleInsertTag = (formattedTag: string) => {
      if (activeQuickAdd && quickAddRef?.current) {
        quickAddRef.current.insertTextAtCursor(formattedTag);
      } else {
        cmRef.current?.insertText(formattedTag);
      }
      setIsTagPickerOpen(false);
    };

    const handleOpenSendToCalendar = (explicitCtx?: CalendarSelectionContext) => {
      const ctx = explicitCtx ?? cmRef.current?.getCalendarSelectionContext();
      if (!ctx || !ctx.selectedText.trim()) {
        onNotify?.('Place cursor on a non-empty line or select text to send to calendar.');
        return;
      }
      const draft = parseDailyNoteSelectionToDraftEvent(
        ctx.docContent,
        ctx.selectedText,
        ctx.startLineIndex,
        settings
      );
      setCalendarExportDraft({
        draft,
        noteName: note.name,
      });
    };

    const handleOpenSendToTodo = (explicitCtx?: CalendarSelectionContext) => {
      const ctx = explicitCtx ?? cmRef.current?.getCalendarSelectionContext();
      if (!ctx || !ctx.selectedText.trim()) {
        onNotify?.('Place cursor on a non-empty line or select text to add to todo.txt.');
        return;
      }
      const draft = parseSelectionToDraftTodoItems(
        ctx.docContent,
        ctx.selectedText,
        ctx.startLineIndex,
        settings
      );
      if (draft.items.length === 0) {
        onNotify?.('Select at least one non-empty line to add to todo.txt.');
        return;
      }
      setTodoExportDraft({
        draft,
        noteName: note.name,
      });
    };

    const workspaceTags = React.useMemo(
      () => buildWorkspaceTagIndex(allNotes || [note], settings),
      [allNotes, note, settings.todoFilePath, settings.doneFilePath]
    );

    const inNoteTagOccurrences = React.useMemo(() => {
      if (!activeTagNav) return [];
      return findAllTagLocations(note.content || '').filter(
        (loc) => loc.normalized === activeTagNav.normalized
      );
    }, [note.content, activeTagNav]);

    const safeTagNavIndex =
      inNoteTagOccurrences.length > 0
        ? Math.min(activeTagNav?.activeIndex || 0, inNoteTagOccurrences.length - 1)
        : 0;

    const otherFilesTagCount = React.useMemo(() => {
      if (!activeTagNav || !allNotes) return 0;
      return allNotes.filter(
        (n) => n.id !== note.id && doesNoteMatchTag(n, activeTagNav.tag, settings)
      ).length;
    }, [activeTagNav, allNotes, note.id, settings.todoFilePath, settings.doneFilePath]);

    const handleEditorTagClick = (clickedTag: string, clickPos: number, liveContent?: string) => {
      const norm = normalizeTag(clickedTag);
      if (!norm) return;
      const matches = findAllTagLocations(liveContent ?? (note.content || '')).filter(
        (loc) => loc.normalized === norm
      );
      let idx = matches.findIndex((m) => clickPos >= m.from && clickPos <= m.to);
      if (idx === -1) idx = 0;

      setActiveTagNav({
        tag: clickedTag,
        normalized: norm,
        activeIndex: idx,
      });

      const target = matches[idx];
      if (target) {
        cmRef.current?.highlightTagRange(target.from, target.to);
      }
    };

    const handleStepTagNav = (delta: 1 | -1) => {
      if (!activeTagNav || inNoteTagOccurrences.length === 0) return;
      const nextIdx =
        (safeTagNavIndex + delta + inNoteTagOccurrences.length) % inNoteTagOccurrences.length;
      setActiveTagNav({ ...activeTagNav, activeIndex: nextIdx });
      const target = inNoteTagOccurrences[nextIdx];
      if (target) {
        cmRef.current?.highlightTagRange(target.from, target.to);
      }
    };

    const handleCloseTagNav = () => {
      setActiveTagNav(null);
      cmRef.current?.clearTagHighlight();
    };

    const isDailyNote = Boolean(
      note.isQuickNote ||
      note.name.toLowerCase().includes('daily-notes') ||
      note.name === settings.dailyNotesFileName
    );
    const fixableLintCount = React.useMemo(
      () => lintIssues.filter((issue) => issue.fixable).length,
      [lintIssues]
    );

    const handleFormatDocument = async () => {
      if (isFormatting || !cmRef.current) return;
      setIsFormatting(true);
      try {
        await cmRef.current.formatDocument(false);
      } finally {
        setIsFormatting(false);
      }
    };

    const handleFormatResult = (result: { changed: boolean; error?: string }) => {
      if (result.error) {
        onNotify?.(`Format error: ${result.error}`);
      } else if (result.changed) {
        onNotify?.('Formatted note with Prettier');
      } else {
        onNotify?.('Note is already formatted');
      }
    };

    const handleFixAllIssues = async () => {
      const fixedCount = (await cmRef.current?.fixAllLintIssues()) ?? 0;
      if (fixedCount > 0) {
        onNotify?.(`Fixed ${fixedCount} markdownlint ${fixedCount === 1 ? 'issue' : 'issues'}`);
      } else {
        onNotify?.('No auto-fixable lint issues remaining');
      }
    };

    const handleAttachFiles = async (fileList: FileList | File[]) => {
      const files = Array.from(fileList);
      if (files.length === 0) return;
      const targetFolder = settings.assetsFolderPath || '/assets';
      const snippets: string[] = [];

      for (const rawFile of files) {
        const ext = rawFile.name.includes('.') ? '' : '.png';
        const fallbackName =
          rawFile.name && rawFile.name !== 'image.png'
            ? rawFile.name
            : `pasted-${Date.now()}${ext || '.png'}`;
        const saved = await directoryStorageService.saveWorkspaceAssetFile(
          targetFolder,
          rawFile,
          fallbackName
        );
        if (!saved) {
          onNotify?.(`Could not save "${fallbackName}" into ${targetFolder}.`);
          continue;
        }
        const relHref = computeRelativeMarkdownHref(note.path, {
          path: saved.asset.path,
          name: saved.asset.name,
        });
        const label = saved.asset.name.replace(/\.[^.]+$/, '');
        if (saved.asset.mimeType.startsWith('image/')) {
          snippets.push(`![${label}](${relHref})`);
        } else {
          snippets.push(`[${saved.asset.name}](${relHref})`);
        }
      }

      if (snippets.length > 0) {
        const textToInsert = snippets.join('\n');
        if (activeQuickAdd && quickAddRef?.current) {
          quickAddRef.current.insertTextAtCursor(textToInsert);
        } else {
          cmRef.current?.insertText(textToInsert);
        }
        onAssetsUpdated?.();
        onNotify?.(
          snippets.length === 1
            ? `Saved asset into ${targetFolder}`
            : `Saved ${snippets.length} assets into ${targetFolder}`
        );
      }
    };

    return (
      <div
        className="flex flex-col h-full w-full min-h-0 select-text relative"
        style={{ backgroundColor: theme.bgCanvas, color: theme.textPrimary }}
        onDragOver={(e) => {
          if (e.dataTransfer?.types?.includes('Files')) {
            e.preventDefault();
          }
        }}
        onDrop={(e) => {
          if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
            e.preventDefault();
            void handleAttachFiles(e.dataTransfer.files);
          }
        }}
        onPaste={(e) => {
          const items = e.clipboardData?.files;
          if (items && items.length > 0) {
            e.preventDefault();
            void handleAttachFiles(items);
          }
        }}
      >
        <input
          ref={assetInputRef}
          type="file"
          multiple
          accept="image/*,.pdf,.mp3,.wav,.ogg,.m4a,.mp4,.webm,.csv,.json"
          className="hidden"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              void handleAttachFiles(e.target.files);
            }
            e.target.value = '';
          }}
        />
        {isDailyNote && (
          <DailyNotesJumpStrip
            content={note.content}
            settings={settings}
            theme={theme}
            onChangeContent={onChange}
            onJumpToLine={(lineIndex) => cmRef.current?.scrollToLine(lineIndex)}
            onOpenCalendarImport={onOpenCalendarImport}
          />
        )}

        {activeTagNav && (
          <TagNavigatorBar
            tag={activeTagNav.tag}
            currentIndex={safeTagNavIndex}
            totalCount={inNoteTagOccurrences.length}
            otherFilesCount={otherFilesTagCount}
            theme={theme}
            onPrev={() => handleStepTagNav(-1)}
            onNext={() => handleStepTagNav(1)}
            onViewOtherFiles={(tag) => onViewTagInFiles?.(tag)}
            onClose={handleCloseTagNav}
          />
        )}

        {/* CodeMirror 6 Markdown Canvas with Native Cursor & Syntax Highlighting */}
        <div className="flex-1 min-h-0 overflow-hidden relative flex flex-col">
          <CodeMirrorMarkdown
            ref={cmRef}
            content={note.content}
            noteId={note.id}
            theme={theme}
            settings={settings}
            onChange={onChange}
            onSave={onSave}
            onFocusChange={handleFocusChange}
            onHistoryChange={onHistoryChange}
            onCursorChange={onCursorChange}
            onWikiLinkClick={
              onWikiLinkClick ? (target) => onWikiLinkClick(target, note) : undefined
            }
            onTagClick={handleEditorTagClick}
            allTags={workspaceTags}
            onScrollRatioChange={onScrollRatioChange}
            isDailyNote={isDailyNote}
            openDailyAtToday={openDailyAtToday}
            onLintIssuesChange={setLintIssues}
            onFormatResult={handleFormatResult}
            onRegisterBackHandler={registerCmBack}
            onSendSelectionToCalendar={handleOpenSendToCalendar}
            onSendSelectionToTodo={onCommitSelectionToTodo ? handleOpenSendToTodo : undefined}
          />
          {allNotes && onNavigateNote && (
            <BacklinksPanel
              currentNote={note}
              allNotes={allNotes}
              theme={theme}
              onNavigateNote={onNavigateNote}
              onWikiLinkClick={
                onWikiLinkClick ? (target) => onWikiLinkClick(target, note) : undefined
              }
            />
          )}
        </div>

        {/* Compact markdownlint Issues Panel */}
        {isIssuesPanelOpen && settings.enableMarkdownLint !== false && (
          <div
            className="border-t shrink-0 flex flex-col max-h-48 z-10 select-none"
            style={{
              backgroundColor: theme.bgSurface,
              borderColor: theme.border,
            }}
          >
            <div
              className="px-3 py-1.5 border-b flex items-center justify-between gap-2 text-xs"
              style={{ borderColor: theme.border }}
            >
              <div className="flex items-center gap-1.5 min-w-0 font-semibold">
                {lintIssues.length > 0 ? (
                  <AlertTriangle size={14} className="text-amber-400 shrink-0" />
                ) : (
                  <CheckCircle2 size={14} className="text-emerald-400 shrink-0" />
                )}
                <span className="truncate">Markdown Issues</span>
                <span
                  className="tabular-nums text-[11px] opacity-75"
                  style={{ color: theme.textSecondary }}
                >
                  ({lintIssues.length})
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {fixableLintCount > 0 && (
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={handleFixAllIssues}
                    className="px-2 py-1 rounded-[2px] text-[11px] font-semibold hover:brightness-110 transition-all cursor-pointer whitespace-nowrap"
                    style={{
                      backgroundColor: theme.accentTonal,
                      color: theme.accent,
                    }}
                    title="Auto-fix all fixable markdownlint issues"
                  >
                    Fix All ({fixableLintCount})
                  </button>
                )}
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={handleFormatDocument}
                  disabled={isFormatting}
                  className="px-2 py-1 rounded-[2px] text-[11px] font-semibold hover:brightness-110 transition-all cursor-pointer whitespace-nowrap"
                  style={{ backgroundColor: theme.bgSurfaceContainer, color: theme.textPrimary }}
                  title={getShortcutTooltip('formatNote', 'Format entire note with Prettier')}
                >
                  Format
                </button>
                <button
                  type="button"
                  onClick={() => setIsIssuesPanelOpen(false)}
                  className="p-1 rounded-[2px] opacity-70 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                  aria-label="Close markdownlint issues panel"
                  title="Close"
                >
                  <X size={14} />
                </button>
              </div>
            </div>

            <div className="overflow-y-auto divide-y" style={{ borderColor: theme.border }}>
              {lintIssues.length === 0 ? (
                <div
                  className="px-3 py-3 text-xs flex items-center gap-2"
                  style={{ color: theme.textSecondary }}
                >
                  <CheckCircle2 size={14} className="text-emerald-400 shrink-0" />
                  <span>No markdownlint issues found in this note.</span>
                </div>
              ) : (
                lintIssues.map((issue) => (
                  <div
                    key={issue.id}
                    onClick={() => cmRef.current?.jumpToRange(issue.from, issue.to)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        cmRef.current?.jumpToRange(issue.from, issue.to);
                      }
                    }}
                    className="px-3 py-1.5 flex items-center justify-between gap-2 text-xs hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer transition-colors"
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span
                        className="font-mono tabular-nums text-[11px] shrink-0 w-9 opacity-75"
                        style={{ color: theme.textSecondary }}
                      >
                        L{issue.lineNumber}
                      </span>
                      <span
                        className="font-mono text-[11px] font-semibold shrink-0"
                        style={{ color: theme.accent }}
                      >
                        {issue.ruleCode}
                      </span>
                      <span className="truncate" style={{ color: theme.textPrimary }}>
                        {issue.description}
                        {issue.detail ? ` (${issue.detail})` : ''}
                      </span>
                    </div>
                    {issue.fixable && (
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={(e) => {
                          e.stopPropagation();
                          void cmRef.current?.applyLintFix(issue);
                        }}
                        className="px-2 py-0.5 rounded-[2px] text-[11px] font-semibold hover:brightness-110 transition-all shrink-0 cursor-pointer"
                        style={{ backgroundColor: theme.bgSurfaceContainer, color: theme.accent }}
                        title={`Fix ${issue.ruleCode}`}
                      >
                        Fix
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* Markdown Action Bar */}
        <div
          className="flex items-center border-t shrink-0 select-none z-10"
          style={{
            backgroundColor: theme.bgSurface,
            borderColor: theme.border,
          }}
        >
          <div className="flex-1 flex items-center gap-0.5 px-1.5 py-0.5 overflow-x-auto no-scrollbar">
            {(() => {
              const baseIconBtnClass =
                'w-9 h-9 rounded-[2px] transition-colors text-sm shrink-0 flex items-center justify-center leading-none';
              const baseHeadingBtnClass =
                'w-9 h-9 rounded-[2px] transition-colors text-xs shrink-0 flex items-center justify-center font-bold leading-none';
              const baseWikiBtnClass =
                'h-9 min-w-[36px] px-2 rounded-[2px] transition-colors text-xs font-bold shrink-0 flex items-center justify-center whitespace-nowrap leading-none';
              const baseLabeledBtnClass =
                'h-9 min-w-[36px] flex items-center justify-center gap-1 px-2 rounded-[2px] text-xs font-medium shrink-0 transition-colors whitespace-nowrap leading-none';

              return (settings.markdownHelperBar || DEFAULT_MARKDOWN_HELPER_BAR)
                .filter((item) => item.visible)
                .map((item) => {
                  const enabled = isMarkdownHelperActionEnabled(item.id as MarkdownHelperActionId, {
                    isEditorFocused: isCursorActive,
                    isQuickAddActive: activeQuickAdd,
                  });
                  const stateClass = enabled
                    ? 'hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer'
                    : 'opacity-40 cursor-not-allowed hover:bg-transparent dark:hover:bg-transparent';
                  const iconBtnClass = `${baseIconBtnClass} ${stateClass}`;
                  const headingBtnClass = `${baseHeadingBtnClass} ${stateClass}`;
                  const wikiBtnClass = `${baseWikiBtnClass} ${stateClass}`;
                  const labeledBtnClass = `${baseLabeledBtnClass} ${stateClass}`;

                  switch (item.id) {
                    case 'bold':
                      return (
                        <button
                          key="bold"
                          type="button"
                          disabled={!enabled}
                          aria-disabled={!enabled}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            if (!enabled) return;
                            handleFormattingAction('**', '**', 'bold text');
                          }}
                          title={formatHelperActionTitle(
                            getShortcutTooltip('bold', 'Bold (**text**)'),
                            enabled
                          )}
                          className={iconBtnClass}
                          style={{ color: theme.textPrimary }}
                        >
                          <Bold size={16} />
                        </button>
                      );
                    case 'italic':
                      return (
                        <button
                          key="italic"
                          type="button"
                          disabled={!enabled}
                          aria-disabled={!enabled}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            if (!enabled) return;
                            handleFormattingAction('_', '_', 'italic text');
                          }}
                          title={formatHelperActionTitle(
                            getShortcutTooltip('italic', 'Italic (_text_)'),
                            enabled
                          )}
                          className={iconBtnClass}
                          style={{ color: theme.textPrimary }}
                        >
                          <Italic size={16} />
                        </button>
                      );
                    case 'strikethrough':
                      return (
                        <button
                          key="strikethrough"
                          type="button"
                          disabled={!enabled}
                          aria-disabled={!enabled}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            if (!enabled) return;
                            handleFormattingAction('~~', '~~', 'strikethrough');
                          }}
                          title={formatHelperActionTitle(
                            getShortcutTooltip('strikethrough', 'Strikethrough (~~text~~)'),
                            enabled
                          )}
                          className={iconBtnClass}
                          style={{ color: theme.textPrimary }}
                        >
                          <Strikethrough size={16} />
                        </button>
                      );
                    case 'h1':
                      return (
                        <button
                          key="h1"
                          type="button"
                          disabled={!enabled}
                          aria-disabled={!enabled}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            if (!enabled) return;
                            handleHeadingAction(1);
                          }}
                          title={formatHelperActionTitle(
                            getShortcutTooltip('h1', 'Heading 1 (#)'),
                            enabled
                          )}
                          className={headingBtnClass}
                          style={{ color: theme.textPrimary }}
                        >
                          H1
                        </button>
                      );
                    case 'h2':
                      return (
                        <button
                          key="h2"
                          type="button"
                          disabled={!enabled}
                          aria-disabled={!enabled}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            if (!enabled) return;
                            handleHeadingAction(2);
                          }}
                          title={formatHelperActionTitle(
                            getShortcutTooltip('h2', 'Heading 2 (##)'),
                            enabled
                          )}
                          className={headingBtnClass}
                          style={{ color: theme.textPrimary }}
                        >
                          H2
                        </button>
                      );
                    case 'h3':
                      return (
                        <button
                          key="h3"
                          type="button"
                          disabled={!enabled}
                          aria-disabled={!enabled}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            if (!enabled) return;
                            handleHeadingAction(3);
                          }}
                          title={formatHelperActionTitle(
                            getShortcutTooltip('h3', 'Heading 3 (###)'),
                            enabled
                          )}
                          className={headingBtnClass}
                          style={{ color: theme.textPrimary }}
                        >
                          H3
                        </button>
                      );
                    case 'h4':
                      return (
                        <button
                          key="h4"
                          type="button"
                          disabled={!enabled}
                          aria-disabled={!enabled}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            if (!enabled) return;
                            handleHeadingAction(4);
                          }}
                          title={formatHelperActionTitle(
                            getShortcutTooltip('h4', 'Heading 4 (####)'),
                            enabled
                          )}
                          className={headingBtnClass}
                          style={{ color: theme.textPrimary }}
                        >
                          H4
                        </button>
                      );
                    case 'h5':
                      return (
                        <button
                          key="h5"
                          type="button"
                          disabled={!enabled}
                          aria-disabled={!enabled}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            if (!enabled) return;
                            handleHeadingAction(5);
                          }}
                          title={formatHelperActionTitle(
                            getShortcutTooltip('h5', 'Heading 5 (#####)'),
                            enabled
                          )}
                          className={headingBtnClass}
                          style={{ color: theme.textPrimary }}
                        >
                          H5
                        </button>
                      );
                    case 'h6':
                      return (
                        <button
                          key="h6"
                          type="button"
                          disabled={!enabled}
                          aria-disabled={!enabled}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            if (!enabled) return;
                            handleHeadingAction(6);
                          }}
                          title={formatHelperActionTitle(
                            getShortcutTooltip('h6', 'Heading 6 (######)'),
                            enabled
                          )}
                          className={headingBtnClass}
                          style={{ color: theme.textPrimary }}
                        >
                          H6
                        </button>
                      );
                    case 'checklist':
                      return (
                        <div key="checklist" className="flex items-center shrink-0">
                          <button
                            type="button"
                            disabled={!enabled}
                            aria-disabled={!enabled}
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => {
                              if (!enabled) return;
                              handleChecklistAction();
                            }}
                            title={formatHelperActionTitle(
                              getShortcutTooltip(
                                'checklist',
                                'Quick Toggle Checklist (- [ ] / - [x])'
                              ),
                              enabled
                            )}
                            className={iconBtnClass}
                            style={{ color: theme.textPrimary }}
                          >
                            <CheckSquare size={16} />
                          </button>
                          <button
                            type="button"
                            disabled={!enabled}
                            aria-disabled={!enabled}
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={(e) => {
                              if (!enabled) return;
                              if (checkboxMenuAnchor) {
                                setCheckboxMenuAnchor(null);
                                return;
                              }
                              const rect = e.currentTarget.getBoundingClientRect();
                              const lineMeta = cmRef.current?.getActiveLineTaskMeta();
                              setCheckboxMenuAnchor({
                                top: rect.top,
                                bottom: rect.bottom,
                                left: rect.left,
                                right: rect.right,
                                currentMarker: lineMeta?.marker ?? null,
                                currentAdmonition: lineMeta?.admonition ?? null,
                              });
                            }}
                            title={formatHelperActionTitle(
                              'Choose checkbox status or admonition (!, *, ?, ")',
                              enabled
                            )}
                            aria-label="Choose checkbox status or admonition"
                            aria-expanded={Boolean(checkboxMenuAnchor)}
                            className={`h-9 px-1 rounded-[2px] transition-colors shrink-0 flex items-center justify-center ${stateClass}`}
                            style={{
                              color:
                                enabled && checkboxMenuAnchor ? theme.accent : theme.textSecondary,
                              backgroundColor:
                                enabled && checkboxMenuAnchor ? theme.accentTonal : 'transparent',
                            }}
                          >
                            <ChevronDown size={13} />
                          </button>
                        </div>
                      );
                    case 'bulletList':
                      return (
                        <button
                          key="bulletList"
                          type="button"
                          disabled={!enabled}
                          aria-disabled={!enabled}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            if (!enabled) return;
                            handlePrefixAction('- ');
                          }}
                          title={formatHelperActionTitle(
                            getShortcutTooltip('bulletList', 'Bullet List (- )'),
                            enabled
                          )}
                          className={iconBtnClass}
                          style={{ color: theme.textPrimary }}
                        >
                          <List size={16} />
                        </button>
                      );
                    case 'numberedList':
                      return (
                        <button
                          key="numberedList"
                          type="button"
                          disabled={!enabled}
                          aria-disabled={!enabled}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            if (!enabled) return;
                            handlePrefixAction('1. ');
                          }}
                          title={formatHelperActionTitle(
                            getShortcutTooltip('numberedList', 'Numbered List (1. )'),
                            enabled
                          )}
                          className={iconBtnClass}
                          style={{ color: theme.textPrimary }}
                        >
                          <ListOrdered size={16} />
                        </button>
                      );
                    case 'quote':
                      return (
                        <button
                          key="quote"
                          type="button"
                          disabled={!enabled}
                          aria-disabled={!enabled}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            if (!enabled) return;
                            handlePrefixAction('> ');
                          }}
                          title={formatHelperActionTitle(
                            getShortcutTooltip('quote', 'Blockquote (> )'),
                            enabled
                          )}
                          className={iconBtnClass}
                          style={{ color: theme.textPrimary }}
                        >
                          <Quote size={16} />
                        </button>
                      );
                    case 'code':
                      return (
                        <button
                          key="code"
                          type="button"
                          disabled={!enabled}
                          aria-disabled={!enabled}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            if (!enabled) return;
                            handleFormattingAction('`', '`', 'code');
                          }}
                          title={formatHelperActionTitle(
                            getShortcutTooltip('code', 'Inline Code (`code`)'),
                            enabled
                          )}
                          className={iconBtnClass}
                          style={{ color: theme.textPrimary }}
                        >
                          <Code size={16} />
                        </button>
                      );
                    case 'codeBlock':
                      return (
                        <button
                          key="codeBlock"
                          type="button"
                          disabled={!enabled}
                          aria-disabled={!enabled}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            if (!enabled) return;
                            handleCodeBlockAction();
                          }}
                          title={formatHelperActionTitle(
                            getShortcutTooltip('codeBlock', 'Fenced Code Block (```)'),
                            enabled
                          )}
                          className={iconBtnClass}
                          style={{ color: theme.textPrimary }}
                        >
                          <FileCode2 size={16} />
                        </button>
                      );
                    case 'link':
                      return (
                        <button
                          key="link"
                          type="button"
                          disabled={!enabled}
                          aria-disabled={!enabled}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            if (!enabled) return;
                            handleHyperlinkAction();
                          }}
                          title={formatHelperActionTitle(
                            getShortcutTooltip('link', 'Hyperlink [title](url)'),
                            enabled
                          )}
                          className={iconBtnClass}
                          style={{ color: theme.textPrimary }}
                        >
                          <LinkIcon size={16} />
                        </button>
                      );
                    case 'wikiLink':
                      return (
                        <button
                          key="wikiLink"
                          type="button"
                          disabled={!enabled}
                          aria-disabled={!enabled}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            if (!enabled) return;
                            setIsWikiPickerOpen(true);
                          }}
                          title={formatHelperActionTitle(
                            'Insert Note Link ([[Wiki-Link]] or Markdown)',
                            enabled
                          )}
                          className={wikiBtnClass}
                          style={{ color: theme.textPrimary }}
                        >
                          [[&nbsp;]]
                        </button>
                      );
                    case 'hashtag':
                      return (
                        <button
                          key="hashtag"
                          type="button"
                          disabled={!enabled}
                          aria-disabled={!enabled}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            if (!enabled) return;
                            setIsTagPickerOpen(true);
                          }}
                          title={formatHelperActionTitle('Insert or manage #tags', enabled)}
                          aria-label="Insert or manage tags"
                          className={iconBtnClass}
                          style={{ color: theme.textPrimary }}
                        >
                          <Hash size={16} />
                        </button>
                      );
                    case 'table':
                      return (
                        <button
                          key="table"
                          type="button"
                          disabled={!enabled}
                          aria-disabled={!enabled}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            if (!enabled) return;
                            cmRef.current?.insertFormatting(
                              '\n| Header 1 | Header 2 |\n|:---|:---|\n| Item 1 | Item 2 |\n',
                              '',
                              ''
                            );
                          }}
                          title={formatHelperActionTitle('Markdown Table', enabled)}
                          className={iconBtnClass}
                          style={{ color: theme.textPrimary }}
                        >
                          <TableIcon size={16} />
                        </button>
                      );
                    case 'horizontalRule':
                      return (
                        <button
                          key="horizontalRule"
                          type="button"
                          disabled={!enabled}
                          aria-disabled={!enabled}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            if (!enabled) return;
                            cmRef.current?.insertFormatting('\n---\n', '', '');
                          }}
                          title={formatHelperActionTitle('Horizontal Rule (---)', enabled)}
                          className={iconBtnClass}
                          style={{ color: theme.textPrimary }}
                        >
                          <Minus size={16} />
                        </button>
                      );
                    case 'indent':
                      return (
                        <button
                          key="indent"
                          type="button"
                          disabled={!enabled}
                          aria-disabled={!enabled}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            if (!enabled) return;
                            cmRef.current?.handleIndent(false);
                          }}
                          title={formatHelperActionTitle(
                            getShortcutTooltip(
                              'indent',
                              `Indent (${settings.indentSpaces === 'tab' ? 'Tab' : `${settings.indentSpaces} spaces`})`
                            ),
                            enabled
                          )}
                          className={iconBtnClass}
                          style={{ color: theme.textPrimary }}
                        >
                          <Indent size={16} />
                        </button>
                      );
                    case 'outdent':
                      return (
                        <button
                          key="outdent"
                          type="button"
                          disabled={!enabled}
                          aria-disabled={!enabled}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            if (!enabled) return;
                            cmRef.current?.handleIndent(true);
                          }}
                          title={formatHelperActionTitle(
                            getShortcutTooltip('outdent', 'Outdent'),
                            enabled
                          )}
                          className={iconBtnClass}
                          style={{ color: theme.textPrimary }}
                        >
                          <Outdent size={16} />
                        </button>
                      );
                    case 'moveUp':
                      return (
                        <button
                          key="moveUp"
                          type="button"
                          disabled={!enabled}
                          aria-disabled={!enabled}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            if (!enabled) return;
                            cmRef.current?.moveLineUp();
                          }}
                          title={formatHelperActionTitle(
                            getShortcutTooltip('moveUp', 'Move Line Up'),
                            enabled
                          )}
                          aria-label="Move line up"
                          className={iconBtnClass}
                          style={{ color: theme.textPrimary }}
                        >
                          <ArrowUp size={16} />
                        </button>
                      );
                    case 'moveDown':
                      return (
                        <button
                          key="moveDown"
                          type="button"
                          disabled={!enabled}
                          aria-disabled={!enabled}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            if (!enabled) return;
                            cmRef.current?.moveLineDown();
                          }}
                          title={formatHelperActionTitle(
                            getShortcutTooltip('moveDown', 'Move Line Down'),
                            enabled
                          )}
                          aria-label="Move line down"
                          className={iconBtnClass}
                          style={{ color: theme.textPrimary }}
                        >
                          <ArrowDown size={16} />
                        </button>
                      );
                    case 'dailyHeader':
                      return (
                        <button
                          key="dailyHeader"
                          type="button"
                          disabled={!enabled}
                          aria-disabled={!enabled}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            if (!enabled) return;
                            setIsDatePickerOpen(true);
                          }}
                          title={formatHelperActionTitle('Insert Date (Calendar or Type)', enabled)}
                          className={labeledBtnClass}
                          style={{ color: theme.textPrimary }}
                        >
                          <Calendar size={14} />
                          <span>Date</span>
                        </button>
                      );
                    case 'timestamp':
                      return (
                        <button
                          key="timestamp"
                          type="button"
                          disabled={!enabled}
                          aria-disabled={!enabled}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            if (!enabled) return;
                            setIsTimePickerOpen(true);
                          }}
                          title={formatHelperActionTitle('Insert Time (Clock or Type)', enabled)}
                          className={labeledBtnClass}
                          style={{ color: theme.textPrimary }}
                        >
                          <Clock size={14} />
                          <span>Time</span>
                        </button>
                      );
                    case 'sendToCalendar':
                      return (
                        <button
                          key="sendToCalendar"
                          type="button"
                          disabled={!enabled}
                          aria-disabled={!enabled}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            if (!enabled) return;
                            handleOpenSendToCalendar();
                          }}
                          title={formatHelperActionTitle(
                            'Send selected text or current line to Android Calendar',
                            enabled
                          )}
                          className={labeledBtnClass}
                          style={{ color: theme.textPrimary }}
                        >
                          <CalendarPlus size={14} />
                          <span>To Cal</span>
                        </button>
                      );
                    case 'sendToTodo':
                      return (
                        <button
                          key="sendToTodo"
                          type="button"
                          disabled={!enabled || !onCommitSelectionToTodo}
                          aria-disabled={!enabled || !onCommitSelectionToTodo}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            if (!enabled || !onCommitSelectionToTodo) return;
                            handleOpenSendToTodo();
                          }}
                          title={formatHelperActionTitle(
                            'Review and copy selected text or current line to todo.txt',
                            enabled
                          )}
                          className={labeledBtnClass}
                          style={{ color: theme.textPrimary }}
                        >
                          <ListTodo size={14} />
                          <span>To Todo</span>
                        </button>
                      );
                    case 'template':
                      return (
                        <button
                          key="template"
                          type="button"
                          disabled={!enabled}
                          aria-disabled={!enabled}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            if (!enabled) return;
                            setIsTemplatePickerOpen(true);
                          }}
                          title={formatHelperActionTitle('Insert Offline Template', enabled)}
                          className={labeledBtnClass}
                          style={{ color: theme.textPrimary }}
                        >
                          <LayoutTemplate size={14} />
                          <span>Template</span>
                        </button>
                      );
                    case 'asset':
                      return (
                        <button
                          key="asset"
                          type="button"
                          disabled={!enabled}
                          aria-disabled={!enabled}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            if (!enabled) return;
                            assetInputRef.current?.click();
                          }}
                          title={formatHelperActionTitle(
                            'Attach Offline Workspace Asset (Image / PDF / Audio)',
                            enabled
                          )}
                          className={labeledBtnClass}
                          style={{ color: theme.textPrimary }}
                        >
                          <Paperclip size={14} />
                          <span>Asset</span>
                        </button>
                      );
                    case 'format':
                      return (
                        <button
                          key="format"
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={handleFormatDocument}
                          disabled={isFormatting}
                          title={getShortcutTooltip('formatNote', 'Format Markdown with Prettier')}
                          aria-label="Format Markdown"
                          className={`${baseLabeledBtnClass} hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer ${
                            isFormatting ? 'opacity-60' : ''
                          }`}
                          style={{ color: theme.textPrimary }}
                        >
                          <WrapText size={14} />
                          <span>Format</span>
                        </button>
                      );
                    case 'fix': {
                      const lintEnabled = settings.enableMarkdownLint !== false;
                      const hasFixable = lintEnabled && fixableLintCount > 0;
                      return (
                        <button
                          key="fix"
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={handleFixAllIssues}
                          disabled={!hasFixable}
                          title={
                            !lintEnabled
                              ? 'Markdownlint is disabled in Settings'
                              : hasFixable
                                ? `Auto-fix ${fixableLintCount} markdownlint ${fixableLintCount === 1 ? 'violation' : 'violations'}`
                                : 'No auto-fixable markdownlint violations'
                          }
                          aria-label={
                            hasFixable
                              ? `Fix ${fixableLintCount} markdownlint ${fixableLintCount === 1 ? 'violation' : 'violations'}`
                              : 'Fix markdownlint violations (none remaining)'
                          }
                          className={`${baseLabeledBtnClass} ${
                            hasFixable
                              ? 'hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer'
                              : 'opacity-40 cursor-not-allowed hover:bg-transparent dark:hover:bg-transparent'
                          }`}
                          style={{
                            color: hasFixable ? theme.accent : theme.textSecondary,
                          }}
                        >
                          <Wrench size={14} />
                          <span>Fix</span>
                          {hasFixable && (
                            <span className="tabular-nums text-[11px]">({fixableLintCount})</span>
                          )}
                        </button>
                      );
                    }
                    default:
                      return null;
                  }
                });
            })()}
          </div>

          {/* Pinned lint status trigger and Focus Done */}
          {(settings.enableMarkdownLint !== false || isCursorActive) && (
            <div
              className="px-1.5 py-1 border-l shrink-0 flex items-center gap-1"
              style={{ borderColor: theme.border }}
            >
              {settings.enableMarkdownLint !== false && (
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setIsIssuesPanelOpen((prev) => !prev)}
                  aria-label="Toggle markdownlint issues panel"
                  aria-expanded={isIssuesPanelOpen}
                  title={
                    lintIssues.length === 0
                      ? 'No markdownlint issues'
                      : `${lintIssues.length} markdownlint ${lintIssues.length === 1 ? 'issue' : 'issues'} (click to inspect)`
                  }
                  className="h-9 px-2 rounded-[2px] hover:bg-black/10 dark:hover:bg-white/10 transition-colors text-[11px] tabular-nums font-semibold shrink-0 flex items-center gap-1 cursor-pointer whitespace-nowrap leading-none"
                  style={{
                    backgroundColor: isIssuesPanelOpen ? theme.accentTonal : 'transparent',
                    color: isIssuesPanelOpen ? theme.accent : theme.textSecondary,
                  }}
                >
                  {lintIssues.length > 0 ? (
                    <AlertTriangle size={13} className="text-amber-400 shrink-0" />
                  ) : (
                    <CheckCircle2 size={13} className="text-emerald-400 shrink-0" />
                  )}
                  <span>{lintIssues.length}</span>
                </button>
              )}

              {isCursorActive && (
                <button
                  key="done-focus"
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    cmRef.current?.blur();
                    setIsCursorActive(false);
                    onFocusChange?.(false);
                  }}
                  title="Done (Exit Focus)"
                  className="h-9 flex items-center gap-1 px-2.5 rounded-[2px] text-xs font-semibold shrink-0 transition-colors cursor-pointer whitespace-nowrap leading-none"
                  style={{
                    backgroundColor: theme.accent,
                    color: theme.accentForeground,
                  }}
                >
                  <Check size={14} />
                  <span>Done</span>
                </button>
              )}
            </div>
          )}
        </div>

        <Suspense fallback={null}>
          {/* Date Picker Modal */}
          {isDatePickerOpen && (
            <DatePickerModal
              isOpen={isDatePickerOpen}
              onClose={() => setIsDatePickerOpen(false)}
              onInsert={handleInsertDate}
              settings={settings}
              theme={theme}
            />
          )}

          {/* Time Picker Modal */}
          {isTimePickerOpen && (
            <TimePickerModal
              isOpen={isTimePickerOpen}
              onClose={() => setIsTimePickerOpen(false)}
              onInsert={handleInsertTime}
              settings={settings}
              theme={theme}
            />
          )}

          {/* Link Picker Modal (Wiki-Link or Relative Markdown Link) */}
          {isWikiPickerOpen && (
            <WikiLinkPickerModal
              isOpen={isWikiPickerOpen}
              notes={allNotes || []}
              currentNote={note}
              theme={theme}
              onSelect={handleInsertWikiLink}
              onClose={() => setIsWikiPickerOpen(false)}
            />
          )}

          {/* Tag Picker & Manager Modal (#tags) */}
          {isTagPickerOpen && (
            <TagPickerModal
              isOpen={isTagPickerOpen}
              notes={allNotes || [note]}
              settings={settings}
              theme={theme}
              onInsertTag={handleInsertTag}
              onRenameTag={onRenameTag}
              onRemoveTag={onRemoveTag}
              onClose={() => setIsTagPickerOpen(false)}
            />
          )}

          {/* Insert Offline Template Modal */}
          {isTemplatePickerOpen && (
            <InsertTemplateModal
              isOpen={isTemplatePickerOpen}
              note={note}
              notes={allNotes || [note]}
              settings={settings}
              theme={theme}
              onInsertTemplate={(expanded, label) => {
                if (activeQuickAdd && quickAddRef?.current) {
                  quickAddRef.current.insertTextAtCursor(expanded);
                } else {
                  cmRef.current?.insertText(expanded);
                }
                onNotify?.(`Inserted template "${label}"`);
              }}
              onClose={() => setIsTemplatePickerOpen(false)}
            />
          )}

          {/* Send Selection / Line to Device Calendar Modal */}
          {calendarExportDraft && (
            <SendToCalendarModal
              isOpen={Boolean(calendarExportDraft)}
              onClose={() => setCalendarExportDraft(null)}
              initialDraft={calendarExportDraft?.draft ?? null}
              sourceNoteName={calendarExportDraft?.noteName ?? note.name}
              theme={theme}
              onSuccess={(msg) => onNotify?.(msg)}
            />
          )}

          {/* Review & Copy Selection / Line to todo.txt Modal */}
          {todoExportDraft &&
            (() => {
              const todoNote = findTodoNote(allNotes || [], settings);
              return (
                <SendToTodoModal
                  isOpen={Boolean(todoExportDraft)}
                  onClose={() => setTodoExportDraft(null)}
                  initialDraft={todoExportDraft?.draft ?? null}
                  sourceNoteName={todoExportDraft?.noteName ?? note.name}
                  todoContent={todoNote?.content ?? ''}
                  todoFileName={todoNote?.name || 'todo.txt'}
                  theme={theme}
                  onConfirm={(formattedLines) => {
                    onCommitSelectionToTodo?.(formattedLines);
                  }}
                />
              );
            })()}
        </Suspense>

        {/* Extended Checkbox Status & Admonition Picker Menu */}
        <CheckboxStatusMenu
          isOpen={Boolean(checkboxMenuAnchor)}
          anchorRect={checkboxMenuAnchor}
          currentMarker={checkboxMenuAnchor?.currentMarker ?? null}
          currentAdmonition={checkboxMenuAnchor?.currentAdmonition ?? null}
          theme={theme}
          onSelect={handleSelectCheckboxState}
          onSelectAdmonition={handleSelectAdmonition}
          onClose={() => setCheckboxMenuAnchor(null)}
        />
      </div>
    );
  }
);
