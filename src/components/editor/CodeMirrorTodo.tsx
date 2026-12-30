import React, {
  useEffect,
  useMemo,
  useRef,
  useImperativeHandle,
  forwardRef,
  useState,
} from 'react';
import { EditorView } from '@codemirror/view';
import { EditorState, Compartment } from '@codemirror/state';
import { search } from '@codemirror/search';
import {
  history,
  undo as cmUndo,
  redo as cmRedo,
  undoDepth,
  redoDepth,
  moveLineUp as cmMoveLineUp,
  moveLineDown as cmMoveLineDown,
} from '@codemirror/commands';
import {
  ThemeDefinition,
  AppSettings,
  TodoSortFactor,
  TodoSortDirection,
  ToastOptions,
  getEffectiveFontSize,
} from '../../types';
import { createEditorTheme, createMobileKeyboardExtension } from './codemirrorTheme';
import {
  todoTxtHighlighter,
  createTodoLineFilterExtension,
  createTodoArchiveModeExtension,
  createTodoSelectModeExtension,
  createTodoTaskCheckboxExtension,
  TodoConcealPredicate,
} from './todoPlugin';
import {
  bulkAddTagOnTodoLines,
  bulkCancelTodoLines,
  bulkCompleteTodoLines,
  bulkDeleteTodoLines,
  bulkSetDateTagOnTodoLines,
  bulkSetPriorityOnTodoLines,
  extractSelectedTodoRawLines,
} from '../../utils/todoBulkTriage';
import { isHiddenTodoLine } from '../../utils/todoHidden';
import { getLocalTodayString } from '../../utils/dateFormatter';
import { EditorSearchBar } from './EditorSearchBar';
import {
  createTodoKeymap,
  deleteTodoTaskLine,
  ensureAllTodoCreationDatesOnView,
  insertTodoCreationDateOnView,
  insertTodoTagOnView,
  quickAddTodoTaskOnView,
  setTodoDateTagOnView,
  setTodoPriorityOnView,
  setTodoRecurrenceOnView,
  sortTodoTasksOnView,
  toggleTodoCancelledOnView,
  toggleTodoDoneOnView,
  toggleTodoHiddenOnView,
  toggleTodoTaskAtLine,
} from './todoEditorCommands';
import { createEditorSpellcheckExtension, findClickedSpellError } from './spellcheckExtension';
import { SpellCheckPopover, SpellCheckPopoverState } from './SpellCheckPopover';
import { buildLowercaseWordSet, normalizeSpellDictionaryWord } from '../../utils/offlineSpellcheck';
import {
  getLoadedOfflineSpellEngine,
  loadOfflineSpellEngine,
} from '../../utils/spellDictionaryLoader';

export interface CodeMirrorTodoHandle {
  undo: () => void;
  redo: () => void;
  canUndo: () => boolean;
  canRedo: () => boolean;
  moveLineUp: () => void;
  moveLineDown: () => void;
  toggleDone: () => void;
  toggleCancelled: () => void;
  deleteTask: () => void;
  setPriority: (letter: string) => void;
  insertCreationDate: () => void;
  setDueDate: (dateVal: string) => void;
  setThresholdDate: (dateVal: string) => void;
  setRecurrence: (pattern: string) => void;
  toggleHidden: () => void;
  insertTag: (prefix: '+' | '@', name?: string) => void;
  sortTasks: (factor: TodoSortFactor, direction?: TodoSortDirection) => void;
  quickAddTask: (text: string, priority?: string) => void;
  ensureCreationDatesOnAllLines: () => void;
  bulkComplete: (lineNumbers: number[]) => { changedCount: number; spawnedCount: number };
  bulkCancel: (lineNumbers: number[]) => { changedCount: number };
  bulkSetPriority: (lineNumbers: number[], letter: string) => { changedCount: number };
  bulkSetDueDate: (lineNumbers: number[], dateVal: string) => { changedCount: number };
  bulkSetThresholdDate: (lineNumbers: number[], dateVal: string) => { changedCount: number };
  bulkAddTag: (
    lineNumbers: number[],
    prefix: '+' | '@',
    name: string
  ) => { changedCount: number; skippedCount: number };
  bulkDelete: (lineNumbers: number[]) => { deletedCount: number };
  getSelectedRawLines: (lineNumbers: number[]) => string[];
  getActiveOrSelectedRawLines: () => string[];
  openFind: (withReplace?: boolean) => void;
  toggleFind: (withReplace?: boolean) => void;
  scrollToLine: (lineIndex: number, options?: { focus?: boolean }) => void;
  focus: () => void;
  hasFocus: () => boolean;
}

