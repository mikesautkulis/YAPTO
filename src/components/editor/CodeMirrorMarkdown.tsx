import React, { useEffect, useRef, useImperativeHandle, forwardRef, useState } from 'react';
import { CalendarPlus, ListTodo } from 'lucide-react';
import {
  EditorView,
  keymap,
  MatchDecorator,
  Decoration,
  DecorationSet,
  ViewPlugin,
  ViewUpdate,
  WidgetType,
} from '@codemirror/view';
import {
  EditorState,
  Compartment,
  EditorSelection,
  RangeSetBuilder,
  StateEffect,
  StateField,
} from '@codemirror/state';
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
import {
  foldGutter,
  codeFolding,
  foldKeymap,
  foldEffect,
  foldService,
  syntaxTree,
} from '@codemirror/language';
import { ThemeDefinition, AppSettings, ToastOptions, getEffectiveFontSize } from '../../types';
import {
  createEditorTheme,
  createMarkdownHighlightStyle,
  createMobileKeyboardExtension,
} from './codemirrorTheme';
import { getErrorMessage } from '../../utils/errorUtils';
import {
  computeDailyDateHeadingProgress,
  extractDailyDateHeadings,
  findTodayDailyHeading,
  rolloverSingleDailySectionToToday,
} from '../../utils/dailyNotes';
import { isExternalHref } from '../../utils/wikiLinks';
import {
  ensureCodeLanguagesLoadedForMarkdown,
  resolveCodeMirrorCodeLanguage,
} from '../../utils/codeHighlighting';
import {
  WorkspaceTagSummary,
  findAllTagLocations,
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
import { parseDailyNoteReminders } from '../../utils/dailyReminders';
import { StorageService } from '../../services/storageService';
import { EditorSearchBar } from './EditorSearchBar';
import { CheckboxStatusMenu } from '../CheckboxStatusMenu';
import { computeMarkdownListFoldRange } from '../../utils/markdownListFold';
import {
  buildMarkdownSyntaxDecorationsFromTree,
  decorationSetsEqual,
} from '../../utils/markdownSpellcheck';

/**
 * Custom fold service for indented Markdown lists and sub-items.
 * Enables collapsing child bullets/tasks indented beneath a parent list item
 * without treating trailing blank lines as foldable ranges.
 */
const listFoldService = foldService.of((state, lineStart) =>
  computeMarkdownListFoldRange(state.doc, lineStart)
);

function createFoldChevronMarkerDOM(open: boolean): HTMLElement {
  const el = document.createElement('span');
  el.className = `cm-foldChevron ${open ? 'cm-foldChevron-open' : 'cm-foldChevron-closed'}`;
  el.title = open ? 'Fold section' : 'Unfold section';
  el.setAttribute('aria-label', open ? 'Fold section' : 'Unfold section');

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', '12');
  svg.setAttribute('height', '12');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2.1');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');

  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', open ? 'm6 9 6 6 6-6' : 'm9 6 6 6-6 6');
  svg.appendChild(path);
  el.appendChild(svg);
  return el;
}

const wikiLinkDecorator = new MatchDecorator({
  regexp: /\[\[([^\]|\r\n]+)(?:\|([^\]\r\n]+))?\]\]/g,
  decoration: (match) =>
    Decoration.mark({
      class: 'cm-wikilink',
      attributes: {
        'data-wiki-target': match[1].trim(),
        spellcheck: 'false',
        title: `Wiki-link: [[${match[1].trim()}]] (Click or Ctrl+Click to open)`,
      },
    }),
});

const wikiLinkPlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = wikiLinkDecorator.createDeco(view);
    }
    update(update: ViewUpdate) {
      if (update.view.composing && !update.viewportChanged) {
        this.decorations = this.decorations.map(update.changes);
        return;
      }
      this.decorations = wikiLinkDecorator.updateDeco(update, this.decorations);
    }
  },
  {
    decorations: (v) => v.decorations,
  }
);

const markdownLinkDecorator = new MatchDecorator({
  regexp: /(?<!!)\[([^\]\r\n]+)\]\((?:<([^>\r\n]+)>|([^)\s\r\n]+))(?:\s+(?:"[^"]*"|'[^']*'))?\)/g,
  decoration: (match) => {
    const rawHref = (match[2] ?? match[3] ?? '').trim();
    if (!rawHref || isExternalHref(rawHref)) return null;
    const cleanPath = rawHref.split('#')[0].split('?')[0].trim();
    if (!/\.(md|markdown|mdown|mkd|txt)$/i.test(cleanPath)) return null;
    return Decoration.mark({
      class: 'cm-mdlink',
      attributes: {
        'data-wiki-target': rawHref,
        spellcheck: 'false',
        title: `Open note link: ${cleanPath} (Click or Ctrl+Click)`,
      },
    });
  },
});

const markdownLinkPlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = markdownLinkDecorator.createDeco(view);
    }
    update(update: ViewUpdate) {
      if (update.view.composing && !update.viewportChanged) {
        this.decorations = this.decorations.map(update.changes);
        return;
      }
      this.decorations = markdownLinkDecorator.updateDeco(update, this.decorations);
    }
  },
  {
    decorations: (v) => v.decorations,
  }
);

const setActiveTagMatchEffect = StateEffect.define<{ from: number; to: number } | null>();

