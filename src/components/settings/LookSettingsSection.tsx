import React, { useEffect, useState } from 'react';
import { Monitor, Moon, Palette, Pin, Sliders, Smartphone, Sun } from 'lucide-react';
import { AppSettings, EditorThemeId, ThemeDefinition, ThemeMode } from '../../types';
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
import { SectionSubheader, SettingNativeSelect } from './SettingsPrimitives';
import { BottomNavBarEditor } from './HelperBarEditors';

interface LookSettingsSectionProps {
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

export const LookSettingsSection: React.FC<LookSettingsSectionProps> = ({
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
      {/* Theme Mode & Palette */}
      <div className="space-y-2.5">
        <SectionSubheader
          noBorderTop
          title="Theme & Palette"
          icon={<Palette size={14} style={{ color: theme.accent }} />}
          rightMeta={theme.name}
          theme={theme}
        />

        <div className="grid grid-cols-2 gap-1.5 text-xs font-semibold">
          {[
            { id: 'manual' as const, label: 'Manual', icon: <Palette size={13} /> },
            { id: 'system' as const, label: 'Follow System', icon: <Monitor size={13} /> },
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
                className="min-h-[36px] px-2.5 py-1.5 rounded-[2px] flex items-center justify-center gap-1.5 transition-all hover:brightness-110 cursor-pointer whitespace-nowrap"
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

        {currentThemeMode === 'system' ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-6 gap-y-2.5">
            <SettingNativeSelect
              layout="row"
              compact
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
              selectWidthClass="w-full sm:w-48 shrink-0"
            />

            <SettingNativeSelect
              layout="row"
              compact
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
              selectWidthClass="w-full sm:w-48 shrink-0"
            />
          </div>
        ) : (
          <SettingNativeSelect
            layout="row"
            compact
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

      {/* Android App Launcher Icon */}
      {isNativeApk && launcherIconSupported && (
        <div className="space-y-2.5">
          <SectionSubheader
            title="App Launcher Icon"
            icon={<Smartphone size={14} style={{ color: theme.accent }} />}
            rightMeta={LAUNCHER_ICON_OPTIONS.find((opt) => opt.id === launcherIconId)?.label}
            theme={theme}
          />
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
                  className="min-h-[56px] p-1.5 rounded-[2px] flex flex-col items-center justify-center gap-1 transition-all hover:brightness-110 cursor-pointer disabled:opacity-60"
                  style={{
                    backgroundColor: isSelected ? theme.accentTonal : theme.bgSurfaceContainer,
                    color: isSelected ? theme.accent : theme.textPrimary,
                    border: isSelected ? `1px solid ${theme.accent}` : '1px solid transparent',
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
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <p className="text-[11px] leading-snug" style={{ color: theme.textSecondary }}>
              Line-art variants use 48dp transparent vectors; changing icons clears old launcher
              favorites until re-added.
            </p>
            {pinShortcutSupported && (
              <button
                type="button"
                disabled={launcherIconBusy}
                onClick={() => void handlePinLauncherShortcut()}
                className="shrink-0 min-h-[36px] px-2.5 py-1 rounded-[2px] text-xs font-semibold flex items-center justify-center gap-1.5 transition-all hover:brightness-110 cursor-pointer disabled:opacity-60 whitespace-nowrap"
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

      {/* Typography */}
      <div className="space-y-2.5">
        <SectionSubheader
          title="Typography"
          icon={<Sliders size={14} style={{ color: theme.accent }} />}
          rightMeta={`${settings.fontSize || 15}px · ${settings.fontFamily}`}
          theme={theme}
        />

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-6 gap-y-3 items-start">
          <FontSizeSelector
            settings={settings}
            theme={theme}
            onUpdateSettings={onUpdateSettings}
            showLivePreview={true}
          />

          <div className="space-y-2">
            <SettingNativeSelect
              layout="row"
              compact
              label="Editor Font Family"
              description="Font stack used in editor notes and preview."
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
              selectWidthClass="w-full sm:w-48 shrink-0"
            />
          </div>
        </div>
      </div>

      {/* Mobile Bottom Nav */}
      <BottomNavBarEditor settings={settings} theme={theme} onUpdateSettings={onUpdateSettings} />
    </div>
  );
};
