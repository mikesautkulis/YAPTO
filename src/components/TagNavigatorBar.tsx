import React, { useEffect } from 'react';
import { ChevronUp, ChevronDown, FolderSearch, X } from 'lucide-react';
import { ThemeDefinition } from '../types';

interface TagNavigatorBarProps {
  tag: string;
  currentIndex: number;
  totalCount: number;
  otherFilesCount: number;
  theme: ThemeDefinition;
  onPrev: () => void;
  onNext: () => void;
  onViewOtherFiles: (tag: string) => void;
  onClose: () => void;
}

export const TagNavigatorBar: React.FC<TagNavigatorBarProps> = ({
  tag,
  currentIndex,
  totalCount,
  otherFilesCount,
  theme,
  onPrev,
  onNext,
  onViewOtherFiles,
  onClose,
}) => {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const canStep = totalCount > 1;
  const displayPos = totalCount > 0 ? Math.min(currentIndex + 1, totalCount) : 0;

  return (
    <div
      className="px-2.5 py-1.5 border-b flex items-center justify-between gap-2 text-xs shrink-0 select-none animate-in fade-in duration-150"
      style={{
        backgroundColor: theme.bgSurface,
        borderColor: theme.border,
        color: theme.textPrimary,
      }}
      role="region"
      aria-label={`Tag navigation for #${tag}`}
    >
      {/* Left: Tag token + in-note counter + Prev / Next */}
      <div className="flex items-center gap-1.5 min-w-0">
        <span
          className="px-2 py-0.5 rounded-[2px] font-semibold truncate max-w-[160px]"
          style={{
            backgroundColor: theme.accentTonal,
            color: theme.accent,
          }}
          title={`#${tag}`}
        >
          #{tag}
        </span>

        <span
          className="tabular-nums text-[11px] opacity-75 whitespace-nowrap px-1"
          style={{ color: theme.textSecondary }}
        >
          {displayPos} of {totalCount}
        </span>

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={onPrev}
            disabled={!canStep}
            title="Previous occurrence in note"
            aria-label="Previous occurrence in note"
            className={`min-w-[40px] min-h-[44px] sm:min-w-0 sm:min-h-0 sm:w-7 sm:h-7 rounded-[2px] flex items-center justify-center transition-colors ${
              canStep
                ? 'hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer'
                : 'opacity-30 cursor-not-allowed'
            }`}
            style={{ color: theme.textPrimary }}
          >
            <ChevronUp size={15} />
          </button>
          <button
            type="button"
            onClick={onNext}
            disabled={!canStep}
            title="Next occurrence in note"
            aria-label="Next occurrence in note"
            className={`min-w-[40px] min-h-[44px] sm:min-w-0 sm:min-h-0 sm:w-7 sm:h-7 rounded-[2px] flex items-center justify-center transition-colors ${
              canStep
                ? 'hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer'
                : 'opacity-30 cursor-not-allowed'
            }`}
            style={{ color: theme.textPrimary }}
          >
            <ChevronDown size={15} />
          </button>
        </div>
      </div>

      {/* Right: Optional cross-file filter button + Dismiss */}
      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={() => onViewOtherFiles(tag)}
          title={
            otherFilesCount > 0
              ? `Show ${otherFilesCount} other ${otherFilesCount === 1 ? 'note' : 'notes'} tagged #${tag}`
              : `Browse #${tag} in notebook files`
          }
          className="min-h-[44px] sm:min-h-0 sm:h-7 px-2.5 rounded-[2px] text-xs font-medium flex items-center gap-1.5 whitespace-nowrap cursor-pointer hover:brightness-110 transition-all"
          style={{
            backgroundColor: otherFilesCount > 0 ? theme.accentTonal : theme.bgSurfaceContainer,
            color: otherFilesCount > 0 ? theme.accent : theme.textSecondary,
          }}
        >
          <FolderSearch size={13} />
          <span>Other files</span>
          <span className="tabular-nums text-[11px] opacity-80">({otherFilesCount})</span>
        </button>

        <button
          type="button"
          onClick={onClose}
          title="Close tag navigator (Esc)"
          aria-label="Close tag navigator"
          className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 sm:w-7 sm:h-7 rounded-[2px] flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10 opacity-70 hover:opacity-100 transition-opacity cursor-pointer"
          style={{ color: theme.textPrimary }}
        >
          <X size={14} />
        </button>
      </div>
    </div>
  );
};
