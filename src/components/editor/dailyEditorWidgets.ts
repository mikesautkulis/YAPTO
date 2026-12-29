import React from 'react';
import {
  Decoration,
  DecorationSet,
  EditorView,
  ViewPlugin,
  ViewUpdate,
  WidgetType,
} from '@codemirror/view';
import { RangeSetBuilder, StateEffect } from '@codemirror/state';
import type { AppSettings } from '../../types';
import { computeDailyDateHeadingProgress } from '../../utils/dailyNotes';
import { parseDailyNoteReminders, sortRemindersByDocumentOrder } from '../../utils/dailyReminders';
import { decorationSetsEqual } from '../../utils/markdownSpellcheck';
import { isRangeVisible } from './markdownExtensions';

export const refreshDailyReminderEffect = StateEffect.define<null>();
export const refreshDailyHeadingProgressEffect = StateEffect.define<null>();

function buildDailyReminderDecorations(view: EditorView, dateFormat: string): DecorationSet {
  const visibleRanges = view.visibleRanges;
  if (visibleRanges.length === 0) return Decoration.none;
  const builder = new RangeSetBuilder<Decoration>();
  const docText = view.state.doc.toString();
  const reminders = sortRemindersByDocumentOrder(
    parseDailyNoteReminders(docText, { dailyNotesDateFormat: dateFormat })
  );
  let lastTo = -1;

  for (const rem of reminders) {
    const lineNo = rem.lineIndex + 1;
    if (lineNo < 1 || lineNo > view.state.doc.lines) continue;
    const line = view.state.doc.line(lineNo);
    const from = line.from + rem.tokenFromOffset;
    const to = line.from + rem.tokenToOffset;
    if (from < to && from >= lastTo && to <= line.to && isRangeVisible(from, to, visibleRanges)) {
      const offsetNote =
        rem.offsetLabels.length > 0 ? ` · alerts ${rem.offsetLabels.join(' ')}` : '';
      builder.add(
        from,
        to,
        Decoration.mark({
          class: 'cm-daily-reminder',
          attributes: {
            spellcheck: 'false',
            title: `Reminder · ${rem.targetDateIso} ${rem.displayTimeRange}${offsetNote}`,
          },
        })
      );
      lastTo = to;
    }
  }

  return builder.finish();
}

export function createDailyReminderExtension(enabled: boolean, dateFormat: string) {
  if (!enabled) return [];
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      timer: ReturnType<typeof setTimeout> | null = null;
      destroyed = false;
      constructor(view: EditorView) {
        this.decorations = buildDailyReminderDecorations(view, dateFormat);
      }
      scheduleRefresh(targetView: EditorView, delayMs = 220) {
        if (this.timer) clearTimeout(this.timer);
        this.timer = setTimeout(() => {
          this.timer = null;
          if (this.destroyed) return;
          if (targetView.composing) {
            this.scheduleRefresh(targetView, 220);
            return;
          }
          targetView.dispatch({ effects: refreshDailyReminderEffect.of(null) });
        }, delayMs);
      }
      update(update: ViewUpdate) {
        const forced = update.transactions.some((tr) =>
          tr.effects.some((ef) => ef.is(refreshDailyReminderEffect))
        );
        if (forced || (update.viewportChanged && !update.docChanged)) {
          const rebuilt = buildDailyReminderDecorations(update.view, dateFormat);
          if (!decorationSetsEqual(this.decorations, rebuilt)) {
            this.decorations = rebuilt;
          }
          return;
        }
        if (update.docChanged) {
          this.decorations = this.decorations.map(update.changes);
          this.scheduleRefresh(update.view, 220);
        }
      }
      destroy() {
        this.destroyed = true;
        if (this.timer) {
          clearTimeout(this.timer);
          this.timer = null;
        }
      }
    },
    {
      decorations: (v) => v.decorations,
    }
  );
}

class DailyHeadingProgressWidget extends WidgetType {
  constructor(
    readonly lineIndex: number,
    readonly isoDate: string | null,
    readonly headingTitle: string,
    readonly completedCount: number,
    readonly totalCount: number,
    readonly rollCount: number,
    readonly isPast: boolean
  ) {
    super();
  }

