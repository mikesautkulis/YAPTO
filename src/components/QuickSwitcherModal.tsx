import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  FileText,
  CheckSquare,
  Calendar,
  History,
  Folder,
  Settings,
  X,
  CornerDownLeft,
  Terminal,
  Plus,
  RefreshCw,
  LayoutTemplate,
  Clock,
  Keyboard,
  Sun,
  Bookmark,
} from 'lucide-react';
import { AppSettings, AppTab, NoteFile, ThemeDefinition } from '../types';
import {
  searchWorkspaceNotes,
  SearchIconKind,
  TextHighlightRange,
  WorkspaceCommandId,
  WorkspaceContentMatch,
  WorkspaceFileResult,
  WorkspaceSearchCommand,
} from '../utils/workspaceSearch';

interface QuickSwitcherModalProps {
  isOpen: boolean;
  notes: NoteFile[];
  openTabIds: string[];
  activeNoteId: string;
  settings: AppSettings;
  theme: ThemeDefinition;
  onSelectNote: (noteId: string) => void;
  onSelectNoteAtLine?: (noteId: string, lineIndex: number) => void;
  onSelectTab: (tab: AppTab) => void;
  onOpenQuickAdd?: () => void;
  onCreateNewNote?: () => void;
  onTriggerSync?: () => void;
  onOpenTemplates?: () => void;
  onOpenVersionHistory?: () => void;
  onOpenKeyboardShortcuts?: () => void;
  onClose: () => void;
}

type FlatSwitcherEntry =
  | { type: 'file'; data: WorkspaceFileResult }
  | { type: 'content'; data: WorkspaceContentMatch }
  | { type: 'command'; data: WorkspaceSearchCommand };

