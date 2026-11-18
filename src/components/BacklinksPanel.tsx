import React, { useState, useMemo } from 'react';
import { Link2, ChevronDown, ChevronRight, FileText, CornerDownRight } from 'lucide-react';
import { NoteFile, ThemeDefinition, BacklinkItem } from '../types';
import { findBacklinks } from '../utils/wikiLinks';

interface BacklinksPanelProps {
  currentNote: NoteFile;
  allNotes: NoteFile[];
  theme: ThemeDefinition;
  onNavigateNote: (noteId: string) => void;
  onWikiLinkClick?: (target: string) => void;
  defaultExpanded?: boolean;
}

export const BacklinksPanel: React.FC<BacklinksPanelProps> = React.memo(
  ({ currentNote, allNotes, theme, onNavigateNote, defaultExpanded = false }) => {
    const [isExpanded, setIsExpanded] = useState(defaultExpanded);

    // Compute incoming backlinks reactively (backed by content-keyed link cache in wikiLinks.ts)
    const backlinks: BacklinkItem[] = useMemo(() => {
      return findBacklinks(currentNote, allNotes);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [currentNote.id, currentNote.name, currentNote.path, allNotes]);

    if (backlinks.length === 0) {
      return null;
    }

    return (
      <div
        className="border-t select-none transition-all flex flex-col shrink-0"
        style={{
          borderColor: theme.border,
          backgroundColor: theme.bgSurface,
        }}
      >
        {/* Collapsible Header */}
        <button
          type="button"
          onClick={() => setIsExpanded(!isExpanded)}
          className="w-full px-2.5 py-1.5 flex items-center justify-between text-left hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
          style={{ color: theme.textPrimary }}
          aria-expanded={isExpanded}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Link2 size={13} style={{ color: theme.accent }} />
            <span className="text-[11px] font-semibold tracking-wide">Linked Mentions</span>
            <span
              className="text-[11px] font-mono tabular-nums opacity-70 whitespace-nowrap"
              style={{ color: theme.textSecondary }}
            >
              · {backlinks.length} {backlinks.length === 1 ? 'mention' : 'mentions'}
            </span>
          </div>
          <div
            className="flex items-center gap-1 text-xs shrink-0"
            style={{ color: theme.textSecondary }}
          >
            <span className="text-[10px] font-medium hidden sm:inline">
              {isExpanded ? 'Collapse' : 'Expand'}
            </span>
            {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </div>
        </button>

        {/* Backlinks List */}
        {isExpanded && (
          <div
            className="px-2 pb-2 pt-1.5 space-y-1.5 max-h-56 overflow-y-auto no-scrollbar border-t"
            style={{ borderColor: theme.border + '66' }}
          >
            {backlinks.map((item, idx) => (
              <div
                key={`${item.sourceNoteId}-${item.lineIndex}-${idx}`}
                onClick={() => onNavigateNote(item.sourceNoteId)}
                className="p-2 rounded-lg border transition-colors cursor-pointer hover:bg-black/5 dark:hover:bg-white/5 group"
                style={{
                  borderColor: theme.border,
                  backgroundColor: theme.bgSurfaceContainer || theme.bgCanvas,
                }}
              >
                <div className="flex items-center justify-between mb-1 gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <FileText size={13} style={{ color: theme.accent }} className="shrink-0" />
                    <span
                      className="text-xs font-semibold group-hover:underline truncate"
                      style={{ color: theme.textPrimary }}
                    >
                      {item.sourceNoteName}
                    </span>
                    {item.sourceNotePath && item.sourceNotePath !== '/' && (
                      <span
                        className="text-[10px] opacity-60 truncate"
                        style={{ color: theme.textSecondary }}
                      >
                        {item.sourceNotePath}
                      </span>
                    )}
                  </div>
                  <span
                    className="text-[10px] font-mono tabular-nums opacity-60 flex items-center gap-1 shrink-0 whitespace-nowrap"
                    style={{ color: theme.textSecondary }}
                  >
                    <CornerDownRight size={11} /> line {item.lineIndex + 1}
                  </span>
                </div>
                <p
                  className="text-xs font-mono leading-relaxed pl-3 border-l py-0.5 italic"
                  style={{
                    borderColor: theme.border,
                    color: theme.textSecondary,
                  }}
                >
                  &ldquo;{item.snippet}&rdquo;
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }
);

BacklinksPanel.displayName = 'BacklinksPanel';
