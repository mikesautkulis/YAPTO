import test from 'node:test';
import assert from 'node:assert/strict';
import type { NoteFile } from '../types';
import { mergeCommittedOverwritesIntoLive, mergeSyncNotesIntoLive } from './cloudSyncMerge';

function note(
  id: string,
  name: string,
  content: string,
  syncStatus: NoteFile['syncStatus']
): NoteFile {
  return {
    id,
    name,
    path: '/',
    content,
    createdAt: 1,
    modifiedAt: 1,
    syncStatus,
  };
}

test('mergeSyncNotesIntoLive preserves concurrent local edits while applying remote updates and additions', () => {
  const preSync = [
    note('n1', 'a.md', 'old local', 'synced'),
    note('n2', 'b.md', 'same before', 'synced'),
  ];
  const live = [
    note('n1', 'a.md', 'typed during sync', 'modified'),
    note('n2', 'b.md', 'same before', 'synced'),
    note('n3', 'new-local.md', 'created during sync', 'modified'),
  ];
  const synced = [
    note('n1', 'a.md', 'remote overwrite', 'synced'),
    note('n2', 'b.md', 'remote update', 'synced'),
    note('r1', 'from-github.md', 'remote new note', 'synced'),
  ];

  const merged = mergeSyncNotesIntoLive(live, preSync, synced);
  assert.equal(merged.find((n) => n.id === 'n1')?.content, 'typed during sync');
  assert.equal(merged.find((n) => n.id === 'n1')?.syncStatus, 'modified');
  assert.equal(merged.find((n) => n.id === 'n2')?.content, 'remote update');
  assert.equal(merged.find((n) => n.id === 'n2')?.syncStatus, 'synced');
  assert.equal(merged.find((n) => n.id === 'n3')?.content, 'created during sync');
  assert.equal(merged.find((n) => n.id === 'r1')?.content, 'remote new note');
});

test('mergeSyncNotesIntoLive skips remote additions whose path collides with a note created mid-sync', () => {
  const preSync: NoteFile[] = [];
  const live = [note('local-1', 'shared.md', 'local text', 'modified')];
  const synced = [note('remote-1', 'SHARED.md', 'remote text', 'synced')];

  const merged = mergeSyncNotesIntoLive(live, preSync, synced);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].id, 'local-1');
  assert.equal(merged[0].content, 'local text');
});

test('mergeCommittedOverwritesIntoLive marks only unchanged uploaded notes as synced', () => {
  const live = [
    note('n1', 'unchanged.md', 'uploaded body', 'modified'),
    note('n2', 'edited-again.md', 'newer local body', 'modified'),
  ];
  const uploaded = new Map<string, string>([
    ['n1', 'uploaded body'],
    ['n2', 'uploaded body'],
  ]);

  const merged = mergeCommittedOverwritesIntoLive(live, uploaded);
  assert.equal(merged.find((n) => n.id === 'n1')?.syncStatus, 'synced');
  assert.equal(merged.find((n) => n.id === 'n2')?.syncStatus, 'modified');
});
