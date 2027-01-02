import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SETTINGS } from '../services/storageService';
import type { AppSettings } from '../types';
import { createDefaultTodoFilter } from './todoFilter';
import {
  computePortableSettingsDigest,
  createPortableWorkspaceSettingsFile,
  extractPortableWorkspaceSettings,
  mergePortableWorkspaceSettings,
  parsePortableWorkspaceSettingsFile,
} from './workspaceSettingsSync';

function makeSettings(overrides: Partial<AppSettings> = {}): AppSettings {
  return {
    ...DEFAULT_SETTINGS,
    ...overrides,
  };
}

test('extractPortableWorkspaceSettings strips device-local fields while preserving portable config', () => {
  const settings = makeSettings({
    viewMode: 'android',
    lastOpenedFileId: 'note-123',
    notificationQuickAddEnabled: true,
    dailyCalendarExcludedIds: ['cal-local-1'],
    dailyNotesEmptyStarterDefaultMigrated: true,
    cloudSync: {
      autoSyncIntervalMinutes: 15,
      github: { connected: true, autoSync: false, accountName: 'u', repo: 'u/r', branch: 'main' },
    },
    customSpellDictionary: ['YAPTO', 'Syncthing'],
    editorTheme: 'tokyo-night',
    showUnlinkedMentions: true,
  });

  const portable = extractPortableWorkspaceSettings(settings);
  assert.equal(portable.editorTheme, 'tokyo-night');
  assert.equal(portable.showUnlinkedMentions, true);
  assert.deepEqual(portable.customSpellDictionary, ['YAPTO', 'Syncthing']);
  assert.equal(extractPortableWorkspaceSettings(makeSettings()).showUnlinkedMentions, false);
  assert.equal('viewMode' in portable, false);
  assert.equal('lastOpenedFileId' in portable, false);
  assert.equal('cloudSync' in portable, false);
  assert.equal('directoryStorage' in portable, false);
  assert.equal('dailyCalendarExcludedIds' in portable, false);
});

test('mergePortableWorkspaceSettings requests remote write when workspace file is missing or malformed', () => {
  const local = makeSettings({ customSpellDictionary: ['CustomWord'] });
  const result = mergePortableWorkspaceSettings(local, null, { localUpdatedAt: 5000 });

  assert.equal(result.changedLocal, false);
  assert.equal(result.shouldWriteRemote, true);
  assert.equal(result.nextUpdatedAt, 5000);
  assert.deepEqual(result.mergedSettings.customSpellDictionary, ['CustomWord']);

  const parsedInvalid = parsePortableWorkspaceSettingsFile({ bad: true });
  assert.equal(parsedInvalid, null);
});

test('mergePortableWorkspaceSettings adopts remote settings when only remote changed after last sync', () => {
  const local = makeSettings({
    viewMode: 'android',
    lastOpenedFileId: 'keep-local-note',
    editorTheme: 'catppuccin-mocha',
    customSpellDictionary: ['LocalOld'],
  });
  const remoteSettings = makeSettings({
    editorTheme: 'nord',
    customSpellDictionary: ['RemoteWord'],
  });
  const remoteFile = createPortableWorkspaceSettingsFile(remoteSettings, 2000);

  const result = mergePortableWorkspaceSettings(local, remoteFile, {
    localUpdatedAt: 1000,
    lastSyncedRemoteUpdatedAt: 1000,
  });

  assert.equal(result.changedLocal, true);
  assert.equal(result.shouldWriteRemote, false);
  assert.equal(result.mergedSettings.editorTheme, 'nord');
  assert.deepEqual(result.mergedSettings.customSpellDictionary, ['RemoteWord']);
  // Device-local fields remain untouched
  assert.equal(result.mergedSettings.viewMode, 'android');
  assert.equal(result.mergedSettings.lastOpenedFileId, 'keep-local-note');
});

test('mergePortableWorkspaceSettings propagates local deletion when only local changed since sync', () => {
  const local = makeSettings({
    customSpellDictionary: ['Remaining'],
  });
  const remote = createPortableWorkspaceSettingsFile(
    makeSettings({ customSpellDictionary: ['Remaining', 'DeletedOnLocal'] }),
    1000
  );

  const result = mergePortableWorkspaceSettings(local, remote, {
    localUpdatedAt: 2500,
    lastSyncedRemoteUpdatedAt: 1000,
  });

  assert.equal(result.changedLocal, false);
  assert.equal(result.shouldWriteRemote, true);
  assert.deepEqual(result.portableSettings.customSpellDictionary, ['Remaining']);
});

test('mergePortableWorkspaceSettings performs additive union merge on two-way offline conflicts', () => {
  const local = makeSettings({
    editorTheme: 'catppuccin-latte',
    customSpellDictionary: ['LocalTerm'],
    customProjects: ['+localproj'],
    customContexts: ['@desk'],
    savedTodoFilters: [
      {
        id: 'preset-local',
        name: 'Local View',
        filter: {
          ...createDefaultTodoFilter(false),
          priorities: ['A'],
        },
      },
    ],
  });

  const remoteFile = createPortableWorkspaceSettingsFile(
    makeSettings({
      editorTheme: 'dracula',
      customSpellDictionary: ['RemoteTerm'],
      customProjects: ['+remoteproj'],
      customContexts: ['@phone'],
      savedTodoFilters: [
        {
          id: 'preset-remote',
          name: 'Remote View',
          filter: {
            ...createDefaultTodoFilter(false),
            query: 'urgent',
            dueFilter: 'today',
          },
        },
      ],
    }),
    3000
  );

  const result = mergePortableWorkspaceSettings(local, remoteFile, {
    localUpdatedAt: 2500,
    lastSyncedRemoteUpdatedAt: 1000,
  });

  assert.equal(result.changedLocal, true);
  assert.equal(result.shouldWriteRemote, true);
  assert.equal(result.mergedSettings.editorTheme, 'dracula');
  assert.deepEqual(result.mergedSettings.customSpellDictionary, ['RemoteTerm', 'LocalTerm']);
  assert.ok(result.mergedSettings.customProjects?.includes('+localproj'));
  assert.ok(result.mergedSettings.customProjects?.includes('+remoteproj'));
  assert.ok(result.mergedSettings.customContexts?.includes('@desk'));
  assert.ok(result.mergedSettings.customContexts?.includes('@phone'));
  assert.equal(result.mergedSettings.savedTodoFilters?.length, 2);
  assert.equal(
    computePortableSettingsDigest(extractPortableWorkspaceSettings(result.mergedSettings)),
    result.digest
  );
});
