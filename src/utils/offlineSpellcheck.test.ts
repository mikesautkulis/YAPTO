import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import nspell from 'nspell';
import { EditorState } from '@codemirror/state';
import { ensureSyntaxTree } from '@codemirror/language';
import { markdown, markdownLanguage } from '../components/editor/markdownLanguageSupport';
import { resolveCodeMirrorCodeLanguage } from './codeHighlighting';
import {
  buildLowercaseWordSet,
  createOfflineSpellEngine,
  extractMarkdownSpellTokensFromState,
  extractPlainTextSpellTokensForLine,
  extractTodoProseTokensForLine,
  normalizeCustomSpellDictionary,
  normalizeSpellDictionaryWord,
  shouldSkipSpellToken,
} from './offlineSpellcheck';

test('shouldSkipSpellToken skips identifiers, acronyms, digits, and allowlisted terms while keeping prose', () => {
  assert.equal(shouldSkipSpellToken('a'), true);
  assert.equal(shouldSkipSpellToken('v2'), true);
  assert.equal(shouldSkipSpellToken('API'), true);
  assert.equal(shouldSkipSpellToken('my_var'), true);
  assert.equal(shouldSkipSpellToken('camelCaseWord'), true);
  assert.equal(shouldSkipSpellToken('Markdown'), true);
  assert.equal(shouldSkipSpellToken('YAPTO'), true);

  assert.equal(shouldSkipSpellToken('speling'), false);
  assert.equal(shouldSkipSpellToken('Calendar'), false);
  assert.equal(shouldSkipSpellToken("doesn't"), false);
});

test('normalizeCustomSpellDictionary cleans punctuation, normalizes apostrophes, and deduplicates case-insensitively', () => {
  assert.equal(normalizeSpellDictionaryWord('  “won’t” '), "won't");
  assert.equal(normalizeSpellDictionaryWord('1234'), '');

  const normalized = normalizeCustomSpellDictionary([
    '  Submodule ',
    'submodule',
    'YAPTO-note!',
    '“don’t”',
    '123',
    "don't",
  ]);
  assert.deepEqual(normalized, ['Submodule', 'YAPTO-note', "don't"]);
});

test('extractPlainTextSpellTokensForLine checks prose and skips URLs and email addresses', () => {
  const line = 'Send repot to team@example.com or visit https://docs.example.org/typoo tomorrow';
  const tokens = extractPlainTextSpellTokensForLine(line, 10);
  const words = tokens.map((t) => t.word);

  assert.deepEqual(words, ['Send', 'repot', 'to', 'or', 'visit', 'tomorrow']);
  const repotToken = tokens.find((t) => t.word === 'repot');
  assert.ok(repotToken);
  assert.equal(line.slice(repotToken.from - 10, repotToken.to - 10), 'repot');
});

test('extractTodoProseTokensForLine checks task titles while skipping priorities, dates, projects, contexts, and tags', () => {
  const line =
    'x 2026-12-30 (A) 2026-12-28 Reviw quarterly +Roadmap @office due:2026-12-31 t:2026-12-29 rec:+1w h:1 https://exampel.org';
  const tokens = extractTodoProseTokensForLine(line, 0);
  assert.deepEqual(
    tokens.map((t) => t.word),
    ['Reviw', 'quarterly']
  );
  assert.equal(line.slice(tokens[0].from, tokens[0].to), 'Reviw');
});

test('extractMarkdownSpellTokensFromState skips code, links, wiki-links, tags, and @time reminders while checking prose', () => {
  const doc = [
    '# Weekly Planing',
    '',
    'Check `inlinetypo`, [Docs](https://exampel.org/path), [[ProjectNote|AliasTypo]], and #work_tag.',
    '@09:30-10:00 -15m Sync with teamm',
    '',
    '```ts',
    'const wrngVarName = true;',
    '```',
    '',
    'Final sentnce here.',
  ].join('\n');

  const state = EditorState.create({
    doc,
    extensions: [
      markdown({ base: markdownLanguage, codeLanguages: resolveCodeMirrorCodeLanguage }),
    ],
  });
  ensureSyntaxTree(state, doc.length, 500);

  const tokens = extractMarkdownSpellTokensFromState(state, [{ from: 0, to: doc.length }]);
  const words = tokens.map((t) => t.word);

  assert.ok(words.includes('Weekly'));
  assert.ok(words.includes('Planing'));
  assert.ok(words.includes('teamm'));
  assert.ok(words.includes('sentnce'));

  assert.equal(words.includes('inlinetypo'), false);
  assert.equal(words.includes('exampel'), false);
  assert.equal(words.includes('AliasTypo'), false);
  assert.equal(words.includes('work_tag'), false);
  assert.equal(words.includes('wrngVarName'), false);

  for (const tok of tokens) {
    assert.equal(doc.slice(tok.from, tok.to), tok.word);
  }
});

test('createOfflineSpellEngine checks bundled dictionary, returns suggestions, and respects custom/ignored sets', () => {
  const aff = fs.readFileSync(
    path.resolve(process.cwd(), 'node_modules/dictionary-en/index.aff'),
    'utf8'
  );
  const dic = fs.readFileSync(
    path.resolve(process.cwd(), 'node_modules/dictionary-en/index.dic'),
    'utf8'
  );

  const engine = createOfflineSpellEngine(nspell, aff, dic);

  assert.equal(engine.isWordCorrect('scheduled'), true);
  assert.equal(engine.isWordCorrect("doesn't"), true);
  assert.equal(engine.isWordCorrect("Reader's"), true);
  assert.equal(engine.isWordCorrect('speling'), false);

  const suggestions = engine.getSuggestions('speling', 5);
  assert.ok(suggestions.includes('spelling'));

  const customWords = buildLowercaseWordSet(['Submodul']);
  const ignoredWords = buildLowercaseWordSet(['Notez']);
  assert.equal(engine.isWordCorrect('submodul', { customWords }), true);
  assert.equal(engine.isWordCorrect('notez', { ignoredWords }), true);
  assert.equal(engine.isWordCorrect('speling', { customWords, ignoredWords }), false);
});

test('extractMarkdownSpellTokensFromState skips YAML frontmatter tags in visible range', () => {
  const doc = ['---', 'tags: [custom_fm_tag, proj/alpha]', '---', '', 'Plain wrd here.'].join('\n');
  const state = EditorState.create({
    doc,
    extensions: [
      markdown({ base: markdownLanguage, codeLanguages: resolveCodeMirrorCodeLanguage }),
    ],
  });
  ensureSyntaxTree(state, doc.length, 500);
  const tokens = extractMarkdownSpellTokensFromState(state, [{ from: 0, to: doc.length }]);
  const words = tokens.map((t) => t.word);
  assert.equal(words.includes('alpha'), false);
  assert.ok(words.includes('wrd'));
});

test('extractMarkdownSpellTokensFromState skips YAML frontmatter tags in visible range', () => {
  const doc = ['---', 'tags: [custom_fm_tag, proj/alpha]', '---', '', 'Plain wrd here.'].join('\n');
  const state = EditorState.create({
    doc,
    extensions: [
      markdown({ base: markdownLanguage, codeLanguages: resolveCodeMirrorCodeLanguage }),
    ],
  });
  ensureSyntaxTree(state, doc.length, 500);
  const tokens = extractMarkdownSpellTokensFromState(state, [{ from: 0, to: doc.length }]);
  const words = tokens.map((t) => t.word);
  assert.equal(words.includes('alpha'), false);
  assert.ok(words.includes('wrd'));
});
