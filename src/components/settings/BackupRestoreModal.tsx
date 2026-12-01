import React, { useEffect } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { ThemeDefinition } from '../../types';
import {
  BackupRestoreMode,
  ParsedBackupPreview,
  formatBackupFoldersPreview,
} from '../../utils/backupImport';

interface BackupRestoreModalProps {
  preview: ParsedBackupPreview;
  restoreMode: BackupRestoreMode;
  theme: ThemeDefinition;
  onChangeMode: (mode: BackupRestoreMode) => void;
  onClose: () => void;
  onConfirm: () => void;
}

export const BackupRestoreModal: React.FC<BackupRestoreModalProps> = ({
  preview,
  restoreMode,
  theme,
  onChangeMode,
  onClose,
  onConfirm,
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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center pt-[calc(1rem+var(--safe-area-top,0px))] pb-[calc(1rem+var(--safe-area-bottom,0px)+var(--app-keyboard-offset-bottom,0px))] px-safe sm:px-4 bg-black/60 select-none"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[calc(100dvh-2rem-var(--safe-area-top,0px)-var(--safe-area-bottom,0px)-var(--app-keyboard-offset-bottom,0px))] overflow-y-auto rounded-[2px] p-5 border space-y-4 animate-in fade-in zoom-in-95 duration-150"
        style={{
          backgroundColor: theme.bgSurface,
          borderColor: theme.border,
          color: theme.textPrimary,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-bold">Restore Backup</h3>
            <p
              className="text-xs mt-0.5 truncate max-w-[300px]"
              style={{ color: theme.textSecondary }}
            >
              {preview.fileName} ({preview.sourceFormat.toUpperCase()})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-[2px] hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        <div
          className="p-3 rounded-[2px] border text-xs space-y-1.5"
          style={{
            backgroundColor: theme.bgSurfaceContainer,
            borderColor: theme.border,
          }}
        >
          <div className="flex items-center justify-between">
            <span style={{ color: theme.textSecondary }}>Notes detected</span>
            <span className="font-bold tabular-nums">{preview.notes.length}</span>
          </div>
          <div className="flex items-center justify-between">
            <span style={{ color: theme.textSecondary }}>Folders</span>
            <span className="text-right truncate max-w-[220px]">
              {formatBackupFoldersPreview(preview.folders)}
            </span>
          </div>
          {preview.existingMatches > 0 && (
            <div className="flex items-center justify-between">
              <span style={{ color: theme.textSecondary }}>Matching existing paths</span>
              <span className="font-semibold text-amber-400 tabular-nums">
                {preview.existingMatches}
              </span>
            </div>
          )}
          {preview.skippedFiles.length > 0 && (
            <div
              className="pt-1 border-t text-[11px]"
              style={{ borderColor: theme.border, color: theme.textSecondary }}
            >
              Skipped {preview.skippedFiles.length} unsupported{' '}
              {preview.skippedFiles.length === 1 ? 'file' : 'files'}.
            </div>
          )}
        </div>

        <div className="space-y-2">
          <label className="text-xs font-semibold block">Restore Mode</label>
          <div className="grid grid-cols-1 gap-2 text-xs">
            <button
              type="button"
              onClick={() => onChangeMode('merge')}
              className="p-3 rounded-[2px] text-left transition-all hover:brightness-110 cursor-pointer"
              style={{
                backgroundColor:
                  restoreMode === 'merge' ? theme.accentTonal : theme.bgSurfaceContainer,
                color: restoreMode === 'merge' ? theme.accent : theme.textPrimary,
                boxShadow:
                  restoreMode === 'merge' ? `inset 2px 0 0 ${theme.accent}` : undefined,
              }}
            >
              <div className="font-semibold">Merge with Workspace (Recommended)</div>
              <div className="text-[11px] opacity-80 font-normal mt-0.5">
                Adds new notes and updates matching filenames/paths while preserving other existing
                notes.
              </div>
            </button>

            <button
              type="button"
              onClick={() => onChangeMode('replace')}
              className="p-3 rounded-[2px] text-left transition-all hover:brightness-110 cursor-pointer"
              style={{
                backgroundColor:
                  restoreMode === 'replace' ? 'rgba(239, 68, 68, 0.14)' : theme.bgSurfaceContainer,
                color: restoreMode === 'replace' ? '#f87171' : theme.textPrimary,
                boxShadow: restoreMode === 'replace' ? 'inset 2px 0 0 #ef4444' : undefined,
              }}
            >
              <div className="font-semibold flex items-center gap-1.5">
                <AlertTriangle size={13} />
                <span>Replace Entire Workspace</span>
              </div>
              <div className="text-[11px] opacity-80 font-normal mt-0.5">
                Replaces all current notes with only the contents of this backup archive.
              </div>
            </button>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-[2px] text-xs font-semibold hover:brightness-110 transition-all cursor-pointer"
            style={{ backgroundColor: theme.bgSurfaceContainer, color: theme.textPrimary }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`px-4 py-2 rounded-[2px] text-xs font-semibold transition-colors cursor-pointer ${
              restoreMode === 'replace' ? 'bg-red-500 hover:bg-red-600 text-white' : ''
            }`}
            style={
              restoreMode === 'merge'
                ? {
                    backgroundColor: theme.accent,
                    color: theme.type === 'dark' ? '#000000' : '#ffffff',
                  }
                : undefined
            }
          >
            {restoreMode === 'replace' ? 'Replace Workspace' : 'Merge Backup'}
          </button>
        </div>
      </div>
    </div>
  );
};
