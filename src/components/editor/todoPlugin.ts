import {
  Decoration,
  DecorationSet,
  EditorView,
  ViewPlugin,
  ViewUpdate,
  WidgetType,
} from '@codemirror/view';
import {
  ChangeSet,
  EditorSelection,
  EditorState,
  Extension,
  Facet,
  Range,
  RangeSetBuilder,
  StateEffect,
  StateField,
  Text,
} from '@codemirror/state';
import { getDateProximityTier } from '../../utils/dateFormatter';
import { extractTodoLineDates, TodoLineDateEntry } from '../../utils/todoDates';
import { isHiddenTodoLine } from '../../utils/todoHidden';
import { isCancelledTodoLine, isClosedTodoLine } from '../../utils/todoStatus';

export type TodoConcealPredicate = (lineText: string) => boolean;

export interface TodoSelectModeConfig {
  enabled: boolean;
  selectedLines: ReadonlySet<number>;
  onToggleLine: ((lineNumber: number) => void) | null;
}

const DEFAULT_SELECT_MODE_CONFIG: TodoSelectModeConfig = {
  enabled: false,
  selectedLines: new Set<number>(),
  onToggleLine: null,
};

export const setTodoEditorFocusEffect = StateEffect.define<boolean>();

const todoEditorFocusField = StateField.define<boolean>({
  create: () => false,
  update(value, tr) {
    for (const effect of tr.effects) {
      if (effect.is(setTodoEditorFocusEffect)) {
        return effect.value;
      }
    }
    return value;
  },
});

const todoFocusChangeExtension = EditorView.focusChangeEffect.of((_, focusing) =>
  setTodoEditorFocusEffect.of(focusing)
);

const todoConcealPredicateFacet = Facet.define<
  TodoConcealPredicate | null,
  TodoConcealPredicate | null
>({
  combine: (values) => values.find((v) => v !== null) ?? null,
});

const todoIsDoneArchiveFacet = Facet.define<boolean, boolean>({
  combine: (values) => values.some(Boolean),
});

const todoSelectModeFacet = Facet.define<TodoSelectModeConfig, TodoSelectModeConfig>({
  combine: (values) => (values.length > 0 ? values[values.length - 1] : DEFAULT_SELECT_MODE_CONFIG),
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
const MAX_TODO_DEC_CACHE = 400;
const projectDecCache = new Map<string, Decoration>();
const contextDecCache = new Map<string, Decoration>();
const priTagDec = Decoration.mark({ class: 'cm-todo-pri-tag' });

function setBoundedDecorationCache(
  cache: Map<string, Decoration>,
  key: string,
  dec: Decoration
): void {
  if (cache.size >= MAX_TODO_DEC_CACHE) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) cache.delete(oldestKey);
  }
  cache.set(key, dec);
}

function getProjectDecoration(tokenWithPlus: string): Decoration {
  const name = tokenWithPlus.slice(1);
  let dec = projectDecCache.get(name);
  if (!dec) {
    dec = Decoration.mark({
      class: 'cm-todo-project',
      attributes: { 'data-todo-project': name },
    });
    setBoundedDecorationCache(projectDecCache, name, dec);
  }
  return dec;
}

function getContextDecoration(tokenWithAt: string): Decoration {
  const name = tokenWithAt.slice(1);
  let dec = contextDecCache.get(name);
  if (!dec) {
    dec = Decoration.mark({
      class: 'cm-todo-context',
      attributes: { 'data-todo-context': name },
    });
    setBoundedDecorationCache(contextDecCache, name, dec);
  }
  return dec;
}
const recDec = Decoration.mark({ class: 'cm-todo-rec' });
const hiddenTagDec = Decoration.mark({ class: 'cm-todo-hidden-tag' });
const hiddenVisibleLineDec = Decoration.line({ class: 'cm-todo-hidden-visible-line' });
const taskLineDec = Decoration.line({ class: 'cm-todo-task-line' });
const taskLineHasSublineDec = Decoration.line({ class: 'cm-todo-task-line-has-subline' });
const concealDateReplaceDec = Decoration.replace({});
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

