import React from 'react';
import { Calendar, Cloud, FolderOpen, Plus } from 'lucide-react';
import { ThemeDefinition } from '../types';
import { BrandMark } from './BrandMark';

interface EmptyEditorStateProps {
  theme: ThemeDefinition;
  onCreateNewNote: () => void;
  onOpenDailyNotes?: () => void;
  onOpenDiskFile?: () => void;
  onOpenCloudModal?: () => void;
}

export const EmptyEditorState: React.FC<EmptyEditorStateProps> = ({
  theme,
  onCreateNewNote,
  onOpenDailyNotes,
  onOpenDiskFile,
  onOpenCloudModal,
}) => {
  return (
    <div
      className="flex-1 flex flex-col items-center justify-center px-6 py-12 text-center select-none"
      style={{ backgroundColor: theme.bgCanvas, color: theme.textPrimary }}
    >
      <div className="max-w-md w-full flex flex-col items-center">
        <div
          className="w-14 h-14 rounded-[2px] border flex items-center justify-center mb-5"
          style={{
            backgroundColor: theme.bgSurface,
            borderColor: theme.border,
            color: theme.textPrimary,
          }}
        >
          <BrandMark size={32} accentColor={theme.accent} />
        </div>

        <h2 className="text-base sm:text-lg font-bold tracking-tight mb-2">
          No plain-text note open
        </h2>
        <p
          className="text-xs sm:text-sm leading-relaxed mb-6"
          style={{ color: theme.textSecondary }}
        >
          Create a Markdown note, jump into today&apos;s Daily Notes journal, or open a local file
          or sync with GitHub.
        </p>

        <div className="flex flex-wrap items-center justify-center gap-2 w-full">
          <button
            type="button"
            onClick={onCreateNewNote}
            className="min-h-[44px] px-4 py-2 rounded-[2px] text-xs font-semibold flex items-center gap-2 hover:opacity-90 whitespace-nowrap shrink-0 cursor-pointer"
            style={{
              backgroundColor: theme.accent,
              color: theme.type === 'dark' ? '#000000' : '#ffffff',
            }}
          >
            <Plus size={15} />
            <span>New Note</span>
          </button>

          {onOpenDailyNotes && (
            <button
              type="button"
              onClick={onOpenDailyNotes}
              className="min-h-[44px] px-4 py-2 rounded-[2px] text-xs font-semibold flex items-center gap-2 hover:brightness-110 transition-all whitespace-nowrap shrink-0 cursor-pointer"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                color: theme.textPrimary,
              }}
            >
              <Calendar size={15} />
              <span>Daily Notes</span>
            </button>
          )}

          {onOpenDiskFile && (
            <button
              type="button"
              onClick={onOpenDiskFile}
              className="min-h-[44px] px-4 py-2 rounded-[2px] text-xs font-semibold flex items-center gap-2 hover:brightness-110 transition-all whitespace-nowrap shrink-0 cursor-pointer"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                color: theme.textPrimary,
              }}
            >
              <FolderOpen size={15} />
              <span>Open File</span>
            </button>
          )}

          {onOpenCloudModal && (
            <button
              type="button"
              onClick={onOpenCloudModal}
              className="min-h-[44px] px-4 py-2 rounded-[2px] text-xs font-semibold flex items-center gap-2 hover:brightness-110 transition-all whitespace-nowrap shrink-0 cursor-pointer"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                color: theme.textPrimary,
              }}
            >
              <Cloud size={15} />
              <span>Cloud Sync</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
