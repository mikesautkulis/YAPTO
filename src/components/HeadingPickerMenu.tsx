import React, { useEffect, useRef } from 'react';
import { ThemeDefinition } from '../types';
import { getPrimaryShortcutDisplay } from '../utils/keyboardShortcuts';

interface HeadingPickerMenuProps {
  isOpen: boolean;
  anchorRect: { top: number; bottom: number; left: number; right: number } | null;
  triggerEl?: HTMLElement | null;
  theme: ThemeDefinition;
  onSelect: (level: 0 | 1 | 2 | 3 | 4 | 5 | 6) => void;
  onClose: () => void;
}

const HEADING_OPTIONS: Array<{
  level: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  badge: string;
  label: string;
  shortcutKey: 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6' | null;
}> = [
  { level: 1, badge: 'H1', label: 'Heading 1', shortcutKey: 'h1' },
  { level: 2, badge: 'H2', label: 'Heading 2', shortcutKey: 'h2' },
  { level: 3, badge: 'H3', label: 'Heading 3', shortcutKey: 'h3' },
  { level: 4, badge: 'H4', label: 'Heading 4', shortcutKey: 'h4' },
  { level: 5, badge: 'H5', label: 'Heading 5', shortcutKey: 'h5' },
  { level: 6, badge: 'H6', label: 'Heading 6', shortcutKey: 'h6' },
  { level: 0, badge: '¶', label: 'Normal Text (Clear)', shortcutKey: null },
];

export const HeadingPickerMenu: React.FC<HeadingPickerMenuProps> = ({
  isOpen,
  anchorRect,
  triggerEl = null,
  theme,
  onSelect,
  onClose,
}) => {
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (menuRef.current?.contains(target)) return;
      if (triggerEl && triggerEl.contains(target)) return;
      onClose();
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
  }, [isOpen, onClose, triggerEl]);

  if (!isOpen || !anchorRect) return null;

  const viewportW = typeof window !== 'undefined' ? window.innerWidth : 400;
  const viewportH =
    typeof window !== 'undefined' && window.visualViewport
      ? window.visualViewport.height
      : typeof window !== 'undefined'
        ? window.innerHeight
        : 700;

  const menuWidth = Math.min(248, viewportW - 16);
  const estimatedHeight = 286;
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
      aria-label="Choose heading level"
      onMouseDown={(e) => e.preventDefault()}
      className="fixed z-50 rounded-[2px] border p-1.5 select-none animate-in fade-in zoom-in-95 duration-100"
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
        className="px-2 pb-1 mb-1 border-b flex items-center justify-between text-[11px] font-semibold"
        style={{ borderColor: theme.border, color: theme.textSecondary }}
      >
        <span>Heading Level</span>
        <span className="opacity-75">H1–H6</span>
      </div>

      <div className="space-y-0.5">
        {HEADING_OPTIONS.map((opt) => {
          const shortcutHint = opt.shortcutKey ? getPrimaryShortcutDisplay(opt.shortcutKey) : '';
          return (
            <button
              key={opt.level}
              type="button"
              role="menuitem"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onSelect(opt.level);
                onClose();
              }}
              className="w-full flex items-center gap-2 px-2 py-1.5 rounded-[2px] text-left transition-colors hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
              style={{ color: theme.textPrimary }}
            >
              <span
                className="w-6 h-5 rounded-[2px] flex items-center justify-center shrink-0 text-[11px] font-bold"
                style={{
                  backgroundColor: theme.bgSurfaceContainer,
                  color: opt.level === 0 ? theme.textSecondary : theme.accent,
                }}
              >
                {opt.badge}
              </span>
              <span className="flex-1 min-w-0 truncate text-xs font-medium">{opt.label}</span>
              {shortcutHint && (
                <span
                  className="text-[10px] font-mono opacity-65 shrink-0"
                  style={{ color: theme.textSecondary }}
                >
                  {shortcutHint}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};