const activeTagMatchField = StateField.define<DecorationSet>({
  create() {
    return Decoration.none;
  },
  update(decos, tr) {
    let next = decos.map(tr.changes);
    for (const effect of tr.effects) {
      if (effect.is(setActiveTagMatchEffect)) {
        if (!effect.value) {
          next = Decoration.none;
        } else {
          const docLen = tr.state.doc.length;
          const from = Math.max(0, Math.min(effect.value.from, docLen));
          const to = Math.max(from, Math.min(effect.value.to, docLen));
          next =
            to > from
              ? Decoration.set([Decoration.mark({ class: 'cm-hashtag-active' }).range(from, to)])
              : Decoration.none;
        }
      }
    }
    return next;
  },
  provide: (f) => EditorView.decorations.from(f),
});

function buildHashtagDecorations(view: EditorView): DecorationSet {
  if (view.state.doc.length === 0) return Decoration.none;
  const docText = view.state.doc.toString();
  if (docText[0] !== '-' && !docText.includes('#')) {
    return Decoration.none;
  }
  const locs = findAllTagLocations(docText);
  if (locs.length === 0) return Decoration.none;

  const builder = new RangeSetBuilder<Decoration>();
  for (const loc of locs) {
    if (loc.from < loc.to && loc.to <= docText.length) {
      builder.add(
        loc.from,
        loc.to,
        Decoration.mark({
          class: 'cm-hashtag',
          attributes: {
            'data-tag': loc.tag,
            spellcheck: 'false',
            title: `#${loc.tag} (Click to navigate in note)`,
          },
        })
      );
    }
  }
  return builder.finish();
}

const hashtagPlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = buildHashtagDecorations(view);
    }
    update(update: ViewUpdate) {
      if (!update.docChanged) return;
      const mapped = this.decorations.map(update.changes);
      if (update.view.composing) {
        this.decorations = mapped;
        return;
      }
      const rebuilt = buildHashtagDecorations(update.view);
      this.decorations = decorationSetsEqual(mapped, rebuilt) ? mapped : rebuilt;
    }
  },
  {
    decorations: (v) => v.decorations,
  }
);

function buildCheckboxDecorations(view: EditorView): DecorationSet {
  const doc = view.state.doc;
  if (doc.length === 0) return Decoration.none;

  const builder = new RangeSetBuilder<Decoration>();
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;

  for (let ln = 1; ln <= doc.lines; ln++) {
    const line = doc.line(ln);
    const trimmedStart = line.text.trimStart();

    if (!inFence) {
      const fenceOpen = trimmedStart.match(/^(`{3,}|~{3,})(.*)$/);
      if (fenceOpen) {
        const marker = fenceOpen[1];
        const info = fenceOpen[2] || '';
        if (!(marker[0] === '`' && info.includes('`'))) {
          inFence = true;
          fenceChar = marker[0];
          fenceLen = marker.length;
          continue;
        }
      }
    } else {
      const closeRe = fenceChar === '`' ? /^\s{0,3}(`{3,})\s*$/ : /^\s{0,3}(~{3,})\s*$/;
      const closeMatch = line.text.match(closeRe);
      if (closeMatch && closeMatch[1].length >= fenceLen) {
        inFence = false;
        fenceChar = '';
        fenceLen = 0;
      }
      continue;
    }

    const parsed = matchMarkdownCheckboxLine(line.text);
    if (!parsed) {
      const bulletAdm = matchBulletAdmonitionLine(line.text);
      if (bulletAdm) {
        const admFrom = line.from + bulletAdm.indent.length + bulletAdm.listPrefix.length;
        if (admFrom < line.to) {
          builder.add(
            admFrom,
            admFrom + 1,
            Decoration.mark({
              class: `cm-task-admonition cm-task-admonition-${bulletAdm.meta.key}`,
              attributes: {
                'data-adm-line': String(ln - 1),
                'data-adm-symbol': bulletAdm.symbol,
                title: `${bulletAdm.meta.label} (${bulletAdm.symbol}) — Click to change admonition`,
              },
            })
          );
        }
      }
      continue;
    }

    const bracketFrom = line.from + parsed.indent.length + parsed.listPrefix.length;
    const bracketTo = bracketFrom + parsed.bracketToken.length;
    if (bracketFrom < bracketTo && bracketTo <= line.to) {
      builder.add(
        bracketFrom,
        bracketTo,
        Decoration.mark({
          class: `cm-task-marker cm-task-marker-${parsed.meta.stateKey}`,
          attributes: {
            'data-task-line': String(ln - 1),
            'data-task-state': parsed.meta.stateKey,
            title: `${parsed.meta.label} (${parsed.meta.token}) — Click to change status`,
          },
        })
      );
      if (bracketTo - bracketFrom === 3) {
        builder.add(
          bracketFrom + 1,
          bracketTo - 1,
          Decoration.mark({
            class: `cm-task-marker-glyph cm-task-marker-glyph-${parsed.meta.stateKey}`,
          })
        );
      }
    }

    const bodyFrom = bracketTo + parsed.separator.length;
    const admonition = bodyFrom < line.to ? matchCheckboxBodyAdmonition(parsed.body) : null;
    if (admonition && bodyFrom < line.to) {
      builder.add(
        bodyFrom,
        bodyFrom + 1,
        Decoration.mark({
          class: `cm-task-admonition cm-task-admonition-${admonition.meta.key}`,
          attributes: {
            'data-adm-line': String(ln - 1),
            'data-adm-symbol': admonition.symbol,
            title: `${admonition.meta.label} (${admonition.symbol}) — Click to change admonition`,
          },
        })
      );
    }

    if (bodyFrom < line.to && parsed.marker === '-') {
      builder.add(bodyFrom, line.to, Decoration.mark({ class: 'cm-task-body-cancelled' }));
    }
  }

  return builder.finish();
}

const checkboxPlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = buildCheckboxDecorations(view);
    }
    update(update: ViewUpdate) {
      if (!update.docChanged) return;
      const mapped = this.decorations.map(update.changes);
      if (update.view.composing) {
        this.decorations = mapped;
        return;
      }
      const rebuilt = buildCheckboxDecorations(update.view);
      this.decorations = decorationSetsEqual(mapped, rebuilt) ? mapped : rebuilt;
    }
  },
  {
    decorations: (v) => v.decorations,
  }
);

const markdownSyntaxPlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = buildMarkdownSyntaxDecorationsFromTree(view.state, view.visibleRanges);
    }
    update(update: ViewUpdate) {
      const mapped = update.docChanged ? this.decorations.map(update.changes) : this.decorations;
      if (update.view.composing && !update.viewportChanged) {
        this.decorations = mapped;
        return;
      }
      if (
        update.docChanged ||
        update.viewportChanged ||
        syntaxTree(update.state) !== syntaxTree(update.startState)
      ) {
        const rebuilt = buildMarkdownSyntaxDecorationsFromTree(
          update.view.state,
          update.view.visibleRanges
        );
        this.decorations = decorationSetsEqual(mapped, rebuilt) ? mapped : rebuilt;
      }
    }
  },
  {
    decorations: (v) => v.decorations,
  }
);

function refreshContentDomSpellcheck(contentDOM: HTMLElement): void {
  if (contentDOM.getAttribute('spellcheck') === 'false') return;
  contentDOM.spellcheck = false;
  contentDOM.setAttribute('spellcheck', 'false');
  void contentDOM.offsetHeight;
  contentDOM.spellcheck = true;
  contentDOM.setAttribute('spellcheck', 'true');
}

const proseSpellcheckStabilizerPlugin = ViewPlugin.fromClass(
  class {
    timer: ReturnType<typeof setTimeout> | null = null;
    rafId: number | null = null;
    lastDocChangeAt = 0;
    wasComposing = false;
    destroyed = false;

    constructor(view: EditorView) {
      this.wasComposing = view.composing;
    }

    scheduleRefresh(view: EditorView, delayMs: number, minIdleSinceTypeMs: number) {
      if (this.timer) {
        clearTimeout(this.timer);
      }
      this.timer = setTimeout(() => {
        this.timer = null;
        if (this.destroyed || !view.hasFocus || view.composing) return;
        if (Date.now() - this.lastDocChangeAt < minIdleSinceTypeMs) return;
        if (this.rafId !== null) {
          cancelAnimationFrame(this.rafId);
        }
        this.rafId = requestAnimationFrame(() => {
          this.rafId = null;
          if (this.destroyed || !view.hasFocus || view.composing) return;
          refreshContentDomSpellcheck(view.contentDOM);
        });
      }, delayMs);
    }

    update(update: ViewUpdate) {
      const now = Date.now();
      if (update.docChanged) {
        this.lastDocChangeAt = now;
        if (this.timer) {
          clearTimeout(this.timer);
          this.timer = null;
        }
      }

      const isComposing = update.view.composing;
      const compositionEnded = this.wasComposing && !isComposing;
      this.wasComposing = isComposing;

      if (update.focusChanged && update.view.hasFocus) {
        this.scheduleRefresh(update.view, 160, 0);
        return;
      }

      if (compositionEnded && update.view.hasFocus) {
        this.scheduleRefresh(update.view, 680, 600);
        return;
      }

      if (update.viewportChanged && update.view.hasFocus && !isComposing) {
        this.scheduleRefresh(update.view, 320, 750);
      }
    }

    destroy() {
      this.destroyed = true;
      if (this.timer) {
        clearTimeout(this.timer);
        this.timer = null;
      }
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
    }
  }
);

function buildDailyReminderDecorations(view: EditorView, dateFormat: string): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  const docText = view.state.doc.toString();
  const reminders = parseDailyNoteReminders(docText, { dailyNotesDateFormat: dateFormat });

  for (const rem of reminders) {
    const lineNo = rem.lineIndex + 1;
    if (lineNo < 1 || lineNo > view.state.doc.lines) continue;
    const line = view.state.doc.line(lineNo);
    const from = line.from + rem.tokenFromOffset;
    const to = line.from + rem.tokenToOffset;
    if (from < to && to <= line.to) {
      builder.add(
        from,
        to,
        Decoration.mark({
          class: 'cm-daily-reminder',
          attributes: {
            spellcheck: 'false',
            title: `Reminder · ${rem.targetDateIso} ${rem.displayTime}`,
          },
        })
      );
    }
  }

  return builder.finish();
}

const refreshDailyReminderEffect = StateEffect.define<null>();
const refreshDailyHeadingProgressEffect = StateEffect.define<null>();

