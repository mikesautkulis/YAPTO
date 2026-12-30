import { EditorView, keymap } from '@codemirror/view';
import {
  defaultKeymap,
  historyKeymap,
  moveLineDown as cmMoveLineDown,
  moveLineUp as cmMoveLineUp,
} from '@codemirror/commands';
import {
  ToastOptions,
  TodoCompletionBehavior,
  TodoSortDirection,
  TodoSortFactor,
} from '../../types';
import { getLocalTodayString } from '../../utils/dateFormatter';
import { buildNextRecurringTaskLine } from '../../utils/recurrence';
import { isHiddenTodoLine, toggleHiddenTagOnLine } from '../../utils/todoHidden';
import { sortTodoLines } from '../../utils/todoSort';
import {
  applyTodoCheckboxToggleToDocument,
  buildCancelledTodoLine,
  buildInPlaceTodoToggleInsert,
  isCancelledTodoLine,
  isClosedTodoLine,
  restoreTodoLineToActive,
} from '../../utils/todoStatus';
import { addTodoTagToLine, setTodoDateTagOnLine } from '../../utils/todoTags';
import { setTodoEditorFocusEffect, TodoConcealPredicate } from './todoPlugin';

export function ensureTodoLineCreationDate(
  line: string,
  todayStr: string,
  isDoneArchive: boolean
): string {
  if (isDoneArchive) return line;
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
}

