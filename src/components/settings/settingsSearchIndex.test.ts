import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_SETTINGS_CATEGORY_IDS,
  matchSettingsCategory,
  resolveSettingsCategoryTarget,
} from './settingsSearchIndex';

describe('settingsSearchIndex', () => {
  it('defines the eight focused settings categories', () => {
    assert.deepEqual(ALL_SETTINGS_CATEGORY_IDS, [
      'look',
      'editor',
      'tasks',
      'daily',
      'capture',
      'sync',
      'files',
      'about',
    ]);
  });

  it('resolves legacy category aliases and deep links', () => {
    assert.deepEqual(resolveSettingsCategoryTarget('appearance'), { category: 'look' });
    assert.deepEqual(resolveSettingsCategoryTarget('typography'), { category: 'look' });
    assert.deepEqual(resolveSettingsCategoryTarget('workspace'), { category: 'files' });
    assert.deepEqual(resolveSettingsCategoryTarget('newNote'), { category: 'files' });
    assert.deepEqual(resolveSettingsCategoryTarget('quickAdd'), { category: 'capture' });
    assert.deepEqual(resolveSettingsCategoryTarget('syncAndBackup'), { category: 'sync' });
    assert.deepEqual(resolveSettingsCategoryTarget('dailyCalendar'), {
      category: 'daily',
      dailyTab: 'calendar',
    });
    assert.deepEqual(resolveSettingsCategoryTarget('dailyReminders'), {
      category: 'daily',
      dailyTab: 'reminders',
    });
    assert.deepEqual(resolveSettingsCategoryTarget('unknown-id'), { category: 'look' });
  });

  it('matches settings queries to the right focused category and sub-section', () => {
    const rainbow = matchSettingsCategory('editor', 'rainbow');
    assert.equal(rainbow.matches, true);
    assert.ok(rainbow.matchedSubLabels.includes('CSV Syntax Highlighting'));

    const unlinked = matchSettingsCategory('editor', 'unlinked');
    assert.equal(unlinked.matches, true);
    assert.ok(unlinked.matchedSubLabels.includes('View & Cursor'));

    const bottomNav = matchSettingsCategory('look', 'bottom nav');
    assert.equal(bottomNav.matches, true);
    assert.ok(bottomNav.matchedSubLabels.includes('Mobile Bottom Nav'));

    const projects = matchSettingsCategory('tasks', 'projects');
    assert.equal(projects.matches, true);
    assert.ok(projects.matchedSubLabels.includes('Tags (+Projects & @Contexts)'));

    const completion = matchSettingsCategory('tasks', 'auto-archive');
    assert.equal(completion.matches, true);
    assert.ok(completion.matchedSubLabels.includes('Completion & Display Mode'));

    const calendar = matchSettingsCategory('daily', 'ics');
    assert.equal(calendar.matches, true);
    assert.equal(calendar.suggestedDailyTab, 'calendar');
    assert.ok(calendar.matchedSubLabels.includes('Calendar Events'));

    const tile = matchSettingsCategory('capture', 'quick tile');
    assert.equal(tile.matches, true);
    assert.ok(tile.matchedSubLabels.includes('Android Tile & Home Shortcuts'));

    const pwa = matchSettingsCategory('capture', 'pwa');
    assert.equal(pwa.matches, true);
    assert.ok(pwa.matchedSubLabels.includes('Install App (PWA)'));

    const zip = matchSettingsCategory('sync', 'zip');
    assert.equal(zip.matches, true);
    assert.ok(zip.matchedSubLabels.includes('Local Export & Restore'));

    const snapshots = matchSettingsCategory('files', 'snapshots');
    assert.equal(snapshots.matches, true);
    assert.ok(snapshots.matchedSubLabels.includes('Offline Templates, Assets & Snapshots'));

    const launch = matchSettingsCategory('files', 'startup');
    assert.equal(launch.matches, true);
    assert.ok(launch.matchedSubLabels.includes('Startup Launch Screen'));

    const miss = matchSettingsCategory('about', 'rainbow');
    assert.equal(miss.matches, false);
  });
});
