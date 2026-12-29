import {
  EditorView,
  MatchDecorator,
  Decoration,
  DecorationSet,
  ViewPlugin,
  ViewUpdate,
} from '@codemirror/view';
import { EditorState, RangeSetBuilder, StateEffect, StateField } from '@codemirror/state';
import { foldService, foldedRanges, syntaxTree, unfoldEffect } from '@codemirror/language';
import { isExternalHref } from '../../utils/wikiLinks';
import { findAllTagLocations } from '../../utils/markdownTags';
import {
  matchBulletAdmonitionLine,
  matchCheckboxBodyAdmonition,
  matchMarkdownCheckboxLine,
} from '../../utils/markdownCheckboxes';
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
export const listFoldService = foldService.of((state, lineStart) =>
  computeMarkdownListFoldRange(state.doc, lineStart)
);

export function createFoldChevronMarkerDOM(open: boolean): HTMLElement {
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

export const wikiLinkPlugin = ViewPlugin.fromClass(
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

export const markdownLinkPlugin = ViewPlugin.fromClass(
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

export const setActiveTagMatchEffect = StateEffect.define<{ from: number; to: number } | null>();

export const activeTagMatchField = StateField.define<DecorationSet>({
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

export { isRangeVisible } from './editorRangeUtils';

export function collectUnfoldEffectsForRange(
  state: EditorState,
  from: number,
  to: number
): StateEffect<{ from: number; to: number }>[] {
  const effects: StateEffect<{ from: number; to: number }>[] = [];
  const folds = foldedRanges(state);
  const iter = folds.iter();
  while (iter.value) {
    if (iter.from <= to && iter.to >= from) {
      effects.push(unfoldEffect.of({ from: iter.from, to: iter.to }));
    }
    if (iter.from > to) break;
    iter.next();
  }
  return effects;
}

function buildHashtagDecorations(view: EditorView): DecorationSet {
  const visibleRanges = view.visibleRanges;
  if (view.state.doc.length === 0 || visibleRanges.length === 0) return Decoration.none;
  const docText = view.state.doc.toString();
  if (docText[0] !== '-' && !docText.includes('#')) {
    return Decoration.none;
  }
  const locs = findAllTagLocations(docText);
  if (locs.length === 0) return Decoration.none;

  const builder = new RangeSetBuilder<Decoration>();
  let rangeIdx = 0;
  const lastVisibleTo = visibleRanges[visibleRanges.length - 1].to;

  for (const loc of locs) {
    if (loc.from > lastVisibleTo) break;
    while (rangeIdx < visibleRanges.length && loc.from > visibleRanges[rangeIdx].to) {
      rangeIdx++;
    }
    if (rangeIdx >= visibleRanges.length) break;
    if (loc.to < visibleRanges[rangeIdx].from) continue;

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

export const hashtagPlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = buildHashtagDecorations(view);
    }
    update(update: ViewUpdate) {
      if (!update.docChanged && !update.viewportChanged) return;
      const mapped = update.docChanged ? this.decorations.map(update.changes) : this.decorations;
      if (update.view.composing && !update.viewportChanged) {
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
  const visibleRanges = view.visibleRanges;
  if (doc.length === 0 || visibleRanges.length === 0) return Decoration.none;

  const lastVisibleTo = visibleRanges[visibleRanges.length - 1].to;
  const builder = new RangeSetBuilder<Decoration>();
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;
  let rangeIdx = 0;
  let ln = 1;
  let lineFrom = 0;

  const iter = doc.iterLines();
  while (!iter.next().done) {
    const lineText = iter.value;
    const lineTo = lineFrom + lineText.length;

    if (lineFrom > lastVisibleTo) {
      break;
    }

    if (!inFence) {
      if (lineText.includes('```') || lineText.includes('~~~')) {
        const fenceOpen = lineText.trimStart().match(/^(`{3,}|~{3,})(.*)$/);
        if (fenceOpen) {
          const marker = fenceOpen[1];
          const info = fenceOpen[2] || '';
          if (!(marker[0] === '`' && info.includes('`'))) {
            inFence = true;
            fenceChar = marker[0];
            fenceLen = marker.length;
            lineFrom = lineTo + 1;
            ln++;
            continue;
          }
        }
      }
    } else {
      if (lineText.includes(fenceChar)) {
        const closeRe = fenceChar === '`' ? /^\s{0,3}(`{3,})\s*$/ : /^\s{0,3}(~{3,})\s*$/;
        const closeMatch = lineText.match(closeRe);
        if (closeMatch && closeMatch[1].length >= fenceLen) {
          inFence = false;
          fenceChar = '';
          fenceLen = 0;
        }
      }
      lineFrom = lineTo + 1;
      ln++;
      continue;
    }

    while (rangeIdx < visibleRanges.length && lineFrom > visibleRanges[rangeIdx].to) {
      rangeIdx++;
    }
    if (rangeIdx >= visibleRanges.length) {
      break;
    }

    if (lineTo >= visibleRanges[rangeIdx].from) {
      const parsed = matchMarkdownCheckboxLine(lineText);
      if (!parsed) {
        const bulletAdm = matchBulletAdmonitionLine(lineText);
        if (bulletAdm) {
          const admFrom = lineFrom + bulletAdm.indent.length + bulletAdm.listPrefix.length;
          if (admFrom < lineTo) {
            builder.add(
              admFrom,
              admFrom + 1,
              Decoration.mark({
                class: `cm-task-admonition cm-task-admonition-${bulletAdm.meta.key}`,
                attributes: {
                  'data-adm-line': String(ln - 1),
                  'data-adm-symbol': bulletAdm.symbol,
                  title: `${bulletAdm.meta.label} (${bulletAdm.symbol}) — Click to change admonition`,
                  spellcheck: 'false',
                },
              })
            );
          }
        }
      } else {
        const bracketFrom = lineFrom + parsed.indent.length + parsed.listPrefix.length;
        const bracketTo = bracketFrom + parsed.bracketToken.length;
        if (bracketFrom < bracketTo && bracketTo <= lineTo) {
          builder.add(
            bracketFrom,
            bracketTo,
            Decoration.mark({
              class: `cm-task-marker cm-task-marker-${parsed.meta.stateKey}`,
              attributes: {
                'data-task-line': String(ln - 1),
                'data-task-state': parsed.meta.stateKey,
                title: `${parsed.meta.label} (${parsed.meta.token}) — Click to change status`,
                spellcheck: 'false',
              },
            })
          );
          if (bracketTo - bracketFrom === 3) {
            builder.add(
              bracketFrom + 1,
              bracketTo - 1,
              Decoration.mark({
                class: `cm-task-marker-glyph cm-task-marker-glyph-${parsed.meta.stateKey}`,
                attributes: {
                  spellcheck: 'false',
                },
              })
            );
          }
        }

        const bodyFrom = bracketTo + parsed.separator.length;
        const admonition = bodyFrom < lineTo ? matchCheckboxBodyAdmonition(parsed.body) : null;
        if (admonition && bodyFrom < lineTo) {
          builder.add(
            bodyFrom,
            bodyFrom + 1,
            Decoration.mark({
              class: `cm-task-admonition cm-task-admonition-${admonition.meta.key}`,
              attributes: {
                'data-adm-line': String(ln - 1),
                'data-adm-symbol': admonition.symbol,
                title: `${admonition.meta.label} (${admonition.symbol}) — Click to change admonition`,
                spellcheck: 'false',
              },
            })
          );
        }

        if (bodyFrom < lineTo && parsed.marker === '-') {
          builder.add(bodyFrom, lineTo, Decoration.mark({ class: 'cm-task-body-cancelled' }));
        }
      }
    }

    lineFrom = lineTo + 1;
    ln++;
  }

  return builder.finish();
}

export const checkboxPlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = buildCheckboxDecorations(view);
    }
    update(update: ViewUpdate) {
      if (!update.docChanged && !update.viewportChanged) return;
      const mapped = update.docChanged ? this.decorations.map(update.changes) : this.decorations;
      if (update.view.composing && !update.viewportChanged) {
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

export const markdownSyntaxPlugin = ViewPlugin.fromClass(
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