const PRI_START_RE = /^\(([A-Za-z])\)(?=\s|$)/;
const DUE_RE = /(?:^|\s)(due:(\d{4}-\d{2}-\d{2}))(?=\s|$)/g;
const THRESHOLD_RE = /(?:^|\s)(t:(\d{4}-\d{2}-\d{2}))(?=\s|$)/g;
const PRI_TAG_RE = /(?:^|\s)(pri:[A-Za-z])(?=\s|$)/g;
const PLAIN_DATE_RE = /\b\d{4}-\d{2}-\d{2}\b/g;
const PROJECT_RE = /(?:^|\s)(\+[\w-]+)(?=\s|$)/g;
const CONTEXT_RE = /(?:^|\s)(@[\w-]+)(?=\s|$)/g;
const REC_RE = /(?:^|\s)(rec:\+?\d+[dbwmyDBWMY])(?=\s|$)/g;
const HIDDEN_TAG_RE = /(?:^|\s)(h:1)(?=\s|$)/gi;
const CANCELLED_STATUS_RE = /(?:^|\s)(status:(?:cancelled|canceled|wontdo))(?=\s|$)/gi;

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
      const priMatch = lineText.match(PRI_START_RE);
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
      DUE_RE.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = DUE_RE.exec(lineText)) !== null) {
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
      THRESHOLD_RE.lastIndex = 0;
      while ((match = THRESHOLD_RE.exec(lineText)) !== null) {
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
      PRI_TAG_RE.lastIndex = 0;
      while ((match = PRI_TAG_RE.exec(lineText)) !== null) {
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
      PLAIN_DATE_RE.lastIndex = 0;
      while ((match = PLAIN_DATE_RE.exec(lineText)) !== null) {
        const start = lineFrom + match.index;
        const end = start + match[0].length;
        if (!isOverlapping(start, end)) {
          marks.push({ from: start, to: end, dec: dateDec });
        }
      }

      // 7. Projects: +project
      PROJECT_RE.lastIndex = 0;
      while ((match = PROJECT_RE.exec(lineText)) !== null) {
        const full = match[0];
        const token = match[1];
        const offset = full.indexOf(token);
        const start = lineFrom + match.index + offset;
        const end = start + token.length;
        if (!isOverlapping(start, end)) {
          marks.push({ from: start, to: end, dec: getProjectDecoration(token) });
        }
      }

      // 8. Contexts: @context
      CONTEXT_RE.lastIndex = 0;
      while ((match = CONTEXT_RE.exec(lineText)) !== null) {
        const full = match[0];
        const token = match[1];
        const offset = full.indexOf(token);
        const start = lineFrom + match.index + offset;
        const end = start + token.length;
        if (!isOverlapping(start, end)) {
          marks.push({ from: start, to: end, dec: getContextDecoration(token) });
        }
      }

      // 9. Recurrence tags: rec:+1w, rec:1d, etc.
      REC_RE.lastIndex = 0;
      while ((match = REC_RE.exec(lineText)) !== null) {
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
      HIDDEN_TAG_RE.lastIndex = 0;
      while ((match = HIDDEN_TAG_RE.exec(lineText)) !== null) {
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
      CANCELLED_STATUS_RE.lastIndex = 0;
      while ((match = CANCELLED_STATUS_RE.exec(lineText)) !== null) {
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

const todoSyntaxViewPlugin = ViewPlugin.fromClass(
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

class TodoSublineWidget extends WidgetType {
  readonly signature: string;

  constructor(
    private readonly entries: TodoLineDateEntry[],
    private readonly closedTask: boolean,
    private readonly doneArchiveMode: boolean,
    private readonly hiddenTagTask: boolean,
    private readonly lineNumber: number,
    private readonly selectedTask: boolean
  ) {
    super();
    this.signature = [
      selectedTask ? 'S' : 'U',
      closedTask ? 'C' : 'A',
      doneArchiveMode ? 'D' : 'T',
      hiddenTagTask ? 'H' : 'V',
      entries.map((e) => `${e.combinedText}:${e.tier ?? ''}:${e.isOverdue ? 1 : 0}`).join('|'),
    ].join(';');
  }

  toDOM(view: EditorView): HTMLElement {
    const wrapper = document.createElement('div');
    wrapper.className = 'cm-todo-subline';
    if (this.closedTask && !this.doneArchiveMode) {
      wrapper.classList.add('cm-todo-subline-closed');
    }
    if (this.hiddenTagTask) {
      wrapper.classList.add('cm-todo-subline-hidden');
    }
    if (this.selectedTask) {
      wrapper.classList.add('cm-todo-subline-selected');
    }

    this.entries.forEach((entry, idx) => {
      if (idx > 0) {
        const sep = document.createElement('span');
        sep.className = 'cm-todo-subline-sep';
        sep.setAttribute('aria-hidden', 'true');
        sep.textContent = '·';
        wrapper.appendChild(sep);
      }

      const item = document.createElement('span');
      item.className = `cm-todo-subline-item cm-todo-subdate-${entry.kind}`;

      if (entry.kind === 'due' || entry.kind === 'threshold') {
        const tokenSpan = document.createElement('span');
        tokenSpan.className = 'cm-todo-subdate-token';
        if (entry.tier) {
          tokenSpan.classList.add(`cm-todo-date-tier-${entry.tier}`);
        } else if (!this.closedTask && entry.kind === 'threshold') {
          tokenSpan.classList.add('cm-todo-threshold');
        } else {
          tokenSpan.classList.add('cm-todo-subdate-token-muted');
        }
        if (entry.isOverdue) {
          tokenSpan.classList.add('cm-todo-date-overdue');
        }
        tokenSpan.textContent = entry.tokenText;
        item.appendChild(tokenSpan);

        const hintSpan = document.createElement('span');
        hintSpan.className = entry.isOverdue
          ? 'cm-todo-subdate-hint cm-todo-subdate-hint-overdue'
          : 'cm-todo-subdate-hint';
        hintSpan.textContent = ` (${entry.relativeHint})`;
        item.appendChild(hintSpan);
      } else {
        item.textContent = entry.combinedText;
      }

      wrapper.appendChild(item);
    });

    wrapper.addEventListener('mousedown', (event) => {
      const selectCfg = view.state.facet(todoSelectModeFacet);
      if (selectCfg.enabled) {
        event.preventDefault();
        event.stopPropagation();
      }
    });

    wrapper.addEventListener('click', (event) => {
      const selectCfg = view.state.facet(todoSelectModeFacet);
      if (selectCfg.enabled) {
        event.preventDefault();
        event.stopPropagation();
        let targetLineNumber = this.lineNumber;
        try {
          const pos = view.posAtDOM(wrapper);
          targetLineNumber = view.state.doc.lineAt(
            Math.max(0, Math.min(pos, view.state.doc.length))
          ).number;
        } catch {
          targetLineNumber = this.lineNumber;
        }
        selectCfg.onToggleLine?.(targetLineNumber);
        return;
      }

      try {
        const pos = view.posAtDOM(wrapper);
        const line = view.state.doc.lineAt(Math.max(0, Math.min(pos, view.state.doc.length)));
        view.dispatch({
          selection: { anchor: line.to },
          effects: setTodoEditorFocusEffect.of(true),
          scrollIntoView: true,
        });
        view.focus();
      } catch {
        view.focus();
      }
    });

    return wrapper;
  }

  eq(other: TodoSublineWidget): boolean {
    return this.signature === other.signature;
  }

  ignoreEvent(): boolean {
    return true;
  }
}

function getSelectionTouchedLineNumbers(state: EditorState): Set<number> {
  const touched = new Set<number>();
  for (const range of state.selection.ranges) {
    const startLine = state.doc.lineAt(range.from).number;
    const endLine = range.to === range.from ? startLine : state.doc.lineAt(range.to).number;
    for (let ln = startLine; ln <= endLine; ln++) {
      touched.add(ln);
    }
  }
  return touched;
}

function emitSublineDecorationsForLine(
  lineFrom: number,
  lineTo: number,
  lineNumber: number,
  lineText: string,
  concealPred: TodoConcealPredicate | null,
  isDoneArchive: boolean,
  selectCfg: TodoSelectModeConfig,
  referenceDate: Date,
  emit: (from: number, to: number, dec: Decoration) => void
): void {
  if (!lineText.trim()) return;
  if (concealPred && concealPred(lineText)) return;

  const isClosed = isClosedTodoLine(lineText);
  const { entries, concealRanges } = extractTodoLineDates(lineText, referenceDate, isClosed);
  if (entries.length === 0) return;

  emit(lineFrom, lineFrom, taskLineHasSublineDec);
  for (const r of concealRanges) {
    emit(lineFrom + r.from, lineFrom + r.to, concealDateReplaceDec);
  }

  const isHidden = isHiddenTodoLine(lineText);
  const isSelected = selectCfg.enabled && selectCfg.selectedLines.has(lineNumber);
  emit(
    lineTo,
    lineTo,
    Decoration.widget({
      widget: new TodoSublineWidget(
        entries,
        isClosed,
        isDoneArchive,
        isHidden,
        lineNumber,
        isSelected
      ),
      block: true,
      side: 1,
    })
  );
}

function buildTodoSecondLineDecorations(state: EditorState): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  const concealPred = state.facet(todoConcealPredicateFacet);
  const isDoneArchive = state.facet(todoIsDoneArchiveFacet);
  const selectCfg = state.facet(todoSelectModeFacet);
  const hasFocus = state.field(todoEditorFocusField, false) ?? false;
  const touchedLines =
    !selectCfg.enabled && hasFocus ? getSelectionTouchedLineNumbers(state) : null;
  const referenceDate = new Date();

  const emitToBuilder = (from: number, to: number, dec: Decoration) => {
    builder.add(from, to, dec);
  };

  let lineNumber = 1;
  let lineFrom = 0;
  const iter = state.doc.iterLines();
  while (!iter.next().done) {
    const lineText = iter.value;
    const lineTo = lineFrom + lineText.length;
    if (!touchedLines || !touchedLines.has(lineNumber)) {
      emitSublineDecorationsForLine(
        lineFrom,
        lineTo,
        lineNumber,
        lineText,
        concealPred,
        isDoneArchive,
        selectCfg,
        referenceDate,
        emitToBuilder
      );
    }
    lineFrom = lineTo + 1;
    lineNumber++;
  }

  return builder.finish();
}

function updateTodoSecondLineDecorationsForLines(
  decorations: DecorationSet,
  state: EditorState,
  candidateLines: Set<number>,
  touchedLines: Set<number> | null
): DecorationSet {
  if (candidateLines.size === 0) return decorations;

  const sortedLines = Array.from(candidateLines)
    .filter((ln) => ln >= 1 && ln <= state.doc.lines)
    .sort((a, b) => a - b);
  if (sortedLines.length === 0) return decorations;

  const concealPred = state.facet(todoConcealPredicateFacet);
  const isDoneArchive = state.facet(todoIsDoneArchiveFacet);
  const selectCfg = state.facet(todoSelectModeFacet);
  const referenceDate = new Date();

  const spanRanges: Array<{ from: number; to: number }> = [];
  const addRanges: Range<Decoration>[] = [];
  const emitToArray = (from: number, to: number, dec: Decoration) => {
    addRanges.push(dec.range(from, to));
  };

  for (const ln of sortedLines) {
    const line = state.doc.line(ln);
    const prevSpan = spanRanges[spanRanges.length - 1];
    if (prevSpan && line.from <= prevSpan.to + 1) {
      prevSpan.to = Math.max(prevSpan.to, line.to);
    } else {
      spanRanges.push({ from: line.from, to: line.to });
    }
    if (!touchedLines || !touchedLines.has(ln)) {
      emitSublineDecorationsForLine(
        line.from,
        line.to,
        line.number,
        line.text,
        concealPred,
        isDoneArchive,
        selectCfg,
        referenceDate,
        emitToArray
      );
    }
  }

  let nextDecs = decorations;
  if (spanRanges.length > 0) {
    const minFrom = spanRanges[0].from;
    const maxTo = spanRanges[spanRanges.length - 1].to;
    nextDecs = nextDecs.update({
      filterFrom: minFrom,
      filterTo: maxTo,
      filter: (from, to) => !spanRanges.some((r) => from >= r.from && to <= r.to),
    });
  }

  if (addRanges.length > 0) {
    nextDecs = nextDecs.update({
      add: addRanges,
      sort: true,
    });
  }

  return nextDecs;
}

function updateTodoSecondLineDecorationsOnSelection(
  decorations: DecorationSet,
  startState: EditorState,
  nextState: EditorState
): DecorationSet {
  const selectCfg = nextState.facet(todoSelectModeFacet);
  const hasFocus = nextState.field(todoEditorFocusField, false) ?? false;
  if (selectCfg.enabled || !hasFocus) {
    return decorations;
  }

  const prevTouched = getSelectionTouchedLineNumbers(startState);
  const nextTouched = getSelectionTouchedLineNumbers(nextState);

  const linesToRevealSubline: number[] = [];
  prevTouched.forEach((ln) => {
    if (!nextTouched.has(ln)) linesToRevealSubline.push(ln);
  });

  const removeSpanRanges: Array<{ from: number; to: number }> = [];
  nextTouched.forEach((ln) => {
    if (!prevTouched.has(ln) && ln >= 1 && ln <= nextState.doc.lines) {
      const line = nextState.doc.line(ln);
      if (line.text.trim()) {
        removeSpanRanges.push({ from: line.from, to: line.to });
      }
    }
  });

  if (linesToRevealSubline.length === 0 && removeSpanRanges.length === 0) {
    return decorations;
  }

  const concealPred = nextState.facet(todoConcealPredicateFacet);
  const isDoneArchive = nextState.facet(todoIsDoneArchiveFacet);
  const referenceDate = new Date();
  const addRanges: Range<Decoration>[] = [];

  for (const ln of linesToRevealSubline) {
    if (ln < 1 || ln > nextState.doc.lines) continue;
    const line = nextState.doc.line(ln);
    emitSublineDecorationsForLine(
      line.from,
      line.to,
      line.number,
      line.text,
      concealPred,
      isDoneArchive,
      selectCfg,
      referenceDate,
      (from, to, dec) => {
        addRanges.push(dec.range(from, to));
      }
    );
  }

  let nextDecs = decorations;
  if (removeSpanRanges.length > 0) {
    let minFrom = Infinity;
    let maxTo = -1;
    for (const r of removeSpanRanges) {
      if (r.from < minFrom) minFrom = r.from;
      if (r.to > maxTo) maxTo = r.to;
    }
    nextDecs = nextDecs.update({
      filterFrom: minFrom,
      filterTo: maxTo,
      filter: (from, to) => !removeSpanRanges.some((r) => from >= r.from && to <= r.to),
    });
  }

  if (addRanges.length > 0) {
    nextDecs = nextDecs.update({
      add: addRanges,
      sort: true,
    });
  }

  return nextDecs;
}

const MAX_INCREMENTAL_CHANGED_LINES = 64;

const todoSecondLineDatesField = StateField.define<DecorationSet>({
  create(state) {
    return buildTodoSecondLineDecorations(state);
  },
  update(decorations, tr) {
    if (tr.reconfigured) {
      return buildTodoSecondLineDecorations(tr.state);
    }

    const prevFocus = tr.startState.field(todoEditorFocusField, false) ?? false;
    const nextFocus = tr.state.field(todoEditorFocusField, false) ?? false;
    const nextSelectCfg = tr.state.facet(todoSelectModeFacet);

    if (tr.docChanged) {
      const candidateLines = new Set<number>();
      let tooManyChangedLines = false;

      tr.changes.iterChangedRanges((_fromA, _toA, fromB, toB) => {
        if (tooManyChangedLines) return;
        const startLine = tr.newDoc.lineAt(Math.max(0, Math.min(fromB, tr.newDoc.length))).number;
        const endLine = tr.newDoc.lineAt(Math.max(0, Math.min(toB, tr.newDoc.length))).number;
        if (endLine - startLine + 1 > MAX_INCREMENTAL_CHANGED_LINES) {
          tooManyChangedLines = true;
          return;
        }
        for (let ln = startLine; ln <= endLine; ln++) {
          candidateLines.add(ln);
          if (candidateLines.size > MAX_INCREMENTAL_CHANGED_LINES) {
            tooManyChangedLines = true;
            return;
          }
        }
      });

      if (tooManyChangedLines) {
        return buildTodoSecondLineDecorations(tr.state);
      }

      const nextTouched =
        !nextSelectCfg.enabled && nextFocus ? getSelectionTouchedLineNumbers(tr.state) : null;
      if (nextTouched) {
        nextTouched.forEach((ln) => candidateLines.add(ln));
      }

      const prevSelectCfg = tr.startState.facet(todoSelectModeFacet);
      if (!prevSelectCfg.enabled && prevFocus) {
        const prevTouched = getSelectionTouchedLineNumbers(tr.startState);
        prevTouched.forEach((oldLn) => {
          if (oldLn >= 1 && oldLn <= tr.startState.doc.lines) {
            const oldFrom = tr.startState.doc.line(oldLn).from;
            const mappedFrom = Math.max(
              0,
              Math.min(tr.changes.mapPos(oldFrom, 1), tr.newDoc.length)
            );
            candidateLines.add(tr.newDoc.lineAt(mappedFrom).number);
          }
        });
      }

      const mapped = decorations.map(tr.changes);
      return updateTodoSecondLineDecorationsForLines(mapped, tr.state, candidateLines, nextTouched);
    }

    if (prevFocus !== nextFocus) {
      if (nextSelectCfg.enabled) {
        return decorations;
      }
      if (nextFocus) {
        const nextTouched = getSelectionTouchedLineNumbers(tr.state);
        return updateTodoSecondLineDecorationsForLines(
          decorations,
          tr.state,
          nextTouched,
          nextTouched
        );
      }
      const prevTouched = getSelectionTouchedLineNumbers(tr.startState);
      return updateTodoSecondLineDecorationsForLines(decorations, tr.state, prevTouched, null);
    }

    if (tr.selection) {
      return updateTodoSecondLineDecorationsOnSelection(decorations, tr.startState, tr.state);
    }
    return decorations;
  },
  provide: (field) => EditorView.decorations.from(field),
});

export const todoTxtHighlighter: Extension = [
  todoSyntaxViewPlugin,
  todoEditorFocusField,
  todoFocusChangeExtension,
  todoSecondLineDatesField,
];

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
  let lineFrom = 0;
  const iter = doc.iterLines();

  while (!iter.next().done) {
    const lineText = iter.value;
    const lineTo = lineFrom + lineText.length;
    if (shouldConceal(lineText)) {
      if (runStartFrom === null) {
        runStartFrom = lineFrom;
      }
      runEndTo = lineTo;
    } else if (runStartFrom !== null && runEndTo !== null) {
      builder.add(runStartFrom, runEndTo, hiddenBlockReplacement);
      runStartFrom = null;
      runEndTo = null;
    }
    lineFrom = lineTo + 1;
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
 * Configures whether the editor is displaying the done.txt archive.
 * Archive mode renders completed lines at full contrast without strikethrough.
 */
export function createTodoArchiveModeExtension(isDoneArchive: boolean): Extension {
  return todoIsDoneArchiveFacet.of(isDoneArchive);
}

const selectableLineDec = Decoration.line({ class: 'cm-todo-selectable-line' });
const selectedTaskLineDec = Decoration.line({
  class: 'cm-todo-selectable-line cm-todo-selected-line',
});

class TodoSelectCheckboxWidget extends WidgetType {
  constructor(
    private readonly lineNumber: number,
    private readonly checked: boolean
  ) {
    super();
  }

  toDOM(view: EditorView): HTMLElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = this.checked
      ? 'cm-todo-select-box cm-todo-select-box-checked'
      : 'cm-todo-select-box';
    btn.setAttribute('aria-pressed', this.checked ? 'true' : 'false');
    btn.setAttribute('aria-label', `Select task line ${this.lineNumber}`);

    if (this.checked) {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('width', '11');
      svg.setAttribute('height', '11');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('fill', 'none');
      svg.setAttribute('stroke', 'currentColor');
      svg.setAttribute('stroke-width', '3.2');
      svg.setAttribute('stroke-linecap', 'round');
      svg.setAttribute('stroke-linejoin', 'round');
      svg.setAttribute('aria-hidden', 'true');

      const polyline = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
      polyline.setAttribute('points', '20 6 9 17 4 12');
      svg.appendChild(polyline);
      btn.appendChild(svg);
    }

    btn.addEventListener('mousedown', (event) => {
      event.preventDefault();
      event.stopPropagation();
    });

    btn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      const cfg = view.state.facet(todoSelectModeFacet);
      if (cfg.enabled) {
        cfg.onToggleLine?.(this.lineNumber);
      }
    });

    return btn;
  }

  eq(other: TodoSelectCheckboxWidget): boolean {
    return this.lineNumber === other.lineNumber && this.checked === other.checked;
  }

  ignoreEvent(): boolean {
    return true;
  }
}

function buildTodoSelectDecorations(state: EditorState): DecorationSet {
  const selectCfg = state.facet(todoSelectModeFacet);
  if (!selectCfg.enabled) return Decoration.none;

  const builder = new RangeSetBuilder<Decoration>();
  const concealPred = state.facet(todoConcealPredicateFacet);

  let lineNumber = 1;
  let lineFrom = 0;
  const iter = state.doc.iterLines();
  while (!iter.next().done) {
    const lineText = iter.value;
    const lineTo = lineFrom + lineText.length;
    if (lineText.trim() && (!concealPred || !concealPred(lineText))) {
      const isSelected = selectCfg.selectedLines.has(lineNumber);
      builder.add(lineFrom, lineFrom, isSelected ? selectedTaskLineDec : selectableLineDec);
      builder.add(
        lineFrom,
        lineFrom,
        Decoration.widget({
          widget: new TodoSelectCheckboxWidget(lineNumber, isSelected),
          side: -1,
        })
      );
    }
    lineFrom = lineTo + 1;
    lineNumber++;
  }

  return builder.finish();
}

const todoSelectModeField = StateField.define<DecorationSet>({
  create(state) {
    return buildTodoSelectDecorations(state);
  },
  update(decorations, tr) {
    if (tr.docChanged || tr.reconfigured) {
      return buildTodoSelectDecorations(tr.state);
    }
    return decorations;
  },
  provide: (field) => EditorView.decorations.from(field),
});

const todoSelectDomHandlers = EditorView.domEventHandlers({
  mousedown(event, view) {
    const cfg = view.state.facet(todoSelectModeFacet);
    if (!cfg.enabled) return false;
    event.preventDefault();
    return true;
  },
  click(event, view) {
    const cfg = view.state.facet(todoSelectModeFacet);
    if (!cfg.enabled) return false;

    const target = event.target as HTMLElement | null;
    if (target?.closest('.cm-todo-select-box') || target?.closest('.cm-todo-subline')) {
      return true;
    }

    const lineEl = target?.closest('.cm-line') as HTMLElement | null;
    if (!lineEl) return true;

    try {
      const pos = view.posAtDOM(lineEl);
      const line = view.state.doc.lineAt(Math.max(0, Math.min(pos, view.state.doc.length)));
      if (!line.text.trim()) return true;
      const concealPred = view.state.facet(todoConcealPredicateFacet);
      if (concealPred && concealPred(line.text)) return true;
      cfg.onToggleLine?.(line.number);
    } catch {
      return true;
    }
    event.preventDefault();
    return true;
  },
});

/**
 * Configures interactive multi-select bulk triage mode in todo.txt / done.txt.
 * Keeps syntax highlighting and two-line date summaries intact while preventing keyboard edits.
 */
export function createTodoSelectModeExtension(config: TodoSelectModeConfig): Extension {
  if (!config.enabled) {
    return [todoSelectModeFacet.of(DEFAULT_SELECT_MODE_CONFIG)];
  }
  return [
    todoSelectModeFacet.of(config),
    EditorView.editable.of(false),
    todoSelectModeField,
    todoSelectDomHandlers,
  ];
}

export interface TodoTaskCheckboxConfig {
  onToggleTask: (view: EditorView, lineNumber: number) => void;
}

const todoTaskCheckboxFacet = Facet.define<
  TodoTaskCheckboxConfig | null,
  TodoTaskCheckboxConfig | null
>({
  combine: (values) => values.find((v) => v !== null) ?? null,
});

class TodoTaskCheckboxWidget extends WidgetType {
  constructor(
    private readonly lineNumber: number,
    private readonly isClosed: boolean,
    private readonly isCancelled: boolean,
    private readonly isDoneArchive: boolean
  ) {
    super();
  }

  toDOM(view: EditorView): HTMLElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.tabIndex = -1;
    btn.contentEditable = 'false';
    btn.className = this.isCancelled
      ? 'cm-todo-task-checkbox cm-todo-task-checkbox-cancelled'
      : this.isClosed
        ? 'cm-todo-task-checkbox cm-todo-task-checkbox-checked'
        : 'cm-todo-task-checkbox';
    btn.setAttribute('aria-pressed', this.isClosed ? 'true' : 'false');
    btn.setAttribute(
      'aria-label',
      this.isDoneArchive
        ? `Restore task line ${this.lineNumber} to todo.txt`
        : `Toggle task line ${this.lineNumber}`
    );

    if (this.isCancelled) {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('width', '10');
      svg.setAttribute('height', '10');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('fill', 'none');
      svg.setAttribute('stroke', 'currentColor');
      svg.setAttribute('stroke-width', '3.2');
      svg.setAttribute('stroke-linecap', 'round');
      svg.setAttribute('aria-hidden', 'true');

      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      line.setAttribute('x1', '5');
      line.setAttribute('y1', '12');
      line.setAttribute('x2', '19');
      line.setAttribute('y2', '12');
      svg.appendChild(line);
      btn.appendChild(svg);
    } else if (this.isClosed) {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('width', '11');
      svg.setAttribute('height', '11');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('fill', 'none');
      svg.setAttribute('stroke', 'currentColor');
      svg.setAttribute('stroke-width', '3.2');
      svg.setAttribute('stroke-linecap', 'round');
      svg.setAttribute('stroke-linejoin', 'round');
      svg.setAttribute('aria-hidden', 'true');

      const polyline = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
      polyline.setAttribute('points', '20 6 9 17 4 12');
      svg.appendChild(polyline);
      btn.appendChild(svg);
    }

    btn.addEventListener('mousedown', (event) => {
      event.preventDefault();
      event.stopPropagation();
    });

    btn.addEventListener('pointerdown', (event) => {
      event.stopPropagation();
      if (event.pointerType === 'mouse') {
        event.preventDefault();
      }
    });

    btn.addEventListener(
      'touchstart',
      (event) => {
        event.stopPropagation();
      },
      { passive: true }
    );

    btn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();

      let targetLineNumber = this.lineNumber;
      try {
        const pos = view.posAtDOM(btn);
        targetLineNumber = view.state.doc.lineAt(
          Math.max(0, Math.min(pos, view.state.doc.length))
        ).number;
      } catch {
        targetLineNumber = this.lineNumber;
      }

      const cfg = view.state.facet(todoTaskCheckboxFacet);
      cfg?.onToggleTask?.(view, targetLineNumber);
    });

    return btn;
  }

  eq(other: TodoTaskCheckboxWidget): boolean {
    return (
      this.lineNumber === other.lineNumber &&
      this.isClosed === other.isClosed &&
      this.isCancelled === other.isCancelled &&
      this.isDoneArchive === other.isDoneArchive
    );
  }

  ignoreEvent(): boolean {
    return true;
  }
}

function buildTodoTaskCheckboxDecorationForLine(
  lineNumber: number,
  lineText: string,
  concealPred: TodoConcealPredicate | null,
  isDoneArchive: boolean
): Decoration | null {
  if (!lineText.trim()) return null;
  if (concealPred && concealPred(lineText)) return null;

  const trimmed = lineText.trim();
  const isCancelled = !isDoneArchive && isCancelledTodoLine(trimmed);
  const isClosed = isDoneArchive || isClosedTodoLine(trimmed) || isCancelled;

  return Decoration.widget({
    widget: new TodoTaskCheckboxWidget(lineNumber, isClosed, isCancelled, isDoneArchive),
    side: -1,
  });
}

function buildTodoTaskCheckboxDecorations(state: EditorState): DecorationSet {
  const cfg = state.facet(todoTaskCheckboxFacet);
  const selectCfg = state.facet(todoSelectModeFacet);
  if (!cfg || selectCfg.enabled) return Decoration.none;

  const builder = new RangeSetBuilder<Decoration>();
  const concealPred = state.facet(todoConcealPredicateFacet);
  const isDoneArchive = state.facet(todoIsDoneArchiveFacet);

  let lineNumber = 1;
  let lineFrom = 0;
  const iter = state.doc.iterLines();
  while (!iter.next().done) {
    const lineText = iter.value;
    const dec = buildTodoTaskCheckboxDecorationForLine(
      lineNumber,
      lineText,
      concealPred,
      isDoneArchive
    );
    if (dec) {
      builder.add(lineFrom, lineFrom, dec);
    }
    lineFrom += lineText.length + 1;
    lineNumber++;
  }

  return builder.finish();
}

function updateTodoTaskCheckboxDecorationsIncremental(
  decorations: DecorationSet,
  tr: {
    startState: EditorState;
    state: EditorState;
    newDoc: Text;
    changes: ChangeSet;
  }
): DecorationSet {
  const cfg = tr.state.facet(todoTaskCheckboxFacet);
  const selectCfg = tr.state.facet(todoSelectModeFacet);
  if (!cfg || selectCfg.enabled) return Decoration.none;

  const candidateLines = new Set<number>();
  let tooManyChangedLines = false;
  tr.changes.iterChangedRanges((_fromA, _toA, fromB, toB) => {
    if (tooManyChangedLines) return;
    const startLine = tr.newDoc.lineAt(Math.max(0, Math.min(fromB, tr.newDoc.length))).number;
    const endLine = tr.newDoc.lineAt(Math.max(0, Math.min(toB, tr.newDoc.length))).number;
    if (endLine - startLine + 1 > MAX_INCREMENTAL_CHANGED_LINES) {
      tooManyChangedLines = true;
      return;
    }
    for (let ln = startLine; ln <= endLine; ln++) {
      candidateLines.add(ln);
      if (candidateLines.size > MAX_INCREMENTAL_CHANGED_LINES) {
        tooManyChangedLines = true;
        return;
      }
    }
  });

  if (tooManyChangedLines || candidateLines.size === 0) {
    return buildTodoTaskCheckboxDecorations(tr.state);
  }

  const concealPred = tr.state.facet(todoConcealPredicateFacet);
  const isDoneArchive = tr.state.facet(todoIsDoneArchiveFacet);
  const sortedLines = Array.from(candidateLines).sort((a, b) => a - b);

  const spanRanges: Array<{ from: number; to: number }> = [];
  const addRanges: Range<Decoration>[] = [];

  for (const ln of sortedLines) {
    if (ln < 1 || ln > tr.newDoc.lines) continue;
    const line = tr.newDoc.line(ln);
    const prevSpan = spanRanges[spanRanges.length - 1];
    if (prevSpan && line.from <= prevSpan.to + 1) {
      prevSpan.to = Math.max(prevSpan.to, line.to);
    } else {
      spanRanges.push({ from: line.from, to: line.to });
    }
    const dec = buildTodoTaskCheckboxDecorationForLine(
      line.number,
      line.text,
      concealPred,
      isDoneArchive
    );
    if (dec) {
      addRanges.push(dec.range(line.from, line.from));
    }
  }

  let nextDecs = decorations.map(tr.changes);
  if (spanRanges.length > 0) {
    const minFrom = spanRanges[0].from;
    const maxTo = spanRanges[spanRanges.length - 1].to;
    nextDecs = nextDecs.update({
      filterFrom: minFrom,
      filterTo: maxTo,
      filter: (from, to) => !spanRanges.some((r) => from >= r.from && to <= r.to),
    });
  }
  if (addRanges.length > 0) {
    nextDecs = nextDecs.update({
      add: addRanges,
      sort: true,
    });
  }
  return nextDecs;
}

export const todoTaskCheckboxField = StateField.define<DecorationSet>({
  create(state) {
    return buildTodoTaskCheckboxDecorations(state);
  },
  update(decorations, tr) {
    if (tr.reconfigured) {
      return buildTodoTaskCheckboxDecorations(tr.state);
    }
    if (tr.docChanged) {
      if (tr.startState.doc.lines === tr.newDoc.lines) {
        return updateTodoTaskCheckboxDecorationsIncremental(decorations, tr);
      }
      return buildTodoTaskCheckboxDecorations(tr.state);
    }
    return decorations;
  },
  provide: (field) => EditorView.decorations.from(field),
});

/**
 * Configures interactive cursor-free checkboxes for todo.txt and done.txt tasks.
 */
export function createTodoTaskCheckboxExtension(config: TodoTaskCheckboxConfig | null): Extension {
  if (!config) return [];
  return [todoTaskCheckboxFacet.of(config), todoTaskCheckboxField];
}
