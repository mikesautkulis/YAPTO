import React, { useState, useMemo, useDeferredValue } from 'react';
import { Link2, Link, ChevronDown, ChevronRight, FileText, CornerDownRight } from 'lucide-react';
import { NoteFile, ThemeDefinition, BacklinkItem } from '../types';
import { findBacklinks, findUnlinkedMentions, UnlinkedMentionItem } from '../utils/wikiLinks';

interface BacklinksPanelProps {
  currentNote: NoteFile;
  allNotes: NoteFile[];
  theme: ThemeDefinition;
  onNavigateNote: (noteId: string) => void;
  onNavigateNoteAtLine?: (noteId: string, lineIndex: number) => void;
  onWikiLinkClick?: (target: string) => void;
  onConvertUnlinkedMention?: (targetNote: NoteFile, mention: UnlinkedMentionItem) => void;
  showUnlinkedMentions?: boolean;
  defaultExpanded?: boolean;
}

export const BacklinksPanel: React.FC<BacklinksPanelProps> = React.memo(
  ({
    currentNote,
    allNotes,
    theme,
    onNavigateNote,
    onNavigateNoteAtLine,
    onConvertUnlinkedMention,
    showUnlinkedMentions = false,
    defaultExpanded = false,
  }) => {
    const [isLinkedExpanded, setIsLinkedExpanded] = useState(defaultExpanded);
    const [isUnlinkedExpanded, setIsUnlinkedExpanded] = useState(false);

    const deferredNotes = useDeferredValue(allNotes);

    const backlinks: BacklinkItem[] = useMemo(() => {
      return findBacklinks(currentNote, allNotes);
    }, [currentNote.id, currentNote.name, currentNote.path, allNotes]);

    const unlinkedMentions: UnlinkedMentionItem[] = useMemo(() => {
      if (!showUnlinkedMentions) return [];
      return findUnlinkedMentions(currentNote, deferredNotes);
    }, [showUnlinkedMentions, currentNote.id, currentNote.name, currentNote.path, deferredNotes]);

    if (backlinks.length === 0 && unlinkedMentions.length === 0) {
      return null;
    }

    const handleJumpToLine = (noteId: string, lineIndex: number) => {
      if (onNavigateNoteAtLine) {
        onNavigateNoteAtLine(noteId, lineIndex);
      } else {
        onNavigateNote(noteId);
      }
    };

    return (
      <div
        className="border-t select-none transition-all flex flex-col shrink-0"
        style={{
          borderColor: theme.border,
          backgroundColor: theme.bgSurface,
        }}
      >
        {backlinks.length > 0 && (
          <div>
            <button
              type="button"
              onClick={() => setIsLinkedExpanded((prev) => !prev)}
              className="w-full px-2.5 py-1.5 flex items-center justify-between text-left hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
              style={{ color: theme.textPrimary }}
              aria-expanded={isLinkedExpanded}
            >
              <div className="flex items-center gap-2 min-w-0">
                <Link2 size={13} style={{ color: theme.accent }} />
                <span className="text-[11px] font-semibold tracking-wide">Linked Mentions</span>
                <span
                  className="text-[11px] tabular-nums opacity-70 whitespace-nowrap"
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
                  {isLinkedExpanded ? 'Collapse' : 'Expand'}
                </span>
                {isLinkedExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
              </div>
            </button>

            {isLinkedExpanded && (
              <div
                className="px-2 pb-2 pt-1.5 space-y-1.5 max-h-56 overflow-y-auto no-scrollbar border-t"
                style={{ borderColor: theme.border + '66' }}
              >
                {backlinks.map((item, idx) => (
                  <div
                    key={`${item.sourceNoteId}-${item.lineIndex}-${idx}`}
                    onClick={() => handleJumpToLine(item.sourceNoteId, item.lineIndex)}
                    className="p-2 rounded-[2px] border transition-colors cursor-pointer hover:bg-black/5 dark:hover:bg-white/5 group"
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
                      className="text-xs leading-relaxed pl-3 border-l py-0.5 italic"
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
        )}

        {unlinkedMentions.length > 0 && (
          <div
            className={backlinks.length > 0 ? 'border-t' : ''}
            style={backlinks.length > 0 ? { borderColor: theme.border } : undefined}
          >
            <button
              type="button"
              onClick={() => setIsUnlinkedExpanded((prev) => !prev)}
              className="w-full px-2.5 py-1.5 flex items-center justify-between text-left hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
              style={{ color: theme.textPrimary }}
              aria-expanded={isUnlinkedExpanded}
            >
              <div className="flex items-center gap-2 min-w-0">
                <Link size={13} style={{ color: theme.textSecondary }} />
                <span className="text-[11px] font-semibold tracking-wide">Unlinked Mentions</span>
                <span
                  className="text-[11px] tabular-nums opacity-70 whitespace-nowrap"
                  style={{ color: theme.textSecondary }}
                >
                  · {unlinkedMentions.length} {unlinkedMentions.length === 1 ? 'match' : 'matches'}
                </span>
              </div>
              <div
                className="flex items-center gap-1 text-xs shrink-0"
                style={{ color: theme.textSecondary }}
              >
                <span className="text-[10px] font-medium hidden sm:inline">
                  {isUnlinkedExpanded ? 'Collapse' : 'Expand'}
                </span>
                {isUnlinkedExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
              </div>
            </button>

            {isUnlinkedExpanded && (
              <div
                className="px-2 pb-2 pt-1.5 space-y-1.5 max-h-56 overflow-y-auto no-scrollbar border-t"
                style={{ borderColor: theme.border + '66' }}
              >
                {unlinkedMentions.map((item, idx) => (
                  <div
                    key={`unlinked-${item.sourceNoteId}-${item.lineIndex}-${item.startCol}-${idx}`}
                    onClick={() => handleJumpToLine(item.sourceNoteId, item.lineIndex)}
                    className="p-2 rounded-[2px] border transition-colors cursor-pointer hover:bg-black/5 dark:hover:bg-white/5 group"
                    style={{
                      borderColor: theme.border,
                      backgroundColor: theme.bgSurfaceContainer || theme.bgCanvas,
                    }}
                  >
                    <div className="flex items-center justify-between mb-1 gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <FileText
                          size={13}
                          style={{ color: theme.textSecondary }}
                          className="shrink-0"
                        />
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
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className="text-[10px] font-mono tabular-nums opacity-60 flex items-center gap-1 whitespace-nowrap"
                          style={{ color: theme.textSecondary }}
                        >
                          <CornerDownRight size={11} /> line {item.lineIndex + 1}
                        </span>
                        {onConvertUnlinkedMention && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onConvertUnlinkedMention(currentNote, item);
                            }}
                            className="px-2 py-0.5 rounded-[2px] border text-[11px] font-semibold cursor-pointer hover:brightness-110 transition-all"
                            style={{
                              borderColor: theme.accent,
                              backgroundColor: theme.accentTonal,
                              color: theme.accent,
                            }}
                            title={`Convert mention into [[${currentNote.name.replace(/\.(md|markdown|mdown|mkd|txt)$/i, '')}]]`}
                          >
                            Link
                          </button>
                        )}
                      </div>
                    </div>
                    <p
                      className="text-xs leading-relaxed pl-3 border-l py-0.5 italic"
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
        )}
      </div>
    );
  }
);

BacklinksPanel.displayName = 'BacklinksPanel';
