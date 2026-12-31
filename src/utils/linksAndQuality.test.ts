import test from 'node:test';
import assert from 'node:assert/strict';
import type { NoteFile } from '../types';
import { computeLineDiff, assembleMergedContent } from './lineDiff';
import { countTextLines, getContentCacheKey, getUtf8ByteLength } from './contentDigest';
import {
  computeRelativeMarkdownHref,
  extractMarkdownHeadings,
  findBacklinks,
  findUnlinkedMentions,
  linkUnlinkedMentionInContent,
  parseWikiLinks,
  resolveInternalLink,
  resolveNoteHeadingLineIndex,
  resolveWikiLink,
  rewriteLinksForNoteMoveOrRename,
  slugifyMarkdownHeading,
  splitInternalLinkTarget,
} from './wikiLinks';
import { parseMarkdownFrontmatter } from './markdownTags';
import {
  migrateLegacyCheckboxMarkersInMarkdown,
  preprocessMarkdownCheckboxesForMarked,
  resolveInteractiveTaskCheckboxTarget,
  transformRenderedTaskListHtml,
  updateNthCheckboxStateInContent,
} from './markdownCheckboxes';
import { fixAllMarkdownLintIssues, lintMarkdownNote } from './markdownQuality';
import { formatNoteRelativePath, normalizeFolderPath, parsePathAndName } from './filePaths';

function makeNote(id: string, path: string, name: string, content: string): NoteFile {
  return {
    id,
    path,
    name,
    content,
    createdAt: 1,
    modifiedAt: 1,
  };
}

test('filePaths normalizes folders and parses paths cleanly', () => {
  assert.equal(normalizeFolderPath('Projects\\2026/'), '/Projects/2026');
  assert.equal(normalizeFolderPath(''), '/');
  assert.equal(formatNoteRelativePath('/Projects', 'Plan.md'), 'Projects/Plan.md');
  assert.deepEqual(parsePathAndName('tasks/todo.txt'), { path: '/tasks', name: 'todo.txt' });
});

test('wikiLinks parses, resolves, finds backlinks, and rewrites links on move/rename', () => {
  const n1 = makeNote(
    'n1',
    '/',
    'Index.md',
    'See [[Plan|Project Plan]] and [Spec](Projects/Spec.md).\n```\n[[Ignored]]\n```'
  );
  const n2 = makeNote('n2', '/Projects', 'Plan.md', 'Back to [[Index]].');
  const n3 = makeNote('n3', '/Projects', 'Spec.md', 'Specs here.');
  const all = [n1, n2, n3];

  const parsed = parseWikiLinks(n1.content);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].target, 'Plan');
  assert.equal(parsed[0].alias, 'Project Plan');

  assert.equal(resolveInternalLink('../Projects/Spec.md', all, n2)?.id, 'n3');
  assert.equal(computeRelativeMarkdownHref('/Projects', n1), '../Index.md');

  const backlinksToSpec = findBacklinks(n3, all);
  assert.equal(backlinksToSpec.length, 1);
  assert.equal(backlinksToSpec[0].sourceNoteId, 'n1');

  const moved = rewriteLinksForNoteMoveOrRename(all, 'n3', '/Archive', 'Old-Spec.md');
  assert.equal(moved.updatedNoteCount, 1);
  const updatedIndex = moved.updatedNotes.find((n) => n.id === 'n1')!;
  assert.ok(updatedIndex.content.includes('[Spec](Archive/Old-Spec.md)'));

  const txtNote = makeNote(
    't1',
    '/Projects',
    'plain.txt',
    'Keep literal [[Spec]] and [Spec](Spec.md) untouched.'
  );
  const movedTxtTarget = rewriteLinksForNoteMoveOrRename(
    [...all, txtNote],
    'n3',
    '/Archive',
    'Old-Spec.md'
  );
  const unchangedTxt = movedTxtTarget.updatedNotes.find((n) => n.id === 't1')!;
  assert.equal(unchangedTxt.content, txtNote.content);

  const movedTxtSelf = rewriteLinksForNoteMoveOrRename(
    [n1, n2, n3, txtNote],
    't1',
    '/Archive',
    'plain.txt'
  );
  const movedTxt = movedTxtSelf.updatedNotes.find((n) => n.id === 't1')!;
  assert.equal(movedTxt.content, txtNote.content);
});

