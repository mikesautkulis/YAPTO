import test from 'node:test';
import assert from 'node:assert/strict';
import {
  APP_UPDATER_APK_FILTER_REGEX,
  buildAppUpdaterConfig,
  formatAppUpdaterConfigJson,
  resolvePreReleaseApkName,
  resolvePreReleaseTag,
} from './appUpdaterConfig';

test('buildAppUpdaterConfig constructs valid configuration with prereleases enabled', () => {
  const config = buildAppUpdaterConfig('JaneDev', 'notes-workspace');
  assert.equal(config.id, 'app.yapto.notes');
  assert.equal(config.url, 'https://github.com/JaneDev/notes-workspace');
  assert.equal(config.author, 'JaneDev');
  assert.equal(config.name, 'YAPTO');
  assert.equal(config.includePrereleases, true);
  assert.equal(config.fallbackToOlderReleases, false);
  assert.equal(config.filterApksByRegEx, APP_UPDATER_APK_FILTER_REGEX);
  assert.equal(config.versionDetection, 'standard');
});

test('buildAppUpdaterConfig falls back safely on empty or whitespace strings', () => {
  const config = buildAppUpdaterConfig('   ', '');
  assert.equal(config.url, 'https://github.com/username/yapto');
  assert.equal(config.author, 'username');
});

test('formatAppUpdaterConfigJson returns valid parseable JSON matching buildAppUpdaterConfig', () => {
  const jsonStr = formatAppUpdaterConfigJson('AcmeOrg', 'yapto-notes');
  const parsed = JSON.parse(jsonStr);
  assert.equal(parsed.url, 'https://github.com/AcmeOrg/yapto-notes');
  assert.equal(parsed.includePrereleases, true);
  assert.equal(parsed.filterApksByRegEx, '^YAPTO-.*\\.apk$');
});

test('APP_UPDATER_APK_FILTER_REGEX accurately matches APK assets and rejects non-APKs', () => {
  const regex = new RegExp(APP_UPDATER_APK_FILTER_REGEX);
  assert.equal(regex.test('YAPTO-v1.0.0-pre.42.apk'), true);
  assert.equal(regex.test('YAPTO-v1.0.0-pre.108-release.apk'), true);
  assert.equal(regex.test('YAPTO-debug.apk'), true);
  assert.equal(regex.test('YAPTO-release.apk'), true);
  assert.equal(regex.test('release-notes.md'), false);
  assert.equal(regex.test('yapto-android-apk.zip'), false);
  assert.equal(regex.test('other-app-v1.0.apk'), false);
});

test('resolvePreReleaseTag and resolvePreReleaseApkName format versioned pre-release artifacts', () => {
  assert.equal(resolvePreReleaseTag('1.0.0', 42), 'v1.0.0-pre.42');
  assert.equal(resolvePreReleaseTag('v1.2.3', '109'), 'v1.2.3-pre.109');
  assert.equal(resolvePreReleaseApkName('1.0.0', 42), 'YAPTO-v1.0.0-pre.42.apk');
  assert.equal(resolvePreReleaseApkName('v2.0.0', '77'), 'YAPTO-v2.0.0-pre.77.apk');
});
