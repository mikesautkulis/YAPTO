import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isSafeExternalUrl,
  stripInlineMarkdownForLabel,
  tokenizeChecklistInlineMarkdown,
} from './todayChecklistFormat';

test('isSafeExternalUrl permits http/https/mailto and rejects unsafe schemes', () => {
  assert.equal(isSafeExternalUrl('https://example.com/docs'), true);
  assert.equal(isSafeExternalUrl('http://example.com'), true);
  assert.equal(isSafeExternalUrl('mailto:team@example.com'), true);
  assert.equal(isSafeExternalUrl('javascript:alert(1)'), false);
  assert.equal(isSafeExternalUrl('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(isSafeExternalUrl('vbscript:msgbox(1)'), false);
  assert.equal(isSafeExternalUrl('relative/note.md'), false);
});

test('tokenizeChecklistInlineMarkdown parses bold, italic, strike, code, links, wikilinks, bare URLs, and tags', () => {
  const input =
    'Ship **release** with *clean* ~~old~~ `npm test`, [docs](https://example.com), [[Roadmap|Plan]], https://site.test/a., and #work/q4';
  const tokens = tokenizeChecklistInlineMarkdown(input);

  assert.ok(tokens.some((t) => t.type === 'bold'));
  assert.ok(tokens.some((t) => t.type === 'italic'));
  assert.ok(tokens.some((t) => t.type === 'strike'));
  assert.ok(tokens.some((t) => t.type === 'code' && t.text === 'npm test'));
  assert.ok(
    tokens.some(
      (t) =>
        t.type === 'link' && t.label === 'docs' && t.href === 'https://example.com' && t.isExternal
    )
  );
  assert.ok(
    tokens.some((t) => t.type === 'wikilink' && t.target === 'Roadmap' && t.label === 'Plan')
  );
  assert.ok(tokens.some((t) => t.type === 'url' && t.href === 'https://site.test/a'));
  assert.ok(tokens.some((t) => t.type === 'tag' && t.tag === 'work/q4' && t.label === '#work/q4'));
});

test('tokenizeChecklistInlineMarkdown neutralizes unsafe markdown link schemes', () => {
  const tokens = tokenizeChecklistInlineMarkdown('Click [here](javascript:alert(1)) now');
  assert.ok(!tokens.some((t) => t.type === 'link'));
  assert.equal(
    stripInlineMarkdownForLabel('Click [here](javascript:alert(1)) now'),
    'Click here now'
  );
});

test('stripInlineMarkdownForLabel produces readable plain text for accessibility labels', () => {
  const raw = 'Review **PR #42** in `src/app.ts` with [[Architecture|Arch]] #eng';
  assert.equal(stripInlineMarkdownForLabel(raw), 'Review PR #42 in src/app.ts with Arch #eng');
});