test('lineDiff computes hunks and assembles merged content', () => {
  const local = ['line 1', 'local change', 'line 3'].join('\n');
  const remote = ['line 1', 'remote change', 'line 3'].join('\n');

  const diff = computeLineDiff(local, remote);
  assert.equal(diff.isIdentical, false);
  assert.equal(diff.hunks.length, 1);
  assert.equal(assembleMergedContent(diff, { 0: 'local' }), local);
  assert.equal(assembleMergedContent(diff, { 0: 'remote' }), remote);
  assert.equal(
    assembleMergedContent(diff, { 0: 'both' }),
    ['line 1', 'local change', 'remote change', 'line 3'].join('\n')
  );
});

test('markdownCheckboxes handles extended states, HTML transforms, updates, and legacy migration', () => {
  const md = '- [/] Working\n- [ ] ! Urgent task\n```\n- [!] In fence\n```';
  const preprocessed = preprocessMarkdownCheckboxesForMarked(md);
  assert.ok(preprocessed.includes('YAPTOCHK_in-progress_ Working'));

  const html = transformRenderedTaskListHtml(
    '<ul><li><input type="checkbox"> YAPTOCHK_in-progress_ Working</li><li><input type="checkbox"> ! Urgent task</li></ul>',
    { interactive: true }
  );
  assert.ok(html.includes('task-state-in-progress'));
  assert.ok(html.includes('task-admonition-important'));
  assert.ok(
    html.includes(
      '<span class="task-checkbox-hitarea"><input type="checkbox" class="task-checkbox cursor-pointer" data-task-index="1" data-task-state="unchecked" aria-label="Unchecked task"></span>'
    )
  );

  const staticHtml = transformRenderedTaskListHtml(
    '<ul><li><input type="checkbox" checked> Exported task</li></ul>',
    { interactive: false }
  );
  assert.equal(staticHtml.includes('task-checkbox-hitarea'), false);

  const updated = updateNthCheckboxStateInContent('- [ ] First\n- [ ] Second', 1, 'x');
  assert.equal(updated.changed, true);
  assert.equal(updated.updatedContent, '- [ ] First\n- [x] Second');

  const migrated = migrateLegacyCheckboxMarkersInMarkdown(
    '- [!] Urgent\n```\n- [!] Keep fence\n```'
  );
  assert.equal(migrated.convertedCount, 1);
  assert.equal(migrated.updatedContent, '- [ ] ! Urgent\n```\n- [!] Keep fence\n```');
});

test('resolveInteractiveTaskCheckboxTarget allows checkbox or hitarea clicks and ignores task text', () => {
  const checkboxEl = {
    tagName: 'INPUT',
    type: 'checkbox',
    closest: () => null,
    getAttribute: (name: string) => (name === 'data-task-index' ? '0' : 'checked'),
  };
  const hitAreaEl = {
    tagName: 'SPAN',
    closest: (selector: string) => (selector.includes('.task-checkbox-hitarea') ? hitAreaEl : null),
    querySelector: () => checkboxEl,
  };
  const taskTextEl = {
    tagName: 'SPAN',
    closest: (selector: string) =>
      selector.includes('li.task-list-item') ? { tagName: 'LI' } : null,
  };
  const menuButtonEl = {
    tagName: 'BUTTON',
    closest: (selector: string) =>
      selector.includes('.task-state-menu-trigger') ? { tagName: 'BUTTON' } : null,
  };

  assert.equal(resolveInteractiveTaskCheckboxTarget(checkboxEl), checkboxEl);
  assert.equal(resolveInteractiveTaskCheckboxTarget(hitAreaEl), checkboxEl);
  assert.equal(resolveInteractiveTaskCheckboxTarget(taskTextEl), null);
  assert.equal(resolveInteractiveTaskCheckboxTarget(menuButtonEl), null);
  assert.equal(resolveInteractiveTaskCheckboxTarget(null), null);
});

