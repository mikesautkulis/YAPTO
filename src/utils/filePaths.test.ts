import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SETTINGS } from '../services/storageService';
import { NoteFile } from '../types';
import {
  SUPPORTED_NOTE_EXT_REGEX,
  getNoteCodeLanguageId,
  isCsvNote,
  isHighlightedCodeNote,
  isNonMarkdownNote,
  isPlainTextNote,
  normalizeNewNoteFileExtension,
} from './filePaths';
import { buildBlankNoteContent } from './templates';
import { generateFormattedFilename } from './filenameFormatter';
import { parseBackupFile } from './backupImport';

function makeNote(partial: Partial<NoteFile> & { name: string }): NoteFile {
  return {
    id: partial.id || partial.name,
    path: partial.path || '/',
    content: partial.content || '',
    modifiedAt: 0,
    createdAt: 0,
    ...partial,
  };
}

test('isPlainTextNote identifies standard .txt files while excluding todo/done and .md files', () => {
  assert.equal(isPlainTextNote(makeNote({ name: 'scratch.txt' }), DEFAULT_SETTINGS), true);
  assert.equal(
    isPlainTextNote(makeNote({ name: 'IDEAS.TXT', path: '/Inbox' }), DEFAULT_SETTINGS),
    true
  );

  assert.equal(isPlainTextNote(makeNote({ name: 'daily-notes.md' }), DEFAULT_SETTINGS), false);
  assert.equal(isPlainTextNote(makeNote({ name: 'Notes.markdown' }), DEFAULT_SETTINGS), false);
  assert.equal(isPlainTextNote(makeNote({ name: 'todo.txt' }), DEFAULT_SETTINGS), false);
  assert.equal(isPlainTextNote(makeNote({ name: 'done.txt' }), DEFAULT_SETTINGS), false);
  assert.equal(
    isPlainTextNote(makeNote({ name: 'custom-tasks.txt', isTodo: true }), DEFAULT_SETTINGS),
    false
  );
  assert.equal(
    isPlainTextNote(makeNote({ name: 'tasks.txt', path: '/GTD' }), {
      ...DEFAULT_SETTINGS,
      todoFilePath: '/GTD/tasks.txt',
    }),
    false
  );
  assert.equal(isPlainTextNote(null, DEFAULT_SETTINGS), false);
});

test('SUPPORTED_NOTE_EXT_REGEX and type helpers cover table, log, config, and script files', () => {
  for (const name of [
    'note.md',
    'plain.txt',
    'sheet.csv',
    'table.tsv',
    'server.log',
    'data.json',
    'config.yaml',
    'deploy.yml',
    'app.toml',
    'settings.ini',
    'query.sql',
    'build.sh',
  ]) {
    assert.equal(SUPPORTED_NOTE_EXT_REGEX.test(name), true, `Expected ${name} to be supported`);
  }
  assert.equal(SUPPORTED_NOTE_EXT_REGEX.test('image.png'), false);

  assert.equal(normalizeNewNoteFileExtension('.csv'), '.md');
  assert.equal(normalizeNewNoteFileExtension('csv'), '.md');
  assert.equal(normalizeNewNoteFileExtension('.txt'), '.txt');
  assert.equal(normalizeNewNoteFileExtension('txt'), '.txt');
  assert.equal(normalizeNewNoteFileExtension(undefined), '.md');

  assert.equal(isCsvNote(makeNote({ name: 'grid.tsv' })), true);
  assert.equal(isCsvNote(makeNote({ name: 'data.csv' })), true);
  assert.equal(isCsvNote(makeNote({ name: 'app.log' })), false);

  const expectedCodeLangs: Array<[string, string]> = [
    ['app.log', 'log'],
    ['config.json', 'json'],
    ['ci.yaml', 'yaml'],
    ['ci.yml', 'yaml'],
    ['pyproject.toml', 'toml'],
    ['php.ini', 'ini'],
    ['schema.sql', 'sql'],
    ['run.sh', 'bash'],
  ];
  for (const [name, expectedLang] of expectedCodeLangs) {
    const note = makeNote({ name });
    assert.equal(getNoteCodeLanguageId(note), expectedLang);
    assert.equal(isHighlightedCodeNote(note), true);
    assert.equal(isNonMarkdownNote(note, DEFAULT_SETTINGS), true);
  }

  for (const name of ['notes.md', 'plain.txt', 'sheet.csv', 'sheet.tsv']) {
    const note = makeNote({ name });
    assert.equal(getNoteCodeLanguageId(note), null);
    assert.equal(isHighlightedCodeNote(note), false);
  }
  assert.equal(isNonMarkdownNote(makeNote({ name: 'notes.md' }), DEFAULT_SETTINGS), false);
  assert.equal(isNonMarkdownNote(makeNote({ name: 'plain.txt' }), DEFAULT_SETTINGS), true);
});

test('blank content, filename formatter, and backup import preserve non-Markdown files', async () => {
  assert.equal(buildBlankNoteContent('table.tsv'), 'Column 1\tColumn 2\tColumn 3\n');
  for (const name of [
    'app.log',
    'data.json',
    'cfg.yaml',
    'cfg.yml',
    'cfg.toml',
    'cfg.ini',
    'q.sql',
    'run.sh',
  ]) {
    assert.equal(buildBlankNoteContent(name), '');
  }

  for (const custom of ['budget.csv', 'table.tsv', 'audit.log', 'cfg.toml', 'data.json']) {
    assert.equal(generateFormattedFilename(custom, '.md'), custom);
  }

  const backupJson = JSON.stringify({
    notes: [
      {
        id: 'log-1',
        name: 'audit.log',
        path: '/Logs',
        content: '2026-05-01T10:00:00Z INFO - [~] literal text\n',
        createdAt: 1,
        modifiedAt: 1,
      },
      {
        id: 'json-1',
        name: 'config.json',
        path: '/Config',
        content: '{"raw": "- [~] keep"}\n',
        createdAt: 1,
        modifiedAt: 1,
      },
    ],
  });
  const preview = await parseBackupFile(
    {
      name: 'backup.json',
      text: async () => backupJson,
      arrayBuffer: async () => new TextEncoder().encode(backupJson).buffer,
    },
    []
  );
  assert.equal(preview.notes.length, 2);
  assert.equal(preview.notes[0].content, '2026-05-01T10:00:00Z INFO - [~] literal text\n');
  assert.equal(preview.notes[1].content, '{"raw": "- [~] keep"}\n');
});