export const QuickSwitcherModal: React.FC<QuickSwitcherModalProps> = ({
  isOpen,
  notes,
  openTabIds,
  activeNoteId,
  settings,
  theme,
  onSelectNote,
  onSelectNoteAtLine,
  onSelectTab,
  onOpenQuickAdd,
  onCreateNewNote,
  onTriggerSync,
  onOpenTemplates,
  onOpenVersionHistory,
  onOpenKeyboardShortcuts,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setQuery('');
    setSelectedIndex(0);
    const timer = setTimeout(() => {
      inputRef.current?.focus();
    }, 10);
    return () => clearTimeout(timer);
  }, [isOpen]);

  const searchResult = useMemo(
    () => searchWorkspaceNotes(notes, query, openTabIds, activeNoteId, settings),
    [notes, query, openTabIds, activeNoteId, settings]
  );

  const flatEntries = useMemo<FlatSwitcherEntry[]>(() => {
    if (searchResult.mode === 'command') {
      return searchResult.commands.map((cmd) => ({ type: 'command', data: cmd }));
    }
    const files: FlatSwitcherEntry[] = searchResult.fileItems.map((item) => ({
      type: 'file',
      data: item,
    }));
    const matches: FlatSwitcherEntry[] = searchResult.contentMatches.map((match) => ({
      type: 'content',
      data: match,
    }));
    return [...files, ...matches];
  }, [searchResult]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    if (!isOpen || !listRef.current) return;
    const row = listRef.current.querySelector(
      `[data-switcher-index="${selectedIndex}"]`
    ) as HTMLElement | null;
    row?.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex, isOpen]);

  if (!isOpen) return null;

  const runCommand = (commandId: WorkspaceCommandId) => {
    switch (commandId) {
      case 'today':
        onSelectTab('today');
        break;
      case 'quick-add':
        onOpenQuickAdd?.();
        break;
      case 'daily-notes':
        onSelectTab('daily-notes');
        break;
      case 'todo':
        onSelectTab('todo');
        break;
      case 'done':
        onSelectTab('done');
        break;
      case 'files':
        onSelectTab('files');
        break;
      case 'settings':
        onSelectTab('settings');
        break;
      case 'new-note':
        onCreateNewNote?.();
        break;
      case 'templates':
        onOpenTemplates?.();
        break;
      case 'version-history':
        onOpenVersionHistory?.();
        break;
      case 'keyboard-shortcuts':
        onOpenKeyboardShortcuts?.();
        break;
      case 'sync':
        onTriggerSync?.();
        break;
    }
  };

  const activateEntry = (entry: FlatSwitcherEntry | undefined) => {
    if (!entry) return;
    if (entry.type === 'file') {
      if (entry.data.kind === 'note' && entry.data.noteId) {
        onSelectNote(entry.data.noteId);
      } else if (entry.data.kind === 'hub' && entry.data.tab) {
        onSelectTab(entry.data.tab);
      }
    } else if (entry.type === 'content') {
      if (onSelectNoteAtLine) {
        onSelectNoteAtLine(entry.data.noteId, entry.data.lineIndex);
      } else {
        onSelectNote(entry.data.noteId);
      }
    } else if (entry.type === 'command') {
      runCommand(entry.data.commandId);
    }
    onClose();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (flatEntries.length > 0) {
        setSelectedIndex((prev) => (prev + 1) % flatEntries.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (flatEntries.length > 0) {
        setSelectedIndex((prev) => (prev - 1 + flatEntries.length) % flatEntries.length);
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      activateEntry(flatEntries[selectedIndex] || flatEntries[0]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  const renderIcon = (icon: SearchIconKind, isActive?: boolean) => {
    const color = isActive ? theme.accent : theme.textSecondary;
    switch (icon) {
      case 'today':
        return <Sun size={14} style={{ color }} className="shrink-0" />;
      case 'todo':
        return <CheckSquare size={14} style={{ color }} className="shrink-0" />;
      case 'done':
        return <History size={14} style={{ color }} className="shrink-0" />;
      case 'daily':
        return <Calendar size={14} style={{ color }} className="shrink-0" />;
      case 'files':
        return <Folder size={14} style={{ color }} className="shrink-0" />;
      case 'settings':
        return <Settings size={14} style={{ color }} className="shrink-0" />;
      case 'quick-add':
        return <Plus size={14} style={{ color }} className="shrink-0" />;
      case 'new-note':
        return <FileText size={14} style={{ color }} className="shrink-0" />;
      case 'templates':
        return <LayoutTemplate size={14} style={{ color }} className="shrink-0" />;
      case 'version-history':
        return <Clock size={14} style={{ color }} className="shrink-0" />;
      case 'keyboard':
        return <Keyboard size={14} style={{ color }} className="shrink-0" />;
      case 'sync':
        return <RefreshCw size={14} style={{ color }} className="shrink-0" />;
      default:
        return <FileText size={14} style={{ color }} className="shrink-0" />;
    }
  };

  const renderHighlightedSnippet = (snippet: string, ranges: TextHighlightRange[]) => {
    if (ranges.length === 0) return snippet;
    const parts: React.ReactNode[] = [];
    let cursor = 0;
    ranges.forEach((r, idx) => {
      if (r.start > cursor) {
        parts.push(<span key={`t-${idx}`}>{snippet.slice(cursor, r.start)}</span>);
      }
      parts.push(
        <mark
          key={`m-${idx}`}
          className="px-0.5 rounded-[2px] font-semibold"
          style={{
            backgroundColor: theme.accentTonal,
            color: theme.accent,
          }}
        >
          {snippet.slice(r.start, r.end)}
        </mark>
      );
      cursor = r.end;
    });
    if (cursor < snippet.length) {
      parts.push(<span key="tail">{snippet.slice(cursor)}</span>);
    }
    return parts;
  };

  const fileCount = searchResult.fileItems.length;
  const contentCount = searchResult.contentMatches.length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[calc(2.5rem+var(--safe-area-top,0px))] pb-[calc(1rem+var(--safe-area-bottom,0px)+var(--app-keyboard-offset-bottom,0px))] px-safe sm:px-4 bg-black/65 select-none"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Fast Switcher and Global Search"
    >
      <div
        className="w-full max-w-xl border rounded-[2px] overflow-hidden flex flex-col max-h-[calc(100dvh-4rem-var(--safe-area-top,0px)-var(--safe-area-bottom,0px)-var(--app-keyboard-offset-bottom,0px))]"
        style={{
          backgroundColor: theme.bgSurface,
          borderColor: theme.border,
          color: theme.textPrimary,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Filter Input Row */}
        <div
          className="flex items-center gap-2 px-3 h-11 border-b shrink-0"
          style={{ borderColor: theme.border, backgroundColor: theme.bgCanvas }}
        >
          {searchResult.mode === 'command' ? (
            <Terminal size={15} style={{ color: theme.accent }} className="shrink-0" />
          ) : (
            <Search size={15} style={{ color: theme.accent }} className="shrink-0" />
          )}
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Search files or note text... (> for commands)"
            aria-label="Search files, note contents, or commands"
            className="flex-1 min-w-0 bg-transparent outline-none text-xs"
            style={{ color: theme.textPrimary }}
          />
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

        {/* Search Operator Helper Strip */}
        {searchResult.mode !== 'command' && (
          <div
            className="flex items-center gap-1.5 px-3 py-1.5 border-b overflow-x-auto no-scrollbar shrink-0"
            style={{ borderColor: theme.border, backgroundColor: theme.bgSurfaceContainer }}
          >
            <span
              className="text-[10px] uppercase tracking-wider font-semibold shrink-0 opacity-70 mr-0.5"
              style={{ color: theme.textSecondary }}
            >
              Filters
            </span>
            {[
              { label: 'tag:', snippet: 'tag:', cursorOffset: 0, title: 'Filter by #tag' },
              {
                label: 'path:',
                snippet: 'path:',
                cursorOffset: 0,
                title: 'Filter by folder or path',
              },
              {
                label: 'heading:',
                snippet: 'heading:',
                cursorOffset: 0,
                title: 'Filter by Markdown heading',
              },
              { label: '"phrase"', snippet: '""', cursorOffset: -1, title: 'Exact quoted phrase' },
              { label: '-exclude', snippet: '-', cursorOffset: 0, title: 'Exclude matching notes' },
            ].map((chip) => (
              <button
                key={chip.label}
                type="button"
                title={chip.title}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  const prefix = query.length > 0 && !/\s$/.test(query) ? `${query} ` : query;
                  const next = `${prefix}${chip.snippet}`;
                  setQuery(next);
                  requestAnimationFrame(() => {
                    const el = inputRef.current;
                    if (!el) return;
                    el.focus();
                    const caret = next.length + chip.cursorOffset;
                    el.setSelectionRange(caret, caret);
                  });
                }}
                className="px-2 py-1 min-h-[28px] rounded-[2px] border text-[11px] font-editor-mono shrink-0 hover:brightness-110 transition-all cursor-pointer"
                style={{
                  backgroundColor: theme.bgCanvas,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                }}
              >
                {chip.label}
              </button>
            ))}
          </div>
        )}

        {/* Results List */}
        <div ref={listRef} className="overflow-y-auto flex-1">
          {flatEntries.length === 0 ? (
            <div
              className="px-4 py-8 text-center text-xs space-y-1"
              style={{ color: theme.textSecondary }}
            >
              <p>
                {searchResult.mode === 'command'
                  ? 'No matching commands'
                  : 'No matching files or note lines'}
              </p>
              <p className="text-[11px] opacity-70">
                Type words to search inside all Markdown &amp; todo files, or prefix with &gt; for
                commands.
              </p>
            </div>
          ) : searchResult.mode === 'command' ? (
            <div>
              <div
                className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider border-b"
                style={{
                  backgroundColor: theme.bgSurfaceContainer,
                  borderColor: theme.border,
                  color: theme.textSecondary,
                }}
              >
                Workspace Commands ({searchResult.commands.length})
              </div>
              <div className="divide-y" style={{ borderColor: theme.border }}>
                {searchResult.commands.map((cmd, idx) => {
                  const isHighlighted = idx === selectedIndex;
                  return (
                    <button
                      key={cmd.id}
                      type="button"
                      data-switcher-index={idx}
                      onMouseEnter={() => setSelectedIndex(idx)}
                      onClick={() => activateEntry({ type: 'command', data: cmd })}
                      className="w-full px-3 py-2.5 min-h-[44px] flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                      style={{
                        backgroundColor: isHighlighted ? theme.accentTonal : 'transparent',
                      }}
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        {renderIcon(cmd.icon, isHighlighted)}
                        <div className="min-w-0 flex-1">
                          <div
                            className="text-xs font-semibold truncate"
                            style={{ color: isHighlighted ? theme.accent : theme.textPrimary }}
                          >
                            {cmd.title}
                          </div>
                          <div
                            className="text-[11px] truncate opacity-75"
                            style={{ color: theme.textSecondary }}
                          >
                            {cmd.subtitle}
                          </div>
                        </div>
                      </div>
                      {isHighlighted && (
                        <CornerDownLeft size={12} style={{ color: theme.accent }} />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div>
              {fileCount > 0 && (
                <div>
                  {searchResult.mode === 'search' && (
                    <div
                      className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider border-b"
                      style={{
                        backgroundColor: theme.bgSurfaceContainer,
                        borderColor: theme.border,
                        color: theme.textSecondary,
                      }}
                    >
                      Files &amp; Views ({fileCount})
                    </div>
                  )}
                  <div className="divide-y" style={{ borderColor: theme.border }}>
                    {searchResult.fileItems.map((item, idx) => {
                      const isHighlighted = idx === selectedIndex;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          data-switcher-index={idx}
                          onMouseEnter={() => setSelectedIndex(idx)}
                          onClick={() => activateEntry({ type: 'file', data: item })}
                          className="w-full px-3 py-2.5 min-h-[44px] flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                          style={{
                            backgroundColor: isHighlighted ? theme.accentTonal : 'transparent',
                          }}
                        >
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            {renderIcon(item.icon, isHighlighted || item.isActive)}
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className="text-xs font-semibold truncate"
                                  style={{
                                    color:
                                      isHighlighted || item.isActive
                                        ? theme.accent
                                        : theme.textPrimary,
                                  }}
                                >
                                  {item.title}
                                </span>
                                {item.isPinned && (
                                  <Bookmark
                                    size={11}
                                    className="text-amber-400 fill-amber-400 shrink-0"
                                    aria-label="Pinned note"
                                  />
                                )}
                                {item.isOpenTab && (
                                  <span
                                    className="text-[10px] shrink-0"
                                    style={{ color: theme.accent }}
                                  >
                                    · open
                                  </span>
                                )}
                              </div>
                              <div
                                className="text-[11px] truncate opacity-70"
                                style={{ color: theme.textSecondary }}
                              >
                                {item.subtitle}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0 text-[11px] tabular-nums">
                            <span style={{ color: theme.textSecondary }}>{item.meta}</span>
                            {isHighlighted && (
                              <CornerDownLeft size={12} style={{ color: theme.accent }} />
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {contentCount > 0 && (
                <div>
                  <div
                    className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider border-y flex items-center justify-between"
                    style={{
                      backgroundColor: theme.bgSurfaceContainer,
                      borderColor: theme.border,
                      color: theme.textSecondary,
                    }}
                  >
                    <span>Content Matches</span>
                    <span>
                      {searchResult.totalContentMatches > contentCount
                        ? `${contentCount} of ${searchResult.totalContentMatches}`
                        : contentCount}
                    </span>
                  </div>
                  <div className="divide-y" style={{ borderColor: theme.border }}>
                    {searchResult.contentMatches.map((match, matchIdx) => {
                      const flatIdx = fileCount + matchIdx;
                      const isHighlighted = flatIdx === selectedIndex;
                      return (
                        <button
                          key={match.id}
                          type="button"
                          data-switcher-index={flatIdx}
                          onMouseEnter={() => setSelectedIndex(flatIdx)}
                          onClick={() => activateEntry({ type: 'content', data: match })}
                          className="w-full px-3 py-2.5 min-h-[44px] flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                          style={{
                            backgroundColor: isHighlighted ? theme.accentTonal : 'transparent',
                          }}
                        >
                          <div className="flex items-start gap-2.5 min-w-0 flex-1">
                            <div className="mt-0.5">{renderIcon(match.icon, isHighlighted)}</div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className="text-xs font-semibold truncate"
                                  style={{
                                    color: isHighlighted ? theme.accent : theme.textPrimary,
                                  }}
                                >
                                  {match.noteName}
                                </span>
                                <span
                                  className="text-[10px] font-editor-mono tabular-nums px-1 py-0.2 rounded-[2px] shrink-0"
                                  style={{
                                    backgroundColor: theme.bgSurfaceContainer,
                                    color: theme.accent,
                                  }}
                                >
                                  L{match.lineNumber}
                                </span>
                              </div>
                              <div
                                className="text-[11px] font-editor-mono truncate mt-0.5"
                                style={{ color: theme.textSecondary }}
                              >
                                {renderHighlightedSnippet(match.snippet, match.highlightRanges)}
                              </div>
                            </div>
                          </div>

                          {isHighlighted && (
                            <CornerDownLeft
                              size={12}
                              style={{ color: theme.accent }}
                              className="shrink-0"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