test('markdownQuality masks wiki-links during markdownlint and fixes safe issues', async () => {
  const md = '# Heading\n\nSee [[Roadmap]] and   \ntrailing spaces   \n';
  const issues = await lintMarkdownNote(md, 2);
  assert.ok(issues.length > 0);
  // Wiki-links should not produce link/bracket warnings
  assert.equal(
    issues.some((i) => i.lineNumber === 3 && i.ruleCode === 'MD039'),
    false
  );

  const fixed = await fixAllMarkdownLintIssues('# Heading\n\n-  Extra list space\n', 2);
  assert.ok(fixed.fixedCount > 0);
  assert.equal(fixed.updatedContent, '# Heading\n\n- Extra list space\n');
});

test('contentDigest hashes stably, counts lines accurately, and matches Buffer UTF-8 byte lengths', () => {
  const ascii = 'Hello world\nSecond line';
  const multiByte = 'Café ☕ notes\n日本語 🚀✨\n';

  assert.equal(getContentCacheKey(ascii), getContentCacheKey('Hello world\nSecond line'));
  assert.notEqual(getContentCacheKey(ascii), getContentCacheKey(multiByte));

  assert.equal(getUtf8ByteLength(''), Buffer.byteLength('', 'utf8'));
  assert.equal(getUtf8ByteLength(ascii), Buffer.byteLength(ascii, 'utf8'));
  assert.equal(getUtf8ByteLength(multiByte), Buffer.byteLength(multiByte, 'utf8'));

  assert.equal(countTextLines(''), 0);
  assert.equal(countTextLines('single'), 1);
  assert.equal(countTextLines(ascii), 2);
  assert.equal(countTextLines(multiByte), 3);
});

test('wikiLinks WeakMap index resolves exact, relative, extensionless, and dynamically resized note arrays', () => {
  const rootGuide = makeNote('g1', '/', 'Guide.md', '# Root');
  const projectGuide = makeNote('g2', '/Projects', 'Guide.md', '# Project');
  const notes = [rootGuide, projectGuide];

  assert.equal(resolveWikiLink('Projects/Guide', notes)?.id, 'g2');
  assert.equal(resolveWikiLink('Projects/Guide.md', notes)?.id, 'g2');
  assert.equal(resolveWikiLink('Guide', notes)?.id, 'g1');

  const added = makeNote('g3', '/Archive', 'Notes.txt', 'Archived');
  notes.push(added);
  assert.equal(resolveWikiLink('Archive/Notes', notes)?.id, 'g3');
  assert.equal(resolveInternalLink('../Archive/Notes.txt', notes, projectGuide)?.id, 'g3');
});

test('parseMarkdownFrontmatter slices note bodies cleanly without retaining raw body in cache metadata', () => {
  const withFm = '---\ntags: [work, q4]\n---\n\n# Heading\nBody line';
  const first = parseMarkdownFrontmatter(withFm);
  const second = parseMarkdownFrontmatter(withFm);

  assert.equal(first.hasFrontmatter, true);
  assert.deepEqual(first.tags, ['work', 'q4']);
  assert.equal(first.body, '\n# Heading\nBody line');
  assert.deepEqual(second, first);

  const withoutFm = 'Plain note without frontmatter';
  const plain = parseMarkdownFrontmatter(withoutFm);
  assert.equal(plain.hasFrontmatter, false);
  assert.deepEqual(plain.tags, []);
  assert.equal(plain.body, withoutFm);
});