function createDailyReminderExtension(enabled: boolean, dateFormat: string) {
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
        if (
          update.transactions.some((tr) =>
            tr.effects.some((ef) => ef.is(refreshDailyReminderEffect))
          )
        ) {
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
    readonly completedCount: number,
    readonly totalCount: number,
    readonly rollCount: number,
    readonly isPast: boolean,
    readonly onRollSection: (lineIndex: number, view: EditorView) => void
  ) {
    super();
  }

  eq(other: DailyHeadingProgressWidget) {
    return (
      other.lineIndex === this.lineIndex &&
      other.completedCount === this.completedCount &&
      other.totalCount === this.totalCount &&
      other.rollCount === this.rollCount &&
      other.isPast === this.isPast
    );
  }

  toDOM(view: EditorView) {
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

    if (this.isPast && this.rollCount > 0) {
      const rollBtn = document.createElement('button');
      rollBtn.type = 'button';
      rollBtn.tabIndex = -1;
      rollBtn.className = 'cm-daily-heading-roll';
      rollBtn.textContent = 'Roll';
      rollBtn.title = `Roll ${this.rollCount} unfinished ${this.rollCount === 1 ? 'task' : 'tasks'} to Today`;
      rollBtn.setAttribute('aria-label', rollBtn.title);
      rollBtn.addEventListener('mousedown', blockFocus);
      rollBtn.addEventListener('pointerdown', blockFocus);
      rollBtn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.onRollSection(this.lineIndex, view);
      });
      wrapper.appendChild(rollBtn);
    }

    return wrapper;
  }

  ignoreEvent() {
    return true;
  }
}

function buildDailyHeadingProgressDecorations(
  view: EditorView,
  settings: AppSettings,
  onRollSection: (lineIndex: number, view: EditorView) => void
): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  const docText = view.state.doc.toString();
  const progressList = computeDailyDateHeadingProgress(docText, settings);

  for (const stat of progressList) {
    const rollCount = stat.isPast ? stat.rolloverLineIndices.length : 0;
    if (stat.totalCount === 0 && rollCount === 0) continue;
    const lineNo = stat.lineIndex + 1;
    if (lineNo < 1 || lineNo > view.state.doc.lines) continue;
    const line = view.state.doc.line(lineNo);
    builder.add(
      line.to,
      line.to,
      Decoration.widget({
        widget: new DailyHeadingProgressWidget(
          stat.lineIndex,
          stat.completedCount,
          stat.totalCount,
          rollCount,
          stat.isPast,
          onRollSection
        ),
        side: 1,
      })
    );
  }

  return builder.finish();
}

