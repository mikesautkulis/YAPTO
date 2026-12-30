import test from 'node:test';
import assert from 'node:assert/strict';
import { AppSettings, NoteFile } from '../types';
import { searchWorkspaceNotes } from './workspaceSearch';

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
