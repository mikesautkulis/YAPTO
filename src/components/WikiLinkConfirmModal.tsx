import React, { useEffect, useRef } from 'react';
import { FilePlus, X } from 'lucide-react';
import { ThemeDefinition } from '../types';

interface WikiLinkConfirmModalProps {
  isOpen: boolean;
  targetName: string;
  theme: ThemeDefinition;
  onConfirm: (targetName: string) => void;
  onClose: () => void;
}

export const WikiLinkConfirmModal: React.FC<WikiLinkConfirmModalProps> = ({
  isOpen,
  targetName,
  theme,
  onConfirm,
  onClose,
}) => {
  const confirmBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => confirmBtnRef.current?.focus(), 50);
    }
  }, [isOpen]);

  if (!isOpen || !targetName) return null;

  const cleanDisplay = targetName.replace(/#[^#]*$/, '').trim();
  const displayFilename = /\.(md|markdown|mdown|mkd|txt)$/i.test(cleanDisplay)
    ? cleanDisplay
    : `${cleanDisplay}.md`;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onClose();
    } else if (e.key === 'Enter') {
      e.stopPropagation();
      onConfirm(targetName);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center px-safe sm:px-4 pt-[calc(1rem+var(--safe-area-top,0px))] pb-[calc(1rem+var(--safe-area-bottom,0px)+var(--app-keyboard-offset-bottom,0px))] bg-black/60 animate-in fade-in select-none"
      onClick={onClose}
      onKeyDown={handleKeyDown}
    >
      <div
        className="w-full max-w-sm max-h-[calc(100dvh-2rem-var(--safe-area-top,0px)-var(--safe-area-bottom,0px)-var(--app-keyboard-offset-bottom,0px))] overflow-y-auto rounded-[2px] border p-5 relative animate-in zoom-in-95 flex flex-col gap-4"
        style={{
          backgroundColor: theme.bgSurface,
          borderColor: theme.border,
          color: theme.textPrimary,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div
              className="p-2 rounded-[2px] flex items-center justify-center"
              style={{
                backgroundColor: theme.accent + '20',
                color: theme.accent,
              }}
            >
              <FilePlus size={18} />
            </div>
            <div>
              <h3 className="text-sm font-bold leading-tight">Create New Note</h3>
              <p className="text-[11px] opacity-70" style={{ color: theme.textSecondary }}>
                Linked note target not found
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-[2px] hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
            style={{ color: theme.textSecondary }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Content Body */}
        <div className="text-xs leading-relaxed space-y-2">
          <p style={{ color: theme.textSecondary }}>
            The note{' '}
            <strong className="font-semibold" style={{ color: theme.textPrimary }}>
              &ldquo;{displayFilename}&rdquo;
            </strong>{' '}
            does not exist in your workspace yet.
          </p>
          <p style={{ color: theme.textSecondary }}>
            Would you like to create it now and navigate to it?
          </p>
        </div>

        {/* Action Buttons */}
        <div
          className="flex items-center justify-end gap-2 pt-2 border-t"
          style={{ borderColor: theme.border }}
        >
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-[2px] text-xs font-semibold hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
            style={{ color: theme.textSecondary }}
          >
            Cancel
          </button>
          <button
            ref={confirmBtnRef}
            type="button"
            onClick={() => onConfirm(targetName)}
            className="px-4 py-2 rounded-[2px] text-xs font-semibold cursor-pointer flex items-center gap-1.5"
            style={{
              backgroundColor: theme.accent,
              color: theme.accentForeground,
            }}
          >
            <FilePlus size={14} />
            <span>Create Note</span>
          </button>
        </div>
      </div>
    </div>
  );
};
