import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SETTINGS } from '../services/storageService';
import { NoteFile } from '../types';
import { isPlainTextNote } from './filePaths';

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
