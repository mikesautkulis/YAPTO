import {
  Decoration,
  DecorationSet,
  EditorView,
  ViewPlugin,
  ViewUpdate,
  WidgetType,
} from '@codemirror/view';
import {
  EditorSelection,
  EditorState,
  Extension,
  Facet,
  RangeSetBuilder,
  StateField,
  Text,
} from '@codemirror/state';
import { getDateProximityTier } from '../../utils/dateFormatter';
import { isHiddenTodoLine } from '../../utils/todoHidden';
import { isCancelledTodoLine } from '../../utils/todoStatus';

export type TodoConcealPredicate = (lineText: string) => boolean;

export const todoConcealPredicateFacet = Facet.define<
  TodoConcealPredicate | null,
  TodoConcealPredicate | null
>({
  combine: (values) => values.find((v) => v !== null) ?? null,
});

export const todoIsDoneArchiveFacet = Facet.define<boolean, boolean>({
  combine: (values) => values.some(Boolean),
});

const priADec = Decoration.mark({ class: 'cm-todo-pri-a' });
const priBDec = Decoration.mark({ class: 'cm-todo-pri-b' });
const priCDec = Decoration.mark({ class: 'cm-todo-pri-c' });
const priDDec = Decoration.mark({ class: 'cm-todo-pri-d' });
const priLDec = Decoration.mark({ class: 'cm-todo-pri-l' });
const priWDec = Decoration.mark({ class: 'cm-todo-pri-w' });
const priZDec = Decoration.mark({ class: 'cm-todo-pri-z' });
const priOtherDec = Decoration.mark({ class: 'cm-todo-pri-other' });

const dateTierADec = Decoration.mark({ class: 'cm-todo-date-tier-a' });
const dateTierAOverdueDec = Decoration.mark({ class: 'cm-todo-date-tier-a cm-todo-date-overdue' });
const dateTierBDec = Decoration.mark({ class: 'cm-todo-date-tier-b' });
const dateTierCDec = Decoration.mark({ class: 'cm-todo-date-tier-c' });
const dateTierDDec = Decoration.mark({ class: 'cm-todo-date-tier-d' });
const dateTierEDec = Decoration.mark({ class: 'cm-todo-date-tier-e' });

const dateDec = Decoration.mark({ class: 'cm-todo-date' });
const projectDec = Decoration.mark({ class: 'cm-todo-project' });
const contextDec = Decoration.mark({ class: 'cm-todo-context' });
const priTagDec = Decoration.mark({ class: 'cm-todo-pri-tag' });
const recDec = Decoration.mark({ class: 'cm-todo-rec' });
const hiddenTagDec = Decoration.mark({ class: 'cm-todo-hidden-tag' });
const hiddenVisibleLineDec = Decoration.line({ class: 'cm-todo-hidden-visible-line' });
const taskLineDec = Decoration.line({ class: 'cm-todo-task-line' });
const doneLineDec = Decoration.line({ class: 'cm-todo-done-line' });
const doneMarkDec = Decoration.mark({ class: 'cm-todo-done-mark' });
const cancelledLineDec = Decoration.line({ class: 'cm-todo-cancelled-line' });
const cancelledMarkDec = Decoration.mark({ class: 'cm-todo-cancelled-mark' });
const cancelledTagDec = Decoration.mark({ class: 'cm-todo-cancelled-tag' });

function getPriorityDecoration(letter: string) {
  const upper = letter.toUpperCase();
  if (upper === 'A') return priADec;
  if (upper === 'B') return priBDec;
  if (upper === 'C') return priCDec;
  if (upper === 'D') return priDDec;
  if (upper === 'L') return priLDec;
  if (upper === 'W') return priWDec;
  if (upper === 'Z') return priZDec;
  return priOtherDec;
}

function getDateProximityDecoration(dateStr: string) {
  const result = getDateProximityTier(dateStr);
  if (result.tier === 'a') {
    return result.isOverdue ? dateTierAOverdueDec : dateTierADec;
  }
  if (result.tier === 'b') return dateTierBDec;
  if (result.tier === 'c') return dateTierCDec;
  if (result.tier === 'd') return dateTierDDec;
  return dateTierEDec;
}

interface MarkRange {
  from: number;
  to: number;
  dec: Decoration;
}

