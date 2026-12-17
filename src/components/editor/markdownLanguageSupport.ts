import {
  EditorSelection,
  countColumn,
  Prec,
  type ChangeSpec,
  type EditorState,
  type Extension,
  type StateCommand,
  type Text,
} from '@codemirror/state';
import { EditorView, keymap, type KeyBinding } from '@codemirror/view';
import {
  defineLanguageFacet,
  foldNodeProp,
  indentNodeProp,
  languageDataProp,
  foldService,
  syntaxTree,
  Language,
  LanguageDescription,
  ParseContext,
  indentUnit,
  LanguageSupport,
} from '@codemirror/language';
import { NodeProp, type NodeType, type Parser, type SyntaxNode } from '@lezer/common';
import { tags } from '@lezer/highlight';
import {
  parser as baseMarkdownParser,
  Table,
  Strikethrough,
  Autolink,
  Subscript,
  Superscript,
  Emoji,
  MarkdownParser,
  parseCode,
  type MarkdownExtension,
  type MarkdownConfig,
  type BlockContext,
  type LeafBlock,
  type LeafBlockParser,
} from '@lezer/markdown';

const markdownData = defineLanguageFacet({
  commentTokens: { block: { open: '<!--', close: '-->' } },
});

const headingProp = new NodeProp<number>();

function isHeading(type: NodeType): number | undefined {
  const match = /^(?:ATX|Setext)Heading(\d)$/.exec(type.name);
  return match ? +match[1] : undefined;
}

function isList(type: NodeType): boolean {
  return type.name === 'OrderedList' || type.name === 'BulletList';
}

const commonmarkParser = baseMarkdownParser.configure({
  props: [
    foldNodeProp.add((type) => {
      return !type.is('Block') ||
        type.is('Document') ||
        type.name === 'Paragraph' ||
        isHeading(type) != null ||
        isList(type)
        ? undefined
        : (tree, state) => ({ from: state.doc.lineAt(tree.from).to, to: tree.to });
    }),
    headingProp.add(isHeading),
    indentNodeProp.add({
      Document: () => null,
    }),
    languageDataProp.add({
      Document: markdownData,
    }),
  ],
});

function findSectionEnd(headerNode: SyntaxNode, level: number): number {
  let last = headerNode;
  for (;;) {
    const next = last.nextSibling;
    const heading = next ? isHeading(next.type) : undefined;
    if (!next || (heading != null && heading <= level)) {
      break;
    }
    last = next;
  }
  return last.to;
}

const headerIndent = foldService.of((state, start, end) => {
  for (
    let node: SyntaxNode | null = syntaxTree(state).resolveInner(end, -1);
    node;
    node = node.parent
  ) {
    if (node.from < start) break;
    const heading = node.type.prop(headingProp);
    if (heading == null) continue;
    const upto = findSectionEnd(node, heading);
    if (upto > end) return { from: end, to: upto };
  }
  return null;
});

function makeMarkdownLanguage(mdParser: MarkdownParser): Language {
  return new Language(markdownData, mdParser, [], 'markdown');
}

class ExtendedTaskParser implements LeafBlockParser {
  nextLine() {
    return false;
  }
  finish(cx: BlockContext, leaf: LeafBlock) {
    cx.addLeafElement(
      leaf,
      cx.elt('Task', leaf.start, leaf.start + leaf.content.length, [
        cx.elt('TaskMarker', leaf.start, leaf.start + 3),
        ...cx.parser.parseInline(leaf.content.slice(3), leaf.start + 3),
      ])
    );
    return true;
  }
}

/**
 * Extended TaskList extension recognizing all six Markdown checkbox states
 * (`[ ]`, `[x]`, `[/]`, `[>]`, `[<]`, `[-]`) as standard `TaskMarker` tokens.
 * This prevents non-standard checkbox characters from being misparsed by CommonMark
 * as shortcut reference links (`Link`), which otherwise causes unwanted underlines.
 */
export const ExtendedTaskList: MarkdownConfig = {
  defineNodes: [
    { name: 'Task', block: true, style: tags.list },
    { name: 'TaskMarker', style: tags.atom },
  ],
  parseBlock: [
    {
      name: 'TaskList',
      leaf(cx, leaf) {
        return /^\[[ xX/><\-]\][ \t]/.test(leaf.content) && cx.parentType().name === 'ListItem'
          ? new ExtendedTaskParser()
          : null;
      },
      after: 'SetextHeading',
    },
  ],
};

