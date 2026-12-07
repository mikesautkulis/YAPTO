import React, { useEffect, useState } from 'react';
import {
  Edit3,
  Eye,
  FileCheck2,
  Monitor,
  Moon,
  MousePointer,
  Palette,
  Sliders,
  Smartphone,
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
import {
  AndroidLauncherIconId,
  getNativeLauncherIcon,
  setNativeLauncherIcon,
} from '../../services/yaptoNativeBridge';
import { FontSizeSelector } from '../FontSizeSelector';
import { SectionSubheader, SettingNativeSelect, SettingSwitchRow } from './SettingsPrimitives';

interface AppearanceSettingsSectionProps {
  settings: AppSettings;
  theme: ThemeDefinition;
  isNativeApk?: boolean;
  onUpdateSettings: (newSettings: AppSettings) => void;
  onOpenThemeModal?: () => void;
  onNotify?: (msg: string) => void;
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

interface LauncherIconOptionSpec {
  id: AndroidLauncherIconId;
  label: string;
  subtitle: string;
}

const LAUNCHER_ICON_OPTIONS: LauncherIconOptionSpec[] = [
  { id: 'default', label: 'Default Badge', subtitle: 'Original dark badge' },
  { id: 'line-auto', label: 'Line-Art Auto', subtitle: 'Day & Night' },
  { id: 'line-light', label: 'Line-Art Light', subtitle: 'Dark ink' },
  { id: 'line-dark', label: 'Line-Art Dark', subtitle: 'White ink' },
];

const LauncherIconPreview: React.FC<{ id: AndroidLauncherIconId; borderColor: string }> = ({
  id,
  borderColor,
}) => {
  if (id === 'default') {
    return (
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <rect width="24" height="24" rx="6" fill="#121316" />
        <path
          d="M9.25 6.75H6.75V17.25H9.25"
          stroke="#e2e8f0"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M14.75 6.75H17.25V17.25H14.75"
          stroke="#e2e8f0"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <line
          x1="12"
          y1="7"
          x2="12"
          y2="17"
          stroke="#38bdf8"
          strokeWidth="2.35"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (id === 'line-auto') {
    return (
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <rect width="12" height="24" rx="4" fill="#f8fafc" />
        <rect x="12" width="12" height="24" rx="4" fill="#121316" />
        <path
          d="M9.25 6.75H6.75V17.25H9.25"
          stroke="#18181b"
          strokeWidth="1.25"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M14.75 6.75H17.25V17.25H14.75"
          stroke="#ffffff"
          strokeWidth="1.25"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <line
          x1="12"
          y1="6.75"
          x2="12"
          y2="17.25"
          stroke="#38bdf8"
          strokeWidth="1.25"
          strokeLinecap="round"
        />
        <rect
          x="0.5"
          y="0.5"
          width="23"
          height="23"
          rx="5.5"
          stroke={borderColor}
          strokeWidth="1"
        />
      </svg>
    );
  }

  const isLightInk = id === 'line-light';
  const swatchBg = isLightInk ? '#f8fafc' : '#121316';
  const strokeColor = isLightInk ? '#18181b' : '#ffffff';

  return (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect
        x="0.5"
        y="0.5"
        width="23"
        height="23"
        rx="5.5"
        fill={swatchBg}
        stroke={borderColor}
        strokeWidth="1"
      />
      <path
        d="M9.25 6.75H6.75V17.25H9.25"
        stroke={strokeColor}
        strokeWidth="1.25"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M14.75 6.75H17.25V17.25H14.75"
        stroke={strokeColor}
        strokeWidth="1.25"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <line
        x1="12"
        y1="6.75"
        x2="12"
        y2="17.25"
        stroke={strokeColor}
        strokeWidth="1.25"
        strokeLinecap="round"
      />
    </svg>
  );
};

export const AppearanceSettingsSection: React.FC<AppearanceSettingsSectionProps> = ({
  settings,
  theme,
  isNativeApk = false,
  onUpdateSettings,
  onNotify,
}) => {
  const [launcherIconId, setLauncherIconId] = useState<AndroidLauncherIconId>('default');
  const [launcherIconSupported, setLauncherIconSupported] = useState(false);
  const [launcherIconBusy, setLauncherIconBusy] = useState(false);

  useEffect(() => {
    if (!isNativeApk) return;
    let active = true;
    void getNativeLauncherIcon().then((res) => {
      if (!active) return;
      setLauncherIconSupported(res.supported);
      setLauncherIconId(res.iconId);
    });
    return () => {
      active = false;
    };
  }, [isNativeApk]);

  const handleSelectLauncherIcon = async (nextId: AndroidLauncherIconId) => {
    if (launcherIconBusy || nextId === launcherIconId) return;
    setLauncherIconBusy(true);
    const res = await setNativeLauncherIcon(nextId);
    setLauncherIconBusy(false);
    if (res.ok) {
      setLauncherIconId(res.iconId);
      const label = LAUNCHER_ICON_OPTIONS.find((opt) => opt.id === res.iconId)?.label || res.iconId;
      onNotify?.(`Launcher icon set to ${label} (launcher may take a moment to refresh)`);
    } else if (res.error) {
      onNotify?.(res.error);
    }
  };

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

      {/* 1b. Android App Launcher Icon */}
      {isNativeApk && launcherIconSupported && (
        <div className="pt-3.5 border-t space-y-2.5" style={{ borderColor: theme.border }}>
          <div className="flex items-center justify-between gap-2">
            <label
              className="text-xs font-semibold flex items-center gap-1.5"
              style={{ color: theme.textPrimary }}
            >
              <Smartphone size={14} style={{ color: theme.accent }} />
              <span>App Launcher Icon</span>
            </label>
            <span className="text-[11px]" style={{ color: theme.textSecondary }}>
              {LAUNCHER_ICON_OPTIONS.find((opt) => opt.id === launcherIconId)?.label}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            {LAUNCHER_ICON_OPTIONS.map((option) => {
              const isSelected = launcherIconId === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  disabled={launcherIconBusy}
                  onClick={() => void handleSelectLauncherIcon(option.id)}
                  aria-pressed={isSelected}
                  className="min-h-[64px] p-2 rounded-[2px] flex flex-col items-center justify-center gap-1.5 transition-all hover:brightness-110 cursor-pointer disabled:opacity-60"
                  style={{
                    backgroundColor: isSelected ? theme.accentTonal : theme.bgSurfaceContainer,
                    color: isSelected ? theme.accent : theme.textPrimary,
                    border: isSelected ? `1px solid ${theme.accent}` : `1px solid transparent`,
                  }}
                >
                  <LauncherIconPreview id={option.id} borderColor={theme.border} />
                  <span className="text-[11px] font-semibold leading-tight text-center">
                    {option.label}
                  </span>
                  <span
                    className="text-[10px] leading-tight text-center"
                    style={{ color: theme.textSecondary }}
                  >
                    {option.subtitle}
                  </span>
                </button>
              );
            })}
          </div>
          <p className="text-[11px] leading-relaxed" style={{ color: theme.textSecondary }}>
            Line-art options use a transparent background in the original square [ | ] proportions
            with Android 13+ monochrome theming. Your home screen launcher may take a moment to
            refresh its icon cache.
          </p>
        </div>
      )}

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
