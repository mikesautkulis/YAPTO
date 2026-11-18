import React, { useState, useEffect } from 'react';
import { Type, RotateCcw } from 'lucide-react';
import { AppSettings, ThemeDefinition, getEffectiveFontSize, DEFAULT_FONT_SIZE } from '../types';

interface FontSizeSelectorProps {
  settings: AppSettings;
  theme: ThemeDefinition;
  onUpdateSettings: (newSettings: AppSettings) => void;
  showLivePreview?: boolean;
}

export const FontSizeSelector: React.FC<FontSizeSelectorProps> = ({
  settings,
  theme,
  onUpdateSettings,
  showLivePreview = true,
}) => {
  const currentSize = getEffectiveFontSize(settings.fontSize);
  const effectiveSize = currentSize;

  const [typedValue, setTypedValue] = useState<string>(String(currentSize));

  useEffect(() => {
    setTypedValue(String(currentSize));
  }, [currentSize]);

  const applyGlobalFontSizeCss = (size: number) => {
    if (typeof document !== 'undefined') {
      document.documentElement.style.setProperty('--app-document-font-size', `${size}px`);
      document.documentElement.style.setProperty('--app-editor-font-size', `${size}px`);
      document.documentElement.style.setProperty('-webkit-text-size-adjust', '100%');
      document.documentElement.style.setProperty('-moz-text-size-adjust', 'none');
      document.documentElement.style.setProperty('text-size-adjust', 'none');
      if (document.body) {
        document.body.style.setProperty('--app-document-font-size', `${size}px`);
        document.body.style.setProperty('--app-editor-font-size', `${size}px`);
        document.body.style.setProperty('-webkit-text-size-adjust', '100%');
        document.body.style.setProperty('-moz-text-size-adjust', 'none');
        document.body.style.setProperty('text-size-adjust', 'none');
      }
    }
  };

  const handleSizeChange = (val: number) => {
    const num = isNaN(val) ? DEFAULT_FONT_SIZE : val;
    const clamped = Math.min(36, Math.max(10, Math.round(num)));
    applyGlobalFontSizeCss(clamped);
    onUpdateSettings({
      ...settings,
      fontSize: clamped,
    });
  };

  const commitValue = (valStr: string) => {
    const trimmed = (valStr ?? '').trim();
    if (!trimmed) {
      setTypedValue(String(currentSize));
      return;
    }
    const parsed = parseInt(trimmed, 10);
    if (isNaN(parsed)) {
      setTypedValue(String(currentSize));
      return;
    }
    const clamped = Math.min(36, Math.max(10, parsed));
    setTypedValue(String(clamped));
    handleSizeChange(clamped);
  };

  const quickPresets = [12, 14, 15, 16, 18, 20, 24, 28, 32];

  return (
    <div className="space-y-3">
      {/* Header and Value Pill */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Type size={16} style={{ color: theme.accent }} />
          <span className="text-xs font-bold" style={{ color: theme.textPrimary }}>
            Global Font Size (10–36px)
          </span>
        </div>
        <div className="flex items-center gap-2">
          {/* Badge indicator */}
          <span
            className="px-2.5 py-0.5 rounded-full text-xs font-semibold tabular-nums border"
            style={{
              backgroundColor: theme.accentTonal,
              borderColor: theme.accent,
              color: theme.accent,
            }}
          >
            {currentSize === DEFAULT_FONT_SIZE ? `${currentSize}px (Default)` : `${currentSize}px`}
          </span>

          {/* Quick reset to default 15px if not already 15 */}
          {currentSize !== DEFAULT_FONT_SIZE && (
            <button
              type="button"
              onClick={() => handleSizeChange(DEFAULT_FONT_SIZE)}
              className="p-1 rounded-md hover:bg-black/10 dark:hover:bg-white/10 transition-colors text-xs flex items-center gap-1 opacity-70 hover:opacity-100 cursor-pointer"
              title="Reset to 15px default"
              style={{ color: theme.textSecondary }}
            >
              <RotateCcw size={12} />
              <span className="text-[10px] hidden sm:inline">Reset</span>
            </button>
          )}
        </div>
      </div>

      {/* Description text */}
      <p className="text-[11px] leading-relaxed" style={{ color: theme.textSecondary }}>
        Sets the text size for the Markdown editor, Todo.txt editor, and rendered Markdown preview.
      </p>

      {/* Slider and Number Input Row */}
      <div className="flex items-center gap-3 pt-1">
        <div className="flex-1 flex items-center gap-2">
          <span
            className="text-[10px] font-mono select-none"
            style={{ color: theme.textSecondary }}
          >
            10
          </span>
          <input
            type="range"
            min={10}
            max={36}
            step={1}
            value={currentSize}
            onChange={(e) => handleSizeChange(parseInt(e.target.value, 10))}
            className="w-full accent-blue-500 cursor-pointer h-2 bg-black/10 dark:bg-white/10 rounded-lg appearance-none"
            style={{ accentColor: theme.accent }}
            aria-label="Font size slider from 10 to 36"
          />
          <span
            className="text-[10px] font-mono select-none"
            style={{ color: theme.textSecondary }}
          >
            36
          </span>
        </div>

        {/* Direct numeric input */}
        <div className="relative shrink-0 flex items-center">
          <input
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            value={typedValue}
            onFocus={(e) => e.target.select()}
            onChange={(e) => {
              const clean = e.target.value.replace(/[^0-9]/g, '');
              setTypedValue(clean);
              const num = parseInt(clean, 10);
              if (!isNaN(num) && num >= 10 && num <= 36) {
                handleSizeChange(num);
              }
            }}
            onBlur={() => commitValue(typedValue)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                commitValue(typedValue);
                e.currentTarget.blur();
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                const next = Math.min(36, currentSize + 1);
                setTypedValue(String(next));
                handleSizeChange(next);
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                const prev = Math.max(10, currentSize - 1);
                setTypedValue(String(prev));
                handleSizeChange(prev);
              }
            }}
            className="w-16 px-2 py-1 rounded-xl border text-center text-xs font-mono font-bold outline-none focus:ring-1"
            style={{
              backgroundColor: theme.bgSurfaceContainer,
              borderColor: theme.border,
              color: theme.textPrimary,
            }}
            aria-label="Direct font size input"
          />
          <span
            className="text-[10px] ml-1 select-none font-semibold"
            style={{ color: theme.textSecondary }}
          >
            px
          </span>
        </div>
      </div>

      {/* Quick Preset Buttons */}
      <div className="space-y-1 pt-1">
        <span
          className="text-[10px] uppercase tracking-wider font-semibold opacity-70 block"
          style={{ color: theme.textSecondary }}
        >
          Quick Presets:
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          {quickPresets.map((size) => {
            const isSelected = currentSize === size;
            const label = size === DEFAULT_FONT_SIZE ? `${size}px (Default)` : `${size}px`;
            return (
              <button
                key={size}
                type="button"
                onClick={() => handleSizeChange(size)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  isSelected ? 'ring-1 shadow-xs' : 'opacity-70 hover:opacity-100 hover:scale-105'
                }`}
                style={{
                  backgroundColor: isSelected ? theme.accentTonal : theme.bgSurfaceContainer,
                  borderColor: isSelected ? theme.accent : theme.border,
                  color: isSelected ? theme.accent : theme.textPrimary,
                }}
                title={
                  size === DEFAULT_FONT_SIZE
                    ? 'Set font size to default 15px'
                    : `Set font size to ${size}px`
                }
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Live Sample Preview Box */}
      {showLivePreview && (
        <div
          className="p-3 rounded-xl border space-y-1.5 mt-2 transition-all"
          style={{
            backgroundColor: theme.bgCanvas,
            borderColor: theme.border,
          }}
        >
          <div
            className="flex items-center justify-between text-[10px] font-semibold"
            style={{ color: theme.textSecondary }}
          >
            <span>Live Typography Preview</span>
            <span>Effective: {effectiveSize}px</span>
          </div>
          <div
            className="leading-snug transition-all truncate"
            style={{
              fontSize: `${effectiveSize}px`,
              color: theme.textPrimary,
              fontFamily:
                settings.fontFamily === 'monospace'
                  ? 'ui-monospace, monospace'
                  : settings.fontFamily === 'serif'
                    ? 'ui-serif, Georgia, serif'
                    : 'inherit',
            }}
          >
            The quick brown fox jumps over the lazy dog · 0123456789
          </div>
        </div>
      )}
    </div>
  );
};
