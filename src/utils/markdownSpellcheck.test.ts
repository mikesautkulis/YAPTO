import test from 'node:test';
import assert from 'node:assert/strict';
import { EditorState } from '@codemirror/state';
import { ensureSyntaxTree } from '@codemirror/language';
import { markdown, markdownLanguage } from '../components/editor/markdownLanguageSupport';
import { resolveCodeMirrorCodeLanguage } from './codeHighlighting';
import { buildMarkdownSyntaxDecorationsFromTree, decorationSetsEqual } from './markdownSpellcheck';

function collectNoSpellRanges(doc: string) {
  const state = EditorState.create({
    doc,
    extensions: [
      markdown({ base: markdownLanguage, codeLanguages: resolveCodeMirrorCodeLanguage }),
    ],
  });
  ensureSyntaxTree(state, doc.length, 500);
  const decos = buildMarkdownSyntaxDecorationsFromTree(state, [{ from: 0, to: doc.length }]);

  const spans: Array<{ from: number; to: number; text: string; isLine: boolean }> = [];
  const iter = decos.iter();
  while (iter.value !== null) {
    const attrs = (iter.value.spec as { attributes?: Record<string, string> }).attributes;
    if (attrs?.spellcheck === 'false') {
      spans.push({
        from: iter.from,
        to: iter.to,
        text:
          iter.from === iter.to ? state.doc.lineAt(iter.from).text : doc.slice(iter.from, iter.to),
        isLine: iter.from === iter.to,
      });
    }
    iter.next();
  }
  return { state, decos, spans };
}

test('buildMarkdownSyntaxDecorationsFromTree excludes code blocks, inline code, links, URLs, and HTML from spellcheck while keeping prose checked', () => {
  const doc = [
    'Regular prose with a typo and `inlineCodeVar` plus [a link](https://example.com) and https://docs.example.org/path.',
    '',
    '<div class="embed">ignored</div>',
    '',
    '```arcade',
    'var fldVal = $feature.UNSPELLED_COL;',
    '```',
  ].join('\n');

  const { spans } = collectNoSpellRanges(doc);
  const excludedTexts = spans.map((s) => s.text);

  assert.ok(excludedTexts.includes('`inlineCodeVar`'));
  assert.ok(excludedTexts.includes('[a link](https://example.com)'));
  assert.ok(excludedTexts.includes('https://docs.example.org/path'));
  assert.ok(excludedTexts.includes('```arcade'));
  assert.ok(excludedTexts.includes('var fldVal = $feature.UNSPELLED_COL;'));

  // Plain prose at start of line 1 must not be wrapped with spellcheck="false"
  const proseIdx = doc.indexOf('Regular prose with a typo');
  const proseEnd = proseIdx + 'Regular prose with a typo'.length;
  assert.equal(
    spans.some((s) => !s.isLine && s.from <= proseIdx && s.to >= proseEnd),
    false,
    'Markdown prose must remain eligible for native spellcheck'
  );
});

test('decorationSetsEqual detects identical mapped decorations on unrelated prose edits', () => {
  const initialDoc = 'Hello wrld\n\n```arcade\nreturn $feature.ID;\n```\n';
  const state1 = EditorState.create({
    doc: initialDoc,
    extensions: [
      markdown({ base: markdownLanguage, codeLanguages: resolveCodeMirrorCodeLanguage }),
    ],
  });
  ensureSyntaxTree(state1, initialDoc.length, 500);
  const decos1 = buildMarkdownSyntaxDecorationsFromTree(state1, [
    { from: 0, to: initialDoc.length },
  ]);

  // Insert one plain character into prose on line 1 (far from fence decorations)
  const tr = state1.update({ changes: { from: 7, to: 7, insert: 'o' } });
  ensureSyntaxTree(tr.state, tr.state.doc.length, 500);
  const mapped = decos1.map(tr.changes);
  const rebuilt = buildMarkdownSyntaxDecorationsFromTree(tr.state, [
    { from: 0, to: tr.state.doc.length },
  ]);

  assert.equal(
    decorationSetsEqual(mapped, rebuilt),
    true,
    'Unrelated prose edit should match mapped non-prose decorations without DOM replacement'
  );

  // Adding a new inline code span must change the DecorationSet
  const tr2 = tr.state.update({ changes: { from: 0, to: 0, insert: '`foo` ' } });
  ensureSyntaxTree(tr2.state, tr2.state.doc.length, 500);
  const mapped2 = rebuilt.map(tr2.changes);
  const rebuilt2 = buildMarkdownSyntaxDecorationsFromTree(tr2.state, [
    { from: 0, to: tr2.state.doc.length },
  ]);

  assert.equal(decorationSetsEqual(mapped2, rebuilt2), false);
});

test('Extended checkbox states ([ ], [x], [/], [>], [<], [-]) parse as TaskMarker without Link tokens and receive spellcheck="false"', () => {
  const doc = [
    '- [ ] Unchecked item',
    '- [x] Done item',
    '- [/] In-progress item',
    '- [>] Deferred item',
    '- [<] Scheduled item',
    '- [-] Cancelled item',
  ].join('\n');

  const { state, spans } = collectNoSpellRanges(doc);
  const tree = ensureSyntaxTree(state, doc.length, 500);
  assert.ok(tree, 'Syntax tree must be available');

  const foundNodes: string[] = [];
  tree.iterate({
    enter(node) {
      if (node.name === 'Link' || node.name === 'TaskMarker') {
        foundNodes.push(node.name);
      }
    },
  });

  // Verify that all 6 items produced TaskMarker nodes and ZERO Link nodes
  const taskMarkerCount = foundNodes.filter((n) => n === 'TaskMarker').length;
  const linkCount = foundNodes.filter((n) => n === 'Link').length;
  assert.equal(taskMarkerCount, 6, 'All 6 checkbox states must parse as TaskMarker');
  assert.equal(linkCount, 0, 'No extended checkbox states should ever parse as Link');

  // Verify all checkbox markers and list markers receive spellcheck="false"
  const excludedTexts = spans.map((s) => s.text);
  assert.ok(excludedTexts.includes('[ ]'), '[ ] must have spellcheck="false"');
  assert.ok(excludedTexts.includes('[x]'), '[x] must have spellcheck="false"');
  assert.ok(excludedTexts.includes('[/]'), '[/] must have spellcheck="false"');
  assert.ok(excludedTexts.includes('[>]'), '[>] must have spellcheck="false"');
  assert.ok(excludedTexts.includes('[<]'), '[<] must have spellcheck="false"');
  assert.ok(excludedTexts.includes('[-]'), '[-] must have spellcheck="false"');
});
