import test from 'node:test';
import assert from 'node:assert/strict';
import { EditorState } from '@codemirror/state';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { HighlightStyle, syntaxTree } from '@codemirror/language';
import { highlightTree } from '@lezer/highlight';
import { THEME_LIST } from '../../utils/themePresets';
import { createMarkdownHighlightStyleSpecs } from './codemirrorTheme';
import { buildStandaloneHtml } from '../../utils/exportUtils';

function collectHighlightedSpans(
  doc: string,
  specs: ReturnType<typeof createMarkdownHighlightStyleSpecs>
) {
  const state = EditorState.create({
    doc,
    extensions: [markdown({ base: markdownLanguage })],
  });
  const tree = syntaxTree(state);
  const hs = HighlightStyle.define(specs);

  // Build lookup from generated CSS class -> { order, style, color } in HighlightStyle.module
  const rulesText = hs.module?.getRules() ?? '';
  const classRules = new Map<string, { order: number; style: string; color: string | null }>();
  let order = 0;
  for (const rule of rulesText.split('\n')) {
    const match = rule.match(/^\.([^\s{]+)\s*\{([^}]*)\}/);
    if (match) {
      const style = match[2];
      const colorMatch = style.match(/(?:^|;)\s*color:\s*([^;]+)/i);
      classRules.set(match[1], {
        order: order++,
        style,
        color: colorMatch ? colorMatch[1].trim() : null,
      });
    }
  }

  const spans: Array<{
    text: string;
    classes: string[];
    styles: string[];
    resolvedColor: string | null;
  }> = [];
  highlightTree(tree, hs, (from, to, cls) => {
    const classes = cls.split(/\s+/).filter(Boolean);
    const matched = classes
      .map((c) => classRules.get(c))
      .filter((r): r is NonNullable<typeof r> => Boolean(r))
      .sort((a, b) => a.order - b.order);
    const colorRules = matched.filter((r) => r.color !== null);
    spans.push({
      text: doc.slice(from, to),
      classes,
      styles: matched.map((r) => r.style),
      resolvedColor: colorRules.length > 0 ? colorRules[colorRules.length - 1].color : null,
    });
  });

  const astNodes: Array<{ name: string; text: string; from: number; to: number }> = [];
  tree.iterate({
    enter(node) {
      astNodes.push({
        name: node.name,
        text: doc.slice(node.from, node.to),
        from: node.from,
        to: node.to,
      });
    },
  });

  return { spans, astNodes };
}

