import test from 'node:test';
import assert from 'node:assert/strict';
import { Text } from '@codemirror/state';
import {
  buildSlashCommandItems,
  detectSlashCommandTrigger,
  detectSlashCommandTriggerFromDoc,
  filterSlashCommandItems,
} from './slashCommands';
import type { WorkspaceTemplate } from './templates';

test('detectSlashCommandTrigger matches start-of-line and whitespace slash tokens only', () => {
  assert.deepEqual(detectSlashCommandTrigger('/', 1), { from: 0, to: 1, query: '' });
  assert.deepEqual(detectSlashCommandTrigger('Hello /h2', 9), { from: 6, to: 9, query: 'h2' });
  assert.deepEqual(detectSlashCommandTrigger('# Title\n/todo', 13), {
    from: 8,
    to: 13,
    query: 'todo',
  });

  // Never trigger inside URLs, file paths, or mid-word text
  assert.equal(detectSlashCommandTrigger('https://example.com/path', 24), null);
  assert.equal(detectSlashCommandTrigger('foo/bar', 7), null);
  assert.equal(detectSlashCommandTrigger('hello /two words', 16), null);
});

test('detectSlashCommandTrigger ignores slash tokens inside fenced code blocks', () => {
  const insideFence = '```sh\n/etc/hosts\n/todo';
  assert.equal(detectSlashCommandTrigger(insideFence, insideFence.length), null);

  const afterFence = '```sh\necho hi\n```\n/h1';
  assert.deepEqual(detectSlashCommandTrigger(afterFence, afterFence.length), {
    from: 18,
    to: 21,
    query: 'h1',
  });
});

test('buildSlashCommandItems and filterSlashCommandItems handle table context and templates', () => {
  const templates: WorkspaceTemplate[] = [
    {
      id: 't1',
      name: 'Meeting Notes',
      label: 'Meeting Notes',
      description: 'Agenda',
      kind: 'workspace',
      content: '## Meeting\n',
      sourceNoteId: 'n1',
      folderRelativePath: '/Templates/Meeting Notes.md',
    },
  ];

  const baseItems = buildSlashCommandItems({
    todayDate: '2027-01-01',
    isInsideTable: false,
    templates,
  });
  assert.equal(
    baseItems.some((item) => item.id === 'table-add-row'),
    false
  );
  assert.equal(
    baseItems.some((item) => item.id === 'tpl-t1'),
    true
  );

  const tableItems = buildSlashCommandItems({
    todayDate: '2027-01-01',
    isInsideTable: true,
    templates,
  });
  assert.equal(
    tableItems.some((item) => item.id === 'table-add-row'),
    true
  );
  assert.equal(
    tableItems.some((item) => item.id === 'table-cycle-align'),
    true
  );

  const filtered = filterSlashCommandItems(tableItems, 'align');
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].id, 'table-cycle-align');
});

test('detectSlashCommandTriggerFromDoc matches Text doc reader without full-string copy', () => {
  const doc = Text.of(['# Plan', '```sh', '/etc/hosts', '```', 'Write /tab']);
  assert.deepEqual(detectSlashCommandTriggerFromDoc(doc, doc.length), {
    from: 34,
    to: 38,
    query: 'tab',
  });
  assert.deepEqual(
    detectSlashCommandTriggerFromDoc(doc, doc.length),
    detectSlashCommandTrigger(doc.toString(), doc.length)
  );
  assert.equal(detectSlashCommandTriggerFromDoc(doc, 16), null);
});

test('detectSlashCommandTriggerFromDoc matches Text doc reader without full-string copy', () => {
  const doc = Text.of(['# Plan', '```sh', '/etc/hosts', '```', 'Write /tab']);
  assert.deepEqual(detectSlashCommandTriggerFromDoc(doc, doc.length), {
    from: 34,
    to: 38,
    query: 'tab',
  });
  assert.deepEqual(
    detectSlashCommandTriggerFromDoc(doc, doc.length),
    detectSlashCommandTrigger(doc.toString(), doc.length)
  );
  assert.equal(detectSlashCommandTriggerFromDoc(doc, 16), null);
});