export function deleteTodoTaskLine(
  view: EditorView,
  concealPredicate: TodoConcealPredicate | null
): void {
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

  if (concealPredicate) {
    const landedLine = nextDoc.lineAt(finalAnchor);
    if (concealPredicate(landedLine.text)) {
      let found: number | null = null;
      for (let i = landedLine.number + 1; i <= nextDoc.lines; i++) {
        const candidate = nextDoc.line(i);
        if (!concealPredicate(candidate.text)) {
          found = candidate.from;
          break;
        }
      }
      if (found === null) {
        for (let i = landedLine.number - 1; i >= 1; i--) {
          const candidate = nextDoc.line(i);
          if (!concealPredicate(candidate.text)) {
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
}

export function setTodoPriorityOnView(view: EditorView, letter: string, todayStr: string): void {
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
}

export function insertTodoCreationDateOnView(view: EditorView, todayStr: string): void {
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
}

export function setTodoDateTagOnView(view: EditorView, tagKey: 'due' | 't', dateVal: string): void {
  const { state } = view;
  const main = state.selection.main;
  const lineObj = state.doc.lineAt(main.from);
  const relFrom = Math.max(0, main.from - lineObj.from);
  const relTo = Math.max(relFrom, Math.min(lineObj.text.length, main.to - lineObj.from));
  const res = setTodoDateTagOnLine(lineObj.text, tagKey, dateVal, relFrom, relTo);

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
}

export function setTodoRecurrenceOnView(view: EditorView, pattern: string): void {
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
}

export function toggleTodoHiddenOnView(view: EditorView, showHiddenTasks: boolean): void {
  const { state } = view;
  const main = state.selection.main;
  const lineObj = state.doc.lineAt(main.from);
  const updatedLine = toggleHiddenTagOnLine(lineObj.text);

  const hideHidden = !showHiddenTasks;
  let nextAnchor = lineObj.from + updatedLine.length;

  if (hideHidden && isHiddenTodoLine(updatedLine)) {
    let found: number | null = null;
    for (let i = lineObj.number + 1; i <= state.doc.lines; i++) {
      const candidate = state.doc.line(i);
      if (!isHiddenTodoLine(candidate.text)) {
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
}

export function insertTodoTagOnView(
  view: EditorView,
  tagPrefix: '+' | '@',
  name: string = ''
): void {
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
}

export function sortTodoTasksOnView(
  view: EditorView,
  factor: TodoSortFactor,
  direction: TodoSortDirection,
  isDoneArchive: boolean
): void {
  const docText = view.state.doc.toString();
  const lines = docText.split('\n');
  const sortedLines = sortTodoLines(lines, factor, direction, isDoneArchive);
  const sorted = sortedLines.join('\n') + '\n';
  view.dispatch({
    changes: { from: 0, to: view.state.doc.length, insert: sorted },
  });
  view.focus();
}

export function quickAddTodoTaskOnView(
  view: EditorView,
  text: string,
  todayStr: string,
  priority?: string
): void {
  const formatted = priority ? `(${priority}) ${todayStr} ${text}` : `${todayStr} ${text}`;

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
}

export function ensureAllTodoCreationDatesOnView(
  view: EditorView,
  todayStr: string,
  isDoneArchive: boolean
): void {
  const docText = view.state.doc.toString();
  const allLines = docText.split('\n');
  let changed = false;
  const sanitized = allLines.map((l) => {
    const ensured = ensureTodoLineCreationDate(l, todayStr, isDoneArchive);
    if (ensured !== l) changed = true;
    return ensured;
  });

  if (changed) {
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: sanitized.join('\n') },
    });
  }
}

export function toggleTodoDoneOnView(
  view: EditorView,
  options: {
    isDoneArchive: boolean;
    onRestoreTaskToTodo?: (lineIndex: number, rawLine: string) => void;
  }
): void {
  const { state } = view;
  const main = state.selection.main;
  const currentLineObj = state.doc.lineAt(main.from);
  const line = currentLineObj.text;
  const trimmed = line.trim();
  if (!trimmed) return;

  if (options.isDoneArchive && options.onRestoreTaskToTodo) {
    const lineIndex = currentLineObj.number - 1;
    options.onRestoreTaskToTodo(lineIndex, line);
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
}

export function toggleTodoTaskAtLine(
  view: EditorView,
  lineNumber: number,
  options: {
    isSelectMode: boolean;
    isDoneArchive: boolean;
    completionBehavior: TodoCompletionBehavior;
    isCurrentView: () => boolean;
    getActiveView: () => EditorView | null;
    onRestoreTaskToTodo?: (lineIndex: number, rawLine: string) => void;
    onAutoArchiveTask?: (
      completedLine: string,
      previousTodoContent: string,
      spawnedRecurring: boolean
    ) => void;
    onNotify?: (msg: string, opts?: ToastOptions) => void;
    onFallbackChange: (nextDoc: string) => void;
  }
): void {
  if (options.isSelectMode) return;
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
        options.isCurrentView() &&
        (view.hasFocus || document.activeElement === view.contentDOM)
      ) {
        view.contentDOM.blur();
      }
    });
  };

  if (options.isDoneArchive && options.onRestoreTaskToTodo) {
    options.onRestoreTaskToTodo(lineObj.number - 1, lineObj.text);
    ensureUnfocused();
    return;
  }

  const prevDoc = view.state.doc.toString();
  const configuredBehavior = options.completionBehavior;
  const effectiveBehavior =
    configuredBehavior === 'auto-archive' && !options.onAutoArchiveTask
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
    options.onNotify?.(toastMsg, {
      actionLabel: 'Undo',
      onAction: () => {
        const activeView = options.getActiveView();
        if (activeView) {
          activeView.dispatch({
            changes: { from: 0, to: activeView.state.doc.length, insert: prevDoc },
            effects: setTodoEditorFocusEffect.of(false),
          });
          ensureUnfocused();
        } else {
          options.onFallbackChange(prevDoc);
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

  if (docResult.archivedLine && options.onAutoArchiveTask) {
    options.onAutoArchiveTask(docResult.archivedLine, prevDoc, docResult.spawnedRecurring);
    return;
  }

  const toastMsg =
    docResult.nextStatus === 'active'
      ? 'Task reopened'
      : docResult.spawnedRecurring
        ? 'Completed & scheduled next'
        : 'Completed & moved to bottom';
  options.onNotify?.(toastMsg, {
    actionLabel: 'Undo',
    onAction: () => {
      const activeView = options.getActiveView();
      if (activeView) {
        activeView.dispatch({
          changes: { from: 0, to: activeView.state.doc.length, insert: prevDoc },
          effects: setTodoEditorFocusEffect.of(false),
        });
        ensureUnfocused();
      } else {
        options.onFallbackChange(prevDoc);
      }
    },
  });
}

export function toggleTodoCancelledOnView(
  view: EditorView,
  options: {
    isDoneArchive: boolean;
    onRestoreTaskToTodo?: (lineIndex: number, rawLine: string) => void;
  }
): void {
  const { state } = view;
  const main = state.selection.main;
  const currentLineObj = state.doc.lineAt(main.from);
  const line = currentLineObj.text;
  const trimmed = line.trim();
  if (!trimmed) return;

  if (options.isDoneArchive && options.onRestoreTaskToTodo) {
    const lineIndex = currentLineObj.number - 1;
    options.onRestoreTaskToTodo(lineIndex, line);
    view.focus();
    return;
  }

  const currentToday = getLocalTodayString();
  const docText = state.doc.toString();
  const allLines = docText.split('\n');
  const lineIndex = currentLineObj.number - 1;

  if (isCancelledTodoLine(trimmed)) {
    const restored = restoreTodoLineToActive(trimmed);
    allLines.splice(lineIndex, 1);
    const firstClosedIdx = allLines.findIndex((l) => isClosedTodoLine(l));
    if (firstClosedIdx !== -1) {
      allLines.splice(firstClosedIdx, 0, restored);
    } else {
      allLines.unshift(restored);
    }
  } else if (trimmed.startsWith('x ') || trimmed === 'x') {
    allLines[lineIndex] = buildCancelledTodoLine(trimmed, currentToday);
  } else {
    const cancelledLine = buildCancelledTodoLine(trimmed, currentToday);
    allLines.splice(lineIndex, 1);
    allLines.push(cancelledLine);
  }

  const updatedDoc = allLines.join('\n');
  view.dispatch({
    changes: { from: 0, to: state.doc.length, insert: updatedDoc },
  });
  view.focus();
}

export function createTodoKeymap(options: {
  indentStr: string;
  isDoneArchive: () => boolean;
  onOpenSearch: (withReplace: boolean) => void;
  onToggleDone: (view: EditorView) => void;
}) {
  return keymap.of([
    {
      key: 'Mod-f',
      run: () => {
        options.onOpenSearch(false);
        return true;
      },
    },
    {
      key: 'Mod-h',
      run: () => {
        options.onOpenSearch(true);
        return true;
      },
    },
    {
      key: 'Mod-Enter',
      run: (view) => {
        options.onToggleDone(view);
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
        if (options.isDoneArchive()) return false;
        const { state } = view;
        const main = state.selection.main;
        const line = state.doc.lineAt(main.from);
        const lineText = line.text;
        const todayStr = getLocalTodayString();

        const updatedCurrentLine = ensureTodoLineCreationDate(lineText, todayStr, false);
        const newLinePrefix = `${todayStr} `;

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
          changes: { from: main.from, to: main.to, insert: options.indentStr },
          selection: { anchor: main.from + options.indentStr.length },
        });
        return true;
      },
    },
    ...defaultKeymap,
    ...historyKeymap,
  ]);
}
