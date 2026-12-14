import React, { useEffect, useRef, useImperativeHandle, forwardRef, useState } from 'react';
import { CalendarClock, Check, Star, Ban, Edit3, X } from 'lucide-react';
import { EditorView, keymap } from '@codemirror/view';
import { EditorState, Compartment } from '@codemirror/state';
import { search } from '@codemirror/search';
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
  setTodoEditorFocusEffect,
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
import { addTodoTagToLine, setTodoDateTagOnLine } from '../../utils/todoTags';
import { buildNextRecurringTaskLine } from '../../utils/recurrence';
import { isHiddenTodoLine, toggleHiddenTagOnLine } from '../../utils/todoHidden';
import {
  applyTodoCheckboxToggleToDocument,
  buildCancelledTodoLine,
  buildInPlaceTodoToggleInsert,
  isCancelledTodoLine,
  isClosedTodoLine,
  restoreTodoLineToActive,
} from '../../utils/todoStatus';
import {
  addDaysToIsoDate,
  claimTaskRowTouchEvent,
  cycleTodoLinePriority,
  deferTodoLineToDate,
  isWithinSafeDrawerEdgeZone,
  prefersReducedMotion,
} from '../../utils/mobileGestures';
import { getLocalTodayString } from '../../utils/dateFormatter';
import { sortTodoLines } from '../../utils/todoSort';
import { EditorSearchBar } from './EditorSearchBar';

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
    const wrapperRef = useRef<HTMLDivElement>(null);
    const [revealedSwipeRow, setRevealedSwipeRow] = useState<{
      lineNumber: number;
      top: number;
      height: number;
      isClosed: boolean;
    } | null>(null);
    const [swipeRightHint, setSwipeRightHint] = useState<{
      top: number;
      height: number;
      isClosed: boolean;
      ready: boolean;
    } | null>(null);
    const lineSwipeGestureRef = useRef<{
      active: boolean;
      locked: boolean;
      lineNumber: number;
      lineEl: HTMLElement | null;
      startX: number;
      startY: number;
      startTime: number;
      lastDx: number;
      top: number;
      height: number;
      isClosed: boolean;
    }>({
      active: false,
      locked: false,
      lineNumber: 0,
      lineEl: null,
      startX: 0,
      startY: 0,
      startTime: 0,
      lastDx: 0,
      top: 0,
      height: 44,
      isClosed: false,
    });
    const swipeTaskRowsEnabledRef = useRef(settings.swipeTaskRowsEnabled ?? true);
    swipeTaskRowsEnabledRef.current = settings.swipeTaskRowsEnabled ?? true;
    const swipeDrawerEnabledRef = useRef(settings.swipeDrawerEnabled ?? true);
    swipeDrawerEnabledRef.current = settings.swipeDrawerEnabled ?? true;

    const lastHistoryRef = useRef<{ canUndo: boolean; canRedo: boolean }>({
      canUndo: false,
      canRedo: false,
    });
    const lastCommittedContentRef = useRef<string>(content);

    const themeCompartmentRef = useRef(new Compartment());
    const hiddenFilterCompartmentRef = useRef(new Compartment());
    const archiveModeCompartmentRef = useRef(new Compartment());
    const selectModeCompartmentRef = useRef(new Compartment());
    const todayStr = getLocalTodayString();

    // Helper to ensure an active task line has a creation date
    const ensureLineCreationDate = (line: string): string => {
      if (isDoneArchiveRef.current) return line;
      const trimmed = line.trim();
      if (!trimmed || isClosedTodoLine(trimmed)) return line;
      const priMatch = trimmed.match(/^\(([A-Za-z])\)\s+/);
      if (priMatch) {
        const rest = trimmed.substring(priMatch[0].length);
        if (!rest.match(/^\d{4}-\d{2}-\d{2}/)) {
          return `(${priMatch[1].toUpperCase()}) ${todayStr} ${rest}`;
        }
        return line;
      }
      if (!trimmed.match(/^\d{4}-\d{2}-\d{2}/)) {
        return `${todayStr} ${trimmed}`;
      }
      return line;
    };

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
        if (view) toggleDoneOnView(view);
      },
      toggleCancelled: () => {
        const view = viewRef.current;
        if (view) toggleCancelledOnView(view);
      },
      deleteTask: () => {
        const view = viewRef.current;
        if (!view) return;

        const { state } = view;
        const doc = state.doc;
        if (doc.lines === 1 && doc.line(1).text.length === 0) {
          view.focus();
          return;
        }

        const main = state.selection.main;
        const startLine = doc.lineAt(main.from);
        const endLine = doc.lineAt(main.to);

        let deleteFrom: number;
        let deleteTo: number;
        let tentativeAnchor: number;

        if (endLine.number < doc.lines) {
          deleteFrom = startLine.from;
          deleteTo = endLine.to + 1;
          tentativeAnchor = startLine.from;
        } else if (startLine.number > 1) {
          const prevLine = doc.line(startLine.number - 1);
          deleteFrom = prevLine.to;
          deleteTo = endLine.to;
          tentativeAnchor = prevLine.from;
        } else {
          deleteFrom = 0;
          deleteTo = doc.length;
          tentativeAnchor = 0;
        }

        const changeSpec = { from: deleteFrom, to: deleteTo, insert: '' };
        const previewTr = state.update({ changes: changeSpec });
        const nextDoc = previewTr.newDoc;
        let finalAnchor = Math.max(0, Math.min(tentativeAnchor, nextDoc.length));

        const pred = concealPredicateRef.current;
        if (pred) {
          const landedLine = nextDoc.lineAt(finalAnchor);
          if (pred(landedLine.text)) {
            let found: number | null = null;
            for (let i = landedLine.number + 1; i <= nextDoc.lines; i++) {
              const candidate = nextDoc.line(i);
              if (!pred(candidate.text)) {
                found = candidate.from;
                break;
              }
            }
            if (found === null) {
              for (let i = landedLine.number - 1; i >= 1; i--) {
                const candidate = nextDoc.line(i);
                if (!pred(candidate.text)) {
                  found = candidate.to;
                  break;
                }
              }
            }
            if (found !== null) {
              finalAnchor = found;
            }
          }
        }

        view.dispatch({
          changes: changeSpec,
          selection: { anchor: finalAnchor },
          scrollIntoView: true,
        });
        view.focus();
      },
      setPriority: (letter: string) => {
        const view = viewRef.current;
        if (!view) return;

        const { state } = view;
        const main = state.selection.main;
        const lineObj = state.doc.lineAt(main.from);
        const oldLine = lineObj.text;
        const oldOffset = main.from - lineObj.from;
        let trimmed = oldLine.trim();

        if (trimmed.startsWith('x ')) {
          trimmed = trimmed.replace(/\s+pri:[A-Za-z](?=\s|$)/, '');
          if (letter) {
            trimmed = `${trimmed} pri:${letter}`;
          }
          view.dispatch({
            changes: { from: lineObj.from, to: lineObj.to, insert: trimmed },
            selection: { anchor: lineObj.from + Math.min(oldOffset, trimmed.length) },
          });
          view.focus();
          return;
        }

        trimmed = trimmed.replace(/^\([A-Za-z]\)\s*/, '');
        const dateMatch = trimmed.match(/^(\d{4}-\d{2}-\d{2})\s*/);
        if (dateMatch) {
          if (letter) {
            trimmed = `(${letter}) ${trimmed}`;
          }
        } else {
          if (letter) {
            trimmed = `(${letter}) ${todayStr} ${trimmed}`;
          } else {
            trimmed = `${todayStr} ${trimmed}`;
          }
        }

        let nextOffset: number;
        if (oldLine.trim().length === 0) {
          nextOffset = trimmed.length;
        } else {
          const oldMetaLen =
            oldLine.match(/^\s*(?:\([A-Za-z]\)\s+)?(?:\d{4}-\d{2}-\d{2}\s*)?/)?.[0].length ?? 0;
          const newMetaLen =
            trimmed.match(/^(?:\([A-Za-z]\)\s+)?(?:\d{4}-\d{2}-\d{2}\s*)?/)?.[0].length ?? 0;
          const body = trimmed.slice(newMetaLen);
          if (body.trim().length === 0 || oldOffset <= oldMetaLen) {
            nextOffset = newMetaLen;
          } else {
            nextOffset = Math.min(trimmed.length, newMetaLen + (oldOffset - oldMetaLen));
          }
        }

        view.dispatch({
          changes: { from: lineObj.from, to: lineObj.to, insert: trimmed },
          selection: { anchor: lineObj.from + nextOffset },
        });
        view.focus();
      },
      insertCreationDate: () => {
        const view = viewRef.current;
        if (!view) return;

        const { state } = view;
        const main = state.selection.main;
        const lineObj = state.doc.lineAt(main.from);
        const oldLine = lineObj.text;
        const oldOffset = main.from - lineObj.from;
        let trimmed = oldLine.trim();

        const priMatch = trimmed.match(/^\([A-Za-z]\)\s+/);
        if (priMatch) {
          const pri = priMatch[0];
          const rest = trimmed.substring(pri.length).replace(/^\d{4}-\d{2}-\d{2}\s*/, '');
          trimmed = `${pri}${todayStr} ${rest}`;
        } else if (!trimmed.startsWith('x ')) {
          const rest = trimmed.replace(/^\d{4}-\d{2}-\d{2}\s*/, '');
          trimmed = `${todayStr} ${rest}`;
        }

        let nextOffset: number;
        if (oldLine.trim().length === 0) {
          nextOffset = trimmed.length;
        } else {
          const oldMetaLen =
            oldLine.match(/^\s*(?:\([A-Za-z]\)\s+)?(?:\d{4}-\d{2}-\d{2}\s*)?/)?.[0].length ?? 0;
          const newMetaLen =
            trimmed.match(/^(?:\([A-Za-z]\)\s+)?(?:\d{4}-\d{2}-\d{2}\s*)?/)?.[0].length ?? 0;
          const body = trimmed.slice(newMetaLen);
          if (body.trim().length === 0 || oldOffset <= oldMetaLen) {
            nextOffset = newMetaLen;
          } else {
            nextOffset = Math.min(trimmed.length, newMetaLen + (oldOffset - oldMetaLen));
          }
        }

        view.dispatch({
          changes: { from: lineObj.from, to: lineObj.to, insert: trimmed },
          selection: { anchor: lineObj.from + nextOffset },
        });
        view.focus();
      },
      setDueDate: (dateVal: string) => {
        const view = viewRef.current;
        if (!view) return;

        const { state } = view;
        const main = state.selection.main;
        const lineObj = state.doc.lineAt(main.from);
        const relFrom = Math.max(0, main.from - lineObj.from);
        const relTo = Math.max(relFrom, Math.min(lineObj.text.length, main.to - lineObj.from));
        const res = setTodoDateTagOnLine(lineObj.text, 'due', dateVal, relFrom, relTo);

        view.dispatch({
          ...(res.line !== lineObj.text
            ? { changes: { from: lineObj.from, to: lineObj.to, insert: res.line } }
            : {}),
          selection: {
            anchor: lineObj.from + res.cursorFrom,
            head: lineObj.from + res.cursorTo,
          },
        });
        view.focus();
      },
      setThresholdDate: (dateVal: string) => {
        const view = viewRef.current;
        if (!view) return;

        const { state } = view;
        const main = state.selection.main;
        const lineObj = state.doc.lineAt(main.from);
        const relFrom = Math.max(0, main.from - lineObj.from);
        const relTo = Math.max(relFrom, Math.min(lineObj.text.length, main.to - lineObj.from));
        const res = setTodoDateTagOnLine(lineObj.text, 't', dateVal, relFrom, relTo);

        view.dispatch({
          ...(res.line !== lineObj.text
            ? { changes: { from: lineObj.from, to: lineObj.to, insert: res.line } }
            : {}),
          selection: {
            anchor: lineObj.from + res.cursorFrom,
            head: lineObj.from + res.cursorTo,
          },
        });
        view.focus();
      },
      setRecurrence: (pattern: string) => {
        const view = viewRef.current;
        if (!view) return;

        const { state } = view;
        const main = state.selection.main;
        const lineObj = state.doc.lineAt(main.from);
        let trimmed = lineObj.text.trim();

        trimmed = trimmed.replace(/\s*rec:\S+/g, '').trim();
        if (pattern) {
          trimmed = trimmed ? `${trimmed} rec:${pattern}` : `rec:${pattern}`;
        }

        view.dispatch({
          changes: { from: lineObj.from, to: lineObj.to, insert: trimmed },
        });
        view.focus();
      },
      toggleHidden: () => {
        const view = viewRef.current;
        if (!view) return;

        const { state } = view;
        const main = state.selection.main;
        const lineObj = state.doc.lineAt(main.from);
        const updatedLine = toggleHiddenTagOnLine(lineObj.text);

        const hideHidden = !settings.showHiddenTasks;
        let nextAnchor = lineObj.from + updatedLine.length;

        if (hideHidden && isHiddenTodoLine(updatedLine)) {
          // Move cursor to nearest visible line after concealing the current line
          let found: number | null = null;
          for (let i = lineObj.number + 1; i <= state.doc.lines; i++) {
            const candidate = state.doc.line(i);
            if (!isHiddenTodoLine(candidate.text)) {
              // Adjust offset relative to length delta on lineObj
              const delta = updatedLine.length - lineObj.text.length;
              found = candidate.from + delta;
              break;
            }
          }
          if (found === null) {
            for (let i = lineObj.number - 1; i >= 1; i--) {
              const candidate = state.doc.line(i);
              if (!isHiddenTodoLine(candidate.text)) {
                found = candidate.to;
                break;
              }
            }
          }
          if (found !== null) {
            nextAnchor = Math.max(0, found);
          }
        }

        view.dispatch({
          changes: { from: lineObj.from, to: lineObj.to, insert: updatedLine },
          selection: { anchor: nextAnchor },
        });
        view.focus();
      },
      insertTag: (tagPrefix: '+' | '@', name: string = '') => {
        const view = viewRef.current;
        if (!view) return;

        const { state } = view;
        const main = state.selection.main;
        const lineObj = state.doc.lineAt(main.from);
        const relFrom = Math.max(0, main.from - lineObj.from);
        const relTo = Math.max(relFrom, Math.min(lineObj.text.length, main.to - lineObj.from));
        const res = addTodoTagToLine(lineObj.text, tagPrefix, name, relFrom, relTo);

        view.dispatch({
          ...(res.line !== lineObj.text
            ? { changes: { from: lineObj.from, to: lineObj.to, insert: res.line } }
            : {}),
          selection: {
            anchor: lineObj.from + res.cursorFrom,
            head: lineObj.from + res.cursorTo,
          },
        });
        view.focus();
      },
      sortTasks: (factor: TodoSortFactor, direction: TodoSortDirection = 'asc') => {
        const view = viewRef.current;
        if (!view) return;

        const docText = view.state.doc.toString();
        const lines = docText.split('\n');
        const sortedLines = sortTodoLines(lines, factor, direction, isDoneArchiveRef.current);
        const sorted = sortedLines.join('\n') + '\n';
        view.dispatch({
          changes: { from: 0, to: view.state.doc.length, insert: sorted },
        });
        view.focus();
      },
      quickAddTask: (text: string, priority?: string) => {
        const view = viewRef.current;
        if (!view) return;

        let formatted = '';
        if (priority) {
          formatted = `(${priority}) ${todayStr} ${text}`;
        } else {
          formatted = `${todayStr} ${text}`;
        }

        const docText = view.state.doc.toString();
        const allLines = docText.split('\n');
        const firstDoneIdx = allLines.findIndex((l) => isClosedTodoLine(l));

        if (firstDoneIdx !== -1) {
          allLines.splice(firstDoneIdx, 0, formatted);
        } else {
          if (allLines.length > 0 && allLines[allLines.length - 1] === '') {
            allLines.splice(allLines.length - 1, 0, formatted);
          } else {
            allLines.push(formatted);
          }
        }

        const updated = allLines.join('\n');
        view.dispatch({
          changes: { from: 0, to: view.state.doc.length, insert: updated },
        });
        view.focus();
      },
      ensureCreationDatesOnAllLines: () => {
        const view = viewRef.current;
        if (!view) return;

        const docText = view.state.doc.toString();
        const allLines = docText.split('\n');
        let changed = false;
        const sanitized = allLines.map((l) => {
          const ensured = ensureLineCreationDate(l);
          if (ensured !== l) changed = true;
          return ensured;
        });

        if (changed) {
          view.dispatch({
            changes: { from: 0, to: view.state.doc.length, insert: sanitized.join('\n') },
          });
        }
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

    const toggleDoneOnView = (view: EditorView) => {
      const { state } = view;
      const main = state.selection.main;
      const currentLineObj = state.doc.lineAt(main.from);
      const line = currentLineObj.text;
      const trimmed = line.trim();
      if (!trimmed) return;

      if (isDoneArchiveRef.current && onRestoreTaskToTodoRef.current) {
        const lineIndex = currentLineObj.number - 1;
        onRestoreTaskToTodoRef.current(lineIndex, line);
        view.focus();
        return;
      }

      const currentToday = getLocalTodayString();
      const docText = state.doc.toString();
      const allLines = docText.split('\n');
      const lineIndex = currentLineObj.number - 1;

      let newLine = '';

      if (isClosedTodoLine(trimmed)) {
        newLine = restoreTodoLineToActive(trimmed);

        allLines.splice(lineIndex, 1);
        const firstClosedIdx = allLines.findIndex((l) => isClosedTodoLine(l));
        if (firstClosedIdx !== -1) {
          allLines.splice(firstClosedIdx, 0, newLine);
        } else {
          allLines.unshift(newLine);
        }
      } else {
        const nextRecurringLine = buildNextRecurringTaskLine(trimmed, currentToday);

        let working = trimmed;
        let preservedPri = '';
        const priMatch = working.match(/^\(([A-Za-z])\)\s+/);
        if (priMatch) {
          preservedPri = priMatch[1].toUpperCase();
          working = working.substring(priMatch[0].length);
        }

        newLine = `x ${currentToday} ${working}`;
        if (preservedPri) {
          newLine = `${newLine} pri:${preservedPri}`;
        }

        allLines.splice(lineIndex, 1);
        if (nextRecurringLine) {
          const firstClosedIdx = allLines.findIndex((l) => isClosedTodoLine(l));
          const insertIdx = firstClosedIdx !== -1 ? Math.min(lineIndex, firstClosedIdx) : lineIndex;
          allLines.splice(insertIdx, 0, nextRecurringLine);
        }
        allLines.push(newLine);
      }

      const updatedDoc = allLines.join('\n');
      view.dispatch({
        changes: { from: 0, to: state.doc.length, insert: updatedDoc },
      });
      view.focus();
    };

    const toggleTaskAtLine = (view: EditorView, lineNumber: number) => {
      if (isSelectModeRef.current) return;
      if (lineNumber < 1 || lineNumber > view.state.doc.lines) return;

      const lineObj = view.state.doc.line(lineNumber);
      const trimmed = lineObj.text.trim();
      if (!trimmed) return;

      const ensureUnfocused = () => {
        if (view.hasFocus || document.activeElement === view.contentDOM) {
          view.contentDOM.blur();
        }
        requestAnimationFrame(() => {
          if (
            viewRef.current === view &&
            (view.hasFocus || document.activeElement === view.contentDOM)
          ) {
            view.contentDOM.blur();
          }
        });
      };

      if (isDoneArchiveRef.current && onRestoreTaskToTodoRef.current) {
        onRestoreTaskToTodoRef.current(lineObj.number - 1, lineObj.text);
        ensureUnfocused();
        return;
      }

      const prevDoc = view.state.doc.toString();
      const configuredBehavior = todoCompletionBehaviorRef.current;
      const effectiveBehavior =
        configuredBehavior === 'auto-archive' && !onAutoArchiveTaskRef.current
          ? 'move-to-bottom'
          : configuredBehavior;
      const currentToday = getLocalTodayString();

      if (effectiveBehavior === 'in-place') {
        const toggleResult = buildInPlaceTodoToggleInsert(lineObj.text, currentToday);
        if (!toggleResult) return;

        view.dispatch({
          changes: { from: lineObj.from, to: lineObj.to, insert: toggleResult.insertText },
          effects: setTodoEditorFocusEffect.of(false),
        });
        ensureUnfocused();

        const toastMsg =
          toggleResult.nextStatus === 'active'
            ? 'Task reopened'
            : toggleResult.spawnedRecurring
              ? 'Completed & scheduled next'
              : 'Task completed';
        onNotifyRef.current?.(toastMsg, {
          actionLabel: 'Undo',
          onAction: () => {
            const activeView = viewRef.current;
            if (activeView) {
              activeView.dispatch({
                changes: { from: 0, to: activeView.state.doc.length, insert: prevDoc },
                effects: setTodoEditorFocusEffect.of(false),
              });
              ensureUnfocused();
            } else {
              onChangeRef.current(prevDoc);
            }
          },
        });
        return;
      }

      const docResult = applyTodoCheckboxToggleToDocument(
        prevDoc,
        lineNumber,
        currentToday,
        effectiveBehavior
      );
      if (!docResult) return;

      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: docResult.updatedDoc },
        effects: setTodoEditorFocusEffect.of(false),
      });
      ensureUnfocused();

      if (docResult.archivedLine && onAutoArchiveTaskRef.current) {
        onAutoArchiveTaskRef.current(docResult.archivedLine, prevDoc, docResult.spawnedRecurring);
        return;
      }

      const toastMsg =
        docResult.nextStatus === 'active'
          ? 'Task reopened'
          : docResult.spawnedRecurring
            ? 'Completed & scheduled next'
            : 'Completed & moved to bottom';
      onNotifyRef.current?.(toastMsg, {
        actionLabel: 'Undo',
        onAction: () => {
          const activeView = viewRef.current;
          if (activeView) {
            activeView.dispatch({
              changes: { from: 0, to: activeView.state.doc.length, insert: prevDoc },
              effects: setTodoEditorFocusEffect.of(false),
            });
            ensureUnfocused();
          } else {
            onChangeRef.current(prevDoc);
          }
        },
      });
    };

    const toggleCancelledOnView = (view: EditorView) => {
      const { state } = view;
      const main = state.selection.main;
      const currentLineObj = state.doc.lineAt(main.from);
      const line = currentLineObj.text;
      const trimmed = line.trim();
      if (!trimmed) return;

      if (isDoneArchiveRef.current && onRestoreTaskToTodoRef.current) {
        const lineIndex = currentLineObj.number - 1;
        onRestoreTaskToTodoRef.current(lineIndex, line);
        view.focus();
        return;
      }

      const currentToday = getLocalTodayString();
      const docText = state.doc.toString();
      const allLines = docText.split('\n');
      const lineIndex = currentLineObj.number - 1;

      if (isCancelledTodoLine(trimmed)) {
        // Restore cancelled task back to active
        const restored = restoreTodoLineToActive(trimmed);
        allLines.splice(lineIndex, 1);
        const firstClosedIdx = allLines.findIndex((l) => isClosedTodoLine(l));
        if (firstClosedIdx !== -1) {
          allLines.splice(firstClosedIdx, 0, restored);
        } else {
          allLines.unshift(restored);
        }
      } else if (trimmed.startsWith('x ') || trimmed === 'x') {
        // Convert an already-completed line to cancelled in place
        allLines[lineIndex] = buildCancelledTodoLine(trimmed, currentToday);
      } else {
        // Cancel active task without spawning recurring instances and move to bottom
        const cancelledLine = buildCancelledTodoLine(trimmed, currentToday);
        allLines.splice(lineIndex, 1);
        allLines.push(cancelledLine);
      }

      const updatedDoc = allLines.join('\n');
      view.dispatch({
        changes: { from: 0, to: state.doc.length, insert: updatedDoc },
      });
      view.focus();
    };

    const deferLineTomorrowUnfocused = (view: EditorView, lineNumber: number) => {
      if (lineNumber < 1 || lineNumber > view.state.doc.lines) return;
      const lineObj = view.state.doc.line(lineNumber);
      const tomorrowIso = addDaysToIsoDate(getLocalTodayString(), 1);
      const nextLine = deferTodoLineToDate(lineObj.text, tomorrowIso);
      if (nextLine === lineObj.text) return;
      const prevDoc = view.state.doc.toString();
      view.dispatch({
        changes: { from: lineObj.from, to: lineObj.to, insert: nextLine },
        effects: setTodoEditorFocusEffect.of(false),
      });
      onNotifyRef.current?.(`Deferred task to ${tomorrowIso}`, {
        actionLabel: 'Undo',
        onAction: () => {
          const activeView = viewRef.current;
          if (activeView) {
            activeView.dispatch({
              changes: { from: 0, to: activeView.state.doc.length, insert: prevDoc },
              effects: setTodoEditorFocusEffect.of(false),
            });
          } else {
            onChangeRef.current(prevDoc);
          }
        },
      });
    };

    const cyclePriorityUnfocused = (view: EditorView, lineNumber: number) => {
      if (lineNumber < 1 || lineNumber > view.state.doc.lines) return;
      const lineObj = view.state.doc.line(lineNumber);
      const { updatedLine, nextPriority } = cycleTodoLinePriority(lineObj.text);
      if (updatedLine === lineObj.text) return;
      const prevDoc = view.state.doc.toString();
      view.dispatch({
        changes: { from: lineObj.from, to: lineObj.to, insert: updatedLine },
        effects: setTodoEditorFocusEffect.of(false),
      });
      onNotifyRef.current?.(
        nextPriority ? `Priority set to (${nextPriority})` : 'Priority cleared',
        {
          actionLabel: 'Undo',
          onAction: () => {
            const activeView = viewRef.current;
            if (activeView) {
              activeView.dispatch({
                changes: { from: 0, to: activeView.state.doc.length, insert: prevDoc },
                effects: setTodoEditorFocusEffect.of(false),
              });
            } else {
              onChangeRef.current(prevDoc);
            }
          },
        }
      );
    };

    const cancelLineUnfocused = (view: EditorView, lineNumber: number) => {
      if (lineNumber < 1 || lineNumber > view.state.doc.lines) return;
      const lineObj = view.state.doc.line(lineNumber);
      const trimmed = lineObj.text.trim();
      if (!trimmed || isClosedTodoLine(trimmed)) return;
      const prevDoc = view.state.doc.toString();
      const allLines = prevDoc.split('\n');
      const cancelledLine = buildCancelledTodoLine(trimmed, getLocalTodayString());
      allLines.splice(lineNumber - 1, 1);
      allLines.push(cancelledLine);
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: allLines.join('\n') },
        effects: setTodoEditorFocusEffect.of(false),
      });
      onNotifyRef.current?.('Cancelled task', {
        actionLabel: 'Undo',
        onAction: () => {
          const activeView = viewRef.current;
          if (activeView) {
            activeView.dispatch({
              changes: { from: 0, to: activeView.state.doc.length, insert: prevDoc },
              effects: setTodoEditorFocusEffect.of(false),
            });
          } else {
            onChangeRef.current(prevDoc);
          }
        },
      });
    };

    // Initialize CodeMirror instance for Todo.txt
    useEffect(() => {
      if (!containerRef.current) return;

      themeCompartmentRef.current = new Compartment();
      hiddenFilterCompartmentRef.current = new Compartment();
      archiveModeCompartmentRef.current = new Compartment();
      selectModeCompartmentRef.current = new Compartment();

      const indentStr =
        settings.indentSpaces === 'tab'
          ? '\t'
          : ' '.repeat(typeof settings.indentSpaces === 'number' ? settings.indentSpaces : 2);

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
        {
          key: 'Mod-Enter',
          run: (view) => {
            toggleDoneOnView(view);
            return true;
          },
        },
        {
          key: 'Alt-ArrowUp',
          run: (view) => cmMoveLineUp(view),
        },
        {
          key: 'Alt-ArrowDown',
          run: (view) => cmMoveLineDown(view),
        },
        {
          key: 'Enter',
          run: (view) => {
            if (isDoneArchiveRef.current) return false;
            const { state } = view;
            const main = state.selection.main;
            const line = state.doc.lineAt(main.from);
            const lineText = line.text;

            // Ensure previous line has creation date if active
            const updatedCurrentLine = ensureLineCreationDate(lineText);
            const newLinePrefix = `${getLocalTodayString()} `;

            view.dispatch({
              changes: [
                { from: line.from, to: line.to, insert: updatedCurrentLine },
                { from: line.to, insert: `\n${newLinePrefix}` },
              ],
              selection: { anchor: line.to + 1 + newLinePrefix.length },
            });
            return true;
          },
        },
        {
          key: 'Tab',
          run: (view) => {
            const main = view.state.selection.main;
            view.dispatch({
              changes: { from: main.from, to: main.to, insert: indentStr },
              selection: { anchor: main.from + indentStr.length },
            });
            return true;
          },
        },
        ...defaultKeymap,
        ...historyKeymap,
      ]);

      const state = EditorState.create({
        doc: content,
        extensions: [
          EditorView.lineWrapping,
          createMobileKeyboardExtension(),
          history(),
          search(),
          customKeymap,
          todoTxtHighlighter,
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
              toggleTaskAtLine(view, lineNumber);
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
                isDoneArchiveRef.current ||
                isSelectModeRef.current ||
                !onTagFilterClickRef.current
              ) {
                return false;
              }
              const target = event.target as HTMLElement | null;
              const tagEl = target?.closest?.(
                '[data-todo-project], [data-todo-context]'
              ) as HTMLElement | null;
              if (!tagEl) return false;
              if (!pointerDownUnfocusedTagRef.current && view.hasFocus) {
                return false;
              }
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
              return false;
            },
          }),
          themeCompartmentRef.current.of(createEditorTheme(theme, settings.fontSize, 'monospace')),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) {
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
              if (update.view.hasFocus) {
                setRevealedSwipeRow(null);
              }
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
      if (!onRegisterBackHandler) return;
      if (!isSearchOpen) {
        onRegisterBackHandler(null);
        return;
      }
      onRegisterBackHandler(() => {
        setIsSearchOpen(false);
        viewRef.current?.focus();
        return true;
      });
      return () => onRegisterBackHandler(null);
    }, [isSearchOpen, onRegisterBackHandler]);

    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      const onScrollDismiss = () => {
        setRevealedSwipeRow(null);
      };
      view.scrollDOM.addEventListener('scroll', onScrollDismiss, { passive: true });
      return () => {
        view.scrollDOM.removeEventListener('scroll', onScrollDismiss);
      };
    }, [noteId]);

    useEffect(() => {
      if (isSelectMode || isDoneArchive || !(settings.swipeTaskRowsEnabled ?? true)) {
        setRevealedSwipeRow(null);
      }
    }, [isSelectMode, isDoneArchive, settings.swipeTaskRowsEnabled, filterVersion, content]);

    const clearLineSwipeVisuals = () => {
      const g = lineSwipeGestureRef.current;
      if (g.lineEl) {
        g.lineEl.style.transform = '';
        g.lineEl.style.transition = '';
      }
      g.active = false;
      g.locked = false;
      g.lineEl = null;
      setSwipeRightHint(null);
    };

    const handleTodoTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
      if (e.touches.length !== 1) return;
      if (!swipeTaskRowsEnabledRef.current || isDoneArchiveRef.current || isSelectModeRef.current) {
        return;
      }
      const view = viewRef.current;
      if (!view || view.hasFocus) return;

      const targetEl = e.target as HTMLElement | null;
      if (targetEl?.closest?.('[data-todo-swipe-tray="true"]')) return;

      const touch = e.touches[0];
      const shellEl = e.currentTarget.closest('[data-yapto-shell="true"]') as HTMLElement | null;
      const containerLeft = shellEl?.getBoundingClientRect().left ?? 0;
      if (
        swipeDrawerEnabledRef.current &&
        isWithinSafeDrawerEdgeZone(touch.clientX, containerLeft)
      ) {
        return;
      }

      const lineEl = targetEl?.closest?.('.cm-line') as HTMLElement | null;
      if (!lineEl || !wrapperRef.current) return;

      let lineNumber = 0;
      let isClosed = false;
      try {
        const pos = view.posAtDOM(lineEl);
        const lineObj = view.state.doc.lineAt(pos);
        if (!lineObj.text.trim()) return;
        lineNumber = lineObj.number;
        isClosed = isClosedTodoLine(lineObj.text);
      } catch {
        return;
      }

      const lineRect = lineEl.getBoundingClientRect();
      const wrapRect = wrapperRef.current.getBoundingClientRect();

      claimTaskRowTouchEvent(e.nativeEvent);
      lineSwipeGestureRef.current = {
        active: true,
        locked: false,
        lineNumber,
        lineEl,
        startX: touch.clientX,
        startY: touch.clientY,
        startTime: Date.now(),
        lastDx: 0,
        top: Math.max(0, lineRect.top - wrapRect.top),
        height: Math.max(44, lineRect.height),
        isClosed,
      };
    };

    const handleTodoTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
      const g = lineSwipeGestureRef.current;
      if (!g.active || e.touches.length !== 1) return;

      const touch = e.touches[0];
      const dx = touch.clientX - g.startX;
      const dy = touch.clientY - g.startY;
      g.lastDx = dx;

      if (!g.locked) {
        if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx) * 0.9) {
          clearLineSwipeVisuals();
          return;
        }
        if (Math.abs(dx) >= 12 && Math.abs(dx) > Math.abs(dy) * 1.15) {
          g.locked = true;
          if (revealedSwipeRow && revealedSwipeRow.lineNumber !== g.lineNumber) {
            setRevealedSwipeRow(null);
          }
        } else {
          return;
        }
      }

      if (g.locked && g.lineEl) {
        const clampedDx = prefersReducedMotion() ? 0 : Math.max(-140, Math.min(108, dx));
        g.lineEl.style.transition = '';
        g.lineEl.style.transform = clampedDx !== 0 ? `translate3d(${clampedDx}px, 0, 0)` : '';
        if (dx > 16) {
          const ready = dx >= 68;
          setSwipeRightHint((prev) =>
            prev && prev.ready === ready && prev.top === g.top
              ? prev
              : { top: g.top, height: g.height, isClosed: g.isClosed, ready }
          );
        } else if (swipeRightHint) {
          setSwipeRightHint(null);
        }
      }
    };

    const handleTodoTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
      const g = lineSwipeGestureRef.current;
      if (!g.active) return;

      const changedTouch = e.changedTouches[0];
      const dx = changedTouch ? changedTouch.clientX - g.startX : g.lastDx;
      const elapsed = Math.max(1, Date.now() - g.startTime);
      const velocity = Math.abs(dx) / elapsed;
      const { wasLocked, lineNumber, top, height, isClosed } = {
        wasLocked: g.locked,
        lineNumber: g.lineNumber,
        top: g.top,
        height: g.height,
        isClosed: g.isClosed,
      };

      clearLineSwipeVisuals();

      if (!wasLocked) {
        if (revealedSwipeRow) setRevealedSwipeRow(null);
        return;
      }

      const view = viewRef.current;
      if (!view) return;

      if (dx >= 68 || (dx >= 40 && velocity >= 0.38)) {
        setRevealedSwipeRow(null);
        toggleTaskAtLine(view, lineNumber);
        return;
      }

      if (dx <= -48 || (dx <= -32 && velocity >= 0.35)) {
        setRevealedSwipeRow({ lineNumber, top, height, isClosed });
        return;
      }

      if (revealedSwipeRow && dx > 20) {
        setRevealedSwipeRow(null);
      }
    };

    const effectiveFontSize = getEffectiveFontSize(settings.fontSize);

    return (
      <div
        ref={wrapperRef}
        onTouchStart={handleTodoTouchStart}
        onTouchMove={handleTodoTouchMove}
        onTouchEnd={handleTodoTouchEnd}
        onTouchCancel={clearLineSwipeVisuals}
        className="relative w-full h-full flex-1 min-h-0 overflow-hidden flex flex-col font-editor-mono"
        style={{ touchAction: 'pan-y' }}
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
            const docText = view.state.doc.toString();
            const allLines = docText.split('\n');
            let changed = false;
            const sanitized = allLines.map((l) => {
              const ensured = ensureLineCreationDate(l);
              if (ensured !== l) changed = true;
              return ensured;
            });
            if (changed) {
              view.dispatch({
                changes: { from: 0, to: view.state.doc.length, insert: sanitized.join('\n') },
              });
            }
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

        {/* Swipe-Right Complete Indicator for unfocused todo.txt row */}
        {swipeRightHint && (
          <div
            aria-hidden="true"
            className="absolute left-0 inset-x-0 pointer-events-none z-20 flex items-center pl-3"
            style={{
              top: `${swipeRightHint.top}px`,
              height: `${swipeRightHint.height}px`,
              backgroundColor: theme.accentTonal,
              color: theme.accent,
              opacity: swipeRightHint.ready ? 0.95 : 0.65,
            }}
          >
            <div className="flex items-center gap-1.5 text-xs font-semibold font-sans">
              <Check size={15} strokeWidth={2.75} />
              <span>{swipeRightHint.isClosed ? 'Reopen' : 'Complete'}</span>
            </div>
          </div>
        )}

        {/* Swipe-Left Inline Action Tray for unfocused todo.txt row */}
        {revealedSwipeRow && !isDoneArchive && !isSelectMode && (
          <div
            data-todo-swipe-tray="true"
            className="absolute right-0 z-30 flex items-stretch border shadow-lg font-sans"
            style={{
              top: `${revealedSwipeRow.top}px`,
              minHeight: `${Math.max(44, revealedSwipeRow.height)}px`,
              backgroundColor: theme.bgSurface,
              borderColor: theme.border,
            }}
          >
            {!revealedSwipeRow.isClosed ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    const view = viewRef.current;
                    const ln = revealedSwipeRow.lineNumber;
                    setRevealedSwipeRow(null);
                    if (view) deferLineTomorrowUnfocused(view, ln);
                  }}
                  className="min-w-[48px] min-h-[44px] px-2 flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold cursor-pointer hover:brightness-110 border-l"
                  style={{
                    borderColor: theme.border,
                    backgroundColor: theme.accentTonal,
                    color: theme.accent,
                  }}
                  aria-label="Defer task to tomorrow"
                  title="Defer due date +1 day"
                >
                  <CalendarClock size={14} />
                  <span>+1d</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const view = viewRef.current;
                    const ln = revealedSwipeRow.lineNumber;
                    setRevealedSwipeRow(null);
                    if (view) cyclePriorityUnfocused(view, ln);
                  }}
                  className="min-w-[48px] min-h-[44px] px-2 flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold cursor-pointer hover:brightness-110 border-l"
                  style={{
                    borderColor: theme.border,
                    backgroundColor: theme.bgSurfaceContainer,
                    color: '#f59e0b',
                  }}
                  aria-label="Cycle task priority"
                  title="Cycle priority (A / B / C)"
                >
                  <Star size={14} />
                  <span>Pri</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const view = viewRef.current;
                    const ln = revealedSwipeRow.lineNumber;
                    setRevealedSwipeRow(null);
                    if (view) cancelLineUnfocused(view, ln);
                  }}
                  className="min-w-[48px] min-h-[44px] px-2 flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold cursor-pointer hover:brightness-110 border-l text-rose-400"
                  style={{
                    borderColor: theme.border,
                    backgroundColor: theme.bgSurfaceContainer,
                  }}
                  aria-label="Cancel task"
                  title="Cancel / Won't do"
                >
                  <Ban size={14} />
                  <span>Cancel</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  const view = viewRef.current;
                  const ln = revealedSwipeRow.lineNumber;
                  setRevealedSwipeRow(null);
                  if (view) toggleTaskAtLine(view, ln);
                }}
                className="min-w-[54px] min-h-[44px] px-2 flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold cursor-pointer hover:brightness-110 border-l"
                style={{
                  borderColor: theme.border,
                  backgroundColor: theme.accentTonal,
                  color: theme.accent,
                }}
                aria-label="Reopen task"
                title="Reopen task"
              >
                <Check size={14} />
                <span>Reopen</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                const view = viewRef.current;
                const ln = revealedSwipeRow.lineNumber;
                setRevealedSwipeRow(null);
                if (view && ln >= 1 && ln <= view.state.doc.lines) {
                  const lineObj = view.state.doc.line(ln);
                  view.dispatch({ selection: { anchor: lineObj.to } });
                  view.focus();
                }
              }}
              className="min-w-[48px] min-h-[44px] px-2 flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold cursor-pointer hover:brightness-110 border-l"
              style={{
                borderColor: theme.border,
                backgroundColor: theme.bgSurfaceContainer,
                color: theme.textPrimary,
              }}
              aria-label="Edit task line"
              title="Edit task text"
            >
              <Edit3 size={14} />
              <span>Edit</span>
            </button>
            <button
              type="button"
              onClick={() => setRevealedSwipeRow(null)}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center cursor-pointer hover:brightness-110 border-l"
              style={{
                borderColor: theme.border,
                backgroundColor: theme.bgSurface,
                color: theme.textSecondary,
              }}
              aria-label="Dismiss actions"
              title="Close actions"
            >
              <X size={14} />
            </button>
          </div>
        )}
      </div>
    );
  }
);

CodeMirrorTodo.displayName = 'CodeMirrorTodo';
