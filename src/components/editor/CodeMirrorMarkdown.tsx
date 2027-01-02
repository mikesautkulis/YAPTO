import React, {
  useEffect,
  useMemo,
  useRef,
  useImperativeHandle,
  forwardRef,
  useState,
} from 'react';
import { EditorView, keymap } from '@codemirror/view';
import { EditorState, Compartment, EditorSelection, StateEffect } from '@codemirror/state';
import { search } from '@codemirror/search';
import { linter, Diagnostic, forceLinting } from '@codemirror/lint';
import { markdown, markdownLanguage } from './markdownLanguageSupport';
import {
  defaultKeymap,
  history,
  historyKeymap,
  undo as cmUndo,
  redo as cmRedo,
  undoDepth,
  redoDepth,
  moveLineUp as cmMoveLineUp,
  moveLineDown as cmMoveLineDown,
} from '@codemirror/commands';
import {
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  CompletionContext,
  CompletionResult,
} from '@codemirror/autocomplete';
import { foldGutter, codeFolding, foldKeymap, foldEffect } from '@codemirror/language';
import { ThemeDefinition, AppSettings, ToastOptions, getEffectiveFontSize } from '../../types';
import {
  createEditorTheme,
  createMarkdownHighlightStyle,
  createMobileKeyboardExtension,
} from './codemirrorTheme';
import { getErrorMessage } from '../../utils/errorUtils';
import { findTodayDailyHeading, selectDailySectionsToFold } from '../../utils/dailyNotes';
import {
  ensureCodeLanguagesLoadedForMarkdown,
  resolveCodeMirrorCodeLanguage,
} from '../../utils/codeHighlighting';
import {
  WorkspaceTagSummary,
  isPositionEligibleForTagAutocomplete,
} from '../../utils/markdownTags';
import {
  MarkdownLintIssue,
  applySingleMarkdownLintFix,
  fixAllMarkdownLintIssues,
  formatMarkdownNote,
  lintMarkdownNote,
} from '../../utils/markdownQuality';
import {
  LineTransformResult,
  cycleChecklistTransform,
  expandSublistLineNumbers,
  indentLineTransform,
  insertMarkdownLinkTransform,
  setCheckboxStateTransform,
  setHeadingLevelTransform,
  toggleAdmonitionTransform,
  toggleCodeBlockTransform,
  toggleInlineDelimiterTransform,
  toggleLinePrefixTransform,
} from '../../utils/markdownLineTransform';
import {
  CheckboxAdmonitionSymbol,
  MarkdownCheckboxMarker,
  getCheckboxAdmonitionMeta,
  getCheckboxStateByKey,
  matchBulletAdmonitionLine,
  matchCheckboxBodyAdmonition,
  matchMarkdownCheckboxLine,
} from '../../utils/markdownCheckboxes';
import { StorageService } from '../../services/storageService';
import { EditorSearchBar } from './EditorSearchBar';
import { CheckboxStatusMenu } from '../CheckboxStatusMenu';
import {
  activeTagMatchField,
  checkboxPlugin,
  collectUnfoldEffectsForRange,
  createFoldChevronMarkerDOM,
  hashtagPlugin,
  listFoldService,
  markdownLinkPlugin,
  markdownSyntaxPlugin,
  setActiveTagMatchEffect,
  wikiLinkPlugin,
} from './markdownExtensions';
import { proseSpellcheckStabilizerPlugin } from './proseSpellcheckPlugin';
import {
  createDailyHeadingProgressExtension,
  createDailyReminderExtension,
} from './dailyEditorWidgets';
import { clampDocRange, computeSmartEnterAction } from './editorRangeUtils';
import { createEditorSpellcheckExtension, findClickedSpellError } from './spellcheckExtension';
import { SpellCheckPopover, SpellCheckPopoverState } from './SpellCheckPopover';
import {
  buildLowercaseWordSet,
  normalizeSpellDictionaryWord,
} from '../../utils/spellDictionaryNormalize';
import {
  getLoadedOfflineSpellEngine,
  loadOfflineSpellEngine,
} from '../../utils/spellDictionaryLoader';
import { getLocalTodayString } from '../../utils/dateFormatter';
import { expandTemplateWithCursor, WorkspaceTemplate } from '../../utils/templates';
import {
  computeNextTableCellCursorFromReader,
  cycleMarkdownTableColumnAlignment,
  findColumnIndexAtCursor,
  findMarkdownTableAtLineFromReader,
  insertMarkdownTableRowBelow,
} from '../../utils/markdownTable';
import {
  buildSlashCommandItems,
  detectSlashCommandTriggerFromDoc,
  filterSlashCommandItems,
  SlashCommandItem,
  SlashCommandTrigger,
} from '../../utils/slashCommands';
import { SlashCommandMenu } from './SlashCommandMenu';

export interface CodeMirrorEditorHandle {
  undo: () => void;
  redo: () => void;
  canUndo: () => boolean;
  canRedo: () => boolean;
  insertFormatting: (prefix: string, suffix?: string, defaultText?: string) => void;
  toggleInlineDelimiter: (delimiter: string) => void;
  insertHyperlink: () => void;
  toggleCodeBlock: () => void;
  toggleLinePrefix: (prefix: string) => void;
  cycleChecklist: () => void;
  setCheckboxState: (marker: MarkdownCheckboxMarker) => void;
  toggleAdmonition: (symbol: CheckboxAdmonitionSymbol) => void;
  getActiveLineTaskMeta: () => {
    marker: MarkdownCheckboxMarker | null;
    admonition: CheckboxAdmonitionSymbol | null;
  };
  setHeadingLevel: (level: 0 | 1 | 2 | 3 | 4 | 5 | 6) => void;
  handleIndent: (isOutdent?: boolean) => void;
  moveLineUp: () => void;
  moveLineDown: () => void;
  insertText: (text: string, cursorOffset?: number | null) => void;
  getSelectedText: () => string;
  openFind: (withReplace?: boolean) => void;
  toggleFind: (withReplace?: boolean) => void;
  triggerLintCheck: () => void;
  scrollToLine: (lineIndex: number, options?: { focus?: boolean }) => void;
  jumpToRange: (from: number, to: number) => void;
  highlightTagRange: (from: number, to: number) => void;
  clearTagHighlight: () => void;
  formatDocument: (silentIfUnchanged?: boolean) => Promise<{ changed: boolean; formatted: string }>;
  applyLintFix: (issue: MarkdownLintIssue) => Promise<boolean>;
  fixAllLintIssues: () => Promise<number>;
  focus: () => void;
  blur: () => void;
  hasFocus: () => boolean;
  scrollToRatio: (ratio: number) => void;
  getCalendarSelectionContext: () => CalendarSelectionContext | null;
  flushPendingChanges: () => string;
}

export interface CalendarSelectionContext {
  selectedText: string;
  startLineIndex: number;
  hasSelection: boolean;
  docContent: string;
}

interface CodeMirrorMarkdownProps {
  content: string;
  noteId: string;
  theme: ThemeDefinition;
  settings: AppSettings;
  onChange: (newContent: string, explicitNoteId?: string) => void;
  onSave?: () => void;
  onFocusChange?: (isFocused: boolean) => void;
  onHistoryChange?: (status: { canUndo: boolean; canRedo: boolean }) => void;
  onWikiLinkClick?: (target: string) => void;
  onTagClick?: (tag: string, pos: number, liveContent: string) => void;
  allTags?: WorkspaceTagSummary[];
  onScrollRatioChange?: (ratio: number) => void;
  isDailyNote?: boolean;
  isPlainText?: boolean;
  openDailyAtToday?: boolean;
  onLintIssuesChange?: (issues: MarkdownLintIssue[]) => void;
  onFormatResult?: (result: { changed: boolean; error?: string }) => void;
  onCursorChange?: (pos: { line: number; col: number }) => void;
  onRegisterBackHandler?: (handler: (() => boolean) | null) => void;
  onNotify?: (msg: string, options?: ToastOptions) => void;
  onScheduledLinesApplied?: (lineIndices: number[], updatedContent: string) => void;
  onAddDictionaryWord?: (word: string) => void;
  isDesktop?: boolean;
  noteName?: string;
  notePath?: string;
  templates?: WorkspaceTemplate[];
  onRequestTemplatePicker?: () => void;
}

