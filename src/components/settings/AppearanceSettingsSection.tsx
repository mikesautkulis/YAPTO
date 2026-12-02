import React from 'react';
import {
  Edit3,
  Eye,
  FileCheck2,
  MousePointer,
  Palette,
  Sliders,
  Space,
  WrapText,
} from 'lucide-react';
import {
  AppSettings,
  CursorPositionOption,
  EditorThemeId,
  IndentSpacesOption,
  ThemeDefinition,
} from '../../types';
import { THEME_LIST } from '../../utils/themePresets';
import { FontSizeSelector } from '../FontSizeSelector';
import { SectionSubheader, SettingNativeSelect, SettingSwitchRow } from './SettingsPrimitives';

interface AppearanceSettingsSectionProps {
  settings: AppSettings;
  theme: ThemeDefinition;
  onUpdateSettings: (newSettings: AppSettings) => void;
  onOpenThemeModal?: () => void;
}

export const AppearanceSettingsSection: React.FC<AppearanceSettingsSectionProps> = ({
  settings,
  theme,
  onUpdateSettings,
}) => {
  const currentMarkdownView = settings.defaultMarkdownView || 'edit';
  const themeOptions = THEME_LIST.map((t) => ({
    value: t.id,
    label: `${t.name} (${t.type === 'dark' ? 'Dark' : 'Light'})`,
  }));

  const themeSwatches = (
    <span className="flex items-center gap-0.5" aria-hidden="true">
      <span
        className="w-2.5 h-2.5 rounded-[1px] border"
        style={{ backgroundColor: theme.bgCanvas, borderColor: theme.border }}
      />
      <span
        className="w-2.5 h-2.5 rounded-[1px] border"
        style={{ backgroundColor: theme.bgSurface, borderColor: theme.border }}
      />
      <span className="w-2.5 h-2.5 rounded-[1px]" style={{ backgroundColor: theme.accent }} />
    </span>
  );

  return (
    <div className="space-y-4">
      {/* 1. Inline Color Theme Selector */}
      <SettingNativeSelect
        layout="row"
        label="Color Theme"
        description={theme.description}
        icon={<Palette size={14} style={{ color: theme.accent }} />}
        leftAdornment={themeSwatches}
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
