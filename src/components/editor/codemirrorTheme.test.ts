import test from 'node:test';
import assert from 'node:assert/strict';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { markdown, markdownLanguage } from './markdownLanguageSupport';
import { HighlightStyle, ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import { highlightTree } from '@lezer/highlight';
import { THEME_LIST } from '../../utils/themePresets';
import {
  ANDROID_IME_CONTENT_ATTRIBUTES,
  createEditorThemeStyles,
  createMarkdownHighlightStyleSpecs,
  createMobileKeyboardExtension,
} from './codemirrorTheme';
import { buildStandaloneHtml } from '../../utils/exportUtils';
import {
  ensureCodeLanguagesLoadedForMarkdown,
  resolveCodeMirrorCodeLanguage,
} from '../../utils/codeHighlighting';
import capacitorConfig from '../../../capacitor.config';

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

test('bullet text and checkbox task text both stay unstyled primary foreground across all 20 themes', () => {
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

    // TaskMarker tokens must NEVER inherit keyword/number colors from HighlightStyle
    const allCheckboxDoc = [
      '- [ ] unchecked',
      '- [x] checked',
      '- [/] in progress',
      '- [>] deferred',
      '- [<] scheduled',
      '- [-] cancelled',
    ].join('\n');
    const cbResult = collectHighlightedSpans(allCheckboxDoc, specs);
    const cbTaskMarkers = cbResult.astNodes.filter((n) => n.name === 'TaskMarker');
    assert.equal(cbTaskMarkers.length, 6, `${theme.id}: all 6 states must parse as TaskMarker`);
    assert.equal(
      cbResult.astNodes.filter((n) => n.name === 'Link').length,
      0,
      `${theme.id}: no checkbox state should parse as Link`
    );
    for (const token of ['[ ]', '[x]', '[/]', '[>]', '[<]', '[-]']) {
      const markerSpan = cbResult.spans.find((s) => s.text === token);
      assert.equal(
        markerSpan,
        undefined,
        `${theme.id}: TaskMarker ${token} must not receive HighlightStyle coloring`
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

    // Inline code must NOT have pill box styling in raw HighlightStyle
    const codeStyleJoined = codeTaskSpan.styles.join(';');
    assert.ok(
      !/background-color\s*:|padding\s*:|border-radius\s*:/i.test(codeStyleJoined),
      `${theme.id}: raw editor inline code must not render a pill box (${codeStyleJoined})`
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

    // Fenced code AST node provides CodeText (never InlineCode) for decoupled line/foreground decoration
    assert.ok(astNodes.some((n) => n.name === 'FencedCode'));
    assert.ok(
      astNodes.some((n) => n.name === 'CodeText' && n.text.includes('const codeBlockLine'))
    );
    assert.ok(
      !astNodes.some((n) => n.name === 'InlineCode' && n.text.includes('const codeBlockLine'))
    );
    assert.ok(astNodes.some((n) => n.name === 'InlineCode' && n.text === '`code task`'));
  }
});

test('selective raw editor pills apply borderless flat tints only to inline code, hashtags, admonitions, and @time reminders', () => {
  for (const theme of THEME_LIST) {
    const styles = createEditorThemeStyles(theme, 15, 'monospace') as Record<
      string,
      Record<string, string>
    >;

    // Inline code: single AST wrapper gets subtle flat tint with zero heavy border
    assert.equal(styles['.cm-inline-code'].backgroundColor, theme.syntax.inlineCodeBg);
    assert.equal(styles['.cm-inline-code'].borderRadius, '3px');
    assert.equal(styles['.cm-inline-code'].padding, '0 3px');
    assert.equal(styles['.cm-inline-code'].border, undefined);
    assert.equal(styles['.cm-inline-code > span'].backgroundColor, 'transparent');

    // Fenced code blocks reset padding and background cleanly
    assert.equal(
      styles['.cm-fenced-code-text, .cm-fenced-code-text > span'].backgroundColor,
      'transparent'
    );
    assert.equal(styles['.cm-fenced-code-text, .cm-fenced-code-text > span'].padding, '0');
    assert.equal(styles['.cm-fenced-code-text, .cm-fenced-code-text > span'].borderRadius, '0');

    // Inline #hashtags: borderless flat tint
    assert.equal(styles['.cm-hashtag'].color, theme.syntax.link);
    assert.equal(styles['.cm-hashtag'].backgroundColor, theme.accentTonal);
    assert.equal(styles['.cm-hashtag'].borderRadius, '3px');
    assert.equal(styles['.cm-hashtag'].padding, '0 4px');
    assert.equal(styles['.cm-hashtag'].border, undefined);

    // Inline admonitions: compact borderless flat-tint badges
    assert.equal(styles['.cm-task-admonition'].borderRadius, '3px');
    assert.equal(styles['.cm-task-admonition'].padding, '0 3px');
    assert.equal(styles['.cm-task-admonition'].border, undefined);
    for (const admCls of [
      '.cm-task-admonition-important',
      '.cm-task-admonition-priority',
      '.cm-task-admonition-question',
      '.cm-task-admonition-quote',
    ]) {
      assert.ok(styles[admCls].backgroundColor, `${theme.id}: ${admCls} must have flat tint`);
      assert.equal(styles[admCls].border, undefined);
    }

    // Daily @time reminders: tabular monospace flat tint without bottom border
    assert.equal(styles['.cm-daily-reminder'].color, theme.syntax.link);
    assert.equal(styles['.cm-daily-reminder'].backgroundColor, theme.accentTonal);
    assert.equal(styles['.cm-daily-reminder'].borderRadius, '3px');
    assert.equal(styles['.cm-daily-reminder'].padding, '0 4px');
    assert.equal(styles['.cm-daily-reminder'].borderBottom, undefined);
    assert.equal(styles['.cm-daily-reminder'].border, undefined);

    // All task checkboxes and list markers stay pill-free with 3-part contrast:
    // hyphen (listMarker) != brackets (textSecondary across all 6 states) != unified inner glyph (#fbbf24 / #b45309)
    assert.equal(styles['.cm-list-marker'].color, theme.syntax.listMarker);
    assert.equal(styles['.cm-list-marker'].backgroundColor, undefined);
    assert.equal(styles['.cm-list-marker'].padding, undefined);
    assert.equal(styles['.cm-task-marker'].backgroundColor, undefined);
    assert.equal(styles['.cm-task-marker'].padding, undefined);
    assert.equal(styles['.cm-task-marker'].borderRadius, undefined);
    assert.equal(styles['.cm-task-marker'].color, theme.textSecondary);
    assert.equal(styles['.cm-task-marker'].display, 'inline-block');
    assert.equal(styles['.cm-task-marker'].verticalAlign, 'baseline');
    assert.equal(styles['.cm-task-marker'].textDecoration, 'none !important');
    assert.notEqual(
      styles['.cm-task-marker'].color.toLowerCase(),
      theme.syntax.listMarker.toLowerCase(),
      `${theme.id}: checkbox brackets must differ from preceding listMarker hyphen`
    );

    const allStatesBracketSelector =
      '.cm-task-marker-unchecked, .cm-task-marker-checked, .cm-task-marker-in-progress, .cm-task-marker-deferred, .cm-task-marker-scheduled, .cm-task-marker-cancelled';
    assert.equal(styles[allStatesBracketSelector].color, theme.textSecondary);
    assert.equal(styles[allStatesBracketSelector].backgroundColor, undefined);

    assert.equal(
      styles['.cm-task-marker span:not(.cm-task-marker-glyph)'].color,
      'inherit',
      `${theme.id}: nested wrapper spans inside brackets must inherit bracket color`
    );

    const glyphSelector =
      '.cm-task-marker-glyph, .cm-task-marker .cm-task-marker-glyph, .cm-task-marker .cm-task-marker-glyph span';
    const expectedInnerGlyphColor = theme.type === 'dark' ? '#fbbf24' : '#b45309';
    assert.equal(styles[glyphSelector].color, expectedInnerGlyphColor);
    assert.equal(styles[glyphSelector].fontWeight, '700');
    assert.equal(styles[glyphSelector].backgroundColor, undefined);
    assert.equal(styles[glyphSelector].display, 'inline-block');
    assert.equal(styles[glyphSelector].verticalAlign, 'baseline');
    assert.equal(styles[glyphSelector].textDecoration, 'none !important');
    assert.notEqual(
      styles[glyphSelector].color.toLowerCase(),
      theme.textSecondary.toLowerCase(),
      `${theme.id}: inner checkbox glyph must contrast against surrounding brackets`
    );

    const uncheckedGlyphSelector =
      '.cm-task-marker-glyph-unchecked, .cm-task-marker .cm-task-marker-glyph-unchecked, .cm-task-marker .cm-task-marker-glyph-unchecked span';
    assert.equal(styles[uncheckedGlyphSelector].color, theme.textSecondary);
  }
});

test('Rebuilt Android-first themes match calibrated raw Markdown syntax tokens on Roadmap-like content', () => {
  const githubDark = THEME_LIST.find((t) => t.id === 'github-dark');
  const githubLight = THEME_LIST.find((t) => t.id === 'github-light');
  const catppuccinMocha = THEME_LIST.find((t) => t.id === 'catppuccin-mocha');
  const amoledBlack = THEME_LIST.find((t) => t.id === 'amoled-black');
  assert.ok(githubDark && githubLight && catppuccinMocha && amoledBlack);

  assert.equal(githubDark.syntax.heading, '#58a6ff');
  assert.equal(githubDark.syntax.listMarker, '#f2cc60');
  assert.equal(githubDark.syntax.inlineCode, '#79c0ff');
  assert.equal(githubDark.syntax.bold, '#e6edf3');
  assert.equal(githubDark.syntax.italic, '#e6edf3');
  assert.equal(githubDark.syntax.link, '#58a6ff');
  assert.equal(githubDark.syntax.quote, '#9ca6b3');

  assert.equal(githubLight.syntax.heading, '#0550ae');
  assert.equal(githubLight.syntax.listMarker, '#3b2300');
  assert.equal(githubLight.syntax.inlineCode, '#0550ae');
  assert.equal(githubLight.syntax.link, '#0969da');

  assert.equal(catppuccinMocha.syntax.heading, '#89b4fa');
  assert.equal(amoledBlack.bgCanvas, '#000000');

  const roadmapExcerpt = [
    '# Project Architecture & Roadmap',
    '',
    '- [x] Curated themes and `todo.txt` support with **bold** and *italic* and [Quick-Start](Quick-Start.md)',
  ].join('\n');

  const { spans } = collectHighlightedSpans(
    roadmapExcerpt,
    createMarkdownHighlightStyleSpecs(githubDark)
  );
  assert.equal(spans.find((s) => s.text === '#')?.resolvedColor, '#58a6ff');
  assert.equal(spans.find((s) => s.text.includes('todo.txt'))?.resolvedColor, '#79c0ff');
  assert.equal(spans.find((s) => s.text === 'bold')?.resolvedColor, '#e6edf3');
  assert.equal(spans.find((s) => s.text === 'italic')?.resolvedColor, '#e6edf3');
  assert.equal(spans.find((s) => s.text === 'Quick-Start')?.resolvedColor, '#58a6ff');
  assert.equal(
    spans.find((s) => s.text.includes('Curated themes')),
    undefined
  );
});

test('standalone HTML export wires reading-mode preview tokens and keeps checked tasks un-dimmed', () => {
  for (const theme of THEME_LIST) {
    const html = buildStandaloneHtml(
      {
        id: 'note-1',
        name: 'sample.md',
        path: 'sample.md',
        content: '# Title\n\n- Bullet\n- [ ] Task\n- [x] Done\n\n> Quote\n\n`inline`\n',
        modifiedAt: Date.now(),
        createdAt: Date.now(),
      },
      theme
    );

    assert.ok(html.includes(`--heading: ${theme.textPrimary};`));
    assert.ok(html.includes(`--bold: ${theme.textPrimary};`));
    assert.ok(html.includes(`--italic: ${theme.textPrimary};`));
    assert.ok(html.includes(`--inline-code: ${theme.textPrimary};`));
    assert.ok(html.includes(`--inline-code-bg: ${theme.syntax.inlineCodeBg};`));
    assert.ok(html.includes(`--link: ${theme.syntax.link};`));
    assert.ok(html.includes(`--quote: ${theme.textSecondary};`));
    assert.ok(html.includes(`--list-marker: ${theme.textSecondary};`));
    assert.ok(html.includes(`--pre-bg: ${theme.codeBg};`));
    assert.ok(html.includes('accent-color: var(--accent);'));
    assert.ok(html.includes('li.task-state-checked {\n      opacity: 1;\n    }'));
    assert.ok(html.includes('background: var(--accent-tonal);'));
  }
});

test('Android IME config restores native WebView InputConnection and enables predictive swipe typing in CodeMirror', () => {
  assert.equal(
    capacitorConfig.android?.captureInput,
    false,
    'captureInput must remain false so CapacitorWebView delegates to real WebView InputConnection'
  );

  assert.equal(ANDROID_IME_CONTENT_ATTRIBUTES.spellcheck, 'true');
  assert.equal(ANDROID_IME_CONTENT_ATTRIBUTES.autocorrect, 'on');
  assert.equal(ANDROID_IME_CONTENT_ATTRIBUTES.autocapitalize, 'sentences');
  assert.equal(ANDROID_IME_CONTENT_ATTRIBUTES.writingsuggestions, 'true');
  assert.equal(ANDROID_IME_CONTENT_ATTRIBUTES.inputmode, 'text');
  assert.ok(
    typeof ANDROID_IME_CONTENT_ATTRIBUTES.lang === 'string' &&
      ANDROID_IME_CONTENT_ATTRIBUTES.lang.length > 0
  );

  const state = EditorState.create({
    doc: 'Hello world',
    extensions: [createMobileKeyboardExtension()],
  });
  const attrsFacet = state.facet(EditorView.contentAttributes);
  const mergedAttrs = Object.assign({}, ...attrsFacet) as Record<string, string>;
  assert.equal(mergedAttrs.autocorrect, 'on');
  assert.equal(mergedAttrs.spellcheck, 'true');
  assert.equal(mergedAttrs.autocapitalize, 'sentences');
  assert.equal(mergedAttrs.writingsuggestions, 'true');
  assert.equal(mergedAttrs.inputmode, 'text');
  assert.equal(mergedAttrs.lang, ANDROID_IME_CONTENT_ATTRIBUTES.lang);
});

test('markdown with codeLanguages highlights TypeScript, Python, and SQL fenced blocks across themes', async () => {
  const doc = [
    '```typescript',
    'const count = 42;',
    "const label = 'ready';",
    '```',
    '',
    '```python',
    'import json',
    '```',
    '',
    '```sql',
    "SELECT id FROM tasks WHERE status = 'OPEN'",
    '```',
  ].join('\n');

  await ensureCodeLanguagesLoadedForMarkdown(doc);

  for (const theme of THEME_LIST.slice(0, 4)) {
    const state = EditorState.create({
      doc,
      extensions: [
        markdown({ base: markdownLanguage, codeLanguages: resolveCodeMirrorCodeLanguage }),
      ],
    });
    const hs = HighlightStyle.define(createMarkdownHighlightStyleSpecs(theme));
    const tree = ensureSyntaxTree(state, doc.length, 500) || syntaxTree(state);
    const rulesText = hs.module?.getRules() ?? '';
    const classColors = new Map<string, string>();
    for (const rule of rulesText.split('\n')) {
      const m = rule.match(/^\.([^\s{]+)\s*\{([^}]*)\}/);
      if (m) {
        const cm = m[2].match(/(?:^|;)\s*color:\s*([^;]+)/i);
        if (cm) classColors.set(m[1], cm[1].trim().toLowerCase());
      }
    }

    const tokenColors = new Map<string, string>();
    highlightTree(tree, hs, (from, to, cls) => {
      const text = doc.slice(from, to);
      const colors = cls
        .split(/\s+/)
        .map((c) => classColors.get(c))
        .filter((c): c is string => Boolean(c));
      if (colors.length > 0) {
        tokenColors.set(text, colors[colors.length - 1]);
      }
    });

    assert.equal(tokenColors.get('const'), theme.syntax.keyword.toLowerCase());
    assert.equal(tokenColors.get('42'), theme.syntax.number.toLowerCase());
    assert.equal(tokenColors.get("'ready'"), theme.syntax.string.toLowerCase());
    assert.equal(tokenColors.get('import'), theme.syntax.keyword.toLowerCase());
    assert.equal(tokenColors.get('SELECT'), theme.syntax.keyword.toLowerCase());
    assert.equal(tokenColors.get("'OPEN'"), theme.syntax.string.toLowerCase());
  }
});

test('markdown with codeLanguages highlights ArcGIS Arcade fenced blocks synchronously including leading whitespace', () => {
  const doc = [
    '``` arcade',
    '// Label expression',
    'var score = Round($feature.SCORE, 1);',
    'return IIf(score > 0, "Pass", `Low: ${score}`);',
    '```',
  ].join('\n');

  for (const theme of THEME_LIST.slice(0, 4)) {
    const state = EditorState.create({
      doc,
      extensions: [
        markdown({ base: markdownLanguage, codeLanguages: resolveCodeMirrorCodeLanguage }),
      ],
    });
    const hs = HighlightStyle.define(createMarkdownHighlightStyleSpecs(theme));
    const tree = ensureSyntaxTree(state, doc.length, 500) || syntaxTree(state);
    const rulesText = hs.module?.getRules() ?? '';
    const classColors = new Map<string, string>();
    for (const rule of rulesText.split('\n')) {
      const m = rule.match(/^\.([^\s{]+)\s*\{([^}]*)\}/);
      if (m) {
        const cm = m[2].match(/(?:^|;)\s*color:\s*([^;]+)/i);
        if (cm) classColors.set(m[1], cm[1].trim().toLowerCase());
      }
    }

    const tokenColors = new Map<string, string>();
    highlightTree(tree, hs, (from, to, cls) => {
      const text = doc.slice(from, to);
      const colors = cls
        .split(/\s+/)
        .map((c) => classColors.get(c))
        .filter((c): c is string => Boolean(c));
      if (colors.length > 0) {
        tokenColors.set(text, colors[colors.length - 1]);
      }
    });

    assert.equal(tokenColors.get('// Label expression'), theme.syntax.comment.toLowerCase());
    assert.equal(tokenColors.get('var'), theme.syntax.keyword.toLowerCase());
    assert.equal(tokenColors.get('$feature'), theme.syntax.link.toLowerCase());
    assert.equal(tokenColors.get('"Pass"'), theme.syntax.string.toLowerCase());
    assert.equal(tokenColors.get('1'), theme.syntax.number.toLowerCase());
  }
});

test('all default Markdown starter notes highlight cleanly across themes with deduplicated Lezer packages', async () => {
  const { readFileSync } = await import('node:fs');
  const { createInitialNotes } = await import('../../utils/defaultNotes');
  const starterNotes = createInitialNotes({
    quickStartContent: readFileSync('Quick-Start.md', 'utf8'),
    roadmapContent: readFileSync('Projects/Roadmap.md', 'utf8'),
  }).filter((n) => n.name.endsWith('.md'));
  assert.ok(starterNotes.length >= 3);

  for (const theme of THEME_LIST.slice(0, 4)) {
    const specs = createMarkdownHighlightStyleSpecs(theme);
    const hs = HighlightStyle.define(specs);
    for (const note of starterNotes) {
      const state = EditorState.create({
        doc: note.content,
        extensions: [
          markdown({ base: markdownLanguage, codeLanguages: resolveCodeMirrorCodeLanguage }),
        ],
      });
      const tree = ensureSyntaxTree(state, note.content.length, 500) || syntaxTree(state);
      let spanCount = 0;
      highlightTree(tree, hs, () => {
        spanCount++;
      });
      assert.ok(spanCount > 0, `${note.name} should yield highlighted spans on ${theme.id}`);
    }
  }
});