function createDailyHeadingProgressExtension(
  enabled: boolean,
  settingsRef: React.MutableRefObject<AppSettings>,
  onRollSection: (lineIndex: number, view: EditorView) => void
) {
  if (!enabled) return [];
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      timer: ReturnType<typeof setTimeout> | null = null;
      destroyed = false;
      constructor(view: EditorView) {
        this.decorations = buildDailyHeadingProgressDecorations(
          view,
          settingsRef.current,
          onRollSection
        );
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
        if (
          update.transactions.some((tr) =>
            tr.effects.some((ef) => ef.is(refreshDailyHeadingProgressEffect))
          )
        ) {
          const rebuilt = buildDailyHeadingProgressDecorations(
            update.view,
            settingsRef.current,
            onRollSection
          );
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
  openDailyAtToday?: boolean;
  onLintIssuesChange?: (issues: MarkdownLintIssue[]) => void;
  onFormatResult?: (result: { changed: boolean; error?: string }) => void;
  onCursorChange?: (pos: { line: number; col: number }) => void;
  onRegisterBackHandler?: (handler: (() => boolean) | null) => void;
  onSendSelectionToCalendar?: (ctx: CalendarSelectionContext) => void;
  onSendSelectionToTodo?: (ctx: CalendarSelectionContext) => void;
  onNotify?: (msg: string, options?: ToastOptions) => void;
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
      openDailyAtToday = false,
      onLintIssuesChange,
      onFormatResult,
      onCursorChange,
      onRegisterBackHandler,
      onSendSelectionToCalendar,
      onSendSelectionToTodo,
      onNotify,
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
    const onSendSelectionToCalendarRef = useRef(onSendSelectionToCalendar);
    onSendSelectionToCalendarRef.current = onSendSelectionToCalendar;
    const onSendSelectionToTodoRef = useRef(onSendSelectionToTodo);
    onSendSelectionToTodoRef.current = onSendSelectionToTodo;
    const onNotifyRef = useRef(onNotify);
    onNotifyRef.current = onNotify;
    const indentSpacesRef = useRef(settings.indentSpaces);
    indentSpacesRef.current = settings.indentSpaces;
    const enableLintRef = useRef(settings.enableMarkdownLint !== false);
    enableLintRef.current = settings.enableMarkdownLint !== false;
    const formatOnSaveRef = useRef(Boolean(settings.formatMarkdownOnSave));
    formatOnSaveRef.current = Boolean(settings.formatMarkdownOnSave);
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
    const [selectionActionAnchor, setSelectionActionAnchor] = useState<{
      top: number;
      left: number;
    } | null>(null);
    const selectionMeasureRafRef = useRef<number | null>(null);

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

    const scheduleSelectionActionUpdate = (view: EditorView) => {
      if (selectionMeasureRafRef.current !== null) {
        cancelAnimationFrame(selectionMeasureRafRef.current);
      }
      selectionMeasureRafRef.current = requestAnimationFrame(() => {
        selectionMeasureRafRef.current = null;
        if (
          viewRef.current !== view ||
          (!onSendSelectionToCalendarRef.current && !onSendSelectionToTodoRef.current) ||
          isSearchOpenRef.current
        ) {
          setSelectionActionAnchor(null);
          return;
        }
        const main = view.state.selection.main;
        if (main.from === main.to) {
          setSelectionActionAnchor(null);
          return;
        }
        const selected = view.state.doc.sliceString(main.from, main.to);
        if (!selected.trim()) {
          setSelectionActionAnchor(null);
          return;
        }
        const containerEl = containerRef.current;
        if (!containerEl) {
          setSelectionActionAnchor(null);
          return;
        }
        const fromCoords = view.coordsAtPos(main.from);
        const toCoords = view.coordsAtPos(main.to);
        if (!toCoords && !fromCoords) {
          setSelectionActionAnchor(null);
          return;
        }
        const containerRect = containerEl.getBoundingClientRect();
        const anchorCoords = toCoords || fromCoords!;
        const topCoords = fromCoords || toCoords!;
        const barHeight = 40;
        const hasBothActions =
          Boolean(onSendSelectionToCalendarRef.current) &&
          Boolean(onSendSelectionToTodoRef.current);
        const barWidth = Math.min(
          hasBothActions ? 292 : 156,
          Math.max(156, containerRect.width - 16)
        );

        let top = anchorCoords.bottom - containerRect.top + 8;
        if (top + barHeight > containerRect.height - 8) {
          top = Math.max(8, topCoords.top - containerRect.top - barHeight - 8);
        }
        top = Math.max(8, Math.min(top, Math.max(8, containerRect.height - barHeight - 8)));

        const centerX = anchorCoords.left - containerRect.left;
        const left = Math.max(
          8,
          Math.min(centerX - barWidth / 2, Math.max(8, containerRect.width - barWidth - 8))
        );
        setSelectionActionAnchor({ top, left });
      });
    };

    const pendingContentRef = useRef<string | null>(null);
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
    const codeLangScanTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const ensureEditorUnfocused = (view: EditorView) => {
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

    const handleInlineRollSectionRef = useRef<(lineIndex: number, view: EditorView) => void>(
      () => {}
    );
    handleInlineRollSectionRef.current = (lineIndex: number, view: EditorView) => {
      const wasFocused = view.hasFocus || document.activeElement === view.contentDOM;
      flushRef.current?.();
      const capturedId = noteIdRef.current;
      const prevDoc = view.state.doc.toString();
      const res = rolloverSingleDailySectionToToday(prevDoc, lineIndex, settingsRef.current);
      if (res.movedCount === 0 || res.updatedContent === prevDoc) {
        if (!wasFocused) {
          ensureEditorUnfocused(view);
        }
        return;
      }

      view.dispatch({
        changes: { from: 0, to: prevDoc.length, insert: res.updatedContent },
      });
      flushRef.current?.();
      if (!wasFocused) {
        ensureEditorUnfocused(view);
      }

      const taskLabel = res.movedCount === 1 ? 'task' : 'tasks';
      const sourceLabel = res.sourceHeadingTitle || 'past entry';
      onNotifyRef.current?.(`Rolled ${res.movedCount} ${taskLabel} from ${sourceLabel} to Today`, {
        actionLabel: 'Undo',
        onAction: () => {
          const activeView = viewRef.current;
          if (activeView && noteIdRef.current === capturedId) {
            const undoWasFocused =
              activeView.hasFocus || document.activeElement === activeView.contentDOM;
            const currentText = activeView.state.doc.toString();
            if (currentText !== prevDoc) {
              activeView.dispatch({
                changes: { from: 0, to: currentText.length, insert: prevDoc },
              });
              flushRef.current?.();
            }
            if (!undoWasFocused) {
              ensureEditorUnfocused(activeView);
            }
          } else {
            onChangeRef.current(prevDoc, capturedId);
          }
        },
      });
    };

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
          pendingContentRef.current = null;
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
      const allNumbered = prefix === '1. ' && touchedLines.every((t) => /^\s*\d+\.\s+/.test(t));

      applyLineTransforms(view, (lineText, _ln, idx) => {
        if (prefix === '1. ' && isMultiLine) {
          if (allNumbered) {
            return toggleLinePrefixTransform(lineText, prefix, { forceStripNumbered: true });
          }
          const rest = lineText.replace(/^\s*/, '');
          if (/^\d+\.\s+/.test(rest)) {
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

        applyLineTransforms(view, (lineText) => setCheckboxStateTransform(lineText, marker));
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
        if (viewRef.current && enableLintRef.current) {
          forceLinting(viewRef.current);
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
      jumpToRange: (from: number, to: number) => {
        const view = viewRef.current;
        if (!view) return;
        const docLen = view.state.doc.length;
        const clampedFrom = Math.max(0, Math.min(from, docLen));
        const clampedTo = Math.max(clampedFrom, Math.min(to, docLen));
        view.dispatch({
          selection: EditorSelection.range(clampedFrom, clampedTo),
          effects: EditorView.scrollIntoView(EditorSelection.range(clampedFrom, clampedTo), {
            y: 'center',
          }),
        });
        view.focus();
      },
      highlightTagRange: (from: number, to: number) => {
        const view = viewRef.current;
        if (!view) return;
        const docLen = view.state.doc.length;
        const clampedFrom = Math.max(0, Math.min(from, docLen));
        const clampedTo = Math.max(clampedFrom, Math.min(to, docLen));
        view.dispatch({
          effects: [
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
        if (!view) return false;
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
        pendingContentRef.current = null;
        lastCommittedContentRef.current = nextText;
        onChangeRef.current(nextText, noteIdRef.current);
        if (enableLintRef.current) {
          forceLinting(view);
        }
        return true;
      },
      fixAllLintIssues: async () => {
        const view = viewRef.current;
        if (!view) return 0;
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
        pendingContentRef.current = null;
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
    ) => {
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

      if (lineNumbers.length === 0) return;

      const transformEntries = lineNumbers.map((ln, idx) => {
        const line = state.doc.line(ln);
        const res = transformLine(line.text, ln, idx);
        return {
          lineNumber: ln,
          from: line.from,
          to: line.to,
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
        const lineText = line.text;
        const offsetInLine = main.from - line.from;

        // 1. Checklist item across all 6 markers: `- [ ] `, `- [x] `, `- [/] `, `- [-] `, `- [>] `, `- [<] `
        const parsedChecklist = matchMarkdownCheckboxLine(lineText);
        if (parsedChecklist) {
          const prefixLen =
            parsedChecklist.indent.length + parsedChecklist.fullPrefixLenAfterIndent;
          if (offsetInLine < prefixLen) return false;

          if (parsedChecklist.body.trim().length === 0) {
            view.dispatch({
              changes: { from: line.from, to: line.to, insert: '' },
              selection: { anchor: line.from },
            });
            return true;
          }

          let nextListPrefix = parsedChecklist.listPrefix;
          const numMarker = parsedChecklist.listPrefix.match(/^(\d+)([.)])(\s+)$/);
          if (numMarker) {
            nextListPrefix = `${parseInt(numMarker[1], 10) + 1}${numMarker[2]}${numMarker[3]}`;
          }
          const nextPrefix = `${parsedChecklist.indent}${nextListPrefix}[ ] `;
          view.dispatch({
            changes: { from: main.from, to: main.to, insert: `\n${nextPrefix}` },
            selection: { anchor: main.from + 1 + nextPrefix.length },
          });
          return true;
        }

        // 2. Numbered list item: `1. ` or `1) `
        const orderedMatch = lineText.match(/^(\s*)(\d+)([.)])\s(.*)$/);
        if (orderedMatch) {
          const [, indent, numStr, delim, body] = orderedMatch;
          const prefixLen = `${indent}${numStr}${delim} `.length;
          if (offsetInLine < prefixLen) return false;

          if (body.trim().length === 0) {
            view.dispatch({
              changes: { from: line.from, to: line.to, insert: '' },
              selection: { anchor: line.from },
            });
            return true;
          }

          const nextPrefix = `${indent}${parseInt(numStr, 10) + 1}${delim} `;
          view.dispatch({
            changes: { from: main.from, to: main.to, insert: `\n${nextPrefix}` },
            selection: { anchor: main.from + 1 + nextPrefix.length },
          });
          return true;
        }

        // 3. Unordered bullet item: `- `, `* `, `+ `
        const bulletMatch = lineText.match(/^(\s*)([-*+])\s(.*)$/);
        if (bulletMatch) {
          const [, indent, marker, body] = bulletMatch;
          const prefixLen = `${indent}${marker} `.length;
          if (offsetInLine < prefixLen) return false;

          if (body.trim().length === 0) {
            view.dispatch({
              changes: { from: line.from, to: line.to, insert: '' },
              selection: { anchor: line.from },
            });
            return true;
          }

          const nextPrefix = `${indent}${marker} `;
          view.dispatch({
            changes: { from: main.from, to: main.to, insert: `\n${nextPrefix}` },
            selection: { anchor: main.from + 1 + nextPrefix.length },
          });
          return true;
        }

        // 4. Blockquote line: `> `
        const quoteMatch = lineText.match(/^(\s*)(>\s?)(.*)$/);
        if (quoteMatch) {
          const [, indent, quoteToken, body] = quoteMatch;
          const prefixLen = `${indent}${quoteToken}`.length;
          if (offsetInLine < prefixLen) return false;

          if (body.trim().length === 0) {
            view.dispatch({
              changes: { from: line.from, to: line.to, insert: '' },
              selection: { anchor: line.from },
            });
            return true;
          }

          const nextPrefix = `${indent}> `;
          view.dispatch({
            changes: { from: main.from, to: main.to, insert: `\n${nextPrefix}` },
            selection: { anchor: main.from + 1 + nextPrefix.length },
          });
          return true;
        }

        return false;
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
        {
          key: 'Mod-i',
          run: (view) => {
            runToggleInlineDelimiter(view, '_');
            return true;
          },
        },
        {
          key: 'Enter',
          run: handleSmartEnter,
        },
        {
          key: 'Tab',
          run: (view) => {
            applyIndent(view, false);
            return true;
          },
          shift: (view) => {
            applyIndent(view, true);
            return true;
          },
        },
        {
          key: 'Mod-Shift-f',
          run: () => {
            void runFormatDocument(false);
            return true;
          },
        },
        {
          key: 'Mod-s',
          run: () => {
            if (formatOnSaveRef.current) {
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
        ...closeBracketsKeymap,
        ...foldKeymap,
        ...defaultKeymap,
        ...historyKeymap,
      ]);

      const capturedNoteId = noteId;
      lastCommittedContentRef.current = content;
      pendingContentRef.current = null;
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }

      const flushPendingChange = () => {
        if (debounceTimerRef.current) {
          clearTimeout(debounceTimerRef.current);
          debounceTimerRef.current = null;
        }
        if (pendingContentRef.current !== null) {
          const nextDoc = pendingContentRef.current;
          pendingContentRef.current = null;
          lastCommittedContentRef.current = nextDoc;
          onChangeRef.current(nextDoc, capturedNoteId);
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

      const state = EditorState.create({
        doc: content,
        extensions: [
          EditorView.lineWrapping,
          createMobileKeyboardExtension(),
          history(),
          search(),
          closeBrackets(),
          autocompletion({
            override: [hashtagCompletionSource],
            activateOnTyping: true,
            defaultKeymap: true,
          }),
          codeFolding(),
          foldGutter({ markerDOM: createFoldChevronMarkerDOM }),
          listFoldService,
          customKeymap,
          markdownLangCompartmentRef.current.of(
            markdown({ base: markdownLanguage, codeLanguages: resolveCodeMirrorCodeLanguage })
          ),
          markdownSyntaxPlugin,
          wikiLinkPlugin,
          markdownLinkPlugin,
          hashtagPlugin,
          checkboxPlugin,
          proseSpellcheckStabilizerPlugin,
          activeTagMatchField,
          EditorView.domEventHandlers({
            keydown: (event, view) => {
              if (event.isComposing) return false;
              const mod = event.ctrlKey || event.metaKey;
              if (!mod) return false;

              const lowerKey = event.key.toLowerCase();
              const code = event.code;
              const shift = event.shiftKey;
              const alt = event.altKey;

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
              return false;
            },
            scroll: (_event, view) => {
              scheduleSelectionActionUpdate(view);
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
          highlightCompartmentRef.current.of(createMarkdownHighlightStyle(theme)),
          lintCompartmentRef.current.of(createMarkdownLinterExtension(enableLintRef.current)),
          dailyReminderCompartmentRef.current.of(
            createDailyReminderExtension(isDailyNote, settings.dailyNotesDateFormat)
          ),
          dailyProgressCompartmentRef.current.of(
            createDailyHeadingProgressExtension(isDailyNote, settingsRef, (lineIdx, v) =>
              handleInlineRollSectionRef.current(lineIdx, v)
            )
          ),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) {
              const nextDoc = update.state.doc.toString();
              pendingContentRef.current = nextDoc;
              if (debounceTimerRef.current) {
                clearTimeout(debounceTimerRef.current);
              }
              debounceTimerRef.current = setTimeout(flushPendingChange, 150);
              if (nextDoc.includes('```') || nextDoc.includes('~~~')) {
                if (codeLangScanTimerRef.current) {
                  clearTimeout(codeLangScanTimerRef.current);
                }
                const targetView = update.view;
                const scheduleCodeLangReconfigure = () => {
                  codeLangScanTimerRef.current = setTimeout(() => {
                    codeLangScanTimerRef.current = null;
                    void ensureCodeLanguagesLoadedForMarkdown(targetView.state.doc.toString()).then(
                      (loadedNew) => {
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
                              codeLanguages: resolveCodeMirrorCodeLanguage,
                            })
                          ),
                        });
                      }
                    );
                  }, 220);
                };
                scheduleCodeLangReconfigure();
              }
              if (isSearchOpenRef.current) {
                setDocVersion((v) => v + 1);
              }
            }
            if (update.focusChanged) {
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
            if (update.selectionSet || update.docChanged || update.focusChanged) {
              scheduleSelectionActionUpdate(update.view);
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
        // Auto-collapse empty daily-note entries if enabled in settings
        if (settings.collapseEmptyDailyEntries && isDailyNote) {
          collapseEmptyDailySections(view);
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

      if (content.includes('```') || content.includes('~~~')) {
        void ensureCodeLanguagesLoadedForMarkdown(content).then((loadedNew) => {
          if (!loadedNew || viewRef.current !== view || noteIdRef.current !== capturedNoteId) {
            return;
          }
          view.dispatch({
            effects: markdownLangCompartmentRef.current.reconfigure(
              markdown({
                base: markdownLanguage,
                codeLanguages: resolveCodeMirrorCodeLanguage,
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
        if (selectionMeasureRafRef.current !== null) {
          cancelAnimationFrame(selectionMeasureRafRef.current);
          selectionMeasureRafRef.current = null;
        }
        setSelectionActionAnchor(null);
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
    }, [noteId]);

    // Helper to collapse past date heading sections containing only whitespace, empty bullets, or checkboxes
    // Always leaves today's date heading expanded.
    function collapseEmptyDailySections(view: EditorView) {
      const doc = view.state.doc;
      const effects: StateEffect<unknown>[] = [];
      const headings = extractDailyDateHeadings(doc.toString(), settings);
      const dateHeadingLines = headings.map((h) => ({
        lineNo: h.lineIndex + 1,
        isToday: h.isToday,
      }));

      for (let idx = 0; idx < dateHeadingLines.length; idx++) {
        const { lineNo: startLineNo, isToday } = dateHeadingLines[idx];
        if (isToday) continue;

        const endLineNo =
          idx + 1 < dateHeadingLines.length ? dateHeadingLines[idx + 1].lineNo - 1 : doc.lines;
        const startLine = doc.line(startLineNo);
        const endLine = doc.line(endLineNo);

        let hasSubstance = false;
        for (let l = startLineNo + 1; l <= endLineNo; l++) {
          const lineText = doc.line(l).text.trim();
          if (!lineText) continue;
          const isEmptyBullet = /^([-*+]|\d+[.)])\s*$/.test(lineText);
          const isEmptyCheckbox = /^([-*+]|\d+[.)])\s*\[\s*\]\s*$/.test(lineText);
          if (!isEmptyBullet && !isEmptyCheckbox) {
            hasSubstance = true;
            break;
          }
        }

        if (!hasSubstance && endLine.to > startLine.to) {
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
      pendingContentRef.current = null;
      lastCommittedContentRef.current = content;
      const currentDoc = view.state.doc.toString();
      if (content !== currentDoc) {
        view.dispatch({
          changes: { from: 0, to: currentDoc.length, insert: content },
        });
        if (content.includes('```') || content.includes('~~~')) {
          void ensureCodeLanguagesLoadedForMarkdown(content).then((loadedNew) => {
            if (!loadedNew || viewRef.current !== view) return;
            view.dispatch({
              effects: markdownLangCompartmentRef.current.reconfigure(
                markdown({
                  base: markdownLanguage,
                  codeLanguages: resolveCodeMirrorCodeLanguage,
                })
              ),
            });
          });
        }
      }
    }, [content]);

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
          highlightCompartmentRef.current.reconfigure(createMarkdownHighlightStyle(theme)),
        ],
      });

      // Request immediate line height and geometry recalculation for updated font size
      view.requestMeasure();
      requestAnimationFrame(() => {
        view.requestMeasure();
      });
    }, [theme, settings.fontSize, settings.fontFamily]);

    // Reconfigure markdownlint dynamically when settings toggle or indent width changes
    const prevLintConfigRef = useRef<{
      enabled: boolean;
      indent: AppSettings['indentSpaces'];
    } | null>(null);
    useEffect(() => {
      const view = viewRef.current;
      if (!view || !lintCompartmentRef.current) return;
      const enabled = settings.enableMarkdownLint !== false;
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
    }, [settings.enableMarkdownLint, settings.indentSpaces]);

    // Reconfigure daily reminder token highlights & heading progress widgets when settings or note mode change
    useEffect(() => {
      const view = viewRef.current;
      if (!view || !dailyReminderCompartmentRef.current || !dailyProgressCompartmentRef.current)
        return;
      view.dispatch({
        effects: [
          dailyReminderCompartmentRef.current.reconfigure(
            createDailyReminderExtension(isDailyNote, settings.dailyNotesDateFormat)
          ),
          dailyProgressCompartmentRef.current.reconfigure(
            createDailyHeadingProgressExtension(isDailyNote, settingsRef, (lineIdx, v) =>
              handleInlineRollSectionRef.current(lineIdx, v)
            )
          ),
        ],
      });
    }, [
      isDailyNote,
      settings.dailyNotesDateFormat,
      settings.rolloverCheckboxStates,
      settings.rolloverTargetStateMode,
    ]);

    useEffect(() => {
      if (!onRegisterBackHandler) return;
      const hasLayer = Boolean(inlineCheckboxMenu) || isSearchOpen;
      if (!hasLayer) {
        onRegisterBackHandler(null);
        return;
      }
      onRegisterBackHandler(() => {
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
    }, [inlineCheckboxMenu, isSearchOpen, onRegisterBackHandler]);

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
            view.dispatch({
              changes: { from: line.from, to: line.to, insert: transformed.newText },
            });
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
        {selectionActionAnchor && (onSendSelectionToCalendar || onSendSelectionToTodo) && (
          <div
            className="absolute z-20 pointer-events-auto flex items-center gap-1.5 max-w-[calc(100%-16px)]"
            style={{
              top: `${selectionActionAnchor.top}px`,
              left: `${selectionActionAnchor.left}px`,
            }}
          >
            {onSendSelectionToCalendar && (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  const ctx = readCalendarSelectionFromView(viewRef.current);
                  if (ctx && ctx.selectedText.trim()) {
                    onSendSelectionToCalendar(ctx);
                  }
                }}
                className="h-10 px-2.5 sm:px-3 rounded-[2px] border shadow-md flex items-center gap-1.5 text-xs font-semibold hover:brightness-110 active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap shrink-0"
                style={{
                  backgroundColor: theme.bgElevated,
                  borderColor: theme.accent,
                  color: theme.textPrimary,
                }}
                title="Send selected text to Android Calendar"
              >
                <CalendarPlus size={14} style={{ color: theme.accent }} />
                <span>Add to Calendar</span>
              </button>
            )}
            {onSendSelectionToTodo && (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  const ctx = readCalendarSelectionFromView(viewRef.current);
                  if (ctx && ctx.selectedText.trim()) {
                    onSendSelectionToTodo(ctx);
                  }
                }}
                className="h-10 px-2.5 sm:px-3 rounded-[2px] border shadow-md flex items-center gap-1.5 text-xs font-semibold hover:brightness-110 active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap shrink-0"
                style={{
                  backgroundColor: theme.bgElevated,
                  borderColor: theme.accent,
                  color: theme.textPrimary,
                }}
                title="Review and copy selected lines to todo.txt"
              >
                <ListTodo size={14} style={{ color: theme.accent }} />
                <span>Add to todo.txt</span>
              </button>
            )}
          </div>
        )}
      </div>
    );
  }
);

CodeMirrorMarkdown.displayName = 'CodeMirrorMarkdown';