test('buildWorkspaceTagIndex returns memoized summary for unchanged notes and refreshes on mutation or cache clear', async () => {
  const { buildWorkspaceTagIndex, clearMarkdownTagCaches } = await import('./markdownTags');
  clearMarkdownTagCaches();

  const noteA = makeNote('n1', '/', 'Alpha.md', '# Alpha\n#work/q4 #planning');
  const noteB = makeNote('n2', '/', 'Beta.md', '# Beta\n#work');
  const notes = [noteA, noteB];

  const first = buildWorkspaceTagIndex(notes);
  const second = buildWorkspaceTagIndex(notes);
  assert.equal(first, second, 'identical notes snapshot should hit WeakMap summary cache');
  assert.equal(first.find((t) => t.normalized === 'work')?.count, 2);

  noteB.content = '# Beta\n#personal';
  const afterMutation = buildWorkspaceTagIndex(notes);
  assert.notEqual(afterMutation, first);
  assert.equal(afterMutation.find((t) => t.normalized === 'work/q4')?.count, 1);
  assert.equal(afterMutation.find((t) => t.normalized === 'personal')?.count, 1);

  clearMarkdownTagCaches();
  const afterClear = buildWorkspaceTagIndex(notes);
  assert.notEqual(afterClear, afterMutation);
  assert.deepEqual(afterClear, afterMutation);
});

test('wikiLinks splits heading targets, extracts deduplicated heading slugs, and resolves heading lines', () => {
  assert.deepEqual(splitInternalLinkTarget('Projects/Plan.md#Q1 Goals'), {
    noteTarget: 'Projects/Plan.md',
    headingFragment: 'Q1 Goals',
  });
  assert.deepEqual(splitInternalLinkTarget('#Overview'), {
    noteTarget: '',
    headingFragment: 'Overview',
  });
  assert.equal(slugifyMarkdownHeading('Q1 Goals & Milestones!'), 'q1-goals-milestones');

  const md = [
    '# Plan',
    'Jump to [[#Summary]] right now.',
    '```md',
    '# Fake Fence Heading',
    '```',
    '## Summary',
    '### Summary',
    '## Q1 Goals & Milestones!',
  ].join('\n');

  const sameNoteLinks = parseWikiLinks(md);
  assert.equal(sameNoteLinks[0].target, '#Summary');

  const headings = extractMarkdownHeadings(md);
  assert.deepEqual(
    headings.map((h) => ({ slug: h.slug, line: h.lineIndex })),
    [
      { slug: 'plan', line: 0 },
      { slug: 'summary', line: 5 },
      { slug: 'summary-1', line: 6 },
      { slug: 'q1-goals-milestones', line: 7 },
    ]
  );

  assert.equal(resolveNoteHeadingLineIndex(md, 'Summary'), 5);
  assert.equal(resolveNoteHeadingLineIndex(md, 'summary-1'), 6);
  assert.equal(resolveNoteHeadingLineIndex(md, 'Q1 Goals & Milestones!'), 7);
  assert.equal(resolveNoteHeadingLineIndex(md, 'Fake Fence Heading'), null);
});

test('findUnlinkedMentions skips code, links, tags, and frontmatter and linkUnlinkedMentionInContent converts prose mentions', () => {
  const target = makeNote('target', '/Projects', 'Atlas.md', '# Atlas\nOverview');
  const source = makeNote(
    'src',
    '/',
    'Journal.md',
    [
      '---',
      'title: Atlas Log',
      '---',
      'Read #Atlas docs with `Atlas` code.',
      'Linked [[Atlas]] already.',
      'See plain atlas architecture notes today.',
      '```',
      'Atlas inside code fence',
      '```',
    ].join('\n')
  );
  const txtNote = makeNote('txt', '/', 'notes.txt', 'Plain text mentions Atlas.');

  const mentions = findUnlinkedMentions(target, [target, source, txtNote]);
  assert.equal(mentions.length, 1);
  assert.equal(mentions[0].sourceNoteId, 'src');
  assert.equal(mentions[0].lineIndex, 5);
  assert.equal(mentions[0].matchedText, 'atlas');

  const updated = linkUnlinkedMentionInContent(source.content, target, mentions[0]);
  assert.ok(updated);
  assert.ok(updated.includes('See plain [[Atlas|atlas]] architecture notes today.'));
  assert.equal(findUnlinkedMentions(target, [target, { ...source, content: updated }]).length, 0);
});