const extendedParser = commonmarkParser.configure([
  Table,
  ExtendedTaskList,
  Strikethrough,
  Autolink,
  Subscript,
  Superscript,
  Emoji,
  {
    props: [
      foldNodeProp.add({
        Table: (tree, state) => ({ from: state.doc.lineAt(tree.from).to, to: tree.to }),
      }),
    ],
  },
]);

export const markdownLanguage = makeMarkdownLanguage(extendedParser);

type CodeLanguagesSource =
  readonly LanguageDescription[] | ((info: string) => Language | LanguageDescription | null);

function getCodeParser(
  languages?: CodeLanguagesSource,
  defaultLanguage?: Language
): ((info: string) => Parser | null) | undefined {
  if (!languages && !defaultLanguage) return undefined;
  return (info: string) => {
    if (info && languages) {
      let found: Language | LanguageDescription | null = null;
      const normalizedInfo = /\S+/.exec(info)?.[0] ?? '';
      if (typeof languages === 'function') {
        found = languages(normalizedInfo);
      } else {
        found = LanguageDescription.matchLanguageName(languages, normalizedInfo, true);
      }
      if (found instanceof LanguageDescription) {
        return found.support
          ? found.support.language.parser
          : ParseContext.getSkippingParser(found.load());
      }
      if (found) {
        return found.parser;
      }
    }
    return defaultLanguage ? defaultLanguage.parser : null;
  };
}

class MarkupContext {
  constructor(
    readonly node: SyntaxNode,
    readonly from: number,
    readonly to: number,
    readonly spaceBefore: string,
    readonly spaceAfter: string,
    readonly type: string,
    readonly item: SyntaxNode | null
  ) {}

  blank(maxWidth: number | null, trailing = true): string {
    let result = this.spaceBefore + (this.node.name === 'Blockquote' ? '>' : '');
    if (maxWidth != null) {
      while (result.length < maxWidth) result += ' ';
      return result;
    }
    for (let i = this.to - this.from - result.length - this.spaceAfter.length; i > 0; i--) {
      result += ' ';
    }
    return result + (trailing ? this.spaceAfter : '');
  }

  marker(doc: Text, add: number): string {
    const number =
      this.node.name === 'OrderedList' && this.item
        ? String(+(itemNumber(this.item, doc)?.[2] ?? 0) + add)
        : '';
    return this.spaceBefore + number + this.type + this.spaceAfter;
  }
}

function itemNumber(item: SyntaxNode, doc: Text): RegExpExecArray | null {
  return /^(\s*)(\d+)(?=[.)])/.exec(doc.sliceString(item.from, item.from + 10));
}

function getContext(node: SyntaxNode, doc: Text): MarkupContext[] {
  const nodes: SyntaxNode[] = [];
  const context: MarkupContext[] = [];
  for (let cur: SyntaxNode | null = node; cur; cur = cur.parent) {
    if (cur.name === 'FencedCode') return context;
    if (cur.name === 'ListItem' || cur.name === 'Blockquote') {
      nodes.push(cur);
    }
  }
  for (let i = nodes.length - 1; i >= 0; i--) {
    const curNode = nodes[i];
    const line = doc.lineAt(curNode.from);
    const startPos = curNode.from - line.from;
    const slice = line.text.slice(startPos);
    if (curNode.name === 'Blockquote') {
      const match = /^ *>( ?)/.exec(slice);
      if (match) {
        context.push(
          new MarkupContext(curNode, startPos, startPos + match[0].length, '', match[1], '>', null)
        );
      }
    } else if (curNode.name === 'ListItem' && curNode.parent?.name === 'OrderedList') {
      const match = /^( *)\d+([.)])( *)/.exec(slice);
      if (match) {
        let after = match[3];
        let len = match[0].length;
        if (after.length >= 4) {
          after = after.slice(0, after.length - 4);
          len -= 4;
        }
        context.push(
          new MarkupContext(
            curNode.parent,
            startPos,
            startPos + len,
            match[1],
            after,
            match[2],
            curNode
          )
        );
      }
    } else if (curNode.name === 'ListItem' && curNode.parent?.name === 'BulletList') {
      const match = /^( *)([-+*])( {1,4}\[[ xX]\])?( +)/.exec(slice);
      if (match) {
        let after = match[4];
        let len = match[0].length;
        if (after.length > 4) {
          after = after.slice(0, after.length - 4);
          len -= 4;
        }
        let type = match[2];
        if (match[3]) {
          type += match[3].replace(/[xX]/, ' ');
        }
        context.push(
          new MarkupContext(
            curNode.parent,
            startPos,
            startPos + len,
            match[1],
            after,
            type,
            curNode
          )
        );
      }
    }
  }
  return context;
}

