import test from 'node:test';
import assert from 'node:assert/strict';
import { AppSettings, NoteFile } from '../types';
import { parseWorkspaceSearchQuery, searchWorkspaceNotes } from './workspaceSearch';

const BASE_SETTINGS: AppSettings = {
  viewMode: 'desktop',
  defaultLaunchView: 'today',
  cursorPositionOnOpen: 'top',
  indentSpaces: 2,
  dailyNotesFileName: 'daily-notes.md',
  dailyNotesDateFormat: 'YYYY-MM-DD ddd',
  dailyNotesTimeFormat: '24h',
  dailyNotesHeaderLevel: 2,
  dailyNotesInsertPosition: 'append',
  editorTheme: 'catppuccin-mocha',
  fontSize: 15,
  fontFamily: 'monospace',
  cloudSync: { autoSyncIntervalMinutes: 0 },
  todoFilePath: 'todo.txt',
  doneFilePath: 'done.txt',
};

const SAMPLE_NOTES: NoteFile[] = [
  {
    id: 'todo',
    name: 'todo.txt',
    path: '/',
    content: '(A) Ship release +work @ops\nBuy milk +errands\n',
    modifiedAt: 100,
    createdAt: 100,
    isTodo: true,
  },
  {
    id: 'daily',
    name: 'daily-notes.md',
    path: '/',
    content: [
      '## 2026-12-20',
      'alpha release checklist line 1',
      'alpha release checklist line 2',
      'alpha release checklist line 3',
      'alpha release checklist line 4',
      'alpha release checklist line 5 (still counted in total)',
    ].join('\n'),
    modifiedAt: 200,
    createdAt: 100,
    isQuickNote: true,
  },
  {
    id: 'proj-note',
    name: 'Architecture.md',
    path: '/Projects',
    content: `${'x'.repeat(70)} alpha release window ${'y'.repeat(70)}`,
    modifiedAt: 500,
    createdAt: 100,
  },
];

test('searchWorkspaceNotes returns browse mode ordered with open tabs first, then modifiedAt desc', () => {
  const result = searchWorkspaceNotes(SAMPLE_NOTES, '   ', ['todo'], 'todo', BASE_SETTINGS);

  assert.equal(result.mode, 'browse');
  assert.equal(result.commands.length, 0);
  assert.equal(result.contentMatches.length, 0);

  const noteResults = result.fileItems.filter((item) => item.kind === 'note');
  assert.deepEqual(
    noteResults.map((n) => n.noteId),
    ['todo', 'proj-note', 'daily']
  );
  assert.equal(noteResults[0].isOpenTab, true);
  assert.equal(noteResults[0].isActive, true);
  assert.equal(noteResults[0].meta.endsWith('· txt'), true);
  assert.equal(noteResults[1].subtitle, 'Projects/Architecture.md');
  assert.equal(noteResults[1].icon, 'note');
  assert.equal(noteResults[2].icon, 'daily');

  const hubResults = result.fileItems.filter((item) => item.kind === 'hub');
  assert.deepEqual(
    hubResults.map((h) => h.tab),
    ['today', 'files', 'settings']
  );
});

test('searchWorkspaceNotes supports > command mode filtering', () => {
  const allCommands = searchWorkspaceNotes(SAMPLE_NOTES, '>', [], 'todo', BASE_SETTINGS);
  assert.equal(allCommands.mode, 'command');
  assert.ok(allCommands.commands.length >= 10);

  const syncFiltered = searchWorkspaceNotes(
    SAMPLE_NOTES,
    '> github sync',
    [],
    'todo',
    BASE_SETTINGS
  );
  assert.equal(syncFiltered.mode, 'command');
  assert.deepEqual(
    syncFiltered.commands.map((c) => c.commandId),
    ['sync']
  );
});

