import React, { useEffect, useRef } from 'react';
import { ThemeDefinition } from '../types';
import {
  CHECKBOX_ADMONITIONS,
  CheckboxAdmonitionSymbol,
  MARKDOWN_CHECKBOX_STATES,
  MarkdownCheckboxMarker,
  getCheckboxIconSvg,
} from '../utils/markdownCheckboxes';

interface CheckboxStatusMenuProps {
  isOpen: boolean;
  anchorRect: { top: number; bottom: number; left: number; right: number } | null;
  currentMarker?: MarkdownCheckboxMarker | null;
  currentAdmonition?: CheckboxAdmonitionSymbol | null;
  theme: ThemeDefinition;
  onSelect: (marker: MarkdownCheckboxMarker) => void;
  onSelectAdmonition?: (symbol: CheckboxAdmonitionSymbol) => void;
  onClose: () => void;
}

const ADMONITION_STYLES: Record<
  CheckboxAdmonitionSymbol,
  { color: string; bgTint: string; borderTint: string }
> = {
  '!': {
    color: '#ef4444',
    bgTint: 'rgba(239, 68, 68, 0.14)',
    borderTint: 'rgba(239, 68, 68, 0.45)',
  },
  '*': {
    color: '#eab308',
    bgTint: 'rgba(234, 179, 8, 0.16)',
    borderTint: 'rgba(234, 179, 8, 0.45)',
  },
  '?': {
    color: '#a855f7',
    bgTint: 'rgba(168, 85, 247, 0.14)',
    borderTint: 'rgba(168, 85, 247, 0.45)',
  },
  '"': {
    color: '#64748b',
    bgTint: 'rgba(148, 163, 184, 0.16)',
    borderTint: 'rgba(148, 163, 184, 0.45)',
  },
};

export const CheckboxStatusMenu: React.FC<CheckboxStatusMenuProps> = ({
  isOpen,
  anchorRect,
  currentMarker,
  currentAdmonition,
  theme,
  onSelect,
  onSelectAdmonition,
  onClose,
}) => {
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [isOpen, onClose]);

  if (!isOpen || !anchorRect) return null;

  const viewportW = typeof window !== 'undefined' ? window.innerWidth : 400;
  const viewportH =
    typeof window !== 'undefined' && window.visualViewport
      ? window.visualViewport.height
      : typeof window !== 'undefined'
        ? window.innerHeight
        : 700;

  const menuWidth = Math.min(296, viewportW - 16);
  const estimatedHeight = onSelectAdmonition ? 292 : 196;
  const spaceBelow = viewportH - anchorRect.bottom;
  const openAbove = spaceBelow < estimatedHeight && anchorRect.top > spaceBelow;

  const topPos = openAbove
    ? Math.max(8, anchorRect.top - estimatedHeight - 6)
    : Math.min(viewportH - estimatedHeight - 8, anchorRect.bottom + 6);
  const leftPos = Math.max(8, Math.min(viewportW - menuWidth - 8, anchorRect.left));

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label="Choose checkbox status or admonition"
      onMouseDown={(e) => e.preventDefault()}
      className="fixed z-50 rounded-2xl border shadow-2xl p-2 select-none animate-in fade-in zoom-in-95 duration-100"
      style={{
        top: `${topPos}px`,
        left: `${leftPos}px`,
        width: `${menuWidth}px`,
        maxHeight: '72vh',
        overflowY: 'auto',
        backgroundColor: theme.bgSurface,
        borderColor: theme.border,
        color: theme.textPrimary,
      }}
    >
      <div
        className="px-2 pb-1.5 mb-1.5 border-b flex items-center justify-between text-[11px] font-semibold"
        style={{ borderColor: theme.border, color: theme.textSecondary }}
      >
        <span>Task Status</span>
        <span className="font-mono tabular-nums opacity-75">
          {MARKDOWN_CHECKBOX_STATES.length} states
        </span>
      </div>

      <div className="grid grid-cols-2 gap-1">
        {MARKDOWN_CHECKBOX_STATES.map((state) => {
          const isActive = currentMarker === state.marker;
          return (
            <button
              key={state.stateKey}
              type="button"
              role="menuitem"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onSelect(state.marker);
                onClose();
              }}
              className="flex items-center gap-2 px-2 py-1.5 rounded-xl border text-left transition-colors hover:bg-black/5 dark:hover:bg-white/5 active:scale-98 cursor-pointer min-w-0"
              style={{
                backgroundColor: isActive ? state.bgTint : 'transparent',
                borderColor: isActive ? state.borderTint : 'transparent',
                color: theme.textPrimary,
              }}
            >
              <span
                className="w-5 h-5 rounded-md border flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: state.bgTint,
                  borderColor: state.borderTint,
                  color: state.accentColor,
                }}
                dangerouslySetInnerHTML={{ __html: getCheckboxIconSvg(state.marker, 13) }}
              />
              <span className="flex-1 min-w-0 truncate text-xs font-medium">{state.label}</span>
              <span
                className="text-[10px] font-mono opacity-65 shrink-0"
                style={{ color: theme.textSecondary }}
              >
                {state.token}
              </span>
            </button>
          );
        })}
      </div>

      {onSelectAdmonition && (
        <>
          <div
            className="px-2 pt-2 pb-1.5 mt-2 mb-1.5 border-t border-b flex items-center justify-between text-[11px] font-semibold"
            style={{ borderColor: theme.border, color: theme.textSecondary }}
          >
            <span>Admonition</span>
            <span className="font-mono opacity-75">bullet / checkbox</span>
          </div>

          <div className="grid grid-cols-2 gap-1">
            {CHECKBOX_ADMONITIONS.map((adm) => {
              const isActive = currentAdmonition === adm.symbol;
              const styleMeta = ADMONITION_STYLES[adm.symbol];
              return (
                <button
                  key={adm.key}
                  type="button"
                  role="menuitem"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    onSelectAdmonition(adm.symbol);
                    onClose();
                  }}
                  className="flex items-center gap-2 px-2 py-1.5 rounded-xl border text-left transition-colors hover:bg-black/5 dark:hover:bg-white/5 active:scale-98 cursor-pointer min-w-0"
                  style={{
                    backgroundColor: isActive ? styleMeta.bgTint : 'transparent',
                    borderColor: isActive ? styleMeta.borderTint : 'transparent',
                    color: theme.textPrimary,
                  }}
                  title={
                    isActive
                      ? `Remove ${adm.label} (${adm.symbol})`
                      : `Toggle ${adm.label} (${adm.symbol}) after bullet or checkbox`
                  }
                >
                  <span
                    className="w-5 h-5 rounded-md border flex items-center justify-center shrink-0 font-mono font-bold text-xs"
                    style={{
                      backgroundColor: styleMeta.bgTint,
                      borderColor: styleMeta.borderTint,
                      color: styleMeta.color,
                    }}
                  >
                    {adm.symbol}
                  </span>
                  <span className="flex-1 min-w-0 truncate text-xs font-medium">{adm.label}</span>
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
};
