import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_DARK_THEME_ID,
  DEFAULT_LIGHT_THEME_ID,
  DEFAULT_THEME_ID,
  DARK_THEME_LIST,
  LIGHT_THEME_LIST,
  THEME_LIST,
  THEME_PRESETS,
  getValidDarkThemeId,
  getValidEditorTheme,
  getValidLightThemeId,
  resolveEffectiveTheme,
} from './themePresets';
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

const CONTRAST_CHECKED_SYNTAX_KEYS: Array<Exclude<keyof ThemeSyntaxColors, 'inlineCodeBg'>> = [
  'heading',
  'bold',
  'italic',
  'link',
  'inlineCode',
  'quote',
  'listMarker',
  'keyword',
  'string',
  'comment',
  'number',
];

test('themePresets contains all 20 Android-first dark and light themes with complete tokens', () => {
  const expectedThemeIds: EditorThemeId[] = [
    'catppuccin-mocha',
    'catppuccin-latte',
    'amoled-black',
    'pure-white',
    'tokyo-night',
    'tokyo-night-day',
    'gruvbox-dark',
    'gruvbox-light',
    'material-darker',
    'material-lighter',
    'one-dark',
    'one-light',
    'dracula',
    'nord',
    'solarized-dark',
    'solarized-light',
    'github-dark',
    'github-light',
    'vscode-dark',
    'vscode-light',
  ];

  assert.equal(THEME_LIST.length, 20);
  assert.equal(DARK_THEME_LIST.length, 11);
  assert.equal(LIGHT_THEME_LIST.length, 9);
  assert.equal(LIGHT_THEME_LIST.length + DARK_THEME_LIST.length, 20);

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

  assert.equal(THEME_PRESETS['amoled-black'].bgCanvas, '#000000');
  assert.equal(THEME_PRESETS['pure-white'].bgCanvas, '#ffffff');
});

test('all 20 themes enforce >= 4.5:1 syntax and muted contrast plus crisp dark surfaces for varied brightness', () => {
  for (const theme of THEME_LIST) {
    const canvasContrast = contrastRatio(theme.textPrimary, theme.bgCanvas);
    assert.ok(
      canvasContrast >= 7.0,
      `${theme.id} textPrimary on bgCanvas contrast too low: ${canvasContrast.toFixed(2)}`
    );

    const surfaceContrast = contrastRatio(theme.textPrimary, theme.bgSurface);
    assert.ok(
      surfaceContrast >= 6.5,
      `${theme.id} textPrimary on bgSurface contrast too low: ${surfaceContrast.toFixed(2)}`
    );

    for (const [bgName, bgHex] of [
      ['bgCanvas', theme.bgCanvas],
      ['bgSurface', theme.bgSurface],
      ['bgSurfaceContainer', theme.bgSurfaceContainer],
    ] as const) {
      const secondaryContrast = contrastRatio(theme.textSecondary, bgHex);
      assert.ok(
        secondaryContrast >= 4.5,
        `${theme.id} textSecondary on ${bgName} contrast too low: ${secondaryContrast.toFixed(2)}`
      );
    }

    const accentContrast = contrastRatio(theme.accentForeground, theme.accent);
    assert.ok(
      accentContrast >= 4.5,
      `${theme.id} accentForeground on accent contrast too low: ${accentContrast.toFixed(2)}`
    );

    const headerContrast = contrastRatio(theme.headerColor, theme.bgCanvas);
    assert.ok(
      headerContrast >= 4.5,
      `${theme.id} headerColor on bgCanvas contrast too low: ${headerContrast.toFixed(2)}`
    );

    const inlineCodeOnCodeBg = contrastRatio(theme.syntax.inlineCode, theme.codeBg);
    assert.ok(
      inlineCodeOnCodeBg >= 4.5,
      `${theme.id} syntax.inlineCode on codeBg contrast too low: ${inlineCodeOnCodeBg.toFixed(2)}`
    );

    for (const key of CONTRAST_CHECKED_SYNTAX_KEYS) {
      const ratio = contrastRatio(theme.syntax[key], theme.bgCanvas);
      assert.ok(
        ratio >= 4.5,
        `${theme.id} syntax.${key} (${theme.syntax[key]}) on bgCanvas (${theme.bgCanvas}) below 4.5:1 (${ratio.toFixed(2)})`
      );
    }

    const borderSurfaceContrast = contrastRatio(theme.border, theme.bgSurface);
    assert.ok(
      borderSurfaceContrast >= 1.6,
      `${theme.id} border on bgSurface separation too faint: ${borderSurfaceContrast.toFixed(2)}`
    );

    if (theme.type === 'dark') {
      const surfaceDelta = Math.abs(
        relativeLuminance(theme.bgSurface) - relativeLuminance(theme.bgCanvas)
      );
      assert.ok(
        surfaceDelta >= 0.005,
        `${theme.id} dark bgSurface/bgCanvas luminance delta too small for low-brightness displays: ${surfaceDelta.toFixed(4)}`
      );
    }
  }
});

