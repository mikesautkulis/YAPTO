import React from 'react';
import { Plus, X } from 'lucide-react';
import { NoteFile, ThemeDefinition } from '../../types';

interface DesktopTabStripProps {
  openTabs: NoteFile[];
  activeNoteId: string;
  activeTab: string;
  theme: ThemeDefinition;
  renderNoteFileIcon: (note: NoteFile, isActive: boolean) => React.ReactNode;
  onSelectNote: (noteId: string) => void;
  onCloseOpenTab?: (noteId: string) => void;
  onCreateNewDoc: () => void;
}

export const DesktopTabStrip: React.FC<DesktopTabStripProps> = ({
  openTabs,
  activeNoteId,
  activeTab,
  theme,
  renderNoteFileIcon,
  onSelectNote,
  onCloseOpenTab,
  onCreateNewDoc,
}) => {
  if (openTabs.length === 0) return null;

  return (
    <div
      className="h-[34px] border-b flex items-stretch shrink-0 select-none overflow-hidden"
      style={{
        backgroundColor: theme.bgSurface,
        borderColor: theme.border,
      }}
    >
      <div className="flex-1 flex items-stretch overflow-x-auto no-scrollbar">
        {openTabs.map((tabNote) => {
          const isActive =
            tabNote.id === activeNoteId && activeTab !== 'settings' && activeTab !== 'files';
          return (
            <div
              key={`tab-${tabNote.id}`}
              onAuxClick={(e) => {
                if (e.button === 1 && onCloseOpenTab) {
                  e.preventDefault();
                  onCloseOpenTab(tabNote.id);
                }
              }}
              className="group flex items-center justify-between gap-2 px-2.5 min-w-[115px] max-w-[195px] border-r text-xs shrink-0 transition-colors"
              style={{
                backgroundColor: isActive ? theme.bgCanvas : theme.bgSurface,
                borderRightColor: theme.border,
                borderTop: isActive ? `2px solid ${theme.accent}` : '2px solid transparent',
                color: isActive ? theme.textPrimary : theme.textSecondary,
              }}
            >
              <button
                type="button"
                onClick={() => onSelectNote(tabNote.id)}
                className="flex-1 flex items-center gap-1.5 min-w-0 h-full text-left cursor-pointer"
                title={tabNote.name}
              >
                {renderNoteFileIcon(tabNote, isActive)}
                <span className={`truncate ${isActive ? 'font-semibold' : ''}`}>
                  {tabNote.name}
                </span>
              </button>
              {onCloseOpenTab && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onCloseOpenTab(tabNote.id);
                  }}
                  className="p-0.5 rounded-[2px] opacity-40 group-hover:opacity-100 hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer shrink-0"
                  title={`Close ${tabNote.name}`}
                  aria-label={`Close tab ${tabNote.name}`}
                >
                  <X size={11} />
                </button>
              )}
            </div>
          );
        })}
      </div>

      <div
        className="flex items-center border-l px-1 gap-0.5 shrink-0"
        style={{ borderColor: theme.border }}
      >
        <button
          type="button"
          onClick={onCreateNewDoc}
          className="h-6 w-6 rounded-[2px] flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
          style={{ color: theme.textSecondary }}
          title="New Document"
          aria-label="New Document"
        >
          <Plus size={13} />
        </button>
      </div>
    </div>
  );
};