function renumberList(
  after: SyntaxNode,
  doc: Text,
  changes: Array<{ from: number; to?: number; insert?: string }>,
  offset = 0
): void {
  for (let prev = -1, node: SyntaxNode | null = after; node; node = node.nextSibling) {
    if (node.name === 'ListItem') {
      const m = itemNumber(node, doc);
      if (!m) break;
      const num = +m[2];
      if (prev >= 0) {
        if (num !== prev + 1) return;
        changes.push({
          from: node.from + m[1].length,
          to: node.from + m[0].length,
          insert: String(prev + 2 + offset),
        });
      }
      prev = num;
    }
  }
}

function normalizeIndent(content: string, state: EditorState): string {
  const blank = (/^[ \t]*/.exec(content)?.[0] ?? '').length;
  if (!blank || state.facet(indentUnit) !== '\t') return content;
  const col = countColumn(content, 4, blank);
  let space = '';
  for (let i = col; i > 0;) {
    if (i >= 4) {
      space += '\t';
      i -= 4;
    } else {
      space += ' ';
      i--;
    }
  }
  return space + content.slice(blank);
}

function nonTightList(node: SyntaxNode, doc: Text): boolean {
  if (node.name !== 'OrderedList' && node.name !== 'BulletList') return false;
  const first = node.firstChild;
  const second = node.getChild('ListItem', 'ListItem');
  if (!first || !second) return false;
  const line1 = doc.lineAt(first.to);
  const line2 = doc.lineAt(second.from);
  const empty = /^[\s>]*$/.test(line1.text);
  return line1.number + (empty ? 0 : 1) < line2.number;
}

function blankLine(context: MarkupContext[], state: EditorState, line: { text: string }): string {
  let insert = '';
  for (let i = 0, e = context.length - 2; i <= e; i++) {
    insert += context[i].blank(
      i < e ? countColumn(line.text, 4, context[i + 1].from) - insert.length : null,
      i < e
    );
  }
  return normalizeIndent(insert, state);
}

function isMark(node: SyntaxNode): boolean {
  return node.name === 'QuoteMark' || node.name === 'ListMark';
}

function contextNodeForDelete(tree: ReturnType<typeof syntaxTree>, pos: number): SyntaxNode {
  let node = tree.resolveInner(pos, -1);
  let scan = pos;
  if (isMark(node) && node.parent) {
    scan = node.from;
    node = node.parent;
  }
  for (let prev: SyntaxNode | null; (prev = node.childBefore(scan));) {
    if (isMark(prev)) {
      scan = prev.from;
    } else if ((prev.name === 'OrderedList' || prev.name === 'BulletList') && prev.lastChild) {
      node = prev.lastChild;
      scan = node.to;
    } else {
      break;
    }
  }
  return node;
}

