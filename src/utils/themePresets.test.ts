import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_THEME_ID, THEME_LIST, THEME_PRESETS, getValidEditorTheme } from './themePresets';
import { EditorThemeId, ThemeSyntaxColors } from '../types';

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const num = Number.parseInt(full, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((channel) => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

const REQUIRED_SYNTAX_KEYS: Array<keyof ThemeSyntaxColors> = [
  'heading',
  'bold',
  'italic',
  'link',
  'inlineCode',
  'inlineCodeBg',
  'quote',
  'listMarker',
  'keyword',
  'string',
  'comment',
  'number',
];

test('themePresets contains all 13 curated editor and IDE themes with complete tokens', () => {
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
    assert.ok(theme.textSecondary.startsWith('#'));
    assert.ok(theme.accent.startsWith('#'));
    assert.ok(theme.accentForeground.startsWith('#'));
    assert.ok(theme.selectionBg.startsWith('#') || theme.selectionBg.startsWith('rgb'));
    assert.ok(theme.activeLineBg.length > 0);

    for (const key of REQUIRED_SYNTAX_KEYS) {
      assert.ok(
        theme.syntax[key] && theme.syntax[key].length > 0,
        `Theme ${id} missing syntax.${key}`
      );
    }
  }
});

test('all 13 themes meet WCAG AA contrast for primary text and accent buttons', () => {
  for (const theme of THEME_LIST) {
    const canvasContrast = contrastRatio(theme.textPrimary, theme.bgCanvas);
    assert.ok(
      canvasContrast >= 4.5,
      `${theme.id} textPrimary on bgCanvas contrast too low: ${canvasContrast.toFixed(2)}`
    );

    const surfaceContrast = contrastRatio(theme.textPrimary, theme.bgSurface);
    assert.ok(
      surfaceContrast >= 4.5,
      `${theme.id} textPrimary on bgSurface contrast too low: ${surfaceContrast.toFixed(2)}`
    );

    const secondaryContrast = contrastRatio(theme.textSecondary, theme.bgSurface);
    assert.ok(
      secondaryContrast >= 3.5,
      `${theme.id} textSecondary on bgSurface contrast too low: ${secondaryContrast.toFixed(2)}`
    );

    const accentContrast = contrastRatio(theme.accentForeground, theme.accent);
    assert.ok(
      accentContrast >= 4.5,
      `${theme.id} accentForeground on accent contrast too low: ${accentContrast.toFixed(2)}`
    );
  }
});

test('DEFAULT_THEME_ID is vscode-dark and getValidEditorTheme provides safe fallback', () => {
  assert.equal(DEFAULT_THEME_ID, 'vscode-dark');

  // Valid theme returns itself
  const defaultTheme = getValidEditorTheme('vscode-dark');
  assert.equal(defaultTheme.id, 'vscode-dark');
  assert.equal(defaultTheme.type, 'dark');
  assert.equal(defaultTheme.bgCanvas, '#1e1e1e');
  assert.equal(defaultTheme.bgSurface, '#252526');
  assert.equal(defaultTheme.textPrimary, '#d4d4d4');
  assert.equal(defaultTheme.accentForeground, '#ffffff');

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
