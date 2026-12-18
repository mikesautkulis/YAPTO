import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatShareTodoLine,
  normalizeIncomingSharePayload,
  parseShareTargetSearchParams,
  stripShareTargetSearchParams,
} from './shareCapture';

test('normalizeIncomingSharePayload formats title and URL as Markdown links while preserving multiline text', () => {
  const linkOnly = normalizeIncomingSharePayload(
    {
      title: 'Offline Plaintext [Guide]',
      text: 'https://example.com/guide?ref=1',
    },
    { newNoteFileExtension: '.md' }
  );

  assert.equal(linkOnly.detectedUrl, 'https://example.com/guide?ref=1');
  assert.equal(
    linkOnly.markdownBody,
    '[Offline Plaintext \\[Guide\\]](https://example.com/guide?ref=1)'
  );
  assert.equal(
    linkOnly.todoSingleLine,
    '[Offline Plaintext \\[Guide\\]](https://example.com/guide?ref=1)'
  );
  assert.equal(linkOnly.suggestedFilename, 'Offline-Plaintext-Guide.md');
  assert.ok(
    linkOnly.suggestedNoteBody.startsWith(
      '# Offline Plaintext [Guide]\n\nhttps://example.com/guide?ref=1'
    )
  );

  const multilineQuote = normalizeIncomingSharePayload(
    {
      title: 'Release Notes',
      text: 'Line one of quote\nLine two of quote',
      url: 'https://example.org/notes',
    },
    { newNoteFileExtension: '.md' }
  );

  assert.equal(
    multilineQuote.markdownBody,
    '[Release Notes](https://example.org/notes)\n\nLine one of quote\nLine two of quote'
  );
  assert.equal(
    multilineQuote.todoSingleLine,
    '[Release Notes](https://example.org/notes) — Line one of quote Line two of quote'
  );
});

test('normalizeIncomingSharePayload falls back cleanly to timestamp filename when no title is provided', () => {
  const ref = new Date(2026, 11, 14, 9, 5, 0);
  const plainSnippet = normalizeIncomingSharePayload(
    {
      text: 'Remember to check battery usage\nAnd compare 5k file scroll timing',
    },
    {
      newNoteFilenameFormat: 'YYYY-MM-DD_HH-mm',
      newNoteFileExtension: '.txt',
      referenceDate: ref,
    }
  );

  assert.equal(plainSnippet.suggestedFilename, '2026-12-14_09-05.txt');
  assert.equal(
    plainSnippet.dailyEntryText,
    'Remember to check battery usage\nAnd compare 5k file scroll timing'
  );
  assert.equal(
    plainSnippet.todoSingleLine,
    'Remember to check battery usage And compare 5k file scroll timing'
  );
  assert.equal(
    plainSnippet.suggestedNoteBody,
    'Remember to check battery usage\nAnd compare 5k file scroll timing\n'
  );
});

test('formatShareTodoLine applies optional priority and due:today without duplicating existing tokens', () => {
  assert.equal(
    formatShareTodoLine('Read [Spec](https://example.com)', {
      priority: 'A',
      includeDueToday: true,
      todayIso: '2026-12-14',
    }),
    '(A) Read [Spec](https://example.com) due:2026-12-14'
  );

  assert.equal(
    formatShareTodoLine('(B) Existing priority due:2026-12-20', {
      priority: 'a',
      includeDueToday: true,
      todayIso: '2026-12-14',
    }),
    '(A) Existing priority due:2026-12-20'
  );
});

test('parseShareTargetSearchParams and stripShareTargetSearchParams handle PWA GET shares safely', () => {
  assert.equal(parseShareTargetSearchParams('?action=today'), null);

  const parsed = parseShareTargetSearchParams(
    '?action=share&title=Hello%20World&text=Line%201%0ALine%202&url=https%3A%2F%2Fyapto.app'
  );
  assert.deepEqual(parsed, {
    title: 'Hello World',
    text: 'Line 1\nLine 2',
    url: 'https://yapto.app',
  });

  assert.equal(
    stripShareTargetSearchParams('?action=today&title=Foo&text=Bar&url=https%3A%2F%2Fa.b'),
    '?action=today'
  );
  assert.equal(stripShareTargetSearchParams('?title=Foo&url=https%3A%2F%2Fa.b'), '');
});
