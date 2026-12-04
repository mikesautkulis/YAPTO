import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_THEME_ID, THEME_LIST, THEME_PRESETS, getValidEditorTheme } from './themePresets';
import { EditorThemeId } from '../types';

test('themePresets contains all 13 curated editor and IDE themes', () => {
  const expectedThemeIds: EditorThemeId[] = [
    'vscode-dark',
    'vscode-light',
    'atom-one-dark',
    'atom-one-light',
    'brackets-dark',
    'brackets-light',
    'github-dark',
    'github-light',
    'monokai',
    'dracula',
    'nord',
    'solarized-dark',
    'solarized-light',
  ];

  assert.equal(THEME_LIST.length, 13);
  for (const id of expectedThemeIds) {
    const theme = THEME_PRESETS[id];
    assert.ok(theme, `Theme ${id} must exist in THEME_PRESETS`);
    assert.equal(theme.id, id);
    assert.ok(theme.name && theme.name.length > 0);
    assert.ok(theme.bgCanvas.startsWith('#'));
    assert.ok(theme.bgSurface.startsWith('#'));
    assert.ok(theme.textPrimary.startsWith('#'));
    assert.ok(theme.accent.startsWith('#') || theme.accent.startsWith('rgb'));
  }
});

test('DEFAULT_THEME_ID is vscode-dark and getValidEditorTheme provides safe fallback', () => {
  assert.equal(DEFAULT_THEME_ID, 'vscode-dark');

  // Valid theme returns itself
  const vscodeTheme = getValidEditorTheme('vscode-dark');
  assert.equal(vscodeTheme.id, 'vscode-dark');
  assert.equal(vscodeTheme.type, 'dark');

  const atomLight = getValidEditorTheme('atom-one-light');
  assert.equal(atomLight.id, 'atom-one-light');
  assert.equal(atomLight.type, 'light');

  // Obsolete / legacy or unknown theme returns default
  assert.equal(getValidEditorTheme('m3-dark').id, 'vscode-dark');
  assert.equal(getValidEditorTheme('m3-light').id, 'vscode-dark');
  assert.equal(getValidEditorTheme('amoled').id, 'vscode-dark');
  assert.equal(getValidEditorTheme('sepia').id, 'vscode-dark');
  assert.equal(getValidEditorTheme('invalid-id').id, 'vscode-dark');
  assert.equal(getValidEditorTheme(null).id, 'vscode-dark');
  assert.equal(getValidEditorTheme(undefined).id, 'vscode-dark');
});
