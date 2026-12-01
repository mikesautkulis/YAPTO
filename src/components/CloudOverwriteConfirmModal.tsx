import React from 'react';
import { AlertTriangle, Cloud, X } from 'lucide-react';
import { ThemeDefinition } from '../types';
import { PendingRemoteWrite } from '../services/cloudSyncService';

interface CloudOverwriteConfirmModalProps {
  pendingWrites: PendingRemoteWrite[];
  theme: ThemeDefinition;
  isSubmitting?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const CloudOverwriteConfirmModal: React.FC<CloudOverwriteConfirmModalProps> = ({
  pendingWrites,
  theme,
  isSubmitting = false,
  onConfirm,
  onCancel,
}) => {
  if (pendingWrites.length === 0) return null;

  const providers = Array.from(new Set(pendingWrites.map((w) => w.provider))).join(' & ');

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center px-safe sm:px-4 pt-[calc(1rem+var(--safe-area-top,0px))] pb-[calc(1rem+var(--safe-area-bottom,0px)+var(--app-keyboard-offset-bottom,0px))] bg-black/65 select-none"
      onClick={onCancel}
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
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-[2px] bg-amber-500/15 text-amber-400 flex items-center justify-center shrink-0">
              <AlertTriangle size={18} />
            </div>
            <div>
              <h3 className="text-sm font-bold">Overwrite Remote Cloud Files?</h3>
              <p className="text-xs" style={{ color: theme.textSecondary }}>
                Confirm updating {pendingWrites.length}{' '}
                {pendingWrites.length === 1 ? 'file' : 'files'} on {providers}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            className="p-1.5 rounded-[2px] hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <p className="text-xs leading-relaxed" style={{ color: theme.textSecondary }}>
          Local edits differ from existing remote versions. Confirming will overwrite these remote
          files with your local content:
        </p>

        <div
          className="max-h-44 overflow-y-auto rounded-[2px] border p-2.5 space-y-1.5"
          style={{
            backgroundColor: theme.bgSurfaceContainer,
            borderColor: theme.border,
          }}
        >
          {pendingWrites.map((w) => (
            <div
              key={`${w.provider}-${w.noteId}-${w.relativePath}`}
              className="flex items-center justify-between gap-2 text-xs py-1 px-2 rounded-[2px]"
              style={{ backgroundColor: theme.bgSurface }}
            >
              <div className="flex items-center gap-2 min-w-0">
                <Cloud size={13} style={{ color: theme.accent }} className="shrink-0" />
                <span className="truncate">{w.relativePath}</span>
              </div>
              <span
                className="text-[10px] font-semibold px-1.5 py-0.5 rounded-[2px] shrink-0"
                style={{
                  backgroundColor: theme.accentTonal,
                  color: theme.accent,
                }}
              >
                {w.provider}
              </span>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            className="px-4 py-2 rounded-[2px] text-xs font-semibold hover:brightness-110 transition-all cursor-pointer disabled:opacity-50"
            style={{ backgroundColor: theme.bgSurfaceContainer, color: theme.textPrimary }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isSubmitting}
            className="px-4 py-2 rounded-[2px] text-xs font-semibold transition-all cursor-pointer disabled:opacity-50"
            style={{
              backgroundColor: theme.accent,
              color: theme.type === 'dark' ? '#000000' : '#ffffff',
            }}
          >
            {isSubmitting ? 'Uploading...' : 'Confirm & Overwrite'}
          </button>
        </div>
      </div>
    </div>
  );
};
