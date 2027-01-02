import React, { lazy, Suspense, useRef, forwardRef, useImperativeHandle } from 'react';
import { AlertTriangle, CheckCircle2, X } from 'lucide-react';
import { CheckboxAdmonitionSymbol, MarkdownCheckboxMarker } from '../utils/markdownCheckboxes';
import { CheckboxStatusMenu } from './CheckboxStatusMenu';
import { HeadingPickerMenu } from './HeadingPickerMenu';
import { NoteFile, AppSettings, ThemeDefinition, ToastOptions } from '../types';
import { MarkdownLintIssue } from '../utils/markdownQuality';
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
import { MarkdownHelperToolbar } from './editor/MarkdownHelperToolbar';
import { BacklinksPanel } from './BacklinksPanel';
import { TagNavigatorBar } from './TagNavigatorBar';
import { DailyNotesJumpStrip } from './DailyNotesJumpStrip';
import { GlobalQuickAddBarHandle } from './GlobalQuickAddBar';
import { directoryStorageService } from '../services/directoryStorageService';
import { getWorkspaceTemplates } from '../utils/templates';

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
import { computeRelativeMarkdownHref, UnlinkedMentionItem } from '../utils/wikiLinks';
import {
  buildCollisionProofAssetFilename,
  extractTransferMediaFiles,
} from '../utils/assetAttachments';
import { findTodoNote, isPlainTextNote } from '../utils/filePaths';
import type { DraftCalendarEvent } from '../utils/dailyCalendarExport';
import type { SelectionToTodoDraftBundle } from '../utils/todoSelectionExport';
import {
  normalizeCustomSpellDictionary,
  normalizeSpellDictionaryWord,
} from '../utils/spellDictionaryNormalize';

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
  openInsertTemplate: (tab?: 'all' | 'templates' | 'snippets') => void;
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
  onNavigateNoteAtLine?: (noteId: string, lineIndex: number) => void;
  onWikiLinkClick?: (target: string, sourceNote?: NoteFile) => void;
  onConvertUnlinkedMention?: (targetNote: NoteFile, mention: UnlinkedMentionItem) => void;
  onViewTagInFiles?: (tag: string) => void;
  onRenameTag?: (oldTag: string, newTag: string) => void;
  onRemoveTag?: (targetTag: string) => void;
  onScrollRatioChange?: (ratio: number) => void;
  onNotify?: (msg: string, options?: ToastOptions) => void;
  quickAddRef?: React.RefObject<GlobalQuickAddBarHandle | null>;
  isQuickAddOpen?: boolean;
  openDailyAtToday?: boolean;
  onRegisterBackHandler?: (handler: (() => boolean) | null) => void;
  onOpenCalendarImport?: (targetIsoDate?: string) => void;
  onCommitSelectionToTodo?: (formattedLines: string[]) => void;
  onScheduledLinesApplied?: (lineIndices: number[], updatedContent: string) => void;
  onCreateTemplateFile?: (name: string, content: string, folderPath: string) => void;
  onDeleteTemplateFile?: (noteId: string) => void;
  onUpdateSettings?: (newSettings: AppSettings) => void;
}