export const CodeMirrorMarkdown = forwardRef<CodeMirrorEditorHandle, CodeMirrorMarkdownProps>(
  (
    {
      content,
      noteId,
      theme,
      settings,
      onChange,
      onSave,
      onFocusChange,
      onHistoryChange,
      onWikiLinkClick,
      onTagClick,
      allTags,
      onScrollRatioChange,
      isDailyNote = false,
      isPlainText = false,
      openDailyAtToday = false,
      onLintIssuesChange,
      onFormatResult,
      onCursorChange,
      onRegisterBackHandler,
      onNotify,
      onScheduledLinesApplied,
      onAddDictionaryWord,
      isDesktop = false,
      noteName = '',
      notePath = '/',
      templates = [],
      onRequestTemplatePicker,
    },
    ref
  ) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const viewRef = useRef<EditorView | null>(null);
    const openDailyAtTodayRef = useRef(openDailyAtToday);
    openDailyAtTodayRef.current = openDailyAtToday;
    const settingsRef = useRef(settings);
    settingsRef.current = settings;
    const onChangeRef = useRef(onChange);
    onChangeRef.current = onChange;
    const onSaveRef = useRef(onSave);
    onSaveRef.current = onSave;
    const onFocusChangeRef = useRef(onFocusChange);
    onFocusChangeRef.current = onFocusChange;
    const onHistoryChangeRef = useRef(onHistoryChange);
    onHistoryChangeRef.current = onHistoryChange;
    const onWikiLinkClickRef = useRef(onWikiLinkClick);
    onWikiLinkClickRef.current = onWikiLinkClick;
    const onTagClickRef = useRef(onTagClick);
    onTagClickRef.current = onTagClick;
    const allTagsRef = useRef<WorkspaceTagSummary[]>(allTags || []);
    allTagsRef.current = allTags || [];
    const onScrollRatioChangeRef = useRef(onScrollRatioChange);
    onScrollRatioChangeRef.current = onScrollRatioChange;
    const onLintIssuesChangeRef = useRef(onLintIssuesChange);
    onLintIssuesChangeRef.current = onLintIssuesChange;
    const onFormatResultRef = useRef(onFormatResult);
    onFormatResultRef.current = onFormatResult;
    const onCursorChangeRef = useRef(onCursorChange);
    onCursorChangeRef.current = onCursorChange;
    const onNotifyRef = useRef(onNotify);
    onNotifyRef.current = onNotify;
    const onScheduledLinesAppliedRef = useRef(onScheduledLinesApplied);
    onScheduledLinesAppliedRef.current = onScheduledLinesApplied;
    const isPlainTextRef = useRef(isPlainText);
    isPlainTextRef.current = isPlainText;
    const indentSpacesRef = useRef(settings.indentSpaces);
    indentSpacesRef.current = settings.indentSpaces;
    const enableLintRef = useRef(!isPlainText && settings.enableMarkdownLint !== false);
    enableLintRef.current = !isPlainText && settings.enableMarkdownLint !== false;
    const formatOnSaveRef = useRef(!isPlainText && Boolean(settings.formatMarkdownOnSave));
    formatOnSaveRef.current = !isPlainText && Boolean(settings.formatMarkdownOnSave);
    const autoOutdentSublistsRef = useRef(settings.autoOutdentSublists !== false);
    autoOutdentSublistsRef.current = settings.autoOutdentSublists !== false;

    const noteIdRef = useRef(noteId);
    const [isSearchOpen, setIsSearchOpen] = useState(false);
    const isSearchOpenRef = useRef(isSearchOpen);
    isSearchOpenRef.current = isSearchOpen;
    const [searchShowReplace, setSearchShowReplace] = useState(false);
    const [docVersion, setDocVersion] = useState(0);
    const [inlineCheckboxMenu, setInlineCheckboxMenu] = useState<{
      lineIndex: number;
      currentMarker: MarkdownCheckboxMarker | null;
      currentAdmonition: CheckboxAdmonitionSymbol | null;
      anchorRect: { top: number; bottom: number; left: number; right: number };
    } | null>(null);
    const [ignoredWords, setIgnoredWords] = useState<string[]>([]);
    const [spellPopover, setSpellPopover] = useState<SpellCheckPopoverState | null>(null);
    const spellPopoverRef = useRef<SpellCheckPopoverState | null>(null);
    spellPopoverRef.current = spellPopover;
    const [slashMenu, setSlashMenu] = useState<{
      trigger: SlashCommandTrigger;
      items: SlashCommandItem[];
      selectedIndex: number;
      position: { left: number; top: number; placeAbove?: boolean };
    } | null>(null);
    const slashMenuRef = useRef<typeof slashMenu>(null);
    slashMenuRef.current = slashMenu;
    const templatesRef = useRef<WorkspaceTemplate[]>(templates);
    templatesRef.current = templates;
    const noteNameRef = useRef(noteName);
    noteNameRef.current = noteName;
    const notePathRef = useRef(notePath);
    notePathRef.current = notePath;
    const onRequestTemplatePickerRef = useRef(onRequestTemplatePicker);
    onRequestTemplatePickerRef.current = onRequestTemplatePicker;

    const refreshSlashMenu = (view: EditorView) => {
      if (isPlainTextRef.current || view.composing) {
        if (slashMenuRef.current) setSlashMenu(null);
        return;
      }
      const sel = view.state.selection.main;
      if (!sel.empty) {
        if (slashMenuRef.current) setSlashMenu(null);
        return;
      }
      const trigger = detectSlashCommandTriggerFromDoc(view.state.doc, sel.head);
      if (!trigger) {
        if (slashMenuRef.current) setSlashMenu(null);
        return;
      }
      const doc = view.state.doc;
      const lineObj = doc.lineAt(sel.head);
      const isInsideTable =
        lineObj.text.includes('|') &&
        findMarkdownTableAtLineFromReader(
          { lineCount: doc.lines, getLineText: (idx) => doc.line(idx + 1).text },
          lineObj.number - 1
        ) !== null;
      const allItems = buildSlashCommandItems({
        todayDate: getLocalTodayString(),
        isInsideTable,
        templates: templatesRef.current,
      });
      const filtered = filterSlashCommandItems(allItems, trigger.query);
      if (filtered.length === 0) {
        if (slashMenuRef.current) setSlashMenu(null);
        return;
      }
      const coords = view.coordsAtPos(sel.head);
      const rawTop = coords ? coords.bottom + 6 : 120;
      const placeAbove = Boolean(coords && window.innerHeight - coords.bottom < 290);
      const position = {
        left: coords ? Math.min(coords.left, Math.max(12, window.innerWidth - 300)) : 24,
        top: placeAbove && coords ? coords.top - 6 : rawTop,
        placeAbove,
      };
      setSlashMenu((prev) => ({
        trigger,
        items: filtered,
        selectedIndex:
          prev && prev.trigger.from === trigger.from
            ? Math.min(prev.selectedIndex, filtered.length - 1)
            : 0,
        position,
      }));
    };

    const executeSlashCommand = (item: SlashCommandItem) => {
      const view = viewRef.current;
      const current = slashMenuRef.current;
      setSlashMenu(null);
      if (!view || !current) return;
      const { from, to } = current.trigger;

      if (item.action === 'open-template-picker') {
        view.dispatch({
          changes: { from, to, insert: '' },
          selection: { anchor: from },
        });
        onRequestTemplatePickerRef.current?.();
        return;
      }

      if (item.action === 'add-table-row') {
        const cleanedDoc = view.state.doc.sliceString(0, from) + view.state.doc.sliceString(to);
        const lines = cleanedDoc.split('\n');
        const lineNo = view.state.doc.lineAt(from).number - 1;
        const rowPlan = insertMarkdownTableRowBelow(lines, lineNo);
        if (!rowPlan) {
          view.dispatch({ changes: { from, to, insert: '' }, selection: { anchor: from } });
          return;
        }
        lines.splice(rowPlan.insertAtLine, 0, rowPlan.rowText);
        const nextDoc = lines.join('\n');
        let lineOffset = 0;
        for (let i = 0; i < rowPlan.insertAtLine; i++) lineOffset += lines[i].length + 1;
        view.dispatch({
          changes: { from: 0, to: view.state.doc.length, insert: nextDoc },
          selection: { anchor: lineOffset + rowPlan.cursorCh },
        });
        view.focus();
        return;
      }

      if (item.action === 'cycle-table-align') {
        const lineObj = view.state.doc.lineAt(from);
        const colIdx = findColumnIndexAtCursor(
          lineObj.text.slice(0, from - lineObj.from) + lineObj.text.slice(to - lineObj.from),
          from - lineObj.from
        );
        const cleanedDoc = view.state.doc.sliceString(0, from) + view.state.doc.sliceString(to);
        const lines = cleanedDoc.split('\n');
        const lineNo = lineObj.number - 1;
        const alignResult = cycleMarkdownTableColumnAlignment(lines, lineNo, colIdx);
        if (!alignResult) {
          view.dispatch({ changes: { from, to, insert: '' }, selection: { anchor: from } });
          return;
        }
        lines[alignResult.separatorLineIndex] = alignResult.nextSeparatorLine;
        view.dispatch({
          changes: { from: 0, to: view.state.doc.length, insert: lines.join('\n') },
          selection: { anchor: Math.min(from, lines.join('\n').length) },
        });
        onNotifyRef.current?.(`Column alignment: ${alignResult.alignment}`);
        view.focus();
        return;
      }

      if (item.template) {
        const expanded = expandTemplateWithCursor(item.template.content, {
          filename: noteNameRef.current || undefined,
          folder: notePathRef.current,
          settings: settingsRef.current,
        });
        const nextAnchor = from + (expanded.cursorOffset ?? expanded.text.length);
        view.dispatch({
          changes: { from, to, insert: expanded.text },
          selection: { anchor: nextAnchor },
        });
        view.focus();
        return;
      }

      const text = item.insertText ?? '';
      const nextAnchor = from + (item.cursorOffset !== undefined ? item.cursorOffset : text.length);
      view.dispatch({
        changes: { from, to, insert: text },
        selection: { anchor: nextAnchor },
      });
      view.focus();
    };

    const spellCheckEnabled = settings.enableSpellCheck !== false;
    const spellCheckEnabledRef = useRef(spellCheckEnabled);
    spellCheckEnabledRef.current = spellCheckEnabled;
    const csvHighlightMode = settings.csvHighlightMode || 'columns-and-header';
    const csvHighlightModeRef = useRef(csvHighlightMode);
    csvHighlightModeRef.current = csvHighlightMode;
    const csvColorPalette: 'rainbow' | 'theme' =
      settings.csvColorPalette === 'theme' ? 'theme' : 'rainbow';
    const csvColorPaletteRef = useRef(csvColorPalette);
    csvColorPaletteRef.current = csvColorPalette;

    const customWordSet = useMemo(
      () => buildLowercaseWordSet(settings.customSpellDictionary),
      [settings.customSpellDictionary]
    );
    const customWordSetRef = useRef(customWordSet);
    customWordSetRef.current = customWordSet;

    const ignoredWordSet = useMemo(() => buildLowercaseWordSet(ignoredWords), [ignoredWords]);
    const ignoredWordSetRef = useRef(ignoredWordSet);
    ignoredWordSetRef.current = ignoredWordSet;

    const readCalendarSelectionFromView = (
      view: EditorView | null
    ): CalendarSelectionContext | null => {
      if (!view) return null;
      const main = view.state.selection.main;
      const docContent = view.state.doc.toString();
      if (main.from !== main.to) {
        const selectedText = view.state.doc.sliceString(main.from, main.to);
        const startLineIndex = view.state.doc.lineAt(main.from).number - 1;
        return {
          selectedText,
          startLineIndex,
          hasSelection: true,
          docContent,
        };
      }
      const lineObj = view.state.doc.lineAt(main.head);
      return {
        selectedText: lineObj.text,
        startLineIndex: lineObj.number - 1,
        hasSelection: false,
        docContent,
      };
    };

    const hasPendingDocChangeRef = useRef<boolean>(false);
    const lastCommittedContentRef = useRef<string>(content);
    const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const flushRef = useRef<(() => void) | null>(null);
    const lastHistoryRef = useRef<{ canUndo: boolean; canRedo: boolean }>({
      canUndo: false,
      canRedo: false,
    });
    const scrollRafRef = useRef<number | null>(null);

    const themeCompartmentRef = useRef(new Compartment());
    const highlightCompartmentRef = useRef(new Compartment());
    const markdownLangCompartmentRef = useRef(new Compartment());
    const lintCompartmentRef = useRef(new Compartment());
    const dailyReminderCompartmentRef = useRef(new Compartment());
    const dailyProgressCompartmentRef = useRef(new Compartment());
    const mobileKeyboardCompartmentRef = useRef(new Compartment());
    const proseStabilizerCompartmentRef = useRef(new Compartment());
    const spellcheckCompartmentRef = useRef(new Compartment());
    const codeLangScanTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const createMarkdownLinterExtension = (enabled: boolean) => {
      if (!enabled) return [];
      return linter(
        async (view) => {
          const text = view.state.doc.toString();
          const activeIdAtStart = noteIdRef.current;
          const issues = await lintMarkdownNote(text, indentSpacesRef.current);
          if (
            viewRef.current !== view ||
            noteIdRef.current !== activeIdAtStart ||
            view.state.doc.toString() !== text
          ) {
            return [];
          }
          onLintIssuesChangeRef.current?.(issues);
          return issues.map((issue): Diagnostic => {
            const diag: Diagnostic = {
              from: issue.from,
              to: issue.to,
              severity: issue.severity,
              source: issue.ruleCode,
              message: issue.detail ? `${issue.description} (${issue.detail})` : issue.description,
            };
            if (issue.fixable) {
              diag.actions = [
                {
                  name: 'Fix',
                  apply: (targetView) => {
                    const currentText = targetView.state.doc.toString();
                    const noteAtStart = noteIdRef.current;
                    void applySingleMarkdownLintFix(currentText, issue).then((nextText) => {
                      if (
                        nextText === null ||
                        nextText === currentText ||
                        viewRef.current !== targetView ||
                        noteIdRef.current !== noteAtStart ||
                        targetView.state.doc.toString() !== currentText
                      ) {
                        return;
                      }
                      targetView.dispatch({
                        changes: { from: 0, to: currentText.length, insert: nextText },
                      });
                      forceLinting(targetView);
                    });
                  },
                },
              ];
            }
            return diag;
          });
        },
        {
          delay: 850,
          needsRefresh: (update) => update.docChanged,
        }
      );
    };

    const runFormatDocument = async (
      silentIfUnchanged = false
    ): Promise<{ changed: boolean; formatted: string }> => {
      const view = viewRef.current;
      if (!view) return { changed: false, formatted: '' };
      if (isPlainTextRef.current) {
        return { changed: false, formatted: view.state.doc.toString() };
      }
      const activeIdAtStart = noteIdRef.current;
      const currentDoc = view.state.doc.toString();
      try {
        let sourceForFormat = currentDoc;
        if (enableLintRef.current !== false) {
          try {
            const fixed = await fixAllMarkdownLintIssues(currentDoc, indentSpacesRef.current);
            if (fixed.fixedCount > 0) {
              sourceForFormat = fixed.updatedContent;
            }
          } catch {
            // Continue cleanly to Prettier formatting if markdownlint auto-fix errors
          }
        }
        const { formatted } = await formatMarkdownNote(
          sourceForFormat,
          indentSpacesRef.current,
          Boolean(settingsRef.current.semanticLineBreaks)
        );
        const changed = formatted !== currentDoc;
        if (!viewRef.current || viewRef.current !== view || noteIdRef.current !== activeIdAtStart) {
          return { changed: false, formatted: currentDoc };
        }
        if (view.state.doc.toString() !== currentDoc) {
          return { changed: false, formatted: view.state.doc.toString() };
        }
        if (changed) {
          const prevHead = view.state.selection.main.head;
          const clampedHead = Math.min(prevHead, formatted.length);
          view.dispatch({
            changes: { from: 0, to: currentDoc.length, insert: formatted },
            selection: { anchor: clampedHead },
          });
          if (debounceTimerRef.current) {
            clearTimeout(debounceTimerRef.current);
            debounceTimerRef.current = null;
          }
          hasPendingDocChangeRef.current = false;
          lastCommittedContentRef.current = formatted;
          onChangeRef.current(formatted, activeIdAtStart);
          if (enableLintRef.current) {
            forceLinting(view);
          }
        }
        if (changed || !silentIfUnchanged) {
          onFormatResultRef.current?.({ changed });
        }
        return { changed, formatted };
      } catch (err: unknown) {
        onFormatResultRef.current?.({
          changed: false,
          error: getErrorMessage(err, 'Unable to format Markdown'),
        });
        return { changed: false, formatted: currentDoc };
      }
    };

    const getLiveIndentString = () => {
      const val = indentSpacesRef.current;
      if (val === 'tab') return '\t';
      const spaces = typeof val === 'number' ? val : 2;
      return ' '.repeat(spaces);
    };

    const runToggleInlineDelimiter = (view: EditorView, delimiter: string) => {
      const docText = view.state.doc.toString();
      view.dispatch(
        view.state.changeByRange((range) => {
          const res = toggleInlineDelimiterTransform(docText, range.from, range.to, delimiter);
          return {
            changes: { from: res.replaceFrom, to: res.replaceTo, insert: res.insert },
            range: EditorSelection.range(res.nextFrom, res.nextTo),
          };
        })
      );
    };

    const runInsertHyperlink = (view: EditorView) => {
      const docText = view.state.doc.toString();
      view.dispatch(
        view.state.changeByRange((range) => {
          const res = insertMarkdownLinkTransform(docText, range.from, range.to);
          return {
            changes: { from: res.replaceFrom, to: res.replaceTo, insert: res.insert },
            range: EditorSelection.range(res.nextFrom, res.nextTo),
          };
        })
      );
    };

    const runToggleCodeBlock = (view: EditorView) => {
      const docText = view.state.doc.toString();
      view.dispatch(
        view.state.changeByRange((range) => {
          const res = toggleCodeBlockTransform(docText, range.from, range.to);
          return {
            changes: { from: res.replaceFrom, to: res.replaceTo, insert: res.insert },
            range: EditorSelection.range(res.nextFrom, res.nextTo),
          };
        })
      );
    };

    const runToggleLinePrefix = (view: EditorView, prefix: string) => {
      const { state } = view;
      const touchedLines: string[] = [];
      const seen = new Set<number>();
      for (const range of state.selection.ranges) {
        const startLine = state.doc.lineAt(range.from);
        const endPos =
          range.to > range.from && state.doc.lineAt(range.to).from === range.to
            ? range.to - 1
            : range.to;
        const endLine = state.doc.lineAt(endPos);
        for (let ln = startLine.number; ln <= endLine.number; ln++) {
          if (!seen.has(ln)) {
            seen.add(ln);
            touchedLines.push(state.doc.line(ln).text);
          }
        }
      }

      const isMultiLine = touchedLines.length > 1;
      const isPlainNumberedLine = (line: string) =>
        /^\s*\d+\.\s+/.test(line) && !matchMarkdownCheckboxLine(line);
      const allNumbered = prefix === '1. ' && touchedLines.every((t) => isPlainNumberedLine(t));

      applyLineTransforms(view, (lineText, _ln, idx) => {
        if (prefix === '1. ' && isMultiLine) {
          if (allNumbered) {
            return toggleLinePrefixTransform(lineText, prefix, { forceStripNumbered: true });
          }
          if (isPlainNumberedLine(lineText)) {
            return { newText: lineText, mapOffset: (o) => o };
          }
          return toggleLinePrefixTransform(lineText, prefix, {
            numberedMarker: `${idx + 1}. `,
          });
        }

        return toggleLinePrefixTransform(lineText, prefix);
      });
    };

    // Expose toolbar commands via imperative handle
    useImperativeHandle(ref, () => ({
      undo: () => {
        if (viewRef.current) {
          cmUndo(viewRef.current);
          viewRef.current.focus();
        }
      },
      redo: () => {
        if (viewRef.current) {
          cmRedo(viewRef.current);
          viewRef.current.focus();
        }
      },
      canUndo: () => {
        return viewRef.current ? undoDepth(viewRef.current.state) > 0 : false;
      },
      canRedo: () => {
        return viewRef.current ? redoDepth(viewRef.current.state) > 0 : false;
      },
      insertFormatting: (prefix: string, suffix: string = '', defaultText: string = '') => {
        const view = viewRef.current;
        if (!view) return;

        view.dispatch(
          view.state.changeByRange((range) => {
            const hasSelection = range.from !== range.to;
            const text = hasSelection ? view.state.sliceDoc(range.from, range.to) : defaultText;
            const replacement = `${prefix}${text}${suffix}`;

            return {
              changes: { from: range.from, to: range.to, insert: replacement },
              range: EditorSelection.range(
                range.from + prefix.length,
                range.from + prefix.length + text.length
              ),
            };
          })
        );
        view.focus();
      },
      toggleInlineDelimiter: (delimiter: string) => {
        const view = viewRef.current;
        if (!view) return;
        runToggleInlineDelimiter(view, delimiter);
        view.focus();
      },
      insertHyperlink: () => {
        const view = viewRef.current;
        if (!view) return;
        runInsertHyperlink(view);
        view.focus();
      },
      toggleCodeBlock: () => {
        const view = viewRef.current;
        if (!view) return;
        runToggleCodeBlock(view);
        view.focus();
      },
      toggleLinePrefix: (prefix: string) => {
        const view = viewRef.current;
        if (!view) return;
        runToggleLinePrefix(view, prefix);
        view.focus();
      },
      cycleChecklist: () => {
        const view = viewRef.current;
        if (!view) return;

        applyLineTransforms(view, (lineText) => cycleChecklistTransform(lineText));
        view.focus();
      },
      setCheckboxState: (marker: MarkdownCheckboxMarker) => {
        const view = viewRef.current;
        if (!view) return;

        const changedLineIndices = applyLineTransforms(view, (lineText) =>
          setCheckboxStateTransform(lineText, marker)
        );
        if (marker === '<' && changedLineIndices.length > 0) {
          onScheduledLinesAppliedRef.current?.(changedLineIndices, view.state.doc.toString());
        }
        view.focus();
      },
      toggleAdmonition: (symbol: CheckboxAdmonitionSymbol) => {
        const view = viewRef.current;
        if (!view) return;

        applyLineTransforms(view, (lineText) => toggleAdmonitionTransform(lineText, symbol));
        view.focus();
      },
      getActiveLineTaskMeta: () => {
        const view = viewRef.current;
        if (!view) return { marker: null, admonition: null };
        const line = view.state.doc.lineAt(view.state.selection.main.head);
        const parsedCb = matchMarkdownCheckboxLine(line.text);
        if (parsedCb) {
          const adm = matchCheckboxBodyAdmonition(parsedCb.body);
          return {
            marker: parsedCb.marker,
            admonition: adm?.symbol ?? null,
          };
        }
        const parsedBulletAdm = matchBulletAdmonitionLine(line.text);
        return {
          marker: null,
          admonition: parsedBulletAdm?.symbol ?? null,
        };
      },
      handleIndent: (isOutdent: boolean = false) => {
        const view = viewRef.current;
        if (!view) return;
        applyIndent(view, isOutdent);
        view.focus();
      },
      moveLineUp: () => {
        const view = viewRef.current;
        if (view) {
          cmMoveLineUp(view);
          view.focus();
        }
      },
      moveLineDown: () => {
        const view = viewRef.current;
        if (view) {
          cmMoveLineDown(view);
          view.focus();
        }
      },
      insertText: (text: string, cursorOffset?: number | null) => {
        const view = viewRef.current;
        if (!view) return;
        const main = view.state.selection.main;
        const targetOffset =
          typeof cursorOffset === 'number' && cursorOffset >= 0 && cursorOffset <= text.length
            ? cursorOffset
            : text.length;
        view.dispatch({
          changes: { from: main.from, to: main.to, insert: text },
          selection: { anchor: main.from + targetOffset },
        });
        view.focus();
      },
      getSelectedText: () => {
        const view = viewRef.current;
        if (!view) return '';
        const main = view.state.selection.main;
        if (main.from === main.to) return '';
        return view.state.sliceDoc(main.from, main.to);
      },
      focus: () => {
        viewRef.current?.focus();
      },
      blur: () => {
        viewRef.current?.contentDOM.blur();
      },
      hasFocus: () => Boolean(viewRef.current?.hasFocus),
      setHeadingLevel: (level: 0 | 1 | 2 | 3 | 4 | 5 | 6) => {
        const view = viewRef.current;
        if (!view) return;

        applyLineTransforms(view, (lineText) => setHeadingLevelTransform(lineText, level));
        view.focus();
      },
      openFind: (withReplace: boolean = false) => {
        setSearchShowReplace(withReplace);
        setIsSearchOpen(true);
        setDocVersion((v) => v + 1);
      },
      toggleFind: (withReplace: boolean = false) => {
        if (isSearchOpenRef.current) {
          setIsSearchOpen(false);
          viewRef.current?.focus();
        } else {
          setSearchShowReplace(withReplace);
          setIsSearchOpen(true);
          setDocVersion((v) => v + 1);
        }
      },
      triggerLintCheck: () => {
        if (viewRef.current && enableLintRef.current && !isPlainTextRef.current) {
          forceLinting(viewRef.current);
        }
      },
      scrollToLine: (lineIndex: number, options?: { focus?: boolean }) => {
        const view = viewRef.current;
        if (!view) return;
        const targetLineNo = Math.min(Math.max(1, lineIndex + 1), view.state.doc.lines);
        const lineObj = view.state.doc.line(targetLineNo);
        const unfoldEffects = collectUnfoldEffectsForRange(view.state, lineObj.from, lineObj.to);
        view.dispatch({
          selection: { anchor: lineObj.from },
          effects: [
            ...unfoldEffects,
            EditorView.scrollIntoView(lineObj.from, { y: 'start', yMargin: 16 }),
          ],
        });
        if (options?.focus !== false) {
          view.focus();
        }
      },
      jumpToRange: (from: number, to: number) => {
        const view = viewRef.current;
        if (!view) return;
        const { from: clampedFrom, to: clampedTo } = clampDocRange(from, to, view.state.doc.length);
        const unfoldEffects = collectUnfoldEffectsForRange(view.state, clampedFrom, clampedTo);
        view.dispatch({
          selection: EditorSelection.range(clampedFrom, clampedTo),
          effects: [
            ...unfoldEffects,
            EditorView.scrollIntoView(EditorSelection.range(clampedFrom, clampedTo), {
              y: 'center',
            }),
          ],
        });
        view.focus();
      },
      highlightTagRange: (from: number, to: number) => {
        const view = viewRef.current;
        if (!view) return;
        const { from: clampedFrom, to: clampedTo } = clampDocRange(from, to, view.state.doc.length);
        const unfoldEffects = collectUnfoldEffectsForRange(view.state, clampedFrom, clampedTo);
        view.dispatch({
          effects: [
            ...unfoldEffects,
            setActiveTagMatchEffect.of({ from: clampedFrom, to: clampedTo }),
            EditorView.scrollIntoView(EditorSelection.range(clampedFrom, clampedTo), {
              y: 'center',
            }),
          ],
        });
      },
      clearTagHighlight: () => {
        const view = viewRef.current;
        if (!view) return;
        view.dispatch({
          effects: [setActiveTagMatchEffect.of(null)],
        });
      },
      formatDocument: (silentIfUnchanged = false) => runFormatDocument(silentIfUnchanged),
      applyLintFix: async (issue: MarkdownLintIssue) => {
        const view = viewRef.current;
        if (!view || isPlainTextRef.current) return false;
        const activeIdAtStart = noteIdRef.current;
        const currentText = view.state.doc.toString();
        const nextText = await applySingleMarkdownLintFix(currentText, issue);
        if (
          nextText === null ||
          nextText === currentText ||
          viewRef.current !== view ||
          noteIdRef.current !== activeIdAtStart ||
          view.state.doc.toString() !== currentText
        ) {
          return false;
        }
        view.dispatch({
          changes: { from: 0, to: currentText.length, insert: nextText },
        });
        if (debounceTimerRef.current) {
          clearTimeout(debounceTimerRef.current);
          debounceTimerRef.current = null;
        }
        hasPendingDocChangeRef.current = false;
        lastCommittedContentRef.current = nextText;
        onChangeRef.current(nextText, noteIdRef.current);
        if (enableLintRef.current) {
          forceLinting(view);
        }
        return true;
      },
      fixAllLintIssues: async () => {
        const view = viewRef.current;
        if (!view || isPlainTextRef.current) return 0;
        const activeIdAtStart = noteIdRef.current;
        const currentText = view.state.doc.toString();
        const { updatedContent, fixedCount } = await fixAllMarkdownLintIssues(
          currentText,
          indentSpacesRef.current
        );
        if (
          fixedCount === 0 ||
          updatedContent === currentText ||
          viewRef.current !== view ||
          noteIdRef.current !== activeIdAtStart ||
          view.state.doc.toString() !== currentText
        ) {
          return 0;
        }
        const prevHead = view.state.selection.main.head;
        view.dispatch({
          changes: { from: 0, to: currentText.length, insert: updatedContent },
          selection: { anchor: Math.min(prevHead, updatedContent.length) },
        });
        if (debounceTimerRef.current) {
          clearTimeout(debounceTimerRef.current);
          debounceTimerRef.current = null;
        }
        hasPendingDocChangeRef.current = false;
        lastCommittedContentRef.current = updatedContent;
        onChangeRef.current(updatedContent, noteIdRef.current);
        if (enableLintRef.current) {
          forceLinting(view);
        }
        return fixedCount;
      },
      scrollToRatio: (ratio: number) => {
        const view = viewRef.current;
        if (!view) return;
        const maxScroll = view.scrollDOM.scrollHeight - view.scrollDOM.clientHeight;
        if (maxScroll > 0) {
          view.scrollDOM.scrollTop = ratio * maxScroll;
        }
      },
      getCalendarSelectionContext: () => readCalendarSelectionFromView(viewRef.current),
      flushPendingChanges: () => {
        flushRef.current?.();
        return viewRef.current
          ? viewRef.current.state.doc.toString()
          : lastCommittedContentRef.current;
      },
    }));

    // Applies line-level transforms across selected lines and remaps cursor/selection offsets
    const applyLineTransforms = (
      view: EditorView,
      transformLine: (
        lineText: string,
        lineNumber: number,
        indexInSelection: number
      ) => LineTransformResult,
      explicitLineNumbers?: number[]
    ): number[] => {
      const { state } = view;
      let lineNumbers: number[];
      if (explicitLineNumbers) {
        lineNumbers = explicitLineNumbers;
      } else {
        lineNumbers = [];
        const seen = new Set<number>();

        for (const range of state.selection.ranges) {
          const startLine = state.doc.lineAt(range.from);
          const endPos =
            range.to > range.from && state.doc.lineAt(range.to).from === range.to
              ? range.to - 1
              : range.to;
          const endLine = state.doc.lineAt(endPos);

          for (let ln = startLine.number; ln <= endLine.number; ln++) {
            if (!seen.has(ln)) {
              seen.add(ln);
              lineNumbers.push(ln);
            }
          }
        }

        lineNumbers.sort((a, b) => a - b);
      }

      if (lineNumbers.length === 0) return [];

      const transformEntries = lineNumbers.map((ln, idx) => {
        const line = state.doc.line(ln);
        const res = transformLine(line.text, ln, idx);
        return {
          lineNumber: ln,
          from: line.from,
          to: line.to,
          original: line.text,
          insert: res.newText,
          mapOffset: res.mapOffset,
        };
      });

      const entryByLine = new Map(transformEntries.map((entry) => [entry.lineNumber, entry]));

      const mapDocPos = (pos: number): number => {
        const line = state.doc.lineAt(pos);
        let deltaBefore = 0;
        for (const entry of transformEntries) {
          if (entry.lineNumber < line.number) {
            deltaBefore += entry.insert.length - (entry.to - entry.from);
          } else {
            break;
          }
        }
        const entry = entryByLine.get(line.number);
        if (entry) {
          const oldOffsetInLine = pos - line.from;
          return entry.from + deltaBefore + entry.mapOffset(oldOffsetInLine);
        }
        return pos + deltaBefore;
      };

      const nextRanges = state.selection.ranges.map((range) => {
        if (range.empty) {
          return EditorSelection.cursor(mapDocPos(range.anchor));
        }
        return EditorSelection.range(mapDocPos(range.anchor), mapDocPos(range.head));
      });

      view.dispatch({
        changes: transformEntries.map(({ from, to, insert }) => ({ from, to, insert })),
        selection: EditorSelection.create(nextRanges, state.selection.mainIndex),
      });

      return transformEntries
        .filter((entry) => entry.insert !== entry.original)
        .map((entry) => entry.lineNumber - 1);
    };

    // Helper for indenting/outdenting lines (with optional cascading sublist outdent)
    const applyIndent = (view: EditorView, isOutdent: boolean) => {
      const { state } = view;
      const indentStr = getLiveIndentString();
      const selectedLineNumbers: number[] = [];
      for (const range of state.selection.ranges) {
        const startLine = state.doc.lineAt(range.from);
        const endPos =
          range.to > range.from && state.doc.lineAt(range.to).from === range.to
            ? range.to - 1
            : range.to;
        const endLine = state.doc.lineAt(endPos);
        for (let ln = startLine.number; ln <= endLine.number; ln++) {
          selectedLineNumbers.push(ln);
        }
      }

      const targetLineNumbers = expandSublistLineNumbers(
        (ln) => state.doc.line(ln).text,
        state.doc.lines,
        selectedLineNumbers,
        {
          isOutdent,
          autoOutdentSublists: autoOutdentSublistsRef.current,
        }
      );

      applyLineTransforms(
        view,
        (lineText) => indentLineTransform(lineText, indentStr, isOutdent),
        targetLineNumbers
      );
    };

    // Initialize CodeMirror instance
    useEffect(() => {
      if (!containerRef.current) return;

      themeCompartmentRef.current = new Compartment();
      highlightCompartmentRef.current = new Compartment();

      const handleSmartEnter = (view: EditorView): boolean => {
        const { state } = view;
        const main = state.selection.main;
        if (!main.empty) return false;

        const line = state.doc.lineAt(main.from);
        const action = computeSmartEnterAction(line.text, main.from - line.from);
        if (!action) return false;

        if (action.type === 'clear-line') {
          view.dispatch({
            changes: { from: line.from, to: line.to, insert: '' },
            selection: { anchor: line.from },
          });
          return true;
        }

        view.dispatch({
          changes: { from: main.from, to: main.to, insert: `\n${action.nextPrefix}` },
          selection: { anchor: main.from + 1 + action.nextPrefix.length },
        });
        return true;
      };

      const customKeymap = keymap.of([
        {
          key: 'Mod-f',
          run: () => {
            setSearchShowReplace(false);
            setIsSearchOpen(true);
            setDocVersion((v) => v + 1);
            return true;
          },
        },
        {
          key: 'Mod-h',
          run: () => {
            setSearchShowReplace(true);
            setIsSearchOpen(true);
            setDocVersion((v) => v + 1);
            return true;
          },
        },
        ...(!isPlainText
          ? [
              {
                key: 'ArrowDown',
                run: () => {
                  const active = slashMenuRef.current;
                  if (!active) return false;
                  setSlashMenu((prev) =>
                    prev
                      ? { ...prev, selectedIndex: (prev.selectedIndex + 1) % prev.items.length }
                      : null
                  );
                  return true;
                },
              },
              {
                key: 'ArrowUp',
                run: () => {
                  const active = slashMenuRef.current;
                  if (!active) return false;
                  setSlashMenu((prev) =>
                    prev
                      ? {
                          ...prev,
                          selectedIndex:
                            (prev.selectedIndex - 1 + prev.items.length) % prev.items.length,
                        }
                      : null
                  );
                  return true;
                },
              },
              {
                key: 'Escape',
                run: () => {
                  if (!slashMenuRef.current) return false;
                  setSlashMenu(null);
                  return true;
                },
              },
              {
                key: 'Mod-i',
                run: (view: EditorView) => {
                  runToggleInlineDelimiter(view, '_');
                  return true;
                },
              },
              {
                key: 'Enter',
                run: (view: EditorView) => {
                  const active = slashMenuRef.current;
                  if (active) {
                    const chosen = active.items[active.selectedIndex] || active.items[0];
                    if (chosen) {
                      executeSlashCommand(chosen);
                      return true;
                    }
                  }
                  return handleSmartEnter(view);
                },
              },
            ]
          : []),
        {
          key: 'Tab',
          run: (view) => {
            if (!isPlainText && view.state.selection.main.empty) {
              const doc = view.state.doc;
              const head = view.state.selection.main.head;
              const lineObj = doc.lineAt(head);
              if (lineObj.text.includes('|')) {
                const nextCell = computeNextTableCellCursorFromReader(
                  { lineCount: doc.lines, getLineText: (idx) => doc.line(idx + 1).text },
                  lineObj.number - 1,
                  head - lineObj.from,
                  'next'
                );
                if (nextCell) {
                  if (nextCell.appendRow && nextCell.insertAtLine !== undefined) {
                    const prevTableLine = doc.line(nextCell.insertAtLine);
                    view.dispatch({
                      changes: {
                        from: prevTableLine.to,
                        to: prevTableLine.to,
                        insert: `\n${nextCell.appendRow}`,
                      },
                      selection: { anchor: prevTableLine.to + 1 + nextCell.ch },
                    });
                  } else {
                    const targetLine = doc.line(nextCell.lineIndex + 1);
                    view.dispatch({
                      selection: { anchor: Math.min(targetLine.from + nextCell.ch, targetLine.to) },
                    });
                  }
                  return true;
                }
              }
            }
            applyIndent(view, false);
            return true;
          },
          shift: (view) => {
            if (!isPlainText && view.state.selection.main.empty) {
              const doc = view.state.doc;
              const head = view.state.selection.main.head;
              const lineObj = doc.lineAt(head);
              if (lineObj.text.includes('|')) {
                const prevCell = computeNextTableCellCursorFromReader(
                  { lineCount: doc.lines, getLineText: (idx) => doc.line(idx + 1).text },
                  lineObj.number - 1,
                  head - lineObj.from,
                  'prev'
                );
                if (prevCell) {
                  const targetLine = doc.line(prevCell.lineIndex + 1);
                  view.dispatch({
                    selection: { anchor: Math.min(targetLine.from + prevCell.ch, targetLine.to) },
                  });
                  return true;
                }
              }
            }
            applyIndent(view, true);
            return true;
          },
        },
        ...(!isPlainText
          ? [
              {
                key: 'Mod-Shift-f',
                run: () => {
                  void runFormatDocument(false);
                  return true;
                },
              },
            ]
          : []),
        {
          key: 'Mod-s',
          run: () => {
            if (!isPlainText && formatOnSaveRef.current) {
              void runFormatDocument(true).then(() => {
                flushRef.current?.();
                onSaveRef.current?.();
              });
            } else {
              flushRef.current?.();
              onSaveRef.current?.();
            }
            return true;
          },
        },
        ...(!isPlainText ? closeBracketsKeymap : []),
        ...(!isPlainText ? foldKeymap : []),
        ...defaultKeymap,
        ...historyKeymap,
      ]);

      const capturedNoteId = noteId;
      lastCommittedContentRef.current = content;
      hasPendingDocChangeRef.current = false;
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }

      const flushPendingChange = () => {
        if (debounceTimerRef.current) {
          clearTimeout(debounceTimerRef.current);
          debounceTimerRef.current = null;
        }
        if (hasPendingDocChangeRef.current) {
          hasPendingDocChangeRef.current = false;
          const activeView = viewRef.current;
          if (activeView) {
            const nextDoc = activeView.state.doc.toString();
            if (nextDoc !== lastCommittedContentRef.current) {
              lastCommittedContentRef.current = nextDoc;
              onChangeRef.current(nextDoc, capturedNoteId);
            }
          }
        }
      };
      flushRef.current = flushPendingChange;

      const hashtagCompletionSource = (context: CompletionContext): CompletionResult | null => {
        const word = context.matchBefore(/(?:^|[\s(\[{])#[A-Za-z0-9_/-]*/);
        if (!word) return null;
        const hashOffsetInWord = word.text.indexOf('#');
        if (hashOffsetInWord === -1) return null;
        const hashPos = word.from + hashOffsetInWord;
        if (!isPositionEligibleForTagAutocomplete(context.state.doc.toString(), hashPos)) {
          return null;
        }

        const typed = word.text.slice(hashOffsetInWord + 1).toLowerCase();
        const available = allTagsRef.current || [];
        const matched = available.filter((item) => !typed || item.normalized.includes(typed));
        if (matched.length === 0) return null;

        return {
          from: hashPos,
          validFor: /^#[A-Za-z0-9_/-]*$/,
          options: matched.slice(0, 20).map((item) => ({
            label: `#${item.tag}`,
            detail: `${item.count}`,
            apply: `#${item.tag} `,
            boost: typed && item.normalized.startsWith(typed) ? 10 : 0,
          })),
        };
      };

      const markdownOnlyExtensions = isPlainText
        ? [markdownLangCompartmentRef.current.of([])]
        : [
            closeBrackets(),
            autocompletion({
              override: [hashtagCompletionSource],
              activateOnTyping: true,
              defaultKeymap: true,
            }),
            codeFolding(),
            foldGutter({ markerDOM: createFoldChevronMarkerDOM }),
            listFoldService,
            markdownLangCompartmentRef.current.of(
              markdown({
                base: markdownLanguage,
                codeLanguages: (info) =>
                  resolveCodeMirrorCodeLanguage(info, {
                    csvHighlightMode: csvHighlightModeRef.current,
                    csvColorPalette: csvColorPaletteRef.current,
                  }),
              })
            ),
            markdownSyntaxPlugin,
            wikiLinkPlugin,
            markdownLinkPlugin,
            hashtagPlugin,
            checkboxPlugin,
            activeTagMatchField,
          ];

      const state = EditorState.create({
        doc: content,
        extensions: [
          EditorView.lineWrapping,
          mobileKeyboardCompartmentRef.current.of(
            createMobileKeyboardExtension({ nativeSpellcheck: !spellCheckEnabledRef.current })
          ),
          history(),
          search(),
          customKeymap,
          ...markdownOnlyExtensions,
          proseStabilizerCompartmentRef.current.of(
            spellCheckEnabledRef.current ? [] : proseSpellcheckStabilizerPlugin
          ),
          spellcheckCompartmentRef.current.of(
            createEditorSpellcheckExtension({
              enabled: spellCheckEnabledRef.current,
              mode: isPlainText ? 'plain' : 'markdown',
              customWords: customWordSetRef.current,
              ignoredWords: ignoredWordSetRef.current,
            })
          ),
          EditorView.domEventHandlers({
            keydown: (event, view) => {
              if (event.isComposing) return false;
              const mod = event.ctrlKey || event.metaKey;
              if (!mod) return false;

              const lowerKey = event.key.toLowerCase();
              const code = event.code;
              const shift = event.shiftKey;
              const alt = event.altKey;

              if (!shift && !alt) {
                if (event.key === ']' || code === 'BracketRight') {
                  event.preventDefault();
                  applyIndent(view, false);
                  return true;
                }
                if (event.key === '[' || code === 'BracketLeft') {
                  event.preventDefault();
                  applyIndent(view, true);
                  return true;
                }
              }

              if (isPlainText) return false;

              // Inline formatting & code shortcuts
              if (!shift && !alt) {
                if (lowerKey === 'b' || code === 'KeyB') {
                  event.preventDefault();
                  runToggleInlineDelimiter(view, '**');
                  return true;
                }
                if (lowerKey === 'i' || code === 'KeyI') {
                  event.preventDefault();
                  runToggleInlineDelimiter(view, '_');
                  return true;
                }
                if (lowerKey === 'e' || code === 'KeyE') {
                  event.preventDefault();
                  runToggleInlineDelimiter(view, '`');
                  return true;
                }
                if (event.key === 'Enter' || code === 'Enter' || code === 'NumpadEnter') {
                  event.preventDefault();
                  applyLineTransforms(view, (lineText) => cycleChecklistTransform(lineText));
                  return true;
                }
              }

              // Shift combos: Strikethrough, Hyperlink, Lists, Blockquote
              if (shift && !alt) {
                if (lowerKey === 'x' || code === 'KeyX') {
                  event.preventDefault();
                  runToggleInlineDelimiter(view, '~~');
                  return true;
                }
                if (lowerKey === 'k' || code === 'KeyK') {
                  event.preventDefault();
                  runInsertHyperlink(view);
                  return true;
                }
                if (code === 'Digit8' || event.key === '*' || event.key === '8') {
                  event.preventDefault();
                  runToggleLinePrefix(view, '- ');
                  return true;
                }
                if (code === 'Digit7' || event.key === '&' || event.key === '7') {
                  event.preventDefault();
                  runToggleLinePrefix(view, '1. ');
                  return true;
                }
                if (code === 'Period' || event.key === '>' || event.key === '.') {
                  event.preventDefault();
                  runToggleLinePrefix(view, '> ');
                  return true;
                }
              }

              // Alt combos: Headings H1-H6 / Clear H0, Fenced Code Block
              if (alt && !shift) {
                if (lowerKey === 'c' || code === 'KeyC') {
                  event.preventDefault();
                  runToggleCodeBlock(view);
                  return true;
                }
                const digitMatch = code.match(/^Digit([0-6])$/) || event.key.match(/^([0-6])$/);
                if (digitMatch) {
                  const level = parseInt(digitMatch[1], 10) as 0 | 1 | 2 | 3 | 4 | 5 | 6;
                  event.preventDefault();
                  applyLineTransforms(view, (lineText) =>
                    setHeadingLevelTransform(lineText, level)
                  );
                  return true;
                }
              }

              return false;
            },
            click: (event, view) => {
              const target = event.target as HTMLElement;
              if (!isPlainText) {
                const taskMarkerEl = target.closest('.cm-task-marker') as HTMLElement | null;
                if (taskMarkerEl) {
                  const rawLineIdx = taskMarkerEl.getAttribute('data-task-line');
                  const stateKey = taskMarkerEl.getAttribute('data-task-state') || 'unchecked';
                  const lineIndex = rawLineIdx !== null ? parseInt(rawLineIdx, 10) : NaN;
                  const meta = getCheckboxStateByKey(stateKey);
                  if (!Number.isNaN(lineIndex) && meta) {
                    const lineNo = lineIndex + 1;
                    const lineObj =
                      lineNo >= 1 && lineNo <= view.state.doc.lines
                        ? view.state.doc.line(lineNo)
                        : null;
                    const parsedCb = lineObj ? matchMarkdownCheckboxLine(lineObj.text) : null;
                    const adm = parsedCb ? matchCheckboxBodyAdmonition(parsedCb.body) : null;
                    const rect = taskMarkerEl.getBoundingClientRect();
                    setInlineCheckboxMenu({
                      lineIndex,
                      currentMarker: meta.marker,
                      currentAdmonition: adm?.symbol ?? null,
                      anchorRect: {
                        top: rect.top,
                        bottom: rect.bottom,
                        left: rect.left,
                        right: rect.right,
                      },
                    });
                    return true;
                  }
                }
                const admEl = target.closest('.cm-task-admonition') as HTMLElement | null;
                if (admEl) {
                  const rawLineIdx = admEl.getAttribute('data-adm-line');
                  const rawSym = admEl.getAttribute('data-adm-symbol') || '';
                  const lineIndex = rawLineIdx !== null ? parseInt(rawLineIdx, 10) : NaN;
                  const admMeta = getCheckboxAdmonitionMeta(rawSym);
                  if (!Number.isNaN(lineIndex) && admMeta) {
                    const lineNo = lineIndex + 1;
                    const lineObj =
                      lineNo >= 1 && lineNo <= view.state.doc.lines
                        ? view.state.doc.line(lineNo)
                        : null;
                    const parsedCb = lineObj ? matchMarkdownCheckboxLine(lineObj.text) : null;
                    const rect = admEl.getBoundingClientRect();
                    setInlineCheckboxMenu({
                      lineIndex,
                      currentMarker: parsedCb?.marker ?? null,
                      currentAdmonition: admMeta.symbol,
                      anchorRect: {
                        top: rect.top,
                        bottom: rect.bottom,
                        left: rect.left,
                        right: rect.right,
                      },
                    });
                    return true;
                  }
                }
                const wikiEl = target.closest('.cm-wikilink, .cm-mdlink') as HTMLElement | null;
                if (wikiEl) {
                  const wikiTarget = wikiEl.getAttribute('data-wiki-target');
                  if (wikiTarget && onWikiLinkClickRef.current) {
                    flushPendingChange();
                    onWikiLinkClickRef.current(wikiTarget);
                    return true;
                  }
                }
                const tagEl = target.closest('.cm-hashtag') as HTMLElement | null;
                if (tagEl && onTagClickRef.current) {
                  const clickedTag = tagEl.getAttribute('data-tag');
                  if (clickedTag) {
                    flushPendingChange();
                    let clickPos = 0;
                    try {
                      clickPos = view.posAtDOM(tagEl);
                    } catch {
                      clickPos = 0;
                    }
                    onTagClickRef.current(clickedTag, clickPos, view.state.doc.toString());
                    return false;
                  }
                }
              }

              if (spellCheckEnabledRef.current && view.state.selection.main.empty) {
                const hit = findClickedSpellError(view, target);
                if (hit) {
                  const engine = getLoadedOfflineSpellEngine();
                  setSpellPopover({
                    word: hit.word,
                    from: hit.from,
                    to: hit.to,
                    suggestions: engine ? engine.getSuggestions(hit.word, 5) : [],
                    anchorRect: hit.anchorRect,
                  });
                  if (!engine) {
                    void loadOfflineSpellEngine().then((loaded) => {
                      if (!loaded || viewRef.current !== view) return;
                      setSpellPopover((prev) =>
                        prev && prev.from === hit.from && prev.word === hit.word
                          ? { ...prev, suggestions: loaded.getSuggestions(hit.word, 5) }
                          : prev
                      );
                    });
                  }
                  return false;
                }
              }

              return false;
            },
            scroll: (_event, view) => {
              if (!onScrollRatioChangeRef.current) return false;
              if (scrollRafRef.current === null) {
                scrollRafRef.current = requestAnimationFrame(() => {
                  scrollRafRef.current = null;
                  const maxScroll = view.scrollDOM.scrollHeight - view.scrollDOM.clientHeight;
                  if (maxScroll > 0 && onScrollRatioChangeRef.current) {
                    const ratio = Math.max(0, Math.min(1, view.scrollDOM.scrollTop / maxScroll));
                    onScrollRatioChangeRef.current(ratio);
                  }
                });
              }
              return false;
            },
          }),
          themeCompartmentRef.current.of(
            createEditorTheme(theme, settings.fontSize, settings.fontFamily)
          ),
          highlightCompartmentRef.current.of(
            isPlainText ? [] : createMarkdownHighlightStyle(theme)
          ),
          lintCompartmentRef.current.of(createMarkdownLinterExtension(enableLintRef.current)),
          dailyReminderCompartmentRef.current.of(
            createDailyReminderExtension(isDailyNote && !isPlainText, settings.dailyNotesDateFormat)
          ),
          dailyProgressCompartmentRef.current.of(
            createDailyHeadingProgressExtension(isDailyNote && !isPlainText, settingsRef)
          ),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) {
              if (spellPopoverRef.current) {
                setSpellPopover(null);
              }
              hasPendingDocChangeRef.current = true;
              if (debounceTimerRef.current) {
                clearTimeout(debounceTimerRef.current);
              }
              debounceTimerRef.current = setTimeout(flushPendingChange, 150);
              if (!isPlainText) {
                let touchedFence = false;
                update.changes.iterChangedRanges((_fA, _tA, fromB, toB) => {
                  if (touchedFence) return;
                  const startLine = update.state.doc.lineAt(fromB).number;
                  const endLine = update.state.doc.lineAt(
                    Math.min(toB, update.state.doc.length)
                  ).number;
                  for (let ln = startLine; ln <= endLine; ln++) {
                    const lineText = update.state.doc.line(ln).text;
                    if (lineText.includes('```') || lineText.includes('~~~')) {
                      touchedFence = true;
                      break;
                    }
                  }
                });
                if (touchedFence) {
                  if (codeLangScanTimerRef.current) {
                    clearTimeout(codeLangScanTimerRef.current);
                  }
                  const targetView = update.view;
                  const scheduleCodeLangReconfigure = () => {
                    codeLangScanTimerRef.current = setTimeout(() => {
                      codeLangScanTimerRef.current = null;
                      void ensureCodeLanguagesLoadedForMarkdown(
                        targetView.state.doc.toString()
                      ).then((loadedNew) => {
                        if (
                          !loadedNew ||
                          viewRef.current !== targetView ||
                          noteIdRef.current !== capturedNoteId
                        ) {
                          return;
                        }
                        if (targetView.composing) {
                          scheduleCodeLangReconfigure();
                          return;
                        }
                        targetView.dispatch({
                          effects: markdownLangCompartmentRef.current.reconfigure(
                            markdown({
                              base: markdownLanguage,
                              codeLanguages: (info) =>
                                resolveCodeMirrorCodeLanguage(info, {
                                  csvHighlightMode: csvHighlightModeRef.current,
                                  csvColorPalette: csvColorPaletteRef.current,
                                }),
                            })
                          ),
                        });
                      });
                    }, 220);
                  };
                  scheduleCodeLangReconfigure();
                }
              }
              if (isSearchOpenRef.current) {
                setDocVersion((v) => v + 1);
              }
            }
            if ((update.docChanged || update.selectionSet) && !isPlainTextRef.current) {
              refreshSlashMenu(update.view);
            }
            if (update.focusChanged) {
              if (!update.view.hasFocus && slashMenuRef.current) {
                setSlashMenu(null);
              }
              onFocusChangeRef.current?.(update.view.hasFocus);
              if (!update.view.hasFocus) {
                flushPendingChange();
                StorageService.saveNoteCursorState(capturedNoteId, {
                  cursorPos: update.state.selection.main.head,
                  scrollTop: update.view.scrollDOM.scrollTop,
                });
              }
            }
            if (update.docChanged && onHistoryChangeRef.current) {
              const canUndo = undoDepth(update.state) > 0;
              const canRedo = redoDepth(update.state) > 0;
              if (
                canUndo !== lastHistoryRef.current.canUndo ||
                canRedo !== lastHistoryRef.current.canRedo
              ) {
                lastHistoryRef.current = { canUndo, canRedo };
                onHistoryChangeRef.current({ canUndo, canRedo });
              }
            }
            if ((update.selectionSet || update.docChanged) && onCursorChangeRef.current) {
              const head = update.state.selection.main.head;
              const lineObj = update.state.doc.lineAt(head);
              onCursorChangeRef.current({
                line: lineObj.number,
                col: head - lineObj.from + 1,
              });
            }
          }),
        ],
      });

      const view = new EditorView({
        state,
        parent: containerRef.current,
      });

      viewRef.current = view;
      noteIdRef.current = noteId;

      if (onCursorChangeRef.current) {
        const head = view.state.selection.main.head;
        const lineObj = view.state.doc.lineAt(head);
        onCursorChangeRef.current({
          line: lineObj.number,
          col: head - lineObj.from + 1,
        });
      }

      let lastObservedHeight = containerRef.current.clientHeight;
      const resizeObserver =
        typeof ResizeObserver !== 'undefined'
          ? new ResizeObserver((entries) => {
              const entry = entries[0];
              if (!entry) return;
              const nextHeight = entry.contentRect.height;
              const shrunkSignificantly = lastObservedHeight - nextHeight > 40;
              lastObservedHeight = nextHeight;

              view.requestMeasure();
              if (shrunkSignificantly && view.hasFocus) {
                requestAnimationFrame(() => {
                  if (viewRef.current !== view || !view.hasFocus) return;
                  view.dispatch({
                    effects: EditorView.scrollIntoView(view.state.selection.main.head, {
                      y: 'nearest',
                      yMargin: 24,
                    }),
                  });
                });
              }
            })
          : null;
      resizeObserver?.observe(containerRef.current);

      // Report initial history state (empty history for newly mounted note)
      lastHistoryRef.current = { canUndo: false, canRedo: false };
      onHistoryChangeRef.current?.({ canUndo: false, canRedo: false });

      // Position cursor according to settings with keyboard collapsed
      requestAnimationFrame(() => {
        if (viewRef.current !== view) return;
        // Auto-collapse empty past daily-note entries (when enabled) and historical entries > 14 days old
        if (isDailyNote) {
          collapseDailySectionsOnOpen(view);
        }

        const todayHeading =
          isDailyNote && openDailyAtTodayRef.current
            ? findTodayDailyHeading(view.state.doc.toString(), settings)
            : undefined;

        if (todayHeading) {
          const targetLineNo = Math.min(
            Math.max(1, todayHeading.lineIndex + 1),
            view.state.doc.lines
          );
          const lineObj = view.state.doc.line(targetLineNo);
          view.dispatch({
            selection: { anchor: lineObj.from },
            effects: EditorView.scrollIntoView(lineObj.from, { y: 'start', yMargin: 16 }),
          });
        } else if (settings.cursorPositionOnOpen === 'remember') {
          const saved = StorageService.getNoteCursorState(noteId);
          if (saved) {
            const clampedPos = Math.min(Math.max(0, saved.cursorPos), view.state.doc.length);
            view.dispatch({ selection: { anchor: clampedPos } });
            view.scrollDOM.scrollTop = Math.max(0, saved.scrollTop);
          }
        } else if (settings.cursorPositionOnOpen === 'top') {
          view.dispatch({ selection: { anchor: 0 } });
          view.scrollDOM.scrollTop = 0;
        } else if (settings.cursorPositionOnOpen === 'end') {
          const len = view.state.doc.length;
          view.dispatch({ selection: { anchor: len } });
          view.scrollDOM.scrollTop = view.scrollDOM.scrollHeight;
        }
        // Note: view.focus() is intentionally removed so file opens with keyboard collapsed!
      });

      if (!isPlainText && (content.includes('```') || content.includes('~~~'))) {
        void ensureCodeLanguagesLoadedForMarkdown(content).then((loadedNew) => {
          if (!loadedNew || viewRef.current !== view || noteIdRef.current !== capturedNoteId) {
            return;
          }
          view.dispatch({
            effects: markdownLangCompartmentRef.current.reconfigure(
              markdown({
                base: markdownLanguage,
                codeLanguages: (info) =>
                  resolveCodeMirrorCodeLanguage(info, {
                    csvHighlightMode: csvHighlightModeRef.current,
                    csvColorPalette: csvColorPaletteRef.current,
                  }),
              })
            ),
          });
        });
      }

      return () => {
        resizeObserver?.disconnect();
        flushPendingChange();
        flushRef.current = null;
        if (codeLangScanTimerRef.current) {
          clearTimeout(codeLangScanTimerRef.current);
          codeLangScanTimerRef.current = null;
        }
        if (scrollRafRef.current !== null) {
          cancelAnimationFrame(scrollRafRef.current);
          scrollRafRef.current = null;
        }
        StorageService.saveNoteCursorState(capturedNoteId, {
          cursorPos: view.state.selection.main.head,
          scrollTop: view.scrollDOM.scrollTop,
        });
        view.destroy();
        viewRef.current = null;
        onFocusChangeRef.current?.(false);
        onLintIssuesChangeRef.current?.([]);
        if (lastHistoryRef.current.canUndo || lastHistoryRef.current.canRedo) {
          lastHistoryRef.current = { canUndo: false, canRedo: false };
          onHistoryChangeRef.current?.({ canUndo: false, canRedo: false });
        }
      };
    }, [noteId, isPlainText]);

    // Helper to fold empty past entries (when enabled) and historical daily sections older than 14 days
    // Always leaves today's date heading, future sections, and the recent 14 days expanded.
    function collapseDailySectionsOnOpen(view: EditorView) {
      const doc = view.state.doc;
      const targets = selectDailySectionsToFold(doc.toString(), settings, {
        collapseEmpty: Boolean(settings.collapseEmptyDailyEntries),
        historicalOlderThanDays: 14,
        minHeadingsForHistoricalFold: 14,
      });
      if (targets.length === 0) return;

      const effects: StateEffect<unknown>[] = [];
      for (const target of targets) {
        const startLineNo = target.startLineIndex + 1;
        const endLineNo = target.endLineIndex + 1;
        if (startLineNo < 1 || endLineNo > doc.lines || endLineNo <= startLineNo) continue;
        const startLine = doc.line(startLineNo);
        const endLine = doc.line(endLineNo);
        if (endLine.to > startLine.to) {
          effects.push(foldEffect.of({ from: startLine.to, to: endLine.to }));
        }
      }

      if (effects.length > 0) {
        view.dispatch({ effects });
      }
    }

    // Handle note content updates from outside (e.g. cloud sync, preview checkbox) when noteId hasn't changed
    useEffect(() => {
      if (content === lastCommittedContentRef.current) return;
      const view = viewRef.current;
      if (!view) return;
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      hasPendingDocChangeRef.current = false;
      lastCommittedContentRef.current = content;
      const currentDoc = view.state.doc.toString();
      if (content !== currentDoc) {
        view.dispatch({
          changes: { from: 0, to: currentDoc.length, insert: content },
        });
        if (!isPlainTextRef.current && (content.includes('```') || content.includes('~~~'))) {
          void ensureCodeLanguagesLoadedForMarkdown(content).then((loadedNew) => {
            if (!loadedNew || viewRef.current !== view) return;
            view.dispatch({
              effects: markdownLangCompartmentRef.current.reconfigure(
                markdown({
                  base: markdownLanguage,
                  codeLanguages: (info) =>
                    resolveCodeMirrorCodeLanguage(info, {
                      csvHighlightMode: csvHighlightModeRef.current,
                      csvColorPalette: csvColorPaletteRef.current,
                    }),
                })
              ),
            });
          });
        }
      }
    }, [content]);

    useEffect(() => {
      const view = viewRef.current;
      if (!view || isPlainTextRef.current) return;
      view.dispatch({
        effects: markdownLangCompartmentRef.current.reconfigure(
          markdown({
            base: markdownLanguage,
            codeLanguages: (info) =>
              resolveCodeMirrorCodeLanguage(info, {
                csvHighlightMode,
                csvColorPalette,
              }),
          })
        ),
      });
    }, [csvHighlightMode, csvColorPalette]);

    // Scroll to today's heading if Daily Notes tab activates while the editor stays mounted
    const prevOpenDailyAtTodayRef = useRef(openDailyAtToday);
    useEffect(() => {
      const wasOpen = prevOpenDailyAtTodayRef.current;
      prevOpenDailyAtTodayRef.current = openDailyAtToday;
      if (!openDailyAtToday || wasOpen || !isDailyNote) return;
      const view = viewRef.current;
      if (!view) return;
      const rafId = requestAnimationFrame(() => {
        const todayHeading = findTodayDailyHeading(view.state.doc.toString(), settings);
        if (!todayHeading) return;
        const targetLineNo = Math.min(
          Math.max(1, todayHeading.lineIndex + 1),
          view.state.doc.lines
        );
        const lineObj = view.state.doc.line(targetLineNo);
        view.dispatch({
          selection: { anchor: lineObj.from },
          effects: EditorView.scrollIntoView(lineObj.from, { y: 'start', yMargin: 16 }),
        });
      });
      return () => cancelAnimationFrame(rafId);
    }, [openDailyAtToday, isDailyNote]);

    // Reconfigure theme and styling when settings/theme changes without resetting history
    useEffect(() => {
      const view = viewRef.current;
      if (!view || !themeCompartmentRef.current || !highlightCompartmentRef.current) return;

      view.dispatch({
        effects: [
          themeCompartmentRef.current.reconfigure(
            createEditorTheme(theme, settings.fontSize, settings.fontFamily)
          ),
          highlightCompartmentRef.current.reconfigure(
            isPlainText ? [] : createMarkdownHighlightStyle(theme)
          ),
        ],
      });

      // Request immediate line height and geometry recalculation for updated font size
      view.requestMeasure();
      requestAnimationFrame(() => {
        view.requestMeasure();
      });
    }, [theme, settings.fontSize, settings.fontFamily, isPlainText]);

    // Reconfigure markdownlint dynamically when settings toggle or indent width changes
    const prevLintConfigRef = useRef<{
      enabled: boolean;
      indent: AppSettings['indentSpaces'];
    } | null>(null);
    useEffect(() => {
      const view = viewRef.current;
      if (!view || !lintCompartmentRef.current) return;
      const enabled = !isPlainText && settings.enableMarkdownLint !== false;
      const prev = prevLintConfigRef.current;
      prevLintConfigRef.current = { enabled, indent: settings.indentSpaces };
      if (!prev) {
        return;
      }
      view.dispatch({
        effects: lintCompartmentRef.current.reconfigure(createMarkdownLinterExtension(enabled)),
      });
      if (!enabled) {
        onLintIssuesChangeRef.current?.([]);
      } else {
        forceLinting(view);
      }
    }, [settings.enableMarkdownLint, settings.indentSpaces, isPlainText]);

    // Reconfigure daily reminder token highlights & heading progress widgets when settings or note mode change
    useEffect(() => {
      const view = viewRef.current;
      if (!view || !dailyReminderCompartmentRef.current || !dailyProgressCompartmentRef.current)
        return;
      view.dispatch({
        effects: [
          dailyReminderCompartmentRef.current.reconfigure(
            createDailyReminderExtension(isDailyNote && !isPlainText, settings.dailyNotesDateFormat)
          ),
          dailyProgressCompartmentRef.current.reconfigure(
            createDailyHeadingProgressExtension(isDailyNote && !isPlainText, settingsRef)
          ),
        ],
      });
    }, [isDailyNote, isPlainText, settings.dailyNotesDateFormat, settings.rolloverLookbackDays]);

    // Reset session-ignored spelling words and active popover when switching notes
    useEffect(() => {
      setIgnoredWords([]);
      setSpellPopover(null);
    }, [noteId]);

    // Reconfigure built-in offline spell check, native spellcheck suppression, and word dictionaries
    useEffect(() => {
      const view = viewRef.current;
      if (
        !view ||
        !spellcheckCompartmentRef.current ||
        !mobileKeyboardCompartmentRef.current ||
        !proseStabilizerCompartmentRef.current
      ) {
        return;
      }
      if (!spellCheckEnabled) {
        setSpellPopover(null);
      }
      view.dispatch({
        effects: [
          mobileKeyboardCompartmentRef.current.reconfigure(
            createMobileKeyboardExtension({ nativeSpellcheck: !spellCheckEnabled })
          ),
          proseStabilizerCompartmentRef.current.reconfigure(
            spellCheckEnabled ? [] : proseSpellcheckStabilizerPlugin
          ),
          spellcheckCompartmentRef.current.reconfigure(
            createEditorSpellcheckExtension({
              enabled: spellCheckEnabled,
              mode: isPlainText ? 'plain' : 'markdown',
              customWords: customWordSet,
              ignoredWords: ignoredWordSet,
            })
          ),
        ],
      });
    }, [spellCheckEnabled, isPlainText, customWordSet, ignoredWordSet]);

    useEffect(() => {
      if (!onRegisterBackHandler) return;
      const hasLayer =
        Boolean(slashMenu) || Boolean(spellPopover) || Boolean(inlineCheckboxMenu) || isSearchOpen;
      if (!hasLayer) {
        onRegisterBackHandler(null);
        return;
      }
      onRegisterBackHandler(() => {
        if (slashMenu) {
          setSlashMenu(null);
          viewRef.current?.focus();
          return true;
        }
        if (spellPopover) {
          setSpellPopover(null);
          viewRef.current?.focus();
          return true;
        }
        if (inlineCheckboxMenu) {
          setInlineCheckboxMenu(null);
          viewRef.current?.focus();
          return true;
        }
        if (isSearchOpen) {
          setIsSearchOpen(false);
          viewRef.current?.focus();
          return true;
        }
        return false;
      });
      return () => onRegisterBackHandler(null);
    }, [slashMenu, spellPopover, inlineCheckboxMenu, isSearchOpen, onRegisterBackHandler]);

    const effectiveFontSize = getEffectiveFontSize(settings.fontSize);

    return (
      <div className="relative w-full h-full flex-1 min-h-0 overflow-hidden flex flex-col">
        <EditorSearchBar
          isOpen={isSearchOpen}
          viewRef={viewRef}
          docVersion={docVersion}
          theme={theme}
          initialShowReplace={searchShowReplace}
          onClose={() => setIsSearchOpen(false)}
        />
        <div
          ref={containerRef}
          style={
            {
              fontSize: `${effectiveFontSize}px`,
              '--app-document-font-size': `${effectiveFontSize}px`,
              '--app-editor-font-size': `${effectiveFontSize}px`,
              '--lint-tooltip-bg': theme.bgElevated,
              '--lint-tooltip-border': theme.border,
              '--lint-tooltip-text': theme.textPrimary,
              '--lint-action-bg': theme.accentTonal,
              '--lint-action-text': theme.accent,
            } as React.CSSProperties
          }
          className="cm-markdown-editor-instance w-full h-full flex-1 min-h-0 overflow-hidden select-text"
        />
        <CheckboxStatusMenu
          isOpen={Boolean(inlineCheckboxMenu)}
          anchorRect={inlineCheckboxMenu?.anchorRect ?? null}
          currentMarker={inlineCheckboxMenu?.currentMarker ?? null}
          currentAdmonition={inlineCheckboxMenu?.currentAdmonition ?? null}
          theme={theme}
          onSelect={(marker) => {
            const view = viewRef.current;
            if (!view || !inlineCheckboxMenu) return;
            const targetLineNo = inlineCheckboxMenu.lineIndex + 1;
            if (targetLineNo < 1 || targetLineNo > view.state.doc.lines) return;
            const line = view.state.doc.line(targetLineNo);
            const transformed = setCheckboxStateTransform(line.text, marker);
            const changed = transformed.newText !== line.text;
            view.dispatch({
              changes: { from: line.from, to: line.to, insert: transformed.newText },
            });
            if (marker === '<' && changed) {
              onScheduledLinesAppliedRef.current?.(
                [inlineCheckboxMenu.lineIndex],
                view.state.doc.toString()
              );
            }
            view.focus();
          }}
          onSelectAdmonition={(symbol) => {
            const view = viewRef.current;
            if (!view || !inlineCheckboxMenu) return;
            const targetLineNo = inlineCheckboxMenu.lineIndex + 1;
            if (targetLineNo < 1 || targetLineNo > view.state.doc.lines) return;
            const line = view.state.doc.line(targetLineNo);
            const transformed = toggleAdmonitionTransform(line.text, symbol);
            view.dispatch({
              changes: { from: line.from, to: line.to, insert: transformed.newText },
            });
            view.focus();
          }}
          onClose={() => setInlineCheckboxMenu(null)}
        />
        <SpellCheckPopover
          popover={spellPopover}
          theme={theme}
          canAddToDictionary={Boolean(onAddDictionaryWord)}
          onReplace={(replacement) => {
            const view = viewRef.current;
            const active = spellPopover;
            setSpellPopover(null);
            if (!view || !active) return;
            if (active.from >= 0 && active.to <= view.state.doc.length) {
              const currentSlice = view.state.doc.sliceString(active.from, active.to);
              if (currentSlice === active.word) {
                view.dispatch({
                  changes: { from: active.from, to: active.to, insert: replacement },
                  selection: { anchor: active.from + replacement.length },
                });
              }
            }
            view.focus();
          }}
          onAddToDictionary={(word) => {
            setSpellPopover(null);
            onAddDictionaryWord?.(word);
            viewRef.current?.focus();
          }}
          onIgnoreWord={(word) => {
            const normalized = normalizeSpellDictionaryWord(word);
            setSpellPopover(null);
            if (normalized) {
              setIgnoredWords((prev) =>
                prev.some((w) => w.toLowerCase() === normalized.toLowerCase())
                  ? prev
                  : [...prev, normalized]
              );
            }
            viewRef.current?.focus();
          }}
          onClose={() => setSpellPopover(null)}
        />
        {slashMenu && !isPlainText && (
          <SlashCommandMenu
            items={slashMenu.items}
            selectedIndex={slashMenu.selectedIndex}
            position={slashMenu.position}
            theme={theme}
            isDesktop={isDesktop}
            onSelect={executeSlashCommand}
            onHoverIndex={(idx) =>
              setSlashMenu((prev) => (prev ? { ...prev, selectedIndex: idx } : null))
            }
            onClose={() => setSlashMenu(null)}
          />
        )}
      </div>
    );
  }
);

CodeMirrorMarkdown.displayName = 'CodeMirrorMarkdown';
