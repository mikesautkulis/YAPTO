import React from 'react';
import {
  Edit3,
  Eye,
  FileCheck2,
  Monitor,
  Moon,
  MousePointer,
  Palette,
  Sliders,
  Space,
  Sun,
  WrapText,
} from 'lucide-react';
import {
  AppSettings,
  CursorPositionOption,
  EditorThemeId,
  IndentSpacesOption,
  ThemeDefinition,
  ThemeMode,
} from '../../types';
import {
  DARK_THEME_LIST,
  LIGHT_THEME_LIST,
  THEME_LIST,
  THEME_PRESETS,
  getValidDarkThemeId,
  getValidLightThemeId,
} from '../../utils/themePresets';
import { FontSizeSelector } from '../FontSizeSelector';
import { SectionSubheader, SettingNativeSelect, SettingSwitchRow } from './SettingsPrimitives';

interface AppearanceSettingsSectionProps {
  settings: AppSettings;
  theme: ThemeDefinition;
  onUpdateSettings: (newSettings: AppSettings) => void;
  onOpenThemeModal?: () => void;
}

const renderThemeSwatches = (targetTheme: ThemeDefinition) => (
  <span className="flex items-center gap-0.5" aria-hidden="true">
    <span
      className="w-2.5 h-2.5 rounded-[1px] border"
      style={{ backgroundColor: targetTheme.bgCanvas, borderColor: targetTheme.border }}
    />
    <span
      className="w-2.5 h-2.5 rounded-[1px] border"
      style={{ backgroundColor: targetTheme.bgSurface, borderColor: targetTheme.border }}
    />
    <span className="w-2.5 h-2.5 rounded-[1px]" style={{ backgroundColor: targetTheme.accent }} />
  </span>
);

