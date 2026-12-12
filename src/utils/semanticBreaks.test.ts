import test from 'node:test';
import assert from 'node:assert/strict';
import { formatSemanticLineBreaks } from './semanticBreaks';

test('formatSemanticLineBreaks splits prose sentences onto separate lines while preserving code, lists, and headings', () => {
  const input = [
    '# Heading 1',
    '',
    'This is the first sentence. This is the second sentence! Is this the third sentence?',
    '',
    '- List item one with a sentence. Second sentence in list.',
    '',
    '```ts',
    'const x = 1.5;',
    'console.log(x);',
    '```',
    '',
    '> Blockquote line one. Line two of quote.',
  ].join('\n');

  const expected = [
    '# Heading 1',
    '',
    'This is the first sentence.',
    'This is the second sentence!',
    'Is this the third sentence?',
    '',
    '- List item one with a sentence. Second sentence in list.',
    '',
    '```ts',
    'const x = 1.5;',
    'console.log(x);',
    '```',
    '',
    '> Blockquote line one. Line two of quote.',
  ].join('\n');

  assert.equal(formatSemanticLineBreaks(input), expected);
});
