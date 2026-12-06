import React, { useMemo, useState } from 'react';
import { Check, Monitor, Moon, Palette, Sun, X } from 'lucide-react';
import { AppSettings, EditorThemeId, ThemeDefinition, ThemeMode } from '../types';
import {
  DARK_THEME_LIST,
  LIGHT_THEME_LIST,
  THEME_LIST,
  getValidDarkThemeId,
  getValidLightThemeId,
} from '../utils/themePresets';

interface ThemeSwitcherModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: AppSettings;
  theme: ThemeDefinition;
  onSelectTheme: (themeId: EditorThemeId) => void;
  onUpdateSettings?: (newSettings: AppSettings) => void;
}

type ThemeFilterType = 'all' | 'dark' | 'light';

export const ThemeSwitcherModal: React.FC<ThemeSwitcherModalProps> = ({
  isOpen,
  onClose,
  settings,
  theme,
  onSelectTheme,
  onUpdateSettings,
}) => {
  const [filterType, setFilterType] = useState<ThemeFilterType>('all');

  const visibleThemes = useMemo(() => {
    if (filterType === 'dark') return DARK_THEME_LIST;
    if (filterType === 'light') return LIGHT_THEME_LIST;
    return THEME_LIST;
  }, [filterType]);

  if (!isOpen) return null;

  const currentMode: ThemeMode = settings.themeMode === 'system' ? 'system' : 'manual';
  const activeLightThemeId = getValidLightThemeId(settings.autoLightTheme);
  const activeDarkThemeId = getValidDarkThemeId(settings.autoDarkTheme);

  const handleModeChange = (mode: ThemeMode) => {
    onUpdateSettings?.({
      ...settings,
      themeMode: mode,
      autoLightTheme: activeLightThemeId,
      autoDarkTheme: activeDarkThemeId,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-safe sm:px-4 pt-[calc(1rem+var(--safe-area-top,0px))] pb-[calc(1rem+var(--safe-area-bottom,0px)+var(--app-keyboard-offset-bottom,0px))] bg-black/65 select-none">
      <div
        className="w-full max-w-xl rounded-[2px] p-5 border flex flex-col max-h-[calc(100dvh-2rem-var(--safe-area-top,0px)-var(--safe-area-bottom,0px)-var(--app-keyboard-offset-bottom,0px))]"
        style={{
          backgroundColor: theme.bgSurface,
          borderColor: theme.border,
          color: theme.textPrimary,
        }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between pb-3 border-b"
          style={{ borderColor: theme.border }}
        >
          <div className="flex items-center gap-2.5">
            <div
              className="w-8 h-8 rounded-[2px] border flex items-center justify-center"
              style={{
                backgroundColor: theme.accentTonal,
                borderColor: theme.border,
                color: theme.accent,
              }}
            >
              <Palette size={17} />
            </div>
            <div>
              <h2 className="text-sm font-bold">Theme Switcher</h2>
              <p className="text-xs" style={{ color: theme.textSecondary }}>
                {currentMode === 'system'
                  ? `Follow System active (${theme.name})`
                  : 'Choose Android-calibrated dark or light palette'}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-[2px] hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        {/* Mode Segmented Toggle & Dark/Light Filter */}
        <div className="pt-3 space-y-2">
          {onUpdateSettings && (
            <div className="space-y-1.5">
              <div className="grid grid-cols-2 gap-1.5 text-xs font-semibold">
                {[
                  { id: 'manual' as const, label: 'Manual', icon: <Palette size={13} /> },
                  { id: 'system' as const, label: 'Follow System', icon: <Monitor size={13} /> },
                ].map((opt) => {
                  const isSelected = currentMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleModeChange(opt.id)}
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
              {currentMode === 'system' && (
                <p className="text-[11px]" style={{ color: theme.textSecondary }}>
                  Tap a light theme for Daytime and a dark theme for Low-Light conditions.
                </p>
              )}
            </div>
          )}

          <div className="grid grid-cols-3 gap-1.5 text-xs font-semibold">
            {[
              { id: 'all' as const, label: `All (${THEME_LIST.length})`, icon: null },
              {
                id: 'dark' as const,
                label: `Dark (${DARK_THEME_LIST.length})`,
                icon: <Moon size={12} />,
              },
              {
                id: 'light' as const,
                label: `Light (${LIGHT_THEME_LIST.length})`,
                icon: <Sun size={12} />,
              },
            ].map((tab) => {
              const isSelected = filterType === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterType(tab.id)}
                  aria-pressed={isSelected}
                  className="min-h-[44px] px-2.5 py-2 rounded-[2px] border flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap tabular-nums"
                  style={{
                    backgroundColor: isSelected ? theme.accent : theme.bgSurfaceContainer,
                    borderColor: isSelected ? theme.accent : theme.border,
                    color: isSelected ? theme.accentForeground : theme.textPrimary,
                  }}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Theme Grid */}
        <div className="flex-1 overflow-y-auto py-3.5 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {visibleThemes.map((t) => {
              const isManualActive = currentMode === 'manual' && settings.editorTheme === t.id;
              const isLightRole = currentMode === 'system' && activeLightThemeId === t.id;
              const isDarkRole = currentMode === 'system' && activeDarkThemeId === t.id;
              const isActive = isManualActive || isLightRole || isDarkRole;

              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onSelectTheme(t.id)}
                  className="min-h-[44px] p-3 rounded-[2px] border transition-colors cursor-pointer relative overflow-hidden flex flex-col justify-between text-left"
                  style={{
                    backgroundColor: isActive ? t.bgSurfaceContainer : t.bgSurface,
                    borderColor: isActive ? t.accent : t.border,
                    outline: isActive ? `1px solid ${t.accent}` : 'none',
                  }}
                >
                  <div className="flex items-start justify-between gap-2 w-full">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="font-bold text-xs truncate"
                          style={{ color: t.textPrimary }}
                        >
                          {t.name}
                        </span>
                      </div>
                      <p
                        className="text-[11px] mt-0.5 line-clamp-1"
                        style={{ color: t.textSecondary }}
                      >
                        {t.description}
                      </p>
                    </div>

                    {isActive && (
                      <div className="flex items-center gap-1 shrink-0">
                        {(isLightRole || isDarkRole) && (
                          <span
                            className="text-[10px] font-semibold uppercase tracking-wide flex items-center gap-1 px-1.5 py-0.5 rounded-[2px]"
                            style={{
                              backgroundColor: t.accentTonal,
                              color: t.textPrimary,
                            }}
                          >
                            {isLightRole ? <Sun size={10} /> : <Moon size={10} />}
                            {isLightRole ? 'Day' : 'Night'}
                          </span>
                        )}
                        <div
                          className="w-5 h-5 rounded-[2px] flex items-center justify-center"
                          style={{
                            backgroundColor: t.accent,
                            color: t.accentForeground,
                          }}
                        >
                          <Check size={12} strokeWidth={3} />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Visual Color Swatches preview */}
                  <div
                    className="flex items-center justify-between gap-2 mt-2.5 pt-2 border-t w-full"
                    style={{ borderColor: t.border }}
                  >
                    <div className="flex items-center gap-1.5">
                      <div
                        className="w-5 h-4 rounded-[2px] border"
                        style={{ backgroundColor: t.bgCanvas, borderColor: t.border }}
                        title="Canvas"
                      />
                      <div
                        className="w-5 h-4 rounded-[2px] border"
                        style={{ backgroundColor: t.bgSurfaceContainer, borderColor: t.border }}
                        title="Surface"
                      />
                      <div
                        className="w-5 h-4 rounded-[2px]"
                        style={{ backgroundColor: t.accent }}
                        title="Accent"
                      />
                      <div
                        className="w-5 h-4 rounded-[2px] flex items-center justify-center text-[10px] font-bold"
                        style={{ backgroundColor: t.codeBg, color: t.headerColor }}
                        title="Syntax"
                      >
                        #
                      </div>
                    </div>
                    <span
                      className="text-[10px] uppercase tracking-wider"
                      style={{ color: t.textSecondary }}
                    >
                      {t.type}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Footer */}
        <div className="pt-3 border-t flex justify-end" style={{ borderColor: theme.border }}>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-4 py-1.5 rounded-[2px] text-xs font-semibold cursor-pointer hover:opacity-90"
            style={{
              backgroundColor: theme.accent,
              color: theme.accentForeground,
            }}
          >
            Apply & Close
          </button>
        </div>
      </div>
    </div>
  );
};
