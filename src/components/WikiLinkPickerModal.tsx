import React, { useState, useMemo, useRef, useEffect } from 'react';
import { Search, Link as LinkIcon, FileText, Plus, X } from 'lucide-react';
import { NoteFile, ThemeDefinition } from '../types';
import { computeRelativeMarkdownHref } from '../utils/wikiLinks';
import { normalizeFolderPath } from '../utils/filePaths';

interface WikiLinkPickerModalProps {
  isOpen: boolean;
  notes: NoteFile[];
  currentNote?: NoteFile;
  theme: ThemeDefinition;
  onSelect: (targetOrFormatted: string, alias?: string, isPreformatted?: boolean) => void;
  onClose: () => void;
}

export const WikiLinkPickerModal: React.FC<WikiLinkPickerModalProps> = ({
  isOpen,
  notes,
  currentNote,
  theme,
  onSelect,
  onClose,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [alias, setAlias] = useState('');
  const [linkSyntax, setLinkSyntax] = useState<'wiki' | 'markdown'>('wiki');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setSearchTerm('');
      setAlias('');
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [isOpen]);

  // Filter notes based on search query
  const filteredNotes = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return notes.slice(0, 20);
    return notes
      .filter((n) => n.name.toLowerCase().includes(q) || n.path.toLowerCase().includes(q))
      .slice(0, 20);
  }, [notes, searchTerm]);

  if (!isOpen) return null;

  const formatExistingNoteLink = (note: NoteFile): string => {
    const cleanTitle = note.name.replace(/\.md$/i, '');
    if (linkSyntax === 'markdown') {
      const relHref = computeRelativeMarkdownHref(currentNote?.path || '/', note);
      const label = alias.trim() || cleanTitle;
      return `[${label}](${relHref})`;
    }
    const baseTarget = note.name.toLowerCase().endsWith('.md') ? cleanTitle : note.name;
    return alias.trim() ? `[[${baseTarget}|${alias.trim()}]]` : `[[${baseTarget}]]`;
  };

  const formatCustomNoteLink = (rawTarget: string): string => {
    const clean = rawTarget.trim();
    if (linkSyntax === 'markdown') {
      const hasExt = /\.(md|markdown|mdown|mkd|txt)$/i.test(clean);
      const href = hasExt ? clean : `${clean}.md`;
      const encodedHref = href.includes(' ') ? href.replace(/ /g, '%20') : href;
      const defaultLabel =
        clean
          .split('/')
          .pop()
          ?.replace(/\.(md|txt)$/i, '') || clean;
      const label = alias.trim() || defaultLabel;
      return `[${label}](${encodedHref})`;
    }
    return alias.trim() ? `[[${clean}|${alias.trim()}]]` : `[[${clean}]]`;
  };

  const handleSelectNote = (note: NoteFile) => {
    onSelect(formatExistingNoteLink(note), undefined, true);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % Math.max(1, filteredNotes.length + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex(
        (prev) => (prev - 1 + (filteredNotes.length + 1)) % Math.max(1, filteredNotes.length + 1)
      );
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (selectedIndex < filteredNotes.length) {
        handleSelectNote(filteredNotes[selectedIndex]);
      } else if (searchTerm.trim()) {
        onSelect(formatCustomNoteLink(searchTerm), undefined, true);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center px-safe sm:px-4 pt-[calc(1rem+var(--safe-area-top,0px))] pb-[calc(1rem+var(--safe-area-bottom,0px)+var(--app-keyboard-offset-bottom,0px))] bg-black/60 animate-in fade-in select-none"
      onClick={onClose}
      onKeyDown={handleKeyDown}
    >
      <div
        className="w-full max-w-md rounded-[2px] border overflow-hidden flex flex-col max-h-[calc(100dvh-2rem-var(--safe-area-top,0px)-var(--safe-area-bottom,0px)-var(--app-keyboard-offset-bottom,0px))] animate-in zoom-in-95"
        style={{
          backgroundColor: theme.bgSurface,
          borderColor: theme.border,
          color: theme.textPrimary,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="p-4 border-b flex items-center justify-between gap-2"
          style={{ borderColor: theme.border }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <div
              className="p-2 rounded-[2px] flex items-center justify-center font-bold text-xs shrink-0"
              style={{
                backgroundColor: theme.accent + '20',
                color: theme.accent,
              }}
            >
              {linkSyntax === 'wiki' ? '[[ ]]' : '[ ]( )'}
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold leading-tight">Insert Note Link</h3>
              <p className="text-[11px] opacity-70 truncate" style={{ color: theme.textSecondary }}>
                Link to existing note or create a new reference
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-[2px] hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
            style={{ color: theme.textSecondary }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Syntax Selector, Search input & optional alias */}
        <div className="p-3 border-b space-y-2" style={{ borderColor: theme.border }}>
          <div
            className="grid grid-cols-2 p-1 rounded-[2px] border text-xs font-medium"
            style={{
              backgroundColor: theme.bgCanvas,
              borderColor: theme.border,
            }}
          >
            <button
              type="button"
              onClick={() => setLinkSyntax('wiki')}
              className="py-1.5 px-2.5 rounded-[2px] transition-colors cursor-pointer whitespace-nowrap"
              style={{
                backgroundColor: linkSyntax === 'wiki' ? theme.accentTonal : 'transparent',
                color: linkSyntax === 'wiki' ? theme.accent : theme.textSecondary,
                fontWeight: linkSyntax === 'wiki' ? 700 : 500,
              }}
            >
              Wiki-Link <span className="opacity-80">[[ ]]</span>
            </button>
            <button
              type="button"
              onClick={() => setLinkSyntax('markdown')}
              className="py-1.5 px-2.5 rounded-[2px] transition-colors cursor-pointer whitespace-nowrap"
              style={{
                backgroundColor: linkSyntax === 'markdown' ? theme.accentTonal : 'transparent',
                color: linkSyntax === 'markdown' ? theme.accent : theme.textSecondary,
                fontWeight: linkSyntax === 'markdown' ? 700 : 500,
              }}
            >
              Markdown <span className="opacity-80">[ ]( )</span>
            </button>
          </div>

          <div
            className="flex items-center gap-2 px-3 py-2 rounded-[2px] border text-xs"
            style={{
              backgroundColor: theme.bgCanvas,
              borderColor: theme.border,
            }}
          >
            <Search size={14} style={{ color: theme.textSecondary }} />
            <input
              ref={inputRef}
              type="text"
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setSelectedIndex(0);
              }}
              placeholder="Search note title or type custom link..."
              className="w-full bg-transparent outline-hidden font-medium"
              style={{ color: theme.textPrimary }}
            />
          </div>

          <div
            className="flex items-center gap-2 px-3 py-1.5 rounded-[2px] border text-xs"
            style={{
              backgroundColor: theme.bgCanvas,
              borderColor: theme.border,
            }}
          >
            <span
              className="text-[11px] font-semibold opacity-70 whitespace-nowrap"
              style={{ color: theme.textSecondary }}
            >
              Label (optional):
            </span>
            <input
              type="text"
              value={alias}
              onChange={(e) => setAlias(e.target.value)}
              placeholder="Custom display text (alias)"
              className="w-full bg-transparent outline-hidden font-medium text-xs"
              style={{ color: theme.textPrimary }}
            />
          </div>
        </div>

        {/* Note Candidates List */}
        <div className="flex-1 overflow-y-auto p-2 space-y-1 max-h-60 no-scrollbar">
          {filteredNotes.map((note, index) => {
            const isSelected = index === selectedIndex;
            const folderLabel = normalizeFolderPath(note.path);
            return (
              <div
                key={note.id}
                onClick={() => handleSelectNote(note)}
                onMouseEnter={() => setSelectedIndex(index)}
                className={`flex items-center justify-between gap-2 p-2.5 rounded-[2px] text-xs transition-colors cursor-pointer ${
                  isSelected ? '' : 'hover:bg-black/5 dark:hover:bg-white/5'
                }`}
                style={{
                  backgroundColor: isSelected ? theme.accent + '25' : 'transparent',
                  color: isSelected ? theme.accent : theme.textPrimary,
                }}
              >
                <div className="flex items-center gap-2 overflow-hidden min-w-0">
                  <FileText size={14} className="shrink-0" />
                  <span className="font-semibold truncate">{note.name}</span>
                  {folderLabel !== '/' && (
                    <span className="text-[10px] opacity-60 truncate">{folderLabel}</span>
                  )}
                </div>
                <span className="text-[11px] opacity-65 truncate max-w-[45%]">
                  {formatExistingNoteLink(note)}
                </span>
              </div>
            );
          })}

          {/* Option to create link to a non-existent note */}
          {searchTerm.trim() &&
            !notes.some((n) => n.name.toLowerCase() === searchTerm.trim().toLowerCase()) && (
              <div
                onClick={() => onSelect(formatCustomNoteLink(searchTerm), undefined, true)}
                onMouseEnter={() => setSelectedIndex(filteredNotes.length)}
                className={`flex items-center justify-between gap-2 p-2.5 rounded-[2px] text-xs transition-colors cursor-pointer border border-dashed ${
                  selectedIndex === filteredNotes.length
                    ? ''
                    : 'hover:bg-black/5 dark:hover:bg-white/5'
                }`}
                style={{
                  borderColor: theme.accent,
                  backgroundColor:
                    selectedIndex === filteredNotes.length ? theme.accent + '20' : 'transparent',
                  color: theme.accent,
                }}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Plus size={14} className="shrink-0" />
                  <span className="font-bold truncate">
                    Link to new note: &ldquo;{searchTerm.trim()}&rdquo;
                  </span>
                </div>
                <span className="text-[11px] truncate max-w-[45%]">
                  {formatCustomNoteLink(searchTerm)}
                </span>
              </div>
            )}
        </div>

        {/* Footer info */}
        <div
          className="p-3 border-t flex items-center justify-between text-[11px]"
          style={{
            borderColor: theme.border,
            backgroundColor: theme.bgSurfaceContainer || theme.bgCanvas,
            color: theme.textSecondary,
          }}
        >
          <span className="flex items-center gap-1 truncate">
            <LinkIcon size={12} className="shrink-0" />{' '}
            {linkSyntax === 'wiki' ? (
              <>
                Format: <code className="font-mono">[[Note Name]]</code> or{' '}
                <code className="font-mono">[[Target|Label]]</code>
              </>
            ) : (
              <>
                Format: <code className="font-mono">[Label](relative/path.md)</code>
              </>
            )}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="hover:underline cursor-pointer shrink-0 ml-2"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
};
