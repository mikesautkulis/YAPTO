import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, Search, X } from 'lucide-react';
import { ThemeDefinition } from '../types';
import {
  KEYBOARD_SHORTCUTS,
  SHORTCUT_CATEGORY_META,
  ShortcutCategory,
  filterShortcutEntries,
  formatChordKeycaps,
  isApplePlatform,
} from '../utils/keyboardShortcuts';

interface KeyboardShortcutsModalProps {
  isOpen: boolean;
  theme: ThemeDefinition;
  autoOutdentSublists?: boolean;
  onClose: () => void;
}

export const KeyboardShortcutsModal: React.FC<KeyboardShortcutsModalProps> = ({
  isOpen,
  theme,
  autoOutdentSublists = true,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<'all' | ShortcutCategory>('all');
  const inputRef = useRef<HTMLInputElement>(null);

  const isApple = useMemo(() => isApplePlatform(), []);

  useEffect(() => {
    if (!isOpen) return;
    setQuery('');
    setActiveCategory('all');
    const timer = setTimeout(() => {
      inputRef.current?.focus();
    }, 10);
    return () => clearTimeout(timer);
  }, [isOpen]);

  const filteredShortcuts = useMemo(() => {
    const byQuery = filterShortcutEntries(query, KEYBOARD_SHORTCUTS, isApple);
    if (activeCategory === 'all') return byQuery;
    return byQuery.filter((entry) => entry.category === activeCategory);
  }, [query, activeCategory, isApple]);

  const groupedSections = useMemo(() => {
    return SHORTCUT_CATEGORY_META.map((cat) => ({
      ...cat,
      items: filteredShortcuts.filter((item) => item.category === cat.id),
    })).filter((group) => group.items.length > 0);
  }, [filteredShortcuts]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[calc(2.5rem+var(--safe-area-top,0px))] pb-[calc(1rem+var(--safe-area-bottom,0px)+var(--app-keyboard-offset-bottom,0px))] px-safe sm:px-4 bg-black/65 select-none"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard Shortcuts Reference"
    >
      <div
        className="w-full max-w-2xl border rounded-[2px] overflow-hidden flex flex-col max-h-[calc(100dvh-4rem-var(--safe-area-top,0px)-var(--safe-area-bottom,0px)-var(--app-keyboard-offset-bottom,0px))]"
        style={{
          backgroundColor: theme.bgSurface,
          borderColor: theme.border,
          color: theme.textPrimary,
        }}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            onClose();
          }
        }}
      >
        {/* Header / Search Row */}
        <div
          className="flex items-center gap-2 px-3 h-11 border-b shrink-0"
          style={{ borderColor: theme.border, backgroundColor: theme.bgCanvas }}
        >
          <Keyboard size={15} style={{ color: theme.accent }} className="shrink-0" />
          <div className="flex-1 flex items-center gap-2 min-w-0">
            <Search size={13} style={{ color: theme.textSecondary }} className="shrink-0" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter shortcuts, headings, lists, or keys..."
              aria-label="Filter keyboard shortcuts"
              className="flex-1 min-w-0 bg-transparent outline-none text-xs"
              style={{ color: theme.textPrimary }}
            />
          </div>
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              className="p-1.5 opacity-65 hover:opacity-100 cursor-pointer"
              aria-label="Clear filter"
            >
              <X size={14} />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-2 py-1 rounded-[2px] text-[10px] font-medium hover:brightness-110 transition-all cursor-pointer"
            style={{ backgroundColor: theme.bgSurfaceContainer, color: theme.textSecondary }}
          >
            Esc
          </button>
        </div>

        {/* Category Filter Bar */}
        <div
          className="px-3 py-2 border-b flex items-center gap-1 overflow-x-auto no-scrollbar shrink-0"
          style={{ borderColor: theme.border, backgroundColor: theme.bgSurface }}
        >
          <button
            type="button"
            onClick={() => setActiveCategory('all')}
            className="px-2.5 py-1 rounded-[2px] text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            style={{
              backgroundColor: activeCategory === 'all' ? theme.accentTonal : 'transparent',
              color: activeCategory === 'all' ? theme.accent : theme.textSecondary,
            }}
          >
            All ({KEYBOARD_SHORTCUTS.length})
          </button>
          {SHORTCUT_CATEGORY_META.map((cat) => {
            const isSelected = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategory(cat.id)}
                className="px-2.5 py-1 rounded-[2px] text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
                style={{
                  backgroundColor: isSelected ? theme.accentTonal : 'transparent',
                  color: isSelected ? theme.accent : theme.textSecondary,
                }}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        {/* Shortcut Rows */}
        <div className="overflow-y-auto flex-1">
          {groupedSections.length === 0 ? (
            <div className="px-4 py-10 text-center text-xs space-y-2">
              <p style={{ color: theme.textSecondary }}>
                No shortcuts matched &ldquo;{query}&rdquo;.
              </p>
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setActiveCategory('all');
                  inputRef.current?.focus();
                }}
                className="px-3 py-1.5 rounded-[2px] text-[11px] font-semibold cursor-pointer hover:brightness-110 transition-all"
                style={{ backgroundColor: theme.bgSurfaceContainer, color: theme.accent }}
              >
                Show All Shortcuts
              </button>
            </div>
          ) : (
            groupedSections.map((group) => (
              <section key={group.id}>
                <div
                  className="px-4 py-1.5 text-[11px] font-semibold border-b flex items-center justify-between gap-2"
                  style={{
                    backgroundColor: theme.bgSurfaceContainer,
                    borderColor: theme.border,
                    color: theme.textSecondary,
                  }}
                >
                  <span>{group.label}</span>
                  <span className="tabular-nums text-[10px] opacity-75">{group.items.length}</span>
                </div>
                <div className="divide-y" style={{ borderColor: theme.border }}>
                  {group.items.map((item) => (
                    <div
                      key={item.id}
                      className="px-4 py-2.5 min-h-[42px] flex items-center justify-between gap-4"
                    >
                      <div className="min-w-0 flex-1">
                        <div
                          className="text-xs font-semibold truncate"
                          style={{ color: theme.textPrimary }}
                        >
                          {item.label}
                        </div>
                        <div
                          className="text-[11px] truncate opacity-80"
                          style={{ color: theme.textSecondary }}
                        >
                          {item.description}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
                        {item.chords.map((chord, chordIdx) => {
                          const keycaps = formatChordKeycaps(chord, isApple);
                          return (
                            <React.Fragment key={chord}>
                              {chordIdx > 0 && (
                                <span
                                  className="text-[10px] opacity-60 px-0.5"
                                  style={{ color: theme.textSecondary }}
                                >
                                  /
                                </span>
                              )}
                              <span className="inline-flex items-center gap-0.5">
                                {keycaps.map((cap, capIdx) => (
                                  <React.Fragment key={`${chord}-${cap}-${capIdx}`}>
                                    {!isApple && capIdx > 0 && (
                                      <span
                                        className="text-[10px] opacity-55"
                                        style={{ color: theme.textSecondary }}
                                      >
                                        +
                                      </span>
                                    )}
                                    <kbd
                                      className="px-1.5 py-0.5 rounded-[2px] border font-mono tabular-nums text-[11px] leading-none"
                                      style={{
                                        backgroundColor: theme.bgSurfaceContainer,
                                        borderColor: theme.border,
                                        color: theme.textPrimary,
                                      }}
                                    >
                                      {cap}
                                    </kbd>
                                  </React.Fragment>
                                ))}
                              </span>
                            </React.Fragment>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ))
          )}
        </div>

        {/* Footer Metadata */}
        <div
          className="px-4 py-2 border-t text-[11px] flex items-center justify-between gap-3 shrink-0"
          style={{
            borderColor: theme.border,
            backgroundColor: theme.bgCanvas,
            color: theme.textSecondary,
          }}
        >
          <span className="truncate">
            Auto-Indent/Outdent Sublists: {autoOutdentSublists ? 'Enabled' : 'Off (Single Line)'}
            <span aria-hidden="true"> · </span>
            Change in Settings &rarr; Appearance
          </span>
          <span className="tabular-nums shrink-0">{filteredShortcuts.length} shortcuts</span>
        </div>
      </div>
    </div>
  );
};
