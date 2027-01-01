import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Edit3,
  Eye,
  FileCheck2,
  ListTodo,
  Monitor,
  Moon,
  MousePointer,
  Outdent,
  Palette,
  Pin,
  Plus,
  Sliders,
  Smartphone,
  Space,
  SpellCheck,
  Sun,
  Table2,
  WrapText,
  X,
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
  isNativePinShortcutSupported,
  pinNativeLauncherShortcut,
  setNativeLauncherIcon,
} from '../../services/yaptoNativeBridge';
import { FontSizeSelector } from '../FontSizeSelector';
import { SectionSubheader, SettingNativeSelect, SettingSwitchRow } from './SettingsPrimitives';
import {
  normalizeCustomSpellDictionary,
  normalizeSpellDictionaryWord,
} from '../../utils/offlineSpellcheck';

interface AppearanceSettingsSectionProps {
  settings: AppSettings;
  theme: ThemeDefinition;
  isNativeApk?: boolean;
  onUpdateSettings: (newSettings: AppSettings) => void;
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
  { id: 'line-auto', label: 'Line-Art Auto', subtitle: 'Transparent Day/Night' },
  { id: 'line-light', label: 'Line-Art Light', subtitle: 'Transparent black ink' },
  { id: 'line-dark', label: 'Line-Art Dark', subtitle: 'Transparent white ink' },
];

const CheckerboardBackdrop: React.FC<{ id: string; tone: 'light' | 'dark' | 'split' }> = ({
  id,
  tone,
}) => {
  if (tone === 'split') {
    return (
      <defs>
        <pattern id={`${id}-light`} width="12" height="12" patternUnits="userSpaceOnUse">
          <rect width="12" height="12" fill="#f8fafc" />
          <rect width="6" height="6" fill="#e2e8f0" />
          <rect x="6" y="6" width="6" height="6" fill="#e2e8f0" />
        </pattern>
        <pattern id={`${id}-dark`} width="12" height="12" patternUnits="userSpaceOnUse">
          <rect width="12" height="12" fill="#181b20" />
          <rect width="6" height="6" fill="#262b33" />
          <rect x="6" y="6" width="6" height="6" fill="#262b33" />
        </pattern>
      </defs>
    );
  }
  const base = tone === 'light' ? '#f8fafc' : '#181b20';
  const alt = tone === 'light' ? '#e2e8f0' : '#262b33';
  return (
    <defs>
      <pattern id={id} width="12" height="12" patternUnits="userSpaceOnUse">
        <rect width="12" height="12" fill={base} />
        <rect width="6" height="6" fill={alt} />
        <rect x="6" y="6" width="6" height="6" fill={alt} />
      </pattern>
    </defs>
  );
};