function buildTodoDecorations(view: EditorView): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  const concealPred = view.state.facet(todoConcealPredicateFacet);
  const isDoneArchive = view.state.facet(todoIsDoneArchiveFacet);
  let lastLineNo = 0;

  for (const { from, to } of view.visibleRanges) {
    let pos = from;
    while (pos <= to) {
      const line = view.state.doc.lineAt(pos);
      if (line.number <= lastLineNo) {
        pos = line.to + 1;
        continue;
      }
      lastLineNo = line.number;

      const lineText = line.text;
      const lineFrom = line.from;
      const isHidden = isHiddenTodoLine(lineText);

      if (concealPred && concealPred(lineText)) {
        pos = line.to + 1;
        continue;
      }

      const marks: MarkRange[] = [];
      const isNonEmpty = lineText.trim().length > 0;
      const hasDonePrefix = lineText.startsWith('x ') || lineText === 'x';
      const isCancelled = isCancelledTodoLine(lineText);
      const isDone = hasDonePrefix && !isCancelled;

      // 1. Line decoration for non-empty tasks (horizontal divider), completed/cancelled tasks, and visible hidden tasks
      if (isNonEmpty) {
        builder.add(lineFrom, lineFrom, taskLineDec);
      }
      if (isCancelled) {
        if (!isDoneArchive) {
          builder.add(lineFrom, lineFrom, cancelledLineDec);
        }
        if (hasDonePrefix) {
          marks.push({
            from: lineFrom,
            to: Math.min(line.to, lineFrom + (lineText.startsWith('x ') ? 2 : 1)),
            dec: cancelledMarkDec,
          });
        }
      } else if (isDone) {
        if (!isDoneArchive) {
          builder.add(lineFrom, lineFrom, doneLineDec);
        }
        marks.push({
          from: lineFrom,
          to: Math.min(line.to, lineFrom + (lineText.startsWith('x ') ? 2 : 1)),
          dec: doneMarkDec,
        });
      }
      if (isHidden) {
        builder.add(lineFrom, lineFrom, hiddenVisibleLineDec);
      }

      // 2. Priority at line start: e.g. "(A) "
      const priMatch = lineText.match(/^\(([A-Za-z])\)(?=\s|$)/);
      if (priMatch) {
        marks.push({
          from: lineFrom,
          to: lineFrom + priMatch[0].length,
          dec: getPriorityDecoration(priMatch[1]),
        });
      }

      // Helper to test if a subrange is already claimed
      const isOverlapping = (start: number, end: number) => {
        return marks.some((m) => Math.max(start, m.from) < Math.min(end, m.to));
      };

      // 3. Due dates: due:YYYY-MM-DD
      const dueRegex = /(?:^|\s)(due:(\d{4}-\d{2}-\d{2}))(?=\s|$)/g;
      let match: RegExpExecArray | null;
      while ((match = dueRegex.exec(lineText)) !== null) {
        const full = match[0];
        const token = match[1];
        const dateStr = match[2];
        const offset = full.indexOf(token);
        const start = lineFrom + match.index + offset;
        const end = start + token.length;
        if (!isOverlapping(start, end)) {
          marks.push({ from: start, to: end, dec: getDateProximityDecoration(dateStr) });
        }
      }

      // 4. Threshold dates: t:YYYY-MM-DD
      const tRegex = /(?:^|\s)(t:(\d{4}-\d{2}-\d{2}))(?=\s|$)/g;
      while ((match = tRegex.exec(lineText)) !== null) {
        const full = match[0];
        const token = match[1];
        const dateStr = match[2];
        const offset = full.indexOf(token);
        const start = lineFrom + match.index + offset;
        const end = start + token.length;
        if (!isOverlapping(start, end)) {
          marks.push({ from: start, to: end, dec: getDateProximityDecoration(dateStr) });
        }
      }

      // 5. Preserved priority tags on done lines: pri:A
      const priTagRegex = /(?:^|\s)(pri:[A-Za-z])(?=\s|$)/g;
      while ((match = priTagRegex.exec(lineText)) !== null) {
        const full = match[0];
        const token = match[1];
        const offset = full.indexOf(token);
        const start = lineFrom + match.index + offset;
        const end = start + token.length;
        if (!isOverlapping(start, end)) {
          marks.push({ from: start, to: end, dec: priTagDec });
        }
      }

      // 6. Dates: YYYY-MM-DD (creation / completion dates)
      const dateRegex = /\b\d{4}-\d{2}-\d{2}\b/g;
      while ((match = dateRegex.exec(lineText)) !== null) {
        const start = lineFrom + match.index;
        const end = start + match[0].length;
        if (!isOverlapping(start, end)) {
          marks.push({ from: start, to: end, dec: dateDec });
        }
      }

      // 7. Projects: +project
      const projRegex = /(?:^|\s)(\+[\w-]+)(?=\s|$)/g;
      while ((match = projRegex.exec(lineText)) !== null) {
        const full = match[0];
        const token = match[1];
        const offset = full.indexOf(token);
        const start = lineFrom + match.index + offset;
        const end = start + token.length;
        if (!isOverlapping(start, end)) {
          marks.push({ from: start, to: end, dec: projectDec });
        }
      }

      // 8. Contexts: @context
      const ctxRegex = /(?:^|\s)(@[\w-]+)(?=\s|$)/g;
      while ((match = ctxRegex.exec(lineText)) !== null) {
        const full = match[0];
        const token = match[1];
        const offset = full.indexOf(token);
        const start = lineFrom + match.index + offset;
        const end = start + token.length;
        if (!isOverlapping(start, end)) {
          marks.push({ from: start, to: end, dec: contextDec });
        }
      }

      // 9. Recurrence tags: rec:+1w, rec:1d, etc.
      const recRegex = /(?:^|\s)(rec:\+?\d+[dbwmyDBWMY])(?=\s|$)/g;
      while ((match = recRegex.exec(lineText)) !== null) {
        const full = match[0];
        const token = match[1];
        const offset = full.indexOf(token);
        const start = lineFrom + match.index + offset;
        const end = start + token.length;
        if (!isOverlapping(start, end)) {
          marks.push({ from: start, to: end, dec: recDec });
        }
      }

      // 10. Hidden tags: h:1
      const hiddenRegex = /(?:^|\s)(h:1)(?=\s|$)/gi;
      while ((match = hiddenRegex.exec(lineText)) !== null) {
        const full = match[0];
        const token = match[1];
        const offset = full.indexOf(token);
        const start = lineFrom + match.index + offset;
        const end = start + token.length;
        if (!isOverlapping(start, end)) {
          marks.push({ from: start, to: end, dec: hiddenTagDec });
        }
      }

      // 11. Cancelled / won't-do status tags: status:cancelled, status:canceled, status:wontdo
      const cancelledStatusRegex = /(?:^|\s)(status:(?:cancelled|canceled|wontdo))(?=\s|$)/gi;
      while ((match = cancelledStatusRegex.exec(lineText)) !== null) {
        const full = match[0];
        const token = match[1];
        const offset = full.indexOf(token);
        const start = lineFrom + match.index + offset;
        const end = start + token.length;
        if (!isOverlapping(start, end)) {
          marks.push({ from: start, to: end, dec: cancelledTagDec });
        }
      }

      // Sort all marks in this line by starting offset
      marks.sort((a, b) => a.from - b.from || a.to - b.to);

      // Add to builder in order
      for (const m of marks) {
        builder.add(m.from, m.to, m.dec);
      }

      pos = line.to + 1;
    }
  }

  return builder.finish();
}

