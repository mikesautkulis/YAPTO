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
} from 'lucide-react';
import { AppSettings, AppTab, NoteFile, ThemeDefinition } from '../types';
import { formatNoteRelativePath, isTodoOrDoneNote } from '../utils/filePaths';

interface QuickSwitcherModalProps {
  isOpen: boolean;
  notes: NoteFile[];
  openTabIds: string[];
  activeNoteId: string;
  settings: AppSettings;
  theme: ThemeDefinition;
  onSelectNote: (noteId: string) => void;
  onSelectTab: (tab: AppTab) => void;
  onClose: () => void;
}

interface SwitcherItem {
  id: string;
  kind: 'note' | 'hub';
  title: string;
  subtitle: string;
  meta: string;
  isOpenTab?: boolean;
  isActive?: boolean;
  icon: 'todo' | 'done' | 'daily' | 'note' | 'files' | 'settings';
  noteId?: string;
  tab?: AppTab;
}

export const QuickSwitcherModal: React.FC<QuickSwitcherModalProps> = ({
  isOpen,
  notes,
  openTabIds,
  activeNoteId,
  settings,
  theme,
  onSelectNote,
  onSelectTab,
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

  const items = useMemo<SwitcherItem[]>(() => {
    const q = query.trim().toLowerCase();
    const openSet = new Set(openTabIds);
    const openOrder = new Map<string, number>();
    openTabIds.forEach((id, idx) => openOrder.set(id, idx));

    const noteItems: SwitcherItem[] = notes
      .filter((note) => {
        if (!q) return true;
        const rel = formatNoteRelativePath(note.path, note.name).toLowerCase();
        return rel.includes(q) || note.name.toLowerCase().includes(q);
      })
      .sort((a, b) => {
        const aOpen = openSet.has(a.id);
        const bOpen = openSet.has(b.id);
        if (aOpen !== bOpen) return aOpen ? -1 : 1;
        if (aOpen && bOpen) {
          return (openOrder.get(a.id) ?? 0) - (openOrder.get(b.id) ?? 0);
        }
        return b.modifiedAt - a.modifiedAt;
      })
      .map((note) => {
        const rel = formatNoteRelativePath(note.path, note.name);
        const lineCount = note.content ? note.content.split('\n').length : 0;
        const lowerName = note.name.toLowerCase();
        const isTodo = lowerName === 'todo.txt' || Boolean(note.isTodo);
        const isDone = lowerName === 'done.txt';
        const isDaily =
          Boolean(note.isQuickNote) ||
          lowerName.includes('daily-notes') ||
          lowerName === settings.dailyNotesFileName.toLowerCase();

        return {
          id: `note:${note.id}`,
          kind: 'note',
          title: note.name,
          subtitle: rel === note.name ? '/' : rel,
          meta: `${lineCount}L${isTodoOrDoneNote(note, settings) ? ' · txt' : ' · md'}`,
          isOpenTab: openSet.has(note.id),
          isActive: note.id === activeNoteId,
          icon: isTodo ? 'todo' : isDone ? 'done' : isDaily ? 'daily' : 'note',
          noteId: note.id,
        };
      });

    const rawHubs: SwitcherItem[] = [
      {
        id: 'hub:files',
        kind: 'hub',
        title: 'Notebook / Files',
        subtitle: 'Workspace index & folder manager',
        meta: `${notes.length} files`,
        icon: 'files',
        tab: 'files',
      },
      {
        id: 'hub:settings',
        kind: 'hub',
        title: 'Settings',
        subtitle: 'Preferences, themes, storage & sync',
        meta: 'config',
        icon: 'settings',
        tab: 'settings',
      },
    ];
    const hubItems: SwitcherItem[] = rawHubs.filter((hub) => {
      if (!q) return true;
      return hub.title.toLowerCase().includes(q) || hub.subtitle.toLowerCase().includes(q);
    });

    return [...noteItems, ...hubItems];
  }, [notes, openTabIds, activeNoteId, query, settings]);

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

  const activateItem = (item: SwitcherItem | undefined) => {
    if (!item) return;
    if (item.kind === 'note' && item.noteId) {
      onSelectNote(item.noteId);
    } else if (item.kind === 'hub' && item.tab) {
      onSelectTab(item.tab);
    }
    onClose();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (items.length > 0) {
        setSelectedIndex((prev) => (prev + 1) % items.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (items.length > 0) {
        setSelectedIndex((prev) => (prev - 1 + items.length) % items.length);
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      activateItem(items[selectedIndex] || items[0]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  const renderIcon = (icon: SwitcherItem['icon'], isActive?: boolean) => {
    const color = isActive ? theme.accent : theme.textSecondary;
    switch (icon) {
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
      default:
        return <FileText size={14} style={{ color }} className="shrink-0" />;
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[10vh] px-3 sm:px-4 bg-black/65 select-none"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Fast Switcher"
    >
      <div
        className="w-full max-w-lg border rounded-[2px] overflow-hidden flex flex-col max-h-[70vh]"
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
          <Search size={15} style={{ color: theme.accent }} className="shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Jump to file, open tab, or view..."
            aria-label="Jump to file or view"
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
              className="p-1 opacity-65 hover:opacity-100 cursor-pointer"
              aria-label="Clear filter"
            >
              <X size={14} />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-1.5 py-0.5 rounded-[2px] text-[10px] font-medium hover:brightness-110 transition-all cursor-pointer"
            style={{ backgroundColor: theme.bgSurfaceContainer, color: theme.textSecondary }}
          >
            Esc
          </button>
        </div>

        {/* Results List */}
        <div ref={listRef} className="overflow-y-auto divide-y flex-1" style={{ borderColor: theme.border }}>
          {items.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs" style={{ color: theme.textSecondary }}>
              No matching files
            </div>
          ) : (
            items.map((item, idx) => {
              const isHighlighted = idx === selectedIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-switcher-index={idx}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => activateItem(item)}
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
                            color: isHighlighted || item.isActive ? theme.accent : theme.textPrimary,
                          }}
                        >
                          {item.title}
                        </span>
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
                    {isHighlighted && <CornerDownLeft size={12} style={{ color: theme.accent }} />}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
