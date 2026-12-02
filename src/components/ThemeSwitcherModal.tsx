import React from 'react';
import { Palette, Check, X } from 'lucide-react';
import { EditorThemeId, ThemeDefinition, AppSettings } from '../types';
import { THEME_LIST } from '../utils/themePresets';

interface ThemeSwitcherModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: AppSettings;
  theme: ThemeDefinition;
  onSelectTheme: (themeId: EditorThemeId) => void;
  onUpdateSettings?: (newSettings: AppSettings) => void;
}

export const ThemeSwitcherModal: React.FC<ThemeSwitcherModalProps> = ({
  isOpen,
  onClose,
  settings,
  theme,
  onSelectTheme,
}) => {
  if (!isOpen) return null;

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
                Choose workbench chrome and editor syntax palette
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-[2px] hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        {/* Theme Grid */}
        <div className="flex-1 overflow-y-auto py-3.5 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {THEME_LIST.map((t) => {
              const isActive = settings.editorTheme === t.id;
              return (
                <div
                  key={t.id}
                  onClick={() => onSelectTheme(t.id)}
                  className="p-3 rounded-[2px] border transition-colors cursor-pointer relative overflow-hidden flex flex-col justify-between"
                  style={{
                    backgroundColor: isActive ? t.bgSurfaceContainer : t.bgSurface,
                    borderColor: isActive ? t.accent : t.border,
                    boxShadow: isActive ? `inset 2px 0 0 ${t.accent}` : 'none',
                  }}
                >
                  <div className="flex items-start justify-between gap-2">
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
                      <div
                        className="w-5 h-5 rounded-[2px] flex items-center justify-center shrink-0"
                        style={{
                          backgroundColor: t.accent,
                          color: t.type === 'dark' ? '#000' : '#fff',
                        }}
                      >
                        <Check size={12} strokeWidth={3} />
                      </div>
                    )}
                  </div>

                  {/* Visual Color Swatches preview */}
                  <div
                    className="flex items-center gap-1.5 mt-2.5 pt-2 border-t"
                    style={{ borderColor: t.border }}
                  >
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
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer */}
        <div className="pt-3 border-t flex justify-end" style={{ borderColor: theme.border }}>
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-[2px] text-xs font-semibold cursor-pointer hover:opacity-90"
            style={{
              backgroundColor: theme.accent,
              color: theme.type === 'dark' ? '#000000' : '#ffffff',
            }}
          >
            Apply & Close
          </button>
        </div>
      </div>
    </div>
  );
};
