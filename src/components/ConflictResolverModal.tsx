import React from 'react';
import { AlertTriangle, Check, ArrowRight, GitMerge, X } from 'lucide-react';
import { SyncConflict, ThemeDefinition } from '../types';

interface ConflictResolverModalProps {
  conflict: SyncConflict | null;
  theme: ThemeDefinition;
  onResolve: (action: 'keep-local' | 'keep-remote' | 'merge') => void;
  onClose: () => void;
}

export const ConflictResolverModal: React.FC<ConflictResolverModalProps> = ({
  conflict,
  theme,
  onResolve,
  onClose,
}) => {
  if (!conflict) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs select-none">
      <div
        className="w-full max-w-3xl rounded-3xl p-6 border shadow-2xl flex flex-col max-h-[92vh] animate-in fade-in zoom-in-95 duration-150"
        style={{
          backgroundColor: theme.bgSurface,
          borderColor: theme.border,
          color: theme.textPrimary,
        }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between pb-3 border-b"
          style={{ borderColor: theme.border }}
        >
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center">
              <AlertTriangle size={20} />
            </div>
            <div>
              <h2 className="text-base font-bold">Sync Conflict Detected</h2>
              <p className="text-xs" style={{ color: theme.textSecondary }}>
                &ldquo;{conflict.fileName}&rdquo; differs between your device and{' '}
                {conflict.remoteSource}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-black/10 dark:hover:bg-white/10 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Side-by-side comparison */}
        <div className="flex-1 grid grid-cols-1 md:grid-cols-2 gap-3 my-4 overflow-hidden min-h-[300px]">
          {/* Local Version */}
          <div
            className="flex flex-col rounded-2xl border overflow-hidden"
            style={{
              backgroundColor: theme.bgSurfaceContainer,
              borderColor: theme.border,
            }}
          >
            <div
              className="px-3.5 py-2 border-b flex items-center justify-between text-xs font-semibold"
              style={{ borderColor: theme.border }}
            >
              <span>Local Version (This Device)</span>
              <span className="text-[10px] opacity-60">Current</span>
            </div>
            <pre
              className="flex-1 p-3 text-xs font-editor-mono overflow-auto whitespace-pre-wrap select-text leading-relaxed"
              style={{ color: theme.textPrimary }}
            >
              {conflict.localContent}
            </pre>
          </div>

          {/* Remote Version */}
          <div
            className="flex flex-col rounded-2xl border overflow-hidden"
            style={{
              backgroundColor: theme.bgSurfaceContainer,
              borderColor: theme.border,
            }}
          >
            <div
              className="px-3.5 py-2 border-b flex items-center justify-between text-xs font-semibold"
              style={{ borderColor: theme.border }}
            >
              <span className="text-blue-400">Remote Version ({conflict.remoteSource})</span>
              <span className="text-[10px] opacity-60">Cloud Copy</span>
            </div>
            <pre
              className="flex-1 p-3 text-xs font-editor-mono overflow-auto whitespace-pre-wrap select-text leading-relaxed"
              style={{ color: theme.textPrimary }}
            >
              {conflict.remoteContent}
            </pre>
          </div>
        </div>

        {/* Resolution Options */}
        <div
          className="pt-3 border-t flex flex-wrap items-center justify-end gap-2"
          style={{ borderColor: theme.border }}
        >
          <button
            onClick={() => onResolve('keep-local')}
            className="px-4 py-2 rounded-xl text-xs font-semibold border hover:bg-black/5 dark:hover:bg-white/5 transition-all"
            style={{ borderColor: theme.border, color: theme.textPrimary }}
          >
            Keep Local Version
          </button>

          <button
            onClick={() => onResolve('keep-remote')}
            className="px-4 py-2 rounded-xl text-xs font-semibold border hover:bg-black/5 dark:hover:bg-white/5 transition-all text-blue-400"
            style={{ borderColor: theme.border }}
          >
            Keep Cloud Version
          </button>

          <button
            onClick={() => onResolve('merge')}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold shadow-sm transition-all active:scale-95"
            style={{
              backgroundColor: theme.accent,
              color: theme.type === 'dark' ? '#000000' : '#ffffff',
            }}
          >
            <GitMerge size={14} />
            <span>Merge Both</span>
          </button>
        </div>
      </div>
    </div>
  );
};