test('searchWorkspaceNotes caps per-note snippets, counts total matches, and builds clipped highlights', () => {
  const result = searchWorkspaceNotes(
    SAMPLE_NOTES,
    'alpha release',
    [],
    'proj-note',
    BASE_SETTINGS
  );

  assert.equal(result.mode, 'search');
  // 5 matching lines in daily-notes.md + 1 long line in Architecture.md = 6 total
  assert.equal(result.totalContentMatches, 6);
  // Per-note cap is 4 for daily-notes.md + 1 for Architecture.md = 5 returned snippets
  assert.equal(result.contentMatches.length, 5);

  const longMatch = result.contentMatches.find((m) => m.noteId === 'proj-note');
  assert.ok(longMatch);
  assert.ok(longMatch.snippet.startsWith('...'));
  assert.ok(longMatch.snippet.endsWith('...'));
  assert.equal(longMatch.highlightRanges.length, 2);

  const highlightedWords = longMatch.highlightRanges.map((r) =>
    longMatch.snippet.slice(r.start, r.end)
  );
  assert.deepEqual(highlightedWords, ['alpha', 'release']);
});

test('parseWorkspaceSearchQuery parses tag, path, heading, exact phrases, and exclusions', () => {
  const parsed = parseWorkspaceSearchQuery(
    'tag:#work/q4 path:Projects heading:Milestone "exact launch" -draft'
  );
  assert.deepEqual(parsed.tags, ['work/q4']);
  assert.deepEqual(parsed.paths, ['projects']);
  assert.deepEqual(parsed.headings, ['milestone']);
  assert.deepEqual(parsed.excludedTerms, ['draft']);
  assert.deepEqual(parsed.positiveTerms, ['exact launch']);
  assert.equal(parsed.hasOperators, true);
});

test('searchWorkspaceNotes applies operators and ranks pinned notes ahead of open tabs', () => {
  const notesWithOperators: NoteFile[] = [
    {
      id: 'open-normal',
      name: 'Open.md',
      path: '/Notes',
      content: '# Overview\n#work launch notes',
      modifiedAt: 900,
      createdAt: 100,
    },
    {
      id: 'pinned-roadmap',
      name: 'Roadmap.md',
      path: '/Projects',
      content: '---\ntags: [work/q4]\n---\n\n## Q4 Launch Plan\nReady for exact release window.',
      modifiedAt: 100,
      createdAt: 100,
      isBookmarked: true,
    },
    {
      id: 'excluded-draft',
      name: 'Draft.md',
      path: '/Projects',
      content: '## Q4 Launch Plan\n#work/q4 draft exact release window.',
      modifiedAt: 800,
      createdAt: 100,
    },
  ];

  const browse = searchWorkspaceNotes(
    notesWithOperators,
    '',
    ['open-normal'],
    'open-normal',
    BASE_SETTINGS
  );
  const browseNotes = browse.fileItems.filter((item) => item.kind === 'note');
  assert.equal(browseNotes[0].noteId, 'pinned-roadmap');
  assert.equal(browseNotes[0].isPinned, true);

  const filteredFiles = searchWorkspaceNotes(
    notesWithOperators,
    'tag:#work/q4 path:projects heading:launch -draft',
    [],
    'open-normal',
    BASE_SETTINGS
  );
  assert.equal(filteredFiles.mode, 'search');
  assert.deepEqual(
    filteredFiles.fileItems.map((i) => (i.kind === 'note' ? i.noteId : '')),
    ['pinned-roadmap']
  );

  const filteredContent = searchWorkspaceNotes(
    notesWithOperators,
    'tag:#work/q4 path:projects heading:launch "exact release" -draft',
    [],
    'open-normal',
    BASE_SETTINGS
  );
  assert.equal(filteredContent.mode, 'search');
  assert.deepEqual(
    filteredContent.contentMatches.map((m) => m.noteId),
    ['pinned-roadmap']
  );

  const headingOnly = searchWorkspaceNotes(
    notesWithOperators,
    'heading:launch',
    [],
    'open-normal',
    BASE_SETTINGS
  );
  assert.equal(headingOnly.contentMatches.length, 2);
  assert.ok(headingOnly.contentMatches.every((m) => m.snippet.includes('Q4 Launch Plan')));
});