test('Catppuccin Mocha/Latte defaults and legacy theme migration resolve safely', () => {
  assert.equal(DEFAULT_THEME_ID, 'catppuccin-mocha');
  assert.equal(DEFAULT_DARK_THEME_ID, 'catppuccin-mocha');
  assert.equal(DEFAULT_LIGHT_THEME_ID, 'catppuccin-latte');

  const defaultTheme = getValidEditorTheme('catppuccin-mocha');
  assert.equal(defaultTheme.id, 'catppuccin-mocha');
  assert.equal(defaultTheme.type, 'dark');
  assert.equal(defaultTheme.bgCanvas, '#1e1e2e');
  assert.equal(defaultTheme.bgSurface, '#13131e');
  assert.equal(defaultTheme.textPrimary, '#cdd6f4');

  const defaultLight = getValidEditorTheme('catppuccin-latte');
  assert.equal(defaultLight.id, 'catppuccin-latte');
  assert.equal(defaultLight.type, 'light');

  // Legacy presets map cleanly to closest rebuilt Android-first themes or new defaults
  assert.equal(getValidEditorTheme('atom-one-dark').id, 'one-dark');
  assert.equal(getValidEditorTheme('atom-one-light').id, 'one-light');
  assert.equal(getValidEditorTheme('amoled').id, 'amoled-black');
  assert.equal(getValidEditorTheme('brackets-dark').id, 'catppuccin-mocha');
  assert.equal(getValidEditorTheme('brackets-light').id, 'catppuccin-latte');
  assert.equal(getValidEditorTheme('monokai').id, 'catppuccin-mocha');
  assert.equal(getValidEditorTheme('m3-dark').id, 'catppuccin-mocha');
  assert.equal(getValidEditorTheme('m3-light').id, 'catppuccin-latte');
  assert.equal(getValidEditorTheme('sepia').id, 'gruvbox-light');
  assert.equal(getValidEditorTheme('invalid-id').id, 'catppuccin-mocha');
  assert.equal(getValidEditorTheme(null).id, 'catppuccin-mocha');
  assert.equal(getValidEditorTheme(undefined).id, 'catppuccin-mocha');
});

test('resolveEffectiveTheme handles Manual and Follow System Light/Dark pairing safely', () => {
  assert.equal(getValidLightThemeId('pure-white'), 'pure-white');
  assert.equal(getValidLightThemeId('atom-one-light'), 'one-light');
  assert.equal(getValidLightThemeId('nord'), 'catppuccin-latte');
  assert.equal(getValidLightThemeId(undefined), 'catppuccin-latte');

  assert.equal(getValidDarkThemeId('amoled-black'), 'amoled-black');
  assert.equal(getValidDarkThemeId('atom-one-dark'), 'one-dark');
  assert.equal(getValidDarkThemeId('github-light'), 'catppuccin-mocha');
  assert.equal(getValidDarkThemeId(undefined), 'catppuccin-mocha');

  assert.equal(
    resolveEffectiveTheme(
      {
        editorTheme: 'tokyo-night',
        themeMode: 'manual',
        autoLightTheme: 'tokyo-night-day',
        autoDarkTheme: 'amoled-black',
      },
      false
    ).id,
    'tokyo-night'
  );

  assert.equal(
    resolveEffectiveTheme(
      {
        editorTheme: 'tokyo-night',
        themeMode: 'system',
        autoLightTheme: 'tokyo-night-day',
        autoDarkTheme: 'amoled-black',
      },
      false
    ).id,
    'tokyo-night-day'
  );

  assert.equal(
    resolveEffectiveTheme(
      {
        editorTheme: 'tokyo-night',
        themeMode: 'system',
        autoLightTheme: 'tokyo-night-day',
        autoDarkTheme: 'amoled-black',
      },
      true
    ).id,
    'amoled-black'
  );
});