export const todoTxtHighlighter = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;

    constructor(view: EditorView) {
      this.decorations = buildTodoDecorations(view);
    }

    update(update: ViewUpdate) {
      if (
        update.docChanged ||
        update.viewportChanged ||
        update.transactions.some((tr) => tr.reconfigured)
      ) {
        this.decorations = buildTodoDecorations(update.view);
      }
    }
  },
  {
    decorations: (v) => v.decorations,
  }
);

class HiddenTodoBlockWidget extends WidgetType {
  toDOM() {
    const div = document.createElement('div');
    div.className = 'cm-todo-hidden-block';
    div.setAttribute('aria-hidden', 'true');
    return div;
  }

  eq() {
    return true;
  }

  ignoreEvent() {
    return true;
  }
}

const hiddenBlockReplacement = Decoration.replace({
  widget: new HiddenTodoBlockWidget(),
  block: true,
});

function buildConcealedLineDecorations(
  doc: Text,
  shouldConceal: TodoConcealPredicate | null
): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  if (!shouldConceal) return builder.finish();

  let runStartFrom: number | null = null;
  let runEndTo: number | null = null;

  for (let i = 1; i <= doc.lines; i++) {
    const line = doc.line(i);
    if (shouldConceal(line.text)) {
      if (runStartFrom === null) {
        runStartFrom = line.from;
      }
      runEndTo = line.to;
    } else if (runStartFrom !== null && runEndTo !== null) {
      builder.add(runStartFrom, runEndTo, hiddenBlockReplacement);
      runStartFrom = null;
      runEndTo = null;
    }
  }

  if (runStartFrom !== null && runEndTo !== null) {
    builder.add(runStartFrom, runEndTo, hiddenBlockReplacement);
  }

  return builder.finish();
}

