import test from 'node:test';
import assert from 'node:assert/strict';
import type { NoteFile } from '../../types';
import { buildWorkspaceTree } from './workspaceTree';

function makeNote(id: string, name: string, path: string): NoteFile {
  return {
    id,
    name,
    path,
    content: '',
    modifiedAt: 0,
    createdAt: 0,
  };
}

test('buildWorkspaceTree places root notes at root and nests subfolders accurately', () => {
  const tree = buildWorkspaceTree([
    makeNote('1', 'todo.txt', '/'),
    makeNote('2', 'inbox.md', ''),
    makeNote('3', 'plan.md', '/Projects/Alpha'),
    makeNote('4', 'notes.md', 'Projects/Alpha'),
    makeNote('5', 'summary.md', '/Projects'),
  ]);

  assert.equal(tree.name, '/');
  assert.equal(tree.fullPath, '/');
  assert.deepEqual(
    tree.files.map((n) => n.id),
    ['1', '2']
  );

  const projects = tree.folders.get('Projects');
  assert.ok(projects);
  assert.equal(projects.fullPath, '/Projects');
  assert.deepEqual(
    projects.files.map((n) => n.id),
    ['5']
  );

  const alpha = projects.folders.get('Alpha');
  assert.ok(alpha);
  assert.equal(alpha.fullPath, '/Projects/Alpha');
  assert.deepEqual(
    alpha.files.map((n) => n.id),
    ['3', '4']
  );
});

test('buildWorkspaceTree returns an empty root node when given no notes', () => {
  const tree = buildWorkspaceTree([]);
  assert.equal(tree.folders.size, 0);
  assert.equal(tree.files.length, 0);
});