const insertNewlineContinueMarkup: StateCommand = ({ state, dispatch }) => {
  const tree = syntaxTree(state);
  const { doc } = state;
  let dont: { range: (typeof state.selection.ranges)[number] } | null = null;
  const changes = state.changeByRange((range) => {
    if (
      !range.empty ||
      (!markdownLanguage.isActiveAt(state, range.from, -1) &&
        !markdownLanguage.isActiveAt(state, range.from, 1))
    ) {
      return (dont = { range });
    }
    const pos = range.from;
    const line = doc.lineAt(pos);
    const context = getContext(tree.resolveInner(pos, -1), doc);
    while (context.length && context[context.length - 1].from > pos - line.from) {
      context.pop();
    }
    if (!context.length) return (dont = { range });
    const inner = context[context.length - 1];
    if (inner.to - inner.spaceAfter.length > pos - line.from) return (dont = { range });
    const emptyLine =
      pos >= inner.to - inner.spaceAfter.length && !/\S/.test(line.text.slice(inner.to));

    if (inner.item && emptyLine) {
      if (inner.item.from < line.from && !/^[\s>]*$/.test(line.text.slice(0, inner.to))) {
        return (dont = { range });
      }
      const first = inner.node.firstChild;
      const second = inner.node.getChild('ListItem', 'ListItem');
      if (
        (first && first.to >= pos) ||
        (second && second.to < pos) ||
        (line.from > 0 && !/[^\s>]/.test(doc.lineAt(line.from - 1).text))
      ) {
        const next = context.length > 1 ? context[context.length - 2] : null;
        let delTo: number;
        let insert = '';
        if (next && next.item) {
          delTo = line.from + next.from;
          insert = next.marker(doc, 1);
        } else {
          delTo = line.from + (next ? next.to : 0);
        }
        const itemChanges: Array<{ from: number; to?: number; insert?: string }> = [
          { from: delTo, to: pos, insert },
        ];
        if (inner.node.name === 'OrderedList') renumberList(inner.item, doc, itemChanges, -2);
        if (next && next.node.name === 'OrderedList' && next.item) {
          renumberList(next.item, doc, itemChanges);
        }
        return { range: EditorSelection.cursor(delTo + insert.length), changes: itemChanges };
      }
      const insert = blankLine(context, state, line);
      return {
        range: EditorSelection.cursor(pos + insert.length + 1),
        changes: { from: line.from, insert: insert + state.lineBreak },
      };
    }

    if (inner.node.name === 'Blockquote' && emptyLine && line.from) {
      const prevLine = doc.lineAt(line.from - 1);
      const quoted = />\s*$/.exec(prevLine.text);
      if (quoted && quoted.index === inner.from) {
        const quoteChanges = state.changes([
          { from: prevLine.from + quoted.index, to: prevLine.to },
          { from: line.from + inner.from, to: line.to },
        ]);
        return { range: range.map(quoteChanges), changes: quoteChanges };
      }
    }

    const lineChanges: Array<{ from: number; to?: number; insert?: string }> = [];
    if (inner.node.name === 'OrderedList' && inner.item) {
      renumberList(inner.item, doc, lineChanges);
    }
    const continued = Boolean(inner.item && inner.item.from < line.from);
    let insert = '';
    if (!continued || (/^[\s\d.)\-+*>]*/.exec(line.text)?.[0].length ?? 0) >= inner.to) {
      for (let i = 0, e = context.length - 1; i <= e; i++) {
        insert +=
          i === e && !continued
            ? context[i].marker(doc, 1)
            : context[i].blank(
                i < e ? countColumn(line.text, 4, context[i + 1].from) - insert.length : null
              );
      }
    }
    let from = pos;
    while (from > line.from && /\s/.test(line.text.charAt(from - line.from - 1))) {
      from--;
    }
    insert = normalizeIndent(insert, state);
    if (nonTightList(inner.node, state.doc)) {
      insert = blankLine(context, state, line) + state.lineBreak + insert;
    }
    lineChanges.push({ from, to: pos, insert: state.lineBreak + insert });
    return { range: EditorSelection.cursor(from + insert.length + 1), changes: lineChanges };
  });
  if (dont) return false;
  dispatch(state.update(changes, { scrollIntoView: true, userEvent: 'input' }));
  return true;
};

const deleteMarkupBackward: StateCommand = ({ state, dispatch }) => {
  const tree = syntaxTree(state);
  let dont: { range: (typeof state.selection.ranges)[number] } | null = null;
  const changes = state.changeByRange((range) => {
    const pos = range.from;
    const { doc } = state;
    if (range.empty && markdownLanguage.isActiveAt(state, range.from)) {
      const line = doc.lineAt(pos);
      const context = getContext(contextNodeForDelete(tree, pos), doc);
      if (context.length) {
        const inner = context[context.length - 1];
        const spaceEnd = inner.to - inner.spaceAfter.length + (inner.spaceAfter ? 1 : 0);
        if (pos - line.from > spaceEnd && !/\S/.test(line.text.slice(spaceEnd, pos - line.from))) {
          return {
            range: EditorSelection.cursor(line.from + spaceEnd),
            changes: { from: line.from + spaceEnd, to: pos },
          };
        }
        if (
          pos - line.from === spaceEnd &&
          ((inner.item && line.from <= inner.item.from) ||
            /^[\s>]*$/.test(line.text.slice(0, inner.to)))
        ) {
          const start = line.from + inner.from;
          if (
            inner.item &&
            inner.node.from < inner.item.from &&
            /\S/.test(line.text.slice(inner.from, inner.to))
          ) {
            let insert = inner.blank(
              countColumn(line.text, 4, inner.to) - countColumn(line.text, 4, inner.from)
            );
            if (start === line.from) insert = normalizeIndent(insert, state);
            return {
              range: EditorSelection.cursor(start + insert.length),
              changes: { from: start, to: line.from + inner.to, insert },
            };
          }
          if (start < pos) {
            return { range: EditorSelection.cursor(start), changes: { from: start, to: pos } };
          }
        }
      }
    }
    return (dont = { range });
  });
  if (dont) return false;
  dispatch(state.update(changes, { scrollIntoView: true, userEvent: 'delete' }));
  return true;
};

