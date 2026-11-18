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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs select-none">
      <div
        className="w-full max-w-xl rounded-3xl p-6 border shadow-2xl flex flex-col max-h-[90vh] animate-in fade-in zoom-in-95 duration-150"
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
              className="w-9 h-9 rounded-xl flex items-center justify-center"
              style={{ backgroundColor: theme.accentTonal, color: theme.accent }}
            >
              <Palette size={20} />
            </div>
            <div>
              <h2 className="text-base font-bold">Markdown Theme Switcher</h2>
              <p className="text-xs" style={{ color: theme.textSecondary }}>
                Choose editor syntax and markdown preview themes
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-black/10 dark:hover:bg-white/10 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Theme Grid */}
        <div className="flex-1 overflow-y-auto py-4 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {THEME_LIST.map((t) => {
              const isActive = settings.editorTheme === t.id;
              return (
                <div
                  key={t.id}
                  onClick={() => onSelectTheme(t.id)}
                  className={`p-3.5 rounded-2xl border transition-all cursor-pointer relative overflow-hidden flex flex-col justify-between ${
                    isActive ? 'ring-2' : 'hover:scale-[1.01]'
                  }`}
                  style={{
                    backgroundColor: t.bgSurface,
                    borderColor: isActive ? t.accent : t.border,
                    ...(isActive ? { ringColor: t.accent } : {}),
                  }}
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-xs" style={{ color: t.textPrimary }}>
                          {t.name}
                        </span>
                        {t.id === 'atom-one-dark' && (
                          <span className="text-[9px] px-1.5 py-0.2 rounded font-mono bg-blue-500/20 text-blue-400">
                            Requested
                          </span>
                        )}
                        {t.id === 'm3-dark' && (
                          <span className="text-[9px] px-1.5 py-0.2 rounded font-mono bg-purple-500/20 text-purple-400">
                            Material You
                          </span>
                        )}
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
                        className="w-5 h-5 rounded-full flex items-center justify-center shrink-0 ml-1"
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
                    className="flex items-center gap-1.5 mt-3 pt-2 border-t"
                    style={{ borderColor: t.border }}
                  >
                    <div
                      className="w-5 h-4 rounded-md border"
                      style={{ backgroundColor: t.bgCanvas, borderColor: t.border }}
                      title="Canvas"
                    />
                    <div
                      className="w-5 h-4 rounded-md"
                      style={{ backgroundColor: t.bgSurfaceContainer }}
                      title="Container"
                    />
                    <div
                      className="w-5 h-4 rounded-md"
                      style={{ backgroundColor: t.accent }}
                      title="Accent"
                    />
                    <div
                      className="w-5 h-4 rounded-md flex items-center justify-center text-[10px] font-bold"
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
            className="px-5 py-2 rounded-2xl text-xs font-semibold shadow-sm transition-all active:scale-95"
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