interface CodeMirrorTodoProps {
  content: string;
  noteId: string;
  theme: ThemeDefinition;
  settings: AppSettings;
  concealPredicate?: TodoConcealPredicate | null;
  filterVersion?: string;
  isDoneArchive?: boolean;
  isSelectMode?: boolean;
  selectedLineNumbers?: number[];
  onToggleSelectLine?: (lineNumber: number) => void;
  onRestoreTaskToTodo?: (lineIndex: number, rawLine: string) => void;
  onAutoArchiveTask?: (
    completedLine: string,
    previousTodoContent: string,
    spawnedRecurring: boolean
  ) => void;
  onTagFilterClick?: (kind: 'project' | 'context', name: string) => void;
  onNotify?: (msg: string, options?: ToastOptions) => void;
  onChange: (newContent: string) => void;
  onHistoryChange?: (status: { canUndo: boolean; canRedo: boolean }) => void;
  onCursorChange?: (pos: { line: number; col: number }) => void;
  onFocusChange?: (isFocused: boolean) => void;
  onRegisterBackHandler?: (handler: (() => boolean) | null) => void;
  onAddDictionaryWord?: (word: string) => void;
}

export const CodeMirrorTodo = forwardRef<CodeMirrorTodoHandle, CodeMirrorTodoProps>(
  (
    {
      content,
      noteId,
      theme,
      settings,
      concealPredicate,
      filterVersion,
      isDoneArchive = false,
      isSelectMode = false,
      selectedLineNumbers = [],
      onToggleSelectLine,
      onRestoreTaskToTodo,
      onAutoArchiveTask,
      onTagFilterClick,
      onNotify,
      onChange,
      onHistoryChange,
      onCursorChange,
      onFocusChange,
      onRegisterBackHandler,
      onAddDictionaryWord,
    },
    ref
  ) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const viewRef = useRef<EditorView | null>(null);
    const onChangeRef = useRef(onChange);
    onChangeRef.current = onChange;
    const onHistoryChangeRef = useRef(onHistoryChange);
    onHistoryChangeRef.current = onHistoryChange;
    const onCursorChangeRef = useRef(onCursorChange);
    onCursorChangeRef.current = onCursorChange;
    const onFocusChangeRef = useRef(onFocusChange);
    onFocusChangeRef.current = onFocusChange;
    const onToggleSelectLineRef = useRef(onToggleSelectLine);
    onToggleSelectLineRef.current = onToggleSelectLine;
    const isSelectModeRef = useRef(isSelectMode);
    isSelectModeRef.current = isSelectMode;
    const selectedLineNumbersRef = useRef(selectedLineNumbers);
    selectedLineNumbersRef.current = selectedLineNumbers;
    const isDoneArchiveRef = useRef(isDoneArchive);
    isDoneArchiveRef.current = isDoneArchive;
    const onRestoreTaskToTodoRef = useRef(onRestoreTaskToTodo);
    onRestoreTaskToTodoRef.current = onRestoreTaskToTodo;
    const onAutoArchiveTaskRef = useRef(onAutoArchiveTask);
    onAutoArchiveTaskRef.current = onAutoArchiveTask;
    const onTagFilterClickRef = useRef(onTagFilterClick);
    onTagFilterClickRef.current = onTagFilterClick;
    const onNotifyRef = useRef(onNotify);
    onNotifyRef.current = onNotify;
    const todoCompletionBehaviorRef = useRef(settings.todoCompletionBehavior ?? 'in-place');
    todoCompletionBehaviorRef.current = settings.todoCompletionBehavior ?? 'in-place';
    const pointerDownUnfocusedTagRef = useRef(false);
    const concealPredicateRef = useRef<TodoConcealPredicate | null>(
      concealPredicate !== undefined
        ? concealPredicate
        : !settings.showHiddenTasks
          ? isHiddenTodoLine
          : null
    );
    concealPredicateRef.current =
      concealPredicate !== undefined
        ? concealPredicate
        : !settings.showHiddenTasks
          ? isHiddenTodoLine
          : null;

    const [isSearchOpen, setIsSearchOpen] = useState(false);
    const isSearchOpenRef = useRef(isSearchOpen);
    isSearchOpenRef.current = isSearchOpen;
    const [searchShowReplace, setSearchShowReplace] = useState(false);
    const [docVersion, setDocVersion] = useState(0);
    const [ignoredWords, setIgnoredWords] = useState<string[]>([]);
    const [spellPopover, setSpellPopover] = useState<SpellCheckPopoverState | null>(null);
    const spellPopoverRef = useRef<SpellCheckPopoverState | null>(null);
    spellPopoverRef.current = spellPopover;
    const wrapperRef = useRef<HTMLDivElement>(null);

    const spellCheckEnabled =
      settings.enableSpellCheck !== false &&
      settings.spellCheckTodoTitles !== false &&
      !isDoneArchive &&
      !isSelectMode;
    const spellCheckEnabledRef = useRef(spellCheckEnabled);
    spellCheckEnabledRef.current = spellCheckEnabled;

    const customWordSet = useMemo(
      () => buildLowercaseWordSet(settings.customSpellDictionary),
      [settings.customSpellDictionary]
    );
    const customWordSetRef = useRef(customWordSet);
    customWordSetRef.current = customWordSet;

    const ignoredWordSet = useMemo(() => buildLowercaseWordSet(ignoredWords), [ignoredWords]);
    const ignoredWordSetRef = useRef(ignoredWordSet);
    ignoredWordSetRef.current = ignoredWordSet;

    const lastHistoryRef = useRef<{ canUndo: boolean; canRedo: boolean }>({
      canUndo: false,
      canRedo: false,
    });
    const lastCommittedContentRef = useRef<string>(content);

    const themeCompartmentRef = useRef(new Compartment());
    const hiddenFilterCompartmentRef = useRef(new Compartment());
    const archiveModeCompartmentRef = useRef(new Compartment());
    const selectModeCompartmentRef = useRef(new Compartment());
    const mobileKeyboardCompartmentRef = useRef(new Compartment());
    const spellcheckCompartmentRef = useRef(new Compartment());
    const todayStr = getLocalTodayString();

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
      toggleDone: () => {
        const view = viewRef.current;
        if (view) {
          toggleTodoDoneOnView(view, {
            isDoneArchive: isDoneArchiveRef.current,
            onRestoreTaskToTodo: onRestoreTaskToTodoRef.current,
          });
        }
      },
      toggleCancelled: () => {
        const view = viewRef.current;
        if (view) {
          toggleTodoCancelledOnView(view, {
            isDoneArchive: isDoneArchiveRef.current,
            onRestoreTaskToTodo: onRestoreTaskToTodoRef.current,
          });
        }
      },
      deleteTask: () => {
        const view = viewRef.current;
        if (view) deleteTodoTaskLine(view, concealPredicateRef.current);
      },
      setPriority: (letter: string) => {
        const view = viewRef.current;
        if (view) setTodoPriorityOnView(view, letter, todayStr);
      },
      insertCreationDate: () => {
        const view = viewRef.current;
        if (view) insertTodoCreationDateOnView(view, todayStr);
      },
      setDueDate: (dateVal: string) => {
        const view = viewRef.current;
        if (view) setTodoDateTagOnView(view, 'due', dateVal);
      },
      setThresholdDate: (dateVal: string) => {
        const view = viewRef.current;
        if (view) setTodoDateTagOnView(view, 't', dateVal);
      },
      setRecurrence: (pattern: string) => {
        const view = viewRef.current;
        if (view) setTodoRecurrenceOnView(view, pattern);
      },
      toggleHidden: () => {
        const view = viewRef.current;
        if (view) toggleTodoHiddenOnView(view, Boolean(settings.showHiddenTasks));
      },
      insertTag: (tagPrefix: '+' | '@', name: string = '') => {
        const view = viewRef.current;
        if (view) insertTodoTagOnView(view, tagPrefix, name);
      },
      sortTasks: (factor: TodoSortFactor, direction: TodoSortDirection = 'asc') => {
        const view = viewRef.current;
        if (view) sortTodoTasksOnView(view, factor, direction, isDoneArchiveRef.current);
      },
      quickAddTask: (text: string, priority?: string) => {
        const view = viewRef.current;
        if (view) quickAddTodoTaskOnView(view, text, todayStr, priority);
      },
      ensureCreationDatesOnAllLines: () => {
        const view = viewRef.current;
        if (view) ensureAllTodoCreationDatesOnView(view, todayStr, isDoneArchiveRef.current);
      },
      bulkComplete: (lineNumbers: number[]) => {
        const view = viewRef.current;
        if (!view) return { changedCount: 0, spawnedCount: 0 };
        const docText = view.state.doc.toString();
        const res = bulkCompleteTodoLines(docText, lineNumbers, getLocalTodayString());
        if (res.changedCount > 0 && res.updatedContent !== docText) {
          view.dispatch({
            changes: { from: 0, to: view.state.doc.length, insert: res.updatedContent },
          });
        }
        return { changedCount: res.changedCount, spawnedCount: res.spawnedCount };
      },
      bulkCancel: (lineNumbers: number[]) => {
        const view = viewRef.current;
        if (!view) return { changedCount: 0 };
        const docText = view.state.doc.toString();
        const res = bulkCancelTodoLines(docText, lineNumbers, getLocalTodayString());
        if (res.changedCount > 0 && res.updatedContent !== docText) {
          view.dispatch({
            changes: { from: 0, to: view.state.doc.length, insert: res.updatedContent },
          });
        }
        return { changedCount: res.changedCount };
      },
      bulkSetPriority: (lineNumbers: number[], letter: string) => {
        const view = viewRef.current;
        if (!view) return { changedCount: 0 };
        const docText = view.state.doc.toString();
        const res = bulkSetPriorityOnTodoLines(docText, lineNumbers, letter, getLocalTodayString());
        if (res.changedCount > 0 && res.updatedContent !== docText) {
          view.dispatch({
            changes: { from: 0, to: view.state.doc.length, insert: res.updatedContent },
          });
        }
        return { changedCount: res.changedCount };
      },
      bulkSetDueDate: (lineNumbers: number[], dateVal: string) => {
        const view = viewRef.current;
        if (!view) return { changedCount: 0 };
        const docText = view.state.doc.toString();
        const res = bulkSetDateTagOnTodoLines(docText, lineNumbers, 'due', dateVal);
        if (res.changedCount > 0 && res.updatedContent !== docText) {
          view.dispatch({
            changes: { from: 0, to: view.state.doc.length, insert: res.updatedContent },
          });
        }
        return { changedCount: res.changedCount };
      },
      bulkSetThresholdDate: (lineNumbers: number[], dateVal: string) => {
        const view = viewRef.current;
        if (!view) return { changedCount: 0 };
        const docText = view.state.doc.toString();
        const res = bulkSetDateTagOnTodoLines(docText, lineNumbers, 't', dateVal);
        if (res.changedCount > 0 && res.updatedContent !== docText) {
          view.dispatch({
            changes: { from: 0, to: view.state.doc.length, insert: res.updatedContent },
          });
        }
        return { changedCount: res.changedCount };
      },
      bulkAddTag: (lineNumbers: number[], prefix: '+' | '@', name: string) => {
        const view = viewRef.current;
        if (!view) return { changedCount: 0, skippedCount: 0 };
        const docText = view.state.doc.toString();
        const res = bulkAddTagOnTodoLines(docText, lineNumbers, prefix, name);
        if (res.changedCount > 0 && res.updatedContent !== docText) {
          view.dispatch({
            changes: { from: 0, to: view.state.doc.length, insert: res.updatedContent },
          });
        }
        return { changedCount: res.changedCount, skippedCount: res.skippedCount };
      },
      bulkDelete: (lineNumbers: number[]) => {
        const view = viewRef.current;
        if (!view) return { deletedCount: 0 };
        const docText = view.state.doc.toString();
        const res = bulkDeleteTodoLines(docText, lineNumbers);
        if (res.deletedCount > 0 && res.updatedContent !== docText) {
          view.dispatch({
            changes: { from: 0, to: view.state.doc.length, insert: res.updatedContent },
          });
        }
        return { deletedCount: res.deletedCount };
      },
      getSelectedRawLines: (lineNumbers: number[]) => {
        const docText = viewRef.current ? viewRef.current.state.doc.toString() : content;
        return extractSelectedTodoRawLines(docText, lineNumbers);
      },
      getActiveOrSelectedRawLines: () => {
        const view = viewRef.current;
        if (!view) return [];
        const { doc, selection } = view.state;
        const main = selection.main;
        if (main.empty) {
          const lineText = doc.lineAt(main.head).text;
          return lineText.trim() ? [lineText] : [];
        }
        const startLine = doc.lineAt(main.from).number;
        const endOffset =
          main.to > main.from && doc.lineAt(main.to).from === main.to ? main.to - 1 : main.to;
        const endLine = doc.lineAt(endOffset).number;
        const lines: string[] = [];
        for (let lineNo = startLine; lineNo <= endLine; lineNo++) {
          const lineText = doc.line(lineNo).text;
          if (lineText.trim()) {
            lines.push(lineText);
          }
        }
        return lines;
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
      scrollToLine: (lineIndex: number, options?: { focus?: boolean }) => {
        const view = viewRef.current;
        if (!view) return;
        const targetLineNo = Math.min(Math.max(1, lineIndex + 1), view.state.doc.lines);
        const lineObj = view.state.doc.line(targetLineNo);
        view.dispatch({
          selection: { anchor: lineObj.from },
          effects: EditorView.scrollIntoView(lineObj.from, { y: 'start', yMargin: 16 }),
        });
        if (options?.focus !== false) {
          view.focus();
        }
      },
      focus: () => {
        viewRef.current?.focus();
      },
      hasFocus: () => Boolean(viewRef.current?.hasFocus),
    }));

    // Initialize CodeMirror instance for Todo.txt
    useEffect(() => {
      if (!containerRef.current) return;

      themeCompartmentRef.current = new Compartment();
      hiddenFilterCompartmentRef.current = new Compartment();
      archiveModeCompartmentRef.current = new Compartment();
      selectModeCompartmentRef.current = new Compartment();
      mobileKeyboardCompartmentRef.current = new Compartment();
      spellcheckCompartmentRef.current = new Compartment();

      const indentStr =
        settings.indentSpaces === 'tab'
          ? '\t'
          : ' '.repeat(typeof settings.indentSpaces === 'number' ? settings.indentSpaces : 2);

      const customKeymap = createTodoKeymap({
        indentStr,
        isDoneArchive: () => isDoneArchiveRef.current,
        onOpenSearch: (withReplace) => {
          setSearchShowReplace(withReplace);
          setIsSearchOpen(true);
          setDocVersion((v) => v + 1);
        },
        onToggleDone: (view) =>
          toggleTodoDoneOnView(view, {
            isDoneArchive: isDoneArchiveRef.current,
            onRestoreTaskToTodo: onRestoreTaskToTodoRef.current,
          }),
      });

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
          todoTxtHighlighter,
          spellcheckCompartmentRef.current.of(
            createEditorSpellcheckExtension({
              enabled: spellCheckEnabledRef.current,
              mode: 'todo',
              customWords: customWordSetRef.current,
              ignoredWords: ignoredWordSetRef.current,
            })
          ),
          archiveModeCompartmentRef.current.of(
            createTodoArchiveModeExtension(isDoneArchiveRef.current)
          ),
          hiddenFilterCompartmentRef.current.of(
            createTodoLineFilterExtension(concealPredicateRef.current)
          ),
          selectModeCompartmentRef.current.of(
            createTodoSelectModeExtension({
              enabled: isSelectModeRef.current,
              selectedLines: new Set(selectedLineNumbersRef.current),
              onToggleLine: (lineNumber) => onToggleSelectLineRef.current?.(lineNumber),
            })
          ),
          createTodoTaskCheckboxExtension({
            onToggleTask: (view, lineNumber) => {
              toggleTodoTaskAtLine(view, lineNumber, {
                isSelectMode: isSelectModeRef.current,
                isDoneArchive: isDoneArchiveRef.current,
                completionBehavior: todoCompletionBehaviorRef.current,
                isCurrentView: () => viewRef.current === view,
                getActiveView: () => viewRef.current,
                onRestoreTaskToTodo: onRestoreTaskToTodoRef.current,
                onAutoArchiveTask: onAutoArchiveTaskRef.current,
                onNotify: onNotifyRef.current,
                onFallbackChange: (nextDoc) => onChangeRef.current(nextDoc),
              });
            },
          }),
          EditorView.domEventHandlers({
            mousedown(event, view) {
              if (
                isDoneArchiveRef.current ||
                isSelectModeRef.current ||
                !onTagFilterClickRef.current
              ) {
                pointerDownUnfocusedTagRef.current = false;
                return false;
              }
              const target = event.target as HTMLElement | null;
              const tagEl = target?.closest?.(
                '[data-todo-project], [data-todo-context]'
              ) as HTMLElement | null;
              if (!tagEl) {
                pointerDownUnfocusedTagRef.current = false;
                return false;
              }
              const unfocused = !view.hasFocus;
              pointerDownUnfocusedTagRef.current = unfocused;
              if (unfocused) {
                event.preventDefault();
                event.stopPropagation();
                return true;
              }
              return false;
            },
            click(event, view) {
              if (
                !isDoneArchiveRef.current &&
                !isSelectModeRef.current &&
                onTagFilterClickRef.current
              ) {
                const target = event.target as HTMLElement | null;
                const tagEl = target?.closest?.(
                  '[data-todo-project], [data-todo-context]'
                ) as HTMLElement | null;
                if (tagEl && (pointerDownUnfocusedTagRef.current || !view.hasFocus)) {
                  const project = tagEl.getAttribute('data-todo-project');
                  const context = tagEl.getAttribute('data-todo-context');
                  if (project) {
                    event.preventDefault();
                    event.stopPropagation();
                    onTagFilterClickRef.current('project', project);
                    return true;
                  }
                  if (context) {
                    event.preventDefault();
                    event.stopPropagation();
                    onTagFilterClickRef.current('context', context);
                    return true;
                  }
                }
              }

              if (spellCheckEnabledRef.current && view.state.selection.main.empty) {
                const hit = findClickedSpellError(view, event.target);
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
          }),
          themeCompartmentRef.current.of(createEditorTheme(theme, settings.fontSize, 'monospace')),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) {
              if (spellPopoverRef.current) {
                setSpellPopover(null);
              }
              const nextDoc = update.state.doc.toString();
              lastCommittedContentRef.current = nextDoc;
              onChangeRef.current(nextDoc);
              if (isSearchOpenRef.current) {
                setDocVersion((v) => v + 1);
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
            if (update.focusChanged) {
              onFocusChangeRef.current?.(update.view.hasFocus);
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
      lastCommittedContentRef.current = content;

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

      // Report initial history state
      lastHistoryRef.current = { canUndo: false, canRedo: false };
      onHistoryChangeRef.current?.({ canUndo: false, canRedo: false });

      // Position cursor according to settings with keyboard collapsed
      requestAnimationFrame(() => {
        const pred = concealPredicateRef.current;
        if (settings.cursorPositionOnOpen === 'top') {
          let anchor = 0;
          if (pred) {
            for (let i = 1; i <= view.state.doc.lines; i++) {
              const l = view.state.doc.line(i);
              if (!pred(l.text)) {
                anchor = l.from;
                break;
              }
            }
          }
          view.dispatch({ selection: { anchor } });
          view.scrollDOM.scrollTop = 0;
        } else if (settings.cursorPositionOnOpen === 'end') {
          let anchor = view.state.doc.length;
          if (pred) {
            for (let i = view.state.doc.lines; i >= 1; i--) {
              const l = view.state.doc.line(i);
              if (!pred(l.text)) {
                anchor = l.to;
                break;
              }
            }
          }
          view.dispatch({ selection: { anchor } });
          view.scrollDOM.scrollTop = view.scrollDOM.scrollHeight;
        }
        // Note: view.focus() is intentionally removed so file opens with keyboard collapsed!
      });

      return () => {
        resizeObserver?.disconnect();
        view.destroy();
        viewRef.current = null;
        onFocusChangeRef.current?.(false);
        if (lastHistoryRef.current.canUndo || lastHistoryRef.current.canRedo) {
          lastHistoryRef.current = { canUndo: false, canRedo: false };
          onHistoryChangeRef.current?.({ canUndo: false, canRedo: false });
        }
      };
    }, [noteId]);

    // Handle external content changes
    useEffect(() => {
      if (content === lastCommittedContentRef.current) return;
      const view = viewRef.current;
      if (!view) return;
      lastCommittedContentRef.current = content;
      const currentDoc = view.state.doc.toString();
      if (content !== currentDoc) {
        view.dispatch({
          changes: { from: 0, to: currentDoc.length, insert: content },
        });
      }
    }, [content]);

    // Reconfigure theme dynamically
    useEffect(() => {
      const view = viewRef.current;
      if (!view || !themeCompartmentRef.current) return;

      view.dispatch({
        effects: themeCompartmentRef.current.reconfigure(
          createEditorTheme(theme, settings.fontSize, 'monospace')
        ),
      });

      // Request immediate line height and geometry recalculation for updated font size
      view.requestMeasure();
      requestAnimationFrame(() => {
        view.requestMeasure();
      });
    }, [theme, settings.fontSize]);

    // Reconfigure line visibility filter dynamically (hidden h:1 + future t: + TodoFilterDropdown)
    useEffect(() => {
      const view = viewRef.current;
      if (!view || !hiddenFilterCompartmentRef.current) return;

      const pred = concealPredicateRef.current;
      const currentLine = view.state.doc.lineAt(view.state.selection.main.head);
      let nextAnchor: number | null = null;

      if (pred && pred(currentLine.text)) {
        for (let i = currentLine.number + 1; i <= view.state.doc.lines; i++) {
          const l = view.state.doc.line(i);
          if (!pred(l.text)) {
            nextAnchor = l.from;
            break;
          }
        }
        if (nextAnchor === null) {
          for (let i = currentLine.number - 1; i >= 1; i--) {
            const l = view.state.doc.line(i);
            if (!pred(l.text)) {
              nextAnchor = l.to;
              break;
            }
          }
        }
      }

      view.dispatch({
        effects: hiddenFilterCompartmentRef.current.reconfigure(
          createTodoLineFilterExtension(pred)
        ),
        ...(nextAnchor !== null ? { selection: { anchor: nextAnchor } } : {}),
      });
      view.requestMeasure();
    }, [
      settings.showHiddenTasks,
      settings.hideFutureThresholdTasks,
      settings.hideSomedayZTasks,
      concealPredicate,
      filterVersion,
    ]);

    // Reconfigure archive-mode decoration behavior (done.txt vs todo.txt)
    useEffect(() => {
      const view = viewRef.current;
      if (!view || !archiveModeCompartmentRef.current) return;

      view.dispatch({
        effects: archiveModeCompartmentRef.current.reconfigure(
          createTodoArchiveModeExtension(isDoneArchive)
        ),
      });
    }, [isDoneArchive]);

    // Reconfigure multi-select bulk triage mode & selected lines cleanly without focusing editor
    useEffect(() => {
      const view = viewRef.current;
      if (!view || !selectModeCompartmentRef.current) return;

      if (isSelectMode && view.hasFocus) {
        view.contentDOM.blur();
      }

      view.dispatch({
        effects: selectModeCompartmentRef.current.reconfigure(
          createTodoSelectModeExtension({
            enabled: isSelectMode,
            selectedLines: new Set(selectedLineNumbers),
            onToggleLine: (lineNumber) => onToggleSelectLineRef.current?.(lineNumber),
          })
        ),
      });
      view.requestMeasure();
    }, [isSelectMode, selectedLineNumbers]);

    useEffect(() => {
      setIgnoredWords([]);
      setSpellPopover(null);
    }, [noteId]);

    useEffect(() => {
      const view = viewRef.current;
      if (!view || !spellcheckCompartmentRef.current || !mobileKeyboardCompartmentRef.current) {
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
          spellcheckCompartmentRef.current.reconfigure(
            createEditorSpellcheckExtension({
              enabled: spellCheckEnabled,
              mode: 'todo',
              customWords: customWordSet,
              ignoredWords: ignoredWordSet,
            })
          ),
        ],
      });
    }, [spellCheckEnabled, customWordSet, ignoredWordSet]);

    useEffect(() => {
      if (!onRegisterBackHandler) return;
      const hasLayer = Boolean(spellPopover) || isSearchOpen;
      if (!hasLayer) {
        onRegisterBackHandler(null);
        return;
      }
      onRegisterBackHandler(() => {
        if (spellPopover) {
          setSpellPopover(null);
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
    }, [spellPopover, isSearchOpen, onRegisterBackHandler]);

    const effectiveFontSize = getEffectiveFontSize(settings.fontSize);

    return (
      <div
        ref={wrapperRef}
        className="relative w-full h-full flex-1 min-h-0 overflow-hidden flex flex-col font-editor-mono"
      >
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
          onBlur={() => {
            // Ensure active lines have creation date on blur (skip while in select mode)
            const view = viewRef.current;
            if (!view || isSelectModeRef.current) return;
            ensureAllTodoCreationDatesOnView(view, todayStr, isDoneArchiveRef.current);
          }}
          style={
            {
              fontSize: `${effectiveFontSize}px`,
              '--app-document-font-size': `${effectiveFontSize}px`,
              '--app-editor-font-size': `${effectiveFontSize}px`,
              '--todo-line-border':
                theme.type === 'dark' ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.08)',
            } as React.CSSProperties
          }
          className="cm-todo-editor-instance w-full h-full flex-1 min-h-0 overflow-hidden select-text font-editor-mono"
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
      </div>
    );
  }
);

CodeMirrorTodo.displayName = 'CodeMirrorTodo';