  eq(other: DailyHeadingProgressWidget) {
    return (
      other.lineIndex === this.lineIndex &&
      other.isoDate === this.isoDate &&
      other.headingTitle === this.headingTitle &&
      other.completedCount === this.completedCount &&
      other.totalCount === this.totalCount &&
      other.rollCount === this.rollCount &&
      other.isPast === this.isPast
    );
  }

  toDOM() {
    const wrapper = document.createElement('span');
    wrapper.className = 'cm-daily-heading-meta';
    wrapper.setAttribute('contenteditable', 'false');

    const blockFocus = (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
    };
    wrapper.addEventListener('mousedown', blockFocus);
    wrapper.addEventListener('pointerdown', blockFocus);

    if (this.totalCount > 0) {
      const countEl = document.createElement('span');
      const isComplete = this.completedCount === this.totalCount;
      countEl.className = isComplete
        ? 'cm-daily-heading-count cm-daily-heading-count-complete'
        : 'cm-daily-heading-count';
      countEl.textContent = `${this.completedCount}/${this.totalCount}`;
      countEl.title = `${this.completedCount} of ${this.totalCount} completed`;
      wrapper.appendChild(countEl);
    }

    return wrapper;
  }

  ignoreEvent() {
    return true;
  }
}

function buildDailyHeadingProgressDecorations(
  view: EditorView,
  settings: AppSettings
): DecorationSet {
  const visibleRanges = view.visibleRanges;
  if (visibleRanges.length === 0) return Decoration.none;
  const builder = new RangeSetBuilder<Decoration>();
  const docText = view.state.doc.toString();
  const progressList = computeDailyDateHeadingProgress(docText, settings);

  for (const stat of progressList) {
    if (stat.totalCount === 0) continue;
    const rollCount = 0;
    const lineNo = stat.lineIndex + 1;
    if (lineNo < 1 || lineNo > view.state.doc.lines) continue;
    const line = view.state.doc.line(lineNo);
    if (!isRangeVisible(line.from, line.to, visibleRanges)) continue;
    builder.add(
      line.to,
      line.to,
      Decoration.widget({
        widget: new DailyHeadingProgressWidget(
          stat.lineIndex,
          stat.isoDate,
          stat.titleText,
          stat.completedCount,
          stat.totalCount,
          rollCount,
          stat.isPast
        ),
        side: 1,
      })
    );
  }

  return builder.finish();
}

export function createDailyHeadingProgressExtension(
  enabled: boolean,
  settingsRef: React.MutableRefObject<AppSettings>
) {
  if (!enabled) return [];
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      timer: ReturnType<typeof setTimeout> | null = null;
      destroyed = false;
      constructor(view: EditorView) {
        this.decorations = buildDailyHeadingProgressDecorations(view, settingsRef.current);
      }
      scheduleRefresh(targetView: EditorView, delayMs = 220) {
        if (this.timer) clearTimeout(this.timer);
        this.timer = setTimeout(() => {
          this.timer = null;
          if (this.destroyed) return;
          if (targetView.composing) {
            this.scheduleRefresh(targetView, 220);
            return;
          }
          targetView.dispatch({ effects: refreshDailyHeadingProgressEffect.of(null) });
        }, delayMs);
      }
      update(update: ViewUpdate) {
        const forced = update.transactions.some((tr) =>
          tr.effects.some((ef) => ef.is(refreshDailyHeadingProgressEffect))
        );
        if (forced || (update.viewportChanged && !update.docChanged)) {
          const rebuilt = buildDailyHeadingProgressDecorations(update.view, settingsRef.current);
          if (!decorationSetsEqual(this.decorations, rebuilt)) {
            this.decorations = rebuilt;
          }
          return;
        }
        if (update.docChanged) {
          this.decorations = this.decorations.map(update.changes);
          this.scheduleRefresh(update.view, 220);
        }
      }
      destroy() {
        this.destroyed = true;
        if (this.timer) {
          clearTimeout(this.timer);
          this.timer = null;
        }
      }
    },
    {
      decorations: (v) => v.decorations,
    }
  );
}