test('bullet text and checkbox task text both stay unstyled primary foreground across all 13 themes', () => {
  const doc = [
    '- plain bullet body',
    '- [ ] plain task body',
    '- [x] checked task body',
    '- [ ] task with **bold task**, *italic task*, `code task`, and [link task](https://example.com)',
    '> quoted **bold quote** line',
    '# Heading Text',
    '```ts',
    'const codeBlockLine = 42;',
    '```',
  ].join('\n');

  for (const theme of THEME_LIST) {
    const specs = createMarkdownHighlightStyleSpecs(theme);
    const { spans, astNodes } = collectHighlightedSpans(doc, specs);

    // Neither plain bullet body nor plain checkbox task body should receive any highlight color/weight
    const bulletBodySpan = spans.find((s) => s.text.includes('plain bullet body'));
    const taskBodySpan = spans.find((s) => s.text.includes('plain task body'));
    const checkedBodySpan = spans.find((s) => s.text.includes('checked task body'));

    assert.equal(
      bulletBodySpan,
      undefined,
      `${theme.id}: plain bullet text should inherit theme.textPrimary without HighlightStyle span`
    );
    assert.equal(
      taskBodySpan,
      undefined,
      `${theme.id}: plain unchecked task text should inherit theme.textPrimary without HighlightStyle span`
    );
    assert.equal(
      checkedBodySpan,
      undefined,
      `${theme.id}: plain checked task text should inherit theme.textPrimary (opacity handled by decorator)`
    );

    // ListMark nodes exist strictly on '-', '*', '1.' markers for AST decoration
    const listMarks = astNodes.filter((n) => n.name === 'ListMark');
    assert.equal(listMarks.length, 4);
    for (const mark of listMarks) {
      assert.equal(mark.text, '-');
    }

    // TaskMarker '[ ]' / '[x]' must NOT get syntax.number override from tags.atom
    const taskMarkerSpan = spans.find((s) => s.text === '[ ]');
    if (taskMarkerSpan) {
      assert.notEqual(
        taskMarkerSpan.resolvedColor?.toLowerCase(),
        theme.syntax.number.toLowerCase(),
        `${theme.id}: TaskMarker should not be colored with syntax.number`
      );
    }

    // Inline tokens inside checkbox lines must still get their authentic syntax colors
    const boldTaskSpan = spans.find((s) => s.text === 'bold task');
    assert.ok(boldTaskSpan, `${theme.id}: bold text inside task must be highlighted`);
    assert.equal(
      boldTaskSpan.resolvedColor?.toLowerCase(),
      theme.syntax.bold.toLowerCase(),
      `${theme.id}: bold inside task should use syntax.bold (${theme.syntax.bold})`
    );

    const italicTaskSpan = spans.find((s) => s.text === 'italic task');
    assert.ok(italicTaskSpan, `${theme.id}: italic text inside task must be highlighted`);
    assert.equal(
      italicTaskSpan.resolvedColor?.toLowerCase(),
      theme.syntax.italic.toLowerCase(),
      `${theme.id}: italic inside task should use syntax.italic (${theme.syntax.italic})`
    );

    const codeTaskSpan = spans.find((s) => s.text === 'code task');
    assert.ok(codeTaskSpan, `${theme.id}: inline code inside task must be highlighted`);
    assert.equal(
      codeTaskSpan.resolvedColor?.toLowerCase(),
      theme.syntax.inlineCode.toLowerCase(),
      `${theme.id}: inline code inside task should use syntax.inlineCode (${theme.syntax.inlineCode})`
    );

    const linkTaskSpan = spans.find((s) => s.text === 'link task');
    assert.ok(linkTaskSpan, `${theme.id}: link inside task must be highlighted`);
    assert.equal(
      linkTaskSpan.resolvedColor?.toLowerCase(),
      theme.syntax.link.toLowerCase(),
      `${theme.id}: link inside task should use syntax.link (${theme.syntax.link})`
    );

    // Blockquote inner text must keep syntax.quote (not overridden by tags.content)
    const quoteSpan = spans.find((s) => s.text.includes('quoted'));
    assert.ok(quoteSpan, `${theme.id}: blockquote text must be highlighted`);
    assert.equal(
      quoteSpan.resolvedColor?.toLowerCase(),
      theme.syntax.quote.toLowerCase(),
      `${theme.id}: blockquote text should resolve to syntax.quote (${theme.syntax.quote}), got ${quoteSpan.resolvedColor}`
    );

    // Heading '#' marker and text should both keep syntax.heading
    const hashSpan = spans.find((s) => s.text === '#');
    assert.ok(hashSpan);
    assert.equal(
      hashSpan.resolvedColor?.toLowerCase(),
      theme.syntax.heading.toLowerCase(),
      `${theme.id}: heading '#' mark should resolve to syntax.heading (${theme.syntax.heading}), got ${hashSpan.resolvedColor}`
    );

    // Fenced code AST node provides CodeText for decoupled line/foreground decoration
    assert.ok(astNodes.some((n) => n.name === 'FencedCode'));
    assert.ok(
      astNodes.some((n) => n.name === 'CodeText' && n.text.includes('const codeBlockLine'))
    );
  }
});

test('standalone HTML export wires all theme syntax tokens and list marker styles', () => {
  for (const theme of THEME_LIST) {
    const html = buildStandaloneHtml(
      {
        id: 'note-1',
        name: 'sample.md',
        path: 'sample.md',
        content: '# Title\n\n- Bullet\n- [ ] Task\n\n> Quote\n\n`inline`\n',
        modifiedAt: Date.now(),
        createdAt: Date.now(),
      },
      theme
    );

    assert.ok(html.includes(`--heading: ${theme.syntax.heading};`));
    assert.ok(html.includes(`--italic: ${theme.syntax.italic};`));
    assert.ok(html.includes(`--quote: ${theme.syntax.quote};`));
    assert.ok(html.includes(`--list-marker: ${theme.syntax.listMarker};`));
    assert.ok(html.includes(`--pre-bg: ${theme.codeBg};`));
    assert.ok(html.includes('accent-color: var(--accent);'));
  }
});
