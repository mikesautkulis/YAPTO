import React from 'react';
import { Edit3, Eye, FileCheck2, MousePointer, Palette, Sliders, Space, WrapText } from 'lucide-react';
import { AppSettings, ThemeDefinition } from '../../types';
import { FontSizeSelector } from '../FontSizeSelector';
import { SectionSubheader, SettingSwitchRow } from './SettingsPrimitives';

interface AppearanceSettingsSectionProps {
  settings: AppSettings;
  theme: ThemeDefinition;
  onUpdateSettings: (newSettings: AppSettings) => void;
  onOpenThemeModal: () => void;
}

export const AppearanceSettingsSection: React.FC<AppearanceSettingsSectionProps> = ({
  settings,
  theme,
  onUpdateSettings,
  onOpenThemeModal,
}) => {
  const currentMarkdownView = settings.defaultMarkdownView || 'edit';

  return (
    <div className="space-y-4">
      {/* 1. Theme Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="space-y-0.5 min-w-0">
          <div className="text-xs font-bold flex items-center gap-1.5">
            <Palette size={14} style={{ color: theme.accent }} />
            <span>Color Theme</span>
          </div>
          <p className="text-[11px]" style={{ color: theme.textSecondary }}>
            Active: <span className="font-semibold" style={{ color: theme.accent }}>{theme.name}</span> · 10 dark &amp; light themes
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenThemeModal}
          className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer shrink-0 whitespace-nowrap hover:opacity-90"
          style={{
            borderColor: theme.accent,
            backgroundColor: theme.accentTonal,
            color: theme.accent,
          }}
        >
          Change Theme
        </button>
      </div>

      {/* 2. Typography */}
      <div className="pt-3.5 border-t space-y-3" style={{ borderColor: theme.border }}>
        <FontSizeSelector
          settings={settings}
          theme={theme}
          onUpdateSettings={onUpdateSettings}
          showLivePreview={true}
        />

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t" style={{ borderColor: theme.border }}>
          <span className="text-xs font-semibold flex items-center gap-1.5">
            <Sliders size={14} style={{ color: theme.accent }} />
            <span>Editor Font Family</span>
          </span>
          <div className="flex items-center gap-1.5 text-xs font-semibold">
            {(['monospace', 'sans', 'serif'] as const).map((fam) => {
              const isSelected = settings.fontFamily === fam;
              return (
                <button
                  key={fam}
                  type="button"
                  onClick={() => onUpdateSettings({ ...settings, fontFamily: fam })}
                  aria-pressed={isSelected}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl border capitalize transition-colors cursor-pointer whitespace-nowrap"
                  style={{
                    backgroundColor: isSelected ? theme.accentTonal : theme.bgSurfaceContainer,
                    borderColor: isSelected ? theme.accent : theme.border,
                    color: isSelected ? theme.accent : theme.textPrimary,
                  }}
                >
                  {fam}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 3. Editor Behavior */}
      <div className="space-y-3">
        <SectionSubheader
          title="Editor Behavior"
          icon={<Edit3 size={14} style={{ color: theme.accent }} />}
          theme={theme}
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {/* Default Markdown View */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold block" style={{ color: theme.textSecondary }}>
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
                    className="min-h-[44px] px-3 py-2 rounded-xl border flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                    style={{
                      backgroundColor: isSelected ? theme.accentTonal : theme.bgSurfaceContainer,
                      borderColor: isSelected ? theme.accent : theme.border,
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

          {/* Cursor Position */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold flex items-center gap-1" style={{ color: theme.textSecondary }}>
              <MousePointer size={12} style={{ color: theme.accent }} />
              <span>Cursor on Open</span>
            </label>
            <div className="grid grid-cols-3 gap-1.5 text-xs font-semibold">
              {[
                { id: 'top' as const, label: 'Top' },
                { id: 'end' as const, label: 'End' },
                { id: 'remember' as const, label: 'Remember' },
              ].map((opt) => {
                const isSelected = settings.cursorPositionOnOpen === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        cursorPositionOnOpen: opt.id,
                      })
                    }
                    aria-pressed={isSelected}
                    className="min-h-[44px] px-2 py-2 rounded-xl border text-center transition-colors cursor-pointer whitespace-nowrap"
                    style={{
                      backgroundColor: isSelected ? theme.accentTonal : theme.bgSurfaceContainer,
                      borderColor: isSelected ? theme.accent : theme.border,
                      color: isSelected ? theme.accent : theme.textPrimary,
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Indent Spaces */}
        <div className="space-y-1.5">
          <label className="text-[11px] font-semibold flex items-center gap-1" style={{ color: theme.textSecondary }}>
            <Space size={12} style={{ color: theme.accent }} />
            <span>Markdown Indent Width</span>
          </label>
          <div className="grid grid-cols-3 gap-1.5 text-xs font-semibold">
            {[
              { id: 2 as const, label: '2 spaces' },
              { id: 4 as const, label: '4 spaces' },
              { id: 'tab' as const, label: 'Tab (\\t)' },
            ].map((opt) => {
              const isSelected = settings.indentSpaces === opt.id;
              return (
                <button
                  key={String(opt.id)}
                  type="button"
                  onClick={() =>
                    onUpdateSettings({
                      ...settings,
                      indentSpaces: opt.id,
                    })
                  }
                  aria-pressed={isSelected}
                  className="min-h-[44px] px-2.5 py-2 rounded-xl border text-center transition-colors cursor-pointer whitespace-nowrap"
                  style={{
                    backgroundColor: isSelected ? theme.accentTonal : theme.bgSurfaceContainer,
                    borderColor: isSelected ? theme.accent : theme.border,
                    color: isSelected ? theme.accent : theme.textPrimary,
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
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