export const MarkdownEditor = forwardRef<MarkdownEditorHandle, MarkdownEditorProps>(
  (
    {
      note,
      settings,
      theme,
      onChange,
      onSave,
      isDesktop = false,
      onFocusChange,
      onHistoryChange,
      onCursorChange,
      onLintCountChange,
      allNotes,
      onNavigateNote,
      onNavigateNoteAtLine,
      onWikiLinkClick,
      onConvertUnlinkedMention,
      onViewTagInFiles,
      onRenameTag,
      onRemoveTag,
      onScrollRatioChange,
      onNotify,
      quickAddRef,
      isQuickAddOpen = false,
      openDailyAtToday = false,
      onRegisterBackHandler,
      onOpenCalendarImport,
      onCommitSelectionToTodo,
      onScheduledLinesApplied,
      onCreateTemplateFile,
      onDeleteTemplateFile,
      onUpdateSettings,
    },
    ref
  ) => {
    const isPlainText = isPlainTextNote(note, settings);
    const markdownLintEnabled = !isPlainText && settings.enableMarkdownLint !== false;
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
    const [templateModalTab, setTemplateModalTab] = React.useState<
      'all' | 'templates' | 'snippets'
    >('all');
    const [templateSelectionDraft, setTemplateSelectionDraft] = React.useState('');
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
      triggerEl: HTMLElement | null;
      currentMarker?: MarkdownCheckboxMarker | null;
      currentAdmonition?: CheckboxAdmonitionSymbol | null;
    } | null>(null);
    const [headingMenuAnchor, setHeadingMenuAnchor] = React.useState<{
      top: number;
      bottom: number;
      left: number;
      right: number;
      triggerEl: HTMLElement | null;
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
      setHeadingMenuAnchor(null);
      onFocusChange?.(false);
      cmRef.current?.clearTagHighlight();
    }, [note.id]);

    React.useEffect(() => {
      if (!markdownLintEnabled) {
        setLintIssues([]);
        setIsIssuesPanelOpen(false);
      }
    }, [markdownLintEnabled]);

    React.useEffect(() => {
      onLintCountChange?.(markdownLintEnabled ? lintIssues.length : 0);
    }, [markdownLintEnabled, lintIssues.length, onLintCountChange]);

    const registerCmBack = React.useCallback((handler: (() => boolean) | null) => {
      cmBackHandlerRef.current = handler;
      setHasCmBack(Boolean(handler));
    }, []);

    React.useEffect(() => {
      if (!onRegisterBackHandler) return;
      const hasLayer =
        Boolean(checkboxMenuAnchor) ||
        Boolean(headingMenuAnchor) ||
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
        if (headingMenuAnchor) {
          setHeadingMenuAnchor(null);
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
      headingMenuAnchor,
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
        isPlainText
          ? Promise.resolve({ changed: false, formatted: note.content })
          : (cmRef.current?.formatDocument(silentIfUnchanged) ??
            Promise.resolve({ changed: false, formatted: note.content })),
      toggleIssuesPanel: () => {
        if (!markdownLintEnabled) return;
        setIsIssuesPanelOpen((prev) => {
          const next = !prev;
          if (next) cmRef.current?.triggerLintCheck();
          return next;
        });
      },
      openInsertTemplate: (tab: 'all' | 'templates' | 'snippets' = 'all') => {
        setTemplateModalTab(tab);
        setTemplateSelectionDraft(cmRef.current?.getSelectedText() || '');
        setIsTemplatePickerOpen(true);
      },
    }));

    React.useEffect(() => {
      if (isIssuesPanelOpen && markdownLintEnabled) {
        cmRef.current?.triggerLintCheck();
      }
    }, [isIssuesPanelOpen, markdownLintEnabled]);

    const activeQuickAdd = isQuickAddOpen && !!quickAddRef?.current;
    const hasCursorModalOpen =
      Boolean(checkboxMenuAnchor) ||
      Boolean(headingMenuAnchor) ||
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
      if (
        prefix === suffix &&
        (prefix === '**' || prefix === '_' || prefix === '~~' || prefix === '`')
      ) {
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

    const handleHeadingAction = (level: 0 | 1 | 2 | 3 | 4 | 5 | 6) => {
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

    const handleOpenSendToCalendar = async (explicitCtx?: CalendarSelectionContext) => {
      const ctx = explicitCtx ?? cmRef.current?.getCalendarSelectionContext();
      if (!ctx || !ctx.selectedText.trim()) {
        onNotify?.('Place cursor on a non-empty line or select text to send to calendar.');
        return;
      }
      const { parseDailyNoteSelectionToDraftEvent } = await import('../utils/dailyCalendarExport');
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

    const handleOpenSendToTodo = async (explicitCtx?: CalendarSelectionContext) => {
      const ctx = explicitCtx ?? cmRef.current?.getCalendarSelectionContext();
      if (!ctx || !ctx.selectedText.trim()) {
        onNotify?.('Place cursor on a non-empty line or select text to add to todo.txt.');
        return;
      }
      const { parseSelectionToDraftTodoItems } = await import('../utils/todoSelectionExport');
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

    const deferredWorkspaceNotes = React.useDeferredValue(allNotes || [note]);

    const workspaceTags = React.useMemo(
      () => buildWorkspaceTagIndex(deferredWorkspaceNotes, settings),
      [deferredWorkspaceNotes, settings.todoFilePath, settings.doneFilePath]
    );

    const slashTemplates = React.useMemo(
      () => (isPlainText ? [] : getWorkspaceTemplates(deferredWorkspaceNotes, settings)),
      [isPlainText, deferredWorkspaceNotes, settings]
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
      return deferredWorkspaceNotes.filter(
        (n) => n.id !== note.id && doesNoteMatchTag(n, activeTagNav.tag, settings)
      ).length;
    }, [
      activeTagNav,
      allNotes,
      deferredWorkspaceNotes,
      note.id,
      settings.todoFilePath,
      settings.doneFilePath,
    ]);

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
      if (isPlainText || isFormatting || !cmRef.current) return;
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
        onNotify?.('Formatted & cleaned note');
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

    const handleAddDictionaryWord = React.useCallback(
      (rawWord: string) => {
        const clean = normalizeSpellDictionaryWord(rawWord);
        if (!clean || !onUpdateSettings) return;
        const nextDictionary = normalizeCustomSpellDictionary([
          ...(settings.customSpellDictionary || []),
          clean,
        ]);
        onUpdateSettings({
          ...settings,
          customSpellDictionary: nextDictionary,
        });
        onNotify?.(`Added "${clean}" to dictionary`);
      },
      [settings, onUpdateSettings, onNotify]
    );

    const handleAttachFiles = async (fileList: FileList | File[]) => {
      const files = Array.from(fileList);
      if (files.length === 0) return;
      if (isPlainText) {
        onNotify?.('Images and attachments require a Markdown note');
        return;
      }
      const targetFolder = settings.assetsFolderPath || '/assets';
      const targetFolderNorm = targetFolder.startsWith('/') ? targetFolder : `/${targetFolder}`;
      let existingNamesLower = new Set<string>();
      try {
        const existingAssets = await directoryStorageService.listWorkspaceAssets();
        existingNamesLower = new Set(
          existingAssets
            .filter((asset) => asset.path.toLowerCase() === targetFolderNorm.toLowerCase())
            .map((asset) => asset.name.toLowerCase())
        );
      } catch {
        // Ignore listing errors and fall back to timestamp naming
      }

      const snippets: string[] = [];
      const now = new Date();

      for (let i = 0; i < files.length; i++) {
        const rawFile = files[i];
        const finalName = buildCollisionProofAssetFilename(
          rawFile.name,
          rawFile.type,
          existingNamesLower,
          now,
          i
        );
        const saved = await directoryStorageService.saveWorkspaceAssetFile(
          targetFolder,
          rawFile,
          finalName
        );
        if (!saved) {
          onNotify?.(`Could not save "${finalName}" into ${targetFolder}.`);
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
            e.stopPropagation();
          }
        }}
        onDrop={(e) => {
          const droppedFiles = extractTransferMediaFiles(e.dataTransfer);
          if (droppedFiles.length > 0) {
            e.preventDefault();
            e.stopPropagation();
            if (isPlainText) {
              onNotify?.('Images and attachments require a Markdown note');
              return;
            }
            void handleAttachFiles(droppedFiles);
          }
        }}
        onPasteCapture={(e) => {
          const mediaFiles = extractTransferMediaFiles(e.clipboardData);
          if (mediaFiles.length > 0) {
            e.preventDefault();
            e.stopPropagation();
            if (isPlainText) {
              onNotify?.('Images and attachments require a Markdown note');
              return;
            }
            void handleAttachFiles(mediaFiles);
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
            getLiveContent={() => cmRef.current?.flushPendingChanges() ?? note.content}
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
            isPlainText={isPlainText}
            openDailyAtToday={openDailyAtToday}
            onLintIssuesChange={setLintIssues}
            onFormatResult={handleFormatResult}
            onRegisterBackHandler={registerCmBack}
            onNotify={onNotify}
            onScheduledLinesApplied={onScheduledLinesApplied}
            onAddDictionaryWord={onUpdateSettings ? handleAddDictionaryWord : undefined}
            isDesktop={isDesktop}
            noteName={note.name}
            notePath={note.path}
            templates={slashTemplates}
            onRequestTemplatePicker={() => {
              setTemplateModalTab('all');
              setIsTemplatePickerOpen(true);
            }}
          />
          {!isPlainText && allNotes && onNavigateNote && (
            <BacklinksPanel
              currentNote={note}
              allNotes={allNotes}
              theme={theme}
              onNavigateNote={onNavigateNote}
              onNavigateNoteAtLine={onNavigateNoteAtLine}
              onWikiLinkClick={
                onWikiLinkClick ? (target) => onWikiLinkClick(target, note) : undefined
              }
              onConvertUnlinkedMention={onConvertUnlinkedMention}
              showUnlinkedMentions={Boolean(settings.showUnlinkedMentions)}
            />
          )}
        </div>

        {/* Compact markdownlint Issues Panel */}
        {isIssuesPanelOpen && markdownLintEnabled && (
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

        <MarkdownHelperToolbar
          theme={theme}
          settings={settings}
          isPlainText={isPlainText}
          isCursorActive={isCursorActive}
          activeQuickAdd={activeQuickAdd}
          isFormatting={isFormatting}
          markdownLintEnabled={markdownLintEnabled}
          lintIssueCount={lintIssues.length}
          isIssuesPanelOpen={isIssuesPanelOpen}
          hasCommitSelectionToTodo={Boolean(onCommitSelectionToTodo)}
          checkboxMenuAnchor={checkboxMenuAnchor}
          headingMenuAnchor={headingMenuAnchor}
          cmRef={cmRef}
          assetInputRef={assetInputRef}
          onSetCheckboxMenuAnchor={setCheckboxMenuAnchor}
          onSetHeadingMenuAnchor={setHeadingMenuAnchor}
          onFormattingAction={handleFormattingAction}
          onChecklistAction={handleChecklistAction}
          onPrefixAction={handlePrefixAction}
          onCodeBlockAction={handleCodeBlockAction}
          onHyperlinkAction={handleHyperlinkAction}
          onOpenWikiPicker={() => setIsWikiPickerOpen(true)}
          onOpenTagPicker={() => setIsTagPickerOpen(true)}
          onOpenDatePicker={() => setIsDatePickerOpen(true)}
          onOpenTimePicker={() => setIsTimePickerOpen(true)}
          onOpenSendToCalendar={handleOpenSendToCalendar}
          onOpenSendToTodo={handleOpenSendToTodo}
          onOpenTemplatePicker={() => {
            setTemplateModalTab('all');
            setTemplateSelectionDraft(cmRef.current?.getSelectedText() || '');
            setIsTemplatePickerOpen(true);
          }}
          onFormatDocument={handleFormatDocument}
          onToggleIssuesPanel={() => setIsIssuesPanelOpen((prev) => !prev)}
          onExitFocus={() => {
            cmRef.current?.blur();
            setIsCursorActive(false);
            onFocusChange?.(false);
          }}
        />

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

          {/* User Templates & Reusable Snippets Modal */}
          {isTemplatePickerOpen && (
            <InsertTemplateModal
              isOpen={isTemplatePickerOpen}
              initialTab={templateModalTab}
              selectedEditorText={templateSelectionDraft}
              note={note}
              notes={allNotes || [note]}
              settings={settings}
              theme={theme}
              onInsertTemplate={(expanded, label, cursorOffset) => {
                if (activeQuickAdd && quickAddRef?.current) {
                  quickAddRef.current.insertTextAtCursor(expanded, cursorOffset);
                } else {
                  cmRef.current?.insertText(expanded, cursorOffset);
                }
                onNotify?.(`Inserted "${label}"`);
              }}
              onCreateTemplateFile={onCreateTemplateFile}
              onUpdateTemplateFile={(targetId, nextContent) => onChange(nextContent, targetId)}
              onOpenTemplateFile={onNavigateNote}
              onDeleteTemplateFile={onDeleteTemplateFile}
              onNotify={onNotify}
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
          triggerEl={checkboxMenuAnchor?.triggerEl ?? null}
          currentMarker={checkboxMenuAnchor?.currentMarker ?? null}
          currentAdmonition={checkboxMenuAnchor?.currentAdmonition ?? null}
          theme={theme}
          onSelect={handleSelectCheckboxState}
          onSelectAdmonition={handleSelectAdmonition}
          onClose={() => setCheckboxMenuAnchor(null)}
        />

        {/* Compact Heading Level Picker Menu (H1-H6 & Clear) */}
        <HeadingPickerMenu
          isOpen={Boolean(headingMenuAnchor)}
          anchorRect={headingMenuAnchor}
          triggerEl={headingMenuAnchor?.triggerEl ?? null}
          theme={theme}
          onSelect={handleHeadingAction}
          onClose={() => setHeadingMenuAnchor(null)}
        />
      </div>
    );
  }
);
