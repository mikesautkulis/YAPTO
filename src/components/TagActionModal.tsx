import React, { useState, useEffect } from 'react';
import { ThemeDefinition } from '../types';
import { cleanTagName, isValidTagName } from '../utils/markdownTags';

export interface TagActionState {
  mode: 'rename' | 'delete';
  tag: string;
  affectedCount: number;
}

interface TagActionModalProps {
  action: TagActionState | null;
  theme: ThemeDefinition;
  onConfirmRename: (oldTag: string, newTag: string) => void;
  onConfirmDelete: (tag: string) => void;
  onClose: () => void;
}

export const TagActionModal: React.FC<TagActionModalProps> = ({
  action,
  theme,
  onConfirmRename,
  onConfirmDelete,
  onClose,
}) => {
  const [nextTag, setNextTag] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (action) {
      setNextTag(action.tag);
      setError(null);
    }
  }, [action]);

  useEffect(() => {
    if (!action) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [action, onClose]);

  if (!action) return null;

  const handleRenameSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = cleanTagName(nextTag);
    if (!cleaned || !isValidTagName(cleaned)) {
      setError('Enter a valid tag name (letters, numbers, _, -, /; e.g. work/q4).');
      return;
    }
    if (cleaned.toLowerCase() === action.tag.toLowerCase()) {
      onClose();
      return;
    }
    onConfirmRename(action.tag, cleaned);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center px-safe sm:px-4 pt-[calc(1rem+var(--safe-area-top,0px))] pb-[calc(1rem+var(--safe-area-bottom,0px)+var(--app-keyboard-offset-bottom,0px))] bg-black/60 select-none"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm max-h-[calc(100dvh-2rem-var(--safe-area-top,0px)-var(--safe-area-bottom,0px)-var(--app-keyboard-offset-bottom,0px))] overflow-y-auto rounded-[2px] p-5 border animate-in fade-in zoom-in-95 duration-150 space-y-4"
        style={{
          backgroundColor: theme.bgSurface,
          borderColor: theme.border,
          color: theme.textPrimary,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {action.mode === 'rename' ? (
          <>
            <div className="space-y-1">
              <h3 className="text-base font-bold">Rename Tag Globally</h3>
              <p className="text-xs opacity-75" style={{ color: theme.textSecondary }}>
                Update{' '}
                <span className="font-semibold" style={{ color: theme.accent }}>
                  #{action.tag}
                </span>{' '}
                across{' '}
                <span className="font-semibold" style={{ color: theme.textPrimary }}>
                  {action.affectedCount}
                </span>{' '}
                {action.affectedCount === 1 ? 'note' : 'notes'} (inline prose &amp; frontmatter).
              </p>
            </div>
            <form onSubmit={handleRenameSubmit} className="space-y-3">
              <input
                type="text"
                autoFocus
                value={nextTag}
                onChange={(e) => {
                  setNextTag(e.target.value);
                  setError(null);
                }}
                placeholder="e.g. work/q4"
                className="w-full px-3 py-2 rounded-[2px] border outline-none text-sm"
                style={{
                  backgroundColor: theme.bgSurfaceContainer,
                  borderColor: error ? '#ef4444' : theme.border,
                  color: theme.textPrimary,
                }}
              />
              {error && <p className="text-xs text-red-400 font-medium">{error}</p>}
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-[2px] text-xs font-semibold hover:brightness-110 transition-all cursor-pointer"
                  style={{ backgroundColor: theme.bgSurfaceContainer }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!nextTag.trim()}
                  className="px-4 py-2 rounded-[2px] text-xs font-semibold transition-all cursor-pointer disabled:opacity-40"
                  style={{
                    backgroundColor: theme.accent,
                    color: theme.type === 'dark' ? '#000000' : '#ffffff',
                  }}
                >
                  Rename Tag
                </button>
              </div>
            </form>
          </>
        ) : (
          <>
            <div className="space-y-1">
              <h3 className="text-base font-bold">Remove Tag Globally?</h3>
              <p className="text-xs opacity-75" style={{ color: theme.textSecondary }}>
                Remove{' '}
                <span className="font-semibold" style={{ color: theme.accent }}>
                  #{action.tag}
                </span>{' '}
                from{' '}
                <span className="font-semibold" style={{ color: theme.textPrimary }}>
                  {action.affectedCount}
                </span>{' '}
                {action.affectedCount === 1 ? 'note' : 'notes'}? Code blocks, headings, and URLs are
                preserved.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-[2px] text-xs font-semibold hover:brightness-110 transition-all cursor-pointer"
                style={{ backgroundColor: theme.bgSurfaceContainer }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onConfirmDelete(action.tag);
                  onClose();
                }}
                className="px-4 py-2 rounded-[2px] text-xs font-semibold bg-red-500 hover:bg-red-600 text-white transition-colors cursor-pointer"
              >
                Remove Tag
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
