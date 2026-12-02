import React, { useEffect, useMemo, useState } from 'react';
import { Camera, Check, CopyPlus, GitMerge, History, RotateCcw, Trash2, X } from 'lucide-react';
import { NoteFile, ThemeDefinition } from '../types';
import { formatNoteRelativePath } from '../utils/filePaths';
import { assembleMergedContent, computeLineDiff, HunkChoice } from '../utils/lineDiff';
import {
  NoteSnapshotEntry,
  NoteSnapshotSummary,
  snapshotService,
} from '../services/snapshotService';

interface VersionHistoryModalProps {
  isOpen: boolean;
  notes: NoteFile[];
  activeNoteId: string;
  theme: ThemeDefinition;
  onCaptureSnapshotNow: (note: NoteFile) => Promise<void>;
  onRestoreNoteContent: (
    note: NoteFile,
    restoredContent: string,
    mode: 'overwrite' | 'copy'
  ) => Promise<void> | void;
  onClose: () => void;
}

type DiffViewMode = 'split' | 'unified' | 'preview';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatSnapshotTimestamp(ts: number): string {
  const d = new Date(ts);
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getReasonLabel(reason: NoteSnapshotEntry['reason']): string {
  switch (reason) {
    case 'manual':
      return 'Manual';
    case 'pre-restore':
      return 'Pre-Restore';
    case 'pre-conflict':
      return 'Pre-Conflict';
    case 'pre-delete':
      return 'Pre-Delete';
    case 'auto':
    default:
      return 'Auto';
  }
}

export const VersionHistoryModal: React.FC<VersionHistoryModalProps> = ({
  isOpen,
  notes,
  activeNoteId,
  theme,
  onCaptureSnapshotNow,
  onRestoreNoteContent,
  onClose,
}) => {
  const [selectedNoteId, setSelectedNoteId] = useState(activeNoteId);
  const [snapshots, setSnapshots] = useState<NoteSnapshotEntry[]>([]);
  const [summaries, setSummaries] = useState<NoteSnapshotSummary[]>([]);
  const [selectedSnapshotId, setSelectedSnapshotId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [viewMode, setViewMode] = useState<DiffViewMode>(() =>
    typeof window !== 'undefined' && window.innerWidth >= 768 ? 'split' : 'unified'
  );
  const [hunkChoices, setHunkChoices] = useState<Record<number, HunkChoice>>({});
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setSelectedNoteId(activeNoteId || notes[0]?.id || '');
      setStatusNotice(null);
    }
  }, [isOpen, activeNoteId, notes]);

  const selectedNote = useMemo(
    () => notes.find((n) => n.id === selectedNoteId) || notes[0] || null,
    [notes, selectedNoteId]
  );

  const loadHistory = async (targetNote: NoteFile | null) => {
    setLoading(true);
    try {
      const [entries, allSummaries] = await Promise.all([
        targetNote ? snapshotService.listSnapshotsForNote(targetNote) : Promise.resolve([]),
        snapshotService.listAllSnapshotSummaries(),
      ]);
      setSnapshots(entries);
      setSummaries(allSummaries);
      setSelectedSnapshotId((prev) =>
        prev && entries.some((e) => e.id === prev) ? prev : entries[0]?.id || null
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    void loadHistory(selectedNote);
  }, [isOpen, selectedNote?.id, selectedNote?.path, selectedNote?.name]);

  const selectedSnapshot = useMemo(
    () => snapshots.find((s) => s.id === selectedSnapshotId) || snapshots[0] || null,
    [snapshots, selectedSnapshotId]
  );

  // local = Current Note on disk/editor, remote = Selected Historical Snapshot
  const diff = useMemo(() => {
    if (!selectedNote || !selectedSnapshot) return null;
    return computeLineDiff(selectedNote.content, selectedSnapshot.content);
  }, [selectedNote, selectedSnapshot]);

  useEffect(() => {
    if (!diff) {
      setHunkChoices({});
      return;
    }
    const defaults: Record<number, HunkChoice> = {};
    for (const h of diff.hunks) {
      defaults[h.id] = 'remote';
    }
    setHunkChoices(defaults);
  }, [selectedSnapshot?.id, diff]);

  const mergedContent = useMemo(() => {
    if (!diff) return '';
    return assembleMergedContent(diff, hunkChoices, 'remote');
  }, [diff, hunkChoices]);

  if (!isOpen) return null;

  const summaryCountByRel = new Map(summaries.map((s) => [s.relativePath.toLowerCase(), s.count]));

  const handleSaveManualSnapshot = async () => {
    if (!selectedNote || busyAction) return;
    setBusyAction(true);
    try {
      await onCaptureSnapshotNow(selectedNote);
      await loadHistory(selectedNote);
      setStatusNotice('Snapshot saved to local workspace (.yapto/snapshots).');
    } finally {
      setBusyAction(false);
    }
  };

  const handleRestore = async (mode: 'overwrite' | 'copy', contentToRestore: string) => {
    if (!selectedNote || busyAction) return;
    setBusyAction(true);
    try {
      await onRestoreNoteContent(selectedNote, contentToRestore, mode);
      await loadHistory(selectedNote);
      setStatusNotice(
        mode === 'copy'
          ? 'Restored snapshot into a new copy note.'
          : 'Restored snapshot (previous state saved as Pre-Restore checkpoint).'
      );
    } finally {
      setBusyAction(false);
    }
  };

  const handleDeleteSnapshot = async (snapshotId: string) => {
    if (!selectedNote || busyAction) return;
    setBusyAction(true);
    try {
      const remaining = await snapshotService.deleteSnapshotEntry(selectedNote, snapshotId);
      setSnapshots(remaining);
      setSelectedSnapshotId(remaining[0]?.id || null);
      const updatedSummaries = await snapshotService.listAllSnapshotSummaries();
      setSummaries(updatedSummaries);
    } finally {
      setBusyAction(false);
    }
  };

  const applyChoiceToAll = (choice: HunkChoice) => {
    if (!diff) return;
    const next: Record<number, HunkChoice> = {};
    for (const h of diff.hunks) next[h.id] = choice;
    setHunkChoices(next);
  };

  const renderHunkBar = (hunkId: number) => {
    if (!diff) return null;
    const hunk = diff.hunks.find((h) => h.id === hunkId);
    const activeChoice = hunkChoices[hunkId] ?? 'remote';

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
              Current L{hunk.localStartLine} (-{hunk.localLines.length}) / Snapshot L
              {hunk.remoteStartLine} (+{hunk.remoteLines.length})
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 flex-wrap">
          {(
            [
              { key: 'local', label: 'Keep Current' },
              { key: 'remote', label: 'Use Snapshot' },
              { key: 'both', label: 'Keep Both' },
            ] as const
          ).map((btn) => {
            const isSelected = activeChoice === btn.key;
            return (
              <button
                key={btn.key}
                type="button"
                onClick={() => setHunkChoices((prev) => ({ ...prev, [hunkId]: btn.key }))}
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
      aria-label="Local Version Snapshots"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-6xl rounded-[2px] border flex flex-col max-h-[calc(100dvh-1.5rem-var(--safe-area-top,0px)-var(--safe-area-bottom,0px)-var(--app-keyboard-offset-bottom,0px))] overflow-hidden"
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
            <div
              className="w-8 h-8 rounded-[2px] flex items-center justify-center shrink-0"
              style={{ backgroundColor: theme.accentTonal, color: theme.accent }}
            >
              <History size={17} />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold truncate">
                Local Version Snapshots (.yapto/snapshots)
              </h2>
              <p className="text-[11px] truncate" style={{ color: theme.textSecondary }}>
                Compare offline revisions line-by-line and restore whole notes or individual hunks
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={selectedNote?.id || ''}
              onChange={(e) => setSelectedNoteId(e.target.value)}
              className="h-9 max-w-[230px] px-2.5 rounded-[2px] border text-xs outline-none"
              style={{
                backgroundColor: theme.bgCanvas,
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
              aria-label="Select note for version history"
            >
              {notes.map((n) => {
                const rel = formatNoteRelativePath(n.path, n.name);
                const snapCount = summaryCountByRel.get(rel.toLowerCase()) || 0;
                return (
                  <option key={n.id} value={n.id}>
                    {rel} {snapCount > 0 ? `(${snapCount})` : ''}
                  </option>
                );
              })}
            </select>

            <button
              type="button"
              disabled={!selectedNote || busyAction}
              onClick={() => void handleSaveManualSnapshot()}
              className="flex items-center gap-1.5 px-3 min-h-[36px] rounded-[2px] text-xs font-semibold transition-colors cursor-pointer disabled:opacity-40"
              style={{
                backgroundColor: theme.accent,
                color: theme.type === 'dark' ? '#000000' : '#ffffff',
              }}
            >
              <Camera size={14} />
              <span className="hidden sm:inline">Save Snapshot Now</span>
              <span className="sm:hidden">Snapshot</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-[2px] hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
              aria-label="Close version history"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {statusNotice && (
          <div
            className="px-4 py-1.5 text-[11px] border-b flex items-center justify-between"
            style={{
              backgroundColor: theme.accentTonal,
              borderColor: theme.border,
              color: theme.accent,
            }}
          >
            <span>{statusNotice}</span>
            <button
              type="button"
              onClick={() => setStatusNotice(null)}
              className="text-[10px] underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Body Split: Snapshot Timeline + Diff Viewer */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
          {/* Left: Snapshot Timeline */}
          <div
            className="w-full md:w-64 shrink-0 border-b md:border-b-0 md:border-r max-h-44 md:max-h-none overflow-y-auto"
            style={{ backgroundColor: theme.bgSurfaceContainer, borderColor: theme.border }}
          >
            <div
              className="px-3 py-2 border-b text-[10px] font-bold uppercase tracking-wider flex items-center justify-between sticky top-0"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                borderColor: theme.border,
                color: theme.textSecondary,
              }}
            >
              <span>Saved Revisions ({snapshots.length})</span>
            </div>

            {loading ? (
              <div className="p-4 text-xs" style={{ color: theme.textSecondary }}>
                Loading local snapshots...
              </div>
            ) : snapshots.length === 0 ? (
              <div className="p-4 text-xs space-y-2" style={{ color: theme.textSecondary }}>
                <p>No snapshots stored yet for this note.</p>
                <p className="text-[11px] opacity-80">
                  Edits automatically capture local snapshots, or tap &ldquo;Save Snapshot
                  Now&rdquo;.
                </p>
              </div>
            ) : (
              <div className="divide-y" style={{ borderColor: theme.border }}>
                {snapshots.map((snap) => {
                  const active = selectedSnapshot?.id === snap.id;
                  return (
                    <div
                      key={snap.id}
                      onClick={() => setSelectedSnapshotId(snap.id)}
                      className="px-3 py-2.5 cursor-pointer transition-colors flex items-start justify-between gap-2"
                      style={{
                        backgroundColor: active ? theme.accentTonal : 'transparent',
                        borderColor: theme.border,
                      }}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span
                            className="text-[11px] font-semibold truncate"
                            style={{ color: active ? theme.accent : theme.textPrimary }}
                          >
                            {formatSnapshotTimestamp(snap.timestamp)}
                          </span>
                          <span
                            className="px-1.5 py-0.5 rounded-[2px] text-[9px] font-bold uppercase"
                            style={{
                              backgroundColor: theme.bgCanvas,
                              color: theme.textSecondary,
                            }}
                          >
                            {getReasonLabel(snap.reason)}
                          </span>
                        </div>
                        <div
                          className="text-[10px] mt-0.5 font-editor-mono"
                          style={{ color: theme.textSecondary }}
                        >
                          {snap.lineCount}L &middot; {formatBytes(snap.byteLength)}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDeleteSnapshot(snap.id);
                        }}
                        className="p-1 rounded-[2px] hover:bg-red-500/20 text-red-400 cursor-pointer shrink-0"
                        title="Delete snapshot"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right: Line Diff */}
          <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
            {selectedSnapshot && diff ? (
              <>
                <div
                  className="px-3 py-2 border-b flex flex-wrap items-center justify-between gap-2 shrink-0"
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
                          className="px-3 min-h-[32px] rounded-[2px] text-xs font-semibold transition-colors cursor-pointer"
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
                      <button
                        type="button"
                        onClick={() => applyChoiceToAll('local')}
                        className="px-2.5 min-h-[28px] rounded-[2px] text-[11px] font-medium cursor-pointer"
                        style={{ backgroundColor: theme.bgCanvas, color: theme.textPrimary }}
                      >
                        All Current
                      </button>
                      <button
                        type="button"
                        onClick={() => applyChoiceToAll('remote')}
                        className="px-2.5 min-h-[28px] rounded-[2px] text-[11px] font-medium cursor-pointer text-blue-400"
                        style={{ backgroundColor: theme.bgCanvas }}
                      >
                        All Snapshot
                      </button>
                      <button
                        type="button"
                        onClick={() => applyChoiceToAll('both')}
                        className="px-2.5 min-h-[28px] rounded-[2px] text-[11px] font-medium cursor-pointer"
                        style={{ backgroundColor: theme.bgCanvas, color: theme.accent }}
                      >
                        All Both
                      </button>
                    </div>
                  )}
                </div>

                <div
                  className="flex-1 overflow-auto min-h-[220px] select-text"
                  style={{ backgroundColor: theme.bgCanvas }}
                >
                  {diff.isIdentical ? (
                    <div
                      className="p-8 text-center text-xs space-y-2"
                      style={{ color: theme.textSecondary }}
                    >
                      <p className="font-semibold" style={{ color: theme.textPrimary }}>
                        Selected snapshot matches the current note line-for-line.
                      </p>
                      <p>No unsaved differences exist against this revision.</p>
                    </div>
                  ) : viewMode === 'preview' ? (
                    <div className="p-4">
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
                        let lastHunk: number | null = null;
                        return diff.unifiedRows.map((row, idx) => {
                          const showBar = row.hunkId !== null && row.hunkId !== lastHunk;
                          if (row.hunkId !== null) lastHunk = row.hunkId;
                          const choice =
                            row.hunkId !== null ? (hunkChoices[row.hunkId] ?? 'remote') : null;
                          const isExcluded =
                            (row.kind === 'removed' && choice === 'remote') ||
                            (row.kind === 'added' && choice === 'local');
                          const rowBg =
                            row.kind === 'removed'
                              ? 'rgba(239, 68, 68, 0.13)'
                              : row.kind === 'added'
                                ? 'rgba(34, 197, 94, 0.13)'
                                : 'transparent';

                          return (
                            <React.Fragment key={`vh-u-${idx}`}>
                              {showBar && row.hunkId !== null && renderHunkBar(row.hunkId)}
                              <div
                                className={`flex items-stretch ${isExcluded ? 'opacity-40 line-through' : ''}`}
                                style={{ backgroundColor: rowBg }}
                              >
                                <span
                                  className="w-10 shrink-0 px-1.5 py-0.5 text-right text-[10px] select-none border-r tabular-nums"
                                  style={{ borderColor: theme.border, color: theme.textSecondary }}
                                >
                                  {row.localLineNumber ?? ''}
                                </span>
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
                                  {row.line === '' ? ' ' : row.line}
                                </span>
                              </div>
                            </React.Fragment>
                          );
                        });
                      })()}
                    </div>
                  ) : (
                    <div className="font-editor-mono text-xs leading-relaxed min-w-[580px]">
                      <div
                        className="grid grid-cols-2 border-b text-[11px] font-sans font-semibold sticky top-0 z-10"
                        style={{
                          backgroundColor: theme.bgSurface,
                          borderColor: theme.border,
                          color: theme.textPrimary,
                        }}
                      >
                        <div className="px-3 py-1.5 border-r" style={{ borderColor: theme.border }}>
                          Current Note ({diff.localLineCount}L)
                        </div>
                        <div className="px-3 py-1.5 text-blue-400">
                          Snapshot · {formatSnapshotTimestamp(selectedSnapshot.timestamp)} (
                          {diff.remoteLineCount}L)
                        </div>
                      </div>

                      {(() => {
                        let lastHunk: number | null = null;
                        return diff.splitRows.map((row, idx) => {
                          const showBar = row.hunkId !== null && row.hunkId !== lastHunk;
                          if (row.hunkId !== null) lastHunk = row.hunkId;
                          const choice =
                            row.hunkId !== null ? (hunkChoices[row.hunkId] ?? 'remote') : null;
                          const leftExcluded = row.hunkId !== null && choice === 'remote';
                          const rightExcluded = row.hunkId !== null && choice === 'local';
                          const leftBg =
                            row.localLine !== null && row.hunkId !== null
                              ? 'rgba(239, 68, 68, 0.13)'
                              : 'transparent';
                          const rightBg =
                            row.remoteLine !== null && row.hunkId !== null
                              ? 'rgba(34, 197, 94, 0.13)'
                              : 'transparent';

                          return (
                            <React.Fragment key={`vh-s-${idx}`}>
                              {showBar && row.hunkId !== null && renderHunkBar(row.hunkId)}
                              <div className="grid grid-cols-2">
                                <div
                                  className={`flex items-stretch border-r ${leftExcluded ? 'opacity-40 line-through' : ''}`}
                                  style={{ borderColor: theme.border, backgroundColor: leftBg }}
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
                                  className={`flex items-stretch ${rightExcluded ? 'opacity-40 line-through' : ''}`}
                                  style={{ backgroundColor: rightBg }}
                                >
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
                    Restore replaces with either the selected snapshot or your per-hunk merge.
                  </span>
                  <div className="flex flex-wrap items-center gap-2 ml-auto">
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => void handleRestore('copy', selectedSnapshot.content)}
                      className="flex items-center gap-1.5 px-3 min-h-[36px] rounded-[2px] text-xs font-semibold cursor-pointer disabled:opacity-40"
                      style={{
                        backgroundColor: theme.bgSurfaceContainer,
                        color: theme.textPrimary,
                      }}
                    >
                      <CopyPlus size={14} />
                      <span>Restore as Copy</span>
                    </button>

                    {!diff.isIdentical && (
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => void handleRestore('overwrite', mergedContent)}
                        className="flex items-center gap-1.5 px-3 min-h-[36px] rounded-[2px] text-xs font-semibold cursor-pointer disabled:opacity-40"
                        style={{ backgroundColor: theme.accentTonal, color: theme.accent }}
                      >
                        <GitMerge size={14} />
                        <span>Apply Hunk Merge</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={busyAction || diff.isIdentical}
                      onClick={() => void handleRestore('overwrite', selectedSnapshot.content)}
                      className="flex items-center gap-1.5 px-4 min-h-[36px] rounded-[2px] text-xs font-semibold cursor-pointer disabled:opacity-40"
                      style={{
                        backgroundColor: theme.accent,
                        color: theme.type === 'dark' ? '#000000' : '#ffffff',
                      }}
                    >
                      {diff.isIdentical ? <Check size={14} /> : <RotateCcw size={14} />}
                      <span>Restore Snapshot</span>
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <div
                className="flex-1 flex items-center justify-center p-6 text-xs"
                style={{ backgroundColor: theme.bgCanvas, color: theme.textSecondary }}
              >
                Select or capture a snapshot to compare against the current note.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