const markdownKeymap: readonly KeyBinding[] = [
  { key: 'Enter', run: insertNewlineContinueMarkup },
  { key: 'Backspace', run: deleteMarkupBackward },
];

const nonPlainText =
  /code|horizontalrule|html|link|comment|processing|escape|entity|image|mark|url/i;

const pasteURLAsLink: Extension = EditorView.domEventHandlers({
  paste: (event, view) => {
    const { main } = view.state.selection;
    if (main.empty) return false;
    let link = event.clipboardData?.getData('text/plain');
    if (!link || !/^(https?:\/\/|mailto:|xmpp:|www\.)/.test(link)) return false;
    if (/^www\./.test(link)) link = 'https://' + link;
    if (!markdownLanguage.isActiveAt(view.state, main.from, 1)) return false;
    const tree = syntaxTree(view.state);
    let crossesNode = false;
    tree.iterate({
      from: main.from,
      to: main.to,
      enter: (node) => {
        if (node.from > main.from || nonPlainText.test(node.name)) crossesNode = true;
      },
      leave: (node) => {
        if (node.to < main.to) crossesNode = true;
      },
    });
    if (crossesNode) return false;
    view.dispatch({
      changes: [
        { from: main.from, insert: '[' },
        { from: main.to, insert: `](${link})` },
      ] as ChangeSpec[],
      userEvent: 'input.paste',
      scrollIntoView: true,
    });
    return true;
  },
});

interface LightweightMarkdownConfig {
  base?: Language;
  codeLanguages?: CodeLanguagesSource;
  defaultCodeLanguage?: Language | LanguageSupport;
  addKeymap?: boolean;
  extensions?: MarkdownExtension;
  pasteURLAsLink?: boolean;
}

/**
 * Lightweight GFM + folding Markdown support wired directly on `@lezer/markdown`
 * without eagerly pulling `@codemirror/lang-html`, `@codemirror/lang-css`, or
 * `@codemirror/lang-javascript` into the base editor chunk.
 * Fenced code block grammars remain lazily loaded via `codeLanguages`.
 */
export function markdown(config: LightweightMarkdownConfig = {}): LanguageSupport {
  const {
    codeLanguages,
    defaultCodeLanguage,
    addKeymap = true,
    base = markdownLanguage,
    pasteURLAsLink: pasteURL = true,
    extensions: extraExtensions,
  } = config;
  const baseParser = base.parser;
  if (!(baseParser instanceof MarkdownParser)) {
    throw new RangeError('Base parser provided to `markdown` should be a Markdown parser');
  }
  const parserExtensions: MarkdownExtension[] = extraExtensions ? [extraExtensions] : [];
  const support: Extension[] = [headerIndent];
  if (pasteURL) support.push(pasteURLAsLink);
  let defaultCode: Language | undefined;
  if (defaultCodeLanguage instanceof LanguageSupport) {
    support.push(defaultCodeLanguage.support);
    defaultCode = defaultCodeLanguage.language;
  } else if (defaultCodeLanguage) {
    defaultCode = defaultCodeLanguage;
  }
  const codeParser = getCodeParser(codeLanguages, defaultCode);
  if (codeParser) {
    parserExtensions.push(parseCode({ codeParser }));
  }
  if (addKeymap) {
    support.push(Prec.high(keymap.of(markdownKeymap)));
  }
  const lang = makeMarkdownLanguage(
    parserExtensions.length > 0 ? baseParser.configure(parserExtensions) : baseParser
  );
  return new LanguageSupport(lang, support);
}
