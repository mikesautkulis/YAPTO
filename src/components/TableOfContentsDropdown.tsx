import React, { useEffect, useMemo, useState } from 'react';
import { ListTree, X, ChevronRight, Hash, Search, CornerDownRight, Trash2 } from 'lucide-react';
import { AppSettings, ThemeDefinition } from '../types';
import { findEmptyDailySections } from '../utils/dailyNotes';

export interface TocHeadingItem {
  level: number;
  text: string;
  lineIndex: number;
}

interface TableOfContentsDropdownProps {
  content: string;
  theme: ThemeDefinition;
  isOpen: boolean;
  onClose: () => void;
  onSelectHeading: (item: TocHeadingItem) => void;
  topClassName?: string;
  isDailyNotes?: boolean;
  settings?: AppSettings;
  pendingRolloverCount?: number;
  onOpenRollover?: () => void;
  onPurgeEmptyDays?: () => void;
}

export const TableOfContentsDropdown: React.FC<TableOfContentsDropdownProps> = ({
  content,
  theme,
  isOpen,
  onClose,
  onSelectHeading,
  topClassName = 'top-11',
  isDailyNotes = false,
  settings,
  pendingRolloverCount = 0,
  onOpenRollover,
  onPurgeEmptyDays,
}) => {
  const [filterQuery, setFilterQuery] = useState('');
  const [isConfirmingPurge, setIsConfirmingPurge] = useState(false);

  // Extract Markdown headings: lines starting with 1 to 6 '#'
  const headings = useMemo<TocHeadingItem[]>(() => {
    if (!isOpen || !content) return [];
    const lines = content.split('\n');
    const items: TocHeadingItem[] = [];

    lines.forEach((line, index) => {
      const match = line.match(/^(#{1,6})\s+(.+)$/);
      if (match) {
        const cleanText = match[2]
          .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, '')
          .replace(/<[^>]+>/g, '')
          .replace(/\s+/g, ' ')
          .trim();
        if (cleanText) {
          items.push({
            level: match[1].length,
            text: cleanText,
            lineIndex: index,
          });
        }
      }
    });

    return items;
  }, [isOpen, content]);

  const emptyDailySections = useMemo(() => {
    if (!isOpen || !isDailyNotes || !settings || !content) return [];
    return findEmptyDailySections(content, settings);
  }, [isOpen, isDailyNotes, settings, content]);

  useEffect(() => {
    if (!isOpen || emptyDailySections.length === 0) {
      setIsConfirmingPurge(false);
    }
  }, [isOpen, emptyDailySections.length]);

  const filteredHeadings = useMemo(() => {
    if (!filterQuery.trim()) return headings;
    const q = filterQuery.toLowerCase();
    return headings.filter((h) => h.text.toLowerCase().includes(q));
  }, [headings, filterQuery]);

  if (!isOpen) return null;

  const showRolloverAction = Boolean(isDailyNotes && onOpenRollover && pendingRolloverCount > 0);
  const showPurgeAction = Boolean(
    isDailyNotes && onPurgeEmptyDays && emptyDailySections.length > 0
  );

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 z-40 bg-black/40 backdrop-blur-2xs animate-in fade-in duration-100"
        onClick={onClose}
      />

      {/* Dropdown Sheet / Card positioned below top bar */}
      <div
        className={`fixed ${topClassName} left-3 right-3 sm:left-12 sm:right-auto sm:w-96 z-50 rounded-2xl shadow-2xl border animate-in fade-in slide-in-from-top-2 duration-150 overflow-hidden flex flex-col max-h-[80vh]`}
        style={{
          backgroundColor: theme.bgSurface,
          borderColor: theme.border,
          color: theme.textPrimary,
        }}
      >
        {/* Header */}
        <div
          className="px-4 py-3 border-b flex items-center justify-between shrink-0 select-none"
          style={{ borderColor: theme.border, backgroundColor: theme.bgSurfaceContainer }}
        >
          <div className="flex items-center gap-2">
            <ListTree size={16} style={{ color: theme.accent }} />
            <span className="text-xs font-bold">Table of Contents</span>
            <span
              className="text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded-full"
              style={{ backgroundColor: theme.accentTonal, color: theme.accent }}
            >
              {headings.length}
            </span>
          </div>

          <button
            onClick={onClose}
            className="p-1 rounded-lg opacity-70 hover:opacity-100 transition-colors cursor-pointer"
            title="Close Table of Contents"
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        {/* Daily Notes Action Strip (Roll Over Tasks & Purge Empty Days) */}
        {(showRolloverAction || showPurgeAction) && (
          <div className="p-2 border-b shrink-0 space-y-1.5" style={{ borderColor: theme.border }}>
            {isConfirmingPurge && showPurgeAction ? (
              <div className="px-2 py-1.5 space-y-2.5 animate-in fade-in duration-150">
                <div className="flex items-start gap-2">
                  <Trash2 size={15} className="text-red-500 shrink-0 mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold leading-snug">
                      Purge {emptyDailySections.length} empty{' '}
                      {emptyDailySections.length === 1 ? 'day' : 'days'}?
                    </p>
                    <p className="text-[11px] opacity-70 mt-0.5 leading-snug">
                      Today&apos;s entry and days with notes or tasks stay untouched.
                    </p>
                  </div>
                </div>

                <div
                  className="max-h-24 overflow-y-auto px-2.5 py-1.5 rounded-lg border text-[11px] font-mono tabular-nums space-y-0.5"
                  style={{
                    borderColor: theme.border,
                    backgroundColor: theme.bgCanvas,
                    color: theme.textSecondary,
                  }}
                >
                  {emptyDailySections.map((sec) => (
                    <div key={`${sec.startLineIndex}-${sec.headingTitle}`} className="truncate">
                      {sec.headingTitle}
                    </div>
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsConfirmingPurge(false)}
                    className="flex-1 min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer whitespace-nowrap"
                    style={{ borderColor: theme.border, color: theme.textPrimary }}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsConfirmingPurge(false);
                      onPurgeEmptyDays?.();
                      onClose();
                    }}
                    className="flex-1 min-h-[40px] px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Trash2 size={13} className="shrink-0" />
                    <span>
                      Purge {emptyDailySections.length}{' '}
                      {emptyDailySections.length === 1 ? 'Day' : 'Days'}
                    </span>
                  </button>
                </div>
              </div>
            ) : (
              <>
                {showRolloverAction && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenRollover?.();
                    }}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-xs font-semibold transition-colors hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                    style={{
                      backgroundColor: theme.accentTonal,
                      color: theme.textPrimary,
                    }}
                  >
                    <span className="flex items-center gap-2 whitespace-nowrap shrink-0">
                      <CornerDownRight size={15} style={{ color: theme.accent }} />
                      <span>Roll Over Tasks</span>
                    </span>

                    <span className="flex items-center gap-1.5 text-[11px] font-mono tabular-nums whitespace-nowrap shrink-0">
                      <span style={{ color: theme.accent }}>{pendingRolloverCount} pending</span>
                      <ChevronRight size={14} className="opacity-60" />
                    </span>
                  </button>
                )}

                {showPurgeAction && (
                  <button
                    type="button"
                    onClick={() => setIsConfirmingPurge(true)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-xs font-semibold transition-colors hover:bg-red-500/10 cursor-pointer border"
                    style={{
                      borderColor: theme.border,
                      backgroundColor: theme.bgSurfaceContainer,
                      color: theme.textPrimary,
                    }}
                  >
                    <span className="flex items-center gap-2 whitespace-nowrap shrink-0">
                      <Trash2 size={15} className="text-red-500" />
                      <span>Purge Empty Days</span>
                    </span>

                    <span className="flex items-center gap-1.5 text-[11px] font-mono tabular-nums whitespace-nowrap shrink-0">
                      <span className="text-red-500 font-semibold">
                        {emptyDailySections.length} empty
                      </span>
                      <ChevronRight size={14} className="opacity-60" />
                    </span>
                  </button>
                )}
              </>
            )}
          </div>
        )}

        {/* Filter input if there are more than 4 headings */}
        {headings.length > 4 && (
          <div className="p-2 border-b shrink-0" style={{ borderColor: theme.border }}>
            <div
              className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl border text-xs"
              style={{ backgroundColor: theme.bgCanvas, borderColor: theme.border }}
            >
              <Search size={13} className="opacity-60 shrink-0" />
              <input
                type="text"
                value={filterQuery}
                onChange={(e) => setFilterQuery(e.target.value)}
                placeholder="Filter headings..."
                className="w-full bg-transparent outline-none text-xs"
                autoFocus
              />
              {filterQuery && (
                <button
                  onClick={() => setFilterQuery('')}
                  className="text-[11px] opacity-60 hover:opacity-100"
                >
                  ✕
                </button>
              )}
            </div>
          </div>
        )}

        {/* Headings List */}
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {headings.length === 0 ? (
            <div className="py-8 px-4 text-center select-none">
              <Hash size={24} className="mx-auto mb-2 opacity-30" />
              <p className="text-xs font-medium opacity-80">No headings in document</p>
              <p className="text-[11px] opacity-50 mt-1 max-w-xs mx-auto">
                Add Markdown headings (<code className="font-mono"># Title</code>,{' '}
                <code className="font-mono">## Section</code>) to generate an outline.
              </p>
            </div>
          ) : filteredHeadings.length === 0 ? (
            <div className="py-6 text-center text-xs opacity-60">
              No headings match &quot;{filterQuery}&quot;
            </div>
          ) : (
            filteredHeadings.map((h, i) => {
              const indentLevel = Math.max(0, h.level - 1);
              return (
                <button
                  key={`${h.lineIndex}-${i}`}
                  onClick={() => {
                    onSelectHeading(h);
                    onClose();
                  }}
                  className="w-full text-left px-3 py-2 rounded-xl text-xs flex items-center justify-between transition-all hover:bg-black/5 dark:hover:bg-white/5 group cursor-pointer"
                  style={{
                    paddingLeft: `${12 + indentLevel * 14}px`,
                  }}
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <span
                      className="text-[10px] font-mono font-bold shrink-0 px-1 py-0.5 rounded opacity-70 group-hover:opacity-100"
                      style={{
                        backgroundColor: h.level === 1 ? theme.accentTonal : 'transparent',
                        color: h.level === 1 ? theme.accent : theme.textSecondary,
                        border: h.level > 1 ? `1px solid ${theme.border}` : 'none',
                      }}
                    >
                      H{h.level}
                    </span>
                    <span
                      className={`truncate ${
                        h.level === 1
                          ? 'font-bold'
                          : h.level === 2
                            ? 'font-semibold'
                            : 'font-normal'
                      }`}
                    >
                      {h.text}
                    </span>
                  </div>

                  <ChevronRight
                    size={14}
                    className="opacity-0 group-hover:opacity-60 shrink-0 transition-opacity ml-1"
                  />
                </button>
              );
            })
          )}
        </div>
      </div>
    </>
  );
};