const hiddenLinesField = StateField.define<DecorationSet>({
  create(state) {
    return buildConcealedLineDecorations(state.doc, state.facet(todoConcealPredicateFacet));
  },
  update(decorations, tr) {
    if (tr.docChanged || tr.reconfigured) {
      return buildConcealedLineDecorations(tr.newDoc, tr.state.facet(todoConcealPredicateFacet));
    }
    return decorations;
  },
  provide: (field) => EditorView.decorations.from(field),
});

function findNearestVisiblePosition(
  doc: Text,
  fromLineNum: number,
  preferDown: boolean,
  shouldConceal: TodoConcealPredicate
): number | null {
  const step = preferDown ? 1 : -1;
  for (let i = fromLineNum + step; i >= 1 && i <= doc.lines; i += step) {
    const line = doc.line(i);
    if (!shouldConceal(line.text)) {
      return preferDown ? line.from : line.to;
    }
  }
  for (let i = fromLineNum - step; i >= 1 && i <= doc.lines; i -= step) {
    const line = doc.line(i);
    if (!shouldConceal(line.text)) {
      return preferDown ? line.to : line.from;
    }
  }
  return null;
}

const hiddenLinesGuardFilter = EditorState.transactionFilter.of((tr) => {
  const concealPred = tr.state.facet(todoConcealPredicateFacet);
  if (!concealPred) return tr;

  // Prevent accidental Backspace/Delete across concealed lines that would merge or destroy filtered/hidden tasks
  if (tr.docChanged && (tr.isUserEvent('delete.backward') || tr.isUserEvent('delete.forward'))) {
    const startPred = tr.startState.facet(todoConcealPredicateFacet) || concealPred;
    let touchesHiddenBoundary = false;
    tr.changes.iterChanges((fromA, toA) => {
      if (fromA < toA) {
        const startLine = tr.startState.doc.lineAt(fromA);
        const endLine = tr.startState.doc.lineAt(toA);
        if (
          startLine.number !== endLine.number &&
          (startPred(startLine.text) || startPred(endLine.text))
        ) {
          touchesHiddenBoundary = true;
        }
      }
    });
    if (touchesHiddenBoundary) {
      return [];
    }
  }

  // Skip cursor movement over concealed lines so ArrowUp/ArrowDown navigate smoothly
  if (!tr.docChanged && tr.selection && tr.isUserEvent('select')) {
    const main = tr.selection.main;
    if (main.empty) {
      const targetLine = tr.newDoc.lineAt(main.head);
      if (concealPred(targetLine.text)) {
        const prevHead = tr.startState.selection.main.head;
        const movingDown = main.head >= prevHead;
        const nextPos = findNearestVisiblePosition(
          tr.newDoc,
          targetLine.number,
          movingDown,
          concealPred
        );
        if (nextPos !== null) {
          return {
            selection: EditorSelection.cursor(nextPos),
            scrollIntoView: tr.scrollIntoView,
          };
        }
      }
    }
  }

  return tr;
});

/**
 * Returns CodeMirror extensions that conceal lines matching `shouldConceal`.
 */
export function createTodoLineFilterExtension(
  shouldConceal: TodoConcealPredicate | null
): Extension {
  if (!shouldConceal) return [];
  return [todoConcealPredicateFacet.of(shouldConceal), hiddenLinesField, hiddenLinesGuardFilter];
}

/**
 * Convenience wrapper for concealing only `h:1` lines.
 */
export function createTodoHiddenExtension(hideHidden: boolean): Extension {
  return createTodoLineFilterExtension(hideHidden ? isHiddenTodoLine : null);
}

/**
 * Configures whether the editor is displaying the done.txt archive.
 * Archive mode renders completed lines at full contrast without strikethrough.
 */
export function createTodoArchiveModeExtension(isDoneArchive: boolean): Extension {
  return todoIsDoneArchiveFacet.of(isDoneArchive);
}
