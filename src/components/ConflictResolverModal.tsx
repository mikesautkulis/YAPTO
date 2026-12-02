import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Check, GitMerge, X } from 'lucide-react';
import { SyncConflict, ThemeDefinition } from '../types';
import { assembleMergedContent, computeLineDiff, HunkChoice } from '../utils/lineDiff';

interface ConflictResolverModalProps {
  conflict: SyncConflict | null;
  theme: ThemeDefinition;
  onResolve: (action: 'keep-local' | 'keep-remote' | 'merge', resolvedContent?: string) => void;
  onClose: () => void;
}

type DiffViewMode = 'split' | 'unified' | 'preview';

export const ConflictResolverModal: React.FC<ConflictResolverModalProps> = ({
  conflict,
  theme,
  onResolve,
  onClose,
}) => {
  const [viewMode, setViewMode] = useState<DiffViewMode>(() =>
    typeof window !== 'undefined' && window.innerWidth >= 768 ? 'split' : 'unified'
  );
  const [hunkChoices, setHunkChoices] = useState<Record<number, HunkChoice>>({});

  const diff = useMemo(() => {
    if (!conflict) return null;
    return computeLineDiff(conflict.localContent, conflict.remoteContent);
  }, [conflict]);

  useEffect(() => {
    if (!diff) {
      setHunkChoices({});
      return;
    }
    const defaults: Record<number, HunkChoice> = {};
    for (const hunk of diff.hunks) {
      defaults[hunk.id] = 'both';
    }
    setHunkChoices(defaults);
  }, [conflict, diff]);

  const mergedContent = useMemo(() => {
    if (!diff) return '';
    return assembleMergedContent(diff, hunkChoices, 'both');
  }, [diff, hunkChoices]);

  const hunkSummary = useMemo(() => {
    if (!diff) return { total: 0, local: 0, remote: 0, both: 0 };
    let local = 0;
    let remote = 0;
    let both = 0;
    for (const h of diff.hunks) {
      const c = hunkChoices[h.id] ?? 'both';
      if (c === 'local') local++;
      else if (c === 'remote') remote++;
      else both++;
    }
    return { total: diff.hunks.length, local, remote, both };
  }, [diff, hunkChoices]);

  if (!conflict || !diff) return null;

  const applyChoiceToAll = (choice: HunkChoice) => {
    const next: Record<number, HunkChoice> = {};
    for (const hunk of diff.hunks) {
      next[hunk.id] = choice;
    }
    setHunkChoices(next);
  };

  const setHunkChoice = (hunkId: number, choice: HunkChoice) => {
    setHunkChoices((prev) => ({ ...prev, [hunkId]: choice }));
  };

  const hunkById = new Map(diff.hunks.map((h) => [h.id, h]));

  const renderHunkBar = (hunkId: number) => {
    const hunk = hunkById.get(hunkId);
    const activeChoice = hunkChoices[hunkId] ?? 'both';
    const localCount = hunk?.localLines.length ?? 0;
    const remoteCount = hunk?.remoteLines.length ?? 0;

    return (
      <div
        className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 border-y text-[11px]"
        style={{
          backgroundColor: theme.bgCanvas,
          borderColor: theme.border,
          color: theme.textSecondary,
        }}
      >
        <div className="flex items-center gap-2 font-editor-mono text-[10px]">
          <span className="font-semibold" style={{ color: theme.textPrimary }}>
            Diff #{hunkId + 1}
          </span>
          {hunk && (
            <span>
              L{hunk.localStartLine} (-{localCount}) / R{hunk.remoteStartLine} (+{remoteCount})
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 flex-wrap">
          {(
            [
              { key: 'local', label: 'Use Local' },
              { key: 'remote', label: 'Use Remote' },
              { key: 'both', label: 'Keep Both' },
            ] as const
          ).map((btn) => {
            const isSelected = activeChoice === btn.key;
            return (
              <button
                key={btn.key}
                type="button"
                onClick={() => setHunkChoice(hunkId, btn.key)}
                className="px-2.5 min-h-[28px] rounded-[2px] text-[11px] font-medium transition-colors cursor-pointer"
                style={{
                  backgroundColor: isSelected ? theme.accent : theme.bgSurfaceContainer,
                  color: isSelected
                    ? theme.type === 'dark'
                      ? '#000000'
                      : '#ffffff'
                    : theme.textPrimary,
                }}
              >
                {btn.label}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center pt-[calc(0.75rem+var(--safe-area-top,0px))] pb-[calc(0.75rem+var(--safe-area-bottom,0px)+var(--app-keyboard-offset-bottom,0px))] px-safe sm:px-4 bg-black/70 select-none"
      role="dialog"
      aria-modal="true"
      aria-label="Sync Conflict Resolver"
    >
      <div
        className="w-full max-w-5xl rounded-[2px] border flex flex-col max-h-[calc(100dvh-1.5rem-var(--safe-area-top,0px)-var(--safe-area-bottom,0px)-var(--app-keyboard-offset-bottom,0px))] overflow-hidden"
        style={{
          backgroundColor: theme.bgSurface,
          borderColor: theme.border,
          color: theme.textPrimary,
        }}
      >
        {/* Header */}
        <div
          className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b shrink-0"
          style={{ borderColor: theme.border }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-[2px] bg-amber-500/20 text-amber-400 flex items-center justify-center shrink-0">
              <AlertTriangle size={17} />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold truncate">
                Conflict Diff &middot; {conflict.fileName}
              </h2>
              <p className="text-[11px] truncate" style={{ color: theme.textSecondary }}>
                Device ({diff.localLineCount}L) vs {conflict.remoteSource} ({diff.remoteLineCount}L)
                {diff.isIdentical
                  ? ' · Files are identical'
                  : ` · ${diff.hunks.length} ${diff.hunks.length === 1 ? 'change' : 'changes'}`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-[2px] hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
            aria-label="Close conflict resolver"
          >
            <X size={18} />
          </button>
        </div>

        {/* Toolbar: View Mode Tabs + Bulk Hunk Controls */}
        <div
          className="px-4 py-2 border-b flex flex-wrap items-center justify-between gap-2 shrink-0"
          style={{ backgroundColor: theme.bgSurfaceContainer, borderColor: theme.border }}
        >
          <div className="flex items-center gap-1">
            {(
              [
                { id: 'split', label: 'Split' },
                { id: 'unified', label: 'Unified' },
                { id: 'preview', label: 'Merged Preview' },
              ] as const
            ).map((tab) => {
              const active = viewMode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setViewMode(tab.id)}
                  className="px-3 min-h-[34px] rounded-[2px] text-xs font-semibold transition-colors cursor-pointer"
                  style={{
                    backgroundColor: active ? theme.accentTonal : 'transparent',
                    color: active ? theme.accent : theme.textSecondary,
                  }}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {!diff.isIdentical && (
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[10px] mr-1" style={{ color: theme.textSecondary }}>
                Bulk ({hunkSummary.local}L / {hunkSummary.remote}R / {hunkSummary.both}B):
              </span>
              <button
                type="button"
                onClick={() => applyChoiceToAll('local')}
                className="px-2.5 min-h-[30px] rounded-[2px] text-[11px] font-medium hover:brightness-110 transition-all cursor-pointer"
                style={{ backgroundColor: theme.bgCanvas, color: theme.textPrimary }}
              >
                All Local
              </button>
              <button
                type="button"
                onClick={() => applyChoiceToAll('remote')}
                className="px-2.5 min-h-[30px] rounded-[2px] text-[11px] font-medium hover:brightness-110 transition-all cursor-pointer text-blue-400"
                style={{ backgroundColor: theme.bgCanvas }}
              >
                All Remote
              </button>
              <button
                type="button"
                onClick={() => applyChoiceToAll('both')}
                className="px-2.5 min-h-[30px] rounded-[2px] text-[11px] font-medium hover:brightness-110 transition-all cursor-pointer"
                style={{ backgroundColor: theme.bgCanvas, color: theme.accent }}
              >
                All Keep Both
              </button>
            </div>
          )}
        </div>

        {/* Diff Body */}
        <div
          className="flex-1 overflow-auto min-h-[260px] select-text"
          style={{ backgroundColor: theme.bgCanvas }}
        >
          {diff.isIdentical ? (
            <div
              className="p-8 text-center text-xs space-y-2"
              style={{ color: theme.textSecondary }}
            >
              <p className="font-semibold" style={{ color: theme.textPrimary }}>
                Local and {conflict.remoteSource} contents match line-for-line.
              </p>
              <p>You can safely apply any resolution option below to clear the conflict flag.</p>
            </div>
          ) : viewMode === 'preview' ? (
            <div className="p-4">
              <div
                className="text-[11px] mb-2 font-medium flex items-center justify-between"
                style={{ color: theme.textSecondary }}
              >
                <span>
                  Assembled output ({mergedContent ? mergedContent.split('\n').length : 0} lines)
                </span>
                <span>Updated live from per-hunk selections</span>
              </div>
              <pre
                className="p-3 rounded-[2px] border text-xs font-editor-mono whitespace-pre-wrap leading-relaxed overflow-x-auto"
                style={{
                  backgroundColor: theme.bgSurface,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                }}
              >
                {mergedContent}
              </pre>
            </div>
          ) : viewMode === 'unified' ? (
            <div className="font-editor-mono text-xs leading-relaxed">
              {(() => {
                let lastRenderedHunk: number | null = null;
                return diff.unifiedRows.map((row, idx) => {
                  const showHunkBar = row.hunkId !== null && row.hunkId !== lastRenderedHunk;
                  if (row.hunkId !== null) {
                    lastRenderedHunk = row.hunkId;
                  }

                  const choice = row.hunkId !== null ? (hunkChoices[row.hunkId] ?? 'both') : null;
                  const isExcluded =
                    (row.kind === 'removed' && choice === 'remote') ||
                    (row.kind === 'added' && choice === 'local');

                  const rowBg =
                    row.kind === 'removed'
                      ? 'rgba(239, 68, 68, 0.13)'
                      : row.kind === 'added'
                        ? 'rgba(34, 197, 94, 0.13)'
                        : 'transparent';

                  const prefix = row.kind === 'removed' ? '-' : row.kind === 'added' ? '+' : ' ';
                  const prefixColor =
                    row.kind === 'removed'
                      ? '#f87171'
                      : row.kind === 'added'
                        ? '#4ade80'
                        : theme.textSecondary;

                  return (
                    <React.Fragment key={`u-${idx}`}>
                      {showHunkBar && row.hunkId !== null && renderHunkBar(row.hunkId)}
                      <div
                        className={`flex items-stretch border-b border-transparent ${
                          isExcluded ? 'opacity-40 line-through' : ''
                        }`}
                        style={{ backgroundColor: rowBg }}
                      >
                        <span
                          className="w-10 shrink-0 px-1.5 py-0.5 text-right text-[10px] select-none border-r tabular-nums"
                          style={{
                            borderColor: theme.border,
                            color: theme.textSecondary,
                          }}
                        >
                          {row.localLineNumber ?? ''}
                        </span>
                        <span
                          className="w-10 shrink-0 px-1.5 py-0.5 text-right text-[10px] select-none border-r tabular-nums"
                          style={{
                            borderColor: theme.border,
                            color: theme.textSecondary,
                          }}
                        >
                          {row.remoteLineNumber ?? ''}
                        </span>
                        <span
                          className="w-5 shrink-0 text-center py-0.5 font-bold select-none"
                          style={{ color: prefixColor }}
                        >
                          {prefix}
                        </span>
                        <span
                          className="flex-1 min-w-0 px-2 py-0.5 whitespace-pre-wrap break-words"
                          style={{ color: theme.textPrimary }}
                        >
                          {row.line === '' ? ' ' : row.line}
                        </span>
                      </div>
                    </React.Fragment>
                  );
                });
              })()}
            </div>
          ) : (
            <div className="font-editor-mono text-xs leading-relaxed min-w-[600px]">
              {/* Column Subheader */}
              <div
                className="grid grid-cols-2 border-b text-[11px] font-sans font-semibold sticky top-0 z-10"
                style={{
                  backgroundColor: theme.bgSurface,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                }}
              >
                <div className="px-3 py-1.5 border-r" style={{ borderColor: theme.border }}>
                  Local Version (This Device)
                </div>
                <div className="px-3 py-1.5 text-blue-400">
                  Remote Version ({conflict.remoteSource})
                </div>
              </div>

              {(() => {
                let lastRenderedHunk: number | null = null;
                return diff.splitRows.map((row, idx) => {
                  const showHunkBar = row.hunkId !== null && row.hunkId !== lastRenderedHunk;
                  if (row.hunkId !== null) {
                    lastRenderedHunk = row.hunkId;
                  }

                  const choice = row.hunkId !== null ? (hunkChoices[row.hunkId] ?? 'both') : null;
                  const localExcluded = row.hunkId !== null && choice === 'remote';
                  const remoteExcluded = row.hunkId !== null && choice === 'local';

                  const leftBg =
                    row.localLine !== null && row.hunkId !== null
                      ? 'rgba(239, 68, 68, 0.13)'
                      : 'transparent';
                  const rightBg =
                    row.remoteLine !== null && row.hunkId !== null
                      ? 'rgba(34, 197, 94, 0.13)'
                      : 'transparent';

                  return (
                    <React.Fragment key={`s-${idx}`}>
                      {showHunkBar && row.hunkId !== null && renderHunkBar(row.hunkId)}
                      <div className="grid grid-cols-2">
                        <div
                          className={`flex items-stretch border-r ${
                            localExcluded ? 'opacity-40 line-through' : ''
                          }`}
                          style={{ borderColor: theme.border, backgroundColor: leftBg }}
                        >
                          <span
                            className="w-10 shrink-0 px-1.5 py-0.5 text-right text-[10px] select-none border-r tabular-nums"
                            style={{ borderColor: theme.border, color: theme.textSecondary }}
                          >
                            {row.localLineNumber ?? ''}
                          </span>
                          <span
                            className="flex-1 min-w-0 px-2 py-0.5 whitespace-pre-wrap break-words"
                            style={{ color: theme.textPrimary }}
                          >
                            {row.localLine === null
                              ? ''
                              : row.localLine === ''
                                ? ' '
                                : row.localLine}
                          </span>
                        </div>

                        <div
                          className={`flex items-stretch ${
                            remoteExcluded ? 'opacity-40 line-through' : ''
                          }`}
                          style={{ backgroundColor: rightBg }}
                        >
                          <span
                            className="w-10 shrink-0 px-1.5 py-0.5 text-right text-[10px] select-none border-r tabular-nums"
                            style={{ borderColor: theme.border, color: theme.textSecondary }}
                          >
                            {row.remoteLineNumber ?? ''}
                          </span>
                          <span
                            className="flex-1 min-w-0 px-2 py-0.5 whitespace-pre-wrap break-words"
                            style={{ color: theme.textPrimary }}
                          >
                            {row.remoteLine === null
                              ? ''
                              : row.remoteLine === ''
                                ? ' '
                                : row.remoteLine}
                          </span>
                        </div>
                      </div>
                    </React.Fragment>
                  );
                });
              })()}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div
          className="px-4 py-3 border-t flex flex-wrap items-center justify-between gap-2 shrink-0"
          style={{ borderColor: theme.border, backgroundColor: theme.bgSurface }}
        >
          <span className="text-[11px]" style={{ color: theme.textSecondary }}>
            {diff.usedFallbackDiff
              ? 'Large file fallback diff active — inspect Merged Preview before applying.'
              : 'Pick per-hunk Local / Remote / Keep Both, or apply a whole-file side.'}
          </span>

          <div className="flex flex-wrap items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={() => onResolve('keep-local', conflict.localContent)}
              className="px-3.5 min-h-[38px] rounded-[2px] text-xs font-semibold hover:brightness-110 transition-all cursor-pointer"
              style={{ backgroundColor: theme.bgSurfaceContainer, color: theme.textPrimary }}
            >
              Keep Local
            </button>

            <button
              type="button"
              onClick={() => onResolve('keep-remote', conflict.remoteContent)}
              className="px-3.5 min-h-[38px] rounded-[2px] text-xs font-semibold hover:brightness-110 transition-all cursor-pointer text-blue-400"
              style={{ backgroundColor: theme.bgSurfaceContainer }}
            >
              Keep Cloud
            </button>

            <button
              type="button"
              onClick={() => onResolve('merge', mergedContent)}
              className="flex items-center gap-1.5 px-4 min-h-[38px] rounded-[2px] text-xs font-semibold transition-colors cursor-pointer"
              style={{
                backgroundColor: theme.accent,
                color: theme.type === 'dark' ? '#000000' : '#ffffff',
              }}
            >
              {diff.isIdentical ? <Check size={14} /> : <GitMerge size={14} />}
              <span>Apply Merge</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