export const AppearanceSettingsSection: React.FC<AppearanceSettingsSectionProps> = ({
  settings,
  theme,
  onUpdateSettings,
}) => {
  const currentMarkdownView = settings.defaultMarkdownView || 'edit';
  const currentThemeMode: ThemeMode = settings.themeMode === 'system' ? 'system' : 'manual';
  const activeLightThemeId = getValidLightThemeId(settings.autoLightTheme);
  const activeDarkThemeId = getValidDarkThemeId(settings.autoDarkTheme);
  const activeLightTheme = THEME_PRESETS[activeLightThemeId];
  const activeDarkTheme = THEME_PRESETS[activeDarkThemeId];

  const themeOptions = THEME_LIST.map((t) => ({
    value: t.id,
    label: `${t.name} (${t.type === 'dark' ? 'Dark' : 'Light'})`,
  }));
  const lightThemeOptions = LIGHT_THEME_LIST.map((t) => ({
    value: t.id,
    label: t.name,
  }));
  const darkThemeOptions = DARK_THEME_LIST.map((t) => ({
    value: t.id,
    label: t.name,
  }));

  return (
    <div className="space-y-4">
      {/* 1. Theme Mode & Adaptive Brightness Calibration */}
      <div className="space-y-3">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label
              className="text-xs font-semibold flex items-center gap-1.5"
              style={{ color: theme.textPrimary }}
            >
              <Monitor size={14} style={{ color: theme.accent }} />
              <span>Theme Switching</span>
            </label>
            <span className="text-[11px]" style={{ color: theme.textSecondary }}>
              Active: {theme.name}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1.5 text-xs font-semibold">
            {[
              { id: 'manual' as const, label: 'Manual', icon: <Palette size={13} /> },
              {
                id: 'system' as const,
                label: 'Follow System',
                icon: <Monitor size={13} />,
              },
            ].map((opt) => {
              const isSelected = currentThemeMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    onUpdateSettings({
                      ...settings,
                      themeMode: opt.id,
                      autoLightTheme: activeLightThemeId,
                      autoDarkTheme: activeDarkThemeId,
                    })
                  }
                  aria-pressed={isSelected}
                  className="min-h-[44px] px-3 py-2 rounded-[2px] flex items-center justify-center gap-1.5 transition-all hover:brightness-110 cursor-pointer whitespace-nowrap"
                  style={{
                    backgroundColor: isSelected ? theme.accentTonal : theme.bgSurfaceContainer,
                    color: isSelected ? theme.accent : theme.textPrimary,
                  }}
                >
                  {opt.icon}
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {currentThemeMode === 'system' ? (
          <div className="space-y-2.5">
            <SettingNativeSelect
              layout="row"
              label="Daytime Theme (Light)"
              description={activeLightTheme.description}
              icon={<Sun size={14} style={{ color: theme.accent }} />}
              leftAdornment={renderThemeSwatches(activeLightTheme)}
              value={activeLightThemeId}
              options={lightThemeOptions}
              onChange={(val) =>
                onUpdateSettings({
                  ...settings,
                  themeMode: 'system',
                  autoLightTheme: val as EditorThemeId,
                })
              }
              theme={theme}
              selectWidthClass="w-full sm:w-64 shrink-0"
            />

            <SettingNativeSelect
              layout="row"
              label="Low-Light Theme (Dark)"
              description={activeDarkTheme.description}
              icon={<Moon size={14} style={{ color: theme.accent }} />}
              leftAdornment={renderThemeSwatches(activeDarkTheme)}
              value={activeDarkThemeId}
              options={darkThemeOptions}
              onChange={(val) =>
                onUpdateSettings({
                  ...settings,
                  themeMode: 'system',
                  autoDarkTheme: val as EditorThemeId,
                })
              }
              theme={theme}
              selectWidthClass="w-full sm:w-64 shrink-0"
            />
          </div>
        ) : (
          <SettingNativeSelect
            layout="row"
            label="Color Theme"
            description={theme.description}
            icon={<Palette size={14} style={{ color: theme.accent }} />}
            leftAdornment={renderThemeSwatches(theme)}
            value={settings.editorTheme}
            options={themeOptions}
            onChange={(val) =>
              onUpdateSettings({
                ...settings,
                editorTheme: val as EditorThemeId,
              })
            }
            theme={theme}
            selectWidthClass="w-full sm:w-64 shrink-0"
          />
        )}
      </div>

      {/* 2. Typography */}
      <div className="pt-3.5 border-t space-y-3" style={{ borderColor: theme.border }}>
        <FontSizeSelector
          settings={settings}
          theme={theme}
          onUpdateSettings={onUpdateSettings}
          showLivePreview={true}
        />

        <div className="pt-2 border-t" style={{ borderColor: theme.border }}>
          <SettingNativeSelect
            layout="row"
            label="Editor Font Family"
            icon={<Sliders size={14} style={{ color: theme.accent }} />}
            value={settings.fontFamily}
            options={[
              { value: 'monospace', label: 'Monospace' },
              { value: 'sans', label: 'Sans-serif' },
              { value: 'serif', label: 'Serif' },
            ]}
            onChange={(val) =>
              onUpdateSettings({
                ...settings,
                fontFamily: val as 'monospace' | 'sans' | 'serif',
              })
            }
            theme={theme}
          />
        </div>
      </div>

      {/* 3. Editor Behavior */}
      <div className="space-y-3">
        <SectionSubheader
          title="Editor Behavior"
          icon={<Edit3 size={14} style={{ color: theme.accent }} />}
          theme={theme}
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
          {/* Default Markdown View (2-option pair kept as buttons) */}
          <div className="space-y-1.5">
            <label
              className="text-[11px] font-semibold block"
              style={{ color: theme.textSecondary }}
            >
              Default Markdown View
            </label>
            <div className="grid grid-cols-2 gap-1.5 text-xs font-semibold">
              {[
                { id: 'edit' as const, label: 'Edit', icon: <Edit3 size={13} /> },
                { id: 'preview' as const, label: 'Preview', icon: <Eye size={13} /> },
              ].map((opt) => {
                const isSelected = currentMarkdownView === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        defaultMarkdownView: opt.id,
                      })
                    }
                    aria-pressed={isSelected}
                    className="min-h-[44px] px-3 py-2 rounded-[2px] flex items-center justify-center gap-1.5 transition-all hover:brightness-110 cursor-pointer whitespace-nowrap"
                    style={{
                      backgroundColor: isSelected ? theme.accentTonal : theme.bgSurfaceContainer,
                      color: isSelected ? theme.accent : theme.textPrimary,
                    }}
                  >
                    {opt.icon}
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Cursor Position (3-option dropdown) */}
          <SettingNativeSelect
            label="Cursor on Open"
            mutedLabel
            icon={<MousePointer size={12} style={{ color: theme.accent }} />}
            value={settings.cursorPositionOnOpen}
            options={[
              { value: 'top', label: 'Top of file' },
              { value: 'end', label: 'End of file' },
              { value: 'remember', label: 'Remember last position' },
            ]}
            onChange={(val) =>
              onUpdateSettings({
                ...settings,
                cursorPositionOnOpen: val as CursorPositionOption,
              })
            }
            theme={theme}
          />
        </div>

        {/* Indent Spaces (3-option dropdown) */}
        <SettingNativeSelect
          layout="row"
          label="Markdown Indent Width"
          mutedLabel
          icon={<Space size={12} style={{ color: theme.accent }} />}
          value={String(settings.indentSpaces)}
          options={[
            { value: '2', label: '2 spaces' },
            { value: '4', label: '4 spaces' },
            { value: 'tab', label: 'Tab (\\t)' },
          ]}
          onChange={(val) => {
            const parsed: IndentSpacesOption = val === 'tab' ? 'tab' : val === '4' ? 4 : 2;
            onUpdateSettings({
              ...settings,
              indentSpaces: parsed,
            });
          }}
          theme={theme}
        />
      </div>

      {/* 4. Formatting & Lint */}
      <div className="space-y-1">
        <SettingSwitchRow
          label="Format Markdown on Save"
          description="Auto-format Markdown notes with Prettier when saving."
          icon={<WrapText size={15} style={{ color: theme.accent }} />}
          checked={Boolean(settings.formatMarkdownOnSave)}
          onToggle={() =>
            onUpdateSettings({
              ...settings,
              formatMarkdownOnSave: !settings.formatMarkdownOnSave,
            })
          }
          theme={theme}
        />

        <SettingSwitchRow
          label="Markdown Linting (markdownlint)"
          description="Show inline lint underlines, quick-fix tooltips, and issues panel."
          icon={<FileCheck2 size={15} style={{ color: theme.accent }} />}
          checked={settings.enableMarkdownLint !== false}
          onToggle={() =>
            onUpdateSettings({
              ...settings,
              enableMarkdownLint: settings.enableMarkdownLint === false,
            })
          }
          theme={theme}
        />
      </div>
    </div>
  );
};
