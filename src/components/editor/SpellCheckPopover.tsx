import React, { useEffect, useRef } from 'react';
import { BookPlus, EyeOff, SpellCheck, X } from 'lucide-react';
import { ThemeDefinition } from '../../types';

export interface SpellCheckPopoverState {
  word: string;
  from: number;
  to: number;
  suggestions: string[];
  anchorRect: {
    top: number;
    bottom: number;
    left: number;
    right: number;
  };
}

interface SpellCheckPopoverProps {
  popover: SpellCheckPopoverState | null;
  theme: ThemeDefinition;
  canAddToDictionary?: boolean;
  onReplace: (replacement: string) => void;
  onAddToDictionary: (word: string) => void;
  onIgnoreWord: (word: string) => void;
  onClose: () => void;
}

export const SpellCheckPopover: React.FC<SpellCheckPopoverProps> = ({
  popover,
  theme,
  canAddToDictionary = true,
  onReplace,
  onAddToDictionary,
  onIgnoreWord,
  onClose,
}) => {
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!popover) return;

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (target && menuRef.current?.contains(target)) return;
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
  }, [popover, onClose]);

  if (!popover) return null;

  const viewportW = typeof window !== 'undefined' ? window.innerWidth : 400;
  const vv = typeof window !== 'undefined' ? window.visualViewport : null;
  const viewportTop = vv ? vv.offsetTop : 0;
  const viewportH = vv ? vv.height : typeof window !== 'undefined' ? window.innerHeight : 700;
  const viewportBottom = viewportTop + viewportH;

  const menuWidth = Math.min(272, viewportW - 16);
  const suggestionCount = popover.suggestions.length;
  const estimatedHeight =
    96 + (suggestionCount > 0 ? suggestionCount * 42 : 40) + (canAddToDictionary ? 44 : 0) + 44;
  const maxMenuHeight = Math.max(180, viewportH - 24);
  const clampedHeight = Math.min(estimatedHeight, maxMenuHeight);

  const spaceBelow = viewportBottom - popover.anchorRect.bottom;
  const spaceAbove = popover.anchorRect.top - viewportTop;
  const openAbove = spaceBelow < clampedHeight && spaceAbove > spaceBelow;

  const topPos = openAbove
    ? Math.max(viewportTop + 8, popover.anchorRect.top - clampedHeight - 6)
    : Math.min(viewportBottom - clampedHeight - 8, popover.anchorRect.bottom + 6);
  const leftPos = Math.max(8, Math.min(viewportW - menuWidth - 8, popover.anchorRect.left));

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label={`Spelling suggestions for ${popover.word}`}
      onMouseDown={(e) => e.preventDefault()}
      className="fixed z-50 rounded-[2px] border select-none"
      style={{
        top: `${topPos}px`,
        left: `${leftPos}px`,
        width: `${menuWidth}px`,
        maxHeight: `${maxMenuHeight}px`,
        overflowY: 'auto',
        backgroundColor: theme.bgSurface,
        borderColor: theme.border,
        color: theme.textPrimary,
      }}
    >
      <div
        className="px-2.5 py-1.5 border-b flex items-center justify-between gap-2 text-[11px]"
        style={{
          borderColor: theme.border,
          backgroundColor: theme.bgSurfaceContainer,
          color: theme.textSecondary,
        }}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <SpellCheck size={13} style={{ color: '#ef4444' }} className="shrink-0" />
          <span
            className="font-mono text-xs font-semibold truncate"
            style={{ color: theme.textPrimary }}
          >
            {popover.word}
          </span>
        </div>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={onClose}
          className="min-w-[44px] min-h-[44px] sm:min-w-[28px] sm:min-h-[28px] -my-2 -mr-1.5 flex items-center justify-center rounded-[2px] opacity-75 hover:opacity-100 hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer shrink-0"
          aria-label="Close spelling suggestions"
          title="Close"
        >
          <X size={14} />
        </button>
      </div>

      <div className="p-1.5 space-y-0.5">
        {popover.suggestions.length === 0 ? (
          <div className="px-2.5 py-2 text-xs" style={{ color: theme.textSecondary }}>
            No spelling suggestions
          </div>
        ) : (
          popover.suggestions.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              role="menuitem"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onReplace(suggestion)}
              className="w-full min-h-[44px] sm:min-h-[36px] px-2.5 py-1.5 rounded-[2px] text-left text-xs font-semibold transition-colors hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer flex items-center justify-between gap-2"
              style={{ color: theme.textPrimary }}
            >
              <span className="truncate">{suggestion}</span>
            </button>
          ))
        )}
      </div>

      <div className="p-1.5 border-t space-y-0.5" style={{ borderColor: theme.border }}>
        {canAddToDictionary && (
          <button
            type="button"
            role="menuitem"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onAddToDictionary(popover.word)}
            className="w-full min-h-[44px] sm:min-h-[36px] px-2.5 py-1.5 rounded-[2px] text-left text-xs font-medium transition-colors hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer flex items-center gap-2"
            style={{ color: theme.accent }}
          >
            <BookPlus size={14} className="shrink-0" />
            <span className="truncate">Add to dictionary</span>
          </button>
        )}
        <button
          type="button"
          role="menuitem"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onIgnoreWord(popover.word)}
          className="w-full min-h-[44px] sm:min-h-[36px] px-2.5 py-1.5 rounded-[2px] text-left text-xs font-medium transition-colors hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer flex items-center gap-2"
          style={{ color: theme.textSecondary }}
        >
          <EyeOff size={14} className="shrink-0" />
          <span className="truncate">Ignore in note</span>
        </button>
      </div>
    </div>
  );
};