const LauncherIconPreview: React.FC<{ id: AndroidLauncherIconId; borderColor: string }> = ({
  id,
  borderColor,
}) => {
  if (id === 'default') {
    return (
      <svg width="32" height="32" viewBox="0 0 24 24" fill="none" aria-hidden="true">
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
      <svg width="32" height="32" viewBox="0 0 48 48" fill="none" aria-hidden="true">
        <CheckerboardBackdrop id="yapto-icon-auto" tone="split" />
        <clipPath id="yapto-icon-auto-clip">
          <rect x="1" y="1" width="46" height="46" rx="11" />
        </clipPath>
        <clipPath id="yapto-icon-auto-left">
          <rect x="0" y="0" width="24" height="48" />
        </clipPath>
        <clipPath id="yapto-icon-auto-right">
          <rect x="24" y="0" width="24" height="48" />
        </clipPath>
        <g clipPath="url(#yapto-icon-auto-clip)">
          <rect width="24" height="48" fill="url(#yapto-icon-auto-light)" />
          <rect x="24" width="24" height="48" fill="url(#yapto-icon-auto-dark)" />
        </g>
        <g clipPath="url(#yapto-icon-auto-left)">
          <path
            d="M14.3,5.5H5.5V42.5H14.3"
            stroke="#000000"
            strokeWidth="1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M24,5.5V42.5"
            stroke="#000000"
            strokeWidth="1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
        <g clipPath="url(#yapto-icon-auto-right)">
          <path
            d="M33.7,5.5H42.5V42.5H33.7"
            stroke="#ffffff"
            strokeWidth="1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M24,5.5V42.5"
            stroke="#ffffff"
            strokeWidth="1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
        <rect x="1" y="1" width="46" height="46" rx="11" stroke={borderColor} strokeWidth="1.5" />
      </svg>
    );
  }

  const isLightInk = id === 'line-light';
  const patternId = isLightInk ? 'yapto-icon-light' : 'yapto-icon-dark';
  const strokeColor = isLightInk ? '#000000' : '#ffffff';

  return (
    <svg width="32" height="32" viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <CheckerboardBackdrop id={patternId} tone={isLightInk ? 'light' : 'dark'} />
      <rect
        x="1"
        y="1"
        width="46"
        height="46"
        rx="11"
        fill={`url(#${patternId})`}
        stroke={borderColor}
        strokeWidth="1.5"
      />
      <path
        d="M14.3,5.5H5.5V42.5H14.3"
        stroke={strokeColor}
        strokeWidth="1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M33.7,5.5H42.5V42.5H33.7"
        stroke={strokeColor}
        strokeWidth="1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M24,5.5V42.5"
        stroke={strokeColor}
        strokeWidth="1"
        strokeLinecap="round"
        strokeLinejoin="round"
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
  const [pinShortcutSupported, setPinShortcutSupported] = useState(false);
  const [launcherIconBusy, setLauncherIconBusy] = useState(false);
  const [newDictionaryWord, setNewDictionaryWord] = useState('');

  useEffect(() => {
    if (!isNativeApk) return;
    let active = true;
    void Promise.all([getNativeLauncherIcon(), isNativePinShortcutSupported()]).then(
      ([iconRes, canPin]) => {
        if (!active) return;
        setLauncherIconSupported(iconRes.supported);
        setLauncherIconId(iconRes.iconId);
        setPinShortcutSupported(canPin);
      }
    );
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
      onNotify?.(`Launcher icon set to ${label}. Re-add to home screen favorites if removed.`);
    } else if (res.error) {
      onNotify?.(res.error);
    }
  };

  const handlePinLauncherShortcut = async () => {
    if (launcherIconBusy) return;
    setLauncherIconBusy(true);
    const res = await pinNativeLauncherShortcut(launcherIconId);
    setLauncherIconBusy(false);
    if (res.ok) {
      const label =
        LAUNCHER_ICON_OPTIONS.find((opt) => opt.id === launcherIconId)?.label || 'YAPTO';
      onNotify?.(`Home screen shortcut requested (${label}).`);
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

  const customDictionary = normalizeCustomSpellDictionary(settings.customSpellDictionary);

  const handleAddDictionaryWord = () => {
    const clean = normalizeSpellDictionaryWord(newDictionaryWord);
    if (!clean) return;
    const nextDictionary = normalizeCustomSpellDictionary([...customDictionary, clean]);
    onUpdateSettings({
      ...settings,
      customSpellDictionary: nextDictionary,
    });
    setNewDictionaryWord('');
  };

  const handleRemoveDictionaryWord = (wordToRemove: string) => {
    const lowerTarget = wordToRemove.toLowerCase();
    onUpdateSettings({
      ...settings,
      customSpellDictionary: customDictionary.filter((w) => w.toLowerCase() !== lowerTarget),
    });
  };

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
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-0.5">
            <p className="text-[11px] leading-relaxed" style={{ color: theme.textSecondary }}>
              Line-art variants use minimalist 48dp hairline vectors (37×37 square bounds, 1px
              stroke) on a transparent background. Note: Changing the main icon switches
              Android&apos;s active launcher component, which removes the previous icon from
              launcher favorites until re-added.
            </p>
            {pinShortcutSupported && (
              <button
                type="button"
                disabled={launcherIconBusy}
                onClick={() => void handlePinLauncherShortcut()}
                className="shrink-0 min-h-[36px] px-3 py-1.5 rounded-[2px] text-xs font-semibold flex items-center justify-center gap-1.5 transition-all hover:brightness-110 cursor-pointer disabled:opacity-60 whitespace-nowrap"
                style={{
                  backgroundColor: theme.bgSurfaceContainer,
                  color: theme.textPrimary,
                }}
              >
                <Pin size={13} style={{ color: theme.accent }} />
                <span>Pin Icon to Home Screen</span>
              </button>
            )}
          </div>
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
            <p className="text-[11px] leading-snug" style={{ color: theme.textSecondary }}>
              Desktop opens in raw Markdown (Edit) by default; toggle Split from the top bar
              anytime.
            </p>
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

        <SettingNativeSelect
          layout="row"
          label="CSV Highlight Mode"
          mutedLabel
          icon={<Table2 size={12} style={{ color: theme.accent }} />}
          value={settings.csvHighlightMode || 'columns-and-header'}
          options={[
            { value: 'columns-and-header', label: 'Columns & Header' },
            { value: 'columns', label: 'Columns Only' },
            { value: 'header', label: 'Header Only' },
          ]}
          onChange={(val) => {
            const mode: AppSettings['csvHighlightMode'] =
              val === 'columns' || val === 'header' ? val : 'columns-and-header';
            onUpdateSettings({
              ...settings,
              csvHighlightMode: mode,
            });
          }}
          theme={theme}
        />

        <SettingNativeSelect
          layout="row"
          label="CSV Color Palette"
          mutedLabel
          icon={<Palette size={12} style={{ color: theme.accent }} />}
          value={settings.csvColorPalette || 'rainbow'}
          options={[
            { value: 'rainbow', label: 'Rainbow (8 colors)' },
            { value: 'theme', label: 'Theme Syntax (6 colors)' },
          ]}
          onChange={(val) => {
            onUpdateSettings({
              ...settings,
              csvColorPalette: val === 'theme' ? 'theme' : 'rainbow',
            });
          }}
          theme={theme}
        />
      </div>

      {/* 4. Formatting & Lint */}
      <div className="space-y-1">
        <SettingSwitchRow
          label="Auto-Indent/Outdent Sublists"
          description="When indenting or outdenting a list or task item, automatically adjust its nested sublists."
          icon={<Outdent size={15} style={{ color: theme.accent }} />}
          checked={settings.autoOutdentSublists !== false}
          onToggle={() =>
            onUpdateSettings({
              ...settings,
              autoOutdentSublists: settings.autoOutdentSublists === false,
            })
          }
          theme={theme}
        />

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
          label="Semantic Line Breaks"
          description="Format prose paragraphs with sentence-per-line wrapping for clean git diffs."
          icon={<WrapText size={15} style={{ color: theme.accent }} />}
          checked={Boolean(settings.semanticLineBreaks)}
          onToggle={() =>
            onUpdateSettings({
              ...settings,
              semanticLineBreaks: !settings.semanticLineBreaks,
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

        <SettingSwitchRow
          label="Offline Spell Check"
          description="Highlight misspelled words offline in notes while skipping code blocks, links, URLs, and tags."
          icon={<SpellCheck size={15} style={{ color: theme.accent }} />}
          checked={settings.enableSpellCheck !== false}
          onToggle={() =>
            onUpdateSettings({
              ...settings,
              enableSpellCheck: settings.enableSpellCheck === false,
            })
          }
          theme={theme}
        />

        <SettingSwitchRow
          label="Check todo.txt Task Titles"
          description="Check prose inside task lines while skipping priorities, dates, +projects, @contexts, and tags."
          icon={<ListTodo size={15} style={{ color: theme.accent }} />}
          checked={settings.spellCheckTodoTitles !== false}
          onToggle={() =>
            onUpdateSettings({
              ...settings,
              spellCheckTodoTitles: settings.spellCheckTodoTitles === false,
            })
          }
          theme={theme}
        />

        <div className="pt-3 border-t space-y-2.5" style={{ borderColor: theme.border }}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <BookOpen size={14} style={{ color: theme.accent }} className="shrink-0" />
              <h4 className="text-xs font-semibold truncate">Custom Spell Dictionary</h4>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-[11px] tabular-nums" style={{ color: theme.textSecondary }}>
                {customDictionary.length} {customDictionary.length === 1 ? 'word' : 'words'}
              </span>
              {customDictionary.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSettings({
                      ...settings,
                      customSpellDictionary: [],
                    })
                  }
                  className="text-[11px] font-semibold opacity-75 hover:opacity-100 cursor-pointer"
                  style={{ color: theme.textSecondary }}
                >
                  Clear all
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={newDictionaryWord}
              onChange={(e) => setNewDictionaryWord(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddDictionaryWord();
                }
              }}
              placeholder="Add word to dictionary (e.g. Submodule)..."
              aria-label="Add word to custom spell dictionary"
              className="flex-1 min-w-0 min-h-[44px] px-3 rounded-[2px] border text-xs outline-none"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
            />
            <button
              type="button"
              onClick={handleAddDictionaryWord}
              disabled={!normalizeSpellDictionaryWord(newDictionaryWord)}
              className="min-h-[44px] px-3 rounded-[2px] text-xs font-semibold inline-flex items-center gap-1 transition-all hover:brightness-110 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed shrink-0"
              style={{
                backgroundColor: theme.accent,
                color: theme.accentForeground,
              }}
            >
              <Plus size={14} />
              <span>Add</span>
            </button>
          </div>

          {customDictionary.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {customDictionary.map((word) => (
                <div
                  key={word}
                  className="inline-flex items-center border rounded-[2px] pl-2.5 pr-1 min-h-[36px] gap-1 text-xs"
                  style={{
                    backgroundColor: theme.bgSurfaceContainer,
                    borderColor: theme.border,
                    color: theme.textPrimary,
                  }}
                >
                  <span className="font-mono text-[11px]">{word}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveDictionaryWord(word)}
                    className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-[2px] opacity-70 hover:opacity-100 hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
                    aria-label={`Remove ${word} from custom dictionary`}
                    title={`Remove ${word}`}
                  >
                    <X size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
