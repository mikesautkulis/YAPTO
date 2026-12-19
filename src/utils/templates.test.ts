import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SETTINGS } from '../services/storageService';
import { NoteFile } from '../types';
import {
  applyTemplateVariables,
  buildBlankNoteContent,
  buildMigratedSnippetFiles,
  buildProjectScaffoldNotes,
  buildTemplateFileName,
  expandTemplateWithCursor,
  getAllUserTemplatesAndSnippets,
  getWorkspaceSnippets,
  getWorkspaceTemplates,
} from './templates';

const REF_DATE = new Date(2026, 11, 12, 9, 30, 0); // 2026-12-12 09:30

test('expandTemplateWithCursor resolves variables and extracts {{cursor}} offset cleanly', () => {
  const settings = {
    ...DEFAULT_SETTINGS,
    dailyNotesDateFormat: 'YYYY-MM-DD',
    dailyNotesTimeFormat: 'HH:mm',
  };

  const result = expandTemplateWithCursor(
    '## {{title}} ({{isoDate}} {{time}})\n\n- [ ] {{cursor}}\n\n#notes',
    {
      title: 'Standup',
      date: REF_DATE,
      settings,
    }
  );

  assert.equal(result.text, '## Standup (2026-12-12 09:30)\n\n- [ ] \n\n#notes');
  assert.equal(result.cursorOffset, '## Standup (2026-12-12 09:30)\n\n- [ ] '.length);

  // Strips extra {{cursor}} markers after tracking first offset
  const multiCursor = expandTemplateWithCursor('Start {{cursor}} middle {{cursor}} end', {
    date: REF_DATE,
    settings,
  });
  assert.equal(multiCursor.text, 'Start  middle  end');
  assert.equal(multiCursor.cursorOffset, 6);

  // Returns null cursorOffset when {{cursor}} is absent
  const noCursor = expandTemplateWithCursor('Folder: {{folder}}', {
    folder: '/Projects',
    date: REF_DATE,
    settings,
  });
  assert.equal(noCursor.text, 'Folder: /Projects');
  assert.equal(noCursor.cursorOffset, null);

  // applyTemplateVariables always strips {{cursor}} cleanly
  assert.equal(
    applyTemplateVariables('Item: {{cursor}}ok', { date: REF_DATE, settings }),
    'Item: ok'
  );
});

test('buildBlankNoteContent creates clean heading for .md and starts empty for .txt', () => {
  assert.equal(buildBlankNoteContent('Weekly Plan.md'), '# Weekly Plan\n\n');
  assert.equal(buildBlankNoteContent('scratch.txt'), '');
  assert.equal(buildBlankNoteContent('SCRATCH.TXT'), '');
  assert.equal(buildBlankNoteContent('   '), '# Untitled\n\n');
});

test('getWorkspaceTemplates and getWorkspaceSnippets separate /Templates from /Templates/Snippets', () => {
  const settings = {
    ...DEFAULT_SETTINGS,
    templatesFolderPath: '/Templates',
  };

  const notes: NoteFile[] = [
    {
      id: 'n1',
      name: 'Meeting.md',
      path: '/Templates',
      content: '# {{title}}\n\nDate: {{isoDate}}',
      modifiedAt: 100,
      createdAt: 100,
    },
    {
      id: 'n2',
      name: 'Nested.md',
      path: '/Templates/Work',
      content: 'Nested template body',
      modifiedAt: 100,
      createdAt: 100,
    },
    {
      id: 'n3',
      name: 'Callout Block.md',
      path: '/Templates/Snippets',
      content: '> **Note**: {{cursor}}',
      modifiedAt: 100,
      createdAt: 100,
    },
    {
      id: 'n4',
      name: 'Action Row.txt',
      path: '/Templates/Snippets/Tasks',
      content: '- [ ] {{cursor}}',
      modifiedAt: 100,
      createdAt: 100,
    },
    {
      id: 'n5',
      name: 'Regular Note.md',
      path: '/Projects',
      content: 'Not a template',
      modifiedAt: 100,
      createdAt: 100,
    },
  ];

  const folderTemplates = getWorkspaceTemplates(notes, settings);
  assert.equal(folderTemplates.length, 2);
  assert.equal(folderTemplates[0].kind, 'workspace');
  assert.equal(folderTemplates[0].label, 'Meeting');
  assert.equal(folderTemplates[1].label, 'Nested');

  const snippets = getWorkspaceSnippets(notes, settings);
  assert.equal(snippets.length, 2);
  assert.equal(snippets[0].kind, 'snippet');
  assert.equal(snippets[0].label, 'Action Row');
  assert.equal(snippets[0].folderRelativePath, 'Templates/Snippets/Tasks/Action Row.txt');
  assert.equal(snippets[1].label, 'Callout Block');

  const combined = getAllUserTemplatesAndSnippets(notes, settings);
  assert.equal(combined.length, 4);
});

test('buildMigratedSnippetFiles writes legacy settings snippets into /Templates/Snippets without overwriting existing files', () => {
  const settings = {
    ...DEFAULT_SETTINGS,
    templatesFolderPath: '/Templates',
    newNoteFileExtension: '.md' as const,
  };
  const existingNotes: NoteFile[] = [
    {
      id: 'existing-1',
      name: 'Callout.md',
      path: '/Templates/Snippets',
      content: 'Existing content',
      modifiedAt: 100,
      createdAt: 100,
    },
  ];

  const migrated = buildMigratedSnippetFiles(
    [
      { name: 'Callout', content: 'Should skip duplicate' },
      { name: 'Signature', content: '-- Sent from YAPTO' },
      { name: 'Empty', content: '   ' },
    ],
    existingNotes,
    settings
  );

  assert.deepEqual(migrated, [
    {
      name: 'Signature.md',
      path: '/Templates/Snippets',
      content: '-- Sent from YAPTO',
    },
  ]);
});

test('buildTemplateFileName sanitizes invalid characters and preserves or appends extension', () => {
  assert.equal(
    buildTemplateFileName('Meeting: Q4/Plan', { ...DEFAULT_SETTINGS, newNoteFileExtension: '.md' }),
    'Meeting- Q4-Plan.md'
  );
  assert.equal(
    buildTemplateFileName('Checklist.txt', { ...DEFAULT_SETTINGS, newNoteFileExtension: '.md' }),
    'Checklist.txt'
  );
});

test('buildProjectScaffoldNotes outputs pure plain text for .txt and Markdown for .md', () => {
  const txtScaffold = buildProjectScaffoldNotes('Alpha', '/Projects', {
    ...DEFAULT_SETTINGS,
    newNoteFileExtension: '.txt',
  });
  assert.equal(txtScaffold.length, 3);
  for (const file of txtScaffold) {
    assert.ok(file.name.endsWith('.txt'));
    assert.equal(/(^|\n)#{1,6}\s/.test(file.content), false);
    assert.equal(file.content.includes('[['), false);
    assert.equal(file.content.includes('- [ ]'), false);
    assert.equal(/(^|\n)-\s*($|\n)/.test(file.content), false);
  }

  const mdScaffold = buildProjectScaffoldNotes('Alpha', '/Projects', {
    ...DEFAULT_SETTINGS,
    newNoteFileExtension: '.md',
  });
  assert.ok(mdScaffold[0].content.includes('# Alpha — Overview'));
  assert.ok(mdScaffold[0].content.includes('[[Tasks]]'));
});
